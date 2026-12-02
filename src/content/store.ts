import { SPEEDS, type Speed } from "../shared/stretch"
import { CONSENT_VERSION, consentStatus, type ConsentStatus } from "../shared/consent"
import type { Entry } from "../shared/conversation"
import { lastKey, nameCheckKey, sameOrgState } from "../shared/organize"
import { activity, cleanTitle, liveThreads, namedByUser, orgOnly, type OrgState, moveEntries, newThreadId, prune, purgeTrash, restoreThread, savedThread, trashThread, undoMove, type ActiveThread, type MoveUndo, type Thread, type Threads, cleanTags } from "../shared/threads"
import { MAX_OTHER_PAGE_CHARS } from "../shared/prompt"
import { planOfProduct, type Plan } from "../shared/plan"
import { keepingAnswers, type Jobs } from "../shared/jobs"
import { DEFAULT_SETTINGS, STORAGE, type Settings } from "../shared/types"
import { FIRST_RUN_STAMP } from "../shared/firstRun"
import { cleanPlanTourLater, type PlanTourLater } from "../shared/planTourLater"
import type { MadeList } from "../shared/voiced"
import { changedSpaces, cleanSpaceList, currentSpace, emptySpaces, FIRST_SPACE, spaceOfChat, type SpaceList, type StoredSpaces } from "../shared/spaces"
import { cardsMoved, changedCollection, cleanCollection, type Collection, type StoredCollections } from "../shared/collections"


async function get<T>(key: string): Promise<T | undefined> {
  try {
    return (await chrome.storage.local.get(key))[key] as T | undefined
  } catch {
    return undefined
  }
}

async function set(key: string, value: unknown): Promise<void> {
  try {
    await chrome.storage.local.set({ [key]: value })
  } catch {
    // storage unavailable (extension reloaded); the UI keeps working in memory
  }
}

function normalize(stored: Partial<Settings> | undefined): Settings {
  const settings = { ...DEFAULT_SETTINGS, ...stored }
  // 2.0 / 2.1 showed the floating button only on iPhone and iPad ("auto"); now it's on everywhere.
  if (settings.fab === "auto") settings.fab = "on"
  return settings
}

export async function loadSettings(): Promise<Settings> {
  return normalize(await get<Partial<Settings>>(STORAGE.settings))
}

export async function saveSettings(settings: Settings): Promise<void> {
  // The time lets the background merge these settings with the copy edited in the ContextFlow app.
  await chrome.storage.local.set({ [STORAGE.settings]: settings, [STORAGE.settingsUpdatedAt]: Date.now() }).catch(() => undefined)
}

export async function loadConsent(): Promise<ConsentStatus> {
  return consentStatus(await get<unknown>(STORAGE.consent))
}

export async function giveConsent(): Promise<void> {
  await set(STORAGE.consent, CONSENT_VERSION)
}

/**
 * Calls `listener` when the consent changes in another tab (each tab read it once when its page loaded: a consent
 * given in one tab's panel left the tabs opened before it asking again, the template editor among them).
 */
export function onConsentChanged(listener: (status: ConsentStatus) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.consent]) listener(consentStatus(changes[STORAGE.consent].newValue))
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

export async function hasSeenTour(): Promise<boolean> {
  return Boolean(await get<boolean>(STORAGE.tourSeen))
}

export async function markTourSeen(): Promise<void> {
  await set(STORAGE.tourSeen, true)
}

/** The first run's marks as stored now: the tour seen, the hints seen, and the stamp of the last «Start as a new user»
 * the first run started over for (0 when never; src/shared/firstRun.ts). */
export async function firstRunMarks(): Promise<{ tourSeen: boolean; hints: HintKey[]; stamp: number }> {
  try {
    const stored = await chrome.storage.local.get([STORAGE.tourSeen, STORAGE.hintsSeen, FIRST_RUN_STAMP])
    return { tourSeen: Boolean(stored[STORAGE.tourSeen]), hints: cleanHints(stored[STORAGE.hintsSeen]), stamp: Number(stored[FIRST_RUN_STAMP] ?? 0) || 0 }
  } catch {
    return { tourSeen: true, hints: [], stamp: 0 }
  }
}

/**
 * What a panel shows after reading the marks again (a page Safari kept for Back and Forward hears no changes while
 * it's kept, and a tab left behind may miss them). Marks only grow, so a read that was on its way while this page
 * wrote its own never takes one back; except when the first run was started over since this page last looked
 * (`known.stamp`, null before its first look): then the stored marks are what counts.
 */
export function marksAfterRead(
  known: { tourSeen: boolean; hints: HintKey[] | null; stamp: number | null },
  read: { tourSeen: boolean; hints: HintKey[]; stamp: number }
): { tourSeen: boolean; hints: HintKey[] } {
  if (known.hints === null || (known.stamp !== null && read.stamp !== known.stamp)) return { tourSeen: known.hints === null ? known.tourSeen || read.tourSeen : read.tourSeen, hints: read.hints }
  return { tourSeen: known.tourSeen || read.tourSeen, hints: hintsWith(known.hints, read.hints) ?? known.hints }
}

/**
 * Calls `listener` when the first run's marks change somewhere else: another tab's panel, or the background starting
 * the first run over (src/shared/firstRun.ts). Each tab read them once when its page loaded, so (2.7 (110), the owner:
 * the hint about dragging the panel and the ✦ button came a second time after «Got it») a hint put away in one tab
 * showed again in every tab opened before that, and «Start as a new user» reached only pages loaded after it.
 */
export function onFirstRunChanged(listener: (change: { tourSeen?: boolean; hints?: HintKey[] }) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local") return
    const change: { tourSeen?: boolean; hints?: HintKey[] } = {}
    if (changes[STORAGE.tourSeen]) change.tourSeen = Boolean(changes[STORAGE.tourSeen].newValue)
    if (changes[STORAGE.hintsSeen]) change.hints = cleanHints(changes[STORAGE.hintsSeen].newValue)
    if (change.tourSeen !== undefined || change.hints) listener(change)
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** The plan the panel saw last (null before 2.6 saw any): an upgrade from it starts that plan's tour. */
export async function lastPlanSeen(): Promise<string | null> {
  return (await get<string>(STORAGE.planLast)) ?? null
}

export async function setLastPlanSeen(plan: string): Promise<void> {
  await set(STORAGE.planLast, plan)
}

/** The plans whose tour was shown (finished or skipped): each shows once by itself, then from the "…" menu. */
export async function planToursSeen(): Promise<string[]> {
  return (await get<string[]>(STORAGE.planTours)) ?? []
}

export async function markPlanToursSeen(plans: string[]): Promise<void> {
  const seen = await planToursSeen()
  await set(STORAGE.planTours, [...new Set([...seen, ...plans])])
}

/** A plan's tour put away (2.8 (116), the owner: skip it now, come back to it later): which tour and the step it was
 *  on. The "…" menu offers to go on from there (planTourResume). */
export async function planTourLater(): Promise<PlanTourLater | null> {
  return cleanPlanTourLater(await get<unknown>(STORAGE.planTourLater))
}

export async function setPlanTourLater(later: PlanTourLater | null): Promise<void> {
  if (later) await set(STORAGE.planTourLater, later)
  else await chrome.storage.local.remove(STORAGE.planTourLater)
}

// "new27": once, what 2.7 brought, for people who had ContextFlow before (a new install marks it seen: background).
export type HintKey = "chats" | "video" | "pdf" | "side" | "new27"

function cleanHints(stored: unknown): HintKey[] {
  return Array.isArray(stored) ? (stored.filter((k) => typeof k === "string") as HintKey[]) : []
}

/** The "first time here" hints already shown. */
export async function seenHints(): Promise<HintKey[]> {
  return cleanHints(await get<unknown>(STORAGE.hintsSeen))
}

/** The list to store when `add` joins `known`, or null when nothing would change. */
export function hintsWith(known: readonly HintKey[], add: readonly HintKey[]): HintKey[] | null {
  const more = add.filter((k, i) => !known.includes(k) && add.indexOf(k) === i)
  return more.length ? [...known, ...more] : null
}

/**
 * Marks one or more hints seen (in one list: two writes at once would each keep only their own). `known`: the list as
 * the panel has it (kept the same as the stored one, onFirstRunChanged). With it the write goes out in the same tick
 * as the tap (2.7 (110)): a write that first waits for a read never happens when the page goes away in between (a
 * link tapped right after «Got it»), and the hint came back on the next page. What was stored before is asked for in
 * that tick too, ahead of the write, and anything it had that the panel didn't know yet is put back.
 */
export async function markHintSeen(key: HintKey | HintKey[], known?: readonly HintKey[]): Promise<void> {
  const add = Array.isArray(key) ? key : [key]
  const before = seenHints()
  const first = known ? hintsWith(known, add) : null
  const sent = first ? set(STORAGE.hintsSeen, first) : null
  const stored = await before
  await sent
  const all = hintsWith(stored, [...(first ?? []), ...add]) ?? stored
  const written = first ?? stored
  if (all.length !== written.length || all.some((k) => !written.includes(k))) await set(STORAGE.hintsSeen, all)
}

/** Read aloud's last speed (1× until one is chosen). */
export async function listenSpeed(): Promise<Speed> {
  const kept = await get<number>(STORAGE.listenSpeed)
  return (SPEEDS as readonly number[]).includes(kept ?? 1) ? (kept as Speed) ?? 1 : 1
}

export async function setListenSpeed(speed: Speed): Promise<void> {
  await set(STORAGE.listenSpeed, speed)
}

/** The plan the app's side last gave (the background's kept answer, a week at most), while its subscription runs. */
export async function keptPlanNow(): Promise<Plan | null> {
  const kept = await get<{ value?: { active?: boolean; productId?: string | null; expiresAt?: string | null }; at?: number }>(STORAGE.lastEntitlement)
  const value = kept?.value
  if (!value?.active || typeof kept?.at !== "number" || Date.now() - kept.at > 7 * 86_400_000) return null
  if (value.expiresAt && Date.parse(value.expiresAt) < Date.now()) return null
  return planOfProduct(value.productId)
}

/** The App Store's prices the last time the app's side gave them (the background keeps them; build 92). */
export async function lastPrices(): Promise<Record<string, string>> {
  const prices = await get<Record<string, string>>(STORAGE.lastPrices)
  return prices && typeof prices === "object" ? prices : {}
}

/** Notifications on for ContextFlow, as the app's side last said (iPhone, iPad; build 92): Listen decides from it inside
 *  the tap, without a native message first. */
export async function notifyKnown(): Promise<boolean> {
  return (await get<boolean>(STORAGE.notifyOn)) === true
}

export async function setNotifyKnown(on: boolean): Promise<void> {
  if ((await get<boolean>(STORAGE.notifyOn)) !== on) await set(STORAGE.notifyOn, on)
}

/** A hand-off of Listen to the app on iPhone and iPad (build 93): the text's id there, the page, whether the panel was
 *  open, and, when the app was asked to turn notifications on, what to play here once they are. */
export interface ListenBack {
  id: string
  url: string
  panel: boolean
  at: number
  key?: string
  // What it is, for the bar on coming back (build 94).
  title?: string
  item?: { text: string; what: "answer" | "page"; lang: string; title: string; url: string }
}

export async function listenBackNow(): Promise<ListenBack | null> {
  const back = await get<ListenBack>(STORAGE.listenBack)
  return back && typeof back === "object" && typeof back.id === "string" && typeof back.url === "string" ? back : null
}

export async function setListenBack(back: ListenBack | null): Promise<void> {
  if (back) await set(STORAGE.listenBack, back)
  else {
    try {
      await chrome.storage.local.remove(STORAGE.listenBack)
    } catch {
      // No storage.
    }
  }
}

/** Build 94: the texts heard to their end on this device (the panel's and the app's), id → when. */
export async function voicedNow(): Promise<Record<string, number>> {
  const list = await get<Record<string, number>>(STORAGE.voiced)
  return list && typeof list === "object" ? list : {}
}

/** Calls `listener` with the new list when a text is marked heard (here, in another tab, or by the app). */
export function onVoicedChanged(listener: (list: Record<string, number>) => void): () => void {
  return onListChanged(STORAGE.voiced, listener)
}

/** Build 98 release: the texts made in full for the subscription, not all heard (shared/voiced.ts MadeList). */
export async function madeNow(): Promise<MadeList> {
  const list = await get<MadeList>(STORAGE.listenMade)
  return list && typeof list === "object" ? list : {}
}

export function onMadeChanged(listener: (list: MadeList) => void): () => void {
  return onListChanged(STORAGE.listenMade, listener)
}

function onListChanged<T extends object>(key: string, listener: (list: T) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const change = changes[key]
    if (area === "local" && change) listener(change.newValue && typeof change.newValue === "object" ? change.newValue as T : {} as T)
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** Whether "Not now" to notifications at Listen still holds (until the next day): Listen just opens the app. */
export async function listenNotifyLaterNow(): Promise<boolean> {
  return ((await get<number>(STORAGE.listenNotifyLater)) ?? 0) > Date.now()
}

/** "Not now": not asked again at Listen until the next day (local midnight). */
export async function listenNotifyLater(): Promise<void> {
  const tomorrow = new Date()
  tomorrow.setHours(24, 0, 0, 0)
  await set(STORAGE.listenNotifyLater, tomorrow.getTime())
}

/** Whether the switch-to-yearly line is hidden for now ("Hide": 60 days). */
export async function yearlyHiddenNow(): Promise<boolean> {
  return ((await get<number>(STORAGE.yearlyHiddenUntil)) ?? 0) > Date.now()
}

export async function hideYearly(): Promise<void> {
  await set(STORAGE.yearlyHiddenUntil, Date.now() + 60 * 86_400_000)
}

/** "Show tips" in Settings: the tour and the hints come back. */
export async function resetHints(): Promise<void> {
  await set(STORAGE.hintsSeen, [])
}

// The text of recent pages, on this device only, so a "whole chat" answer can include the chat's other pages.
const MAX_PAGE_TEXTS = 30
type PageTexts = Record<string, { title: string; text: string; at: number }>

export async function rememberPageText(url: string, title: string, text: string): Promise<void> {
  if (!text.trim()) return
  const pages = (await get<PageTexts>(STORAGE.pageTexts)) ?? {}
  pages[url] = { title, text: text.slice(0, MAX_OTHER_PAGE_CHARS), at: Date.now() }
  await set(STORAGE.pageTexts, Object.fromEntries(Object.entries(pages).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_PAGE_TEXTS)))
}

/** The remembered text of these pages (those this device has), in the same order. */
export async function pageTexts(urls: string[]): Promise<Array<{ title: string; url: string; text: string }>> {
  const pages = (await get<PageTexts>(STORAGE.pageTexts)) ?? {}
  return urls.flatMap((url) => (pages[url] ? [{ title: pages[url].title, url, text: pages[url].text }] : []))
}

/** Times the "swipe the button for a note" hint was shown; -1 once the user has switched to notes. */
export async function noteHintCount(): Promise<number> {
  return (await get<number>(STORAGE.noteHint)) ?? 0
}

export async function setNoteHintCount(count: number): Promise<void> {
  await set(STORAGE.noteHint, count)
}

/** Page visits that showed the hint about the field and Note by a selection; -1 once one was used. */
export async function selHintCount(): Promise<number> {
  return (await get<number>(STORAGE.selHint)) ?? 0
}

export async function setSelHintCount(count: number): Promise<void> {
  await set(STORAGE.selHint, count)
}

/** The subscription period the auto-renew question was asked in (answered or put off), on this device. */
export async function renewalAskedPeriod(): Promise<string | null> {
  return (await get<string>(STORAGE.renewalAsked)) ?? null
}

/** How many times the Pro offer card was shown to an install that ran out of answers before; -1 once answered. */
export async function offerCardCount(): Promise<number> {
  return (await get<number>(STORAGE.offerCard)) ?? 0
}

export async function setOfferCardCount(count: number): Promise<void> {
  await set(STORAGE.offerCard, count)
}

type LegacyChats = Record<string, { t: string; u: number; m: Entry[] }>

/**
 * The threads (chats) and the one this device shows. The first time, the running conversation of
 * 2.2 (or the latest per-page chat of 2.0 / 2.1) becomes the first thread. Chats in Recently Deleted for
 * TRASH_DAYS are deleted for good here (with iCloud sync off too); a chat shown here that went to Recently Deleted
 * (on another device) gives way to a new one.
 */
export async function loadThreads(): Promise<{ threads: Threads; active: ActiveThread }> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.activeThread, STORAGE.syncedThreads]).catch(() => ({} as Record<string, unknown>))
  let threads = (stored[STORAGE.threads] as Threads | undefined) ?? (await legacyThreads())
  let active = stored[STORAGE.activeThread] as ActiveThread | undefined
  const update: Record<string, unknown> = {}
  if (!active) {
    active = { id: liveThreads(threads)[0]?.id ?? newThreadId(), at: Date.now() }
    update[STORAGE.threads] = threads
    update[STORAGE.activeThread] = active
  }
  const expired = purgeTrash(threads, (stored[STORAGE.syncedThreads] as Record<string, number> | undefined) ?? {})
  if (expired.purged.length) update[STORAGE.threads] = threads = expired.threads
  if (threads[active.id]?.trashed !== undefined) update[STORAGE.activeThread] = active = { id: newThreadId(), at: Date.now() }
  if (Object.keys(update).length) await chrome.storage.local.set(update).catch(() => undefined)
  return { threads, active }
}

async function legacyThreads(): Promise<Threads> {
  const conversation = await get<{ u: number; m: Entry[] }>(STORAGE.conversation)
  let entries = conversation?.m ?? []
  let u = conversation?.u ?? Date.now()
  if (!conversation) {
    const legacy = (await get<LegacyChats>(STORAGE.chats)) ?? {}
    const [url, latest] = Object.entries(legacy).sort(([, a], [, b]) => b.u - a.u)[0] ?? []
    if (url && latest) {
      // Those questions were asked on that page: keep it so later pages are told apart.
      entries = latest.m.map((m) => (m.role === "user" && !m.page ? { ...m, page: { url, title: latest.t } } : m))
      u = latest.u
    }
  }
  if (entries.length === 0) return {}
  const id = newThreadId()
  return { [id]: { id, u, m: entries } }
}

/**
 * Shows this thread on this device (a new id = a new, still empty thread), in a space (2.7): a stored chat's own, else
 * `space` when given (switching spaces), else the space this device is in now. Kept with it (`sp`), so the ✦ circle
 * has the space's colour on any page without reading the chats, and a new chat's first message knows where it goes.
 */
export async function setActiveThread(id: string, space?: string): Promise<void> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.activeThread, STORAGE.settings, STORAGE.spaces]).catch(() => ({} as Record<string, unknown>))
  const threads = (stored[STORAGE.threads] as Threads | undefined) ?? {}
  const on = (stored[STORAGE.settings] as Partial<Settings> | undefined)?.spaces ?? DEFAULT_SETTINGS.spaces
  const was = stored[STORAGE.activeThread] as ActiveThread | undefined
  const list = spaceListOf(stored[STORAGE.spaces])
  const shown = threads[id] && !threads[id].deleted ? threads[id] : undefined
  const prior = was ? threads[was.id] : undefined
  const sp = !on ? undefined : shown ? spaceOfChat(list, shown) : space ?? currentSpace(list, prior && !prior.deleted ? prior : undefined, was ?? {}, on)
  await set(STORAGE.activeThread, { id, at: Date.now(), ...(sp && sp !== FIRST_SPACE ? { sp } : {}) })
}

/** The space this device is in, as the open chat last said, without reading the chats (the ✦ circle's colour). */
export async function activeSpaceNow(): Promise<string | undefined> {
  return (await get<ActiveThread>(STORAGE.activeThread))?.sp
}

/** Calls `listener` with the space this device is in when the open chat changes (here, in another tab). */
export function onActiveSpaceChanged(listener: (space: string | undefined) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.activeThread]) listener((changes[STORAGE.activeThread].newValue as ActiveThread | undefined)?.sp)
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** Stores a chat's messages; `kind` marks a new "Ask your chats" chat (a chat keeps its kind). */
export async function saveThread(id: string, entries: Entry[], kind?: "history"): Promise<void> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.jobs, STORAGE.activeThread]).catch(() => ({} as Record<string, unknown>))
  const threads = (stored[STORAGE.threads] as Threads | undefined) ?? {}
  // Answers the background wrote into this chat meanwhile stay (build 91): this copy may be from before them.
  const kept = threads[id] ? keepingAnswers(entries, threads[id].m, (stored[STORAGE.jobs] as Jobs | undefined) ?? {}, id) : entries
  // A new chat goes into the space it was started in (2.7).
  const active = stored[STORAGE.activeThread] as ActiveThread | undefined
  const sp = active?.id === id ? active.sp : undefined
  // Only real changes get a new time: it decides which device's copy wins (iCloud sync).
  const next = savedThread(threads[id], id, kept, Date.now(), kind, sp)
  if (next) await set(STORAGE.threads, prune({ ...threads, [id]: next }))
}

// ------------------------------------------------------------ spaces (2.7)

function spaceListOf(raw: unknown): SpaceList {
  return cleanSpaceList((raw as StoredSpaces | undefined)?.list) ?? emptySpaces()
}

/** The spaces this device has (none stored yet: just the first one). */
export async function loadSpaces(): Promise<SpaceList> {
  return spaceListOf(await get<StoredSpaces>(STORAGE.spaces))
}

/** Stores a changed list of spaces: newer than the copy it replaces, so it goes to iCloud and the app. */
export async function saveSpaces(change: (list: SpaceList) => SpaceList): Promise<SpaceList> {
  const stored = await get<StoredSpaces>(STORAGE.spaces)
  const list = spaceListOf(stored)
  const next = change(list)
  if (next !== list) await set(STORAGE.spaces, changedSpaces(stored, next))
  return next
}

/** Calls `listener` when the spaces change (here, in another tab, from iCloud or the app). */
export function onSpacesChanged(listener: (list: SpaceList) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.spaces]) listener(spaceListOf(changes[STORAGE.spaces].newValue))
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

// ------------------------------------------------------------ collections (2.7)

function collectionsOf(raw: unknown): Collection[] {
  const all = (raw && typeof raw === "object" ? raw : {}) as StoredCollections
  return Object.entries(all).flatMap(([cid, s]) => {
    const rec = cleanCollection(s?.rec, cid)
    return rec ? [rec] : []
  })
}

/** Every collection this device has, deleted ones too (callers show the live ones). */
export async function loadCollections(): Promise<Collection[]> {
  return collectionsOf(await get<StoredCollections>(STORAGE.collections))
}

/**
 * Changes one collection (`change` gets it as stored, or undefined for a new one) and stores it newer than its copy,
 * so it goes to iCloud and the app. Returns it as stored, or null when nothing changed.
 */
export async function saveCollection(cid: string, change: (rec: Collection | undefined) => Collection | null): Promise<Collection | null> {
  const all = (await get<StoredCollections>(STORAGE.collections)) ?? {}
  const before = all[cid] ? cleanCollection(all[cid].rec, cid) ?? undefined : undefined
  const next = change(before)
  if (!next || next === before) return null
  await set(STORAGE.collections, { ...all, [cid]: changedCollection(all[cid], next) })
  return next
}

/** Messages moved from chat `from` to `to` (or back, on Undo): every collection's cards of them follow. */
export async function collectionsFollow(from: string, to: string, keys: string[]): Promise<void> {
  const all = (await get<StoredCollections>(STORAGE.collections)) ?? {}
  let changed = false
  const next: StoredCollections = { ...all }
  for (const [cid, stored] of Object.entries(all)) {
    const rec = cleanCollection(stored?.rec, cid)
    if (!rec) continue
    const moved = cardsMoved(rec, from, to, keys)
    if (moved === rec) continue
    next[cid] = changedCollection(stored, moved)
    changed = true
  }
  if (changed) await set(STORAGE.collections, next)
}

/** Calls `listener` with every collection when one changes (here, in another tab, from iCloud or the app). */
export function onCollectionsChanged(listener: (all: Collection[]) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.collections]) listener(collectionsOf(changes[STORAGE.collections].newValue))
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** «Переместить в…»: the chat goes into `space` (the first: it has none); it keeps its place in the list. */
export async function moveChatToSpace(id: string, space: string): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted || (stored.sp ?? FIRST_SPACE) === space) return
  const next: Thread = { ...stored, u: Math.max(Date.now(), stored.u + 1), a: activity(stored) }
  if (space === FIRST_SPACE) delete next.sp
  else next.sp = space
  await set(STORAGE.threads, { ...threads, [id]: next })
}

/** The free chats that had the memory message once (build 91). */
export async function memoryOffered(): Promise<string[]> {
  return (await get<string[]>(STORAGE.memoryOffered)) ?? []
}

export async function markMemoryOffered(chat: string): Promise<void> {
  const done = await memoryOffered()
  if (!done.includes(chat)) await set(STORAGE.memoryOffered, [...done, chat].slice(-200))
}

/** The questions the background is answering, and how the last ones ended (build 91, jobs.ts). */
export async function loadJobs(): Promise<Jobs> {
  return (await get<Jobs>(STORAGE.jobs)) ?? {}
}

/** Calls `listener` when a job starts or ends (here or in another tab): the chats list's and the button's dots. */
export function onJobsChanged(listener: (jobs: Jobs) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.jobs]) listener((changes[STORAGE.jobs].newValue as Jobs | undefined) ?? {})
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

/** Names a chat (an empty name goes back to its first question); it keeps its place in the list. */
export async function renameThread(id: string, name: string): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted) return
  const title = cleanTitle(name)
  if (title === (stored.title ?? "")) return
  const renamed: Thread = { ...stored, u: Date.now(), a: activity(stored), title }
  if (!title) delete renamed.title
  await set(STORAGE.threads, { ...threads, [id]: renamed })
}

/**
 * The AI's name for a chat (2.6): it becomes the chat's name. By itself (its topic changed) never over a name the user
 * typed; asked for ("Name by topic"), over any. What the names were before, for Undo (null: nothing changed).
 */
export async function nameThread(id: string, name: string, asked = false): Promise<{ title?: string; aiTitle?: string } | null> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  const title = cleanTitle(name)
  if (!stored || stored.deleted || !title || (!asked && namedByUser(stored)) || title === stored.title) return null
  const before = { ...(stored.title ? { title: stored.title } : {}), ...(stored.aiTitle ? { aiTitle: stored.aiTitle } : {}) }
  await set(STORAGE.threads, { ...threads, [id]: { ...stored, u: Date.now(), a: activity(stored), title, aiTitle: title } })
  return before
}

/**
 * A suggested name taken or turned down (2.6 (91)): it goes from the chat's organizing state, and turned down it joins
 * the names never suggested again. Kept with the chat, so every device knows (2.6 (93)).
 */
export async function settleNameSuggestion(id: string, taken: boolean): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  const nm = stored?.org?.nm
  if (!stored || stored.deleted || !stored.org || !nm?.t) return
  const no = taken ? nm.no ?? [] : [...(nm.no ?? []).filter((x) => x.toLowerCase() !== nm.t!.toLowerCase()), nm.t].slice(-20)
  // Taken: the check is about the chat under its new name (2.6 (95)), so no device asks again until the chat changes
  // (else taking a name started a check of it, and renames followed one another).
  const k = taken ? nameCheckKey(stored, cleanTitle(nm.t)) : nm.k
  const next: OrgState = { ...stored.org, nm: { k, ...(no.length ? { no } : {}) } }
  const changed: Thread = { ...stored, u: Math.max(Date.now(), stored.u + 1), a: activity(stored), org: next }
  // Turned down: a change to organizing's record only (2.6 (94), `orgOnly`); taken, the chat is renamed with it.
  await set(STORAGE.threads, { ...threads, [id]: taken ? changed : orgOnly(stored, changed, await syncedThreads()) })
}

/** The time of each chat's copy iCloud has (background/sync.ts keeps it). */
async function syncedThreads(): Promise<Record<string, number>> {
  return (await get<Record<string, number>>(STORAGE.syncedThreads)) ?? {}
}

/** A merge into chat `to` turned down (2.6 (94)): kept with the chat (`org.mx`), never suggested again, on any device. */
export async function refuseMerge(id: string, to: string): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted) return
  const org: OrgState = stored.org ?? { n: stored.m.length, k: lastKey(stored.m) }
  if ((org.mx ?? []).includes(to)) return
  const next: OrgState = { ...org, mx: [...(org.mx ?? []), to].slice(-20), ...(org.mv?.why === "merge" ? { mv: undefined } : {}) }
  if (!next.mv) delete next.mv
  const changed: Thread = { ...stored, u: Math.max(Date.now(), stored.u + 1), a: activity(stored), org: next }
  await set(STORAGE.threads, { ...threads, [id]: orgOnly(stored, changed, await syncedThreads()) })
}

/** What organizing worked out for a chat (2.6 (93)): kept with it (and so synced), when it says something new. */
export async function setOrgState(id: string, org: OrgState): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted || sameOrgState(stored.org, org)) return
  // The chat as it was then: a message added meanwhile makes it stale, the next run puts the new one.
  if (org.n !== stored.m.length) return
  // A change to organizing's record only (2.6 (94)): never over another device's newer copy in iCloud.
  const changed: Thread = { ...stored, u: Math.max(Date.now(), stored.u + 1), a: activity(stored), org }
  await set(STORAGE.threads, { ...threads, [id]: orgOnly(stored, changed, await syncedThreads()) })
}

/** Undo for nameThread: the names as they were, if the chat still has the AI's one. */
export async function unnameThread(id: string, name: string, before: { title?: string; aiTitle?: string }): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted || stored.title !== cleanTitle(name)) return
  const back: Thread = { ...stored, u: Date.now(), a: activity(stored) }
  delete back.title
  delete back.aiTitle
  await set(STORAGE.threads, { ...threads, [id]: { ...back, ...before } })
}

/** Sets a chat's own tags; it keeps its place in the list. */
export async function setThreadTags(id: string, tags: string[]): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted) return
  const clean = cleanTags(tags)
  if (JSON.stringify(clean) === JSON.stringify(stored.tags ?? [])) return
  const next: Thread = { ...stored, u: Date.now(), a: activity(stored) }
  if (clean.length) next.tags = clean
  else delete next.tags
  await set(STORAGE.threads, { ...threads, [id]: next })
}

/** Pins a chat at `pin` (its place among the pinned ones) or unpins it (null); its place by activity stays. */
export async function pinThread(id: string, pin: number | null): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const stored = threads[id]
  if (!stored || stored.deleted) return
  const next: Thread = { ...stored, u: Date.now(), a: activity(stored) }
  if (pin === null) delete next.pin
  else next.pin = pin
  await set(STORAGE.threads, { ...threads, [id]: next })
}

/**
 * Moves a chat the user deleted to Recently Deleted (2.5 (83)); returns it as it was, or null when there's none. It
 * goes to iCloud like any edit, so it's in Recently Deleted on every device.
 */
export async function trashChat(id: string): Promise<Thread | null> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const next = trashThread(threads, id)
  if (!next) return null
  await set(STORAGE.threads, next)
  return threads[id]
}

/** Brings a chat back from Recently Deleted, to its place by its last message. Returns it, or null. */
export async function restoreChat(id: string): Promise<Thread | null> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const next = restoreThread(threads, id)
  if (!next) return null
  await set(STORAGE.threads, next)
  return next[id]
}

/** Delete Now and Delete All in Recently Deleted: these chats are deleted for good, on every device. */
export async function purgeChats(ids: string[]): Promise<Threads> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.syncedThreads]).catch(() => ({} as Record<string, unknown>))
  const threads = (stored[STORAGE.threads] as Threads | undefined) ?? {}
  const synced = (stored[STORAGE.syncedThreads] as Record<string, number> | undefined) ?? {}
  const { threads: next, purged } = purgeTrash(threads, synced, Date.now(), ids)
  if (purged.length) await set(STORAGE.threads, next)
  return next
}

/** Deletes a chat at once: a question stopped before its answer that was all the chat had (not the user's delete). */
export async function deleteThread(id: string): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  if (!threads[id]) return
  const synced = (await get<Record<string, number>>(STORAGE.syncedThreads)) ?? {}
  const next = { ...threads }
  // A chat iCloud has stays as a deletion until the other devices hear about it.
  if (id in synced) next[id] = { id, u: Date.now(), m: [], deleted: true }
  else delete next[id]
  await set(STORAGE.threads, next)
}

export async function deleteAllChats(): Promise<void> {
  const threads = (await get<Threads>(STORAGE.threads)) ?? {}
  const synced = (await get<Record<string, number>>(STORAGE.syncedThreads)) ?? {}
  const now = Date.now()
  const gone: Threads = {}
  for (const id of Object.keys(threads)) if (id in synced) gone[id] = { id, u: now, m: [], deleted: true }
  await chrome.storage.local.set({ [STORAGE.threads]: gone, [STORAGE.activeThread]: { id: newThreadId(), at: now }, [STORAGE.chats]: {} }).catch(() => undefined)
  // The messages' vectors (organizing) go with the chats, and what was read aloud (2.6, kept in the background).
  await chrome.storage.local.remove([STORAGE.conversation, STORAGE.pageTexts, STORAGE.orgVectors, STORAGE.orgVerdicts]).catch(() => undefined)
  await new Promise<void>((resolve) => chrome.runtime.sendMessage({ type: "speechClear" }, () => {
    void chrome.runtime.lastError
    resolve()
  }))
}

// ------------------------------------------------------------ organizing (2.5)

/**
 * Moves messages `start`…`end` of chat `sourceId` to chat `targetId` (a new chat when there's none): see
 * moveEntries. Returns both chats after it and what "Undo" needs, or null when it can't be moved.
 */
export async function moveBlock(sourceId: string, start: number, end: number, targetId: string): Promise<{ threads: Threads; undo: MoveUndo } | null> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.syncedThreads]).catch(() => ({} as Record<string, unknown>))
  const threads = (stored[STORAGE.threads] as Threads | undefined) ?? {}
  const synced = (stored[STORAGE.syncedThreads] as Record<string, number> | undefined) ?? {}
  const moved = moveEntries(threads, synced, sourceId, start, end, targetId)
  if (!moved) return null
  await set(STORAGE.threads, prune(moved.threads))
  return moved
}

/** "Undo" after a move: both chats as they were (or the messages back by key when one changed since). */
export async function undoBlockMove(undo: MoveUndo): Promise<Threads> {
  const stored = await chrome.storage.local.get([STORAGE.threads, STORAGE.syncedThreads]).catch(() => ({} as Record<string, unknown>))
  const threads = (stored[STORAGE.threads] as Threads | undefined) ?? {}
  const synced = (stored[STORAGE.syncedThreads] as Record<string, number> | undefined) ?? {}
  const next = undoMove(threads, synced, undo)
  await set(STORAGE.threads, next)
  return next
}

/**
 * The cards about organizing on this device: the question to turn suggestions on (answered), "Everything in one
 * chat?" (the chats it was shown in, when last, closed for good), the one after the third tag, the first one taken.
 */
export interface OrganizeCards {
  consent?: "accepted" | "declined"
  mess?: { chats: string[]; at: number; closed?: true }
  thirdTag?: true
  firstWin?: true
}

export async function organizeCards(): Promise<OrganizeCards> {
  return (await get<OrganizeCards>(STORAGE.orgCards)) ?? {}
}

export async function setOrganizeCards(patch: Partial<OrganizeCards>): Promise<OrganizeCards> {
  const next = { ...(await organizeCards()), ...patch }
  await set(STORAGE.orgCards, next)
  return next
}

/** Calls `listener` when threads change in another tab or come from another device. */
export function onThreadsChanged(listener: () => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && (changes[STORAGE.threads] || changes[STORAGE.activeThread])) listener()
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}

export function onSettingsChanged(listener: (settings: Settings) => void): () => void {
  const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[STORAGE.settings]) {
      listener(normalize(changes[STORAGE.settings].newValue as Partial<Settings>))
    }
  }
  try {
    chrome.storage.onChanged.addListener(handler)
  } catch {
    return () => undefined
  }
  return () => chrome.storage.onChanged.removeListener(handler)
}
