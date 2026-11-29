// Round 148, the director's decision 32 (after round 147's two flaky phone cases): beside a dial control, digits that are
// exactly the national part of the person's international number (said, answered or saved; without its code, with or
// without one leading trunk 0) are that number — the device sets the control from it; and the «not in the person's words»
// check counts that same form as their number. No country from anything else; a one-digit difference is still refused.
import assert from "node:assert/strict"
import { test } from "node:test"

import { withDial } from "./helpers/dialfake.mts"

import { knownNational } from "../src/shared/agent/phone.ts"
import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

test("the exact national form of the person's number: with or without one trunk 0; nothing else", () => {
  assert.equal(knownNational("+1 202 555 0123", "202 555 0123"), true)
  assert.equal(knownNational("+1 202 555 0123", "(202) 555-0123"), true)
  assert.equal(knownNational("+44 7700 900123", "07700 900123"), true)
  assert.equal(knownNational("+44 7700 900123", "7700900123"), true)
  assert.equal(knownNational("+44 7700 900123", "07700 900124"), false, "a one-digit difference")
  assert.equal(knownNational("+44 7700 900123", "007700 900123"), false, "two trunk zeros")
  assert.equal(knownNational("+44 7700 900123", "700 900123"), false, "a digit short")
  assert.equal(knownNational("+447700900123", "7700 900123"), false, "a code not written apart: no national form to tell")
  assert.equal(knownNational("+44 7700 900123", "+44 7700 900123"), false, "with its code: the earlier rules")
  assert.equal(knownNational("+44 7700 900123", "tel 7700 900123"), false, "letters")
})

const page = (items: Partial<MapItem>[], over: Partial<PageMap> = {}): PageMap => ({ url: "https://tables.example/book/details", title: "Details", lang: "en", more: 0, part: 1, parts: 1, forms: [{ n: 1, fillable: true }], text: "Your details",
  items: items.map((i, n) => ({ id: String(n + 1), role: "textbox", label: "", form: 1, ...i })) as MapItem[], ...over }) as PageMap

const run = async (map: PageMap, calls: Array<Record<string, unknown>>, request: string) => {
  const acts: ToolCall[] = []
  let current = map
  const replies = calls.map((c) => ({ ok: true, call: { why: "", ...c } as unknown as ToolCall, verdict: { cls: "free", reason: c.tool === "select" ? "select" : "type" } }))
  const io = {
    map: async () => current,
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "select") current = { ...current, items: current.items.map((i) => (i.id === c.id ? { ...i, value: c.option } : i)) }
      return { ok: true, note: "typed" }
    },
    waitPage: async () => {}, ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 5, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const st = await drive(newState("p32", request, "en", map.url), withDial(io))
  return { acts, st }
}

test("32a: the national form typed beside a dial control — the control set from the person's number (four scripts)", async () => {
  const scripts: Array<[string, string, string, string[], string]> = [
    ["en", "Phone country code", "Telephone number", ["Cyprus (+357)", "United Kingdom (+44)", "Guernsey (+44)"], "Book it. Name Anna Petrova, phone +44 7700 900123."],
    ["ru", "Код страны", "Телефон", ["Кипр (+357)", "Великобритания (+44)", "Гернси (+44)"], "Забронируй. Имя Анна Петрова, телефон +44 7700 900123."],
    ["ja", "国番号", "電話番号", ["キプロス (+357)", "イギリス (+44)", "ガーンジー (+44)"], "予約して。名前はアンナ・ペトロワ、電話 +44 7700 900123。"],
    ["ar", "رمز الدولة", "رقم الهاتف", ["قبرص (+357)", "المملكة المتحدة (+44)", "غيرنزي (+44)"], "احجز. الاسم آنا بيتروفا، الهاتف +44 7700 900123."]
  ]
  for (const [lang, code, tel, options, request] of scripts) {
    for (const typed of ["7700 900123", "07700 900123"]) {
      const m = page([{ role: "select", label: code, options, value: options[0] }, { label: tel, type: "tel" }], { lang })
      const { acts, st } = await run(m, [{ tool: "type", id: "2", text: typed }], request)
      const sel = acts.find((a) => a.tool === "select")
      assert.equal(sel?.option, options[1], `${lang} ${typed}: ${JSON.stringify(acts)}`)
      assert.equal(acts.find((a) => a.tool === "type")?.text, "7700 900123", `${lang} ${typed}`)
      assert.equal(st.ruleCounts?.made_up, undefined, `${lang} ${typed}`)
    }
  }
})

test("32a: the page's own selection of the code's other country stands until the page refuses it, as with the whole number", async () => {
  const m = page([{ role: "select", label: "Country code", options: ["Canada (+1)", "United States (+1)"], value: "Canada (+1)" }, { label: "Telephone number", type: "tel" }])
  const { acts } = await run(m, [{ tool: "type", id: "2", text: "202 555 0123" }], "Book. Name Anna Petrova, phone +1 202 555 0123.")
  assert.deepEqual(acts.filter((a) => a.tool === "type").map((a) => a.text), ["202 555 0123"])
  // (The device owns the control now: a later invalid mark gets the other country of the code, as 15b does.)
  assert.ok(!acts.some((a) => a.tool === "select" && a.option === "Canada (+1)"))
})

test("32b: the national form on a plain phone field is the person's number; a one-digit difference is still refused (four scripts)", async () => {
  const scripts: Array<[string, string, string]> = [
    ["en", "Phone", "Book it. Name Anna Petrova, phone +44 7700 900123."],
    ["ru", "Телефон", "Забронируй. Имя Анна Петрова, телефон +44 7700 900123."],
    ["ja", "電話", "予約して。名前はアンナ・ペトロワ、電話 +44 7700 900123。"],
    ["ar", "الهاتف", "احجز. الاسم آنا بيتروفا، الهاتف +44 7700 900123."]
  ]
  for (const [lang, label, request] of scripts) {
    const m = page([{ label, type: "tel", auto: "tel" }], { lang })
    const ok = await run(m, [{ tool: "type", id: "1", text: "07700 900123" }], request)
    assert.deepEqual(ok.acts.filter((a) => a.tool === "type").map((a) => a.text), ["07700 900123"], `${lang}: typed as the person's`)
    assert.equal(ok.st.ruleCounts?.made_up, undefined, lang)
    const off = await run(m, [{ tool: "type", id: "1", text: "07700 900124" }], request)
    assert.equal(off.acts.filter((a) => a.tool === "type").length, 0, `${lang}: a one-digit difference`)
    assert.equal(off.st.ruleCounts?.made_up, 1, lang)
  }
})

test("32: no country from anything else — national digits with no international number known go in as before", async () => {
  const m = page([{ role: "select", label: "Country code", options: ["Cyprus (+357)", "United Kingdom (+44)"], value: "Cyprus (+357)" }, { label: "Telephone number", type: "tel" }])
  const { acts } = await run(m, [{ tool: "type", id: "2", text: "07700 900123" }], "Book it. Name Anna Petrova, phone 07700 900123.")
  assert.equal(acts.some((a) => a.tool === "select" || a.tool === "dial"), false, JSON.stringify(acts))
  assert.deepEqual(acts.filter((a) => a.tool === "type").map((a) => a.text), ["07700 900123"])
})
