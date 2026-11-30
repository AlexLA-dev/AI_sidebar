// Round 151's replay gate: set_dates took a booking flow's «다음: 마지막 단계» («Next: last step») for the picker's month arrow
// on a details page (16 of agoda's frames, both heads). A month word or an arrow anywhere; a bare «next» word only inside the
// picker, at most two words. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

function run(items: Partial<MapItem>[], text = "November 2026") {
  const s = { presses: [] as string[] }
  const io: DatesIO = {
    map: async () => ({ url: "https://site.example/x", title: "", lang: "", forms: [], more: 0, part: 1, parts: 1, text, items: items.map((i, n) => ({ id: String(n), role: "button", label: "", ...i })) }) as PageMap,
    press: async (item) => { s.presses.push(item.label); return "done" },
    type: async () => "done", stopped: async () => false
  }
  return setDates({ date: "2026-12-08", byDays: false, today: "2026-11-30" }, io).then(() => s.presses)
}

test("a booking flow's «Next: …» step is never the month arrow (four scripts)", async () => {
  for (const label of ["다음: 마지막 단계", "Next: final step", "Weiter: Zahlung", "Далее: оплата"]) assert.deepEqual(await run([{ label }]), [], label)
  // A bare «Next» outside any picker isn't pressed either.
  assert.deepEqual(await run([{ label: "Next" }]), [])
})

test("the picker's own arrow still turns the month (four scripts)", async () => {
  for (const label of ["Next month", "다음 달", "次の月", "›", "Vai alla settimana successiva", "Следующая неделя"]) assert.ok((await run([{ label }])).includes(label), label)
  assert.ok((await run([{ label: "Next", where: "dialog" }])).includes("Next"), "a bare «Next» inside the picker")
})
