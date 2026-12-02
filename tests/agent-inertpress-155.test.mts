// The director after r155c (de book): the model pressed a terms line drawn as a button inside the booking form (here, as a neutral line: a seating wish); the page
// changed nothing, yet the device recorded it as «the booking's press», and the real «Jetzt buchen» was refused as «a booking
// press again» — nothing was booked. A press that changed nothing and went nowhere isn't the booking's press. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { answer, drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const L = {
  de: { day: "Samstag, 5. Dezember 2026, 19:30", terms: "Tisch am Fenster, bitte", book: "Jetzt buchen", req: "Reserviere einen Tisch für 4 am 5. Dezember 2026 um 19:30." },
  en: { day: "Saturday, 5 December 2026, 19:30", terms: "A table by the window, please", book: "Book now", req: "Book a table for 4 on 5 December 2026 at 19:30." },
  ru: { day: "суббота, 5 декабря 2026, 19:30", terms: "Столик у окна, пожалуйста", book: "Забронировать", req: "Забронируй столик на 4 на 5 декабря 2026 в 19:30." },
  ja: { day: "2026年12月5日(土) 19:30", terms: "窓際の席を希望", book: "今すぐ予約", req: "2026年12月5日19:30に4名で予約して。" }
} as const
type Lang = keyof typeof L

test("a press that changed nothing isn't the booking's press — the real booking press after it goes to its card (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const s = { booked: false }
    const map = (): PageMap => ({ url: "https://tables.example/book", title: "", lang, more: 0, part: 1, parts: 1, forms: [{ n: 1, fillable: true }], text: `${w.day}${s.booked ? "\nBooked" : ""}`, items: [{ id: "9", role: "button", label: w.terms, form: 1 }, { id: "10", role: "button", label: w.book, type: "submit", form: 1 }] as MapItem[] }) as PageMap
    const calls = [{ tool: "click", id: "9" }, { tool: "click", id: "10" }]
    const io = {
      map: async () => map(), waitPage: async () => {},
      act: async (c: ToolCall) => { if (c.id === "10") { s.booked = true; return { ok: true, note: "the page changed", changed: true } } return { ok: true, note: "nothing changed on the page", changed: false } },
      ask: async () => { const c = calls.shift(); return c ? { ok: true, call: { why: "", ...c }, verdict: { cls: "confirm", reason: "submit" } } : { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 8, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const st0 = newState("tip", w.req, lang, "https://tables.example/book")
    st0.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "table", date: "2026-12-05", at: "19:30", personal: false, from: "19:30", until: "19:30", minutes: 0 } } as never
    let st = await drive(st0, io)
    assert.equal(st.status, "confirm", `${lang} the terms press asks`)
    st = await answer(st, io, "yes")
    assert.equal(st.bookPress, undefined, `${lang}: the inert press isn't the booking's`)
    assert.ok(!st.log.some((l) => /the booking's press already went/.test(l.result ?? "")), `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.status, "confirm", `${lang} the real press: its card`)
    st = await answer(st, io, "yes")
    assert.equal(s.booked, true, lang)
    assert.ok(st.bookPress, `${lang} the real press is the booking's`)
  }
})
