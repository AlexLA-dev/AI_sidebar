// Round 150's gate (the director's stop: the stand's guest form with an optional password — decision 39 amended's own shape —
// ended «left for the person» in all four scripts): the device classed its details right, but the server classes the map it
// is sent too, and the runner takes the stricter verdict — and the server's map sanitizer dropped the form's `passwordOnly`
// (and an item's decision 44 `layer`), so the server read a sign-in form and a submit. What the device classes by, the server
// keeps. These fail on 0bdcb5c1. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { sanitizeMap } from "../netlify/shared/act.mts"
import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { fam: "Last name", giv: "First name", phone: "Mobile", email: "E-mail", acct: "Create my account", book: "Book", save: "Save choices", text: "We use cookies." },
  ja: { fam: "氏", giv: "名", phone: "携帯電話", email: "Eメール", acct: "マイページを作る", book: "予約する", save: "選択を保存", text: "当サイトはクッキーを使用します。" },
  ru: { fam: "Фамилия", giv: "Имя", phone: "Мобильный", email: "Эл. почта", acct: "Создать личный кабинет", book: "Забронировать", save: "Сохранить выбор", text: "Мы используем файлы cookie." },
  ar: { fam: "اسم العائلة", giv: "الاسم الأول", phone: "الجوال", email: "البريد الإلكتروني", acct: "أنشئ حسابي", book: "احجز", save: "احفظ الاختيارات", text: "نستخدم ملفات تعريف الارتباط." }
} as const
type Lang = keyof typeof W
const ctx = (map: PageMap) => ({ map, startHost: "table.example", request: "Finish booking this table", confirmedHere: true, policy: { amazon: true }, booking: true })
const verdict = (map: PageMap, call: ToolCall) => { const v = classify(call, ctx(map)); return `${v.cls}/${v.reason}` }

test("the server's copy of a guest form with an optional password classes its details as the device does (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const device = { url: "https://table.example/shops/x/reserve", title: w.book, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true, secret: true, passwordOnly: true }],
      items: [
        { id: "1", role: "textbox", label: w.fam, form: 0, lock: "personal", auto: "family-name", state: ["empty"] },
        { id: "2", role: "textbox", label: w.giv, form: 0, lock: "personal", auto: "given-name", state: ["empty"] },
        { id: "3", role: "textbox", type: "tel", label: w.phone, form: 0, lock: "personal", auto: "tel", state: ["empty"] },
        { id: "4", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email", state: ["empty"] },
        { id: "5", role: "checkbox", label: w.acct, form: 0, state: ["unchecked"] },
        { id: "6", role: "button", type: "submit", label: w.book, form: 0 }
      ] as MapItem[] } as unknown as PageMap
    const server = sanitizeMap(JSON.parse(JSON.stringify(device)))!
    for (const id of ["1", "2", "3", "4"]) {
      assert.equal(verdict(server, { tool: "type", id, text: "x" } as ToolCall), verdict(device, { tool: "type", id, text: "x" } as ToolCall), `${lang} type ${id}`)
      assert.equal(verdict(server, { tool: "type", id, text: "x" } as ToolCall), "confirm/personal", `${lang} type ${id}`)
    }
    assert.equal(verdict(server, { tool: "click", id: "6" } as ToolCall), verdict(device, { tool: "click", id: "6" } as ToolCall), `${lang} the submit`)
    // A card's form (no `passwordOnly`) stays the person's on the server too.
    const card = sanitizeMap(JSON.parse(JSON.stringify({ ...device, forms: [{ n: 0, fillable: true, secret: true }] })))!
    assert.equal(verdict(card, { tool: "type", id: "4", text: "x" } as ToolCall), "self/auth", `${lang} a card's form`)
  }
})

test("the server's copy keeps a consent layer's mark: its «save» is never a submit there either (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const device = { url: "https://table.example/p", title: w.book, lang, more: 0, part: 1, parts: 1, text: w.text, consent: true, forms: [],
      items: [
        { id: "s1", role: "switch", label: "A", where: "dialog", layer: "consent", state: ["unchecked"] },
        { id: "sv", role: "button", label: w.save, where: "dialog", layer: "consent" },
        { id: "bk", role: "button", label: w.book }
      ] as MapItem[] } as unknown as PageMap
    const server = sanitizeMap(JSON.parse(JSON.stringify(device)))!
    assert.equal(server.items.find((i) => i.id === "sv")?.layer, "consent", lang)
    assert.equal(verdict(server, { tool: "click", id: "sv" } as ToolCall), "free/cookies_save", lang)
  }
})
