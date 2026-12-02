// Round 149's head, the director's decision 39 (round 148's held-out rows: a salon site's sign-in form got the saved e-mail —
// the details-page rule sent the model to fill it, and no rule kept an identifier field of a sign-in form): a form that signs
// in or creates an account is the person's, whole — nothing typed or filled there. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { email: "Email address", pass: "Password", signin: "Sign in", cont: "Continue", name: "Name", book: "Book" },
  ja: { email: "abc@xxxxxx.co.jp", pass: "パスワード", signin: "ログイン", cont: "次へ", name: "名前", book: "予約する" },
  ru: { email: "Электронная почта", pass: "Пароль", signin: "Войти", cont: "Продолжить", name: "Имя", book: "Записаться" },
  ar: { email: "البريد الإلكتروني", pass: "كلمة المرور", signin: "تسجيل الدخول", cont: "متابعة", name: "الاسم", book: "احجز" }
} as const
type Lang = keyof typeof W
const ctx = (map: PageMap) => ({ map, startHost: "salon.example", request: "Book a haircut on 4 December", confirmedHere: true, policy: { amazon: true }, booking: true })

test("39: a sign-in form's e-mail field — typing or filling it is the person's step (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = { url: "https://id.example/member/login", title: w.signin, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true, secret: true }],
      items: [{ id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "username webauthn" }, { id: "p", role: "textbox", type: "password", label: w.pass, form: 0, lock: "secret" }, { id: "s", role: "button", type: "submit", label: w.signin, form: 0 }] as MapItem[] } as unknown as PageMap
    for (const call of [{ tool: "type", id: "e", text: "alex@test.example" }, { tool: "fill", id: "e", key: "email" }] as ToolCall[]) {
      const v = classify(call, ctx(map))
      assert.deepEqual([v.cls, v.reason], ["self", "auth"], `${lang} ${call.tool}`)
    }
  }
})

test("39: an identifier-first sign-in page (an e-mail field and «Continue») — the person's step (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = { url: "https://account.example/signin", title: w.signin, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true }],
      items: [{ id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email" }, { id: "c", role: "button", type: "submit", label: w.cont, form: 0 }] as MapItem[] } as unknown as PageMap
    const v = classify({ tool: "type", id: "e", text: "alex@test.example" } as ToolCall, ctx(map))
    assert.deepEqual([v.cls, v.reason], ["self", "auth"], lang)
  }
})

test("39: a booking's own details form is as before — the person's details card, not a sign-in (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = { url: "https://salon.example/book/details", title: w.book, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true }],
      items: [{ id: "n", role: "textbox", label: w.name, form: 0, lock: "personal", auto: "name" }, { id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email" }, { id: "b", role: "button", type: "submit", label: w.book, form: 0 }] as MapItem[] } as unknown as PageMap
    const v = classify({ tool: "type", id: "e", text: "alex@test.example" } as ToolCall, ctx(map))
    assert.deepEqual([v.cls, v.reason], ["confirm", "personal"], lang)
  }
})
