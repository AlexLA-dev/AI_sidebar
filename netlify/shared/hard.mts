// Decision 48 (the owner, 2026-11-30: «Добавляй сильную модель»): the stronger model at a hard moment — one step at step 20,
// and one before a question goes to the person on a flexible request; each once a task; the driver model as now.
// Decision 54 (the director, after round 154r — booking w1 made five calls to the stronger model): the owner's «at most two
// a task» covers every path to the stronger model — 48's triggers, a step the driver failed twice (needsStrong), the
// third try of a call the code refused twice, and any re-ask: one count a task, at most HARD_CAP calls, first come first
// served; after that the step runs on the driver. Anything wider needs his word.

import { needsStrong, nextStep, type StepInput, type StepOptions, type StepOutput } from "./act.mts"
import type { LogEntry } from "../../src/shared/agent/types.ts"

export const HARD_CAP = 2
export type HardTrigger = "step20" | "before_question"
const TRIGGERS = new Set<HardTrigger>(["step20", "before_question"])

/** The triggers a task has used, as the device sends them (anything else ignored). */
export function hardDone(raw: unknown): Set<HardTrigger> {
  return new Set((Array.isArray(raw) ? raw : []).filter((x): x is HardTrigger => TRIGGERS.has(x as HardTrigger)))
}

/** Decision 54: the stronger model's calls the task has made — the device's count (strongCalls); a device from before it
 *  counted only the «failed twice» steps (strongUsed) and 48's triggers (hard), each at least one call. */
export function strongSpent(task: { strongCalls?: unknown; strongUsed?: unknown; hard?: unknown }): number {
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0))
  return Math.max(n(task.strongCalls), n(task.strongUsed) + hardDone(task.hard).size)
}

/** Which model the step starts on: the stronger one when the driver failed twice in a row (needsStrong) or at step 20
 *  (48), while the task's count has room. A measuring request's named driver starts every step on that driver and takes no
 *  48 trigger, as before decision 54 — its third try still goes to the stronger model within the count (the director after
 *  r155c: the stand's en tasks-groups ended on «bad_call» with no third try). */
export function hardPlan(o: { on: boolean; named: boolean; strong: boolean; step: number; done: Set<HardTrigger>; spent?: number }): { step20: boolean; strong: boolean; left: number; room: boolean } {
  const left = Math.max(0, HARD_CAP - (o.spent ?? o.done.size))
  const strong = !o.named && o.strong && left > 0
  const step20 = !o.named && o.on && left > 0 && !strong && !o.done.has("step20") && o.step === 20
  return { step20, strong, left, room: !o.named && o.on && left > 0 }
}

/** Whether the driver's question is asked again of the stronger model (48: the step that asked, once a task, flexible
 *  requests only) — only while the task's count has a call left after this step's own. */
export function hardAgain(o: { room: boolean; step20: boolean; done: Set<HardTrigger>; flexible: boolean; tool: string; onStrong: boolean; left?: number }): boolean {
  return o.room && (o.left ?? 1) > 0 && !o.step20 && !o.onStrong && !o.done.has("before_question") && o.flexible && o.tool === "ask_user"
}

/** One step under decision 54's count: its model, the code's retries and third try, and 48's re-ask before a question;
 *  every call to the stronger model spends the task's count. Returns the step, the trigger used, and the calls spent. */
export async function strongStep(input: StepInput & { log?: LogEntry[] }, opts: StepOptions & { driver: string; strongModel: string; named: string | null; hardOn: boolean; step: number; done: Set<HardTrigger>; spent: number; flexible: boolean }): Promise<{ out: StepOutput; strong: boolean; hard?: HardTrigger; strongCalls: number; model: string }> {
  const plan = hardPlan({ on: opts.hardOn, named: !!opts.named, strong: needsStrong(input.log ?? []), step: opts.step, done: opts.done, spent: opts.spent })
  const model = opts.named ?? (plan.strong || plan.step20 ? opts.strongModel : opts.driver)
  const base = { ...opts, strongModel: opts.strongModel, driver: opts.driver, fallback: opts.fallback ?? opts.strongModel }
  let out = await nextStep(input, { ...base, model, strongLeft: plan.left })
  const spentHere = () => (out.models ?? []).filter((m) => m === opts.strongModel).length
  let hard: HardTrigger | undefined = plan.step20 && (out.models ?? [])[0] === opts.strongModel ? "step20" : undefined
  const leftAfter = plan.left - spentHere()
  if (!hard && hardAgain({ room: plan.room, step20: plan.step20, done: opts.done, flexible: opts.flexible, tool: out.call.tool, onStrong: model === opts.strongModel, left: leftAfter })) {
    const again = await nextStep(input, { ...base, model: opts.strongModel, strongLeft: leftAfter })
    out = { ...again, usage: [...out.usage, ...again.usage], retries: out.retries + again.retries, models: [...(out.models ?? []), ...(again.models ?? [])] }
    hard = "before_question"
  }
  const models = out.models ?? [model]
  return { out, strong: plan.strong, ...(hard ? { hard } : {}), strongCalls: spentHere(), model: models[models.length - 1] }
}
