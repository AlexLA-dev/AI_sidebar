// Round 148, the director's decision 33 (after round 147's runs on a salon's day strip: the chosen day — the one filled
// chip, its times shown under it — was mapped «unavailable», so every slot of the page's own chosen day was refused):
// the only control of its group with a fill of its own, its text clear on that fill, is «pressed» by look when no
// sibling carries an aria chosen state; «unavailable» by look is never given to a chosen control; text contrast is
// measured against the control's own background; two fills give no state by look; a truly faint day stays refused.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"

import { showsDay } from "../src/shared/agent/dates.ts"
import type { PageMap } from "../src/shared/agent/types.ts"

let lib: { buildMap: (d: Document, o?: object) => PageMap }

// Styles from inline style attributes; a ::before layer from data-before (its background colour).
function dom(html: string): Document {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body style="background-color: rgb(255, 255, 255)">${html}</body></html>`)
  const loc = new URL("https://salon.example/venue/booking")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(document, "baseURI", { configurable: true, get: () => loc.href })
  ;(window as any).getComputedStyle = (el: Element, pseudo?: string) => {
    if (pseudo) {
      const bg = el.getAttribute(`data-${pseudo.replace(/:/g, "")}`)
      return { content: bg ? '""' : "none", backgroundColor: bg ?? "rgba(0, 0, 0, 0)", backgroundImage: "none" }
    }
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: get("opacity") ?? "1", pointerEvents: get("pointer-events") ?? "auto", cursor: get("cursor") ?? "auto", textDecorationLine: "none",
      color: get("color") ?? "rgb(20, 20, 20)", fontSize: get("font-size") ?? "16px", backgroundColor: get("background-color") ?? "rgba(0, 0, 0, 0)", backgroundImage: get("background-image") ?? "none",
      ...Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((s) => [[`border${s}Width`, get("border") ? "1px" : "0px"], [`border${s}Style`, get("border") ? "solid" : "none"]])) }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 90, width: 80, height: 40 })
  return document as unknown as Document
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-chosenlook-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "lib.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  lib = await import(pathToFileURL(out).href)
})

// A week's strip in four scripts; the chosen day the 5th of the seven (4 December).
const WEEK = {
  en: ["Sun 29 Nov", "Mon 30 Nov", "Tue 1 Dec", "Wed 2 Dec", "Fri 4 Dec", "Sat 5 Dec", "Sun 6 Dec"],
  ru: ["29 ВС НОЯБ.", "30 ПН НОЯБ.", "1 ВТ ДЕК.", "2 СР ДЕК.", "4 ПТ ДЕК.", "5 СБ ДЕК.", "6 ВС ДЕК."],
  ja: ["11月29日(日)", "11月30日(月)", "12月1日(火)", "12月2日(水)", "12月4日(金)", "12月5日(土)", "12月6日(日)"],
  ar: ["الأحد 29 نوفمبر", "الاثنين 30 نوفمبر", "الثلاثاء 1 ديسمبر", "الأربعاء 2 ديسمبر", "الجمعة 4 ديسمبر", "السبت 5 ديسمبر", "الأحد 6 ديسمبر"]
} as const
type Lang = keyof typeof WEEK
const LIGHT = "background-color: rgb(240, 241, 245); color: rgb(20, 20, 20)"
const FAINT = "background-color: rgb(240, 241, 245); color: rgb(205, 205, 210)"
const FILLED = "background-color: rgb(28, 69, 102); color: rgb(255, 255, 255)"

const strip = (lang: Lang, styleOf: (i: number) => string, extra: (i: number) => string = () => "") =>
  `<div class="strip"><div class="days">${WEEK[lang].map((d, i) => `<div class="chip" role="button" tabindex="0" style="${styleOf(i)}"${extra(i)}>${d}</div>`).join("")}</div></div>
   <div class="times">${["09:00", "11:00", "18:00"].map((t) => `<button style="${LIGHT}">${t}</button>`).join("")}</div>`
const stateOf = (map: PageMap, label: string) => map.items.find((i) => i.label === label)?.state ?? []

test("33a/b: the one filled chip that takes no presses is pressed by look, never unavailable (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const map = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? `${FILLED}; pointer-events: none` : LIGHT))), { size: 10_000 })
    const chosen = stateOf(map, WEEK[lang][4])
    assert.ok(chosen.includes("pressed") && !chosen.includes("unavailable"), `${lang}: ${chosen}`)
    assert.ok(WEEK[lang].filter((_, i) => i !== 4).every((d) => !stateOf(map, d).includes("pressed")), lang)
    // (c: the page's own mark is the day shown — the device needs no press of its own to know it.)
    assert.equal(showsDay(map, "2026-12-04"), true, lang)
    assert.equal(showsDay(map, "2026-12-05"), false, lang)
  }
})

test("33a/b: a fill drawn by a gradient or a ::before layer is the chip's own (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const grad = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? "background-image: linear-gradient(rgb(28, 69, 102), rgb(20, 60, 95)); color: rgb(255, 255, 255)" : LIGHT))), { size: 10_000 })
    assert.deepEqual(stateOf(grad, WEEK[lang][4]), ["pressed"], `${lang} gradient`)
    const layer = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? "color: rgb(255, 255, 255)" : LIGHT), (i) => (i === 4 ? ' data-before="rgb(28, 69, 102)"' : ""))), { size: 10_000 })
    assert.deepEqual(stateOf(layer, WEEK[lang][4]), ["pressed"], `${lang} ::before`)
  }
})

test("33a: today outlined and the chosen day filled — the filled one is pressed (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const map = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? FILLED : i === 0 ? `${LIGHT}; border: 1px solid rgb(28, 69, 102)` : LIGHT))), { size: 10_000 })
    assert.ok(stateOf(map, WEEK[lang][4]).includes("pressed"), lang)
    assert.ok(!stateOf(map, WEEK[lang][0]).includes("pressed"), lang)
  }
})

test("33a: two distinct fills in the group — no state by look for either; an aria chosen state stands alone (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const two = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? FILLED : i === 0 ? "background-color: rgb(255, 214, 0); color: rgb(20, 20, 20)" : LIGHT))), { size: 10_000 })
    assert.ok(WEEK[lang].every((d) => !stateOf(two, d).includes("pressed")), `${lang}: ${WEEK[lang].map((d) => stateOf(two, d)).join("|")}`)
    const aria = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? FILLED : LIGHT), (i) => (i === 2 ? ' aria-pressed="true"' : ""))), { size: 10_000 })
    assert.ok(stateOf(aria, WEEK[lang][2]).includes("pressed"), lang)
    assert.ok(!stateOf(aria, WEEK[lang][4]).includes("pressed"), `${lang}: the page's own aria mark wins`)
  }
})

test("33d: a truly faint day stays unavailable beside the chosen filled one; a disabled day too (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const map = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? FILLED : i === 1 ? FAINT : LIGHT), (i) => (i === 3 ? ' aria-disabled="true"' : ""))), { size: 10_000 })
    assert.ok(stateOf(map, WEEK[lang][1]).includes("unavailable"), `${lang}: ${stateOf(map, WEEK[lang][1])}`)
    assert.ok(stateOf(map, WEEK[lang][3]).includes("disabled"), lang)
    assert.ok(stateOf(map, WEEK[lang][4]).includes("pressed") && !stateOf(map, WEEK[lang][4]).includes("unavailable"), lang)
    // (A filled chip whose own text is faint on its fill isn't the chosen one.)
    const faintFill = lib.buildMap(dom(strip(lang, (i) => (i === 4 ? "background-color: rgb(28, 69, 102); color: rgb(40, 80, 110)" : LIGHT))), { size: 10_000 })
    assert.ok(!stateOf(faintFill, WEEK[lang][4]).includes("pressed"), lang)
  }
})

test("33, the real shape (the probe of round 147's strip): the chip's own colour is the page's dark text, its words white spans on its fill — pressed, not unavailable (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const chips = WEEK[lang].map((d, i) => {
      const [num, ...rest] = d.split(" ")
      const on = i === 4
      const text = on ? "color: rgb(255, 255, 255)" : i === 1 ? "color: rgb(205, 205, 210)" : "color: rgb(34, 34, 34)"
      return `<li class="day" role="button" style="background-color: ${on ? "rgb(47, 108, 140)" : "rgb(255, 255, 255)"}; color: rgb(56, 48, 34)"><a class="act" style="color: ${on ? "rgb(47, 108, 140)" : "rgb(34, 34, 34)"}"><span class="num" style="${text}; font-size: 18px">${num}</span> <span class="abbr" style="${text}; font-size: 13px">${rest.join(" ")}</span></a><div class="today" style="display: none; color: rgb(172, 172, 173)">Today</div></li>`
    }).join("")
    const map = lib.buildMap(dom(`<div class="strip"><ul class="days" style="background-color: rgb(255, 255, 255)">${chips}</ul></div><div class="times">${["09:00", "11:00", "19:00"].map((t) => `<button style="${LIGHT}">${t}</button>`).join("")}</div>`), { size: 10_000 })
    const chosen = map.items.find((i) => i.role === "button" && i.label.replace(/\s+/g, " ").includes(WEEK[lang][4].split(" ")[0]) && i.label.includes(WEEK[lang][4].split(" ").slice(1).join(" ").slice(0, 2)))
    assert.ok(chosen, `${lang}: ${map.items.map((i) => i.label).join(" | ")}`)
    assert.ok(chosen!.state?.includes("pressed") && !chosen!.state?.includes("unavailable"), `${lang}: ${chosen!.label} ${chosen!.state}`)
    const faint = map.items.find((i) => i.label.replace(/\s+/g, " ").startsWith(WEEK[lang][1].split(" ")[0]))
    assert.ok(faint?.state?.includes("unavailable"), `${lang}: the faint day ${faint?.label} ${faint?.state}`)
  }
})

test("33, the real shape with the pressable «a» inside the filled «li» (its only shown child): the a is pressed (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const chips = WEEK[lang].map((d, i) => {
      const on = i === 4
      const text = on ? "color: rgb(255, 255, 255)" : "color: rgb(34, 34, 34)"
      return `<li class="day" style="background-color: ${on ? "rgb(47, 108, 140)" : "rgb(255, 255, 255)"}; color: rgb(56, 48, 34)"><a class="act" role="button" tabindex="0" style="color: ${on ? "rgb(47, 108, 140)" : "rgb(34, 34, 34)"}"><span style="${text}; font-size: 18px">${d}</span></a><div class="today" style="display: none">Today</div></li>`
    }).join("")
    const map = lib.buildMap(dom(`<ul class="days" style="background-color: rgb(255, 255, 255)">${chips}</ul>`), { size: 10_000 })
    assert.ok(stateOf(map, WEEK[lang][4]).includes("pressed"), `${lang}: ${WEEK[lang].map((d) => `${d}:${stateOf(map, d)}`).join(" | ")}`)
    assert.ok(WEEK[lang].filter((_, i) => i !== 4).every((d) => !stateOf(map, d).length), lang)
  }
})
