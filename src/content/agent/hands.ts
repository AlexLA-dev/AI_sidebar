// The agent's hands (2.7.1): one checked call (shared/agent/call.ts) done on the page, then a wait for the page to
// settle. Everything is a plain DOM event: Safari gives extensions no trusted clicks or keys (isTrusted is false),
// so a widget that insists on a real finger gets the person instead ("this step is yours").
// - Fields are typed into without focus (the iPhone keyboard would come up and move the page): the value goes in
//   through the element's own setter and `input`/`change` events, as React, Vue and plain pages all hear it.
//   Editors (contenteditable) need the caret: they get it for the moment of typing, through fieldtext.ts.
// - A field's, a checkbox's and a list's earlier value is kept for «Отменить».
// - Secret fields are refused here too, whatever the server said.

import { sameOption } from "../../shared/agent/call"
import { controlChanged } from "../../shared/agent/expect"
import type { StepResult, ToolCall } from "../../shared/agent/types"
import { readText, replaceText } from "../insert/fieldtext"
import { elementOf, markFilled, nameOf, promote, roleOf } from "./map"
import { catchNewTab } from "./newtab"
import { hostOf, sameSite } from "../../shared/agent/sites"
import { fieldLock } from "../../shared/agent/fields"
import { chooseDial } from "../../shared/agent/phone"
import { termFits } from "../../shared/agent/venues"

const SETTLE_QUIET_MS = 350
const SETTLE_MAX_MS = 4000
const EXTRACT_MAX = 12_000

function tag(el: Element): string {
  return el.tagName.toLowerCase()
}

export interface Watch {
  /** Waits until the page stops changing (or maxMs): whether it changed since the watch began, and whether it went elsewhere. */
  settle(quietMs?: number, maxMs?: number): Promise<{ changed: boolean; navigated: boolean }>
}

/**
 * Starts watching the page for changes. Begun before a step, so what the step changes at once (a list opening in the
 * click itself) counts: a watch begun after it would see a quiet page and say nothing changed.
 */
export function watch(doc: Document = document): Watch {
  const startUrl = doc.location?.href ?? ""
  const view = doc.defaultView ?? window
  let changed = false
  let gone = false
  let last = Date.now()
  // (Not the agent's own marks: the script and the attributes that watch a page's new tab during a tap, 129 — with them
  // every tap read «the page changed».)
  const observer = new view.MutationObserver((records) => {
    if (records.every(ownMark)) return
    changed = true
    last = Date.now()
  })
  observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
  const onGone = () => {
    gone = true
  }
  view.addEventListener("pagehide", onGone)
  return {
    settle(quietMs = SETTLE_QUIET_MS, maxMs = SETTLE_MAX_MS) {
      const t0 = Date.now()
      return new Promise((resolve) => {
        const tick = () => {
          const now = Date.now()
          if (gone || (now - last >= quietMs && now - t0 >= Math.min(quietMs, 150)) || now - t0 >= maxMs) {
            observer.disconnect()
            view.removeEventListener("pagehide", onGone)
            resolve({ changed: changed || gone, navigated: gone || (doc.location?.href ?? "") !== startUrl })
          } else setTimeout(tick, 50)
        }
        setTimeout(tick, 50)
      })
    }
  }
}

// The watch of the step being done (act() begins it before the step, on the document the element is in).
let current: Watch | null = null

function stepSettle(quietMs?: number, maxMs?: number): Promise<{ changed: boolean; navigated: boolean }> {
  const w = current ?? watch(document)
  current = null
  return w.settle(quietMs, maxMs)
}

/** Waits for a quiet page from now on (no step before it). */
export function settle(doc: Document = document, quietMs = SETTLE_QUIET_MS, maxMs = SETTLE_MAX_MS): Promise<{ changed: boolean; navigated: boolean }> {
  return watch(doc).settle(quietMs, maxMs)
}

function inView(el: Element): boolean {
  const r = el.getBoundingClientRect()
  const view = el.ownerDocument.defaultView ?? window
  return r.bottom > 0 && r.top < view.innerHeight && r.right > 0 && r.left < view.innerWidth
}

function reveal(el: Element): void {
  if (!inView(el)) (el as HTMLElement).scrollIntoView?.({ block: "center", inline: "nearest" })
}

/** A control that sends its form (a submit button or input, a button with no type inside a form). */
function submitsForm(el: Element): boolean {
  const form = (el as HTMLButtonElement).form ?? el.closest?.("form")
  if (!form) return false
  const t = tag(el)
  const type = (el.getAttribute("type") ?? (t === "button" ? "submit" : "")).toLowerCase()
  return (t === "button" || t === "input") && (type === "submit" || type === "image")
}

/** A change that is only the agent's own: its watching script added or removed, or one of its data-cf- attributes. */
export function ownMark(r: MutationRecord): boolean {
  if (r.type === "attributes") return !!r.attributeName?.startsWith("data-cf-")
  if (r.type !== "childList") return false
  const nodes = [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)]
  return nodes.length > 0 && nodes.every((n) => (n as Element).hasAttribute?.("data-cf-shim"))
}

/** A press the way a page hears a finger or a mouse: pointer and mouse down and up, then the click itself. */
/** A finger's touch on the element (touchstart, touchend), where the browser makes touch events — decision 55 (ii)'s one
 *  opening press of a phone-code list that a mobile page opens on the touch. */
function tapTouch(el: Element): void {
  const view = el.ownerDocument.defaultView ?? window
  const T = (view as unknown as { TouchEvent?: typeof TouchEvent; Touch?: typeof Touch }).TouchEvent
  const P = (view as unknown as { Touch?: typeof Touch }).Touch
  if (!T || !P) return
  try {
    const r = el.getBoundingClientRect()
    const touch = new P({ identifier: 1, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })
    el.dispatchEvent(new T("touchstart", { bubbles: true, cancelable: true, composed: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }))
    el.dispatchEvent(new T("touchend", { bubbles: true, cancelable: true, composed: true, touches: [], targetTouches: [], changedTouches: [touch] }))
  } catch {
    // (A browser without touch: the click alone.)
  }
}

export function press(el: Element): void {
  // A link of this site that would open a new tab opens here: the agent works in its own tab (a restaurant site's restaurant
  // cards opened tabs it never saw). Another site's link keeps its own way (that's classed apart).
  const a = el.closest?.("a[href][target]") as HTMLAnchorElement | null
  const target = a?.getAttribute("target") ?? ""
  if (a && target && target !== "_self" && sameSite(hostOf(a.href), hostOf(el.ownerDocument.location?.href ?? ""))) {
    a.setAttribute("target", "_self")
    setTimeout(() => a.isConnected && a.setAttribute("target", target), 1500)
  }
  const view = el.ownerDocument.defaultView ?? window
  const r = el.getBoundingClientRect()
  const at = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, view }
  const pointer = view.PointerEvent ? (type: string, buttons: number) => new view.PointerEvent(type, { ...at, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true }) : null
  if (pointer) el.dispatchEvent(pointer("pointerover", 0))
  el.dispatchEvent(new view.MouseEvent("mouseover", at))
  if (pointer) el.dispatchEvent(pointer("pointerdown", 1))
  el.dispatchEvent(new view.MouseEvent("mousedown", { ...at, buttons: 1 }))
  if (pointer) el.dispatchEvent(pointer("pointerup", 0))
  el.dispatchEvent(new view.MouseEvent("mouseup", at))
  // click() does what the element itself does on a click (a link goes, a checkbox ticks, a form sends).
  if (typeof (el as HTMLElement).click === "function") (el as HTMLElement).click()
  else el.dispatchEvent(new view.MouseEvent("click", at))
}

function lockOf(el: Element): ReturnType<typeof fieldLock> {
  const role = roleOf(el)
  if (!role) return null
  const input = el as HTMLInputElement
  return fieldLock({ tag: tag(el), type: tag(el) === "input" ? input.type : undefined, autocomplete: el.getAttribute("autocomplete") ?? "", name: el.getAttribute("name") ?? "", id: el.id, label: nameOf(el, role) })
}

/** Sets an input's or a textarea's value through its own setter (frameworks track values set any other way). */
function setNative(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const view = el.ownerDocument.defaultView ?? window
  const proto = tag(el) === "textarea" ? view.HTMLTextAreaElement.prototype : view.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set
  if (setter) setter.call(el, value)
  else el.value = value
}

async function typeInto(el: Element, text: string, mode: "replace" | "append", leave = false): Promise<StepResult> {
  const view = el.ownerDocument.defaultView ?? window
  if (tag(el) === "input" || tag(el) === "textarea") {
    const field = el as HTMLInputElement
    const before = field.value
    const value = mode === "append" && before ? `${before}${/\s$/.test(before) ? "" : " "}${text}` : text
    el.dispatchEvent(new view.FocusEvent("focusin", { bubbles: true, composed: true }))
    el.dispatchEvent(new view.KeyboardEvent("keydown", { bubbles: true, cancelable: true, composed: true, key: "Unidentified" }))
    setNative(field, value)
    el.dispatchEvent(new view.InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }))
    el.dispatchEvent(new view.KeyboardEvent("keyup", { bubbles: true, cancelable: true, composed: true, key: "Unidentified" }))
    el.dispatchEvent(new view.Event("change", { bubbles: true }))
    el.dispatchEvent(new view.FocusEvent("focusout", { bubbles: true, composed: true }))
    // (Decision 15b: the device leaving a phone field as a person would, so a page that checks on blur says so now.)
    if (leave) {
      el.dispatchEvent(new view.FocusEvent("blur", { composed: true }))
      if (el.ownerDocument.activeElement === el) (el as HTMLElement).blur?.()
    }
    const settled = await stepSettle(200, 1500)
    const now = field.value
    const note = now === value ? "typed" : now ? `typed; the field shows "${now.slice(0, 80)}"` : "the field didn't take the text"
    return { ok: !!now || !value, note, changed: settled.changed || now !== before, navigated: settled.navigated, undo: { id: "", kind: "value", before } }
  }
  // An editor: typed at its caret as the person would, the editor's own undo works.
  const html = el as HTMLElement
  const ft = readText(html)
  const before = ft.text
  const from = mode === "append" ? ft.text.length : 0
  const piece = mode === "append" && before && !/\s$/.test(before) ? ` ${text}` : text
  let ok = await replaceText(html, from, ft.text.length, piece)
  // An empty editor has no text node to put the caret in: the caret goes into the editor itself, then typing.
  if (!ok && (!before.trim() || mode === "append")) ok = await typeAtEnd(html, piece, mode === "replace")
  html.blur?.()
  const settled = await stepSettle(200, 1500)
  return { ok, note: ok ? "typed" : "the editor didn't take the text", changed: settled.changed, navigated: settled.navigated, undo: { id: "", kind: "value", before } }
}

/** Types into an editor with the caret at its end (all of it selected first when `replace`). */
async function typeAtEnd(el: HTMLElement, text: string, replace: boolean): Promise<boolean> {
  const doc = el.ownerDocument
  const view = doc.defaultView ?? window
  el.focus({ preventScroll: true })
  const range = doc.createRange()
  range.selectNodeContents(el)
  if (!replace) range.collapse(false)
  const sel = view.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
  try {
    doc.execCommand("insertText", false, text)
  } catch {
    return false
  }
  await settle(doc, 100, 800)
  return (el.textContent ?? "").includes(text.trim())
}

async function choose(el: Element, asked: string): Promise<StepResult> {
  const view = el.ownerDocument.defaultView ?? window
  // The map's own mark on an option isn't part of its text.
  const option = asked.replace(/\s*\[unavailable\]\s*$/, "")
  if (tag(el) === "select") {
    const select = el as HTMLSelectElement
    const before = select.value
    const match = Array.from(select.options).find((o) => sameOption(o.textContent ?? "", option) || sameOption(o.value, option))
    if (!match) return { ok: false, note: `no option "${option}"` }
    // An option the page doesn't let be chosen (a full time in a dropdown) isn't set behind its back.
    if (match.disabled || match.hasAttribute("disabled")) return { ok: false, note: `"${option}" can't be chosen on the page (unavailable): choose another the rules allow, or ask with the page's real options` }
    select.value = match.value
    match.selected = true
    select.dispatchEvent(new view.Event("input", { bubbles: true }))
    select.dispatchEvent(new view.Event("change", { bubbles: true }))
    const settled = await stepSettle()
    return { ok: select.value === match.value, note: `chose "${(match.textContent ?? "").trim().slice(0, 60)}"`, changed: true, navigated: settled.navigated, undo: { id: "", kind: "select", before } }
  }
  // A list of the page's own (ARIA): its option is pressed.
  const options = Array.from(el.querySelectorAll("[role=option], [role=radio], [role=menuitemradio], input[type=radio]"))
  const match = options.find((o) => sameOption(nameOf(o, roleOf(o) ?? "option"), option))
  if (!match) return { ok: false, note: `no option "${option}" shown: open the list first (click it), then click the option` }
  reveal(match)
  press(match)
  const settled = await stepSettle()
  return { ok: true, note: "chose it", changed: settled.changed, navigated: settled.navigated }
}

/** Decision 15f (the device only): a country or dial-code control set from its whole option list on the page — a native
 *  select read entire; a list of the page's own opened, its search field given the code when it has one, the option
 *  pressed, the list left closed. The choice itself is phone.ts chooseDial; the result's data says what was chosen. */
async function dial(el: Element, call: ToolCall): Promise<StepResult> {
  const view = el.ownerDocument.defaultView ?? window
  const doc = el.ownerDocument
  const codes = call.codes ?? []
  const names = call.names ?? []
  // (Round 150: an option that is an input styled away inside its <label> — a hotel site's phone code list — is named by its
  // label, as the map names it; its own text is empty.)
  const text = (o: Element) => ((o as HTMLElement).innerText ?? o.textContent ?? "").replace(/\s+/g, " ").trim() || nameOf(o, roleOf(o) ?? "option")
  const attrs = (o: Element) => ({
    code: o.getAttribute("data-dial-code") ?? o.getAttribute("data-dialcode") ?? o.getAttribute("data-calling-code") ?? undefined,
    iso: o.getAttribute("data-iso2") ?? o.getAttribute("data-iso") ?? o.getAttribute("data-country-code") ?? o.getAttribute("data-country") ?? o.getAttribute("data-region") ?? undefined
  })
  if (tag(el) === "select") {
    const select = el as HTMLSelectElement
    const opts = Array.from(select.options)
    const selected = select.selectedOptions[0] ? text(select.selectedOptions[0]) : undefined
    const pick = chooseDial(opts.map((o) => ({ label: text(o), value: o.value, ...attrs(o) })), selected, codes[0] ?? "", names, call.keep === true, [...(call.avoid ?? []), ...(call.option ? [call.option] : [])])
    if (!pick) return { ok: false, note: "no option carries the number's code" }
    const r = pick.chosen === selected ? { ok: true, note: `kept "${pick.chosen.slice(0, 60)}"` } as StepResult : await choose(el, pick.chosen)
    return { ...r, data: JSON.stringify(pick) }
  }
  // A list of the page's own: opened when it isn't, its search field (if any) given the code, its options read entire.
  const listOf = (): Element[] => {
    const owned = el.getAttribute("aria-controls") || el.getAttribute("aria-owns")
    const box = (owned && doc.getElementById(owned)) || (el.matches("[role=listbox]") ? el : null)
    const scope: ParentNode = box ?? doc
    return Array.from(scope.querySelectorAll("[role=option], [role=menuitem], [role=menuitemradio]")).filter((o) => ((o.tagName === "INPUT" ? o.closest("label") ?? o : o) as HTMLElement).offsetParent !== null || !!box)
  }
  // (Decision 55 (ii), round 154r's agoda: a phone-code combobox whose list exists only once opened, its entries without an
  // option role. What the opening press added to the page: its shown entries that carry a calling code, the innermost.)
  const before = new Set(Array.from(doc.querySelectorAll("*")))
  const added = (): Element[] => Array.from(doc.querySelectorAll("li, [role=button], button, a, div, span, label")).filter((o) => !before.has(o) && !el.contains(o) && !o.contains(el) && (o as HTMLElement).offsetParent !== null && /\+\s?\d{1,4}\b/.test(o.textContent ?? "") && (o.textContent ?? "").length <= 80 && !Array.from(o.children).some((c) => /\+\s?\d{1,4}\b/.test(c.textContent ?? "")))
  let opened = el.getAttribute("aria-expanded") === "true" || el.matches("[role=listbox]")
  if (!opened) {
    // (One opening press, as a finger's: a touch-first mobile page opens its list on the touch, another on the click.)
    tapTouch(el)
    press(el)
    await stepSettle(250, 1500)
  }
  const search = doc.querySelector("[role=listbox] input, [role=dialog] input[type=search], input[type=search][aria-controls], input[role=combobox][aria-expanded=true]") as HTMLInputElement | null
  if (search && codes[0]) {
    // (The code's first digit filters the list wide enough for every country of the code, +1 684 among +1.)
    setNative(search, `+${codes[0].slice(0, 1)}`)
    search.dispatchEvent(new view.InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: search.value }))
    await stepSettle(300, 1500)
  }
  const roled = listOf()
  const opts = roled.length ? roled : added()
  opened = opened || el.getAttribute("aria-expanded") === "true" || opts.length > 0
  const pick = chooseDial(opts.map((o) => ({ label: text(o), value: o.getAttribute("data-value") ?? o.getAttribute("value") ?? undefined, ...attrs(o) })), undefined, codes[0] ?? "", names, false, [...(call.avoid ?? []), ...(call.option ? [call.option] : [])])
  const match = pick ? opts.find((o) => text(o) === pick.chosen) : undefined
  if (!pick || !match) {
    if (el.getAttribute("aria-expanded") === "true") press(el)
    // (Decision 55 (ii): a list that never appeared is said apart from one without the code.)
    return { ok: false, note: opened ? "no option of the list carries the number's code" : "the list didn't open" }
  }
  reveal(match)
  press(match)
  const settled = await stepSettle()
  if (el.getAttribute("aria-expanded") === "true") el.dispatchEvent(new view.KeyboardEvent("keydown", { bubbles: true, key: "Escape" }))
  return { ok: true, note: `chose "${pick.chosen.slice(0, 60)}"`, changed: settled.changed, navigated: settled.navigated, data: JSON.stringify(pick) }
}

function scrollPage(doc: Document, to: "up" | "down"): void {
  const view = doc.defaultView ?? window
  const by = Math.round(view.innerHeight * 0.8) * (to === "up" ? -1 : 1)
  const root = doc.scrollingElement ?? doc.documentElement
  if (root.scrollHeight > root.clientHeight + 10) {
    view.scrollBy({ top: by, behavior: "instant" as ScrollBehavior })
    return
  }
  // The page scrolls inside a box of its own (app-like sites): the biggest one under the middle of the screen.
  for (let e = doc.elementFromPoint(view.innerWidth / 2, view.innerHeight / 2); e; e = e.parentElement) {
    const style = view.getComputedStyle(e)
    if (/(auto|scroll)/.test(style.overflowY) && e.scrollHeight > e.clientHeight + 10) {
      e.scrollBy({ top: by })
      return
    }
  }
}

/** The page's text for an answer: tables as rows of cells, the main part when the page marks one. */
export function pageData(doc: Document = document): string {
  const main = doc.querySelector("main, [role=main], article") ?? doc.body
  const html = main as HTMLElement
  const text = typeof html.innerText === "string" && html.innerText ? html.innerText : main.textContent ?? ""
  return text.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[  ]{2,}/g, " ").trim().slice(0, EXTRACT_MAX)
}

// The control a step is about, for the panel's ring on the page (the person sees what the agent does). Shown a moment
// before the step, so the eye gets there first.
type TargetListener = (el: Element | null) => void
const targetListeners = new Set<TargetListener>()
const SHOW_FIRST_MS = 350

export function onTarget(f: TargetListener): () => void {
  targetListeners.add(f)
  return () => targetListeners.delete(f)
}

export function announceTarget(el: Element | null): void {
  for (const f of targetListeners) f(el)
}

// What a page says after a step: its alerts, statuses and live regions, and the usual error boxes.
const MESSAGES = "[role=alert], [role=status], [aria-live=assertive], [aria-live=polite], .error, .errors, .invalid-feedback, .field-error, .form-error, [aria-invalid=true] ~ *"

function messages(doc: Document): string[] {
  return Array.from(doc.querySelectorAll(MESSAGES))
    .map((m) => ((m as HTMLElement).innerText ?? m.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160))
    .filter(Boolean)
}

/** Does one checked call on the page, and says what the page said after it (new messages, errors). */
export async function act(call: ToolCall, doc: Document = document): Promise<StepResult> {
  const before = new Set(messages(doc))
  const target = call.id ? elementOf(call.id) : null
  if (target && call.tool !== "extract" && call.tool !== "read_page" && targetListeners.size) {
    reveal(target)
    announceTarget(target)
    await new Promise((r) => setTimeout(r, SHOW_FIRST_MS))
  }
  current = watch(target?.ownerDocument ?? doc)
  const result = await actOnly(call, doc)
  current = null
  if (!result.navigated && call.tool !== "extract" && call.tool !== "read_page") {
    const said = messages(doc).filter((m) => !before.has(m)).slice(0, 3)
    if (said.length) result.note = `${result.note ?? ""}; the page says: ${said.map((s) => `"${s}"`).join(", ")}`.replace(/^; /, "")
  }
  return result
}

/** The live control isn't the one the step was classed on: refused, the model reads again (shared/agent/expect.ts). */
export function changedSince(el: Element, call: ToolCall): string | null {
  const role = roleOf(el)
  return controlChanged(call, { role, label: role ? nameOf(el, role) : "", lock: lockOf(el) })
}

async function actOnly(call: ToolCall, doc: Document): Promise<StepResult> {
  const view = doc.defaultView ?? window
  const needs = call.tool === "click" || call.tool === "type" || call.tool === "fill" || call.tool === "select" || call.tool === "go" || call.tool === "dial"
  const el = call.id ? elementOf(call.id) : null
  if (needs && !el) return { ok: false, note: `element ${call.id} is gone from the page (read it again)` }
  if (el && (call.tool === "type" || call.tool === "fill" || call.tool === "click" || call.tool === "select" || call.tool === "dial") && lockOf(el) === "secret") {
    return { ok: false, note: "a secret field: the agent never touches it" }
  }
  const changed = el ? changedSince(el, call) : null
  if (changed) return { ok: false, note: changed }
  switch (call.tool) {
    case "click":
    case "go": {
      reveal(el!)
      const toggle = tag(el!) === "input" && /^(checkbox|radio)$/i.test((el as HTMLInputElement).type)
      const before = toggle ? (el as HTMLInputElement).checked : null
      // A page that opens its place in a new tab by script (window.open): Safari blocks it for a tap that isn't a person's
      // (128, the iPad: the stand's card got the test line «the new tab was blocked»). During this tap only, the page's
      // window.open keeps the address instead; the runner sends the task there through the same checks as any «go».
      const win = toggle ? null : catchNewTab(el!.ownerDocument)
      let settled: { changed: boolean; navigated: boolean }
      let tab: { url: string; reached: boolean } | null = null
      // (Put back however the tap ends: a settle that throws, a task stopped mid-tap. The script's own timer covers a
      // content script torn down before this runs.)
      try {
        press(el!)
        settled = await stepSettle()
      } finally {
        tab = win?.done() ?? null
      }
      // A form's submit that seems to change nothing may still be loading its next page (129, the iPad: the stays list's
      // Search went on after the quiet wait and read «nothing changed», the line without its ✓): a little longer for it.
      if (!settled.changed && !settled.navigated && submitsForm(el!)) {
        const more = await watch(el!.ownerDocument).settle(SETTLE_QUIET_MS, 2500)
        if (more.navigated || more.changed) settled = more
      }
      const result: StepResult = { ok: true, note: settled.navigated ? "the page went on" : settled.changed ? "the page changed" : "nothing changed on the page", changed: settled.changed, navigated: settled.navigated }
      if (tab?.url && !settled.navigated) {
        result.opened = tab.url
        result.note = "the page tried to open another page in a new tab"
      } else if (tab && !tab.reached && !settled.changed && !settled.navigated && roleOf(el!) === "link" && !(el as HTMLAnchorElement).href) result.tabBlocked = true
      if (toggle && before !== null) {
        const now = (el as HTMLInputElement).checked
        if (now === before) result.note = "the box didn't change (the site may want a real tap)"
        else {
          // A box's own state isn't a change the page shows (no attribute moves): said, or the model thinks it failed.
          if (!settled.changed && !settled.navigated) result.note = now ? "the box is now ticked" : "the box is now cleared"
          result.undo = { id: call.id!, kind: "checked", before }
        }
      }
      return result
    }
    case "type": {
      reveal(el!)
      // A site's own slider (a price from–to): stepped with its keys to the number asked (a restaurant site, 121 sweep: «до 50 €»
      // couldn't be set). A native range input takes its value as typed.
      if (roleOf(el!) === "slider" && tag(el!) !== "input") return slideTo(el as HTMLElement, call.text ?? "")
      const r = await typeInto(el!, call.text ?? "", call.mode ?? "replace", call.leave === true)
      if (r.undo) r.undo.id = call.id!
      return r
    }
    case "fill": {
      // A value from «Мои данные», after the person's «Заполнить»: typed, or chosen in a list; marked so the map hides it.
      reveal(el!)
      const list = tag(el!) === "select" || roleOf(el!) === "listbox" || roleOf(el!) === "radio"
      const r = list ? await choose(el!, call.text ?? "") : await typeInto(el!, call.text ?? "", "replace")
      markFilled(el!)
      if (r.undo) r.undo.id = call.id!
      return { ...r, note: r.ok ? "filled" : r.note }
    }
    case "select": {
      reveal(el!)
      const r = await choose(el!, call.option ?? "")
      if (r.undo) r.undo.id = call.id!
      return r
    }
    case "rowtext": {
      const row = el ? rowOfControl(el) : ""
      return { ok: !!el, note: el ? (row ? "row" : "row unread") : "gone", data: row, ...(el && !row ? { near: wordsBefore(el) } : {}) }
    }
    case "rows": {
      const found = rowsOn(doc, call.words ?? [])
      return { ok: true, note: found.rows.length ? `${found.rows.length} rows` : "no row", data: JSON.stringify(found) }
    }
        case "dial": {
      reveal(el!)
      const r = await dial(el!, call)
      if (r.undo) r.undo.id = call.id!
      return r
    }
    case "scroll": {
      if (el) (el as HTMLElement).scrollIntoView?.({ block: "center" })
      else scrollPage(doc, call.to ?? "down")
      const settled = await stepSettle(250, 1500)
      return { ok: true, note: "scrolled", changed: settled.changed }
    }
    case "back": {
      view.history.back()
      const settled = await stepSettle(400, 3000)
      return { ok: true, note: "went back", navigated: settled.navigated, changed: settled.changed }
    }
    case "extract": {
      if (el) {
        const value = tag(el) === "input" || tag(el) === "textarea" || tag(el) === "select" ? (el as HTMLInputElement).value : ""
        const text = (value || ((el as HTMLElement).innerText ?? el.textContent ?? "")).slice(0, EXTRACT_MAX)
        return { ok: true, note: "read it", data: lockOf(el) ? "(a personal or secret field: not read)" : text }
      }
      return { ok: true, note: "read the page", data: pageData(doc) }
    }
    default:
      return { ok: true }
  }
}

/** Puts back what a step changed («Отменить»): a field's text, a checkbox, a list's choice. */
export async function undo(u: NonNullable<StepResult["undo"]>): Promise<boolean> {
  const el = elementOf(u.id)
  if (!el) return false
  const view = el.ownerDocument.defaultView ?? window
  if (u.kind === "checked") {
    if ((el as HTMLInputElement).checked !== u.before) press(el)
    return (el as HTMLInputElement).checked === u.before
  }
  if (u.kind === "select") {
    ;(el as HTMLSelectElement).value = String(u.before)
    el.dispatchEvent(new view.Event("change", { bubbles: true }))
    return true
  }
  const r = await typeInto(el, String(u.before), "replace")
  return r.ok
}

/** Steps a custom slider (role=slider) with its arrow keys until its value reaches the number in `text`. */
async function slideTo(el: HTMLElement, text: string): Promise<StepResult> {
  const want = Number((/-?\d+(?:[.,]\d+)?/.exec(text.replace(/\s/g, ""))?.[0] ?? "").replace(",", "."))
  const now = () => Number(el.getAttribute("aria-valuenow") ?? NaN)
  if (!Number.isFinite(want) || !Number.isFinite(now())) return { ok: false, note: "this slider doesn't say its value: press the steps beside it, or ask the person" }
  const before = now()
  el.focus?.()
  for (let i = 0; i < 400 && now() !== want; i++) {
    const v = now()
    const key = want > v ? "ArrowRight" : "ArrowLeft"
    for (const type of ["keydown", "keyup"] as const) el.dispatchEvent(new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }))
    await new Promise((r) => setTimeout(r, 8))
    // Overshot (steps bigger than one): stop at the first value past the number asked.
    if ((key === "ArrowRight" && now() >= want) || (key === "ArrowLeft" && now() <= want) || now() === v) break
  }
  const after = now()
  const settled = await stepSettle(300, 2000)
  return after === before ? { ok: false, note: "the slider didn't move with its keys: press the steps beside it, or ask the person" } : { ok: true, note: `the slider is at ${after}`, changed: settled.changed }
}

// ------------------------------------------------------------ decision 19: the named service's rows

const ROW_CONTROL = "button, a[href], [role=button], [role=link], input[type=button], input[type=submit], [onclick], [tabindex]"

/** Whether an element is drawn and pressable: a control by its tag or role, or a short piece showing a pointer. */
function pressable(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width < 4 || r.height < 4) return false
  if (el.matches("button, a[href], [role=button], [role=link], input[type=button], input[type=submit]")) return true
  const text = ((el as HTMLElement).innerText ?? "").replace(/\s+/g, " ").trim()
  if (!text || text.length > 40) return false
  const view = el.ownerDocument.defaultView
  return view?.getComputedStyle(el).cursor === "pointer" || el.hasAttribute("onclick")
}

/**
 * The page's rows that name one of the terms (the plan's service), anywhere on the page, each with its own control
 * (its «Choose» / «Book» or the row itself when it's one link), up to five; and the page's headings, for the line when
 * none names it. The controls found get map numbers (promote) so the next map has them.
 */
export function rowsOn(doc: Document, terms: string[]): { rows: Array<{ text: string; id: string; label: string }>; groups: string[]; near: Array<{ text: string; id: string; label: string; score: number }>; service: number; words: number; closed: Array<{ id: string; name: string }> } {
  const words = terms.map((t) => t.trim()).filter(Boolean)
  const rows: Array<{ text: string; id: string; label: string }> = []
  const seenText = new Set<string>()
  const textOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  if (words.length) {
    // The smallest elements whose text names a term (no child that names it too).
    const all = Array.from(doc.body?.querySelectorAll("*") ?? [])
    const hits: Element[] = []
    // (The scan reads textContent, which needs no layout; innerText only for the rows found.)
    const raw = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim()
    for (const el of all) {
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|HEAD)$/i.test(el.tagName)) continue
      const t = raw(el)
      if (!t || t.length > 300 || !words.some((w) => termFits(t, w))) continue
      if (Array.from(el.children).some((c) => { const ct = raw(c); return ct.length > 0 && words.some((w) => termFits(ct, w)) })) continue
      hits.push(el)
      if (hits.length > 60) break
    }
    for (const hit of hits) {
      // The row: up from the words to the first box that holds a control, while it stays one row's worth of text.
      let control: Element | null = hit.closest("a[href], button, [role=button], [role=link]")
      let box: Element | null = control ?? hit
      for (let up: Element | null = hit, n = 0; !control && up && n < 6; up = up.parentElement, n++) {
        const text = textOf(up)
        if (text.length > 400) break
        // (Its controls: tagged ones, and short pieces drawn with a pointer; a piece inside another counts once, the outer.)
        const found = Array.from(up.querySelectorAll("*")).filter((c) => c.matches(ROW_CONTROL) || pressable(c)).filter(pressable)
        const inside = found.filter((c) => !found.some((o) => o !== c && o.contains(c)))
        if (inside.length > 4) break
        if (inside.length) {
          control = inside.find((c) => /(choisir|choose|select|book|réserver|wählen|buchen|scegli|prenota|elegir|reservar|escolher|seç|выбрать|записаться|обрати|選択|選ぶ|予約|선택|예약|选择|预约|選擇|預約|chọn|đặt|اختر|احجز)/iu.test(textOf(c))) ?? inside[inside.length - 1]
          box = up
        }
      }
      if (!control) continue
      // (Decision 35 (b, d): the row is the control's own, read as one row; the service's words must be in it — a group's
      // heading, the venue's name or the page's title around it never make it fit.)
      const own = rowOfControl(control)
      if (!own || !words.some((w) => termFits(own, w))) continue
      const text = own
      void box
      if (seenText.has(text)) continue
      seenText.add(text)
      const role = roleOf(control)
      rows.push({ text, id: promote(control), label: role ? nameOf(control, role) : textOf(control).slice(0, 40) })
      if (rows.length >= 5) break
    }
  }
  const groups = [...new Set(Array.from(doc.querySelectorAll("h1, h2, h3, h4, [role=heading]")).map(textOf).filter((t) => t.length >= 2 && t.length <= 60))].slice(0, 14)
  // (Decision 19g: none names it — the rows nearest to it, by the words they share with the terms, for the person's
  // question; each with its own control.)
  const scan = catalog(doc, words)
  return { rows, groups, near: rows.length ? [] : scan.near, service: scan.service, words: scan.words, closed: rows.length ? [] : closedGroups(doc) }
}

const GROUP_HEAD = "h2, h3, h4, h5, [role=heading]"

/**
 * Decision 29 (round 147, the director after a salon site's service list drawn as closed groups — COUPE, BARBE, FORFAITS —
 * whose rows appear only once a group's heading is pressed): the page's closed groups, in page order, up to 14. A group
 * is a heading or a control that opens rows below it: marked aria-expanded="false", or followed by a hidden or empty box,
 * or by the next group's heading straight away (a run of headings with nothing shown under them). Never a link to
 * another page, never in the page's nav, header or footer. Each one's own control (the heading, or the pressable box
 * around it) gets a map number.
 */
/** A heading's rank: h1–h6, or a [role=heading]'s aria-level (2 when it has none). */
function headRank(el: Element): number {
  const m = /^h([1-6])$/i.exec(el.tagName)
  return m ? Number(m[1]) : Number(el.getAttribute("aria-level")) || 2
}

/** The next heading after this one in the document is of a lower rank (h2 → h3): this one titles a section of groups. */
function titleOverGroups(el: Element): boolean {
  // (Only a heading titles a section; a closed button among the groups is judged as a group.)
  if (!el.matches(GROUP_HEAD)) return false
  const all = Array.from(el.ownerDocument.querySelectorAll(GROUP_HEAD))
  const next = all[all.indexOf(el) + 1]
  return !!next && !el.contains(next) && headRank(next) > headRank(el)
}

export function closedGroups(doc: Document): Array<{ id: string; name: string }> {
  const view = doc.defaultView
  const textOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  const shown = (el: Element) => {
    if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return false
    const st = view?.getComputedStyle(el)
    if (st && (st.display === "none" || st.visibility === "hidden")) return false
    const r = el.getBoundingClientRect()
    return r.height >= 2
  }
  // (Nothing shown under it: a hidden box, an empty one, or the next group's own heading.)
  const nothingUnder = (el: Element) => {
    let next: Element | null = null
    for (let n: Element | null = el, k = 0; n && k < 3 && !next; n = n.parentElement, k++) next = n.nextElementSibling
    if (!next) return true
    if (!shown(next)) return true
    if (next.matches(GROUP_HEAD) || (next.querySelector(GROUP_HEAD) && textOf(next).length <= 60)) return true
    return !textOf(next) && !next.querySelector("img, input, button, select")
  }
  const elsewhere = (a: Element) => {
    const href = (a.getAttribute("href") ?? "").trim()
    return !(href.startsWith("#") || href === "" || /^javascript:/i.test(href))
  }
  // (A heading that is, or holds, a link to another page leads there: never pressed as a group.)
  const away = (el: Element) => {
    const a = el.closest("a[href]")
    return (!!a && elsewhere(a)) || Array.from(el.querySelectorAll("a[href]")).some(elsewhere)
  }
  const out: Array<{ id: string; name: string }> = []
  const seen = new Set<Element>()
  for (const el of Array.from(doc.querySelectorAll(`${GROUP_HEAD}, [aria-expanded="false"]`))) {
    if (out.length >= 14) break
    if (el.closest("nav, header, footer") || away(el) || !shown(el)) continue
    // (A section's own title over groups with headings of a lower rank — «Choose a service» over «Haircuts», «Beard» — is
    // the list's title, not a closed group: round 148's diagnosis.)
    if (titleOverGroups(el)) continue
    // (Decision 29, the director's question: «aria-expanded=false» also marks menus, filters and pop-ups — a menu button, a
    // sort or filter dropdown, an account toggle. Never those; and a closed control that isn't a heading counts only in a
    // run of two or more such groups beside one another.)
    if (el.closest('[role=menu], [role=menubar], [role=listbox], [role=combobox], [role=search], form, dialog, [role=dialog]') || el.hasAttribute("aria-haspopup") || el.closest("[aria-haspopup]")) continue
    if (!el.matches(GROUP_HEAD) && !el.querySelector(GROUP_HEAD)) {
      const peers = el.parentElement?.parentElement ? Array.from(el.parentElement.parentElement.querySelectorAll(`[aria-expanded="false"], ${GROUP_HEAD}`)).filter((x) => x !== el && !x.contains(el)) : []
      if (!peers.length) continue
    }
    const name = textOf(el)
    if (name.length < 2 || name.length > 40) continue
    const marked = el.getAttribute("aria-expanded") === "false" || !!el.querySelector('[aria-expanded="false"]') || !!el.closest('[aria-expanded="false"]')
    if (!marked && !nothingUnder(el)) continue
    // (Its own control: a button or a pointer box around the heading, else the heading itself.)
    let control: Element = el.closest('[aria-expanded="false"], button, [role=button]') ?? el
    if (control === el) for (let up = el.parentElement, k = 0; up && k < 2; up = up.parentElement, k++) if (view?.getComputedStyle(up).cursor === "pointer" && textOf(up) === name) control = up
    if (seen.has(control)) continue
    seen.add(control)
    out.push({ id: promote(control), name })
  }
  return out
}

// (Decision 35: a price or a duration, each counted — a block with two of either holds two rows.)
const PRICE_IN = /[€£$₽¥₩₺₴]\s?\d|\d\s?[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/giu
const DURATION_IN = /\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة)(?![\p{L}])/giu
const HEADING = "h1, h2, h3, h4, h5, h6, [role=heading], legend"
const rowTextOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
const fold = (s: string) => s.toLocaleLowerCase()

/** Another pressable control of the pressed one's kind in this box: the same words on it («Choose» twice). */
function sameKindIn(box: Element, control: Element): boolean {
  const label = fold(rowTextOf(control))
  return Array.from(box.querySelectorAll(ROW_CONTROL)).some((c) => c !== control && !c.contains(control) && !control.contains(c) && pressable(c) && fold(rowTextOf(c)) === label)
}

/** A heading in the box that isn't the row's own title: one whose block on the way to the control holds words of its
 *  own (a group's heading over its rows, the page's or the venue's name over the list). */
function groupHeadingIn(box: Element, control: Element): boolean {
  const label = rowTextOf(control)
  for (const h of Array.from(box.querySelectorAll(HEADING))) {
    if (h.contains(control)) continue
    const parent = h.parentElement
    if (!parent || !parent.contains(control)) return true
    let path: Element = control
    while (path.parentElement && path.parentElement !== parent) path = path.parentElement
    if (rowTextOf(path).replace(label, "").replace(/[\s·•|,.:;-]+/g, "").length > 0) return true
  }
  return false
}

/** A block whose words are only the control's own, or a price, a duration and marks: it names nothing yet. */
function nameless(box: Element): boolean {
  return !/\p{L}{2,}/u.test(rowTextOf(box).replace(PRICE_IN, " ").replace(DURATION_IN, " "))
}

/** Decision 35: a control's row — the widest block around it that still holds no other control of its kind, at most one
 *  price and one duration, and no group's heading; its words only. "" when no such block exists (the control's own words
 *  when they are a row's: a price or a duration in them). */
export function rowOfControl(control: Element): string {
  let row: Element | null = null
  const body = control.ownerDocument.body
  for (let up = control.parentElement, n = 0; up && up !== body && n < 6; up = up.parentElement, n++) {
    const text = rowTextOf(up)
    if (text.length > 400) break
    if (sameKindIn(up, control)) break
    if ((text.match(PRICE_IN) ?? []).length > 1 || (text.match(DURATION_IN) ?? []).length > 1) break
    // (The 116 review, a barber's «Select services»: the press is a price box «€20» inside the card «Men's Haircut · 30min»
    // whose title is a heading in the card's own header block. While the row so far holds no words but the control's —
    // a price, a duration, a mark — a heading in the next box is that card's title, not a group's over several rows.)
    if (groupHeadingIn(up, control) && !nameless(row ?? control)) break
    row = up
  }
  if (row) return rowTextOf(row).slice(0, 160)
  const own = rowTextOf(control)
  return SERVICE_ROW.test(own) ? own.slice(0, 160) : ""
}

/** The words just before a control whose row can't be read — back to the previous control of its kind (decision 35 (c):
 *  the card shows them as the nearest words, never as a row). */
export function wordsBefore(control: Element): string {
  let box: Element | null = control.parentElement
  for (let n = 0; box && box !== control.ownerDocument.body && n < 4 && rowTextOf(box) === rowTextOf(control); n++) box = box.parentElement
  if (!box) return ""
  const label = fold(rowTextOf(control))
  let words = ""
  const walker = control.ownerDocument.createTreeWalker(box, 4 /* NodeFilter.SHOW_TEXT */)
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (control.contains(t)) break
    const owner = t.parentElement?.closest(ROW_CONTROL)
    if (owner && owner !== control && pressable(owner) && fold(rowTextOf(owner)) === label) {
      words = ""
      continue
    }
    words += ` ${t.textContent ?? ""}`
  }
  return words.replace(/\s+/g, " ").trim().slice(-80)
}

// (A row of a venue's service list: a duration or a price in it.)
const SERVICE_ROW = /\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة|h\s?\d{1,2})|[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/iu

/** The page's control rows, once: how many read as a service list's (a duration or a price), and those sharing the most
 *  words with the terms (three letters or more, case and accents aside), up to five. */
function catalog(doc: Document, terms: string[]): { near: Array<{ text: string; id: string; label: string; score: number }>; service: number; words: number } {
  const fold = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
  const words = [...new Set(terms.flatMap((t) => fold(t).split(/[^\p{L}\p{N}]+/u)).filter((w) => w.length >= 3).map((w) => w.replace(/s$/u, "")))]
  let service = 0
  const seen = new Set<string>()
  const scored: Array<{ text: string; el: Element; score: number }> = []
  for (const c of Array.from(doc.body?.querySelectorAll("*") ?? [])) {
    if (!(c.matches(ROW_CONTROL) || pressable(c)) || !pressable(c)) continue
    if (Array.from(c.querySelectorAll("*")).some((x) => x.matches(ROW_CONTROL))) continue
    const text = rowOfControl(c)
    if (!text || seen.has(text)) continue
    seen.add(text)
    if (SERVICE_ROW.test(text)) service++
    const t = fold(text)
    const score = words.filter((w) => t.includes(w)).length
    if (score > 0) scored.push({ text, el: c, score })
    if (seen.size > 400) break
  }
  const near = scored.sort((a, b) => b.score - a.score).slice(0, 5).map((x) => { const role = roleOf(x.el); return { text: x.text, id: promote(x.el), label: role ? nameOf(x.el, role) : x.text.slice(0, 40), score: x.score } })
  return { near, service, words: words.length }
}
