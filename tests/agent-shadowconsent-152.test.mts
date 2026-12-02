// Round 152's real run (a hostel site's consent manager, its frame saved with the shadow roots): the cookie dialog is a
// light-DOM role="dialog" named «… cookies …»; its panel — «Enviar preferencias», «Aceptar todo» — is drawn in an open
// shadow root inside it. closest() stopped at the shadow boundary, so each button was its own «layer» with no cookie words,
// and «Enviar preferencias» was carded as the booking's press. The overlay and its words are now read across shadow roots:
// the controls carry layer «consent» (decision 44/47). Four scripts.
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

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-shadow-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  ;(globalThis as any).__buildMap = (await import(pathToFileURL(out).href)).buildMap
})

const W = {
  es: { name: "Sus opciones con respecto al uso de cookies en este sitio", send: "Enviar preferencias", all: "Aceptar todo", ads: "Cookies publicitarias", page: "Albergues en Lisboa", book: "Reservar" },
  en: { name: "Your choices regarding cookies on this site", send: "Submit preferences", all: "Accept all", ads: "Advertising cookies", page: "Hostels in Lisbon", book: "Book" },
  de: { name: "Ihre Auswahl zu Cookies auf dieser Website", send: "Einstellungen übermitteln", all: "Alle akzeptieren", ads: "Werbe-Cookies", page: "Hostels in Lissabon", book: "Buchen" },
  ja: { name: "このサイトでのクッキーの使用に関する選択", send: "設定を送信", all: "すべて受け入れる", ads: "広告クッキー", page: "リスボンのホステル", book: "予約する" }
} as const
type Lang = keyof typeof W

function shadowPage(lang: Lang): PageMap {
  const w = W[lang]
  const { document, window } = parseHTML(`<!doctype html><html><body><h1>${w.page}</h1><button id="bk">${w.book}</button><div id="dlg" role="dialog" aria-modal="true" aria-label="${w.name}"><div id="host"></div></div></body></html>`)
  const loc = new URL("https://hostels.example/lisboa/")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(window, "location", { configurable: true, get: () => loc })
  const sr = document.getElementById("host")!.attachShadow({ mode: "open" })
  sr.innerHTML = `<style>.x{color:red}</style><div class="wrapper"><p>${w.ads}</p><form><a role="button" href="#" data-button-key="submit">${w.send}</a><a role="button" href="#" data-button-key="accept_all">${w.all}</a></form></div>`
  ;(window as any).getComputedStyle = () => ({ display: "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "pointer", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)", position: "static" })
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement, CSS: { escape: (s: string) => s } })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  const rect = () => ({ top: 100, bottom: 140, left: 10, right: 80, width: 70, height: 40 })
  for (const el of [...document.querySelectorAll("*"), ...sr.querySelectorAll("*")]) (el as any).getBoundingClientRect = rect
  return (globalThis as any).__buildMap(document, {})
}

test("a consent layer drawn in a shadow root inside the dialog: its controls carry layer «consent», never the booking's press (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const m = shadowPage(lang)
    const send = m.items.find((i) => i.label === w.send)
    assert.ok(send, `${lang}: ${m.items.map((i) => i.label).join(" | ")}`)
    assert.equal(send!.where, "dialog", lang)
    assert.equal(send!.layer, "consent", lang)
    const v = classify({ tool: "click", id: send!.id } as ToolCall, { map: m, startHost: "hostels.example", request: "Book a hostel", confirmedHere: true, policy: { amazon: true }, booking: true, detailTyped: false, bookingPressed: false })
    assert.notEqual(`${v.cls}/${v.reason}`, "confirm/submit", lang)
    // The page's own booking button isn't in the layer.
    assert.notEqual(m.items.find((i) => i.label === w.book)?.layer, "consent", `${lang} the page's own button`)
  }
})
