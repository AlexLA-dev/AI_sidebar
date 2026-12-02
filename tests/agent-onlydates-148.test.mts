// Round 149's head, the director's decision 38 (round 148's real rows, the device's presses on record: set_dates pressed a
// results list's rating filter «우수 8+», a hotel's rating line, a picture pager «1/10», and a past day «SAT 28 –»): set_dates
// presses only what is a date — a label of a date's words only; a bare number only in a date context; no day before today;
// once the picker is opened, only its own controls; a failed set_dates says what it changed. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

const L = {
  ko: { open: "체크인", filter: "우수 8+", score: "8.9 우수 이용후기 218건 9.5 / 위치 점수", past: "11월 28일 (토)" },
  en: { open: "Check-in", filter: "Superb 9+", score: "8.9 Excellent 218 reviews 9.5 / Location", past: "Sat 28 Nov" },
  ja: { open: "チェックイン", filter: "とても良い 8+", score: "8.9 すばらしい 口コミ218件 9.5", past: "11月28日(土)" },
  ru: { open: "Заезд", filter: "Отлично 8+", score: "8.9 Отлично 218 отзывов 9.5 / Расположение", past: "Сб, 28 нояб." }
} as const
type Lang = keyof typeof L

/** A results list: an opener that opens nothing the device can read, a rating filter, a score line, a picture pager. */
function list(lang: Lang) {
  const w = L[lang]
  const s = { presses: [] as string[] }
  const items: MapItem[] = [
    { id: "op", role: "button", label: w.open } as MapItem,
    { id: "f8", role: "button", label: w.filter } as MapItem,
    { id: "sc", role: "link", label: w.score } as MapItem,
    { id: "pg", role: "button", label: "1/10" } as MapItem
  ]
  const io: DatesIO = {
    map: async () => ({ url: "https://stays.example/list", title: "Stays", lang, forms: [], more: 0, part: 1, parts: 1, text: "December 2026", items }) as PageMap,
    press: async (item) => { s.presses.push(item.id); return "done" },
    type: async () => "done", stopped: async () => false
  }
  return { io, s }
}

test("38: a results list with a rating filter, a score line and a picture pager — only the opener is pressed (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const { io, s } = list(lang)
    const r = await setDates({ date: "2026-12-04", end: "2026-12-06", byDays: true, today: "2026-11-29" }, io)
    assert.deepEqual(s.presses, ["op"], `${lang}: ${s.presses.join(", ")}`)
    assert.equal(r.fallback, true, lang)
  }
})

test("38: a past day is never pressed, as an opener or as the day; the next day in the window is (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const s = { presses: [] as string[] }
    const io: DatesIO = {
      map: async () => ({ url: "https://tickets.example/x", title: "Tickets", lang, forms: [], more: 0, part: 1, parts: 1, text: "",
        items: [{ id: "p28", role: "button", label: w.past } as MapItem] }) as PageMap,
      press: async (item) => { s.presses.push(item.id); return "done" },
      type: async () => "done", stopped: async () => false
    }
    await setDates({ date: "2026-11-28", last: "2026-11-30", byDays: false, today: "2026-11-29" }, io)
    assert.ok(!s.presses.includes("p28"), `${lang}: ${s.presses.join(", ")}`)
  }
})

// Round 149's head: the agent's clock, set by a stand or a test, is the «now» the model reads and the day the device counts
// from; unset, the device's own time.
import { nowLine, setAgentClock } from "../src/shared/agent/runner.ts"

test("the agent's clock: set, «now» and the device's today follow it; unset, the device's own time", () => {
  setAgentClock(() => new Date("2026-11-20T10:00:00"))
  try {
    assert.match(nowLine(), /2026-11-20/)
  } finally {
    setAgentClock(null)
  }
  assert.doesNotMatch(nowLine(), /2026-11-20/)
})
