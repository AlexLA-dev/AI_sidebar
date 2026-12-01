// Round 151's head, decision 48 (the owner, 2026-11-30: «Добавляй сильную модель»): one step from the stronger model before a
// question goes to the person on a flexible request, and one at step 20; each once a task, two a task at most; the driver as
// now; on by default behind AGENT_HARD_STEP (off restores the behaviour before it); the step's event says the trigger; the
// cost line counts both calls.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { HARD_CAP, hardAgain, hardDone, hardPlan } from "../netlify/shared/hard.mts"

const none = hardDone([])

test("48: step 20 starts on the stronger model once; never when off, named, already used or a strong retry", () => {
  assert.equal(hardPlan({ on: true, named: false, strong: false, step: 20, done: none }).step20, true)
  for (const step of [19, 21, 0]) assert.equal(hardPlan({ on: true, named: false, strong: false, step, done: none }).step20, false, `step ${step}`)
  assert.equal(hardPlan({ on: false, named: false, strong: false, step: 20, done: none }).step20, false, "off")
  assert.equal(hardPlan({ on: true, named: true, strong: false, step: 20, done: none }).step20, false, "a measuring request's named driver")
  assert.equal(hardPlan({ on: true, named: false, strong: false, step: 20, done: hardDone(["step20"]) }).step20, false, "once a task")
  assert.equal(hardPlan({ on: true, named: false, strong: true, step: 20, done: none }).step20, false, "already the strong retry")
})

test("48: a question on a flexible request is asked again of the stronger model once; never on a named day or another tool", () => {
  const room = hardPlan({ on: true, named: false, strong: false, step: 7, done: none }).room
  const base = { room, step20: false, done: none, flexible: true, tool: "ask_user", onStrong: false }
  assert.equal(hardAgain(base), true)
  assert.equal(hardAgain({ ...base, flexible: false }), false, "a named-day request")
  assert.equal(hardAgain({ ...base, tool: "click" }), false, "not a question")
  assert.equal(hardAgain({ ...base, done: hardDone(["before_question"]) }), false, "once a task")
  assert.equal(hardAgain({ ...base, onStrong: true }), false, "the step was on the stronger model already")
  assert.equal(hardAgain({ ...base, step20: true }), false, "not twice in one step")
})

test("48: two a task at most — after both triggers, neither", () => {
  assert.equal(HARD_CAP, 2)
  const both = hardDone(["step20", "before_question", "junk"])
  assert.equal(both.size, 2)
  const p = hardPlan({ on: true, named: false, strong: false, step: 20, done: both })
  assert.deepEqual(p, { step20: false, room: false })
  assert.equal(hardAgain({ room: p.room, step20: false, done: both, flexible: true, tool: "ask_user", onStrong: false }), false)
})

test("48: on by default behind AGENT_HARD_STEP; the act endpoint uses the module, says the trigger, counts both calls; the device keeps them", () => {
  const config = readFileSync("netlify/shared/config.mts", "utf8")
  assert.match(config, /hardStep: \(env\("AGENT_HARD_STEP"\) \?\? "on"\)\.trim\(\) !== "off"/)
  const act = readFileSync("netlify/functions/v2-act.mts", "utf8")
  assert.match(act, /hardPlan\(\{ on: hardOn, named: !!named, strong, step, done \}\)/)
  assert.match(act, /usage: \[\.\.\.out\.usage, \.\.\.again\.usage\]/, "both calls in the cost line")
  assert.match(act, /reason: out\.verdict\.reason, strong, retries: out\.retries, \.\.\.\(hard \? \{ hard \} : \{\}\)/, "the event says the trigger")
  assert.doesNotMatch(act, /HARD_CAP\s*=/, "the cap lives in one place")
  const runner = readFileSync("src/shared/agent/runner.ts", "utf8")
  assert.match(runner, /flexible: !!state\.plan\?\.booking && !namedDay\(state\), hard: state\.hard \?\? \[\]/)
  assert.match(runner, /if \(reply\.hard === "step20" \|\| reply\.hard === "before_question"\) state\.hard = /)
})
