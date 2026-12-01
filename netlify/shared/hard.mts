// Decision 48 (the owner, 2026-11-30: «Добавляй сильную модель»): the stronger model at a hard moment — one step at step 20,
// and one before a question goes to the person on a flexible request; each once a task, two a task at most; the driver
// model as now. Anything wider (more triggers, a higher cap, the strong model as the driver) needs his word.

export const HARD_CAP = 2
export type HardTrigger = "step20" | "before_question"
const TRIGGERS = new Set<HardTrigger>(["step20", "before_question"])

/** The triggers a task has used, as the device sends them (anything else ignored). */
export function hardDone(raw: unknown): Set<HardTrigger> {
  return new Set((Array.isArray(raw) ? raw : []).filter((x): x is HardTrigger => TRIGGERS.has(x as HardTrigger)))
}

/** Whether this step starts on the stronger model (step 20), and whether a second call may follow before a question. */
export function hardPlan(o: { on: boolean; named: boolean; strong: boolean; step: number; done: Set<HardTrigger> }): { step20: boolean; room: boolean } {
  const room = o.on && !o.named && o.done.size < HARD_CAP
  return { step20: room && !o.done.has("step20") && o.step === 20 && !o.strong, room }
}

/** Whether the driver's question is asked again of the stronger model (the step that asked, once a task, flexible requests only). */
export function hardAgain(o: { room: boolean; step20: boolean; done: Set<HardTrigger>; flexible: boolean; tool: string; onStrong: boolean }): boolean {
  return o.room && !o.step20 && !o.onStrong && !o.done.has("before_question") && o.flexible && o.tool === "ask_user"
}
