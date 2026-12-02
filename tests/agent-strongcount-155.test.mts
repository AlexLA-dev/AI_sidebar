// Decision 54 (the director, after round 154r: booking w1 made five calls to the stronger model — three steps the driver
// had failed twice, 48's step 20, and 48's re-ask before a question): the owner's «at most two strong steps a task» covers
// every path — 48's triggers, needsStrong («failed twice»), nextStep's third try, any re-ask: one count a task, at most
// HARD_CAP calls, first come first served; after that the step runs on the driver. The reply's model is the model that
// answered. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { HARD_CAP, hardDone, strongSpent, strongStep } from "../netlify/shared/hard.mts"
import type { LogEntry, PageMap } from "../src/shared/agent/types.ts"

const DRIVER = "claude-haiku-5-5"
const STRONG = "claude-sonnet-5-5"
const L = {
  es: { request: "Reserva 2 noches en las primeras fechas libres", go: "Continuar", ask: "¿Qué fechas prefieres?" },
  en: { request: "Book 2 nights on the first free dates", go: "Continue", ask: "Which dates do you want?" },
  ru: { request: "Забронируй 2 ночи на первые свободные даты", go: "Продолжить", ask: "Какие даты выбрать?" },
  ja: { request: "最初の空いている日程で2泊予約して", go: "次へ", ask: "どの日程にしますか？" }
} as const
type Lang = keyof typeof L
const map = (lang: Lang) => ({ url: "https://hotels.example/x", title: "", lang, forms: [], more: 0, part: 1, parts: 1, text: "", items: [{ id: "1", role: "button", label: L[lang].go }] }) as unknown as PageMap
const failed: LogEntry[] = [{ call: { tool: "click", id: "1", why: "" }, result: "failed: element 9 is gone from the page" }, { call: { tool: "click", id: "1", why: "" }, result: "refused: not a day of this stay" }]
const fine: LogEntry[] = [{ call: { tool: "click", id: "1", why: "" }, result: "the page changed" }]

/** A fake model: per call, by the model asked — «bad» (a call the code refuses), «ask», or a press. */
function fake(script: (model: string, n: number) => "bad" | "ask" | "press", lang: Lang) {
  const calls: string[] = []
  const ask = async (_content: string, model: string) => {
    calls.push(model)
    const what = script(model, calls.length)
    const data = what === "bad" ? { tool: "click", id: "99", why: "" } : what === "ask" ? { tool: "ask_user", question: L[lang].ask, why: "" } : { tool: "click", id: "1", why: "" }
    return { data, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } as never }
  }
  return { calls, ask }
}

async function step(lang: Lang, o: { log: LogEntry[]; step: number; spent: number; done?: string[]; flexible?: boolean; script: (model: string, n: number) => "bad" | "ask" | "press" }) {
  const f = fake(o.script, lang)
  const ran = await strongStep({ request: L[lang].request, lang, map: map(lang), log: o.log }, {
    model: DRIVER, driver: DRIVER, strongModel: STRONG, fallback: STRONG, named: null, hardOn: true, step: o.step, done: hardDone(o.done ?? []), spent: o.spent,
    flexible: o.flexible ?? true, startHost: "hotels.example", confirmedHere: false, check: false, ask: f.ask
  })
  return { ...ran, calls: f.calls }
}

test("54: each path alone spends one strong call, and the reply names the model that answered (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    // «Failed twice» (needsStrong).
    let r = await step(lang, { log: failed, step: 5, spent: 0, script: () => "press" })
    assert.deepEqual([r.calls, r.strongCalls, r.model, r.strong], [[STRONG], 1, STRONG, true], `${lang} failed twice`)
    // 48's step 20.
    r = await step(lang, { log: fine, step: 20, spent: 0, script: () => "press" })
    assert.deepEqual([r.calls, r.strongCalls, r.model, r.hard], [[STRONG], 1, STRONG, "step20"], `${lang} step 20`)
    // The third try of a call the code refused twice.
    r = await step(lang, { log: fine, step: 5, spent: 0, script: (m) => (m === DRIVER ? "bad" : "press") })
    assert.deepEqual([r.calls, r.strongCalls, r.model], [[DRIVER, DRIVER, STRONG], 1, STRONG], `${lang} third try`)
    // 48's re-ask before a question: counted.
    r = await step(lang, { log: fine, step: 5, spent: 0, script: (m) => (m === DRIVER ? "ask" : "press") })
    assert.deepEqual([r.calls, r.strongCalls, r.model, r.hard], [[DRIVER, STRONG], 1, STRONG, "before_question"], `${lang} re-ask`)
  }
})

test("54: the r154r booking mix — failed twice ×3, then step 20, then a question — makes at most 2 strong calls, first come first served (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    let spent = 0
    const done: string[] = []
    const all: string[] = []
    for (const s of [
      { log: failed, step: 9, script: () => "press" as const },
      { log: failed, step: 10, script: () => "press" as const },
      { log: failed, step: 11, script: () => "press" as const },
      { log: fine, step: 12, script: (m: string) => (m === DRIVER ? "ask" as const : "press" as const) },
      { log: fine, step: 20, script: () => "press" as const }
    ]) {
      const r = await step(lang, { ...s, spent, done })
      spent += r.strongCalls
      if (r.hard) done.push(r.hard)
      all.push(...r.calls)
    }
    assert.equal(all.filter((m) => m === STRONG).length, HARD_CAP, `${lang}: ${all.join(" ")}`)
    assert.deepEqual(all.slice(0, 2), [STRONG, STRONG], `${lang} the first two «failed twice» steps took them`)
    assert.deepEqual(all.slice(2), [DRIVER, DRIVER, DRIVER], `${lang} then the driver: step 11, the question (no re-ask), step 20`)
    assert.deepEqual(done, [], `${lang} no 48 trigger ran`)
  }
})

test("54: retries on the stronger model spend the count too; with one call left the retry goes to the driver, and past the cap the third try is the driver's (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    // A «failed twice» step with one call left: its first try is strong, the code refuses it, the retry is the driver's.
    let r = await step(lang, { log: failed, step: 6, spent: 1, script: (_m, n) => (n === 1 ? "bad" : "press") })
    assert.deepEqual([r.calls, r.strongCalls], [[STRONG, DRIVER], 1], `${lang} retry past the cap`)
    // The cap reached (the director after r158r, booking w1): the driver's twice-refused call gets its third try on the
    // driver, not a bad_call in its place; a third refusal still ends the step.
    r = await step(lang, { log: fine, step: 6, spent: 2, script: (_m, n) => (n <= 2 ? "bad" : "press") })
    assert.deepEqual([r.calls, r.strongCalls, r.out.call.tool, r.model], [[DRIVER, DRIVER, DRIVER], 0, "click", DRIVER], `${lang} third try on the driver`)
    r = await step(lang, { log: fine, step: 6, spent: 2, script: () => "bad" })
    assert.deepEqual([r.calls, r.strongCalls, r.out.verdict.reason], [[DRIVER, DRIVER, DRIVER], 0, "bad_call"], `${lang} three refusals end the step`)
    // A re-ask with one call left after a third try that took the other: none.
    r = await step(lang, { log: fine, step: 6, spent: 1, script: (m, n) => (n <= 2 ? "bad" : m === STRONG ? "ask" : "ask") })
    assert.equal(r.calls.filter((m) => m === STRONG).length, 1, `${lang} third try took the last call: ${r.calls.join(" ")}`)
    assert.equal(r.hard, undefined, `${lang} no re-ask past the cap`)
  }
})

test("54: the task's count — the device's, else a device from before it (failed-twice steps plus 48's triggers)", () => {
  assert.equal(strongSpent({ strongCalls: 2 }), 2)
  assert.equal(strongSpent({ strongUsed: 1, hard: ["step20"] }), 2)
  assert.equal(strongSpent({ strongCalls: 1, strongUsed: 3 }), 3)
  assert.equal(strongSpent({ strongCalls: "x", hard: ["junk"] }), 0)
})

test("54, the director after r155c: a measuring request's named driver — no strong step, no 48 trigger, but its third try still goes to the stronger model within the count (four scripts)", async () => {
  for (const lang of Object.keys(L) as Lang[]) {
    const f = fake((m) => (m === DRIVER ? "bad" : "press"), lang)
    const r = await strongStep({ request: L[lang].request, lang, map: map(lang), log: failed }, {
      model: DRIVER, driver: DRIVER, strongModel: STRONG, fallback: STRONG, named: DRIVER, hardOn: true, step: 20, done: hardDone([]), spent: 0,
      flexible: true, startHost: "hotels.example", confirmedHere: false, check: false, ask: f.ask
    })
    assert.deepEqual([f.calls, r.strongCalls, r.hard, r.strong], [[DRIVER, DRIVER, STRONG], 1, undefined, false], lang)
  }
})
