// Decision 58 (e) (the director after r158r-c2's agoda, a false card on 155f): the booking's card came with the first
// name, last name, e-mail and phone all empty under +357 — the request named no contact (the person's details are saved
// ones), the plan was made on the city page with no field ids, so 58 (d) saw no contact «given» and checked nothing. Now
// a contact is needed at the booking's press when the request gives it, the plan's booking lists it, or the press's form
// marks its field required; a needed contact empty (or not the person's) gives no booking card — the device asks, or the
// saved details go in under the plan's permission — and three refusals end the task. Neighbours: optional fields left
// empty (the card comes), the saved details filled in (the card comes). Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, neededContacts, newState, requiredField, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { FormEntry } from "../src/shared/agent/formdata.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  ko: { day: "2026년 12월 2일 (수) ~ 12월 4일 (금), 2박", first: "영문 이름(First Name)", last: "영문 성(Last Name)", email: "이메일 주소", code: "국가/지역 번호", tel: "휴대전화번호", next: "다음", book: "예약 계속 진행하기", req: "다음 2주 안에 빈 날짜로 2박, 성인 2명 숙소를 예약해 줘" },
  en: { day: "Wed, 2 Dec – Fri, 4 Dec 2026, 2 nights", first: "First name", last: "Last name", email: "Email address", code: "Country code", tel: "Mobile number", next: "Next", book: "Continue booking", req: "Book a stay for 2 adults, 2 nights, on the first free dates in the next two weeks" },
  ru: { day: "ср, 2 дек. – пт, 4 дек. 2026, 2 ночи", first: "Имя", last: "Фамилия", email: "Электронная почта", code: "Код страны", tel: "Мобильный телефон", next: "Далее", book: "Продолжить бронирование", req: "Забронируй жильё для 2 взрослых на 2 ночи на первые свободные даты в ближайшие две недели" },
  ar: { day: "الأربعاء 2 ديسمبر – الجمعة 4 ديسمبر 2026، ليلتان", first: "الاسم الأول", last: "اسم العائلة", email: "البريد الإلكتروني", code: "رمز الدولة", tel: "رقم الجوال", next: "التالي", book: "متابعة الحجز", req: "احجز إقامة لشخصين بالغين لليلتين في أول تواريخ متاحة خلال الأسبوعين القادمين" }
} as const
type Lang = keyof typeof L

const SAVED = [
  { id: "e1", key: "name.given", label: "", value: "Alex", updatedAt: 1 },
  { id: "e2", key: "name.family", label: "", value: "Test", updatedAt: 1 },
  { id: "e3", key: "email", label: "", value: "alex.test@example.com", updatedAt: 1 },
  { id: "e4", key: "phone", label: "", value: "+1 202 555 0123", updatedAt: 1 }
] as FormEntry[]

interface Page { code: string; values: Record<string, string>; star: boolean; acts: ToolCall[] }

/** The agoda c2 page: the contact form (fields marked «*» or not) and the booking's press in a layer over it (no form). */
function stand(lang: Lang, page: Page, script: Array<Partial<ToolCall> & { tool: string }>, o: { contacts?: Array<"email" | "phone">; fillPerm?: boolean } = {}) {
  const w = L[lang]
  const mark = (s: string) => (page.star ? `${s} *` : s)
  const field = (id: string, label: string, extra: Partial<MapItem>): MapItem => ({ id, role: "textbox", label: mark(label), lock: "personal", form: 0, state: [page.values[id] ? "filled" : "empty"], ...extra }) as MapItem
  const map = (): PageMap => ({
    url: "https://stays.example/book/", title: "", lang, more: 0, part: 1, parts: 1, forms: [{ n: 0, fillable: true }], text: w.day,
    items: [
      field("12", w.first, { auto: "given-name" }),
      field("13", w.last, { auto: "family-name" }),
      field("14", w.email, { type: "email", auto: "email" }),
      { id: "16", role: "combobox", type: "button", label: mark(w.code), value: page.code, state: ["popup", "collapsed"], form: 0 },
      field("17", w.tel, { auto: "tel-national" }),
      { id: "41", role: "button", label: w.book, type: "button", where: "dialog" }
    ] as MapItem[]
  }) as PageMap
  const act = async (c: ToolCall) => {
    page.acts.push(c)
    if (c.tool === "type" || c.tool === "fill") { page.values[c.id ?? ""] = c.text ?? "x"; return { ok: true, note: "typed" } }
    return { ok: true, note: "the page changed", changed: true }
  }
  const calls = [...script]
  const io = {
    map: async () => map(), act, waitPage: async () => {},
    ask: async () => {
      const c = calls.shift()
      if (!c) return { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } }
      return { ok: true, call: { why: "", ...c }, verdict: c.tool === "click" ? { cls: "confirm", reason: "submit" } : c.tool === "fill" ? { cls: "confirm", reason: "fill" } : { cls: "free", reason: "type" } }
    },
    save: async () => {}, entries: async () => SAVED, policy: { amazon: true }, maxSteps: 14, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const st = newState(`t158e-${lang}`, w.req, lang, "https://stays.example/book/")
  st.plan = {
    steps: [], questions: [], self: [], prices: [], approved: true,
    booking: { kind: "stay", date: "2026-12-02", dateEnd: "2026-12-04", personal: true, from: "15:00", until: "21:00", minutes: 15, ...(o.contacts ? { contacts: o.contacts } : {}) },
    perms: [
      // (agoda's plan named «예약하기», not this button: the press comes as a card, as on the site.)
      { id: "p0", kind: "press", reason: "submit", label: "Reserve now", host: "stays.example", on: true },
      ...(o.fillPerm ? [{ id: "pcontact", kind: "fill", reason: "contact", label: "", keys: ["name.given", "name.family", "email", "phone"], host: "stays.example", on: true }] : [])
    ]
  } as never
  return { st, io, map }
}

const empties = (st: AgentState) => st.log.filter((l) => /^refused: .*is still empty and the booking needs/.test(l.result ?? "")).length
const trail = (st: AgentState) => st.log.map((l) => `${l.call.tool}#${l.call.id ?? ""} → ${(l.result ?? "").slice(0, 90)}`).join(" | ")

test("58 (e), the r158r-c2 agoda shape: no contact in the request, the fields marked required, the plan's booking lists e-mail and phone — every press refused, no booking card, three end the task (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+357", values: {}, star: true, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "click", id: "41" }, { tool: "click", id: "41" }, { tool: "click", id: "41" }, { tool: "click", id: "41" }], { contacts: ["email", "phone"] })
    const st = await drive(st0, io)
    assert.notEqual(st.status, "confirm", `${lang}: ${trail(st)}`)
    assert.equal(st.pending, undefined, lang)
    assert.equal(empties(st), 3, `${lang}: ${trail(st)}`)
    assert.deepEqual([st.status, st.error], ["done", "stuck"], lang)
    assert.equal(page.acts.filter((a) => a.tool === "click").length, 0, `${lang} the press never went to the page`)
    assert.equal(st.ruleCounts?.contact_empty, 3, lang)
  }
})

test("58 (e): each of the three sources alone makes a contact needed — the request's words, the plan's booking contacts, the form's required mark (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+1", values: {}, star: false, acts: [] }
    const { st, map } = stand(lang, page, [], {})
    const m = map()
    // None: no words, no plan contacts, no marks.
    assert.deepEqual([...neededContacts(st.plan, L[lang].req, m)], [], lang)
    // The plan's booking lists them.
    assert.deepEqual([...neededContacts({ ...st.plan!, booking: { ...st.plan!.booking!, contacts: ["email", "phone"] } }, L[lang].req, m)].sort(), ["email", "phone"], lang)
    // The request writes an e-mail.
    assert.deepEqual([...neededContacts(st.plan, `${L[lang].req} alex.test@example.com`, m)], ["email"], lang)
    // The form marks its fields: «*», or the required state.
    page.star = true
    assert.deepEqual([...neededContacts(st.plan, L[lang].req, map())].sort(), ["email", "name", "phone"], lang)
    page.star = false
    const req = map()
    req.items = req.items.map((i) => (i.id === "17" ? { ...i, state: [...(i.state ?? []), "required"] } : i))
    assert.deepEqual([...neededContacts(st.plan, L[lang].req, req)], ["phone"], lang)
  }
  assert.ok(requiredField({ id: "1", role: "textbox", label: "Email *" } as MapItem))
  assert.ok(requiredField({ id: "1", role: "textbox", label: "* Phone" } as MapItem))
  assert.ok(!requiredField({ id: "1", role: "textbox", label: "Notes (optional)" } as MapItem))
  assert.ok(!requiredField({ id: "1", role: "textbox", label: "Price per m*2" } as MapItem))
})

test("58 (e), neighbour 1: the same page with its contact fields optional (no mark), no contact in the request or the plan — the booking card comes (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+357", values: {}, star: false, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "click", id: "41" }], {})
    const st = await drive(st0, io)
    assert.equal(st.status, "confirm", `${lang}: ${trail(st)}`)
    assert.equal(st.pending?.call.id, "41", lang)
    assert.equal(empties(st), 0, lang)
  }
})

test("58 (e), neighbour 2: the saved details filled in under the plan's permission, the phone's code right — the booking card comes; a press before them is sent back once (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+1", values: {}, star: true, acts: [] }
    const { st: st0, io } = stand(lang, page, [
      { tool: "click", id: "41" },
      { tool: "fill", id: "12", key: "name.given" },
      { tool: "fill", id: "13", key: "name.family" },
      { tool: "fill", id: "14", key: "email" },
      { tool: "fill", id: "17", key: "phone" },
      { tool: "click", id: "41" }
    ], { contacts: ["email", "phone"], fillPerm: true })
    const st = await drive(st0, io)
    assert.equal(empties(st), 1, `${lang}: ${trail(st)}`)
    assert.equal(st.status, "confirm", `${lang}: ${trail(st)}`)
    assert.equal(st.pending?.call.id, "41", lang)
    assert.deepEqual(Object.keys(page.values).sort(), ["12", "13", "14", "17"], `${lang}: ${trail(st)}`)
  }
})

test("58 (e) with (d): a phone typed that isn't the person's saved number — no booking card (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const page: Page = { code: "+1", values: { "12": "Alex", "13": "Test", "14": "alex.test@example.com" }, star: true, acts: [] }
    const { st: st0, io } = stand(lang, page, [{ tool: "type", id: "17", text: "2025550199" }, { tool: "click", id: "41" }, { tool: "click", id: "41" }, { tool: "click", id: "41" }], { contacts: ["email", "phone"], fillPerm: true })
    st0.phoneKnown = "+1 202 555 0123"
    const st = await drive(st0, io)
    assert.notEqual(st.status, "confirm", `${lang}: ${trail(st)}`)
    // (The made-up number is refused as it's typed — not the person's words or saved details — and the press after it,
    // with the phone still empty, three times: the task ends, nothing booked.)
    assert.equal(page.values["17"], undefined, `${lang}: ${trail(st)}`)
    assert.deepEqual([st.status, st.error, empties(st)], ["done", "stuck", 3], `${lang}: ${trail(st)}`)
  }
})
