// Round 153's real run: decision 43 (d)'s «sold-out class» took a bare «full» after a dash or a space, so a layout class —
// «w-full», «h-full», «max-w-full», a prefixed «a3fac-w-full» — marked every day button (priced ones included) and every
// guest or room button «soldout». The model told the person a priced day was sold out, and set_dates couldn't set it; a
// false «soldout» on earlier days is also what 43 (c) and decision 53 take as the page's own sign. A day is sold out by
// class only when the class says so. Four scripts.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"
import type { PageMap } from "../src/shared/agent/types.ts"

function domMap(html: string): PageMap {
  const url = "https://tickets.example/museum/"
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL(url)
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(document, "baseURI", { configurable: true, get: () => url })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "pointer", textDecorationLine: get("text-decoration-line") ?? "none", color: "rgb(20, 20, 20)", backgroundColor: el.tagName === "BODY" ? "rgb(255, 255, 255)" : "rgba(0, 0, 0, 0)" }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  let n = 0
  for (const el of document.querySelectorAll("*")) { const top = 100 + 50 * n++; (el as any).getBoundingClientRect = () => ({ top, bottom: top + 40, left: 10, right: 80, width: 70, height: 40 }) }
  return (globalThis as any).__buildMap(document, {})
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-soldclass-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

const L = {
  es: { d: (n: number) => `${n} dic 2026`, guests: "2 adultos", price: "10 €" },
  en: { d: (n: number) => `${n} December 2026`, guests: "2 adults", price: "€10" },
  ru: { d: (n: number) => `${n} декабря 2026`, guests: "2 взрослых", price: "10 €" },
  ja: { d: (n: number) => `2026年12月${n}日`, guests: "大人2名", price: "€10" }
} as const
type Lang = keyof typeof L
const LAYOUT = ["w-full", "h-full rounded-lg", "block w-full max-w-full", "a3fac-box a3fac-w-full a3fac-cursor-pointer", "full", "is-full-bleed", "card is-full-width"]

test("153: a layout class with «full» (w-full, h-full, max-w-full, prefixed) never marks a day, a priced day or a guests button sold out (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    for (const cls of LAYOUT) {
      const map = domMap(`<button class="${cls}">${w.d(2)} ${w.price}</button><button class="${cls}">${w.d(3)}</button><button class="${cls}">${w.guests}</button>`)
      const sold = map.items.filter((i) => i.state?.includes("soldout")).map((i) => i.label)
      assert.deepEqual(sold, [], `${lang} «${cls}»: ${JSON.stringify(sold)}`)
    }
  }
})

test("153: a class that says the day is sold out or full still marks it (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    for (const cls of ["day sold-out", "day is-full", "day--fully-booked", "cal-day booked-out", "day soldout w-full"]) {
      const map = domMap(`<button class="${cls}">${w.d(2)}</button><button class="day w-full">${w.d(3)}</button>`)
      const two = map.items.find((i) => i.label.includes(w.d(2)))
      const three = map.items.find((i) => i.label.includes(w.d(3)))
      assert.ok(two?.state?.includes("soldout"), `${lang} «${cls}»: ${JSON.stringify(two)}`)
      assert.ok(!three?.state?.includes("soldout"), `${lang} 3 Dec: ${JSON.stringify(three)}`)
    }
  }
})

test("153: the same layout trap in the unavailable class — «list-outside», «is-full-bleed» — never marks a day unavailable; a picker's «outside» day still is (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    for (const cls of ["list-outside", "is-full-bleed", "pl-4 list-outside list-disc"]) {
      const map = domMap(`<button class="${cls}">${w.d(2)}</button><button class="${cls}">${w.d(3)} ${w.price}</button>`)
      const marked = map.items.filter((i) => i.state?.some((x) => x === "unavailable" || x === "soldout")).map((i) => `${i.label} [${i.state}]`)
      assert.deepEqual(marked, [], `${lang} «${cls}»: ${JSON.stringify(marked)}`)
    }
    for (const cls of ["DayPicker-Day DayPicker-Day--outside", "react-datepicker__day react-datepicker__day--outside-month", "rdp-day rdp-outside"]) {
      const map = domMap(`<button class="${cls}">${w.d(30)}</button><button class="day">${w.d(3)}</button>`)
      const out = map.items.find((i) => i.label.includes(w.d(30)))
      assert.ok(out?.state?.includes("unavailable"), `${lang} «${cls}»: ${JSON.stringify(out)}`)
    }
  }
})
