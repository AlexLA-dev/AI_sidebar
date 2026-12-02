// Round 148 (the gate's W in ru, after decision 29 left a service list's groups open): set_dates pressed «the picker's own
// Apply» — the first control on the page whose label is an apply word, «Выбрать» among them — and that was a service row's
// choose button: the page chose another service. Now the picker's «Apply» is pressed only when it is the one such control in
// the pressed day's own form (its place when it has none); two or more, or none there: nothing pressed.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

// The four scripts: a day strip, the rows' choose word (an apply word in ru and vi), the picker's own apply.
const W = {
  ru: { day: "Пятница, 4 декабря", choose: "Выбрать", apply: "Готово", rows: ["Полное окрашивание · 90 мин · 60 €", "Маникюр · 40 мин · 25 €", "Мужская стрижка · 30 мин · 25 €"] },
  vi: { day: "Thứ Sáu, 4 tháng 12", choose: "Chọn", apply: "Xong", rows: ["Nhuộm toàn bộ · 90 phút · 60 €", "Làm móng · 40 phút · 25 €", "Cắt tóc nam · 30 phút · 25 €"] },
  en: { day: "Friday 4 December", choose: "Select", apply: "Done", rows: ["Full colour · 90 min · €60", "Manicure · 40 min · €25", "Men's haircut · 30 min · €25"] },
  ja: { day: "12月4日(金)", choose: "決定", apply: "適用", rows: ["フルカラー · 90分 · 60 €", "ネイル · 40分 · 25 €", "メンズカット · 30分 · 25 €"] }
} as const
type Lang = keyof typeof W

/** A service list with each row's choose button, a day strip below it, the day's times once a day is pressed. `picker`:
 *  the strip sits in a dialog with its own apply button. */
function page(lang: Lang, picker: "none" | "own" | "two" = "none") {
  const w = W[lang]
  const s = { day: "", presses: [] as string[], service: "Мужская стрижка" }
  const map = (): PageMap => {
    const where = picker === "none" ? undefined : ("dialog" as const)
    const items: MapItem[] = [
      ...w.rows.map((r, i) => ({ id: `c${i}`, role: "button", label: w.choose }) as MapItem),
      { id: "d4", role: "button", label: w.day, ...(where ? { where } : {}), ...(s.day ? { state: ["pressed"] } : {}) } as MapItem,
      ...(picker === "own" ? [{ id: "ap", role: "button", label: w.apply, where: "dialog" } as MapItem] : []),
      ...(picker === "two" ? [{ id: "ap", role: "button", label: w.apply, where: "dialog" } as MapItem, { id: "ap2", role: "button", label: w.apply, where: "dialog" } as MapItem] : []),
      ...(s.day ? ["17:30", "18:30"].map((t) => ({ id: `t${t}`, role: "button", label: t }) as MapItem) : [])
    ]
    return { url: "https://salon.example/venue", title: "Salon", lang, forms: [], more: 0, part: 1, parts: 1, text: w.rows.join("\n"), items } as PageMap
  }
  const io: DatesIO = {
    map: async () => map(),
    press: async (item) => {
      s.presses.push(item.id)
      if (item.id === "d4") s.day = "2026-12-04"
      if (/^c\d$/.test(item.id)) s.service = w.rows[Number(item.id.slice(1))]
      return "done"
    },
    type: async () => "done",
    stopped: async () => false
  }
  return { io, s }
}

test("the picker's «Apply»: a service row's choose word beside a day strip is never pressed (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const { io, s } = page(lang)
    await setDates({ date: "2026-12-04", from: "18:00", until: "19:00", byDays: false }, io)
    assert.deepEqual(s.presses, ["d4"], `${lang}: ${s.presses.join(", ")}`)
    assert.equal(s.service, "Мужская стрижка", lang)
  }
})

test("the picker's «Apply»: the one in the day's own place is pressed; two there — none (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const own = page(lang, "own")
    await setDates({ date: "2026-12-04", from: "18:00", until: "19:00", byDays: false }, own.io)
    assert.deepEqual(own.s.presses, ["d4", "ap"], `${lang}: ${own.s.presses.join(", ")}`)
    const two = page(lang, "two")
    await setDates({ date: "2026-12-04", from: "18:00", until: "19:00", byDays: false }, two.io)
    assert.deepEqual(two.s.presses, ["d4"], `${lang}: ${two.s.presses.join(", ")}`)
  }
})
