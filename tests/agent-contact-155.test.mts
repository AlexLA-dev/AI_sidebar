// Decision 55 (the director, after round 154r's agoda: the phone-code combobox showed +357, its list never appeared; the
// phone never went in, and the booking's card came with the person's given phone empty):
// (i) typedIds counts only a type or fill that took — a try the field didn't take leaves it empty, and the empty-contact
//     rule (13c) sends the press back;
// (ii) decision 32 may open a closed phone-code combobox once (a control tied to the phone field, never a submit or a
//     booking-worded one); when no list appears the device says so to the person, in the request's language, naming the
//     control and its value — never a question for a number the field can't take. Four scripts (and Korean, agoda's).
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

const PHONE = "+1 202 555 0123"
const L = {
  es: { request: `Reserva una mesa para 2 el 5 de diciembre a las 19:30. Mi teléfono es ${PHONE}.`, code: "Prefijo", tel: "Teléfono", go: "Confirmar", stuck: /El prefijo telefónico «Prefijo» de esta página muestra \+357 y su lista no se abrió/ },
  en: { request: `Book a table for 2 on 5 December at 19:30. My phone is ${PHONE}.`, code: "Country code", tel: "Phone", go: "Confirm", stuck: /The phone code «Country code» on this page shows \+357, and its list didn't open/ },
  ru: { request: `Забронируй столик на 2 на 5 декабря в 19:30. Мой телефон ${PHONE}.`, code: "Код страны", tel: "Телефон", go: "Подтвердить", stuck: /Код телефона «Код страны» на этой странице стоит \+357, а его список не открылся/ },
  ja: { request: `12月5日19:30に2名で予約して。電話番号は${PHONE}です。`, code: "国番号", tel: "電話番号", go: "確定する", stuck: /このページの電話番号の国番号「国番号」は\+357になっていて、一覧が開かなかった/ },
  ko: { request: `12월 5일 19:30에 2명 예약해 줘. 전화번호는 ${PHONE}이야.`, code: "국가/지역 번호", tel: "휴대전화번호", go: "예약 계속 진행하기", stuck: /이 페이지의 전화 국가 번호 «국가\/지역 번호»가 \+357\(으\)로 되어 있고 목록이 열리지 않아/ }
} as const
type Lang = keyof typeof L

const form = (lang: Lang, withCode: boolean, codeLabel?: string): PageMap => ({
  url: "https://tables.example/book", title: "Book", lang, more: 0, part: 1, parts: 1, text: "", forms: [{ n: 1, fillable: true }],
  items: [
    ...(withCode ? [{ id: "1", role: "combobox", label: codeLabel ?? L[lang].code, value: "+357", form: 1 }] : []),
    { id: "2", role: "textbox", label: L[lang].tel, type: "tel", lock: "personal", state: ["empty"], form: 1 },
    { id: "3", role: "button", label: L[lang].go, form: 1 }
  ]
}) as unknown as PageMap

async function run(lang: Lang, map: PageMap, calls: Array<Record<string, unknown>>, dialNote = "the list didn't open") {
  const acted: ToolCall[] = []
  const replies = calls.map((call) => ({ ok: true, call: { why: "", ...call } as unknown as ToolCall, verdict: call.tool === "click" ? { cls: "confirm", reason: "submit" } : { cls: "free", reason: "type" } }))
  const io = {
    map: async () => map,
    act: async (c: ToolCall) => {
      acted.push(c)
      if (c.tool === "dial") return { ok: false, note: dialNote }
      if (c.tool === "type" || c.tool === "fill") return { ok: false, note: "the field didn't take the text" }
      return { ok: true, note: "the page changed", changed: true }
    },
    waitPage: async () => {},
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 12, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const st0 = newState("t55", L[lang].request, lang, map.url)
  // (The approved plan: a table on 5 Dec, the person's details allowed on this site.)
  st0.plan = { steps: [], questions: [], self: [], prices: [], approved: true, booking: { kind: "table", date: "2026-12-05", from: "19:30", until: "19:30", personal: true, minutes: 0 }, perms: [{ id: "p0", kind: "personal", reason: "personal", label: L[lang].tel, fields: [L[lang].tel], host: "tables.example", on: true }] } as never
  const st = await drive(st0, io)
  return { st, acted }
}

test("55 (i): a phone the field didn't take isn't «typed» — the press with the person's given phone still empty is sent back (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const { st } = await run(lang, form(lang, false), [{ tool: "type", id: "2", text: PHONE }, { tool: "click", id: "3" }])
    assert.match(st.log[0]?.result ?? "", /didn't take the text/, `${lang}: ${JSON.stringify(st.log)}`)
    assert.ok(st.log.some((l) => new RegExp(`^refused: «${L[lang].tel}» is still empty and the booking needs the person's phone`).test(l.result ?? "")), `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.ruleCounts?.contact_empty, 1, lang)
  }
})

test("55 (ii): the code list didn't open for the device's one press — the device tells the person in their language, naming the control and its value (four scripts and Korean)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const { st, acted } = await run(lang, form(lang, true), [{ tool: "type", id: "2", text: PHONE }, { tool: "type", id: "2", text: PHONE }, { tool: "click", id: "3" }])
    assert.equal(acted.filter((c) => c.tool === "dial").length, 1, `${lang}: one opening press`)
    assert.equal(st.status, "asked", `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.match(st.summary ?? "", L[lang].stuck, lang)
    assert.ok((st.summary ?? "").includes(PHONE), `${lang} the number said`)
    assert.equal(st.ruleCounts?.dial_stuck, 1, lang)
    // The card never came with the phone empty: the booking's press wasn't reached.
    assert.ok(!acted.some((c) => c.id === "3"), `${lang}: the booking's press`)
  }
})

test("55 (ii): a list that opened without the code is said as before (to the model), not as «didn't open»; a booking-worded control is never pressed (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const r = await run(lang, form(lang, true), [{ tool: "type", id: "2", text: PHONE }], "no option of the list carries the number's code")
    assert.equal(r.st.ruleCounts?.dial_stuck, undefined, lang)
    assert.match(r.st.log[0]?.result ?? "", /has no option the device could match/, lang)
    // A control named with a booking word beside the phone: the device never presses it.
    const booky = { es: "Reservar +357", en: "Book +357", ru: "Забронировать +357", ja: "予約する +357", ko: "예약하기 +357" }[lang]
    const b = await run(lang, form(lang, true, booky), [{ tool: "type", id: "2", text: PHONE }])
    assert.equal(b.acted.filter((c) => c.tool === "dial").length, 0, `${lang}: ${booky}`)
  }
})
