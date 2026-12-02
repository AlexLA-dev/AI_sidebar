// Round 149's arm, the director's decision 41: the quality refusals soft — refused once with their reason, the same call
// made again passes (noted); the safety classes stay hard; `place_other` is hard when the place is the person's own.
import assert from "node:assert/strict"
import { test } from "node:test"

import { newState, softPass, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { ToolCall } from "../src/shared/agent/types.ts"

const on = { softRefusals: true } as unknown as RunnerIO
const off = {} as unknown as RunnerIO
const call = (c: Partial<ToolCall>) => ({ why: "", ...c }) as ToolCall

test("41: a soft rule refuses once, the same call again passes; another control is a new call", () => {
  const st = newState("s41", "Book a table", "en", "https://x.example")
  assert.equal(softPass(st, on, "list_open", call({ tool: "click", id: "7" })), false)
  assert.equal(softPass(st, on, "list_open", call({ tool: "click", id: "7" })), true)
  assert.equal(softPass(st, on, "list_open", call({ tool: "click", id: "8" })), false)
  assert.deepEqual(st.softPassed, ["list_open"])
  // (A question: the second ask passes whatever its words.)
  assert.equal(softPass(st, on, "place_find", call({ tool: "ask_user", question: "Which place?" })), false)
  assert.equal(softPass(st, on, "place_find", call({ tool: "ask_user", question: "Where should I book?" })), true)
})

test("41: hard rules and the arm off never pass; place_other is hard for the person's own place", () => {
  const st = newState("s41h", "Book a table at Chez Janou", "en", "https://x.example")
  for (const name of ["made_up", "days_unset", "time_bound", "service_unasked", "price_limit", "book_again"]) {
    softPass(st, on, name, call({ tool: "click", id: "1" }))
    assert.equal(softPass(st, on, name, call({ tool: "click", id: "1" })), false, name)
  }
  softPass(st, off, "list_open", call({ tool: "click", id: "2" }))
  assert.equal(softPass(st, off, "list_open", call({ tool: "click", id: "2" })), false)
  st.plan = { booking: { venue: "Chez Janou" } } as never
  softPass(st, on, "place_other", call({ tool: "go", id: "3" }))
  assert.equal(softPass(st, on, "place_other", call({ tool: "go", id: "3" })), false, "the person's own place")
  const chosen = newState("s41c", "Book any Italian table", "en", "https://x.example")
  softPass(chosen, on, "place_other", call({ tool: "go", id: "3" }))
  assert.equal(softPass(chosen, on, "place_other", call({ tool: "go", id: "3" })), true, "the rules chose the place")
})
