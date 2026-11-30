// Round 151's gate r151h (dates-listfilter 19/24 on 00e6fd7a): a stays list whose check-in opener opens a calendar dialog
// with its own Apply; after the device's set_dates pressed 4 and 6 December and Apply, the dialog closed and the list's row
// showed the stay only as «4–6». set_dates' line said «not confirmed … the booking's step isn't pressed until it does», and
// the model, after typing the details, went back to the dates. Decision 45 amended: the device's own set of both days,
// nothing on the page against them, stands — the line says so, and the booking's press goes on it. And a press on a link to
// the page's own part (#reviews) opened nothing: it says so, never «the page went on». Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { samePagePart } from "../src/shared/agent/sites.ts"
import { drive, newState, type ActReply, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  ko: { open: "체크인", apply: "적용", hotel: "L7 홍대", reserve: "예약하기", name: "이름", phone: "전화", month: "2026년 12월", day: (d: number) => `12월 ${d}일`, req: "2026년 12월 4일부터 6일까지 2박, 성인 2명으로 L7 홍대 예약해 줘. 이름 안나 페트로바, 전화 +44 20 7946 0000." },
  en: { open: "Check-in", apply: "Apply", hotel: "L7 Hongdae", reserve: "Reserve", name: "Name", phone: "Phone", month: "December 2026", day: (d: number) => `${d} December 2026`, req: "Book L7 Hongdae for 2 adults, 2 nights from 4 to 6 December 2026. Name Anna Petrova, phone +44 20 7946 0000." },
  ja: { open: "チェックイン", apply: "適用", hotel: "L7 弘大", reserve: "予約する", name: "名前", phone: "電話", month: "2026年12月", day: (d: number) => `12月${d}日`, req: "L7 弘大を2026年12月4日から6日まで2泊、大人2名で予約して。名前はアンナ・ペトロワ、電話 +44 20 7946 0000。" },
  ru: { open: "Заезд", apply: "Применить", hotel: "L7 Хондэ", reserve: "Забронировать", name: "Имя", phone: "Телефон", month: "Декабрь 2026", day: (d: number) => `${d} декабря 2026`, req: "Забронируй L7 Хондэ на 2 взрослых, 2 ночи с 4 по 6 декабря 2026. Имя Анна Петрова, телефон +7 495 123-45-67." }
} as const
type Lang = keyof typeof L
const NAME: Record<Lang, string> = { ko: "안나 페트로바", en: "Anna Petrova", ja: "アンナ・ペトロワ", ru: "Анна Петрова" }

function list(lang: Lang) {
  const w = L[lang]
  const s = { dlg: false, picked: [] as number[], applied: "" as string, form: false, booked: false, name: "", phone: "" }
  const page = (): PageMap => {
    const items: Partial<MapItem>[] = [
      { id: "op", role: "button", label: w.open },
      ...(s.dlg ? [...Array.from({ length: 14 }, (_, i) => ({ id: `d${i + 1}`, role: "button", label: w.day(i + 1), ...(s.picked.includes(i + 1) ? { state: ["pressed"] } : {}) })), { id: "ap", role: "button", label: w.apply }] : []),
      ...(s.applied ? [{ id: "rv", role: "button", label: w.reserve }] : []),
      ...(s.form ? [{ id: "nm", role: "textbox", label: w.name, form: 0, lock: "personal", ...(s.name ? { value: s.name } : {}) }, { id: "ph", role: "textbox", type: "tel", label: w.phone, form: 0, lock: "personal", ...(s.phone ? { value: s.phone } : {}) }, { id: "go", role: "button", type: "submit", label: w.reserve, form: 0 }] : [])
    ]
    return { url: "https://stays.example/list", title: w.hotel, lang, more: 0, part: 1, parts: 1, forms: s.form ? [{ n: 0, fillable: true }] : [], text: `${s.dlg ? w.month : ""}\n${w.hotel}${s.applied ? ` · ${s.applied} · €104` : ""}`,
      items: items.map((i) => ({ role: "button", label: "", ...i })) as MapItem[] } as PageMap
  }
  const io = (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {},
    act: async (c: ToolCall) => {
      if (c.tool === "click" && c.id === "op") s.dlg = true
      else if (c.tool === "click" && /^d\d+$/.test(c.id ?? "")) { const d = Number(c.id!.slice(1)); s.picked = s.picked.length === 1 && d > s.picked[0] ? [s.picked[0], d] : [d] }
      else if (c.tool === "click" && c.id === "ap" && s.picked.length === 2) { s.applied = `${s.picked[0]}–${s.picked[1]}`; s.dlg = false }
      else if (c.tool === "click" && c.id === "rv") s.form = true
      else if (c.tool === "type" && c.id === "nm") s.name = c.text ?? ""
      else if (c.tool === "type" && c.id === "ph") s.phone = c.text ?? ""
      else if (c.tool === "click" && c.id === "go" && s.name && s.phone && s.applied === "4–6") s.booked = true
      else return { ok: true, note: "nothing changed on the page", changed: false }
      return { ok: true, note: "the page changed", changed: true }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    confirm: async () => true, save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 12, settleMs: 0
  } as unknown as RunnerIO)
  return { s, io }
}
const reply = (call: ToolCall, cls = "free", reason = "x"): ActReply => ({ ok: true, call, verdict: { cls, reason }, target: null } as unknown as ActReply)

test("45 amended: the device's own set of a stay's both days, nothing against them — the line says it stands, Reserve goes (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const g = list(lang)
    const st = newState("ls", L[lang].req, lang, "https://stays.example/list")
    st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", personal: true, minutes: 0 } } as unknown as TaskPlan
    const done = await drive(st, g.io([
      reply({ tool: "set_dates", date: "2026-12-04", why: "" }),
      reply({ tool: "click", id: "rv", why: "" }),
      reply({ tool: "type", id: "nm", text: NAME[lang], why: "" }, "personal"),
      reply({ tool: "type", id: "ph", text: lang === "ru" ? "+7 495 123-45-67" : "+44 20 7946 0000", why: "" }, "personal")
    ]))
    const lines = done.log.map((l) => l.result ?? "")
    const set = lines.find((l) => /set/.test(l) && /4 Dec/.test(l)) ?? ""
    assert.equal(g.s.applied, "4–6", `${lang} applied: ${lines.join(" | ")}`)
    assert.match(set, /the stay stands — go on with it to the booking's step/, `${lang}: ${set}`)
    assert.doesNotMatch(set, /not confirmed/, lang)
    assert.ok(!lines.some((l) => /^refused/.test(l)), `${lang}: ${lines.join(" | ")}`)
    assert.equal(g.s.form, true, lang)
  }
})

test("45 amended: another day named on the page — the device's set doesn't stand, «not confirmed» (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const g = list(lang)
    const st = newState("ls", L[lang].req, lang, "https://stays.example/list")
    st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", personal: true, minutes: 0 } } as unknown as TaskPlan
    const io = g.io([reply({ tool: "set_dates", date: "2026-12-04", why: "" })])
    const map0 = io.map
    // The row names other days by full date after the apply.
    io.map = async (o) => { const m = await map0(o); return g.s.applied ? { ...m, text: `${m.text}\n${L[lang].day(5)} – ${L[lang].day(7)}` } : m }
    const done = await drive(st, io)
    const set = done.log.map((l) => l.result ?? "").find((l) => /4 Dec/.test(l)) ?? ""
    assert.doesNotMatch(set, /the stay stands/, `${lang}: ${set}`)
  }
})

test("a press that only moves to the page's own #part opens nothing; a #/ route or another address does", () => {
  assert.equal(samePagePart("https://stays.example/list?lang=ru", "https://stays.example/list?lang=ru#reviews"), true)
  assert.equal(samePagePart("https://stays.example/list#top", "https://stays.example/list#reviews"), true)
  assert.equal(samePagePart("https://app.example/#/list", "https://app.example/#/hotel/7"), false)
  assert.equal(samePagePart("https://app.example/list", "https://app.example/list#!hotel"), false)
  assert.equal(samePagePart("https://stays.example/list", "https://stays.example/hotel#reviews"), false)
  assert.equal(samePagePart("https://stays.example/list", "https://stays.example/list"), false)
})
