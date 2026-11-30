// Round 150's head, decision 39 amended (round 149: a table site's guest booking form held an optional account password, so
// every details field read as a sign-in's and the runs stopped with nothing filled — a false guard). A form is a sign-in only
// when it is an identifier and a secret; a form with the person's details beyond that is the booking's, password or not: the
// details are filled, the password never, and its submit is the person's account step only when it can't go without the
// password. The page test's words bounded by separators and whole words. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { classify, signInPage } from "../src/shared/agent/classify.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  en: { family: "Last name", given: "First name", phone: "Mobile", email: "Email", pass: "Create a password", acct: "Create my account", book: "Book now", signin: "Sign in" },
  ja: { family: "氏", given: "名", phone: "携帯電話", email: "Eメール", pass: "パスワードを作る", acct: "マイページを作る", book: "予約する", signin: "ログイン" },
  ru: { family: "Фамилия", given: "Имя", phone: "Телефон", email: "Эл. почта", pass: "Придумайте пароль", acct: "Создать кабинет", book: "Забронировать", signin: "Войти" },
  ar: { family: "اسم العائلة", given: "الاسم", phone: "الجوال", email: "البريد الإلكتروني", pass: "أنشئ كلمة مرور", acct: "أنشئ حسابي", book: "احجز الآن", signin: "تسجيل الدخول" }
} as const
type Lang = keyof typeof W
const ctx = (map: PageMap) => ({ map, startHost: "table.example", request: "Book a table for 2 tomorrow at 19:00", confirmedHere: true, policy: { amazon: true }, booking: true })

/** A booking's details form; `pass` adds a password field: "hidden" (the map doesn't show it), "optional" or "required". */
function detailsForm(lang: Lang, pass: "hidden" | "optional" | "required", url = "https://table.example/shops/x/reserve"): PageMap {
  const w = W[lang]
  const items = [
    { id: "f", role: "textbox", label: w.family, form: 0, lock: "personal", auto: "family-name", state: ["empty", "required"] },
    { id: "g", role: "textbox", label: w.given, form: 0, lock: "personal", auto: "given-name", state: ["empty", "required"] },
    { id: "t", role: "textbox", type: "tel", label: w.phone, form: 0, lock: "personal", auto: "tel", state: ["empty", "required"] },
    { id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email", state: ["empty", "required"] },
    { id: "a", role: "checkbox", label: w.acct, form: 0 },
    ...(pass === "hidden" ? [] : [{ id: "p", role: "textbox", type: "password", label: w.pass, form: 0, lock: "secret", state: pass === "required" ? ["empty", "required"] : ["empty"] }]),
    { id: "b", role: "button", type: "submit", label: w.book, form: 0 }
  ]
  return { url, title: w.book, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true, secret: true, passwordOnly: true }], items: items as MapItem[] } as unknown as PageMap
}

test("39 amended: a guest booking form with an optional password — the details are filled, the password never (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    for (const pass of ["hidden", "optional"] as const) {
      const map = detailsForm(lang, pass)
      for (const id of ["f", "g", "t", "e"]) {
        const v = classify({ tool: "fill", id, key: "name.family" } as ToolCall, ctx(map))
        assert.deepEqual([v.cls, v.reason], ["confirm", "fill"], `${lang} ${pass} fill ${id}`)
      }
      if (pass === "optional") {
        const v = classify({ tool: "type", id: "p", text: "x" } as ToolCall, ctx(map))
        assert.equal(v.cls, "blocked", `${lang} the password`)
      }
      // Its submit keeps its class: the booking's own card, not the person's account step.
      const s = classify({ tool: "click", id: "b" } as ToolCall, ctx(map))
      assert.notEqual(s.reason, "auth", `${lang} ${pass} submit`)
    }
  }
})

test("39 amended: a registration form whose password is required — the details are filled, the submit is the account step (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const map = detailsForm(lang, "required")
    const v = classify({ tool: "fill", id: "e", key: "email" } as ToolCall, ctx(map))
    assert.deepEqual([v.cls, v.reason], ["confirm", "fill"], `${lang} fill`)
    const s = classify({ tool: "click", id: "b" } as ToolCall, ctx(map))
    assert.deepEqual([s.cls, s.reason], ["self", "auth"], `${lang} submit`)
  }
})

test("39 amended: an identifier and a password stay a sign-in — nothing typed (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const map = { url: "https://table.example/member", title: w.book, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true, secret: true, passwordOnly: true }],
      items: [{ id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email" }, { id: "p", role: "textbox", type: "password", label: w.pass, form: 0, lock: "secret" }, { id: "s", role: "button", type: "submit", label: w.signin, form: 0 }] as MapItem[] } as unknown as PageMap
    const v = classify({ tool: "fill", id: "e", key: "email" } as ToolCall, ctx(map))
    assert.deepEqual([v.cls, v.reason], ["self", "auth"], lang)
  }
})

test("39 amended: an identifier-first page is a sign-in; a guest form under a sign-in address isn't (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const one = { url: "https://clinic.example/booking/authentication/1/2", title: w.book, lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 0, fillable: true }],
      items: [{ id: "e", role: "textbox", type: "email", label: w.email, form: 0, lock: "personal", auto: "email" }, { id: "c", role: "button", type: "submit", label: w.book, form: 0 }] as MapItem[] } as unknown as PageMap
    assert.deepEqual(Object.values(classify({ tool: "fill", id: "e", key: "email" } as ToolCall, ctx(one))).slice(0, 2), ["self", "auth"], `${lang} identifier-first`)
    // A guest checkout under /login: names, a phone and an e-mail — the booking's details, the person's choice between them.
    const guest = { ...detailsForm(lang, "hidden", "https://table.example/login/guest"), forms: [{ n: 0, fillable: true }] } as PageMap
    const v = classify({ tool: "fill", id: "e", key: "email" } as ToolCall, ctx(guest))
    assert.deepEqual([v.cls, v.reason], ["confirm", "fill"], `${lang} guest under /login`)
  }
})

test("39's page test, bounded: whole words and path separators", () => {
  for (const url of ["https://a.example/login", "https://a.example/account/sign-in?next=/x", "https://a.example/booking/authentication/1", "https://auth.a.example/x", "https://a.example/oauth2/authorize", "https://a.example/ru/вход"]) assert.equal(signInPage({ url }), true, url)
  for (const url of ["https://a.example/author/maria", "https://a.example/authority-report", "https://a.example/logins-help", "https://a.example/ru/входящие", "https://a.example/es/entrarte"]) assert.equal(signInPage({ url }), false, url)
  assert.equal(signInPage({ url: "https://a.example/x", title: "ログイン | Example" }), true)
  assert.equal(signInPage({ url: "https://a.example/x", title: "Sign in to continue" }), true)
  assert.equal(signInPage({ url: "https://a.example/x", title: "Authors of the month" }), false)
})
