// 2.8 (116), the owner on TestFlight: the tour after buying Pro or Ultra is long; say how long, and let it be skipped
// now and come back to later. «Later» on its card (or the panel closing on it) keeps the tour and the step it was on;
// the "…" menu then offers to go on from there. «Skip tour» and its last step end it for good. On its own, so the
// tests load it without the panel.

export interface PlanTourLater {
  // The plan whose tour it is, and whether it was Ultra's with Pro's steps (someone coming from below Pro).
  tier: "pro" | "ultra"
  full: boolean
  // The step it was put away on (a Guide.tsx GuideStep).
  step: string
  // When (ms).
  at: number
}

/** What storage holds, or null when it isn't a put-away tour. */
export function cleanPlanTourLater(stored: unknown): PlanTourLater | null {
  if (!stored || typeof stored !== "object") return null
  const o = stored as Record<string, unknown>
  if ((o.tier !== "pro" && o.tier !== "ultra") || typeof o.step !== "string" || !o.step) return null
  return { tier: o.tier, full: o.full === true, step: o.step, at: typeof o.at === "number" ? o.at : 0 }
}

/** Whether the menu offers it on this plan: Pro's on Pro or Ultra, Ultra's on Ultra (a plan left since: not offered). */
export function laterFits(plan: string, later: PlanTourLater | null): later is PlanTourLater {
  if (!later) return false
  return later.tier === "pro" ? plan === "pro" || plan === "ultra" : plan === "ultra"
}

/** Where it goes on from: the step it was on, or the first one if that step isn't in the tour (a newer build's). */
export function resumeAt<T extends string>(steps: readonly T[], later: PlanTourLater | null): number {
  const i = later ? steps.indexOf(later.step as T) : -1
  return i < 0 ? 0 : i
}
