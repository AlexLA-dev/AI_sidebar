// Round 151's head, the director after efbb52cb (dates-dayheads refused once in every run, traced on the stand): a salon's
// week as day headers that open their times — read by the device as openers («collapsed»), so the model's own press on the
// asked day's header recorded no day, and the device took that press for «another day» (daysOff): the booking's press was
// refused with nothing on the page against the day. A model's own press on the asked day is day evidence like the device's.
// Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { answer, drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  ru: { days: ["Пятница, 4 декабря", "Суббота, 5 декабря", "Воскресенье, 6 декабря", "Понедельник, 7 декабря", "Вторник, 8 декабря"], name: "Имя", phone: "Телефон", book: "Записаться", who: "Анна Петрова", tel: "+7 495 123-45-67" },
  en: { days: ["Friday 4 December", "Saturday 5 December", "Sunday 6 December", "Monday 7 December", "Tuesday 8 December"], name: "Name", phone: "Phone", book: "Book", who: "Anna Petrova", tel: "+44 20 7946 0000" },
  ja: { days: ["12月4日(金)", "12月5日(土)", "12月6日(日)", "12月7日(月)", "12月8日(火)"], name: "名前", phone: "電話", book: "予約する", who: "アンナ・ペトロワ", tel: "+44 20 7946 0000" },
  ar: { days: ["الجمعة 4 ديسمبر", "السبت 5 ديسمبر", "الأحد 6 ديسمبر", "الاثنين 7 ديسمبر", "الثلاثاء 8 ديسمبر"], name: "الاسم", phone: "الهاتف", book: "احجز", who: "آنا بيتروفا", tel: "+44 20 7946 0000" }
} as const
type Lang = keyof typeof L

function run(lang: Lang, header = 2) {
  const w = L[lang]
  const s = { open: 0, time: "", name: "", phone: "" }
  const page = (): PageMap => ({ url: "https://salon.example/week", title: "", lang, more: 0, part: 1, parts: 1, forms: s.time ? [{ n: 0, fillable: true }] : [], text: "",
    items: [
      ...w.days.flatMap((d, i) => [{ id: `h${i}`, role: "button", label: d, state: ["collapsed"] }, ...(s.open === i ? ["17:30", "18:30"].map((t) => ({ id: `t${i}-${t}`, role: "button", label: t })) : [])]),
      ...(s.time ? [{ id: "nm", role: "textbox", label: w.name, form: 0, lock: "personal", ...(s.name ? { value: s.name } : {}) }, { id: "ph", role: "textbox", type: "tel", label: w.phone, form: 0, lock: "personal", ...(s.phone ? { value: s.phone } : {}) }, { id: "go", role: "button", type: "submit", label: w.book, form: 0 }] : [])
    ] as MapItem[] }) as PageMap
  const calls: Array<[Partial<ToolCall>, string, string]> = [
    [{ tool: "click", id: `h${header}` }, "free", "click"],
    [{ tool: "click", id: `t${header}-18:30`, date: `2026-12-0${4 + header}`, time: "18:30" }, "free", "click"],
    [{ tool: "type", id: "nm", text: w.who }, "confirm", "personal"],
    [{ tool: "type", id: "ph", text: w.tel }, "confirm", "personal"],
    [{ tool: "click", id: "go" }, "confirm", "submit"]
  ]
  const io = {
    map: async () => page(), waitPage: async () => {},
    act: async (c: ToolCall) => {
      if (/^h\d$/.test(c.id ?? "")) { s.open = Number(c.id!.slice(1)); s.time = "" } else if (c.id?.startsWith("t")) s.time = c.id.split("-")[1]
      else if (c.id === "nm") s.name = c.text ?? ""
      else if (c.id === "ph") s.phone = c.text ?? ""
      return { ok: true, note: "the page changed", changed: true }
    },
    ask: async () => { const n = calls.shift(); return n ? { ok: true, call: { why: "", ...n[0] }, verdict: { cls: n[1], reason: n[2] }, target: null } : { ok: true, call: { tool: "done", summary: "x" }, verdict: { cls: "free", reason: "read" } } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 10, settleMs: 0
  } as unknown as RunnerIO
  const st = newState("dh", `${w.who}, ${w.tel}`, lang, "https://salon.example/week")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-06", from: "18:30", until: "18:30", at: "18:30", personal: true, minutes: 30 } } as never
  // (Yes to the cards for the person's details; the booking's own card is where the run stops.)
  return drive(st, io).then(async (r) => {
    let st2 = r
    for (let k = 0; k < 4 && st2.status === "confirm" && st2.pending?.verdict.reason === "personal"; k++) st2 = await answer(st2, io, "yes")
    return st2
  })
}

test("the model's own press on the asked day's header, its times shown — the booking's press goes to its card (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const done = await run(lang)
    const lines = done.log.map((l) => l.result ?? "")
    assert.ok(!lines.some((l) => /^refused/.test(l)), `${lang}: ${lines.join(" | ")}`)
    assert.equal(done.status, "confirm", lang)
    assert.equal(done.pending?.verdict.reason, "submit", lang)
  }
})

test("a press on another day's header is still not the asked day: the booking's press is refused (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const done = await run(lang, 1)
    assert.ok(done.log.some((l) => /^refused/.test(l.result ?? "")), lang)
  }
})
