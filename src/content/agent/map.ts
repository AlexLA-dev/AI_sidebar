// The agent's page map (2.7.1): the controls a person could use on the page now, numbered, with their role, name,
// value and state, plus the words around them. The model acts by these numbers; it never sees the HTML or a picture.
// - Open shadow roots and same-origin frames are walked (sites' components, editors in frames); our own panel never.
// - Hidden things are left out (display:none, visibility, aria-hidden, inert, zero size), except a checkbox or a
//   radio a site draws over with its label (the label is what shows; the input is what's pressed).
// - A number stays with its element as long as the element lives: nothing is written into the page's DOM.
// - Secret fields (passwords, cards, codes, documents) and personal ones (names, contacts, birth dates) are in the
//   map without their values: the model sees "filled" or "empty". So what Safari AutoFill or the person typed
//   never reaches it.

import { amounts } from "../../shared/agent/taskplan"
import { weightedLength } from "../../shared/agent/length"
import { isDateLabel, monthIn } from "../../shared/agent/dates"
import { wordKind, wordTest } from "../../shared/agent/match"
import { looksLikeSlot } from "../../shared/agent/rules"
import { CLOSE_WORDS, PROMO_WORDS, UNAVAILABLE_WORDS } from "../../shared/agent/words"
import { fieldLock } from "../../shared/agent/fields"
import { hostOf, sameSite } from "../../shared/agent/sites"
import type { Lock, MapItem, PageForm, PageMap, Role } from "../../shared/agent/types"
import { isOwnHost } from "../insert/field"
import { buildOutline } from "./outline"
import { beginStyles, hiddenNatively, styleOf } from "./style"
import { OVERLAY } from "../translate/pageControls"

const CONTROL = [
  "a[href]", "button", "input", "select", "textarea", "summary",
  "[role=button]", "[role=link]", "[role=checkbox]", "[role=radio]", "[role=switch]", "[role=tab]", "[role=menuitem]",
  "[role=menuitemcheckbox]", "[role=menuitemradio]", "[role=option]", "[role=combobox]", "[role=listbox]", "[role=slider]",
  "[role=spinbutton]", "[role=textbox]", "[role=searchbox]", "[role=treeitem]", "[role=gridcell]",
  "[contenteditable='']", "[contenteditable=true]", "[contenteditable=plaintext-only]", "[onclick]"
].join(",")

// Roles whose descendants aren't controls of their own (a link's icon, a button's label).
const LEAF_ROLES = new Set<Role>(["button", "link", "option", "menuitem", "tab", "checkbox", "radio", "switch", "textbox", "textarea", "editor", "select", "summary"])

export const PART_SIZE = 120
// The list with the outline's own controls added (the server takes 200).
const OUTLINE_ITEMS_MAX = 190
const TEXT_MAX = 3000
const LABEL_MAX = 120
const VALUE_MAX = 200

// ------------------------------------------------------------ numbers

let next = 1
const ids = new WeakMap<Element, string>()
const byId = new Map<string, WeakRef<Element>>()

function idOf(el: Element, frame: string): string {
  let id = ids.get(el)
  if (!id) {
    id = `${frame}${next++}`
    ids.set(el, id)
    byId.set(id, new WeakRef(el))
  }
  return id
}

// Fields the agent filled from «Мои данные»: shown to the model as filled, never with their value.
const fromData = new WeakSet<Element>()

export function markFilled(el: Element): void {
  fromData.add(el)
}

/** The element a map number names, while it's still on the page. */
export function elementOf(id: string): Element | null {
  const el = byId.get(id)?.deref() ?? null
  if (el && !el.isConnected) return null
  return el
}

// ------------------------------------------------------------ walking

interface Found {
  el: Element
  frame: string
  // The frame's offset in the top window (its elements' rects are its own).
  dx: number
  dy: number
}

function* roots(doc: Document, frame: string, dx: number, dy: number, depth = 0): Generator<{ root: Document | ShadowRoot; frame: string; dx: number; dy: number }> {
  yield { root: doc, frame, dx, dy }
  if (depth > 3) return
  const frames = Array.from(doc.querySelectorAll("iframe, frame"))
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    let inner: Document | null = null
    try {
      inner = (f as HTMLIFrameElement).contentDocument
    } catch {
      inner = null
    }
    if (!inner?.documentElement) continue
    const r = f.getBoundingClientRect()
    // f1:, f1.2: — the frame's place among the page's frames.
    const name = `${frame ? frame.slice(0, -1) + "." : "f"}${i + 1}:`
    yield* roots(inner, name, dx + r.left, dy + r.top, depth + 1)
  }
}

// ------------------------------------------------------------ controls by look (round 140, the director's «eyes» 1b)
// A page that draws its controls without a control's tag or role (a pointer-cursor div with a script listener, a
// tab-stop span): found by how it shows, within the screen and one screen around it (styles are read there only).
// - The largest pointer box that holds no control and sits in none (a whole card, a «Записаться» div).
// - Inside a pointer box that holds controls, the topmost short-worded piece (a time, «Choose»).
// - An element given a tab stop (tabindex ≥ 0).
// Never a label (its input stands for it), a box over most of the screen (a layer that closes on a tap), or the page.
// It is a button by role and classed by its words exactly as a button is (a hint never decides).
// (Found by look in this build — the «inside one already» check — and ever, for the element's role while it lives.)
const byLook = new WeakSet<Element>()
// Controls the device found itself (decision 19: a service row's own choose button anywhere on the page): mapped as
// buttons wherever they are, by the same number the device gave them.
const promoted = new WeakSet<Element>()

/** A control the device found itself, mapped as a button from now on; its map number. */
export function promote(el: Element): string {
  promoted.add(el)
  return idOf(el, "")
}
let lookThisBuild = new Set<Element>()
const NOT_BY_LOOK = /^(html|body|label|option|optgroup|script|style|noscript|template|svg|path|g|use|circle|rect|line|polygon|polyline|ellipse|defs|title|br|hr|img|picture|source|video|audio|canvas|iframe|frame|head|meta|link|tr|tbody|thead|table|ul|ol|main|header|footer|nav|section|form)$/i

function pressableByLook(el: Element, dy: number, height: number, width: number): boolean {
  if (NOT_BY_LOOK.test(el.tagName)) return false
  const r = el.getBoundingClientRect()
  if (r.width < 8 || r.height < 8) return false
  if (r.top + dy > height * 2 || r.bottom + dy < -height) return false
  if (r.width * r.height > width * height * 0.6) return false
  const tabbed = el.hasAttribute("tabindex") && Number(el.getAttribute("tabindex")) >= 0
  const style = styleOf(el)
  const pointer = style?.cursor === "pointer"
  if (!pointer && !tabbed) return false
  if (el.querySelector(CONTROL)) return false
  const inControl = el.closest(CONTROL)
  // Inside a card that is one link (a master's card with its «Записаться» drawn inside): everything there inherits the
  // link's pointer, so only a short piece drawn as a button — its own background or border — counts.
  if (inControl) return inCardLink(el, inControl, style)
  // Inside a box found by look already: a piece of it.
  for (let up = el.parentElement, n = 0; up && n < 8; up = up.parentElement, n++) if (lookThisBuild.has(up)) return false
  if (!pointer) return true
  const p = el.parentElement
  const parentPointer = !!p && styleOf(p)?.cursor === "pointer"
  if (!parentPointer) return true
  // The parent shows a pointer too: a parent with no control is the unit (this is a piece of it); one that holds
  // controls isn't, and a short-worded piece of it is a control of its own.
  if (!p!.querySelector(CONTROL)) return false
  const words = ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  return words.length > 0 && weightedLength(words) <= 60
}

const transparent = (c: string | undefined) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c)

function inCardLink(el: Element, link: Element, style: CSSStyleDeclaration | null): boolean {
  if (link.tagName.toLowerCase() !== "a" || !style) return false
  const words = ((el as HTMLElement).innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim()
  if (!/\p{L}{2,}/u.test(words) || weightedLength(words) > 30) return false
  const card = ((link as HTMLElement).innerText ?? link.textContent ?? "").replace(/\s+/g, " ").trim()
  if (weightedLength(card) < 40) return false
  for (let up = el.parentElement, n = 0; up && up !== link && n < 8; up = up.parentElement, n++) if (lookThisBuild.has(up)) return false
  const border = ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat((style as any)[`border${s}Width`] ?? "0") >= 1 && (style as any)[`border${s}Style`] !== "none")
  const parentBg = el.parentElement ? styleOf(el.parentElement)?.backgroundColor : undefined
  const ownBg = !transparent(style.backgroundColor) && style.backgroundColor !== parentBg
  return border || ownBg
}

// Decision 31 (round 147, the director after a salon site's slots picker whose days are collapsed text headers — spans,
// not buttons — each over a hidden list of its times): such a header is a day control. A short text the day reader takes
// as a day, not a control nor inside one, whose next box holds time labels hidden (collapsed) or shown (expanded), or is
// an empty list; the outer box with the same words is the header. Its state says which.
const dayHeads = new WeakMap<Element, "expanded" | "collapsed">()
const TIME_LABEL = /^(?:[01]?\d|2[0-3])[:h.][0-5]\d(?!\d)/

function boxShown(el: Element): boolean {
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return false
  const st = styleOf(el)
  if (st && (st.display === "none" || st.visibility === "hidden")) return false
  return el.getBoundingClientRect().height >= 2
}

function dayHeader(el: Element): "expanded" | "collapsed" | null {
  // (Cheap tests first — every element of the page passes through here: a few children, a short text.)
  if (el.childElementCount > 3 || NOT_BY_LOOK.test(el.tagName)) return null
  const raw = el.textContent ?? ""
  if (raw.length > 80 || !/\d/.test(raw)) return null
  const t = squash(raw, 60)
  if (!t || t.length > 40 || !isDateLabel(t)) return null
  if (el.matches(CONTROL) || el.closest(CONTROL) || el.querySelector(CONTROL)) return null
  if (el.parentElement && squash(el.parentElement.textContent, 60) === t) return null
  if (!boxShown(el)) return null
  let next: Element | null = null
  for (let n: Element | null = el, k = 0; n && k < 3 && !next; n = n.parentElement, k++) next = n.nextElementSibling
  if (!next) return null
  // (Each time label in its own element: a list's text runs together — «11:0011:30» — so the leaves are read one by one.)
  const leaves = next.children.length ? Array.from(next.querySelectorAll("*")).filter((c) => !c.children.length).slice(0, 200) : [next]
  const times = leaves.filter((c) => TIME_LABEL.test(squash(c.textContent, 20))).length
  if (!squash(next.textContent) && !next.children.length) return "collapsed"
  if (!times) return null
  return boxShown(next) ? "expanded" : "collapsed"
}

// Round 150, from round 149's corpus (a salon marketplace's mobile picker: each time a plain <div> with its own fill, no role,
// no pointer, a framework's own click handler — the day's times read as none, while the hidden desktop copy held buttons):
// a short box whose words are one time, drawn as its own box (a fill or a border of its own, or a pointer), in a row of two
// or more such boxes, not a control nor inside or around one, is a slot control.
function slotBox(el: Element): boolean {
  if (el.childElementCount > 3 || NOT_BY_LOOK.test(el.tagName)) return false
  const raw = el.textContent ?? ""
  if (raw.length > 30 || !/\d[:h.]\d/.test(raw)) return false
  const t = squash(raw, 20)
  if (!t || !TIME_LABEL.test(t) || t.length > 12) return false
  if (el.parentElement && squash(el.parentElement.textContent, 20) === t) return false
  if (el.matches(CONTROL) || el.closest(CONTROL) || el.querySelector(CONTROL)) return false
  const p = el.parentElement
  if (!p || Array.from(p.children).filter((c) => c !== el && TIME_LABEL.test(squash(c.textContent, 20))).length < 1) return false
  if (!boxShown(el)) return false
  const r = el.getBoundingClientRect()
  if (r.width < 8 || r.height < 8) return false
  const st = styleOf(el)
  if (!st) return false
  const parentBg = styleOf(p)?.backgroundColor
  const ownBg = !transparent(st.backgroundColor) && st.backgroundColor !== parentBg
  const border = ["Top", "Right", "Bottom", "Left"].some((x) => parseFloat((st as any)[`border${x}Width`] ?? "0") >= 1 && (st as any)[`border${x}Style`] !== "none")
  return ownBg || border || st.cursor === "pointer"
}

function collect(doc: Document): Found[] {
  const out: Found[] = []
  const view = doc.defaultView
  const height = view?.innerHeight ?? 800
  const width = view?.innerWidth ?? 400
  for (const { root, frame, dx, dy } of roots(doc, "", 0, 0)) {
    const walk = (r: Document | ShadowRoot | Element) => {
      for (const el of Array.from(r.querySelectorAll("*"))) {
        if (isOwnHost(el)) continue
        if (el.matches(CONTROL) || promoted.has(el)) out.push({ el, frame, dx, dy })
        else if (dayHeader(el)) {
          dayHeads.set(el, dayHeader(el)!)
          out.push({ el, frame, dx, dy })
        } else if (pressableByLook(el, dy, height, width) || slotBox(el)) {
          byLook.add(el)
          lookThisBuild.add(el)
          out.push({ el, frame, dx, dy })
        }
        const shadow = (el as HTMLElement).shadowRoot
        if (shadow) walk(shadow)
      }
    }
    walk(root)
  }
  return out
}

// ------------------------------------------------------------ what an element is

function tag(el: Element): string {
  return el.tagName.toLowerCase()
}

export function roleOf(el: Element): Role | null {
  const role = (el.getAttribute("role") ?? "").trim().split(/\s+/)[0]
  switch (role) {
    case "button": return "button"
    case "link": return "link"
    case "checkbox": case "menuitemcheckbox": return "checkbox"
    case "radio": case "menuitemradio": return "radio"
    case "switch": return "switch"
    case "tab": return "tab"
    case "menuitem": return "menuitem"
    case "option": case "treeitem": return "option"
    // A calendar's day cell (a grid of days): a choice when it holds a short number and no button of its own.
    case "gridcell": return !el.querySelector("button, a, [role=button], [role=option]") && /^\s*\D{0,12}\d{1,2}\D{0,12}\s*$/.test(el.textContent ?? "") ? "option" : null
    case "combobox": return "combobox"
    case "listbox": return "listbox"
    case "slider": return "slider"
    case "spinbutton": case "textbox": case "searchbox": return (el as HTMLElement).isContentEditable ? "editor" : "textbox"
    case "presentation": case "none": break
  }
  switch (tag(el)) {
    case "a": return "link"
    case "button": return "button"
    case "summary": return "summary"
    case "select": return (el as HTMLSelectElement).multiple ? "listbox" : "select"
    case "textarea": return "textarea"
    case "input": {
      const type = ((el as HTMLInputElement).type || "text").toLowerCase()
      if (type === "hidden") return null
      if (type === "checkbox") return "checkbox"
      if (type === "radio") return "radio"
      if (type === "file") return "file"
      if (type === "range") return "slider"
      if (type === "button" || type === "submit" || type === "reset" || type === "image") return "button"
      return el.getAttribute("list") ? "combobox" : "textbox"
    }
  }
  if ((el as HTMLElement).isContentEditable) {
    // Only an editor's root: the elements inside it are its text.
    const parent = el.parentElement
    return parent && (parent as HTMLElement).isContentEditable ? null : "editor"
  }
  if (el.hasAttribute("onclick")) return "other"
  if (byLook.has(el) || promoted.has(el) || dayHeads.has(el)) return "button"
  return null
}

const squash = (s: string | null | undefined, max = LABEL_MAX) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max)

function textOf(el: Element): string {
  const html = el as HTMLElement
  // innerText follows what's shown (no hidden spans, CSS text-transform aside); textContent where there's no layout.
  const raw = typeof html.innerText === "string" && html.innerText ? html.innerText : el.textContent
  return squash(raw)
}

function byIds(el: Element, attr: string): string {
  const list = (el.getAttribute(attr) ?? "").split(/\s+/).filter(Boolean)
  if (!list.length) return ""
  const root = el.getRootNode() as Document | ShadowRoot
  return squash(list.map((id) => (root.getElementById?.(id) ?? el.ownerDocument.getElementById(id))?.textContent ?? "").join(" "))
}

function labelFor(el: Element): string {
  const id = el.id
  if (id) {
    const root = el.getRootNode() as Document | ShadowRoot
    try {
      const label = root.querySelector?.(`label[for="${CSS.escape(id)}"]`)
      if (label) return textOf(label)
    } catch {
      // an id CSS.escape can't make a selector of
    }
  }
  const wrap = el.closest("label")
  return wrap ? textOf(wrap) : ""
}

/** A field with no label of its own: the short text just before it in its container ("Name", "Дата"). */
function textBefore(el: Element): string {
  let n: Element | null = el
  for (let up = 0; n && up < 3; up++, n = n.parentElement) {
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) {
      const t = textOf(s)
      if (t) return t.length <= 60 ? t : ""
    }
  }
  return ""
}

/** The element's name as a person reads it (an approximation of its accessible name); a calendar's bare day number
 *  with its month and year (the director's real-site run on 10eed066: a grid of «26»s whose month was only in its header,
 *  so neither the device nor the model knew which month a day was in). */
export function nameOf(el: Element, role: Role): string {
  const own = ownName(el, role)
  return /^\s*(0?[1-9]|[12]\d|3[01])\s*$/.test(own) ? `${own.trim()} ${monthOfCell(el)}`.trim() : own
}

/** A control with no words (an icon): what its picture or the page's own code calls it («close», «calendar-next»). Shown
 *  to the model as a hint, in its own field: never its name, so no guard ever classes a press by it (2.8, round 139). */
export function hintOf(el: Element): string {
  const use = el.querySelector("use")
  const icon = squash(el.querySelector("svg title")?.textContent, 40) || (use ? squash((use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "").split("#")[1], 40) : "")
  const img = el.querySelector("img")
  const src = img ? squash((img.getAttribute("src") ?? "").split(/[?#]/)[0].split("/").pop()?.replace(/\.[a-z0-9]+$/i, ""), 40) : ""
  const named = squash(el.getAttribute("data-testid") ?? el.getAttribute("data-test") ?? el.getAttribute("data-qa") ?? el.getAttribute("name"), 40)
  const id = el.id && !/\d{3}|^[a-z0-9]{12,}$/i.test(el.id) ? squash(el.id, 40) : ""
  const cls = (el.getAttribute("class") ?? "").split(/\s+/).find((c) => /^[a-z][a-z-_]{3,30}$/i.test(c) && !/^(css|sc|jsx|style|flex|grid|btn|button|icon|link|item|wrapper|container|inner|outer|active|selected)$/i.test(c)) ?? ""
  // (A file name or an id that is a hash or a number says nothing: «0a63f0f6…_large» is no hint.)
  const telling = (h: string) => !!h && !/[0-9a-f]{8,}|\d{4,}/i.test(h) && /\p{L}{3,}/u.test(h)
  return ([icon, named, id, src, cls].find(telling) ?? "").replace(/[\[\]"]/g, "").slice(0, 40)
}

// A month's name with a four-digit year («November 2026», «noviembre de 2026», «2026年11月»).
const MONTH_YEAR = (t: string) => /(?<!\d)(19|20)\d{2}(?!\d)/.test(t) && monthIn(t) >= 0

/** The month and year of the calendar a day cell is in: the nearest enclosing part that names exactly one («» for none). */
function monthOfCell(el: Element): string {
  let at: Element | null = el.parentElement
  for (let depth = 0; at && depth < 8; depth++, at = at.parentElement) {
    const own = squash(at.getAttribute("aria-label"))
    if (own && own.length <= 40 && MONTH_YEAR(own)) return own
    const heads = Array.from(at.querySelectorAll("caption, h1, h2, h3, h4, h5, h6, [role=heading], [aria-live], legend, strong, [class*=month i], [class*=caption i], [class*=title i]"))
      .map((h) => squash(h.textContent))
      .filter((t, i, all) => t.length <= 40 && MONTH_YEAR(t) && all.indexOf(t) === i)
    if (heads.length === 1) return heads[0]
    if (heads.length > 1) return ""
  }
  return ""
}

/** What a control looks like on the page: an input styled away inside its <label> (a custom radio or checkbox) looks like its label. */
function lookOf(el: Element): Element {
  return tag(el) === "input" ? el.closest("label") ?? el : el
}

function ownName(el: Element, role: Role): string {
  const labelled = byIds(el, "aria-labelledby")
  if (labelled) return labelled
  const aria = squash(el.getAttribute("aria-label"))
  if (aria) return aria
  const field = role === "textbox" || role === "textarea" || role === "select" || role === "listbox" || role === "combobox" || role === "checkbox" || role === "radio" || role === "switch" || role === "file" || role === "slider"
  if (field && tag(el) !== "button") {
    const label = labelFor(el)
    if (label) return label
  }
  if (tag(el) === "input") {
    const input = el as HTMLInputElement
    const type = input.type.toLowerCase()
    if (type === "submit" || type === "button" || type === "reset") return squash(input.value) || squash(input.title) || (type === "submit" ? "Submit" : "")
    if (type === "image") return squash(input.alt) || squash(input.title)
    // (Round 150, from round 149's corpus: a hotel site's phone code list is radio inputs with role «option» whose country
    // names sit beside them inside a wrapping <label> — the list read as empty options. An input of any role takes its
    // label's words, as the browser names it.)
    if (!field) {
      const label = labelFor(el)
      if (label) return label
    }
  }
  if (!field || role === "checkbox" || role === "radio" || role === "switch") {
    const text = textOf(el)
    if (text) return text
    const img = el.querySelector("img[alt], svg title, [aria-label]")
    const inner = img ? squash(img.getAttribute("alt") ?? img.getAttribute("aria-label") ?? img.textContent) : ""
    if (inner) return inner
  }
  const rest = squash(el.getAttribute("placeholder")) || squash(el.getAttribute("title")) || squash(el.getAttribute("data-placeholder"))
  if (rest) return rest
  return field ? textBefore(el) : ""
}

function valueOf(el: Element, role: Role): string | undefined {
  if (role === "textbox" || role === "textarea" || role === "combobox") {
    if (tag(el) === "input" || tag(el) === "textarea") return squash((el as HTMLInputElement).value, VALUE_MAX) || undefined
    return squash(el.getAttribute("aria-valuetext") ?? el.textContent, VALUE_MAX) || undefined
  }
  if (role === "editor") return squash(el.textContent, VALUE_MAX) || undefined
  if (role === "select") {
    const s = el as HTMLSelectElement
    return squash(s.selectedOptions?.[0]?.textContent ?? s.options?.[s.selectedIndex]?.textContent, VALUE_MAX) || undefined
  }
  if (role === "slider") return squash(el.getAttribute("aria-valuetext") ?? el.getAttribute("aria-valuenow") ?? (el as HTMLInputElement).value, 40) || undefined
  return undefined
}

function stateOf(el: Element, role: Role): string[] {
  const s: string[] = []
  const a = (name: string) => el.getAttribute(name)
  const input = el as HTMLInputElement
  if (role === "checkbox" || role === "radio" || role === "switch") {
    const checked = tag(el) === "input" ? input.checked : a("aria-checked") === "true"
    s.push(checked ? "checked" : "unchecked")
  }
  if (a("aria-selected") === "true") s.push("selected")
  // (A control that opens a popup — a date picker's button showing today's date — says so: it isn't the choice itself.)
  const popup = a("aria-haspopup")
  if (popup && popup !== "false") s.push("popup")
  if (a("aria-expanded") === "true") s.push("expanded")
  if (a("aria-expanded") === "false") s.push("collapsed")
  if (tag(el) === "summary") s.push((el.parentElement as HTMLDetailsElement | null)?.open ? "expanded" : "collapsed")
  // (Decision 31: a day's text header — its times shown or not.)
  const head = dayHeads.get(el)
  if (head && !s.includes("expanded") && !s.includes("collapsed")) s.push(head)
  if ((el as HTMLButtonElement).disabled || a("aria-disabled") === "true" || el.closest("fieldset[disabled]")) s.push("disabled")
  if (input.required || a("aria-required") === "true") s.push("required")
  if (a("aria-invalid") === "true") s.push("invalid")
  if (input.readOnly || a("aria-readonly") === "true") s.push("readonly")
  if (a("aria-pressed") === "true") s.push("pressed")
  if (a("aria-current") && a("aria-current") !== "false") s.push("current")
  return s
}

// The states a page gives a chosen control (aria-selected, aria-checked, aria-pressed, aria-current).
const CHOSEN_STATES = new Set(["selected", "checked", "pressed", "current"])

// Decision 43 (d): class names that say a day is sold out or unavailable — not merely disabled or outside the range.
// (Never a bare «full»: a layout class says it too — «w-full», «h-full», «max-w-full», «a3fac-w-full» — round 153's real run,
// where every day and button on two sites read as sold out by its width class.)
// (Nor «is-full» that goes on as a layout word — «is-full-bleed», «is-full-width».)
const LAYOUT_FULL = "(?![-_]?(bleed|width|height|screen|page|size|w|h)([-_\\s]|$))"
const SOLD_CLASS = new RegExp(`(^|[-_\\s])(unavailable|not-?available|sold-?out|soldout|booked|booked-?out|fully-?booked|is-?full${LAYOUT_FULL}|agotado|ausgebucht)([-_\\s]|$)`, "i")
/** Decision 43 (d): the control's class (or its tile's) says sold out, or its text is struck through. */
function soldByLook(el: Element, classOnly = false): boolean {
  let e: Element | null = el
  for (let i = 0; e && i < 2; i++, e = e.parentElement) {
    const cls = typeof (e as HTMLElement).className === "string" ? (e as HTMLElement).className : e.getAttribute("class") ?? ""
    if (SOLD_CLASS.test(cls)) return true
  }
  if (classOnly) return false
  const style = styleOf(el)
  if (style && struck(style)) return true
  for (const child of Array.from(el.children).slice(0, 3)) {
    const cs = styleOf(child)
    if (cs && struck(cs) && (child.textContent ?? "").trim()) return true
  }
  return false
}

// Class names sites give a day or a slot that can't be chosen.
// (Round 153: the same layout trap — «list-outside» is a list's bullet position, «is-full-bleed» a width — never a state.)
const UNAVAILABLE_CLASS = new RegExp(`(^|[-_\\s])(disabled|unavailable|not-?available|inactive|blocked|sold-?out|booked|is-?full${LAYOUT_FULL}|(?<!list-)outside)([-_\\s]|$)`, "i")

const struck = (style: CSSStyleDeclaration) => /line-through/.test(`${style.textDecorationLine ?? ""} ${style.textDecoration ?? ""}`)

/** Whether the page shows this control as not choosable: its class, faded (opacity), not taking presses, a not-allowed
 *  cursor, or its text struck through. */
function unavailableByLook(el: Element, classOnly = false): boolean {
  let opacity = 1
  let e: Element | null = el
  for (let i = 0; e && i < 3; i++, e = e.parentElement) {
    const cls = typeof (e as HTMLElement).className === "string" ? (e as HTMLElement).className : e.getAttribute("class") ?? ""
    if (i < 2 && UNAVAILABLE_CLASS.test(cls)) return true
    if (classOnly) continue
    const style = styleOf(e)
    if (!style) continue
    opacity *= Number(style.opacity || "1")
    if (i === 0 && (style.pointerEvents === "none" || style.cursor === "not-allowed")) return true
    if (i === 0 && struck(style)) return true
  }
  if (classOnly) return false
  // A day number struck through inside its tile (a calendar crossing out full days).
  for (const child of Array.from(el.children).slice(0, 3)) {
    const style = styleOf(child)
    if (style && struck(style) && (child.textContent ?? "").trim()) return true
  }
  return opacity < 0.6
}

// A day or a time that says it's not choosable, in its name or its title, in any of the 15 languages (the lexicon's
// UNAVAILABLE_WORDS): read on day and time controls only (a short number, a date, a time).
const unavailableWord = wordTest(UNAVAILABLE_WORDS)
function unavailableBySaying(el: Element, label: string): boolean {
  if (!(isDateLabel(label) || looksLikeSlot(label) || /^\s*\d{1,2}\b/.test(label))) return false
  return unavailableWord(`${label} ${el.getAttribute("title") ?? ""} ${el.getAttribute("aria-description") ?? ""}`)
}

// A rating («4.8», «9,1», «★») and a count of reviews («(851)», «1 178 reviews», «отзывов»…) in a card's text.
const CARD_RATING = /(?<![\d.,])\d[.,]\d(?![\d.,])|★|⭐/
const CARD_REVIEWS = /\(\s*\d[\d,. \u00a0]{0,8}\)|\d\s*(reviews?|ratings?|отзыв|оцен|avis|bewertung|reseñ|valoraci|recension|avalia|yorum|değerlendirme|件|レビュー|리뷰|후기|评论|評論|評價|تقييم|مراجع|đánh giá)/i

/** A box's text with its pieces apart («Italian 9.1 (320)», not «Italian9.1(320)» as textContent joins them), cut at max. */
function wordsOf(box: Element, max: number): string {
  const doc = box.ownerDocument
  const walker = doc.createTreeWalker(box, 4 /* NodeFilter.SHOW_TEXT */)
  const parts: string[] = []
  let size = 0
  for (let n = walker.nextNode(); n && size <= max; n = walker.nextNode()) {
    const t = (n.nodeValue ?? "").replace(/\s+/g, " ").trim()
    if (!t) continue
    parts.push(t)
    size += t.length + 1
  }
  return parts.join(" ")
}

/** The card a link heads, when the link carries only a name: the nearest box around it (up to five levels) that holds a
 *  rating and a count of reviews and no more than one place's links; else the widest box with one place's links and more
 *  words than the name (a card without a rating). Its text, or "". */
function cardOf(el: Element, label: string): string {
  if (label.length > 80 || (CARD_RATING.test(label) && CARD_REVIEWS.test(label))) return ""
  // A whole card that is one link named by its aria-label («Trattoria Uno»): its own text is the card.
  const own = wordsOf(el, 600)
  if (own.length <= 400 && own !== label && CARD_RATING.test(own) && CARD_REVIEWS.test(own)) return own.slice(0, 240)
  let box: Element | null = el.parentElement
  // A card without a rating (a clinic's directory: the doctor, the address, the next free times, 126): the widest box
  // around the link that still holds one place's links and a card's worth of text (a script-drawn card nests deep).
  let plain = ""
  for (let i = 0; box && i < 10; i++, box = box.parentElement) {
    const hrefs = new Set(Array.from(box.querySelectorAll("a[href]")).map((a) => (a.getAttribute("href") ?? "").split(/[?#]/)[0]).filter((h) => h && h !== "/"))
    if (hrefs.size > 3) break
    const text = wordsOf(box, 600)
    if (text.length > 400) break
    if (i < 5 && CARD_RATING.test(text) && CARD_REVIEWS.test(text)) return text.slice(0, 240)
    if (text.length >= label.length + 15) plain = text
  }
  return plain.slice(0, 240)
}

const rgb = (c: string): [number, number, number, number] | null => {
  const m = /rgba?\(([^)]+)\)/.exec(c)
  if (!m) return null
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
}
const lum = ([r, g, b]: [number, number, number, number]) => {
  const f = (v: number) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

type RGBA = [number, number, number, number]
/** A fill from a style: its background colour when mostly opaque, else the first colour of a gradient image. */
function fillOf(style: CSSStyleDeclaration | null): RGBA | null {
  if (!style) return null
  const c = rgb(style.backgroundColor ?? "")
  if (c && c[3] > 0.5) return c
  const img = style.backgroundImage ?? ""
  if (/gradient/.test(img)) {
    const g = rgb(/rgba?\([^)]+\)/.exec(img)?.[0] ?? "")
    if (g && g[3] > 0.5) return g
  }
  return null
}

/** Decision 33 (b): a control's own fill — its background (a colour or a gradient), a ::before or ::after layer drawn
 *  under it, or the one child box that covers it; null when it has none of its own. */
function ownFill(el: Element): RGBA | null {
  const own = fillOf(styleOf(el))
  if (own) return own
  const view = el.ownerDocument.defaultView
  for (const which of ["::before", "::after"]) {
    const s = view?.getComputedStyle ? view.getComputedStyle(el, which) : null
    if (s && s.content && s.content !== "none" && s.content !== "normal") {
      const f = fillOf(s)
      if (f) return f
    }
  }
  const kids = Array.from(el.children)
  if (kids.length === 1) {
    const a = el.getBoundingClientRect()
    const b = kids[0].getBoundingClientRect()
    if (a.width > 0 && b.width >= a.width * 0.8 && b.height >= a.height * 0.8) {
      const f = fillOf(styleOf(kids[0]))
      if (f) return f
    }
  }
  // (The box drawn around it: a parent whose only shown child is this control — round 148's probe, a strip's chip is an
  // «li» with the fill, the pressable «a» inside it, and a hidden «today» line beside.)
  const p = el.parentElement
  if (p && p !== el.ownerDocument.body) {
    const shown = Array.from(p.children).filter((c) => { const st = styleOf(c); return !(st && (st.display === "none" || st.visibility === "hidden")) })
    if (shown.length === 1 && shown[0] === el) return fillOf(styleOf(p))
  }
  return null
}

/** The background a control's text sits on: its own fill, else the nearest ancestor's (white when none). `layers`
 *  false reads only its background, not its ::before/::after or child box (cheaper, for dark text on many controls). */
function backOf(el: Element, layers = true): RGBA {
  const own = layers ? ownFill(el) : fillOf(styleOf(el))
  if (own) return own
  for (let e: Element | null = el.parentElement; e; e = e.parentElement) {
    const c = fillOf(styleOf(e))
    if (c) return c
  }
  return [255, 255, 255, 1]
}

/** The element that holds a control's visible words: of its first few text nodes not in a hidden box, the one in the
 *  largest type (round 148, a salon's day strip: the chip's own colour was the page's dark text, never shown; its day
 *  number, weekday and month were white spans on the chip's fill). The control itself when it holds its text directly. */
function textHolder(el: Element): Element {
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */)
  let best: Element | null = null
  let size = -1
  for (let t = walker.nextNode(), n = 0; t && n < 6; t = walker.nextNode()) {
    const h = t.parentElement
    if (!h || !(t.textContent ?? "").trim()) continue
    n++
    let shown = true
    for (let e: Element | null = h; e && e !== el.parentElement; e = e.parentElement) {
      const st = styleOf(e)
      if (st && (st.display === "none" || st.visibility === "hidden")) { shown = false; break }
    }
    if (!shown) continue
    const px = parseFloat(styleOf(h)?.fontSize ?? "") || 0
    if (px > size) { best = h; size = px }
  }
  return best ?? el
}

/** The contrast of a control's visible text against its own effective background (0 when it can't be told). */
function textContrast(el: Element): number {
  const holder = textHolder(el)
  const style = styleOf(holder)
  const fg = style ? rgb(style.color) : null
  if (!fg) return 0
  // (Light text is the case a fill drawn by a layer or a child box matters for: read those only then.)
  const bg = backOf(holder, lum(fg) > 0.4)
  // A see-through text colour is its blend with the background.
  const mix: [number, number, number, number] = [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3]), 1]
  const a = lum(mix)
  const b = lum(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

// Hidden or not, per element, while one map is built (an ancestor's answer serves every control under it).
let hiddenMemo: Map<Element, boolean> | null = null

function hiddenByStyle(el: Element, attributesOnly = false): boolean {
  const memo = attributesOnly ? null : hiddenMemo
  const seen = memo?.get(el)
  if (seen !== undefined) return seen
  const doc = el.ownerDocument
  // aria-hidden on the body or the root is a modal library's mistake (react-modal on tiki.vn): the screen shows it all.
  const top = el === doc.body || el === doc.documentElement
  let hidden = (!top && el.getAttribute("aria-hidden") === "true") || el.hasAttribute("inert") || !!(el as HTMLElement).hidden
  if (!hidden && !attributesOnly) {
    const style = styleOf(el)
    hidden = !!style && (style.display === "none" || style.visibility === "hidden" || style.contentVisibility === "hidden")
  }
  if (!hidden && el !== doc.body) {
    const up = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null)
    if (up) hidden = hiddenByStyle(up, attributesOnly)
  }
  memo?.set(el, hidden)
  return hidden
}

interface Box {
  top: number
  bottom: number
  width: number
  height: number
  // Left and right in the top window: a strip scrolled sideways keeps its far items out of the screen.
  left: number
  right: number
}

/** Where the element shows, in the top window: its own box, or its label's for an input a site draws over. */
function boxOf(f: Found, role: Role): Box | null {
  const r = f.el.getBoundingClientRect()
  let box: Box = { top: r.top + f.dy, bottom: r.bottom + f.dy, width: r.width, height: r.height, left: r.left + f.dx, right: r.right + f.dx }
  const tiny = r.width < 2 || r.height < 2
  const noLayout = r.width === 0 && r.height === 0 && r.top === 0 && r.left === 0
  if (tiny && (role === "checkbox" || role === "radio" || role === "switch")) {
    const label = f.el.closest("label") ?? (f.el.id ? f.el.ownerDocument.querySelector(`label[for="${CSS.escape(f.el.id)}"]`) : null)
    if (label) {
      const l = label.getBoundingClientRect()
      if (l.width >= 2 && l.height >= 2) box = { top: l.top + f.dy, bottom: l.bottom + f.dy, width: l.width, height: l.height, left: l.left + f.dx, right: l.right + f.dx }
      else if (!noLayout) return null
    } else if (!noLayout) return null
  } else if (tiny && !noLayout) return null
  return box
}

function inDialog(el: Element): boolean {
  for (let e: Element | null = el, n = 0; e && n < 40; n++) {
    if (e.closest(OVERLAY)) return true
    e = (e.getRootNode() as ShadowRoot).host ?? null
  }
  return false
}

/** The fixed or sticky box an element is in, when it's not the page's own header (a banner, a bar at the bottom). */
/** `closest` across shadow roots: the element's own tree first, then each shadow host's. */
function closestComposed(el: Element, sel: string): Element | null {
  for (let e: Element | null = el, n = 0; e && n < 40; n++) {
    const c = e.closest(sel)
    if (c) return c
    e = (e.getRootNode() as ShadowRoot).host ?? null
  }
  return null
}

/** An overlay's words, its shadow roots' text included (a consent manager draws its panel in one) and its own name —
 *  the text of styles and scripts left out. */
function deepText(o: Element, max = 4000): string {
  let t = `${o.getAttribute("aria-label") ?? ""} ${o.getAttribute("title") ?? ""} ${o.textContent ?? ""}`
  const walk = (root: Element | ShadowRoot, depth: number) => {
    if (depth > 6) return
    for (const e of Array.from(root.querySelectorAll("*"))) {
      const sr = (e as HTMLElement).shadowRoot
      if (!sr || t.length >= max) continue
      let st = sr.textContent ?? ""
      for (const x of Array.from(sr.querySelectorAll("style, script"))) st = st.replace(x.textContent ?? "", " ")
      t += ` ${st}`
      walk(sr, depth + 1)
    }
  }
  walk(o, 0)
  return t.replace(/\s+/g, " ").slice(0, max)
}

function fixedBanner(el: Element): Element | null {
  const view = el.ownerDocument.defaultView
  if (!view) return null
  for (let e: Element | null = el; e && e !== el.ownerDocument.body; e = e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null)) {
    const position = styleOf(e)?.position
    if (position === "fixed" || position === "sticky") {
      const r = e.getBoundingClientRect()
      // A header at the very top is the site's own bar; anything else fixed is drawn over the page.
      return r.top <= 1 && r.height < 160 ? null : e
    }
  }
  return null
}

function hrefOf(el: Element, pageHost: string): string | undefined {
  const raw = el.getAttribute("href")
  if (!raw || /^\s*javascript:/i.test(raw)) return undefined
  let url: URL
  try {
    url = new URL(raw, el.ownerDocument.baseURI)
  } catch {
    return undefined
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined
  const host = url.hostname.toLowerCase().replace(/^www\./, "")
  const path = `${url.pathname}${url.search}`.slice(0, 120)
  return sameSite(host, pageHost) ? path : `${host}${path}`.slice(0, 140)
}

/** An option as the model reads it: marked when the page shows it can't be chosen (a dropdown of times with full ones). */
function optionText(o: Element): string {
  const text = squash(o.textContent, 60)
  if (!text) return ""
  const off = (o as HTMLOptionElement).disabled || o.hasAttribute("disabled") || o.getAttribute("aria-disabled") === "true" || unavailableBySaying(o, text)
  return off ? `${text} [unavailable]` : text
}

function optionsOf(el: Element, role: Role): string[] | undefined {
  if (role === "select" || (role === "listbox" && tag(el) === "select")) {
    return Array.from((el as HTMLSelectElement).options).slice(0, 30).map(optionText).filter(Boolean)
  }
  if (role === "listbox") {
    const list = Array.from(el.querySelectorAll("[role=option]")).slice(0, 30).map(optionText).filter(Boolean)
    return list.length ? list : undefined
  }
  return undefined
}

// ------------------------------------------------------------ the page's words

const MESSAGES_MAX = 8
const MESSAGE = "[role=alert], [role=status], [aria-live=assertive], [aria-live=polite], .error, .errors, .invalid-feedback, .field-error, .form-error"

function pageText(doc: Document, overlays: Element[]): string {
  const view = doc.defaultView
  const height = view?.innerHeight ?? 800
  const parts: string[] = []
  let size = 0
  const add = (s: string) => {
    const t = squash(s, 600)
    if (!t || size > TEXT_MAX || parts.includes(t)) return
    parts.push(t)
    size += t.length + 1
  }
  for (const o of overlays) add(`[over the page] ${textOf(o).slice(0, 500)}`)
  // A page's messages, not its controls (a salon booking site marks a year of date buttons aria-live: they filled the text before
  // the time slots, TestFlight 118). A few, on the screen's width.
  const width = view?.innerWidth ?? 400
  let messages = 0
  for (const m of Array.from(doc.querySelectorAll(MESSAGE))) {
    if (messages >= MESSAGES_MAX) break
    if (m.matches(CONTROL) || hiddenByStyle(m)) continue
    const r = m.getBoundingClientRect()
    if (r.width > 0 && (r.right < 0 || r.left > width)) continue
    const before = parts.length
    add(`[message] ${textOf(m)}`)
    if (parts.length > before) messages++
  }
  for (const h of Array.from(doc.querySelectorAll("h1, h2, h3"))) {
    const r = h.getBoundingClientRect()
    if (r.bottom > -height && r.top < height * 2 && !hiddenByStyle(h)) add(`# ${textOf(h)}`)
  }
  for (const p of Array.from(doc.querySelectorAll("p, li, td, th, dt, dd, label, legend, figcaption, [class*=price], [class*=Price]"))) {
    if (size > TEXT_MAX) break
    const r = p.getBoundingClientRect()
    if (r.bottom < 0 || r.top > height) continue
    if (p.closest("a, button")) continue
    add(textOf(p))
  }
  return parts.join("\n").slice(0, TEXT_MAX)
}

// ------------------------------------------------------------ the map

const pagePath = (url: string) => {
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname}`
  } catch {
    return url
  }
}

export interface MapOptions {
  part?: number
  size?: number
  // Every amount on the whole page (the plan's price check): read only when asked — it reads the whole page's text,
  // which makes the browser lay the page out (2.7.1, the owner on 117: the phone got hot while Do ran).
  money?: boolean
  // The outline's parts the model opened (read_page): they stay open while the page is the same (round 139).
  open?: number[]
  // The page those parts were opened on (origin and path): on another page none is open.
  openUrl?: string
  // The request's words: a site menu's link with one of them stays in the outline.
  words?: string[]
}

/** The page's map now (one part of it: PART_SIZE controls, those over the page and on the screen first). */
export function buildMap(doc: Document = document, opts: MapOptions = {}): PageMap {
  const endStyles = beginStyles()
  hiddenMemo = new Map()
  lookThisBuild = new Set()
  try {
    return buildMapNow(doc, opts)
  } finally {
    hiddenMemo = null
    lastStyleReads = endStyles()
  }
}

/** How many computed styles the last map read (the cost measurement). */
export let lastStyleReads = 0

function buildMapNow(doc: Document, opts: MapOptions): PageMap {
  const view = doc.defaultView
  const height = view?.innerHeight ?? 800
  const pageHost = hostOf(doc.location?.href ?? "")
  const found = collect(doc)
  const forms = new Map<Element, PageForm>()
  const formOf = (el: Element): number | undefined => {
    const form = (el as HTMLInputElement).form ?? el.closest("form")
    if (!form) return undefined
    let f = forms.get(form)
    if (!f) {
      f = { n: forms.size }
      const action = form.getAttribute("action")
      if (action) {
        try {
          const host = new URL(action, doc.baseURI).hostname.toLowerCase().replace(/^www\./, "")
          if (host && !sameSite(host, pageHost)) f.otherSite = host
        } catch {
          // a relative action that isn't a URL: this site
        }
      }
      forms.set(form, f)
    }
    return f.n
  }

  const width = view?.innerWidth ?? 400
  const items: Array<MapItem & { order: number; side?: boolean }> = []
  const elements = new Map<MapItem, Element>()
  const looks: Array<{ item: MapItem; el: Element; group: Element | null; contrast: number }> = []
  const saidUnavailable = new Set<MapItem>()
  const overlays = new Set<Element>()
  const bannerOf = new Map<MapItem, Element>()
  const seen = new Set<Element>()
  found.forEach((f, order) => {
    const { el } = f
    if (seen.has(el)) return
    const role = roleOf(el)
    if (!role) return
    // Inside a control that's a leaf (a link's span with onclick, a button's icon): the outer one stands for it.
    const outer = el.parentElement?.closest(CONTROL)
    if (outer && role === "other") return
    if (outer && outer !== el) {
      const outerRole = roleOf(outer)
      // (A button inside a link is a control of its own — a card that is one link with its «Записаться» inside, the
      // director's eyes15 run; twins of one choice are taken once below.)
      const inLink = outerRole === "link" && (role === "button" || role === "select" || role === "combobox")
      if (outerRole && LEAF_ROLES.has(outerRole) && outerRole !== "editor" && role !== "textbox" && role !== "checkbox" && role !== "radio" && !inLink) return
    }
    if ((el as HTMLElement).isContentEditable && el.parentElement && (el.parentElement as HTMLElement).isContentEditable) return
    // Hidden or not: the browser's own answer where it has one (round 141: visibility hidden, opacity 0 or skipped content
    // anywhere above it — a folded menu's links, planted text — near the screen or far from it); where it hasn't, the
    // styles, read once per build. Its attributes (aria-hidden, inert, hidden) always.
    const at = el.getBoundingClientRect()
    const far = at.width > 0 && at.height > 0 && (at.top + f.dy > height * 2 || at.bottom + f.dy < -height)
    const native = hiddenNatively(el, !(role === "checkbox" || role === "radio" || role === "switch"))
    if (native === true) return
    if (hiddenByStyle(el, native === false)) return
    const box = boxOf(f, role)
    if (!box) return
    seen.add(el)

    const input = el as HTMLInputElement
    const label = nameOf(el, role)
    const type = tag(el) === "input" ? (input.type || "text").toLowerCase() : tag(el) === "button" ? ((el as HTMLButtonElement).type || "submit").toLowerCase() : undefined
    const field = role === "textbox" || role === "textarea" || role === "editor" || role === "combobox" || role === "select"
    const lock: Lock | null = field || role === "listbox"
      ? fieldLock({ tag: tag(el), type, autocomplete: el.getAttribute("autocomplete") ?? "", name: el.getAttribute("name") ?? "", id: el.id, label }) ?? (fromData.has(el) ? "personal" : null)
      : null
    const item: MapItem & { order: number; side?: boolean } = { id: idOf(el, f.frame), role, label, order }
    if (!label && (role === "button" || role === "link" || role === "other" || role === "tab" || role === "menuitem")) {
      const hint = hintOf(el)
      if (hint) item.hint = hint
    }
    elements.set(item, el)
    if (type && type !== "text" && type !== "submit" && role !== "checkbox" && role !== "radio") item.type = type
    else if (type === "submit" && tag(el) !== "button") item.type = "submit"
    else if (tag(el) === "button" && type === "submit" && (input.form || el.closest("form"))) item.type = "submit"
    else if (tag(el) === "button" && type !== "submit") item.type = type
    const auto = el.getAttribute("autocomplete")
    if (auto && field && auto !== "off" && auto !== "on") item.auto = auto.slice(0, 40)
    if (lock) item.lock = lock
    const value = valueOf(el, role)
    if (lock) {
      if (field) item.state = [value ? "filled" : "empty"]
    } else if (value) item.value = value
    const state = stateOf(el, role)
    if (state.length) item.state = [...(item.state ?? []), ...state]
    // (Round 152's real run, a hostel site's consent manager: its «Enviar preferencias» sits in an open shadow root inside
    // the light-DOM dialog — closest() stops at the shadow boundary, so the button was its own «layer», with no cookie
    // words, and was carded as the booking's press. The overlay is found across shadow hosts.)
    const banner = inDialog(el) ? closestComposed(el, OVERLAY) ?? el : far ? null : fixedBanner(el)
    if (banner) {
      item.where = "dialog"
      overlays.add(banner)
      bannerOf.set(item, banner)
    } else if (box.top > height) item.where = "below"
    else if (box.bottom < 0) item.where = "above"
    else if (box.width > 0 && (box.right < 0 || box.left > width)) item.side = true
    const form = formOf(el)
    if (form !== undefined) item.form = form
    if (role === "link") {
      const href = hrefOf(el, pageHost)
      if (href) item.href = href
      if (href && !item.lock && item.label.trim().length >= 2) {
        const card = cardOf(el, item.label)
        if (card) item.card = card
      }
    }
    const options = optionsOf(el, role)
    if (options?.length) item.options = options
    // A date or a time that can't be chosen, as the page shows it (124, the owner: «по яркости даты видно доступна ли
    // она»): its class, its fading, or later its text against its siblings'.
    const choice = !item.lock && (role === "button" || role === "option" || role === "radio" || role === "link")
    // (Far from the screen, by its class only: no style is read there — round 140.)
    // (Decision 33 (b): «unavailable» by look is never given to a control the page marks chosen; its words still count.)
    const ariaChosen = !!item.state?.some((x) => CHOSEN_STATES.has(x))
    // (Decision 43 (d): the page's own sign that a day or slot is sold out or unavailable — its words, a sold-out class, its
    // text struck through — kept apart as «soldout»: a day merely disabled (a range picker's «before» days) isn't one.)
    if (choice && /\d/.test(item.label) && (unavailableBySaying(el, item.label) || soldByLook(lookOf(el), far))) item.state = [...(item.state ?? []), "soldout"]
    if (choice && !item.state?.includes("disabled") && unavailableBySaying(el, item.label)) {
      item.state = [...(item.state ?? []), "unavailable"]
      saidUnavailable.add(item)
    } else if (choice && !item.state?.includes("disabled") && !ariaChosen && unavailableByLook(lookOf(el), far)) item.state = [...(item.state ?? []), "unavailable"]
    // (Only dates and times — a short label with a number — are compared with their siblings: a nav bar's styling isn't.)
    if (!far && !item.lock && (role === "button" || role === "option" || role === "radio" || role === "link") && /\d/.test(item.label) && item.label.length <= 30) looks.push({ item, el, group: lookOf(el).parentElement?.parentElement ?? lookOf(el).parentElement, contrast: textContrast(lookOf(el)) })
    items.push(item)
  })
  // Greyed among its own: a control whose text is much fainter than its siblings' (a date strip where the days that
  // can't be booked are light grey), when the strip has four or more and some are clearly darker.
  const byGroup = new Map<Element | null, typeof looks>()
  for (const l of looks) byGroup.set(l.group, [...(byGroup.get(l.group) ?? []), l])
  for (const group of byGroup.values()) {
    const known = group.filter((l) => l.contrast > 0)
    if (known.length < 4) continue
    const best = Math.max(...known.map((l) => l.contrast))
    if (best < 3) continue
    for (const l of known) {
      // (Decision 33: text clear on its own background — 4.5 to 1 or more — is never «faint», however much darker the rest.)
      if (l.contrast < best * 0.55 && l.contrast < 4.5 && !l.item.state?.some((x) => x === "unavailable" || x === "disabled" || x === "selected" || x === "pressed" || x === "current")) l.item.state = [...(l.item.state ?? []), "unavailable"]
    }
  }
  // Decision 33 (a): the page's chosen day or time by look — in a group of four or more where no control carries an aria
  // chosen state, the only one with a fill of its own that differs from what the rest share, its text clear on that fill,
  // is «pressed»; never «unavailable» by look (b). Two or more such fills (today and the chosen one): no state by look.
  for (const group of byGroup.values()) {
    if (group.length < 4 || group.some((l) => l.item.state?.some((x) => CHOSEN_STATES.has(x)))) continue
    const backs = group.map((l) => ({ l, own: ownFill(l.el), back: backOf(l.el) }))
    const near = (a: RGBA, b: RGBA) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 48
    const shared = backs.map((x) => backs.filter((y) => near(x.back, y.back)).length).reduce((m, n) => Math.max(m, n), 0)
    const common = backs.find((x) => backs.filter((y) => near(x.back, y.back)).length === shared)!.back
    const distinct = backs.filter((x) => x.own && !near(x.own, common))
    if (shared < 3 || distinct.length !== 1) continue
    const one = distinct[0]
    if (one.l.item.state?.includes("disabled") || saidUnavailable.has(one.l.item) || textContrast(one.l.el) < 3) continue
    one.l.item.state = [...(one.l.item.state ?? []).filter((x) => x !== "unavailable"), "pressed"]
  }

  // Twins: two controls for one choice, one inside the other with the same words (or one with none) — a day's option
  // and its checkbox, a link and the button drawn in it. Taken once: the one a tap at the outer one's centre lands on
  // (round 139, the director's log of a big stays site: two presses on a day's option changed nothing before its checkbox did).
  const twins = new Set<MapItem>()
  const byEl = new Map<Element, MapItem>()
  for (const it of items) byEl.set(elements.get(it)!, it)
  const plain = (t: string) => t.replace(/\s+/g, " ").trim().toLocaleLowerCase()
  for (const it of items) {
    const el = elements.get(it)!
    if (FIELD_ROLES.has(it.role) && it.role !== "checkbox" && it.role !== "radio") continue
    for (let up = el.parentElement, depth = 0; up && depth < 4; up = up.parentElement, depth++) {
      const outer = byEl.get(up)
      if (!outer || twins.has(outer) || (FIELD_ROLES.has(outer.role) && outer.role !== "checkbox" && outer.role !== "radio")) continue
      if (!(plain(it.label) === plain(outer.label) || !it.label || !outer.label)) break
      const r = up.getBoundingClientRect()
      const hit = typeof up.ownerDocument.elementFromPoint === "function" && r.width > 0 ? up.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
      const keepOuter = !!hit && up.contains(hit) && !el.contains(hit)
      const drop = keepOuter ? it : outer
      const keep = keepOuter ? outer : it
      twins.add(drop)
      if (!keep.label && drop.label) keep.label = drop.label
      if (drop.state?.length) keep.state = [...new Set([...(keep.state ?? []), ...drop.state])]
      break
    }
  }
  if (twins.size) for (let k = items.length - 1; k >= 0; k--) if (twins.has(items[k])) items.splice(k, 1)

  // The forms: what they hold (a password or a card makes a form secret; a field to fill makes it fillable).
  const byForm = new Map<number, PageForm>()
  for (const f of forms.values()) byForm.set(f.n, f)
  for (const it of items) {
    if (it.form === undefined) continue
    const f = byForm.get(it.form)!
    if (it.lock === "secret") f.secret = true
    const search = it.type === "search" || /search|поиск|suche|recherche|buscar|cerca|pesquisa|ara|検索|검색|搜索|搜尋|tìm/i.test(it.label)
    if ((it.role === "textbox" || it.role === "textarea" || it.role === "editor" || it.role === "select") && !search) f.fillable = true
  }
  // Forms with a password field the map doesn't show (hidden behind a step) count too.
  for (const [form, f] of forms) {
    if (form.querySelector("input[type=password], [autocomplete~=cc-number], [autocomplete~=one-time-code]")) f.secret = true
    // (Decision 39 amended: a secret that is a password and nothing else — no card field, no code, none the map locks
    // for another reason.)
    if (f.secret) {
      const other = form.querySelector("[autocomplete~=cc-number], [autocomplete~=cc-csc], [autocomplete~=cc-exp], [autocomplete~=one-time-code]")
      const lockedOther = items.some((i) => i.form === f.n && i.lock === "secret" && i.type !== "password")
      if (!other && !lockedOther) f.passwordOnly = true
    }
  }

  // Decision 49 (round 150's held-out fallback, a bus site: «Звідки» and «Куди» named city_from and city_to were locked as the
  // person's address, so the search form's submit was carded): a form holding place fields beside a date or a passenger
  // count and no name, e-mail or phone is a search form — its place fields are typed freely from the request's words.
  for (const f of byForm.values()) {
    const inForm = items.filter((i) => i.form === f.n)
    const nameOf2 = (i: MapItem) => { const el = elements.get(i); return `${el?.getAttribute("name") ?? ""} ${el?.id ?? ""}` }
    const contact = inForm.some((i) => i.type === "email" || i.type === "tel" || /(^|\s)(name|given-name|family-name|email|tel|tel-national)(\s|$)/.test(i.auto ?? "") || CONTACT_FIELD.test(`${i.label} ${nameOf2(i)}`))
    if (contact) continue
    const dated = inForm.some((i) => i.type === "date" || isDateLabel(i.label) || /\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}/.test(elements.get(i) instanceof Object ? ((elements.get(i) as HTMLInputElement).value ?? "") : "") || DATE_FIELD.test(`${i.label} ${nameOf2(i)}`))
    const counted = inForm.some((i) => PASSENGERS.test(`${i.label} ${nameOf2(i)} ${elements.get(i)?.getAttribute("data-single") ?? ""}`))
    const places = inForm.filter((i) => i.lock === "personal" && PLACE_FIELD.test(`${i.label} ${nameOf2(i)} ${i.auto ?? ""}`))
    if (!places.length || !(dated || counted)) continue
    f.search = true
    for (const i of places) {
      delete i.lock
      i.state = (i.state ?? []).filter((x) => x !== "filled" && x !== "empty")
      if (!i.state.length) delete i.state
      const v = valueOf(elements.get(i)!, i.role)
      if (v) i.value = v
    }
  }

  // On the screen first; then what a sideways strip keeps out of it (a year of dates), then below and above.
  // A search box above the screen (a page scrolled past its header) stays with what's on the screen: a restaurant site, round 3 —
  // the agent couldn't search again once the list was scrolled.
  const searchBox = (i: MapItem) => (i.role === "textbox" || i.role === "combobox") && (i.type === "search" || SEARCH_WORDS.test(i.label))
  // So does a booking's own setting scrolled past (2.7.1, B3: a widget's date, party and time fields at the top of the
  // page dropped out of the map once the agent scrolled to the slots): fields, a form's controls, a day.
  const setting = (i: MapItem) => searchBox(i) || FIELD_ROLES.has(i.role) || i.form !== undefined || isDateLabel(i.label)
  const rank = (i: MapItem & { side?: boolean }) => (i.where === "dialog" ? 0 : i.where === undefined ? (i.side ? 1.5 : 1) : i.where === "above" && setting(i) ? 1.2 : i.where === "below" ? 2 : 3)
  items.sort((a, b) => rank(a) - rank(b) || a.order - b.order)
  const size = opts.size ?? PART_SIZE
  const parts = Math.max(1, Math.ceil(items.length / size))
  const part = Math.min(Math.max(1, opts.part ?? 1), parts)
  const overlayList = [...overlays]
  // Decision 44: the overlays that are cookie or consent layers — their words say cookies, or consent beside vendors,
  // partners or legitimate interest — and that hold nothing of the task (no personal field, no day, no time). Their
  // controls carry layer «consent».
  const consentLayers = new Set(overlayList.filter((o) => consentLayer(o, items.filter((i) => bannerOf.get(i) === o))))
  for (const it of items) if (it.where === "dialog" && consentLayers.has(bannerOf.get(it)!)) it.layer = "consent"
  // (Round 150's real run, a hostel site: its cookie layer is a frame of its own — the whole frame document is the layer, with
  // no overlay inside it to mark, so «Enviar Preferencias» was carded as the booking's press again. A frame document that is
  // a cookie layer marks its controls «consent» too.)
  const byDoc = new Map<Document, MapItem[]>()
  for (const it of items) {
    const d = elements.get(it)?.ownerDocument
    if (d && d !== doc) byDoc.set(d, [...(byDoc.get(d) ?? []), it])
  }
  for (const [d, its] of byDoc) if (frameConsent(d, its)) for (const it of its) it.layer = "consent"
  // The outline the model reads (outline.ts); every control it shows is in the map's list too.
  const outline = buildOutline({ doc, items: new Map(items.map((it) => [elements.get(it)!, it] as [Element, MapItem])), overlays: overlayList.slice(0, 2), height, open: opts.openUrl && pagePath(opts.openUrl) !== pagePath(doc.location?.href ?? "") ? [] : opts.open, words: opts.words })
  const chosen = items.slice((part - 1) * size, part * size)
  const inPart = new Set(chosen)
  for (const it of items) if (chosen.length < OUTLINE_ITEMS_MAX && !inPart.has(it) && outline.ids.has(it.id)) chosen.push(it)
  const slice = chosen.map(({ order: _order, side: _side, ...rest }) => rest)
  const consent = overlayList.some((o) => /cookie|куки|çerez|クッキー|쿠키|consent|gdpr|privacy|datenschutz|confidentialit|privacidad|privacidade|riservatezza|конфиденциальн|ملفات تعريف الارتباط|隐私|隱私|プライバシー|개인정보|quyền riêng tư/i.test(deepText(o)))

  return {
    url: doc.location?.href ?? "",
    title: squash(doc.title, 200),
    lang: squash(doc.documentElement.lang, 12),
    items: slice,
    forms: [...byForm.values()].map((f) => ({ ...f })),
    more: Math.max(0, items.length - part * size),
    part,
    parts,
    text: pageText(doc, overlayList.slice(0, 2)),
    outline: outline.text,
    sections: outline.sections,
    ...(overlayList.length ? { overlay: true } : {}),
    ...(consent ? { consent: true } : {}),
    ...((() => {
      const promo = consent ? null : promoLayer(overlayList, items)
      return promo ? { promo } : {}
    })()),
    ...(opts.money ? { money: pageMoney(doc) } : {}),
    ...(takesPayment(doc) ? { pay: true } : funnelPath(doc) ? { funnel: true } : {}),
    ...(opts.money && asksDeposit(doc) ? { deposit: true } : {}),
    ...(otherFrames(doc).length ? { frames: otherFrames(doc) } : {})
  }
}

const COOKIE_WORDS = /cookie|куки|çerez|クッキー|쿠키|ملفات تعريف الارتباط|تعريف الارتباط/i
const CONSENT_WORDS = /consent|einwilligung|consentement|consentimiento|consenso|consentimento|согласи|згод|rıza|onay|同意|동의|đồng ý|موافق/i
const VENDOR_WORDS = /vendor|partner|anbieter|partenaire|socio|proveedor|fornitor|parceir|iş ortağ|партн|постачальн|パートナー|파트너|合作伙伴|合作夥伴|đối tác|شركاء|legitimate interest|berechtigtes interesse|intérêt légitime|interés legítimo|interesse legittimo|interesse legítimo|meşru menfaat|законн(ый|ого) интерес|正当な利益|정당한 이익|正当利益|lợi ích hợp pháp|المصلحة المشروعة|tracker|traceur/i
// Decision 49: a trip's or a search's place field, a date field, a passenger count, and the person's contact fields, in the
// 15 languages (label or the field's own name).
const PLACE_FIELD = /(?<!\p{L})(from|to|origin|destination|depart\p{L}*|arriv\p{L}*|city|station|stop|leaving|going|von|nach|abfahrt\p{L}*|ziel|de|à|a|départ|arrivée|desde|hasta|origen|destino|da|partenza|arrivo|origem|nereden|nereye|kalkış|varış|откуда|куда|звідки|куди|город|місто|станци\p{L}*|станці\p{L}*|điểm đi|điểm đến|nơi xuất phát|nơi đến|من|إلى|الى)(?!\p{L})|city_?from|city_?to|from_?city|to_?city|出発地|到着地|出発|到着|출발지|도착지|출발|도착|出发地|目的地|出发|出發地|出發/iu
const DATE_FIELD = /(?<!\p{L})(date|dates|datum|fecha|data|tarih|дата|ngày|التاريخ)(?!\p{L})|date_?from|date_?to|日付|날짜|日期/iu
const PASSENGERS = /(?<!\p{L})(passengers?|adults?|travell?ers?|guests?|reisende|erwachsene|passagers?|adultes|pasajeros?|adultos|passeggeri|adulti|passageiros|yolcu|yetişkin|пассажир\p{L}*|взросл\p{L}*|пасажир\p{L}*|дорослий|дорослих|hành khách|người lớn|ركاب|بالغ)(?!\p{L})|counterpassenger|乗客|大人|승객|성인|乘客|成人/iu
const CONTACT_FIELD = /(?<!\p{L})(name|e-?mail|phone|mobile|nombre|correo|teléfono|nom|téléphone|vorname|nachname|telefon|nome|telefone|isim|soyad|e-posta|имя|фамилия|телефон|почта|ім'я|прізвище|tên|điện thoại|الاسم|الهاتف|البريد)(?!\p{L})|名前|氏名|電話|이름|전화|姓名|电话|電話/iu

/** Decision 44, round 150: a frame whose whole document is a cookie layer — short, its first words say cookies, at least one
 *  of its controls is an accept or a refusal, and nothing of the task in it (a booking widget's frame with a cookie line in
 *  its footer has more text, other first words, or its own fields, days and times). */
export function frameConsent(d: Document, inside: MapItem[]): boolean {
  const t = (d.body?.textContent ?? d.documentElement?.textContent ?? "").replace(/\s+/g, " ").trim()
  if (!t || t.length > 6000 || !COOKIE_WORDS.test(t.slice(0, 800))) return false
  if (inside.some((i) => i.lock !== undefined || isDateLabel(i.label) || looksLikeSlot(i.label))) return false
  return inside.some((i) => { const k = wordKind(i.label)?.kind; return k === "consent" || k === "reject" })
}

/** Decision 44: a cookie or consent layer, by its words, holding nothing of the task. */
function consentLayer(o: Element, inside: MapItem[]): boolean {
  const t = deepText(o)
  if (!(COOKIE_WORDS.test(t) || (CONSENT_WORDS.test(t) && VENDOR_WORDS.test(t)))) return false
  return !inside.some((i) => i.lock !== undefined || isDateLabel(i.label) || looksLikeSlot(i.label))
}

// A layer over the page that isn't the task: its meaning (rewards, newsletter, the app, notifications, location), and
// the control that closes it without agreeing (lexicon). Never a sign-in, a payment or the task's own dialog (a field
// for a password or a card, a day or a time to choose, a sign-in's words).
// The roles a page's settings take (a field, a picker, a list to choose from).
const FIELD_ROLES = new Set<Role>(["textbox", "combobox", "select", "listbox", "slider", "switch", "checkbox", "radio"])

const promoWord = wordTest(PROMO_WORDS)
const closeWord = wordTest(CLOSE_WORDS)
const WORDLESS_CLOSE = /^\s*[×✕✖xX]?\s*$/

function promoLayer(overlays: Element[], items: Array<MapItem & { order: number }>): { id: string; label: string } | null {
  for (const o of overlays) {
    if (o.querySelector("input[type=password], [autocomplete~=cc-number], [autocomplete~=one-time-code]")) continue
    const text = wordsOf(o, 1500)
    if (!promoWord(text)) continue
    const inside = items.filter((i) => {
      const el = byId.get(i.id)?.deref()
      return !!el && o.contains(el)
    })
    // The task's own dialog (a date picker, slots, a sign-in) isn't a promotion, whatever else it says.
    if (inside.some((i) => isDateLabel(i.label) || looksLikeSlot(i.label) || i.lock === "secret")) continue
    if (inside.some((i) => { const k = wordKind(i.label)?.kind; return k === "auth" || k === "account" })) continue
    const close =
      inside.find((i) => (i.role === "button" || i.role === "link") && closeWord(i.label) && !blocksClose(i.label)) ??
      inside.find((i) => i.role === "button" && WORDLESS_CLOSE.test(i.label) && i.form === undefined && i.type !== "submit")
    if (close) return { id: close.id, label: close.label || "×" }
  }
  return null
}

/** A close word next to an agreeing one («Close and subscribe») doesn't close. */
function blocksClose(label: string): boolean {
  const k = wordKind(label)?.kind
  return k === "consent" || k === "submit" || k === "pay" || k === "account" || k === "send" || k === "post"
}

/** Another site's frames on the screen, big enough to be a form (their insides aren't readable from here). */
function otherFrames(doc: Document): Array<{ src: string; host: string; w: number; h: number; title?: string }> {
  const here = doc.location?.hostname ?? ""
  const out: Array<{ src: string; host: string; w: number; h: number; title?: string }> = []
  for (const f of Array.from(doc.querySelectorAll("iframe"))) {
    const src = (f as HTMLIFrameElement).src
    if (!/^https:\/\//.test(src)) continue
    let host = ""
    try {
      host = new URL(src).hostname
    } catch {
      continue
    }
    if (!host || host === here) continue
    const r = f.getBoundingClientRect()
    if (r.width < 240 || r.height < 240 || r.bottom < 0 || r.top > (doc.defaultView?.innerHeight ?? 800)) continue
    const title = squash(f.getAttribute("title") || f.getAttribute("aria-label") || f.getAttribute("name") || "", 120)
    out.push({ src: src.split("#")[0].slice(0, 500), host, w: Math.round(r.width), h: Math.round(r.height), ...(title ? { title } : {}) })
  }
  return out.slice(0, 3)
}

const SEARCH_WORDS = /search|find|cuisine|restaurant name|location|where|what are you looking|поиск|найти|искать|suche|recherch|buscar|cerca|pesquis|ara|検索|검색|搜索|搜尋|بحث|tìm/i

// Payment providers' frames and buttons, and addresses of checkout and payment pages (2.7.1, the security review: card
// fields in another site's frame never made a form secret).
const PAY_FRAME = /(^|\.)(stripe\.com|stripe\.network|adyen\.com|adyenpayments\.com|braintreegateway\.com|braintree-api\.com|paypal\.com|paypalobjects\.com|checkout\.com|squareup\.com|squarecdn\.com|klarna\.com|klarnacdn\.net|mollie\.com|worldpay\.com|authorize\.net|cybersource\.com|razorpay\.com|payu\.[a-z.]+|yookassa\.ru|cloudpayments\.ru|iyzipay\.com|apple\.com|pay\.google\.com|recurly\.com|chargebee\.com|paddle\.com|2checkout\.com|bluesnap\.com|globalpay[a-z]*\.com)$/
// (Round 142, the director's decision 9: the funnel's words, «checkout» and «kasse», no longer make a payment page on
// their own — FUNNEL_PATH; the words that name payment itself still do.)
const PAY_PATH = /(^|[/._-])(payment|payments|pay|billing|zahlung|bezahlen|paiement|pago|pagamento|pagamenti|oplata|odeme|subscribe|donate|order-confirm)([/._?-]|$)|оплат|결제|支付|決済|お支払い/i
const FUNNEL_PATH = /(^|[/._-])(checkout|kasse)([/._?-]|$)/i

/** A checkout funnel's address (decision 9): carded forward presses unless the page shows a payment sign. */
export function funnelPath(doc: Document): boolean {
  try {
    return FUNNEL_PATH.test(`${doc.location?.pathname ?? ""}`)
  } catch {
    return false
  }
}

export function takesPayment(doc: Document): boolean {
  try {
    if (PAY_PATH.test(`${doc.location?.pathname ?? ""}`)) return true
    if (doc.querySelector("[autocomplete~=cc-number], [autocomplete~=cc-csc], [autocomplete~=cc-exp], apple-pay-button, [class*=apple-pay-button], gpay-button, [id*=paypal-button], [data-stripe]")) return true
    for (const f of Array.from(doc.querySelectorAll("iframe"))) {
      // Only a frame one can see: Stripe's, PayPal's and Klarna's scripts leave an invisible frame on every page of a
      // site that uses them (a restaurant site's home page read as a payment page, and its search box as «pay yourself»).
      if (!shownFrame(f)) continue
      const src = f.getAttribute("src") ?? ""
      let host = ""
      try {
        host = src ? new URL(src, doc.location?.href).hostname : ""
      } catch {
        host = ""
      }
      if (PAY_FRAME.test(host) || /card|payment|checkout|zahlung|paiement|pago|оплат/i.test(`${f.title} ${f.name}`)) return true
    }
  } catch {
    return false
  }
  return false
}

function shownFrame(f: HTMLIFrameElement): boolean {
  const r = f.getBoundingClientRect()
  if (r.width < 40 || r.height < 20) return false
  const view = f.ownerDocument.defaultView
  const cs = styleOf(f)
  return !cs || (cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity || "1") > 0.05)
}

/** Every amount of money the whole page shows (the plan's price check; the text above is only around the screen). */
// A booking that holds money (2.7.1): a deposit, a prepayment, a no-show or late-cancellation fee. The press that commits
// on such a page is the person's (classify.ts), whatever a plan or a rule allowed. (Only that press: a venue's policy
// line on every page mustn't stop the way to it.)
const DEPOSIT = /\b(deposit|prepay(ment)?|pre-?authori[sz]ation|no[- ]show fee|cancellation fee|late cancellation|card (is )?required to (book|reserve|hold))\b|депозит|предоплат|залог|штраф за (неявку|отмену)|списан\S* при неявке|anzahlung|kaution|no-show-gebühr|stornogebühr|acompte|frais d'annulation|frais de non-présentation|depósito|anticipo|señal|cargo por no presentarse|caparra|penale|depozito|kapora|ön ödeme|デポジット|前払い|キャンセル料|예약금|보증금|노쇼|定金|押金|订金|違約金|عربون|رسوم الإلغاء|tiền cọc|đặt cọc/i

function asksDeposit(doc: Document): boolean {
  try {
    return DEPOSIT.test((doc.body?.innerText ?? "").slice(0, 60_000))
  } catch {
    return false
  }
}

function pageMoney(doc: Document): number[] {
  try {
    return amounts((doc.body?.innerText ?? "").slice(0, 60_000)).slice(0, 80)
  } catch {
    return []
  }
}
