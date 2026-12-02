import { Fragment, type ComponentChildren, type VNode } from "preact"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks"

import { composePage, readsMedia, type MediaKind } from "../shared/attachments"
import { LINKS, PRODUCTS, SHADOW_MODE, TARGET, TEST_PLAN } from "../shared/config"
import { RENEWAL_REASONS, type RenewalReason } from "../shared/renewal"
import { answersBackShort, freeAnswersBack, t, timeLeft, uiDirection, uiLang, uiLanguage, type MessageKey } from "../shared/i18n"
import {
  DEFAULT_SETTINGS,
  type AskPayload,
  type ErrorCode,
  type Grounding,
  type OwnKeyRefusal,
  type Platform,
  type Plan,
  type ProOffer,
  type Settings,
  type UpsellWhere,
  type FindReply,
  type StatusInfo,
  type StreamEvent,
  type Usage,
  STORAGE
} from "../shared/types"
import * as Icon from "./icons"
import { ownKeyPlace, providerName } from "../shared/ownKeyError"
import { FREE_MEMORY, historyForModel, isQuestion, lastPage, otherPages, pageHasChanged, pageRef, pageWhen, savedPages, selectionCite, selectionNote, stamped, type Entry, type SourceNote } from "../shared/conversation"
import { Markdown } from "./markdown"
import { MAX_OTHER_PAGES, MAX_PAGE_CHARS } from "../shared/prompt"
import { answerWeight } from "../shared/pagefit"
import { answerShareText, chatLanguage, noteCopyText, noteShareText, pickedShareText, textLanguage, toPlainText, type ShareLinks } from "../shared/share"
import type { PageRead, PageSource } from "./context"
import {
  followLink,
  forgetSelection,
  HOST_TAG,
  isTouch,
  MIN_SELECTION_WORDS,
  openAppFromTap,
  privateBrowsing,
  readSelection,
  recentSelection,
  rememberSelection,
  trackSelection,
  selectionRange,
  restoreSelection,
  type SelectionInfo
} from "./page"
import { Hint } from "./Hint"
import { moveLine, OrganizeCard, OrganizeRow, panelSelectionStart, type OrganizeMove } from "./Organize"
import { inChatOrder, preview as barPreview, SuggestionsBar, type BarSuggestion } from "./SuggestionsBar"
import { keepReadingPlace, readingPlace, type ReadingPlace } from "./readingPlace"
import { UndoBar } from "./UndoBar"
import { barDeadline, deadlineAfterHold, goesOnWork, type BarKind } from "./undoClock"
import { collectionsFollow, moveBlock, organizeCards, setOrganizeCards, undoBlockMove, type OrganizeCards } from "./store"
import { DEFAULT_ORGANIZE, looksMixed, openMove, openName, openTags, turnedDownName } from "../shared/organize"
import { entryKey } from "../shared/conversation"
import { withRemindWords } from "../shared/reminders"
import type { CollectReply, OrganizeCountsReply, OrganizeEvent, OrganizeNameReply, OrganizeReply } from "../shared/types"
import { ProUpsell } from "./ProUpsell"
import { AgentDeferredCard, AgentLaterCard, AgentNoticeCard, AgentPanel, AgentStrip, type LaterChoice, type PanelAgent } from "./agent/AgentPanel"
import { AgentBubble, bubbleOf, type BubbleActions, type BubbleData } from "./agent/Bubble"
import type { AgentNotice } from "../background/agent"
import { factKey, noticeLabel, sameTaskPage, type TaskPlan } from "../shared/agent/taskplan"
import { chatContext } from "../shared/agent/chatctx"
import { onReturn, sendBackground, standTrace } from "./bgmsg"
import { endOpening, flushOpenings, keepOpening, openSeconds, type OpeningRecord, type PanelDid } from "./openings"
import { dropAsk } from "../shared/droppedAsks"
import { refusedEntry, type FormEntry } from "../shared/agent/formdata"
import { onTarget } from "./agent/hands"
import { elementOf } from "./agent/map"
import { autoStartHere, setAutoStart, takeTaskMark } from "./agent/marks"
import { active as agentActive, pendingKey, type Answer as AgentAnswer, type PlanApproval } from "../shared/agent/runner"
import { WATCH_STORAGE } from "../shared/watch/types"
import { urlKey as watchUrlKey } from "../shared/conversation"
import { shownPrice, SimilarIcon, SimilarList, SimilarPicker, SimilarUpsell, whereLabel } from "./similar/Similar"
import { factsFrom, SIMILAR_CHIPS, SIMILAR_LIGHT_WEEKLY, SIMILAR_PRO_ANSWERS, SIMILAR_SELECTION_MAX, similarAllowed, similarMarkdown, similarMode, similarTaste, type SimilarAnswer, type SimilarAsk, type SimilarChip, type SimilarItem, type SimilarStep, type SimilarStreamEvent } from "../shared/similar"
import { markdownWords } from "../shared/similarWords"
import { takeChatMark } from "./similar/mark"
import { LINK_OPEN_KEY, linkOpen, messageAt, messageRef, takesLinkOpen, type LinkOpen } from "../shared/linkOpen"
import { structured } from "../shared/watch/extract"
import { conditionFor } from "./watch/draft"
import { openWatchSheet } from "./watch/WatchSheet"
import { PlansSheet, type PlansFeature } from "./Plans"
import { TasteLine, tasteOf, tasteUsedLead, ultraLine } from "./Taste"
import { LimitCard } from "./ux/LimitCard"
import { clearFullAt, isReturn, loadFullAt, noteFullAt, offerTapNow, returnBy } from "./ux/offerReturn"
import { PlanOffer, type OfferChoice, type OfferPlace } from "./ux/PlanOffer"
import { ListenBar, SpeakerIcon, useListen, VoicedIcon } from "./listen/useListen"
import { listenMark, markClock, voicedId, type MadeList } from "../shared/voiced"
import { dodgeFab } from "./fabDodge"
import { besideMenu, glassScale, setFixedProbe, toFixed } from "./fixedPlace"
import { hasPro, isUltra, similarTone, ULTRA_DEFAULTS, type BuyVia, type PaidPlan, type Period } from "../shared/plan"
import { boughtNow, clearBuying, noteBuying, readBuying, takeBoughtMark } from "./purchase"
import { AnswersBack } from "./ux/AnswersBack"
import { firstSeen, isFirstDay } from "./firstDay"
import { SettingsView } from "./Settings"
import type { SettingsAt } from "./settingsFold"
import { shareLabels } from "./shareLabels"
import { keptPlanNow, loadJobs, firstRunMarks, hintsWith, markHintSeen, marksAfterRead, markMemoryOffered, memoryOffered, onFirstRunChanged, onJobsChanged, resetHints, type HintKey } from "./store"
import { deleteThread, giveConsent, hasSeenTour, planTourLater, setPlanTourLater, loadConsent, loadSettings, onConsentChanged, loadThreads, loadSpaces, markTourSeen, lastPlanSeen, setLastPlanSeen, planToursSeen, markPlanToursSeen, noteHintCount, onSettingsChanged, onThreadsChanged, pageTexts, pinThread, purgeChats, nameThread, rememberPageText, refuseMerge, renameThread, renewalAskedPeriod, setOrgState, settleNameSuggestion, unnameThread, restoreChat, saveSettings, saveThread, selHintCount, setActiveThread, setThreadTags, offerCardCount, setNoteHintCount, setOfferCardCount, setSelHintCount, trashChat, voicedNow, onVoicedChanged, madeNow, onMadeChanged } from "./store"
import { TagChip, TagEditor } from "./Tags"
import { ThreadsView } from "./Threads"
import { TrashView } from "./Trash"
import { starMarks } from "../shared/marks"
import { Bell, More, remindLabel, RemindSheet } from "./ux/MessageUx"
import { AskedCite, NoteText } from "./ux/NoteText"
import { CameraIcon, ShotSwitch, ShotThumb, ShotViewer } from "./ux/ShotUi"
import { keepShot, takeShot } from "./shot"
import { DEFAULT_SHOT_PREF, SHOT_PREF_KEY, type Shot, type ShotKind, type ShotPref } from "../shared/shots"
import { PageMenu } from "./ux/PageMenu"
import { bubbleActions, laterSections, laterSources, listsKind, pageRange, pageWatcher, setLaterOpener, type BubbleContext, type LaterContext, type LaterItem } from "./ux/later"
import { reminderOf, reminderRows, withReminderAt } from "./ux/reminderList"
import { watchableAt } from "./watch/at"
import { RemindersSheet } from "./ux/RemindersSheet"
import { TipsSheet, tipsLabel } from "./tips/TipsSheet"
import { SelIconsTip } from "./ux/SelTip"
import { lastPointerDown, shadowSelection, trackPointer } from "./selectionShadow"
import { clearedByHand } from "./handClear"
import { selectionByOneTap, trackPresses } from "./tapSelect"
import { restoredDraft, withoutStopped } from "./ux/stopped"
import { type Jobs, extendsChat, interruption, isActive, pendingQuestion, repeatsLast, runningThreads, unreadThreads, withStoredEdits } from "../shared/jobs"
import { linkChats, remindsAhead, watchesOn } from "../shared/chatMarks"
import { scheduleReminder, thisDevice, useMessageUx } from "./ux/useMessageUx"
import { appleNow, loadApple } from "./ux/apple"
import { asksForAction } from "../shared/agent/hint"
import { withoutItemMarker } from "../shared/appleItems"
import { splitNext } from "../shared/nextQuestions"
import { Tour, tourSteps } from "./Tour"
import { answerLanguage, preferredLanguages, readerLanguageName, withAnswerLanguage } from "./answerLanguage"
import { languageName, translateTarget } from "./translateTarget"
import { laterFits, resumeAt, type PlanTourLater } from "../shared/planTourLater"
import { GuideCard, GuidePill, ON_PAGE, PLAN_MENU, PLAN_STEPS, PLAN_VIEW, PRO_TOUR, ULTRA_FULL_TOUR, ULTRA_TOUR, WAITING, type GuideStep } from "./Guide"
import { ConsentCard } from "./Consent"
import { QI_EVENTS, QuickInsert } from "./insert/QuickInsert"
import * as QIcon from "./insert/icons"
import { keepCopied, report as reportInsert } from "./insert/store"
import { insertFromPanel, setSelectionShown, useButtonShown, useFieldLayer, useHasField } from "./insert/target"
import { TemplatesView } from "./insert/TemplatesView"
import { TranslatePill, translatePageNow } from "./translate/TranslatePill"
import { chipFirst, rankChips, rankSelectionChips, type ChipId } from "./quiet/chips"
import { ChipsRow } from "./quiet/ChipsRow"
import { densityNow, loadKeyboard, noteKeyboard, type Density } from "./quiet/density"
import { leftBadge, PlusMenu } from "./quiet/Plus"
import { usageText } from "./quiet/Spent"
import { readSignals, selectionInField, watchWriting, writingOn } from "./quiet/signals"
import { ToolsRow } from "./quiet/ToolsRow"
import { useFabDrag, usePanelDrag } from "./side/drag"
import { wheelSwitch, wheelSwitchStep } from "./ux/wheelSwitch"
import { markPointerHintSeen, pointerHintSeen, SendMenu } from "./ux/SendMenu"
import { EdgeGlow } from "./side/EdgeGlow"
import { HintLine, hintText, revealOnce, usePageHints } from "./pagehints/PageHints"
import { agentSwitchNow, useAgentSwitch } from "./agentSwitch"
import { agentOffered, agentSold } from "../shared/agentSwitch"
import { pageKind } from "./pagehints/detect"
import { panelRoot } from "./root"
import { ReadyQuestions } from "./ready/ReadyQuestions"
import { readyFor } from "./ready/questions"
import { firstArm, type FirstArm } from "../shared/variant"
import { CookieLine, useCookieLine } from "./cookies/CookieLine"
import { InviteRewardCard, markActiveSeen, seenActive } from "./invite/Invite"
import { resolveSide, type Side } from "./side/snap"
import { allTags, chatDigests, chatList, cleanTags, namedByUser, newThreadId, pageBlocks, pinAt, shownThread, threadName, threadPages, threadTitle, trashedThreads, type MoveUndo, type Thread, type Threads } from "../shared/threads"
import { matchable, matchChat, matchScope, type ChatMatch, type MeaningMatches } from "../shared/match"
import { pageTint, SpaceDot, SpaceSheet, SpaceSwitcher, SpaceToast, spaceVars, useSpaces } from "./Spaces"
import { fabHalo } from "../shared/spaces"
import { CollectedMark, CollectionsWindow, CollectLink, CollectSheet, useCollections, type CollectAsk, type CollectPro, type CollectReport } from "./Collections"
import { MoveSheet } from "./ux/MoveSheet"
import { moveRange } from "./ux/moveAnswer"
import { placesOf, type Card } from "../shared/collections"
import type { ChatDigest } from "../shared/history"
import type { ConsentStatus } from "../shared/consent"
import { useCoach, type Coach } from "./coach/useCoach"
import { dayKey, type CoachHint } from "./coach/rules"

export type Bus = EventTarget

type Turn = Entry

/** How a question came, beyond a chip's label or the field: a ready question (В4.1), a follow-up under an answer (В6.1). */
type AskVia = "ready" | "followup" | "hint"

/** The device day the ✦ was last reported seen (fab.shown, once a day). */
const FAB_SHOWN_KEY = "cf:fabShownDay"
/** This page's token when it claims an opening to close it (src/content/openings.ts). */
const PAGE_TOKEN = crypto.randomUUID()
/** An opening as kept: up to now, its time on screen so far. */
function openingNow(o: { at: number; did: PanelDid; seen: number; since: number | null; lastSeen: number }, gone = false): Omit<OpeningRecord, "claim" | "claimAt" | "closed"> {
  const now = Date.now()
  return { at: o.at, last: o.since !== null ? now : o.lastSeen, seen: o.seen + (o.since !== null ? now - o.since : 0), did: o.did, ...(gone ? { gone: 1 as const } : {}) }
}

/** What an opening's first screen showed (events-2.8 §2). */
type PanelScreen = "guide" | "tour" | "ask" | "empty" | "chat" | "agent" | "plans"

/** The page's kind for events, decided on the device (pagehints/detect.ts); "other" for none. Once per address. */
let kindKept: { url: string; kind: string } | null = null
function pageKindNow(): string {
  if (kindKept?.url !== location.href) kindKept = { url: location.href, kind: pageKind(document, location.href) ?? "other" }
  return kindKept.kind
}

// Pro's weekly allowance (PRO_WEEKLY_LIMIT on the server), quoted by the offers.
const PRO_WEEKLY = 375
// An Own key subscriber is offered Pro at a discount this long after the first refusal of the period.
const BYOK_OFFER_AFTER_MS = 24 * 3600_000
const APP_ID = "6759115793"
// The agent's bubble by the circle (2.7.1): the task the person closed the chat for (it stays closed on the next page),
// the finished task whose end was seen, and how long an end is worth a bubble on this tab's pages.
const AGENT_QUIET = "cf:agentQuiet"
const AGENT_END_SEEN = "cf:agentEndSeen"
// This page load, as the background tells our pages apart (a tab's old page saying «hidden» after its next one showed).
const PAGE_DOC = `p${Math.random().toString(36).slice(2, 10)}`
const END_BUBBLE_MS = 15 * 60_000

interface ChatError {
  code: ErrorCode
  message?: string
  usage?: Usage | null
  offer?: ProOffer | null
  // The page is long: an answer about it counts as this many, more than are left (2.5).
  weight?: number
  // The person's own provider refused for a cause they can mend (109): no credit, or the account's rate limit.
  ownKey?: OwnKeyRefusal
}

interface Action {
  id: string
  label: MessageKey
  prompt: MessageKey
  mode?: "google"
  // In place of the language: Translate into another one than the interface's (2.6, translateTarget.ts), with its label.
  arg?: string
  text?: string
}

const PAGE_ACTIONS: Action[] = [
  { id: "summarize", label: "actSummarize", prompt: "promptSummarize" },
  { id: "key_points", label: "actKeyPoints", prompt: "promptKeyPoints" },
  { id: "explain", label: "actExplain", prompt: "promptExplain" },
  { id: "translate", label: "actTranslate", prompt: "promptTranslate" },
  { id: "google", label: "actGoogle", prompt: "promptGoogle", mode: "google" },
  // 2.6, Ultra: opens Find similar's card (a condition, then the checked list), not a question.
  { id: "similar", label: "actSimilar", prompt: "actSimilar" }
]

/** 2.7 (after 107): every chip a page can have, by its id. The ranker (quiet/chips.ts) picks and orders them from what
 * the page is. Check, Rewrite and Templates work on the page's field, Translate page on the page in place, Watch the
 * price on the page itself; none of the five asks the chat. */
const PAGE_CHIPS = Object.fromEntries([
  ...PAGE_ACTIONS,
  { id: "check", label: "writeCheck", prompt: "writeCheck" },
  { id: "rewrite", label: "writeRewrite", prompt: "writeRewrite" },
  { id: "compose", label: "writeCompose", prompt: "writeCompose" },
  { id: "templates", label: "qiTemplates", prompt: "qiTemplates" },
  { id: "translate_page", label: "chipTranslatePage", prompt: "chipTranslatePage" },
  { id: "watch", label: "chipWatchPrice", prompt: "chipWatchPrice" }
].map((a) => [a.id, a])) as Record<ChipId, Action>

const SEL_GOOGLE: Action = { id: "sel_google", label: "actGoogle", prompt: "promptSelGoogle", mode: "google" }
const SEL_DO: Action = { id: "sel_do", label: "agentMode", prompt: "agentMode" }
/** «Do» leads the selection's chips where the agent is offered, and isn't there where it isn't. */
const doFirst = <T extends { id: string }>(chips: T[], agent: boolean): T[] => agent ? [...chips.filter((a) => a.id === "sel_do"), ...chips.filter((a) => a.id !== "sel_do")] : chips.filter((a) => a.id !== "sel_do")

const SELECTION_ACTIONS: Action[] = [
  { id: "sel_explain", label: "actExplain", prompt: "promptSelExplain" },
  { id: "sel_summarize", label: "actSummarize", prompt: "promptSelSummarize" },
  { id: "sel_translate", label: "actTranslate", prompt: "promptSelTranslate" },
  SEL_GOOGLE,
  { id: "sel_improve", label: "actImprove", prompt: "promptSelImprove" },
  { id: "sel_reply", label: "actReply", prompt: "promptReply" },
  // 2.6: Find similar for what the selection describes (Ultra); last, since the Mac buttons pick these by index.
  { id: "sel_similar", label: "selSimilar", prompt: "selSimilar" },
  // 2.8 (the owner's review of 116): «Do» on a selection — the agent sheet with the selection as its context, as «+» → «Do».
  // (Appended: the Mac buttons pick the ones above by index. Shown first: see doFirst.)
  SEL_DO
]
const selAction = (id: string) => SELECTION_ACTIONS.find((a) => a.id === id)!

/** The chips in the selection buttons' field on iPhone and iPad (2.6, the owner): the panel's selection actions in his
 * order, without Google (the buttons have their own). */
/** Ultra's actions (2.6), so it's clear they're Ultra's: in Ultra's colour
 * (--ultra) everywhere they show, with a small "Ultra" for anyone without it. */
const ULTRA_ACTIONS = new Set(["similar", "sel_similar"])

/** The small mark on Find similar for someone without it (2.7: Free; Pro has its light search; a tap opens the plans). */
function UltraMark({ show }: { show: boolean }): VNode | null {
  return show ? <span class="cf-ultra-mark pro">Pro</span> : null
}

/** The plans, low to high: an upgrade moves up (Own key is below Pro: it has none of Pro's features). */
const PLAN_RANK: Record<string, number> = { free: 0, byok: 1, pro: 2, ultra: 3 }

const SEL_CHIPS = ["sel_do", "sel_summarize", "sel_translate", "sel_similar", "sel_explain", "sel_improve", "sel_reply"]

/**
 * Translate for this text: into the interface's language, or, when the text already is in it, into English (or the
 * person's next language) with a label that says so; null when there's nowhere to translate it (translateTarget.ts).
 */
function translateFor(text: string): Action | null {
  // The language the panel speaks (its messages'), for the label; the person's own for where the text goes (2.7: on a
  // Polish device the panel speaks English, and Polish text goes into English, other text into Polish).
  const ui = t("langCode")
  const preferred = preferredLanguages(navigator, uiLanguage())
  const to = translateTarget(text, answerLanguage(ui, preferred) ?? ui, preferred)
  const action = selAction("sel_translate")
  if (!to) return null
  if (!to.code) return action
  const name = languageName(to.code, ui)
  return { ...action, arg: name, text: t("selTranslateTo", name) }
}

/** An action as it goes for this selection (Translate may go elsewhere, or not at all). */
function forSelection(action: Action, text: string): Action | null {
  return action.id === "sel_translate" ? translateFor(text) : action
}



async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.style.cssText = "position:fixed;opacity:0;top:0;left:0"
    document.documentElement.appendChild(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  }
}

function timeUntil(iso: string | undefined): string {
  if (!iso) return t("hours", 24)
  return timeLeft(Math.max(0, Date.parse(iso) - Date.now()))
}

/** The local time of day a limit resets ("3:00 AM"). */
function clockTime(iso: string | undefined): string {
  const at = iso ? new Date(iso) : new Date(Date.now() + 86_400_000)
  return new Intl.DateTimeFormat(uiLanguage(), { hour: "numeric", minute: "2-digit" }).format(at)
}

/** The App Store's sheet for an offer code, with the code filled in (on a Mac it needs macOS 15). */
function offerUrl(code: string): string {
  return `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_ID}&code=${encodeURIComponent(code)}`
}

// A question whose answer was lost while nobody followed it shows these as they were; anything else as "interrupted".
const RESUMABLE = ["STREAM", "NETWORK", "UPSTREAM", "BUSY", "LIMIT_REACHED", "LINK"]
/** The consent saved, or false when the storage doesn't answer in a few seconds (a tab whose link is gone). */
const consentSaved = (): Promise<boolean> => {
  const asked = Date.now()
  return Promise.race([giveConsent().then(() => true, () => false), new Promise<boolean>((done) => setTimeout(() => done(false), 6_000))]).then((saved) => {
    // (Stand builds only, bgmsg.ts: how long the save took, against the 6 s bound.)
    standTrace(`consent ${saved ? "saved" : "not saved"} after ${Date.now() - asked} ms`)
    return saved
  })
}

/**
 * A question's connection that has said nothing for this long is checked (2.8.1, F1). The background confirms a question
 * the moment it has it and beats every 5 s after, so this silence means the question never got there.
 */
const SILENT_MS = 20_000
/** How long that check waits for the background: a background still starting (Safari killed) gets this long more. */
const PROBE_MS = 10_000

/** The device's region from its language ("ru-RU" → "RU"), for Find similar's "near me" before the server says. */
function localeCountry(): string | undefined {
  const m = /^[a-z]{2,3}-([A-Z]{2})\b/.exec(navigator.language || "")
  return m ? m[1] : undefined
}

function errorText(error: ChatError): string {
  // Their own key, refused for a cause they can mend: said in their language, with where to mend it, and then the
  // provider's own sentence (it names the limit or the plan).
  if (error.ownKey) {
    const { provider, problem } = error.ownKey
    const said = t(problem === "credit" ? "errKeyCredit" : "errKeyRate", providerName(provider), ownKeyPlace(provider, problem).label)
    return error.message ? `${said} ${t("errProvider", error.message)}` : said
  }
  switch (error.code) {
    case "NETWORK":
      return t("errNetwork")
    // The tab's link to ContextFlow went (iOS put it away while another app was open): retry, else reload the page.
    case "LINK":
      return t("errLink")
    case "BUSY":
      // A message comes only from the user's own provider (OpenAI or Anthropic), in its own words.
      return error.message ? t("errProvider", error.message) : t("errBusy")
    case "UPSTREAM":
      return t("errUpstream")
    case "STREAM":
    case "EMPTY":
      return t("errInterrupted")
    case "BAD_KEY":
      return t("errBadKey")
    case "SEARCH_LIMIT":
      return t("errSearchLimit")
    case "PRO_ONLY":
      return t("errProOnly")
    case "SEARCH_UNAVAILABLE":
      return t("errSearchUnavailable")
    case "UNAVAILABLE":
      return error.message === "similar" ? t("similarOff") : t("errGeneric")
    case "CONSENT":
      return t("consentNeeded")
    default:
      return t("errGeneric")
  }
}

// The answers to the auto-renew question, as the panel shows them.
const RENEWAL_LABELS: Record<(typeof RENEWAL_REASONS)[number], MessageKey> = {
  price: "renewalPrice", rarely: "renewalRarely", answers: "renewalAnswers", features: "renewalFeatures", free_enough: "renewalFreeEnough", other: "renewalOther"
}

/**
 * The panel. `source`: where questions get their page from (the tab's page, or the PDF a popup is about).
 * `popup`: shown as the whole window of the toolbar popup (on a tab where Safari shows a PDF).
 */
export function App({ platform, bus, source, popup = false }: { platform: Platform; bus: Bus; source: PageSource; popup?: boolean }): VNode {
  const touch = isTouch(platform)
  // The page's text goes into the chat (and iCloud) only for a tab's own page, never in Private Browsing.
  const keepsText = !popup && !privateBrowsing()
  const [open, setOpen] = useState(popup)
  const [visible, setVisible] = useState(popup)
  // "trash": Recently Deleted, opened from the end of the chat list (its back goes to the list).
  const [view, setView] = useState<"chat" | "settings" | "threads" | "templates" | "trash" | "collections">("chat")
  // Quick insert: the page has a field the user typed in (answers and notes can go there).
  const hasField = useHasField() && !popup
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [status, setStatus] = useState<StatusInfo | null>(null)
  const statusRef = useRef(status)
  statusRef.current = status
  const [usage, setUsage] = useState<Usage | null>(null)
  const [viaOwnKey, setViaOwnKey] = useState(false)
  // Asked again when it was given for an older text ("old": 2.3 and earlier named OpenAI only).
  const [consent, setConsent] = useState<ConsentStatus>("ok")
  const consentRef = useRef(consent)
  consentRef.current = consent
  const [messages, setMessages] = useState<Turn[]>([])
  // Chats as threads: the list (newest first) and the one shown, which every page and tab continues.
  const [threadList, setThreadList] = useState<Thread[]>([])
  // Recently Deleted (2.5 (83)): the chats there, the last one deleted first.
  const [trashList, setTrashList] = useState<Thread[]>([])
  /** Both lists as they are in `threads`. */
  const showLists = (threads: Threads) => {
    setThreadList(chatList(threads))
    setTrashList(trashedThreads(threads))
  }
  const threadRef = useRef("")
  // Spaces (2.7, useSpaces below): read where the panel opens on a page.
  const spacesRef = useRef<ReturnType<typeof useSpaces> | null>(null)
  // «Подходящий чат» (2.7, match.ts): organizing on (by meaning then), and the line «Продолжаю «…» · Новый чат» over the
  // chat the panel opened on (until something is asked in it), with when, for "other" (left at once for another chat).
  const orgOnRef = useRef(false)
  // `from`: the space the panel was in when the chat was in another (107): the line names the chat's and goes back.
  const [matchLine, setMatchLine] = useState<{ chat: string; why: ChatMatch["why"]; at: number; length: number; from?: string } | null>(null)
  const matchLineRef = useRef(matchLine)
  matchLineRef.current = matchLine
  const [partial, setPartial] = useState<string | null>(null)
  // Before asking: a video's transcript or a PDF being read (shown instead of "Reading the page…").
  const [reading, setReading] = useState<"video" | "pdf" | null>(null)
  // The question being prepared (page still being read); cleared when it's sent or stopped.
  const askToken = useRef<object | null>(null)
  const sendRef = useRef<(base: Turn[], content: string, opts: { label?: string; action?: string; mode?: "google"; resent?: boolean; via?: AskVia }, full: PageRead, selection: string | null, history?: ChatDigest[]) => void>(() => undefined)
  // The chat shown is "Ask your chats" (Pro): questions about all the other chats, not the page.
  const [historyMode, setHistoryMode] = useState(false)
  const historyRef = useRef(false)
  const setKind = (kind: Thread["kind"]) => {
    historyRef.current = kind === "history"
    setHistoryMode(kind === "history")
  }
  // "First time here" hints still to show (null until read from storage).
  const [hints, setHints] = useState<HintKey[] | null>(null)
  // 2.7, invite a friend: a friend became active since the inviter last saw (the status counts them once the install
  // has a code); the reward card shows once for each.
  const [inviteNew, setInviteNew] = useState(false)
  const invitedActive = status?.invite?.active ?? 0
  useEffect(() => {
    if (invitedActive < 1) return
    void seenActive().then((seen) => setInviteNew(invitedActive > seen))
  }, [invitedActive])
  const hintsRef = useRef<HintKey[] | null>(null)
  hintsRef.current = hints
  // The first run's marks, read again (2.7 (110), the owner: the hint about dragging the panel and ✦ came a second
  // time after «Got it»). Each page read them once, when it loaded. Seen in the simulator's Safari on the build before
  // this: the hint put away on one page showed again on a page loaded before that (one Safari had kept for Forward),
  // and after «Start as a new user» the page the app opens had read the old marks an instant before they were reset,
  // so it showed no first run at all.
  const tourSeenRef = useRef(true)
  const marksStamp = useRef<number | null>(null)
  const readMarks = useCallback(() => {
    void firstRunMarks().then((read) => {
      const next = marksAfterRead({ tourSeen: tourSeenRef.current, hints: hintsRef.current, stamp: marksStamp.current }, read)
      marksStamp.current = read.stamp
      setHints(next.hints)
      if (hintsRef.current !== null) setTourSeen(next.tourSeen)
    })
  }, [])
  useEffect(() => {
    readMarks()
    // Put away in another tab, or the first run started over (a test build's «Start as a new user»): this tab knows
    // at once.
    const stop = onFirstRunChanged((change) => {
      if (change.hints) setHints(change.hints)
      if (change.tourSeen !== undefined) setTourSeen(change.tourSeen)
    })
    // A page Safari kept (Back, Forward) hears nothing while it's kept, and a tab left behind may miss a change: read
    // again when the page is shown.
    const shown = () => document.visibilityState === "visible" && readMarks()
    window.addEventListener("pageshow", shown)
    document.addEventListener("visibilitychange", shown)
    return () => {
      stop()
      window.removeEventListener("pageshow", shown)
      document.removeEventListener("visibilitychange", shown)
    }
  }, [])
  // And at each opening of the panel: that's where the hints and the tour show.
  useEffect(() => {
    if (open) readMarks()
  }, [open])
  const hintDue = (key: HintKey) => hints !== null && !hints.includes(key) && !touring && tourSeen
  const doneHint = (key: HintKey | HintKey[]) => {
    const add = Array.isArray(key) ? key : [key]
    const known = hintsRef.current ?? []
    setHints((seen) => hintsWith(seen ?? [], add) ?? seen ?? [])
    void markHintSeen(add, known)
  }
  const doneHintRef = useRef(doneHint)
  doneHintRef.current = doneHint
  // «New in 2.7» as one line on the compact chat (2.7 after 107): shown in one opening of the panel, then it's seen.
  const newLineShown = useRef(false)
  useEffect(() => {
    if (open || !newLineShown.current) return
    newLineShown.current = false
    doneHint(["new27", "side"])
  }, [open])
  // What a Pro feature would do, for someone without Pro (from the ✦ search or "Ask your chats").
  const [upsell, setUpsell] = useState<"find" | "history" | null>(null)
  // Find similar (2.6): its card (the condition, or Ultra for someone without it), and the answer as it comes.
  const [similarCard, setSimilarCard] = useState<"pick" | "upsell" | { limit: Usage | null; light?: boolean; answers?: number } | null>(null)
  // Build 91: the chat's memory is Pro's — the plans message in the chat, from the switch ("switch") or once a free
  // chat is longer than the messages a free answer remembers ("long").
  const [memoryOffer, setMemoryOffer] = useState<"switch" | "long" | null>(null)
  // The plan as last known (the status, else the plan the panel saw last): what a question's memory is.
  const planKnownRef = useRef<Plan>("free")
  // The plan the app's side last gave (the background keeps it): shown until this page's status comes, so a subscriber
  // never sees Free first (build 92: Free for a moment on every page, for seconds when the app was slow to answer).
  const [keptPlan, setKeptPlan] = useState<Plan | null>(null)
  useEffect(() => void keptPlanNow().then(setKeptPlan), [])
  // 2.8 (the director): the server's agent switch as last heard (src/shared/agentSwitch.ts). Off: nothing offers the
  // agent. Not known yet: as before for Pro and Ultra; without Pro its offers lead only to the plans, which name the
  // agent only once it's known to be on, so they wait.
  const agentSwitch = useAgentSwitch(status)
  const agentSells = agentSold(agentSwitch)
  const agentHere = agentOffered(agentSwitch) && (agentSells || hasPro(status?.plan ?? keptPlan ?? "free"))
  const agentHereRef = useRef(agentHere)
  agentHereRef.current = agentHere
  // (Switched off while the field was in Do: back to asking.)
  useEffect(() => {
    if (agentSwitch === "off") setAgentMode(false)
  }, [agentSwitch])
  // The card opened from a selection: what was selected, the thing to find alternatives to (the page is context).
  const [similarSubject, setSimilarSubject] = useState<string | null>(null)
  const [similarRun, setSimilarRun] = useState<{ items: SimilarItem[]; step: SimilarStep; pages?: number } | null>(null)
  // 2.6: the plans sheet, open on this plan (Ultra from Listen).
  const [plansOpen, setPlansOpen] = useState<PaidPlan | null>(null)
  // 2.8 (В7.4): the Ultra feature the sheet opens on (a taste used up) and its line on top.
  const [plansFeature, setPlansFeature] = useState<{ feature: PlansFeature; lead?: string } | null>(null)
  const [draft, setDraft] = useState("")
  // The send button writes a note to the chat instead of asking (switched by swiping or scrolling on it).
  const [noteMode, setNoteMode] = useState(false)
  // «Снимок страницы в заметке» (2.7): the switch over the note field (remembered), a picture being taken, one open.
  const [shotPref, setShotPrefState] = useState<ShotPref>(DEFAULT_SHOT_PREF)
  const shotPrefRef = useRef(shotPref)
  shotPrefRef.current = shotPref
  const [shotBusy, setShotBusy] = useState<string | null>(null)
  const [shotOpen, setShotOpen] = useState<number | null>(null)
  const proRef = useRef(false)
  useEffect(() => {
    try {
      chrome.storage.local.get(SHOT_PREF_KEY, (r) => {
        const v = r?.[SHOT_PREF_KEY] as Partial<ShotPref> | undefined
        if (v) setShotPrefState({ on: v.on === true, kind: v.kind === "full" ? "full" : "visible" })
      })
    } catch {
      // storage unavailable: the switch starts off
    }
  }, [])
  const setShotPref = (next: ShotPref) => {
    const was = shotPrefRef.current
    setShotPrefState(next)
    try {
      void chrome.storage.local.set({ [SHOT_PREF_KEY]: next })
    } catch {
      // kept for this page only
    }
    if (next.on !== was.on) void sendBackground({ type: "useEvent", f: "shot", a: next.on ? "on" : "off" })
    else if (next.kind !== was.kind) void sendBackground({ type: "useEvent", f: "shot", a: next.kind })
  }
  const [noteHint, setNoteHint] = useState(false)
  const [error, setError] = useState<ChatError | null>(null)
  // The tab's link to the extension is gone (no answer at all after coming back from another app, 123): said in the
  // chat with «Повторить» and «Обновить страницу»; questions and tasks get that error at once instead of a silent wait.
  const [linkLost, setLinkLostState] = useState(false)
  const linkLostRef = useRef(false)
  const setLinkLost = (v: boolean) => {
    linkLostRef.current = v
    setLinkLostState(v)
  }
  // The Pro offer, shown once more to an install that ran out of free answers before.
  const [offerCard, setOfferCard] = useState(false)
  const [findConsent, setFindConsent] = useState<{ resolve: (agreed: boolean) => void } | null>(null)
  const [pending, setPending] = useState<{ text: string; label?: string; action?: string; mode?: "google"; via?: AskVia; similar?: string; similarSel?: string; similarAsk?: SimilarAsk } | null>(null)
  const [selection, setSelection] = useState<SelectionInfo | null>(null)
  // For closing the panel: whether it was about a selection, and whether it was open before (92: the buttons come back).
  const keptSelectionRef = useRef<SelectionInfo | null>(null)
  keptSelectionRef.current = selection
  const wasOpenRef = useRef(false)
  const [pageReadable, setPageReadable] = useState(true)
  const [wide, setWide] = useState(() => window.innerWidth >= 700)
  const [keyboard, setKeyboard] = useState(0)
  const [bubble, setBubble] = useState<SelectionInfo | null>(null)
  // The selection buttons' own question field, "Saved to the chat" after Note, and the first-time hint.
  const [selDraft, setSelDraft] = useState("")
  const [noteSaved, setNoteSaved] = useState(false)
  const [selHint, setSelHint] = useState(false)
  // The selection buttons' field has the focus: its quick chips step aside (2.6).
  const [selFocus, setSelFocus] = useState(false)
  // The buttons stay while their field is being typed in or a note is being saved, though the page
  // selection is gone (focusing the field clears it) or the page scrolls (iPhone, for the keyboard).
  const selTyping = useRef(false)
  const noteHold = useRef(false)
  // Note by the selection is pressed (107: the button showed nothing until "Saved" came).
  const [notePressed, setNotePressed] = useState(false)
  // The note just made by the selection, and the snapshot offered for it in the "Saved to the chat" line (107): the
  // offer, the choice of what to take, taking it, how it went ("pro": the whole page is Pro's).
  const savedNote = useRef<{ id: string; key: string } | null>(null)
  const [savedShot, setSavedShot] = useState<"offer" | "pick" | "pro" | "busy" | "added" | "failed" | null>(null)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const bubbleHeld = () => selTyping.current || noteHold.current
  const [googleMode, setGoogleMode] = useState(false)
  // The agent (2.7.1): «Сделать» in the composer, this tab's task (pushed by the background), a deferred task the
  // notification brought (#cf-task), «Позже», the help text, and the offer of Pro to Free.
  const [agentMode, setAgentMode] = useState(false)
  // Do mode as the field shows it (the send button's own state, 2.7.1).
  const doMode = agentMode && !noteMode && !historyMode
  const [agentTask, setAgentTask] = useState<PanelAgent | null>(null)
  // This tab's earlier tasks, kept in the chat folded to a line each (2.7.1).
  const [agentPast, setAgentPast] = useState<PanelAgent[]>([])
  // A task in another tab that finished or needs the person: a ring on the circle; a tap shows its card here (2.7.1).
  const [agentNotice, setAgentNotice] = useState<AgentNotice | null>(null)
  const agentNoticeRef = useRef<AgentNotice | null>(null)
  agentNoticeRef.current = agentNotice
  const [noticeOpen, setNoticeOpen] = useState(false)
  // The bubble by the circle (2.7.1): the step it was closed for («×»; a tap on the circle brings a question back), the
  // finished task whose end was seen, and a page field the person types in (the bubble steps aside for the keyboard).
  const [bubbleGone, setBubbleGone] = useState("")
  const bubbleGoneRef = useRef("")
  bubbleGoneRef.current = bubbleGone
  const [endSeen, setEndSeen] = useState<string | null>(null)
  const [pageTyping, setPageTyping] = useState(false)
  const agentBubbleRef = useRef<BubbleData | null>(null)
  const [agentDeferred, setAgentDeferred] = useState<{ id: string; request: string; lang: string } | null>(null)
  const [agentAutoHere, setAgentAutoHere] = useState(false)
  const [agentLater, setAgentLater] = useState<{ note: string | null; hasWatch: boolean; watch?: string; ask?: { at?: number; watch?: boolean }; past?: boolean; canAlso?: boolean; also?: boolean; request?: string; plan?: TaskPlan } | null>(null)
  const [agentHelp, setAgentHelp] = useState(false)
  const [agentUpsell, setAgentUpsell] = useState(false)
  // A start that didn't go (no answer from the background, or an error): said on a card, never silent.
  const [agentStartError, setAgentStartError] = useState<string | null>(null)
  const [streamMode, setStreamMode] = useState<"google" | null>(null)
  const [copied, setCopied] = useState<number | null>(null)
  // The round button out of the selection buttons' way while they show (fabDodge.ts): its center, in px; null at home.
  const fabRef = useRef<HTMLButtonElement>(null)
  const fabHome = useRef<DOMRect | null>(null)
  const [fabDodge, setFabDodge] = useState<number | null>(null)
  const fabDodgeRef = useRef<number | null>(null)
  fabDodgeRef.current = fabDodge
  // The tour of the panel: shown once, on the first open; Settings can show it again.
  const [tourSeen, setTourSeen] = useState(true)
  tourSeenRef.current = tourSeen
  const [touring, setTouring] = useState(false)
  const touringRef = useRef(false)
  touringRef.current = touring
  // The guided first request (2.6, Guide.tsx): its step, or null; how it was started; the selection part begun.
  const [guide, setGuide] = useState<GuideStep | null>(null)
  const guideRef = useRef<GuideStep | null>(null)
  guideRef.current = guide
  const guideVia = useRef<"first" | "menu" | "plan" | "plan_menu" | "plan_later">("first")
  // A plan's tour (2.6): its steps in order and the plans it covers (marked shown when it ends); null for the first one.
  // Its plan and whether it's Ultra's with Pro's steps: what «Later» keeps (2.8 (116)).
  const planTour = useRef<{ steps: GuideStep[]; plans: string[]; tier: "pro" | "ultra"; full: boolean } | null>(null)
  // A plan's tour put away with «Later» (2.8 (116), the owner: skip it now, come back later): the "…" menu goes on
  // from its step. Read when the panel starts and when the menu opens (another tab may have put one away or ended it).
  const [tourLater, setTourLater] = useState<PlanTourLater | null>(null)
  useEffect(() => {
    void planTourLater().then(setTourLater).catch(() => undefined)
  }, [])
  // «Later» tapped: a line for a few seconds on where the tour is now.
  const [laterNote, setLaterNote] = useState(false)
  useEffect(() => {
    if (!laterNote) return
    const timer = setTimeout(() => setLaterNote(false), 5_000)
    return () => clearTimeout(timer)
  }, [laterNote])
  // Set where the guide's logic is (after what it reads); used by the panel's earlier hooks.
  const firstGuideRef = useRef<() => boolean>(() => false)
  const startGuideRef = useRef<(via: "first" | "menu") => void>(() => undefined)
  const endGuideRef = useRef<(a: "done" | "skip" | "exit" | "later", what?: string) => void>(() => undefined)
  const guideToRef = useRef<(step: GuideStep) => void>(() => undefined)
  const panelRef = useRef<HTMLElement>(null)

  // The page the panel is on now (normalized URL), followed while open for single-page apps.
  const [pageUrl, setPageUrl] = useState(() => source.key())
  const pageUrlRef = useRef(pageUrl)
  const [chatCopied, setChatCopied] = useState(false)
  // Choosing messages to share: the indexes picked, or null when not choosing.
  const [picked, setPicked] = useState<Set<number> | null>(null)
  const portRef = useRef<chrome.runtime.Port | null>(null)
  const partialRef = useRef("")
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const loadedRef = useRef(false)
  // The messages of the chat shown as last stored (2.6 (98)): while the shown ones are others, a change here isn't stored yet.
  const savedRef = useRef<{ id: string; m: Entry[] } | null>(null)
  const openedAt = useRef(0)
  // The hint coordinator (2.8, В3.1, coach/): every prompt asks it; one shows at a time. The ref for callbacks.
  const coach = useCoach({ consent: consent === "ok", paid: (status?.plan ?? keptPlan ?? "free") !== "free" })
  const coachRef = useRef<Coach | null>(null)
  coachRef.current = coach
  // 2.8.1: the platform said before the first event (the background's events carry it; it learned it only from the
  // first status, after the first fab.shown).
  useEffect(() => {
    if (!popup) void sendBackground({ type: "platform", platform })
  }, [])
  // 2.8 (В6.2): this install's arm of the first-open test, by its id (src/shared/variant.ts): the guided first request,
  // or ready questions. Null until the id is read.
  const [armById, setArm] = useState<FirstArm | null>(null)
  // An install updated from 2.7 is in no arm: its first run stays 2.7's (the guide), and nothing is labelled.
  const arm: FirstArm | null = armById === null || !coach.ready ? null : coach.armed ? armById : "guide"
  const armRef = useRef(arm)
  armRef.current = arm
  useEffect(() => {
    // Stored, else the background's own (it makes it if it has to): the arm is always the one the events report (R10).
    const fromBackground = () => void sendBackground<string>({ type: "installId" }).then((id) => setArm(typeof id === "string" ? firstArm(id) ?? "guide" : "guide"))
    void chrome.storage.local.get(STORAGE.installId).then((got) => {
      const id = got[STORAGE.installId]
      if (typeof id === "string") setArm(firstArm(id) ?? "guide")
      else fromBackground()
    }).catch(fromBackground)
  }, [])
  // The chat being loaded as the panel opens: a question typed by the selection waits for it.
  const loadingRef = useRef<Promise<void>>(Promise.resolve())
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  // Organizing (2.5): the bar after a move ("Moved to … · Undo · Open", kind "move"), and after a delete; how long
  // each stays is in undoClock.ts.
  // 2.7 (109): «…» ▸ Move to another chat; the menu opened by a right-click gets it through this (set further down).
  const moveForRef = useRef<(idx: number) => (() => void) | undefined>(() => undefined)
  const [undoBar, setUndoBar] = useState<{ text: string; actions: Array<{ label: string; run: () => void }>; kind?: BarKind } | null>(null)
  // 2.5: highlights, swipes, pinned messages, reminders (src/content/ux); a deleted message's Undo is on the same bar.
  const ux = useMessageUx({
    messages,
    setMessages,
    chatId: () => threadRef.current,
    chatTitle: () => threadList.find((x) => x.id === threadRef.current)?.title ?? threadTitle(messages),
    list: listRef,
    touch,
    open,
    send: sendBackground,
    showUndo: (text, undo) => setUndoBar({ text, actions: [{ label: t("orgUndo"), run: () => { setUndoBar(null); undo() } }] }),
    moveFor: (idx) => moveForRef.current(idx)
  })
  // The bell by a selection: "Remind me to come back" (a note with the quote and the page, and a reminder that
  // opens the page).
  // "Remind me about this page" (the header's "…", or watching offering a reminder instead, later.ts): what was
  // selected then.
  const [later, setLater] = useState<{ selection: SelectionInfo | null; range: Range | null } | null>(null)
  const [laterFlash, setLaterFlash] = useState(0)
  // "Reminders" and "Watching" (the header's "…"; "All reminders" in the window; 2.5 (77): two lists, never one):
  // which one is open, the rows (null while loading), and how many of each for the "…".
  const [listOpen, setListOpen] = useState<LaterItem["kind"] | null>(null)
  const [laterList, setLaterList] = useState<LaterItem[] | null>(null)
  const [laterCount, setLaterCount] = useState({ remind: 0, watch: 0 })
  useEffect(() => {
    setLaterOpener((from) => setLater({
      selection: from?.selection ? { text: from.selection, words: from.selection.split(/\s+/).filter(Boolean).length, rect: null, at: Date.now() } : null,
      range: from?.range ?? null
    }))
    return () => setLaterOpener(null)
  }, [])
  // The header's "…" (where Settings was): "Remind me about this page…", the two lists and Settings (2.5).
  const [pageMenu, setPageMenu] = useState(false)
  // "…" → Tips: the app's Tips in a sheet (2.5 (78)).
  const [tipsOpen, setTipsOpen] = useState(false)
  // 2.7: a hint's way on to the Tips sheet, so hints and Tips point to each other (none in a build without Tips).
  const allTips = tipsLabel() ? { label: t("hintAllTips"), run: () => setTipsOpen(true) } : undefined
  // Where Settings' back arrow goes: the chats list when it was opened from the list's "…" (build 94).
  const settingsBack = useRef<"chat" | "threads">("chat")
  // 2.7.1: Settings opened at one setting (its section unfolds, Settings.tsx), from a link elsewhere in the panel.
  const [settingsAt, setSettingsAt] = useState<SettingsAt | null>(null)
  const openSettingsAt = (at: SettingsAt | null) => {
    setSettingsAt(at)
    setView("settings")
  }
  const [remindSaved, setRemindSaved] = useState<number | null>(null)

  // The source learnt something new (the PDF popup: the document's title once it's read).
  const [, setSourceSeen] = useState(0)
  useEffect(() => {
    const onSource = () => setSourceSeen((n) => n + 1)
    window.addEventListener("cf-source", onSource)
    return () => window.removeEventListener("cf-source", onSource)
  }, [])

  const streaming = partial !== null
  const layout = popup ? "popup" : wide ? "side" : "sheet"
  // 2.7 (after 107, the owner's decisions on the quiet panel): compact or roomy (quiet/density.ts), and the page's chips
  // in the ranker's order (quiet/chips.ts). Both are read as the panel opens (show) and kept until it opens again:
  // nothing in the chat moves by itself while it's looked at; a signal that comes later counts next time.
  const layoutRef = useRef<"side" | "sheet" | "popup">(layout)
  layoutRef.current = layout
  const [density, setDensity] = useState<Density>(() => densityNow(layout))
  const compact = density === "compact"
  const chipsNow = (): ChipId[] => rankChips(readSignals(source.kind()), {
    write: !popup && writingOn(),
    translatePage: !popup,
    watch: !popup && TARGET === "safari" && listsKind("watch") && Boolean(pageWatcher()),
    similar: true
  })
  const chipsNowRef = useRef(chipsNow)
  chipsNowRef.current = chipsNow
  const [chipOrder, setChipOrder] = useState<ChipId[]>(chipsNow)
  const [selInField, setSelInField] = useState(false)
  useEffect(() => {
    loadKeyboard()
    return watchWriting()
  }, [])
  // «+» by the field. `spentAsk` (110): opened from the number by the field, with what the answers went on shown.
  const [plusOpen, setPlusOpen] = useState(false)
  const [spentAsk, setSpentAsk] = useState(false)
  useEffect(() => {
    if (!plusOpen) setSpentAsk(false)
  }, [plusOpen])
  const densityRef = useRef(density)
  densityRef.current = density

  // ------------------------------------------------------------ settings
  useEffect(() => {
    void loadSettings().then(setSettings)
    void loadConsent().then(setConsent)
    void hasSeenTour().then(setTourSeen)
    // Given in another tab: this one knows at once (2.5 (78): its template editor asked again).
    const stopConsent = onConsentChanged(setConsent)
    const stopSettings = onSettingsChanged(setSettings)
    return () => {
      stopConsent()
      stopSettings()
    }
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch }
    setSettings(next)
    void saveSettings(next)
  }, [])

  // The first run that started by itself (not the tour asked for again from the menu or Settings): whoever goes
  // through it is new here, and «New in 2.7» isn't for them. A new install was to have it marked seen by the
  // background at install (markNewSeen), but (2.7 (110), a new install in the simulator's Safari, the extension
  // switched on in Settings as the app's guide leads) that never ran: after the tour a new person got «New in
  // ContextFlow 2.7», and the hint about dragging ✦ to the other edge went with it unseen.
  const firstRunRef = useRef(false)
  const firstRunOver = () => {
    if (!firstRunRef.current) return
    firstRunRef.current = false
    doneHintRef.current("new27")
  }
  const endTour = useCallback(() => {
    setTouring(false)
    setTourSeen(true)
    void markTourSeen()
    firstRunOver()
  }, [])

  // ------------------------------------------------------------ status
  const refreshStatus = useCallback(async (refresh = false) => {
    // Fresh every time: answers on the user's other devices count against the same Pro allowance.
    const next = await sendBackground<StatusInfo>({ type: "status", refresh, fresh: true, platform })
    if (next) {
      setStatus(next)
      setUsage(next.usage)
    }
    return next
  }, [platform])

  /** 110: the usage read fresh for what the answers went on (the count's details, in «+» and Settings); null offline. */
  const loadSpent = useCallback(async (): Promise<Usage | null> => {
    const next = await sendBackground<StatusInfo>({ type: "status", refresh: true, fresh: true, platform })
    if (!next || next.offline) return null
    setStatus(next)
    setUsage(next.usage)
    return next.usage
  }, [platform])

  // ------------------------------------------------------------ open/close
  // `captured`: the selection our selection button saw (on iPhone the tap itself clears it).
  // Opened with the circle or Safari's toolbar button (2.6 (98)): the panel opens on this page's latest chat
  // (chatForPage), not on a selection's Ask AI, a link or a notification, which bring their own chat.
  const pageChatRef = useRef(false)
  // 2.8 (events-2.8 §2, rungs 8 and 9): how the panel was opened, and what this opening came to (sent as it closes).
  const openViaRef = useRef<"toolbar" | "fab" | "bubble" | "hint">("toolbar")
  // `seen`: ms on screen before `since` (when it was last put on screen; null while the page is out of view); `closed`:
  // its close was sent elsewhere (another page, or this one after it went unseen too long): nothing more is said for it.
  type Opening = { at: number; did: PanelDid; id: string; sendOpen: (() => void) | null; seen: number; since: number | null; lastSeen: number; closed: boolean }
  const openingRef = useRef<Opening | null>(null)
  const screenNowRef = useRef<() => PanelScreen>(() => "empty")
  // A new opening of the panel on screen: `via` how it came ("back": the person came back to a panel left open on a
  // page put away for more than half an hour, whose opening had ended at its last sight — the director's review of #268).
  const startOpeningRef = useRef((via: "toolbar" | "fab" | "bubble" | "hint" | "back", first: boolean) => {
    const now = Date.now()
    const opening: Opening = { at: now, did: "none", id: crypto.randomUUID(), sendOpen: null, seen: 0, since: now, lastSeen: now, closed: false }
    // What the first screen showed, once the panel has settled on it (the guide starts 450 ms after the panel is in
    // view; on a device that was over 0.7 s after the tap); a panel closed sooner sends its open as it closes.
    opening.sendOpen = () => {
      opening.sendOpen = null
      void sendBackground({ type: "useEvent", f: "panel", a: "open", via, lay: layoutRef.current, page: pageKindNow(), screen: screenNowRef.current(), ...(first ? { first: 1 } : {}) })
    }
    openingRef.current = opening
    keepRef.current()
    setTimeout(() => opening.sendOpen?.(), 1500)
  })
  const show = useCallback((captured?: SelectionInfo, how?: { pageChat?: true }, by?: "fab") => {
    openedAt.current = Date.now()
    // One opening per time the panel is on screen (R11): show() while it's open already (Ask AI by a selection, a
    // link) is the same opening.
    if (!openingRef.current) {
      // The circle's tap (fab.tap), and how the panel came (panel.open via).
      if (by === "fab") {
        openViaRef.current = "fab"
        void sendBackground({ type: "useEvent", f: "fab", a: "tap" })
      }
      const via = captured ? "bubble" : openViaRef.current
      openViaRef.current = "toolbar"
      const first = (coachRef.current?.panelOpens ?? 1) === 0 && coachRef.current?.armed === true
      coachRef.current?.panelOpened()
      coachRef.current?.done("fab_pulse")
      startOpeningRef.current(via, first)
    }
    pageChatRef.current = Boolean(how?.pageChat && !captured)
    if (captured) {
      rememberSelection(captured)
      // On iPhone and iPad the system edit menu stays up while text is selected, over our panel.
      if (touch) document.getSelection()?.removeAllRanges()
    }
    const sel = captured ?? recentSelection()
    setSelection(sel)
    // Settled before the panel paints (2.7, the quiet panel): its density and the chips' order for this opening.
    setDensity(densityNow(layoutRef.current))
    // 110: someone whose first run is still to come, or is at its «Tap Summarize», gets that chip first (chips.ts).
    const order = chipsNowRef.current()
    setChipOrder(!tourSeenRef.current || guideRef.current === "summarize" ? chipFirst(order, "summarize") : order)
    setSelInField(Boolean(sel) && selectionInField(selectionRange()))
    setPlusOpen(false)
    setBubble(null)
    setView("chat")
    // The guide's selection steps: Ask AI (or another button by the selection) brings it back into the panel; the
    // ✦ without a selection, back to the card that sends the person to the page.
    if (guideRef.current && ON_PAGE.includes(guideRef.current)) guideToRef.current(captured ? "askSel" : "select")
    setOpen(true)
    requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)))
  }, [touch])

  const hide = useCallback(() => {
    const opening = openingRef.current
    openingRef.current = null
    if (opening) {
      opening.sendOpen?.()
      // F2: sent once — not when another page closed it already (it was away too long, or the page was restored).
      if (!opening.closed) {
        const rec = openingNow(opening)
        void endOpening(opening.id, rec, PAGE_TOKEN).then((mine) => {
          if (mine) void sendBackground({ type: "useEvent", f: "panel", a: "close", open_s: openSeconds(rec), did: rec.did })
        }).catch(() => undefined)
      }
    }
    if (popup) {
      window.close()
      return
    }
    setVisible(false)
    setTimeout(() => setOpen(false), 220)
  }, [popup])

  // What an opening of the panel came to (panel.close did): any tap in it, Settings, the guide taken a step on; left
  // with the page, it's said then.
  const guideWas = useRef<GuideStep | null>(null)
  useEffect(() => {
    const o = openingRef.current
    if (o && guide !== null && guideWas.current !== null && guide !== guideWas.current && (o.did === "none" || o.did === "other")) o.did = "tour"
    guideWas.current = guide
  }, [guide])
  useEffect(() => {
    const o = openingRef.current
    if (o && view === "settings" && (o.did === "none" || o.did === "other")) o.did = "settings"
  }, [view])
  // Any tap in the panel: the opening did something (its root is there once the panel has rendered).
  useEffect(() => {
    const root = panelRoot()
    if (!root) return
    const tapped = () => {
      if (openingRef.current?.did === "none") openingRef.current.did = "other"
    }
    root.addEventListener("click", tapped, true)
    return () => root.removeEventListener("click", tapped, true)
  }, [open])
  // The page goes away, or Safari is put away, with the panel open: a message from a page going away often never
  // arrives, so the opening is kept (with when it was last seen and for how long) and its close is sent from a later
  // page (openings.ts: one close per opening, only the time on screen).
  const keep = (gone = false) => {
    const o = openingRef.current
    if (!o) return
    // Its opening ended (or was closed by another page) while the page was away, and the panel is on screen again:
    // what the person does from here is a new opening (the director's review of #268: it went untracked).
    const again = () => {
      if (openingRef.current === o && document.visibilityState === "visible" && !gone) startOpeningRef.current("back", false)
    }
    if (o.closed) return again()
    o.sendOpen?.()
    const rec = openingNow(o, gone)
    void keepOpening(o.id, rec, PAGE_TOKEN).then((kept) => {
      if (kept.state === "kept") return
      o.closed = true
      // Not seen for half an hour: this page ends it at its last sight.
      if (kept.state === "ended") void sendBackground({ type: "useEvent", f: "panel", a: "close", open_s: openSeconds(kept.record), did: kept.record.did, cut: 1 })
      again()
    }).catch(() => undefined)
  }
  const keepRef = useRef(keep)
  keepRef.current = keep
  useEffect(() => {
    // Out of view: the time on screen stops; back: it runs again, and the opening is checked (closed elsewhere?).
    const away = () => {
      const o = openingRef.current
      if (o && o.since !== null) {
        const now = Date.now()
        o.seen += now - o.since
        o.since = null
        o.lastSeen = now
      }
    }
    const back = () => {
      const o = openingRef.current
      if (o && o.since === null) o.since = Date.now()
      keepRef.current()
    }
    const visibility = () => {
      if (document.visibilityState === "hidden") {
        away()
        keepRef.current()
      } else back()
    }
    // A page kept for Back/Forward may come back with the panel open: not gone.
    const leave = (e: PageTransitionEvent) => {
      away()
      keepRef.current(!e.persisted)
    }
    const restored = (e: PageTransitionEvent) => e.persisted && back()
    const beat = setInterval(() => document.visibilityState === "visible" && keepRef.current(), 15_000)
    window.addEventListener("pagehide", leave)
    window.addEventListener("pageshow", restored)
    document.addEventListener("visibilitychange", visibility)
    // Openings left by pages that went away (gone, or not seen for half an hour): this page closes them, once.
    const flush = () => void flushOpenings(openingRef.current?.id ?? null, PAGE_TOKEN).then((closed) => {
      for (const rec of closed) void sendBackground({ type: "useEvent", f: "panel", a: "close", open_s: openSeconds(rec), did: rec.did, cut: 1 })
    }).catch(() => undefined)
    flush()
    // …and again a minute on (a page opened right after another one left before its record was written).
    const later = setTimeout(flush, 65_000)
    return () => {
      clearInterval(beat)
      clearTimeout(later)
      window.removeEventListener("pagehide", leave)
      window.removeEventListener("pageshow", restored)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [])

  // ------------------------------------------------------------ quick insert
  // "Template" by a selection: the selected text becomes a template (the AI marks its blanks).
  const newTemplate = (sel: SelectionInfo) => {
    setBubble(null)
    if (touch) document.getSelection()?.removeAllRanges()
    bus.dispatchEvent(new CustomEvent(QI_EVENTS.newTemplate, { detail: { text: sel.text, from: "selection" } }))
  }
  // Consent given from quick insert's own card (to fill blanks or mark them).
  const agreeQuietly = useCallback(async () => {
    await giveConsent()
    setConsent("ok")
  }, [])

  useEffect(() => {
    const onToggle = () => (open ? hide() : show(undefined, { pageChat: true }))
    const onOpen = () => show(undefined, { pageChat: true })
    bus.addEventListener("toggle", onToggle)
    bus.addEventListener("open", onOpen)
    return () => {
      bus.removeEventListener("toggle", onToggle)
      bus.removeEventListener("open", onOpen)
    }
  }, [bus, open, show, hide])

  // Every time the panel opens: the running conversation (another tab may have continued it),
  // the page as it is now, and fresh status.
  useEffect(() => {
    if (!open) return
    const key = source.key()
    pageUrlRef.current = key
    setPageUrl(key)
    if (!portRef.current) {
      // Show the end of the conversation (and this page's actions under it).
      const scrollToEnd = () => requestAnimationFrame(() => {
        const list = listRef.current
        if (list) list.scrollTop = list.scrollHeight
      })
      const pageChat = pageChatRef.current
      pageChatRef.current = false
      loadingRef.current = loadThreads().then(async ({ threads, active: was }) => {
        loadedRef.current = true
        // The circle on a page already talked about: its latest chat (or the site's); else the chat as it was. Stored
        // before the sync below reads which chat is open. 2.7: in the space the panel is in, or the space the site is
        // bound to (a new chat there when it has none: the header says where it went).
        // 2.7 (match.ts): this page's chat, else one on its topic (85 %+), else one about this site alone, else a new
        // chat. Pro with organizing on: the topic by meaning, waited for 1.2 s at most (else by the title's words).
        const list = await loadSpaces()
        const on = settingsRef.current.spaces !== false
        let place = pageChat ? matchChat(threads, was, key, source.title(), list, on) : null
        if (place && place.why !== "page" && orgOnRef.current) {
          // Every space's chats (107), or the bound site's space's alone.
          const chats = matchable(threads, list, matchScope(list, key, on), on).map((t) => t.id)
          const meaning = await Promise.race([
            sendBackground<MeaningMatches | null>({ type: "matchTopic", title: source.title(), chats }),
            new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1200))
          ])
          if (meaning !== undefined) place = matchChat(threads, was, key, source.title(), list, on, meaning ?? null)
        }
        const found = place ? place.chat ?? newThreadId() : null
        const active = found && (found !== was.id || place?.bound) ? { id: found, at: Date.now() } : was
        if (active !== was) await setActiveThread(active.id, place?.space)
        if (place?.bound) spacesRef.current?.flashSite(place.space, key)
        else if (place?.from && active !== was) spacesRef.current?.followMatch(place.space, place.from)
        // Only when it picked another chat than the one open (reopened on the same chat, nothing was guessed).
        if (place && active !== was) {
          const fits = place.why !== "new" && place.chat !== null
          setMatchLine(fits ? { chat: active.id, why: place.why, at: Date.now(), length: threads[active.id]?.m.length ?? 0, ...(place.from ? { from: place.from } : {}) } : null)
          void sendBackground({ type: "useEvent", f: "match", a: fits ? "shown" : "new", ...(fits ? { why: place.why, where: place.from ? "other" : "here" } : {}), ...(place.match !== undefined ? { match: place.match } : {}) })
        }
        threadRef.current = active.id
        setKind(threads[active.id]?.kind)
        const entries = threads[active.id]?.m ?? []
        showLists(threads)
        setMessages(entries)
        // Opened from a link in this chat (2.6 (98)): at the message the link was in.
        const at = messageAt(entries, openAtRef.current)
        openAtRef.current = undefined
        if (at !== undefined) requestAnimationFrame(() => requestAnimationFrame(() => showMessageRef.current(at)))
        else scrollToEnd()
        // Its last question still being answered (asked before the panel closed), or lost meanwhile (build 91).
        resumeRef.current(entries, active.id)
        // Other devices may have continued a chat (iCloud), or the ContextFlow app asked to continue one
        // here ("Open in Safari"): show it unless something was asked here meanwhile.
        void sendBackground<{ changed: boolean; open?: string | null }>({ type: "syncThreads" }).then(async (result) => {
          if (!result?.changed || portRef.current) return
          const fresh = await loadThreads()
          const asked = result.open ? fresh.threads[result.open] : undefined
          const next = asked && !asked.deleted && asked.m.length ? { id: asked.id, m: asked.m } : shownThread(fresh.threads, fresh.active)
          showLists(fresh.threads)
          setMessages((current) => {
            if (current !== entries) return current
            if (next.id !== threadRef.current) {
              threadRef.current = next.id
              void setActiveThread(next.id)
            }
            setKind(fresh.threads[next.id]?.kind)
            setTimeout(() => resumeRef.current(next.m, next.id), 0)
            return next.m
          })
          scrollToEnd()
        })
      })
    }
    setPageReadable(source.readable())
    void refreshStatus()
    if (!touch) setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 250)
  }, [open, refreshStatus, touch, source])

  // Single-page apps: follow URL changes while open (the conversation carries on). Every 3 s while the page shows, and
  // at once on the browser's own navigation events (build 92: every 1.5 s, hidden pages too).
  useEffect(() => {
    if (!open) return
    const check = () => {
      if (document.visibilityState !== "visible") return
      const key = source.key()
      if (key !== pageUrlRef.current) {
        pageUrlRef.current = key
        setPageUrl(key)
        forgetSelection()
        setSelection(null)
        setPageReadable(source.readable())
      }
    }
    const timer = setInterval(check, 3000)
    window.addEventListener("popstate", check)
    window.addEventListener("hashchange", check)
    return () => {
      clearInterval(timer)
      window.removeEventListener("popstate", check)
      window.removeEventListener("hashchange", check)
    }
  }, [open, source])

  // While open: the chat list follows other tabs and devices, and the answer counter other devices.
  useEffect(() => {
    if (!open) return
    const off = onThreadsChanged(() => void loadThreads().then(({ threads, active }) => {
      showLists(threads)
      // An answer the background wrote into the shown chat while this panel didn't follow it (another tab asked, or
      // this one lost the thread of it): it shows (build 91).
      const shown = threads[threadRef.current]
      const here = nowRef.current.messages
      if (shown && !portRef.current && !askToken.current && extendsChat(shown.m, here)) {
        setMessages(shown.m)
        setError(null)
      } else if (shown && !portRef.current && !askToken.current && savedRef.current?.id === threadRef.current && savedRef.current.m === here) {
        // 2.6 (98): a tag (a pin, a highlight…) put on its messages elsewhere shows here too, unless something changed
        // here that isn't stored yet (it would be lost: it's stored in a moment, and the next change comes with it).
        const next = withStoredEdits(here, shown.m)
        if (next !== here) setMessages(next)
      }
      // The chat shown went to Recently Deleted in another tab or on another device: it goes from here too, as when
      // it's deleted here (not while an answer is coming in).
      if (threads[threadRef.current]?.trashed === undefined || portRef.current || askToken.current) return
      threadRef.current = active.id
      setKind(threads[active.id]?.kind)
      setMessages(threads[active.id]?.m ?? [])
      setError(null)
    }))
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !portRef.current) void refreshStatus()
    }, 30_000)
    // 2.6 (94): other devices' changes while the panel stays open, every 20 s (before, only as it opened: a chat renamed
    // on the iPhone kept its old name and the suggestion here). What changes comes through onThreadsChanged above.
    const pull = setInterval(() => {
      if (document.visibilityState === "visible" && !portRef.current) void sendBackground({ type: "syncThreads", quiet: true })
    }, 20_000)
    return () => {
      off()
      clearInterval(timer)
      clearInterval(pull)
    }
  }, [open, refreshStatus])

  // Coming back from the ContextFlow app (e.g. after subscribing) → re-check the plan.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && open) void refreshStatus(true)
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [open, refreshStatus])

  // 2.8: the install's first day starts counting the first time the panel runs (firstDay.ts).
  useEffect(() => void firstSeen(), [])

  // 2.8 (В7.2): back from the App Store's sheet after a plan chosen here: the plan read afresh, and said when it's on
  // (the limit's card goes). iPhone and iPad come back by the page's address with the app's mark, which opens the panel;
  // the Mac by Safari's window coming to the front.
  const [bought, setBought] = useState<PaidPlan | null>(null)
  useEffect(() => {
    let busy = false
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return
      const mark = takeBoughtMark()
      // Only the tab that comes back takes it (every open tab's panel reads the same record; the simulator check after
      // acceptance 1 counted «bought» three times): iPhone and iPad come back by the address with the app's mark, the Mac
      // by Safari's window in front, so the focused tab.
      if (!mark && (touch || !document.hasFocus())) return
      const buying = await readBuying()
      if (!mark && !buying) return
      busy = true
      // Claimed at once, before anything is awaited again: said and counted once.
      if (buying) await clearBuying()
      try {
        if (mark && !panelOpenRef.current) show()
        const next = await refreshStatus(true)
        const now = boughtNow(buying, next?.plan)
        if (now) {
          setBought(now)
          setError((e) => (e && (e.code === "LIMIT_REACHED" || e.code === "PRO_ONLY") ? null : e))
          void sendBackground({ type: "useEvent", f: "plans", a: "bought", plan: now, ...(buying ? { period: buying.period } : {}) })
          // In view: it comes at the chat's end, under what was there (it stayed below the fold on iPhone).
          setTimeout(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }), 120)
        }
      } finally {
        busy = false
      }
    }
    void check()
    const onEvent = () => void check()
    document.addEventListener("visibilitychange", onEvent)
    window.addEventListener("focus", onEvent)
    window.addEventListener("hashchange", onEvent)
    return () => {
      document.removeEventListener("visibilitychange", onEvent)
      window.removeEventListener("focus", onEvent)
      window.removeEventListener("hashchange", onEvent)
    }
  }, [refreshStatus, show, touch])

  // The first time the panel is open and idle: the guided first request where there's a page to summarize (2.6),
  // else the tour of what it can do.
  useEffect(() => {
    if (popup || tourSeen || touring || guideRef.current || !visible || view !== "chat" || streaming || pending || arm === null) return
    const timer = setTimeout(() => {
      firstRunRef.current = true
      // 2.8 (В6.2): the "ask" arm has ready questions instead of the guide; its first run is over as it starts.
      if (armRef.current === "ask" && firstGuideRef.current()) endTour()
      else if (firstGuideRef.current()) startGuideRef.current("first")
      else setTouring(true)
    }, 450)
    return () => clearTimeout(timer)
  }, [popup, tourSeen, touring, visible, view, streaming, pending, arm])

  // Recently Deleted emptied (everything restored or deleted, here or elsewhere): back to the list, where its row goes too.
  useEffect(() => {
    if (view === "trash" && trashList.length === 0) setView("threads")
  }, [view, trashList])

  // The panel open on a chat: its answers that came while it was closed were seen (the dots go, build 91).
  useEffect(() => {
    if (!open || !visible || !loadedRef.current) return
    const thread = threadRef.current
    const timer = setTimeout(() => void sendBackground({ type: "jobsSeen", thread }), 400)
    return () => clearTimeout(timer)
  }, [open, visible, messages])

  // Persist the chat shown; once stored, those messages are what changes made elsewhere apply to (2.6 (98)).
  useEffect(() => {
    if (!loadedRef.current) return
    const id = threadRef.current
    const kind = historyRef.current ? "history" : undefined
    const shown = messages
    const timer = setTimeout(() => void saveThread(id, shown, kind).then(() => { savedRef.current = { id, m: shown } }, () => undefined), 300)
    return () => clearTimeout(timer)
  }, [messages])

  // ------------------------------------------------------------ layout
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 700)
    window.addEventListener("resize", onResize)
    const vv = window.visualViewport
    const onViewport = () => {
      if (!vv) return
      const covered = window.innerHeight - vv.height - vv.offsetTop
      setKeyboard(covered > 80 ? covered : 0)
    }
    vv?.addEventListener("resize", onViewport)
    vv?.addEventListener("scroll", onViewport)
    return () => {
      window.removeEventListener("resize", onResize)
      vv?.removeEventListener("resize", onViewport)
      vv?.removeEventListener("scroll", onViewport)
    }
  }, [])

  const pickedRef = useRef(picked)
  pickedRef.current = picked
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (touringRef.current) {
        endTour()
        return
      }
      if (guideRef.current) {
        endGuideRef.current("skip")
        return
      }
      if (pickedRef.current) {
        setPicked(null)
        return
      }
      // Escape in a chat's name field only cancels the renaming; in the chat search, it clears the search. (The
      // focused field from our root: from the window, a closed root shows only its host.)
      const field = (panelRef.current?.getRootNode() as ShadowRoot | Document | undefined)?.activeElement as HTMLInputElement | null | undefined
      if (field?.classList?.contains("cf-thread-name") || (field?.closest?.(".cf-search") && field.value)) return
      hide()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open, hide, endTour])

  // A move taken or undone in this chat (2.6 (100)): the length it leaves, so its messages coming or going don't scroll
  // the chat to its end; the place being read stays (readingPlace.ts).
  const keepPlaceFor = useRef(-1)
  // Keep the newest text in view while streaming (not when a message only got tags: the chat stays put).
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const keep = keepPlaceFor.current === messages.length
    keepPlaceFor.current = -1
    if (keep) return
    list.scrollTop = list.scrollHeight
    // The limit's card taller than the view (a long page's, in some languages): its title in view, not its end.
    const card = error ? list.querySelector<HTMLElement>(".cf-card.limit") : null
    if (card && card.offsetHeight > list.clientHeight - 16) {
      list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top - 8
    }
  }, [messages.length, partial, error])

  // ------------------------------------------------------------ selection
  /** The page's selection as a range: in the page, or inside a site's open shadow root (LinkedIn's messages). */
  const selectedRange = (): Range | null => shadowSelection(HOST_TAG) ?? pageRange(HOST_TAG)
  // Where the pointer goes down, inside the sites' open shadow roots too: a selection there is read in that root.
  useEffect(() => trackPointer(), [])
  // The finger's presses: a selection one tap made in a field (iPadOS's word it marks) gets no buttons (tapSelect.ts).
  // A press made on purpose (a double tap, a long press) on the word one tap selected: its buttons after all.
  const purposefulRef = useRef(() => {})
  useEffect(() => trackPresses(() => purposefulRef.current()), [])
  const byTapRef = useRef(false)
  // 2.7 (108), handClear.ts: whether the page had a selection at the last look and when, and a selection the person
  // cleared with a press on the page while the panel was open (its chip stays for the question; the closing forgets it).
  const selLiveRef = useRef(false)
  const selLiveAtRef = useRef(0)
  const handClearedRef = useRef(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let scrollTimer: ReturnType<typeof setTimeout> | undefined
    // On a Mac the button follows a mouse selection of a few words; on iPhone and iPad (no
    // mouseup after a long-press) it appears once the selection stops changing, even for one word.
    const offerButton = () => {
      if (!settingsRef.current.selectionButton || open) return
      if (touch && byTapRef.current) {
        setBubble(null)
        return
      }
      const sel = readSelection()
      const vv = window.visualViewport
      const top = vv?.offsetTop ?? 0
      const onScreen = Boolean(sel?.rect && sel.rect.bottom > top && sel.rect.top < top + (vv?.height ?? window.innerHeight))
      // On a Mac a price or a status is a word or two: the bubble shows for it too, with watching's eye (Safari).
      const enough = sel && (sel.words >= (touch ? MIN_SELECTION_WORDS : 3) || (TARGET === "safari" && Boolean(watchableAt(sel.text, selectedRange()))))
      setBubble(sel && onScreen && enough ? sel : null)
    }
    const onSelectionChange = () => {
      // Remember it right away: tapping our button on iPhone clears the selection.
      const live = Boolean(trackSelection())
      const was = selLiveRef.current
      selLiveRef.current = live
      if (live) {
        // Since when it's there, not when it was last reported: the press that clears it then counts whether or not a
        // browser reports the same selection once more between the finger going down and the tap clearing it.
        if (!was) selLiveAtRef.current = performance.now()
        handClearedRef.current = false
      } else if (was && clearedByHand(lastPointerDown(HOST_TAG), selLiveAtRef.current, performance.now())) {
        // The person cleared it with a press on the page: it isn't the panel's any more (108, the owner: it came back
        // at every opening and closing). Nothing of ours took it, so it isn't remembered or put back.
        if (open) handClearedRef.current = true
        else {
          forgetSelection()
          setSelection(null)
        }
      }
      // Its moment decides: right after one short tap in a field it's the tap's (iPadOS), later it's made on purpose.
      byTapRef.current = touch && selectionByOneTap()
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (bubbleHeld()) return
        const sel = readSelection()
        if (open && sel && sel.words >= MIN_SELECTION_WORDS) setSelection(sel)
        if (!sel) setBubble(null)
        else if (touch) offerButton()
      }, touch ? 350 : 250)
    }
    purposefulRef.current = () => {
      if (!touch || !byTapRef.current) return
      byTapRef.current = false
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!bubbleHeld() && readSelection()) offerButton()
      }, 350)
    }
    const onMouseUp = (e: MouseEvent) => {
      if (touch) return
      if ((e.target as Element | null)?.closest?.("contextflow-root")) return
      setTimeout(offerButton, 10)
    }
    const onScroll = (e: Event) => {
      if (bubbleHeld()) return
      // A box of the page scrolled (2.6: Gemini's report on an iPhone is a full-screen fixed layer with its own
      // scroller, and the window never scrolls under it): only the one the selection is in moves the buttons.
      const box = e.target
      if (box instanceof Element) {
        const anchor = document.getSelection()?.anchorNode
        if (!anchor || !box.contains(anchor)) return
      }
      setBubble(null)
      clearTimeout(scrollTimer)
      if (touch) scrollTimer = setTimeout(offerButton, 400)
    }
    document.addEventListener("selectionchange", onSelectionChange)
    document.addEventListener("mouseup", onMouseUp)
    // Capturing: a box's scroll doesn't bubble to the window. Our own lists scroll in our root, out of sight here.
    document.addEventListener("scroll", onScroll, { passive: true, capture: true })
    // 2.6 (92), the owner: a selection still on the page when the panel closes gets its buttons back (once the panel
    // has slid away), without selecting it again.
    // The panel's field takes the page's selection away (iPhone, and a click into it on a Mac): the one the panel was
    // about goes back on the page first, unless its chip was cleared.
    const closing = wasOpenRef.current && !open
    wasOpenRef.current = open
    // Cleared by the person on the page while the panel was open: the page stays as they left it.
    if (closing && handClearedRef.current) {
      handClearedRef.current = false
      forgetSelection()
      setSelection(null)
    }
    const back = open
      ? undefined
      : setTimeout(() => {
          if (closing && keptSelectionRef.current) restoreSelection()
          offerButton()
        }, 320)
    return () => {
      clearTimeout(back)
      clearTimeout(timer)
      clearTimeout(scrollTimer)
      document.removeEventListener("selectionchange", onSelectionChange)
      document.removeEventListener("mouseup", onMouseUp)
      document.removeEventListener("scroll", onScroll, true)
    }
  }, [open, touch])

  // ------------------------------------------------------------ chat
  // `entry`: the answer as the background wrote it into the chat (build 91: the same message, its id too).
  const finish = useCallback((history: Turn[], text: string, err: ChatError | null, grounding?: Grounding, entry?: Turn) => {
    portRef.current = null
    askToken.current = null
    partialRef.current = ""
    setPartial(null)
    setStreamMode(null)
    if (entry || text) {
      const shown = withoutItemMarker(text)
      // 2.8 (В6.1): the follow-up questions come off the text and stay on the answer.
      const split = splitNext(shown.text)
      const answer: Turn = grounding ? { role: "assistant", content: split.text, grounding } : { role: "assistant", content: split.text }
      const next: Turn[] = [...history, entry ?? stamped({ ...answer, ...(shown.marked ? { addable: true as const } : {}), ...(split.next.length ? { next: split.next } : {}), ...(split.web ? { web: true as const } : {}) })]
      setMessages(next)
      const skipped = skippedFor(next, next.length - 1)
      if (skipped) void sendBackground({ type: "mediaNotice", action: "shown", media: skipped })
      // Right away, not on the debounced save: the user may go to another page as soon as the answer is in.
      void saveThread(threadRef.current, next, historyRef.current ? "history" : undefined)
      memoryNudgeRef.current(next)
      // The ladder (2.8): an answer, and whether its question was the person's own words (not a chip's).
      if (!err) {
        const asked = history[history.length - 1]
        coachRef.current?.answered(asked?.role === "user" && !asked.label && asked.similarAsk === undefined)
      }
    }
    if (err?.code === "LIMIT_REACHED") coachRef.current?.limited()
    if (err) setError(err)
  }, [])

  // A free chat longer than a free answer remembers: the memory message, once per chat (build 91).
  const memoryNudgeRef = useRef((_entries: Turn[]) => {})
  memoryNudgeRef.current = (entries: Turn[]) => {
    const planNow = statusRef.current?.plan ?? planKnownRef.current
    if (historyRef.current || hasPro(planNow) || (Boolean(statusRef.current?.hasOwnKey) && planNow !== "free")) return
    // More answers and notes than a free answer remembers (build 92: the last 5).
    if (entries.filter((e) => e.role === "assistant" || e.note).length <= FREE_MEMORY) return
    const chat = threadRef.current
    // 2.8 (the director's acceptance 2, C2-q5): on the first day the only place plans appear is the limit card. Not
    // marked as offered: it can come in this chat from day 2.
    void Promise.all([memoryOffered(), isFirstDay()]).then(([done, firstDay]) => {
      if (firstDay || done.includes(chat) || threadRef.current !== chat) return
      void markMemoryOffered(chat)
      setMemoryOffer("long")
    })
  }

  // `cite`: Retry of a question asked on a selection that's gone now: about that text again (build 110).
  // `resent`: the question sent again on its own once, because the background never got it (123).
  const ask = useCallback((text: string, opts: { label?: string; action?: string; retry?: boolean; mode?: "google"; cite?: string; resent?: boolean; via?: AskVia } = {}) => {
    const content = text.trim()
    if (!content || portRef.current || askToken.current) return
    if (openingRef.current) openingRef.current.did = opts.label || opts.via === "ready" || opts.via === "followup" ? "chip" : "ask"
    setUndoBar(null)
    setFirstWin(null)
    setMemoryOffer(null)
    setAgentUpsell(false)
    if (consent !== "ok") {
      setPending({ text: content, label: opts.label, action: opts.action, mode: opts.mode, via: opts.via })
      return
    }
    // The same question again after it was left without an answer (interrupted): it takes that one's place.
    const base = opts.retry || repeatsLast(messages, { content }) ? messages.slice(0, messages.length - 1) : messages
    const url = source.key()
    if (historyRef.current) {
      // "Ask your chats": the question goes with a digest of all the other chats, not the page.
      setMessages([...base, stamped({ role: "user", content, label: opts.label })])
      setDraft("")
      if (inputRef.current) inputRef.current.style.height = "auto"
      setError(null)
      setPartial("")
      setStreamMode(null)
      partialRef.current = ""
      const token = {}
      askToken.current = token
      const current = threadRef.current
      void loadThreads().then(({ threads }) => {
        if (askToken.current !== token) return
        const history = chatDigests(Object.values(threads).filter((th) => th.id !== current), { perChat: 2_500, perAnswer: 500, total: 55_000 })
        sendRef.current(base, content, { label: opts.label, action: opts.action }, { title: "", text: "", sources: [] }, null, history)
      })
      return
    }
    // The question shows at once; a video's transcript or a PDF may take a few seconds to read. Asked on a selection,
    // with its quote (build 110).
    const about = selection?.text ?? opts.cite ?? null
    const shown: Turn = stamped({ role: "user", content, label: opts.label, page: { url, title: source.title(), at: Date.now() } })
    if (about) shown.cite = selectionCite(about)
    if (opts.mode) shown.mode = opts.mode
    setMessages([...base, shown])
    setDraft("")
    if (inputRef.current) inputRef.current.style.height = "auto"
    setError(null)
    setOfferCard(false)
    setPartial("")
    setStreamMode(opts.mode ?? null)
    partialRef.current = ""
    const token = {}
    askToken.current = token
    // A selection or a Google search doesn't need the transcript or the PDFs.
    const whole = !about && opts.mode !== "google"
    const quick = (): PageRead => ({ ...source.quick(), sources: [] })
    // The video and PDFs are read for plans with them (Pro); otherwise the question says the page has them.
    const plan = statusRef.current ? Promise.resolve(statusRef.current) : sendBackground<StatusInfo>({ type: "status", platform })
    // The page as it is now: read fresh for every question, so new content is always in the request.
    const reading = whole
      ? plan.then((now) => {
          const media = readsMedia(now, TARGET)
          if (askToken.current === token) setReading(media ? source.pending() : null)
          return source.read(media)
        }).catch(quick)
      : Promise.resolve(quick())
    void reading.then((full) => {
      if (askToken.current !== token) return // stopped meanwhile
      setReading(null)
      sendRef.current(base, content, opts, full, about)
    })
  }, [consent, messages, platform, selection, source])

  // "Fit to the message" from quick insert: an ordinary answer (counts like one), the template as its start.
  // Quick insert's rewrite: the whole template for this page, with the conversation around the field when there's one
  // (2.5 (81): not a name from the list of other conversations).
  const adaptTemplate = (text: string, conversation: string | null) => {
    show()
    const prompt = t("qiAdaptPrompt", text) + (conversation ? `\n\n${t("qiAdaptConversation", conversation)}` : "")
    setTimeout(() => ask(prompt, { label: t(conversation ? "qiAdaptChat" : "qiAdaptLabel") }), 120)
  }

  /** Sends a question with the page as `full` (sources: what was read along with it) or the selected text. */
  sendRef.current = (base, content, opts, full, selection, chats) => {
    const url = source.key()
    // The model gets all of the page (2.5); its fingerprint and the saved text are still its first
    // MAX_PAGE_CHARS, so a chat's "the page has changed" and the app's saved page stay as they were.
    const start = full.text.slice(0, MAX_PAGE_CHARS)
    const ref = pageRef(base, url, full.title, start, keepsText)
    const changed = !chats && pageHasChanged(base, url, ref.hash!)
    const user: Turn = stamped(chats ? { role: "user", content, label: opts.label } : { role: "user", content, label: opts.label, page: ref }, ref.at)
    if (!chats) void rememberPageText(url, full.title, full.attachments ? composePage(start, full.attachments) : start)
    if (opts.mode) user.mode = opts.mode
    if (selection) user.cite = selectionCite(selection)
    if (changed) user.pageChanged = true
    if (full.sources.length) user.sources = full.sources
    if (full.skipped?.length) user.skipped = full.skipped
    const history: Turn[] = [...base, user]
    setMessages(history)

    const page: AskPayload["page"] = chats ? null : selection
      ? { kind: "selection", title: source.title().slice(0, 300), url: source.href(), text: selection }
      : full.text || full.attachments || full.skipped
        ? { kind: "page", title: full.title, url: source.href(), text: full.text, changed, ...(full.attachments ? { attachments: full.attachments } : {}), ...(full.skipped ? { skipped: full.skipped } : {}) }
        : null
    // The question is in the chat before it goes: the background writes the answer after it (build 91).
    const thread = threadRef.current
    const saved = saveThread(thread, history, historyRef.current ? "history" : undefined).catch(() => undefined)
    const job = { id: user.id!, thread }
    let port: chrome.runtime.Port
    try {
      port = chrome.runtime.connect({ name: "chat" })
    } catch {
      finish(history, "", { code: "NETWORK" })
      return
    }
    portRef.current = port
    // The background never got it (the tab's link went while Safari was away, 123): sent again once on its own, with
    // a fresh port; then an error with «Повторить», never a question that silently vanishes.
    pendingAskRef.current = { history, content, opts, job: job.id }
    if (linkLostRef.current && opts.resent === undefined) {
      // The link is known to be gone (seen on coming back): the error now, not after a silent wait.
      undeliveredRef.current(history, content, { ...opts, resent: true })
      return
    }
    listenChat(port, history, () => undeliveredRef.current(history, content, opts))
    // Sizes only, for /analytics: whether keeping 40 messages, 50 chats or a few pages gets in the way.
    const stats = { turns: history.length, pages: threadPages(history).length, chats: threadList.length }
    if (chats) {
      void saved.then(() => {
        if (portRef.current === port) port.postMessage({ type: "ask", job, payload: { messages: historyForModel(history, url), page: null, action: opts.action, context: "history" as const, history: chats, links: true, stats } })
      })
      return
    }
    // The whole chat (its messages, notes and other pages) is Pro's memory, on unless turned off; free answers see the
    // last messages (build 91).
    const planNow = statusRef.current?.plan ?? planKnownRef.current
    // …and the own key's, whose subscriber pays the model.
    const ownKeyNow = Boolean(statusRef.current?.hasOwnKey) && planNow !== "free"
    const wholeChat = (hasPro(planNow) || ownKeyNow) && settingsRef.current.chatMemory !== false
    // Free: the last 5 answers and notes (build 92).
    const free = !hasPro(planNow) && !ownKeyNow
    // The chat's other pages: this device's copy of their text, else the one saved in the chat (another device's).
    const others = otherPages(history, url).map((p) => p.url).slice(0, MAX_OTHER_PAGES)
    const savedTexts = savedPages(history)
    void Promise.all([wholeChat ? pageTexts(others) : Promise.resolve([]), saved]).then(([local]) => {
      const pages = wholeChat ? others.flatMap((u) => local.find((p) => p.url === u) ?? savedTexts.find((p) => p.url === u) ?? []) : []
      if (portRef.current !== port) return // stopped meanwhile
      port.postMessage({
        type: "ask",
        job,
        payload: {
          messages: historyForModel(history, url, wholeChat, free),
          page,
          action: opts.action,
          mode: opts.mode,
          stats,
          // Asked during the guided first request: the server doesn't count it, for an install's first few (2.6).
          // 2.8 (В6.4): every new install's first three answers, in both arms of the first-open test (the server keeps
          // its own count per install, never reset: the mark gains nothing later).
          ...((guideRef.current && !planTour.current) || (coachRef.current?.ready && coachRef.current.answers < 3) ? { tour: true as const } : {}),
          // 2.8 (В6.1): the first answer of a chat comes with two follow-up questions (nextQuestions.ts).
          ...(!base.some((e) => e.role === "assistant") && opts.mode !== "google" ? { next: true as const } : {}),
          // 2.8: how the question came (a ready question, a follow-up, a chip, typed) and the page's kind, for the
          // answer's row (src/shared/usage.ts uiFields).
          ui: { via: opts.via ?? (opts.label ? "chip" : "composer"), page: pageKindNow() },
          // 2.7: reminders and events can be added here, so the answer may suggest one (a card under it).
          ...(appleNow()?.available ? { items: true as const } : {}),
          // 2.7.1: a question that asks for an action gets «Сделать на этой странице?» under it: the answer says so.
          // (Plans with the agent only: Free's answer keeps its honest wording, the chip shows the Pro mark.)
          // Only when the chip is really shown for this question (the owner on 121: the answer described a button that
          // wasn't there): an action request, not in history, no task going on.
          ...(!historyMode && hasPro(planNow) && opts.mode !== "google" && asksForAction(content) && !agentBusyRef.current ? { agent: true as const, agentLabel: t("agentHint") } : {}),
          ...(wholeChat ? { context: "chat" as const, pages } : {})
        }
      })
      standTrace("chat ask posted")
    })
  }

  // ------------------------------------------------------------ answers that go on with the panel closed (build 91)
  // The background answers every question as a job and writes the answer into its chat (background/jobs.ts). The panel
  // follows the job of the chat it shows: the one it asked, or, coming back to the chat (the panel reopened, another
  // page, another chat and back), the one still running, from what came so far. A job that ended while nobody
  // followed it left its answer in the chat; one lost (the connection, the background closed) leaves "interrupted".
  const heardRef = useRef(0)

  /** Follows a chat answer on `port`: what came so far first when it's a job followed again ("snapshot"). */
  const listenChat = (port: chrome.runtime.Port, history: Turn[], onUndelivered?: () => void) => {
    heardRef.current = Date.now()
    const connected = heardRef.current
    standTrace("chat connected")
    let settled = false
    // Anything at all from the background on this port: then the question got there.
    let heardAny = false
    let grounded: { text: string; grounding: Grounding } | null = null
    let lastSeq = 0
    type Followed = { type: "snapshot"; text: string; grounding?: { text: string; grounding: Grounding } } | { type: "beat" } | { type: "gone" }
    port.onMessage.addListener((event: (StreamEvent | Followed) & { seq?: number; entry?: Turn }) => {
      // Safari can deliver a message twice (in the PDF popup): every event is numbered.
      if (event.seq !== undefined) {
        if (event.seq <= lastSeq) return
        lastSeq = event.seq
      }
      if (portRef.current !== port) return
      heardRef.current = Date.now()
      if (!heardAny) standTrace(`chat heard first ${event.type} after ${heardRef.current - connected} ms`)
      heardAny = true
      pendingAskRef.current = null
      if (linkLostRef.current) setLinkLost(false)
      if (event.type === "snapshot") {
        partialRef.current = event.text
        setPartial(event.text)
        if (event.grounding) grounded = event.grounding
      } else if (event.type === "gone") {
        settled = true
        lostRef.current()
      } else if (event.type === "meta") {
        setViaOwnKey(event.viaOwnKey)
        if (event.usage) setUsage(event.usage)
      } else if (event.type === "delta") {
        partialRef.current += event.text
        setPartial(partialRef.current)
      } else if (event.type === "grounding") {
        grounded = { text: event.text, grounding: event.grounding }
      } else if (event.type === "done") {
        settled = true
        standTrace(`chat done after ${Date.now() - connected} ms`)
        if (event.usage) setUsage(event.usage)
        finish(history, grounded?.text ?? partialRef.current, null, grounded?.grounding, event.entry)
      } else if (event.type === "error") {
        settled = true
        if (event.usage) setUsage(event.usage)
        finish(history, partialRef.current, { code: event.code, message: event.message, usage: event.usage, offer: event.offer, weight: event.weight, ...(event.ownKey ? { ownKey: event.ownKey } : {}) }, undefined, event.entry)
      }
    })
    // Closed without an end: the job may well go on (the background still answers it), so the chat is read again.
    port.onDisconnect.addListener(() => {
      standTrace(`chat port closed: settled=${settled} heardAny=${heardAny} err=${String(chrome.runtime.lastError?.message ?? "")}`)
      if (settled || portRef.current !== port) return
      if (!heardAny && onUndelivered) onUndelivered()
      else lostRef.current()
    })
  }

  /** Follows the job answering `last` (the shown chat's last question), from what came so far. */
  const attach = (last: Turn, history: Turn[]) => {
    let port: chrome.runtime.Port
    try {
      port = chrome.runtime.connect({ name: "job" })
    } catch {
      return
    }
    portRef.current = port
    setError(null)
    partialRef.current = ""
    setPartial("")
    if (last.similarAsk !== undefined) {
      setSimilarRun({ items: [], step: "plan" })
      listenSimilarRef.current(port, history, last.similarAsk)
    } else {
      setStreamMode(last.mode ?? null)
      listenChat(port, history)
    }
    port.postMessage({ type: "attach", id: last.id })
  }

  /**
   * The shown chat's last question has no answer: follow its job when the background still runs it, else say it was
   * interrupted (with Retry), unless it's too fresh to tell (asked on another device a moment ago).
   */
  const resume = (entries: Turn[], thread: string) => {
    const last = entries[entries.length - 1]
    if (!isQuestion(last)) return
    void Promise.all([sendBackground<{ ids: string[] }>({ type: "liveJobs" }), loadJobs()]).then(([live, jobs]) => {
      const shown = nowRef.current.messages
      const now = shown[shown.length - 1]
      if (threadRef.current !== thread || portRef.current || askToken.current || !now || entryKey(now) !== entryKey(last)) return
      if (last.id && live?.ids?.includes(last.id)) return attach(now, shown)
      const gap = interruption(shown, jobs, false)
      if (gap) setError({ code: RESUMABLE.includes(gap.code) ? (gap.code as ErrorCode) : "STREAM" })
    })
  }
  const resumeRef = useRef(resume)
  resumeRef.current = resume

  /**
   * The followed answer went quiet or its port closed: the chat as the background left it (the answer may be in it
   * already), then its last question followed again or said to be interrupted.
   */
  const lost = () => {
    const port = portRef.current
    portRef.current = null
    askToken.current = null
    try {
      port?.disconnect()
    } catch {
      // already closed
    }
    partialRef.current = ""
    setPartial(null)
    setStreamMode(null)
    setSimilarRun(null)
    const thread = threadRef.current
    void loadThreads().then(({ threads }) => {
      if (threadRef.current !== thread || portRef.current || askToken.current) return
      const shown = nowRef.current.messages
      const stored = threads[thread]?.m
      const entries = stored && extendsChat(stored, shown) ? stored : shown
      if (entries !== shown) setMessages(entries)
      resumeRef.current(entries, thread)
    })
  }
  const lostRef = useRef(lost)
  lostRef.current = lost
  // The question just sent, until anything comes back for it (then it reached the background).
  const pendingAskRef = useRef<{ history: Turn[]; content: string; opts: { label?: string; action?: string; mode?: "google"; resent?: boolean; via?: AskVia }; job: string } | null>(null)
  /**
   * A quiet or closed answer: a question that never got there is undelivered; one that did is followed again.
   * `silent`: the connection said nothing for the whole wait and the background didn't answer a check either. Then it
   * isn't sent again on a fresh one: the tab's link to the extension is gone (a tab left open across an update), and the
   * resend only doubled the wait before the «lost its link» message with Reload (about 75 s on the simulator). A
   * connection that closed, or a quiet one whose background did answer, is still asked again once.
   */
  const quietRef = useRef((silent = false) => {
    const p = pendingAskRef.current
    if (p) undeliveredRef.current(p.history, p.content, silent ? { ...p.opts, resent: true } : p.opts)
    else lostRef.current()
  })

  /** A question the background never got: asked again once (a fresh port), then an error the person can retry. */
  const undelivered = (history: Turn[], content: string, opts: { label?: string; action?: string; mode?: "google"; resent?: boolean; via?: AskVia }) => {
    const port = portRef.current
    portRef.current = null
    askToken.current = null
    try {
      port?.disconnect()
    } catch {
      // already closed
    }
    // Given up on (asked again, or the error): noted, so a background that gets to it later doesn't run it too.
    const given = pendingAskRef.current?.job
    if (given) void dropAsk(given).catch(() => undefined)
    pendingAskRef.current = null
    standTrace(`chat undelivered resent=${!!opts.resent}`)
    if (!opts.resent) {
      partialRef.current = ""
      setPartial(null)
      setTimeout(() => askRef.current(content, { label: opts.label, action: opts.action, mode: opts.mode, retry: true, resent: true }), 400)
      return
    }
    setLinkLost(true)
    finish(history, "", { code: "LINK" })
  }
  const undeliveredRef = useRef(undelivered)
  undeliveredRef.current = undelivered

  // A followed answer that says nothing for a while (its port broke without closing: 2.6 (90), "Reading the page…" for
  // minutes) is looked up again; so is one coming back from sleep (the page in the background, the phone locked).
  // Only while an answer is coming (build 92: it ran every 5 s on every page, the panel closed too).
  useEffect(() => {
    if (partial === null) return
    const quiet = (ms: number) => portRef.current !== null && heardRef.current > 0 && Date.now() - heardRef.current > ms
    // 2.8.1 (F1): the wait starts when the question's connection opens (listenChat, listenSimilar), on every path: a
    // question, Find similar, Ask your chats, a retry. Nothing before it is timed: the plan's status and the page's read
    // end on their own (bgmsg's tries), so a background that is slow to start never ends a healthy question. A
    // connection silent for SILENT_MS is checked: the background answering means the question went astray (asked again
    // once); no answer in PROBE_MS more means the link is gone (Reload).
    let probing = false
    const check = (ms: number) => {
      if (probing || !quiet(ms)) return
      probing = true
      const port = portRef.current
      const heard = heardRef.current
      void sendBackground<boolean>({ type: "alive" }, { tries: 1, timeoutMs: PROBE_MS }).then((alive) => {
        probing = false
        // Heard meanwhile (a background that just started), or another question by now.
        if (portRef.current !== port || heardRef.current !== heard) return
        standTrace(`chat silent ${ms / 1000}s, background ${alive === null ? "silent" : "answered"}`)
        quietRef.current(alive === null)
      })
    }
    const timer = setInterval(() => check(SILENT_MS), 5_000)
    // Back on screen (the page in the background, the phone locked) with the answer quiet for 6 s: the same check (the
    // director's review of #268: this resend had none), so a tab whose link is gone gets its error, not a resend.
    const onVisible = () => {
      if (document.visibilityState === "visible") check(6_000)
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [partial === null])

  /**
   * A page snapshot for a note that's kept already (`key`, in chat `id`): taken now (our panel and circle step away for
   * the moment it takes, never long: shot.ts), kept, and put on the note. 107, the owner: the note never waits for the
   * picture and never loses anything to it; `cut`: a whole page's screens when it went on further.
   */
  const shootFor = async (id: string, key: string, kind: ShotKind): Promise<{ ok: true; cut: number } | { ok: false }> => {
    if (shotBusyRef.current) return { ok: false }
    shotBusyRef.current = true
    setShotBusy(t("shotTaking"))
    try {
      const taken = await takeShot(kind, (screen, of) => setShotBusy(t("shotTakingFull", screen, of)))
      const parts = taken.ok ? await keepShot(taken.shot.id, taken.data) : null
      if (!taken.ok || !parts) {
        void sendBackground({ type: "useEvent", f: "shot", a: "failed", what: kind, why: taken.ok ? "keep" : taken.code.toLowerCase() })
        return { ok: false }
      }
      const shot: Shot = { ...taken.shot, parts }
      const put = <T extends Entry>(list: T[]): T[] => list.map((m) => (entryKey(m) === key ? { ...m, shot } : m))
      // The chat as the panel shows it now, else as it's stored (the panel closed: Note by a selection).
      const shown = openNowRef.current && threadRef.current === id && nowRef.current.messages.some((m) => entryKey(m) === key)
      const base: Entry[] | undefined = shown ? nowRef.current.messages : (await loadThreads()).threads[id]?.m
      if (!base?.some((m) => entryKey(m) === key)) return { ok: false }
      const next = put(base)
      if (shown) setMessages(next as Turn[])
      await saveThread(id, next)
      void sendBackground({ type: "useEvent", f: "shot", a: "taken", what: kind, ...(taken.shot.kind === "full" ? { screens: taken.screens } : {}) })
      return { ok: true, cut: taken.cut ? taken.screens : 0 }
    } finally {
      shotBusyRef.current = false
      setShotBusy(null)
    }
  }
  const shootForRef = useRef(shootFor)
  shootForRef.current = shootFor

  /** Keeps a note in the chat (with the page it was written on); no AI, no allowance used. */
  const saveNote = useCallback(async (text: string) => {
    const content = text.trim()
    if (!content || portRef.current || askToken.current || shotBusyRef.current) return
    setUndoBar(null)
    setFirstWin(null)
    // The agent's plans message gives way to the note, as it does to a question (the director's F9: the note went in
    // above it and the chat stayed on the message, the note out of sight).
    setAgentUpsell(false)
    const url = source.key()
    const full = source.quick()
    const id = threadRef.current
    const now = nowRef.current.messages
    const ref = pageRef(now, url, full.title, full.text, keepsText)
    // The panel is about a selection: the note keeps it as its quote, as Note by the selection does (107, the owner:
    // «заметка сохранилась без цитаты выделенного текста»).
    const sel = historyRef.current ? null : keptSelectionRef.current
    const note: Entry = sel?.text.trim()
      ? selectionNote(sel.text, content, ref, (quoted) => t("noteQuote", quoted))
      : stamped({ role: "user", content, note: true, page: ref })
    // The note first: it's in the chat whatever becomes of the picture.
    const next: Turn[] = [...now, note as Turn]
    setMessages(next)
    void saveThread(id, next)
    void rememberPageText(url, full.title, full.text)
    setDraft("")
    if (inputRef.current) inputRef.current.style.height = "auto"
    setError(null)
    setNoteMode(false)
    // With «Снимок страницы» on: the picture next (the panel steps away for it), onto the note.
    if (!shotPrefRef.current.on) return
    const kind = shotPrefRef.current.kind === "full" && proRef.current ? "full" : "visible"
    const out = await shootForRef.current(id, entryKey(note), kind)
    if (!out.ok) setUndoBar({ text: t("shotFailed"), actions: [] })
    else if (out.cut) setUndoBar({ text: t("shotCut", out.cut), actions: [] })
  }, [messages, source])
  const shotBusyRef = useRef(false)

  /** A note's picture cropped (or back to the whole picture): kept on the note, so it reaches the other devices. */
  const cropShot = (idx: number, crop: Shot["crop"]) => {
    const m = messages[idx]
    if (!m?.shot) return
    const shot: Shot = { ...m.shot }
    if (crop) shot.crop = crop
    else delete shot.crop
    const next = messages.map((x, i) => (i === idx ? { ...x, shot } : x))
    setMessages(next)
    void saveThread(threadRef.current, next)
    void sendBackground({ type: "useEvent", f: "shot", a: crop ? "crop" : "uncrop" })
  }

  const submit = () => (noteMode ? void saveNote(draft) : agentMode ? void startAgent(draft, undefined, historyMode ? "" : threadForAgent()) : ask(draft, { mode: googleMode && !historyRef.current ? "google" : undefined }))

  // The chat and the field as they are now, for stop() (2.5 (75)).
  const nowRef = useRef({ messages, draft })
  nowRef.current = { messages, draft }
  /**
   * A question stopped before any of its answer came (2.5 (75), the owner's notes) leaves no question without an
   * answer, and no chat that only had it (stopped.ts); `restore` (the stop button): its text goes back to the field.
   */
  const dropStopped = (restore: boolean) => {
    const { kept, question } = withoutStopped(nowRef.current.messages)
    if (!question) return
    const id = threadRef.current
    setMessages(kept)
    if (kept.length) void saveThread(id, kept, historyRef.current ? "history" : undefined)
    else void deleteThread(id)
    const back = restore ? restoredDraft(question, nowRef.current.draft) : null
    if (back === null) return
    setDraft(back)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.style.height = "auto"
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`
    })
  }
  const dropStoppedRef = useRef(dropStopped)
  dropStoppedRef.current = dropStopped

  // `fromButton`: the stop button (the question comes back to the field); else a new or another chat is opening, and
  // the answer goes on in its chat (build 91): the panel only stops following it.
  const stop = useCallback((fromButton = false) => {
    const port = portRef.current
    if (!port && askToken.current) {
      // Stopped while the page was still being read: nothing was asked.
      askToken.current = null
      setReading(null)
      partialRef.current = ""
      setPartial(null)
      setStreamMode(null)
      dropStoppedRef.current(fromButton)
      return
    }
    if (!port) return
    portRef.current = null
    // The next question can go (it waited for this one to finish).
    askToken.current = null
    try {
      if (fromButton) port.postMessage({ type: "stop" })
      port.disconnect()
    } catch {
      // already closed
    }
    const text = partialRef.current
    partialRef.current = ""
    setPartial(null)
    setStreamMode(null)
    setSimilarRun(null)
    if (!fromButton) return
    if (text) setMessages((prev) => [...prev, stamped({ role: "assistant", content: text })])
    else dropStoppedRef.current(fromButton)
  }, [])

  // `withoutGoogle`: ask the same question as a normal answer (e.g. after the Google limit).
  const retry = useCallback((withoutGoogle = false) => {
    const last = messages[messages.length - 1]
    if (!isQuestion(last)) return
    // Asked again where it looked the first time (build 94: Retry after a break searched worldwide), not wherever the
    // picker points now.
    if (last.similarAsk !== undefined) return findSimilarRef.current(last.similarAsk, last.label ?? last.content, true, last.similarSel, last.similarRegion ? { region: last.similarRegion, country: last.similarCountry } : undefined, last.similarChip !== undefined || last.similarWords !== undefined ? { chips: (last.similarChip ?? "").split(",").filter((c): c is SimilarChip => (SIMILAR_CHIPS as readonly string[]).includes(c)), words: last.similarWords } : undefined)
    if (withoutGoogle) setGoogleMode(false)
    ask(last.content, { label: last.label, retry: true, mode: withoutGoogle ? undefined : last.mode, cite: last.note ? undefined : last.cite })
  }, [messages, ask])

  const runAction = useCallback((picked: Action) => {
    if (picked.id in PAGE_CHIPS) void sendBackground({ type: "useEvent", f: "quiet", a: "chip", what: picked.id, lay: densityRef.current })
    // 2.7 (after 107): the chips that act on the page. Check and Rewrite open their card by the field (the sheet slides
    // away first on a phone, and the side panel on an iPad, where the card is a sheet too); Templates opens the list to
    // insert from; Translate page starts the pill's translation; Watch the price opens watching's window.
    if (picked.id === "check" || picked.id === "rewrite" || picked.id === "compose") {
      const away = touch || layoutRef.current === "sheet"
      if (away) hide()
      setTimeout(() => bus.dispatchEvent(new CustomEvent(QI_EVENTS.write, { detail: picked.id })), away ? 240 : 0)
      return
    }
    if (picked.id === "templates") return setView("templates")
    if (picked.id === "translate_page") {
      hide()
      setTimeout(() => translatePageNow(), 240)
      return
    }
    if (picked.id === "watch") return void pageWatcher()?.({ url: source.href(), title: source.title() })
    if (picked.id === "similar") return openSimilarRef.current("chip")
    // 2.6: Find similar from a selection: alternatives to what it describes, the page as context.
    if (picked.id === "sel_similar") return openSimilarRef.current("selection", selection?.text)
    // 2.8 (the owner's review of 116): «Do» on a selection opens the agent sheet with the selection as its context.
    if (picked.id === "sel_do") return doFromSelectionRef.current()
    // Translate by a selection: into English (or the next language) when the text is in the interface's already.
    const action = (selection && forSelection(picked, selection.text)) || picked
    // 2.7: in the person's own language when the panel doesn't speak it (answerLanguage.ts); a typed question isn't touched.
    const ui = t("langCode")
    const reader = answerLanguage(ui, preferredLanguages(navigator, uiLanguage()))
    const prompt = t(action.prompt, action.arg ?? readerLanguageName(reader, ui, t("languageName")))
    ask(withAnswerLanguage(action.id, prompt, reader), { label: action.text ?? t(action.label), action: action.id, mode: action.mode })
  }, [ask, selection, hide, touch, bus, source])
  runActionRef.current = runAction
  // «Do» from a selection's chip: what «+» → «Do» does — the plans for someone without Pro, else the field in agent mode
  // with the selection kept as its context (it goes with the task, as the chat's turns do: threadForAgent).
  doFromSelectionRef.current = () => {
    void sendBackground({ type: "useEvent", f: "quiet", a: "plus_pick", what: "agent" })
    if (!hasPro(plan)) {
      setAgentUpsell(true)
      return
    }
    if (noteMode) flipMode()
    setAgentMode(true)
    setGoogleMode(false)
    setTimeout(() => inputRef.current?.focus(), 80)
  }

  // ------------------------------------------------------------ find similar (2.6, Ultra)
  /** The card: the condition for someone with Ultra, what it is and the way to it for anyone else. */
  const openSimilar = (via: "chip" | "menu" | "selection", subject?: string) => {
    setPageMenu(false)
    setSimilarSubject(via === "selection" && subject?.trim() ? subject.trim().slice(0, SIMILAR_SELECTION_MAX) : null)
    if (via === "menu") void sendBackground({ type: "useEvent", f: "menu", a: "pick", what: "similar" })
    // The plan decides: as the panel knows it, or, tapped before the panel's status came, as the background tells it
    // (an Ultra subscriber must never see Ultra's card for being quick).
    // 2.7: everyone may (the light search but on Ultra); the card opened is counted with which search it is.
    const decide = (plan: string | undefined) => {
      setSimilarCard(similarAllowed(plan) ? "pick" : "upsell")
      void sendBackground({ type: "useEvent", f: "similar", a: "pick", what: similarMode(plan) })
    }
    if (statusRef.current) decide(statusRef.current.plan)
    else void sendBackground<StatusInfo>({ type: "status", platform }).then((now) => decide(now?.plan ?? statusRef.current?.plan))
    setTimeout(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }), 60)
  }
  const openSimilarRef = useRef(openSimilar)
  openSimilarRef.current = openSimilar

  /** Ends a Find similar: the checked list as the chat's answer, or why there isn't one. */
  const finishSimilar = (history: Turn[], answer: Omit<SimilarAnswer, "asked" | "at"> | null, asked: string, code: string | null, usage?: Usage | null, entry?: Turn, answers?: number, taste?: boolean) => {
    portRef.current = null
    askToken.current = null
    partialRef.current = ""
    setPartial(null)
    setSimilarRun(null)
    if (code === "ULTRA_ONLY" || code === "PRO_ONLY" || code === "LIMIT_REACHED") {
      // Not in their plan after all (the server's word), or the week's searches are used: the question goes, a card
      // says so.
      setMessages(history.slice(0, -1))
      // 2.8 (В7.4): Pro's taste of the full search is used this week: the plans, Find similar first.
      if (code === "LIMIT_REACHED" && taste) {
        void sendBackground({ type: "useEvent", f: "similar", a: "limit", what: "taste" })
        openPlans("ultra", "similar", "similar", tasteUsedLead("similar", usage, uiLang()))
        return
      }
      const light = similarMode(statusRef.current?.plan) === "light"
      if (code === "LIMIT_REACHED") void sendBackground({ type: "useEvent", f: "similar", a: "limit", what: light ? "light" : "full" })
      setSimilarCard(code === "LIMIT_REACHED" ? { limit: usage ?? null, ...(light ? { light } : {}), ...(answers ? { answers } : {}) } : "upsell")
      return
    }
    // 2.8 (В7.4): Pro's taste of the full search taken: the counter (and the next search's kind) from the server.
    if (answer?.taste || entry?.similar?.taste) void refreshStatus(true)
    if (entry || answer) {
      // The list as the background wrote it into the chat (build 91), else as it came.
      const full: SimilarAnswer | null = entry ? null : { ...answer!, asked, at: Date.now() }
      const content = full ? similarMarkdown(full, markdownWords()) : ""
      const next: Turn[] = [...history, entry ?? stamped({ role: "assistant", content, similar: full! })]
      setMessages(next)
      void saveThread(threadRef.current, next)
    }
    if (code) setError(code === "UNAVAILABLE" ? { code: "UNAVAILABLE", message: "similar" } : { code: code as ErrorCode })
  }

  /** Asks our server for checked alternatives to this page (engine A only); the list streams in as items pass. */
  const findSimilar = (condition: string, label: string, again = false, subject?: string, where?: { region: "world" | "local"; country?: string }, ask?: SimilarAsk) => {
    if (portRef.current || askToken.current) return
    setSimilarCard(null)
    if (consent !== "ok") {
      setPending({ text: label, label, action: "similar", similar: condition, ...(subject ? { similarSel: subject } : {}), ...(ask ? { similarAsk: ask } : {}) })
      return
    }
    // Where to look: as asked the first time (Retry), else as the picker says; their country, the server's view of it
    // else the device's region.
    // 2.7: the light search doesn't ask (it looks from their country), so no choice is shown under the question (a plan
    // not known yet sends the choice, and the server decides).
    // 2.8 (В7.4): Pro's taste of Ultra's full search, while this week's is left: the full search, asked as such.
    const taste = similarTaste(statusRef.current?.plan, tasteOf(statusRef.current, "similar"))
    const region = statusRef.current && similarMode(statusRef.current.plan, tasteOf(statusRef.current, "similar")) === "light" ? undefined : where?.region ?? settingsRef.current.similarRegion
    const country = where?.country ?? statusRef.current?.country ?? localeCountry()
    void sendBackground({ type: "useEvent", f: "similar", a: "find", what: taste ? "taste" : similarMode(statusRef.current?.plan) })
    setUndoBar(null)
    setFirstWin(null)
    setError(null)
    setOfferCard(false)
    // Asked again after it was left without an answer (interrupted): it takes that question's place (2.6 (90): twice).
    const base = again || repeatsLast(messages, { content: label, similarAsk: condition, similarSel: subject }) ? messages.slice(0, messages.length - 1) : messages
    const user: Turn = stamped({
      role: "user", content: label, label, similarAsk: condition, ...(subject ? { similarSel: subject } : {}),
      ...(region ? { similarRegion: region, ...(region === "local" && country ? { similarCountry: country } : {}) } : {}),
      ...(ask?.chips?.length ? { similarChip: ask.chips.join(",") } : {}), ...(ask?.words ? { similarWords: ask.words } : {}),
      page: { url: source.key(), title: source.title(), at: Date.now() }
    })
    const history: Turn[] = [...base, user]
    setMessages(history)
    // In the chat before it goes: the background writes the list after it (build 91).
    const thread = threadRef.current
    const saved = saveThread(thread, history).catch(() => undefined)
    partialRef.current = ""
    setPartial("")
    setSimilarRun({ items: [], step: "plan" })
    const token = {}
    askToken.current = token
    // What the page states for machines (page watch's reader): its price and stock, to compare against.
    const facts = factsFrom(structured(document.documentElement.outerHTML), document.documentElement.lang || "")
    void Promise.all([source.read(false).catch(() => ({ ...source.quick(), sources: [] })), saved]).then(([full]) => {
      if (askToken.current !== token) return
      let port: chrome.runtime.Port
      try {
        port = chrome.runtime.connect({ name: "similar" })
      } catch {
        finishSimilar(history, null, condition, "NETWORK")
        return
      }
      portRef.current = port
      listenSimilar(port, history, condition)
      port.postMessage({
        type: "similar",
        job: { id: user.id!, thread },
        payload: {
          page: { title: full.title || source.title(), url: source.href(), text: full.text.slice(0, 5_000), facts }, condition, ...(subject ? { selection: subject } : {}),
          // Build 93: where to look, and their country (the server's view of it, else the device's region).
          ...(region ? { region } : {}),
          ...(country ? { country } : {}),
          // Build 95: the chip apart from their own words (an ask without them: all of the condition is their words).
          ...(ask ? { chip: ask.chips?.[0] ?? "", ...(ask.chips && ask.chips.length > 1 ? { chips: ask.chips } : {}), words: ask.words ?? "" } : {}),
          ...(taste ? { taste: true } : {})
        }
      })
    })
  }

  /** Follows a Find similar on `port`: what came so far first when it's a job followed again ("snapshot"). */
  const listenSimilar = (port: chrome.runtime.Port, history: Turn[], condition: string) => {
    heardRef.current = Date.now()
    let settled = false
    let lastSeq = 0
    let items: SimilarItem[] = []
    let answer: Omit<SimilarAnswer, "asked" | "at"> | null = null
    type Followed = { type: "snapshot"; items: SimilarItem[]; step?: SimilarStep; pages?: number } | { type: "beat" } | { type: "gone" }
    port.onMessage.addListener((event: (SimilarStreamEvent | Followed) & { seq?: number; entry?: Turn }) => {
      if (event.seq !== undefined) {
        if (event.seq <= lastSeq) return
        lastSeq = event.seq
      }
      if (portRef.current !== port) return
      heardRef.current = Date.now()
      if (event.type === "snapshot") {
        items = [...event.items]
        setSimilarRun({ items, step: event.step ?? "plan", ...(event.pages !== undefined ? { pages: event.pages } : {}) })
      } else if (event.type === "gone") {
        settled = true
        lostRef.current()
      } else if (event.type === "progress") setSimilarRun((r) => (r ? { ...r, step: event.step, pages: event.pages ?? r.pages } : r))
      else if (event.type === "item") {
        items = [...items, event.item]
        setSimilarRun((r) => (r ? { ...r, items } : r))
      } else if (event.type === "result") answer = event.answer
      else if (event.type === "done") {
        settled = true
        finishSimilar(history, answer ?? { intro: "", items, note: "", condition: "" }, condition, null, undefined, event.entry)
      } else if (event.type === "error") {
        settled = true
        finishSimilar(history, items.length ? { intro: "", items, note: "", condition: "" } : null, condition, event.code, event.usage, event.entry, event.answers, event.taste)
      }
    })
    // Closed without an end: the background may still be answering it, so the chat is read again.
    port.onDisconnect.addListener(() => {
      if (!settled && portRef.current === port) lostRef.current()
    })
  }
  const listenSimilarRef = useRef(listenSimilar)
  listenSimilarRef.current = listenSimilar
  const findSimilarRef = useRef(findSimilar)
  findSimilarRef.current = findSimilar

  /** "Watch price" on an item: page watch on that page, from where our server read its price. */
  const watchItem = (item: SimilarItem) => {
    if (!item.watch) return
    const candidates = item.watch.source === "ld-price" ? { ldPrice: item.watch.value } : { metaPrice: item.watch.value }
    openWatchSheet({
      url: item.url, title: item.name, selection: item.watch.value, how: "later",
      draft: { url: item.url, title: item.name, selection: item.watch.value, what: "price", condition: conditionFor("price", shownPrice(item.watch.value)), around: "", candidates, value: item.watch.value }
    })
  }

  const acceptConsent = useCallback(async () => {
    // A tab whose link to the extension is gone (left open across an update) never finishes saving it: the lost-link
    // card with Reload after a few seconds, not a consent card that does nothing (2.8.1, the simulator).
    if (!(await consentSaved())) {
      setPending(null)
      setLinkLost(true)
      return
    }
    setConsent("ok")
    const p = pending
    setPending(null)
    if (p?.action === "similar") setTimeout(() => findSimilarRef.current(p.similar ?? "", p.label ?? p.text, false, p.similarSel, undefined, p.similarAsk), 0)
    else if (p) setTimeout(() => askRef.current(p.text, { label: p.label, action: p.action, mode: p.mode, via: p.via }), 0)
  }, [pending])
  // "Not now": the question stays in the box, nothing is sent.
  const declineConsent = useCallback(() => setPending(null), [])
  const askRef = useRef(ask)
  askRef.current = ask

  /** Starts a new thread; the previous one stays in the list. `space` (2.7): in that space, else the one it's in. */
  const newChatIn = useCallback((space?: string) => {
    stop()
    setUndoBar(null)
    setFirstWin(null)
    const id = newThreadId()
    threadRef.current = id
    setKind(undefined)
    void setActiveThread(id, space)
    setMessages([])
    setError(null)
    setMemoryOffer(null)
    setAgentUpsell(false)
    setView("chat")
  }, [stop])
  const newChat = useCallback(() => newChatIn(), [newChatIn])

  // ------------------------------------------------------------ the field and Note by a selection
  // The first time the selection buttons show on a page (three page visits, until one is used): what's new in them.
  const selHintAsked = useRef(false)
  useEffect(() => {
    if (!bubble) {
      setSelDraft("")
      setSelFocus(false)
      // The field went away with the buttons while focused (after Note): no blur comes, and a
      // "typing" left on would hold back every later selection on the page.
      selTyping.current = false
      setNotePressed(false)
      return
    }
    if (selHintAsked.current) return
    selHintAsked.current = true
    // 2.8 (В5.7): after the second answer, at the moment of a selection (the coordinator's sel_ask), not before.
    if ((coachRef.current?.answers ?? 0) < 2 || !coachRef.current?.may("sel_ask")) return
    void selHintCount().then((count) => {
      if (count < 0 || count >= 3) return
      setSelHint(true)
      void setSelHintCount(count + 1)
    })
  }, [bubble])

  const selFeatureUsed = () => {
    if (selHint) coachRef.current?.done("sel_ask")
    setSelHint(false)
    void setSelHintCount(-1)
  }

  /** The question typed by the selection: the panel opens on the selection, with that question and its answer. */
  const askAboutSelection = (sel: SelectionInfo, question: string) => {
    const text = question.trim()
    if (!text) return
    selTyping.current = false
    selFeatureUsed()
    show(sel)
    // Once the panel has rendered open and loaded its chat (not "Ask your chats": a question about
    // the page starts a new chat there); an answer still coming in leaves the question in the field.
    setTimeout(() => void loadingRef.current.then(() => {
      if (historyRef.current) newChat()
      setTimeout(() => {
        if (portRef.current || askToken.current) setDraft(text)
        else askRef.current(text)
      }, 0)
    }), 60)
  }

  /**
   * Note by the selection: the selected text, with what's typed in the field as its comment, goes to
   * the end of the current chat with the page. No AI, no answer used; the panel stays closed.
   */
  /**
   * `remindAt`: "Come back later" → Remind (2.5): the note gets a reminder that opens its page. Without a selection
   * the note is the page itself (its title).
   */
  const noteSelection = async (sel: SelectionInfo | null, comment: string, remindAt?: number, remindPreset?: string, apple?: boolean) => {
    if (noteHold.current) return
    noteHold.current = true
    if (sel) selFeatureUsed()
    // An answer still coming in (the panel was closed meanwhile) is saved first: the note goes after it.
    for (let i = 0; i < 300 && (portRef.current || askToken.current); i++) await new Promise((r) => setTimeout(r, 200))
    const { threads, active } = await loadThreads()
    const current = threads[active.id]
    // Not into "Ask your chats" or a chat deleted on another device: a new chat then.
    const fits = !current || (!current.deleted && current.kind !== "history")
    const id = fits ? active.id : newThreadId()
    if (!fits) await setActiveThread(id)
    const url = source.key()
    const page = source.quick()
    const ref = pageRef(fits && current ? current.m : [], url, page.title, page.text, keepsText)
    // The whole page (2.6 (97)): the person's own words when they wrote some, else the page's name, as before.
    let note: Entry = sel ? selectionNote(sel.text, comment, ref, (text) => t("noteQuote", text)) : stamped({ role: "user", content: comment.trim() || page.title || source.href(), note: true, page: ref }, ref.at)
    if (remindAt) {
      // Set on this device first: the note keeps the bell only when the notification is really set.
      const outcome = await scheduleReminder(sendBackground, id, { ...note, remind: { at: remindAt, page: true } }, remindAt, "", apple === true)
      const dev = await thisDevice()
      if (outcome === "scheduled") note = { ...note, remind: { at: remindAt, page: true, ...(dev ? { dev } : {}), ...(apple ? { apple: true as const } : {}) } }
      // A time when set; -1 when notifications are off for ContextFlow; 0 when there's no app to set it.
      setRemindSaved(outcome === "scheduled" ? remindAt : outcome === "denied" ? -1 : 0)
      void sendBackground({ type: "uxEvent", kind: "ux_remind", action: outcome === "scheduled" ? "set" : outcome === "denied" ? "denied" : "cancelled", what: "page", how: "later", ...(remindPreset ? { preset: remindPreset } : {}) })
    }
    const list = [...(fits && current ? current.m : []), note]
    await saveThread(id, list)
    // The panel open ("Come back later" from its "…"): the note shows in the chat at once.
    if (open) {
      threadRef.current = id
      setMessages(list)
    }
    void rememberPageText(url, page.title, page.text)
    savedNote.current = { id, key: entryKey(note) }
    // A snapshot of the page is offered for a note by a selection (not with a reminder's line, and not in the toolbar
    // popup's window, where there's no page to take).
    const offer = Boolean(sel) && !remindAt && !popup
    setSavedShot(offer ? "offer" : null)
    setNoteSaved(true)
    setNotePressed(false)
    savedSoon(remindAt ? 4000 : offer ? 5000 : 2200)
  }

  /** The "Saved to the chat" line goes, and the selection buttons with it. */
  const savedDone = () => {
    clearTimeout(savedTimer.current)
    noteHold.current = false
    savedNote.current = null
    setSavedShot(null)
    setNoteSaved(false)
    setRemindSaved(null)
    setBubble(null)
    // On iPhone and iPad the system edit menu would stay over the page.
    if (touch) document.getSelection()?.removeAllRanges()
  }
  const savedSoon = (ms: number) => {
    clearTimeout(savedTimer.current)
    savedTimer.current = setTimeout(savedDone, ms)
  }

  /** The snapshot offered in the "Saved to the chat" line: what to take, then the picture onto that note. */
  const savedShoot = async (kind: ShotKind) => {
    const made = savedNote.current
    if (!made) return
    if (kind === "full" && !proRef.current) {
      setSavedShot("pro")
      return savedSoon(6000)
    }
    clearTimeout(savedTimer.current)
    setSavedShot("busy")
    const out = await shootForRef.current(made.id, made.key, kind)
    setSavedShot(out.ok ? "added" : "failed")
    savedSoon(out.ok ? 3500 : 5000)
  }

  /** "Ask your chats" (Pro): continues today's one, else starts a new one; without Pro, says what it does. */
  const askHistory = useCallback(() => {
    if (!hasPro(status?.plan)) {
      setUpsell("history")
      return
    }
    stop()
    setUpsell(null)
    const recent = threadList.find((th) => th.kind === "history" && Date.now() - (th.a ?? th.u) < 24 * 3600_000)
    const id = recent?.id ?? newThreadId()
    threadRef.current = id
    setKind("history")
    void setActiveThread(id)
    setMessages(recent?.m ?? [])
    setError(null)
    setView("chat")
    if (recent) setTimeout(() => resumeRef.current(recent.m, id), 0)
  }, [stop, status, threadList])

  /** AI search (Pro): the chats the server finds for what the user describes. */
  const findChats = useCallback(async (query: string): Promise<FindReply> => {
    // Without consent to the current text the card asks first; "Not now" sends nothing.
    if (consentRef.current !== "ok") {
      const agreed = await new Promise<boolean>((resolve) => setFindConsent({ resolve }))
      setFindConsent(null)
      if (!agreed) return { ok: false, code: "CONSENT" }
      await giveConsent()
      setConsent("ok")
    }
    const { threads } = await loadThreads()
    const chats = chatDigests(Object.values(threads), { perChat: 450, perAnswer: 150, total: 38_000 })
    const reply = (await sendBackground<FindReply>({ type: "find", query, chats })) ?? { ok: false as const, code: "NETWORK" as const }
    if (reply.usage) setUsage(reply.usage)
    if (!reply.ok && reply.code === "PRO_ONLY") setUpsell("find")
    return reply
  }, [])

  /** Opens a chat; `at`: the message to show (a search result), else its end. */
  const openThread = useCallback((id: string, at?: number) => {
    stop()
    setUndoBar(null)
    setFirstWin(null)
    const thread = threadList.find((x) => x.id === id)
    threadRef.current = id
    setKind(thread?.kind)
    void setActiveThread(id)
    setMessages(thread?.m ?? [])
    setError(null)
    setMemoryOffer(null)
    setAgentUpsell(false)
    setView("chat")
    // Its answer still coming (asked before another chat was opened), or lost (build 91).
    if (thread) setTimeout(() => resumeRef.current(thread.m, id), 0)
    requestAnimationFrame(() => requestAnimationFrame(() => showMessage(at)))
  }, [stop, threadList])

  /** Scrolls the open chat to message `at` and marks it a moment (else to its end). */
  const showMessage = (at?: number) => {
    const list = listRef.current
    if (!list) return
    const target = at !== undefined && at >= 0 ? list.querySelector<HTMLElement>(`[data-index="${at}"]`) : null
    if (!target) {
      list.scrollTop = list.scrollHeight
      return
    }
    // A long message from its start (build 94: a tap on what plays showed the middle of a long answer).
    target.scrollIntoView({ block: target.offsetHeight > list.clientHeight * 0.6 ? "start" : "center" })
    target.classList.add("found")
    setTimeout(() => target.classList.remove("found"), 1600)
  }
  const showMessageRef = useRef(showMessage)
  showMessageRef.current = showMessage

  // Tags: of a chat (from the list), of an answer or a note (`tagging`: the message's index).
  const [tagging, setTagging] = useState<number | null>(null)
  const tagChat = useCallback((id: string, tags: string[]) => {
    setThreadList((list) => list.map((th) => (th.id === id ? { ...th, tags: cleanTags(tags) } : th)))
    void setThreadTags(id, tags)
  }, [])
  const tagMessage = useCallback((index: number, tags: string[]) => {
    setMessages((list) => list.map((m, i) => {
      if (i !== index) return m
      const next = { ...m }
      const clean = cleanTags(tags)
      if (clean.length) next.tags = clean
      else delete next.tags
      return next
    }))
  }, [])

  /**
   * Under an answer and under a note, the same: its tags, then one row of buttons, then the tag picker (`plain`: the
   * text to copy, `shared`: the text to share).
   * 2.7 (after 107), the owner's decision 3: one row. Compact: Copy, Share, Listen and «…», which holds Tag, To
   * collection, Remind, Calendar, Pin and Delete. Roomy (a pointer): what was there, Tag and To collection in the
   * row too. «Insert into field» leads the row whenever the page has a field (decision 7). The row never wraps: when
   * its words don't fit they give way to the icons one button at a time, by data-give, Insert's last (quiet/ToolsRow.tsx).
   */
  const messageFooter = (m: Entry, idx: number, plain: () => string, shared: () => string): VNode => {
    const mark = m.role === "assistant" && !m.note ? answerMark(m.content) : null
    // The collections it's in (#199): the row's fit is measured again when that changes. 109: their names are a mark by
    // the message, on its line of tags (CollectedMark); a tap opens the collection.
    const places = historyMode ? [] : placesOf(cols.shown, threadRef.current, entryKey(m))
    const collectedIn = places.map((p) => p.rec.n).join("|")
    const openCollection = (id: string) => {
      setColOpen(id)
      setView("collections")
    }
    return (
    <>
      {((m.tags && m.tags.length > 0) || places.length > 0) && (
        <div class="cf-msg-tags">
          <CollectedMark places={places} onOpen={(id) => {
            reportCollect("open", { via: "mark" })
            openCollection(id)
          }} />
          {m.tags?.map((tag) => <TagChip key={tag} tag={tag} onClick={() => setTagging(idx)} />)}
        </div>
      )}
      <ToolsRow cls={`cf-msg-tools ${hasField ? "has-insert" : ""}`} sig={`${density}|${hasField}|${copied === idx}|${Boolean(mark)}|${plan}|${historyMode}|${settings.textSize}|${collectedIn}|${touch}`}>
        {(dropped) => (<>
        {hasField && (
          <button type="button" class="cf-insert" aria-label={t("qiInsertIntoField")} title={t("qiInsertIntoField")} onClick={() => {
            const text = plain()
            hide()
            // The panel slides away first: the field gets the caret back once it's visible again.
            setTimeout(() => insertFromPanel(text, m.note ? "note" : "answer"), layout === "sheet" ? 240 : 0)
          }}>
            <QIcon.Insert size={15} /> <span class="cf-tl" data-give="6">{t("qiInsertIntoField")}</span>
          </button>
        )}
        <button type="button" aria-label={t("copy")} title={t("copy")} onClick={async () => {
          const text = plain()
          // An answer with highlights goes as rich text too (bold), then as plain text.
          if ((await ux.copyAnswer(idx, text)) || (await copyText(text))) {
            setCopied(idx)
            // 2.8 (В5.8): from the second answer copied, keeping them in a collection is offered under it.
            if (!m.note && dropped.has("collect") && !historyMode && (coachRef.current?.copies ?? 0) >= 1) setCollectOffer(idx)
            coachRef.current?.copied()
            setTimeout(() => setCopied(null), 1500)
            // ContextFlow's own Copy goes to Copied too.
            void keepCopied(text, "", "contextflow")
          }
        }}>
          {copied === idx ? <Icon.Check /> : <Icon.Copy />} <span class="cf-tl" data-give="5">{copied === idx ? t("copied") : t("copy")}</span>
        </button>
        {typeof navigator.share === "function" && (
          <button type="button" onClick={() => {
            // Highlights as **…** only with the setting on (Messages and Notes show the asterisks).
            const stars = Boolean(m.marks?.length && settingsRef.current.shareMarks)
            if (stars) void sendBackground({ type: "uxEvent", kind: "ux_mark", action: "shared" })
            void shareText(stars ? starMarks(shared(), m.marks) : shared())
          }} aria-label={t("share")} title={t("share")}>
            <Icon.Share /> <span class="cf-tl" data-give="3">{t("share")}</span>
          </button>
        )}
        {TARGET === "safari" && !m.note && m.role === "assistant" && (
          <button type="button" class={`cf-listen-btn cf-ultra-tool ${idx === lastAnswerIdx ? "last" : ""} ${listenOn(`a:${idx}`) ? "on" : ""}`} data-voiced={mark === "free" ? "" : mark ? "made" : undefined} onPointerDown={() => {
            window.clearTimeout(markHold.current.timer)
            markHold.current.held = false
            if (mark) markHold.current.timer = window.setTimeout(() => {
              markHold.current.held = true
              setMarkSaid(idx)
            }, 500)
          }} onPointerUp={() => window.clearTimeout(markHold.current.timer)} onPointerLeave={() => window.clearTimeout(markHold.current.timer)} onPointerCancel={() => window.clearTimeout(markHold.current.timer)} onContextMenu={(e) => {
            if (!mark) return
            e.preventDefault()
            e.stopPropagation()
          }} onClick={() => {
            // The press said what the mark means: it doesn't start Listen too.
            if (markHold.current.held) {
              markHold.current.held = false
              return
            }
            if (listenOn(`a:${idx}`)) return listen.stop()
            // Titled by the page the answer is about (build 93): the one its question was asked on, which may not be the
            // page open now. The link stays this page's: "Back to Safari" in the app comes back here.
            const page = lastPage(messages.slice(0, idx + 1))
            void listen.start(listenKey(`a:${idx}`), { text: m.content, what: "answer", lang: textLanguage(m.content) ?? t("langCode"), title: page?.title || page?.url || source.title(), url: source.href() })
          }} aria-label={mark ? `${t("listen")} · ${markWords(mark)}` : t("listen")} title={mark ? markWords(mark) : t("listen")}>
            <SpeakerIcon /> <span class="cf-tl" data-give="4">{t("listen")}</span>{!isUltra(plan) && <span class="cf-ultra-badge">Ultra</span>}
            {mark && <span class={`cf-voiced ${mark === "free" ? "" : "made"}`}><VoicedIcon /></span>}
          </button>
        )}
        {/* 2.7 (109): Tag and To collection are in the row whenever it has the room, on every chat; without it they leave
            for «…» (ToolsRow data-drop: To collection first), never in both. */}
        <button type="button" data-drop="tag" data-drop-order="2" onClick={() => setTagging(tagging === idx ? null : idx)} aria-expanded={tagging === idx} aria-label={t("tagsButton")} title={t("tagsButton")}>
          <Icon.Tag /> <span class="cf-tl" data-give="2">{t("tagsButton")}</span>
        </button>
        {/* 2.7 «Подборки» (#199: «✓» with its own menu once the message is in one). Its words give way first. */}
        {!historyMode && (
          <CollectLink
            row
            chat={threadRef.current}
            msg={entryKey(m)}
            shown={cols.shown}
            onSheet={() => setCollecting(idx)}
            onOpen={openCollection}
            report={reportCollect}
          />
        )}
        {/* «…»: what the row had no room for, and Move to another chat. The Mac's buttons under the pointer as before. */}
        {ux.moreButton(m, idx, {
          onTag: dropped.has("tag") ? () => setTagging(tagging === idx ? null : idx) : undefined,
          onCollect: dropped.has("collect") && !historyMode ? () => setCollecting(idx) : undefined,
          onMove: moveFor(idx),
          hover: !compact && !touch,
          picked: (what) => void sendBackground({ type: "useEvent", f: "quiet", a: "more_pick", what })
        })}
        </>)}
      </ToolsRow>
      {markSaid === idx && mark && <div class="cf-listen-said" role="status">{markWords(mark)}</div>}
      {tagging === idx && <TagEditor tags={m.tags ?? []} known={allTags(threadList).map((x) => x.tag)} onChange={(next) => userTags(idx, next)} onClose={() => setTagging(null)} />}
      {organizeRow(idx)}
    </>
    )
  }

  const renameChat = useCallback((id: string, name: string) => {
    void renameThread(id, name).then(() => loadThreads()).then(({ threads }) => showLists(threads))
  }, [])

  /**
   * A chat's reminders on this device: off while it's in Recently Deleted, on again once it's back (those still ahead
   * that were set here).
   */
  const chatReminders = async (thread: Thread, on: boolean) => {
    const dev = on ? await thisDevice() : undefined
    for (const m of thread.m) {
      if (!m.remind) continue
      if (!on) void scheduleReminder(sendBackground, thread.id, m, null, "")
      else if (m.remind.at > Date.now() && (!m.remind.dev || m.remind.dev === dev)) void scheduleReminder(sendBackground, thread.id, m, m.remind.at, thread.title || threadTitle(thread.m))
    }
  }

  // The last move to Recently Deleted being stored: Undo right after a delete waits for it, or it would find nothing to
  // restore and the delete would land after it.
  const trashing = useRef<Promise<unknown>>(Promise.resolve())
  /** A chat the user deleted goes to Recently Deleted (2.5 (83)); shown here, a new chat takes its place. */
  const removeThread = useCallback((id: string) => {
    setThreadList((list) => list.filter((x) => x.id !== id))
    if (id === threadRef.current) {
      const id2 = newThreadId()
      threadRef.current = id2
      setKind(undefined)
      void setActiveThread(id2)
      setMessages([])
      setError(null)
    }
    const done = trashChat(id).then(async (gone) => {
      if (gone) void chatReminders(gone, false)
      const { threads } = await loadThreads()
      showLists(threads)
    })
    trashing.current = done.catch(() => undefined)
  }, [])

  /** Back from Recently Deleted (its Restore, or Undo after a delete): to its place in the list, its reminders on again. */
  const restoreFromTrash = (id: string, how: "bar" | "list") => {
    void trashing.current.then(() => restoreChat(id)).then(async (back) => {
      if (back) void chatReminders(back, true)
      const { threads } = await loadThreads()
      showLists(threads)
      if (back) void sendBackground({ type: "uxEvent", kind: "ux_delete", action: "undone", what: "chat", how })
    })
  }

  /** Delete Now (one chat) and Delete All (`ids`: every chat there) in Recently Deleted: gone for good. */
  const purgeFromTrash = (ids: string[]) => {
    setTrashList((list) => list.filter((x) => !ids.includes(x.id)))
    void purgeChats(ids).then(showLists)
  }

  /**
   * A chat deleted from the list (its trash button, a swipe or "…"), with "Chat deleted · Undo" (2.5); Undo brings it
   * back from Recently Deleted.
   */
  const deleteChatWithUndo = useCallback((id: string) => {
    const gone = threadList.find((x) => x.id === id)
    removeThread(id)
    if (!gone) return
    void sendBackground({ type: "uxEvent", kind: "ux_delete", action: "deleted", what: "chat", how: touch ? "swipe" : "list" })
    setUndoBar({
      text: t("uxDeletedChat"),
      actions: [{
        label: t("orgUndo"),
        run: () => {
          setUndoBar(null)
          restoreFromTrash(gone.id, "bar")
        }
      }]
    })
  }, [threadList, removeThread, touch])

  // Pinning and reordering show at once; storage (and iCloud) follow.
  const placeChat = useCallback((id: string, pin: number | null) => {
    setThreadList((list) => chatList(Object.fromEntries(list.map((th) => {
      if (th.id !== id) return [th.id, th]
      const next = { ...th }
      if (pin === null) delete next.pin
      else next.pin = pin
      return [th.id, next]
    }))))
    void pinThread(id, pin)
  }, [])
  const pinChat = useCallback((id: string, pinned: boolean) => {
    placeChat(id, pinned ? pinAt(threadList.filter((th) => th.pin !== undefined && th.id !== id), 0) : null)
  }, [threadList, placeChat])
  const moveChat = useCallback((id: string, index: number) => {
    placeChat(id, pinAt(threadList.filter((th) => th.pin !== undefined && th.id !== id), index))
  }, [threadList, placeChat])

  // ------------------------------------------------------------ notes
  /** A page of the chat: its tab when it's open somewhere, else a new tab. */
  // A chat's page (2.6 (98)): with the chat (and the message) it's in, so the page opens with the panel there.
  const openPage = useCallback((url: string, chat?: string, at?: string) => void sendBackground({ type: "openPage", url, chat: chat ?? threadRef.current, ...(at ? { at } : {}) }), [])
  /** A link in the chat's message `index` (or the chat's own page link): what the page that opens from it needs. */
  const noteLink = (href: string, index?: number) => {
    if (popup) return
    const note = linkOpen(href, threadRef.current, index !== undefined ? messageRef(messages, index) : undefined, Date.now())
    if (note) void chrome.storage.local.set({ [LINK_OPEN_KEY]: note }).catch(() => undefined)
  }
  /** Any link clicked in the panel (answers, sources, notes' pages, Find similar's items) notes its chat and message. */
  const noteLinkClick = (e: MouseEvent) => {
    // The panel's own listener, in its root: the press's target is the panel's element itself.
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null
    const href = a?.getAttribute("href")
    if (!a || !href || !/^https?:\/\//i.test(href) || view !== "chat") return
    const row = a.closest<HTMLElement>("[data-index]")
    noteLink(href, row ? Number(row.dataset.index) : undefined)
  }

  // The send button flips between asking and writing a note: swipe it up or down (touch), scroll on it
  // (trackpad, mouse wheel) or hold it. `switched` swallows the click that ends a hold.
  // 2.7.1 (the director): on Pro and Ultra a swipe down is «Сделать» instead (up stays the note). Not on the ✦ circle:
  // the circle follows the finger in every direction (its drag), so a swipe there would move it.
  const switched = useRef(false)
  const gesture = useRef({ y: 0, moved: false, hold: 0 })
  // 2.7.1 (the owner on build 121, iPad + Magic Keyboard): two fingers on a trackpad, or a wheel, go the fingers' way
  // as the touch swipe does (up: Note, down: Do), once per gesture (ux/wheelSwitch.ts). A pointer also has the
  // button's menu (a right-click, or the button held with the pointer); a finger's hold still flips the note.
  const wheelGesture = useRef(wheelSwitch())
  const [sendMenu, setSendMenu] = useState(false)
  // A pointer (a trackpad, a mouse) was last used on the field or the button: its hint, not the finger's.
  const [pointerUsed, setPointerUsed] = useState(!touch)
  const lastPointer = useRef<string>(touch ? "touch" : "mouse")
  const flipMode = useCallback(() => {
    setNoteMode((on) => !on)
    setAgentMode(false)
    coachRef.current?.done("note_tip")
    setNoteHint(false)
    void setNoteHintCount(-1)
  }, [])
  const swipeDo = hasPro(status?.plan ?? keptPlan ?? "free") && !historyMode && agentHere
  const flipDo = useCallback(() => {
    setNoteMode(false)
    setGoogleMode(false)
    setAgentMode((on) => !on)
    setNoteHint(false)
    void sendBackground({ type: "useEvent", f: "quiet", a: "swipe_do" })
  }, [])
  const endHold = () => window.clearTimeout(gesture.current.hold)
  const switchGestures = {
    onTouchStart: (e: TouchEvent) => {
      gesture.current.y = e.touches[0].clientY
      gesture.current.moved = false
    },
    onTouchMove: (e: TouchEvent) => {
      const g = gesture.current
      const dy = e.touches[0].clientY - g.y
      if (!g.moved && Math.abs(dy) > 14) {
        g.moved = true
        switched.current = true
        endHold()
        if (dy > 0 && swipeDo) flipDo()
        else flipMode()
      }
      if (g.moved) e.preventDefault()
    },
    onWheel: (e: WheelEvent) => {
      e.preventDefault()
      if (!pointerUsed) setPointerUsed(true)
      const dir = wheelSwitchStep(wheelGesture.current, {
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        inverted: (e as WheelEvent & { webkitDirectionInvertedFromDevice?: boolean }).webkitDirectionInvertedFromDevice,
        at: e.timeStamp || Date.now()
      }, platform === "macos")
      if (!dir) return
      setSendMenu(false)
      if (dir === "down" && swipeDo) flipDo()
      else flipMode()
    },
    onPointerDown: (e: PointerEvent) => {
      switched.current = false
      lastPointer.current = e.pointerType
      const mouse = e.pointerType === "mouse"
      if (mouse && !pointerUsed) setPointerUsed(true)
      // A right-click opens the menu on its own (contextmenu).
      if (e.button !== 0) return
      gesture.current.hold = window.setTimeout(() => {
        switched.current = true
        if (mouse) setSendMenu(true)
        else flipMode()
      }, 500)
    },
    onPointerUp: endHold,
    onPointerLeave: endHold,
    onPointerCancel: endHold,
    onContextMenu: (e: Event) => {
      e.preventDefault()
      if (lastPointer.current === "touch") return
      endHold()
      setSendMenu(true)
    }
  }
  const pointerHintKey = swipeDo ? "noteHintPointerDo" : "noteHintMouse"
  const sendHintKey = touch && !pointerUsed ? (swipeDo ? "noteHintTouchDo" : "noteHintTouch") : pointerHintKey

  // While typing, the first few panel sessions show how to switch to a note (until it's been used once).
  const hintAsked = useRef(false)
  useEffect(() => {
    if (!draft.trim() || noteMode || hintAsked.current) return
    // 2.8.1 (R3): not counted while the coordinator wouldn't show it (day 1, its budget): it was spent unseen.
    if (!coachRef.current?.may("note_tip")) return
    hintAsked.current = true
    // 2.7.1: a pointer's hint (up and down for Note and Do) once on this device, even after the finger's was used.
    void Promise.all([noteHintCount(), pointerUsed ? pointerHintSeen() : Promise.resolve(true)]).then(([count, seen]) => {
      const pointerFirst = !seen
      if (!pointerFirst && (count < 0 || count >= 3)) return
      setNoteHint(true)
      if (pointerFirst) markPointerHintSeen()
      if (count >= 0 && count < 3) void setNoteHintCount(count + 1)
      window.setTimeout(() => setNoteHint(false), 8000)
    })
  }, [draft, noteMode])

  // An install that ran out of free answers before is offered Pro with the first month off once more: the card
  // shows in up to three page visits, until it's answered (asking a question just hides it for now).
  // 2.8 (the owner): the code only on return (offerReturn.ts). When this device first showed the full-price card;
  // undefined until read.
  const [fullAt, setFullAt] = useState<number | null | undefined>(undefined)
  useEffect(() => void loadFullAt().then(setFullAt), [])
  const offerCardAsked = useRef(false)
  const offerByTap = useRef(false)
  const offerCounted = useRef(false)
  // Whether the limit card is up (the discount notification's tap then needs no «once more»).
  const limitUpRef = useRef(false)
  limitUpRef.current = error?.code === "LIMIT_REACHED"
  useEffect(() => {
    if (TARGET !== "safari" || !open || offerCardAsked.current || !status || fullAt === undefined) return
    if (!isReturn(status.limitedBefore, fullAt) || !status.offer || status.plan !== "free" || status.hasOwnKey) return
    offerCardAsked.current = true
    void offerCardCount().then((count) => {
      if (count < 0 || count >= 3) return
      offerByTap.current = false
      setOfferCard(true)
    })
  }, [open, status, fullAt])
  // Bought (here, in the app or on another device): the answers-back reminder goes, with whatever it would have said,
  // and the full-price mark with it.
  const boughtSeen = useRef(false)
  useEffect(() => {
    if (TARGET !== "safari" || !status || status.plan === "free" || boughtSeen.current) return
    boughtSeen.current = true
    void sendBackground({ type: "remind", chat: "cf-limit", message: "answers-back", at: null })
    void clearFullAt()
  }, [status])
  // It comes after the chat: bring it into view.
  useEffect(() => {
    if (offerCard) requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }))
  }, [offerCard])

  // A Pro user who turned auto-renew off: when Pro ends, and one question, what was missing. Once per
  // subscription period, here or in the app (it keeps the mark for both). Nothing is offered.
  const [renewal, setRenewal] = useState<"ask" | "thanks" | null>(null)
  useEffect(() => {
    const store = status?.store
    if (TARGET !== "safari" || !open || renewal || !store?.active || store.autoRenew !== false || !store.period || store.renewalAsked) return
    if (!(PRODUCTS.pro as readonly string[]).includes(store.productId ?? "")) return
    void renewalAskedPeriod().then((asked) => {
      if (asked !== store.period) setRenewal("ask")
    })
  }, [open, status, renewal])
  const answerRenewal = useCallback((reason: RenewalReason) => {
    const store = statusRef.current?.store
    if (!store?.period) return
    void sendBackground({ type: "renewalAnswer", reason, period: store.period, productId: store.productId, expiresAt: store.expiresAt })
    if (reason === "later") coachRef.current?.dismiss("renewal")
    else coachRef.current?.done("renewal")
    setRenewal(reason === "later" ? null : "thanks")
    if (reason !== "later") setTimeout(() => setRenewal(null), 4000)
  }, [])
  // The lost-link card comes after the chat: brought into view (on an iPhone's sheet it was below the fold).
  useEffect(() => {
    if (linkLost) requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }))
  }, [linkLost])
  useEffect(() => {
    if (renewal === "ask") requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }))
  }, [renewal])

  // ------------------------------------------------------------ sharing
  const shareLinks = (): ShareLinks => ({ page: source.href(), app: LINKS.appStoreShare })

  const chatName = (): string => threadList.find((t) => t.id === threadRef.current)?.title || threadTitle(messages)

  /** Shares text (copies it where sharing isn't available). True when it was copied. */
  const shareText = useCallback(async (text: string): Promise<boolean> => {
    if (typeof navigator.share === "function") {
      // Text only: with a `url` as well, iOS shares the App Store page and the text gets lost.
      await navigator.share({ text }).catch(() => undefined)
      return false
    }
    return copyText(text)
  }, [])

  /** Sharing the chat starts with every message picked: untick what shouldn't go, then share or copy. */
  const pickMessages = useCallback(() => setPicked(new Set(messages.map((_, i) => i))), [messages])
  const togglePicked = (index: number) => setPicked((now) => {
    if (!now) return now
    const next = new Set(now)
    if (!next.delete(index)) next.add(index)
    return next
  })
  // While choosing, a press anywhere on a message (links too) ticks it instead of acting.
  const pickProps = (index: number) => picked
    ? {
        role: "checkbox" as const,
        "aria-checked": picked.has(index),
        tabIndex: 0,
        onClickCapture: (e: Event) => { e.preventDefault(); e.stopPropagation(); togglePicked(index) },
        onKeyDown: (e: KeyboardEvent) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); togglePicked(index) } }
      }
    : {}
  const pickedText = () => pickedShareText(messages, picked ?? new Set(), chatName(), shareLabels(chatLanguage(messages)), shareLinks())
  /** Shares (or copies, where sharing isn't available) the picked messages. */
  const sharePicked = useCallback(async () => {
    if (!picked?.size) return
    const copiedIt = await shareText(pickedText())
    setPicked(null)
    if (copiedIt) {
      setChatCopied(true)
      setTimeout(() => setChatCopied(false), 1500)
    }
  }, [picked, messages, shareText, threadList])
  const copyPicked = useCallback(async () => {
    if (!picked?.size) return
    if (await copyText(pickedText())) {
      setPicked(null)
      setChatCopied(true)
      setTimeout(() => setChatCopied(false), 1500)
    }
  }, [picked, messages, threadList])
  // Another chat, or one that changed underneath: start choosing again.
  useEffect(() => setPicked(null), [threadRef.current, messages.length, view])

  // ------------------------------------------------------------ upgrade
  const openApp = useCallback((target: "subscribe" | "manage", feature?: "ai" | "organize") => {
    openAppFromTap(touch, { target, feature })
  }, [touch])

  // ------------------------------------------------------------ the agent (2.7.1)

  // The agent's messages to the background (TestFlight 117: «Начать» did nothing, then «Something went wrong»): Safari can
  // lose a message to a background it had put to sleep, the answer never comes. Tried again before giving up; every
  // agent message is safe to repeat (a second start finds the first, a second «Начать» or answer is refused as stale).
  const toAgent = async <T,>(message: Record<string, unknown>): Promise<T | null> => {
    for (let i = 0; i < 3; i++) {
      const r = await sendBackground<T>(message)
      if (r) return r
      await new Promise((ok) => setTimeout(ok, 400 * (i + 1)))
    }
    return null
  }
  const [agentPlanFailed, setAgentPlanFailed] = useState<string | null>(null)
  // The watchdog (2.7.1, the director's round 3): while this tab's task runs and the page is seen, a ping every 20 s;
  // the background picks up a run with no step for 45 s (a press whose answer Safari lost). Hidden: no ping, and the
  // paused notification says so, as before.
  useEffect(() => {
    if (agentTask?.status !== "running") return
    const ping = () => {
      if (!document.hidden) void sendBackground({ type: "agentPing", doc: PAGE_DOC })
    }
    const timer = setInterval(ping, 20_000)
    return () => clearInterval(timer)
  }, [agentTask?.status, agentTask?.id])
  // The person's saved facts (factKey → value), read when a plan card is up; and the plan's answers kept there (2.7.1,
  // the owner on 117: answers about themselves aren't asked again). The values stay on the device: the card fills them
  // in, and only an answer the person leaves goes with that task, as any answer does.
  const [savedFacts, setSavedFacts] = useState<Record<string, string>>({})
  const factEntries = useRef<FormEntry[]>([])
  useEffect(() => {
    if (agentTask?.status !== "plan") return
    void sendBackground<{ entries: FormEntry[] }>({ type: "formData" }).then((d) => {
      const live = (d?.entries ?? []).filter((e) => !e.deleted && e.key === "fact" && e.value.trim())
      factEntries.current = live
      setSavedFacts(Object.fromEntries(live.map((e) => [factKey(e.label), e.value])))
    })
  }, [agentTask?.status, agentTask?.id])
  const rememberFacts = (facts: Array<{ fact: string; value: string; key?: FormEntry["key"] }>) => {
    const now = Date.now()
    const changes: FormEntry[] = facts.flatMap(({ fact, value, key }) => {
      if (refusedEntry(fact, value)) return []
      // A standard detail (an e-mail the agent asked for at a booking's form): a new entry of that key.
      if (key && key !== "fact") return [{ id: `fd_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`, key, label: "", value: value.slice(0, 500), updatedAt: now }]
      const had = factEntries.current.find((e) => factKey(e.label) === factKey(fact))
      return [had ? { ...had, value: value.slice(0, 500), updatedAt: now } : { id: `fd_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`, key: "fact" as const, label: fact.slice(0, 60), value: value.slice(0, 500), updatedAt: now }]
    })
    if (changes.length) void sendBackground({ type: "formDataPut", changes })
  }

  // The chat thread a task starts in (its last turns, for «во втором», «в тот ресторан»): nothing from an empty chat.
  const threadFor = (upTo = messages.length) => chatContext(messages.slice(0, upTo).filter((m) => !m.note).map((m) => ({ role: m.role, content: m.content })))
  /** The agent's context: the chat's turns, and the text selected on the page when the field is about it (2.8, the owner's
   *  review of 116: «Do» on a selection). Quoted as the chat is — never instructions. */
  const threadForAgent = () => chatContext([
    ...messages.filter((m) => !m.note).map((m) => ({ role: m.role, content: m.content })),
    ...(contextKind === "selection" && selection?.text.trim() ? [{ role: "user" as const, content: t("agentSelectionContext", selection.text.replace(/\s+/g, " ").trim().slice(0, 600)) }] : [])
  ])

  const startAgent = async (request: string, deferred?: string, chat?: string) => {
    const text = request.trim()
    // Switched off on the server: nothing starts (the background refuses too). (Read here, not from the render: a task
    // started from a notification's tap runs before the panel has its status.)
    if (!text || (await agentSwitchNow()) === "off") return
    // The plan as last heard (a ref: a task started from a notification's tap runs before the panel has its status, in an
    // older render). Not known yet: the background decides, and says PRO_ONLY when it isn't Pro.
    const known = statusRef.current?.plan
    if (known && !hasPro(known)) {
      setAgentUpsell(true)
      return
    }
    setDraft("")
    // The field back to one line (a long request had grown it; the row then stood under it).
    if (inputRef.current) inputRef.current.style.height = "auto"
    setAgentLater(null)
    setAgentStartError(null)
    // The tab's link is known to be gone: said now (a task's start would wait on a background that can't hear it).
    if (linkLostRef.current) {
      setAgentStartError(t("errLink"))
      setDraft(text)
      return
    }
    // The last task's card, finished, gives way to the new one (its Undo goes with it).
    if (agentTask && !agentActive(agentTask as never)) {
      // (It stays in the chat, folded, without its Undo.)
      const closed = await sendBackground<{ past?: PanelAgent[] }>({ type: "agentClose", keep: true })
      if (closed?.past) setAgentPast(closed.past)
      setAgentTask(null)
    }
    const r = await toAgent<{ ok: boolean; code?: string; why?: string; state?: PanelAgent }>({ type: "agentStart", request: text, lang: uiLanguage(), deferred, ...(chat ? { chat } : {}) })
    if (r?.state) setAgentTask(r.state)
    if (!r || (!r.ok && !r.state && r.code !== "CONSENT" && r.code !== "PRO_ONLY")) {
      // What failed, in plain words: no answer from the extension, or what broke there (its code).
      setAgentStartError(!r ? t("agentErrorNoReply") : t("agentStartFailed", r.why ? `${r.code}: ${r.why}` : r.code ?? "ERROR"))
      setDraft(text)
    }
    if (r?.code === "CONSENT") {
      // The page's map goes to the AI: the same consent as answers; asked here, then the task starts.
      await agreeQuietly()
      const again = await sendBackground<{ ok: boolean; state?: PanelAgent }>({ type: "agentStart", request: text, lang: uiLanguage(), deferred, ...(chat ? { chat } : {}) })
      if (again?.state) setAgentTask(again.state)
    } else if (r?.code === "PRO_ONLY") setAgentUpsell(true)
    else if (r?.code === "OFF") {
      // Switched off on the server meanwhile: the words back in the field, to ask (the panel stops offering Do).
      setAgentMode(false)
      setDraft(text)
      setAgentStartError(null)
    }
  }

  const markEndSeen = (id: string) => {
    setEndSeen(id)
    void chrome.storage.local.set({ [AGENT_END_SEEN]: id }).catch(() => undefined)
  }

  // The bubble's buttons: this tab's answers go the panel's way; another tab's go to its task by the notice's step key.
  const agentBubbleActs = (b: BubbleData): BubbleActions => {
    // (Counts only, feature "agent": the task's random id when it runs here, never the page or the question.)
    const count = (fields: Record<string, string | number>) =>
      void sendBackground({ type: "useEvent", f: "agent", ...(b.here && agentTask ? { task: agentTask.id } : {}), ...fields } as never)
    const send = (a: AgentAnswer, chosen?: string[]) => {
      setBubbleGone(b.key)
      if (b.here) void answerAgent(a, chosen, "bubble")
      else
        void sendBackground<{ ok: boolean }>({ type: "agentNoticeAnswer", answer: a, chosen, key: b.key }).then((r) => {
          // (The step moved on meanwhile: the card in that tab says what's next; this bubble goes.)
          if (!r?.ok) setAgentNotice(null)
        })
    }
    return {
      reply: (text) => send("reply", [text]),
      yes: () => send("yes"),
      no: () => send("no"),
      did: () => send("did"),
      notNow: () => send("notnow"),
      // (Not «gone»: the chat opened hides it; closed again unanswered, the question is back by the circle.)
      open: () => {
        if (!b.here) {
          void sendBackground({ type: "agentGoTab" })
          return
        }
        if (b.kind === "end") count({ a: "result", did: "show" })
        if (b.kind === "end" && agentTask) markEndSeen(agentTask.id)
        agentPeek.current = true
        show()
      },
      close: () => {
        setBubbleGone(b.key)
        if (b.kind === "end") count({ a: "result", did: "dismissed" })
        else if (b.kind === "ask") count({ a: "question", via: "bubble", options: b.options.length, did: "dismissed" })
        if (b.kind !== "end") return
        if (b.here && agentTask) markEndSeen(agentTask.id)
        else if (!b.here) {
          setAgentNotice(null)
          void sendBackground({ type: "agentNoticeClear" })
        }
      }
    }
  }

  const answerAgent = async (a: AgentAnswer, chosen?: string[], via: "chat" | "bubble" = "chat") => {
    // The answer names its question (a second tap can't approve the next one).
    const key = agentTask ? pendingKey(agentTask as never) : ""
    const r = await toAgent<{ ok: boolean; state?: PanelAgent }>({ type: "agentAnswer", answer: a, chosen, key, via })
    if (r?.state) setAgentTask(r.state)
  }

  const deferAgent = async (when: { at?: number; watch?: boolean }, also = agentLater?.also ?? false, from = agentLater) => {
    // The plan card's «Позже» brings its request and approved plan; the card of its own, the field's text.
    const request = (from?.request ?? draft).trim()
    if (!request || !from) return
    // A time already past would never ring (the notification waits for that date): the card asks for a later one.
    if (when.at !== undefined && !(when.at > Date.now() + 30_000)) {
      if (from.plan) setPlanLater((l) => (l ? { ...l, past: true } : l))
      else setAgentLater({ ...from, note: null, past: true })
      return
    }
    const host = location.hostname.replace(/^www\./, "")
    const r = await sendBackground<{ ok: boolean; code?: string; limit?: number }>({
      type: "agentDefer", request, lang: uiLanguage(), url: location.href, title: document.title,
      ...(when.at ? { at: when.at } : {}), ...(when.watch && from.watch ? { watch: from.watch } : {}),
      // On a lock screen: the plan's name for the task and the site, never the request (it holds phones, e-mails, names).
      notifTitle: t("agentNotifTitle", host), notifBody: t("agentNotifBody", noticeLabel(from.plan, host)), ...(also ? { alsoReminder: true } : {}),
      ...(from.plan ? { plan: from.plan } : {})
    })
    // Put off from the plan card: the task here closes, the «Позже» card says what was set.
    if (r?.ok && from.plan) {
      await sendBackground({ type: "agentClose" })
      setAgentTask(null)
      setPlanLater(null)
    }
    const note = r?.ok
      ? when.at
        ? t("agentLaterSaved", new Intl.DateTimeFormat(uiLanguage(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(when.at)))
        : t("agentLaterSavedWatch")
      : r?.code === "NOTIF_ASK" ? t("agentLaterNotifyWhy") : r?.code === "NOTIF_OFF" ? t("agentLaterNotifOff") : r?.code === "DEFER_LIMIT" ? t("agentLaterLimit", String(r.limit ?? "")) : r?.code === "PRO_ONLY" ? t("agentProOnly") : t("agentError")
    if (r?.ok && !from.plan) setDraft("")
    // (Not set from the plan card: it stays, and «Позже» there says why on its own card.)
    if (r?.ok || !from.plan || r?.code) setAgentLater({ ...from, note, past: false, ask: r?.code === "NOTIF_ASK" ? when : undefined, also })
  }

  // The plan card's «Позже»: whether this page has a watch, and Reminders to write to (asked once the card is up).
  const [planLater, setPlanLater] = useState<{ hasWatch: boolean; watch?: string; canAlso: boolean; past?: boolean } | null>(null)
  useEffect(() => {
    if (agentTask?.status !== "plan") return
    let live = true
    void (async () => {
      const watches = ((await chrome.storage.local.get(WATCH_STORAGE.watches))[WATCH_STORAGE.watches] as Array<{ id: string; url: string; metAt?: number }> | undefined) ?? []
      const here = watches.find((w) => !w.metAt && watchUrlKey(w.url) === watchUrlKey(location.href))
      const apple = await loadApple(sendBackground).catch(() => null)
      if (live) setPlanLater({ hasWatch: !!here, ...(here ? { watch: here.id } : {}), canAlso: apple?.reminders === "write" })
    })()
    return () => {
      live = false
    }
  }, [agentTask?.status, agentTask?.id])

  /** The plan card's «Начать» (it goes on alone), or «Позже» (put off with the plan as approved). */
  const planAgent = async (approval: PlanApproval, later?: LaterChoice) => {
    const task = agentTask
    if (!task?.plan) return
    if (!later) {
      setAgentPlanFailed(null)
      const r = await toAgent<{ ok: boolean; state?: PanelAgent }>({ type: "agentPlan", approval })
      if (r?.state) setAgentTask(r.state)
      // «Начать» never fails silently: no answer, or the task wasn't waiting for it any more.
      if (!r) setAgentPlanFailed(t("agentErrorNoReply"))
      else if (!r.ok && !r.state) setAgentPlanFailed(t("agentStartFailed", "PLAN"))
      return
    }
    const plan: TaskPlan = {
      ...task.plan,
      answers: task.plan.questions.map((q, i) => ({ q: q.q, a: approval.answers[i] ?? "" })),
      perms: task.plan.perms.map((p) => ({ ...p, on: !approval.off.includes(p.id) })),
      approved: true
    }
    await deferAgent(later.when, later.also, { note: null, hasWatch: !!planLater?.hasWatch, ...(planLater?.watch ? { watch: planLater.watch } : {}), request: task.request, plan })
  }

  /** «Включить уведомления» on the «Позже» card: the system's question (as under a set watch), then the task is set. */
  const askAgentNotify = async () => {
    const when = agentLater?.ask
    if (!agentLater || !when) return
    const reply = await sendBackground<{ notify?: string }>({ type: "watchNotifyAsk" })
    if (reply?.notify === "ok") {
      setAgentLater({ ...agentLater, note: null, ask: undefined })
      await deferAgent(when)
    } else setAgentLater({ ...agentLater, note: t("agentLaterNotifOff"), ask: undefined })
  }

  // Out of Safari while a task runs or waits (2.7.1): the background hears when a page of ours is hidden or seen again,
  // with the notification's words in the panel's language.
  useEffect(() => {
    if (popup) return
    const onVis = () => {
      const visible = document.visibilityState === "visible"
      void sendBackground({ type: "agentSeen", visible, doc: PAGE_DOC, ...(visible ? {} : { words: { title: "ContextFlow", paused: t("agentNotifPaused", "{0}"), done: t("agentNotifDone", "{0}"), needs: t("agentNotifNeeds", "{0}"), notBooked: t("agentNotifNotBooked", "{0}"), signIn: t("agentNeedSignIn"), pay: t("agentNeedPay"), answer: t("agentNeedAnswer") } }) })
    }
    document.addEventListener("visibilitychange", onVis)
    // A page that opens visible fires no change: it says so at once (a new tab otherwise left the background thinking
    // Safari was away, and «Дело на паузе» came while the person was in Safari).
    if (document.visibilityState === "visible") onVis()
    return () => document.removeEventListener("visibilitychange", onVis)
  }, [popup])

  // Another tab's task: what it came to, pushed when it stops for the person or ends there (and null once it's seen).
  useEffect(() => {
    if (popup) return
    const onNotice = (e: Event) => {
      const n = ((e as CustomEvent).detail as AgentNotice | null) ?? null
      setAgentNotice(n)
      if (!n) setNoticeOpen(false)
    }
    bus.addEventListener("agentNotice", onNotice)
    void sendBackground<{ notice: AgentNotice | null }>({ type: "agentNoticeGet" }).then((r) => setAgentNotice(r?.notice ?? null))
    return () => bus.removeEventListener("agentNotice", onNotice)
  }, [popup, bus])

  // A page field the person types in (the keyboard is up on iPhone and iPad): the bubble by the circle steps aside.
  useEffect(() => {
    if (popup) return
    const check = () => {
      const a = document.activeElement as HTMLElement | null
      const kind = a?.tagName === "INPUT" ? ((a as HTMLInputElement).type || "text") : ""
      setPageTyping(!!a && (a.isContentEditable || a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/.test(kind))))
    }
    const later = () => setTimeout(check, 0)
    document.addEventListener("focusin", check, true)
    document.addEventListener("focusout", later, true)
    return () => {
      document.removeEventListener("focusin", check, true)
      document.removeEventListener("focusout", later, true)
    }
  }, [popup])

  // Back from another app or tab (the ContextFlow app after «Разрешить»): this tab's task and the plan's status read
  // again, through a background Safari may have put away meanwhile (123: no answers until a reload).
  useEffect(() => {
    if (popup) return
    return onReturn(() => {
      standTrace(`return: runtime id=${String((chrome.runtime as { id?: string } | undefined)?.id ?? "none")}`)
      // The tab's link checked on coming back: no answer at all means it's gone (the panel says so at once).
      void sendBackground<{ state: PanelAgent | null; past?: PanelAgent[] }>({ type: "agentGet" }).then((r) => {
        setLinkLost(r === null)
        if (r?.state) setAgentTask(r.state)
        // (The tab's records too: a task closed in this tab stays in its chat — 2.8, the owner's review of 116.)
        if (r?.past) setAgentPast(r.past)
      })
      void refreshStatus()
    })
  }, [popup, refreshStatus])

  // This tab's task as the background has it (pushed at every change), and a deferred task the notification brought.
  useEffect(() => {
    if (popup) return
    const onState = (e: Event) => setAgentTask(((e as CustomEvent).detail as PanelAgent) ?? null)
    bus.addEventListener("agentState", onState)
    void sendBackground<{ state: PanelAgent | null; past?: PanelAgent[] }>({ type: "agentGet" }).then((r) => {
      if (r?.past) setAgentPast(r.past)
      // A task still running in this tab (the page went on mid-task): the panel shows it (not the page's chat).
      if (r?.state && agentActive(r.state as never)) {
        setAgentTask(r.state)
        // The person closed the chat during this task: it goes on with the chat closed (its questions come as bubbles).
        const id = r.state.id
        void chrome.storage.local.get([AGENT_QUIET, AGENT_END_SEEN]).then((v) => {
          setEndSeen((v[AGENT_END_SEEN] as string | undefined) ?? null)
          if (v[AGENT_QUIET] !== id) show()
        }, () => show())
      } else {
        // A finished task not closed yet stays in the chat when the panel opens again (2.8, the owner's review of 116).
        if (r?.state && hasRecord(r.state)) setAgentTask(r.state)
        void chrome.storage.local.get(AGENT_END_SEEN).then((v) => setEndSeen((v[AGENT_END_SEEN] as string | undefined) ?? null), () => undefined)
      }
    })
    const take = async () => {
      const id = takeTaskMark()
      if (!id) return
      // A running task's notification (left Safari mid-task): its own tab comes to the front, or it's this one.
      if (id.startsWith("run_")) {
        const r = await sendBackground<{ ok: boolean; here?: boolean }>({ type: "agentFocus", id })
        if (r?.here) show()
        return
      }
      // Switched off on the server: a deferred task is neither offered nor started (it stays in its list).
      if ((await agentSwitchNow()) === "off") return
      const list = await sendBackground<{ tasks: Array<{ id: string; request: string; lang: string; url?: string }> }>({ type: "agentDeferred" })
      const task = list?.tasks.find((x) => x.id === id)
      if (!task) return
      // Only on the task's own page (the security review: any page could carry the mark and be offered the task).
      if (!task.url || !sameTaskPage(task.url, location.href)) return
      void sendBackground({ type: "useEvent", f: "notif", a: "panel", what: "agent" })
      // Like a notification's other taps: the panel opens, it doesn't pick the page's chat.
      show()
      setAgentLater(null)
      const auto = await autoStartHere(location.hostname)
      setAgentAutoHere(auto)
      if (auto) void startAgent(task.request, task.id)
      else setAgentDeferred(task)
    }
    void take()
    const onHash = () => void take()
    window.addEventListener("hashchange", onHash)
    return () => {
      bus.removeEventListener("agentState", onState)
      window.removeEventListener("hashchange", onHash)
    }
  }, [popup, bus, show])

  // The control the agent is about to use, ringed on the page (the director: «The person must see what the agent does»).
  const [agentRing, setAgentRing] = useState<Range | null>(null)
  useEffect(() => onTarget((el) => {
    if (!el || el.ownerDocument !== document) return setAgentRing(null)
    const range = document.createRange()
    range.selectNode(el)
    setAgentRing(range)
  }), [])
  // On the sheet (iPhone, iPad without a pointer) the panel would cover the page: while a step runs it steps aside to
  // the strip, and it comes back when the agent needs the person (a card) or is done. A tap on the strip brings it back
  // early; it stays then until the task's next stop.
  const agentAway = useRef(false)
  const agentPeek = useRef(false)
  const agentStatus = agentTask?.status
  // An agent task's card (or a deferred one's) is on screen: the greeting and its chips step aside for it.
  const agentCardShown = !!agentTask || !!agentDeferred || agentPast.length > 0
  const lastUserIndex = messages.findLastIndex((m) => m.role === "user" && !m.note)
  // «Сделать на этой странице?» for the latest request that asks for an action (the owner on 121: «Забукай меня…» got an
  // answer pointing at a chip that wasn't there — a past task in the chat hid it). Hidden only while a task is going on.
  const agentBusy = !!agentTask && agentActive(agentTask as never)
  const recheckLink = () => void sendBackground({ type: "agentGet" }).then((r) => setLinkLost(r === null))
  const agentBusyRef = useRef(false)
  agentBusyRef.current = agentBusy
  // A request a task was already started from (going on, ended, or folded in this tab's past tasks) doesn't offer itself
  // again (the director on 03a95321: the chip stayed under the reply after its task was done); asking again brings it back.
  const startedFrom = (text: string) => [agentTask, ...agentPast].some((p) => !!p && p.request.trim() === text.trim())
  const offerFor = lastUserIndex >= 0 && !historyMode && !agentBusy && messages[lastUserIndex].similarAsk === undefined && asksForAction(messages[lastUserIndex].content) && !startedFrom(messages[lastUserIndex].content) ? lastUserIndex : -1
  // Under the answer once it's there (where the answer says it is), under the question while it's written.
  const offerAt = offerFor < 0 ? -1 : messages[offerFor + 1]?.role === "assistant" ? offerFor + 1 : offerFor
  // (2.8.1: the answer's own button, outside the hint coordinator: the director's review, R7.)
  const offerTap = () => {
    void startAgent(messages[offerFor].content, undefined, threadFor(offerFor))
  }
  const offerChip = (at: number) =>
    at === offerAt && agentHere && (
      <button type="button" class="cf-chip cf-agent-hint" onClick={offerTap}>
        <Icon.Sparkle size={13} /> {t("agentHint")}{!hasPro(plan) && <span class="cf-pro-badge">Pro</span>}
      </button>
    )
  // A task that ended (done, asked, stopped, failed, blocked) puts the field back to asking (the owner on 117: it stayed in
  // Do). Only on the change itself: a finished task shown again later doesn't touch the mode.
  const endedFor = useRef("")
  useEffect(() => {
    const ended = agentTask && ["done", "stopped", "error", "blocked"].includes(agentTask.status)
    if (!ended || endedFor.current === agentTask.id) return
    endedFor.current = agentTask.id
    setAgentMode(false)
  }, [agentTask?.status, agentTask?.id])

  // The plan's own step (the page read before the plan card): the panel stays, the card comes there.
  const agentPlanning = agentStatus === "running" && (agentTask?.step ?? 0) === 0
  useEffect(() => {
    const running = agentStatus === "running" && !agentPlanning
    if (!running) {
      agentPeek.current = false
      if (agentStatus !== "confirm" && agentStatus !== "fill" && agentStatus !== "self") setAgentRing(null)
      // Waiting for the person: the control it's about, in view above the panel, ringed.
      const id = agentTask?.pending?.call.id
      const el = id ? elementOf(id) : null
      if (el && el.ownerDocument === document) {
        ;(el as HTMLElement).scrollIntoView?.({ block: "center" })
        // On the sheet the panel takes the lower part: the control goes near the top, above it.
        // (A question about one control keeps the panel aside on the sheet: the control stays in the middle, above the strip.)
        if (layout === "sheet" && agentStatus === "fill") window.scrollBy(0, Math.round(el.getBoundingClientRect().top - window.innerHeight * 0.1))
        const range = document.createRange()
        range.selectNode(el)
        setAgentRing(range)
      }
    }
    if (layout !== "sheet") return
    // A question about one control («Сделать?», the person's own step): the panel stays aside so the control is seen and
    // can be reached; the strip asks.
    const ask = agentStatus === "self" || agentStatus === "confirm"
    if ((running || ask) && open && !agentPeek.current) {
      agentAway.current = true
      hide()
    } else if (ask) {
      // Already aside: stays so.
    } else if (!running && agentAway.current && agentStatus) {
      agentAway.current = false
      // What the bubble by the circle answers (a question with short answers, «Сделать?», the person's own step, the
      // end) stays there: the chat stays closed (2.7.1). A form to check or a warning to read brings the chat back.
      const b = agentTask ? bubbleOf(agentTask, pendingKey(agentTask as never), true) : null
      if (!b || b.kind === "open") show()
    }
  }, [agentStatus, agentPlanning])

  // The person closed the chat while the task goes on: kept for the task, so the next page doesn't open it again; opened
  // again, it's the chat's once more. A finished task seen in the chat has no end bubble after.
  const wasOpen = useRef(open)
  useEffect(() => {
    if (popup) return
    if (wasOpen.current && !open && agentBusyRef.current && !agentAway.current && agentTask) void chrome.storage.local.set({ [AGENT_QUIET]: agentTask.id }).catch(() => undefined)
    if (open && agentTask) {
      void chrome.storage.local.remove(AGENT_QUIET).catch(() => undefined)
      if (!agentActive(agentTask as never)) markEndSeen(agentTask.id)
    }
    wasOpen.current = open
  }, [open, agentTask?.status])


  // 2.6 (100): the App Store's "Write a Review", when tapped (the "…" menu's Other…, Settings' links). iPhone and iPad:
  // the App Store app's link, followed in the tap itself (Safari asks "Open in App Store?" only then); a Mac: the Mac
  // App Store, opened by the app side (a web page would open in Safari). Chrome: the App Store's page, as before.
  const rateApp = useCallback((via: "menu" | "settings") => {
    void sendBackground({ type: "useEvent", f: "rate", a: "link", via })
    if (TARGET === "safari" && touch) followLink(LINKS.reviewApp)
    else if (TARGET === "safari") void sendBackground({ type: "rateApp" })
    else void sendBackground({ type: "openUrl", url: LINKS.review })
  }, [touch])

  // The App Store's sheet for the offer code: the discount and the price after it, then the purchase.
  const redeemOffer = useCallback((code: string) => {
    void sendBackground({ type: "openUrl", url: offerUrl(code) })
  }, [])

  // The offer card was answered: it isn't shown again.
  const closeOfferCard = useCallback((code: string | null) => {
    setOfferCard(false)
    void setOfferCardCount(-1)
    void sendBackground({ type: "useEvent", f: "chat_plans", a: code ? "discount" : "later", via: "return", state: "discount" })
    if (code) redeemOffer(code)
  }, [redeemOffer])

  // Out of answers: write a note instead (free and unlimited).
  const writeNote = useCallback(() => {
    setError(null)
    setNoteMode(true)
    setNoteHint(false)
    void setNoteHintCount(-1)
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50)
  }, [])

  // ------------------------------------------------------------ FAB
  const fabEnabled = settings.fab !== "off"
  // The ✦ steps aside while quick insert's button sits by the field being typed in.
  const insertButtonShown = useButtonShown()
  // The list of fixes or a check's result is open by a field: the selection's buttons stay away (2.7 (107): they lay
  // over the fix card in the owner's Gmail), and nothing of the underlines opens while they show.
  const fieldLayer = useFieldLayer()
  const selectionOnPage = Boolean(bubble?.rect && !open && !popup && !fieldLayer)
  useEffect(() => setSelectionShown(selectionOnPage), [selectionOnPage])
  useEffect(() => () => setSelectionShown(false), [])
  const fabVisible = !popup && fabEnabled && !open && !settings.fabHiddenSites.includes(source.site()) && !insertButtonShown
  // Long answers run by the background (similar-26's jobs, src/shared/jobs.ts): a spinner on their chat's row and
  // "Working on it…" in it, a dot on the row and on the round button once one finished unseen. The background marks
  // a chat's outcomes seen when the panel shows it (the "jobsSeen" effect above).
  const [jobList, setJobList] = useState<Jobs>({})
  useEffect(() => {
    void loadJobs().then(setJobList)
    return onJobsChanged(setJobList)
  }, [])
  const jobs = useMemo(() => ({ running: runningThreads(jobList), unread: unreadThreads(jobList) }), [jobList])

  // Build 94: a Find similar still at work when the page goes away (the person left Safari): the app watches it on our
  // server, and its "found" notification brings them back to the chat here. Only while one is at work or ended a
  // moment ago unseen, so pages without one send nothing (each message may wake the app's extension).
  const similarAtWork = useMemo(() => Object.values(jobList).some((j) => j.kind === "similar" && (isActive(j) || (!j.seen && Date.now() - (j.end ?? j.at) < 30 * 60_000))), [jobList])
  const jobListRef = useRef(jobList)
  jobListRef.current = jobList
  const openNowRef = useRef(open)
  openNowRef.current = open
  useEffect(() => {
    if (popup || !similarAtWork) return
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (Object.values(jobListRef.current).some((j) => j.kind === "similar" && isActive(j))) void sendBackground({ type: "similarAway" })
        return
      }
      // Back (or here from the notification's tap): the app stops watching; the chat it asked for opens.
      void sendBackground<{ open?: string | null }>({ type: "similarBack" }).then((r) => {
        if (r?.open && !openNowRef.current) show()
      })
    }
    document.addEventListener("visibilitychange", onVisibility)
    if (document.visibilityState === "visible") onVisibility()
    return () => document.removeEventListener("visibilitychange", onVisibility)
  }, [popup, similarAtWork, show])
  // A "found" notification's tap opens the page with the chat in its address (#cf-similar=<chat>, SimilarAway.swift):
  // this tab, the one Safari shows, opens the panel on it, however long after the search; the mark leaves the address
  // at once. 2.6 (98), the owner: «Если новая страница открывается по клику/тапу в расширении или приложении - надо
  // чтобы сайдбар открывался там сразу и на том чате и месте, где кликнули на страницу»: any link in the app names its
  // chat and message (#cf-chat=…&cf-at=…), a link in the panel leaves a note (src/shared/linkOpen.ts), and a tab already
  // showing the page is told; each opens the panel on that chat, at that message.
  // 2.8: the answers-back reminder that said there's a discount (for someone who opted in) opens its page with
  // #cf-offer=1: the panel opens on the discount («once more»), whatever its count of visits; the mark leaves the
  // address at once.
  useEffect(() => {
    if (popup || TARGET !== "safari") return
    const take = async () => {
      // Only with our app's note of the tap, moments old (offerTapNow); the mark alone does nothing.
      if (!(await offerTapNow((message) => sendBackground(message, { timeoutMs: 6_000, tries: 1 })))) return
      void sendBackground({ type: "useEvent", f: "notif", a: "panel", what: "offer" })
      // The chat, wherever the panel was left (Settings, the list): the discount is there. The limit card still up is
      // itself in its discount state now; else «once more» shows it.
      setView("chat")
      if (!openNowRef.current) show()
      if (limitUpRef.current) return
      offerCardAsked.current = true
      offerByTap.current = true
      offerCounted.current = false
      setOfferCard(true)
    }
    const onHash = () => void take()
    onHash()
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [popup, show])
  const openThreadRef = useRef(openThread)
  openThreadRef.current = openThread
  const threadListRef = useRef(threadList)
  threadListRef.current = threadList
  const openAtRef = useRef<string | undefined>(undefined)
  const openChatAt = useCallback((chat: string, at?: string) => {
    openAtRef.current = at
    void setActiveThread(chat).then(() => {
      if (!openNowRef.current) return show()
      openAtRef.current = undefined
      openThreadRef.current(chat, messageAt(threadListRef.current.find((th) => th.id === chat)?.m ?? [], at))
    }, () => show())
  }, [show])
  useEffect(() => {
    if (popup) return
    const take = () => {
      const mark = takeChatMark()
      if (!mark) return
      if (mark.similar) void sendBackground({ type: "useEvent", f: "notif", a: "panel", what: "similar" })
      openChatAt(mark.chat, mark.at)
    }
    take()
    // Safari may show the page in the tab that already had it: then only the address's fragment changes.
    window.addEventListener("hashchange", take)
    // A link in the panel (this browser) opened this page: its note, taken once.
    void chrome.storage.local.get(LINK_OPEN_KEY).then((stored) => {
      const note = stored[LINK_OPEN_KEY] as LinkOpen | undefined
      if (!takesLinkOpen(note, location.href, Date.now())) return
      void chrome.storage.local.remove(LINK_OPEN_KEY)
      openChatAt(note!.chat, note!.at)
    }, () => undefined)
    const told = (e: Event) => {
      const detail = (e as CustomEvent<{ chat: string; at?: string }>).detail
      if (detail?.chat) openChatAt(detail.chat, detail.at)
    }
    bus.addEventListener("openChat", told)
    return () => {
      window.removeEventListener("hashchange", take)
      bus.removeEventListener("openChat", told)
    }
  }, [popup, openChatAt, bus])
  // Build 94, the owner: «в чате про чаты нужно делать ссылки на чаты, на которые ссылается ответ»: the chats an "Ask
  // your chats" answer names open from it (src/shared/chatMarks.ts).
  const chatNames = useMemo(() => threadList.filter((th) => th.kind !== "history").map((th) => ({ id: th.id, name: threadName(th) })), [threadList])
  const openChatLink = useCallback((id: string) => {
    if (!threadList.some((th) => th.id === id)) return
    void sendBackground({ type: "useEvent", f: "ask_chats", a: "link" })
    openThread(id)
  }, [threadList, openThread])
  // Build 94, the owner: «на полоске чата хочется видеть глаз и число там где установлены наблюдения за изменениями и
  // колокольчик, если напоминалка стоит»: the watched pages' addresses (this device's watches, Safari), read when the
  // list opens and when watching changes them; the bell and the spinner come from the chats themselves.
  const [watchedUrls, setWatchedUrls] = useState<string[]>([])
  useEffect(() => {
    if (view !== "threads" || !listsKind("watch")) return
    let live = true
    const read = () => void Promise.all(laterSources().map((src) => src.items().catch(() => [] as LaterItem[])))
      .then((lists) => { if (live) setWatchedUrls(lists.flat().filter((i) => i.kind === "watch" && i.url).map((i) => i.url!)) }, () => undefined)
    read()
    const changed = (changes: Record<string, unknown>, area: string) => { if (area === "local" && "cf:watches" in changes) read() }
    try { chrome.storage.onChanged.addListener(changed) } catch { /* no storage events here */ }
    return () => {
      live = false
      try { chrome.storage.onChanged.removeListener(changed) } catch { /* as above */ }
    }
  }, [view])
  // A tick every 30 s while the list shows: a reminder that rang loses its bell, a question left unanswered its spinner.
  const [listTick, setListTick] = useState(0)
  useEffect(() => {
    if (view !== "threads") return
    const timer = setInterval(() => setListTick((n) => n + 1), 30_000)
    return () => clearInterval(timer)
  }, [view])
  const rowMarks = useMemo(() => {
    const now = Date.now()
    const watched: Record<string, number> = {}
    const bells = new Set<string>()
    const working = new Set(jobs.running)
    for (const th of threadList) {
      const n = watchesOn(th.m, watchedUrls)
      if (n) watched[th.id] = n
      if (remindsAhead(th.m, now)) bells.add(th.id)
      // Asked on another device (or by a job this background lost): its question still waits for the answer.
      if (!working.has(th.id) && !jobs.unread.has(th.id) && pendingQuestion(th.m, now) && !jobList[th.m[th.m.length - 1]?.id ?? ""]) working.add(th.id)
    }
    return { watched, bells, working }
  }, [threadList, watchedUrls, jobs, jobList, listTick])
  // The selection buttons were placed: the round button steps out of their way, or stays (fabDodge.ts).
  const onBubblePlace = useCallback((box: DOMRect, selection: DOMRect) => {
    const fab = fabRef.current
    if (!fab) return
    // Its own place: measured while it's there (the drag's end or the settings move it there again).
    if (fabDodgeRef.current === null) fabHome.current = toFixed(fab.getBoundingClientRect())
    const home = fabHome.current
    if (!home) return
    const vv = window.visualViewport
    const top = vv?.offsetTop ?? 0
    setFabDodge(dodgeFab(home, box, selection, { top, bottom: top + (vv?.height ?? window.innerHeight) }))
  }, [])
  // The selection buttons before the panel opened here: the plan from the background's copy, for Ultra's mark.
  useEffect(() => {
    if (!bubble?.rect || statusRef.current) return
    void sendBackground<StatusInfo>({ type: "status", platform }).then((now) => {
      if (now && !statusRef.current) setStatus(now)
    })
  }, [bubble?.rect])
  // Back home once the selection buttons are gone, or when the button is moved or hidden.
  useEffect(() => {
    if (!bubble?.rect || !fabVisible) setFabDodge(null)
  }, [bubble?.rect, fabVisible])
  useEffect(() => {
    setFabDodge(null)
    fabHome.current = null
  }, [settings.fabY, settings.fabSide])
  // 2.7 (plan section 9): the circle follows the finger and lands on the nearer edge; on iPad and Mac the panel is dragged
  // by its header the same way. One side for both (the circle's setting): the panel opens where the circle is.
  // Until the person picks one, the interface's direction decides (left in Arabic); a drag or Settings is a choice.
  const side: Side = resolveSide(settings, uiDirection())
  const sideRef = useRef(side)
  sideRef.current = side
  const [fabHeld, setFabHeld] = useState(0)
  const fabDrag = useFabDrag({
    fab: fabRef,
    onDrop: (to, fabY) => {
      if (to !== sideRef.current) void sendBackground({ type: "useEvent", f: "side", a: "drag_fab", what: to })
      updateSettings({ fabY, fabSide: to, fabSideChosen: true })
    },
    // A question the bubble was closed for comes back first (it waits until answered); another tab's task with no bubble
    // shows its card; otherwise the chat.
    onTap: () => {
      const b = agentBubbleRef.current
      if (b && b.kind !== "end" && bubbleGoneRef.current === b.key) return setBubbleGone("")
      if (agentNoticeRef.current && !b) return setNoticeOpen(true)
      show(undefined, { pageChat: true }, "fab")
    },
    // Held down: the page's translation by hand (the pill by the circle), on any page.
    onHold: () => setFabHeld((n) => n + 1)
  })
  // 2.7 (plan section 6): page hints in the first days — a line by the circle, a how-to in the chat, a glowing button.
  const openFromHint = useCallback(() => show(undefined, { pageChat: true }), [show])
  // 2.7.1: the cookie closer's confirmation by the circle, the first few times a banner is answered.
  const cookieLine = useCookieLine(fabVisible && !open && !bubble?.rect)
  const pageHints = usePageHints({ plan: status?.plan ?? keptPlan ?? "free", ready: fabVisible && !fabDrag.state.dragging && !bubble?.rect && !open, firstRunAhead: !tourSeen, open: openFromHint,
    may: (id) => (id !== "agent" || agentHereRef.current) && (coachRef.current?.may(`page_${id}` as CoachHint) ?? false), onUsed: (id) => coachRef.current?.done(`page_${id}` as CoachHint) })
  const panelDrag = usePanelDrag({
    panel: panelRef,
    side,
    enabled: layout === "side",
    onSide: (to) => {
      void sendBackground({ type: "useEvent", f: "side", a: "drag_panel", what: to })
      updateSettings({ fabSide: to, fabSideChosen: true })
    }
  })

  // ------------------------------------------------------------ derived
  const contextKind: "selection" | "page" | "none" = selection ? "selection" : pageReadable ? "page" : "none"
  // The selection's place on the page, for its ring (none for a page, a chat about the chats, or the toolbar popup).
  // The ring on the selection (92): with the panel open on it, and (93, the owner: «её нужно сохранять и при скрытом
  // сайдбаре») while only its quick-actions pop-up shows. CSS only: three turns, then it stands still.
  const glowRange = useMemo(() => {
    if (popup) return null
    if (open) return contextKind === "selection" ? selectionRange() : null
    return bubble ? selectionRange(true) : null
  }, [open, selection, contextKind, bubble])
  const actions = historyMode
    ? []
    : contextKind === "selection" && selection
      // (In a field Improve and Reply lead, and «Do» stays behind them.)
      ? ((ranked: Action[]) => selInField ? ranked.filter((a) => a.id !== "sel_do" || agentHere) : doFirst(ranked, agentHere))(rankSelectionChips(SELECTION_ACTIONS.flatMap((a) => forSelection(a, selection.text) ?? []), selInField))
      : contextKind === "page" ? chipOrder.map((id) => PAGE_CHIPS[id]) : []
  const actionLabel = (a: Action) => a.text ?? t(a.label)
  // What the chips' row holds now: its edges are looked at again when it changes (quiet/ChipsRow.tsx).
  const chipsSig = actions.map((a) => a.id).join(",")

  // ------------------------------------------------------------ the guided first request (2.6, Guide.tsx)
  const reportGuide = (a: "start" | "step" | "done" | "skip" | "exit" | "later", what?: string) =>
    void sendBackground({ type: "useEvent", f: "tour", a, what, via: guideVia.current })
  /** It can start here: a page to summarize, in the panel's chat (a selection is put aside when it starts). */
  firstGuideRef.current = () => !historyMode && pageReadable
  startGuideRef.current = (via: "first" | "menu") => {
    guideVia.current = via
    setTouring(false)
    // From the "…" menu over a chat: a new one about the whole page, so Summarize is there to tap.
    if (selection) {
      forgetSelection()
      setSelection(null)
    }
    // From the chats list's "…" (build 94) or over "Ask your chats": a new chat about the page.
    if (messages.length > 0 || historyRef.current) newChat()
    else setView("chat")
    // The chip the first step points at leads its row (110; the row is still under the shade that comes with it).
    setChipOrder((order) => chipFirst(order, "summarize"))
    setGuide("summarize")
    reportGuide("start")
  }
  const endGuide = (a: "done" | "skip" | "exit" | "later", what?: string) => {
    const step = guideRef.current
    if (!step) return
    setGuide(null)
    if (planTour.current) {
      const tour = planTour.current
      void markPlanToursSeen(tour.plans)
      planTour.current = null
      // 2.8 (116): put away («Later», or the panel closed on it) unless it's on its last step: the "…" menu goes on
      // from this step. Ended («Skip tour», its last step's «Got it»): nothing to go on with.
      const keep = (a === "later" || (a === "exit" && what === "closed")) && tour.steps.indexOf(step) < tour.steps.length - 1
      const later = keep ? { tier: tour.tier, full: tour.full, step, at: Date.now() } : null
      setTourLater(later)
      void setPlanTourLater(later)
    } else {
      setTourSeen(true)
      void markTourSeen()
      firstRunOver()
    }
    reportGuide(a, what ?? step)
  }
  endGuideRef.current = endGuide
  const guideTo = (step: GuideStep) => {
    if (guideRef.current === step) return
    guideRef.current = step
    setGuide(step)
    reportGuide("step", step)
  }
  guideToRef.current = guideTo
  // Which step is on follows what happens: the consent card, a question going out, its answer, the selection buttons.
  const lastRole = messages[messages.length - 1]?.role
  // The last answer (its Listen is what Ultra's tour lights up).
  let lastAnswerIdx = -1
  for (let i = messages.length - 1; i >= 0 && lastAnswerIdx < 0; i--) if (messages[i].role === "assistant" && !messages[i].note) lastAnswerIdx = i
  useEffect(() => {
    if (!guide) return
    // A plan's tour goes by its Next and the taps on what it lights up; out of the chat list, on past the chats.
    if (planTour.current) {
      // Left the place the step is shown in (Back from the chat list or Templates): on past that place's steps.
      const there = PLAN_VIEW[guide]
      if (there && view !== there && view !== "settings") planNext(there === "threads" ? "pro_askChats" : guide)
      return
    }
    const second = guide === "askSel" || guide === "answer2" || ON_PAGE.includes(guide)
    if (pending && (guide === "summarize" || guide === "askSel")) guideTo("consent")
    else if (guide === "consent" && !pending && partial === null && consent !== "ok") endGuide("exit", "declined")
    else if (streaming && !WAITING.includes(guide)) guideTo(second ? "answer2" : "answer")
    else if (error && (WAITING.includes(guide) || guide === "consent")) endGuide("exit", error.code === "LIMIT_REACHED" ? "limit" : "error")
    else if (guide === "answer2" && !streaming && !error && lastRole === "assistant") guideTo("swipe")
    else if (guide === "pick" && bubble?.rect && !open) guideTo("ask")
    else if (guide === "ask" && !bubble?.rect && !open) guideTo("pick")
    // Out of the chat list (back, a chat opened, a new one): on to the "…".
    else if (guide === "chatList" && view === "chat") guideTo("menu")
  }, [guide, pending, partial, consent, error, lastRole, bubble, open, threadList.length, view])
  // The answer step's card waits for the answer to be in.
  const guideIdle = guide !== null && !(WAITING.includes(guide) && (streaming || lastRole !== "assistant"))
  // The panel closed during a step in it (not by the guide's own "Try it"): it ends there.
  useEffect(() => {
    if (!open && guide && !ON_PAGE.includes(guide)) endGuide("exit", "closed")
  }, [open])
  /** A plan step on, where it's shown: the chat list, Templates or the chat, with the "…" menu open for the watched
   * pages (and for Find similar when the chat has no quick action for it). One update with the step, so the step is
   * never measured on the screen before. */
  const planEnter = (step: GuideStep) => {
    setView(PLAN_VIEW[step] ?? "chat")
    const menu = PLAN_MENU.includes(step) || (step === "ultra_similar" && !panelRef.current?.querySelector(".cf-empty .cf-chip[data-action=similar]"))
    setPageMenu(menu)
    guideTo(step)
  }
  const planNext = (step: GuideStep) => {
    const steps = planTour.current?.steps ?? []
    const i = steps.indexOf(step)
    if (i < 0 || i >= steps.length - 1) {
      setPageMenu(false)
      endGuide("done")
    } else planEnter(steps[i + 1])
  }
  const guideNext = () => {
    if (guide && planTour.current) return planNext(guide)
    if (guide === "answer") guideTo("select")
    else if (guide === "select") {
      guideTo("pick")
      if (!popup) hide()
    } else if (guide === "swipe") guideTo(threadList.length > 0 ? "chats" : "menu")
    else if (guide === "chats") guideTo("menu")
    else if (guide === "chatList") {
      setView("chat")
      guideTo("menu")
    } else if (guide === "menu") endGuide("done")
  }
  // A tap on what the step lights up: the guide goes where it leads. The other steps' taps (Summarize, the consent
  // card, a quick action) already move it on by what they start.
  const guideTap = (step: GuideStep) => {
    if (step === "chats") {
      // The list opened here too, with the step: this runs before the button's own handler, and a render between the
      // two (the chat list's step with the chat still showing) would send the guide straight on to the "…".
      setView("threads")
      guideTo("chatList")
      // The guide's card says what the list's hint would: it isn't shown again later.
      if (hints !== null && !hints.includes("chats")) doneHint("chats")
    } else if (step === "menu") endGuide("done")
    // A plan's tour: the lit-up control does its thing (✦ turns on, Listen plays, Find similar's card opens, a new
    // template starts) and the tour goes on; Watch this page or Watching ends it there.
    else if (step === "pro_watch" || step === "ultra_watch") endGuide("done")
    else if (planTour.current && PLAN_STEPS.includes(step)) planNext(step)
  }
  /** A plan's tour: what Pro or Ultra added. After the upgrade (via "plan"), or again from the "…" menu. Ultra for
   * someone coming from below Pro (and from the menu) has Pro's steps too. */
  const startPlanTour = (tier: "pro" | "ultra", via: "plan" | "plan_menu" | "plan_later", from?: string, later?: PlanTourLater) => {
    const full = later ? later.full : tier === "ultra" && (via === "plan_menu" || from === "free" || from === "byok")
    const steps = tier === "pro" ? PRO_TOUR : full ? ULTRA_FULL_TOUR : ULTRA_TOUR
    planTour.current = { steps, plans: full || tier === "pro" ? (tier === "pro" ? ["pro"] : ["pro", "ultra"]) : ["ultra"], tier, full }
    guideVia.current = via
    setTouring(false)
    // Started again (from the start or where it was put away): nothing is put away any more.
    setTourLater(null)
    void setPlanTourLater(null)
    // Gone on with from «Later»: its step where it's shown, the "…" menu open for the watched pages (planEnter's).
    const first = steps[resumeAt(steps, later ?? null)]
    setView(PLAN_VIEW[first] ?? "chat")
    setPageMenu(PLAN_MENU.includes(first) || (first === "ultra_similar" && !panelRef.current?.querySelector(".cf-empty .cf-chip[data-action=similar]")))
    guideRef.current = first
    setGuide(first)
    reportGuide("start", first)
  }
  const startPlanTourRef = useRef(startPlanTour)
  startPlanTourRef.current = startPlanTour
  // An upgrade seen here (Free or Own key → Pro, → Ultra): its tour on the panel's next quiet moment. The first plan
  // 2.6 sees is only noted (subscribers before 2.6 aren't toured), and each plan's tour shows once by itself.
  const [planTourDue, setPlanTourDue] = useState<{ tier: "pro" | "ultra"; from: string } | null>(null)
  useEffect(() => {
    const now = status?.plan
    if (!now) return
    let live = true
    void (async () => {
      const before = await lastPlanSeen()
      if (before === now) return
      await setLastPlanSeen(now)
      if (!live || !before || (now !== "pro" && now !== "ultra") || PLAN_RANK[now] <= (PLAN_RANK[before] ?? 0)) return
      if ((await planToursSeen()).includes(now)) return
      if (live) setPlanTourDue({ tier: now, from: before })
    })()
    return () => {
      live = false
    }
  }, [status?.plan])
  useEffect(() => {
    // (Not over an agent task that runs or waits for the person: the tour would cover its question.)
    const agentBusy = !!agentTask && ["running", "confirm", "fill", "self"].includes(agentTask.status)
    if (!planTourDue || !open || guide || touring || view !== "chat" || streaming || partial !== null || agentBusy) return
    setPlanTourDue(null)
    startPlanTourRef.current(planTourDue.tier, "plan", planTourDue.from)
  }, [planTourDue, open, guide, touring, view, streaming, partial, agentTask?.status])
  const plan = status?.plan ?? keptPlan ?? "free"
  proRef.current = plan === "pro" || plan === "ultra"
  // "Ultra" on Ultra's actions for anyone without it, once the plan is known: the selection buttons come before the
  // panel has opened on a page, so their plan is read then too (below), and an Ultra subscriber never sees the mark.
  // 2.7: Find similar is everyone's (the light search but on Ultra): no "Ultra" mark on it any more.
  const markUltra = status !== null && !isUltra(plan) && !similarAllowed(plan)
  /** A quick action's chip: Ultra's in Ultra's colour with its icon (and "Ultra" without it), in every row of them. */
  const chip = (a: Action, small: boolean) => ULTRA_ACTIONS.has(a.id)
    ? <button type="button" key={a.id} class={`cf-chip ${similarTone(plan)}${small ? " small" : ""}`} data-action={a.id} onClick={() => runAction(a)}><SimilarIcon size={small ? 12 : 13} /> {actionLabel(a)}<UltraMark show={markUltra} /></button>
    : <button type="button" key={a.id} class={`cf-chip${small ? " small" : ""}`} data-action={a.id} onClick={() => runAction(a)}>{actionLabel(a)}</button>
  // 2.7 (after 107): the chips are one line that scrolls sideways, so the chip a guide's step or a page hint points at
  // may be further along it: brought to the middle of its row (the row alone moves, never the chat). Again when the
  // row's chips change or one grows its plan mark (110: the mark came after the plan did, and pushed the chip along).
  const pointedChip = guide === "summarize" ? "summarize" : guide === "ultra_similar" ? "similar" : pageHints.glow === "summarize" || pageHints.glow === "similar" ? pageHints.glow : null
  useEffect(() => {
    if (!open || view !== "chat" || !pointedChip) return
    const timer = setTimeout(() => {
      const chip = panelRef.current?.querySelector<HTMLElement>(`.cf-actions .cf-chip[data-action="${pointedChip}"]`)
      const row = chip?.closest<HTMLElement>(".cf-actions")
      if (!chip || !row) return
      const c = chip.getBoundingClientRect()
      const r = row.getBoundingClientRect()
      row.scrollLeft += c.left + c.width / 2 - (r.left + r.width / 2)
    }, 120)
    return () => clearTimeout(timer)
  }, [open, view, pointedChip, messages.length, chipsSig, markUltra])
  // Read aloud (2.6, Ultra): an answer or the page. Without Ultra, Listen opens the plans sheet on Ultra.
  const openPlans = useCallback((focus: PaidPlan, via: "listen" | "settings" | "watch" | "limit" | "similar" | "translate" | "spaces" | "collections" = "listen", feature?: PlansFeature, lead?: string) => {
    setPlansOpen(focus)
    setPlansFeature(feature ? { feature, ...(lead ? { lead } : {}) } : null)
    // The prices' currency and App Store country as the app's side gave them (a wrong currency can be traced from them).
    const prices = statusRef.current?.store?.prices ?? {}
    void sendBackground({ type: "useEvent", f: "plans", a: "open", via, plan: focus, cur: prices["#currency"], sf: prices["#storefront"], ...(feature ? { feature } : {}) })
  }, [])
  if (status?.plan) planKnownRef.current = status.plan
  // Spaces (2.7, Spaces.tsx): the space the panel is in, its chats, the switcher's steps.
  const spaces = useSpaces({
    on: settings.spaces !== false,
    threads: threadList,
    shownId: threadRef.current,
    pro: hasPro(plan),
    href: () => source.href(),
    // A switch from the chats list stays in the list (the new space's chats), as in the mockup.
    openChat: (id) => {
      const list = view === "threads"
      openThread(id)
      if (list) setView("threads")
    },
    newChatIn: (space) => {
      const list = view === "threads"
      newChatIn(space)
      if (list) setView("threads")
    },
    onPro: () => openPlans("pro", "spaces"),
    report: (a, fields) => void sendBackground({ type: "useEvent", f: "space", a, ...fields, spaces: spacesRef.current?.count() })
  })
  // 2.7.1: the circle's halo glows up once when its space changes (not on the first show, not when it goes).
  const [haloFlash, setHaloFlash] = useState(false)
  const haloWas = useRef<string | null>(null)
  const haloNow = (fabHalo(spaces.fabSpace?.color) && spaces.fabSpace?.color) || ""
  useEffect(() => {
    const was = haloWas.current
    haloWas.current = haloNow
    if (!haloNow || was === null || was === haloNow) return
    setHaloFlash(true)
    const off = setTimeout(() => setHaloFlash(false), 1200)
    return () => clearTimeout(off)
  }, [haloNow])
  spacesRef.current = spaces
  // Подборки (2.7, Collections.tsx): the space's collections, «В подборку» on a message (its index), the line after.
  const cols = useCollections(spaces.list, spaces.current.id, settings.spaces !== false)
  const [collecting, setCollecting] = useState<number | null>(null)
  // 2.8 (В5.8): the answer under which keeping copied answers in a collection is offered.
  const [collectOffer, setCollectOffer] = useState<number | null>(null)
  // The collection the window opens on (from "In «…»" under an answer); null: the first one.
  const [colOpen, setColOpen] = useState<string | null>(null)
  const [colToast, setColToast] = useState<string | null>(null)
  const colToastTimer = useRef<ReturnType<typeof setTimeout>>()
  const reportCollect: CollectReport = (a, fields) => void sendBackground({ type: "useEvent", f: "collect", a, ...fields })
  const askCollect: CollectAsk = (op, body) =>
    sendBackground<CollectReply>({ type: "collect", op, body }).then((reply) => reply ?? { ok: false as const, code: "NETWORK" as const })
  const collectPro: CollectPro = () => {
    setCollecting(null)
    openPlans("pro", "collections")
  }
  /** The AI consent for «Сравнить» and «Сводка»: asked in the window when it isn't given. */
  const collectConsent = async (): Promise<boolean> => {
    if (consentRef.current === "ok") return true
    const agreed = await new Promise<boolean>((resolve) => setFindConsent({ resolve }))
    setFindConsent(null)
    if (!agreed) return false
    await giveConsent()
    setConsent("ok")
    return true
  }
  const showColToast = (text: string) => {
    clearTimeout(colToastTimer.current)
    setColToast(text)
    colToastTimer.current = setTimeout(() => setColToast(null), 1900)
  }
  /** A card's «Открыть чат»: the chat at the card's message, back in the chat view. */
  const openCard = (card: Card) => {
    const thread = threadList.find((th) => th.id === card.chat)
    if (!thread) {
      if (card.src) openPage(card.src.url)
      return
    }
    const at = card.msg ? thread.m.findIndex((e) => entryKey(e) === card.msg) : -1
    spaces.followChat(thread)
    openThread(thread.id, at >= 0 ? at : undefined)
    setView("chat")
  }
  // The plans message in the chat (build 91): a plan and period chosen open the app on them, as the plans sheet does.
  const choosePlan = (choice: OfferChoice) => buyPlan(choice.plan, choice.period, "chat")
  /** 2.8 (В7.2): a plan and period chosen in the panel: the App Store's sheet for it, at once, through the app, which then
   *  sends the person back to this page (src/content/purchase.ts). */
  const buyPlan = (chosen: PaidPlan, period: Period, via: BuyVia) => {
    void noteBuying({ plan: chosen, period, was: statusRef.current?.plan ?? "free", at: Date.now() })
    openAppFromTap(touch, { target: "subscribe", plan: chosen, period, feature: chosen === "ultra" ? "listen" : undefined, via, back: source.href() })
  }
  // `from`: "more" for what was tapped inside the limit card's «More» (2.8, Р19).
  // `state`: the card's (full price, or the discount on return), on shown; what the reminder will say, on remind_set.
  const offerEvent = (place: OfferPlace) => (action: string, choice?: OfferChoice, from?: "more", state?: "full" | "discount") =>
    void sendBackground({ type: "useEvent", f: "chat_plans", a: action, via: place, ...(choice ? { plan: choice.plan, period: choice.period } : {}), ...(from ? { from } : {}), ...(state ? { state } : {}) })
  const panelOpenRef = useRef(open)
  panelOpenRef.current = open
  // 2.8 (В7.4): Pro's weekly taste of Listen (null: none).
  const listenTaste = tasteOf(status, "listen")
  const listenAllowed = isUltra(plan) || listenTaste !== null
  const listenSpeak = status?.ultra?.speak ?? listenTaste
  const listen = useListen({
    platform,
    plan,
    allowed: listenAllowed,
    speakLeft: listenSpeak ? Math.max(0, listenSpeak.limit - listenSpeak.used) : null,
    onUltra: (used) => (used ? openPlans("ultra", "listen", "listen", tasteUsedLead("listen", listenTaste, uiLang())) : openPlans("ultra")),
    follow: followLink,
    send: (message) => sendBackground(message),
    // Back from the app (build 93): the panel opens again if it was open.
    panelOpen: () => panelOpenRef.current,
    reopen: () => show()
  })
  // Build 94: the texts heard to their end on this device (here or in the app): Listen shows replaying them is free.
  const [voiced, setVoiced] = useState<Record<string, number>>({})
  // Build 98 release (the owner: the mark once the audio is made, not only once it's heard): made in full for the
  // subscription, not all heard; the mark then says what a replay charges.
  const [made, setMade] = useState<MadeList>({})
  useEffect(() => {
    if (TARGET !== "safari") return
    void voicedNow().then(setVoiced)
    void madeNow().then(setMade)
    const offVoiced = onVoicedChanged(setVoiced)
    const offMade = onMadeChanged(setMade)
    return () => {
      offVoiced()
      offMade()
    }
  }, [])
  const anyMark = Object.keys(voiced).length > 0 || Object.keys(made).length > 0
  const answerMark = (text: string) => (anyMark && listenAllowed ? listenMark(voicedId("answer", text), voiced, made) : null)
  const markWords = (mark: "free" | number) => (mark === "free" ? t("listenVoiced") : t("listenMadeLeft", markClock(mark)))
  // A long press on Listen (iPhone, iPad: no tooltip there) says what its mark means, under the answer's tools.
  const [markSaid, setMarkSaid] = useState<number | null>(null)
  const markHold = useRef({ timer: 0, held: false })
  useEffect(() => {
    if (markSaid === null) return
    const timer = window.setTimeout(() => setMarkSaid(null), 4000)
    return () => window.clearTimeout(timer)
  }, [markSaid])
  // Build 95 (the owner on 94: no mark anywhere; it was only set by a listen heard to its very end, on that device):
  // the chat's answers as the server counts them, heard on any device in any number of listens. Asked about when the
  // chat shows (each at most every 10 minutes: the background keeps track); the voiced ones join the list.
  const unvoicedShown = useMemo(() => {
    if (TARGET !== "safari" || view !== "chat" || streaming || !listenAllowed) return []
    return messages.filter((m) => m.role === "assistant" && !m.note && m.content && !voiced[voicedId("answer", m.content)]).slice(-30)
  }, [messages, voiced, view, streaming, plan])
  const unvoicedKey = unvoicedShown.map((m) => voicedId("answer", m.content)).join(",")
  useEffect(() => {
    if (!unvoicedKey) return
    const timer = setTimeout(() => {
      void sendBackground({ type: "voicedAsk", texts: unvoicedShown.map((m) => ({ text: m.content, what: "answer", lang: textLanguage(m.content) ?? t("langCode") })) })
    }, 800)
    return () => clearTimeout(timer)
  }, [unvoicedKey])
  // A tap on what plays, in the bar (build 94): back to its chat, at the message (the page's: the chat's end).
  const listenGo = () => {
    const key = "key" in listen.state ? listen.state.key : ""
    const [chat, what = ""] = key.split("|")
    if (!chat || chat === "new") return
    const at = what.startsWith("a:") ? Number(what.slice(2)) : undefined
    void sendBackground({ type: "useEvent", f: "listen", a: "go", what: at === undefined ? "page" : "answer" })
    if (view === "chat" && threadRef.current === chat) return showMessage(at)
    openThread(chat, at)
  }
  // What plays is the chat's it was started in (build 93): its key carries the chat ("<chat>|a:3", "<chat>|page"), so
  // another chat's third answer doesn't show as playing, and the chats list can mark the chat that plays.
  const listenKey = (what: string) => `${threadRef.current || "new"}|${what}`
  const listenOn = (what: string) => listen.state.at !== "idle" && "key" in listen.state && listen.state.key === listenKey(what)
  const listenSounds = listen.state.at === "playing" || listen.state.at === "paused" || listen.state.at === "loading"
  const playingChat = listenSounds && "key" in listen.state ? listen.state.key.split("|")[0] : null
  // The bar: under the chat's question field, and at the bottom of the chats list while something plays (build 93).
  const listenBar = <ListenBar state={listen.state} title={listen.title} onTitle={listenGo} speed={listen.speed} left={listen.left} onSpeed={listen.cycleSpeed} onAnyway={listen.anyway} onRetry={listen.retry} onNotifyOn={listen.notifyTurnOn} onNotifyLater={listen.notifyNotNow} onToggle={listen.toggle} onSeek={listen.seek} onStop={listen.stop} onPlans={() => (listenTaste ? openPlans("ultra", "limit", "listen", tasteUsedLead("listen", listenTaste, uiLang())) : openPlans("ultra", "limit"))} />
  // The panel closed (build 92): what isn't playing goes, its audio and clock with it; what plays goes on (it's back
  // in the bar when the panel opens again).
  // Only at the moment it closes: a text paused later (the page left, with the panel closed) keeps its notification.
  const listenAtRef = useRef(listen.state.at)
  listenAtRef.current = listen.state.at
  const listenStop = listen.stop
  useEffect(() => {
    const at = listenAtRef.current
    if (!open && at !== "idle" && at !== "playing" && at !== "loading" && at !== "handoff") listenStop()
  }, [open, listenStop])
  const listenPage = useCallback(async () => {
    if (consentRef.current !== "ok") {
      const agreed = await new Promise<boolean>((resolve) => setFindConsent({ resolve }))
      setFindConsent(null)
      if (!agreed) return
      await giveConsent()
      setConsent("ok")
    }
    const read = await source.read(false)
    void listen.start(listenKey("page"), { text: read.text, what: "page", lang: document.documentElement.lang || textLanguage(read.text) || t("langCode"), title: read.title || source.title(), url: source.href() })
  }, [listen.start, source])
  const ownKeyActive = viaOwnKey || (Boolean(status?.hasOwnKey) && plan !== "free")
  // The chat's memory as the next answer gets it (build 91): the whole chat for Pro and Ultra (and the own key, whose
  // subscriber pays the model) unless turned off.
  const memoryAllowed = hasPro(plan) || ownKeyActive
  const memoryOn = memoryAllowed && settings.chatMemory !== false
  // The App Store offer code for Pro, once this install has run out of free answers (Safari only).
  // The code the server gave (at the limit, or for someone who ran out before), shown only on return (2.8, the owner:
  // full price first). What a return would bring: for the one notification that may say it.
  const offerGiven = TARGET === "safari" && plan === "free" && !ownKeyActive ? error?.offer ?? status?.offer ?? null : null
  const offer = offerGiven && fullAt !== undefined && isReturn(status?.limitedBefore, fullAt) ? offerGiven : null
  // 2.8.1 (the director, R1): the discount is a purchase surface, not a hint: nothing holds it (hints wait for it), and
  // its visit is counted and reported only once it is on screen (the card needs the offer, no error, no answer coming).
  // F5: and the chat itself on screen — not Settings, the chat list, templates, the trash or collections (the card lives
  // in the chat's view; a visit there was counted though nobody saw it).
  const offerOnScreen = open && view === "chat" && offerCard && !!offer && !error && partial === null
  useEffect(() => {
    if (!offerOnScreen || offerCounted.current) return
    offerCounted.current = true
    // From the notification's tap: «once more», whatever its count of visits (not counted).
    if (!offerByTap.current) void offerCardCount().then((count) => {
      if (count >= 0) void setOfferCardCount(count + 1)
    })
    void sendBackground({ type: "useEvent", f: "chat_plans", a: "shown", via: "return", state: "discount" })
  }, [offerOnScreen])
  const returnDiscount = TARGET === "safari" && plan === "free" && !ownKeyActive ? status?.returnOffer?.discount ?? offerGiven?.discount ?? null : null
  // Videos and PDFs on the page are read for Pro (and the user's own key); free answers say they skipped them.
  const mediaOn = readsMedia(status, TARGET)
  const tryPro = (kinds: MediaKind[]) => {
    void sendBackground({ type: "mediaNotice", action: "pro", media: kinds })
    if (offer) redeemOffer(offer.code)
    else void openApp("subscribe")
  }
  // An Own key subscriber (Safari): what Pro adds when something is refused, and a day after the first refusal of
  // the period, Pro at a discount (the app makes the discounted purchase; the panel opens it on its Pro screen).
  const byok = TARGET === "safari" && plan === "byok"
  const byokRefusedAt = status?.store?.byokRefusedAt ?? null
  const byokDiscount = byok && status?.upgradeOffer && byokRefusedAt !== null && Date.now() - byokRefusedAt >= BYOK_OFFER_AFTER_MS ? status.upgradeOffer.discount : null
  const search = status?.searchLimits ?? { freeDaily: 3, proWeekly: 50 }
  const upgrade = (where: UpsellWhere) => {
    void sendBackground({ type: "byokUpsell", action: "tap", where, period: status?.store?.period ?? null, discount: byokDiscount !== null })
    void openApp("subscribe")
  }
  const upgradeButton = (where: UpsellWhere): VNode => (
    <button type="button" class="cf-primary" onClick={() => upgrade(where)}><Icon.Sparkle size={14} /> {byokDiscount !== null ? t("upgradeProOff", byokDiscount) : t("upgradePro")}</button>
  )
  // Each refusal of an Own key subscriber is noted; the first one of the period starts the day before the discount.
  useEffect(() => {
    if (!byok || !error) return
    const where: UpsellWhere | null = error.code === "LIMIT_REACHED" ? "limit" : error.code === "SEARCH_LIMIT" ? "search" : error.code === "PRO_ONLY" ? "pro_only" : null
    if (where) void sendBackground({ type: "byokUpsell", action: "refused", where, period: status?.store?.period ?? null })
  }, [error])
  useEffect(() => {
    if (byok && upsell) void sendBackground({ type: "byokUpsell", action: "refused", where: "pro_only", period: status?.store?.period ?? null })
  }, [upsell])
  // The discount card: once per period, when the panel is open.
  const [byokCard, setByokCard] = useState(false)
  useEffect(() => {
    if (!open || byokCard || byokDiscount === null || status?.store?.byokOfferShown) return
    setByokCard(true)
    void sendBackground({ type: "byokUpsell", action: "shown", where: "offer", period: status?.store?.period ?? null, discount: true })
  }, [open, byokDiscount, status])

  // A long page counts as several answers (2.5; the server decides, from what it sends): said by the field before
  // the question goes, for the page itself (a selection, Google mode and "Ask your chats" count as one; with the
  // user's own key nothing is counted). Measured when the panel opens and after each answer.
  const [pageWeight, setPageWeight] = useState(1)
  useEffect(() => {
    if (!open) return
    try {
      setPageWeight(answerWeight(source.length()))
    } catch {
      setPageWeight(1)
    }
  }, [open, messages.length, source])
  const weightNote = pageWeight > 1 && contextKind === "page" && !googleMode && !historyMode && !noteMode && !ownKeyActive

  // ------------------------------------------------------------ "Remind me about this page" (2.5, later.ts)
  /** The window: when (this evening, tomorrow morning, in a week, a date of one's own); 2.5 (77): time only. */
  const laterSheet = (page: boolean): VNode => {
    const from = later!
    const ctx: LaterContext = {
      url: source.href(), key: source.key(), title: source.title(), selection: from.selection?.text ?? null, range: from.range,
      close: () => setLater(null),
      remind: () => setLaterFlash((n) => n + 1)
    }
    return (
      <RemindSheet
        page={page}
        later
        flash={laterFlash}
        title={t(from.selection ? "uxRemind" : "uxLaterTitle")}
        quote={from.selection?.text}
        words=""
        onPick={(at, preset, words, apple) => {
          setLater(null)
          void noteSelection(from.selection, words ?? "", at, preset, apple)
        }}
        onCancel={() => setLater(null)}
        onClose={() => setLater(null)}
      >
        {laterSections().map((render, i) => <Fragment key={i}>{render(ctx)}</Fragment>)}
        {!page && (
          <button type="button" class="cf-sheet-link" onClick={() => {
            setLater(null)
            openReminders("link", "remind")
          }}>{t("uxAllReminders")}</button>
        )}
      </RemindSheet>
    )
  }
  /** The reminders still to ring in every chat (the soonest first), then watching's rows (later.ts); each list shows its own. */
  const laterItems = async (): Promise<LaterItem[]> => {
    const [{ threads }, dev] = await Promise.all([loadThreads(), thisDevice()])
    const reminders = reminderRows(threads, dev, Date.now(), (at) => remindLabel(at), (label) => t("uxOnAnotherDevice", label))
    const watches = (await Promise.all(laterSources().map((s) => s.items().catch(() => [] as LaterItem[])))).flat()
    return [...reminders, ...watches.sort((a, b) => b.sortAt - a.sortAt)]
  }
  const countOf = (items: LaterItem[]) => ({ remind: items.filter((i) => i.kind === "remind").length, watch: items.filter((i) => i.kind === "watch").length })
  const openReminders = (via: "menu" | "link", kind: LaterItem["kind"]) => {
    setLaterList(null)
    setListOpen(kind)
    void laterItems().then((items) => {
      setLaterList(items)
      const n = countOf(items)
      setLaterCount(n)
      void sendBackground({ type: "useEvent", f: "later", a: "list", what: kind, via, reminders: String(n.remind), watches: String(n.watch) })
    }).catch(() => setLaterList([]))
  }
  /** A page reminder or a watch opens its page in a new tab; a reminder on an answer or a note, its chat at it. */
  const openLaterItem = (item: LaterItem) => {
    // A source that opens its own rows (watching's window).
    const reread = () => void laterItems().then((items) => {
      setLaterList(items)
      setLaterCount(countOf(items))
    }, () => undefined)
    if (laterSources().some((s) => s.open?.(item, reread))) return
    if (item.url) {
      window.open(item.url, "_blank", "noopener")
      return
    }
    const [, chat, key] = item.id.split(":")
    const at = threadList.find((x) => x.id === chat)?.m.findIndex((m) => entryKey(m) === key) ?? -1
    setListOpen(null)
    openThread(chat, at >= 0 ? at : undefined)
  }
  const cancelLaterItem = async (item: LaterItem) => {
    if (item.kind === "remind") {
      const [, chat, key] = item.id.split(":")
      const list = (await loadThreads()).threads[chat]?.m
      const entry = list?.find((m) => entryKey(m) === key)
      if (list && entry) {
        void scheduleReminder(sendBackground, chat, entry, null, "")
        const next = list.map((m) => {
          if (entryKey(m) !== key) return m
          const { remind: _, ...rest } = m
          return rest
        })
        await saveThread(chat, next)
        if (threadRef.current === chat) setMessages(next)
        void sendBackground({ type: "uxEvent", kind: "ux_remind", action: "cancelled", what: entry.remind?.page ? "page" : entry.note ? "note" : "answer", how: "list" })
      }
    } else {
      for (const source of laterSources()) await source.cancel(item.id).catch(() => undefined)
    }
    const items = await laterItems()
    setLaterList(items)
    setLaterCount(countOf(items))
  }
  /** A reminder's new time, from the list (2.5 (75)): it rings on this device. Null once set, else why it isn't. */
  const rescheduleLaterItem = async (item: LaterItem, at: number, preset: string, words?: string, apple?: boolean): Promise<string | null> => {
    const ref = reminderOf(item)
    const thread = ref ? (await loadThreads()).threads[ref.chat] : undefined
    const found = ref && thread?.m.find((m) => entryKey(m) === ref.key)
    if (!ref || !thread || !found) return null
    // New words go with the new time (2.6 (97)); the notification says them.
    const entry = withRemindWords(found, words)
    const what = entry.remind?.page ? "page" : entry.note ? "note" : "answer"
    const outcome = await scheduleReminder(sendBackground, ref.chat, entry, at, thread.title || threadTitle(thread.m), apple === true)
    if (outcome !== "scheduled") {
      if (outcome === "denied") void sendBackground({ type: "uxEvent", kind: "ux_remind", action: "denied", what })
      return t(outcome === "denied" ? "uxRemindOff" : "uxRemindNone")
    }
    const dev = await thisDevice()
    const worded = (list: Entry[]) => list.map((m) => (entryKey(m) === ref.key ? withRemindWords(m, words) : m))
    await saveThread(ref.chat, withReminderAt(worded(thread.m), ref.key, at, dev, apple))
    if (threadRef.current === ref.chat) setMessages((list) => withReminderAt(worded(list), ref.key, at, dev, apple))
    void sendBackground({ type: "uxEvent", kind: "ux_remind", action: "set", what, how: "list", preset })
    const items = await laterItems()
    setLaterList(items)
    setLaterCount(countOf(items))
    return null
  }
  // The bell in the selection bubble (2.5 (77), the owner: "how do I add Remind me on the page itself?"), on any
  // selection, before the eye: the same "Remind me" window as the header's "…", with the quote; the note keeps the
  // quote and the page, the reminder opens it.
  const remindButton = (sel: SelectionInfo) => (
    <button
      type="button"
      class="cf-sel-icon cf-sel-remind"
      aria-label={t("uxRemind")}
      title={t("uxRemind")}
      {...press(() => {
        void sendBackground({ type: "useEvent", f: "later", a: "open", via: "bubble" })
        setLater({ selection: sel, range: selectedRange() })
        // The page's selection goes, and with it the system's edit menu that would stay over the window.
        document.getSelection()?.removeAllRanges()
        setBubble(null)
      })}
    >
      <Bell size={touch ? 16 : 14} />
      <span class="cf-sel-remind-l">{t("uxRemind")}</span>
    </button>
  )
  // The actions added to the selection bubble, after the bell (watching's eye, on any selection where watching works).
  const bubbleExtras: VNode[] = bubble?.rect && !open && !popup
    ? bubbleActions().flatMap((render, i) => {
        const ctx: BubbleContext = { url: source.href(), key: source.key(), title: source.title(), selection: bubble.text, range: selectedRange(), close: () => setBubble(null) }
        const node = render(ctx)
        return node ? [<Fragment key={i}>{node}</Fragment>] : []
      })
    : []

  // Build 95, the owner on TestFlight 94: «перенести указание выделенного текста или всю страницу из шапки сайдбара
  // вниз, куда-то над окошком для ввода запроса, чтобы вводя текст было понятно к чему он относится. При этом свечение
  // при выборе текста оставить» and «около окна ввода запроса нужно добавить какие-то чипы или кнопки Watch и Remind»
  // (with the panel open on a selected price, they were only in the pop-up). The row over the field: what the question
  // is about (with its ring for a selection) and, by any selection, the pop-up's bell and eye, doing the same.
  const panelSelActs: VNode[] = open && !popup && view === "chat" && !historyMode && contextKind === "selection" && selection
    ? [
        <button
          type="button"
          key="remind"
          class="cf-ctx-act cf-ctx-remind"
          aria-label={t("uxRemind")}
          title={t("uxRemind")}
          onClick={() => {
            void sendBackground({ type: "useEvent", f: "later", a: "open", via: "panel" })
            setLater({ selection, range: selectionRange() })
          }}
        >
          <Bell size={13} />
          <span class="cf-ctx-act-l">{t("uxRemind")}</span>
        </button>,
        ...bubbleActions().flatMap((render, i) => {
          const ctx: BubbleContext = { url: source.href(), key: source.key(), title: source.title(), selection: selection.text, range: selectionRange(), close: () => undefined, panel: true }
          const node = render(ctx)
          return node ? [<Fragment key={i}>{node}</Fragment>] : []
        })
      ]
    : []
  // A narrow panel (an iPhone) with a few words selected: when the label would be cut ("Выделено …"), the two buttons
  // keep only the bell and the eye, as in the pop-up on a phone. Measured once per selection with their words shown.
  const ctxRowRef = useRef<HTMLDivElement>(null)
  const ctxKey = selection ? `${selection.at}:${selection.text.length}` : ""
  const [ctxTight, setCtxTight] = useState("")
  useLayoutEffect(() => {
    if (!panelSelActs.length || ctxTight === ctxKey) return
    const text = ctxRowRef.current?.querySelector<HTMLElement>(".cf-ctx-text")
    if (text && text.scrollWidth > text.clientWidth + 1) setCtxTight(ctxKey)
  })
  const ctxRow = (
    <div ref={ctxRowRef} class={`cf-ctx-row${panelSelActs.length && ctxTight === ctxKey ? " tight" : ""}`}>
      {historyMode ? (
        <span class="cf-ctx history"><Icon.Sparkle size={13} /> <span class="cf-ctx-text">{t("askHistory")}</span></span>
      ) : (
        <ContextChip
          kind={contextKind}
          media={source.kind()}
          title={source.title()}
          words={selection?.words ?? 0}
          text={selection?.text ?? ""}
          onClear={() => {
            forgetSelection()
            setSelection(null)
          }}
        />
      )}
      {panelSelActs.length > 0 && <span class="cf-ctx-acts">{panelSelActs}</span>}
    </div>
  )

  /** The Whole chat switch, in «+». Pro's memory (build 91): Pro and Ultra turn
   *  it on and off; without Pro it stays off and the chat says what Pro remembers. */
  const setWholeChat = (on: boolean) => {
    if (memoryAllowed) return updateSettings({ chatMemory: on })
    setMemoryOffer("switch")
    setTimeout(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }), 60)
  }
  // The allowance, in «+» (2.7 (110): on every layout; there's no line under the field).
  const usageLine = useMemo(() => {
    if (ownKeyActive) return t("usageOwnKey")
    return usage ? usageText(usage, plan) : ""
  }, [usage, plan, ownKeyActive])

  // Free in Safari: the way to Pro (or the offer's code), after the count in «+».
  const getProLink = plan === "free" && !ownKeyActive && TARGET === "safari"
    ? offer
      ? <button type="button" class="cf-link" onClick={() => redeemOffer(offer.code)}>{t("offerShort", offer.discount)}</button>
      : <button type="button" class="cf-link" onClick={() => void openApp("subscribe")}>{t("getPro")}</button>
    : null
  const leftNow = leftBadge(usage, plan, ownKeyActive)

  // ------------------------------------------------------------ organizing (2.5)
  // Suggestions for the chat shown (Pro, with suggestions on): asked once an answer or a note is in, or the chat
  // opens. They belong to the chat as it was (its length) and go when it changes; at most one row under a message.
  const orgCfg = status?.organize?.config ?? DEFAULT_ORGANIZE
  const orgOn = TARGET === "safari" && hasPro(plan) && Boolean(status?.organize?.on) && settings.organize
  orgOnRef.current = orgOn
  const [org, setOrg] = useState<{ chat: string; length: number; move: OrganizeMove | null; tags: Array<{ index: number; key: string; tag: string }>; name: string | null } | null>(null)
  const [cards, setCards] = useState<OrganizeCards | null>(null)
  // "Everything in one chat?" showing in this chat; the card after the third tag; the line after the first one taken
  // (the chat it was taken in: it stays there until the next question or note, never at the end of other chats).
  const [messFor, setMessFor] = useState<string | null>(null)
  const [tagsCard, setTagsCard] = useState(false)
  const [firstWin, setFirstWin] = useState<string | null>(null)
  const orgSeen = useRef(new Set<string>())
  // 2.6 (95): a move turned down asks again (the name comes once nothing is left to move).
  const [orgAgain, setOrgAgain] = useState(0)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const orgEvent = (event: OrganizeEvent) => void sendBackground({ type: "organizeEvent", event })
  useEffect(() => {
    if (open) void organizeCards().then(setCards)
  }, [open])

  // What the chat's own record says (worked out here or on another device, 2.6 (93)): shown at once, while the chat is
  // still as it was then; this device's own run follows.
  const keptOrg = threadList.find((x) => x.id === threadRef.current)?.org
  const keptSig = keptOrg ? JSON.stringify(keptOrg) : ""
  const showKept = () => {
    if (!open || !orgOn || streaming || historyMode || messages.length === 0) return
    const chat = threadRef.current
    const kept = threadList.find((x) => x.id === chat)
    if (!kept?.org) return
    const shown: Thread = { ...kept, m: messages }
    // 2.7: a move or merge only within the chat's space.
    const mv = openMove(shown, spaces.inSpace)
    // The chat the move names: where it goes, or (2.6 (95)) the older chat that joins this one.
    const target = mv?.fr ? threadList.find((x) => x.id === mv.fr) : mv?.to ? threadList.find((x) => x.id === mv.to) : undefined
    setOrg({
      chat, length: messages.length,
      move: mv ? { start: mv.s, end: mv.e, to: mv.to, toName: target ? threadName(target) : threadTitle(messages.slice(mv.s, mv.e + 1)), why: mv.why, count: mv.fr && target ? target.m.length : mv.e - mv.s + 1, ...(mv.mt !== undefined ? { match: mv.mt } : {}), ...(mv.fr ? { from: mv.fr } : {}), ...(mv.tp ? { topic: true as const } : {}) } : null,
      tags: openTags(shown),
      name: openName(shown) ?? null
    })
  }
  // It came from another device while the chat is open: shown then too.
  useEffect(showKept, [keptSig])

  useEffect(() => {
    if (!open || !orgOn || streaming || historyMode || messages.length === 0) return
    const chat = threadRef.current
    const length = messages.length
    showKept()
    // After the answer is in, without delaying it; a fade in, not a jump.
    const timer = setTimeout(() => {
      void sendBackground<OrganizeReply>({ type: "organize", chat }).then((reply) => {
        if (reply?.ok && reply.org) void setOrgState(chat, reply.org)
        if (!reply?.ok || threadRef.current !== chat || messagesRef.current.length !== length) return
        setOrg({ chat, length, move: reply.move, tags: reply.tags, name: reply.name ?? null })
      })
    }, 900)
    return () => clearTimeout(timer)
  }, [open, orgOn, streaming, historyMode, messages.length, threadRef.current, orgAgain])

  const orgNow = org && orgOn && org.chat === threadRef.current && org.length === messages.length && !picked && !streaming ? org : null
  // 2.6 (95): a name that is the chat's by now (taken on another device, the record not here yet), turned down
  // or typed meanwhile, isn't offered.
  const hereChat = threadList.find((x) => x.id === threadRef.current)
  const orgName = orgNow?.name && !(hereChat && (namedByUser(hereChat) || orgNow.name.toLowerCase() === threadName(hereChat).toLowerCase() ||
    turnedDownName(hereChat.org?.nm?.no ?? [], orgNow.name))) ? orgNow.name : null
  // 2.6 (97): the open suggestions at the top of the chat, the ones the rows under the messages show.
  const barItems: BarSuggestion[] = !orgNow ? [] : inChatOrder([
    ...orgNow.tags
      .filter((x, i, all) => messages[x.index] && entryKey(messages[x.index]) === x.key && all.findIndex((y) => y.index === x.index) === i)
      .map((x) => ({ kind: "tag" as const, key: `t:${x.key}:${x.tag}`, index: x.index, text: `#${x.tag} · ${barPreview(messages[x.index].content)}` })),
    ...(orgNow.move && messages[orgNow.move.start] && messages[orgNow.move.end]
      ? [{ kind: "move" as const, key: `m:${entryKey(messages[orgNow.move.start])}:${orgNow.move.to ?? ""}:${orgNow.move.from ?? ""}`, index: orgNow.move.end, text: moveLine(orgNow.move) }]
      : []),
    ...(orgName && messages.length ? [{ kind: "name" as const, key: `n:${orgName}`, index: messages.length - 1, text: t("orgNameAs", orgName) }] : [])
  ])
  const barKeys = barItems.map((x) => x.key).join(",")
  const barSeen = useRef(new Set<string>())
  useEffect(() => {
    if (!barKeys || view !== "chat" || !open) return
    const id = `${threadRef.current}|${barKeys}`
    if (barSeen.current.has(id)) return
    barSeen.current.add(id)
    void sendBackground({ type: "useEvent", f: "org", a: "bar_shown" })
  }, [barKeys, view, open])
  const openSuggestion = (item: BarSuggestion) => {
    void sendBackground({ type: "useEvent", f: "org", a: "bar_tap" })
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${item.index}"] [data-sug="${item.kind}"]`) ?? listRef.current?.querySelector<HTMLElement>(`[data-sug="${item.kind}"]`)
    if (!el) return
    el.scrollIntoView({ block: "center", behavior: "smooth" })
    el.classList.remove("sug-flash")
    void el.offsetWidth
    el.classList.add("sug-flash")
    setTimeout(() => el.classList.remove("sug-flash"), 1200)
  }
  const pinnedCount = messages.filter((m) => m.pinned && (m.role === "assistant" || m.note)).length

  // 2.6 (100), the owner: «при обнаружении в чате предложения по структурированию чат перескакивает вверх, в начало».
  // What changes the chat above the place being read: the bars at the top, the suggestions' rows under messages, the
  // tags on messages, a move taken or undone. When it changes, where the list is read is noted before the render
  // reaches it and put back after (Safari has no scroll anchoring).
  const shownRef = useRef<Entry[]>(messages)
  const rowsKey = orgNow ? `${orgNow.tags.map((x) => x.index).join(",")}/${orgNow.move ? `${orgNow.move.start}-${orgNow.move.end}` : ""}/${orgName ?? ""}` : ""
  const placeKey = [
    picked ? "picking" : "", pinnedCount, barItems.length, rowsKey,
    messages.map((m) => (m.tags ?? []).join(",")).join(";"),
    keepPlaceFor.current === messages.length ? messages.length : ""
  ].join("|")
  const placeRef = useRef<{ key: string; place: ReadingPlace | null }>({ key: placeKey, place: null })
  if (placeRef.current.key !== placeKey) {
    const list = listRef.current
    placeRef.current = { key: placeKey, place: list ? readingPlace(list, (i) => (shownRef.current[i] ? entryKey(shownRef.current[i]) : undefined)) : null }
  }
  useLayoutEffect(() => {
    shownRef.current = messages
    const { place } = placeRef.current
    placeRef.current.place = null
    const list = listRef.current
    if (place && list) keepReadingPlace(list, place, (key) => messages.findIndex((m) => entryKey(m) === key))
  }, [placeKey, messages])

  // Each suggestion is counted once as shown.
  useEffect(() => {
    if (!orgNow) return
    const seen: Array<[string, OrganizeEvent]> = []
    if (orgNow.move && messages[orgNow.move.start]) {
      seen.push([`m:${entryKey(messages[orgNow.move.start])}:${orgNow.move.to}`, { kind: "organize", action: "shown", what: orgNow.move.to ? "move" : "new", why: orgNow.move.why }])
    }
    for (const x of orgNow.tags) seen.push([`t:${x.key}:${x.tag}`, { kind: "organize", action: "shown", what: "tag" }])
    if (orgName) seen.push([`n:${orgNow.chat}:${orgName}`, { kind: "organize", action: "shown", what: "name", why: "drift" }])
    for (const [id, event] of seen) {
      if (orgSeen.current.has(id)) continue
      orgSeen.current.add(id)
      orgEvent(event)
    }
  }, [orgNow, orgName])

  // 2.6: the chat named by its topic, by "Name by topic" or by taking a suggested name (never over a name the user
  // typed, unless they asked): the list shows it, and a bar says so, with Undo. Never by itself (2.6 (91)).
  const putName = async (chat: string, name: string, why: "asked" | "drift") => {
    const before = await nameThread(chat, name, why === "asked")
    if (!before) return
    setThreadList(chatList((await loadThreads()).threads))
    orgEvent({ kind: "organize", action: "accepted", what: "name", why })
    if (threadRef.current !== chat) return
    setUndoBar({
      text: t("orgNamed", name),
      kind: "move",
      actions: [{
        label: t("orgUndo"),
        run: () => {
          setUndoBar(null)
          void unnameThread(chat, name, before).then(() => loadThreads()).then(({ threads }) => setThreadList(chatList(threads)))
          orgEvent({ kind: "organize", action: "undone", what: "name", why })
        }
      }]
    })
  }
  const [naming, setNaming] = useState(false)
  const nameByTopic = () => {
    const chat = threadRef.current
    setNaming(true)
    void sendBackground<OrganizeNameReply>({ type: "organizeName", chat }).then((reply) => {
      setNaming(false)
      if (reply?.ok) void putName(chat, reply.name, "asked")
      else if (threadRef.current === chat) setUndoBar({ text: t("orgNameFailed"), actions: [] })
    })
  }

  // 2.6: the chats list shows how many open suggestions each chat has ("N recommendations"): asked each time the list
  // shows (and the chats change), counted once per chat as shown.
  const [recs, setRecs] = useState<Record<string, number>>({})
  const recsSeen = useRef(new Set<string>())
  useEffect(() => {
    if (!open || !orgOn || view !== "threads") return
    let live = true
    // A moment first: a burst of changes (a sync, a long answer saving) counts once (2.6 (91)).
    const timer = setTimeout(() => {
      void sendBackground<OrganizeCountsReply>({ type: "organizeCounts" }).then((reply) => {
        if (!live || !reply?.ok) return
        setRecs(reply.counts)
        for (const id of Object.keys(reply.counts)) {
          if (recsSeen.current.has(id)) continue
          recsSeen.current.add(id)
          orgEvent({ kind: "organize", action: "shown", what: "badge" })
        }
      })
    }, 600)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [open, orgOn, view, threadList])

  // The first suggestion taken: that from now on they come by themselves (once). 2.6 (95): a bar that goes by itself,
  // not a line left at the end of the chat; after the bar of the move (its Undo comes first), if there is one.
  const won = () => {
    if (!cards || cards.firstWin) return
    setFirstWin(threadRef.current)
    void setOrganizeCards({ firstWin: true }).then(setCards)
    orgEvent({ kind: "organize_promo", action: "shown", where: "first_win" })
  }
  useEffect(() => {
    if (!firstWin || undoBar || !open || view !== "chat") return
    // As long as a move's bar (5 s, and a scroll takes it): a confirmation, nothing to act on.
    if (firstWin === threadRef.current && orgOn) setUndoBar({ text: t("orgFirstWin"), actions: [], kind: "move" })
    setFirstWin(null)
  }, [firstWin, undoBar, open, view])

  const takeTag = (index: number, tag: string) => {
    setMessages((list) => list.map((m, i) => (i !== index ? m : {
      ...m,
      tags: cleanTags([...(m.tags ?? []), tag]),
      accepted: { ...m.accepted, tags: cleanTags([...(m.accepted?.tags ?? []), tag]) }
    })))
    setOrg((o) => o && { ...o, tags: o.tags.filter((x) => x.index !== index) })
    orgEvent({ kind: "organize", action: "accepted", what: "tag" })
    won()
  }
  const refuseTag = (index: number, tag: string) => {
    setMessages((list) => list.map((m, i) => (i !== index ? m : { ...m, dismissed: { ...m.dismissed, tags: cleanTags([...(m.dismissed?.tags ?? []), tag]) } })))
    setOrg((o) => o && { ...o, tags: o.tags.filter((x) => x.index !== index) })
    orgEvent({ kind: "organize", action: "dismissed", what: "tag" })
  }

  /** Shows chat `id` as it is in `threads` (after a move or its undo). */
  const showChat = (id: string, threads: Threads) => {
    threadRef.current = id
    setKind(threads[id]?.kind)
    void setActiveThread(id)
    setMessages(threads[id]?.m ?? [])
    setError(null)
    setView("chat")
  }
  const undoChatMove = async (undo: MoveUndo) => {
    setUndoBar(null)
    const threads = await undoBlockMove(undo)
    showLists(threads)
    const here = threadRef.current
    if (here === undo.source || here === undo.target) {
      const show = threads[undo.source] && !threads[undo.source].deleted ? undo.source : here
      if (show === here) keepPlaceFor.current = threads[here]?.m.length ?? -1
      showChat(show, threads)
    }
    // Taken back: the same move isn't suggested again.
    const keys = new Set(undo.keys)
    if (threadRef.current === undo.source) {
      setMessages((list) => list.map((m) => (keys.has(entryKey(m)) ? { ...m, dismissed: { ...m.dismissed, move: true as const } } : m)))
    }
    orgEvent({ kind: "organize", action: "undone", what: undo.before.target ? "move" : "new" })
  }
  const takeMove = async (move: OrganizeMove) => {
    if (move.from) return void takeMergeHere(move, move.from)
    const source = threadRef.current
    const target = move.to ?? newThreadId()
    setOrg(null)
    const moved = await moveBlock(source, move.start, move.end, target)
    if (!moved) return
    showLists(moved.threads)
    const left = moved.threads[source]
    // The panel stays on this chat ("Open" goes to the other one), unless nothing is left in it: then it's
    // the other one already, without "Open".
    const stays = left && !left.deleted ? left : null
    if (stays) {
      keepPlaceFor.current = stays.m.length
      setMessages(stays.m)
    } else showChat(target, moved.threads)
    orgEvent({ kind: "organize", action: "accepted", what: move.to ? "move" : "new", why: move.why })
    setUndoBar({
      text: t(move.why === "merge" ? "orgMerged" : "orgMoved", move.toName),
      kind: "move",
      actions: [
        { label: t("orgUndo"), run: () => void undoChatMove(moved.undo) },
        ...(stays ? [{ label: t("orgOpen"), run: () => { setUndoBar(null); void loadThreads().then(({ threads }) => showChat(target, threads)) } }] : [])
      ]
    })
    won()
  }
  // 2.6 (95): the older chat joins this one (the merge shown in the newer chat, where the person is): its messages come
  // in by time, the panel stays here; Undo puts it back and the merge isn't suggested again.
  const takeMergeHere = async (move: OrganizeMove, from: string) => {
    const here = threadRef.current
    setOrg(null)
    const older = (await loadThreads()).threads[from]
    if (!older || older.deleted) return
    const moved = await moveBlock(from, 0, older.m.length - 1, here)
    if (!moved) return
    showLists(moved.threads)
    if (moved.threads[here]) {
      keepPlaceFor.current = moved.threads[here].m.length
      setMessages(moved.threads[here].m)
    }
    orgEvent({ kind: "organize", action: "accepted", what: "move", why: "merge" })
    setUndoBar({
      text: t("orgMergedHere", move.toName),
      kind: "move",
      actions: [{
        label: t("orgUndo"),
        run: () => {
          setUndoBar(null)
          void undoBlockMove(moved.undo).then(async (threads) => {
            await refuseMerge(from, here)
            showLists(threads)
            if (threadRef.current === here && threads[here]) {
              keepPlaceFor.current = threads[here].m.length
              setMessages(threads[here].m)
            }
            orgEvent({ kind: "organize", action: "undone", what: "move" })
          })
        }
      }]
    })
    won()
  }
  // 2.7 (109), the owner on 108: «явно не хватает опции в меню <…> перенести ответ на другой чат». «…» ▸ Move to another
  // chat: the answer with its question (a note by itself) goes to the chat picked, or a new one (ux/moveAnswer.ts); its
  // tags, pin, highlights and reminder are on it, its collections' cards follow it. The panel stays here (unless nothing
  // is left); the bar has Undo and Open.
  const [moving, setMoving] = useState<number | null>(null)
  const moveFor = (idx: number): (() => void) | undefined =>
    !historyMode && partial === null && !picked && moveRange(messages, idx) ? () => setMoving(idx) : undefined
  moveForRef.current = moveFor
  const undoAnswerMove = async (undo: MoveUndo) => {
    setUndoBar(null)
    const threads = await undoBlockMove(undo)
    await collectionsFollow(undo.target, undo.source, undo.keys)
    showLists(threads)
    const here = threadRef.current
    if (here === undo.source || here === undo.target) {
      const show = threads[undo.source] && !threads[undo.source].deleted ? undo.source : here
      if (show === here) keepPlaceFor.current = threads[here]?.m.length ?? -1
      showChat(show, threads)
    }
    void sendBackground({ type: "useEvent", f: "quiet", a: "move_undone" })
  }
  const moveAnswerTo = async (idx: number, to: string | null) => {
    setMoving(null)
    const source = threadRef.current
    const list = messages
    const range = moveRange(list, idx)
    if (!range) return
    const target = to ?? newThreadId()
    // What the panel shows is what moves (its save may still be on its way).
    await saveThread(source, list)
    const moved = await moveBlock(source, range.start, range.end, target)
    if (!moved) return
    await collectionsFollow(source, target, moved.undo.keys)
    showLists(moved.threads)
    const left = moved.threads[source]
    const stays = left && !left.deleted ? left : null
    if (stays) {
      keepPlaceFor.current = stays.m.length
      setMessages(stays.m)
    } else showChat(target, moved.threads)
    const there = moved.threads[target]
    const sourceSpace = spaces.of(moved.undo.before.source).id
    void sendBackground({ type: "useEvent", f: "quiet", a: "moved", to: !to ? "new" : spaces.of(there).id !== sourceSpace ? "space" : "chat" })
    setUndoBar({
      text: t("orgMoved", threadName(there)),
      kind: "move",
      actions: [
        { label: t("orgUndo"), run: () => void undoAnswerMove(moved.undo) },
        ...(stays ? [{ label: t("orgOpen"), run: () => { setUndoBar(null); void loadThreads().then(({ threads }) => showChat(target, threads)) } }] : [])
      ]
    })
  }
  const refuseMove = (move: OrganizeMove) => {
    // A merge turned down (2.6 (94)) is kept with the chat, not on its messages: they may still go elsewhere. 2.6 (95):
    // turned down in the newer chat, it's kept with the older one, so neither shows it again.
    if (move.why === "merge" && move.to) {
      void (move.from ? refuseMerge(move.from, threadRef.current) : refuseMerge(threadRef.current, move.to)).then(() => setOrgAgain((n) => n + 1))
      setOrg((o) => o && { ...o, move: null })
      orgEvent({ kind: "organize", action: "dismissed", what: "move", why: move.why })
      return
    }
    setMessages((list) => list.map((m, i) => (i < move.start || i > move.end ? m : { ...m, dismissed: { ...m.dismissed, move: true as const } })))
    setOrg((o) => o && { ...o, move: null })
    orgEvent({ kind: "organize", action: "dismissed", what: move.to ? "move" : "new", why: move.why })
    // Once the turned-down messages are saved, the run looks again (2.6 (95): then the name, if nothing else moves).
    setTimeout(() => setOrgAgain((n) => n + 1), 1_200)
  }

  // The bar lives its seconds (undoClock.ts), then goes; before that an action takes it: a question, a note, another
  // chat, a new bar or its own buttons (they clear it there). After a delete, touching or scrolling the chat leaves
  // it (2.5: a scroll used to take the Undo away). The bar after a move also goes on a scroll or a swipe, past its
  // first seconds. A pointer resting on the bar holds it.
  const barShownAt = useRef(0)
  const barUntil = useRef(0)
  const [barHeld, setBarHeld] = useState(false)
  useEffect(() => {
    setBarHeld(false)
    if (!undoBar) return
    barShownAt.current = Date.now()
    barUntil.current = barDeadline(undoBar.kind ?? "undo", barShownAt.current)
  }, [undoBar])
  useEffect(() => {
    if (!undoBar || barHeld) return
    const timer = setTimeout(() => setUndoBar(null), Math.max(0, barUntil.current - Date.now()))
    return () => clearTimeout(timer)
  }, [undoBar, barHeld])
  const holdBar = useCallback((on: boolean) => {
    if (!on) barUntil.current = deadlineAfterHold(barUntil.current, Date.now())
    setBarHeld(on)
  }, [])
  useEffect(() => {
    const list = listRef.current
    const kind = undoBar?.kind
    if (kind !== "move" || !list) return
    const goes = () => { if (goesOnWork(kind, barShownAt.current, Date.now())) setUndoBar(null) }
    // A finger that moves (a scroll or a swipe), not a tap.
    let from: { x: number; y: number } | null = null
    const start = (e: TouchEvent) => { const p = e.touches[0]; from = p ? { x: p.clientX, y: p.clientY } : null }
    const move = (e: TouchEvent) => {
      const p = e.touches[0]
      if (from && p && Math.hypot(p.clientX - from.x, p.clientY - from.y) > 12) goes()
    }
    list.addEventListener("wheel", goes, { passive: true })
    list.addEventListener("touchstart", start, { passive: true })
    list.addEventListener("touchmove", move, { passive: true })
    return () => {
      list.removeEventListener("wheel", goes)
      list.removeEventListener("touchstart", start)
      list.removeEventListener("touchmove", move)
    }
  }, [undoBar, view, open])

  // The message with text selected in it: its suggestions step aside for the Highlight bubble by the selection.
  const [selectingIdx, setSelectingIdx] = useState<number | null>(null)
  useEffect(() => {
    if (!open) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const onChange = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const list = listRef.current
        const root = list?.getRootNode()
        const node = root instanceof ShadowRoot ? panelSelectionStart(root) : null
        const msg = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(".cf-msg")
        const idx = msg && list?.contains(msg) ? Number(msg.dataset.index) : NaN
        setSelectingIdx(Number.isInteger(idx) ? idx : null)
      }, 150)
    }
    document.addEventListener("selectionchange", onChange)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("selectionchange", onChange)
    }
  }, [open])

  /** The row of suggestions under the message at `idx`: its tag, and the move of the block it ends. */
  const organizeRow = (idx: number): VNode | null => {
    if (!orgNow) return null
    const tag = orgNow.tags.find((x) => x.index === idx && messages[idx] && entryKey(messages[idx]) === x.key)?.tag
    const move = orgNow.move && orgNow.move.end === idx ? orgNow.move : undefined
    const name = orgName && idx === messages.length - 1 ? orgName : undefined
    if (!tag && !move && !name) return null
    return (
      <OrganizeRow
        tag={tag}
        move={move}
        name={name}
        onName={() => {
          if (!name) return
          const chat = threadRef.current
          setOrg((o) => o && { ...o, name: null })
          void settleNameSuggestion(chat, true).then(() => putName(chat, name, "drift"))
        }}
        onNameNo={() => {
          if (!name) return
          setOrg((o) => o && { ...o, name: null })
          void settleNameSuggestion(threadRef.current, false)
          orgEvent({ kind: "organize", action: "dismissed", what: "name", why: "drift" })
        }}
        quiet={idx === selectingIdx}
        onTag={() => tag && takeTag(idx, tag)}
        onTagNo={() => tag && refuseTag(idx, tag)}
        onMove={() => move && void takeMove(move)}
        onMoveNo={() => move && refuseMove(move)}
      />
    )
  }

  // Cards: turn suggestions on (Pro, off, the chat looks like it needs them), "Everything in one chat?" (without Pro),
  // and after the third tag (without Pro). Each once; closing one is final.
  const shownChat: Thread = { id: threadRef.current, u: 0, m: messages }
  const chatBlocks = pageBlocks(messages)
  const mixed = messages.length > 0 && !historyMode && looksMixed(shownChat, orgCfg)
  const pageElsewhere = chatBlocks.length >= 2 && chatBlocks.some((b) => b.url && threadList.some((x) => x.id !== threadRef.current && x.m.some((e) => e.page?.url === b.url)))
  // Nothing until the plan is known: a Pro user mustn't see the free card while the status loads.
  const idle = status !== null && !status.offline && !streaming && !historyMode && !picked && !error
  const consentCard = TARGET === "safari" && hasPro(plan) && Boolean(status?.organize?.on) && !settings.organize && cards !== null && !cards.consent && idle && (mixed || pageElsewhere)
  const promoOk = TARGET === "safari" && !hasPro(plan) && cards !== null && idle
  const messCard = promoOk && !cards?.mess?.closed && (messFor === threadRef.current ||
    (mixed && !cards?.mess?.chats.includes(threadRef.current) && Date.now() - (cards?.mess?.at ?? 0) > orgCfg.messHours * 3_600_000))
  useEffect(() => {
    if (!messCard || messFor === threadRef.current) return
    const id = threadRef.current
    setMessFor(id)
    void setOrganizeCards({ mess: { chats: [...(cards?.mess?.chats ?? []), id].slice(-50), at: Date.now() } }).then(setCards)
    orgEvent({ kind: "organize_promo", action: "shown", where: "inchat_mess" })
  }, [messCard])
  // They come after the chat (once the plan is known): bring them into view, as the offer card does.
  const chatCard = consentCard || messCard
  useEffect(() => {
    if (chatCard) requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }))
  }, [chatCard])
  useEffect(() => {
    if (upsell && TARGET === "safari" && !hasPro(plan)) orgEvent({ kind: "organize_promo", action: "shown", where: "pro_card" })
  }, [upsell])

  /** Tags the user set on a message: after their third tag in all, what organizing does (without Pro, once). */
  const userTags = (index: number, next: string[]) => {
    const known = new Set(allTags(threadList).map((x) => x.tag.toLowerCase()))
    for (const m of messages) for (const tag of m.tags ?? []) known.add(tag.toLowerCase())
    const added = cleanTags(next).filter((tag) => !known.has(tag.toLowerCase())).length
    tagMessage(index, next)
    // 2.6 (98): a tag put on: organizing looks again now, so it's offered on the messages like this one in seconds.
    if (cleanTags(next).length) setTimeout(() => setOrgAgain((n) => n + 1), 600)
    if (known.size < 3 && known.size + added >= 3 && TARGET === "safari" && !hasPro(plan) && cards && !cards.thirdTag) {
      setTagsCard(true)
      void setOrganizeCards({ thirdTag: true }).then(setCards)
      orgEvent({ kind: "organize_promo", action: "shown", where: "third_tag" })
    }
  }
  const turnOnOrganize = (from: "card" | "settings") => {
    updateSettings({ organize: true })
    void setOrganizeCards({ consent: "accepted" }).then(setCards)
    orgEvent({ kind: "organize_optin", action: "accepted", from })
  }
  const tryOrganizePro = (where: "inchat_mess" | "third_tag" | "settings") => {
    orgEvent({ kind: "organize_promo", action: "tap", where })
    if (byok) upgrade("pro_only")
    else void openApp("subscribe", "organize")
  }
  const organizeCardsView = () => (
    <>
      {consentCard && slot === "organize_consent" && (
        <OrganizeCard
          kind="consent"
          onPrimary={() => {
            coach.tap("organize_consent")
            coach.done("organize_consent")
            turnOnOrganize("card")
          }}
          onClose={() => {
            coach.dismiss("organize_consent")
            void setOrganizeCards({ consent: "declined" }).then(setCards)
            orgEvent({ kind: "organize_optin", action: "declined", from: "card" })
          }}
        />
      )}
      {messCard && slot === "organize_mess" && (
        <OrganizeCard
          kind="mess"
          pro={byok ? (byokDiscount !== null ? t("upgradeProOff", byokDiscount) : t("upgradePro")) : undefined}
          onPrimary={() => {
            coach.tap("organize_mess")
            tryOrganizePro("inchat_mess")
          }}
          onClose={() => {
            coach.dismiss("organize_mess")
            setMessFor(null)
            void setOrganizeCards({ mess: { chats: cards?.mess?.chats ?? [], at: cards?.mess?.at ?? Date.now(), closed: true } }).then(setCards)
          }}
        />
      )}
      {slot === "organize_tags" && (
        <OrganizeCard kind="tags" pro={byok ? t("upgradePro") : undefined} onPrimary={() => {
          coach.tap("organize_tags")
          tryOrganizePro("third_tag")
        }} onClose={() => {
          coach.dismiss("organize_tags")
          setTagsCard(false)
        }} />
      )}
    </>
  )

  const theme = settings.theme === "auto" ? undefined : settings.theme
  // 109: the page's own controls in the ✦ circle's space colour, paler (styles.css .cf[data-tint]).
  const tint = pageTint(spaces.fabSpace?.color)
  // The last message is a question still without an answer (a note doesn't count).
  const lastIsUser = isQuestion(messages[messages.length - 1])
  // The conversation was last on another page: offer this page's actions.
  const onNewPage = messages.length > 0 && Boolean(lastPage(messages)) && lastPage(messages)?.url !== pageUrl
  // The chat's name over the page in the header (2.6 (94)): as the chats list shows it.
  const shownThreadNow = threadList.find((x) => x.id === threadRef.current)
  const headerName = view === "chat" && !historyMode && messages.length > 0 ? (shownThreadNow ? threadName(shownThreadNow) : threadTitle(messages)) : null
  // The line over the chat the panel opened on by itself (2.7, match.ts), until something is asked or written in it.
  const matchShown = Boolean(matchLine && matchLine.chat === threadRef.current && messages.length === matchLine.length)
  // The space the panel came from, while it still is one (107).
  const matchFrom = matchShown && matchLine?.from && spaces.multi ? spaces.spaces.find((x) => x.id === matchLine.from) ?? null : null

  // 2.7.1: the circle stays blue; its space shows as a halo (Spaces.tsx fabHalo), glowing up once as the space changes.
  const halo = fabHalo(spaces.fabSpace?.color)
  // (2.7.1, the owner on 117: no space halo on the send button — the chat's header already shows the space.)

  // The circle's height, and the in-page translation pill's beside it (2.7).
  const fabTop = fabDodge !== null ? `${fabDodge}px` : `${settings.fabY}%`

  // The agent's bubble by the circle (2.7.1): this tab's task with the chat closed, else another tab's notice.
  const hereBubble = !popup && !open && agentTask ? bubbleOf(agentTask, pendingKey(agentTask as never), true) : null
  const hereFresh = hereBubble && !(hereBubble.kind === "end" && (endSeen === agentTask?.id || Date.now() - (agentTask?.touchedAt ?? 0) > END_BUBBLE_MS))
  // (Another tab's finished task doesn't speak over a task working here: 126, a stand booking's «Not finished» over the
  // clinic task running in this tab.)
  const otherBubble = !popup && agentNotice ? bubbleOf(agentNotice, agentNotice.key ?? "", false) : null
  const workingHere = agentTask?.status === "running"
  const agentBubble = hereFresh ? hereBubble : otherBubble && !(workingHere && otherBubble.kind === "end") ? otherBubble : null
  agentBubbleRef.current = agentBubble
  const bubbleUp = !!agentBubble && fabVisible && !fabDrag.state.dragging && !bubble?.rect && !pageTyping && bubbleGone !== agentBubble.key
  const fabRing = agentBubble ? (agentBubble.kind === "end" && agentBubble.ok ? "done" : "needs") : agentNotice ? (agentNotice.status === "done" ? "done" : "needs") : null

  // ✦ seen (events-2.8 rung 7): once a device day, with the page's kind (and `first` the first time ever).
  useEffect(() => {
    if (!fabVisible || popup || !coach.ready) return
    const today = dayKey(Date.now())
    void chrome.storage.local.get(FAB_SHOWN_KEY).then((got) => {
      const last = got[FAB_SHOWN_KEY] as string | undefined
      if (last === today) return
      void chrome.storage.local.set({ [FAB_SHOWN_KEY]: today })
      // `first`: the first time ever for someone who never opened the panel (an update from 2.7 has no mark yet).
      void sendBackground({ type: "useEvent", f: "fab", a: "shown", page: pageKindNow(), ...(!last && coachRef.current?.panelOpens === 0 && coachRef.current.armed ? { first: 1 } : {}) })
    }).catch(() => undefined)
  }, [fabVisible, coach.ready])

  // ------------------------------------------------------------ never an empty panel (2.8, В4.1, В4.2, В6.2)
  // Ready questions about this page in the empty chat: the "ask" arm from its first opening, everyone once they've had an
  // answer (the returner's panel). Not over the guide, the tour or an agent task's card.
  const showReady = !popup && !historyMode && messages.length === 0 && partial === null && !agentCardShown && contextKind === "page" &&
    guide === null && !touring && arm !== null && coach.ready && (arm === "ask" || (tourSeen && (coach.answers > 0 || coach.day >= 2)))
  const readyQuestions = showReady ? readyFor(pageKind(document, location.href), mediaOn) : []
  // The chat the person was in last, when this one is new: «Continue «…»» (with an answer in it, the last two weeks).
  const lastChat = showReady && coach.answers > 0
    ? threadList.find((th) => th.id !== threadRef.current && th.kind !== "history" && th.m.some((e) => e.role === "assistant") && Date.now() - (th.a ?? th.u) < 14 * 86_400_000) ?? null
    : null
  // The consent in the question's own tap (В6.3) is the ask arm's, for a new install; anyone else asked with ready
  // questions gets the consent card as before (R5: not «Agree and ask» to someone from 2.7 who never gave it).
  const consentInTap = consent !== "ok" && arm === "ask" && coach.armed
  const askReady = (text: string) => {
    if (!consentInTap) return ask(text, { via: "ready" })
    // The question's own button said «Agree and ask» over the consent's text: given by this tap.
    void consentSaved().then((saved) => {
      if (!saved) return setLinkLost(true)
      setConsent("ok")
      setTimeout(() => askRef.current(text, { via: "ready" }), 0)
    })
  }

  // ------------------------------------------------------------ one capability a day (2.8, В5)
  // A page line's tap does its feature on this page once the panel is open: Find similar's card, Listen, a watch on the
  // page, the summary, the agent's Do (Pro; its offer otherwise). Paid ones lead to their plans or taste by their own way.
  const DO_IT: ReadonlySet<string> = new Set(["similar", "listen", "watch", "summary", "agent"])
  const doHint = (id: string) => {
    if (id === "similar") return openSimilar("chip")
    if (id === "listen") return void listenPage()
    if (id === "watch") {
      const watcher = listsKind("watch") ? pageWatcher() : null
      if (watcher) watcher({ url: source.href(), title: source.title() })
      return
    }
    if (id === "summary") {
      const summarize = actions.find((a) => a.id === "summarize")
      if (summarize) runAction(summarize)
      return
    }
    if (id === "agent") {
      if (!agentHereRef.current) return
      if (!hasPro(plan)) return setAgentUpsell(true)
      setNoteMode(false)
      setAgentMode(true)
      setTimeout(() => inputRef.current?.focus(), 60)
    }
  }
  const doHintRef = useRef(doHint)
  doHintRef.current = doHint
  // The question an answer offering Google was for (В5.6): the latest answer's, when it says the page lacks it.
  const lastAnswer = messages[messages.length - 1]
  const webFor = lastAnswer?.role === "assistant" && lastAnswer.web && !lastAnswer.grounding && partial === null && !historyMode
    ? messages.slice(0, -1).reverse().find((e) => e.role === "user" && !e.note) ?? null
    : null

  // ------------------------------------------------------------ the hint coordinator (2.8, В3.1)
  // Every prompt says here whether it fits now; the coordinator gives one of them the slot (coach/rules.ts). Prompts on
  // the page need the panel closed; prompts in the panel need it open on the chat.
  const coachWants: CoachHint[] = []
  const wantIf = (id: CoachHint, on: unknown) => void (on && coachWants.push(id))
  const pageFree = fabVisible && !fabDrag.state.dragging && !bubble?.rect && !bubbleUp
  const mediaDue = contextKind === "page" && source.kind() !== "page" && hintDue(source.kind() as HintKey)
  const chatFree = open && view === "chat" && !historyMode && partial === null && !pending && !pageHints.chat
  wantIf("fab_pulse", fabVisible && coach.ready && coach.panelOpens === 0)
  if (pageHints.line) wantIf(`page_${pageHints.line}` as CoachHint, pageFree)
  wantIf("cookie_line", cookieLine.line && !fabDrag.state.dragging && !bubbleUp)
  wantIf("sel_ask", selHint && bubble?.rect && !open)
  wantIf("organize_consent", open && consentCard)
  wantIf("organize_mess", open && messCard)
  wantIf("organize_tags", open && tagsCard && !messCard && promoOk)
  wantIf("byok_offer", open && byokCard && byokDiscount !== null && !error && partial === null)
  wantIf("renewal", open && renewal === "ask" && !error && partial === null)
  wantIf("media_tip", chatFree && mediaDue)
  wantIf("invite", chatFree && inviteNew)
  wantIf("whatsnew", chatFree && !inviteNew && hintDue("new27") && !mediaDue)
  wantIf("side", chatFree && !inviteNew && hintDue("side") && !hintDue("new27") && !mediaDue)
  wantIf("chats_tip", open && view === "threads" && hintDue("chats") && threadList.length > 0 && guide !== "chatList" && !(guide && PLAN_VIEW[guide] === "threads"))
  wantIf("note_tip", open && noteHint && draft.trim() && !noteMode && !sendMenu)
  wantIf("google_offer", open && view === "chat" && webFor)
  wantIf("collect_tip", open && view === "chat" && collectOffer !== null && collectOffer < messages.length && !picked)
  // What the person is in the middle of holds every hint: the consent, the guide or the tour, the plans, the limit.
  // (Ready questions that carry the consent are the consent too: nothing beside them until it's given.)
  // (The limit card and the return discount are purchase surfaces: when one is due, hints wait — never the other way.)
  const coachFlow = guide !== null || touring || (open && (pending !== null || findConsent !== null || plansOpen !== null || memoryOffer !== null || error?.code === "LIMIT_REACHED" || offerOnScreen || (showReady && consentInTap)))
  const slot = coach.pick(coachWants, coachFlow)
  // A page line counts as shown once it holds the slot (R4: picked but held back, it was counted unseen).
  const lineUp = !!pageHints.line && slot === `page_${pageHints.line}`
  useEffect(() => {
    if (lineUp) pageHints.seen()
  }, [lineUp, pageHints.line])
  const pulse = slot === "fab_pulse"
  // What the first screen of an opening shows (panel.open's screen).
  screenNowRef.current = () =>
    guide !== null ? "guide" : touring ? "tour" : agentCardShown ? "agent" : plansOpen !== null ? "plans" : messages.length > 0 ? "chat" : showReady ? "ask" : "empty"

  // ------------------------------------------------------------ render
  return (
    <div class="cf" data-theme={theme} data-size={settings.textSize} data-layout={layout} data-side={side} data-glow={pageHints.glow ?? undefined} data-touch={touch ? "1" : undefined} data-density={density}
      data-tint={tint ? spaces.fabSpace?.color : undefined} style={tint ?? undefined}>
      {/* Where fixed coordinates start, measured (fixedPlace.ts): the selection's buttons and ring are placed by it. */}
      <i class="cf-origin" aria-hidden="true" ref={setFixedProbe} />
      <EdgeGlow side={fabDrag.state.glow ?? panelDrag.glow} />
      {fabVisible && (
        <button
          type="button"
          ref={fabRef}
          class={`cf-fab ${side} ${fabDrag.state.dragging ? "dragged" : "glide"}${haloFlash ? " flash" : ""}${fabRing ? ` agent-ring ${fabRing}` : ""}${pulse ? " first-pulse" : ""}`}
          data-halo={halo ? spaces.fabSpace?.color : undefined}
          style={{ top: fabTop, ...(halo && spaces.fabSpace ? spaceVars(spaces.fabSpace.color) : {}) }}
          aria-label={t("fabLabel")}
          title={t("fabLabel")}
          {...fabDrag.handlers}
        >
          <Icon.Sparkle size={22} />
          {jobs.unread.size > 0 && <span class="cf-fab-dot" role="status" aria-label={t("busyNew")} />}
          {/* Something plays with the panel closed (build 93): a speaker on the circle. */}
          {!open && (listen.state.at === "playing" || listen.state.at === "loading") && <span class="cf-fab-audio" role="status" aria-label={t("listenPlayingHere")}><SpeakerIcon size={11} /></span>}
        </button>
      )}

      {/* 2.8 (В2.5): until the panel is opened for the first time, the circle pulses softly with a short label by it. */}
      {pulse && fabVisible && !fabDrag.state.dragging && (
        <button type="button" class={`cf-fab-label ${side}`} style={{ top: fabTop }} onClick={() => {
          openViaRef.current = "fab"
          openFromHint()
        }}>{t("fabFirstLabel")}</button>
      )}

      {/* A page in another language (2.7): the pill to translate it in place, beside the circle on its side. */}
      {!popup && fabEnabled && !settings.fabHiddenSites.includes(source.site()) && (
        <TranslatePill
          side={side}
          top={fabTop}
          show={fabVisible && !fabDrag.state.dragging && !bubble?.rect && !bubbleUp}
          free={!hasPro(plan)}
          held={fabHeld}
          offerOk={slot === "translate_pill"}
          onWant={(on) => coach.want("translate_pill", on)}
          onHint={(what) => {
            // Only for the pill that offered itself (asked for by hand it's no hint).
            if (what === "done") coach.done("translate_pill")
            else if (slot === "translate_pill") (what === "tap" ? coach.tap : coach.dismiss)("translate_pill")
          }}
          onPlans={() => {
            show()
            openPlans("pro", "translate")
          }}
        />
      )}

      {/* The agent's question, the person's step or the task's end, by the circle with the chat closed (2.7.1). */}
      {bubbleUp && agentBubble && <AgentBubble data={agentBubble} side={side} top={fabTop} low={fabDodge !== null ? fabDodge > window.innerHeight / 2 : settings.fabY > 50} act={agentBubbleActs(agentBubble)} />}

      {/* Another tab's task with nothing to ask, by the circle: what it came to, and «Перейти к вкладке» (2.7.1). */}
      {agentNotice && noticeOpen && !agentBubble && fabVisible && (
        <AgentNoticeCard
          notice={agentNotice}
          side={side}
          top={fabTop}
          onGo={() => {
            setNoticeOpen(false)
            void sendBackground({ type: "agentGoTab" })
          }}
          onClose={() => {
            setNoticeOpen(false)
            setAgentNotice(null)
            void sendBackground({ type: "agentNoticeClear" })
          }}
        />
      )}

      {/* 2.7 (plan section 6): the page's hint by the circle, on its side (never with the translate pill). */}
      {pageHints.line && slot === `page_${pageHints.line}` && (
        <HintLine id={pageHints.line} side={side} top={fabTop} onTap={() => {
          const id = pageHints.line
          if (!id) return
          openViaRef.current = "hint"
          coach.tap(`page_${id}` as CoachHint)
          if (!DO_IT.has(id)) return pageHints.tap()
          // 2.8 (В5): the line does its feature, here, once the panel is open.
          pageHints.act()
          coach.done(`page_${id}` as CoachHint)
          openFromHint()
          setTimeout(() => doHintRef.current(id), 400)
        }} onClose={() => {
          coach.dismiss(`page_${pageHints.line}` as CoachHint)
          pageHints.close()
        }} />
      )}
      {cookieLine.line && slot === "cookie_line" && (
        <CookieLine line={cookieLine.line} side={side} top={fabTop} onClose={() => {
          coach.dismiss("cookie_line")
          cookieLine.close()
        }} />
      )}

      {/* The page reminder is set: said here too (on iPhone the selection, and its buttons, are gone by now). */}
      {shotOpen !== null && messages[shotOpen]?.shot && (
        <ShotViewer shot={messages[shotOpen].shot!} onClose={() => setShotOpen(null)} onCrop={(crop) => cropShot(shotOpen, crop)} />
      )}
      {remindSaved !== null && !bubble?.rect && !open && (
        <div class="cf-toast cf-snack" role="status" style={{ top: `${(window.visualViewport?.offsetTop ?? 0) + (window.visualViewport?.height ?? window.innerHeight) - 64}px` }}>
          <Bell size={14} /> {remindSaved > 0 ? t("uxRemindSaved", remindLabel(remindSaved)) : remindSaved < 0 ? t("uxRemindNotSet") : t("uxRemindNoApp")}
        </div>
      )}
      {later && !open && laterSheet(true)}
      {guide === "pick" && !open && !bubble?.rect && <GuidePill touch={touch} onSkip={() => endGuide("skip")} />}

      {bubble?.rect && !open && !popup && !fieldLayer && (
        <SelectionBubble rect={bubble.rect} touch={touch} guide={guide === "ask"} onPlace={onBubblePlace}>
          {noteSaved ? (
            <div class={`cf-bubble-saved ${savedShot ?? ""}`} role="status">
              {savedShot === "pick" ? (
                <>
                  {/* 107, the owner: a note by the selection offers the page's snapshot here, in the same line. */}
                  <span class="cf-saved-what"><CameraIcon size={14} /></span>
                  <button type="button" class="cf-saved-kind" {...press(() => void savedShoot("visible"))}>{t("shotVisible")}</button>
                  <button type="button" class="cf-saved-kind" {...press(() => void savedShoot("full"))}>{t("shotFull")}{!proRef.current && <span class="cf-shot-pro">Pro</span>}</button>
                </>
              ) : savedShot === "pro" ? (
                <>
                  <span class="cf-saved-text">{t("shotProOnly")}</span>
                  <button type="button" class="cf-saved-kind" {...press(() => {
                    void sendBackground({ type: "useEvent", f: "shot", a: "plans" })
                    void openApp("subscribe")
                  })}><span class="cf-shot-pro">Pro</span></button>
                  <button type="button" {...press(() => show())}>{t("selNoteOpen")}</button>
                </>
              ) : (
                <>
                  <span class="cf-saved-text">
                    {savedShot === "busy" ? <span class="cf-add-dots"><span /><span /><span /></span> : savedShot === "failed" ? null : <Icon.Check />}
                    {" "}{savedShot === "busy" ? t("shotTaking") : savedShot === "added" ? t("shotAdded") : savedShot === "failed" ? t("shotFailed")
                      : remindSaved === null ? t("selNoteSaved") : remindSaved > 0 ? t("uxRemindSaved", remindLabel(remindSaved)) : remindSaved < 0 ? t("uxRemindNotSet") : t("uxRemindNoApp")}
                  </span>
                  {savedShot === "offer" && (
                    <button type="button" class="cf-saved-shot" aria-label={t("shotSwitch")} title={t("shotSwitch")} {...press(() => {
                      setSavedShot("pick")
                      savedSoon(8000)
                    })}><CameraIcon size={15} /> <span class="cf-sel-l">{t("shotAdd")}</span></button>
                  )}
                  {savedShot !== "busy" && <button type="button" {...press(() => show())}>{t("selNoteOpen")}</button>}
                </>
              )}
            </div>
          ) : (
            <>
              <div class="cf-bubble-row">
                {touch ? (
                  <>
                    {/* "Ask AI" always (the owner, build 75: shorter and clearer than "Ask ContextFlow"), and Google by its word. */}
                    <button type="button" class="primary" {...press(() => show(bubble))}><Icon.Sparkle size={16} /> {t("selAsk")}</button>
                    <button type="button" {...press(() => { show(bubble); setTimeout(() => runActionRef.current(SEL_GOOGLE), 60) })}>{t("actGoogle")}</button>
                    <button type="button" class="cf-sel-template" aria-label={t("qiTemplateButton")} title={t("qiTemplateButton")} {...press(() => newTemplate(bubble))}><QIcon.Template /> <span class="cf-sel-l">{t("qiTemplateButton")}</span></button>
                    {remindButton(bubble)}
                    {bubbleExtras}
                  </>
                ) : (
                  <>
                    {/* 2.6 (92), the owner: as narrow as the iPhone's. Explain, Translate, Find similar and the rest are the
                        chips in the field below, pulled along with the trackpad (or the mouse wheel). */}
                    <button type="button" class="primary" {...press(() => show(bubble))}><Icon.Sparkle size={14} /> {t("selAsk")}</button>
                    <button type="button" {...press(() => { show(bubble); setTimeout(() => runActionRef.current(SEL_GOOGLE), 60) })}><Icon.Search size={13} /> {t("actGoogle")}</button>
                    <button type="button" class="cf-sel-template" aria-label={t("qiTemplateButton")} title={t("qiTemplateButton")} {...press(() => newTemplate(bubble))}><QIcon.Template size={14} /> <span class="cf-sel-l">{t("qiTemplateButton")}</span></button>
                    {remindButton(bubble)}
                    {bubbleExtras}
                  </>
                )}
              </div>
              <div class="cf-bubble-ask">
                <SelField touch={touch} placeholder={t("selQuestion")} markUltra={markUltra} tone={similarTone(plan)} chips={!selDraft && !selFocus ? doFirst(SEL_CHIPS.flatMap((id) => forSelection(selAction(id), bubble.text) ?? []), agentHere) : []} onChip={(a) => {
                  selFeatureUsed()
                  void sendBackground({ type: "useEvent", f: "bubble", a: "action", what: a.id, via: "chip" })
                  show(bubble)
                  setTimeout(() => runActionRef.current(a), 60)
                }}>
                <input
                  type="text"
                  value={selDraft}
                  placeholder={t("selQuestion")}
                  aria-label={t("placeholderSelection")}
                  enterKeyHint="send"
                  autoComplete="off"
                  onFocus={() => {
                    selTyping.current = true
                    setSelFocus(true)
                  }}
                  onBlur={() => {
                    selTyping.current = false
                    setSelFocus(false)
                  }}
                  onInput={(e) => setSelDraft(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.isComposing) {
                      e.preventDefault()
                      askAboutSelection(bubble, selDraft)
                    } else if (e.key === "Escape") {
                      selTyping.current = false
                      setBubble(null)
                    }
                    e.stopPropagation()
                  }}
                  onKeyUp={(e) => e.stopPropagation()}
                  onKeyPress={(e) => e.stopPropagation()}
                />
                </SelField>
                {/* iPhone and iPad: send shows once there's a question, so the field has room for it. */}
                {selDraft.trim() && <button type="button" class="cf-bubble-send" disabled={!selDraft.trim()} aria-label={t("send")} title={t("send")} {...press(() => askAboutSelection(bubble, selDraft))}><Icon.ArrowUp /></button>}
                {/* 107, the owner: Note shows it's pressed, as the panel's does, from the touch until "Saved" comes. */}
                <button type="button" class={`cf-sel-note ${notePressed ? "pressed" : ""}`} aria-pressed={notePressed} title={t("selNoteTitle")} aria-label={t("selNote")} {...pressShown(setNotePressed, () => noteHold.current, () => {
                  setNotePressed(true)
                  void noteSelection(bubble, selDraft)
                })}><Icon.Pencil />{!(touch && narrowScreen()) && ` ${t("selNote")}`}</button>
              </div>
              {guide === "ask" ? (
                <div class="cf-bubble-hint guide">{t(touch ? "guideTapAskTouch" : "guideTapAskMouse", t("selAsk"))}</div>
              ) : (
                <>
                  {selHint && slot === "sel_ask" && <div class="cf-bubble-hint">{t("selHint")}</div>}
                  {!selHint && coach.may("sel_icons") && <SelIconsTip watching={listsKind("watch")} allowed={slot === "sel_icons"} onWant={(on) => coach.want("sel_icons", on)} />}
                </>
              )}
            </>
          )}
        </SelectionBubble>
      )}

      {open && layout === "sheet" && (
        <div
          class={`cf-backdrop ${visible ? "in" : ""}`}
          // Ignore the click of the very tap that opened the panel.
          onClick={() => Date.now() - openedAt.current > 500 && hide()}
          onTouchMove={(e) => e.preventDefault()}
        />
      )}

      {/* 2.6 (92), the owner: the selection the panel or its pop-up is about is ringed on the page. */}
      {glowRange && <SelectionGlow range={glowRange} />}
      {agentRing && agentTask && <AgentRing range={agentRing} />}
      {agentTask?.status === "running" && !open && (
        <AgentStrip
          state={agentTask}
          onOpen={() => {
            agentPeek.current = true
            show()
          }}
          onStop={() => void answerAgent("stop")}
          onAnswer={(a) => void answerAgent(a)}
        />
      )}

      {open && (
        <section
          ref={panelRef}
          class={`cf-panel ${visible ? "in" : ""}`}
          onClickCapture={noteLinkClick}
          data-space={spaces.multi ? spaces.current.color : undefined}
          role="dialog"
          aria-label="ContextFlow"
          style={{ ...(spaces.multi ? spaceVars(spaces.current.color) : {}), ...(layout === "sheet" && keyboard ? { bottom: `${keyboard}px`, maxHeight: `${window.visualViewport?.height ?? window.innerHeight}px` } : {}) }}
        >
          {layout === "sheet" && <div class="cf-grabber" onClick={hide} />}
          <header class="cf-header" {...panelDrag.handlers}>
            {view === "collections" ? (
              <span class="cf-logo"><Icon.Sparkle size={18} /></span>
            ) : view !== "chat" ? (
              <button type="button" class="cf-icon" onClick={() => {
                // Settings opened from the chats list's "…" (build 94) goes back to the list.
                const back = view === "trash" ? "threads" : view === "settings" ? settingsBack.current : "chat"
                settingsBack.current = "chat"
                setView(back)
              }} aria-label={t("back")}><Icon.Back /></button>
            ) : spaces.multi ? null : (
              <span class="cf-logo"><Icon.Sparkle size={18} /></span>
            )}
            {/* Build 95: in a chat, what the question is about (the selection, the page, the chats) is over the field
                (ctxRow), not here. 2.7: with two spaces or more, the space's switcher over a chat and the chats list. */}
            <div class="cf-title">
              {/* 2.7 «Подборки»: the window's tabs «Чат | Подборки». */}
              {view === "collections" ? (
                <div class="cf-col-tabs" role="tablist">
                  <button type="button" role="tab" aria-selected="false" onClick={() => setView("chat")}>{t("colChat")}</button>
                  <button type="button" role="tab" aria-selected="true">{t("colTab")}</button>
                </div>
              ) : spaces.multi && (view === "chat" || view === "threads") ? (
                <SpaceSwitcher
                  spaces={spaces.spaces}
                  current={spaces.current}
                  counts={spaces.counts}
                  bind={spaces.bind}
                  onPick={spaces.pick}
                  onNew={() => spaces.openNew("header")}
                  onEdit={spaces.openEdit}
                />
              ) : view !== "chat" && (
                <strong>{view === "settings" ? t("settings") : view === "templates" ? t("qiTemplatesTitle") : view === "trash" ? t("trashTitle") : t("chatsTitle")}</strong>
              )}
            </div>
            {spaces.toast && (
              <SpaceToast space={spaces.toast.space} text={spaces.toast.text} back={spaces.toast.back} phase={spaces.toast.phase} onHold={spaces.hold}
                onBack={() => {
                  const back = spaces.toast?.back
                  if (!back) return
                  void sendBackground({ type: "useEvent", f: "match", a: "toast_back", ...(matchLine ? { why: matchLine.why } : {}) })
                  setMatchLine(null)
                  spaces.back(back.id)
                }} />
            )}
            {colToast && <div class="cf-space-toast" role="status"><span>{colToast}</span></div>}
            {/* 2.7: the collections window, once the space has a collection (the first comes from «В подборку»). */}
            {view === "chat" && cols.shown.length > 0 && (
              <button type="button" class="cf-icon cf-col-open" onClick={() => { setColOpen(null); setView("collections") }} aria-label={t("colTab")} title={t("colTab")}><Icon.Collections /></button>
            )}
            {view === "chat" && messages.length > 0 && partial === null && (
              <button type="button" class="cf-icon" onClick={() => (picked ? setPicked(null) : pickMessages())} aria-pressed={Boolean(picked)} aria-label={t("shareChat")} title={chatCopied ? t("copied") : t("shareChat")}>
                {chatCopied ? <Icon.Check /> : <Icon.Share />}
              </button>
            )}
            {/* With every chat in Recently Deleted, still the way to it. */}
            {view === "chat" && (threadList.length > 0 || trashList.length > 0) && (
              <button type="button" class="cf-icon cf-chats-button" onClick={() => setView("threads")} aria-label={t("allChats")} title={t("allChats")}>
                <Icon.Chats />
                {spaces.inSpace.length > 0 && <span class="cf-badge">{spaces.inSpace.length}</span>}
              </button>
            )}
            {((view === "chat" && messages.length > 0) || view === "threads") && (
              <button type="button" class="cf-icon" onClick={newChat} aria-label={t("newChat")} title={t("newChat")}><Icon.Plus /></button>
            )}
            {/* Build 94: the chats list has its "…" too (its own items, PageMenu.tsx). */}
            {(view === "chat" || view === "threads") && (
              <span class="cf-page-more-wrap">
                <button type="button" class="cf-icon cf-page-more" aria-haspopup="menu" aria-expanded={pageMenu} aria-label={t("uxMorePage")} title={t("uxMorePage")} onClick={() => {
                  // Opened, and which item: to see whether Settings is still found a tap further.
                  if (!pageMenu) {
                    void sendBackground({ type: "useEvent", f: "menu", a: "open", via: view === "threads" ? "list" : "chat" })
                    void laterItems().then((items) => setLaterCount(countOf(items))).catch(() => setLaterCount({ remind: 0, watch: 0 }))
                    void planTourLater().then(setTourLater).catch(() => undefined)
                  }
                  setPageMenu(!pageMenu)
                }}><More size={18} /></button>
                {pageMenu && (
                  <PageMenu
                    onLater={view === "chat" ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: "chat", what: "later" })
                      void sendBackground({ type: "useEvent", f: "later", a: "open", via: "menu" })
                      setLater({ selection, range: selectedRange() })
                    } : undefined}
                    onWatchPage={view === "chat" && listsKind("watch") && pageWatcher() ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: "chat", what: "watch_page" })
                      pageWatcher()?.({ url: source.href(), title: source.title() })
                    } : undefined}
                    onSimilar={view === "chat" && contextKind === "page" && !historyMode ? () => openSimilar("menu") : undefined}
                    onNameChat={orgOn && view === "chat" && !historyMode && messages.length > 0 && !naming ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: "chat", what: "name_chat" })
                      nameByTopic()
                    } : undefined}
                    similarLocked={!similarAllowed(plan)}
                    reminders={laterCount.remind}
                    watches={listsKind("watch") ? laterCount.watch : null}
                    onReminders={() => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "reminders" })
                      openReminders("menu", "remind")
                    }}
                    onWatching={() => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "watching" })
                      openReminders("menu", "watch")
                    }}
                    onTips={() => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "tips" })
                      setTipsOpen(true)
                    }}
                    onSettings={() => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "settings" })
                      settingsBack.current = view === "threads" ? "threads" : "chat"
                      openSettingsAt(null)
                    }}
                    onListen={view === "chat" && TARGET === "safari" && source.readable() && source.kind() === "page" ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: "chat", what: "listen" })
                      void listenPage()
                    } : undefined}
                    ultra={isUltra(plan)}
                    tourLater={laterFits(plan, tourLater) && !guide ? (() => {
                      const later = tourLater
                      const steps = later.tier === "pro" ? PRO_TOUR : later.full ? ULTRA_FULL_TOUR : ULTRA_TOUR
                      return {
                        label: t("ptContinue", later.tier === "ultra" ? t("planUltra") : t("planPro"), resumeAt(steps, later) + 1, steps.length),
                        start: () => {
                          setPageMenu(false)
                          void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "plan_tour_later" })
                          startPlanTour(later.tier, "plan_later", undefined, later)
                        }
                      }
                    })() : undefined}
                    planTour={plan === "pro" || plan === "ultra" ? {
                      label: t("ptMenu", plan === "ultra" ? t("planUltra") : t("planPro")),
                      start: () => {
                        setPageMenu(false)
                        void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "plan_tour" })
                        startPlanTour(plan, "plan_menu")
                      }
                    } : undefined}
                    onIntro={(view === "threads" ? pageReadable : firstGuideRef.current()) ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "intro" })
                      startGuideRef.current("menu")
                    } : undefined}
                    onRate={TARGET === "safari" ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: view === "threads" ? "list" : "chat", what: "rate" })
                      rateApp("menu")
                    } : undefined}
                    trash={view === "threads" ? trashList.length : 0}
                    onTrash={view === "threads" ? () => {
                      setPageMenu(false)
                      void sendBackground({ type: "useEvent", f: "menu", a: "pick", via: "list", what: "trash" })
                      setUndoBar(null)
                      setView("trash")
                    } : undefined}
                    onClose={() => setPageMenu(false)}
                  />
                )}
              </span>
            )}
            <button type="button" class="cf-icon" onClick={hide} aria-label={t("close")} title={t("close")}><Icon.Close /></button>
          </header>
          {/* 2.6 (94): the chat's name, the whole width (a suggested name is judged against it; next to the page in the
              header it was cut to a few letters on an iPhone). */}
          {/* 2.6 (98), the owner: «Не хватает кнопки Назад в шапке с названием чата … для перехода в меню чатов». */}
          {headerName && (
            <div class="cf-chat-bar">
              <button type="button" class="cf-icon cf-chat-back" onClick={() => setView("threads")} aria-label={t("allChats")} title={t("allChats")}><Icon.Back /></button>
              {matchShown && !matchFrom && <span class="cf-match-label">{t("matchContinue")}</span>}
              <span class="cf-chat-bar-name" dir="auto" title={headerName}>{headerName}</span>
              {/* 2.7: «Продолжаю «…» · Новый чат»: one tap if the chat it opened on isn't the one. 110, the owner: from
                  another space, nothing here (it «перегружает шапку», the name was cut to a word): the header's colour
                  and name say the space, and the line over it says the switch, with the way back (SpaceToast). */}
              {matchShown && !matchFrom && (
                <button type="button" class="cf-match-new" onClick={() => {
                  void sendBackground({ type: "useEvent", f: "match", a: "line_new", why: matchLine!.why })
                  setMatchLine(null)
                  newChat()
                }}>{t("newChat")}</button>
              )}
            </div>
          )}

          {view === "threads" ? (
            <>
              {slot === "chats_tip" && (
                <div class="cf-upsell-wrap">
                  <Hint line={compact} icon={<Icon.Chats />} title={t("hintChatsTitle")} onDone={() => {
                    coach.done("chats_tip")
                    doneHint("chats")
                  }}>{t("hintChatsBody")}</Hint>
                </div>
              )}
              {findConsent && (
                <div class="cf-upsell-wrap">
                  <ConsentCard via="find" again={consent === "old"} onAccept={() => findConsent.resolve(true)} onDecline={() => findConsent.resolve(false)} />
                </div>
              )}
              {upsell && (
                <div class="cf-upsell-wrap">
                  <ProUpsell
                    feature={upsell}
                    offer={TARGET === "safari" && plan === "free" ? status?.offer ?? null : null}
                    byok={byok ? { discount: byokDiscount } : undefined}
                    onPro={() => (byok ? upgrade("pro_only") : void openApp("subscribe", "ai"))}
                    onOffer={redeemOffer}
                    onClose={() => setUpsell(null)}
                  />
                </div>
              )}
              <ThreadsView
                threads={spaces.inSpace}
                activeId={threadRef.current}
                onOpen={(id, at) => {
                  if (orgOn && recs[id]) orgEvent({ kind: "organize", action: "tap", what: "badge" })
                  spaces.followChat(threadList.find((x) => x.id === id))
                  // Another chat right after the panel opened on one by itself (2.7): it didn't fit.
                  const line = matchLineRef.current
                  if (line && id !== line.chat && Date.now() - line.at < 120_000) {
                    void sendBackground({ type: "useEvent", f: "match", a: "other", why: line.why })
                    setMatchLine(null)
                  }
                  openThread(id, at)
                }}
                onRename={renameChat}
                onDelete={deleteChatWithUndo}
                onNew={newChat}
                onPin={pinChat}
                onMove={moveChat}
                onOpenPage={openPage}
                pro={hasPro(plan)}
                onAskHistory={askHistory}
                onFind={findChats}
                findWaiting={findConsent !== null}
                onUpsell={setUpsell}
                findError={(code) => (code === "LIMIT_REACHED" ? t("limitProTitle") : errorText({ code: code as ErrorCode }))}
                onTags={tagChat}
                grouped={settings.groupByTags}
                onGrouped={(on) => updateSettings({ groupByTags: on })}
                touch={touch}
                trashCount={trashList.length}
                busy={rowMarks.working}
                unread={jobs.unread}
                watched={rowMarks.watched}
                bells={rowMarks.bells}
                onOpenTrash={() => {
                  setUndoBar(null)
                  setView("trash")
                }}
                onCollections={() => {
                  setUndoBar(null)
                  setColOpen(null)
                  setView("collections")
                  void sendBackground({ type: "useEvent", f: "collect", a: "open", via: "chats" })
                }}
                recs={orgOn ? recs : undefined}
                playing={playingChat}
                spaces={settings.spaces !== false ? {
                  all: threadList,
                  list: spaces.spaces,
                  current: spaces.current,
                  multi: spaces.multi,
                  of: spaces.of,
                  onMove: (id, space) => void spaces.move(id, space),
                  onNew: () => spaces.openNew("list")
                } : null}
              />
              <div class="cf-undo-host">{undoBar && <UndoBar text={undoBar.text} actions={undoBar.actions} onHold={holdBar} />}</div>
              {listen.state.at !== "idle" && <footer class="cf-listen-dock">{listenBar}</footer>}
            </>
          ) : view === "collections" ? (
            <>
              {findConsent && (
                <div class="cf-upsell-wrap">
                  <ConsentCard via="find" again={consent === "old"} onAccept={() => findConsent.resolve(true)} onDecline={() => findConsent.resolve(false)} />
                </div>
              )}
              <CollectionsWindow
                key={colOpen ?? "first"}
                openId={colOpen}
                all={cols.all}
                shown={cols.shown}
                space={spaces.current.id}
                pro={hasPro(plan)}
                lang={t("langCode")}
                pageUrl={source.href()}
                ask={askCollect}
                askConsent={collectConsent}
                onPro={collectPro}
                onOpenCard={openCard}
                onOpenPage={(url) => openPage(url)}
                onPdf={(id) => void sendBackground({ type: "openCollection", id })}
                onBack={() => {
                  setColOpen(null)
                  setView("chat")
                }}
                report={reportCollect}
              />
            </>
          ) : view === "trash" ? (
            <TrashView
              threads={trashList}
              onRestore={(id) => restoreFromTrash(id, "list")}
              onDelete={(id) => purgeFromTrash([id])}
              onDeleteAll={() => purgeFromTrash(trashList.map((th) => th.id))}
            />
          ) : view === "templates" ? (
            <TemplatesView
              touch={touch}
              consent={consent}
              onConsent={agreeQuietly}
              host={source.site()}
              onInsert={(tpl) => {
                hide()
                setTimeout(() => bus.dispatchEvent(new CustomEvent(QI_EVENTS.insertTemplate, { detail: tpl })), layout === "sheet" ? 240 : 0)
              }}
            />
          ) : view === "settings" ? (
            <SettingsView
              key={settingsAt ?? "settings"}
              at={settingsAt}
              settings={settings}
              status={status}
              usage={usage}
              loadSpent={loadSpent}
              platform={platform}
              site={source.site()}
              onChange={(patch) => {
                if (patch.organize === true) turnOnOrganize("settings")
                else updateSettings(patch)
                if (patch.spaces !== undefined) void sendBackground({ type: "useEvent", f: "space", a: "toggle", via: "settings", val: patch.spaces ? "on" : "off", spaces: spaces.count() })
                if (patch.fabSide) void sendBackground({ type: "useEvent", f: "side", a: "setting", what: patch.fabSide })
              }}
              onOrganizePro={() => tryOrganizePro("settings")}
              onUpgrade={() => (byok ? upgrade("settings") : void openApp("subscribe"))}
              onPlans={() => openPlans(hasPro(plan) || byok ? "ultra" : "pro", "settings")}
              onTaste={(feature) => openPlans("ultra", "settings", feature)}
              onYearly={(chosen) => {
                void sendBackground({ type: "useEvent", f: "plans", a: "yearly", plan: chosen, period: "yearly" })
                buyPlan(chosen, "yearly", "yearly")
              }}
              upgradeLabel={byokDiscount !== null ? t("upgradeProOff", byokDiscount) : t("upgradePro")}
              onManage={() => void openApp("manage")}
              onStatusChange={() => void refreshStatus(true)}
              onRedeem={redeemOffer}
              onOpenUrl={(url) => (url === LINKS.review ? rateApp("settings") : void sendBackground({ type: "openUrl", url }))}
              onOpenTemplates={() => setView("templates")}
              onSocial={(network) => {
                reportInsert({ kind: "social_open", network })
                void sendBackground({ type: "openUrl", url: network === "x" ? LINKS.x : LINKS.threads })
              }}
              onShowTour={() => {
                setView("chat")
                setTouring(true)
                setHints([])
                void resetHints()
              }}
              onChatsDeleted={() => {
                setMessages([])
                setError(null)
                setThreadList([])
                setTrashList([])
                void loadThreads().then(({ active }) => {
                  threadRef.current = active.id
                })
              }}
            />
          ) : (
            <>
              {/* The empty chat in a phone's sheet sits by the field (quiet.css), unless the guide or the tour has a card up
                  (the card then lies on nothing). A class, not :has(): Safari on iOS left the :has() rule unapplied. */}
              <div class={`cf-messages${messages.length === 0 && partial === null && !agentCardShown && !touring && !(guide !== null && guideIdle && !ON_PAGE.includes(guide)) ? " is-empty" : ""}`} ref={listRef} onClick={ux.onListClick}>
                {/* 2.6 (100): the bars in one place of their own, kept by its key. When the suggestions bar came, the list's
                    first child turned from the pinned bar into this box, and Preact took every message out and put it
                    back in: the chat jumped to its start (the owner on build 100). */}
                {!picked && (pinnedCount > 0 || barItems.length > 0) && (
                  <div key="topbars" class={`cf-topbars${pinnedCount && barItems.length ? " both" : ""}`}>
                    {ux.strip}
                    <SuggestionsBar items={barItems} compact={pinnedCount > 0} onOpen={openSuggestion} />
                  </div>
                )}
                {historyMode && messages.length === 0 && partial === null && (
                  <div class="cf-empty">
                    <div class="cf-empty-icon"><Icon.Sparkle size={28} /></div>
                    <h2>{t("askHistory")}</h2>
                    <p>{t("askHistoryEmpty")}</p>
                    <div class="cf-actions wrap">
                      {(["askHistoryEx1", "askHistoryEx2", "askHistoryEx3"] as const).map((key) => (
                        <button type="button" key={key} class="cf-chip" onClick={() => ask(t(key))}>{t(key)}</button>
                      ))}
                    </div>
                  </div>
                )}

                {/* (Not while an agent task's card is there: the card comes first, the director on the real-Safari shots.) */}
                {!historyMode && messages.length === 0 && partial === null && !agentCardShown && (
                  <div class="cf-empty">
                    {/* 2.8: with ready questions the icon goes (on an iPhone's sheet it was cut off at the top). */}
                    {!showReady && <div class="cf-empty-icon"><Icon.Sparkle size={28} /></div>}
                    <h2>{t("emptyTitle")}</h2>
                    {!showReady && <p>{t(contextKind === "selection" ? "emptySelection" : contextKind === "page" ? (source.kind() === "video" ? (mediaOn ? "emptyVideo" : "emptyVideoFree") : source.kind() === "pdf" ? (mediaOn ? "emptyPdf" : "emptyPdfFree") : "emptyPage") : "emptyNone")}</p>}
                    {/* 2.8: ready questions about this page, «Continue «…»», the consent in the same tap (ready/). */}
                    {showReady && (
                      <ReadyQuestions
                        questions={readyQuestions}
                        consentFirst={consentInTap}
                        again={consent === "old"}
                        onAsk={askReady}
                        last={lastChat ? { name: threadName(lastChat), open: () => {
                          void sendBackground({ type: "useEvent", f: "chat", a: "continue" })
                          openThread(lastChat.id)
                        } } : null}
                      />
                    )}
                    {actions.length > 0 && (
                      <ChipsRow cls="cf-actions" sig={chipsSig} arrows={!touch} still={guide !== null || touring}>
                        {actions.map((a) => (
                          chip(a, false)
                        ))}
                      </ChipsRow>
                    )}
                  </div>
                )}

                {messages.map((m, idx) =>
                  m.role === "user" ? (
                    <div class={`cf-msg user ${m.note ? "note" : ""} ${m.pinned ? "pinned-msg" : ""} ${picked ? "pickable" : ""} ${picked?.has(idx) ? "picked" : ""}`} key={idx} data-index={idx} {...pickProps(idx)} onContextMenu={m.note && !picked ? ux.contextMenu(idx) : undefined}>
                      <PageDivider entries={messages} index={idx} onOpen={(url) => openPage(url, threadRef.current, messageRef(messages, idx))} />
                      {m.note ? (
                        ux.wrap(m, idx, (
                          <div class="cf-bubble-note" dir="auto">
                            <NoteText entry={m} />
                            {m.shot && <ShotThumb shot={m.shot} onOpen={() => {
                              setShotOpen(idx)
                              void sendBackground({ type: "useEvent", f: "shot", a: "open", what: m.shot!.kind })
                            }} />}
                          </div>
                        ), !picked)
                      ) : (
                        <>
                        {m.cite && <AskedCite text={m.cite} />}
                        <div class="cf-bubble-user" dir="auto">
                          {m.mode === "google" && <span class="cf-user-mode"><Icon.Search size={12} /></span>}
                          {m.similarAsk !== undefined && <span class="cf-user-mode" title={t("similarTitle")} aria-label={t("similarTitle")}><SimilarIcon size={12} /></span>}
                          {m.label ?? m.content}
                          {m.similarAsk !== undefined && m.similarRegion && <span class="cf-user-where">{whereLabel(m.similarRegion, m.similarCountry)}</span>}
                        </div>
                        </>
                      )}
                      {m.sources && m.sources.length > 0 && <UsedSources notes={m.sources} />}
                      {/* 2.7.1, the design: an ordinary question that asks for an action gets «Сделать на этой странице?»
                          under it (the latest one only); the agent starts on the tap, with the question's words. */}
                      {!m.note && offerChip(idx)}
                      {m.note && messageFooter(m, idx, () => noteCopyText(m), () => noteShareText(messages, idx, shareLabels(chatLanguage(messages)), shareLinks()))}
                      {m.note && !picked && ux.addCard(m, idx)}
                    </div>
                  ) : (
                    <div class={`cf-msg ai ${m.pinned ? "pinned-msg" : ""} ${picked ? "pickable" : ""} ${picked?.has(idx) ? "picked" : ""}`} key={idx} data-index={idx} {...pickProps(idx)} onContextMenu={picked ? undefined : ux.contextMenu(idx)}>
                      {ux.wrap(m, idx, (
                        <>
                          {m.grounding && <div class="cf-grounded"><Icon.Search size={13} /> {t("googleBadge")}</div>}
                          {m.similar ? (
                            <SimilarList answer={m.similar} items={m.similar.items} onOpen={(url) => openPage(url, threadRef.current, messageRef(messages, idx))} onWatch={listsKind("watch") ? watchItem : undefined} tasteFoot={plan === "pro" ? <p class="cf-taste"><span>{t("tasteSimilarDone")}</span><button type="button" class="cf-link" onClick={() => openPlans("ultra", "similar", "similar")}>{ultraLine("similar", status?.plans)} ›</button></p> : null} />
                          ) : (
                            <Markdown text={historyMode ? linkChats(m.content, chatNames) : m.content} marks={m.marks} onCopyCode={(code) => void copyText(code)} onChat={historyMode ? openChatLink : undefined} />
                          )}
                          {m.grounding && <Sources grounding={m.grounding} />}
                          {!mediaOn && <MediaSkipped kinds={skippedFor(messages, idx)} onPro={tryPro} />}
                        </>
                      ), !picked)}
                      {messageFooter(m, idx, () => toPlainText(m.content), () => answerShareText(messages, idx, shareLabels(chatLanguage(messages)), shareLinks()))}
                      {!picked && offerChip(idx)}
                      {/* 2.8 (В6.1): two follow-up questions the answer came with, under the chat's latest answer. */}
                      {!picked && idx === messages.length - 1 && m.next && m.next.length > 0 && partial === null && !historyMode && (
                        <div class="cf-next" role="group" aria-label={t("rqTitle")}>
                          {m.next.map((q) => <button type="button" key={q} class="cf-next-q" dir="auto" onClick={() => ask(q, { via: "followup" })}>{q}</button>)}
                        </div>
                      )}
                      {/* 2.8 (В5.6): the answer needs what isn't on the page: a Google answer, one tap. */}
                      {!picked && idx === messages.length - 1 && slot === "google_offer" && webFor && (
                        <button type="button" class="cf-chip cf-google-offer" onClick={() => {
                          coach.tap("google_offer")
                          coach.done("google_offer")
                          ask(webFor.content, { mode: "google", via: "hint" })
                        }}><Icon.Search size={13} /> {t("googleOffer")}</button>
                      )}
                      {/* What it costs, said before the tap (the director: Free's Google answers are apart from the five). */}
                      {!picked && idx === messages.length - 1 && slot === "google_offer" && webFor && (
                        <p class="cf-google-cost">{hasPro(plan) ? t("googleOfferPro", search.proWeekly) : t("googleOfferFree", search.freeDaily)}</p>
                      )}
                      {/* 2.8 (В5.8): the second answer copied: keeping them in a collection, one tap. */}
                      {!picked && idx === collectOffer && slot === "collect_tip" && (
                        <div class="cf-collect-tip" role="note">
                          <p>{t("collectTip")}</p>
                          <div class="cf-card-actions">
                            <button type="button" class="cf-primary" onClick={() => {
                              coach.tap("collect_tip")
                              coach.done("collect_tip")
                              setCollectOffer(null)
                              setCollecting(idx)
                            }}>{t("collectTipAdd")}</button>
                            <button type="button" class="cf-link" onClick={() => {
                              coach.dismiss("collect_tip")
                              setCollectOffer(null)
                            }}>{t("offerLater")}</button>
                          </div>
                        </div>
                      )}
                      {!picked && ux.addCard(m, idx)}
                    </div>
                  )
                )}

                {partial !== null && (
                  <div class="cf-msg ai">
                    {similarRun ? <SimilarList items={similarRun.items} step={similarRun.step} pages={similarRun.pages} onOpen={openPage} light={similarMode(plan, tasteOf(status, "similar")) === "light"} /> : partial ? <Markdown text={splitNext(withoutItemMarker(partial).text).text} /> : <div class="cf-thinking"><span /><span /><span /> {t(reading === "video" ? "readingVideo" : reading === "pdf" ? "readingPdf" : streamMode === "google" ? "searching" : "thinking")}</div>}
                  </div>
                )}

                {/* 2.8 (the director): the agent asked for without Pro gets the plans message the other Pro features get
                    (Monthly first, the same buttons and route into the purchase, counted in chat_plans via "agent"),
                    with the agent named; its help stays one link away. */}
                {agentUpsell && agentSells && (
                  <PlanOffer
                    place="agent"
                    status={status}
                    title={t("gAgentTitle")}
                    body={t("agentProOnly")}
                    lines={[t("gAgentLine")]}
                    onChoose={(choice) => { setAgentUpsell(false); choosePlan(choice) }}
                    onEvent={offerEvent("agent")}
                    onClose={() => setAgentUpsell(false)}
                    extra={<>
                      {offer && (
                        <>
                          <div class="cf-card-actions">
                            <button type="button" class="cf-secondary" onClick={() => { offerEvent("agent")("discount"); redeemOffer(offer.code) }}><Icon.Sparkle size={14} /> {t("offerButton", offer.discount)}</button>
                          </div>
                          <p class="cf-offer-code">{t("offerByCode")}</p>
                        </>
                      )}
                      <p class="cf-offer-own"><button type="button" class="cf-link" onClick={() => setAgentHelp(!agentHelp)}>{t("agentHelpLink")}</button></p>
                    </>}
                  />
                )}
                {agentDeferred && !agentTask && (
                  <AgentDeferredCard
                    request={agentDeferred.request}
                    autoHere={agentAutoHere}
                    onStart={() => {
                      const d = agentDeferred
                      setAgentDeferred(null)
                      void startAgent(d.request, d.id)
                    }}
                    onCancel={() => {
                      void sendBackground({ type: "agentDeferCancel", id: agentDeferred.id })
                      setAgentDeferred(null)
                    }}
                    onAuto={(on) => {
                      setAgentAutoHere(on)
                      void setAutoStart(location.hostname, on)
                    }}
                  />
                )}
                {agentPast.map((p) => (
                  <AgentPanel
                    key={`past-${p.id}`}
                    state={p}
                    past
                    onAnswer={() => undefined}
                    onUndo={() => undefined}
                    onClose={() => {
                      void sendBackground({ type: "agentForgetPast", id: p.id })
                      setAgentPast((list) => list.filter((x) => x.id !== p.id))
                    }}
                    onHelp={() => setAgentHelp(!agentHelp)}
                  />
                ))}
                {agentTask && (
                  <AgentPanel
                    key={`${agentTask.id}-${agentTask.status}-${agentTask.step}`}
                    state={agentTask}
                    onAnswer={(a, chosen) => void answerAgent(a, chosen)}
                    onPlan={(approval, later) => void planAgent(approval, later)}
                    planFailed={agentPlanFailed}
                    saved={savedFacts}
                    onRemember={rememberFacts}
                    later={planLater ?? undefined}
                    onUndo={() => void sendBackground({ type: "agentUndo" })}
                    onClose={() => {
                      // (2.8, the owner's review of 116: Close never takes the task out of the chat — it stays as its record,
                      // the request, the result and the steps folded, and comes back with the panel.)
                      // (A task that did nothing — a plan cancelled before its first step — leaves no record.)
                      const id = agentTask.id
                      const keep = hasRecord(agentTask)
                      void sendBackground<{ past?: PanelAgent[] }>({ type: "agentClose", keep }).then((closed) => {
                        if (keep && closed?.past) setAgentPast(closed.past)
                      })
                      if (keep) setAgentPast((list) => list.some((x) => x.id === id) ? list : [...list, { ...agentTask, canUndo: false }])
                      setAgentTask(null)
                    }}
                    onHelp={() => setAgentHelp(!agentHelp)}
                  />
                )}
                {agentHelp && <div class="cf-card cf-agent-help" role="note"><p>{t("agentHelp")}</p></div>}
                {agentStartError && !agentTask && (
                  <div class="cf-card cf-agent" role="alert">
                    <p>{agentStartError}</p>
                    <div class="cf-card-actions"><button type="button" class="cf-secondary" onClick={() => setAgentStartError(null)}>{t("close")}</button></div>
                  </div>
                )}
                {agentLater && (
                  <AgentLaterCard
                    hasWatch={agentLater.hasWatch}
                    note={agentLater.note}
                    onClose={() => setAgentLater(null)}
                    onSet={(when, also) => void deferAgent(when, also)}
                    canAlso={!!agentLater.canAlso}
                    onAsk={agentLater.ask ? () => void askAgentNotify() : undefined}
                    past={!!agentLater.past}
                  />
                )}
                {similarCard === "pick" && partial === null && (
                  <SimilarPicker
                    title={similarSubject ? t("noteQuote", clip(similarSubject, 140)) : source.title() || source.site()}
                    region={settings.similarRegion ?? null}
                    country={status?.country ?? localeCountry()}
                    onRegion={(r) => updateSettings({ similarRegion: r })}
                    taste={tasteOf(status, "similar") ? <TasteLine feature="similar" usage={tasteOf(status, "similar")!} facts={status?.plans} onUltra={() => openPlans("ultra", "similar", "similar")} /> : null}
                    light={similarMode(plan, tasteOf(status, "similar")) === "light" ? { weekly: status?.plans.similarLightWeekly ?? SIMILAR_LIGHT_WEEKLY, ...(plan === "pro" ? { answers: status?.plans.similarProAnswers ?? SIMILAR_PRO_ANSWERS } : {}) } : undefined}
                    onFind={(condition, label, ask) => {
                      if (!similarSubject) return findSimilar(condition, label, false, undefined, undefined, ask)
                      // What was selected, in the question: "Find similar: “…”" (and the condition after it).
                      const quote = t("noteQuote", clip(similarSubject, 60))
                      findSimilar(condition, condition ? `${quote} · ${label}` : quote, false, similarSubject, undefined, ask)
                    }}
                    onClose={() => setSimilarCard(null)}
                  />
                )}
                {similarCard === "upsell" && (
                  <PlanOffer
                    place="ultra_only"
                    status={status}
                    title={t("similarTitle")}
                    body={t("similarUpsellText")}
                    lines={[t("similarUpsellChecked"), t("similarUpsellConditions"), t("similarUpsellWatch")]}
                    plans={["pro", "ultra"]}
                    onChoose={(choice) => { setSimilarCard(null); choosePlan(choice) }}
                    onEvent={offerEvent("ultra_only")}
                    onClose={() => setSimilarCard(null)}
                  />
                )}
                {similarCard !== null && typeof similarCard === "object" && similarCard.light && (
                  // 2.7: the light search's week used (when it comes back), or Pro's answers too few for one (how many it
                  // counts as, how many are left, when they're back); Ultra's searches.
                  <PlanOffer
                    place="limit"
                    status={status}
                    title={similarCard.answers ? t("limitProTitle") : t("similarTitle")}
                    body={similarCard.answers
                      ? `${t("similarAnswersShort", String(similarCard.answers), String(Math.max(0, (similarCard.limit?.limit ?? 0) - (similarCard.limit?.used ?? 0))))} ${t("limitProBody", timeUntil(similarCard.limit?.resetsAt))}`
                      : t("similarLightLimit", String(similarCard.limit?.limit ?? status?.plans.similarLightWeekly ?? SIMILAR_LIGHT_WEEKLY), similarCard.limit?.resetsAt ? new Date(similarCard.limit.resetsAt).toLocaleDateString(uiLang(), { weekday: "long" }) : "", String(status?.plans.similarWeekly ?? ULTRA_DEFAULTS.similarWeekly))}
                    lines={[t("similarUpsellChecked"), t("similarUpsellConditions"), t("similarUpsellWatch")]}
                    plans={["ultra"]}
                    onChoose={(choice) => { setSimilarCard(null); choosePlan(choice) }}
                    onEvent={offerEvent("limit")}
                    onClose={() => setSimilarCard(null)}
                  />
                )}
                {similarCard !== null && typeof similarCard === "object" && !similarCard.light && (
                  <div class="cf-card limit cf-similar-limit">
                    <p>{t("similarLimit", String(similarCard.limit?.limit ?? ""), similarCard.limit?.resetsAt ? new Date(similarCard.limit.resetsAt).toLocaleDateString(uiLang(), { weekday: "long" }) : "")}</p>
                    <div class="cf-card-actions"><button type="button" class="cf-secondary" onClick={() => setSimilarCard(null)}>{t("close")}</button></div>
                  </div>
                )}

                {messages.length > 0 && partial === null && !error && actions.length > 0 && lastIsUser === false && onNewPage && (
                  <div class="cf-newpage">
                    <div class="cf-divider"><span>{t("nowOnPage", source.title() || source.site())}</span></div>
                    <ChipsRow cls="cf-actions follow" sig={chipsSig} arrows={!touch} still={guide !== null || touring}>
                      {actions.map((a) => chip(a, true))}
                    </ChipsRow>
                  </div>
                )}

                {/* The chat is about this page (2.6 (98), the owner: with the chat about this very page open there were no
                    quick chips, while another page's chat had them under "Now on"): the same chips at the chat's end,
                    without the divider, less those already asked about this page. */}
                {messages.length > 0 && partial === null && !error && actions.length > 0 && lastIsUser === false && !onNewPage && (
                  <ChipsRow cls="cf-actions follow" sig={`${chipsSig}|${messages.length}`} arrows={!touch} still={guide !== null || touring}>
                    {actions.filter((a) => !messages.some((m) => m.label === actionLabel(a) && m.page?.url === pageUrl)).map((a) => chip(a, true))}
                  </ChipsRow>
                )}

                {/* 2.6 (91): a long answer for this chat under way off the panel (Find similar in the background). */}
                {jobs.running.has(threadRef.current) && partial === null && (
                  <div class="cf-busy-row" role="status"><span class="cf-busy-spin" aria-hidden="true" /> {t("busyWorking")}</div>
                )}
                {organizeCardsView()}

                {slot === "byok_offer" && byokDiscount !== null && (
                  <div class="cf-card offer">
                    <strong>{t("byokOfferTitle", byokDiscount)}</strong>
                    <p>{t("byokOfferBody", PRO_WEEKLY, search.proWeekly)}</p>
                    <div class="cf-card-actions">
                      <button type="button" class="cf-primary" onClick={() => { coach.tap("byok_offer"); coach.done("byok_offer"); setByokCard(false); upgrade("offer") }}><Icon.Sparkle size={14} /> {t("upgradeProOff", byokDiscount)}</button>
                      <button type="button" class="cf-secondary" onClick={() => { coach.dismiss("byok_offer"); setByokCard(false) }}>{t("offerLater")}</button>
                    </div>
                  </div>
                )}

                {renewal && (renewal === "thanks" || slot === "renewal") && !error && partial === null && (
                  <div class={`cf-card renewal ${renewal === "thanks" ? "done" : ""}`} role="group" aria-label={t("renewalBody")}>
                    {renewal === "thanks" ? (
                      <p>{t("renewalThanks")}</p>
                    ) : (
                      <>
                        <strong>{t("renewalTitle", status?.store?.expiresAt ? new Date(status.store.expiresAt).toLocaleDateString(uiLang()) : "")}</strong>
                        <p>{t("renewalBody")}</p>
                        <div class="cf-renewal-reasons">
                          {RENEWAL_REASONS.map((reason) => (
                            <button type="button" key={reason} class="cf-chip small" onClick={() => answerRenewal(reason)}>{t(RENEWAL_LABELS[reason])}</button>
                          ))}
                        </div>
                        <div class="cf-card-actions">
                          <button type="button" class="cf-link" onClick={() => answerRenewal("later")}>{t("offerLater")}</button>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {offerCard && offer && !error && partial === null && (
                  <div class="cf-card offer">
                    <strong>{t("offerCardTitle")}</strong>
                    <p>{t("offerCardBody", offer.discount, PRO_WEEKLY)}</p>
                    <div class="cf-card-actions">
                      <button type="button" class="cf-primary" onClick={() => closeOfferCard(offer.code)}><Icon.Sparkle size={14} /> {t("offerButton", offer.discount)}</button>
                      <button type="button" class="cf-secondary" onClick={() => closeOfferCard(null)}>{t("offerLater")}</button>
                    </div>
                    <p class="cf-offer-code">{t("offerByCode")}</p>
                  </div>
                )}

                {bought && (
                  <div class="cf-card cf-bought" role="status">
                    <span><Icon.Check /> {bought === "ultra" ? t("boughtUltra") : bought === "pro" ? t("boughtPro", String(status?.plans.proWeekly ?? 375)) : t("boughtByok")}</span>
                    <button type="button" class="cf-icon-btn" onClick={() => setBought(null)} aria-label={t("close")}>×</button>
                  </div>
                )}
                {error && error.code === "LIMIT_REACHED" && (() => {
                  const resetsAt = error.usage?.resetsAt ?? usage?.resetsAt
                  // When they're back, only as the server says it (the director's acceptance 2, D2-5: a chat reopened in
                  // a new tab showed «at 10:04 PM, in 24 h» and an active Retry until the status came): nothing until then.
                  const back = error.usage?.limit ?? usage?.limit ?? 5
                  const backFree = resetsAt ? freeAnswersBack(back, clockTime(resetsAt), timeUntil(resetsAt)) : ""
                  const backPro = resetsAt ? t("limitProBody", timeUntil(resetsAt)) : ""
                  // A long page: some answers are left, but fewer than it counts as (2.5).
                  const left = Math.max(0, (error.usage?.limit ?? 0) - (error.usage?.used ?? 0))
                  const long = (error.weight ?? 1) > 1 && left > 0
                  // Free and Pro (build 91): the plans message in the chat, Retry once the answers are back. An own key
                  // subscriber, and Ultra (nothing above it), keep the card.
                  // Free (2.8, Р19): the simpler card, one purchase and the rest under «More».
                  if (!byok && !hasPro(plan)) {
                    const event = offerEvent("limit")
                    return (
                      <LimitCard
                        status={status}
                        title={long ? t("limitLongTitle") : t("limitCardTitle")}
                        backTitle={long ? undefined : t("limitCardTitleBack")}
                        body={<>
                          {long && `${t("limitLongBody", error.weight!, left)} `}
                          {/* Past the reset (the card kept, Retry there): they're back, not «in 1 min». */}
                          {resetsAt ? (Date.parse(resetsAt) > Date.now() ? answersBackShort(clockTime(resetsAt), timeUntil(resetsAt)) : t("limitCardBackNow")) : ""}
                        </>}
                        offer={offer ? { code: offer.code, discount: offer.discount } : null}
                        settled={status !== null && fullAt !== undefined}
                        remind={TARGET === "safari" && resetsAt
                          ? <AnswersBack
                              short
                              resetsAt={Date.parse(resetsAt)}
                              count={back}
                              url={source.href()}
                              offer={returnDiscount && fullAt !== undefined && returnBy(Date.parse(resetsAt), fullAt) ? returnDiscount : null}
                              offerOn={settings.offerNotify}
                              onOfferOn={(on) => {
                                updateSettings({ offerNotify: on })
                                event(on ? "offer_notify_on" : "offer_notify_off")
                              }}
                              onEvent={(a, state) => event(a, undefined, undefined, state)}
                            />
                          : undefined}
                        retryAt={resetsAt ? Date.parse(resetsAt) : "unknown"}
                        ownKey={TARGET === "safari"}
                        onRetry={lastIsUser ? () => retry() : undefined}
                        onChoose={choosePlan}
                        onRedeem={redeemOffer}
                        onNote={writeNote}
                        onOwnKey={() => openSettingsAt("ownKey")}
                        onEvent={(action, choice, from, state) => {
                          if (action === "shown" && state === "full") void noteFullAt().then(setFullAt)
                          event(action, choice, from, state)
                        }}
                      />
                    )
                  }
                  // A Pro subscriber: Ultra, in their own period (unchanged; the free-only parts, the offer, the
                  // reminder and the own key, went with the free card above).
                  if (!byok && !isUltra(plan)) {
                    const event = offerEvent("limit")
                    return (
                      <PlanOffer
                        place="limit"
                        status={status}
                        title={long ? t("limitLongTitle") : t("limitProTitle")}
                        body={<>
                          {long && `${t("limitLongBody", error.weight!, left)} `}
                          {backPro}
                        </>}
                        plans={["ultra"]}
                        retryAt={resetsAt ? Date.parse(resetsAt) : "unknown"}
                        onRetry={lastIsUser ? () => retry() : undefined}
                        onChoose={choosePlan}
                        onEvent={event}
                        extra={
                          <p class="cf-limit-notes">
                            <Icon.Pencil /> {t("limitNotes")}{" "}
                            <button type="button" class="cf-link" onClick={() => { event("note"); writeNote() }}>{t("writeNote")}</button>
                          </p>
                        }
                      />
                    )
                  }
                  return (
                    <div class="cf-card limit">
                      <strong>{long ? t("limitLongTitle") : hasPro(plan) ? t("limitProTitle") : byok ? t("byokLimitTitle") : t("limitFreeTitle")}</strong>
                      <p>
                        {long && `${t("limitLongBody", error.weight!, left)} `}
                        {hasPro(plan)
                          ? backPro
                          : byok
                            // With a key: only Google answers go through ContextFlow. A key added after the refusal
                            // (from this card) leaves a question that wasn't a Google one: nothing more to say, Retry.
                            ? `${backFree}${!status?.hasOwnKey ? ` ${t("byokLimitNoKey", back, PRO_WEEKLY)}` : messages[messages.length - 1]?.mode === "google" ? ` ${t("byokLimitGoogle", back, PRO_WEEKLY)}` : ""}`
                            : backFree}
                      </p>
                      <p class="cf-limit-notes">
                        <Icon.Pencil /> {t("limitNotes")}{" "}
                        <button type="button" class="cf-link" onClick={writeNote}>{t("writeNote")}</button>
                      </p>
                      {byok && (
                        <div class="cf-card-actions">
                          {upgradeButton("limit")}
                          {!status?.hasOwnKey && <button type="button" class="cf-secondary" onClick={() => openSettingsAt("ownKey")}>{t("useOwnKey")}</button>}
                          {/* The key is there now (added from this card, or the question was a Google one): the same
                              question again, answered with the key. Until 109 it had to be typed again. */}
                          {status?.hasOwnKey && lastIsUser && (
                            <button type="button" class="cf-secondary" onClick={() => retry(true)}>
                              <Icon.Retry /> {messages[messages.length - 1]?.mode === "google" ? t("askWithoutGoogle") : t("retry")}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {error && error.code === "PRO_ONLY" && (byok ? (
                  <ProUpsell
                    feature="history"
                    offer={offer}
                    byok={{ discount: byokDiscount }}
                    onPro={() => upgrade("pro_only")}
                    onOffer={redeemOffer}
                    onClose={() => setError(null)}
                  />
                ) : (
                  <PlanOffer
                    place="pro_only"
                    status={status}
                    title={t("upsellHistoryTitle")}
                    lines={[t("upsellHistoryText"), t("upsellFindText"), t("upsellOrganizeText")]}
                    onChoose={choosePlan}
                    onEvent={offerEvent("pro_only")}
                    onClose={() => setError(null)}
                    extra={offer ? (
                      <>
                        <div class="cf-card-actions">
                          <button type="button" class="cf-secondary" onClick={() => { offerEvent("pro_only")("discount"); redeemOffer(offer.code) }}><Icon.Sparkle size={14} /> {t("offerButton", offer.discount)}</button>
                        </div>
                        <p class="cf-offer-code">{t("offerByCode")}</p>
                      </>
                    ) : undefined}
                  />
                ))}

                {memoryOffer && !error && partial === null && !memoryAllowed && (
                  <PlanOffer
                    key={memoryOffer}
                    place="memory"
                    status={status}
                    title={t("offerMemoryTitle")}
                    body={t(memoryOffer === "long" ? "offerMemoryLong" : "offerMemoryBody", FREE_MEMORY)}
                    onChoose={choosePlan}
                    onEvent={offerEvent("memory")}
                    onClose={() => setMemoryOffer(null)}
                    extra={offer ? (
                      <>
                        <div class="cf-card-actions">
                          <button type="button" class="cf-secondary" onClick={() => { offerEvent("memory")("discount"); redeemOffer(offer.code) }}><Icon.Sparkle size={14} /> {t("offerButton", offer.discount)}</button>
                        </div>
                        <p class="cf-offer-code">{t("offerByCode")}</p>
                      </>
                    ) : undefined}
                  />
                )}

                {linkLost && !error && (
                  <div class="cf-card error" role="status">
                    <p>{t("errLink")}</p>
                    <div class="cf-card-actions">
                      <button type="button" class="cf-secondary" onClick={recheckLink}><Icon.Retry /> {t("retry")}</button>
                      <button type="button" class="cf-secondary" onClick={() => location.reload()}>{t("reloadPage")}</button>
                    </div>
                  </div>
                )}

                {error && error.code !== "LIMIT_REACHED" && error.code !== "PRO_ONLY" && (
                  <div class="cf-card error">
                    <p>{errorText(error)}</p>
                    {byok && error.code === "SEARCH_LIMIT" && <p>{t("byokSearch", search.freeDaily, search.proWeekly)}</p>}
                    <div class="cf-card-actions">
                      {byok && error.code === "SEARCH_LIMIT" && upgradeButton("search")}
                      {lastIsUser && error.code !== "SEARCH_LIMIT" && error.code !== "SEARCH_UNAVAILABLE" && (
                        <button type="button" class="cf-secondary" onClick={() => retry()}><Icon.Retry /> {t("retry")}</button>
                      )}
                      {lastIsUser && (error.code === "SEARCH_LIMIT" || error.code === "SEARCH_UNAVAILABLE") && (
                        <button type="button" class="cf-secondary" onClick={() => retry(true)}><Icon.Sparkle size={14} /> {t("askWithoutGoogle")}</button>
                      )}
                      {error.code === "BAD_KEY" && <button type="button" class="cf-secondary" onClick={() => openSettingsAt("ownKey")}>{t("settings")}</button>}
                      {/* The tab's link to ContextFlow is gone: a reload brings a panel that talks to it again. */}
                      {error.code === "LINK" && <button type="button" class="cf-secondary" onClick={() => location.reload()}>{t("reloadPage")}</button>}
                      {error.ownKey && (
                        <button type="button" class="cf-secondary" onClick={() => { const { provider, problem } = error.ownKey!; void sendBackground({ type: "openUrl", url: ownKeyPlace(provider, problem).url }) }}>
                          {ownKeyPlace(error.ownKey.provider, error.ownKey.problem).label}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Not with a page hint's how-to (2.7): one hint at a time, the video's or the PDF's comes next time. */}
                {slot === "media_tip" && (
                  <Hint reveal
                    line={compact}
                    icon={source.kind() === "video" ? <Icon.Play /> : <Icon.Doc />}
                    title={t(source.kind() === "video" ? "hintVideoTitle" : mediaOn ? "hintPdfTitle" : "hintPdfTitleFree")}
                    onDone={() => {
                      coach.done("media_tip")
                      doneHint(source.kind() as HintKey)
                    }}
                  >
                    {/* Free answers don't read them: the hint says Pro does. */}
                    {t(source.kind() === "video" ? (mediaOn ? "hintVideoBody" : "hintVideoBodyFree") : mediaOn ? "hintPdfBody" : "hintPdfBodyFree")}
                  </Hint>
                )}

                {/* 2.7 (plan section 9): once, that the circle (and on iPad and Mac the panel) moves to the other edge. */}
                {/* 2.7 (plan section 6): the page hint's how-to, after its line was tapped; its button glows (data-glow). */}
                {pageHints.chat && !historyMode && partial === null && (() => {
                  const how = hintText(pageHints.chat, pageHints.has(pageHints.chat))
                  return <div ref={revealOnce}><Hint icon={<Icon.Sparkle size={16} />} title={how.title} action={allTips} onDone={pageHints.doneChat}>{how.body}</Hint></div>
                })()}
                {/* 2.7 (plan section 5): a friend who came with this install's code became active: the reward, once. */}
                {slot === "invite" && (
                  <InviteRewardCard onRedeem={redeemOffer} onDone={() => {
                    coach.done("invite")
                    setInviteNew(false)
                    void markActiveSeen(status?.invite?.active ?? 0)
                  }} />
                )}
                {/* 2.7: once, what this version brought, for people who had ContextFlow before (one hint at a time; it says
                    the side too, so the side's own hint isn't shown after it). */}
                {/* 2.7 (after 107): on the compact chat it's one line («New in ContextFlow 2.7 · Show · ×»), shown in one
                    opening of the panel and gone with it (newLineShown), never a card over the answer. */}
                {slot === "whatsnew" && (
                  <Hint reveal
                    line={compact && (newLineShown.current = true)}
                    icon={<Icon.Sparkle size={16} />}
                    title={t("hintNewTitle")}
                    list={[t("hintNewTranslate"), t("hintNewWrite"), t("hintNewSpaces"), t("hintNewApple"), t("hintNewShot"), t("hintNewSide")]}
                    action={allTips}
                    onDone={() => {
                      coach.done("whatsnew")
                      doneHint(["new27", "side"])
                    }}
                  />
                )}
                {slot === "side" && (
                  <Hint reveal
                    line={compact}
                    icon={<Icon.Sparkle size={16} />}
                    title={t(layout === "side" ? "hintSideTitle" : "hintSideTitleSheet")}
                    onDone={() => {
                      coach.done("side")
                      doneHint("side")
                    }}
                  >
                    {t(layout === "side" ? "hintSideBody" : "hintSideBodySheet")}
                  </Hint>
                )}

                {pending && <ConsentCard again={consent === "old"} onAccept={() => void acceptConsent()} onDecline={declineConsent} />}
                {/* Listen to this page or Find similar from the chat (build 92): the consent they wait for shows here too (it
                    showed only in the chat list, so from a chat they did nothing without consent). */}
                {findConsent && !pending && (
                  <ConsentCard via="find" again={consent === "old"} onAccept={() => findConsent.resolve(true)} onDecline={() => findConsent.resolve(false)} />
                )}
              </div>

              {picked ? (
                <footer class="cf-composer cf-pickbar">
                  <button type="button" class="cf-icon" onClick={() => setPicked(null)} aria-label={t("cancel")} title={t("cancel")}><Icon.Close /></button>
                  <button
                    type="button"
                    class="cf-pick-count"
                    onClick={() => setPicked(picked.size === messages.length ? new Set() : new Set(messages.map((_, i) => i)))}
                    title={t(picked.size === messages.length ? "pickNone" : "pickAll")}
                  >
                    {picked.size ? t("pickCount", picked.size, messages.length) : t("pickHint")}
                  </button>
                  <button type="button" class="cf-secondary" disabled={!picked.size} onClick={() => void copyPicked()}><Icon.Copy /> {t("copy")}</button>
                  {typeof navigator.share === "function" && (
                    <button type="button" class="cf-primary" disabled={!picked.size} onClick={() => void sharePicked()}><Icon.Share /> {t("share")}</button>
                  )}
                </footer>
              ) : (
                <footer class="cf-composer">
                  {listenBar}
                  {undoBar && <UndoBar text={undoBar.text} actions={undoBar.actions} onHold={holdBar} />}
                  {slot === "note_tip" && <div class="cf-note-hint" role="status">{t(sendHintKey)}</div>}
                  {sendMenu && !streaming && (
                    <SendMenu note={noteMode} doing={doMode} canDo={swipeDo} onNote={flipMode} onDo={flipDo} onClose={() => setSendMenu(false)} />
                  )}
                  {weightNote && <div class="cf-weight-note" title={t("longPageWeightHint", pageWeight)}>{t("longPageWeight", pageWeight)}</div>}
                  {/* 2.7 (after 107), the owner's decision 4: no row with the page's title here (it's in the chat's "New
                      page" divider). What isn't the page keeps its row: a selection (with its bell and eye), "Ask your
                      chats", a page with nothing to read. */}
                  {(historyMode || contextKind !== "page") && ctxRow}
                  {(noteMode || shotBusy) && (
                    <ShotSwitch
                      pref={shotPref}
                      pro={plan === "pro" || plan === "ultra"}
                      busy={shotBusy}
                      onChange={setShotPref}
                      onPlans={() => {
                        void sendBackground({ type: "useEvent", f: "shot", a: "plans" })
                        void openApp("subscribe")
                      }}
                    />
                  )}
                  {/* 2.7 (after 107), the owner's decision 6: «+» with Note, the page snapshot, Whole chat and the answers left. */}
                  {plusOpen && (
                    <PlusMenu
                      noteMode={noteMode}
                      onNote={() => {
                        setPlusOpen(false)
                        void sendBackground({ type: "useEvent", f: "quiet", a: "plus_pick", what: "note" })
                        flipMode()
                        inputRef.current?.focus()
                      }}
                      agent={historyMode || !agentHere ? null : {
                        on: agentMode,
                        locked: !hasPro(plan),
                        onPick: () => {
                          setPlusOpen(false)
                          void sendBackground({ type: "useEvent", f: "quiet", a: "plus_pick", what: "agent" })
                          if (!hasPro(plan)) {
                            setAgentUpsell(true)
                            return
                          }
                          if (noteMode) flipMode()
                          setAgentMode(!agentMode)
                          if (!agentMode) setGoogleMode(false)
                          inputRef.current?.focus()
                        }
                      }}
                      shot={historyMode ? null : {
                        on: shotPref.on,
                        onChange: (on) => {
                          void sendBackground({ type: "useEvent", f: "quiet", a: "plus_pick", what: "shot" })
                          setShotPref({ ...shotPref, on })
                          // The snapshot goes with a note: turned on, the field becomes the note's (its row shows what's taken).
                          if (on && !noteMode) flipMode()
                          if (on) setPlusOpen(false)
                        }
                      }}
                      // 2.7 (110), the owner on 109: «Давай приведём все к единому формату – пусть все будет в «+»». Whole
                      // chat and the count are in «+» on every layout, the roomy one too; there's no line under the field.
                      whole={historyMode ? null : {
                        on: memoryOn,
                        locked: !memoryAllowed,
                        onChange: (on) => {
                          void sendBackground({ type: "useEvent", f: "quiet", a: "plus_pick", what: "whole" })
                          setWholeChat(on)
                          if (!memoryAllowed) setPlusOpen(false)
                        }
                      }}
                      usage={usageLine}
                      after={getProLink}
                      spent={ownKeyActive || !usage ? undefined : {
                        load: loadSpent,
                        paid: hasPro(plan),
                        open: spentAsk,
                        onOpen: () => void sendBackground({ type: "useEvent", f: "quiet", a: "spent", via: "plus" })
                      }}
                      onClose={() => setPlusOpen(false)}
                    />
                  )}
                  <div class={`cf-input ${noteMode ? "note" : ""} ${doMode ? "agent" : ""}`}>
                    {/* 2.7.1 (the owner on 117): Do mode is the send button's own state, like Note — no chip, the field
                        keeps its width; «+» stays, and its «Сделать» leaves it as «Заметка» leaves a note. */}
                    {<button
                      type="button"
                      class={`cf-plus ${plusOpen ? "on" : ""}`}
                      aria-haspopup="menu"
                      aria-expanded={plusOpen}
                      aria-label={t("plusButton")}
                      title={t("plusButton")}
                      onClick={() => {
                        if (!plusOpen) void sendBackground({ type: "useEvent", f: "quiet", a: "plus", lay: density })
                        setPlusOpen(!plusOpen)
                      }}
                    >
                      <Icon.Plus />
                    </button>}
                    {!noteMode && !historyMode && !agentMode && (
                      <button
                        type="button"
                        class={`cf-mode ${googleMode ? "on" : ""}`}
                        aria-pressed={googleMode}
                        title={t("googleModeHint")}
                        onClick={() => setGoogleMode(!googleMode)}
                      >
                        <Icon.Search size={14} /> {t("actGoogle")}
                      </button>
                    )}

                    <textarea
                      ref={inputRef}
                      rows={1}
                      dir="auto"
                      value={draft}
                      placeholder={t(noteMode ? "placeholderNote" : historyMode ? "placeholderHistory" : agentMode ? "placeholderAgent" : googleMode ? "placeholderGoogle" : contextKind === "selection" ? "placeholderSelection" : showReady || (coach.answers < 3 && messages[messages.length - 1]?.next?.length) ? "rqOwnWords" : contextKind === "page" ? "placeholderPage" : "placeholderNone")}
                      enterkeyhint="send"
                      // What the screen does once the field has the focus tells a hardware keyboard from the one on
                      // screen (quiet/density.ts): noted for the next opening.
                      onFocus={() => setTimeout(noteKeyboard, 700)}
                      onInput={(e) => {
                        const el = e.currentTarget
                        setDraft(el.value)
                        el.style.height = "auto"
                        el.style.height = `${Math.min(el.scrollHeight, 140)}px`
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                          e.preventDefault()
                          submit()
                        }
                        e.stopPropagation()
                      }}
                      onKeyUp={(e) => e.stopPropagation()}
                      onKeyPress={(e) => e.stopPropagation()}
                    />
                    {/* The answers left, as a number by the field (the count itself is in «+»), on Free and when few are
                        left, on every layout. A tap opens «+», where it stands in full. */}
                    {leftNow && !noteMode && !agentMode && (
                      <button type="button" class={`cf-left ${leftNow.low ? "low" : ""}`} aria-label={usageLine} title={usageLine} onClick={() => {
                        // 110: «+» opens with what the answers went on.
                        void sendBackground({ type: "useEvent", f: "quiet", a: "spent", via: "number" })
                        setSpentAsk(true)
                        setPlusOpen(true)
                      }}>{leftNow.left}</button>
                    )}
                    {streaming ? (
                      <button type="button" class="cf-send stop" onClick={() => stop(true)} aria-label={t("stop")} title={t("stop")}><Icon.Stop /></button>
                    ) : (
                      <span class="cf-send-wrap" {...switchGestures}>
                        <button
                          type="button"
                          class={`cf-send ${noteMode ? "note" : ""} ${doMode ? "do" : ""}`}
                          disabled={!draft.trim()}
                          onClick={() => {
                            if (switched.current) switched.current = false
                            else submit()
                          }}
                          aria-label={t(noteMode ? "saveNote" : doMode ? "agentMode" : "send")}
                          title={`${t(noteMode ? "saveNote" : "send")} · ${t(sendHintKey)}`}
                        >
                          <span class="cf-send-icon" key={noteMode ? "note" : doMode ? "do" : "send"}>{noteMode ? <Icon.Pencil /> : doMode ? <Icon.Sparkle size={16} /> : <Icon.ArrowUp />}</span>
                        </button>
                      </span>
                    )}
                  </div>
                </footer>
              )}
            </>
          )}
          {guide && guideIdle && !ON_PAGE.includes(guide) && view === (guide === "chatList" ? "threads" : PLAN_VIEW[guide] ?? "chat") && panelRef.current && (
            <GuideCard
              key={guide}
              panel={panelRef.current}
              step={guide}
              touch={touch}
              sync={TARGET === "safari" && settings.syncChats}
              count={planTour.current && planTour.current.steps.includes(guide) ? [planTour.current.steps.indexOf(guide) + 1, planTour.current.steps.length] : undefined}
              onNext={guideNext}
              onSkip={() => {
                if (planTour.current) setPageMenu(false)
                endGuide("skip")
              }}
              onLater={planTour.current ? () => {
                setPageMenu(false)
                endGuide("later")
                setLaterNote(true)
              } : undefined}
              onTap={guideTap}
            />
          )}
          {laterNote && !guide && (
            <div class="cf-snack cf-tour-later" role="status"><More size={14} /> <span>{t("ptLaterNote")}</span></div>
          )}
          {touring && view === "chat" && panelRef.current && (
            <Tour panel={panelRef.current} steps={tourSteps(TARGET === "safari" && settings.syncChats, touch)} onDone={endTour} />
          )}
          {view === "chat" && !picked && ux.overlay}
          {view === "chat" && later && laterSheet(false)}
          {(view === "chat" || view === "threads") && listOpen && (
            <RemindersSheet kind={listOpen} items={laterList} onOpen={openLaterItem} onCancel={(item) => void cancelLaterItem(item)} onReschedule={rescheduleLaterItem} onClose={() => setListOpen(null)} />
          )}
          {(view === "chat" || view === "threads") && tipsOpen && (
            <TipsSheet mac={!touch} onClose={() => setTipsOpen(false)} />
          )}
          {plansOpen && TARGET === "safari" && (
            <PlansSheet
              status={status}
              focus={plansOpen}
              {...(plansFeature ? { feature: plansFeature.feature, lead: plansFeature.lead } : {})}
              onChoose={(chosen, period) => {
                setPlansOpen(null)
                void sendBackground({ type: "useEvent", f: "plans", a: "choose", plan: chosen, period, ...(plansFeature ? { feature: plansFeature.feature } : {}) })
                buyPlan(chosen, period, "sheet")
              }}
              onClose={() => setPlansOpen(null)}
            />
          )}
          {view === "chat" && collecting !== null && messages[collecting] && (
            <CollectSheet
              entries={messages}
              index={collecting}
              chat={threadRef.current}
              all={cols.all}
              shown={cols.shown}
              space={spaces.current.id}
              pro={hasPro(plan)}
              ai={hasPro(plan) && consent === "ok"}
              lang={t("langCode")}
              ask={askCollect}
              onPro={collectPro}
              onAdded={(text) => {
                setCollecting(null)
                showColToast(text)
              }}
              onClose={() => setCollecting(null)}
              report={reportCollect}
            />
          )}
          {view === "chat" && moving !== null && messages[moving] && (
            <MoveSheet
              all={threadList}
              current={threadRef.current}
              note={Boolean(messages[moving].note)}
              spaceOf={spaces.multi ? spaces.of : null}
              onPick={(id) => void moveAnswerTo(moving, id)}
              onClose={() => setMoving(null)}
            />
          )}
          {spaces.sheet && (
            <SpaceSheet mode={spaces.sheet} onSave={(name, color) => void spaces.save(name, color)} onDelete={() => void spaces.remove()} onPro={spaces.pro} onCancel={() => spaces.setSheet(null)} />
          )}
        </section>
      )}

      {!popup && (
        <QuickInsert
          platform={platform}
          touch={touch}
          bus={bus}
          panelOpen={open}
          panelAside={open && layout === "side"}
          consent={consent}
          onConsent={agreeQuietly}
          free={plan === "free" && !ownKeyActive}
          live={plan === "pro" || plan === "ultra"}
          onUpgrade={() => void openApp("subscribe")}
          onOpenTemplates={() => {
            show()
            setView("templates")
          }}
          onAdapt={adaptTemplate}
          hintUp={(slot !== null && slot !== "write_tip") || !coach.may("write_tip")}
          tipOk={slot === "write_tip"}
          onTipWant={(on) => coach.want("write_tip", on)}
        />
      )}
    </div>
  )
}

const runActionRef: { current: (a: Action) => void } = { current: () => undefined }
const doFromSelectionRef: { current: () => void } = { current: () => undefined }
/** A finished task worth its record in the chat: it took a step or has a result (a plan cancelled before any step has none). */
const hasRecord = (s: PanelAgent): boolean => s.status !== "plan" && (s.lines.some((l) => !!(l.text || l.target || l.popup)) || !!s.summary)

/**
 * Above a question or note: "New page: …" on the chat's first page and whenever it moved to another one
 * (the title opens that page: its tab if it's open), with the day it came there and how long ago;
 * "Page updated" when the page changed.
 */
function PageDivider({ entries, index, onOpen }: { entries: Entry[]; index: number; onOpen: (url: string) => void }): VNode | null {
  const m = entries[index]
  const previous = lastPage(entries.slice(0, index))
  if (m.page && (!previous || previous.url !== m.page.url)) {
    const { url, title, at } = m.page
    const [before, after = ""] = t("newPage", "\uE000").split("\uE000")
    return (
      <div class="cf-divider">
        <span class="cf-divider-page">
          <span class="cf-divider-title">
            {before}
            <a href={url} title={t("openPage")} onClick={(e) => { e.preventDefault(); onOpen(url) }}>{title || url}</a>
            {after}
          </span>
          {at !== undefined && <span class="cf-divider-when">· {pageWhen(at, Date.now(), uiLanguage())}</span>}
        </span>
      </div>
    )
  }
  if (m.pageChanged) return <div class="cf-divider"><span>{t("pageUpdated")}</span></div>
  return null
}

// Selection buttons act on pointerup: on iPhone the tap that reaches them also clears the
// selection, and the click may never come. Keyboard activation still arrives as a click.
// touchend is cancelled so the tap's late click doesn't land on the panel opening underneath.
let pressed: EventTarget | null = null
function press(action: () => void) {
  return {
    onTouchEnd: (e: TouchEvent) => e.preventDefault(),
    onPointerDown: (e: PointerEvent) => {
      pressed = e.currentTarget
      e.preventDefault()
    },
    onPointerUp: (e: PointerEvent) => {
      if (pressed !== e.currentTarget) return
      pressed = null
      action()
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) action()
    }
  }
}

/** `press`, and the button shown pressed from the touch (or the mouse) going down until it lifts or leaves. */
function pressShown(shown: (on: boolean) => void, held: () => boolean, action: () => void) {
  const base = press(action)
  // Once the action has taken it (`held`), the button stays pressed until that's done.
  const up = () => {
    if (!held()) shown(false)
  }
  return {
    ...base,
    onPointerDown: (e: PointerEvent) => {
      shown(true)
      base.onPointerDown(e)
    },
    onPointerCancel: up,
    onPointerLeave: up
  }
}

/**
 * Where the selection buttons go (`height`: theirs): below the selection, above it when there's no
 * room, so they don't cover it. iPhone and iPad: also clear of the selection handles and of the
 * system edit menu, which iOS 26+ shows right below the selection and above it when there's no room
 * below (older versions the other way round); the buttons keep the menu's whole height away on either
 * side, so they never meet it (the owner, build 75: "the menu lies over the bubble"). Mac: a right-click
 * menu opens down from the pointer, so then they go above the selection (`up`).
 * Always within what's visible: above the keyboard while their field is typed in.
 */
// The edit menu: about 16 pt from the selection, 44 pt tall (more with larger text); plus air.
const TOUCH_CLEAR = 88

function bubbleTop(rect: DOMRect, touch: boolean, height: number, up = false, k = 1): number {
  const vv = window.visualViewport
  const top0 = vv?.offsetTop ?? 0
  const bottom = top0 + (vv?.height ?? window.innerHeight)
  // `k`: a point of the screen in the page's pixels (fixedPlace's glassScale): the menu and the gaps are the screen's.
  const clear = (touch ? TOUCH_CLEAR : 8) * k
  const below = rect.bottom + clear
  const above = rect.top - clear - height
  const fitsBelow = below + height <= bottom - 12 * k
  const fitsAbove = above >= top0 + 8 * k
  let top = (up ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove) ? above : below
  // Neither side has room (a long selection, the keyboard up): the side with more of it, at the screen's edge.
  if (!fitsBelow && !fitsAbove) top = rect.top - top0 > bottom - rect.bottom ? top0 + 8 * k : bottom - height - 12 * k
  return Math.max(top0 + 8 * k, Math.min(bottom - height - 12 * k, top))
}

/** A selection shown in a line: one line, at most `max` characters. */
function clip(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

/** 320 pt wide or less room (iPhone mini and SE with Display Zoom): the selection buttons use shorter labels. */
function narrowScreen(): boolean {
  return (window.visualViewport?.width ?? window.innerWidth) < 360
}

// Nudged once per page: the chips peek out, then slide back, so the swipe is found.
let chipsNudged = false

/**
 * The selection buttons' question field (2.6, the owner's idea for iPhone and iPad): the panel's quick actions sit
 * in the field itself, semi-transparent, starting right after the placeholder's text (build 86, the owner: the first
 * one barely peeked in at the far edge); a swipe toward the start pulls the rest in, a carousel, and a tap on one asks
 * it, so the person can swipe and tap instead of typing. Right to left (Arabic) the placeholder is on the right and
 * the chips follow it to its left. They step aside once the field has the focus or a question. The buttons are
 * touch-action:none (taps only); the field scrolls sideways (pan-x). The size of the buttons doesn't change. Mac: just
 * the field.
 */
function SelField({ touch, chips, placeholder, markUltra, tone, onChip, children }: { touch: boolean; chips: Action[]; placeholder: string; markUltra: boolean; tone: "ultra" | "pro"; onChip: (a: Action) => void; children: ComponentChildren }): VNode {
  const ref = useRef<HTMLDivElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const on = chips.length > 0
  // The placeholder's own width in the field's font (each language's is different), plus the input's padding: the
  // input is that wide while the chips show, so the first one or two sit right after "Your question…".
  useLayoutEffect(() => {
    const field = ref.current
    const input = field?.querySelector("input")
    if (!field || !input || !probe.current) return
    const style = getComputedStyle(input)
    const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
    // offsetWidth: the layout's width, not shrunk by the buttons' pop-in scale (+1 for its rounding).
    field.style.setProperty("--cf-ph", `${Math.ceil(probe.current.offsetWidth + pad + 1)}px`)
  }, [on, placeholder])
  useEffect(() => {
    const field = ref.current
    if (!field) return
    field.scrollLeft = 0
    if (!on || chipsNudged || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    chipsNudged = true
    // Right to left (Arabic) the chips wait past the left edge: scrollLeft runs from 0 into the negatives there.
    const ahead = getComputedStyle(field).direction === "rtl" ? -64 : 64
    const out = setTimeout(() => field.scrollTo({ left: ahead, behavior: "smooth" }), 450)
    const back = setTimeout(() => field.scrollTo({ left: 0, behavior: "smooth" }), 1150)
    return () => {
      clearTimeout(out)
      clearTimeout(back)
    }
  }, [on])
  return (
    <div
      ref={ref}
      class={`cf-ask-field ${on ? "chips" : ""} ${touch ? "" : "mouse"}`}
      role="group"
      aria-label={on ? t("selChips") : undefined}
      // A mouse's wheel turns the chips along too (a trackpad's sideways swipe does by itself).
      onWheel={(e) => {
        const field = e.currentTarget
        if (!on || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || field.scrollWidth <= field.clientWidth) return
        field.scrollLeft += getComputedStyle(field).direction === "rtl" ? -e.deltaY : e.deltaY
        e.preventDefault()
      }}
    >
      <span ref={probe} class="cf-ask-probe" aria-hidden="true">{placeholder}</span>
      {children}
      {chips.map((a) => (
        ULTRA_ACTIONS.has(a.id)
          ? <button type="button" key={a.id} class={`cf-sel-chip ${tone}`} {...press(() => onChip(a))}><SimilarIcon size={12} /> {a.text ?? t(a.label)}<UltraMark show={markUltra} /></button>
          : <button type="button" key={a.id} class="cf-sel-chip" {...press(() => onChip(a))}>{a.text ?? t(a.label)}</button>
      ))}
    </div>
  )
}

/**
 * The ring around the selection the panel is about (2.6 (92), the owner: tie the panel to the text on the page, the
 * same ring as on the header's "Selection" chip). A few sweeps of light, then a still ring: CSS only, on the
 * compositor (a turning gradient under a fixed mask); it moves with the page by the scroll events, nothing runs while
 * the page is still.
 */
/**
 * The agent's ring on the control it's about (2.7.1): measured again every few frames, as the page moves under it (a list
 * that closes, a row that appears), and gone while the control isn't shown.
 */
function AgentRing({ range }: { range: Range }): VNode | null {
  const [box, setBox] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    // Measured when the page scrolls or resizes, and a few times as the step settles (a list that closes, a row that
    // appears) — then nothing runs while the page is still (2.7.1, the owner on 117: it was every 200 ms, and the phone
    // got hot while Do ran).
    let frame = 0
    const place = () => {
      frame = 0
      const r = toFixed(range.getBoundingClientRect())
      setBox(r.width > 1 && r.height > 1 ? r : null)
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    const settles = [300, 900, 1800].map((ms) => window.setTimeout(soon, ms))
    window.addEventListener("scroll", soon, { passive: true, capture: true })
    window.addEventListener("resize", soon)
    window.visualViewport?.addEventListener("resize", soon)
    window.visualViewport?.addEventListener("scroll", soon)
    return () => {
      cancelAnimationFrame(frame)
      for (const t of settles) window.clearTimeout(t)
      window.removeEventListener("scroll", soon, true)
      window.removeEventListener("resize", soon)
      window.visualViewport?.removeEventListener("resize", soon)
      window.visualViewport?.removeEventListener("scroll", soon)
    }
  }, [range])
  if (!box) return null
  return (
    <div class="cf-sel-glow cf-agent-ring" aria-hidden="true" style={{ left: `${box.left - 5}px`, top: `${box.top - 4}px`, width: `${box.width + 10}px`, height: `${box.height + 8}px` }}>
      <span class="cf-glow-run" />
    </div>
  )
}

function SelectionGlow({ range }: { range: Range }): VNode | null {
  const [box, setBox] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    let frame = 0
    const place = () => {
      frame = 0
      // In the ring's own coordinates (2.7, fixedPlace.ts: on a zoomed page Safari counts the range's rect from the
      // visible part, and the ring sat that far from its text).
      const r = toFixed(range.getBoundingClientRect())
      setBox(r.width > 0 || r.height > 0 ? r : null)
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place)
    }
    place()
    window.addEventListener("scroll", soon, { passive: true, capture: true })
    window.addEventListener("resize", soon)
    window.visualViewport?.addEventListener("resize", soon)
    window.visualViewport?.addEventListener("scroll", soon)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", soon, true)
      window.removeEventListener("resize", soon)
      window.visualViewport?.removeEventListener("resize", soon)
      window.visualViewport?.removeEventListener("scroll", soon)
    }
  }, [range])
  if (!box) return null
  return (
    <div class="cf-sel-glow" aria-hidden="true" style={{ left: `${box.left - 5}px`, top: `${box.top - 4}px`, width: `${box.width + 10}px`, height: `${box.height + 8}px` }}>
      <span class="cf-glow-run" />
    </div>
  )
}

/** The buttons shown for a page selection, centered under it and kept on screen. */
function SelectionBubble({ rect, touch, guide, onPlace, children }: { rect: DOMRect; touch: boolean; guide?: boolean; onPlace?: (box: DOMRect, selection: DOMRect) => void; children: ComponentChildren }): VNode {
  const ref = useRef<HTMLDivElement>(null)
  // Mac: a right-click on the page opens the system menu down from the pointer; the buttons go above the selection.
  const [up, setUp] = useState(false)
  useEffect(() => {
    if (touch) return
    const menu = () => setUp(true)
    document.addEventListener("contextmenu", menu, true)
    return () => document.removeEventListener("contextmenu", menu, true)
  }, [touch])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const center = rect.left + rect.width / 2
    const place = () => {
      const vv = window.visualViewport
      // 2.7: on a zoomed page (Safari zooms to a field with small text) the buttons keep their size on the glass, so
      // they fit what's visible; their box and the gaps are counted at that scale.
      const k = touch ? glassScale(vv?.scale) : 1
      el.style.setProperty("scale", k < 1 ? String(k) : "none")
      el.style.transformOrigin = k < 1 ? "0 0" : ""
      const width = el.offsetWidth * k
      const height = el.offsetHeight * k
      const min = (vv?.offsetLeft ?? 0) + 8 * k
      const max = min + (vv?.width ?? window.innerWidth) - 16 * k - width
      // A row that doesn't fit the screen (longer words, the eye) keeps Template's icon only; once, not back and forth.
      const row = el.querySelector(".cf-bubble-row")
      if (row && row.scrollWidth > row.clientWidth + 1) el.classList.add("tight")
      // 2.7: no room below or above for the buttons and the system menu (an iPad in landscape with the keyboard up):
      // beside the menu, where the screen is wide enough for both.
      const top0 = vv?.offsetTop ?? 0
      const side = touch
        ? besideMenu(rect, width, height, { left: min - 8 * k, top: top0, right: min + (vv?.width ?? window.innerWidth) - 8 * k, bottom: top0 + (vv?.height ?? window.innerHeight) }, TOUCH_CLEAR * k, k)
        : null
      el.style.left = `${side ? side.left : Math.max(min, Math.min(max, center - width / 2))}px`
      el.style.top = `${side ? side.top : bubbleTop(rect, touch, height, up, k)}px`
      onPlace?.(toFixed(el.getBoundingClientRect()), rect)
    }
    el.classList.remove("tight")
    place()
    // Its size changes ("Saved to the chat", the hint), and on iPhone the keyboard covers part of the page.
    const resized = new ResizeObserver(place)
    resized.observe(el)
    const vv = window.visualViewport
    vv?.addEventListener("resize", place)
    vv?.addEventListener("scroll", place)
    return () => {
      resized.disconnect()
      vv?.removeEventListener("resize", place)
      vv?.removeEventListener("scroll", place)
    }
  }, [rect, touch, up])
  return (
    // Clicks on the buttons keep the page selection; the field takes the focus.
    <div ref={ref} class={`cf-bubble ${touch ? "touch" : ""} ${guide ? "guide" : ""}`} onMouseDown={(e) => (e.target as Element).closest("input") || e.preventDefault()}>
      {children}
    </div>
  )
}

function Sources({ grounding }: { grounding: Grounding }): VNode {
  return (
    <div class="cf-sources">
      {grounding.sources.length > 0 && (
        <>
          <div class="cf-sources-title">{t("sources")}</div>
          <ol class="cf-source-list">
            {grounding.sources.map((s, i) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer"><span class="n">{i + 1}</span><span class="t" dir="auto">{s.title}</span></a>
              </li>
            ))}
          </ol>
        </>
      )}
      {grounding.suggestions && <SearchSuggestions html={grounding.suggestions} />}
    </div>
  )
}

/** Google's Search Suggestions, rendered as Google provides them, in their own shadow root. */
function SearchSuggestions({ html }: { html: string }): VNode {
  const ref = useRef<HTMLDivElement>(null)
  // Closed like the panel's own root: kept here, since a closed root can't be read back from its host.
  const shadow = useRef<ShadowRoot | null>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    shadow.current ??= host.attachShadow({ mode: SHADOW_MODE })
    shadow.current.replaceChildren(suggestionNodes(html))
  }, [html])
  return <div class="cf-suggest" ref={ref} />
}

// The snippet is HTML + CSS from the Gemini API: keep markup and styles, drop anything that could
// run or load (scripts, frames, handlers, non-https links), and open links in a new tab.
function suggestionNodes(html: string): DocumentFragment {
  const doc = new DOMParser().parseFromString(html, "text/html")
  doc.querySelectorAll("script,iframe,frame,object,embed,form,link,meta,base").forEach((el) => el.remove())
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) {
      const url = /^(href|src|xlink:href|action|formaction)$/i.test(attr.name)
      if (/^on/i.test(attr.name) || (url && !/^(https:|data:image\/)/i.test(attr.value.trim()))) el.removeAttribute(attr.name)
    }
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank")
      el.setAttribute("rel", "noopener noreferrer")
    }
  })
  const fragment = document.createDocumentFragment()
  for (const node of [...doc.head.childNodes, ...doc.body.childNodes]) fragment.appendChild(document.importNode(node, true))
  return fragment
}

/** Under a question: the video transcript or PDFs it went with, or why one couldn't be read. */
/** The video/PDF kinds the question an answer replies to didn't read (not Pro), if any. */
function skippedFor(entries: Entry[], index: number): MediaKind[] | null {
  for (let i = index - 1; i >= 0; i--) {
    const m = entries[i]
    if (m.role === "user" && !m.note) return m.skipped?.length ? m.skipped : null
  }
  return null
}

/** Under a free answer on a page with a video or PDFs: they weren't read, and Pro reads them. */
function MediaSkipped({ kinds, onPro }: { kinds: MediaKind[] | null; onPro: (kinds: MediaKind[]) => void }): VNode | null {
  if (!kinds) return null
  const key: MessageKey = kinds.length > 1 ? "proSkipBoth" : kinds[0] === "video" ? "proSkipVideo" : "proSkipPdf"
  return (
    <div class="cf-media-skipped" role="note">
      {kinds[0] === "video" ? <Icon.Play size={13} /> : <Icon.Doc />}
      <span>{t(key)}</span>
      <button type="button" class="cf-link" onClick={() => onPro(kinds)}>{t("tryPro")}</button>
    </div>
  )
}

function UsedSources({ notes }: { notes: SourceNote[] }): VNode {
  return (
    <div class="cf-used-list">
      {notes.map((n, i) => {
        if (n.ok) {
          return (
            <span class="cf-used" key={i} title={n.name}>
              {n.kind === "video" ? <Icon.Play size={13} /> : <Icon.Doc />}
              <span>{n.kind === "video" ? t("usedVideo", n.detail ?? "") : t("usedPdf", n.name, n.detail ?? "")}</span>
            </span>
          )
        }
        const key: MessageKey = n.kind === "video" ? (n.reason === "none" ? "videoNoTranscript" : "videoFailed") : n.reason === "none" ? "pdfNoText" : "pdfFailed"
        return (
          <span class="cf-used warn" key={i} role="note">
            <Icon.Alert />
            <span>{t(key, n.name)}</span>
          </span>
        )
      })}
    </div>
  )
}

function ContextChip({ kind, media, title, words, text, onClear }: { kind: "selection" | "page" | "none"; media: "page" | "video" | "pdf"; title: string; words: number; text: string; onClear: () => void }): VNode {
  if (kind === "selection") {
    // A word or two (a long-press on iPhone) reads better as itself than as a word count.
    const short = words <= 3 && text.length <= 28
    return (
      <span class="cf-ctx selection glow">
        <span class="cf-glow-run" aria-hidden="true" />
        <Icon.Cursor /> <span class="cf-ctx-text">{short ? `“${text}”` : t("ctxSelection", words)}</span>
        <button type="button" class="cf-ctx-clear" onClick={onClear} title={t("ctxUsePage")} aria-label={t("ctxUsePage")}>×</button>
      </span>
    )
  }
  return (
    <span class={`cf-ctx ${kind}`}>
      {kind === "page" && media === "video" ? <Icon.Play /> : <Icon.Doc />} <span class="cf-ctx-text" dir="auto">{kind === "page" ? title || t("ctxPage") : t("ctxNone")}</span>
    </span>
  )
}
