// Round 150's real run (a hostel site, both new-head runs): its cookie layer is a frame of its own — the whole frame document
// is the layer, with no overlay inside it — so «Enviar Preferencias» was still carded as the booking's press. A frame whose
// whole document is a cookie layer marks its controls «consent»; a booking widget's frame with a cookie line doesn't. Four
// scripts.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"
import type { MapItem } from "../src/shared/agent/types.ts"

let frameConsent: (d: Document, inside: MapItem[]) => boolean
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-frameconsent-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { frameConsent } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "map.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  frameConsent = (await import(pathToFileURL(out).href)).frameConsent
})

const W = {
  es: { head: "Cookies y tecnologías relacionadas en este sitio", reject: "Rechazar todo", accept: "Aceptar Todo", save: "Enviar Preferencias", day: "Vie 4 dic", slot: "19:00", name: "Nombre" },
  de: { head: "Cookies und ähnliche Technologien auf dieser Website", reject: "Alle ablehnen", accept: "Alle akzeptieren", save: "Auswahl speichern", day: "Fr. 4. Dez.", slot: "19:00", name: "Name" },
  ja: { head: "このサイトのクッキーについて", reject: "すべて拒否", accept: "すべて許可", save: "選択を保存", day: "12月4日(金)", slot: "19:00", name: "お名前" },
  ru: { head: "Файлы cookie на этом сайте", reject: "Отклонить все", accept: "Принять все", save: "Сохранить выбор", day: "Пт, 4 дек.", slot: "19:00", name: "Имя" }
} as const
type Lang = keyof typeof W
const docOf = (html: string) => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document as unknown as Document
const it = (label: string, extra: Partial<MapItem> = {}) => ({ id: label, role: "button", label, ...extra }) as MapItem

test("a frame whose whole document is a cookie layer is consent (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const d = docOf(`<h2>${w.head}</h2><p>…</p><button>${w.save}</button><button>${w.accept}</button>`)
    assert.equal(frameConsent(d, [it(w.save), it(w.accept)]), true, lang)
    const r = docOf(`<h2>${w.head}</h2><button>${w.reject}</button><button>${w.save}</button>`)
    assert.equal(frameConsent(r, [it(w.reject), it(w.save)]), true, `${lang} with a refusal`)
  }
})

test("a booking widget's frame with a cookie line is not (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    // Days and times in it, or the person's fields: the task's own.
    const widget = docOf(`<p>${w.head}</p><button>${w.day}</button><button>${w.slot}</button><button>${w.accept}</button>`)
    assert.equal(frameConsent(widget, [it(w.day), it(w.slot), it(w.accept)]), false, `${lang} days and times`)
    const details = docOf(`<p>${w.head}</p><input><button>${w.accept}</button>`)
    assert.equal(frameConsent(details, [it(w.name, { role: "textbox", lock: "personal" }), it(w.accept)]), false, `${lang} fields`)
    // Cookies only in a long page's footer.
    const long = docOf(`<h1>Menu</h1><p>${"Lorem ipsum dolor sit amet. ".repeat(40)}</p><footer>${w.head}</footer><button>${w.accept}</button>`)
    assert.equal(frameConsent(long, [it(w.accept)]), false, `${lang} a footer line`)
    // No accept or refusal among its controls.
    const plain = docOf(`<h2>${w.head}</h2><button>OK</button>`)
    assert.equal(frameConsent(plain, [it("Details")]), false, `${lang} no accept or refusal`)
  }
})
