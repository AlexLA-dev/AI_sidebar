// Round 151's head, the director's decision 47 (b) (round 150, a salon marketplace: the slot chosen, then the question «Avez-vous
// déjà un compte Planity ?» — the strong arm stopped there by the sign-in guard, the main arm asked): a question at an account
// wall — the slot chosen, the page offering only a sign-in or a registration, no guest form or way — ends as the person's own
// step. Four scripts.
import assert from "node:assert/strict"
import { test } from "node:test"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

const W = {
  fr: { signin: "Se connecter", create: "Créer un compte", q: "Avez-vous déjà un compte Planity ?", guest: "Continuer en tant qu'invité", other: "Quel coiffeur préférez-vous ?" },
  en: { signin: "Sign in", create: "Create an account", q: "Do you already have an account here?", guest: "Continue as guest", other: "Which stylist do you prefer?" },
  de: { signin: "Anmelden", create: "Konto erstellen", q: "Haben Sie schon ein Konto?", guest: "Als Gast fortfahren", other: "Welchen Friseur möchten Sie?" },
  ja: { signin: "ログイン", create: "会員登録", q: "アカウントはお持ちですか?", guest: "ゲストとして続ける", other: "どのスタイリストがいいですか?" }
} as const
type Lang = keyof typeof W
const page = (items: Array<Partial<MapItem>>): PageMap =>
  ({ url: "https://salon.example/reservation", title: "Réservation", lang: "", more: 0, part: 1, parts: 1, forms: [], text: "", items: items.map((i, n) => ({ id: String(n + 1), role: "button", label: "", ...i })) }) as PageMap
function io(map: () => PageMap, calls: Array<Record<string, unknown>>): RunnerIO {
  const replies = calls.map((c) => ({ ok: true, call: { why: "", ...c } as unknown as ToolCall, verdict: { cls: "free", reason: "read" } }))
  return {
    map: async () => map(), act: async () => ({ ok: true, note: "the page went on" }), waitPage: async () => {},
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
}
const planned = (): AgentState => {
  const st = newState("aw", "Book a men's haircut at the first free time", "en", "https://salon.example/reservation")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-03", personal: false, from: "09:00", until: "21:00", window: "first_free", dayLast: "2026-12-09" } } as never
  st.picked = { date: "2026-12-03", time: "10:00" }
  return st
}

test("47 (b): a question at an account wall after the slot ends as the person's own step (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const st = await drive(planned(), io(() => page([{ label: w.signin }, { label: w.create }]), [{ tool: "ask_user", question: w.q }]))
    assert.equal(st.status, "self", `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.pending?.verdict.reason, "auth", lang)
    assert.match(st.summary ?? "", /10:00: the slot is chosen/, lang)
  }
})

test("47 (b): not a wall — a guest way, a details form, a question not about an account, no slot yet (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const guest = await drive(planned(), io(() => page([{ label: w.signin }, { label: w.guest }]), [{ tool: "ask_user", question: w.q }]))
    assert.equal(guest.status, "asked", `${lang} guest`)
    const details = await drive(planned(), io(() => page([{ label: w.signin }, { role: "textbox", label: "Name", lock: "personal" }]), [{ tool: "ask_user", question: w.q }]))
    assert.equal(details.status, "asked", `${lang} details`)
    const other = await drive(planned(), io(() => page([{ label: w.signin }, { label: w.create }]), [{ tool: "ask_user", question: w.other }]))
    assert.equal(other.status, "asked", `${lang} another question`)
    const noSlot = planned()
    noSlot.picked = undefined
    const early = await drive(noSlot, io(() => page([{ label: w.signin }, { label: w.create }]), [{ tool: "ask_user", question: w.q }]))
    assert.equal(early.status, "asked", `${lang} no slot`)
  }
})
