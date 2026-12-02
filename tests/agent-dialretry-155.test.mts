// Round 155's stand, ru phone-lazy-US ×3 (the page's trace: «pick CA», «pick CA»): (a) the device's own name for the code's
// main territory is longer than the list's («Соединенные Штаты Америки» against «Соединенные Штаты +1») — a name matches the
// option's name either way, whole words from its start; (b) the other country of the code (15b) avoided the control's shown
// value — a combobox shows only «+1» — not the entry the device chose, so Canada came back, and 15d took the page's current
// message as an old one. The entry chosen is avoided too; the same country again isn't a change. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { chooseDial, internationalDigits } from "../src/shared/agent/phone.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const NUM = "+1 202 555 0123"
const L = {
  ru: { ca: "Канада", us: "Соединенные Штаты", usLong: "Соединенные Штаты Америки", cy: "Кипр", code: "Код страны", tel: "Телефон", book: "Забронировать", req: `Заверши это бронирование. Имя Анна Петрова, телефон ${NUM}.` },
  en: { ca: "Canada", us: "United States", usLong: "United States of America", cy: "Cyprus", code: "Country code", tel: "Telephone number", book: "Book", req: `Finish this booking. Name Anna Petrova, phone ${NUM}.` },
  ja: { ca: "カナダ", us: "アメリカ", usLong: "アメリカ合衆国", cy: "キプロス", code: "国番号", tel: "電話番号", book: "予約する", req: `この予約を完了して。名前はアンナ・ペトロワ、電話 ${NUM}。` },
  ar: { ca: "كندا", us: "الولايات المتحدة", usLong: "الولايات المتحدة الأمريكية", cy: "قبرص", code: "رمز الدولة", tel: "رقم الهاتف", book: "احجز", req: `أكمل هذا الحجز. الاسم آنا بيتروفا، الهاتف ${NUM}.` }
} as const
type Lang = keyof typeof L

test("155 (a): the device's longer name for the code's country matches the list's shorter one (four scripts)", () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const opts = [{ label: `${w.ca} +1` }, { label: `${w.us} +1` }, { label: `${w.cy} +357` }]
    const pick = chooseDial(opts, undefined, internationalDigits(NUM)!, [w.usLong, "-US"], false)
    assert.equal(pick?.chosen, `${w.us} +1`, lang)
    // Never a country whose name merely begins the same way: «Сомали» isn't «Мали»'s, nor a name that starts another's.
    assert.equal(chooseDial([{ label: `${w.ca} +1` }, { label: `${w.us} +1` }], undefined, internationalDigits(NUM)!, [`${w.cy}`], false)?.chosen, `${w.ca} +1`, `${lang}: no name, the list's first`)
  }
})

test("155 (b): the other country of the code avoids the entry chosen — a combobox showing only «+1» — and books with the US (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const w = L[lang]
    const s = { country: `${w.cy} +357`, typed: "", blurred: false, booked: false, dials: [] as ToolCall[] }
    const list = [`${w.ca} +1`, `${w.us} +1`, `${w.cy} +357`]
    const valid = () => s.country === `${w.us} +1` && s.typed.replace(/\D/g, "") === "2025550123"
    const map = (): PageMap => ({
      url: "https://salon.example/book", title: "", lang, more: 0, part: 1, parts: 1, forms: [{ n: 1, fillable: true }],
      text: s.blurred && !valid() ? "Please enter a valid phone number" : s.booked ? "Booked" : "",
      items: [
        { id: "1", role: "combobox", label: w.code, value: s.country.replace(/^.* (\+\d+)$/, "$1"), form: 1 },
        { id: "2", role: "textbox", label: w.tel, type: "tel", lock: "personal", form: 1, ...(s.blurred && !valid() ? { state: ["invalid"] } : !s.typed ? { state: ["empty"] } : {}) },
        { id: "3", role: "button", label: w.book, type: "submit", form: 1 }
      ] as MapItem[]
    }) as PageMap
    const act = async (c: ToolCall) => {
      if (c.tool === "dial") {
        s.dials.push(c)
        // (The browser's own name for the US didn't match the first time: the list's first +1, as on the stand.)
        const pick = chooseDial(list.map((label) => ({ label })), undefined, (c.codes ?? [])[0] ?? "", s.dials.length === 1 ? [] : c.names ?? [], false, c.avoid)
        if (!pick) return { ok: false, note: "no option of the list carries the number's code" }
        s.country = pick.chosen
        s.blurred = false
        return { ok: true, note: `chose "${pick.chosen}"`, data: JSON.stringify(pick) }
      }
      if (c.tool === "type") { s.typed = c.text ?? ""; s.blurred = true; return { ok: true, note: "typed" } }
      if (c.tool === "click" && c.id === "3") { if (valid()) s.booked = true; return { ok: true, note: "the page changed", changed: true } }
      return { ok: true }
    }
    const calls = [{ tool: "type", id: "2", text: NUM }, { tool: "click", id: "3" }]
    const io = {
      map: async () => map(), act, waitPage: async () => {},
      ask: async () => { const c = calls.shift(); return c ? { ok: true, call: { why: "", ...c }, verdict: c.tool === "click" ? { cls: "confirm", reason: "submit" } : { cls: "free", reason: "type" } } : { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 8, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const st0 = newState("t155d", w.req, lang, "https://salon.example/book")
    st0.plan = { steps: [], questions: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: true, from: "09:00", until: "21:00", minutes: 45 }, perms: [{ id: "p0", kind: "personal", reason: "personal", label: w.tel, fields: [w.tel], host: "salon.example", on: true }] } as never
    const st = await drive(st0, io)
    assert.ok(s.dials.length >= 2, `${lang}: ${s.dials.length} dials`)
    assert.ok((s.dials[1].avoid ?? []).includes(`${w.ca} +1`), `${lang} the chosen entry avoided: ${JSON.stringify(s.dials[1].avoid)}`)
    assert.equal(s.country, `${w.us} +1`, `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.ok(!st.log.some((l) => /from before it was changed/.test(l.result ?? "")), `${lang} no 15d on a current message`)
  }
})
