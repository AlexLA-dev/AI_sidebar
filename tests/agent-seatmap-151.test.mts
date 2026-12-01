// Round 151's replay, the frames that had crashed it (a missing CSS.escape in the replay's page): a bus's seat map — seats
// «1» … «41» as links — read as a calendar, and set_dates would have pressed seat 4 for 4 December. Bare numbers make a date
// context only as a month does: none past 31, a run of at least seven days in a row, and a month named on the page. A
// calendar of bare day numbers under its month header still takes the day. Four scripts' month headers.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

function run(items: Partial<MapItem>[], text = "") {
  const s = { presses: [] as string[] }
  const io: DatesIO = {
    map: async () => ({ url: "https://site.example/x", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "link", label: "", ...i })) }) as PageMap,
    press: async (item) => { s.presses.push(item.label); return "done" },
    type: async () => "done", stopped: async () => false
  }
  return setDates({ date: "2026-12-04", byDays: false, from: "17:00", until: "21:00", today: "2026-11-30" }, io).then(() => s.presses)
}

test("a seat map's numbers aren't days: seat 4 is never pressed for 4 Dec (four scripts' trip headers)", async () => {
  for (const head of ["Istanbul → Ankara, 4 Dec 2026", "İstanbul → Ankara, 4 Aralık 2026", "Hà Nội → Sapa, 04/12/2026", "Київ → Львів, 4 грудня 2026"]) {
    const seats = Array.from({ length: 41 }, (_, i) => ({ label: String(i + 1) }))
    assert.ok(!(await run(seats, head)).includes("4"), head)
  }
})

test("a calendar of bare day numbers under its month header still takes the day (four scripts)", async () => {
  for (const month of ["December 2026", "Aralık 2026", "Декабрь 2026", "2026年12月"]) {
    const days = Array.from({ length: 31 }, (_, i): Partial<MapItem> => ({ role: "button", label: String(i + 1) }))
    assert.deepEqual(await run(days, month), ["4"], month)
  }
})
