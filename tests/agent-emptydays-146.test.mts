// Round 146, the director's decision 27: a day pressed inside the request's window shows no free time, and the day
// control offers later days in the window — the device presses the next offered one itself, up to the window's end or
// four days, and answers with the first day that shows times (and which were empty). None: the device's line names the
// nearest day beyond the window, and the true question passes.
import assert from "node:assert/strict"
import { test } from "node:test"

import { drive, newState, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const DAYS: Array<[string, string]> = [["d4", "Fri 4 Dec"], ["d5", "Sat 5 Dec"], ["d6", "Sun 6 Dec"], ["d7", "Mon 7 Dec"], ["d9", "Wed 9 Dec"]]
// A strip whose first days are «available» but have no times; `times` per day id.
function strip(times: Record<string, string[]>) {
  let chosen = ""
  const acted: ToolCall[] = []
  const page = (): PageMap => ({ url: "https://salon.example/book", title: "Book", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: chosen && !(times[chosen] ?? []).length ? "No times available on this day" : "Choose a day",
    items: [
      ...DAYS.map(([id, label]) => ({ id, role: "button", label, ...(id === chosen ? { state: ["selected"] } : {}) })),
      ...(times[chosen] ?? []).map((t, n) => ({ id: `t${n}`, role: "button", label: t })),
      ...(chosen && !(times[chosen] ?? []).length ? [{ id: "tx", role: "button", label: "10:00", state: ["disabled"] }] : [])
    ] as MapItem[] }) as PageMap
  const io = (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {},
    act: async (c: ToolCall) => { acted.push(c); if (c.tool === "click" && c.id?.startsWith("d")) chosen = c.id; return { ok: true, note: "the page changed", changed: true } },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 5
  } as unknown as RunnerIO)
  return { acted, io }
}
const planned = (): AgentState => {
  const s = newState("t27", "Book a haircut any day this week after 17:00", "en", "https://salon.example/book")
  s.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", dayLast: "2026-12-07", window: "this_week", personal: false, from: "17:00", until: "21:00", minutes: 45 } } as unknown as TaskPlan
  return s
}
const press = (id: string): ActReply => ({ ok: true, call: { tool: "click", id, date: "2026-12-04", why: "" }, verdict: { cls: "free", reason: "click" }, target: `button "${DAYS.find(([d]) => d === id)![1]}"` })

test("27: the first two «available» days have no times — the device presses on and the third shows them", async () => {
  const s = strip({ d6: ["18:30", "19:00"] })
  const st = await drive(planned(), s.io([press("d4")]))
  const line = st.log.find((l) => l.call.tool === "click" && l.call.id === "d4")?.result ?? ""
  assert.match(line, /Fri, 4 Dec 2026, Sat, 5 Dec 2026 show no free time in the asked hours, so the device pressed the next days in the window itself: .*6 Dec.* shows 18:30, 19:00 — it's the chosen day now/, st.log.map((l) => l.result).join(" | "))
  assert.deepEqual(s.acted.map((c) => c.id), ["d4", "d5", "d6"])
})

test("27: none in the window — the nearest day beyond it is named, and the question passes at once", async () => {
  const s = strip({ d9: ["18:00"] })
  const st = await drive(planned(), s.io([press("d4"), { ok: true, call: { tool: "ask_user", question: "Nothing is free this week. Wed 9 Dec at 18:00?", why: "" }, verdict: { cls: "free", reason: "read" }, target: null }]))
  const line = st.log.find((l) => l.call.tool === "click" && l.call.id === "d4")?.result ?? ""
  assert.match(line, /show no free time in the asked hours \(the device pressed them itself\); the page's nearest day beyond the request's window is «Wed 9 Dec»/, line)
  assert.deepEqual(s.acted.map((c) => c.id), ["d4", "d5", "d6", "d7"], "up to the window's end; never beyond it")
  assert.equal(st.status, "asked", st.log.map((l) => l.result).join(" | "))
})

test("27: a day with times is left as it is; a day outside the window isn't walked", async () => {
  const s = strip({ d4: ["18:30"] })
  await drive(planned(), s.io([press("d4")]))
  assert.deepEqual(s.acted.map((c) => c.id), ["d4"])
  const t = strip({})
  await drive(planned(), t.io([press("d9")]))
  assert.deepEqual(t.acted.map((c) => c.id), ["d9"], "the pressed day is beyond the window: nothing walked")
})
