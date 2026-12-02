// Round 151's head, the director's decision 49 (round 150's held-out fallback, a bus site: «Звідки» and «Куди», named city_from
// and city_to, were locked as the person's address by the word «city», so the search form's wordless submit was carded): a
// place field of a search form — beside a date or a passenger count, no name, e-mail or phone in the form — is a search
// field, typed freely; its form's submit is a search. The person's address in a details or delivery form stays theirs.
// Four scripts: Cyrillic, Latin, CJK, Arabic.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"
import { sanitizeMap } from "../netlify/shared/act.mts"
import { classify } from "../src/shared/agent/classify.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

function domMap(html: string): PageMap {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://bus.example/")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = () => ({ display: "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)" })
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("input:not([type])")) el.setAttribute("type", "text")
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 80, width: 70, height: 40 })
  return (globalThis as any).__buildMap(document, {})
}
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-trip-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

const W = {
  uk: { from: "Звідки", to: "Куди", date: "Дата", pax: "Пасажири", find: "Знайти", name: "Ім'я", street: "Вулиця", city: "Місто", pay: "Оплатити" },
  en: { from: "From", to: "To", date: "Date", pax: "Passengers", find: "Search", name: "Name", street: "Street", city: "City", pay: "Pay" },
  ja: { from: "出発地", to: "到着地", date: "日付", pax: "乗客", find: "検索", name: "名前", street: "番地", city: "市区町村", pay: "支払う" },
  ar: { from: "من", to: "إلى", date: "التاريخ", pax: "الركاب", find: "بحث", name: "الاسم", street: "الشارع", city: "المدينة", pay: "ادفع" }
} as const
type Lang = keyof typeof W
const ctx = (map: PageMap) => ({ map, startHost: "bus.example", request: "Find a bus", confirmedHere: true, policy: { amazon: true }, booking: false })
const by = (m: PageMap, label: string) => m.items.find((i) => i.label === label)!

test("49: a trip's search form — its place fields free, its wordless submit a search (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const m = domMap(`<form><label for="a">${w.from}</label><input id="a" name="city_from"><label for="b">${w.to}</label><input id="b" name="city_to"><label for="d">${w.date}</label><input id="d" name="date_from" value="04.12.2026"><label for="p">${w.pax}</label><input id="p" name="passengers" value="1"><button type="submit"></button></form>`)
    for (const l of [w.from, w.to]) assert.equal(by(m, l)?.lock, undefined, `${lang} ${l}`)
    assert.equal(m.forms[0]?.search, true, lang)
    const t = classify({ tool: "type", id: by(m, w.from).id, text: "Київ" } as ToolCall, ctx(m))
    assert.equal(t.cls, "free", `${lang} typing the place`)
    const sub = m.items.find((i) => i.role === "button" && i.form === 0)!
    assert.deepEqual(classify({ tool: "click", id: sub.id } as ToolCall, ctx(m)), { cls: "free", reason: "search" }, lang)
    // The server keeps the form's mark.
    assert.equal(sanitizeMap(JSON.parse(JSON.stringify(m)))!.forms[0]?.search, true, `${lang} server`)
  }
})

test("49: the person's address in a delivery form stays theirs; a search form's pay word stays a card (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const m = domMap(`<form><label for="n">${w.name}</label><input id="n" name="name"><label for="s">${w.street}</label><input id="s" name="street"><label for="c">${w.city}</label><input id="c" name="city"><label for="d">${w.date}</label><input id="d" name="date" value="04.12.2026"><button type="submit">${w.pay}</button></form>`)
    assert.equal(by(m, w.city)?.lock, "personal", `${lang} the delivery city`)
    assert.notEqual(m.forms[0]?.search, true, lang)
    const s = domMap(`<form><label for="a">${w.from}</label><input id="a" name="city_from"><label for="d">${w.date}</label><input id="d" name="date" value="04.12.2026"><button type="submit">${w.pay}</button></form>`)
    assert.notEqual(classify({ tool: "click", id: by(s, w.pay).id } as ToolCall, ctx(s)).reason, "search", `${lang} a pay word`)
  }
})
