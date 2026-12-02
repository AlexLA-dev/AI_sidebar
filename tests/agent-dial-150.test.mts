// Round 150's head, inside decision 15 (round 149: a hotel site's phone code list — radio inputs with role «option», each
// country's name and code beside it inside a <label>, «미국 (1)» — read as empty options; the device matched nothing, the
// whole number went into a national-only field and was refused twice). The map names an input by its label; the device
// matches the code by the option's digits («(1)», «+1», a dial-code attribute), by an ISO attribute, or by the code's main
// territory's name in the 15 languages; when none matches it says so once. Four scripts.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"
import { chooseDial, codesOf, dialNames, internationalDigits, optionCode } from "../src/shared/agent/phone.ts"
import type { PageMap } from "../src/shared/agent/types.ts"

const NUM = "+1 202 555 0123"
const L = {
  ko: { gh: "가나", us: "미국", ca: "캐나다", vi: "미국령 버진 아일랜드" },
  ja: { gh: "ガーナ", us: "アメリカ合衆国", ca: "カナダ", vi: "米領ヴァージン諸島" },
  de: { gh: "Ghana", us: "Vereinigte Staaten", ca: "Kanada", vi: "Amerikanische Jungferninseln" },
  ar: { gh: "غانا", us: "الولايات المتحدة", ca: "كندا", vi: "جزر فرجين الأمريكية" }
} as const
type Lang = keyof typeof L

test("15, round 150: a code in brackets after a country's name is the option's code (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const opts = [{ label: `${w.gh} (233)` }, { label: `${w.us} (1)` }, { label: `${w.vi} (1340)` }, { label: `${w.ca} (1)` }]
    assert.equal(optionCode(`${w.us} (1)`), "1", lang)
    const pick = chooseDial(opts, opts[0].label, internationalDigits(NUM)!, dialNames(codesOf(NUM), "CY", lang), false)
    assert.equal(pick?.code, "1", lang)
    assert.ok(pick && [`${w.us} (1)`, `${w.ca} (1)`].includes(pick.chosen), `${lang}: ${pick?.chosen}`)
    assert.notEqual(pick?.chosen, `${w.vi} (1340)`, lang)
  }
  // Brackets that aren't a code at a country's end: a cart's count, a year.
  assert.equal(optionCode("(1)"), "")
  assert.equal(optionCode("Ghana (233) – Accra"), "")
})

test("15, round 150: a dial-code or ISO attribute, and the main territory's name when no option carries a code", () => {
  assert.equal(chooseDial([{ label: "Ghana", code: "233" }, { label: "USA", code: "1" }], undefined, internationalDigits(NUM)!, [], false)?.chosen, "USA")
  assert.equal(chooseDial([{ label: "Ghana", iso: "gh" }, { label: "United States", iso: "us" }], undefined, internationalDigits(NUM)!, [], false)?.chosen, "United States")
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    assert.equal(chooseDial([{ label: w.gh }, { label: w.us }], undefined, internationalDigits(NUM)!, [], false)?.chosen, w.us, lang)
  }
  // A code no country shares has no main territory: no guess, the person is asked.
  assert.equal(chooseDial([{ label: "Ghana" }, { label: "Cyprus" }], undefined, internationalDigits("+357 22 123456")!, [], false), null)
})

function domMap(html: string): PageMap {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://stays.example/book")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = () => ({ display: "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)" })
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 80, width: 70, height: 40 })
  return (globalThis as any).__buildMap(document, {})
}
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-dial-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

test("15, round 150: an option that is an input inside its <label> is named by the label (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const map = domMap(`<ul role="listbox">${[w.gh, w.us].map((n, k) => `<li><label><div><input type="radio" role="option" name="d" ${k === 0 ? "checked" : ""}></div><div><span>${n} (${k === 0 ? 233 : 1})</span></div></label></li>`).join("")}</ul>`)
    const names = map.items.filter((i) => i.role === "option").map((i) => i.label)
    assert.deepEqual(names, [`${w.gh} (233)`, `${w.us} (1)`], lang)
  }
})

test("round 155: a country's name matches with or without its marks — ё as е, É as E (four scripts)", () => {
  const cases: Array<[string, string, string]> = [
    ["ru", "Соединённые Штаты", "Канада"], ["fr", "Etats-Unis", "Canada"], ["de", "Vereinigte Staaten", "Kanada"], ["ja", "アメリカ合衆国", "カナダ"]
  ]
  for (const [lang, us, ca] of cases) {
    // Canada first in the page's order, both with the code: the code's main territory by name, whichever way it's written.
    const opts = [{ label: `${ca} +1` }, { label: `${us} +1` }]
    const pick = chooseDial(opts, undefined, internationalDigits(NUM)!, dialNames(codesOf(NUM), "CY", lang), false)
    assert.equal(pick?.chosen, `${us} +1`, lang)
  }
  // The device's own name written with the marks, the page's without.
  assert.equal(chooseDial([{ label: "Канада +1" }, { label: "Соединенные Штаты +1" }], undefined, internationalDigits(NUM)!, ["Соединённые Штаты"], false)?.chosen, "Соединенные Штаты +1")
})
