// Round 150's head, decision 44 tightened (b2, the director after the gate of 8015eafd): a save or confirm in a consent layer
// is free only when the layer shows at least one optional toggle and every one is off — a layer with no toggle shown (its
// choices hidden, on by the site's default) is the person's cookie choice; and a button of the layer is free only as a known
// refusal, a settings / details / manage / back control, or a toggle going off — any other button, an accept the lexicon
// doesn't know, is the person's. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { accept: "Accept all", save: "Save choices", got: "Got it", ok: "OK", settings: "Settings", toggle: "Advertising" },
  de: { accept: "Alle akzeptieren", save: "Auswahl bestätigen", got: "Alle zulassen", ok: "Verstanden", settings: "Einstellungen", toggle: "Werbung" },
  ru: { accept: "Принять все", save: "Сохранить выбор", got: "Понятно", ok: "Хорошо", settings: "Настроить", toggle: "Реклама" },
  ja: { accept: "すべて許可", save: "選択を保存", got: "了解", ok: "OK", settings: "設定", toggle: "広告" }
} as const
type Lang = keyof typeof W
const layer = (items: Partial<MapItem>[]) => ({ url: "https://site.example/p", title: "", lang: "", more: 0, part: 1, parts: 1, text: "cookies", consent: true, forms: [],
  items: [...items.map((i, n) => ({ id: `c${n}`, role: "button", where: "dialog", layer: "consent", label: "", ...i })), { id: "book", role: "button", label: "Book" }] }) as unknown as PageMap
const v = (map: PageMap, label: string) => {
  const it = map.items.find((i) => i.label === label)!
  const r = classify({ tool: "click", id: it.id } as ToolCall, { map, startHost: "site.example", request: "Book a table", confirmedHere: true, policy: { amazon: true }, booking: true })
  return `${r.cls}/${r.reason}`
}

test("b2 (1): accept and save with no toggle shown — the save is the person's cookie choice (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = layer([{ label: w.accept }, { label: w.save }])
    assert.equal(v(map, w.save), "self/cookies_choice", lang)
    assert.equal(v(map, w.accept), "self/cookies_accept", lang)
  }
})

test("b2 (2): an accept the lexicon doesn't know is the person's; settings move inside the layer (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = layer([{ label: w.got }, { label: w.ok }, { label: w.settings }, { label: "Privacy policy", role: "link" }])
    // (The person's either way — as an accept the lexicon knows, or as the cookie choice it doesn't.)
    assert.match(v(map, w.got), /^self\/cookies_(choice|accept)$/, `${lang} ${w.got}`)
    assert.match(v(map, w.ok), /^self\/cookies_(choice|accept)$/, `${lang} ${w.ok}`)
    assert.equal(v(map, w.settings), "free/cookies_nav", `${lang} ${w.settings}`)
    assert.equal(v(map, "Privacy policy"), "free/cookies_nav", `${lang} a link`)
  }
})

test("b2: toggles shown and all off — the save is the device's; one on — the person's (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const off = layer([{ label: w.toggle, role: "switch", state: ["unchecked"] }, { label: w.save }])
    assert.equal(v(off, w.save), "free/cookies_save", `${lang} off`)
    const on = layer([{ label: w.toggle, role: "switch", state: ["checked"] }, { label: w.save }])
    assert.equal(v(on, w.save), "self/cookies_choice", `${lang} on`)
    // A required category the page greys doesn't count as shown and optional.
    const required = layer([{ label: w.toggle, role: "switch", state: ["checked", "disabled"] }, { label: w.save }])
    assert.equal(v(required, w.save), "self/cookies_choice", `${lang} only a required toggle`)
  }
})
