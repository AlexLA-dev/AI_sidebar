// Round 150's head, the cause of a salon marketplace's last step in round 149, from its corpus (ours, both): the day's times
// in its mobile picker are plain <div>s with their own fill — no role, no pointer, a framework's own click handler — so the map
// read no time at all; and its staff choices are radio inputs styled away inside their <label>s, judged «unavailable» by the
// hidden input's own look. Now: a short box whose words are one time, drawn as a box of its own in a row of such boxes, is a
// slot control; an input inside a <label> looks like its label. Four scripts.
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
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://salon.example/book")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: get("opacity") ?? "1", pointerEvents: "auto", cursor: get("cursor") ?? "auto", textDecorationLine: "none", color: get("color") ?? "rgb(20, 20, 20)", backgroundColor: get("background") ?? "rgba(0, 0, 0, 0)", ...Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((s) => [[`border${s}Width`, "0px"], [`border${s}Style`, "none"]])) }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 80, width: 70, height: 40 })
  return (globalThis as any).__buildMap(document, {})
}
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-slotbox-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

const DAY = { fr: "Lundi 30 novembre", de: "Montag, 30. November", ja: "11月30日(月)", ru: "Понедельник, 30 ноября" } as const

test("a row of time boxes drawn with their own fill — slot controls, the times the page shows (four scripts)", () => {
  for (const [lang, day] of Object.entries(DAY)) {
    const map = domMap(`<div><span>${day}</span></div><div class="items">${["10:00", "10:30", "11:00"].map((t) => `<div class="item" style="background:rgb(247, 247, 247)"><span>${t}</span></div>`).join("")}</div>`)
    const times = map.items.filter((i) => /^\d\d:\d\d$/.test(i.label))
    assert.deepEqual(times.map((i) => [i.role, i.label]), [["button", "10:00"], ["button", "10:30"], ["button", "11:00"]], lang)
  }
})

test("not slots: a lone time in running text, opening hours, a time with no box of its own", () => {
  const map = domMap(`<p>Ouvert de <span>10:00</span> à <span>19:00</span></p><div><span>10:00 – 19:00</span></div><div><div>09:00</div><div>09:30</div></div>`)
  assert.equal(map.items.filter((i) => /\d\d:\d\d/.test(i.label)).length, 0, JSON.stringify(map.items.map((i) => i.label)))
})

test("a staff choice — a radio styled away inside its label — isn't «unavailable» by the hidden input's look (four scripts)", () => {
  for (const [lang, names] of Object.entries({ fr: ["Sans préférence", "Miki"], de: ["Egal", "Anna"], ja: ["指名なし", "佐藤"], ru: ["Любой мастер", "Анна"] })) {
    const map = domMap(names.map((n) => `<label><input type="radio" name="staff" style="opacity:0;color:rgb(250, 250, 250)"><span>${n}</span></label>`).join(""))
    const radios = map.items.filter((i) => i.role === "radio")
    assert.deepEqual(radios.map((i) => i.label), names, lang)
    for (const r of radios) assert.ok(!(r.state ?? []).includes("unavailable"), `${lang} ${r.label} ${r.state}`)
  }
})
