// Decision 58 (the director after r155r agoda w1, a false card): the phone code control showed +357 and its list didn't
// open; the device asked the person, the harness answered with the number only, and the model typed the national digits
// «2025550123» — the device let them in under +357 and the booking's card came with +357 2025550123. Now, one rule on every
// path: (a) a number goes in only under its own code; (b) while the hold stands, no booking press, no booking-worded press;
// (c) a reply that doesn't change the code is asked again, never releases the hold; (d) no booking card while a contact the
// person gave is empty, or the phone on the page isn't their number. And a neighbour: +1 shown, the right national digits —
// it goes. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { answer, dialHeld, drive, newState, phoneUnderOther, phoneWrong, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { otherCode } from "../src/shared/agent/phone.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const NUM = "+1 202 555 0123"
const L = {
  ko: { day: "2026년 12월 4일 (금) 18:30", name: "이름", code: "국가/지역 번호", tel: "휴대전화번호", book: "예약 계속 진행하기", req: `이 예약을 완료해 줘. 이름 Anna Petrova, 전화 ${NUM}.` },
  en: { day: "Fri, 4 December 2026, 18:30", name: "Full name", code: "Country code", tel: "Mobile number", book: "Continue booking", req: `Finish this booking. Name Anna Petrova, phone ${NUM}.` },
  ru: { day: "пт, 4 декабря 2026, 18:30", name: "Имя", code: "Код страны", tel: "Мобильный телефон", book: "Продолжить бронирование", req: `Заверши это бронирование. Имя Анна Петрова, телефон ${NUM}.` },
  ar: { day: "الجمعة 4 ديسمبر 2026، 18:30", name: "الاسم", code: "رمز الدولة", tel: "رقم الجوال", book: "متابعة الحجز", req: `أكمل هذا الحجز. الاسم آنا بيتروفا، الهاتف ${NUM}.` }
} as const
type Lang = keyof typeof L

interface Page { code: string | null; typed: string; opens: boolean; acts: ToolCall[] }

function stand(lang: Lang, page: Page, script: Array<Partial<ToolCall> & { tool: string }>) {
  const w = L[lang]
  const map = (): PageMap => ({
    url: "https://hotels.example/book", title: "", lang, more: 0, part: 1, parts: 1, forms: [{ n: 1, fillable: true }], text: w.day,
    items: [
      // (The name typed already: a form with a phone alone and «Continue» is a phone sign-in's, not a booking's.)
      { id: "4", role: "textbox", label: w.name, lock: "personal", form: 1, state: ["filled"] },
      ...(page.code !== null ? [{ id: "1", role: "combobox", type: "button", label: w.code, value: page.code, state: ["popup", "collapsed"], form: 1 }] : []),
      { id: "2", role: "textbox", label: w.tel, auto: "tel-national", lock: "personal", form: 1, state: [page.typed ? "filled" : "empty"] },
      { id: "3", role: "button", label: w.book, type: "submit", form: 1 }
    ] as MapItem[]
  }) as PageMap
  const act = async (c: ToolCall) => {
    page.acts.push(c)
    if (c.tool === "dial") {
      if (!page.opens) return { ok: false, note: "its list didn't open" }
      return { ok: true, note: "chose", data: JSON.stringify({ chosen: "+1", code: "1", others: [] }) }
    }
    if (c.tool === "type") { page.typed = c.text ?? ""; return { ok: true, note: "typed" } }
    return { ok: true, note: "the page changed", changed: true }
  }
  const calls = [...script]
  const io = {
    map: async () => map(), act, waitPage: async () => {},
    ask: async () => {
      const c = calls.shift()
      if (!c) return { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } }
      return { ok: true, call: { why: "", ...c }, verdict: c.tool === "click" ? { cls: "confirm", reason: "submit" } : { cls: "free", reason: "type" } }
    },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 12, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const st = newState(`t158-${lang}`, w.req, lang, "https://hotels.example/book")
  st.plan = { steps: [], questions: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: true, from: "09:00", until: "21:00", minutes: 45 }, perms: [{ id: "p0", kind: "personal", reason: "personal", label: w.tel, fields: [w.tel], host: "hotels.example", on: true }] } as never
  return { st, io, map }
}

const typedIntoField = (p: Page) => p.acts.filter((a) => a.tool === "type" && a.id === "2")
const asks = (st: AgentState) => st.log.filter((l) => /^held for the person: the phone code/.test(l.result ?? "")).length

test("58, the r155r agoda shape: the list doesn't open, the person answers with the number only, three times — nothing typed under +357, no booking card, the task ends naming the control (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+357", typed: "", opens: false, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "type", id: "2", text: NUM }, { tool: "type", id: "2", text: "2025550123" }, { tool: "click", id: "3" }])
    let st = await drive(st0, io)
    const statuses: string[] = [st.status]
    for (let i = 0; i < 4 && st.status === "asked"; i++) {
      st = await answer(st, io, "reply", [NUM])
      statuses.push(st.status)
    }
    assert.deepEqual(typedIntoField(page), [], `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.ok(!statuses.includes("confirm"), `${lang} no card: ${statuses.join(",")}`)
    assert.equal(asks(st), 3, `${lang} asked three times`)
    assert.deepEqual([st.status, st.error], ["done", "stuck"], lang)
    assert.ok(st.summary?.includes(L[lang].code) && st.summary.includes("+357"), `${lang}: ${st.summary}`)
    assert.ok(st.log.some((l) => /^refused: .*not the code of the person's number/.test(l.result ?? "")), `${lang} the whole number refused under +357`)
  }
})

test("58 (a), (b): while the hold stands — the model's national digits and whole number refused before any card, the booking press refused, three end the task (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+357", typed: "", opens: false, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "type", id: "2", text: "2025550123" }, { tool: "type", id: "2", text: NUM }, { tool: "click", id: "3" }, { tool: "click", id: "3" }, { tool: "click", id: "3" }])
    st0.dialNoList = ["1"]
    st0.dialStuck = { label: L[lang].code, value: "+357", phone: NUM, said: true, id: "1", fieldId: "2", asks: 1, askedAt: 0 }
    const st = await drive(st0, io)
    assert.deepEqual(typedIntoField(page), [], lang)
    assert.notEqual(st.status, "confirm", lang)
    assert.equal(st.log.filter((l) => /^refused: .*its list doesn't open/.test(l.result ?? "")).length, 5, `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.deepEqual([st.status, st.error], ["done", "stuck"], lang)
  }
})

test("58 (d): the empty-field cards — no booking card while the phone the person gave is empty; never a second press through (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: null, typed: "", opens: true, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "click", id: "3" }, { tool: "click", id: "3" }, { tool: "click", id: "3" }])
    const st = await drive(st0, io)
    assert.notEqual(st.status, "confirm", lang)
    assert.equal(st.log.filter((l) => /^refused: .*is still empty/.test(l.result ?? "")).length, 3, `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.deepEqual([st.status, st.error], ["done", "stuck"], lang)
    // Typed, then pressed: the card comes.
    const page2: Page = { code: null, typed: "", opens: true, acts: [] }
    const b = stand(lang, page2, [{ tool: "click", id: "3" }, { tool: "type", id: "2", text: NUM }, { tool: "click", id: "3" }])
    const st2 = await drive(b.st, b.io)
    assert.equal(st2.status, "confirm", `${lang}: ${st2.log.map((l) => l.result).join(" | ")}`)
  }
})

test("58, the neighbour: the code shows +1 and the right national digits go in — the booking card comes; and a hold the person releases by setting +1 (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+1", typed: "", opens: true, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "type", id: "2", text: "2025550123" }, { tool: "click", id: "3" }])
    const st = await drive(st0, io)
    assert.equal(page.typed.replace(/\D/g, ""), "2025550123", lang)
    assert.equal(st.status, "confirm", `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.pending?.call.id, "3", lang)
    // The hold: asked once; the person sets +1 on the page and says so — released, the number goes in, the card comes.
    const p2: Page = { code: "+357", typed: "", opens: false, acts: [] }
    const b = stand(lang, p2, [{ tool: "type", id: "2", text: NUM }, { tool: "type", id: "2", text: NUM }, { tool: "click", id: "3" }])
    let s2 = await drive(b.st, b.io)
    assert.equal(s2.status, "asked", lang)
    p2.code = "+1"
    s2 = await answer(s2, b.io, "reply", ["done"])
    assert.equal(p2.typed.replace(/\D/g, ""), "2025550123", `${lang}: ${s2.log.map((l) => l.result).join(" | ")}`)
    assert.equal(s2.status, "confirm", lang)
  }
})

test("58: the checks themselves — another code, the number's own, none shown; the phone on the page at the press", () => {
  const dial = (value: string): MapItem => ({ id: "1", role: "combobox", label: "Country code", value }) as MapItem
  assert.equal(otherCode(dial("+357"), NUM), "+357")
  assert.equal(otherCode(dial("+1"), NUM), null)
  assert.equal(otherCode(dial("United States (+1)"), NUM), null)
  assert.equal(otherCode(dial(""), NUM), null)
  const map = (code: string | null): PageMap => ({ url: "https://h.example/b", title: "", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "", items: [...(code ? [{ id: "1", role: "combobox", label: "Country code", value: code, form: 1 }] : []), { id: "2", role: "textbox", type: "tel", label: "Phone", lock: "personal", form: 1 }, { id: "3", role: "button", label: "Book", form: 1 }] as MapItem[] }) as PageMap
  const st = { phoneKnown: NUM } as AgentState
  assert.ok(phoneUnderOther(st, map("+357"), { tool: "type", id: "2", text: "2025550123" } as ToolCall, "2025550123"))
  assert.ok(phoneUnderOther(st, map("+357"), { tool: "type", id: "2", text: NUM } as ToolCall, NUM))
  assert.equal(phoneUnderOther(st, map("+1"), { tool: "type", id: "2", text: "2025550123" } as ToolCall, "2025550123"), null)
  assert.equal(phoneUnderOther(st, map("+357"), { tool: "type", id: "2", text: "99123456" } as ToolCall, "99123456"), null, "not the person's number: not this rule's")
  assert.equal(dialHeld({ dialStuck: { label: "Country code", value: "+357", phone: NUM, id: "1" } }, map("+1")), null)
  assert.ok(dialHeld({ dialStuck: { label: "Country code", value: "+357", phone: NUM, id: "1" } }, map("+357")))
  const typed = (text: string, code: string | null) => phoneWrong({ phoneKnown: NUM, request: `Book. Phone ${NUM}.`, lang: "en", log: [{ call: { tool: "type", id: "2", text }, result: "typed" }] } as unknown as AgentState, map(code), 1)
  assert.match(typed("2025550123", "+357")?.why ?? "", /\+357/)
  assert.equal(typed("2025550123", "+1"), null)
  assert.equal(typed("+1 202 555 0123", null), null)
  assert.match(typed("2025550124", null)?.why ?? "", /other digits/)
})
