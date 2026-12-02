// Round 148, the director's decision 36 (the gate's ru W: set_dates pressed «the picker's own Apply» — the first control on
// the whole page with an apply word — and it was a service row's «Выбрать»): the device's apply is the picker's own, or it
// isn't pressed. (a) only inside the date control's own dialog or form, or a control that came with the picker; (b) never one
// of several same-labelled controls, never one in a list's row (a price or a duration); (c) choose / select / confirm / ok
// words are apply words only under (a). Tests in the 15 languages, each with its own choose / confirm word.
import assert from "node:assert/strict"
import { test } from "node:test"

import { setDates, type DatesIO } from "../src/shared/agent/setdates.ts"
import type { MapItem, PageMap } from "../src/shared/agent/types.ts"

// The 15 languages: a day label, the language's choose / confirm word the apply list holds, a service row.
const L: Record<string, { day: string; word: string; row: string }> = {
  en: { day: "Friday 4 December", word: "OK", row: "Men's haircut · 30 min · €25" },
  ru: { day: "Пятница, 4 декабря", word: "Выбрать", row: "Мужская стрижка · 30 мин · 25 €" },
  uk: { day: "П'ятниця, 4 грудня", word: "Готово", row: "Чоловіча стрижка · 30 хв · 25 €" },
  de: { day: "Freitag, 4. Dezember", word: "Übernehmen", row: "Herrenhaarschnitt · 30 min · 25 €" },
  fr: { day: "Vendredi 4 décembre", word: "Valider les dates", row: "Coupe homme · 30 min · 25 €" },
  es: { day: "Viernes, 4 de diciembre", word: "Listo", row: "Corte de pelo · 30 min · 25 €" },
  it: { day: "Venerdì 4 dicembre", word: "Fatto", row: "Taglio uomo · 30 min · 25 €" },
  pt: { day: "Sexta-feira, 4 de dezembro", word: "Pronto", row: "Corte masculino · 30 min · 25 €" },
  tr: { day: "4 Aralık Cuma", word: "Tamam", row: "Erkek saç kesimi · 30 dk · 25 €" },
  ja: { day: "12月4日(金)", word: "決定", row: "メンズカット · 30分 · 25 €" },
  ko: { day: "12월 4일 (금)", word: "확인", row: "남성 커트 · 30분 · 25 €" },
  zh_CN: { day: "12月4日 星期五", word: "确定", row: "男士理发 · 30分 · 25 €" },
  zh_TW: { day: "12月4日 星期五", word: "確定", row: "男士剪髮 · 30分 · 25 €" },
  vi: { day: "Thứ Sáu, 4 tháng 12", word: "Chọn", row: "Cắt tóc nam · 30 phút · 25 €" },
  ar: { day: "الجمعة 4 ديسمبر", word: "تم", row: "قص شعر رجالي · 30 دقيقة · 25 €" }
}

/** A page: service rows each with a button carrying the language's word (before the dates were touched); a day strip; and
 *  `picker`: none, its own apply in its dialog (come with the picker), or two such in its dialog. */
function page(lang: string, picker: "none" | "own" | "two", rowsOnPage = 3) {
  const w = L[lang]
  const s = { day: "", presses: [] as string[] }
  const map = (): PageMap => {
    const dialog = picker === "none" ? {} : { where: "dialog" as const }
    const items: MapItem[] = [
      ...Array.from({ length: rowsOnPage }, (_, i) => ({ id: `c${i}`, role: "button", label: w.word }) as MapItem),
      { id: "d4", role: "button", label: w.day, ...dialog, ...(s.day ? { state: ["pressed"] } : {}) } as MapItem,
      ...(picker === "own" && s.day ? [{ id: "ap", role: "button", label: w.word === "OK" ? "Apply" : w.word, ...dialog } as MapItem] : []),
      ...(picker === "two" && s.day ? [{ id: "ap", role: "button", label: "Apply", ...dialog } as MapItem, { id: "ap2", role: "button", label: "Apply", ...dialog } as MapItem] : []),
      ...(s.day ? ["17:30", "18:30"].map((t) => ({ id: `t${t}`, role: "button", label: t }) as MapItem) : [])
    ]
    return { url: "https://salon.example/venue", title: "Salon", lang, forms: [], more: 0, part: 1, parts: 1, text: w.row, items } as PageMap
  }
  const io: DatesIO = {
    map: async () => map(),
    press: async (item) => {
      s.presses.push(item.id)
      if (item.id === "d4") s.day = "2026-12-04"
      return "done"
    },
    type: async () => "done",
    stopped: async () => false,
    rowOf: async (item) => (/^c\d$/.test(item.id) ? `${w.row} ${w.word}` : "")
  }
  return { io, s }
}
const ask = { date: "2026-12-04", from: "18:00", until: "19:00", byDays: false }

test("36: service rows whose buttons carry the language's choose / confirm word, a day strip with no apply — only the day is pressed (15 languages)", async () => {
  for (const lang of Object.keys(L)) {
    for (const rows of [1, 3]) {
      const { io, s } = page(lang, "none", rows)
      await setDates(ask, io)
      assert.deepEqual(s.presses, ["d4"], `${lang} (${rows} rows): ${s.presses.join(", ")}`)
    }
  }
})

test("36: a picker's own apply, come with it in its dialog, is pressed; the rows' same word outside never is (15 languages)", async () => {
  for (const lang of Object.keys(L)) {
    // (The rows' buttons carry the same word as the picker's apply: a twin label — then only «Apply»-worded applies count.)
    const { io, s } = page(lang, "own", 0)
    await setDates(ask, io)
    assert.deepEqual(s.presses, ["d4", "ap"], `${lang}: ${s.presses.join(", ")}`)
    // (Rows outside carrying the apply's own word: a twin label — nothing is pressed but the day, and never a row.)
    if (L[lang].word !== "OK") {
      const twin = page(lang, "own", 2)
      await setDates(ask, twin.io)
      assert.deepEqual(twin.s.presses, ["d4"], `${lang} with rows: ${twin.s.presses.join(", ")}`)
    }
  }
})

test("36: two same-labelled applies in the picker — none pressed (15 languages)", async () => {
  for (const lang of Object.keys(L)) {
    const { io, s } = page(lang, "two", 2)
    await setDates(ask, io)
    assert.deepEqual(s.presses, ["d4"], `${lang}: ${s.presses.join(", ")}`)
  }
})

// Decision 36 (f): a choose / select / confirm / ok word is the picker's apply only when its row carries no words but its
// label and day or time words — a specialist's row («Анна · барбер · Выбрать», no price) in the picker's dialog never is.
const F = {
  ru: { day: "Пятница, 4 декабря", word: "Выбрать", who: "Анна, барбер" },
  vi: { day: "Thứ Sáu, 4 tháng 12", word: "Chọn", who: "Anna, thợ cắt tóc" },
  ko: { day: "12월 4일 (금)", word: "확인", who: "안나, 바버" },
  zh_CN: { day: "12月4日 星期五", word: "确定", who: "安娜，理发师" }
} as const

function dialogPicker(lang: keyof typeof F, own: boolean) {
  const w = F[lang]
  const s = { day: "", presses: [] as string[] }
  const map = (): PageMap => ({ url: "https://salon.example/venue", title: "Salon", lang, forms: [], more: 0, part: 1, parts: 1, text: "",
    items: [
      { id: "d4", role: "button", label: w.day, where: "dialog", ...(s.day ? { state: ["pressed"] } : {}) } as MapItem,
      // (After the day press: a specialist's row with its own «choose», or the picker's own button under the day.)
      ...(s.day ? [{ id: "x", role: "button", label: w.word, where: "dialog" } as MapItem] : []),
      ...(s.day ? ["17:30", "18:30"].map((t) => ({ id: `t${t}`, role: "button", label: t, where: "dialog" }) as MapItem) : [])
    ] } as PageMap)
  const io: DatesIO = {
    map: async () => map(),
    press: async (item) => {
      s.presses.push(item.id)
      if (item.id === "d4") s.day = "2026-12-04"
      return "done"
    },
    type: async () => "done",
    stopped: async () => false,
    rowOf: async (item) => (item.id === "x" ? (own ? `${w.day} ${w.word}` : `${w.who} ${w.word}`) : "")
  }
  return { io, s }
}

test("36f: a specialist's row «choose» in the picker's dialog is never its apply; the picker's own, with only the day beside it, is (four scripts)", async () => {
  for (const lang of Object.keys(F) as Array<keyof typeof F>) {
    const who = dialogPicker(lang, false)
    await setDates(ask, who.io)
    assert.deepEqual(who.s.presses, ["d4"], `${lang} specialist: ${who.s.presses.join(", ")}`)
    const own = dialogPicker(lang, true)
    await setDates(ask, own.io)
    assert.deepEqual(own.s.presses, ["d4", "x"], `${lang} own: ${own.s.presses.join(", ")}`)
  }
})
