import type { Config, Context } from "@netlify/functions"

import { attributionFields, resolveAdToken } from "../shared/adservices.mts"
import { config as settings } from "../shared/config.mts"
import { consume, eventGuard, isOurRequest, isTestTraffic, logEvent } from "../shared/db.mts"
import { clip, ipSubject, isUuid, json, preflight, readJson } from "../shared/http.mts"
import { sendDueConversions } from "../shared/xconversions.mts"
import { isRenewalReason } from "../../src/shared/renewal.ts"
import { sessionFields, useFields, variantFields } from "../../src/shared/usage.ts"

// "app_open": the ContextFlow app was opened (at most once a day per app); "ext_on": the Safari
// extension ran for the first time, i.e. the user switched it on. "media_notice": a free answer said
// it skipped the page's video or PDFs (Pro reads them); "media_notice_pro": its "Try Pro" was tapped.
// "renewal_off": a Pro user who turned auto-renew off said what was missing (or put the question off).
// "byok_upsell": an Own key subscriber was refused something and shown Pro with it ("refused", with has_key: whether
// their key is added; since 109), was shown the discount a day later ("shown"), or tapped Upgrade ("tap").
// "ads_sync": the app checks in for ad networks between its daily "app_open" (with its ATT answer and IDFA; see
// shared/xconversions.mts). These few a day per id share one small allowance; everything else ("use": a step in a
// feature, see src/shared/usage.ts) has its own, larger one.
const KINDS = new Set(["app_open", "ext_on", "media_notice", "media_notice_pro", "renewal_off", "byok_upsell", "ads_sync"])
const STEP_KINDS = new Set(["use"])
// Quick insert (2.5), counts only, no text and no sites: "insert_copied" / "insert_template" / "insert_answer"
// something went into a field (how the list was opened, the template's blanks and how they were filled);
// "insert_tpl_new" a template was made (from a selection, Copied or +; blanks, marked by AI or not);
// "insert_fill" the AI filled blanks (how many of how many), "insert_fill_edit" one was changed after;
// "insert_manual" a field didn't take the text (copied for a paste by hand); "social_open" a link to X or Threads.
const INSERT_KINDS = new Set(["insert_copied", "insert_template", "insert_answer", "insert_tpl_new", "insert_fill", "insert_fill_edit", "insert_manual", "social_open"])
// Chat UX (2.5), counts only, no text: "ux_mark" a highlight in an answer added, removed, copied as bold or shared
// with **; "ux_pin" an answer or note pinned, unpinned (one or all), or the pinned bar tapped; "ux_delete" an
// answer, note or chat deleted (by a swipe, the menu or the hover button) or brought back; "ux_remind" a reminder
// set (which preset), cancelled, refused by the system, or its notification opened; on an answer, a note or a
// page ("Come back later"). The header's "…", the "Come back later" window and "Reminders", and watching are
// steps of the analytics registry's "use" kind (src/shared/usage.ts, PR #32): f "menu", "later", "watch".
const UX_KINDS = new Set(["ux_mark", "ux_pin", "ux_delete", "ux_remind"])
const UPSELL_ACTIONS = new Set(["refused", "shown", "tap"])
const UPSELL_WHERE = new Set(["limit", "search", "pro_only", "offer", "pro_screen", "settings"])
const RENEWAL_FROM = new Set(["app", "panel"])
const MEDIA = new Set(["video", "pdf", "video,pdf"])
const STATES = new Set(["off", "on", "in_use"])
// "quiet" (2.8): provisional permission, granted without a question for the setup reminders only.
const NOTIFICATIONS = new Set(["granted", "denied", "not_asked", "quiet"])

/**
 * POST /api/v2/event — anonymous counts: funnel steps between the App Store download and the first answer,
 * and which features people use, in what order.
 * Body: { kind, installId?: <extension install id>, appId?: <random id of the app>,
 *         client: {version, build?, platform, locale, sf?, ad?, variant?: "<test>=<arm>[,…]" (2.8)}, audience?: "test" (debug and TestFlight builds),
 *         extension?: "off"|"on"|"in_use", notifications?,
 *         adToken?: <AdServices attribution token, app_open only>, media?: "video"|"pdf"|"video,pdf",
 *         newInstall?: true (app_open only: the first launch of a new install),
 *         att?: "authorized"|"denied"|"restricted"|"not_determined", idfa?: <IDFA> (app_open and ads_sync, from
 *           the app: the person's answer to the system's tracking question and, only after "authorized", the
 *           IDFA, passed on to X with the app's due conversions and never stored; shared/xconversions.mts),
 *         renewal_off: reason (src/shared/renewal.ts), product, days_left, from: "app"|"panel",
 *         use: f, a, via?, …the feature's own fields (src/shared/usage.ts),
 *         insert_*, social_open, organize*, ux_*: their counts (below), never text or sites,
 *         any kind: sid, n, prev, dt, s, psid (the session the step belongs to) }
 * or { batch: [{kind, …}, …up to 25], installId?, appId?, client, audience? } — steps sent together;
 * a step that isn't allowed is left out, the rest are kept.
 * Nothing else is accepted: no page content, no Apple ID, no device identifiers but that IDFA.
 * With adToken the answer carries ads: "attributed" | "organic" | "pending" (the app sends the
 * token again on a later launch while it's pending). "attributed" is logged as ads_attribution, "organic" as ads_organic.
 */
export default async (req: Request, context: Context): Promise<Response> => {
  if (req.method === "OPTIONS") return preflight()
  if (req.method !== "POST") return json({ code: "METHOD" }, 405)

  const body = await readJson(req, 20_000)
  const installId = isUuid(body?.installId) ? (body?.installId as string) : null
  const appId = isUuid(body?.appId) ? (body?.appId as string) : null
  if (!body || !(installId || appId)) return json({ code: "BAD_REQUEST" }, 400)
  const batch = Array.isArray(body.batch)
  const items = batch ? (body.batch as unknown[]).slice(0, MAX_BATCH) : [body]
  const client = (body.client ?? {}) as Record<string, unknown>
  // The app build (CFBundleVersion), read as /api/v2/chat reads it: it tells builds apart when the version doesn't.
  const build = /^\d{1,6}/.exec(String(client.build ?? "").trim())
  const shared = {
    ...(appId ? { app: appId } : {}),
    platform: clip(client.platform, 20),
    version: clip(client.version, 20),
    locale: clip(client.locale, 12),
    ...(build ? { build: Number(build[0]) } : {}),
    // 2.8 (В1.6), the app's events: the App Store storefront (StoreKit's three-letter country code) and whether Apple
    // Ads brought the install ("yes" / "no" once Apple has answered), so organic and ad installs compare by country.
    ...(typeof client.sf === "string" && /^[A-Z]{2,3}$/.test(client.sf) ? { sf: client.sf } : {}),
    ...(client.ad === "yes" || client.ad === "no" ? { ad: client.ad } : {}),
    // 2.8: the test arms (client.variant), on every event of the install.
    ...variantFields(client),
    ...(body.audience === "test" || client.audience === "test" ? { audience: "test" } : {})
  }
  const steps = items.map((item) => step(item, shared)).filter((s): s is Step => s !== null)
  if (!steps.length) return json({ code: "BAD_REQUEST" }, 400)

  // One request counts once, however many steps it carries: in the funnel's small allowance when it has a funnel
  // step; inserts and chat UX (2.5, many times a day) in their own, so they never use up the funnel's; the rest
  // (feature steps, organizing) in the larger one for use.
  const has = (kinds: Set<string>) => steps.some((s) => kinds.has(s.kind))
  const funnel = has(KINDS)
  const busy = funnel ? null : has(INSERT_KINDS) ? "insert" : has(UX_KINDS) ? "ux" : null
  const limit = funnel ? settings.eventDailyLimit : busy ? settings.insert.eventDaily : settings.useEventDailyLimit
  const bucket = funnel ? "event" : busy ? `event:${busy}` : "event:use"
  const address = ipSubject(context.ip)
  // Our simulator builds that don't mark themselves (2.7 and older branches): an app's first open from an address
  // that was ours earlier today is marked as a test here; the third new app on one platform from one address today
  // only gets a hint, for a check by hand (cf_event_guard). An open that sends an AdServices token is left alone:
  // a simulator has no token, and the app reads and sends it with the first open itself (Setup.swift reportOpen).
  const firstOpen = has(FIRST_OPEN) && typeof body.adToken !== "string"
  const [quota, why] = await Promise.all([
    consume([
      { subject: `${bucket}:${appId ?? installId}`, period: "day", limit },
      { subject: `${bucket}:${address}`, period: "day", limit: limit * 10 }
    ]).catch(() => null),
    eventGuard(address, appId, installId, shared.platform, firstOpen, steps.some((s) => isOurRequest(s.data)))
  ])
  if (quota && !quota.allowed) return json({ code: "LIMIT_REACHED" }, 429)
  const mark = why === "address" ? { audience: "test", audience_set: why } : why === "burst" ? { net_hint: why } : null
  if (mark) for (const s of steps) s.data = { ...s.data, ...mark }

  const logged = Promise.all(steps.map((s) => logEvent(s.kind, installId, s.data)))
  context.waitUntil(logged)
  if (batch) return json({ ok: true, kept: steps.length, left_out: items.length - steps.length })

  // X ads: the app's install, first answer, first limit and first subscription that X hasn't had yet, for someone
  // who allowed tracking (shared/xconversions.mts); after this request's own step is logged, so a new install counts.
  if ((body.kind === "app_open" || body.kind === "ads_sync") && appId && body.att === "authorized") {
    const checkIn = { app: appId, install: installId, att: body.att, idfa: body.idfa, platform: String(shared.platform), test: isTestTraffic(shared) || why === "address" }
    context.waitUntil(logged.then(() => sendDueConversions(checkIn)))
  }

  // Apple Ads attribution: which campaign / ad group / keyword brought this download, so
  // subscriptions can be joined to keywords (rpc cf_ads_funnel).
  const adToken = body.kind === "app_open" && typeof body.adToken === "string" && body.adToken.length <= 4096 ? body.adToken : null
  if (!adToken) return json({ ok: true })
  const attribution = await resolveAdToken(adToken)
  if (attribution === "pending" || attribution === null) return json({ ok: true, ads: attribution ?? "pending" })
  if (attribution.attribution) {
    context.waitUntil(logEvent("ads_attribution", installId, { ...(appId ? { app: appId } : {}), ...attributionFields(attribution) }))
  } else {
    // 2.7.1: Apple's answer that this download didn't come from Apple Ads, kept as such (the app's id, its platform and
    // version), so cf_install_sources tells organic installs from ones Apple never answered for. Nothing from Apple's
    // record is kept: it has no ids when it isn't an ad.
    context.waitUntil(logEvent("ads_organic", installId, shared))
  }
  return json({ ok: true, ads: attribution.attribution ? "attributed" : "organic" })
}

const MAX_BATCH = 25
const FIRST_OPEN = new Set(["app_open"])

interface Step {
  kind: string
  data: Record<string, unknown>
}

/** One event as it will be logged, or null when its kind or its required fields aren't allowed. */
function step(raw: unknown, shared: Record<string, unknown>): Step | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const item = raw as Record<string, unknown>
  const kind = clip(item.kind, 16)
  if (!KINDS.has(kind) && !STEP_KINDS.has(kind) && !INSERT_KINDS.has(kind) && !ORGANIZE_KINDS.has(kind) && !UX_KINDS.has(kind)) return null
  if (kind === "renewal_off" && !isRenewalReason(item.reason)) return null
  const use = kind === "use" ? useFields(item) : null
  if (kind === "use" && !use) return null
  const extension = clip(item.extension, 8)
  const notifications = clip(item.notifications, 12)
  const media = clip(item.media, 9)
  return {
    kind,
    data: {
      ...shared,
      ...(STATES.has(extension) ? { extension } : {}),
      // The first launch of a new install (an ad network's install, shared/xconversions.mts).
      ...(kind === "app_open" && item.newInstall === true ? { new_install: true } : {}),
      ...(NOTIFICATIONS.has(notifications) ? { notifications } : {}),
      ...(kind.startsWith("media_notice") && MEDIA.has(media) ? { media } : {}),
      ...(kind === "renewal_off" ? renewalFields(item) : {}),
      ...(kind === "byok_upsell" ? upsellFields(item) : {}),
      ...(INSERT_KINDS.has(kind) ? insertFields(item) : {}),
      ...(ORGANIZE_KINDS.has(kind) ? organizeFields(kind, item) : {}),
      ...(UX_KINDS.has(kind) ? uxFields(kind, item) : {}),
      ...use,
      ...sessionFields(item)
    }
  }
}

const INSERT_VIA = new Set(["button", "slash", "shortcut", "panel"])
const INSERT_FILLED = new Set(["ai", "manual", "none"])
const INSERT_WHAT = new Set(["answer", "note"])
const INSERT_FROM = new Set(["selection", "plus", "pin"])
const INSERT_FIELD = new Set(["control", "editor"])
const NETWORKS = new Set(["x", "threads"])

/** Quick insert's counts: only these fields, only these values (a number of blanks up to 50). */
function insertFields(body: Record<string, unknown>): Record<string, unknown> {
  const pick = (key: string, allowed: Set<string>) => {
    const v = clip(body[key], 12)
    return allowed.has(v) ? { [key]: v } : {}
  }
  const count = (key: string) => {
    const n = body[key]
    return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 50 ? { [key]: n } : {}
  }
  return {
    ...pick("via", INSERT_VIA),
    ...pick("filled", INSERT_FILLED),
    ...pick("what", INSERT_WHAT),
    ...pick("from", INSERT_FROM),
    ...pick("field", INSERT_FIELD),
    ...pick("network", NETWORKS),
    ...count("blanks"),
    ...count("found"),
    ...(typeof body.ai === "boolean" ? { ai: body.ai } : {})
  }
}

/** An Own key subscriber and Pro: shown or tapped, where (which refusal, the discount, the Pro screen), from where. */
function upsellFields(body: Record<string, unknown>): Record<string, unknown> {
  const action = clip(body.action, 8)
  const where = clip(body.where, 12)
  const from = clip(body.from, 8)
  return {
    ...(UPSELL_ACTIONS.has(action) ? { action } : {}),
    ...(UPSELL_WHERE.has(where) ? { where } : {}),
    ...(RENEWAL_FROM.has(from) ? { from } : {}),
    ...(body.discount === true ? { discount: true } : {}),
    ...(typeof body.has_key === "boolean" ? { has_key: body.has_key } : {})
  }
}

/** What the auto-renew question carries: the answer, the plan, days left in it, and where it was asked. */
function renewalFields(body: Record<string, unknown>): Record<string, unknown> {
  const days = body.days_left
  const from = clip(body.from, 8)
  return {
    reason: body.reason,
    product: clip(body.product, 64),
    ...(typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= 400 ? { days_left: days } : {}),
    ...(RENEWAL_FROM.has(from) ? { from } : {})
  }
}

const UX_ACTIONS: Record<string, Set<string>> = {
  ux_mark: new Set(["added", "removed", "copied", "shared"]),
  ux_pin: new Set(["pinned", "unpinned", "unpinned_all", "bar_tap"]),
  ux_delete: new Set(["deleted", "undone"]),
  ux_remind: new Set(["set", "cancelled", "denied", "opened"])
}
const UX_WHAT = new Set(["answer", "note", "chat", "page"])
const UX_HOW = new Set(["swipe", "menu", "hover", "list", "bar", "later"])
const UX_PRESET = new Set(["hour", "evening", "morning", "week", "custom"])

/** What a chat UX event carries: its action, on what, how, the reminder's preset, and where (app or panel). */
function uxFields(kind: string, body: Record<string, unknown>): Record<string, unknown> {
  const pick = (key: string, allowed: Set<string>) => {
    const value = clip(body[key], 12)
    return allowed.has(value) ? { [key]: value } : {}
  }
  return {
    ...pick("action", UX_ACTIONS[kind]),
    ...pick("what", UX_WHAT),
    ...pick("how", UX_HOW),
    ...(kind === "ux_remind" ? pick("preset", UX_PRESET) : {}),
    ...(body.surface === "app" || body.surface === "panel" ? { surface: body.surface } : {})
  }
}

// Organizing the chats (2.5), counts only: "organize" — a suggestion (a move, a new chat, a tag) shown, taken, turned
// down or undone, and why it was made; "organize_promo" — what organizing does, shown or tapped, and where;
// "organize_optin" — suggestions switched on or declined, and where.
const ORGANIZE_KINDS = new Set(["organize", "organize_promo", "organize_optin"])
const ORGANIZE_ACTIONS: Record<string, Set<string>> = {
  organize: new Set(["shown", "accepted", "dismissed", "undone", "tap"]),
  organize_promo: new Set(["shown", "tap"]),
  organize_optin: new Set(["accepted", "declined"])
}
// "name" (2.6): the chat named by its topic, "asked" ("Name by topic") or by itself as its topic changed ("drift");
// "badge" (2.6): "N recommendations" on a chat in the list, shown and tapped ("tap").
const ORGANIZE_WHAT = new Set(["move", "new", "tag", "name", "badge"])
const ORGANIZE_WHY = new Set(["merge", "page", "site", "topic", "apart", "asked", "drift"])
const ORGANIZE_WHERE = new Set(["pro_card", "pro_screen", "inchat_mess", "third_tag", "first_win", "settings", "tip", "whatsnew"])
// plan_tour (2.6): "Turn on suggestions" in the app's tour of Pro after a purchase.
const ORGANIZE_FROM = new Set(["card", "settings", "whatsnew", "tip", "plan_tour"])

/** What an organizing event carries: its action and, by kind, what was suggested and why, or where. */
function organizeFields(kind: string, body: Record<string, unknown>): Record<string, unknown> {
  const pick = (key: string, allowed: Set<string>) => {
    const value = clip(body[key], 12)
    return allowed.has(value) ? { [key]: value } : {}
  }
  return {
    ...pick("action", ORGANIZE_ACTIONS[kind]),
    ...(kind === "organize" ? { ...pick("what", ORGANIZE_WHAT), ...pick("why", ORGANIZE_WHY) } : {}),
    ...(kind === "organize_promo" ? pick("where", ORGANIZE_WHERE) : {}),
    ...(kind === "organize_optin" ? pick("from", ORGANIZE_FROM) : {}),
    ...(body.surface === "app" || body.surface === "panel" ? { surface: body.surface } : {})
  }
}

export const config: Config = { path: "/api/v2/event" }
