// The director's hands-on pass on the 2.8 candidate (a hotel's English page, iPhone): the model offered the choice «Check out
// 5 Dec instead»; the panel showed it as «Check Mon, Oct 5 Dec instead» — the «out» of «Check out», written with a space, is
// Portuguese October — and the device read the answer as a new check-in on 5 Dec (5–7 Dec, a stay nobody chose), since its
// stay-end words knew «check-out» and «checkout» only. A stay's start or end word with a space is that word: never a month,
// and an answer naming one day as the check-out leaves the stay set standing (decision 59 (i)). Four scripts each.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { daysAsIso, daysInText } from "../src/shared/agent/dates.ts"
import { personStay, stayHeldWrong, wrongWant } from "../src/shared/agent/runner.ts"
import type { PageMap } from "../src/shared/agent/types.ts"

const NEAR = "2026-12-02"
const page = (text: string) => ({ url: "https://hotels.example/en/reservation/x/", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: [{ id: "0", role: "button", label: "Book now" }] }) as unknown as PageMap
const st = (replies: string[], staySet?: { in: string; out: string }) => ({ request: "Book a room for 2 adults, 2 nights, the first free dates in the next two weeks", replies, ...(staySet ? { staySet, stay: staySet } : {}), plan: { approved: true, booking: { kind: "stay", date: NEAR, window: "next_days", dayLast: "2026-12-16" } } }) as any

// The check-out named with its day, in four scripts (Latin with the space form, Cyrillic, Japanese, Korean).
const SHAPES = [
  { lang: "en", out: "Check out 5 Dec instead", held: (a: number, b: number) => `Room, ${a} Dec 2026 – ${b} Dec 2026` },
  { lang: "ru", out: "Выезд 5 декабря", held: (a: number, b: number) => `Номер, ${a} дек. 2026 – ${b} дек. 2026` },
  { lang: "ja", out: "12月5日にチェックアウト", held: (a: number, b: number) => `ダブル 2026年12月${a}日〜2026年12月${b}日` },
  { lang: "ko", out: "12월 5일 체크아웃", held: (a: number, b: number) => `객실 2026년 12월 ${a}일〜2026년 12월 ${b}일` },
]

test("«Check out 5 Dec» is 5 December, never 5 October (the chip as shown, and the day as read)", () => {
  assert.equal(daysAsIso("Check out 5 Dec instead", NEAR), "Check out 2026-12-05 instead")
  assert.deepEqual(daysInText("Check out 5 Dec instead", NEAR), ["2026-12-05"])
  for (const s of ["Check out Dec 5", "check out 4 Dec", "Check in 5 Dec instead", "CHECK OUT 5 DEC"]) {
    assert.ok(!daysAsIso(s, NEAR).includes("-10-"), `${s}: shown as October`)
    assert.ok(daysInText(s, NEAR).every((d) => d.slice(5, 7) === "12"), `${s}: read as October`)
  }
  for (const l of SHAPES) assert.deepEqual(daysInText(l.out, NEAR), ["2026-12-05"], l.lang)
  // (The panel shows a choice through localWhen, which reads the days with daysAsIso: it is this reading.)
  const panel = readFileSync(new URL("../src/content/agent/AgentPanel.tsx", import.meta.url), "utf8")
  assert.match(panel, /onClick=\{\(\) => reply\("reply", \[c\]\)\}>\{localWhen\(c\)\}/)
})

test("neighbour: Portuguese «out» beside a day is still October; «Sold out» is no month either", () => {
  assert.deepEqual(daysInText("Chegada 5 out 2026", NEAR), ["2026-10-05"])
  assert.equal(daysAsIso("Chegada 5 out", NEAR), "Chegada 2026-10-05")
  assert.deepEqual(daysInText("Sold out 5 Dec", NEAR), ["2026-12-05"])
})

test("an answer naming the check-out alone leaves the stay set standing — never a new check-in on that day (four scripts)", () => {
  for (const l of SHAPES) {
    const s = st([l.out], { in: NEAR, out: "2026-12-04" })
    assert.equal(personStay(s), null, `${l.lang}: no new stay`)
    assert.deepEqual(wrongWant(s), { in: NEAR, out: "2026-12-04", whose: "set_dates set" }, `${l.lang} wrongWant`)
    // The page holding 5–7 Dec (the stay the old reading wanted) is refused; so is 2–5 (the person's nights aren't moved
    // by a check-out alone: the model asks again); 2–4 passes.
    assert.ok(stayHeldWrong(s, page(l.held(5, 7))), `${l.lang}: 5–7 refused`)
    assert.ok(stayHeldWrong(s, page(l.held(2, 5))), `${l.lang}: 2–5 refused`)
    assert.equal(stayHeldWrong(s, page(l.held(2, 4))), null, `${l.lang}: 2–4 passes`)
  }
})

test("neighbour: an answered stay, then «Check out 5 Dec»: the answered stay stands; «Check in 5 Dec» alone is a new check-in", () => {
  const s = st(["Check in 2 Dec, 2 nights", "Check out 5 Dec instead"])
  assert.deepEqual(wrongWant(s), { in: NEAR, out: "2026-12-04", whose: "the person gave" })
  const t = st(["Check in 5 Dec"])
  assert.deepEqual(wrongWant(t), { in: "2026-12-05", out: "2026-12-07", whose: "the person gave" })
  // Both ends named, with the space forms: a whole new stay.
  const u = st(["Check in 5 Dec, check out 8 Dec"])
  assert.deepEqual(wrongWant(u), { in: "2026-12-05", out: "2026-12-08", whose: "the person gave" })
})

// (The 155i gate, r160-d3 es: «Check out el 5 de diciembre» moved the stay's start in answer() itself — decision 18's
// answered day — and the device set 5–7 Dec and booked it. The answer path reads a stay's answer as personStay does.)
import { answer, laterStart, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import type { MapItem, ToolCall } from "../src/shared/agent/types.ts"

const DAYS = ["2 Dec 2026", "3 Dec 2026", "4 Dec 2026", "5 Dec 2026", "6 Dec 2026", "7 Dec 2026", "8 Dec 2026"]
const datePage = (): PageMap => ({ url: "https://hotels.example/book", title: "Book", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Choose your dates",
  items: DAYS.map((label, i) => ({ id: String(i + 1), role: "button", label })) as MapItem[] }) as PageMap
function io(): RunnerIO & { acts: ToolCall[] } {
  const acts: ToolCall[] = []
  return {
    acts, map: async () => datePage(), act: async (c: ToolCall) => { acts.push(c); return { ok: true, note: "the page went on" } }, waitPage: async () => {},
    ask: async () => ({ ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } }),
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 3, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO & { acts: ToolCall[] }
}
const askedStay = (booking: Record<string, unknown>): AgentState => {
  const st = newState("co", "Book Hotel Salamanca for 2 adults, 2 to 4 December 2026 (2 nights).", "en", "https://hotels.example/book")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", personal: false, from: "09:00", until: "21:00", minutes: 0, ...booking } } as never
  st.status = "asked"
  ;(st as unknown as { question: string }).question = "2 and 3 December are sold out, so I can't book 2–4. What would you like?"
  return st
}
import { newState } from "../src/shared/agent/runner.ts"

const OUTS = [["es", "Check out el 5 de diciembre"], ["en", "Check out 5 Dec instead"], ["ru", "Выезд 5 декабря"], ["ja", "12月5日チェックアウトで"]]

test("answer(): an answer naming the check-out alone moves no day and sets nothing (four scripts)", async () => {
  for (const [lang, reply] of OUTS) {
    const x = io()
    const st = await answer(askedStay({ date: "2026-12-02", dateEnd: "2026-12-04" }), x, "reply", [reply])
    assert.equal(st.plan!.booking!.date, "2026-12-02", `${lang}: the stay's start stays`)
    assert.equal(st.plan!.booking!.dateEnd, "2026-12-04", `${lang}: the stay's end stays`)
    assert.ok(!st.log.some((l) => l.call?.tool === "set_dates"), `${lang}: the device set nothing: ${st.log.map((l) => l.result).join(" | ")}`)
  }
})

test("neighbour: answer() with a whole stay, or a check-in day, still moves the stay and sets it (four scripts)", async () => {
  for (const [lang, reply] of [["es", "Check in el 6 de diciembre, check out el 8 de diciembre"], ["en", "Check in 6 Dec, check out 8 Dec"], ["ru", "Заезд 6 декабря, выезд 8 декабря"], ["ja", "12月6日チェックイン、12月8日チェックアウト"]]) {
    const st = await answer(askedStay({ date: "2026-12-02", dateEnd: "2026-12-04" }), io(), "reply", [reply])
    assert.equal(st.plan!.booking!.date, "2026-12-06", lang)
    assert.equal(st.plan!.booking!.dateEnd, "2026-12-08", lang)
  }
  const one = await answer(askedStay({ date: "2026-12-02", dateEnd: "2026-12-04" }), io(), "reply", ["Then 6 December"])
  assert.equal(one.plan!.booking!.date, "2026-12-06")
  assert.equal(one.plan!.booking!.dateEnd, "2026-12-08")
})

test("a window's stay: a check-out answer's day is no later start the device takes (four scripts)", () => {
  for (const [lang, reply] of OUTS) {
    const s = { request: "first free 2 nights", replies: [reply], staySet: { in: NEAR, out: "2026-12-04" }, plan: { approved: true, booking: { kind: "stay", date: NEAR, window: "first_free", dayLast: "2026-12-16" } } } as any
    // The page holding a stay from 5 Dec: a later start than the window's first open one, never the person's.
    assert.ok(laterStart(s, page("Room, 5 Dec 2026 – 7 Dec 2026")), `${lang}: 5 Dec isn't the person's start`)
  }
})
