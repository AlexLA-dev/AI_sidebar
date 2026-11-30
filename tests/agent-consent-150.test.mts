// Round 150's head, the director's decision 44 (round 149: a hostel site's cookie layer «Enviar Preferencias» and a restaurant
// guide's TCF layer «Auswahl bestätigen» were carded as the booking's press): a control inside a cookie or consent layer is
// consent, whatever its word says — never a submit, never the booking's card, never the plan's. The device refuses optional
// cookies itself, and saves the layer's choices itself only when every optional toggle shows off; otherwise the person's
// cookie card. A toggle switched off is free, switched on the person's. Four scripts.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"
import { classify } from "../src/shared/agent/classify.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

function domMap(html: string, url = "https://stay.example/hostels/lisbon"): PageMap {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL(url)
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(document, "baseURI", { configurable: true, get: () => url })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: el.tagName === "BODY" ? "rgb(255, 255, 255)" : "rgba(0, 0, 0, 0)", position: get("position") ?? "static", zIndex: "auto" }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 80, width: 70, height: 40 })
  return (globalThis as any).__buildMap(document, {})
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-consent-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

const W = {
  es: { text: "Por favor, elige si este sitio puede utilizar cookies.", func: "Cookies Funcionales", ads: "Cookies publicitarias", save: "Enviar Preferencias", accept: "Aceptar Todo", reject: "Rechazar todo", book: "Reservar", name: "Nombre" },
  de: { text: "Anbieter bitten um Ihre Einwilligung. Berechtigtes Interesse (46 Anbieter).", func: "Einwilligung (138 Anbieter)", ads: "Berechtigtes Interesse (46 Anbieter)", save: "Auswahl bestätigen", accept: "Alle akzeptieren", reject: "Alle ablehnen", book: "Reservieren", name: "Name" },
  ja: { text: "このサイトはクッキーを使用します。", func: "機能性クッキー", ads: "広告クッキー", save: "設定を保存", accept: "すべて許可", reject: "すべて拒否", book: "予約する", name: "お名前" },
  ru: { text: "Мы используем файлы cookie.", func: "Функциональные cookie", ads: "Рекламные cookie", save: "Сохранить настройки", accept: "Принять все", reject: "Отклонить все", book: "Забронировать", name: "Имя" }
} as const
type Lang = keyof typeof W
const ctx = (map: PageMap) => ({ map, startHost: "stay.example", request: "Book 2 nights for 2 adults", confirmedHere: true, policy: { amazon: true }, booking: true })

/** A booking page under a consent layer: two toggles (`on` names the ones switched on), save, accept; the booking's press under it. */
function layered(lang: Lang, on: Array<"func" | "ads"> = [], withReject = false): PageMap {
  const w = W[lang]
  const box = (k: "func" | "ads") => `<div role="switch" tabindex="0" aria-checked="${on.includes(k)}">${w[k]}</div>`
  return domMap(`<main><form><button type="submit">${w.book}</button></form></main>
    <div role="dialog" aria-modal="true"><p>${w.text}</p>${box("func")}${box("ads")}<button>${w.save}</button><button>${w.accept}</button>${withReject ? `<button>${w.reject}</button>` : ""}</div>`)
}
const by = (map: PageMap, label: string) => map.items.find((i) => i.label.trim() === label)!
const cls = (map: PageMap, label: string) => {
  const v = classify({ tool: "click", id: by(map, label).id } as ToolCall, ctx(map))
  return `${v.cls}/${v.reason}`
}

test("44: the layer's controls carry layer «consent»; the booking's press under it doesn't (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const map = layered(lang)
    const w = W[lang]
    for (const l of [w.save, w.accept]) assert.equal(by(map, l)?.layer, "consent", `${lang} ${l}`)
    assert.equal(by(map, w.book)?.layer, undefined, `${lang} the booking's press`)
  }
})

test("44 (b): «save my choices» with every optional toggle off — the device's own; with one on — the person's cookie choice (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    assert.equal(cls(layered(lang), w.save), "free/cookies_save", `${lang} all off`)
    assert.equal(cls(layered(lang, ["ads"]), w.save), "self/cookies_choice", `${lang} one on by default`)
    // Never a submit, never the booking's card.
    for (const on of [[], ["func"]] as Array<Array<"func" | "ads">>) assert.ok(!/^confirm\//.test(cls(layered(lang, on), w.save)), `${lang} ${on}`)
  }
})

test("44 (a, b): accept is the person's, reject the device's; a toggle switched off is free, switched on the person's (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = layered(lang, ["ads"], true)
    assert.equal(cls(map, w.accept), "self/cookies_accept", `${lang} accept`)
    assert.equal(cls(map, w.reject), "free/cookies_reject", `${lang} reject`)
    const toggles = map.items.filter((i) => i.layer === "consent" && i.role === "switch")
    assert.equal(toggles.length, 2, lang)
    const verdicts = toggles.map((t) => { const v = classify({ tool: "click", id: t.id } as ToolCall, ctx(map)); return `${v.cls}/${v.reason}` }).sort()
    assert.deepEqual(verdicts, ["free/cookies_off", "self/cookies_on"], lang)
  }
})

test("44: a booking dialog that mentions cookies but holds the booking's fields is the task's, not a consent layer (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = domMap(`<div role="dialog" aria-modal="true"><p>${w.text}</p><form><label>${w.name} <input name="name" autocomplete="name"></label><button type="submit">${w.book}</button></form></div>`)
    assert.equal(by(map, w.book)?.layer, undefined, lang)
    assert.match(cls(map, w.book), /^confirm\//, lang)
  }
})
