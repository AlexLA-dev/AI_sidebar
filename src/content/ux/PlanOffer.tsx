// The plans message in the chat (build 91, the owner: «сообщение в чате с предложением подписаться (месяц vs год, pro vs
// ultra)»): where an answer would have been — out of answers, the chat's memory (Pro), a Pro or an Ultra feature — what
// the plan adds, Pro or Ultra, monthly or yearly with the App Store's price on this device and the yearly saving (the
// plans sheet's data, shared by the app), and a button that opens the app on that plan and period. One component for
// all of them; each place adds its own (the discount, a note, the own key, Retry).

import type { ComponentChildren, VNode } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"

import { t } from "../../shared/i18n"
import { productOf, startPeriod, type PaidPlan, type Period } from "../../shared/plan"
import type { StatusInfo } from "../../shared/types"
import { agentSold } from "../../shared/agentSwitch"
import { useAgentSwitch } from "../agentSwitch"
import { currencyCode, tierLines, yearlySaving } from "../Plans"
import * as Icon from "../icons"
import { lastPrices } from "../store"

// "agent" (2.8): the agent asked for without Pro (the «Do it on this page?» chip, Do in «+», the quick chip, the server's
// PRO_ONLY), the same plans message as the other Pro features.
export type OfferPlace = "limit" | "memory" | "pro_only" | "ultra_only" | "agent"

export interface OfferChoice {
  plan: Exclude<PaidPlan, "byok">
  period: Period
}

/** The yearly saving for `plan`, as the app figured it or from the two prices (null: unknown or under 5%). */
export function savingOf(prices: Record<string, string>, plan: PaidPlan): number | null {
  const yearly = productOf(plan, "yearly")
  return Number(prices[`${yearly}#percent`]) || yearlySaving(prices[productOf(plan, "monthly")], prices[yearly])
}

/** The App Store's prices, or the last ones this device had (build 92: "Choose Pro" came with no price at all). */
export function usePrices(status: StatusInfo | null): Record<string, string> {
  const [keptPrices, setKeptPrices] = useState<Record<string, string>>({})
  useEffect(() => void lastPrices().then(setKeptPrices), [])
  const given = status?.store?.prices ?? {}
  return Object.keys(given).length ? given : keptPrices
}

/** Whether the answers are back (Retry shows up then): from `at` (ms) on; null is now; "unknown" while the server hasn't
 *  said when (2.8: no made-up time, Retry waits). Turns true by itself at that moment. */
export function useAnswersBack(at: number | null | "unknown" | undefined): boolean {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!at || at === "unknown" || at <= now) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(at - now + 500, 2_147_000_000))
    return () => clearTimeout(timer)
  }, [at, now])
  return at !== "unknown" && (!at || at <= now)
}

/**
 * How far to scroll the chat (px, down) so a plans message that just appeared is in view (the director on #273: the
 * agent's opened below the fold on iPhone, only its title above the field). The whole card when it fits; else its plan
 * and the button under it (the button's bottom at the list's), the title scrolled off rather than the button. Never up.
 */
export function revealDelta(list: { top: number; bottom: number }, card: { top: number; bottom: number }, button: { bottom: number } | null, pad = 8): number {
  const room = list.bottom - list.top - pad
  const fits = card.bottom - card.top <= room
  const end = fits || !button ? card.bottom : button.bottom + pad
  const delta = end - (list.bottom - pad)
  if (delta <= 0) return 0
  // A card that fits never goes above the list's top.
  return fits ? Math.min(delta, Math.max(0, card.top - list.top)) : delta
}

export function PlanOffer({ place, status, title, body, lines, plans = ["pro", "ultra"], focus, extra, retryAt, onRetry, onChoose, onEvent, onClose }: {
  place: OfferPlace
  status: StatusInfo | null
  title: string
  body?: ComponentChildren
  // What the feature itself does (Find similar, Ask your chats), above the choice.
  lines?: string[]
  // The plans to choose from (Ultra alone for an Ultra feature, or for someone who has Pro), the first one picked.
  plans?: Array<OfferChoice["plan"]>
  focus?: OfferChoice["plan"]
  // The place's own actions under the button (the discount, a note, the own key).
  extra?: ComponentChildren
  // Retry the question: shown from `retryAt` (ms) on (when the answers are back); null when it is now; "unknown"
  // while the server hasn't said when (2.8: no made-up time, Retry waits).
  retryAt?: number | null | "unknown"
  onRetry?: () => void
  onChoose: (choice: OfferChoice) => void
  onEvent: (action: "shown" | "choose" | "retry" | "close", choice?: OfferChoice) => void
  onClose?: () => void
}): VNode {
  const prices = usePrices(status)
  const facts = status?.plans
  // Pro's agent line (F8) while the server has the agent on; not in the agent's own message, whose title says it already.
  const agent = agentSold(useAgentSwitch(status)) && place !== "agent"
  const [plan, setPlan] = useState<OfferChoice["plan"]>(focus && plans.includes(focus) ? focus : plans[0])
  // Monthly first (DEFAULT_PERIOD); a subscriber's own period when they're changing plan.
  const [period, setPeriod] = useState<Period>(startPeriod(status?.store?.active ? status.store.productId : null))
  // Shown once per message.
  useEffect(() => onEvent("shown", { plan, period }), [])
  // In view as it comes, and again while its prices and the plan's facts come in (each makes it taller): it answers a
  // tap, like an answer (the chat scrolled to its end before it was this tall). Only while it settles.
  const ref = useRef<HTMLDivElement>(null)
  const since = useRef(Date.now())
  const priced = Object.keys(prices).length > 0
  useEffect(() => {
    if (Date.now() - since.current > 2_000) return
    const timer = setTimeout(() => {
      const card = ref.current
      const list = card?.closest<HTMLElement>(".cf-messages")
      if (!card || !list) return
      const button = card.querySelector<HTMLElement>(".cf-card-actions .cf-primary")
      const delta = revealDelta(list.getBoundingClientRect(), card.getBoundingClientRect(), button?.getBoundingClientRect() ?? null)
      if (delta > 0) list.scrollTop += delta
    }, 40)
    return () => clearTimeout(timer)
  }, [priced, Boolean(facts)])
  const answersBack = useAnswersBack(retryAt)
  const canRetry = Boolean(onRetry) && answersBack

  const monthly = prices[productOf(plan, "monthly")]
  const yearly = prices[productOf(plan, "yearly")]
  const price = period === "yearly" ? yearly : monthly
  const perMonth = period === "yearly" ? prices[`${productOf(plan, "yearly")}#perMonth`] : undefined
  const twelve = period === "yearly" ? prices[`${productOf(plan, "yearly")}#twelve`] : undefined
  const best = Math.max(0, ...plans.map((p) => savingOf(prices, p) ?? 0))
  const saving = period === "yearly" ? savingOf(prices, plan) : null
  const name = (p: OfferChoice["plan"]) => (p === "ultra" ? t("planUltra") : t("planPro"))
  const choose = () => {
    onEvent("choose", { plan, period })
    onChoose({ plan, period })
  }

  return (
    <div ref={ref} class={`cf-card cf-offer ${place}`} role="group" aria-label={title}>
      <div class="cf-upsell-head">
        <span class="cf-upsell-icon"><Icon.Sparkle size={18} /></span>
        <strong>{title}</strong>
        {onClose && <button type="button" class="cf-icon-btn cf-offer-close" onClick={() => { onEvent("close"); onClose() }} aria-label={t("close")}>×</button>}
      </div>
      {body && <p class="cf-offer-body">{body}</p>}
      {lines && lines.length > 0 && (
        <ul class="cf-upsell-list">{lines.map((line, i) => <li key={i}><span>{line}</span></li>)}</ul>
      )}
      {plans.length > 1 && (
        <div class="cf-seg cf-offer-plan" role="radiogroup" aria-label={t("plansTitle")}>
          {plans.map((p) => (
            <button type="button" key={p} role="radio" aria-checked={p === plan} class={p === plan ? "on" : ""} onClick={() => setPlan(p)}>{name(p)}</button>
          ))}
        </div>
      )}
      <div class="cf-seg cf-offer-period" role="radiogroup">
        {(["monthly", "yearly"] as const).map((p) => (
          <button type="button" key={p} role="radio" aria-checked={p === period} class={p === period ? "on" : ""} onClick={() => setPeriod(p)}>
            {p === "monthly" ? t("plansMonthly") : best ? t("plansYearlySave", String(best)) : t("plansYearly")}
          </button>
        ))}
      </div>
      {(price || facts) && (
        <div class="cf-offer-plan-card">
          {price && (
            <div class="cf-plan-top">
              <strong>{name(plan)}</strong>
              {saving !== null && <span class="cf-plan-save">{t("plansSave", String(saving))}</span>}
              <span class="cf-plan-price">{period === "yearly" ? t("plansPerYear", price) : t("plansPerMonth", price)}</span>
            </div>
          )}
          {perMonth && <div class="cf-plan-year"><span>{t("plansPerMonthYearly", perMonth)}</span>{twelve && <s aria-hidden="true">{twelve}</s>}</div>}
          {facts && <ul class="cf-plan-lines">{tierLines(plan, facts, undefined, agent).map((line, i) => <li key={i}>{line}</li>)}</ul>}
          {price && currencyCode(prices) && <p class="cf-hint cf-plans-currency">{t("plansCurrency", currencyCode(prices)!)}</p>}
        </div>
      )}
      <div class="cf-card-actions">
        <button type="button" class="cf-primary" onClick={choose}><Icon.Sparkle size={14} /> {t("plansChoose", name(plan))}</button>
        {/* Only once the answers are back (the director's acceptance 3: a greyed Retry beside «Choose» while they're out
            could only hit the limit again; when they're back is in the card's own text). */}
        {canRetry && (
          <button type="button" class="cf-secondary" onClick={() => { onEvent("retry"); onRetry!() }}>
            <Icon.Retry /> {t("retry")}
          </button>
        )}
      </div>
      {extra}
    </div>
  )
}
