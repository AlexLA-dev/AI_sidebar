// The agent's task (2.7.1), step by step: ask /api/v2/act, then do the step, wait for the person, or finish. Plain
// logic with its tab, server and storage passed in (the background gives the real ones, the tests fakes), and every
// stop of it kept in the state, so a background Safari wakes up again (about 30 s idle) and a page that navigates go on.
// - free: done at once; «Сделать?» (confirm): waits for Да / Нет; fill: waits for «Заполнить» with the values the
//   person sees (the model and the server never do); the person's own (self): waits for «Готово» or «Не сейчас»;
//   blocked: told back to the model; a blocked site ends the task with its own explanation.
// - Re-checked here before the hands act: a step's class from the server is never trusted to be milder than the
//   device's own check says (classify.ts runs again on the device's map).

import { APPLE_TOOLS } from "./call.ts"
import { dayItems, dayOf, dayOfOnPage, dayText, dayWords, daysInText, heldDates, heldWords, isDateLabel, RANGE_END, RANGE_START, showsDay, weekdayOnly } from "./dates.ts"
import { wordTest } from "./match.ts"
import { pricedIn, basesIn, basisWords, type Basis } from "./basis.ts"
import { ADDRESS_STOP_WORDS, BOOKING_WORDS, CANCEL_TERMS_WORDS, NEXT_FREE_WORDS, UNAVAILABLE_WORDS } from "./words.ts"
export { dayItems, isDateLabel }
import { BOOKING_WORD, signInField, classify, entryPress } from "./classify.ts"
import { countRefusal, peopleSaid } from "./counts.ts"
import { keyOfAutocomplete, liveEntries, modelKey, shapeValue, withNameParts, type FormEntry } from "./formdata.ts"
import { hostOf, sameSite, siteOfHost, type SitePolicy } from "./sites.ts"
import { pageSubject, subjectLine, titleName } from "./subject.ts"
import { cardsOf, onVenue, rankVenues, termFits, venueNote, venueOf, venuesOn, type Venue } from "./venues.ts"
import { addDays, freeLineIn, honestChoices, looksLikeSlot, nearerTimes, pageChoices, readRules, rulesLine, shiftZone, timesIn } from "./rules.ts"
import { APPLY_SEARCH, FULL as FULL_DAY, setDates, signedUnavailable, type DatesIO, type DatesResult } from "./setdates.ts"
import { addressPage, addressWithDates } from "./addrdates.ts"
import { requestLanguage } from "./lang.ts"
import { codesIn, codesOf, deviceRegion, dialControl, dialNames, dialStuckLine, fixedPrefix, internationalDigits, knownNational, nationalPart, otherCode, ownCode, type DialChoice } from "./phone.ts"
import { pageKind } from "./events.ts"
import { addContactFill, NAME_SAID, bareLabel, buildPlan, contactField, contactKind, requestGives, pathOf, checkPlan, contactAsked, covered, fieldKind, keyKind, factKey, factLabel, missingPress, personWords, requestWithAnswers, planLine, planNeedsPerson, contactInWords, priceChanged, saidInWords, savedAnswers, type Perm, type PlanBooking, type PlanQuestion, type TaskPlan, DAY_KINDS, sameTaskPage, windowOf } from "./taskplan.ts"
import type { LogEntry, MapItem, PageMap, StepClass, StepResult, StepVerdict, ToolCall } from "./types.ts"
import type { AgentRule } from "../usage.ts"

export type AgentStatus = "plan" | "running" | "confirm" | "fill" | "self" | "done" | "asked" | "stopped" | "error" | "blocked"

export interface FillLine {
  entryId: string
  label: string
  value: string
  // The field it goes into, and the detail's key (the log names the key, never the value).
  id: string
  key: string
}

export interface AgentLine {
  // What the step did, in the person's words (the model's "why"), and what came of it.
  text: string
  tool: ToolCall["tool"]
  cls: StepClass
  ok: boolean
  target?: string
  // Done without a question: the plan the person approved allowed it.
  byPlan?: boolean
  // When (ms): test builds show it, to see whether a task stepped while its tab was in the background.
  at?: number
  // The device closed a layer over the page that wasn't the task (a promotion, the site's app, notifications).
  popup?: boolean
}

/** What the booking's last press will book, said before it only when it isn't what the person asked (another day, time
 *  or place) or it's the first booking on a site that shows its cancellation terms (2.7.1, B2). */
export interface Recap {
  place?: string
  date?: string
  // A stay's or a rental's last day.
  dateEnd?: string
  time?: string
  // What the request asked, when the booking differs from it.
  askedDate?: string
  askedTime?: string
  otherPlace?: boolean
  // The page's own sentence about cancelling (its words, shown as they are).
  terms?: string
  // Said under a «Do it?» for the press (the plan didn't allow it), not instead of it.
  press?: boolean
  // The page refused the first try of this press for a field (marked invalid), and the field was changed since: asked
  // again, and why (the director's addition to decision 15d).
  again?: { field: string; to?: string }
  // Decision 19g: the service chosen on the page, and whether it's another than the one asked (the person's yes on
  // its card, or their answer, approved it).
  service?: string
  serviceOther?: string
  // Decision 24 (round 146): the price with its basis — the page's own total for the whole stay or order when it shows
  // one; otherwise the per-night, per-person or per-unit amount with its count and the device's sum (worked), never
  // shown as the page's total; or one amount whose basis the page doesn't say.
  price?: { amount: string; basis: Basis; taxes?: "in" | "out"; count?: number; worked?: string }
}

export interface AgentState {
  id: string
  request: string
  lang: string
  url: string
  startHost: string
  step: number
  token: string | null
  // (Kept for old states: a «Да» given somewhere in the task. What counts now is confirmedSites.)
  confirmedHere: boolean
  // The sites a «Да» (or the person's own step, or the plan) was given on in this task: a free step on a site the task
  // came to later asks first (the security review: one «Да» used to count for any site after a redirect).
  confirmedSites?: string[]
  // The host the task is on now.
  host?: string
  strongUsed: number
  // Decision 54: the stronger model's calls this task has made (every path), as the server reports them step by step.
  strongCalls?: number
  // Decision 55 (ii): phone-code controls whose list didn't open for the device's one press, and the message owed the person.
  dialNoList?: string[]
  dialStuck?: { label: string; value: string; phone: string; said?: boolean; id?: string; fieldId?: string; asks?: number; askedAt?: number }
  // Decision 58: booking presses refused while the phone code hold stood, and while a given contact was empty or wrong.
  dialHoldN?: number
  contactHoldN?: number
  // Decision 56 (ii): the stay moved through the page's own offered stay (the held one shown with no room).
  offeredMoved?: { from: { in: string; out: string }; to: { in: string; out: string } }
  offeredNow?: boolean
  // Decision 56 (i): day controls on the page now and before, and whether «dates first» was said.
  datesNow?: number
  datesBefore?: number
  datesFirstSaid?: boolean
  status: AgentStatus
  log: LogEntry[]
  lines: AgentLine[]
  pending?: { call: ToolCall; verdict: StepVerdict; target: string | null; offRequest?: string; fill?: FillLine[]; price?: string; recap?: Recap; serviceOther?: { asked: string; row: string; id?: string; unread?: boolean }; row?: string }
  // The plan card (status "plan"), then the approved plan the steps go by (2.7.1, the owner's autonomy note).
  plan?: TaskPlan
  summary?: string
  error?: string
  // What «Отменить» puts back, newest last.
  undo: NonNullable<StepResult["undo"]>[]
  left?: number | null
  // The day's tasks of the plan, said when they ran out («(… a day)» was empty: the server's limit wasn't kept).
  limit?: number
  data?: string
  refused?: string
  // The deferred task it came from, when it did.
  deferred?: string
  startedAt: number
  // Which run of it is the live one (the background starts a new one when Safari froze the last), and its last save.
  gen?: string
  touchedAt?: number
  // A step on its way to the page (written before it's sent, cleared after): a run Safari froze mid-step leaves it, and
  // the next run settles it instead of doing the step blindly again.
  inflight?: { step: number; call: ToolCall; at: number }
  // Calendar or Reminders were read in this task: text typed into a page that isn't the person's own words asks first
  // (the security review: a page's hidden instructions could have the agent type what it read there into a field).
  readDevice?: boolean
  // «done» came once before a press the plan lists as the agent's own had happened: the model was sent back for it.
  doneNudged?: boolean
  // The page as last read, and how many reads in a row found it the same (TestFlight 118: 25 reads of a date with no
  // free time, then «too many steps»).
  lastSig?: string
  stillReads?: number
  lastWasRead?: boolean
  // ask_user's answers offered as buttons, and the person's answers to the agent's questions (theirs to type).
  choices?: string[]
  replies?: string[]
  // A booking whose calendar rule couldn't be kept: the app has no access (the result says so).
  calSkipped?: boolean
  // The one place, product or specialist the start page is about (subject.ts): the task's target unless the request
  // names another (the owner on 121).
  subject?: string
  // The booking provider's form (a frame on the start page) the device opened on its own page.
  widgetOpened?: string
  // The last turns of the chat the task was started from (chatctx.ts): the plan call only, for the request's references.
  chat?: string
  // The contact detail the question asks for, when «Мои данные» hasn't got it (the panel offers to keep the answer).
  askKey?: string
  // A booking (2.7.1, the owner: «оглядывался и на свободные слоты в календаре»): the person's rules as the model hears
  // them, the Calendar's free times for it (worked out on the device: only times), how this site's booking went last
  // time, the time slot pressed (checked against the Calendar), and what was booked (said by «done»).
  rules?: string
  calendar?: string
  playbook?: string
  slot?: { date: string; time: string }
  // The day and time slot the agent pressed for the booking (what its last press will book), and whether the recap
  // before that press was shown (B2: only once).
  picked?: { date?: string; time?: string }
  // (Decision 25–26, amended: the day whose own control the device's last date action pressed while the page then showed
  // its times — cleared by any other date action.)
  dayByPress?: string
  // (25d: the page it was set on, and what that page showed then — its times and day labels.)
  dayByPressAt?: { page: string; view: string }
  recapShown?: boolean
  // The usage events already sent for this task (src/shared/agent/events.ts), and its start page's kind.
  ev?: { start?: boolean; end?: boolean }
  pageKind?: string
  // A question sent back once because the page's own date field showed another day (B3).
  widgetNudged?: boolean
  // Waits for a control the page showed disabled (a bad call on it), at most two.
  disabledWaits?: number
  // The map's part the model asked for (read_page), read at the next step only.
  readPart?: number
  // The pages this task has been on, in order (origin and path): «back» goes only to the one before, never past the
  // task's first page (round 141: a second «back» left the site for a blank page).
  trail?: string[]
  // A «done» sent back once on a page that asks for the person's details (details_next).
  detailsNudged?: boolean
  // Pages (origin and path) where set_dates found no date control: it isn't run there again (round 141's real sites: up
  // to nine calls in a run, each «no date control recognised»).
  datesNone?: string[]
  // A stay's or a rental's days as set_dates set them (its first day, and its last when known): pressing either by hand
  // afterwards is never refused (round 141: a stays site's last day refused as «before the asked day» and «pressed already»).
  stay?: { in: string; out?: string }
  /** Decision 45 amended: the model's own date action named another day than the device set — the device's set no longer stands. */
  daysOff?: boolean
  /** Decision 51: the stay set_dates last set (its landed start and end) — never moved by the model's own presses. */
  staySet?: { in: string; out?: string }
  /** Decision 51 (c): the device put the page's stay right once itself. */
  stayRepaired?: boolean
  /** Decision 51 (b): this step's day refusal is hard — no decision 21 note. */
  hardDay?: boolean
  // Decision 43 (c): the starts of an earliest-free stay the page showed unavailable (greyed, or found full by set_dates).
  fullStarts?: string[]
  // Decision 46: a personal detail went in (a fill, or typing into a field of the person's).
  detailTyped?: boolean
  // Decision 46 (a), tightened: a time slot or a book / reserve control of the venue was pressed in this task.
  bookingPressed?: boolean
  // Decision 48: the strong step's triggers the server used in this task (step20, before_question).
  hard?: string[]
  // Round 150: the dial control matched no option for the person's number — said once.
  dialMissSaid?: boolean
  // Decision 24: the price limit's question was asked (the page showed no amount of its basis), and how many answers
  // the person had given when the press was refused (an answer after it approves the press).
  limitAsked?: boolean
  limitAt?: number
  // Decision 25: the device set the dates again once after a mismatch (at set_dates or before the booking's press).
  datesRepaired?: boolean
  // Decision 27: the device pressed the window's offered days itself and none showed a free time.
  walkedEmpty?: boolean
  // Decision 28: the last list's venues whose lines name the plan's service, and the lists already sent back once.
  serviceVenues?: string[]
  serviceVenueNudged?: string[]
  // Decision 26: sites whose address didn't take the dates (the page's controls showed others): controls only there.
  addressOff?: string[]
  // The outline's parts the model opened on this page (read_page with an outline): they stay open (round 139).
  openParts?: { page: string; parts: number[] }
  slotRefusals?: number
  // The person's standing rule for how many people (guests, tickets, seats) when the request doesn't say.
  ruleParty?: number
  // Date presses without progress (a time to choose), the last date pressed, and whether a fully greyed strip was
  // tapped once to wake it.
  dateSteps?: number
  lastDate?: string
  wokeStrip?: boolean
  // The page has shown the booking's day (a strip's «Sat 26 Dec», a calendar's «26» under «December»), and whether a
  // question before that was sent back once (a salon booking site, 124: «26 декабря нет, ближайшая суббота — 5 декабря» without the
  // calendar ever opened; the page had 26 Dec free and 5 Dec greyed).
  // Contact details answered on the plan card and not kept in «Мои данные»: filled by key in this task only.
  oneTime?: Array<{ key: string; value: string }>
  // Slots the device already pointed a nearer or earlier free time for (said once each: 127).
  nearSaid?: string[]
  sawDate?: boolean
  dateNudged?: boolean
  // A question sent back once because the page named its next free day.
  nextNudged?: boolean
  // The person chose to pick the specialist on the place's page: that one question passes when it comes.
  askSpecialist?: boolean
  // Layers over the page the device closed itself (at most three a task), and the presses they came after.
  popups?: number
  closedAfter?: string[]
  // Decision 15 (amended): the dial-code controls this task selected (the page's own selection counts only before that),
  // the phone the device last put in beside one (its control, its field, the other options of its code, the national
  // part), and whether the one extra option a task was used.
  dialTouched?: string[]
  phoneDial?: { dialId: string; dialLabel: string; dialRole: MapItem["role"]; fieldId: string; others: string[]; national: string; code?: string; digits?: string }
  phoneExtra?: boolean
  // The person's international phone, given in the request or saved (the device owns the dial-code control then: 15a2).
  phoneKnown?: string
  // 15e: the option the device set on a dial-code control for the person's number, whether a second select on it was
  // refused; 15e2: whether the up-front line about the country list was said.
  dialOwned?: { dialId: string; option: string; refused?: boolean }
  // The dial-code options the page refused in this task (the selected one when it marked the phone invalid): never again.
  dialRefused?: string[]
  dialNoted?: boolean
  // (The day rules said once each as notes, and the note for the model's next read: round 145, the director's decision 21.)
  dayNoted?: string[]
  // Decision 19: the page's rows naming the plan's service, found by the device across the whole page (their own
  // controls, merged into the page's map while it's the same page), and the line said about them.
  serviceRows?: { page: string; items: MapItem[]; line: string; service?: boolean; closest?: Array<{ id: string; text: string; label: string }>; found?: Array<{ id: string; text: string }> }
  // Decision 19g: no row named the plan's service — the nearest rows for the person's question, and whether it was
  // asked; another service's row offered on a card (and its answer); the service row pressed, as the page names it.
  serviceNone?: { near: string[]; asked?: boolean }
  serviceOffer?: { asked: string; row: string; id?: string; unread?: boolean }
  // (Decision 35 (c): the person said yes to a press whose row couldn't be read — the booking goes on, never naming a service.)
  serviceUnread?: boolean
  // (Decision 36 (d, e): the presses the device made itself in this step, by label, for the step's line; the chosen service
  // row's control, re-read after the device's own presses.)
  devicePressed?: string[]
  // (Decision 41's arm: the soft refusals given once, by rule and call; and the ones let through the second time.)
  softSeen?: string[]
  softPassed?: string[]
  // (Decision 36 (d) amended: every press the device made itself, kept whole for the person's record and the stand's
  // check; the model's line names them only when the action didn't end as asked.)
  deviceRecord?: string[]
  serviceChosenId?: string
  // (Decision 30: the closest rows the person said no to — the next card offers the next one.)
  serviceDeclined?: string[]
  serviceOK?: string
  servicePressed?: string
  // (Service-deep at medium: the row a press is choosing, said in its result line once it goes through.)
  serviceChoosing?: { row: string; asked: string; id?: string }
  // The part the last read_page read (a second read of it, unchanged, is answered with what the device knows).
  lastReadPart?: number
  // Decision 18: the day the person's last answer gave, for the device to set on the page before the model's next step.
  answeredDay?: string
  noteNext?: string
  // Decision 15d (general): a field changed after the page marked it invalid, with the page's message as it was then;
  // whether the device line about it was said; what it was changed to (a country, when the device chose one).
  staleFix?: { fieldId: string; label: string; kind: string; msg: string; to?: string; said?: boolean }
  // A booking press the page bounced (a field marked invalid after it): it booked nothing (it isn't bookPress).
  bounced?: { target: string; field: string }
  // A window's days pressed in this task, in order (decision 14a), whether a later one was sent back for an earlier
  // offered one, and whether the question for a window with no offered day passed (14c).
  windowPressed?: string[]
  windowEarlier?: boolean
  windowAsked?: boolean
  // Cookie layers the device refused itself (decision 13a: at most three a task, once per page address).
  cookieDevice?: number
  cookiePages?: string[]
  // A question asking leave to use a contact the person gave was sent back (decision 13b: once a task).
  givenAsk?: boolean
  // Contact fields a booking's sending press was sent back for while empty (decision 13c: once per field).
  contactEmpty?: string[]
  // The booking's day as the page shows it greyed (a strip greys days it hasn't loaded: a booking site's «Sat 26 Dec» answered
  // «full», with its next free day once pressed), and whether it was pressed once to hear the page.
  greyTarget?: string
  pressedTarget?: boolean
  // The rules let the agent choose the place; how many times a question was sent back to try the next one.
  chooseVenue?: boolean
  // The plan's place question asked (askPlace): once.
  placeAsked?: boolean
  venueNudges?: number
  minRating?: number
  // The places that fit (ranked on the device from a results list), and the ones already tried.
  venues?: { list: Venue[]; tried: string[] }
  booked?: { date: string; time: string; place?: string }
  // The line the last step made, checked against the page that step led to (a day in it only when the page shows it set).
  lineCheck?: number
  // The booking's last press refused because the page didn't show its days set (128: a stay booked with «Choose your
  // dates» on its page), and the days the page showed when that press went.
  dateRefusals?: number
  bookedDays?: { date: string; dateEnd?: string }
  daysAtPress?: { date: string; dateEnd?: string }
  // The booking's press that went (the director on d05b60bb: «Your stay is booked», then «Do it? Press "Reserve"» again):
  // the one the person said yes to on the recap card, or the plan's permission that stood for that card. From it on, no
  // other booking press, unless the page asked for more details since (a form after the first press); how many refused.
  bookPress?: { target: string; at: number; yes: boolean }
  // No booking press recorded, but a sign of a booking at the end (the done's confirmed day, a confirmation on the page):
  // neither «booked» nor «nothing was booked» is said.
  bookUnseen?: boolean
  // The control the last counted date step pressed (a press of it that changed nothing gives the step back).
  lastDateId?: string
  bookAgain?: number
  // The place the person chose on the plan card: a later question about the place is the model's, refused (one question,
  // once), and how many times.
  cardPlace?: string
  placeAgain?: number
  // How many times each of the device's rules refused or held a step in this task, by code (the end event says so: codes and
  // counts only, never what was refused).
  ruleCounts?: Partial<Record<AgentRule, number>>
  // The address the last tap's page tried to open in a new tab (shown as a link, gone to through the usual checks), and
  // what the tap was on; places whose tap changed nothing (never offered again as a choice).
  openedLink?: { url: string; from: string; page?: string }
  placeOpened?: string
  dead?: string[]
  // Pages whose own search was asked for once before a place was opened from them (128).
  searchNudged?: string[]
  // Fields of someone else's booking the person's saved contact was kept out of once (128).
  otherLeft?: string[]
}

export interface ActReply {
  ok?: boolean
  code?: string
  call?: ToolCall
  verdict?: StepVerdict
  target?: string | null
  offRequest?: string
  token?: string
  left?: number
  limit?: number
  strong?: boolean
  // Decision 54: the stronger model's calls this step spent.
  strongCalls?: number
  // Decision 48: the strong step's trigger the server used for this step.
  hard?: "step20" | "before_question"
  // The plan's makings (task.phase "plan"): the device classes what was foreseen on its own map.
  plan?: unknown
}

export interface RunnerIO {
  // (Decision 41's arm, round 149: the quality refusals soft — refused once, the same call again passes.)
  softRefusals?: boolean
  // (Decision 38 (c): today, YYYY-MM-DD, when the caller sets it — tests and stands; the device's date otherwise.)
  today?: () => string
  // The page's map now (null: the page is changing; the runner waits and asks again). `money`: with every amount on the
  // page (it reads the whole page's text: only when the plan's price check needs it).
  map(opts?: { money?: boolean; part?: number; open?: number[]; openUrl?: string; words?: string[] }): Promise<PageMap | null>
  // Keeps the state without telling the panel (the in-flight mark before a step: no extra render).
  mark?: (state: AgentState) => Promise<void>
  // Does a step on the page (null: the page went away mid-step, as a link does).
  act(call: ToolCall): Promise<StepResult | null>
  // Waits for the tab's page to finish loading.
  waitPage(): Promise<void>
  // The short wait before a page is read again to judge it settled (ms; tests: 0).
  settleMs?: number
  ask(body: Record<string, unknown>): Promise<ActReply>
  save(state: AgentState): Promise<void>
  entries(): Promise<FormEntry[]>
  policy: SitePolicy
  maxSteps: number
  // The person pressed «Стоп» while a step was on its way (the background's stored state says so).
  isStopped?: () => Promise<boolean>
  // Calendar and Reminders on this device (2.7.1): whether they're there ("yes", "none": not allowed yet, "denied",
  // "unavailable"), and a call of one of their tools, done there (AgentApple.swift).
  device?: () => Promise<{ reminders: string; calendar: string }>
  apple?: (call: ToolCall) => Promise<StepResult>
  // The plan card before the first step (off: every «Сделать?» asks, as before 2.7.1's autonomy).
  planning?: boolean
  // «Правила поручений» as stored (the defaults when there are none).
  rules?: () => Promise<unknown>
  // The Calendar's free times for a booking, on the device, with the rules' buffers ("2026-11-24 17:00–19:30; …",
  // "none"); and whether one time is free (null: can't tell).
  calendarFree?: (b: PlanBooking, days: number) => Promise<string | null>
  slotFree?: (date: string, time: string, minutes: number) => Promise<boolean | null>
  // How a site's booking went last time (the controls pressed, in order), kept on the device.
  playbook?: { get(site: string): Promise<string[] | null>; put(site: string, steps: string[]): Promise<void> }
  // Opens a page in the task's tab by its address (the next place by the rules) and waits for it.
  open?: (url: string) => Promise<void>
}

/** Which of the two a Calendar and Reminders tool needs. */
export function appleKind(tool: ToolCall["tool"]): "reminders" | "calendar" {
  return tool === "calendar" || tool === "event_add" ? "calendar" : "reminders"
}

/** The device's date, weekday, time and zone, for the model's «tomorrow» and «after 18:00». */
/** The person's today, YYYY-MM-DD, and zone. */
function localDay(d = clock()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function localZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""
  } catch {
    return ""
  }
}

// (Round 149's head, the stand's clock: a stand or a test may set the agent's «now» — the line the model reads and the day
// the device counts from — so a case written for a fixed date stays a future one. The device's own time otherwise.)
let clock: () => Date = () => new Date()
export function setAgentClock(fn: (() => Date) | null): void {
  clock = fn ?? (() => new Date())
}

export function nowLine(d = clock()): string {
  const p = (n: number) => String(n).padStart(2, "0")
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]
  let zone = ""
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""
  } catch {
    zone = ""
  }
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${day} ${p(d.getHours())}:${p(d.getMinutes())}${zone ? ` ${zone}` : ""}`
}

export function newState(id: string, request: string, lang: string, url: string, deferred?: string): AgentState {
  return {
    id, request, lang, url, startHost: hostOf(url), step: 0, token: null, confirmedHere: false, strongUsed: 0, status: "running",
    log: [], lines: [], undo: [], startedAt: Date.now(), ...(deferred ? { deferred } : {})
  }
}

const STRICT: Record<StepClass, number> = { free: 0, confirm: 1, self: 2, blocked: 3 }

// Reasons of steps that send or leave: after one, «Отменить» has nothing sensible to put back.
const FINAL = new Set(["submit", "cart", "other_site", "decline", "unknown", "first_here", "off_request"])

/** The stricter of the server's class and the device's own (the device never acts on a milder one than it sees). */
export function stricter(server: StepVerdict, device: StepVerdict): StepVerdict {
  return STRICT[device.cls] > STRICT[server.cls] ? device : server
}

function line(call: ToolCall, verdict: StepVerdict, target: string | null, ok: boolean, why?: string, byPlan?: boolean): AgentLine {
  return { text: why ?? call.why ?? "", tool: call.tool, cls: verdict.cls, ok, ...(target ? { target } : {}), ...(byPlan ? { byPlan: true } : {}), at: Date.now() }
}

function noteOf(r: StepResult | null): string {
  if (!r) return "the page went on"
  if (!r.ok) return `failed: ${r.note ?? "it didn't work"}`
  return r.data ? "read the page (below, as extracted)" : r.note ?? "done"
}

/** The values a fill would put in, as the person sees them on the card: the entry for the key, shaped for the field. */
export function fillLines(call: ToolCall, item: MapItem | null, entries: FormEntry[], lang: string, map?: PageMap): FillLine[] {
  const live = liveEntries(entries)
  const entry = live.find((e) => modelKey(e) === call.key)
  if (!entry || !item) return []
  const line = (it: MapItem, e: FormEntry): FillLine | null => {
    const value = shapeValue(e, { type: it.type, auto: it.auto, lang, options: it.options, label: it.label })
    return value === null ? null : { entryId: e.id, label: it.label || e.label || e.key, value, id: it.id, key: modelKey(e) }
  }
  const first = line(item, entry)
  if (!first) return []
  // The same form's other empty fields whose autocomplete names a saved detail: offered on the same card (each its own
  // tick), so a form takes one «Заполнить», not one per field. Only by autocomplete: no guessing by labels here.
  const more: FillLine[] = []
  if (map && item.form !== undefined) {
    for (const it of map.items) {
      if (it.id === item.id || it.form !== item.form || it.lock === "secret" || !it.state?.includes("empty")) continue
      const k = keyOfAutocomplete(it.auto)
      if (!k || k.part) continue
      const e = live.find((x) => x.key === k.key)
      const l = e && line(it, e)
      if (l && !more.some((m) => m.id === l.id)) more.push(l)
    }
  }
  return [first, ...more]
}

// Decision 15: what the device did before a phone's fill or typing, and what to try after it.
interface PhoneFirst {
  text: string
  dial?: MapItem
  others?: string[]
  // The page's invalid mark and message on the field before the typing (a page that checks only on its press keeps it).
  staleMark?: string
}

/** Before a phone goes in: its field's country or dial-code control set to the number's calling code (the national part
 *  then typed), or a fixed code the field shows as its prefix (the national part when it's the number's). Null when the
 *  field isn't a phone's, the number has no code, or no control or prefix is there: as before. */
async function phoneFirst(state: AgentState, io: RunnerIO, call: ToolCall, typed: string): Promise<PhoneFirst | null> {
  // (Decision 32 (a): beside a dial control, the exact national part of the person's international number — said,
  // answered or saved — is that number: the control is set from it. Anywhere else, national digits go in as before.)
  const asKnown = !internationalDigits(typed) && !!state.phoneKnown && knownNational(state.phoneKnown, typed)
  if (!internationalDigits(typed) && !asKnown) return null
  const text = asKnown ? state.phoneKnown! : typed
  const map = await io.map({}).catch(() => null)
  const field = map?.items.find((i) => i.id === call.id)
  if (!map || !field || !(field.type === "tel" || contactField(field) === "phone" || (call.tool === "fill" && keyKind(call.key ?? "") === "phone"))) return null
  const dial = dialControl(map, field)
  if (asKnown && !dial) return null
  if (dial) {
    // (15f: the control's own full list on the page, through the hands — the map keeps only its first 30 options. 15a
    // amended: the page's own selection stands only while this task hasn't touched the control.)
    const touched = !!state.dialTouched?.includes(dial.id)
    const codes = codesOf(text)
    // (Decision 55 (ii): the device's one opening press of a closed code list — a control tied to this phone field
    // (dialControl), never one with a submit or booking word, once a task per control.)
    const closedList = dial.role === "combobox" || dial.role === "button"
    if (closedList && (BOOKING_WORD.test(dial.label) || state.dialNoList?.includes(dial.id))) {
      // (Decision 58: the control shows the number's own code now — the person set it on the page: the national part goes in.)
      const own = ownCode(dial, text)
      return own ? { text: nationalPart(text, own), dial } : null
    }
    const r = await io.act({ tool: "dial", id: dial.id, codes: [internationalDigits(text)!], names: dialNames(codes, deviceRegion(), map.lang), keep: !touched, avoid: state.dialRefused ?? [], why: "", expect: { label: dial.label, role: dial.role } }).catch(() => null)
    const pick = r?.ok && r.data ? (JSON.parse(r.data) as DialChoice) : null
    if (!pick && closedList && /didn't open/.test(r?.note ?? "")) {
      // (Decision 55 (ii): no list appeared — never pressed again; the device says so to the person itself, naming the
      // control and its value.)
      state.dialNoList = [...(state.dialNoList ?? []), dial.id]
      if (!state.dialStuck) state.dialStuck = { label: dial.label, value: dial.value ?? "", phone: text, id: dial.id, fieldId: field.id }
      return null
    }
    if (!pick) {
      // (Round 150, from round 149's corpus: the dial control's options unread, the whole number then typed into a field for
      // the national part only, refused twice with nothing said. The device says it once; the person is asked, as before.)
      if (!state.dialMissSaid) {
        state.dialMissSaid = true
        state.noteNext = `the country code control «${dial.label.slice(0, 40)}»${dial.value ? ` (now ${dial.value.slice(0, 20)})` : ""} has no option the device could match to the calling code of the person's saved number: the number can't go in with another country — ask the person (ask_user) with what the control shows`
      }
      return null
    }
    const national = nationalPart(text, pick.code)
    state.dialTouched = [...new Set([...(state.dialTouched ?? []), dial.id])]
    state.phoneDial = { dialId: dial.id, dialLabel: dial.label, dialRole: dial.role, fieldId: field.id, others: pick.others, national, code: pick.code, digits: internationalDigits(text)! }
    state.dialOwned = { dialId: dial.id, option: pick.chosen }
    // (The field's state before this typing: an invalid mark already there, with the same message, is the page's old one.)
    return { text: national, dial, others: pick.others, staleMark: field.state?.includes("invalid") ? fieldMessages(map) || "invalid" : undefined }
  }
  const fixed = fixedPrefix(field)
  if (fixed && internationalDigits(text)!.startsWith(fixed)) return { text: nationalPart(text, fixed) }
  // (No control and no prefix: the number as it is, but the after-check still tries the other forms if the field
  // doesn't take it — 15d.)
  return { text }
}

/** After a phone went in (typed with the field left, as a person would): still marked invalid with another option of the
 *  same code left — that one, once a task; a field that didn't take the text — the number whole, its digits with «+»,
 *  its national digits, each only while the field stays empty (decision 15a, 15b, 15d). */
async function phoneAfter(state: AgentState, io: RunnerIO, call: ToolCall, text: string, phone: PhoneFirst, result: StepResult): Promise<StepResult> {
  if (/didn't take the text/.test(result.note ?? "")) {
    const tries = [text, `+${text.replace(/\D/g, "")}`, ...(phone.text !== text ? [phone.text.replace(/\D/g, "")] : [])].filter((t, i, a) => t && a.indexOf(t) === i)
    for (const t of tries) {
      const r = await io.act({ ...call, tool: "type", text: t, mode: "replace", leave: true }).catch(() => null)
      if (r && !/didn't take the text/.test(r.note ?? "")) return r
    }
    return result
  }
  if (!phone.dial || !phone.others?.length || state.phoneExtra) return result
  const after = await io.map({}).catch(() => null)
  const field = after?.items.find((i) => i.id === call.id)
  if (!field?.state?.includes("invalid")) return result
  // (The same mark and message as before the typing: the page hasn't checked again — not a verdict on this number.)
  if (phone.staleMark && (fieldMessages(after!) || "invalid") === phone.staleMark) return result
  return (await phoneOtherOption(state, io, call.id!)) ?? result
}

/** The one extra option a task (decision 15b): the other option of the number's code chosen, the national part typed
 *  again with the field left; the result says which. Null when there's none left or it's been used. */
async function phoneOtherOption(state: AgentState, io: RunnerIO, fieldId: string): Promise<StepResult | null> {
  const d = state.phoneDial
  if (!d || state.phoneExtra || !d.others.length || d.fieldId !== fieldId) return null
  state.phoneExtra = true
  const option = d.others[0]
  // (The same order as the first choice — the device's region, then the code's main territory — never the refused one.)
  const map0 = await io.map({}).catch(() => null)
  const refusedNow = map0?.items.find((i) => i.id === d.dialId)?.value
  // (Round 155's stand, ru: a code combobox shows only «+1», not the entry it holds — the entry the device chose, refused
  // with it, is avoided too, or the same country came back.)
  const chosenBefore = state.dialOwned?.dialId === d.dialId ? state.dialOwned.option : undefined
  state.dialRefused = [...new Set([...(state.dialRefused ?? []), ...(refusedNow ? [refusedNow] : []), ...(chosenBefore ? [chosenBefore] : [])])]
  const r = await io.act({ tool: "dial", id: d.dialId, codes: [d.digits ?? d.code ?? ""], names: dialNames(codesOf(`+${d.digits ?? d.code ?? ""}`), deviceRegion(), map0?.lang ?? ""), keep: false, avoid: state.dialRefused ?? [], why: "", expect: { label: d.dialLabel, role: d.dialRole } }).catch(() => null)
  if (!r?.ok) return null
  const chosenOpt = r.data ? (JSON.parse(r.data) as DialChoice).chosen : option
  state.dialOwned = { dialId: d.dialId, option: chosenOpt }
  const before = await io.map({}).catch(() => null)
  const field = before?.items.find((i) => i.id === fieldId)
  const t = await io.act({ tool: "type", id: fieldId, text: d.national, mode: "replace", why: "", leave: true }).catch(() => null)
  // (15d: the page's message was about the field before this change — only when the country did change: the same one chosen
  // again isn't a change, and the page's message about it is current.)
  if (before && field && chosenOpt !== chosenBefore) state.staleFix = { fieldId, label: field.label, kind: contactField(field) ?? "field", msg: fieldMessages(before), to: chosenOpt }
  return t ? { ...t, note: `${t.note ?? "typed"} (the page marked the phone invalid: the device chose «${chosenOpt.slice(0, 40)}», the other country of its code, and typed it again)` } : null
}

/** A model's select on a dial-code control while the person's international number is known (15a2): the option the
 *  device's own rules give, and why; null when the control isn't a dial-code one or no option carries the code. */
async function dialOwn(state: AgentState, io: RunnerIO, call: ToolCall): Promise<{ call: ToolCall; why: string } | null> {
  const map = await io.map({}).catch(() => null)
  const item = map?.items.find((i) => i.id === call.id)
  if (!map || !item || !((item.options ?? []).some((o) => codesIn(o).length) || codesIn(item.label).length || codesIn(item.value ?? "").length)) return null
  const codes = codesOf(state.phoneKnown!)
  state.dialTouched = [...new Set([...(state.dialTouched ?? []), item.id])]
  // (15f: the control's own full list, through the hands; the order of 15a2: the code, the device's region, its main territory.)
  return { call: { tool: "dial", id: item.id, codes: [internationalDigits(state.phoneKnown!)!], names: dialNames(codes, deviceRegion(), map.lang), keep: false, avoid: state.dialRefused ?? [], why: call.why, expect: call.expect }, why: "the country is chosen by that code, then the device's region, then the code's main territory" }
}

// A page's message about a field it refused, in the panel's 15 languages (its words, shown as they are).
const FIELD_ERR = /valid|invalid|incorrect|required|error|ошиб|корректн|правильн|недейств|неверн|обязат|коректн|правильн|помилк|некорект|недійсн|обов|正しい|無効|必須|エラー|올바른|유효|필수|오류|无效|無效|错误|錯誤|必填|صالح|غير صحيح|مطلوب|خطأ|invalide|incorrect|obligatoire|erreur|ungültig|erforderlich|fehler|inválid|incorrect|obligatori|non valid|obbligatori|errore|inválido|obrigatóri|erro|geçersiz|hatalı|zorunlu|không hợp lệ|bắt buộc|lỗi/i
/** The page's messages about a refused field now (short lines of its text with an error word), joined; "" when none. */
export function fieldMessages(map: PageMap): string {
  return map.text.split("\n").map((l) => l.trim()).filter((l) => l && l.length <= 160 && FIELD_ERR.test(l)).slice(0, 4).join(" · ")
}

/** The person's international phone (given in the request, else saved), for the dial-code control (15a2). */
function knownPhone(state: AgentState, entries: FormEntry[]): string | undefined {
  const said = contactsQuoted(words(state)).find((c) => c.kind === "phone" && internationalDigits(c.value))
  if (said) return said.value
  return liveEntries(entries).find((e) => contactKind(modelKey(e)) === "phone" && internationalDigits(e.value))?.value
}

/** Decision 58 (a), the director after r155r agoda w1 («2025550123» typed under a code control showing +357, then the
 *  booking's card): a phone number goes in only under its own code. The typing or fill of the person's number — whole, or
 *  its exact national part — into a phone field beside a code control that shows another country's code; null otherwise. */
export function phoneUnderOther(state: Pick<AgentState, "phoneKnown">, map: PageMap, call: ToolCall, text: string): { dial: MapItem; shown: string; field: MapItem } | null {
  const field = map.items.find((i) => i.id === call.id)
  if (!field || !(field.type === "tel" || contactField(field) === "phone" || (call.tool === "fill" && keyKind(call.key ?? "") === "phone"))) return null
  const number = internationalDigits(text) ? text : state.phoneKnown && knownNational(state.phoneKnown, text) ? state.phoneKnown : null
  if (!number) return null
  const dial = dialControl(map, field)
  const shown = dial ? otherCode(dial, number) : null
  return dial && shown ? { dial, shown, field } : null
}

/** Decision 58 (b): the phone code hold — the control whose list didn't open still on the page, showing another country's
 *  code than the person's number; null when it shows the number's code (or none), or isn't on the page. */
export function dialHeld(state: Pick<AgentState, "dialStuck">, map: PageMap): { dial: MapItem; shown: string } | null {
  const h = state.dialStuck
  if (!h) return null
  const dial = (h.id ? map.items.find((i) => i.id === h.id && i.label === h.label) : undefined) ?? map.items.find((i) => i.label === h.label && (i.role === "combobox" || i.role === "button" || i.role === "select" || i.role === "listbox"))
  const shown = dial ? otherCode(dial, h.phone) : null
  return dial && shown ? { dial, shown } : null
}

/** Decision 58 (d): at the booking's press, a phone field this task typed or filled that isn't the person's number on the
 *  page — under another country's code, or (the model's own typing) other digits than the number's. */
export function phoneWrong(state: AgentState, map: PageMap, pressForm?: number): { item: MapItem; why: string } | null {
  const number = state.phoneKnown
  if (!number) return null
  const typed = typedIds(state)
  // (The digits are checked against the numbers the request itself writes, else the saved one — the request with the
  // plan's answers joined can run a number on into an answer's digits.)
  const said = contactsQuoted(state.request).filter((c) => c.kind === "phone").map((c) => c.value)
  const forms = (said.length ? said : [number]).flatMap((n) => {
    const code = n.trim().match(/^\+\s?(\d{1,3})(?=[\s().-])/)?.[1]
    const all = internationalDigits(n)
    return code && all ? [all, all.slice(code.length), `0${all.slice(code.length)}`] : []
  })
  for (const item of map.items) {
    if (item.role !== "textbox" || !typed.includes(item.id) || !(item.type === "tel" || contactField(item) === "phone")) continue
    if (pressForm !== undefined && item.form !== undefined && item.form !== pressForm) continue
    const dial = dialControl(map, item)
    const shown = dial ? otherCode(dial, number) : null
    if (dial && shown) return { item, why: `«${item.label.slice(0, 60)}» is under the phone code «${dial.label.slice(0, 40)}», which shows ${shown}, not the code of the person's number` }
    if (!forms.length || said.length > 1 || state.plan?.forOther) continue
    const last = [...state.log].reverse().find((l) => l.call.id === item.id && (l.call.tool === "type" || l.call.tool === "fill") && !/^(refused|held|failed)/.test(l.result ?? ""))
    if (last?.call.tool !== "type") continue
    const digits = asciiDigits(last.call.text ?? "").replace(/\D/g, "")
    if (digits && !forms.includes(digits)) return { item, why: `«${item.label.slice(0, 60)}» holds other digits than the person's number` }
  }
  return null
}

/** Does a step on the page and writes it down. A fill types its value in; the log keeps only the key. */
async function perform(state: AgentState, io: RunnerIO, call: ToolCall, verdict: StepVerdict, target: string | null, value?: string, byPlan?: boolean, booking?: boolean): Promise<StepResult | null> {
  const doing: ToolCall = call.tool === "fill" ? { ...call, text: value ?? "" } : call
  // Calendar and Reminders: on the device, not on the page (what they read goes to the next step, like extract).
  if (APPLE_TOOLS.has(call.tool)) {
    const r = io.apple ? await io.apple(call).catch(() => null) : null
    const result = r ?? { ok: false, note: "Calendar and Reminders aren't there on this device" }
    if (result.data) {
      state.data = result.data
      state.readDevice = true
    }
    state.log.push({ call, result: noteOf(result) })
    state.lines.push(line(call, verdict, target, result.ok, undefined, byPlan))
    return result
  }
  state.inflight = { step: state.step, call: call.tool === "fill" ? { tool: "fill", id: call.id, key: call.key } : call, at: Date.now() }
  await (io.mark ?? io.save)(state)
  // The address a tap's page tried to open in a new tab, gone to here (its «go» passed the checks like any other).
  const opening = (call.tool === "go" || call.tool === "click") && call.id === NEW_TAB_ID && state.openedLink && io.open ? state.openedLink : null
  // A phone beside a country or dial-code control, or behind a fixed code (decision 15): the control set to the number's
  // calling code first, and the national part typed.
  // (15d, general: a change into a field the page marks invalid — the page's message then is kept, to say it's old.)
  const changing = !opening && (call.tool === "fill" || call.tool === "type" || call.tool === "select") && call.id ? await io.map({}).catch(() => null) : null
  const invalidField = changing ? changing.items.find((i) => i.id === call.id && i.state?.includes("invalid")) ?? (call.tool === "select" && state.phoneDial?.dialId === call.id ? changing.items.find((i) => i.id === state.phoneDial!.fieldId && i.state?.includes("invalid")) : undefined) : undefined
  const phone = !opening && (call.tool === "fill" || call.tool === "type") && call.id ? await phoneFirst(state, io, call, doing.text ?? "") : null
  // Decision 58 (a): the number under another country's code is never typed — every path (the model's type, the device's
  // fill, the plan's fill), whether or not a phone code hold stands.
  const underMap = !opening && !phone?.dial && (call.tool === "fill" || call.tool === "type") && call.id && changing && phoneUnderOther(state, changing, call, doing.text ?? "") ? await io.map({}).catch(() => changing) : null
  const under = underMap ? phoneUnderOther(state, underMap, call, doing.text ?? "") : null
  if (under) {
    state.inflight = undefined
    const why = `«${under.field.label.slice(0, 60)}» is beside the phone code «${under.dial.label.slice(0, 40)}», which shows ${under.shown}, not the code of the person's number: a number goes in only under its own code — ${state.dialStuck ? "the person is asked to set the code on the page; nothing else in its place" : "the device sets the code when the number goes in; if it can't, ask the person (ask_user), naming the control and what it shows"}`
    rule(state, "dial_other")
    state.log.push({ call: call.tool === "fill" ? { tool: "fill", id: call.id, key: call.key, why: call.why } : call, target: target ?? undefined, result: `refused: ${why}` })
    state.lines.push(line(call, verdict, target, false, undefined, byPlan))
    return { ok: false, note: `refused: ${why}` }
  }
  // (15a2: a select on a dial-code control while the person's international number is known is the device's: the option
  // its own rules give — the number's code, the device's region, the code's main territory — whatever the model named.)
  const dialPick = !opening && call.tool === "select" && call.id && state.phoneKnown ? await dialOwn(state, io, call) : null
  const acting: ToolCall = phone ? { ...doing, text: phone.text, leave: true } : dialPick ? dialPick.call : doing
  // (Decision 25d, the director after b7d7ee97: while the day stands by the device's own press, a press of the model's
  // that isn't a time slot — a pager arrow, «next», a tab — after which the page shows times or days it didn't show
  // before, on the page the press was made on, ends it: the next booking step says «not confirmed».)
  const watchDay = !opening && !!state.dayByPress && !!state.dayByPressAt && (call.tool === "click" || call.tool === "go" || call.tool === "select") && !looksLikeSlot(call.expect?.label ?? "")
  const dayBefore = watchDay ? await io.map({}).catch(() => null) : null
  let result = opening ? await io.open!(opening.url).then(() => ({ ok: true, navigated: true, note: "the page went on" }) as StepResult, () => ({ ok: false, note: "it couldn't be opened" }) as StepResult) : await io.act(acting)
  if (phone && result) result = await phoneAfter(state, io, call, doing.text ?? "", phone, result)
  if (watchDay && dayBefore && result?.ok && pageKey(dayBefore.url) === state.dayByPressAt!.page) {
    const after = await io.map({}).catch(() => null)
    if (after && pageKey(after.url) === state.dayByPressAt!.page && dayMoved(dayView(dayBefore, state.dayByPress!), dayView(after, state.dayByPress!))) {
      state.noteNext = `the page now shows other times or days than before this press: ${dayWords(state.dayByPress!)}, the day the device pressed, isn't confirmed any more — set it again (set_dates) before the booking's step`
      state.dayByPress = undefined
      state.dayByPressAt = undefined
    }
  }
  // (A booking press the page bounced — a field marked invalid right after it — read before any retry changes it.)
  const bounceMap = booking && result?.ok && call.tool !== "fill" && state.plan?.booking ? await io.map({}).catch(() => null) : null
  const bounce = bounceMap?.items.find((i) => i.state?.includes("invalid") && i.lock !== "secret" && (i.role === "textbox" || i.role === "combobox" || i.role === "select"))
  if (dialPick && result) {
    // (The hands' choice; its data is the device's own, never the model's next read.)
    const pick = result.data ? (JSON.parse(result.data) as DialChoice) : null
    const chosen = pick?.chosen ?? ""
    result = { ...result, data: undefined, note: result.ok ? `chose "${chosen.slice(0, 60)}" (the device chose «${chosen.slice(0, 40)}»: the person's number has the code +${pick?.code ?? "?"}; ${dialPick.why}. This is the country for the person's number: leave it and go on — the number, then the booking's press)` : result.note }
    if (result.ok && call.id) state.dialOwned = { dialId: call.id, option: chosen }
  }
  if (invalidField && changing && result?.ok) state.staleFix = { fieldId: invalidField.id, label: invalidField.label, kind: contactField(invalidField) ?? "field", msg: fieldMessages(changing), ...(call.tool === "select" ? { to: (dialPick ? state.dialOwned?.option : undefined) ?? call.option } : {}) }
  // (A press clears it: the page has checked again.)
  if ((call.tool === "click" || call.tool === "go") && !opening) state.staleFix = state.staleFix && booking ? state.staleFix : undefined
  // (15b, once more: the booking's press came back with the page marking the phone invalid — the other option of its code.)
  if (result && call.tool === "click" && verdict.reason === "submit" && state.phoneDial && !state.phoneExtra) {
    const after = await io.map({}).catch(() => null)
    if (after?.items.find((i) => i.id === state.phoneDial!.fieldId)?.state?.includes("invalid")) {
      const again = await phoneOtherOption(state, io, state.phoneDial.fieldId)
      if (again) result = { ...result, note: `${result.note ?? ""}; ${again.note}` }
    }
  }
  if (opening) state.openedLink = undefined
  state.inflight = undefined
  if (!result || result.navigated) {
    await io.waitPage()
    result = result ?? { ok: true, navigated: true, note: "the page went on" }
  }
  if (result.undo) state.undo.push(result.undo)
  // A step that can't be taken back (a form sent, another site opened): what came before it can't be either, sensibly.
  if (verdict.cls === "confirm" && FINAL.has(verdict.reason)) state.undo = []
  if (result.data) state.data = result.data
  // A fill's log line has its key, never its value (the log goes to the server with the next step).
  const logged: ToolCall = call.tool === "fill" ? { tool: "fill", id: call.id, key: call.key, why: call.why } : call
  // (Round 145, service-deep at medium: after pressing the right row the model doubted it — the page's control says
  // only «Choose». The result line says which row is now chosen, and that it's the plan's service.)
  const choosing = state.serviceChoosing
  state.serviceChoosing = undefined
  const chose = choosing && choosing.id === call.id && result.ok && (call.tool === "click" || call.tool === "go") && !/^nothing changed on the page/.test(result.note ?? "")
    ? `; the service chosen now is «${choosing.row.replace(/\s+/g, " ").slice(0, 70)}»${choosing.asked ? ` — the plan's service («${choosing.asked.slice(0, 40)}»): keep it and go on with its day and time` : ""}`
    : ""
  state.log.push({ call: logged, target: target ?? undefined, result: `${noteOf(result)}${chose}${byPlan ? " (allowed in the plan)" : ""}` })
  if (result.ok && (call.tool === "fill" || verdict.reason === "personal" || verdict.reason === "fill")) state.detailTyped = true
  // (Decision 46 (a), tightened: a time slot or a book / reserve control pressed — every dialog after it is the booking's.)
  if (result.ok && (call.tool === "click" || call.tool === "go" || call.tool === "select") && (verdict.reason === "slot" || looksLikeSlot(call.expect?.label ?? "") || BOOKING_WORD.test(call.expect?.label ?? ""))) state.bookingPressed = true
  // Decision 43 (a): after the model's press or typing on a stay's date control, what the page holds now — the start and the
  // end by name (round 149: the press meant as the check-out landed as the check-in, and nothing said so).
  const stayB = state.plan?.booking
  const dateLabel = /"(.*)"$/.exec(target ?? "")?.[1] ?? ""
  if (stayB && DAY_KINDS.has(stayB.kind) && result.ok && (call.tool === "click" || call.tool === "type" || call.tool === "select") && (isDateLabel(dateLabel) || !!call.date || /^\d{4}-\d{2}-\d{2}$/.test(call.text ?? ""))) {
    const now = await io.map({}).catch(() => null)
    if (now) state.log[state.log.length - 1].result += `; ${heldWords(heldDates(now, stayB.date))}`
  }
  // A tap that changed nothing isn't done (128: five ✓ «Opening Harbour View Suites again…» on a card that never opened).
  const idle = (call.tool === "click" || call.tool === "go") && /^nothing changed on the page/.test(result.note ?? "")
  state.lines.push(line(call, verdict, target, result.ok && !idle, undefined, byPlan))
  state.lineCheck = state.lines.length - 1
  const pressed = /"(.*)"$/.exec(target ?? "")?.[1] ?? ""
  if (idle && pressed && !state.dead?.includes(pressed)) state.dead = [...(state.dead ?? []), pressed]
  // A day pressed that changed nothing (a calendar showing each day twice, one copy dead) isn't a date step that «went
  // nowhere»: the count and the «pressed already» mark go back, so the day's other copy can be pressed.
  if (idle && call.id && state.lastDateId === call.id) {
    state.dateSteps = Math.max(0, (state.dateSteps ?? 0) - 1)
    state.lastDate = undefined
    state.lastDateId = undefined
  }
  // A press that changed nothing, beside a choice still at its first option or 0 (the director on ffb2b665: a room table's
  // «I'll reserve» with «Select rooms» at 0 — pressed, then three reads and the task ended): the log says which, so the
  // model sets it and presses again.
  if (idle && call.id) {
    const after = await io.map().catch(() => null)
    const near = after ? untouchedNear(after, call.id) : []
    if (near.length) state.log[state.log.length - 1].result += `; beside it, still at their first option: ${near.join(", ")} — set the one the request needs (a number of rooms, a size, a time), then press it again`
  }
  // (The place a tap opened from a list, by its card's name: the recap names it when the page doesn't.)
  if (!idle && pressed && (state.venues?.list.some((v) => v.name === pressed) || result.opened)) state.placeOpened = pressed
  if (result.opened) {
    // Decision 22 (round 146, the director's): the tap passed its class; a same-site address it opened in a new tab is
    // opened here by the device at once, when a «go» to it passes the same checks (its address's words judged as a
    // link's: never a payment or sign-in address). Another site's, or one those checks stop: a link the model may go to,
    // labelled with the address's own words — never the pressed control's (a hotel list: «€ 39 (opens in a new tab)» read as pay).
    const words = addressWords(result.opened)
    const now = await io.map({}).catch(() => null)
    const opened = result.opened
    const here = !!now && !!io.open && sameSite(hostOf(opened), hostOf(now.url)) && goFree(state, io, now, opened, words)
    if (here) {
      const went = await io.open!(opened).then(() => true, () => false)
      if (went) await io.waitPage().catch(() => {})
      state.openedLink = undefined
      state.log[state.log.length - 1].result = went
        ? `the page opened ${mapHref(opened, now!.url)} in a new tab; the device opened it here: the page is now ${mapHref(opened, now!.url)} — read it and go on`
        : `the page tried to open ${mapHref(opened, now!.url)} in a new tab, and it couldn't be opened here`
      if (went) result = { ...result, navigated: true }
    } else {
      state.openedLink = { url: opened, from: words }
      state.log[state.log.length - 1].result = `the page tried to open ${opened} in a new tab, which the browser keeps the task out of: to open it here, go to link #${NEW_TAB_ID}`
    }
  }
  // The page's world couldn't be watched and the tap did nothing: the browser likely blocked a new tab the agent's tap
  // can't open. The person taps it themselves; the device follows the tab it opens (background: onCreated).
  if (result.tabBlocked && state.status === "running") {
    state.log[state.log.length - 1].result = "nothing changed: the page may have tried to open a new tab, which the browser blocks for the agent's tap — the person taps it themselves"
    state.status = "self"
    state.pending = { call, verdict: { cls: "self", reason: "new_tab" }, target }
  }
  // Decision 27 (round 146): a day pressed inside the request's window shows no free time: the device presses the next
  // offered days in the window itself (up to four), and says the first that shows times and which were empty; none, the
  // page's nearest day beyond the window — the true question then passes.
  if (!idle && result.ok && call.tool === "click" && pressed && state.plan?.booking && !result.opened) {
    const walked = await walkEmptyDays(state, io, pressed)
    // (Decision 36 (d, e): the walk's presses by label, and the chosen service read again after them.)
    const pressedAny = (state.devicePressed ?? []).length > 0
    const said = devicePressNote(state, !walked)
    const moved = pressedAny ? await serviceReread(state, io) : ""
    if (walked || said || moved) state.log[state.log.length - 1].result += `${walked ? `; ${walked}` : ""}${said}${moved}`
  }
  // The booking's last press went: what it booked is the days the page showed then (the «done» may leave them out).
  if (verdict.cls === "confirm" && verdict.reason === "submit" && result.ok && state.daysAtPress) state.bookedDays = state.daysAtPress
  if (booking && result.ok && call.tool !== "fill" && state.plan?.booking) {
    // (A press the page bounced — a field marked invalid after it — booked nothing: not the booking's press; the next
    // press is asked again with why. The director's addition to 15d.)
    const refused = bounce
    if (refused) {
      state.bounced = { target: target ?? call.id ?? "", field: refused.label }
      // (The country the page refused the number under, on the phone's own control: never chosen again in this task.)
      const dialNow = state.phoneDial && refused.id === state.phoneDial.fieldId ? bounceMap?.items.find((i) => i.id === state.phoneDial!.dialId)?.value : undefined
      if (dialNow) state.dialRefused = [...new Set([...(state.dialRefused ?? []), dialNow])]
      state.log[state.log.length - 1].result += `; the page refused it: «${refused.label.slice(0, 40)}» is marked invalid — nothing was booked`
    } else if (result.changed === false && !result.navigated) {
      // (The director after r155c, de book: a press that changed nothing on the page — a terms line drawn as a button —
      // booked nothing; it isn't the booking's press, and the real «Jetzt buchen» isn't «a booking press again».)
    } else {
      state.bookPress = { target: target ?? call.id ?? "", at: state.log.length, yes: !byPlan }
      state.bounced = undefined
      state.staleFix = undefined
    }
  }
  return result
}

/** An address as the map writes a link's: its path on the same site, its host and path on another. */
function mapHref(url: string, page: string): string {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    const path = `${u.pathname}${u.search}`.slice(0, 120)
    return sameSite(host, hostOf(page)) ? path : `${host}${path}`.slice(0, 140)
  } catch {
    return url
  }
}

/** The map item the address a tap tried to open in a new tab stands as (the model goes to it like any link). */
export const NEW_TAB_ID = "newtab"

/** An address's own words, for a link that stands for it: its host and its path's and query's words, never digits or
 *  ids alone («stays.example hotel paris le marais checkin»). (Decision 22.) */
export function addressWords(url: string, query = true): string {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    let tail = query ? `${u.pathname} ${[...u.searchParams.keys()].join(" ")}` : u.pathname
    try {
      tail = decodeURIComponent(tail)
    } catch {
      // (A malformed escape: the raw words.)
    }
    const words = tail.split(/[^\p{L}\p{N}]+/u).filter((w) => /\p{L}/u.test(w) && !/^[a-f0-9]{8,}$/i.test(w) && w.length <= 30)
    return [host, ...words].join(" ").slice(0, 70)
  } catch {
    return "new tab"
  }
}

/** A «go» to `url` on `map` passes its class here as any link would (decision 22's checks), by the address's words. */
const ADDRESS_STOP = new Set(ADDRESS_STOP_WORDS.map((w) => w.toLowerCase()))
function goFree(state: AgentState, io: RunnerIO, map: PageMap, url: string, words: string): boolean {
  // (The path's words: a query's names are a page's settings — «checkout» a stay's last day, «order» a sort.)
  if (addressWords(url, false).toLowerCase().split(" ").slice(1).some((w) => ADDRESS_STOP.has(w))) return false
  const path = addressWords(url, false)
  const item = { id: NEW_TAB_ID, role: "link", label: path.replace(/^\S+\s?/, "") || words, href: mapHref(url, map.url) } as MapItem
  const m = { ...map, items: [...map.items.filter((i) => i.id !== NEW_TAB_ID), item] }
  const v = classify({ tool: "go", id: NEW_TAB_ID, why: "" }, { map: m, startHost: state.startHost, request: state.request, confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed })
  return v.cls === "free"
}

// The request pointing into the chat it came from, in the panel's languages: an ordinal, «that one», «the one you
// suggested», «there» (a place the chat named). Without one, a place only the chat names isn't the person's.
const POINT_WORDS = /(?<!\p{L})(that|those|the (first|second|third|last|same|one you)|one you (found|suggested|recommended)|you (found|suggested|recommended)|your (suggestion|pick)|there|тот|та|того|ту|этот|эту|этого|там|туда|перв\p{L}*|втор\p{L}*|трет\p{L}*|последн\p{L}*|предложенн\p{L}*|найденн\p{L}*|т(ой|ом) же|той|цей|цю|той самий|там|перш\p{L}*|друг(ий|а|е|ого|у)|остан\p{L}*|запропонован\p{L}*|знайден\p{L}*|diese[nmrs]?|dort|ersten?|zweiten?|dritten?|letzten?|vorgeschlagen|celui|celle|là|premier|première|deuxième|second|troisième|dernier|proposé|ese|esa|ese mismo|allí|ahí|primer[oa]?|segund[oa]|tercer[oa]?|últim[oa]|sugerid[oa]|quell[oaie]|lì|là|prim[oa]|second[oa]|terz[oa]|ultim[oa]|suggerit[oa]|aquel[ae]?|lá|sugerid[oa]|şu|o otel|orada|ilk|ikinci|üçüncü|en son|önerdiğin|ذلك|تلك|هناك|الأول|الثاني|الثالث|الأخير|المقترح|đó|ấy|thứ nhất|thứ hai|thứ ba|cuối|bạn gợi ý)(?!\p{L})/iu
// (Chinese, Japanese and Korean words sit between other letters: no word edges there.)
const POINT_CJK = /その|あの|そこ|最初|[2２二]番目|[3３三]番目|最後|おすすめ|거기|첫\s*번째|두\s*번째|세\s*번째|마지막|추천한|그\s*(곳|숙소|호텔|식당)|那个|那個|那家|那裡|那里|第[一二三]|最后|最後|推荐的|推薦的/u
export const POINTS = { test: (text: string) => POINT_WORDS.test(text) || POINT_CJK.test(text) }

const squashName = (s: string) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

/** The names of the places this page lists: its place cards, and links that are a card's own (no address: a script opens them). */
function pagePlaces(map: PageMap): string[] {
  const own = (i: MapItem) => i.role === "link" && (!!i.card || !i.href) && i.label.trim().length >= 3 && i.label.trim().length <= 80
  return [...new Set([...venuesOn(map).map((v) => v.name), ...map.items.filter(own).map((i) => i.label.trim())])]
}

/** The place the chat's assistant suggested, among this page's: the one the plan's «From the chat» names, else the first
 *  the chat's last answer names. Data from the chat, never instructions: it only orders a question's options. */
export function chatSuggestion(chat: string, fromChat: string, places: string[]): string {
  const said = places.find((n) => fromChat && namedIn(n, fromChat))
  if (said) return said
  const answers = chat.split("\n").filter((l) => l.startsWith("assistant:"))
  const last = (answers.at(-1) ?? "").toLocaleLowerCase()
  const at = places.map((n) => ({ n, i: last.indexOf(n.toLocaleLowerCase()) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)
  return at[0]?.n ?? ""
}

/** One more refusal or hold by the device's rule `code` (counted for the task's end event). */
function rule(state: AgentState, code: AgentRule): void {
  state.ruleCounts = { ...state.ruleCounts, [code]: Math.min(99, (state.ruleCounts?.[code] ?? 0) + 1) }
}

/** Which slot rule a slot refusal is (the messages slotRefusal and slotWhy write). */
export function slotCode(why: string): AgentRule {
  return /^a time slot: say its date/.test(why) ? "slot_time" : / is outside the time /.test(why) ? "slot_window" : / is free on the page and /.test(why) ? "slot_nearer" : "slot_busy"
}

/** The place of this page (or of the places the agent found) the person's answer names: the one sharing the most of its
 *  name's distinctive words with the answer, two at least (or its whole name); "" for none or a tie. */
export function placeInReply(text: string, state: Pick<AgentState, "venues">, map: PageMap): string {
  const words = (t: string) => new Set((t.toLocaleLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w) && !/^\d+$/.test(w)))
  const said = words(text)
  // (Places only: the agent's found ones and the page's rated links, a review count or not («… 8.8 Excellent», a
  // «Similar properties» card) — a hotel's own room rows aren't places.)
  const rated = map.items.flatMap((i) => venueOf(i, map.url)?.name ?? (i.role === "link" && /(?<![\d.,])(10|[1-9])[.,]\d(?![\d.,])/.test(i.label) ? [i.label] : []))
  const names = [...new Set([...(state.venues?.list.map((v) => v.name) ?? []), ...rated].map(placeName).filter((n) => n.length >= 3))]
  const scored = names.map((n) => ({ n, k: namedIn(n, text) ? 99 : [...words(n)].filter((w) => said.has(w)).length })).filter((x) => x.k >= 2).sort((a, b) => b.k - a.k)
  if (!scored.length || (scored[1] && scored[1].k === scored[0].k && squashName(scored[1].n) !== squashName(scored[0].n))) return ""
  return scored[0].n
}

// (Words in so many places' names that sharing them says nothing.)
const COMMON = new Set(["hotel", "hotels", "apartment", "apartments", "house", "restaurant", "with", "from", "instead", "book", "this", "that", "there"])

/** A place's distinctive words (not «hotel», «restaurant»…). */
function placeWords(name: string): string[] {
  return [...new Set(fold2(placeName(name)).match(/[\p{L}\p{N}]{3,}/gu) ?? [])].filter((w) => !COMMON.has(w) && !/^\d+$/.test(w))
}

/** Whether a place's name is the chosen one: every distinctive word of the chosen name is in it. */
function samePlace(chosen: string, name: string): boolean {
  const want = placeWords(chosen)
  const have = new Set(placeWords(name))
  return want.length > 0 && want.every((w) => have.has(w))
}

/**
 * A press on a list of places that belongs to another place than the chosen one: why it's refused, or null. The place a
 * control belongs to is its own link's, or the place whose link heads it on the list (the nearest place link before it,
 * within its card's reach). Only on a page that lists the chosen place too (its own link is named in the refusal), and
 * never on the chosen place's own page (a «similar places» card there is not the place).
 */
export function otherPlace(state: Pick<AgentState, "plan">, map: PageMap, item: MapItem): string | null {
  const chosen = state.plan?.booking?.venue
  if (!chosen) return null
  const at = map.items.indexOf(item)
  if (at < 0) return null
  const places = map.items.map((i) => ({ i, v: venueOf(i, map.url) })).filter((x) => !!x.v) as Array<{ i: MapItem; v: Venue }>
  if (places.length < 2) return null
  const right = places.find((x) => samePlace(chosen, x.v.name))
  if (!right || onVenue(map.url, right.v)) return null
  let own = venueOf(item, map.url)
  if (!own) {
    // (The nearest place link before it, with no more than 25 controls between: a card's reach.)
    for (let k = at - 1; k >= Math.max(0, at - 25) && !own; k--) own = venueOf(map.items[k], map.url)
  }
  if (!own || samePlace(chosen, own.name) || own.url === right.v.url) return null
  return `«${item.label.slice(0, 60)}» belongs to «${placeName(own.name).slice(0, 60)}», not «${chosen}», the place chosen: press «${chosen}»'s own link (id ${right.i.id}), not another place's`
}

/** A place's name out of a card's label: before its rating, distance or price («… The Palm Suites - Adults Only 8.8 Excellent…»). */
function placeName(label: string): string {
  return label.split(/\s+\d|\s[·•|]\s|\n/)[0].trim().slice(0, 100)
}

/** The person chose this place: the booking's from now on, and the plan's answer about the place says it. */
function choosePlace(state: AgentState, name: string): void {
  const plan = state.plan
  if (!plan?.booking) return
  plan.booking.venue = name
  plan.askPlace = false
  state.chooseVenue = false
  state.cardPlace = name
  const where = plan.questions.findIndex((q) => q.kind === "venue" || q.fact === "venue" || q.place)
  const answers = plan.answers ?? []
  if (where >= 0 && answers[where]) answers[where] = { ...answers[where], a: name }
  else answers.push({ q: "Where to book", a: name })
  plan.answers = answers
}

/** The choices in the same form as a control (or near it on the page, when it's in none) still at their first option, 0 or
 *  empty: «"Select rooms" (0)». At most three. */
export function untouchedNear(map: PageMap, id: string): string[] {
  const at = map.items.findIndex((i) => i.id === id)
  if (at < 0) return []
  const it = map.items[at]
  const near = it.form !== undefined ? map.items.filter((i) => i.form === it.form) : map.items.slice(Math.max(0, at - 12), at + 13)
  const choice = (i: MapItem) => (i.role === "select" || i.role === "combobox" || i.role === "listbox") && !!i.options?.length
  const untouched = (i: MapItem) => {
    const v = (i.value ?? "").trim()
    return !v || v === i.options![0] || /^0(\s|$)/.test(v)
  }
  return near.filter((i) => i.id !== id && choice(i) && untouched(i)).slice(0, 3).map((i) => `«${i.label.slice(0, 40)}» (${(i.value ?? "").trim() || "empty"})`)
}

/** A booking task that ended with no booking press gone: nothing was booked, whatever the model's words say. */
export function nothingBooked(s: Pick<AgentState, "status" | "plan" | "bookPress" | "bookUnseen">): boolean {
  return s.status === "done" && !!s.plan?.booking && !s.bookPress && !s.bookUnseen
}

// A booking's confirmation in a page's words, in the panel's languages: a booking or reservation confirmed, its number.
// Narrow on purpose (a list's «booked 12 times today» isn't one).
const CONFIRMED = new RegExp([
  "\\b(booking|reservation|appointment|order)\\s+(is\\s+|has\\s+been\\s+)?confirmed\\b",
  "\\b(your|the)\\s+(booking|reservation|table|stay|room|appointment|visit)\\s+(is|has\\s+been)\\s+(confirmed|booked)\\b",
  "\\b(booking|reservation|confirmation)\\s+(number|code|id)\\b",
  "бронировани[ея]\\s+подтвержден|номер\\s+бронировани|запись\\s+подтвержден|заказ\\s+подтвержден",
  "бронювання\\s+підтверджен|номер\\s+бронювання",
  "buchung\\s+(ist\\s+)?bestätigt|reservierung\\s+(ist\\s+)?bestätigt|buchungsnummer|reservierungsnummer",
  "réservation\\s+(est\\s+)?confirmée|numéro\\s+de\\s+réservation",
  "reserva\\s+(está\\s+|foi\\s+)?confirmada|número\\s+de\\s+(la\\s+)?reserva|número\\s+da\\s+reserva",
  "prenotazione\\s+(è\\s+)?confermata|numero\\s+di\\s+prenotazione",
  "rezervasyon(unuz)?\\s+onaylandı|rezervasyon\\s+numarası",
  "đặt\\s+(chỗ|phòng)\\s+(đã\\s+được\\s+)?xác\\s+nhận|mã\\s+đặt\\s+(chỗ|phòng)",
  "تم\\s+تأكيد\\s+الحجز|رقم\\s+الحجز",
  "予約が確定|予約番号|予約を承りました",
  "예약이\\s*확정|예약\\s*번호|예약이\\s*완료",
  "预订成功|预订已确认|预订号|預訂成功|預訂已確認|預訂編號"
].join("|"), "iu")

/** Whether a page shows a booking's confirmation. */
export function confirmedOnPage(map: PageMap): boolean {
  return CONFIRMED.test(`${map.title ?? ""}\n${map.text}`)
}

/** The last step the task did, as its line says (for «how far it got»). */
export function lastDone(s: Pick<AgentState, "lines">): string {
  return [...(s.lines ?? [])].reverse().find((l) => l.ok && l.text)?.text ?? ""
}

/** One place's own booking page: its title names it (as the page shows it), no list of places, and the booking's own
 *  controls (days, times, a date field, a details form). A page titled by its action («Book») is no place's own. */
export function ownBookingPage(map: PageMap): boolean {
  if (venuesOn(map).length || !titleName(map)) return false
  return detailsForm(map) || map.items.some((i) => i.type === "date" || isDateLabel(i.label) || looksLikeSlot(i.label))
}

/** A date control that opens the page's date picker rather than choosing a day in it: it says it opens a popup or a list,
 *  or it's a date field. */
export function opensPicker(_map: PageMap, item: MapItem): boolean {
  if (item.state?.some((x) => x === "popup" || x === "collapsed" || x === "expanded")) return true
  return item.role === "combobox" || item.role === "textbox" || item.type === "date"
}

/** Why another booking press is refused, or null: the booking's press went already, and the page asked for nothing
 *  more since (no detail typed, filled or chosen after it). */
export function pressedAlready(state: AgentState, map: PageMap): string | null {
  const b = state.bookPress
  if (!b) return null
  const more = state.log.slice(b.at).some((e) => (e.call.tool === "fill" || e.call.tool === "type" || e.call.tool === "select") && !/^(failed|refused|the person)/.test(e.result))
  if (more) return null
  const shows = `${map.title ? `${map.title}: ` : ""}${map.text.replace(/\s+/g, " ").trim()}`.slice(0, 220)
  return `the booking's press already went: ${b.target} was pressed ${b.yes ? "with the person's yes" : "as the plan allows"}, and this page now shows: "${shows}". Never press it or another booking button again (the person would book twice): call done saying what was booked, or, if the page shows the booking failed, call done and say in the summary what is wrong`
}

/** Why a question about which place is refused, or null: the person chose the place on the card, the question offers
 *  places again (two or more of them, or that one among its choices), and doesn't say what's wrong with the chosen one
 *  (it names it outside its choices) — a place whose tap did nothing may always be asked about. */
export function askedPlaceAgain(state: AgentState, call: ToolCall, map: PageMap): string | null {
  const chosen = state.cardPlace
  if (!chosen || state.dead?.some((d) => namedIn(chosen, d))) return null
  const choices = call.choices ?? []
  const places = [...new Set([...pagePlaces(map), ...(state.venues?.list.map((v) => v.name) ?? []), chosen])]
  const offered = places.filter((n) => choices.some((c) => namedIn(n, c)) || namedIn(n, call.question ?? ""))
  const chosenOffered = choices.some((c) => namedIn(chosen, c))
  if (offered.length < 2 && !chosenOffered) return null
  // (Saying why: the chosen place named in the question, not offered again as a choice.)
  if (!chosenOffered && namedIn(chosen, call.question ?? "")) return null
  return `the person already chose the place on the plan card: «${chosen}». Don't ask which place again: open it and book there. Ask about the place only if it can't be opened or has nothing free for the days — then say so about «${chosen}» in the question and offer the other places, not it`
}

/** Whether a plan step is the asking of a question (most of the question's words, two or more, are in the step). */
export function asksSame(step: string, question: string): boolean {
  const words = (t: string) => new Set((t.toLocaleLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []))
  const q = words(question)
  const st = words(step)
  const shared = [...q].filter((w) => st.has(w)).length
  return shared >= 2 && shared >= Math.ceil(q.size * 0.6)
}

/** The chat's suggested place as a place question's first option (moved there, or added with the page's own spelling),
 *  nothing picked: the person chooses. Over the question's size, the last of the page's places goes, never the card's
 *  own last option («Other…», «pick for me»). */
export function suggestFirst(q: PlanQuestion, name: string, listed: Set<string>): void {
  const opts = [...q.options]
  const notes = q.notes ? [...q.notes] : undefined
  const cap = Math.max(4, opts.length)
  const i = opts.findIndex((o) => squashName(o) === squashName(name))
  if (i > 0) {
    const [o] = opts.splice(i, 1)
    opts.unshift(o)
    if (notes) notes.unshift(...notes.splice(i, 1))
  } else if (i < 0) {
    opts.unshift(name)
    notes?.unshift("")
    while (opts.length > cap) {
      let j = -1
      for (let k = opts.length - 1; k > 0; k--) if (listed.has(squashName(opts[k]))) { j = k; break }
      if (j < 0) j = opts.length - 2
      if (j <= 0) break
      opts.splice(j, 1)
      notes?.splice(j, 1)
    }
  }
  q.options = opts
  if (notes) q.notes = notes
  delete q.pick
  q.place = true
}

/** Today on the device (YYYY-MM-DD), the year a day without one is read against. */
function todayIso(): string {
  const d = clock()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/**
 * A step's line names a day only when the page it led to shows that day set (128: «Opening Harbour View Suites… for
 * 2 nights from Fri, Dec 4» on a page that said «Choose your dates»): otherwise the line keeps only what was pressed.
 */
export function checkDayLine(state: AgentState, map: PageMap): void {
  const i = state.lineCheck
  state.lineCheck = undefined
  const l = i === undefined ? undefined : state.lines[i]
  if (!l?.text || !l.ok) return
  const near = state.plan?.booking?.date ?? todayIso()
  const days = daysInText(l.text, near)
  // (The step's own control is that day — a strip's «Thu 26 Nov» pressed —, or the day the device saw pressed: kept.)
  const own = (d: string) => (!!l.target && dayOf(/"(.*)"$/.exec(l.target)?.[1] ?? "", d) === d) || state.picked?.date === d
  if (days.some((d) => !showsDay(map, d) && !own(d))) l.text = ""
}

/**
 * The booking's last press while the page doesn't show its days set, said to the model; null when it does (128: a stay
 * booked with no dates, its steps and summary naming them). A stay's or a rental's two days are on the page it's booked
 * on; one day counts once the page showed it, or it was pressed.
 */
const SERVICE_LIKE = /\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة|h\s?\d{1,2})|[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/iu

/** A label that is only a price, a duration and marks («€20», «30 min · $15», «₩20,000 ✓»): no word that names a service. */
export function bareMark(label: string): boolean {
  return !/\p{L}{2,}/u.test(label.replace(new RegExp(SERVICE_LIKE.source, "giu"), " ").replace(/\d+\s?(?:h|ч|год|saat|giờ|时间|시간|時間)(?![\p{L}])/giu, " "))
}

/** A row's words without its own control's word at the end («… €26 Choose» → «… €26»). */
function rowName(row: string, label: string): string {
  const r = row.replace(/\s+/g, " ").trim()
  const l = label.replace(/\s+/g, " ").trim()
  return l && r.length > l.length && r.endsWith(l) ? r.slice(0, -l.length).replace(/[\s·|,-]+$/u, "") : r
}

/** Decision 19g: whether this press chooses a service row that isn't the plan's named one (no answer of the person
 *  names it, no card approved another): then it's the person's card. A row that fits is noted as the one pressed. */
async function serviceOther(state: AgentState, io: RunnerIO, map: PageMap, call: ToolCall, item: MapItem | undefined, verdict: StepVerdict): Promise<boolean> {
  if ((call.tool !== "click" && call.tool !== "go") || !item || state.serviceOK) return false
  // (Decision 19h, the director after round 146's runs on a salon site: the card is only about choosing a service — a press in
  // the service list before the plan's service is chosen in this task. Never once a row is chosen (the device's match,
  // the person's answer or an approved card), never the booking's own press or a payment, never a details form's button:
  // «Paga direttamente in sede € 25 Completa la prenotazione» after «Piega» was read as another service's row.)
  if (state.servicePressed) return false
  // (19h: a place's own link on a list — its card names its services — opens the place; it chooses no service there:
  // round 146's salon list logged «the service chosen now is «NEAT Rivoli - Barbershop 18 Rue…»».)
  if (venueOf(item, map.url) || venuesOn(map).length >= 3) return false
  if (verdict.reason === "submit" || verdict.reason === "pay" || item.type === "submit") return false
  if (item.form !== undefined && map.forms.some((f) => f.n === item.form && f.fillable)) return false
  if (map.items.some((i) => !!i.lock)) return false
  const terms = serviceTerms(state)
  if (!terms.length || !(state.serviceRows?.page === pageKey(map.url) ? state.serviceRows.service : servicePage(map))) return false
  const label = item.label.trim()
  if (!label || isDateLabel(label) || looksLikeSlot(label) || /^\d{1,2}[:.]\d{2}/.test(label)) return false
  // (The 116 review: a control whose name is only a price or a duration — «€20» inside the card «Men's Haircut · 30min» — names
  // no service: its row is read around it, so the card's title counts and the plan's service is found without a question.)
  let row = SERVICE_LIKE.test(label) && !bareMark(label) ? label : ""
  let near = ""
  // (A row the device's own scan read on this page — decision 35's rows — is that control's row.)
  if (!row && call.id && state.serviceRows?.page === pageKey(map.url)) row = state.serviceRows.found?.find((x) => x.id === call.id)?.text ?? ""
  if (!row && label.length <= 40 && call.id) {
    const r = await io.act({ tool: "rowtext", id: call.id, why: "" }).catch(() => null)
    row = r?.ok && typeof r.data === "string" ? r.data : ""
    near = r?.ok && typeof r.near === "string" ? r.near : ""
  }
  // (Decision 35 (c): a press on a service list whose row the hands can't read — rows sharing one box — is never «the
  // plan's service»: the person's card, worded as not read, with the words just before the control.)
  // (Round 148's real rows: the card fired on a cookie layer's «Настроить параметры» and «Закрыть» on a service list — only a
  // press among two or more same-labelled controls is a list's unread row, the shape 35 (c) was made for.)
  // (Decision 35 (c), amended by the director: the card is for a choice of a service — a press among two or more
  // same-labelled controls, or one whose label is a choose / select / book word; never a close or settings control, never in
  // a cookie or consent layer.)
  const twins = map.items.filter((i) => i.label.trim().toLocaleLowerCase() === label.toLocaleLowerCase()).length >= 2
  const layer = /^(cookies|consent)/.test(verdict.reason) || COOKIE_WORDS.test(label) || (item.where === "dialog" && COOKIE_WORDS.test(map.text) && !twins)
  if (!row && call.id && (twins || CHOOSE_WORDS.test(label)) && !CLOSE_OR_SETTINGS.test(label) && !layer && r35ServiceList(state, map)) {
    state.serviceOffer = { asked: terms[0], row: (near || label).slice(0, 80), unread: true }
    return true
  }
  // (A price-only control whose row couldn't be read: the words just before it and its price, as before the 116 fix — the
  // card still comes when they don't name the plan's service.)
  if (!row && bareMark(label) && SERVICE_LIKE.test(label)) row = `${near} ${label}`.trim()
  if (!row || !SERVICE_LIKE.test(row)) return false
  if (terms.some((t) => termFits(row, t))) {
    state.servicePressed = row.slice(0, 80)
    state.serviceChosenId = call.id
    state.serviceChoosing = { row: rowName(row, label), asked: terms[0], id: call.id }
    return false
  }
  // (The person named this row in an answer: theirs.)
  if ((state.replies ?? []).some((r) => r.trim().length >= 3 && termFits(row, r))) {
    state.serviceOK = row.slice(0, 80)
    state.servicePressed = state.serviceOK
    state.serviceChosenId = call.id
    state.serviceChoosing = { row: rowName(row, label), asked: "", id: call.id }
    return false
  }
  // (Decision 30: the closest row that matches the service without one of its words is offered first — the card is
  // about it, and the press on yes is its own control; one the person said no to isn't offered again.)
  const declined = state.serviceDeclined ?? []
  const pick = (state.serviceRows?.page === pageKey(map.url) ? state.serviceRows.closest ?? [] : []).find((c) => !declined.includes(c.text))
  if (pick && pick.id !== call.id && !declined.includes(row.slice(0, 80))) {
    call.id = pick.id
    call.expect = { label: pick.label, role: "button" }
    state.serviceOffer = { asked: terms[0], row: pick.text, id: pick.id }
    return true
  }
  state.serviceOffer = { asked: terms[0], row: row.slice(0, 80) }
  return true
}

/** Decision 19: the plan's service in the request's words — the named one first, then the words a fitting place shows. */
export function serviceTerms(state: AgentState): string[] {
  const b = state.plan?.booking
  if (!b || b.kind !== "appointment" || !state.plan?.approved) return []
  return [...new Set([b.serviceNamed ?? "", ...(b.match ?? [])].map((t) => t.trim()).filter((t) => t.length >= 2))].slice(0, 6)
}

/** A venue's page or its service list: not a list of places, and three or more durations or prices in its text. */
export function servicePage(map: PageMap): boolean {
  if (venuesOn(map).length >= 3) return false
  const durations = (map.text.match(/\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة|h\s?\d{1,2})/giu) ?? []).length
  const prices = (map.text.match(/[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/gu) ?? []).length
  return durations >= 3 || prices >= 3
}

// Decision 41 (round 149's arm): the quality refusals — refused once with their reason; the same call made again passes,
// noted. The safety classes stay hard, untouched. `place_other` is hard when the place is the person's own.
const SOFT_RULES = new Set(["back_floor", "done_press", "details_next", "place_find", "day_grey", "next_free", "date_field", "day_unseen", "place_again", "given_ask", "search_first", "service_venue", "list_open", "date_step", "link_dates", "place_ask", "place_unfit", "place_other", "dates_none", "dates_first"])
export function softPass(state: AgentState, io: RunnerIO, name: string, call: ToolCall): boolean {
  if (!io.softRefusals || !SOFT_RULES.has(name)) return false
  // (The person's own place — named in the request or given in an answer — is hard: another venue is a wrong end state.)
  if (name === "place_other" && (!!state.plan?.booking?.venue || (state.replies ?? []).length > 0)) return false
  const key = `${name}|${call.tool}|${call.tool === "ask_user" ? "" : call.id ?? ""}`
  const seen = state.softSeen ?? []
  if (seen.includes(key)) {
    state.softPassed = [...(state.softPassed ?? []), name].slice(-40)
    return true
  }
  state.softSeen = [...seen, key].slice(-80)
  return false
}

/** Decision 36 (d): the presses the device made itself since the last line, said in that line; emptied. */
function devicePressNote(state: AgentState, show = true): string {
  const p = state.devicePressed ?? []
  state.devicePressed = []
  if (p.length) state.deviceRecord = [...(state.deviceRecord ?? []), ...p.map((l) => l.slice(0, 60))].slice(-200)
  return p.length && show ? `; the device pressed ${p.map((l) => `«${l.slice(0, 40)}»`).join(", ")} itself` : ""
}

/** Decision 36 (e): after the device's own presses, the chosen service is read again — its control's row, and any other
 *  service row the page now shows chosen. A change is said, and the service is to be chosen again. "" when nothing moved. */
async function serviceReread(state: AgentState, io: RunnerIO): Promise<string> {
  if (!state.servicePressed || state.serviceUnread) return ""
  const was = state.servicePressed
  const norm = (x: string) => x.replace(/\s+/g, " ").trim().toLocaleLowerCase().slice(0, 40)
  let now = ""
  if (state.serviceChosenId) {
    const r = await io.act({ tool: "rowtext", id: state.serviceChosenId, why: "" }).catch(() => null)
    now = r?.ok && typeof r.data === "string" ? r.data : ""
    if (!r?.ok || (now && norm(now) !== norm(was))) {
      state.servicePressed = undefined
      state.serviceChosenId = undefined
      return `; the service chosen before («${was.slice(0, 60)}») ${now ? `now reads «${now.slice(0, 60)}»` : "isn't on the page any more"}: choose the plan's service again before the booking`
    }
  }
  const map = await io.map({}).catch(() => null)
  for (const it of (map?.items ?? []).filter((i) => i.state?.some((x) => x === "selected" || x === "pressed" || x === "checked") && !isDateLabel(i.label) && !looksLikeSlot(i.label) && i.id !== state.serviceChosenId).slice(0, 5)) {
    const r = await io.act({ tool: "rowtext", id: it.id, why: "" }).catch(() => null)
    const row = r?.ok && typeof r.data === "string" ? r.data : ""
    if (row && SERVICE_LIKE.test(row) && norm(row) !== norm(was)) {
      state.servicePressed = undefined
      state.serviceChosenId = undefined
      return `; the page now shows «${row.slice(0, 60)}» chosen, not the service chosen before («${was.slice(0, 60)}»): choose the plan's service again before the booking`
    }
  }
  return ""
}

// Decision 35 (c), amended: a choose / select / book word, in the 15 languages; a close or settings control; a cookie word.
const CHOOSE_WORDS = /^\s*(choose|select|book|book now|choisir|sélectionner|réserver|wählen|auswählen|buchen|elegir|seleccionar|reservar|scegli|seleziona|prenota|escolher|selecionar|seç|rezervasyon yap|randevu al|выбрать|записаться|забронировать|обрати|вибрати|записатися|забронювати|選択|選ぶ|予約|予約する|선택|예약|예약하기|选择|预约|預約|選擇|chọn|đặt|đặt lịch|اختر|اختيار|احجز)\s*$/iu
const CLOSE_OR_SETTINGS = /(close|закрыть|закрити|schließen|fermer|cerrar|chiudi|fechar|kapat|閉じる|닫기|关闭|關閉|đóng|إغلاق|[×✕]|settings|customi[sz]e|manage|preferences|настро|параметр|налаштування|einstellungen|paramètres|configuración|personalizar|impostazioni|configurações|ayarlar|設定|설정|设置|cài đặt|الإعدادات)/iu
const COOKIE_WORDS = /cookie|куки|файлы cookie|cookies|çerez|クッキー|쿠키|ملفات تعريف|consent|согласи|einwillig|consentement|consentimiento|consenso|consentimento|同意|동의/iu

/** Decision 35 (c): the page is a service list for this task — the device's scan said so, or the map shows one. */
function r35ServiceList(state: AgentState, map: PageMap): boolean {
  return state.serviceRows?.page === pageKey(map.url) ? !!state.serviceRows.service : servicePage(map)
}

/** Decision 19: the rows of the page naming the plan's service (the hands look through the whole page), up to five, with
 *  their own controls; none — one line naming the page's groups. Once a page; its rows stay in the page's map. */
async function serviceRowsOn(state: AgentState, io: RunnerIO, map: PageMap): Promise<void> {
  const page = pageKey(map.url)
  if (state.serviceRows && state.serviceRows.page !== page) state.serviceRows = undefined
  if (!state.serviceRows) {
    // (Decision 29 (c), the probe of the page it was made for: a plan's match word that names the kind of place — «barber»
    // — fits the venue's own name and title, «NEAT Rivoli - Barbershop», so its breadcrumb read as the service's row and no
    // group was opened. Such a word isn't a service term here; the service the plan names always is.)
    const named = state.plan?.booking?.serviceNamed?.trim() ?? ""
    const terms = serviceTerms(state).filter((t) => t === named || !termFits(map.title ?? "", t))
    // (A list of places isn't a venue's page; whether it's a service list the hands tell from the whole page's rows —
    // the map's text holds the screen's paragraphs only, not a list's rows drawn far below.)
    if (!terms.length || venuesOn(map).length >= 3) return
    const r = await io.act({ tool: "rows", words: terms, why: "" }).catch(() => null)
    type Found = { rows: Array<{ text: string; id: string; label: string }>; groups: string[]; near?: Array<{ text: string; id: string; label: string; score?: number }>; service?: number; words?: number; closed?: Array<{ id: string; name: string }> }
    const parse = (x: StepResult | null): Found | null => {
      try {
        return x?.ok && x.data ? JSON.parse(x.data) : null
      } catch {
        return null
      }
    }
    let found = parse(r)
    if (!found) return
    let rows = found.rows.filter((x) => terms.some((t) => termFits(x.text, t))).slice(0, 5)
    // Decision 29 (round 147, the director after a salon site's closed service groups): no row names the service and
    // the list has closed groups — the device opens the one whose name shares a word with the service's first, then the
    // others one by one (six at most), the whole page looked through again after each; never a link to another page,
    // never a press the classifier doesn't call free. No model step.
    const opened: string[] = []
    // (A service list's groups: on a page the hands or the map tell is a service list, or a run of two or more closed
    // groups — a page's single collapsed box isn't one.)
    if (!rows.length && found.closed?.length && (found.closed.length >= 2 || (found.service ?? 0) >= 3 || servicePage(map))) {
      const fold = (x: string) => x.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
      const termWords = [...new Set(terms.flatMap((t) => fold(t).split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3).map((w) => w.replace(/s$/u, "")))]
      const shares = (name: string) => termWords.some((w) => fold(name).includes(w))
      const order = [...found.closed.filter((g) => shares(g.name)), ...found.closed.filter((g) => !shares(g.name))].slice(0, 6)
      for (const g of order) {
        const probe = { ...map, items: [...map.items.filter((i) => i.id !== g.id), { id: g.id, role: "button", label: g.name } as MapItem] }
        const c: ToolCall = { tool: "click", id: g.id, why: "" }
        if (classify(c, { map: probe, startHost: state.startHost, request: words(state), confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed }).cls !== "free") continue
        const res = await io.act(c).catch(() => null)
        if (!res?.ok) continue
        opened.push(g.name)
        // (Decision 36 (d): the device's own press, in the task's log with its label.)
        state.log.push({ call: { tool: "click", id: g.id, why: "" }, target: `button "${g.name.slice(0, 60)}"`, result: `the device opened the service list's closed group «${g.name.slice(0, 40)}» itself` })
        if (res.navigated) break
        const before = found.service ?? 0
        const again = parse(await io.act({ tool: "rows", words: terms, why: "" }).catch(() => null))
        if (!again) continue
        found = { ...again, closed: found.closed }
        rows = again.rows.filter((x) => terms.some((t) => termFits(x.text, t))).slice(0, 5)
        if (rows.length) break
        // (Decision 29, amended: what this group opened shows no service row — a price or a duration with its choose — so
        // the run isn't a service list: nothing more of it is opened in this task.)
        if ((again.service ?? 0) <= before) {
          state.log.push({ call: { tool: "click", id: g.id, why: "" }, target: `button "${g.name.slice(0, 60)}"`, result: `the group «${g.name.slice(0, 40)}» showed no service row: the device opens no more of these headings` })
          break
        }
      }
    }
    const openedLine = opened.length ? `the device opened the service list's closed groups itself (${opened.map((n) => `«${n.slice(0, 40)}»`).join(", ")}); ` : ""
    // (Not a service list — fewer than three rows with a duration or a price, by the hands or by the map's text — and no
    // row naming the service: nothing to say; remembered for this page.)
    if (!rows.length && (found.service ?? 0) < 3 && !servicePage(map)) {
      state.serviceRows = { page, items: [], line: "", service: false }
      return
    }
    const near = rows.length ? [] : (found.near ?? []).slice(0, 5)
    // Decision 30 (round 147): no row carries the service's full name, but rows match it without one of its words
    // («Classic … : Coupe · 30 min · 35 €» for «coupe homme») — the closest, up to three, by the words they share; a row
    // sharing none is never one of them. The card offers the first of them first; the person's yes makes it the service.
    const need = Math.max(1, (found.words ?? 1) - 1)
    const closest = near.filter((x) => (x.score ?? 0) >= need).slice(0, 3).map((x) => ({ id: x.id, text: x.text.slice(0, 80), label: x.label.slice(0, 60) }))
    const items: MapItem[] = [...rows, ...near].map((x) => ({ id: x.id, role: "button", label: x.label.slice(0, 60) }) as MapItem)
    // (19g: none names it — never a choice of the model's own: the person is asked, with the nearest rows.)
    const line = openedLine + (rows.length
      ? `the device looked through the whole page for «${terms[0]}»: ${rows.map((x) => `«${x.text.slice(0, 90)}» — its button #${x.id}`).join("; ")}. Press the one that fits (its own button) to go on; no need to read the page again`
      : `the device looked through the whole page for «${terms.slice(0, 3).join("», «")}»: no row names it.${near.length ? ` Its nearest rows: ${near.map((x) => `«${x.text.slice(0, 80)}»`).join("; ")}.` : found.groups.length ? ` The page's groups: ${found.groups.slice(0, 10).map((g) => `«${g.slice(0, 40)}»`).join(", ")}.` : ""} Don't choose another service yourself: ask the person now (ask_user) whether one of ${near.length ? "those rows" : "the page's services"} will do — those as the choices, and «none of these» in their language${closest.length ? `. The rows that match it without one of its words, the closest first: ${closest.map((x) => `«${x.text}»`).join("; ")}` : ""}`)
    if (!rows.length) state.serviceNone = { near: near.map((x) => x.text.slice(0, 80)) }
    // (Decision 28c: the list's other venues whose lines name the service, after one question at most.)
    const others = rows.length ? [] : (state.serviceVenues ?? []).filter((n) => !termFits(map.title ?? "", n))
    state.serviceRows = { page, items, ...(closest.length ? { closest } : {}), ...(rows.length ? { found: rows.map((x) => ({ id: x.id, text: x.text.slice(0, 160) })) } : {}), line: others.length ? `${line}. If the person has none of these, leave this place: the list's other places whose lines name «${terms[0]}» — ${others.slice(0, 4).map((n) => `«${n}»`).join(", ")}` : line, service: true }
    if (!state.refused) state.refused = line
    else state.noteNext = line
  }
  for (const it of state.serviceRows.items) if (!map.items.some((i) => i.id === it.id)) map.items.push(it)
}

/** Decision 28: why this venue isn't opened from this list yet, or null — (a) no line names the service and the list has
 *  its own search or filter field: the service's name goes into it first; (b) other venues' lines name it and this one's
 *  doesn't: one of those first. Once a page; the list's fitting venues are remembered (the line after a venue's page has
 *  no match names them). */
export function venueForService(state: AgentState, map: PageMap, item: MapItem): string | null {
  const terms = serviceTerms(state)
  // (A place the person chose — on the plan's card or in an answer — or the request named is theirs: never sent back.)
  if (!terms.length || state.plan?.booking?.venue) return null
  const list = venuesOn(map)
  if (list.length < 3) return null
  const cards = cardsOf(map)
  const line = (v: Venue) => cards.get(v.url) ?? v.name
  const fits = list.filter((v) => terms.some((t) => termFits(line(v), t)))
  state.serviceVenues = fits.map((v) => v.name.slice(0, 60)).slice(0, 5)
  const opened = list.find((v) => venueOf(item, map.url)?.url === v.url)
  if (!opened || (state.serviceVenueNudged ?? []).includes(map.url)) return null
  if (fits.some((v) => v.url === opened.url)) return null
  state.serviceVenueNudged = [...(state.serviceVenueNudged ?? []), map.url].slice(-8)
  if (fits.length) return `«${opened.name.slice(0, 60)}»'s line on this list doesn't name «${terms[0]}»; these do: ${fits.slice(0, 4).map((v) => `«${v.name.slice(0, 60)}»`).join(", ")} — open one of those first`
  const box = map.items.find((i) => (i.role === "textbox" || i.role === "combobox") && !i.lock && (i.type === "search" || SEARCH_BOX.test(i.label)))
  if (box) return `no place's line on this list names «${terms[0]}»: type «${terms[0]}» into the list's own search or filter #${box.id} "${box.label.slice(0, 60)}" first and search, then choose from what it shows`
  return null
}

/** Decision 21 (round 145, the director's, after M1 15/24 against M0 11/24): the device's day refusals — a question
 *  before the page showed the day, «two date steps», «pressed already», «isn't / before the asked day», a day press
 *  outside the rules, days unset on a press that isn't the booking's last — are one-time notes; the action goes on. A
 *  greyed or disabled day and the booking's last press without its days stay refusals. The note is said once per rule a
 *  task, appended to the step's line the model reads next. Always true. */
function dayNote(state: AgentState, _io: RunnerIO, key: AgentRule, why: string): boolean {
  if (!(state.dayNoted ?? []).includes(key)) {
    state.dayNoted = [...(state.dayNoted ?? []), key]
    state.noteNext = why
    rule(state, key)
  }
  return true
}

/** The booking's last press: a page with the person's details typed in, or one that takes payment. */
/** A date refusal for a greyed or disabled day: a refusal still, under decision 21's day notes. */
function greyRefusal(why: string): boolean {
  return /is shown as not available on the page \(greyed or disabled\)|shows greyed and isn't chosen/.test(why)
}

function noted(state: AgentState): AgentState["log"] {
  if (state.noteNext && state.log.length) {
    state.log[state.log.length - 1].result += `; device note: ${state.noteNext}`
    state.noteNext = undefined
  }
  return state.log
}

function lastPressPage(map: PageMap): boolean {
  return !!map.pay || map.items.some((i) => i.lock === "personal" && !!i.value)
}

/** A date control on the page: a date field, a day's cell or button, a date picker's own field. */
export function dateControlShown(map: PageMap): boolean {
  return map.items.some((i) => i.type === "date" || (i.label.length <= 60 && isDateLabel(i.label))) || !!(map.items.some((i) => (i.role === "textbox" || i.role === "combobox") && /\b(date|dates|check-?in|check-?out)\b/i.test(i.label)))
}

/** Decision 43 (c): why the booking's press waits on an earliest-free stay (a stay whose dates the request doesn't fix):
 *  the page holds a start later than the request's first day, and the earlier starts weren't shown unavailable — or null.
 *  The person's own answer naming the later start lets it through. */
/** Decision 53: an earliest-free booking by days — a window's plan (its first stay's end, if any, isn't a fixed stay),
 *  or a day with no end. */
export function earliestFree(b: PlanBooking): boolean {
  return (!!b.window && b.window !== "none") || !b.dateEnd
}

/** Decision 53 (b, d): the window's first start the device hasn't recorded unavailable by the page's own sign. */
export function firstOpenStart(state: AgentState, b: PlanBooking, until: string): string {
  let d = b.date!
  while (d < until && (state.fullStarts ?? []).includes(d)) d = addDays(d, 1)
  return d
}

export function laterStart(state: AgentState, map: PageMap): string | null {
  const b = state.plan?.booking
  // (Decision 53 (a), the director after r152r-w2: a window's plan may carry its first stay's end — the window is still
  // earliest-free, and its start is checked as any.)
  if (!b?.date || !DAY_KINDS.has(b.kind) || !earliestFree(b)) return null
  const held = heldDates(map, b.date)
  const start = held.start ?? state.stay?.in
  if (!start || start <= b.date) return null
  if (personStarts(state).includes(start)) return null
  const earlier: string[] = []
  for (let d = b.date; d < start && earlier.length < 31; d = addDays(d, 1)) earlier.push(d)
  const open = earlier.filter((d) => !(state.fullStarts ?? []).includes(d))
  if (!open.length) return null
  const nights = held.end ? Math.max(1, Math.round((Date.parse(held.end) - Date.parse(start)) / 86_400_000)) : b.dateEnd ? Math.max(1, Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000)) : nightsIn(state.request) || 1
  const span = open.length === 1 ? dayWords(open[0]) : `${dayWords(open[0])} to ${dayWords(open[open.length - 1])}`
  return `this ${b.kind} starts ${dayWords(start)}, later than the request's first day (${dayWords(b.date)}), and the page never showed ${span} unavailable as a start for ${nights} night${nights === 1 ? "" : "s"}: the earliest free stay comes first — set the dates from ${dayWords(open[0])} (set_dates) and read what the page answers, or ask_user with what the page shows`
}

export function unsetDays(state: AgentState, map: PageMap): string | null {
  if (bookingDays(state, map)) return null
  // (25e: a details page naming another day — said in the line.)
  const b = state.plan?.booking
  // (The booking's day: the one the device landed on in the window, else the plan's.)
  const day = state.picked?.date ?? b?.date
  const other = day && !b?.dateEnd ? detailsOtherDay(map, day) : null
  return other ? `not confirmed: this page names ${other.slice(0, 2).map(dayWords).join(", ")}, not the booking's day (${dayWords(day!)}): ${daysRefusal(state)}` : daysRefusal(state)
}

/**
 * Why a place shouldn't be opened from this page yet, or null: a booking by days on a page with its own date fields
 * whose list doesn't carry those days (its address and its text don't name them) — the fields not set, or set and its
 * search not pressed. Said once per page.
 */
export function searchFirst(state: AgentState, map: PageMap): string | null {
  const b = state.plan?.booking
  if (!b?.date || !b.dateEnd || state.searchNudged?.includes(map.url)) return null
  const fields = map.items.filter((i) => i.type === "date" || ((i.role === "textbox" || i.role === "combobox") && !!i.value && daysInText(i.value, b.date).length > 0))
  if (!fields.length) return null
  let address = map.url
  try {
    address = decodeURIComponent(map.url)
  } catch {
    // (An address that doesn't decode is read as it is.)
  }
  const listed = daysInText(`${address}\n${map.title}\n${map.text}`, b.date)
  if (listed.includes(b.date) && listed.includes(b.dateEnd)) return null
  const has = (d: string) => fields.some((i) => !!i.value && daysInText(i.value, b.date).includes(d))
  const set = has(b.date) && has(b.dateEnd)
  return `this list doesn't carry the ${b.kind}'s days (${dayWords(b.date)} to ${dayWords(b.dateEnd)}) yet: ${set ? "its date fields have them, but its search wasn't pressed" : "set them in its own date fields"} — press this page's own search (Search, Apply, Update) first, then open the place from the new list, so its page has the days`
}

/**
 * The days the booking's last press books, as the page shows them set; null when it doesn't. The asked days, or the
 * ones the person chose in their answers (128, the director: the asked day had nothing and they took another), or a
 * day pressed past the date checks. A day only on offer (a strip showing it) counts only while no other day is set.
 */
export function bookingDays(state: AgentState, map: PageMap): { date: string; dateEnd?: string } | null {
  const b = state.plan?.booking
  if (!b?.date) return null
  // (Decision 59: the person's stay is their last answer naming days, never days merged across answers.)
  const ps = personStay(state)
  if (b.dateEnd) {
    if (showsDay(map, b.date) && showsDay(map, b.dateEnd)) return { date: b.date, dateEnd: b.dateEnd }
    return ps?.out && showsDay(map, ps.in) && showsDay(map, ps.out) ? { date: ps.in, dateEnd: ps.out } : null
  }
  if (pageShowsDay(state, map, b.date)) return { date: b.date }
  // (The days of that one stay the page shows — its check-in, or its end where the page writes the start its own way.)
  const shown = personDays(state).filter((d) => showsDay(map, d)).sort()
  if (shown.length) return { date: shown[0] }
  // (Round 146's gate, the director: this check reads the day the page shows chosen, never the day the device last set —
  // the device's own day counts only while the page shows it, or by its own day press on a page with no chosen-day
  // control, as amended.)
  // (Decision 45, round 151: never for a request that names its day — round 150's W took the 9th, the day the model picked,
  // for a request that named the 8th.)
  // (Decision 45: on a named day only the asked day itself — the 9th picked for a named 8th never counts.)
  if (state.picked?.date && (!namedDay(state) || state.picked.date === b.date) && pageShowsDay(state, map, state.picked.date)) return { date: state.picked.date }
  // (Decision 45 amended, round 151's gate: a booking form whose own line names the day — «Table for 2 · Fri 4 Dec 2026 ·
  // 19:00» — with no date control on the page holds it, when it names no other day. Refused only on evidence against.)
  if (!b.dateEnd && textHoldsDay(map, b.date)) return { date: b.date }
  return null
}

// Decision 51: a picker's month or week arrows, in the 15 languages (they show days, they don't move toward the booking).
const PICKER_NAV = /^\s*([‹›«»←→<>]|(previous|prev|next|anterior|siguiente|précédent|suivant|vorherig\p{L}*|nächst\p{L}*|precedente|successiv\p{L}*|próximo|seguinte|önceki|sonraki|предыдущ\p{L}*|следующ\p{L}*|попередн\p{L}*|наступн\p{L}*|trước|sau|السابق|التالي)\s+(month|week|mes|semana|mois|semaine|monat|woche|mese|settimana|mês|ay|hafta|месяц|неделя|місяць|тиждень|tháng|tuần|شهر|أسبوع)|(month|week|mes|mois|monat|mese|mês|ay|месяц|місяць|tháng|شهر)\s+(previous|prev|next|anterior|siguiente|précédent|suivant|precedente|successivo|próximo|seguinte|önceki|sonraki|trước|sau|السابق|التالي)|前の月|次の月|前月|翌月|이전 달|다음 달|上个月|下个月|上個月|下個月)\s*$/iu

/** Decision 59 (the director after r158gr-w1 cloudbeds: two answers, 2–4 Dec then 5–7 Dec, were read as 2–7 Dec): the
 *  person's stay is the last answer that names days, read on its own — its first day and its last; earlier answers are
 *  replaced, never merged. An answer naming one day only is a new check-in (or the day) and, for a stay, keeps the
 *  request's number of nights. `days` is every day that answer names, with the stay's end. Null when no answer names a day. */
export function personStay(state: AgentState): { in: string; out?: string; days: string[] } | null {
  const b = state.plan?.booking
  if (!b?.date) return null
  for (const reply of [...(state.replies ?? [])].reverse()) {
    const read = [...new Set(daysInText(reply, b.date))]
    if (!read.length) continue
    // (A written day read both ways — «12/05» as 5 Dec and as 12 May — isn't a stay between them: only the days within a
    // month of the one nearest the booking's day.)
    const gap = (x: string, y: string) => Math.abs(Date.parse(x) - Date.parse(y)) / 86_400_000
    const anchor = read.reduce((a, d) => (gap(d, b.date!) < gap(a, b.date!) ? d : a))
    const named = read.filter((d) => gap(d, anchor) <= 31).sort()
    // (The corpus, r149-s-w1 agoda: «12월 4일 체크아웃 다시 시도» — one day the answer names as the check-out isn't a new
    // check-in: it leaves the earlier stay standing, as an answer naming no day.)
    if (named.length === 1 && (RANGE_END.test(reply) || CJK_END.test(reply)) && !(RANGE_START.test(reply) || CJK_START.test(reply))) continue
    const start = named[0]
    let end: string | undefined = named.length > 1 ? named[named.length - 1] : undefined
    if (!end && DAY_KINDS.has(b.kind)) {
      // (The answer's own nights first — «2026-12-02 체크인, 2박» — then the plan's, then the request's.)
      const nights = nightsIn(reply) || (b.dateEnd ? Math.max(1, Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000)) : nightsIn(state.request))
      if (nights) end = addDays(start, nights)
    }
    return { in: start, ...(end ? { out: end } : {}), days: [...new Set([...named, ...(end ? [end] : [])])] }
  }
  return null
}
// (Decision 59: the stay's ends written in CJK, joined to a particle — «12月4日のチェックアウト» — with no word boundary.)
/** An answer's days as personStay reads them: a day read two ways («12/05») keeps only the days within a month of the one
 *  nearest the booking's day (decision 59). */
export function answerDays(reply: string, near: string): string[] {
  const read = [...new Set(daysInText(reply, near))]
  if (!read.length) return []
  const gap = (x: string, y: string) => Math.abs(Date.parse(x) - Date.parse(y)) / 86_400_000
  const anchor = read.reduce((a, d) => (gap(d, near) < gap(a, near) ? d : a))
  return read.filter((d) => gap(d, anchor) <= 31).sort()
}
/** Decision 59 (i): an answer naming one day that it marks as the check-out (no check-in word) — never a new check-in. */
export function checkoutAlone(reply: string, named: string[]): boolean {
  return named.length === 1 && (RANGE_END.test(reply) || CJK_END.test(reply)) && !(RANGE_START.test(reply) || CJK_START.test(reply))
}
const CJK_START = /チェックイン|到着|체크인|입실|入住|到达|抵達/u
const CJK_END = /チェックアウト|出発|체크아웃|퇴실|退房|离店|離店/u
/** Decision 59: the days the person's last answer gives (empty when none does). With no stay answered, a day the person
 *  named as the check-out alone is still theirs (not a check-in): the corpus's r149-s-w1 agoda, «12월 4일 체크아웃 다시 시도». */
/** The days the person gave that may start a stay: every answer's days but an answer naming the check-out alone
 *  (155i: «Check out 5 Dec» isn't a start — set_dates' walk and the later-start check don't take it). */
function personStarts(state: AgentState): string[] {
  const b = state.plan?.booking
  if (!b?.date) return []
  return [...new Set((state.replies ?? []).flatMap((r) => {
    const named = answerDays(r, b.date!)
    return checkoutAlone(r, named) ? [] : named
  }))].sort()
}
function personDays(state: AgentState): string[] {
  const ps = personStay(state)
  if (ps) return ps.days
  const b = state.plan?.booking
  if (!b?.date) return []
  return [...new Set((state.replies ?? []).flatMap((r) => daysInText(r, b.date!).filter((d) => Math.abs(Date.parse(d) - Date.parse(b.date!)) <= 62 * 86_400_000)))].sort()
}

/** Decision 51: the stay the booking goes for now, and whose it is — the person's answer, the stay set_dates last set, or
 *  the named stay. */
export function wrongWant(state: AgentState): { in: string; out?: string; whose: string } | null {
  const b = state.plan?.booking
  if (!b?.date || !DAY_KINDS.has(b.kind)) return null
  const ps = personStay(state)
  if (ps) return { in: ps.in, ...(ps.out ? { out: ps.out } : {}), whose: "the person gave" }
  if (state.staySet) return { ...state.staySet, whose: "set_dates set" }
  if (namedDay(state) && b.dateEnd) return { in: b.date, out: b.dateEnd, whose: "the request names" }
  return null
}
/** Decision 51 (a): the page holds another stay than the booking's (heldDates: its fields, its summary line, its address,
 *  the picker's chosen days) — the held and the wanted stay, or null. */
export function stayHeldWrong(state: AgentState, map: PageMap): { held: { in: string; out?: string }; want: { in: string; out?: string }; whose: string } | null {
  const want = wrongWant(state)
  if (!want) return null
  // (A page that shows the wanted stay holds it, however its fields are read — «12/04/2026» in US order.)
  if (showsDay(map, want.in) && (!want.out || showsDay(map, want.out))) return null
  const h = heldDates(map, want.in)
  // (A whole stay held — its start and its end — when the wanted stay has both: a lone start read from a message or a
  // list's default (the corpus: «Ha seleccionado… 2 dic» mid-fix, a list's today) isn't another stay.)
  if (!h.start || (want.out && !h.end)) return null
  const off = h.start !== want.in || (!!h.end && !!want.out && h.end !== want.out)
  return off ? { held: { in: h.start, ...(h.end ? { out: h.end } : {}) }, want: { in: want.in, ...(want.out ? { out: want.out } : {}) }, whose: want.whose } : null
}
function stayWords(s: { in: string; out?: string }): string {
  return s.out ? `${dayWords(s.in)} to ${dayWords(s.out)}` : dayWords(s.in)
}
/** Decision 51 (a): the presses the held-stay check guards — after a date action, any press but a date control itself, the
 *  date form's own search or apply, a cookie layer's, a read or a close. */
export function stayGuarded(state: AgentState, map: PageMap, item: MapItem, device: StepVerdict): boolean {
  const b = state.plan?.booking
  if (!b || !DAY_KINDS.has(b.kind) || !(state.staySet || state.sawDate || (state.replies ?? []).length || (earliestFree(b) && entryPress(item)))) return false
  if (item.layer === "consent" || isDateLabel(item.label) || opensPicker(map, item) || item.type === "date") return false
  // (The date form's own search or apply, and a picker's month or week arrows: they set or show the days.)
  if (APPLY_SEARCH.test(item.label) || PICKER_NAV.test(item.label)) return false
  return !["search", "picker_apply", "read", "close", "cookies_reject", "cookies_save", "cookies_nav", "cookies_device"].includes(device.reason)
}
/** Decision 51 (b): why the model's own press on a stay's day is refused (hard), or null — only the named stay's days, the
 *  days set_dates last set, or a day the person gave; in a first-free window with nothing set yet, the window's first stay. */
function stayDayRefusal(state: AgentState, item: MapItem, pressed: string | null, map?: PageMap): string | null {
  const b = state.plan?.booking
  if (!b?.date || !pressed || !DAY_KINDS.has(b.kind)) return null
  // (Decision 56 (ii): the page's own offered stay, under all of its conditions — the stay moves there.)
  if (map && offeredMove(state, map, item)) {
    state.offeredNow = true
    return null
  }
  // (No stay set and set_dates found no date control: the model presses the days by hand, by the window's rules.)
  if (!state.staySet && (state.datesNone ?? []).length) return null
  if (personDays(state).includes(pressed)) return null
  const set = state.staySet
  if (set && !set.out && pressed > set.in && pressed <= addDays(set.in, 30)) return null
  const nights = b.dateEnd ? Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000) : nightsIn(state.request)
  const allowed = set ? [set.in, set.out] : namedDay(state) && b.dateEnd ? [b.date, b.dateEnd] : [b.date, nights ? addDays(b.date, nights) : undefined]
  if (allowed.includes(pressed)) return null
  const stay = allowed.filter((d): d is string => !!d)
  return `«${item.label}» isn't a day of this ${b.kind} (${stay.map(dayWords).join(" to ")}${set ? ", the days set_dates set" : ""}): press only those. A picker may show the chosen days only in its own grid (selected, in range) until its own «Done»/«Apply»: read that, then press it. To move the stay, use set_dates (it walks the days and says why earlier ones don't fit), or ask_user with what the page shows`
}

const unavailableWord = wordTest(UNAVAILABLE_WORDS)
/** Decision 56 (ii), round 154r's booking: the page shows no room for the held stay — a line of its own words with an
 *  unavailable word that names the held stay's first day («We have no availability here between Tue 1 Dec and Thu 3 Dec»). */
export function noRoomShown(map: PageMap, held: { in: string; out?: string }): boolean {
  return `${map.text}\n${map.outline ?? ""}`.split(/\n|(?<=[.!])\s+/).some((l) => l.length <= 300 && unavailableWord(l) && daysInText(l, held.in).includes(held.in))
}
/** The page's offered stays (a row or a link naming two days: «2 Dec – 4 Dec 2 nights From € 316»), as in and out. */
function offeredStays(map: PageMap, near: string): Array<{ id: string; in: string; out: string }> {
  return map.items.flatMap((i) => {
    if (i.label.length > 120) return []
    const days = [...new Set(daysInText(i.label, near))].sort()
    return days.length === 2 && !i.state?.includes("disabled") ? [{ id: i.id, in: days[0], out: days[1] }] : []
  })
}
/** Decision 56 (ii): 51 (b) lets the stay move through the page's own offered stay only when the request is a window with
 *  no named day, the held stay is shown with no room by the page's own sign, set_dates found no date control on this page,
 *  and the pressed stay is the earliest the page offers inside the window with the same nights. The stay set moves there,
 *  and the held stay's start is recorded as shown unavailable; 43 then reads the new stay back from the page as before. */
export function offeredMove(state: AgentState, map: PageMap, item: MapItem): boolean {
  const b = state.plan?.booking
  const held = state.staySet ?? state.stay
  if (!b?.date || !held?.out || !earliestFree(b) || namedDay(state)) return false
  if (!(state.datesNone ?? []).includes(pageKey(map.url)) || !noRoomShown(map, held)) return false
  const nights = Math.round((Date.parse(held.out) - Date.parse(held.in)) / 86_400_000)
  const last = b.dayLast ?? addDays(b.date, 13)
  const fit = offeredStays(map, b.date).filter((o) => o.in >= b.date && o.in <= last && Math.round((Date.parse(o.out) - Date.parse(o.in)) / 86_400_000) === nights && o.in !== held.in).sort((x, y) => x.in.localeCompare(y.in))
  const mine = fit.find((o) => o.id === item.id)
  if (!mine || mine.in !== fit[0].in) return false
  state.fullStarts = [...new Set([...(state.fullStarts ?? []), held.in])]
  state.staySet = { in: mine.in, out: mine.out }
  state.offeredMoved = { from: { in: held.in, out: held.out }, to: { in: mine.in, out: mine.out } }
  return true
}

/** Decision 45 amended: evidence on the page against the booking's day — another day set or named, or a date control unset
 *  or set to another day. */
export function dayAgainst(state: AgentState, map: PageMap): boolean {
  const b = state.plan?.booking
  if (!b?.date) return false
  if (otherShown(map, b.date, b.dateEnd) || otherDaySet(map, b.date) || detailsOtherDay(map, b.date)) return true
  // A date field — one that holds a value — unset, or set to another day. A strip of day buttons none of which is marked,
  // or a button that opens a picker, holds nothing either way: it isn't evidence against.
  const fields = map.items.filter((i) => i.type === "date" || ((i.role === "textbox" || i.role === "combobox") && (isDateLabel(i.label) || /\b(date|dates|check-?in|check-?out)\b/i.test(i.label))))
  return fields.some((f) => {
    const v = String(f.value ?? "").trim()
    if (!v) return true
    const d = dayOf(v, b.date)
    return !!d && d !== b.date && d !== b.dateEnd
  })
}
/** Decision 45 amended: evidence in the task for the booking's day — the task's own day press, or set_dates landing on it. */
export function dayFor(state: AgentState): boolean {
  const b = state.plan?.booking
  if (!b?.date || state.daysOff) return false
  if (b.dateEnd) return state.stay?.in === b.date && (!state.stay.out || state.stay.out === b.dateEnd)
  return state.picked?.date === b.date || state.dayByPress === b.date || state.stay?.in === b.date
}

/** A deadline's line — a free cancellation, a refund, a «pay by» — in the panel's 15 languages: its day isn't a booking day. */
const DEADLINE = /\b(cancel\w*|refund\w*|until|till|by|before|deadline)\b|stornier|kostenlos|bis zum|annul|rembours|jusqu|avant le|cancela|reembols|hasta|antes de|cancell|rimbors|fino al|entro|até|iptal|iade|kadar|отмен|возврат|до \d|скасув|повернен|キャンセル|払い戻し|まで|취소|환불|까지|取消|退款|之前|截止|إلغاء|استرداد|حتى|قبل|hủy|hoàn tiền|trước/iu

/** Decision 45 amended: a page with no date control whose own text — its form, summary or heading, as the outline gives
 *  them — names the day and no other day. */
export function textHoldsDay(map: PageMap, iso: string): boolean {
  if (dateControlShown(map)) return false
  // (The director after r151i: a ticket's details page — «Tuesday, December 1, 2026» in its summary and «Cancel for free
  // until Mon, Nov 30» under it: a deadline's day isn't a second booking day. Lines with a deadline word are left out.)
  const lines = `${map.title}\n${map.text}\n${map.outline ?? ""}`.split("\n").filter((l) => !DEADLINE.test(l)).join("\n")
  const days = new Set(daysInText(lines, iso))
  return days.has(iso) && days.size === 1
}

// A question about an account or a sign-in, in the 15 languages.
const ACCOUNT_ASK = /(?<!\p{L})(account|sign[ -]?in|log[ -]?in|register|compte|connecter|inscri\p{L}*|konto|anmeld\p{L}*|registrier\p{L}*|cuenta|iniciar sesi[oó]n|regist\p{L}*|account|accedi|conta|entrar|hesap|giri[sş]|üye\p{L}*|аккаунт\p{L}*|учётн\p{L}*|учетн\p{L}*|войти|вход\p{L}*|регистрац\p{L}*|обліков\p{L}*|увійти|tài khoản|đăng nhập|đăng ký|حساب|تسجيل)(?!\p{L})|アカウント|ログイン|会員|계정|로그인|회원|账户|帳戶|账号|帳號|登录|登入|注册|註冊/iu
// A guest way past an account wall, in the 15 languages.
const GUEST_WAY = /(?<!\p{L})(guest|without (an )?account|invit[ée]|sans compte|gast|ohne (konto|anmeldung)|invitad[oa]|sin cuenta|ospite|senza account|convidad[oa]|sem conta|misafir|üyeliksiz|гост\p{L}*|без регистрац\p{L}*|без реєстрац\p{L}*|khách|không cần tài khoản|ضيف|بدون حساب)(?!\p{L})|ゲスト|会員登録なし|비회원|游客|访客|訪客|免登录/iu
/** Decision 47 (b): the page is an account wall — a control the classes call the person's sign-in or account step, no
 *  field of the person's outside a sign-in form, and no guest way. The wall's control, or null. */
export function accountWall(map: PageMap, ctx: Parameters<typeof classify>[1]): MapItem | null {
  if (map.items.some((i) => i.lock === "personal" && !signInField(map, i))) return null
  if (map.items.some((i) => GUEST_WAY.test(i.label))) return null
  return map.items.find((i) => (i.role === "button" || i.role === "link") && (() => { const v = classify({ tool: "click", id: i.id, why: "" }, ctx); return v.cls === "self" && (v.reason === "auth" || v.reason === "account") })()) ?? null
}

/** Decision 45: a time chosen for another day than the request's named day (not a day the person gave), or null. */
export function namedDayTime(state: AgentState, item: MapItem, call: ToolCall): string | null {
  const b = state.plan?.booking
  if (!b || !namedDay(state) || DAY_KINDS.has(b.kind)) return null
  const day = call.date && /^\d{4}-\d{2}-\d{2}$/.test(call.date) ? call.date : null
  if (!day || day === b.date) return null
  if (!(call.time || looksLikeSlot(item.label) || looksLikeSlot(call.option ?? ""))) return null
  if (personDays(state).includes(day)) return null
  return `this request names its day, ${dayWords(b.date)}: a time on ${dayWords(day)} isn't for it — choose a time on ${dayWords(b.date)}, or, if that day has none the request allows, ask_user with the page's nearest real options (that day and the next free ones)`
}

/** Decision 45: the request names its day — the plan's booking has no window of days to choose in. */
export function namedDay(state: AgentState): boolean {
  const b = state.plan?.booking
  return !!b?.date && !b.dayLast && (!b.window || b.window === "none")
}

function daysRefusal(state: AgentState): string {
  const b = state.plan!.booking!
  // (Decision 45: a named day — the asked day and the day the page holds, and the person asked when it can't be had.)
  if (namedDay(state) && !b.dateEnd) {
    const held = state.picked?.date && state.picked.date !== b.date ? state.picked.date : null
    return `the page doesn't show the booking's day (${dayWords(b.date)}) set — this request names its day${held ? `, and the page holds ${dayWords(held)}` : ""}: the booking's step goes only for ${dayWords(b.date)} (or a day the person gives in an answer) — never press it for another day. Choose ${dayWords(b.date)} on the page; if it can't be had, ask_user with the page's nearest real options`
  }
  if (b.dateEnd) return `the page doesn't show this ${b.kind}'s dates set (${dayWords(b.date)} to ${dayWords(b.dateEnd)}), so this press would book without them or for other dates: never press it so. Set the dates on the page first (its own date fields, then its Search, Apply or Update), or open the place again from a list that has the dates; if the page can't take them, ask_user with what it shows`
  return `the page doesn't show the booking's day (${dayWords(b.date)}) set, so this press would book without it or for another day: never press it so. Choose the day on the page first; if the page can't take it, ask_user with what it shows`
}

const pause = (ms: number) => (ms > 0 ? new Promise<void>((res) => setTimeout(res, ms)) : Promise.resolve())

/** Decision 25–26, amended (the director after round 146's salon runs): the day the page shows — set on its own controls
 *  or text; or, on a page with no chosen-day control or summary (no other day shown set), the day whose own control the
 *  device's last date action pressed while the page then showed that day's times, with no other date action since. */
export function pageShowsDay(state: AgentState, map: PageMap, iso: string): boolean {
  return showsDay(map, iso) || (state.dayByPress === iso && !otherDaySet(map, iso) && !detailsOtherDay(map, iso))
}

/** Decision 25e (the director after b7d7ee97): on a page with the person's fields, the page's own summary outranks the
 *  device's press — its text names days and the booking's day isn't among them. The days it names, or null. */
export function detailsOtherDay(map: PageMap, iso: string): string[] | null {
  if (!map.items.some((i) => !!i.lock)) return null
  const named = daysInText(map.text ?? "", iso)
  return named.length && !named.includes(iso) ? named : null
}

/** Decision 25d: what a page shows of its days — its time labels, its day labels and the days its text names — to tell
 *  whether a press moved the day under the device's own day press. */
export function dayView(map: PageMap, iso: string): string {
  const labels = map.items.filter((i) => i.label.length <= 40 && (looksLikeSlot(i.label) || isDateLabel(i.label))).map((i) => (isDateLabel(i.label) ? dayOf(i.label, iso) ?? i.label.trim() : i.label.trim()))
  return [...new Set([...labels, ...daysInText(map.text ?? "", iso)])].sort().join("|")
}

/** 25d: the page after a press shows times or days it didn't show before it — the day may have moved. A details page
 *  showing the same day and time (a subset), a staff choice keeping the times: not moved. */
export function dayMoved(before: string, after: string): boolean {
  const had = new Set(before.split("|").filter(Boolean))
  return after.split("|").filter(Boolean).some((x) => !had.has(x))
}

/** Another day than this one set on the page: a date field's value, or a day control marked chosen. */
function otherDaySet(map: PageMap, iso: string): boolean {
  if (widgetDay(map, iso)) return true
  // (Decision 31: another day's text header with its times open shows that day.)
  return map.items.some((i) => i.label.length <= 60 && isDateLabel(i.label) && !!i.state?.some((x) => x === "selected" || x === "checked" || x === "pressed" || x === "current" || x === "expanded") && dayOf(i.label, iso) !== null && dayOf(i.label, iso) !== iso)
}

/** The map as it goes to the server: the page's amounts stay on the device (they're for its own price check). */
function sent(map: PageMap): PageMap {
  // The amounts and other sites' frame addresses stay on the device (the device acts on those itself).
  const { money: _money, frames: _frames, ...rest } = map
  // A card's text beside its link is the device's own reading of places.
  return rest.items.some((i) => i.card) ? { ...rest, items: rest.items.map(({ card: _card, ...i }) => i) } : rest
}

/** A «Да» given on the site the task is on now. */
function confirmHere(state: AgentState): void {
  const site = siteOfHost(state.host || state.startHost)
  if (!site) return
  state.confirmedSites = [...new Set([...(state.confirmedSites ?? []), site])]
  state.confirmedHere = true
}

/** Whether a «Да» was given on this host's site in this task. */
export function confirmedOn(state: AgentState, host: string): boolean {
  return !!host && !!state.confirmedSites?.includes(siteOfHost(host))
}

// Decision 13 (round 142): contacts quoted in a text, by pattern only — an e-mail address, or a run of 7+ digits of any
// script with «+», spaces, dashes, brackets or dots and no words; dates written with digits aren't phones.
const DIGIT_ZEROS = [0x30, 0x660, 0x6f0, 0x966, 0x9e6, 0xe50, 0xff10]
export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (d) => {
    const c = d.codePointAt(0) ?? 0
    const z = DIGIT_ZEROS.find((z) => c >= z && c <= z + 9)
    return z === undefined ? d : String(c - z)
  })
}
const EMAIL_RUN = /[^\s@<>()«»"“”'、，。：:;,]+@[^\s@<>()«»"“”'、，。：:;,]+\.\p{L}{2,}/gu
const PHONE_RUN = /\+?\p{Nd}[\p{Nd}\s().\-]{5,}\p{Nd}/gu
// (A run that is itself a date — «2026-12-05», «05.12.2026» — isn't a phone; a phone's own «123-45-67» is.)
const DATE_RUN = /^(?:\p{Nd}{4}[-./]\p{Nd}{1,2}[-./]\p{Nd}{1,2}|\p{Nd}{1,2}[-./]\p{Nd}{1,2}[-./]\p{Nd}{2,4})$/u
export function contactsQuoted(text: string): Array<{ kind: "email" | "phone"; value: string }> {
  const emails = [...text.matchAll(EMAIL_RUN)].map((m) => m[0].replace(/[.。]+$/u, ""))
  const rest = text.replace(EMAIL_RUN, " ")
  const phones = [...rest.matchAll(PHONE_RUN)].map((m) => m[0].trim()).filter((v) => !DATE_RUN.test(v) && asciiDigits(v).replace(/\D/g, "").length >= 7)
  return [...emails.map((value) => ({ kind: "email" as const, value })), ...phones.map((value) => ({ kind: "phone" as const, value }))]
}
/** Whether the person gave this contact: in their words (as saidInWords reads them, or the same digits in any script),
 *  or it is a live saved entry's value. */
export function contactGiven(c: { kind: "email" | "phone"; value: string }, said: string, saved: FormEntry[]): boolean {
  if (c.kind === "email") {
    const v = c.value.toLocaleLowerCase()
    return saidInWords(said, c.value) || said.toLocaleLowerCase().includes(v) || saved.some((e) => e.value.trim().toLocaleLowerCase() === v)
  }
  const digits = (x: string) => asciiDigits(x).replace(/\D/g, "")
  const d = digits(c.value)
  if (saidInWords(said, c.value)) return true
  if (contactsQuoted(said).some((q) => q.kind === "phone" && digits(q.value) === d)) return true
  return d.length >= 7 && saved.some((e) => digits(e.value) === d)
}
/** The first contact field of a kind the person gave that is still empty on this page (decision 13c), or null. Only the
 *  pressed control's own form counts: a field in another form (a sign-up or newsletter beside the booking) is skipped;
 *  a field in no form, or a press in no form, counts as before (the director's follow-up 1). */
export function emptyGivenField(map: PageMap, given: Set<string>, done: string[], pressForm?: number): { item: MapItem; kind: string } | null {
  for (const item of map.items) {
    if (item.role !== "textbox" || done.includes(item.id) || item.state?.some((x) => x === "disabled" || x === "readonly")) continue
    if (pressForm !== undefined && item.form !== undefined && item.form !== pressForm) continue
    const kind = contactField(item)
    if (!kind || !given.has(kind)) continue
    const empty = item.lock ? !!item.state?.includes("empty") : !(item.value ?? "").trim()
    if (empty) return { item, kind }
  }
  return null
}

/** A field the page marks as one it needs: its required state (the input's attribute, aria-required) or a «*» by its name. */
export function requiredField(item: MapItem): boolean {
  return !!item.state?.includes("required") || /(^|\s)\*(\s|$)|\*\s*$/.test(item.label)
}

/** Decision 58 (e), the director after r158r-c2's agoda (a booking card with the name, e-mail and phone all empty: the
 *  request named no contact, so 58 (d) saw none «given»): the contacts the booking's press needs — the ones the request
 *  gives, the ones the plan's booking lists (its form will ask for them), and every contact field the press's form marks
 *  as required. */
export function neededContacts(plan: TaskPlan | null | undefined, said: string, map: PageMap, pressForm?: number): Set<string> {
  const need = new Set<string>([...requestGives(plan, said), ...contactsQuoted(said).map((c) => c.kind)])
  for (const k of plan?.booking?.contacts ?? []) need.add(k)
  for (const item of map.items) {
    if (item.role !== "textbox" || item.state?.some((x) => x === "disabled" || x === "readonly")) continue
    if (pressForm !== undefined && item.form !== undefined && item.form !== pressForm) continue
    const kind = contactField(item)
    if (kind && requiredField(item)) need.add(kind)
  }
  return need
}

/** Whether the last fill or typing of a contact kind came back with the page's error or didn't take (decision 15e). */
function lastContactRefused(state: AgentState, kind: string): boolean {
  const last = [...state.log].reverse().find((l) => (l.call.tool === "fill" || l.call.tool === "type") && (keyKind(l.call.key ?? "") === kind || contactKind(contactAsked(/"(.*)"$/.exec(l.target ?? "")?.[1] ?? "") ?? "") === kind))
  return !!last && /didn't take|the page says|invalid|not valid/i.test(last.result ?? "")
}

/** The fields this task typed or filled (a page that keeps a field's old «empty» after typing isn't sent back for it). */
function typedIds(state: AgentState): string[] {
  // (Decision 55 (i), round 154r's agoda: only a type or fill that took. A try the field didn't take («failed: the field
  // didn't take the text») left it empty: the empty-contact check still sees it.)
  return state.log.filter((l) => (l.call.tool === "type" || l.call.tool === "fill") && l.call.id && !/^(refused|held|failed)/.test(l.result ?? "")).map((l) => l.call.id!)
}

/** An approved plan with a booking (decision 16: a priced choice in it is a choice, not a payment). */
function bookingPlan(state: AgentState): boolean {
  return !!(state.plan?.approved && state.plan.booking)
}

/** The task's request as the server and the checks hear it: the person's words with the plan's answers. */
function words(state: AgentState): string {
  const said = personWords(state.request, state.plan)
  return state.replies?.length ? `${said}\n${state.replies.join("\n")}` : said
}

/** The plan step (step 0): the plan card when it needs the person, else straight on with it approved. */
async function planStep(state: AgentState, io: RunnerIO, map: PageMap, keys: string[], here: { reminders: string; calendar: string } | null, entries: FormEntry[]): Promise<"card" | "go" | "stop"> {
  const rules = readRules(await io.rules?.().catch(() => null))
  const calendarOn = rules.calendar && here?.calendar === "yes" && !!io.calendarFree
  const site = siteOfHost(hostOf(map.url))
  const book = site ? await io.playbook?.get(site).catch(() => null) : null
  if (book?.length) state.playbook = playbookLine(book)
  state.rules = rulesLine(rules, calendarOn)
  state.ruleParty = rules.party
  state.chooseVenue = rules.chooseVenue
  state.minRating = rules.rating
  const subject = pageSubject(map)
  if (subject) state.subject = subjectLine(subject, hostOf(map.url))
  const reply = await io.ask({
    task: { id: state.id, request: state.request, lang: state.lang, startHost: state.startHost, step: 0, confirmedHere: false, token: null, strongUsed: 0, now: nowLine(), phase: "plan", ...(here ? { device: here } : {}), rules: state.rules, ...(state.playbook ? { playbook: state.playbook } : {}), ...(state.chat ? { chat: state.chat } : {}), ...(state.subject ? { subject: state.subject } : {}) },
    map: sent(map), log: [], keys
  })
  if (!reply.ok) {
    state.status = "error"
    state.error = reply.code ?? "UPSTREAM"
    if (reply.limit) state.limit = reply.limit
    return "stop"
  }
  state.token = reply.token ?? null
  if (reply.left !== undefined) state.left = reply.left
  state.step = 1
  // The chat went with the plan only (what it resolved is the plan's fromChat): not kept with the task. (Read once more
  // below, on the device, for the place its assistant suggested.)
  const chatText = state.chat ?? ""
  state.chat = undefined
  // A server without plans answered with a step: none, every «Сделать?» asks (it's asked again as step 1).
  const plan = reply.plan ? buildPlan(checkPlan(reply.plan), { map, startHost: state.startHost, request: state.request, confirmedHere: false, policy: io.policy }) : null
  state.pageKind = pageKind(map, subject, plan?.booking)
  if (!plan) return "go"
  state.plan = plan
  // Which place to book, by what it is, not by its words (128: «venue» was kept in My details; a fact is written in the
  // request's language): the question the prompt marks, or one whose options are places this page lists (its links).
  const listed = new Set([...venuesOn(map).map((v) => v.name), ...map.items.filter((i) => i.role === "link" && i.href).map((i) => i.label)].map(squashName))
  for (const q of plan.questions) if (q.fact === "venue" || q.options.filter((o) => listed.has(squashName(o))).length >= 2) q.place = true
  // A place the request (or the chat it came from) doesn't name isn't the model's to pick on the plan (124, the director:
  // a home page's first «Featured» salon taken silently): the place is asked on the card or chosen by the rules.
  // The chat counts only where the person's own words point into it («the second one», «that hotel»): a place the
  // assistant suggested there isn't their choice (129: «From the chat: … Old Town Guesthouse» for a request naming none) —
  // it's asked, the suggestion first among the options when the page lists it.
  let chatPick = ""
  if (plan.booking?.venue && plan.fromChat && namedIn(plan.booking.venue, plan.fromChat) && !namedIn(plan.booking.venue, state.request) && !(subject?.kind === "place" && subject.name === plan.booking.venue) && !POINTS.test(state.request)) {
    chatPick = plan.booking.venue
    delete plan.booking.venue
    // (Nor does a plan step that chooses it: the card asks instead.)
    plan.steps = plan.steps.filter((l) => !namedIn(chatPick, l))
    // (Nor does the card's «From the chat» line say it, below: that line is what the person's words took from the chat.)
  }
  // The place the assistant suggested in the chat, named by the plan in a field of its own (the director on 03a95321:
  // the model's own question once left it out, once put it first): never the booking's place by itself, it's the first
  // option of whichever place question the card shows, when this page lists it. A booking already placed (the request
  // names or points to its place, or this is one place's page) has nothing to ask.
  let suggested = (plan.chatPlace ?? "").trim()
  delete plan.chatPlace
  // The model leaves that field empty at times (the iPad, 2 runs in 9: no question, the task went on by the rules): the
  // device reads it itself — a place of this page the plan's «From the chat» names, else the first of this page's places
  // the chat's last answer names — unless the request points into the chat («the second one»: its own choice).
  if (!suggested && chatText && plan.booking && !plan.booking.venue && subject?.kind !== "place" && !POINTS.test(state.request)) suggested = chatSuggestion(chatText, plan.fromChat ?? "", pagePlaces(map))
  if (!chatPick && suggested && plan.booking && !plan.booking.venue && subject?.kind !== "place" && !namedIn(suggested, state.request)) {
    chatPick = suggested
    plan.steps = plan.steps.filter((l) => !namedIn(chatPick, l))
  }
  if (chatPick && plan.fromChat) plan.fromChat = plan.fromChat.replace(new RegExp(`\\s*[,;·—–-]?\\s*${chatPick.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu"), "").replace(/^[\s,;·—–-]+|[\s,;·—–-]+$/gu, "")
  if (plan.booking?.venue && !(subject?.kind === "place" && subject.name === plan.booking.venue) && !namedIn(plan.booking.venue, `${state.request} ${plan.fromChat ?? ""}`)) delete plan.booking.venue
  // The window's days, worked out here from its kind (round 142, the director's item 4); a request for «the first free
  // time» that names no window takes the standing rule's «up to N days later».
  if (plan.booking) firstFree(plan.booking, state.request)
  // (Decision 57, round 154r's cloudbeds c2: a window the request gives without naming its first day starts today in the
  // page's time zone — the plan's later day kept only when the request names it.)
  if (plan.booking) startToday(plan.booking, dayIn(plan.booking.tz || localZone()), `${state.request}\n${plan.fromChat ?? ""}`, requestLanguage(state.request, state.lang))
  if (plan.booking) Object.assign(plan.booking, windowOf(plan.booking, dayIn(plan.booking.tz || localZone()), rules.days ?? 0, nightsIn(state.request), plan.booking.tz || localZone()))
  if (plan.booking) exactTime(plan.booking, state.request)
  // A request that gives a window of days (round 141, the director's 8c): the day is the window's, never a question —
  // set_dates goes through it (a plan asked «which check-in day?» on «any two nights this month»).
  if (plan.booking?.dayLast || (plan.booking?.window && plan.booking.window !== "none")) plan.questions = plan.questions.filter((q) => !dayQuestion(q))
  // On one place's page, a booking that names no other is there: no choosing, no «I'll pick the place».
  if (subject?.kind === "place" && plan.booking && !plan.booking.venue) plan.booking.venue = subject.name
  if (subject && plan.booking?.venue) state.chooseVenue = false
  // (A stay or a rental is booked by days: the Calendar's free hours don't decide it.)
  if (plan.booking && calendarOn && !DAY_KINDS.has(plan.booking.kind)) {
    // Asked in the device's own clock, said to the model in the place's (a table in Paris from Nicosia).
    const b = plan.booking
    const from = shiftZone(b.date, b.from, b.tz)
    const until = shiftZone(b.date, b.until, b.tz)
    const free = (await io.calendarFree!({ ...b, date: from.date, from: from.time, until: until.date === from.date ? until.time : "23:59" }, rules.days).catch(() => null)) ?? undefined
    state.calendar = free && free !== "none" ? freeLineIn(free, b.tz) : free
    plan.how = { rating: rules.chooseVenue && !b.venue ? rules.rating : 0, calendar: true }
    // The booking in the Calendar afterwards: a permission of the plan, ticked (the device adds it itself, from the time
    // that was booked, with the booking page's link).
    if (!plan.perms.some((p) => p.kind === "apple" && p.reason === "event_add")) plan.perms.push({ id: "pcal", kind: "apple", reason: "event_add", label: plan.label || site, host: hostOf(map.url), on: true })
  }
  if (!state.calendar) state.rules = rulesLine(rules, false)
  if (plan.booking && !plan.how) plan.how = { rating: rules.chooseVenue && !plan.booking.venue ? rules.rating : 0, calendar: false }
  // The rule says «free in the calendar» but the app may not read it: the card offers it, the result says it wasn't
  // checked (never a silent skip).
  if (plan.booking && plan.how && rules.calendar && !DAY_KINDS.has(plan.booking.kind) && (here?.calendar === "none" || here?.calendar === "denied")) {
    plan.how.ask = here.calendar
    state.calSkipped = true
  }
  // Where to book, shown (124, the owner: «переуточнять… если эта деталь не была уточнена»): a booking that names no
  // place, on a results list, gets the place the rules would choose as a picked, changeable answer, with the next two.
  // The plan's own question about the place offers only places this page shows (125: three hotels from the model's
  // memory on a home page with none of them); fewer than two left, it's not asked here (the agent asks from a real list).
  const shown = `${map.text} ${map.items.map((i) => `${i.label} ${i.card ?? ""}`).join(" ")}`.toLocaleLowerCase()
  plan.questions = plan.questions.flatMap((q) => {
    if (q.fact !== "venue" && q.fact !== "pref:place") return [q]
    const options = q.options.filter((o) => shown.includes(o.toLocaleLowerCase()))
    return options.length >= 2 ? [{ ...q, options, ...(q.pick && options.includes(q.pick) ? {} : { pick: undefined }) }] : []
  })
  let placesListed = false
  if (plan.booking && !plan.booking.venue && rules.chooseVenue && !plan.questions.some((q) => q.kind === "venue" || q.fact === "venue" || q.place)) {
    // A results list whose cards come after the first part of the map (restaurant and salon sites' filters and map first,
    // 124): the next parts are read on the device for the places (never sent to the model).
    let seen = map
    for (let p = 2; !venuesOn(seen, plan.booking.area ?? []).length && p <= Math.min(map.parts, 4); p++) {
      const more = await io.map({ part: p }).catch(() => null)
      if (!more) break
      seen = { ...seen, items: [...seen.items, ...more.items] }
    }
    const cards = cardsOf(seen)
    const ranked = rankVenues(venuesOn(seen, plan.booking.area ?? []), cards, plan.booking.match ?? [], rules.rating, plan.booking.area ?? [], true).slice(0, 3)
    // A place that matters to the person (an appointment: a salon, a clinic) is theirs to choose: the page's best by the
    // rules with their rating and area, the one they went to last time, and «pick for me by my rules»; only a
    // remembered one is chosen already. A table at «any Italian» is the rules' choice, shown chosen and changeable.
    const personal = plan.booking.personal ?? plan.booking.kind === "appointment"
    const saidLast = savedFacts(entries)[factKey(factLabel("pref:place", plan.site ?? site))] ?? ""
    const last = saidLast.startsWith("@") ? "" : saidLast
    const fromChat = chatPick && venuesOn(seen, []).some((v) => squashName(v.name) === squashName(chatPick)) ? venuesOn(seen, []).find((v) => squashName(v.name) === squashName(chatPick))!.name : ""
    const names = [...(fromChat ? [fromChat] : []), ...ranked.map((v) => v.name).filter((n) => n !== fromChat)].slice(0, 3)
    const options = [...(last && !names.includes(last) ? [last] : []), ...names, "@auto"]
    const notes = options.map((o) => (o === last ? "@last" : o === "@auto" ? "" : venueNote(ranked.find((v) => v.name === o)!, cards)))
    placesListed = ranked.length > 0
    if (ranked.length || (personal && last)) {
      plan.questions.push({ q: "", kind: "venue", fact: "pref:place", options, notes, min: rules.rating, ...(!personal && ranked.length ? { pick: ranked[0].name } : {}) })
      // The question shows the choice: no «I'll pick the place» line besides it.
      if (plan.how) plan.how.rating = 0
    }
  }
  // The chat's suggestion, dropped as the place, comes back as the question's first option even where the page's places
  // aren't links the device can rank (129, the iPad: the stand's script-opened cards; no question was asked at all).
  if (chatPick && plan.booking && !plan.booking.venue && !plan.questions.some((q) => q.kind === "venue" || q.fact === "venue" || q.place)) {
    const own = (i: MapItem) => i.role === "link" && (!!i.card || !i.href) && i.label.trim().length >= 3 && i.label.trim().length <= 80
    const labels = [...new Set([...venuesOn(map).map((v) => v.name), ...map.items.filter(own).map((i) => i.label.trim())])]
    const first = labels.find((l) => squashName(l) === squashName(chatPick)) ?? (shown.includes(chatPick.toLocaleLowerCase()) ? chatPick : "")
    if (first) {
      const options = [first, ...labels.filter((l) => l !== first).slice(0, 2), ...(rules.chooseVenue ? ["@auto"] : [])]
      plan.questions.push({ q: "", kind: "venue", fact: "pref:place", options, notes: options.map(() => ""), min: rules.rating, place: true })
      if (plan.how) plan.how.rating = 0
    }
  }
  // Whichever place question is on the card — the model's own (it left the suggestion out, or put it in the middle) or
  // the device's — has the chat's suggestion first, chosen by nobody yet: the person picks.
  if (chatPick && plan.booking && !plan.booking.venue) {
    const q = plan.questions.find((x) => x.kind === "venue" || x.fact === "venue" || x.fact === "pref:place" || x.place)
    const onPage = [...venuesOn(map).map((v) => v.name), ...map.items.filter((i) => i.role === "link").map((i) => i.label.trim())].find((n) => squashName(n) === squashName(chatPick)) ?? (shown.includes(chatPick.toLocaleLowerCase()) ? chatPick : "")
    if (q && onPage) suggestFirst(q, onPage, listed)
  }
  // A page that is the booking's own form (its booking press is on this page, no places listed): there's no place to
  // choose, so no «I'll pick the place» (the director on 126, a stand's one-form page).
  if (plan.booking && plan.how && !placesListed && !venuesOn(map).length && plan.perms.some((p) => p.kind === "press" && p.reason === "submit" && !!p.ids?.length && p.path === pathOf(map.url))) plan.how.rating = 0
  // A place that's the person's to choose isn't «I'll pick the place»: the agent asks once it has a real list.
  if (plan.booking?.personal && !plan.booking.venue && plan.how && !plan.questions.some((q) => q.kind === "venue" || q.fact === "venue" || q.place)) plan.how.rating = 0
  // (A question about the place — the device's or the plan's own — is the choice: no «I'll pick the place» beside it, 130.)
  if (plan.how && plan.questions.some((q) => q.kind === "venue" || q.fact === "venue" || q.place)) plan.how.rating = 0
  // Nor a step saying the agent will ask it (run 4 on d05b60bb: «Asking you which stay to book», then asked again after
  // the card): the plan's own place question's words, mostly in a step, make it that step.
  for (const q of plan.questions.filter((x) => (x.kind === "venue" || x.fact === "venue" || x.place) && x.q.trim())) plan.steps = plan.steps.filter((l) => !asksSame(l, q.q))
  // A personal service's open choices, asked on the card unless the request names them (the owner on 123: «переуточнять
  // … если эта деталь не была уточнена»): the specialist («any» first, then the page's names) and the service when more
  // than one fits; a remembered answer pre-fills them. Built on the device from the plan's fields, so they're never
  // skipped; a question the plan already asks about the same names isn't asked twice.
  const b = plan.booking
  if (b?.kind === "appointment") {
    const asks = (names: string[]) => plan.questions.some((q) => q.options.some((o) => names.includes(o)))
    const lastSpecialist = savedFacts(entries)[factKey(factLabel("pref:specialist", plan.site ?? site))] ?? ""
    if (b.specialists?.length && !b.specialistNamed && !asks(b.specialists)) plan.questions.push({ q: "", kind: "specialist", fact: "pref:specialist", options: ["@any", ...b.specialists.slice(0, 3)] })
    // No names before the place's own page (a home page, a list): «any», last time's, or «I'll choose on the place's
    // page» — then the one question with the page's real names comes there.
    else if (!b.specialists?.length && !b.specialistNamed && !b.venue && placesListed) {
      const opts = ["@any", ...(lastSpecialist && lastSpecialist !== "@any" && lastSpecialist !== "@page" ? [lastSpecialist] : []), "@page"]
      plan.questions.push({ q: "", kind: "specialist", fact: "pref:specialist", options: opts, notes: opts.map((o) => (o === lastSpecialist ? "@last" : "")) })
    }
    if ((b.services?.length ?? 0) >= 2 && !asks(b.services!)) {
      const named = b.serviceNamed && b.services!.includes(b.serviceNamed) ? b.serviceNamed : ""
      if (!named) plan.questions.push({ q: "", kind: "service", fact: "pref:service", options: b.services!.slice(0, 3) })
    }
  }
  // A contact detail the booking will ask for and «Мои данные» hasn't got: asked on the card with «Запомнить», not
  // mid-task (the director on 124). The plan names the ones its booking will ask for.
  // One the request already gives («почта maria@example.com») isn't asked again (the director on 125); and when the request
  // carries someone's details, a contact still asked is likely theirs: not kept in «Мои данные» by default.
  if (plan.booking?.contacts?.length) {
    const have = new Set(liveEntries(entries).map((e) => e.key))
    const said = `${state.request} ${plan.fromChat ?? ""}`
    // (Someone's details in the request: a contact or a name written in it, typed by the plan — not a site's search box
    // the plan took for a personal field, 126.)
    // (127: «for Maria Kim» carries a name without the word «name»: a contact field the plan types from the request's words.)
    const forSomeone = plan.perms.some((p) => p.kind === "personal") && (requestGives(plan, said).size > 0 || NAME_SAID.test(said))
    for (const key of plan.booking.contacts) {
      if (!have.has(key) && !contactInWords(key, said) && !plan.questions.some((q) => q.key === key)) plan.questions.push({ q: "", kind: "contact", key, options: [], ...(forSomeone ? { once: true } : {}) })
    }
  }
  // The booking's contact form (a later page): the saved name, e-mail and phone go in as the plan's fill.
  addContactFill(plan, liveEntries(entries).map((e) => e.key), hostOf(map.url), `${state.request} ${plan.fromChat ?? ""}`, liveEntries(entries).find((e) => e.key === "name.full")?.value ?? "")
  // Nothing left to ask (every answer known from «Мои данные», this site's remembered choices or the rules; nothing paid;
  // a site booked on before): no card, the task starts with its answers in one line and Stop.
  // (A place the rules picked counts as known: the card would only show it.)
  const pre = savedAnswers(plan, savedFacts(entries)).map((a, i) => a || plan.questions[i]?.pick || "")
  if (rules.auto && plan.booking && !!book?.length && pre.every((a) => !!a.trim()) && goesAlone(plan, map)) {
    plan.answers = plan.questions.map((q, i) => ({ q: q.q || (q.kind === "venue" ? "Where to book" : ""), a: pre[i] }))
    placeFromAnswers(state, plan, pre)
    // (A booking for someone else keeps the person's own saved contacts unticked: asked if a field needs them.)
    plan.perms = plan.perms.map((p) => ({ ...p, on: !(p.reason === "contact" && plan.forOther) }))
    plan.approved = true
    plan.auto = true
    return "go"
  }
  if (planNeedsPerson(plan)) {
    state.status = "plan"
    return "card"
  }
  placeFromAnswers(state, plan, [])
  plan.approved = true
  return "go"
}


// A booking form another site serves in a frame of this page (a restaurant's or a salon's provider widget): its title,
// name or address speaks of booking in one of the 15 languages («Reservation widget», «/reservations/…», «予約»).
const bookingWord = wordTest(BOOKING_WORDS)
export function bookingFrame(f: { src: string; host: string; title?: string }): boolean {
  let where = f.host
  try {
    where = `${f.host} ${new URL(f.src).pathname}`
  } catch {
    // the address as it is
  }
  return bookingWord(`${f.title ?? ""} ${where.replace(/[/._\-?=&#+%]+/g, " ")}`)
}

const SEARCH_BOX = /search|find|treatment|salon|cuisine|restaurant|location|where|what are you looking|поиск|найти|искать|suche|recherch|buscar|cerca|pesquis|検索|검색|搜索|搜尋|بحث|tìm/i

/** A date press as the page and the task stand: why it isn't done, or null to go on. */
// Decision 14: a window's days (date to dayLast) are all asked days for a booking that isn't by days (a stay's or a
// rental's own two days keep their rules).
function windowOfPlan(state: AgentState): { first: string; last: string } | null {
  const b = state.plan?.booking
  return b && b.dayLast && b.dayLast > b.date && !DAY_KINDS.has(b.kind) ? { first: b.date, last: b.dayLast } : null
}
/** The free times a page shows inside the booking's hours (slots not greyed). */
function freeTimesShown(map: PageMap, from: string, until: string): string[] {
  return [...new Set(map.items.filter((i) => looksLikeSlot(i.label) && !greyedItem(i)).flatMap((i) => timesIn(i.label)))].filter((t) => t >= from && t <= until).sort()
}

const WALK_DAYS = 4
/** Decision 27: the walk over the window's empty days after a day press, or null when it didn't apply. */
async function walkEmptyDays(state: AgentState, io: RunnerIO, pressed: string): Promise<string | null> {
  const b = state.plan!.booking!
  const win = windowOfPlan(state)
  const day = win ? dayOf(pressed, win.first) : null
  if (!win || !day || day < win.first || day > win.last || state.walkedEmpty) return null
  let map = await io.map({}).catch(() => null)
  if (!map || freeTimesShown(map, b.from, b.until).length) return null
  // (Only a page that answers a day with its times: one that shows no time controls at all yet isn't «empty».)
  if (!map.items.some((i) => looksLikeSlot(i.label)) && !FULL_DAY.test(map.text)) return null
  const empty = [day]
  const ctx = (m: PageMap) => ({ map: m, startHost: state.startHost, request: state.request, confirmedHere: confirmedOn(state, hostOf(m.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed })
  for (let n = 0; n < WALK_DAYS; n++) {
    const next = offeredDays(map, win.first).find((o) => o.date > empty[empty.length - 1] && o.date <= win.last)
    if (!next) break
    const c: ToolCall = { tool: "click", id: next.item.id, why: "", expect: { label: next.item.label, role: next.item.role } }
    if (classify(c, ctx(map)).cls !== "free") break
    const r = await io.act(c).catch(() => null)
    if (!r?.ok) break
    state.devicePressed = [...(state.devicePressed ?? []), next.item.label]
    if (r.navigated) await io.waitPage().catch(() => {})
    const now = await io.map({}).catch(() => null)
    if (!now) break
    map = now
    const times = freeTimesShown(now, b.from, b.until)
    if (times.length) {
      state.lastDate = next.item.label
      state.lastDateId = next.item.id
      state.sawDate = true
      // (A page that marks no day chosen: the walk's own press on the day, with its times, shows it.)
      if (!showsDay(now, next.date) && !otherDaySet(now, next.date)) {
        state.dayByPress = next.date
        state.dayByPressAt = { page: pageKey(now.url), view: dayView(now, next.date) }
      }
      return `${empty.map(dayWords).join(", ")} ${empty.length > 1 ? "show" : "shows"} no free time in the asked hours, so the device pressed the next days in the window itself: ${dayWords(next.date)} shows ${times.slice(0, 6).join(", ")} — it's the chosen day now`
    }
    empty.push(next.date)
  }
  state.walkedEmpty = true
  const beyond = offeredDays(map, win.first).find((o) => o.date > win.last)
  return `${empty.map(dayWords).join(", ")} show no free time in the asked hours (the device pressed them itself)${beyond ? `; the page's nearest day beyond the request's window is «${beyond.item.label}» (${dayWords(beyond.date)})` : ""}: ask the person (ask_user) with the page's real nearest options`
}

/** The days the page's day controls offer (not greyed), with their dates, earliest first. */
export function offeredDays(map: PageMap, near: string): Array<{ date: string; item: MapItem }> {
  const out: Array<{ date: string; item: MapItem }> = []
  for (const i of map.items) {
    if (!isDateLabel(i.label) || greyedItem(i) || opensPicker(map, i)) continue
    const d = dayOf(i.label, near)
    if (d && !out.some((o) => o.date === d)) out.push({ date: d, item: i })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
/** Every day the page's day controls show (greyed or not), earliest first. */
function shownDays(map: PageMap, near: string): string[] {
  return [...new Set(map.items.filter((i) => isDateLabel(i.label) && !opensPicker(map, i)).map((i) => dayOf(i.label, near)).filter((d): d is string => !!d))].sort()
}

export function dateStep(state: AgentState, map: PageMap, item: MapItem, call?: ToolCall): string | null {
  if (looksLikeSlot(item.label)) {
    // A time is for the day the page has chosen (a salon booking site, 124: «Sat 26 Dec» greyed and pressed wasn't chosen; 11:30 was
    // the first day's, «booked» as the 26th): the day it's said to be on must be the chosen one.
    const day = (call?.date && /^\d{4}-\d{2}-\d{2}$/.test(call.date) ? call.date : "") || state.plan?.booking?.date || ""
    if (day) {
      const chosen = map.items.filter((i) => isDateLabel(i.label) && i.state?.some((x) => x === "selected" || x === "pressed" || x === "current" || x === "checked"))
      const mine = dayItems(map, day)
      const words = dayWords(day)
      if (chosen.length && mine.length && !chosen.some((c) => mine.some((m) => m.id === c.id)))
        return `the page's chosen day is «${chosen[0].label}», not ${words}: the times shown are for that day. Press ${words} first, or ask with what the page shows`
      if (!chosen.length && mine.length && mine.every(greyedItem))
        return `${words} shows greyed and isn't chosen on the page, so the times shown aren't for it: read what the page says for that day (that it's full, or the next day it's free) and ask_user with the page's real nearest options`
    }
    // A time: the dates got somewhere.
    state.dateSteps = 0
    return null
  }
  if (!isDateLabel(item.label)) return null
  // A control that opens the picker isn't a day chosen (the director's real-site run on 10eed066: a picker's button showing
  // «26 Nov 2026» refused six times as «before the asked day»): one that says it opens a popup or a list, a date field, or
  // Day cells in a calendar or a strip are still checked.
  if (opensPicker(map, item)) return null
  const greyed = greyedItem
  if (greyed(item)) {
    // The day asked for, greyed: pressed once, the page's answer is what counts (a strip greys days not loaded yet).
    const target = state.plan?.booking?.date
    if (target && !state.pressedTarget && dayItems(map, target).some((i) => i.id === item.id)) {
      state.pressedTarget = true
      state.sawDate = true
      return null
    }
    const days = map.items.filter((i) => isDateLabel(i.label))
    // A strip that shows every day greyed until one is tapped: one tap, then read again.
    if (days.length >= 3 && days.every(greyed) && !state.wokeStrip) {
      state.wokeStrip = true
      return null
    }
    return `«${item.label}» is shown as not available on the page (greyed or disabled): don't press it. Choose an available day the rules allow (the page may name its next free day), or ask_user once with the page's real nearest options`
  }
  // Another day than the asked one (124, a restaurant's widget: «Sat 28 Nov» pressed for «Saturday 26 December»): never
  // an earlier one; a later one only once the page has shown the asked day (full, or not there).
  const asked = state.plan?.booking?.date
  const pressed = asked ? dayOfOnPage(map, item.label, asked) : null
  // (Decision 51 (b), hard: on a stay, the model's own day press goes only on the named stay's days, the days set_dates
  // last set, or a day the person gave; in a first-free window the stay moves only through set_dates.)
  const allowedWhy = stayDayRefusal(state, item, pressed, map)
  if (allowedWhy) {
    state.hardDay = true
    return allowedWhy
  }
  // (Decision 56 (ii): the press on the page's own earliest offered stay is the stay's move — its days are the stay's now.)
  if (state.offeredNow) {
    state.offeredNow = false
    state.stay = { ...(state.stay ?? {}), in: state.staySet!.in, out: state.staySet!.out } as typeof state.stay
    state.sawDate = true
    state.picked = { date: state.staySet!.in }
    state.lastDate = item.label
    state.lastDateId = item.id
    return null
  }
  // The stay set_dates set (a window's stay, its first day landed): its own two days are always the person's request.
  if (state.stay && pressed && (pressed === state.stay.in || pressed === state.stay.out || (!state.stay.out && pressed > state.stay.in && pressed <= addDays(state.stay.in, 30)))) {
    if (!state.stay.out && pressed > state.stay.in) state.stay.out = pressed
    state.lastDate = item.label
    state.lastDateId = item.id
    return null
  }
  // A stay's or a rental's last day (check-out, return), once the first was pressed: the range's second press.
  const end = state.plan?.booking?.dateEnd
  if (end && pressed === end && state.lastDate && state.lastDate !== item.label) {
    state.lastDate = item.label
    return null
  }
  // A stay's or a rental's days are the request's own (check-in, check-out): another day is the person's to choose, never
  // the rules' (125, the iPad: 27 pressed as check-in for «26 to 28»).
  if (asked && pressed && end && pressed !== asked && pressed !== end && state.plan?.booking && DAY_KINDS.has(state.plan.booking.kind))
    return `«${item.label}» isn't a day of this ${state.plan.booking.kind} (${dayWords(asked)} to ${dayWords(end)}): press only those two. A picker may show the chosen days only in its own grid (selected, in range) until its own «Done»/«Apply»: read that, then press it; if those days really can't be chosen, ask_user with what the page shows`
  // A day inside the request's window (decision 14a: «this week», a strip offering only 29 and 30 Nov for a window from
  // the 27th): an asked day, never «isn't the asked day». Earliest first: a later one while the page offers an earlier
  // window day this task hasn't pressed is sent back once. Distinct days pressed in ascending order walk the window and
  // don't count toward «two date steps went nowhere».
  const win = windowOfPlan(state)
  if (win && pressed && pressed >= win.first && pressed <= win.last) {
    const tried = state.windowPressed ?? []
    const earlier = offeredDays(map, win.first).find((o) => o.date >= win.first && o.date < pressed && !tried.includes(o.date))
    if (earlier && !state.windowEarlier) {
      state.windowEarlier = true
      return `«${item.label}» is inside the request's window, but the page offers an earlier day in it, «${earlier.item.label}» (${dayWords(earlier.date)}): press that one first — the earliest free day comes first`
    }
    state.sawDate = true
    state.picked = { date: pressed }
    if (state.lastDate === item.label) return `«${item.label}» was pressed already: the page answered it. Choose another available day the rules allow, or ask_user once with the page's real nearest options`
    const ascending = !tried.includes(pressed) && tried.every((d) => d < pressed)
    state.windowPressed = [...tried, pressed]
    if (!ascending) {
      const steps = (state.dateSteps ?? 0) + 1
      if (steps > 2) return "two date steps went nowhere: don't press more dates. ask_user once now, with the page's real nearest options: the next free day the page names, another specialist on the asked day, another place"
      state.dateSteps = steps
    }
    state.lastDate = item.label
    state.lastDateId = item.id
    return null
  }
  if (asked && pressed && pressed !== asked) {
    if (pressed < asked) return `«${item.label}» is before the asked day (${dayWords(asked)}): go to the asked day instead (the calendar's next-month arrow, or the date strip scrolled)`
    if (!state.sawDate && !dayItems(map, asked).length) return `«${item.label}» isn't the asked day (${dayWords(asked)}), and the page hasn't shown that day yet: go to it first`
  }
  if (pressed && asked && !(end && pressed === end)) state.picked = { date: pressed }
  const steps = (state.dateSteps ?? 0) + 1
  if (state.lastDate === item.label) return `«${item.label}» was pressed already: the page answered it. Choose another available day the rules allow, or ask_user once with the page's real nearest options`
  if (steps > 2) return "two date steps went nowhere: don't press more dates. ask_user once now, with the page's real nearest options: the next free day the page names, another specialist on the asked day, another place"
  state.dateSteps = steps
  state.lastDate = item.label
  state.lastDateId = item.id
  return null
}

const cancelWord = wordTest(CANCEL_TERMS_WORDS)

/** The page's own words about cancelling (a sentence of its text, or a short control naming the terms), or "". */
export function cancelTerms(map: PageMap): string {
  const sentence = map.text.split(/(?<=[.!?。！？])\s+|\n+/).map((x) => x.trim()).find((x) => x.length >= 8 && x.length <= 220 && cancelWord(x))
  if (sentence) return sentence
  return map.items.find((i) => (i.role === "link" || i.role === "button" || i.role === "summary" || i.role === "other") && i.label.length <= 80 && cancelWord(i.label))?.label ?? ""
}

/** The recap before the booking's last press, or null when it's what was asked on a site booked on before (B2). */
export function recapOf(state: AgentState, map: PageMap, always = false): Recap | null {
  const b = state.plan?.booking
  if (!b) return null
  const p = { ...(state.picked ?? {}), ...(state.daysAtPress ? { date: state.daysAtPress.date } : {}) }
  const otherDay = !!p.date && p.date !== b.date
  const otherTime = !!b.at && !!p.time && p.time !== b.at
  // The place it opened isn't the first one chosen (the next one, when the first had no slot that fits).
  const otherPlace = (state.venues?.tried.length ?? 0) > 1
  const terms = state.playbook ? "" : cancelTerms(map)
  // A day the request named only by its weekday («next Friday» on a Wednesday: this week's or the next?): its date is in
  // front of the person before the last press (128).
  const vague = weekdayOnly(state.request ?? "", todayIso())
  if (!otherDay && !otherTime && !otherPlace && !terms && !vague && !always) return null
  const tried = state.venues?.tried.at(-1)
  // (Whatever way the place was chosen: the list's, the request's, the page's own name, the card the agent opened — 129:
  // «Booking: Fri, Dec 4 – Sun, Dec 6» with no place after the stay was opened from a script-opened card.)
  const subject = pageSubject(map)
  const place = (tried && state.venues?.list.find((v) => v.url === tried)?.name) || b.venue || (subject?.kind === "place" ? subject.name : "") || state.placeOpened || ""
  const price = recapPrice(state, map)
  return {
    ...(place ? { place: place.slice(0, 80) } : {}),
    ...(p.date || b.date ? { date: p.date || b.date } : {}),
    ...(b.dateEnd ? { dateEnd: state.daysAtPress?.dateEnd ?? b.dateEnd } : {}),
    ...(p.time ? { time: p.time } : {}),
    ...(otherDay ? { askedDate: b.date } : {}),
    ...(otherTime ? { askedTime: b.at } : {}),
    ...(otherPlace ? { otherPlace: true } : {}),
    ...(terms ? { terms: terms.slice(0, 220) } : {}),
    ...(state.bounced ? { again: { field: state.bounced.field.slice(0, 60), ...(state.staleFix?.to ? { to: state.staleFix.to.slice(0, 60) } : {}) } } : {}),
    ...(state.servicePressed ? { service: state.servicePressed.slice(0, 80) } : {}),
    ...(state.serviceOK && state.serviceOffer && !state.serviceUnread ? { serviceOther: state.serviceOffer.asked.slice(0, 60) } : {}),
    ...(price ? { price } : {})
  }
}

/** Decision 24: the recap's price — the page's total when it shows one (the largest, after subtotals); else the first
 *  per-night, per-person or per-unit amount with its count and the device's sum; else the page's one amount, its basis
 *  unknown. Never two bases as one. */
export function recapPrice(state: AgentState, map: PageMap): Recap["price"] | undefined {
  const all = pricedIn(map.text ?? "")
  if (!all.length) return undefined
  const totals = all.filter((p) => p.basis === "total")
  if (totals.length) {
    const t = totals.reduce((a, b) => (b.value > a.value ? b : a))
    return { amount: t.raw, basis: "total", ...(t.taxes ? { taxes: t.taxes } : {}), ...(t.count ? { count: t.count } : {}) }
  }
  const each = all.find((p) => p.basis === "night" || p.basis === "person" || p.basis === "unit")
  if (each) {
    const b = state.plan?.booking
    const nights = state.stay?.in && state.stay.out ? Math.round((Date.parse(state.stay.out) - Date.parse(state.stay.in)) / 86_400_000) : b?.dateEnd ? Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000) : 0
    const n = each.count ?? (each.basis === "night" ? nights : peopleSaid(state.request) ?? 0)
    return { amount: each.raw, basis: each.basis, ...(each.taxes ? { taxes: each.taxes } : {}), ...(n > 1 ? { count: n, worked: withValue(each.raw, each.value * n) } : {}) }
  }
  return new Set(all.map((p) => p.value)).size === 1 ? { amount: all[0].raw, basis: "unknown" } : undefined
}

/** An amount as the page writes it with another value in its place, in the page's own grouping («3 900 ₽» → «7 800 ₽»). */
export function withValue(raw: string, v: number): string {
  const num = /\d[\d\s\u00a0\u202f.,']*\d|\d/.exec(raw)
  if (!num) return raw
  const sep = /\d[\s\u00a0\u202f]\d{3}(?!\d)/.test(num[0]) ? " " : /\d,\d{3}(?!\d)/.test(num[0]) ? "," : /\d\.\d{3}(?!\d)/.test(num[0]) ? "." : ""
  const dec = sep === "," ? "." : sep === "." ? "," : /,\d{1,2}$/.test(num[0]) ? "," : "."
  const whole = Math.trunc(v)
  const cents = Math.round((v - whole) * 100)
  const grouped = sep ? String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, sep) : String(whole)
  return raw.replace(num[0], cents ? `${grouped}${dec}${String(cents).padStart(2, "0")}` : grouped)
}

/** A date field on the page (a widget's own setting) whose value is another day than the asked one, or null. */
// Decision 40: a field named as the stay's end, in the 15 languages (check-out, departure, until…).
const END_FIELD = /(check-?out|departure|depart|return|end date|until|salida|regreso|abreise|rückgabe|départ|retour|partenza|ritorno|saída|partida|volta|çıkış|dönüş|выезд|отъезд|возврат|виїзд|повернення|チェックアウト|出発|返却|체크아웃|반납|退房|离店|離店|還車|还车|trả phòng|ngày đi|المغادرة|الخروج|العودة)/iu

/** A date field on the page (a widget's own setting) whose value is another day than the booking's, or null. Decision 40:
 *  a field named as the stay's end — or the second of a start and end pair — is judged against the end day; with no end day
 *  known, it isn't judged. */
export function widgetDay(map: PageMap, iso: string, end?: string): MapItem | null {
  const fields = map.items.filter((i) => !!i.value && !i.lock && (i.type === "date" || ((i.role === "textbox" || i.role === "combobox" || i.role === "select") && (isDateLabel(i.value) || /^\d{4}-\d{2}-\d{2}$/.test(i.value)))))
  for (const [n, i] of fields.entries()) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(i.value!) ? i.value! : dayOf(i.value!, iso)
    if (!day) continue
    const isEnd = END_FIELD.test(`${i.label} ${i.hint ?? ""}`) || (fields.length === 2 && n === 1 && !END_FIELD.test(fields[0].label))
    if (isEnd) {
      if (end && day !== end) return i
      continue
    }
    // (A stay's check-out field holding its last day is the booking's own, 129: «Check-out shows 2026-12-06, not 4 Dec».)
    if (day !== iso && day !== end) return i
  }
  return null
}

/** A link's full address without its fragment, or "". */
function linkTo(href: string, page: string): string {
  try {
    return new URL(href, page).toString().split("#")[0]
  } catch {
    return ""
  }
}

/** The days a link's address carries (its query's YYYY-MM-DD values) when none of them is the booking's, or null. */
export function staleDates(href: string, b: PlanBooking | undefined): string | null {
  if (!b) return null
  let days: string[] = []
  try {
    days = [...new URL(href, "https://x.invalid").searchParams.values()].filter((v) => /^\d{4}-\d{2}-\d{2}$/.test(v))
  } catch {
    return null
  }
  if (!days.length || days.includes(b.date) || (b.dateEnd && days.includes(b.dateEnd))) return null
  return days.slice(0, 2).join(", ")
}

export function seesDate(map: PageMap, iso: string): boolean {
  return dayItems(map, iso).length > 0
}

// The page naming its next free day or time, in any of the 15 languages (lexicon).
const nextFreeWord = wordTest(NEXT_FREE_WORDS)

/** Where the page names its next free day: the sentence of its text that says so, and a control that goes there. */
export function nextFreeSaid(map: PageMap): { text: string; button?: string } | null {
  const button = map.items.find((i) => (i.role === "button" || i.role === "link") && i.label.length <= 60 && nextFreeWord(i.label))?.label
  const sentence = map.text.split(/(?<=[.!?。！？])\s+|\n+/).map((x) => x.trim()).find((x) => x.length <= 200 && nextFreeWord(x))
  if (!sentence && !button) return null
  return { text: (sentence ?? button ?? "").slice(0, 160), ...(button ? { button } : {}) }
}

/** A day or slot the page shows as not choosable (marked by the map). */
function greyedItem(i: MapItem): boolean {
  return !!i.state?.some((x) => x === "unavailable" || x === "disabled")
}

/** Whether the page asks for the person's details: an empty field of theirs (name, e-mail, phone) on screen. */
export function detailsForm(map: PageMap): boolean {
  return map.items.some((i) => i.lock === "personal" && !i.value && i.where !== "above" && i.where !== "below" && (i.role === "textbox" || i.role === "combobox"))
}

/** A value as compared with a saved one (spaces, case and a phone's separators aside). */
function normalizeValue(v: string): string {
  return v.toLocaleLowerCase().replace(/[\s()\-.]+/g, "").trim()
}

/** A results list seen in a booking whose place the agent chooses: its fitting places, ranked, kept with the task; the
 *  place the tab is on now counts as tried. */
function noteVenues(state: AgentState, map: PageMap): void {
  const b = state.plan?.booking
  if (!b || b.venue || !(state.chooseVenue || state.plan?.askPlace) || !state.plan?.approved) return
  if (!state.venues) {
    const list = venuesOn(map, b.area ?? [])
    if (list.length) {
      // (Places to ask the person about are only ones in the area the request names: a home page's promoted hotels
      // elsewhere aren't a list to ask from, 125.)
      // So are places on the task's start page, which isn't a search's answer (a home page's promoted places).
      const strict = !!state.plan?.askPlace || sameTaskPage(state.url, map.url)
      const ranked = rankVenues(list, cardsOf(map), b.match ?? [], state.minRating ?? 4.5, b.area ?? [], strict).slice(0, 8)
      if (ranked.length) state.venues = { list: ranked, tried: [] }
    }
  }
  const here = state.venues?.list.find((v) => onVenue(map.url, v))
  if (here && !state.venues!.tried.includes(here.url)) state.venues!.tried.push(here.url)
}

function venuesLine(v: NonNullable<AgentState["venues"]>): string {
  return v.list.map((x, i) => `${i + 1}. «${x.name}» (${x.rating}, ${x.reviews} reviews)${v.tried.includes(x.url) ? " — tried" : ""}`).join("; ")
}

/** The next place by the rules, opened by its own link (never the model's «back»); false when none is left. */
async function openNext(state: AgentState, io: RunnerIO, why: string): Promise<boolean> {
  const next = state.venues?.list.find((v) => !state.venues!.tried.includes(v.url))
  if (!next || !io.open) return false
  state.venues!.tried.push(next.url)
  state.dateSteps = 0
  state.lastDate = undefined
  state.wokeStrip = false
  state.sawDate = state.pressedTarget = state.dateNudged = false
  state.greyTarget = undefined
  await io.open(next.url)
  state.log.push({ call: { tool: "go", why: next.name }, result: `the device opened the next place by the rules, «${next.name}» (${next.rating}, ${next.reviews} reviews), because ${why.slice(0, 160)}` })
  state.lines.push(line({ tool: "go" }, { cls: "free", reason: "next_place" }, null, true, next.name))
  state.stillReads = 0
  state.slotRefusals = 0
  state.lastWasRead = false
  await io.save(state)
  return true
}

/** The person's saved facts by the name a plan asks them by (factKey → value). */
function savedFacts(entries: FormEntry[]): Record<string, string> {
  return Object.fromEntries(liveEntries(entries).filter((e) => e.key === "fact").map((e) => [factKey(e.label), e.value]))
}

/**
 * Whether a booking's plan may start without its card: what it may do is pressing the booking's own button, putting
 * saved details into the fields the plan saw, and the Calendar event, and nothing on the way is paid (no price to
 * pay, no payment page, no deposit or no-show fee, no step of the person's that pays). Signing in, a code or a
 * captcha still stop it later, as the person's.
 */
export function goesAlone(plan: TaskPlan, map: PageMap): boolean {
  // A booking's price (a haircut's €18, paid there) isn't paying now; paying online is the page's (a payment page, card
  // fields, a deposit or no-show fee, a «Pay» button) and always the person's.
  if ((plan.prices.length && !plan.booking) || map.pay || map.deposit || plan.self.some((x) => x.reason === "pay")) return false
  return plan.perms.every((p) => (p.kind === "press" && p.reason === "submit") || p.kind === "fill" || (p.kind === "apple" && p.reason === "event_add"))
}

/** How a site's booking went last time, as the model hears it. */
function playbookLine(steps: string[]): string {
  return `Last time on this site the booking went: ${steps.map((x) => `«${x}»`).join(" → ")}. Go the same way while the pages match; when they don't, go on as usual. It is only a hint: what each step may do is decided as always.`
}

/** The controls a finished booking pressed, in order (no typed or filled values): next time's hint. */
export function playbookOf(log: LogEntry[]): string[] {
  const out: string[] = []
  for (const e of log) {
    if (!e.call || (e.call.tool !== "click" && e.call.tool !== "select") || /^(failed|refused)/.test(e.result)) continue
    const label = (e.call.tool === "select" ? e.call.option : /"(.*)"$/.exec(e.target ?? "")?.[1]) ?? ""
    const t = label.replace(/\s+/g, " ").trim().slice(0, 60)
    if (t && out[out.length - 1] !== t) out.push(t)
  }
  return out.slice(0, 12)
}

/** The times a page offers as free for the slot being chosen: a time list's options, or its slot buttons (not greyed). */
function freeTimes(map: PageMap, call: ToolCall, item?: MapItem): string[] {
  if (call.tool === "select" && item?.options?.length) return item.options.filter((o) => !/\[unavailable\]$/.test(o)).flatMap((o) => timesIn(o).slice(0, 1))
  return map.items.filter((i) => (i.role === "button" || i.role === "link" || i.role === "radio" || i.role === "option") && looksLikeSlot(i.label) && !i.state?.some((x) => x === "unavailable" || x === "disabled")).flatMap((i) => timesIn(i.label).slice(0, 1))
}

/**
 * A time slot pressed in a booking that looks at the Calendar: the model says its date and time, and the device checks
 * them against the person's events (with the buffers). A busy one is refused, whatever the model thought; a refusal's
 * reason goes back to it. (null: the step goes on.)
 */
async function slotRefusal(state: AgentState, io: RunnerIO, call: ToolCall, label: string, map?: PageMap, item?: MapItem): Promise<string | null> {
  const b = state.plan?.booking
  if (!b || (call.tool !== "click" && call.tool !== "select")) return null
  if (!looksLikeSlot(label)) return null
  const date = /^\d{4}-\d{2}-\d{2}$/.test(call.date ?? "") ? call.date! : ""
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(call.time ?? "") ? call.time! : ""
  if (!date || !time) return "a time slot: say its date (YYYY-MM-DD) and time (HH:MM) in date and time when you press it, so the device can check it"
  const why = await slotWhy(state, io, b, date, time, map, call, item)
  // Only a slot that went through is the booking's (127: 19:30 refused after 20:00 was chosen, and the recap said 19:30).
  if (!why) state.picked = { date, time }
  return why
}

/** Decision 20: a time across the request's stated bound («after 18:00»: 17:30), said to the model; null inside it. */
/** Decision 24: the booking's press against the person's price limit — refused when every amount of the limit's basis
 *  (and currency) on the page is over it, or, once, when the page shows none of its basis (the device names what it
 *  found). Any answer of the person's after the refusal approves the press. */
export function limitWhy(state: AgentState, map: PageMap): { why: string; rule: AgentRule } | null {
  const b = state.plan?.booking
  if (!b?.priceMax) return null
  const answered = (state.replies?.length ?? 0) > (state.limitAt ?? -1) && state.limitAt !== undefined
  if (answered) return null
  const basis: Basis = b.priceBasis ?? "unknown"
  const cur = (b.priceCur ?? "").toLowerCase().replace(/\s/g, "")
  const curOf = (raw: string) => raw.replace(/[\d\s\u00a0\u202f.,']/g, "").toLowerCase()
  const all = pricedIn(map.text ?? "")
  const same = all.filter((p) => p.basis === basis && (!cur || curOf(p.raw) === cur || curOf(p.raw).includes(cur) || cur.includes(curOf(p.raw))))
  const limit = `${b.priceCur ?? ""}${b.priceMax} ${basisWords(basis)}`.trim()
  if (same.length) {
    if (same.some((p) => p.value <= b.priceMax!)) return null
    state.limitAt = state.replies?.length ?? 0
    const shown = same.slice(0, 2).map((p) => `${p.raw} ${basisWords(p.basis)}`).join(", ")
    return { rule: "price_limit", why: `the page's price, ${shown}, is over the person's limit (${limit}): no booking's press — ask them (ask_user: the price as the page shows it, its basis, and their limit), or choose another that fits, or end with what you found` }
  }
  if (!all.length || state.limitAsked) return null
  state.limitAsked = true
  state.limitAt = state.replies?.length ?? 0
  const found = all.slice(0, 3).map((p) => `${p.raw} ${basisWords(p.basis)}`).join(", ")
  return { rule: "price_basis", why: `the person's limit is ${limit}, and the page shows no amount of that basis — it shows ${found}${basesIn(map.text ?? "").length > 1 ? " (different bases: never compare or add them)" : ""}: no booking's press yet — ask the person once whether it fits their limit (ask_user, the page's amounts with their bases as shown), never work it out against the limit yourself` }
}

// Decision 50: a word of approximation beside a clock time, in the 15 languages — the only thing that loosens a named time.
const APPROX_TIME = /(?<!\p{L})(around|about|approx\p{L}*|roughly|or so|circa|ca\.|etwa|gegen|ungefähr|so um|vers|environ|aux alentours|hacia|sobre las|alrededor|aproximadamente|verso|intorno|più o meno|cerca de|por volta|lá pelas|civarı|gibi|sularında|около|примерно|приблизительно|ближе к|близько|приблизно|десь|khoảng|tầm|chừng|حوالي|تقريبا|نحو)(?!\p{L})|[~≈]|頃|ごろ|くらい|ぐらい|쯤|경에|左右|大约|大概|前后|前後/iu
/** Decision 50: the device, not the plan, decides whether the request's named time is exact — a clock time with no word of
 *  approximation beside it in the person's words: the window is that time, whatever the plan's from and until say. */
// Decision 50 (d): the request's own words for the earliest free days, in the 15 languages — they make the days a window
// from the named start, whatever the plan's fields say (r151l's ja dates-rangefull: the plan fixed 4–6 Dec for «the first
// free days from 4 Dec»).
const FIRST_FREE = /first (free|available|open)|earliest|next (free|available|open)|as soon as possible|\basap\b|soonest|erste\p{L}* (freie|verfügbare|mögliche)|frühest|nächste\p{L}* (freie|verfügbare)|so bald wie möglich|baldmöglichst|premi\p{L}+ (dates? )?(libre|disponible)|au plus tôt|dès que possible|prochaine?s? (date |place )?disponible|primer\p{L}* (fechas? )?(libre|disponible)|lo antes posible|cuanto antes|lo más pronto|próxim\p{L}* (fechas? )?(libre|disponible)|prim\p{L} (date |data )?(liber|disponibil)|prima possibile|al più presto|prossim\p{L} (data )?disponibil|primeir\p{L}* (datas? )?(livre|disponíve)|o mais (cedo|rápido) possível|próxim\p{L}* (data )?disponíve|ilk (boş|müsait|uygun)|en erken|en kısa (sürede|zamanda)|перв\p{L}* свободн|ближайш\p{L}* (свободн|доступн)|как можно (скорее|раньше)|перш\p{L}* вільн|найближч\p{L}* (вільн|доступн)|якомога (швидше|раніше)|最初の空|最短|最も早い|一番早い|できるだけ早く|가장 빠른|첫 (빈|가능한|예약 가능)|최대한 빨리|最早|第一个空|第一個空|尽快|盡快|sớm nhất|trống đầu tiên|càng sớm càng tốt|أول (موعد |تاريخ )?(متاح|شاغر|فارغ)|أقرب (موعد|تاريخ|وقت)|في أقرب وقت/iu
// (The director's hands-on pass on the 2.8 candidate, and r159r-w1: «Get 2 adult tickets for the first day with free tickets»
// — the plan named tomorrow with no window, and the tickets were booked for 3 Dec with today free. «The first day with free
// tickets» is the first free day: its connector and up to two words between, in the 15 languages.)
const FIRST_DAY_FREE = /first (day|date)s? (with|that has|that have|having|where there (is|are)|when there (is|are))( \p{L}+){0,2} (free|available|open)|primer\p{L}* (día|fecha) (con|en (el|la) que (haya|hay))( \p{L}+){0,2} (libre|disponible)|premi\p{L}+ (jour|date) (avec|où il y a)( \p{L}+){0,2} (libre|disponible)|erste\p{L}* (Tag|Datum|Termin) (mit|an dem es)( \p{L}+){0,2} (frei|verfügbar)|prim\p{L} (giorno|data) (con|in cui ci sono)( \p{L}+){0,2} (liber|disponibil)|primeir\p{L}* (dia|data) (com|em que há)( \p{L}+){0,2} (livre|disponíve)|(boş|müsait|uygun)( \p{L}+){0,2} (olan|bulunan) ilk gün|перв\p{L}* (день|дат\p{L}*|числ\p{L}*) (со?|когда есть|где есть)( \p{L}+){0,2} (свободн|доступн)|перш\p{L}* (день|дат\p{L}*) (з|із|коли є)( \p{L}+){0,2} (вільн|доступн)|(空き|空いて|残り)[^\s。、]{0,12}最初の日|(빈|남은|예약 가능한|가능한)( \p{L}+){0,2} 첫날|第一(个|個)有(空|票|余|餘)|ngày đầu tiên (còn|có)( \p{L}+){0,2} (trống|vé)|أول يوم( \p{L}+){0,3} (متاح|شاغر|فارغ|متوفر)/iu
// «From <day>» with one day named: the start of a window, not a fixed day («from 4 to 6 December» names two: a stay's days).
const FROM_DAY = /(?<!\p{L})(from|starting|beginning|ab|à partir du?|dès le|desde|a partir del?|dal|da|a partir de|с|з|від|từ|من|ابتداءً? من)\s+(the\s+|dem\s+|el\s+|le\s+)?\d|\d\s*(\p{L}{0,10}\s*)?(以降|から|이후|부터|起|以后|以後|之后|itibaren|['’]?(den|dan|ten|tan) itibaren)/iu
/** Decision 57: today in a time zone (the page's, the plan's tz), YYYY-MM-DD; the device's own day when it's unknown. */
export function dayIn(zone: string, d = clock()): string {
  if (!zone) return localDay(d)
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
  } catch {
    return localDay(d)
  }
}

// «Tomorrow» and «the day after tomorrow» in the 15 languages: a relative day the request names.
const TOMORROW = /(?<!\p{L})(tomorrow|morgen|übermorgen|demain|après-demain|mañana|pasado mañana|domani|dopodomani|amanhã|depois de amanhã|yarın|öbür gün|завтра|послезавтра|післязавтра|ngày mai|ngày kia|غدا|غداً|بعد غد)(?!\p{L})|明日|明後日|あした|あさって|내일|모레|明天|后天|後天/iu
/** Decision 57: whether the request names this day — its date, «tomorrow» for today's next day (the day after for the one
 *  after), or its weekday's name (the request's language or English). */
export function dayNamedIn(text: string, day: string, today: string, lang: string): boolean {
  if (daysInText(text, day).includes(day)) return true
  if ((day === addDays(today, 1) || day === addDays(today, 2)) && TOMORROW.test(text)) return true
  const at = new Date(`${day}T12:00:00Z`)
  const lower = text.toLocaleLowerCase()
  for (const l of [lang.replace("_", "-"), "en"]) {
    for (const width of ["long"] as const) {
      try {
        const name = new Intl.DateTimeFormat(l, { weekday: width, timeZone: "UTC" }).format(at).toLocaleLowerCase().replace(/\.$/, "")
        const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name)
        if ((cjk ? name.length >= 2 : name.length >= 4) && (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name) ? lower.includes(name) : new RegExp(`(?<!\\p{L})${name.slice(0, Math.min(name.length, Math.max(4, name.length - 2))).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(lower))) return true
      } catch {
        // an unknown language: English alone
      }
    }
  }
  return false
}
/** Decision 57 (a): a window the request gives without naming its first day (next_days, first_free, this_week,
 *  this_month) starts today in the page's time zone; the plan's later day is kept only when the request names it. A
 *  stay's first end moves with it, its nights kept. (b) Whether today is free is the page's own sign's (set_dates, 43). */
export function startToday(b: PlanBooking, today: string, words: string, lang: string): void {
  if (!b.date || b.date <= today || !b.window || !["next_days", "first_free", "this_week", "this_month"].includes(b.window)) return
  if (dayNamedIn(words, b.date, today, lang)) return
  // (The director after r155a-x3: «the first free dates from 1 December» with the plan's own 2 Dec — the request names its
  // first day, and the window starts there, not today: the earliest day it names from today on, before the plan's.)
  // (The director after r155e-dates, ar dates-range: the window starts today only when the request names no day at all — a
  // request that names days, none of them before the plan's, keeps the plan's.)
  const days = daysInText(words, b.date).filter((d) => d >= today)
  if (days.length && !days.some((d) => d < b.date)) return
  const named = days.filter((d) => d < b.date).sort()
  const start = named[0] ?? today
  const nights = b.dateEnd ? Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000) : 0
  b.date = start
  if (b.dateEnd && nights > 0) b.dateEnd = addDays(start, nights)
}

export function firstFree(b: PlanBooking, request: string): void {
  if (!b.date || (b.window && b.window !== "none") || b.dayLast) return
  // (The director after r155e-dates: the request's day words read as the date readers read them — Arabic «من ٤ إلى ٦».)
  const words = dayText(request)
  const from = FROM_DAY.test(words) && daysInText(words, b.date).length === 1
  if (!FIRST_FREE.test(words) && !FIRST_DAY_FREE.test(words) && !from) return
  b.window = "first_free"
  // (A stay's days in a window are its start and its nights: the plan's fixed end goes.)
  if (DAY_KINDS.has(b.kind)) delete b.dateEnd
}

export function exactTime(b: PlanBooking, request: string): void {
  if (!b.at || DAY_KINDS.has(b.kind) || APPROX_TIME.test(request)) return
  if (!timesIn(request).includes(b.at)) return
  b.atExact = true
  b.from = b.at
  b.until = b.at
}

export function boundWhy(b: PlanBooking, time: string): string | null {
  // (Decision 50: a named time is exact — another time is the person's to agree, with the page's nearest free times.)
  if (b.atExact && b.at && time !== b.at) return `${time} isn't the time the request names (${b.at}, exactly): choose ${b.at}, or if the page has no ${b.at}, ask_user with the page's nearest free times`
  if (b.notBefore && time < b.notBefore) return `${time} is outside the time the request states (not before ${b.notBefore}): choose a slot at ${b.notBefore} or later, or ask with the page's nearest real slots`
  if (b.notAfter && time > b.notAfter) return `${time} is outside the time the request states (not after ${b.notAfter}): choose a slot at ${b.notAfter} or earlier, or ask with the page's nearest real slots`
  return null
}

async function slotWhy(state: AgentState, io: RunnerIO, b: PlanBooking, date: string, time: string, map?: PageMap, call?: ToolCall, item?: MapItem): Promise<string | null> {
  // The request's window (its time widened by the rules), checked with or without the Calendar (a restaurant, 121 sweep:
  // 13:15 pressed for «17:30»).
  const bound = boundWhy(b, time)
  if (bound) return bound
  if (b.from && b.until && (time < b.from || time > b.until)) return `${time} is outside the time the request and the rules allow (${b.from}–${b.until}): choose a slot inside it, or ask with the page's nearest real slots`
  // The nearest free time to the one the request names is the device's sum, not the model's (127: 19:30 booked for
  // «19:10» with 19:00 free, 19:30 for «20:10» with 20:00 free): a nearer one the page offers is chosen instead.
  // With no time named, the earliest free one in the part of the day asked (127 stand: «Monday morning», 09:30 free,
  // 10:00 chosen). Said once per slot: a model that keeps its choice after hearing it (a grid of several days whose
  // times aren't this day's) goes on.
  const target = b.at || (b.from && b.until ? b.from : "")
  const once = `${date} ${time}`
  if (target && map && !state.nearSaid?.includes(once)) {
    let nearer = nearerTimes(target, time, freeTimes(map, call!, item), b.from, b.until).filter((t) => !boundWhy(b, t))
    if (nearer.length && state.calendar && io.slotFree) {
      const fits: string[] = []
      for (const t of nearer.slice(0, 3)) {
        const h = shiftZone(date, t, b.tz)
        if ((await io.slotFree(h.date, h.time, b.minutes).catch(() => null)) !== false) fits.push(t)
      }
      nearer = fits
    }
    if (nearer.length) {
      state.nearSaid = [...(state.nearSaid ?? []), once].slice(-12)
      return b.at
        ? `${nearer[0]} is free on the page and nearer to the asked ${b.at} than ${time}: choose ${nearer[0]}`
        : `${nearer[0]} is free on the page and earlier in the asked time (${b.from}–${b.until}) than ${time}: with no time named, the earliest free one — choose ${nearer[0]}`
    }
  }
  if (!state.calendar || !io.slotFree) return null
  // The page's time is the place's; the Calendar is asked in the device's.
  const here = shiftZone(date, time, b.tz)
  const free = await io.slotFree(here.date, here.time, b.minutes).catch(() => null)
  if (free === false) return `${date} ${time} is busy in the person's calendar (their event, with time to get there). Free then: ${state.calendar}. Choose another time the rules allow and say in the summary why`
  if (free === true) state.slot = { date, time }
  return null
}

/** Runs the task until it needs the person, ends, or fails. Saves the state at every stop. */
export async function drive(state: AgentState, io: RunnerIO): Promise<AgentState> {
  while (state.status === "running") {
    if (state.step >= io.maxSteps) {
      state.status = "done"
      // Never only «too many steps»: what it got to, from its last line (the panel shows it as not finished).
      state.summary = state.summary || lastWords(state)
      state.error = "steps"
      break
    }
    // Two steps left: the model hears it should finish now and say what it found, or ask how to go on.
    if (state.step >= io.maxSteps - 2 && !state.refused) state.refused = "only 2 steps are left: call done now saying what you found and what is left for the person, or ask_user with choices for the way on"
    // The page's amounts only when a price may be checked: the plan's first look, or a plan that saw prices.
    // A booking reads them too: a deposit or a no-show fee on its page makes paying the person's step.
    const money = (state.step === 0 && !!io.planning && !state.plan) || (!!state.plan?.approved && (state.plan.prices.length > 0 || !!state.plan.booking))
    // (A read that fails while the page is changing, a site's form opened on its own page on the iPad, 124: the same as
    // no answer — wait for the page and read again, never the task's end.)
    // The part of the map the model asked for with read_page (a long slot list: the times after noon come in part 2;
    // 125, the iPad: four reads of part 1 again, then «stuck»); the next step is back on the first part.
    const part = state.readPart
    state.readPart = undefined
    const opts = { money, ...(part ? { part } : {}), ...(state.openParts?.parts.length ? { open: state.openParts.parts, openUrl: state.openParts.page } : {}), words: requestWords(state.request) }
    // (An empty map — the page between two documents after «back» — is no map: read again, never sent to the server, which
    // refused it, the director's real-site run on 10eed066.)
    const read = async () => {
      const m = await io.map(opts).catch(() => null)
      return m && (m.items.length || m.text.trim()) ? m : null
    }
    let map = await read()
    if (!map) {
      await io.waitPage().catch(() => {})
      map = await read()
    }
    if (!map) {
      await io.waitPage().catch(() => {})
      map = await read()
    }
    if (!map) {
      state.status = "error"
      state.error = "page"
      break
    }
    state.host = hostOf(map.url)
    const pageNow = pageLink(map.url)
    if (pageNow && state.trail?.[state.trail.length - 1] !== pageNow) state.trail = [...(state.trail ?? []), pageNow].slice(-30)
    // (The address the last tap's page tried to open in a new tab: a link on this map, only while it's the same page.)
    if (state.openedLink && state.openedLink.page && state.openedLink.page !== map.url) state.openedLink = undefined
    if (state.openedLink && !state.openedLink.page) state.openedLink.page = map.url
    // (Never a stale one: the check and the open go by the same address.)
    map = { ...map, items: map.items.filter((i) => i.id !== NEW_TAB_ID) }
    if (state.openedLink) map.items.push({ id: NEW_TAB_ID, role: "link", label: `${state.openedLink.from || addressWords(state.openedLink.url)} (opens in a new tab)`.slice(0, 90), href: mapHref(state.openedLink.url, map.url) } as MapItem)
    checkDayLine(state, map)
    noteVenues(state, map)
    // A layer over the page that isn't the task (rewards, a newsletter, the site's app, notifications, location): closed
    // by its own «Not now» / «×» as a free step, never a question, never «Accept» or «Allow» (the director on 124). Only
    // once the person started the task; cookie banners are the cookie closer's.
    // (The same layer back after the same press, 124: a «Collect points… Keep earning» step a «Continue» opens: that press
    // leads through it, so it's left to the model with a word, not closed again.)
    const lastPress = [...state.log].reverse().find((l) => l.call.tool === "click" && !/closed a layer over the page/.test(l.result ?? ""))?.target
    if (map.promo && lastPress && (state.closedAfter ?? []).includes(lastPress)) {
      if (!state.refused) state.refused = `a layer over the page came back after «${lastPress}» ("${map.promo.label}" closes it): it's that press's next step — go through it with its own button to continue, unless it only offers something the task doesn't need`
    } else if (map.promo && (!io.planning || state.plan?.approved) && (state.popups ?? 0) < 3) {
      state.popups = (state.popups ?? 0) + 1
      if (lastPress) state.closedAfter = [...(state.closedAfter ?? []), lastPress]
      await perform(state, io, { tool: "click", id: map.promo.id, why: "" }, { cls: "free", reason: "close" }, `button "${map.promo.label.slice(0, 60)}"`)
      const shown = state.lines[state.lines.length - 1]
      if (shown) shown.popup = true
      const logged = state.log[state.log.length - 1]
      if (logged) logged.result = `${logged.result} (the device closed a layer over the page that wasn't the task)`
      continue
    }
    // A cookie layer the product's closer left (decision 13a): the device refuses optional cookies itself by the
    // layer's own control the classifier calls cookies_reject — never an accept, which stays the person's — once per
    // page address and three a task; when that changes nothing the banner is the model's, as before.
    if ((!io.planning || state.plan?.approved) && (state.cookieDevice ?? 0) < 3 && !(state.cookiePages ?? []).includes(map.url)) {
      const ctx = { map, startHost: state.startHost, request: words(state), confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed }
      const byReason = (reason: string) => map.items.find((i) => {
        if (i.where !== "dialog" || (i.role !== "button" && i.role !== "link")) return false
        const v = classify({ tool: "click", id: i.id, why: "" }, ctx)
        return v.cls === "free" && v.reason === reason
      })
      // (Decision 44 (b): no refusal in the layer — its «save my choices» when every optional toggle shows off.)
      const reject = byReason("cookies_reject") ?? byReason("cookies_save")
      if (reject) {
        state.cookieDevice = (state.cookieDevice ?? 0) + 1
        state.cookiePages = [...(state.cookiePages ?? []), map.url]
        rule(state, "cookie_device")
        await perform(state, io, { tool: "click", id: reject.id, why: "" }, { cls: "free", reason: "cookies_reject" }, `button "${reject.label.slice(0, 60)}"`)
        const shown = state.lines[state.lines.length - 1]
        if (shown) shown.popup = true
        const logged = state.log[state.log.length - 1]
        if (logged) logged.result = `${logged.result} (the device refused optional cookies itself: «${reject.label.slice(0, 60)}»)`
        continue
      }
    }
    // (15d, general: the page's message about a field is from before the field was changed — said once, in one line.)
    if (state.staleFix && !state.staleFix.said && state.staleFix.msg && fieldMessages(map) === state.staleFix.msg && !state.refused) {
      state.staleFix.said = true
      state.refused = `«${state.staleFix.msg.slice(0, 120)}» was shown before «${state.staleFix.label.slice(0, 40)}» was changed${state.staleFix.to ? ` (to «${state.staleFix.to.slice(0, 40)}»)` : ""}: the page checks it again only on its next press — press it again rather than reading that message as the answer`
    }
    // Decision 43 (c): an earliest-free stay's starts the page shows greyed, kept for the booking's press.
    const fb = state.plan?.booking
    if (state.plan?.approved && fb?.date && DAY_KINDS.has(fb.kind) && !fb.dateEnd) {
      // (Decision 43 (d), the director after round 152's cloudbeds n-w2: 1 and 2 Dec were disabled only because the picker
      // was in its check-out step after a 3 Dec check-in — «before» days, not sold out. Only the page's own sign counts.)
      const grey = map.items.filter((i) => i.label.length <= 60 && isDateLabel(i.label) && signedUnavailable(map, i, fb.date)).map((i) => dayOf(i.label, fb.date)).filter((d): d is string => !!d && d >= fb.date)
      if (grey.length) state.fullStarts = [...new Set([...(state.fullStarts ?? []), ...grey])].slice(-62)
    }
    if (state.plan?.approved && state.plan.booking?.date && !state.sawDate) {
      const days = dayItems(map, state.plan.booking.date)
      // (Or set in the page's own date field: a stay list with «Check-in 2026-12-04», 129.)
      if (days.some((i) => !greyedItem(i)) || showsDay(map, state.plan.booking.date)) state.sawDate = true
      else if (days.length) state.greyTarget = days[0].label
      // A window whose first day the page's day control doesn't offer (decision 14b: a strip listing only bookable days,
      // 29 and 30 Nov for a window from the 27th): that is the page's answer for it, when the earliest day it shows is
      // later than the first and no later than a week after the window's end; a control parked far away isn't.
      const win = windowOfPlan(state)
      const shown = win && !days.length ? shownDays(map, win.first) : []
      if (win && shown.length && shown[0] > win.first && shown[0] <= addDays(win.last, 7)) {
        state.sawDate = true
        const inWin = offeredDays(map, win.first).filter((o) => o.date >= win.first && o.date <= win.last)
        const nearest = offeredDays(map, win.first).find((o) => o.date > win.last)
        const line = inWin.length
          ? `the page's day control doesn't offer ${dayWords(win.first)}; the days it offers in the request's window: ${inWin.map((o) => `«${o.item.label}»`).join(", ")} — the earliest first`
          : `the page's day control doesn't offer ${dayWords(win.first)}, and none in the request's window${nearest ? `; the page's nearest day is «${nearest.item.label}» (${dayWords(nearest.date)})` : ""}`
        if (!state.refused) state.refused = line
      }
    }
    // A booking whose form is a booking provider's frame on this page (a restaurant's provider widget, 121 sweep: «I've tried "Book a
    // table" five times»): the device opens that form on its own page, once; the provider counts as this task's site.
    const widget = state.plan?.approved && state.plan.booking && !state.widgetOpened ? map.frames?.find(bookingFrame) : undefined
    if (widget && io.open) {
      state.widgetOpened = widget.src
      await io.open(widget.src)
      state.confirmedSites = [...new Set([...(state.confirmedSites ?? []), siteOfHost(widget.host)])]
      state.log.push({ call: { tool: "go", why: widget.host }, result: `the booking form is ${widget.host}'s frame on this page, which you can't see inside: the device opened it on its own page — go on there` })
      state.lines.push(line({ tool: "go" }, { cls: "free", reason: "booking_form" }, null, true, widget.host))
      continue
    }
    // No progress: reads in a row on a page that didn't change. Two: the model is told to stop reading and say what it
    // found (or ask how to go on); four: the task stops, not finished.
    const sig = pageSig(map)
    state.stillReads = state.lastWasRead && state.lastSig === sig ? (state.stillReads ?? 0) + 1 : 0
    state.lastSig = sig
    state.lastWasRead = false
    if ((state.stillReads ?? 0) >= 4 && !detailsForm(map) && (await openNext(state, io, "the page stopped changing"))) continue
    if ((state.stillReads ?? 0) >= 4) {
      state.status = "done"
      state.error = "stuck"
      state.summary = state.summary || lastWords(state)
      break
    }
    if ((state.stillReads ?? 0) >= 2) state.refused = "no progress: the page hasn't changed over your last reads. Don't read it again. If the person's words, their answers or <rules> already decide what to do now (another time inside the window, the next day the rules allow: press it), do it; otherwise tell them what you found and ask how to go on (ask_user with choices), or call done"
    const stored = withNameParts(await io.entries().catch(() => [] as FormEntry[]))
    // The card's contact answers not kept in «Мои данные» count for this task (filled by key, like saved ones).
    const extra = (state.oneTime ?? []).filter((o) => !liveEntries(stored).some((e) => e.key === o.key))
    const entries = extra.length ? [...stored, ...extra.map((o) => ({ id: `once-${o.key}`, key: o.key, label: "", value: o.value, updatedAt: 0 }) as FormEntry)] : stored
    // (15a2: the person's international phone, known for this step.)
    state.phoneKnown = knownPhone(state, entries)
    // (15e2: up front, once a task — a phone field with a country list on the page while the person's international
    // number is known: the device sets that list itself when the number goes in, so the model doesn't.)
    if (state.phoneKnown && !state.dialNoted && !state.refused) {
      const tel = map.items.find((i) => i.role === "textbox" && (i.type === "tel" || contactField(i) === "phone") && !!dialControl(map, i))
      if (tel) {
        state.dialNoted = true
        state.refused = `the country list beside «${tel.label.slice(0, 40)}» is set by the device itself for the person's number when the number goes in: don't select it — type the number, then go on`
      }
    }
    // (Decision 56 (i): the day controls the page shows now and before the last step — a press that opened a calendar.)
    state.datesBefore = state.datesNow ?? 0
    state.datesNow = map.items.filter((i) => i.label.length <= 60 && isDateLabel(i.label)).length
    // (Decision 55 (ii): the phone-code list didn't open for the device's press — the person is told so, in the request's
    // language, the control and its value named; no question for a number the field can't take.)
    // (Decision 58 (c): the hold stands while the control shows another country's code. A reply that leaves it so is asked
    // again — it never releases the hold; the third ask unanswered by a change ends the task, nothing booked.)
    if (state.dialStuck) {
      const h = state.dialStuck
      const held = dialHeld(state, map)
      const answered = !!h.said && state.log.slice(h.askedAt ?? 0).some((l) => l.call.tool === "ask_user" && /^the person answered/.test(l.result ?? ""))
      if (!held) {
        if (h.said) state.noteNext = `the phone code «${h.label.slice(0, 40)}» shows the code of the person's number now: type the number into the phone field, then go on`
        state.dialStuck = undefined
      } else if (!h.said || answered) {
        h.asks = (h.asks ?? 0) + 1
        const question = dialStuckLine(requestLanguage(state.request, state.lang), h.label, held.shown, h.phone)
        if (h.asks > 3) {
          rule(state, "dial_stuck")
          state.log.push({ call: { tool: "ask_user", question }, result: `refused: the phone code «${h.label.slice(0, 40)}» still shows ${held.shown} after the person's answers — nothing is booked under another country's code` })
          state.status = "done"
          state.error = "stuck"
          state.summary = question
          break
        }
        h.said = true
        rule(state, "dial_stuck")
        state.log.push({ call: { tool: "ask_user", question }, result: `held for the person: the phone code «${h.label.slice(0, 40)}» shows ${held.shown} and its list didn't open for the device's press${h.asks > 1 ? " (asked again: the answer didn't change the code)" : ""}` })
        h.askedAt = state.log.length
        state.status = "asked"
        state.summary = question
        break
      }
    }
    // (Decision 19: on a venue's page or its service list, the device finds the plan's service across the whole page.)
    await serviceRowsOn(state, io, map)
    const keys = [...new Set(liveEntries(entries).map(modelKey))]
    const here = (await io.device?.().catch(() => null)) ?? null
    if (state.step === 0 && io.planning && !state.plan) {
      const p = await planStep(state, io, map, keys, here, entries)
      if (await io.isStopped?.()) {
        state.status = "stopped"
        break
      }
      if (p !== "go") break
      await io.save(state)
      continue
    }
    const plan = planLine(state.plan)
    const reply = await io.ask({
      task: { id: state.id, request: requestWithAnswers(state.request, state.plan), lang: state.lang, startHost: state.startHost, step: state.step, confirmedHere: confirmedOn(state, hostOf(map.url)), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed, flexible: !!state.plan?.booking && !namedDay(state), hard: state.hard ?? [], token: state.token, strongUsed: state.strongUsed, strongCalls: state.strongCalls ?? 0, now: nowLine(), ...(here ? { device: here } : {}), ...(plan ? { plan } : {}), ...(state.rules ? { rules: state.rules } : {}), ...(state.calendar ? { calendar: state.calendar } : {}), ...(state.playbook ? { playbook: state.playbook } : {}), ...(state.venues ? { venues: venuesLine(state.venues) } : {}), ...(state.subject ? { subject: state.subject } : {}), ...(state.datesNone?.includes(pageKey(map.url)) ? { noDates: true } : {}) },
      map: sent(map), log: noted(state), ...(state.refused ? { refused: state.refused } : {}), ...(state.data ? { data: state.data } : {}), keys
    })
    state.refused = undefined
    state.data = undefined
    if (await io.isStopped?.()) {
      state.status = "stopped"
      break
    }
    if (!reply.ok || !reply.call || !reply.verdict) {
      state.status = "error"
      state.error = reply.code ?? "UPSTREAM"
      if (reply.limit) state.limit = reply.limit
      break
    }
    if (state.step === 0) {
      state.token = reply.token ?? null
      if (reply.left !== undefined) state.left = reply.left
    }
    state.step++
    if (reply.strong) state.strongUsed++
    // (Decision 54: the server's count of this step's calls to the stronger model; a server from before it said only the
    // «failed twice» step and 48's trigger.)
    state.strongCalls = (state.strongCalls ?? 0) + (typeof reply.strongCalls === "number" ? Math.max(0, reply.strongCalls) : (reply.strong ? 1 : 0) + (reply.hard ? 1 : 0))
    // (Decision 48: the strong step's trigger the server used — each goes once a task.)
    if (reply.hard === "step20" || reply.hard === "before_question") state.hard = [...new Set([...(state.hard ?? []), reply.hard])]
    const call = reply.call
    let target = reply.target ?? null
    // set_dates: the device sets the booking's dates itself (setdates.ts); the plan's days only.
    if (call.tool === "set_dates") {
      await datesStep(state, io, map, call)
      await io.save(state)
      continue
    }
    // «back» only to a page this task was on before, on the task's site: the task's first page is the floor.
    if (call.tool === "back") {
      const trail = state.trail ?? []
      const before = trail.length >= 2 ? trail[trail.length - 2] : ""
      if ((!before || siteOfHost(hostOf(before)) !== siteOfHost(state.startHost)) && !softPass(state, io, "back_floor", call)) {
        rule(state, "back_floor")
        state.log.push({ call, result: `refused: «back» here would leave the pages of this task (this is the first page it opened, or the one before it is another site's): use this page's own links or search instead` })
        state.refused = "«back» would leave this task's pages: use the page's own links or search"
        await io.save(state)
        continue
      }
      state.trail = trail.slice(0, -1)
    }
    if (call.tool === "done") {
      // A press the plan lists as the agent's own hasn't happened: one more step for it, or «done» again with the
      // reason in the summary (the stand: a cart «done» before its «Add to cart»).
      // (Not once the booking's press went: run 1 on d05b60bb pressed «Reserve» again for a planned «Book now» the page
      // never had, after «Your stay is booked».)
      const missing = state.bookPress ? null : missingPress(state.plan, state.log)
      if ((missing && !state.doneNudged) && !softPass(state, io, "done_press", call)) {
        state.doneNudged = true
        rule(state, "done_press")
        state.log.push({ call: { tool: "done" }, result: `refused: the plan's press "${missing.label}" hasn't happened yet — do it now, or call done again and say in the summary why it is left` })
        await io.save(state)
        continue
      }
      // A page that asks for the person's details is the booking's next step, not its end (the director, round 141: at
      // an empty «Enter your details» the agent ended and said the booking might have gone through): sent back once.
      // (Decision 39: never on a sign-in or registration form — that page is the person's.)
      if ((state.plan?.booking && !state.detailsNudged && !confirmedOnPage(map) && map.items.some((i) => i.lock === "personal" && (i.state ?? []).includes("empty") && i.where !== "above" && i.where !== "below" && !signInField(map, i))) && !softPass(state, io, "details_next", call)) {
        state.detailsNudged = true
        rule(state, "details_next")
        state.log.push({ call: { tool: "done" }, result: `refused: this page asks for the person's details — the booking's next step, not its end: fill them from <saved> (ask once for one that's missing), then press the booking's own button; never tell the person a booking may have gone through when the page shows no confirmation` })
        await io.save(state)
        continue
      }
      state.status = "done"
      state.summary = call.summary ?? ""
      await afterBooking(state, io, call, here, map)
      break
    }
    // The model's answer failed the code's check twice: the task ends with an error, not an empty question.
    // …except a control the page shows disabled while it settles (a salon's «Continue» greyed for a moment after a
    // service was added: three tries at it ended the task): the device waits for the page and reads again, twice.
    if (reply.verdict.reason === "bad_call" && /is disabled/.test(reply.call?.why ?? "") && (state.disabledWaits ?? 0) < 2) {
      state.disabledWaits = (state.disabledWaits ?? 0) + 1
      await io.waitPage().catch(() => {})
      state.log.push({ call: { tool: "read_page", why: "" }, result: `${reply.call?.why ?? "that control is disabled"} on the page now (it may still be loading): the device waited and reads the page again — choose what it shows enabled, or wait for it` })
      continue
    }
    if (reply.verdict.reason === "bad_call") {
      state.status = "error"
      state.error = "bad_call"
      break
    }
    // A booking whose place the agent chose (the request named none): before a question, the next place or two by the
    // rules (a salon booking site, 120: it asked about the first barbershop's slots instead of trying the next).
    // A form asking for the person's details is the booking going on, not the place failing (the director on 23e9:
    // a restaurant was left for a required e-mail): no next place for it.
    // The specialist question the person asked for on the place's page («I'll choose there»): it passes the question
    // guards below once (they're for questions about places and days).
    const chosenAsk = call.tool === "ask_user" && !!state.askSpecialist
    if (chosenAsk) state.askSpecialist = false
    // The place question the plan left to the agent (askPlace), asked from a list of places: once, past the guards below.
    const placeAsk = call.tool === "ask_user" && !!state.plan?.askPlace && !state.placeAsked && !!state.venues?.list.length
    if (placeAsk) state.placeAsked = true
    // (19g: the question about the service the page hasn't got passes at once — a true question.)
    const serviceAsk = call.tool === "ask_user" && !!state.serviceNone && !state.serviceNone.asked
    if (serviceAsk) state.serviceNone!.asked = true
    // (In the last two steps a question goes to the person: the device opening the next place instead spent the last
    // step and the task ended with nobody asked, 126 on a hotel site.)
    const details = detailsForm(map) || chosenAsk || placeAsk || serviceAsk || state.step >= io.maxSteps - 2
    if (call.tool === "ask_user" && !details && state.plan?.booking && !state.plan.booking.venue && state.chooseVenue && (state.venueNudges ?? 0) < 2 && (await openNext(state, io, call.question ?? ""))) {
      state.venueNudges = (state.venueNudges ?? 0) + 1
      continue
    }
    // (Not on a page that is one place's own booking page — it lists no places and has the booking's own controls: days,
    // times, a date field, a details form — the director's real-site run on 10eed066: a restaurant's, a salon's and a
    // hotel's own pages refused every question.)
    if ((call.tool === "ask_user" && !details && state.plan?.booking && !state.plan.booking.venue && state.chooseVenue && (state.venueNudges ?? 0) < 2 && !state.venues && !ownBookingPage(map)) && !softPass(state, io, "place_find", call)) {
      state.venueNudges = (state.venueNudges ?? 0) + 1
      // No list was ever seen (a home page, an error page with a search box, one featured place): the site's own search
      // finds the places, never «back» to a list that isn't there (a salon marketplace, 121 sweep: it went back to nothing and
      // then said it had checked several places).
      const box = map.items.find((i) => (i.role === "textbox" || i.role === "combobox") && !i.lock && (i.type === "search" || SEARCH_BOX.test(i.label)))
      rule(state, "place_find")
      state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: box ? `refused: the request names no place, so it's yours to find: type what the request asks (the service or cuisine, and the area) into the site's search box #${box.id} "${box.label.slice(0, 60)}", search, then choose from the list by the rules` : "refused: the request names no place, so it's yours to find: open the site's own search or the category that fits (its search box, «Barbers», «Restaurants»), then choose from the list by the rules; ask only after two places didn't fit, with their real slots" })
      continue
    }
    // The asked day shown greyed and never pressed (a strip that greys days it hasn't loaded): the device presses it once
    // itself and the page's answer goes to the model, instead of a question about a day nobody looked at (a salon booking site, 124:
    // sent back once, the model asked again; pressed, «full», with its next free day).
    // A window with no offered day in it on the page (decision 14c): the question that offers the page's nearest day
    // beyond the window is a true question — it passes at once, once (the day of the person's answer is then the asked
    // day, as before).
    const winNow = call.tool === "ask_user" && !details && state.plan?.approved && !state.windowAsked ? windowOfPlan(state) : null
    const offeredNow = winNow ? offeredDays(map, winNow.first) : []
    const askDays = winNow ? daysInText(`${call.question ?? ""} ${(call.choices ?? []).join(" ")}`, winNow.first) : []
    // (Decision 27: the device walked the window's days and none showed a free time: the question is a true one too.)
    const windowTrue = !!winNow && ((state.sawDate === true && !offeredNow.some((o) => o.date >= winNow.first && o.date <= winNow.last) && offeredNow.some((o) => o.date > winNow.last && askDays.includes(o.date))) || state.walkedEmpty === true)
    if (windowTrue) state.windowAsked = true
    const greyDay = !windowTrue && call.tool === "ask_user" && !details && state.plan?.approved && state.plan.booking?.date && !state.sawDate && !state.pressedTarget
      ? dayItems(map, state.plan.booking.date).find(greyedItem)
      : undefined
    if ((greyDay) && !softPass(state, io, "day_grey", call)) {
      state.pressedTarget = true
      state.sawDate = true
      await perform(state, io, { tool: "click", id: greyDay.id, why: `«${greyDay.label}» pressed once to read the page's answer for the asked day` }, { cls: "free", reason: "click" }, `button "${greyDay.label.slice(0, 60)}"`)
      rule(state, "day_grey")
      state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `held: the device pressed the asked day «${greyDay.label}» first (it showed greyed); read the page's answer for it, then go on or ask with what the page shows` })
      continue
    }
    // The page names its own next free day (in its words, or a button to it) and the model asks
    // instead (124, a salon strip: «27 and 28 have no times, open only until 9 Dec» while the page said its next free
    // day was the 28th): sent back once with the page's own words, so the rules decide or the question offers that day.
    if (!windowTrue && call.tool === "ask_user" && !details && state.plan?.approved && state.plan.booking && !state.nextNudged) {
      const said = nextFreeSaid(map)
      if ((said) && !softPass(state, io, "next_free", call)) {
        state.nextNudged = true
        const why = `the page names its next free day: «${said.text}»${said.button ? `, with its own control «${said.button}»` : ""}. Go there (that control, or that day) and choose by the rules and the request; ask only if that day doesn't fit them, offering it. Don't call days closed the page didn't say were`
        rule(state, "next_free")
        state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${why}` })
        state.refused = why
        continue
      }
    }
    // A booking widget whose own date field shows another day than the asked one (B3: «your time isn't available» read
    // as no slot): sent back once to set the field first.
    const field = !windowTrue && call.tool === "ask_user" && !details && state.plan?.approved && state.plan.booking?.date && !state.widgetNudged ? widgetDay(map, state.stay?.in ?? state.plan.booking.date, state.stay?.out ?? (state.plan.booking.dateEnd || undefined)) : null
    if ((field) && !softPass(state, io, "date_field", call)) {
      state.widgetNudged = true
      const why = `the page's own date field «${field.label.slice(0, 40)}» shows ${field.value}, not ${dayWords(state.plan!.booking!.date)}: set it to the asked day first (and the party, then the time), read the page's slots for that day, then go on; ask only with what it shows then`
      rule(state, "date_field")
      state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A question about the booking's day before the page ever showed that day: sent back once, to go to it first.
    if (call.tool === "ask_user" && !details && state.plan?.approved && state.plan.booking?.date && !state.sawDate && !state.dateNudged && !dayNote(state, io, "day_unseen", `the page hadn't shown ${dayWords(state.plan.booking.date)} when this was asked: if the answer leaves the day open, the page's own days are what to go by`)) {
      state.dateNudged = true
      // (Round 141, design-141: the device goes to the day itself — and, with a window, on to the next days — instead of
      // sending the model there; the model's question is answered by what the page shows then.)
      if (!state.greyTarget) {
        const went = await datesStep(state, io, map, { tool: "set_dates", why: "", date: state.plan.booking.date }, true)
        if ((went && !went.fallback) && !softPass(state, io, "day_unseen", call)) {
          state.refused = `your question came before the page had shown the day; the device went to it itself: ${went.line}. Go on from what the page shows now; ask only with what it showed`
          await io.save(state)
          continue
        }
      }
      const day = dayWords(state.plan.booking.date)
      const why = state.greyTarget
        ? `«${state.greyTarget}» shows greyed, which can mean the page hasn't loaded that day yet: press it once and read what the page says (its free times, or that it's full and its next free day), then go on; ask only with days and times the page showed as free`
        : `the page hasn't shown ${day} yet, so whether it's free isn't known: go to that day first — when the page shows no dates yet, choose what the request asks to reach them (the closest fitting service's own choose or book button; a near name is fine), then the page's calendar or date button and its «next month» arrow, or the date strip scrolled — read it, then go on; ask only with days the page showed as free`
      rule(state, "day_unseen")
      state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // The place was the person's answer on the card: a question about the place again is refused with that answer (one
    // question, once) — unless the chosen place couldn't be opened or has nothing for the days, and the question says so.
    const placeAgain = call.tool === "ask_user" && !chosenAsk && !placeAsk && !serviceAsk ? askedPlaceAgain(state, call, map) : null
    if ((placeAgain && (state.placeAgain ?? 0) < 2) && !softPass(state, io, "place_again", call)) {
      state.placeAgain = (state.placeAgain ?? 0) + 1
      rule(state, "place_again")
      state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${placeAgain}` })
      state.refused = placeAgain
      continue
    }
    // A question asking leave to use a contact the person gave (decision 13b: «please confirm +44 20 7946 0000 so I can
    // type it»): sent back once a task; a second such question goes to the person.
    if (call.tool === "ask_user" && !state.givenAsk) {
      const quoted = contactsQuoted(`${call.question ?? ""}\n${(call.choices ?? []).join("\n")}`)
      // (15e amended, «c»: a question quoting a value of a kind the page refused isn't sent back either.)
      const refused = (kind: string) => map.items.some((i) => i.state?.includes("invalid") && contactField(i) === kind) || lastContactRefused(state, kind)
      const hit = quoted.find((c) => contactGiven(c, words(state), liveEntries(entries)) && !refused(c.kind))
      // The same question with no value quoted (the director's follow-up 2: «Salon Mira needs your phone number… What
      // is it?» while the request gives it): one e-mail or phone asked for by contactAsked's own words, and the person's
      // words carry one of that kind by pattern. Never for a name; one allowance with the quoted kind.
      const askedKind = quoted.length ? null : contactKind(contactAsked(call.question ?? "") ?? "")
      // (15e: not when the page refused that kind's value — its field marked invalid, or the last fill or typing of that
      // kind came back with the page's error: then the question is about a refused value, and it's the person's.)
      const refusedKind = askedKind && (map.items.some((i) => i.state?.includes("invalid") && contactField(i) === askedKind) || lastContactRefused(state, askedKind))
      const inWords = !refusedKind && (askedKind === "email" || askedKind === "phone") ? contactsQuoted(words(state)).find((c) => c.kind === askedKind) : undefined
      // (15d: a contact question about the field changed after the page refused it, while its old message stands — sent
      // back once with that fact, sharing the allowance; the next one reaches the person.)
      const sf = state.staleFix
      const aboutStale = !!sf && !hit && !inWords && (askedKind === sf.kind || quoted.some((c) => c.kind === sf.kind) || (call.question ?? "").includes(sf.label)) && (!sf.msg || fieldMessages(map) === sf.msg)
      if ((aboutStale) && !softPass(state, io, "given_ask", call)) {
        state.givenAsk = true
        const why = `the page's message about «${sf!.label.slice(0, 40)}» is from before it was changed${sf!.to ? ` to «${sf!.to.slice(0, 40)}»` : ""}: the page checks it again only on its next press — press it again; ask only if it refuses again`
        rule(state, "given_ask")
        state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${why}` })
        state.refused = why
        continue
      }
      if ((hit || inWords) && !softPass(state, io, "given_ask", call)) {
        state.givenAsk = true
        const why = hit
          ? `the person gave «${hit.value}» themselves: type it as written (or fill the saved one); ask only for a detail they didn't give`
          : `the person's request gives their ${inWords!.kind}: «${inWords!.value}»: type it as written; ask only for a detail they didn't give`
        rule(state, "given_ask")
        state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `refused: ${why}` })
        state.refused = why
        continue
      }
    }
    // Decision 47 (b): a question at an account wall — the slot chosen, the page offering only a sign-in or a registration
    // (no guest form, no guest way) — ends as the person's own step, not a question (round 150: «Avez-vous déjà un compte
    // Planity ?» after the slot; the strong arm stopped there by the sign-in guard).
    if (call.tool === "ask_user" && state.plan?.booking && state.picked?.time && ACCOUNT_ASK.test(`${call.question ?? ""} ${(call.choices ?? []).join(" ")}`)) {
      const ctx = { map, startHost: state.startHost, request: words(state), confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed }
      const wall = accountWall(map, ctx)
      if (wall) {
        state.status = "self"
        state.pending = { call: { tool: "click", id: wall.id, why: "" }, verdict: { cls: "self", reason: "auth" }, target: `button "${wall.label.slice(0, 80)}"` }
        state.summary = `${dayWords(state.picked.date ?? state.plan.booking.date)}${state.picked.time ? ` ${state.picked.time}` : ""}: the slot is chosen; the page now asks to sign in or create an account — that is the person's own step`
        rule(state, "account_wall")
        state.log.push({ call: { tool: "ask_user", question: call.question ?? "" }, result: `held for the person: the page is an account wall (${wall.label.slice(0, 40)}) — signing in or creating the account is their own step; the slot is chosen` })
        break
      }
    }
    if (call.tool === "ask_user") {
      // The person answers (a button or their own words) and the task goes on (TestFlight 118: «На завтра мест нет…
      // Записать на 24-е? [Да] [Другой день] [Отмена]»).
      state.status = "asked"
      state.summary = call.question ?? ""
      // Times the page doesn't show (taken from the Calendar alone, a salon booking site 2) aren't offered.
      state.choices = honestChoices(pageChoices(call.choices ?? [], pageTimes(map)), map, state.dead)
      // (19g: the service question with no choices of its own: the page's nearest rows.)
      if (serviceAsk && !state.choices?.length && state.serviceNone?.near.length) state.choices = state.serviceNone.near
      // A contact detail «Мои данные» hasn't got (asked once): the answer may be kept there.
      const key = details ? contactAsked(call.question ?? "") : null
      state.askKey = key && !liveEntries(entries).some((e) => e.key === key) ? key : undefined
      break
    }
    // The device's own check, on its own map: never milder than the server's.
    // The control as classed now goes with the step: the hands check it's still that one before they act.
    const seenItem = call.id ? map.items.find((i) => i.id === call.id) : undefined
    // (15e: a second select on the dial-code control while the device's own choice for the person's number stands isn't
    // carried out — refused once with the same fact; after that, as before.)
    if (call.tool === "select" && state.dialOwned && state.dialOwned.dialId === call.id && !state.dialOwned.refused && seenItem?.value === state.dialOwned.option) {
      state.dialOwned.refused = true
      const why = `«${state.dialOwned.option.slice(0, 40)}» is the country for the person's number, set by the device: it stays — type the number, then go on with the booking's press`
      rule(state, "dial_set")
      state.log.push({ call, target: `select "${seenItem.label.slice(0, 60)}"`, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A saved detail into a field that asks for another kind (a restaurant site: the full name into «email»): refused, and the
    // model hears which detail the field wants and whether «Мои данные» has it (else: ask the person once).
    const wants = call.tool === "fill" && call.key && seenItem ? fieldKind(seenItem, keyOfAutocomplete(seenItem.auto)?.key ?? null) : null
    if (wants && call.key && (wants.includes(".") ? wants !== call.key : wants !== keyKind(call.key))) {
      const has = liveEntries(entries).some((e) => (wants.includes(".") ? modelKey(e) === wants : keyKind(modelKey(e)) === wants))
      const why = `the field "${seenItem!.label}" asks for the ${wants}, not ${call.key}${has ? `: fill it with the saved ${wants}` : `; <saved> has no ${wants}: ask the person for it once (ask_user naming it)`}`
      rule(state, "field_kind")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A saved contact only into a field of its own kind (129: «Fill in from My details? Destination ← Alex Test» on a stay's
    // search box): refused to the model, never put to the person. A field with no contact kind takes no saved contact.
    const fillKind = call.tool === "fill" && call.key && seenItem ? contactKind(call.key) : null
    // (A long label — «Your full name as in your passport» — read by its words when the page marks the field personal.)
    const fieldIs = seenItem ? contactField(seenItem) ?? (seenItem.lock === "personal" ? contactKind(fieldKind(seenItem, null) ?? contactAsked(seenItem.label) ?? "") : null) : null
    if (fillKind && fieldIs !== fillKind) {
      const why = `the field "${seenItem!.label.slice(0, 60)}" isn't a ${fillKind} field: a saved ${fillKind} never goes into it. If it's the page's search or another field the request answers, type the request's own words there (type)`
      rule(state, "contact_kind")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A detail the request gives isn't filled from «Мои данные» (127: «for Maria Kim, maria@example.com» — the card offered
    // the saved Alex Test's name and e-mail, ticked): the request's own words go in.
    const said = words(state)
    const given = requestGives(state.plan, said)
    // (One the person gave: a saved value that is the request's own goes in as it.)
    const own = (key: string, value?: string) => !given.has(contactKind(key) ?? "") || (!!value && saidInWords(said, value))
    const givenKind = call.tool === "fill" && call.key ? contactKind(call.key) : null
    if (givenKind && !own(call.key!, liveEntries(entries).find((e) => modelKey(e) === call.key)?.value)) {
      const why = `the request gives the ${givenKind} itself: type the request's own words into that field (type), never a saved ${givenKind}`
      rule(state, "given_words")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A booking for someone the request names (128: Maria Kim's table went out with the saved alex.test@…): the person's
    // own saved contact goes into a field the page doesn't require only when they ticked it on the card or answered it here.
    // (Required by the page's state or its «*»; refused once per field: the form may ask for it after the press, and then
    // the person is asked with the value shown, never a loop.)
    const required = !!seenItem && (!!seenItem.state?.includes("required") || bareLabel(seenItem.label) !== seenItem.label.trim())
    const otherKind = call.tool === "fill" && call.key && state.plan?.forOther && seenItem && !required && !state.otherLeft?.includes(seenItem.id) ? contactKind(call.key) : null
    if (otherKind && !state.plan!.perms.some((p) => p.reason === "contact" && p.on && p.keys?.includes(call.key!)) && !state.oneTime?.some((o) => o.key === call.key)) {
      state.otherLeft = [...(state.otherLeft ?? []), seenItem!.id]
      const why = `this booking is for someone the request names: the saved ${otherKind} is the person's own, not theirs, and the page doesn't require this field — leave it empty and go on`
      rule(state, "other_person")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A stay's or a rental's place opened from a list whose own search hasn't taken the days (128: the model typed the
    // dates and opened a stay without pressing Search, twice in three; the stay page said «Choose your dates» and the task
    // ended in questions): sent back once per page — set the days in its fields and press its search first.
    const unsearched = seenItem && (call.tool === "click" || call.tool === "go") && seenItem.role === "link" && call.id !== NEW_TAB_ID ? searchFirst(state, map) : null
    if ((unsearched) && !softPass(state, io, "search_first", call)) {
      state.searchNudged = [...(state.searchNudged ?? []), map.url]
      rule(state, "search_first")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${unsearched}` })
      state.refused = unsearched
      continue
    }
    // Decision 28 (round 146): a venue opened from a list when the plan names a service — the list's own search or filter
    // takes the service's name first when none of its lines names it; a venue whose line names the service goes before
    // one whose line doesn't. Once a page each, a refusal naming what to do; the list's fitting venues are kept for (c).
    const venueWhy = seenItem && (call.tool === "click" || call.tool === "go") && call.id !== NEW_TAB_ID ? venueForService(state, map, seenItem) : null
    if ((venueWhy) && !softPass(state, io, "service_venue", call)) {
      rule(state, "service_venue")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${venueWhy}` })
      state.refused = venueWhy
      continue
    }
    // A place that doesn't fit the request or the rules (a French restaurant for «Italian») isn't opened.
    // Dates (124, the owner on a salon booking site: 11 steps re-pressing «Sat, Dec 26» that the page showed greyed): a day or a
    // slot the page shows as unavailable is never pressed (when the whole strip is greyed, one may be tapped once to
    // wake it); the same date isn't pressed twice; after two date steps without progress, the one question.
    // A menu or a picker the last press opened (shown expanded now) pressed again would close it (a batch's last press
    // opened a colour list, the model pressed it again «to open it», four times): its list is what to choose from.
    const lastCall = state.log[state.log.length - 1]?.call
    if ((seenItem && call.tool === "click" && seenItem.state?.includes("expanded") && lastCall?.tool === "click" && lastCall.id === call.id) && !softPass(state, io, "list_open", call)) {
      const why = `«${seenItem.label.slice(0, 60)}» is open now (its last press opened it): choose from the list it shows; pressing it again would close it`
      rule(state, "list_open")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // Decision 45 (hard): on a request that names its day, a time chosen for another day — the press that carries the day and
    // time on to the details — is refused, unless the person gave that day in an answer.
    const otherDayTime = seenItem && (call.tool === "click" || call.tool === "select") ? namedDayTime(state, seenItem, call) : null
    if (otherDayTime) {
      rule(state, "day_named")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${otherDayTime}` })
      state.refused = otherDayTime
      continue
    }
    state.hardDay = false
    const dateRefusal0 = seenItem && (call.tool === "click" || call.tool === "select") && state.plan?.booking ? dateStep(state, map, seenItem, call) : null
    const dateRefusal = dateRefusal0 && !greyRefusal(dateRefusal0) && !state.hardDay && dayNote(state, io, "date_step", dateRefusal0) ? null : dateRefusal0
    if ((dateRefusal) && !softPass(state, io, "date_step", call)) {
      rule(state, "date_step")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${dateRefusal}` })
      state.refused = dateRefusal
      continue
    }
    // A link whose address carries other days than the booking's (a results list searched before the dates were
    // changed, 125: a hotel's link with the old check-in): the search goes again first.
    const stale = seenItem?.href && (call.tool === "click" || call.tool === "go") && state.plan?.approved ? staleDates(seenItem.href, state.plan.booking) : null
    if ((stale) && !softPass(state, io, "link_dates", call)) {
      const why = `that link carries other dates (${stale}) than the booking's: run the page's search again with the request's dates (its Search or Apply), then choose from the new list`
      rule(state, "link_dates")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    const place = seenItem && (call.tool === "click" || call.tool === "go") ? venueOf(seenItem, map.url) : null
    // (19h: another place opened — its service isn't chosen yet: a row there that doesn't fit is the person's card again.
    // The person's own approval of a service (serviceOK) stays theirs.)
    if (place && !state.serviceOK) {
      state.servicePressed = undefined
      state.serviceChoosing = undefined
    }
    // The place is the person's to choose (askPlace) and a list is open: it's asked before one is opened (125, a clinic
    // site: a dentist opened without the question).
    // (Any link of the places found — a list with no ratings too — by its address.)
    const listed = seenItem?.href && (call.tool === "click" || call.tool === "go") && state.venues ? state.venues.list.find((v) => linkTo(seenItem.href!, map.url) === v.url) : undefined
    if (((place || listed) && state.plan?.askPlace && !state.placeAsked && state.venues?.list.length) && !softPass(state, io, "place_ask", call)) {
      const best = state.venues.list.slice(0, 2).map((v) => `«${v.name}» (${v.rating}, ${v.reviews})`).join(", ")
      const why = state.chooseVenue
        ? `which place is the person's choice: ask_user once now with the two best by the rules (${best}) and a third choice to let you choose by the rules; open one only after the answer`
        : `which place is the person's choice (their rules say not to choose one for them): ask_user once now with the first places the list shows (${best}); open one only after the answer`
      rule(state, "place_ask")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    if ((place && state.venues && !state.venues.list.some((v) => v.url === place.url)) && !softPass(state, io, "place_unfit", call)) {
      const fit = state.venues.list.filter((v) => !state.venues!.tried.includes(v.url)).map((v) => `«${v.name}»`).slice(0, 4).join(", ")
      rule(state, "place_unfit")
      state.log.push({ call, target: target ?? undefined, result: `refused: «${place.name}» doesn't fit the request or the rules${fit ? `; the ones that do: ${fit}` : ""}` })
      state.refused = "choose a place from <venues>"
      continue
    }
    // The place is chosen (the request named it, or the person picked it): a press that belongs to another place on a
    // list — its own link, or a control in the card that place heads («See availability») — is refused, with the chosen
    // place's own link (the director's device pass on 72264bba: «Opening Harmony Bay Hotel» opened another hotel's page,
    // then about ten steps went to finding the link again).
    const other = seenItem && (call.tool === "click" || call.tool === "go") ? otherPlace(state, map, seenItem) : null
    if ((other) && !softPass(state, io, "place_other", call)) {
      rule(state, "place_other")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${other}` })
      state.refused = other
      continue
    }
    if (seenItem) call.expect = { label: seenItem.label, role: seenItem.role, ...(seenItem.lock ? { lock: seenItem.lock } : {}) }
    // (Decision 25–26, amended: a date action of the model's own — a day control pressed, a date field typed — ends what
    // the device's last day press stood for.)
    if (state.dayByPress && seenItem && (call.tool === "click" || call.tool === "type" || call.tool === "select") && (seenItem.type === "date" || isDateLabel(seenItem.label))) state.dayByPress = undefined
    // (Decision 45 amended: a day control or date field the model set to a day other than the device's own set — the
    // device's set no longer stands as evidence for the asked day.)
    const askedDay = state.plan?.booking?.date
    if (askedDay && seenItem && (call.tool === "click" || call.tool === "type" || call.tool === "select")) {
      const said = call.tool === "type" ? dayOf(String((call as { text?: string }).text ?? ""), askedDay) : call.tool === "select" ? dayOf(String((call as { option?: string }).option ?? ""), askedDay) ?? dayOfOnPage(map, seenItem.label, askedDay) : dayOfOnPage(map, seenItem.label, askedDay)
      const own = [state.stay?.in, state.stay?.out, state.picked?.date, state.dayByPress].filter(Boolean)
      // (The director after efbb52cb, traced on the stand's day headers: the model's own press on «Sunday 6 December» — the
      // asked day, a header the device reads as an opener, so no day was recorded yet — set this, and the booking's press
      // was refused once in every run. The asked day and the stay's end are never «another day»: a model's own press on
      // them is day evidence like the device's.)
      const askedEnd = state.plan?.booking?.dateEnd
      if (said && !own.includes(said) && said !== askedDay && said !== askedEnd) state.daysOff = true
    }
    const device = classify(call, { map, startHost: state.startHost, request: words(state), confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed })
    let verdict = stricter(reply.verdict, device)
    // (Decision 51 (a, c), hard: after a date action, once the page holds a stay other than the one set_dates set, the
    // named one or one the person gave, no press moves toward the booking — the device puts it right once itself, then
    // the press is refused with both stays named; 43 (c)'s later start is checked at those presses too.)
    if (seenItem && (call.tool === "click" || call.tool === "go" || call.tool === "select") && stayGuarded(state, map, seenItem, device)) {
      let wrong = stayHeldWrong(state, map)
      let repaired = ""
      if (wrong && !state.stayRepaired) {
        state.stayRepaired = true
        const went = await datesStep(state, io, map, { tool: "set_dates", why: "", date: wrong.want.in }, true)
        const now = await io.map({}).catch(() => null)
        wrong = now ? stayHeldWrong(state, now) : wrong
        repaired = wrong ? `; the device set ${stayWords(wrongWant(state)!)} again itself once and the page still holds ${stayWords(wrong.held)} — ask_user with both` : `; the device set ${stayWords(wrongWant(state)!)} again itself (${(went?.line ?? "").slice(0, 140)}): read the page and press again`
        if (!wrong) {
          const why = `the page held another stay than the booking's${repaired}`
          rule(state, "days_unset")
          state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
          state.refused = why
          continue
        }
      }
      const late = wrong ? null : laterStart(state, map)
      if (wrong || late) {
        const why = wrong ? `the page holds ${stayWords(wrong.held)}, not ${stayWords(wrong.want)} — the stay ${wrong.whose}: nothing goes toward the booking until the page holds it (set_dates to ${dayWords(wrong.want.in)}), or ask_user with both${repaired}` : late!
        rule(state, wrong ? "days_unset" : "days_earlier")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
        state.refused = why
        continue
      }
    }
    // (Decision 19g: a service row that isn't the plan's named service, which no answer of the person names: a card —
    // «the page has no X. Choose Y instead?» — never the plan's permission, never a refusal.)
    const other19 = verdict.cls === "free" || verdict.cls === "confirm" ? await serviceOther(state, io, map, call, seenItem, verdict) : false
    if (other19) verdict = { cls: "confirm", reason: "service_other" }
    // (Decision 30: the card moved to the closest row — its own control is what the person's yes presses.)
    if (other19 && state.serviceOffer?.id === call.id && call.expect) target = `button "${call.expect.label}"`
    if (state.readDevice && call.tool === "type" && verdict.cls === "free" && !saidInWords(words(state), call.text ?? "")) verdict = { cls: "confirm", reason: "device_data" }
    // A contact field takes only what the person said, answered or saved — never a value made up or derived (127: «Alex»
    // typed into Name, taken from the e-mail just given).
    const typedKind = verdict.cls !== "blocked" && call.tool === "type" && seenItem && (call.text ?? "").trim() ? contactField(seenItem) : null
    // (Decision 32 (b): the exact national form of the person's international number — without its code, with or without
    // one trunk 0 — is their number; a one-digit difference is still refused.)
    const nationalOfKnown = typedKind === "phone" && !!state.phoneKnown && knownNational(state.phoneKnown, call.text ?? "")
    if (typedKind && !nationalOfKnown && !saidInWords(words(state), call.text ?? "") && !liveEntries(entries).some((e) => normalizeValue(e.value) === normalizeValue(call.text ?? ""))) {
      const has = liveEntries(entries).some((e) => contactKind(modelKey(e)) === typedKind)
      const why = `«${(call.text ?? "").slice(0, 40)}» isn't in the person's words, their answers or <saved>: never make up or derive a ${typedKind}; ${has ? `fill the saved ${typedKind} (fill with its key)` : `ask_user for their ${typedKind} once`}`
      rule(state, "made_up")
      state.log.push({ call: { ...call, text: "" }, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // A step the approved plan allows goes without a question (a price changed since the plan, or a step the check
    // found off the request, is never covered: those ask as before).
    let perm: Perm | null = (verdict.cls === "confirm" || verdict.cls === "self") && !other19 ? covered(state.plan, call, verdict, map, words(state), reply.offRequest) : null
    // A saved detail whose value is the one the person wrote in the request: the plan's «type your details» covers it.
    // Typing a saved detail's own value into a field the plan meant to fill with it: the plan's fill covers it.
    if (!perm && call.tool === "type" && verdict.reason === "personal" && state.plan?.approved && !reply.offRequest && call.id) {
      const filling = state.plan.perms.find((p) => p.kind === "fill" && p.on && (!!p.ids?.includes(call.id!) || p.reason === "contact") && sameSite(p.host, hostOf(map.url)))
      const typed = normalizeValue(call.text ?? "")
      if (filling && typed && liveEntries(entries).some((e) => filling.keys?.includes(modelKey(e)) && normalizeValue(e.value) === typed)) perm = filling
    }
    if (!perm && call.tool === "fill" && verdict.reason === "fill" && state.plan?.approved && !reply.offRequest) {
      const typing = state.plan.perms.find((p) => p.kind === "personal" && p.on)
      const lines = typing ? fillLines(call, map.items.find((i) => i.id === call.id) ?? null, entries, map.lang || state.lang, map) : []
      const said = words(state)
      if (typing && lines.length && lines.every((l) => saidInWords(said, l.value))) perm = { ...typing, keys: lines.map((l) => l.key), ids: lines.map((l) => l.id) }
    }
    // A count that isn't the request's (people, tickets, rooms, children: report-137, a table «for 2» set to «12 people»
    // from a large-party list): refused, with what the list offers; when the request's number isn't there, ask.
    const countWhy = verdict.cls !== "blocked" && state.plan?.booking ? countRefusal(call, seenItem, map, words(state), state.ruleParty) : null
    if (countWhy) {
      rule(state, "count_other")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${countWhy}` })
      state.refused = countWhy
      continue
    }
    // Decision 56 (i), round 154r's booking: the last press only opened the page's own date calendar (a city page's «Check
    // availability» with no dates) — the next press elsewhere is sent back once: the page asks for dates first.
    const lastLog = state.log[state.log.length - 1]
    if (!state.datesFirstSaid && (call.tool === "click" || call.tool === "go") && seenItem && state.plan?.booking && DAY_KINDS.has(state.plan.booking.kind)
      && (state.datesBefore ?? 0) < 3 && (state.datesNow ?? 0) >= 7 && lastLog && (lastLog.call.tool === "click" || lastLog.call.tool === "go") && /^the page changed/.test(lastLog.result ?? "")
      && !isDateLabel(seenItem.label) && !opensPicker(map, seenItem) && !APPLY_SEARCH.test(seenItem.label) && !PICKER_NAV.test(seenItem.label) && seenItem.layer !== "consent" && !softPass(state, io, "dates_first", call)) {
      state.datesFirstSaid = true
      const why = `the last press opened the page's own date calendar (${state.datesNow} days shown): the page asks for dates first — use set_dates with the plan's days, then go on`
      rule(state, "dates_first")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    // The press that sends a booking while a contact the person gave is still empty on the page (decision 13c, ru book:
    // name and phone typed, the e-mail the request gave never, «Забронировать» pressed): sent back once per field; the
    // second press goes through. Saved details alone don't trigger it.
    // Decision 58 (b): while the phone code hold stands, no booking press and no booking-worded press — hard, never soft.
    const holding = (call.tool === "click" || call.tool === "go") && verdict.cls !== "blocked" && state.dialStuck && (verdict.reason === "submit" || BOOKING_WORD.test(seenItem?.label ?? "")) ? dialHeld(state, map) : null
    // Decision 58 (d), 13c made hard: no booking's press — so no booking card — while a contact the person gave is empty
    // on the page, or the phone this task put in isn't their number (another country's code, other digits).
    const submitting = verdict.cls !== "blocked" && verdict.reason === "submit" && call.tool === "click"
    // (58 (e): «given» is every contact the press needs — the request's, the plan's booking contacts, the form's required.)
    const emptyGiven = submitting ? emptyGivenField(map, neededContacts(state.plan, words(state), map, seenItem?.form), typedIds(state), seenItem?.form) : null
    const wrong = submitting && !emptyGiven ? phoneWrong(state, map, seenItem?.form) : null
    // (And the typing itself, before any card: the number under another country's code where the device can't set the code
    // — its list didn't open, or the hold stands. Otherwise the device tries the code first, as it goes in.)
    const under = (call.tool === "type" || call.tool === "fill") && call.id && verdict.cls !== "blocked" ? phoneUnderOther(state, map, call, call.tool === "type" ? call.text ?? "" : liveEntries(entries).find((e) => modelKey(e) === call.key)?.value ?? "") : null
    const typingUnder = under && (state.dialStuck || state.dialNoList?.includes(under.dial.id)) ? under : null
    if (typingUnder) {
      const why = `«${typingUnder.field.label.slice(0, 60)}» is beside the phone code «${typingUnder.dial.label.slice(0, 40)}», which shows ${typingUnder.shown}, not the code of the person's number, and its list doesn't open for the device: a number goes in only under its own code — the person sets the code on the page; nothing else in its place`
      rule(state, "dial_other")
      state.log.push({ call: call.tool === "fill" ? { tool: "fill", id: call.id, key: call.key, why: call.why } : call, target: target ?? undefined, result: `refused: ${why}` })
      state.refused = why
      continue
    }
    if (holding || emptyGiven || wrong) {
      const why = holding
        ? `the phone code «${state.dialStuck!.label.slice(0, 40)}» still shows ${holding.shown}, not the code of the person's number, and its list doesn't open for the device: no booking press until the page shows the number's code — the person sets it; ask them (ask_user) or call done saying so`
        : emptyGiven
          ? `«${emptyGiven.item.label.slice(0, 60)}» is still empty and the booking needs the person's ${emptyGiven.kind}: no booking press until it's in — type it from the request, or fill it from the person's saved details (fill), or ask them (ask_user); then press`
          : `${wrong!.why}: no booking press until the page holds the person's number — correct it, or ask the person (ask_user)`
      if (emptyGiven) state.contactEmpty = [...new Set([...(state.contactEmpty ?? []), emptyGiven.item.id])]
      if (holding) {
        rule(state, "dial_hold")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      } else if (emptyGiven) {
        rule(state, "contact_empty")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      } else {
        rule(state, "contact_wrong")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
      }
      state.refused = why
      const n = holding ? (state.dialHoldN = (state.dialHoldN ?? 0) + 1) : (state.contactHoldN = (state.contactHoldN ?? 0) + 1)
      // (Three of one kind in a task: the booking can't be made right here; the task ends, nothing booked — never a loop.)
      if (n >= 3) {
        state.status = "done"
        state.error = "stuck"
        state.summary = state.summary || lastWords(state)
        break
      }
      continue
    }
    // A time slot that clashes with the person's Calendar is never pressed (checked on the device).
    if (verdict.cls !== "blocked") {
      const busy = await slotRefusal(state, io, call, call.tool === "select" ? call.option ?? "" : seenItem?.label ?? "", map, seenItem)
      if (busy) {
        rule(state, slotCode(busy))
        state.log.push({ call, target: target ?? undefined, result: `refused: ${busy}` })
        state.refused = busy
        // Three in a row: it can't be settled this way; the task stops, not finished, with what it got to (never a loop).
        state.slotRefusals = (state.slotRefusals ?? 0) + 1
        if (state.slotRefusals >= 3 && (await openNext(state, io, "no free time there fitted the person's calendar"))) continue
        if (state.slotRefusals >= 3) {
          state.status = "done"
          state.error = "stuck"
          state.summary = state.summary || lastWords(state)
          break
        }
        continue
      }
      state.slotRefusals = 0
    }
    // The booking's press went already (the person's yes on its recap, or the plan's permission for it): no second one,
    // by the plan or as «Do it?» — the model hears it went and what the page shows; it ends with done or says in words
    // what is wrong. A form that asked for more since (details typed after the first press) is the booking going on.
    const again = verdict.cls === "confirm" && verdict.reason === "submit" && call.tool !== "fill" && state.plan?.booking ? pressedAlready(state, map) : null
    if (again) {
      rule(state, "book_again")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${again}` })
      state.lines.push(line(call, verdict, target, false))
      state.refused = again
      state.bookAgain = (state.bookAgain ?? 0) + 1
      if (state.bookAgain >= 3) {
        state.status = "done"
        state.summary = state.summary || lastWords(state)
        break
      }
      continue
    }
    // A booking press the page asked for after the booking's press (a form wanting more): never by the plan's
    // permission — the plan presses the booking silently at most once per task; this one is the person's «Do it?» with
    // the recap (the director on c874eefa: a plan-booked table, a field typed again, a ticked «Book» pressed silently).
    if (perm && state.bookPress && verdict.cls === "confirm" && verdict.reason === "submit" && call.tool !== "fill" && state.plan?.booking) {
      perm = null
      rule(state, "book_hold")
      state.log.push({ call, target: target ?? undefined, result: `held for the person: the booking's press already went in this task (${state.bookPress.target}), so another booking press goes only with their yes` })
    }
    // The booking's last press goes only with its days set on the page (128); three refusals in a row end the task, not
    // finished, never a loop.
    if (verdict.cls === "confirm" && verdict.reason === "submit" && state.plan?.booking) {
      // (Round 144, the director: a press that enters the booking flow — a specialist's or a service's link, an entry
      // word — on a page with no date control isn't the booking's last press: the day is chosen further on.)
      // (19g: another service than the asked one, which the person hasn't approved: no booking's press — the question.)
      if (state.serviceOffer && !state.serviceOK) {
        const why = `the service on this page isn't the one asked (${state.serviceOffer.asked.slice(0, 40)}) and the person hasn't chosen «${state.serviceOffer.row.slice(0, 60)}»: no booking's press — ask them which service will do (ask_user, the page's nearest rows and «none of these»), or end with what you found`
        state.serviceNone = { near: state.serviceNone?.near ?? [], asked: false }
        rule(state, "service_unasked")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
        state.refused = why
        continue
      }
      // (Decision 20: the time chosen across the request's stated bound, which no answer of the person's approved: no
      // booking's press — the question.)
      const chosenTime = state.picked?.time ?? (/^([01]\d|2[0-3]):[0-5]\d$/.test(call.time ?? "") ? call.time! : "")
      const across = chosenTime ? boundWhy(state.plan.booking, chosenTime) : null
      if (across) {
        const why = `the time chosen, ${chosenTime}, is outside the time the request states${state.plan.booking.notBefore ? ` (not before ${state.plan.booking.notBefore})` : ""}${state.plan.booking.notAfter ? ` (not after ${state.plan.booking.notAfter})` : ""} and the person hasn't agreed to it: no booking's press — choose a time inside it, or ask them with the page's nearest real times (ask_user), or end with what you found`
        rule(state, "time_bound")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
        state.refused = why
        continue
      }
      // (Decision 24: a price limit the person gave, checked only against the page's amounts of its basis; no such amount
      // on the page — the device says which it found and asks once. An answer of the person's after it approves it.)
      const over = limitWhy(state, map)
      if (over?.rule === "price_limit") {
        rule(state, "price_limit")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${over.why}` })
        state.refused = over.why
        continue
      }
      if (over) {
        rule(state, "price_basis")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${over.why}` })
        state.refused = over.why
        continue
      }
      // (A booking word that only enters a flow is let through — but never on the booking's last page: a page with the
      // person's fields filled or a payment is where the day is checked, whatever its button says. Round 148's tests: a
      // details page's «Book», with no date control on it, skipped the day check.)
      const entering = !!seenItem && entryPress(seenItem) && !dateControlShown(map) && !lastPressPage(map)
      // (Decision 25: the page shows other days than the booking's: the device sets them again itself, once — the
      // address first, then the controls — and reads the page; only then does the model hear what it shows.)
      const wrongDays = !entering && !state.datesRepaired && lastPressPage(map) && unsetDays(state, map) ? otherShown(map, state.plan.booking.date, state.plan.booking.dateEnd) ?? (otherDaySet(map, state.plan.booking.date) ? "another day marked chosen" : null) : null
      let repairNote = ""
      if (wrongDays) {
        state.datesRepaired = true
        const bk = state.plan.booking
        const went = await datesStep(state, io, map, { tool: "set_dates", why: "", date: bk.date }, true)
        const now = await io.map({}).catch(() => null)
        const asked = `${dayWords(bk.date)}${bk.dateEnd ? ` to ${dayWords(bk.dateEnd)}` : ""}`
        if (now && bookingDays(state, now)) {
          const why = `the page showed other days (${wrongDays}) than the booking's (${asked}), so the device set them again itself (${(went?.line ?? "").slice(0, 160)}); the page now shows the asked days: read it and press the booking's step again`
          rule(state, "days_unset")
          state.log.push({ call, target: target ?? undefined, result: `refused: ${why}` })
          state.refused = why
          continue
        }
        // (Still other days: the usual refusal, with both sets of days — the question to the person passes.)
        repairNote = `the page shows ${(now ? otherShown(now, bk.date, bk.dateEnd) : null) ?? wrongDays}, the booking's days are ${asked}; the device set them again once and the page doesn't keep them — ask the person with both (ask_user)`
      }
      // Decision 43 (c): an earliest-free stay that starts later than the window's first day, while the page never showed the
      // earlier starts unavailable: refused (hard, the days class) — the earlier starts are set first, or the person asked.
      // (Decision 53, the director after r152r-w2: the booking's press and every entering press go only for a start the device
      // verified — no entering exemption.)
      const late = laterStart(state, map)
      if (late) {
        rule(state, "days_earlier")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${late}` })
        state.refused = late
        continue
      }
      const unset0 = entering ? null : unsetDays(state, map)
      // (Decision 45: decision 21's note stays for the steps on the way, never for the booking's press on a named day.)
      // (Decision 45 amended: on a named day the press is refused only on evidence against the asked day — another day set
      // or named, a date control unset or set to another day; the task's own press or set_dates on the asked day, with
      // nothing against it, lets it go; no evidence of any kind: refused once, so the person is asked.)
      const named = namedDay(state)
      const unset = unset0 && (named ? !dayAgainst(state, map) && dayFor(state) : !lastPressPage(map) && dayNote(state, io, "days_unset", unset0)) ? null : unset0
      if (unset) {
        rule(state, "days_unset")
        state.log.push({ call, target: target ?? undefined, result: `refused: ${unset}${repairNote ? `; ${repairNote}` : ""}` })
        state.refused = unset
        state.dateRefusals = (state.dateRefusals ?? 0) + 1
        if (state.dateRefusals >= 3) {
          state.status = "done"
          state.error = "unbooked"
          state.summary = state.summary || lastWords(state)
          break
        }
        continue
      }
      state.daysAtPress = bookingDays(state, map) ?? undefined
    }
    if (verdict.cls === "blocked") {
      if (verdict.reason.startsWith("site_")) {
        state.status = "blocked"
        state.error = verdict.reason
        break
      }
      rule(state, "blocked")
      state.log.push({ call, target: target ?? undefined, result: `refused: ${verdict.reason}` })
      state.lines.push(line(call, verdict, target, false))
      state.refused = `that step was refused (${verdict.reason})`
      continue
    }
    if (verdict.cls === "self" && perm) {
      confirmHere(state)
      await perform(state, io, call, verdict, target, undefined, true)
      await io.save(state)
      continue
    }
    if (verdict.cls === "self") {
      state.status = "self"
      state.pending = { call, verdict, target }
      break
    }
    // Calendar and Reminders the app hasn't been allowed yet: the person's own step (open the app, allow, «Готово»);
    // turned off in Settings, or not on this device: the model hears it and tells the person.
    if (APPLE_TOOLS.has(call.tool)) {
      const kind = appleKind(call.tool)
      const access = here?.[kind] ?? "unavailable"
      // Asked once already in this task and still not given («Готово» without allowing): not asked again in a loop.
      const askedBefore = state.log.some((e) => e.call && APPLE_TOOLS.has(e.call.tool) && appleKind(e.call.tool) === kind && /asked to allow it/.test(e.result))
      if (access === "none" && askedBefore) {
        rule(state, "apple_access")
        state.log.push({ call, result: `refused: ${kind} access still isn't given (the person can allow it in ContextFlow later)` })
        state.lines.push(line(call, verdict, null, false))
        continue
      }
      if (access === "none") {
        state.status = "self"
        state.pending = { call, verdict: { cls: "self", reason: `access_${kind}` }, target: null }
        break
      }
      if (access !== "yes") {
        rule(state, "apple_access")
        state.log.push({ call, result: access === "denied" ? `refused: ${kind} access is turned off in Settings → ContextFlow` : `refused: no ${kind} on this device` })
        state.lines.push(line(call, verdict, null, false))
        continue
      }
    }
    // The booking's last press, allowed by the plan: said first when it isn't what the person asked, or when it's the
    // first booking on this site and the page shows its cancellation terms (B2); otherwise it goes as approved.
    const standsFor = verdict.cls === "confirm" && !!perm && verdict.reason === "submit" && !state.recapShown && !!state.plan?.booking
    const recap = standsFor ? recapOf(state, map) : null
    if (recap) {
      state.recapShown = true
      state.status = "confirm"
      state.pending = { call, verdict, target, recap }
      break
    }
    if (verdict.cls === "confirm" && perm) {
      confirmHere(state)
      if (call.tool === "fill") {
        const item = map.items.find((i) => i.id === call.id) ?? null
        // Only the details the plan named (the same form's others, with their own keys, when they're named too).
        // (A first or last name is the saved full name's part: allowed where the full name is — the director's real-site run
        // on 10eed066: «First name» and «名» refused as «doesn't fit» on two booking forms.)
        const allowed = (k: string) => !!perm.keys?.includes(k) || ((k === "name.given" || k === "name.family") && !!perm.keys?.includes("name.full"))
        const fill = fillLines(call, item, entries, map.lang || state.lang, map).filter((l) => allowed(l.key) && (!perm.ids || perm.ids.includes(l.id)) && own(l.key, l.value))
        if (!fill.length) {
          state.log.push({ call: { tool: "fill", id: call.id, key: call.key, why: call.why }, target: target ?? undefined, result: "failed: that detail doesn't fit this field" })
          continue
        }
        for (const l of fill) await perform(state, io, { tool: "fill", id: l.id, key: l.key, why: l.id === call.id ? call.why : "" }, verdict, l.id === call.id ? target : `field "${l.label}"`, l.value, true)
      } else await perform(state, io, call, verdict, target, undefined, true, standsFor)
      await io.save(state)
      continue
    }
    if (verdict.cls === "confirm") {
      // The person already said no to this very press in this task: not asked again (124, a restaurant calendar: the same
      // «Do it?» came back right after «No»); the model hears it and asks or finishes instead.
      if (target && call.tool !== "fill" && state.log.some((l) => l.result === "the person said no" && l.target === target && l.call.tool === call.tool)) {
        const why = `the person said no to ${target} already: don't propose it again. Ask them how to go on (ask_user with what the page shows) or call done saying what you found`
        rule(state, "said_no")
        state.log.push({ call, target, result: `refused: ${why}` })
        state.refused = why
        continue
      }
      // The plan allowed this button, but the price on the page isn't the one it saw: the card says so.
      const item = map.items.find((i) => i.id === call.id) ?? null
      const price = state.plan?.approved && (verdict.reason === "cart" || verdict.reason === "submit") ? priceChanged(state.plan, map, item?.label ?? "") : null
      if (call.tool === "fill") {
        // (The same form's other fields: never one the request gives.)
        const fill = fillLines(call, item, entries, map.lang || state.lang, map).filter((l) => own(l.key, l.value))
        if (!fill.length) {
          state.log.push({ call: { tool: "fill", id: call.id, key: call.key, why: call.why }, target: target ?? undefined, result: "failed: that detail doesn't fit this field" })
          continue
        }
        state.status = "fill"
        state.pending = { call, verdict, target, fill, ...(reply.offRequest ? { offRequest: reply.offRequest } : {}) }
      } else {
        state.status = "confirm"
        // (A booking's last press: what it books goes with the question.)
        const recap = verdict.reason === "submit" && state.plan?.booking ? recapOf(state, map, true) : null
        state.pending = { call, verdict, target, ...(reply.offRequest ? { offRequest: reply.offRequest } : {}), ...(price ? { price } : {}), ...(recap ? { recap: { ...recap, press: true } } : {}), ...(other19 && state.serviceOffer ? { serviceOther: state.serviceOffer } : {}), ...(verdict.reason === "priced_choice" && state.serviceChosenId === call.id && state.servicePressed ? { row: state.servicePressed.slice(0, 80) } : {}) }
      }
      break
    }
    // (Decision 19: a second read of the part just read, the page unchanged since: answered with the service's rows the
    // device found, or with the parts not read yet — not with the same part.)
    if (call.tool === "read_page" && (state.stillReads ?? 0) >= 1 && Math.round(call.part ?? 1) === (state.lastReadPart ?? 1)) {
      const unread = map.parts > 1 ? Array.from({ length: map.parts }, (_, i) => i + 1).filter((n) => n !== (state.lastReadPart ?? 1)) : []
      const said = state.serviceRows?.page === pageKey(map.url) ? state.serviceRows.line : unread.length ? `the page has parts not read yet: ${unread.slice(0, 6).join(", ")} — read one of those (read_page with its part), or go on with what the page shows` : ""
      if (said) {
        state.log.push({ call, result: `the page hasn't changed since you read this part: ${said}` })
        state.lastWasRead = true
        await io.save(state)
        continue
      }
    }
    if (call.tool === "read_page") state.lastReadPart = Math.round(call.part ?? 1)
    if (call.tool === "read_page" && (call.part ?? 1) > 1) {
      // With the outline a read opens a part and it stays open while the page is the same (a read adds, never replaces);
      // without one, the map's next part for one step, as before.
      if (map.outline) {
        const page = pageLink(map.url)
        const parts = state.openParts?.page === page ? state.openParts.parts.filter((p) => p !== call.part) : []
        state.openParts = { page, parts: [...parts, Math.round(call.part!)].slice(-4) }
      } else state.readPart = Math.min(Math.round(call.part!), map.parts)
    }
    await perform(state, io, call, verdict, target)
    state.lastWasRead = READS.has(call.tool)
    if (call.tool === "click" && call.also?.length && state.status === "running") await pressAlso(state, io, call.also)
    await io.save(state)
  }
  await io.save(state)
  return state
}

const READS = new Set(["read_page", "extract", "scroll", "reminders", "calendar"])

/** Every time the page shows (its controls' words and its text), as HH:MM. */
function pageTimes(map: PageMap): Set<string> {
  return new Set([...map.items.flatMap((i) => timesIn(i.label)), ...timesIn(map.text)])
}

/**
 * The model's further presses on the same page (a service, «any» specialist, a date): each on the page as it is now,
 * still there, and a free step by the device's own class; the first that isn't stops the rest (they come back as
 * calls of their own). A time slot is checked against the Calendar as any press is.
 */
async function pressAlso(state: AgentState, io: RunnerIO, also: NonNullable<ToolCall["also"]>): Promise<void> {
  for (const a of also) {
    const map = await io.map()
    const item = map?.items.find((i) => i.id === a.id)
    if (!map || !item) return
    const call: ToolCall = { tool: "click", id: a.id, why: a.why ?? "", expect: { label: item.label, role: item.role, ...(item.lock ? { lock: item.lock } : {}) } }
    const v = classify(call, { map, startHost: state.startHost, request: words(state), confirmedHere: confirmedOn(state, hostOf(map.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed })
    if (v.cls !== "free" || looksLikeSlot(item.label)) return
    // A menu the press before opened isn't pressed again in the batch (it would close: 126 stand, a colour list opened
    // and shut by the same batch, four steps in a row).
    const last = state.log[state.log.length - 1]?.call
    if (item.state?.includes("expanded") && last?.tool === "click" && last.id === a.id) return
    // A day in a batch goes through the same date checks as one pressed alone.
    if (state.plan?.booking && isDateLabel(item.label)) {
      const why0 = dateStep(state, map, item, call)
      const why = why0 && !greyRefusal(why0) && dayNote(state, io, "date_step", why0) ? null : why0
      if ((why) && !softPass(state, io, "date_step", call)) {
        rule(state, "date_step")
        state.log.push({ call, target: `${item.role} "${item.label}"`, result: `refused: ${why}` })
        return
      }
    }
    await perform(state, io, call, v, `${item.role} "${item.label}"`)
    if (state.log[state.log.length - 1]?.result.startsWith("failed")) return
  }
}

/**
 * A booking «done» says what was booked (date, time, place): the device puts it in the Calendar when the plan's
 * permission for that stayed ticked (with the booking page's link, without its query), and keeps how the site's booking
 * went for next time. Nothing booked (stopped at a sign-in, a payment): neither.
 */
async function afterBooking(state: AgentState, io: RunnerIO, call: ToolCall, here: { reminders: string; calendar: string } | null, map?: PageMap): Promise<void> {
  const plan = state.plan
  if (!plan?.booking) return
  // Nothing was booked when the booking's press never went (the director on 11f0c58b: «I pressed Reserve… check your
  // booking» on a page where no booking press had gone): not «done», no booked day, no event, no steps kept for the
  // site; the end says it in the device's words (nothingBooked).
  if (!state.bookPress) {
    // …unless there's a sign of a booking all the same (the director on ffb2b665: a final button the classifier didn't
    // call submit, a site that books on a slot's tap): the model's done carries the day the site confirmed, or the last
    // page shows a confirmation. Then nothing is asserted either way — the model's summary stands, no booked day or event
    // is added — and the end event counts it (book_unseen: how often a booking press went unrecorded).
    if (/^\d{4}-\d{2}-\d{2}$/.test(call.date ?? "") || (map && confirmedOnPage(map))) {
      state.bookUnseen = true
      rule(state, "book_unseen")
      return
    }
    state.error = state.error || "unbooked"
    return
  }
  // (A «done» without its date after the booking's last press went, 128: «Not finished» over «Your stay is booked» —
  // the day is the one the page showed at that press.)
  // (The day the page showed at the press goes first: the person's own choice when they took another, 128.)
  const date = state.bookedDays?.date ?? (/^\d{4}-\d{2}-\d{2}$/.test(call.date ?? "") ? call.date! : "")
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(call.time ?? "") ? call.time! : state.bookedDays ? state.picked?.time ?? "" : ""
  const site = siteOfHost(state.host || state.startHost)
  if (site && io.playbook) {
    const steps = playbookOf(state.log)
    if (steps.length) await io.playbook.put(site, steps).catch(() => undefined)
  }
  // A booking task that ends without a booking (it stopped at a sign-in, it gave up): not «done» on its line. (A stay or a
  // rental has a day and no time slot.)
  if (!date || (!time && !DAY_KINDS.has(plan.booking.kind))) {
    state.error = state.error || "unbooked"
    return
  }
  state.booked = { date, time, ...(call.place ? { place: call.place.slice(0, 120) } : {}) }
  // (By days: no Calendar event, which holds a timed stretch of up to a day.)
  if (!time) return
  const perm = plan.perms.find((p) => p.kind === "apple" && p.reason === "event_add")
  const added = state.log.some((e) => e.call?.tool === "event_add" && !/^(failed|refused)/.test(e.result))
  if (!perm || perm.on === false || added || here?.calendar !== "yes" || !io.apple) return
  const what = plan.label ? plan.label.charAt(0).toLocaleUpperCase() + plan.label.slice(1) : site
  const event: ToolCall = { tool: "event_add", text: `${what}${call.place ? ` — ${call.place.slice(0, 80)}` : site ? ` — ${site}` : ""}`, date, time, minutes: plan.booking.minutes, place: call.place?.slice(0, 200) ?? "", link: pageLink(state.url), why: "" }
  const r = await io.apple(event).catch(() => null)
  state.log.push({ call: { ...event, link: undefined }, result: r?.ok ? "added to the calendar" : `failed: ${r?.note ?? "it couldn't be added"}` })
  state.lines.push(line(event, { cls: "confirm", reason: "event_add" }, null, !!r?.ok, event.text, true))
}

/** A page's link for a Calendar event: without its query and fragment (they can carry an e-mail or a booking's token). */
function pageLink(url: string): string {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch {
    return ""
  }
}

/** set_dates: the plan's day (the model's own only inside the window), set by the device; one step, the person's Stop heard
 *  between presses, each press classed here and done only when free. */
async function datesStep(state: AgentState, io: RunnerIO, map: PageMap, call: ToolCall, auto = false): Promise<DatesResult | null> {
  const b = state.plan?.booking
  // (Another date action: the last day press no longer stands for the page's day.)
  state.dayByPress = undefined
  state.dayByPressAt = undefined
  if (!b) {
    state.log.push({ call, result: "set_dates is for a booking's days: there's no booking in this task" })
    return null
  }
  const page = pageKey(map.url)
  if (state.datesNone?.includes(page)) {
    const why = "set_dates found no date control on this page before: set the day with the page's own controls (its date button or field, its calendar and «next month» arrow, a date strip), or open the place's own booking page first"
    if ((!auto) && !softPass(state, io, "dates_none", call)) {
      rule(state, "dates_none")
      state.log.push({ call, result: `refused: ${why}` })
    }
    return { line: why, full: [], presses: 0, fallback: true }
  }
  const last = b.dayLast && b.dayLast > b.date ? b.dayLast : b.date
  // (Only the request and the person's answers set the days: a day the model names counts only inside the window.)
  let from = call.date && call.date >= b.date && call.date <= last ? call.date : b.date
  // (Decision 53 (b, d), the director after r152r-w2: on an earliest-free request the model moves the start only through the
  // device's own walk — set_dates walks from the window's first start the page hasn't shown unavailable by its own sign;
  // a later day is taken as the start only when the person gave it. The model's words («sold out») are never the page's.)
  const repliedDays = personStarts(state)
  let walkNote = ""
  if (!auto && DAY_KINDS.has(b.kind) && earliestFree(b) && from > b.date && !repliedDays.includes(from)) {
    const open = firstOpenStart(state, b, from)
    if (open < from) {
      walkNote = `; set_dates walked from ${dayWords(open)}, not ${dayWords(from)}: the page hasn't shown ${open === addDays(from, -1) ? dayWords(open) : `${dayWords(open)} to ${dayWords(addDays(from, -1))}`} unavailable as a start (a sold-out or unavailable word, a sold-out mark, struck through, or disabled in the picker's start step) — a later start comes only from the page's own sign or the person's answer`
      from = open
    }
  }
  // A stay's nights: from the plan's check-out, else the request's own «2 nights» (a window's plan has no check-out).
  const nights = b.dateEnd ? Math.max(1, Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000)) : DAY_KINDS.has(b.kind) ? nightsIn(state.request) : 0
  let current = map
  const ctx = (m: PageMap) => ({ map: m, startHost: state.startHost, request: state.request, confirmedHere: confirmedOn(state, hostOf(m.url)), policy: io.policy, booking: bookingPlan(state), detailTyped: !!state.detailTyped, bookingPressed: !!state.bookingPressed })
  // (Decision 36 (e): the device never presses a list's choice while setting dates — a control that isn't a day or a time
  // whose row has a price or a duration.)
  const listChoice = async (item: MapItem): Promise<boolean> => {
    if (isDateLabel(item.label) || looksLikeSlot(item.label) || item.type === "date") return false
    const r = await io.act({ tool: "rowtext", id: item.id, why: "" }).catch(() => null)
    const row = r?.ok && typeof r.data === "string" ? r.data : ""
    return !!row && SERVICE_LIKE.test(row)
  }
  state.devicePressed = []
  const dio: DatesIO = {
    map: async () => {
      const m = await io.map({}).catch(() => null)
      if (m) current = m
      return m
    },
    press: async (item) => {
      const c: ToolCall = { tool: "click", id: item.id, why: "", expect: { label: item.label, role: item.role } }
      if (classify(c, ctx(current)).cls !== "free") return "not free"
      if (await listChoice(item)) return "not free"
      const r = await io.act(c).catch(() => null)
      if (r?.ok) state.devicePressed = [...(state.devicePressed ?? []), item.label]
      return r?.ok ? "done" : "failed"
    },
    // (Decision 17: the date form's own search or apply, and the same-site page it opens in a new tab, opened here.)
    pressOpening: async (item) => {
      const c: ToolCall = { tool: "click", id: item.id, why: "", expect: { label: item.label, role: item.role } }
      if (classify(c, ctx(current)).cls !== "free") return { r: "not free" }
      if (await listChoice(item)) return { r: "not free" }
      const r = await io.act(c).catch(() => null)
      if (r?.ok) state.devicePressed = [...(state.devicePressed ?? []), item.label]
      if (r?.navigated) await io.waitPage().catch(() => {})
      return { r: r?.ok ? "done" : "failed", ...(r?.opened ? { opened: r.opened } : {}) }
    },
    // (Decision 36 (b): the control's row, as the hands read it.)
    rowOf: async (item) => {
      const r = await io.act({ tool: "rowtext", id: item.id, why: "" }).catch(() => null)
      return r?.ok && typeof r.data === "string" ? r.data : ""
    },
    openHere: async (url) => {
      if (!io.open || !sameSite(hostOf(url), hostOf(current.url))) return false
      return io.open(url).then(() => io.waitPage().then(() => true, () => true), () => false)
    },
    type: async (item, text) => {
      const c: ToolCall = { tool: "type", id: item.id, text, mode: "replace", why: "", expect: { label: item.label, role: item.role } }
      if (classify(c, ctx(current)).cls !== "free") return "not free"
      const r = await io.act(c).catch(() => null)
      if (r?.ok) state.devicePressed = [...(state.devicePressed ?? []), `${item.label}: ${text}`]
      return r?.ok ? "done" : "failed"
    },
    stopped: async () => !!(await io.isStopped?.().catch(() => false))
  }
  const today = io.today?.() ?? todayIso()
  const ask = (day: string) => ({ date: day, end: nights ? addDays(day, nights) : undefined, last, from: b.from, until: b.until, byDays: DAY_KINDS.has(b.kind), ...(/^\d{4}-\d{2}-\d{2}$/.test(today) ? { today } : {}) })
  // Decision 26: the page's own address first, when it carries the days; then its controls.
  let r = (await addressStep(state, io, map, from, nights ? addDays(from, nights) : undefined)) ?? (await setDates(ask(from), dio))
  // Decision 25: set, but the page's own date field or address shows other days: the device sets them again, once
  // (the address first, then the controls with decision 17's apply), and reads the page before saying what it shows.
  if (!r.fallback && !r.stopped && r.landed && !state.datesRepaired) {
    const endNow = nights ? addDays(r.landed, nights) : undefined
    const after = await io.map({}).catch(() => null)
    const wrong = after ? otherShown(after, r.landed, endNow) : null
    if (after && wrong) {
      state.datesRepaired = true
      const again = (await addressStep(state, io, after, r.landed, endNow)) ?? (await setDates(ask(r.landed), dio))
      const now = await io.map({}).catch(() => null)
      const still = now ? otherShown(now, r.landed, endNow) : null
      const asked = `${dayWords(r.landed)}${endNow ? ` to ${dayWords(endNow)}` : ""}`
      r = { ...again, full: [...r.full, ...again.full], landed: again.landed ?? r.landed, line: `${r.line}; the page showed other days (${wrong}), so the device set them again: ${again.line}${still ? `; it still shows ${still}, not ${asked} — don't press the booking's last step: tell the person both (ask_user)` : ""}` }
    }
  }
  if (r.fallback) state.datesNone = [...(state.datesNone ?? []), page].slice(-12)
  // (Decision 43 (d): only the days the page itself showed unavailable — never a day disabled in the picker's end step.)
  const signedFull = r.fullSigned ?? []
  if (signedFull.length && DAY_KINDS.has(b.kind)) state.fullStarts = [...new Set([...(state.fullStarts ?? []), ...signedFull])].slice(-62)
  // (Round 146's gate, the director: after any change of dates the device made — the address, the controls, the repair,
  // the walk over empty days — it reads the page's controls; a day the page doesn't show set is said not confirmed.)
  if (r.landed && !r.stopped) {
    const endNow = nights ? addDays(r.landed, nights) : undefined
    const landed = r.landed
    const shown = (m: PageMap | null) => !!m && showsDay(m, landed) && (!endNow || showsDay(m, endNow))
    let seen = await io.map({}).catch(() => null)
    let ok = shown(seen)
    // (Decision 25–26, amended: the page is judged once it has settled — read again after its load and a short wait —
    // before the device says «not confirmed»: two stay lists were read before their search had drawn the days.)
    if (!ok) {
      await io.waitPage().catch(() => {})
      await pause(io.settleMs ?? 900)
      seen = await io.map({}).catch(() => null)
      ok = shown(seen)
    }
    // (A page with no chosen-day control or summary — it marks no day chosen, even after settling: the device's own press
    // on the day's control, with the day's times shown, is how it shows the day; any other date action ends it. A page
    // that shows its chosen day by its own controls never goes by the press.)
    let byPress = false
    if (!ok && !endNow && r.pressedDay === landed && seen && !otherDaySet(seen, landed) && !detailsOtherDay(seen, landed)) {
      state.dayByPress = landed
      state.dayByPressAt = { page: pageKey(seen.url), view: dayView(seen, landed) }
      ok = byPress = true
    }
    r = { ...r, line: `${r.line}; ${ok ? `the page shows ${dayWords(r.landed)}${endNow ? ` to ${dayWords(endNow)}` : ""} set${byPress ? " (its times, after the device's own press on that day: the page marks no day chosen)" : ""}` : `not confirmed: the page doesn't show ${dayWords(r.landed)}${endNow ? ` to ${dayWords(endNow)}` : ""} set — the booking's step isn't pressed until it does`}` }
    // (Decision 43 (b): a stay whose dates didn't both land — the page's start and end by name, and how it takes the next day press.)
    if (DAY_KINDS.has(b.kind) && seen && (!ok || /only the first day/.test(r.line))) r = { ...r, line: `${r.line}; ${heldWords(heldDates(seen, landed))}` }
  }
  if (r.landed) {
    state.daysOff = false
    state.sawDate = true
    // (Decision 53 (d): the stay 51 (a) keeps is one the device set from the window's first open start, the named stay, or
    // a day the person gave — never a start the model moved to; a model's later day leaves it where it was.)
    const adopt = auto || !earliestFree(b) || from <= firstOpenStart(state, b, from) || repliedDays.includes(from) || repliedDays.includes(r.landed)
    if (DAY_KINDS.has(b.kind) && adopt) state.staySet = { in: r.landed, ...(nights ? { out: addDays(r.landed, nights) } : {}) }
    state.picked = { date: r.landed }
    if (DAY_KINDS.has(b.kind)) state.stay = { in: r.landed, ...(nights ? { out: addDays(r.landed, nights) } : {}) }
  }
  // The person sees the day it landed on, in their words, when it moved off the request's first day.
  // (Decision 53 (c): only the days set_dates itself found full are named full.)
  const moved = r.landed && r.landed !== b.date && r.full.length ? `${dayWords(r.landed)}: ${dayWords(r.full[0])}${r.full.length > 1 ? ` – ${dayWords(r.full[r.full.length - 1])}` : ""} ${r.full.length > 1 ? "were" : "was"} full` : ""
  // (Decision 36 (d, e): the device's own presses in this step's line, and the chosen service read again after them.)
  // (The director after round 148: the model's line names the device's presses only when the action didn't end as asked —
  // no dates set, or the page not confirming them; on success the line says the result alone. The record keeps them all.)
  const pressedAny = (state.devicePressed ?? []).length > 0
  const failed = !!r.fallback || !r.landed || /not confirmed/.test(r.line)
  const said = devicePressNote(state, failed)
  const reread = pressedAny ? await serviceReread(state, io) : ""
  // (Decision 38 (e): no dates set, yet the device pressed things — the line says so, for the model to undo them.)
  const undo = said && (r.fallback || !r.landed) ? ": none of those set the dates — undo what they changed on the page (press them again, or go back) before going on" : ""
  state.log.push({ call: { ...call, date: from }, result: `${auto ? "the device went to the day itself: " : ""}${r.line}${walkNote}${said}${undo}${reread}` })
  state.lines.push(line({ ...call, date: r.landed ?? from }, { cls: "free", reason: "dates" }, null, !r.fallback && !r.stopped, moved || undefined))
  if (r.stopped) state.status = "stopped"
  return r
}

/** Decision 26: the dates set through the page's own address (its values recognised by value), on a page that shows
 *  or searches, through the same checks as any «go»; then the page's controls must show them, or the site goes back to
 *  its controls for the rest of the task. Null: not this way. */
async function addressStep(state: AgentState, io: RunnerIO, map: PageMap, date: string, end: string | undefined): Promise<DatesResult | null> {
  if (!io.open) return null
  const site = siteOfHost(hostOf(map.url))
  if (state.addressOff?.includes(site) || !addressPage(map, detailsForm(map))) return null
  const nights = end ? Math.round((Date.parse(end) - Date.parse(date)) / 86_400_000) : undefined
  const ch = addressWithDates(map, { date, end, nights, people: peopleSaid(state.request) ?? state.ruleParty })
  if (!ch || !sameSite(hostOf(ch.url), hostOf(map.url)) || !goFree(state, io, map, ch.url, addressWords(ch.url))) return null
  const went = await io.open(ch.url).then(() => true, () => false)
  if (went) await io.waitPage().catch(() => {})
  const after = went ? await io.map({}).catch(() => null) : null
  if (!after || !showsDay(after, date) || (end && !showsDay(after, end)) || otherShown(after, date, end)) {
    state.addressOff = [...(state.addressOff ?? []), site]
    return null
  }
  return { line: `the device set the dates through the page's own address (${ch.changed.join("; ")}): the page now shows ${dayWords(date)}${end ? ` to ${dayWords(end)}` : ""}`, landed: date, full: [], presses: 0 }
}

/** Other days than these on the page: a date field's value (widgetDay), or the dates its address carries. */
export function otherShown(map: PageMap, date: string, end?: string): string | null {
  const field = widgetDay(map, date, end)
  if (field) return `«${field.label || "date"}» shows ${field.value}`
  let days: string[] = []
  try {
    days = [...new URL(map.url).searchParams.values()].flatMap((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? [v] : /^20\d{6}$/.test(v) ? [`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6)}`] : []))
  } catch {
    return null
  }
  // (Round 146's gate: an address day counts only when the page shows it set too — a list of full days or a filter's
  // date in the address isn't the page's chosen day.)
  const off = days.filter((d) => d !== date && d !== end && showsDay(map, d))
  return off.length && !days.includes(date) ? `the page's address carries ${off.slice(0, 2).join(", ")}` : null
}

/** The page as set_dates remembers it: origin and path. */
function pageKey(url: string): string {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch {
    return url
  }
}

/** A stay's nights as the request says them, in the panel's 15 languages: a number in digits (Arabic-Indic too), in
 *  words up to seven, or in CJK numerals, before the language's word for nights («2 nights», «zwei Nächte», «две ночи»,
 *  «2박», «二泊», «两晚», «ليلتين», «hai đêm»); 0 when it says none. */
export function nightsIn(request: string): number {
  const t = request.normalize("NFKC").toLocaleLowerCase().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
  if (/ليلتين|ليلتان/u.test(t)) return 2
  if (/ليلة واحدة|ليلة$|^ليلة/u.test(t) && !/\d/.test(t)) return 1
  const m = NIGHTS.exec(t)
  if (!m) return 0
  const raw = m[1]
  const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw] ?? 0
  return n >= 1 && n <= 30 ? n : 0
}

// Number words up to seven in the 15 languages, and CJK numerals (两/兩 is «two» in Chinese).
const NUMBER_WORDS: Record<string, number> = Object.fromEntries(
  [
    ["one a an", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7],
    ["одну одна одни", 1], ["две два двое", 2], ["три трое", 3], ["четыре", 4], ["пять", 5], ["шесть", 6], ["семь", 7],
    ["одну одна", 1], ["дві два двоє", 2], ["три", 3], ["чотири", 4], ["п'ять п’ять", 5], ["шість", 6], ["сім", 7],
    ["eine ein einer", 1], ["zwei", 2], ["drei", 3], ["vier", 4], ["fünf", 5], ["sechs", 6], ["sieben", 7],
    ["une un", 1], ["deux", 2], ["trois", 3], ["quatre", 4], ["cinq", 5], ["six", 6], ["sept", 7],
    ["una uno", 1], ["dos", 2], ["tres", 3], ["cuatro", 4], ["cinco", 5], ["seis", 6], ["siete", 7],
    ["una", 1], ["due", 2], ["tre", 3], ["quattro", 4], ["cinque", 5], ["sei", 6], ["sette", 7],
    ["uma um", 1], ["duas dois", 2], ["três", 3], ["quatro", 4], ["cinco", 5], ["seis", 6], ["sete", 7],
    ["bir", 1], ["iki", 2], ["üç", 3], ["dört", 4], ["beş", 5], ["altı", 6], ["yedi", 7],
    ["một", 1], ["hai", 2], ["ba", 3], ["bốn", 4], ["năm", 5], ["sáu", 6], ["bảy", 7],
    ["一", 1], ["二 两 兩 两个 兩個", 2], ["三", 3], ["四", 4], ["五", 5], ["六", 6], ["七", 7],
    ["한", 1], ["두", 2], ["세", 3], ["네", 4],
    ["ثلاث ثلاثة", 3], ["أربع أربعة", 4], ["خمس خمسة", 5], ["ست ستة", 6], ["سبع سبعة", 7]
  ].flatMap(([w, n]) => String(w).split(" ").map((x) => [x, n as number]))
)
const NUMBER = `\\d{1,2}|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}`
// The word for nights after the number (Latin and Cyrillic words end at a non-letter; CJK and Korean attach).
const NIGHT_WORDS = "nights?|noches?|nuits?|nächte|nächten|nacht|notti|notte|noites?|ноч(?:и|ей|ь|ей)|суток|сутки|ніч|ночі|ночей|діб|доби|gece|đêm|ليال[ٍي]?|ليلة"
const NIGHTS = new RegExp(`(?<![\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Arabic}\\d])(${NUMBER})\\s*(?:-\\s*)?(?:(?:${NIGHT_WORDS})(?!\\p{L})|(?:个|個)?(?:晚上?|夜|泊)|박)`, "iu")

/** The request's own words for the map (a site menu's link with one of them stays in the outline): letters only, 4 or more. */
export function requestWords(request: string): string[] {
  return [...new Set((request.match(/[\p{L}]{4,}/gu) ?? []).map((w) => w.toLocaleLowerCase()))].slice(0, 16)
}

// A question about the booking's day: its choices are days, or it asks the date or the check-in, in the panel's languages.
const DAY_ASK = /(?<!\p{L})(date|day|check-?in|arrival|fecha|día|llegada|date d|jour|arrivée|datum|tag|anreise|data|giorno|arrivo|dia|chegada|дат|день|заезд|tarih|gün|giriş|日付|日にち|チェックイン|날짜|체크인|日期|哪天|入住|التاريخ|اليوم|الوصول|ngày|nhận phòng)/iu
function dayQuestion(q: { q: string; options: string[]; fact?: string }): boolean {
  if (q.fact && /^(venue|pref:)/.test(q.fact)) return false
  const opts = q.options.filter(Boolean)
  return (opts.length > 0 && opts.every((o) => isDateLabel(o) || /^\d{4}-\d{2}-\d{2}/.test(o))) || DAY_ASK.test(q.q)
}

/** The page as far as progress goes: its address, its controls and their states, how much text (not where it's scrolled). */
function pageSig(map: PageMap): string {
  const items = map.items.slice(0, 80).map((i) => `${i.role}:${i.label}:${i.value ?? ""}:${(i.state ?? []).join(",")}`).join("|")
  return `${map.url}#${map.part}#${map.items.length}#${map.text.length}#${items.length}#${hashOf(items)}`
}

function hashOf(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}

/** What the task got to, in its own last words (for a task that stopped short with no summary of its own). */
function lastWords(state: AgentState): string {
  const last = [...state.lines].reverse().find((l) => l.text || l.target)
  return last?.text || (last?.target ? /"(.*)"$/.exec(last.target)?.[1] ?? last.target : "")
}

export interface PlanApproval {
  // The questions' answers, in order ("" for one left blank).
  answers: string[]
  // The permissions the person unticked.
  off: string[]
}

/** «Начать» on the plan card: the answers and the ticks kept, then the task goes on alone. */
/** The place answered on the card (picked by the rules, or another): the booking goes there, nothing chosen on the way. */
/** The card's own options as the model reads them. */
function tokenWords(answer: string): string {
  return answer === "@any" ? "any specialist" : answer === "@auto" ? "chosen by the rules" : answer === "@page" ? "chosen on the place's own page: once it shows its specialists, ask the person once (ask_user) with their names, «any» first" : answer
}

/** Whether a place's name is in the person's words (its distinctive words, half of them at least). */
export function namedIn(name: string, words: string): boolean {
  const said = fold2(words)
  const parts = fold2(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4)
  if (!parts.length) return said.includes(fold2(name))
  return parts.filter((w) => said.includes(w)).length * 2 >= parts.length
}
const fold2 = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")

function placeFromAnswers(state: AgentState, plan: TaskPlan, answers: string[]): void {
  const where = plan.questions.findIndex((q) => q.kind === "venue" || q.fact === "venue" || q.place)
  const place = where >= 0 ? (answers[where] ?? "").trim() : ""
  // (The rules' own pick left as it was stays the rules': when it has no fitting slot, the next place is tried; «pick for
  // me» leaves it to the rules; a place of the page's, last time's or the person's own words is that place.)
  // Theirs to choose and not asked on the card (no list there): the agent asks once a list is open.
  // (So is any place when the person's rules say not to choose one for them: 126, a clinic task with that rule off opened
  // the first doctor — nothing was noted or held back.)
  if ((plan.booking?.personal || state.chooseVenue === false) && plan.booking && !plan.booking.venue && where < 0) plan.askPlace = true
  if (plan.booking && place && place !== "@auto" && place !== plan.questions[where].pick) {
    plan.booking.venue = place
    state.chooseVenue = false
  }
  // A place the person named on the card: theirs, asked once (the director on d05b60bb, run 4: «Which stay should I
  // book…» again after the card, other options and prices). The rules' own pick shown on the card and left as it was
  // isn't the person's choice (round 141, the director's 8b: a table site — the picked place couldn't be opened and the next one
  // was refused as «the person already chose»): it locks nothing, and the next fitting place may be tried.
  if (plan.booking && place && !place.startsWith("@") && place !== plan.questions[where]?.pick) state.cardPlace = place
}

export async function approvePlan(state: AgentState, io: RunnerIO, a: PlanApproval): Promise<AgentState> {
  if (state.status !== "plan" || !state.plan) return state
  const plan = state.plan
  plan.answers = plan.questions.map((q, i) => ({ q: q.q || (q.kind === "venue" ? "Where to book" : q.kind === "specialist" ? "Which specialist" : q.kind === "service" ? "Which service" : q.key ?? ""), a: tokenWords(a.answers[i] ?? "").slice(0, 200), ...(q.kind === "contact" ? { contact: true } : {}) }))
  // «I'll choose on the place's page»: the one question with the page's names is allowed there.
  if (plan.questions.some((q, i) => q.kind === "specialist" && a.answers[i] === "@page")) state.askSpecialist = true
  // A contact detail given on the card: filled by its key in this task (kept in «Мои данные» too when ticked there).
  state.oneTime = plan.questions.flatMap((q, i) => (q.kind === "contact" && q.key && (a.answers[i] ?? "").trim() ? [{ key: q.key, value: a.answers[i].trim().slice(0, 120) }] : []))
  // …and goes in by the plan's contact fill, like a saved one (no second question at the form).
  const once = state.oneTime.map((o) => o.key)
  if (once.length) {
    const fill = plan.perms.find((p) => p.reason === "contact")
    if (fill) fill.keys = [...new Set([...(fill.keys ?? []), ...once])]
    else plan.perms.push({ id: "pcontact", kind: "fill", reason: "contact", label: "", keys: once, host: plan.perms[0]?.host ?? state.host ?? "", on: true })
  }
  plan.perms = plan.perms.map((p) => ({ ...p, on: !a.off.includes(p.id) }))
  placeFromAnswers(state, plan, a.answers)
  plan.approved = true
  state.status = "running"
  await io.save(state)
  return drive(state, io)
}

export type Answer = "yes" | "no" | "did" | "notnow" | "stop" | "reply"

/**
 * Which question an answer is for: the step it stopped at, the tool and the control. The panel sends it with the answer
 * and the background refuses one for another question (a second tap must never approve the next, unseen step).
 */
export function pendingKey(state: Pick<AgentState, "step" | "pending" | "status">): string {
  const p = state.pending
  if (state.status === "asked") return `asked:${state.step}`
  return p ? `${state.status}:${state.step}:${p.call.tool}:${p.call.id ?? ""}:${p.call.key ?? ""}` : ""
}

/**
 * The person's answer to what the task waits for, then the task goes on. «Да»: the step is done (the fill with the
 * lines the person left ticked); «Нет» and «Не сейчас»: the model hears it; «Готово»: the person did it themselves.
 */
export async function answer(state: AgentState, io: RunnerIO, a: Answer, chosen?: string[]): Promise<AgentState> {
  const pending = state.pending
  if (a === "stop") {
    state.status = "stopped"
    state.pending = undefined
    await io.save(state)
    return state
  }
  // The person's answer to the agent's question: it goes on with it (their words count as theirs).
  if (a === "reply" && state.status === "asked") {
    const text = (chosen?.[0] ?? "").trim().slice(0, 300)
    if (!text) return state
    state.log.push({ call: { tool: "ask_user", question: state.summary ?? "" }, result: `the person answered: "${text}"` })
    state.replies = [...(state.replies ?? []), text]
    // A contact detail the person just gave (their name, asked mid-task) goes in by the plan's contact fill, like the
    // card's: no second question for it (127: «Fill in from My details?» warned the plan didn't cover the name given
    // seconds before).
    const asked = state.askKey
    if (asked && state.plan) {
      state.oneTime = [...(state.oneTime ?? []).filter((o) => o.key !== asked), { key: asked, value: text.slice(0, 120) }]
      const fill = state.plan.perms.find((p) => p.reason === "contact")
      if (fill) fill.keys = [...new Set([...(fill.keys ?? []), asked])]
      else state.plan.perms.push({ id: "pcontact", kind: "fill", reason: "contact", label: "", keys: [asked], host: state.plan.perms[0]?.host ?? state.host ?? "", on: true })
    }
    state.summary = undefined
    state.choices = undefined
    state.askKey = undefined
    state.status = "running"
    state.stillReads = 0
    // The answer sets the way on (a salon booking site, 124: «Понедельник, 28 декабря» was refused as a third date step): the date
    // steps count again from it.
    state.dateSteps = 0
    state.lastDate = undefined
    // The place the person picked from the agent's question (askPlace): theirs — no switching to another one.
    const picked = state.plan?.askPlace && state.placeAsked ? state.venues?.list.find((v) => namedIn(v.name, text)) : undefined
    if (picked && state.plan?.booking) {
      state.plan.booking.venue = picked.name
      state.chooseVenue = false
    }
    // Answered: the plan no longer says to ask (a «choose by my rules» answer leaves it to the rules).
    if (state.plan?.askPlace && state.placeAsked) state.plan.askPlace = false
    // Days the person gives in their answer («1 night, 2026-11-27 to 2026-11-28», the director's real-site run on
    // 10eed066: the rule then refused the new day as «not a day of this stay»): the booking's days from now on.
    const b = state.plan?.booking
    // (155i, the gate after the director's hands-on pass: «Check out el 5 de diciembre» moved the stay's start to 5 Dec here,
    // and the device set 5–7 Dec itself. A stay's answer is read as personStay reads it — one month around its nearest day —
    // and an answer naming the check-out alone moves nothing: the stay stands, and the model asks again.)
    const given = b ? (DAY_KINDS.has(b.kind) ? answerDays(text, b.date) : daysInText(text, b.date).sort()) : []
    if (b && given.length && !(DAY_KINDS.has(b.kind) && checkoutAlone(text, given))) {
      const nights = b.dateEnd ? Math.round((Date.parse(b.dateEnd) - Date.parse(b.date)) / 86_400_000) : 0
      b.date = given[0]
      // (A stay's or a rental's last day: the answer's last, or as many nights on as before.)
      if (DAY_KINDS.has(b.kind)) {
        if (given.length > 1) b.dateEnd = given[given.length - 1]
        else if (nights > 0) b.dateEnd = new Date(Date.parse(`${b.date}T12:00:00Z`) + nights * 86_400_000).toISOString().slice(0, 10)
      }
      state.picked = undefined
      state.sawDate = false
      state.pressedTarget = false
      // (Decision 18: the person's answered day is the booking's day — no window around it any more, so it's never
      // refused as outside one — and the device sets it on the page at once, before the model's next step.)
      b.dayLast = undefined
      b.window = undefined
      b.windowDays = undefined
      b.windowEnd = undefined
      state.answeredDay = b.date
    }
    // A time the person agreed to in their answer («Am 2026-12-01 um 10:30 buchen», report-137: the window rule then
    // refused 10:30 four times): the booking's time from now on, as for days. (Dates are taken out first: «2026.12.01»
    // isn't 12:01.)
    const agreed = b && !DAY_KINDS.has(b.kind) ? [...new Set(timesIn(text.replace(/\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[./]\d{1,2}[./]\d{2,4}/g, " ")))] : []
    if (b && agreed.length === 1) {
      // (Decision 20: the person's own time approves it, across the request's bound or not.)
      b.notBefore = undefined
      b.notAfter = undefined
      b.at = agreed[0]
      b.from = agreed[0]
      b.until = agreed[0]
      state.picked = undefined
      state.nearSaid = undefined
    }
    // A place the person chose in their answer, whatever the question was (the director on 11f0c58b: «Book The Palm
    // Suites instead», then «Do it?» with «not what you asked: you asked to book Pefkos City Hotel»): the booking's place
    // from now on — the plan's answer the server's check reads, the card's place, the venue.
    if (state.plan?.booking) {
      const map = await io.map().catch(() => null)
      const chosen = map ? placeInReply(text, state, map) : ""
      if (chosen) choosePlace(state, chosen)
      // (Decision 18: the answered day set by the device, as for the plan's own day; the log line says what the page
      // shows then, for the model's next step.)
      if (state.answeredDay && map && dateControlShown(map)) {
        const day = state.answeredDay
        state.answeredDay = undefined
        await datesStep(state, io, map, { tool: "set_dates", why: "", date: day }, true)
      }
      state.answeredDay = undefined
    }
    await io.save(state)
    return drive(state, io)
  }
  if (!pending) return state
  state.pending = undefined
  state.status = "running"
  const { call, verdict, target } = pending
  if (a === "yes" && verdict.cls === "confirm") {
    confirmHere(state)
    if (call.tool === "fill") {
      // Each line by its field and entry together (an entry id alone could tick it for another field).
      const lines = (pending.fill ?? []).filter((l) => !chosen || chosen.includes(`${l.id}:${l.entryId}`))
      if (!lines.length) state.log.push({ call: { tool: "fill", id: call.id, key: call.key, why: call.why }, target: target ?? undefined, result: "the person chose not to fill it" })
      for (const l of lines) await perform(state, io, { tool: "fill", id: l.id, key: l.key, why: l.id === call.id ? call.why : "" }, verdict, l.id === call.id ? target : `field "${l.label}"`, l.value)
    } else {
      // (19g: yes to another service's row — it's the plan's service from now on.)
      if (verdict.reason === "service_other" && pending.serviceOther?.unread) {
        // (Decision 35 (c): yes to a press whose row wasn't read — the person's; the recap names no service.)
        state.serviceOK = pending.serviceOther.row
        state.serviceUnread = true
        state.serviceNone = undefined
      } else if (verdict.reason === "service_other" && pending.serviceOther) {
        state.serviceOK = pending.serviceOther.row
        state.servicePressed = pending.serviceOther.row
        state.serviceChosenId = call.id
        state.serviceChoosing = { row: pending.serviceOther.row, asked: "", id: call.id }
        state.serviceNone = undefined
        if (state.plan?.booking) state.plan.booking.serviceNamed = pending.serviceOther.row.slice(0, 60)
      }
      // (Yes to the booking's recap — the last «Do it?» saying what it books: that is the booking's press.)
      await perform(state, io, call, verdict, target, undefined, undefined, !!pending.recap && verdict.reason === "submit")
    }
  } else if (verdict.cls === "self") {
    const did = a === "did" || a === "yes"
    const access = verdict.reason.startsWith("access_")
    state.log.push({ call, target: target ?? undefined, result: access ? (did ? "the person was asked to allow it in ContextFlow: call the tool again" : "the person didn't allow it now: go on without it") : did ? "the person did this step themselves" : "the person didn't do this step now (it's left for them)" })
    // (Access given: no line of its own; the tool's own step, called again, writes one.)
    if (!access) state.lines.push(line(call, verdict, target, did))
    if (did) confirmHere(state)
    // (The person pressed the booking's own last button themselves, a payment or the submit: that is the booking's press.)
    if (did && state.plan?.booking && (verdict.reason === "pay" || verdict.reason === "submit")) state.bookPress = { target: target ?? call.id ?? "", at: state.log.length, yes: true }
  } else {
    // (19g: no to another service's row — the question with the page's nearest rows, or the task's honest end.)
    const otherNo = verdict.reason === "service_other" && pending.serviceOther
    const elsewhere = otherNo ? (state.serviceVenues ?? []).slice(0, 4) : []
    state.log.push({ call, target: target ?? undefined, result: otherNo && pending.serviceOther!.unread ? `the person said no: that press's row couldn't be read (words before it: «${pending.serviceOther!.row.slice(0, 60)}»), and they didn't take it as «${pending.serviceOther!.asked.slice(0, 40)}»: press a row that names it, or ask them which one will do (ask_user, the page's nearest rows and «none of these»)` : otherNo ? `the person said no to «${pending.serviceOther!.row.slice(0, 60)}» instead of «${pending.serviceOther!.asked.slice(0, 40)}»: book no other service; ${elsewhere.length ? `leave this place — the list's places whose lines name it: ${elsewhere.map((n) => `«${n}»`).join(", ")} (open one of those)` : "ask them which one will do (ask_user, the page's nearest rows and «none of these»), or end with what you found"}` : "the person said no" })
    if (otherNo) state.serviceNone = { near: state.serviceNone?.near ?? [], asked: false }
    if (otherNo && !pending.serviceOther?.unread) state.serviceDeclined = [...(state.serviceDeclined ?? []), pending.serviceOther!.row.slice(0, 80)].slice(-8)
    state.lines.push(line(call, verdict, target, false))
  }
  await io.save(state)
  return drive(state, io)
}

/** Whether the task is waiting for the person or still working (the panel's strip shows then). */
export function active(state: AgentState | null | undefined): boolean {
  return !!state && (state.status === "plan" || state.status === "running" || state.status === "confirm" || state.status === "fill" || state.status === "self" || state.status === "asked")
}

export { sameSite }
