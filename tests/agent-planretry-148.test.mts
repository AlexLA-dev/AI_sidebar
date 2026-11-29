// Round 148, the director's decision 34 (round 147: a ticketing site's first call came back HTTP 504 in 3 of 6 starts — the
// plan cut at its cap, asked again with twice the room, past the platform's time): a plan call that timed out, came back
// 5xx or was cut is asked once more at effort low, the same model, within the time left; the reason goes back as
// planRetried. Anything else, or too little time left, is the error as before. The step calls don't change.
import assert from "node:assert/strict"
import { test } from "node:test"

import { ActError, planTask } from "../netlify/shared/act.mts"

const RAW = { label: "Book a table", steps: ["Choose the time"], questions: [], risky: [], prices: [], fromChat: "", chatPlace: "", booking: null }
const USAGE = { model: "m", input: 1, cacheRead: 0, cacheWrite: 0, output: 300, thinking: 0 }
const input = { request: "Book a table for 2 tonight at 19:00", lang: "en", map: { url: "https://tables.example/r/1", title: "A restaurant", lang: "en", forms: [], more: 0, part: 1, parts: 1, text: "", items: [] } as never, log: [] }
type Sent = { cap: number; effort: string; timeoutMs: number }

const run = async (first: Error | null, opts: { deadline?: number; second?: Error | null } = {}) => {
  const sent: Sent[] = []
  const out = await planTask(input, {
    model: "m", effort: "medium", deadline: opts.deadline ?? Date.now() + 28_000,
    ask: async (_c, o) => {
      sent.push(o as Sent)
      if (sent.length === 1 && first) throw first
      if (sent.length === 2 && opts.second) throw opts.second
      return { data: RAW, usage: USAGE }
    }
  }).then((p) => ({ p, err: null }), (err) => ({ p: null, err }))
  return { sent, ...out }
}

test("34: a timed-out or 5xx plan call is asked once more at effort low, the same cap; the reason goes back", async () => {
  for (const reason of ["timeout", "status_500", "status_529"]) {
    const { sent, p } = await run(new ActError(reason, "x"))
    assert.equal(sent.length, 2, reason)
    assert.equal(sent[0].effort, "medium", reason)
    assert.equal(sent[1].effort, "low", reason)
    assert.equal(sent[1].cap, sent[0].cap, reason)
    assert.equal(p?.planRetried, reason)
    assert.equal(p?.retried, false, `${reason}: not a cut`)
    assert.equal(p?.plan.label, "Book a table")
  }
})

test("34: a cut plan is asked once more at effort low with twice the room (round 141's retry, now at low)", async () => {
  const { sent, p } = await run(new ActError("cut", "cut", "{", 2500))
  assert.deepEqual(sent.map((s) => [s.effort, s.cap]), [["medium", 2500], ["low", 5000]])
  assert.equal(p?.retried, true)
  assert.equal(p?.planRetried, "cut")
})

test("34: the first call leaves room for the retry; the retry gets what is left before the deadline", async () => {
  const { sent } = await run(new ActError("timeout", "x"), { deadline: Date.now() + 28_000 })
  assert.ok(sent[0].timeoutMs <= 18_100 && sent[0].timeoutMs >= 17_000, String(sent[0].timeoutMs))
  assert.ok(sent[1].timeoutMs <= 28_000 && sent[1].timeoutMs > 20_000, String(sent[1].timeoutMs))
})

test("34: no retry for anything else, nor with too little time left; a failed retry is the error, once", async () => {
  const bad = await run(new ActError("status_400", "x"))
  assert.equal(bad.sent.length, 1)
  assert.equal((bad.err as ActError).reason, "status_400")
  const late = await run(new ActError("timeout", "x"), { deadline: Date.now() + 4_000 })
  assert.equal(late.sent.length, 1)
  assert.equal((late.err as ActError).reason, "timeout")
  const twice = await run(new ActError("timeout", "x"), { second: new ActError("timeout", "y") })
  assert.equal(twice.sent.length, 2)
  assert.equal((twice.err as ActError).message, "y")
  const ok = await run(null)
  assert.equal(ok.sent.length, 1)
  assert.equal(ok.p?.planRetried, undefined)
})
