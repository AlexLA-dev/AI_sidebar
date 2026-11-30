// Round 150's real run (the specific set, a salon site's day strip — a W): «mar 08 2026-12-08», Italian «mar» for Tuesday, was
// read as March, the asked 8 December «not shown», and the run moved to the 9th. A whole ISO date in a label is its day. Four
// scripts' strips.
import assert from "node:assert/strict"
import { test } from "node:test"

import { dayOf } from "../src/shared/agent/dates.ts"

test("a whole ISO date in a day label is that label's day (four scripts' strips)", () => {
  for (const label of ["mar 08 2026-12-08", "mar. 8 2026-12-08", "Di., 08.12. 2026-12-08", "8日(火) 2026-12-08", "вт, 8 дек. 2026-12-08"]) assert.equal(dayOf(label, "2026-12-08"), "2026-12-08", label)
  // As before without one: a month word and a number.
  assert.equal(dayOf("8 mar 2027", "2026-12-08"), "2027-03-08")
  assert.equal(dayOf("Tue 8 Dec", "2026-12-01"), "2026-12-08")
})
