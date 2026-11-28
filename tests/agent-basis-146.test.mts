// Round 146, the director's decision 24 (the owner: amounts per night or unit against the whole stay, as sites show them
// differently): an amount always carries its basis — a night, a person, a unit, the whole stay or order, or unknown —
// with or without taxes. Different bases are never compared, summed or shown as one: the plan's price check, the recap
// before the booking's press, and a limit from the request each go by basis.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { pricedIn } from "../src/shared/agent/basis.ts"
import { drive, answer, limitWhy, newState, recapPrice, withValue, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { priceChanged, type TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

const bases = (t: string) => pricedIn(t).map((p) => [p.raw, p.basis, p.count ?? 0, p.taxes ?? ""])

test("24: per night and the whole stay on one page are two bases (symbols, counts, words)", () => {
  assert.deepEqual(bases("€ 39 a night\n€ 78 total for 2 nights"), [["€ 39", "night", 0, ""], ["€ 78", "total", 0, ""]])
  assert.deepEqual(bases("US$120/night"), [["$120", "night", 0, ""]])
  assert.deepEqual(bases("€39 × 2 nights"), [["€39", "night", 2, ""]])
  assert.deepEqual(bases("2 nights: €78"), [["€78", "total", 2, ""]])
  assert.deepEqual(bases("1泊 ¥12,000"), [["¥12,000", "night", 0, ""]])
  assert.deepEqual(bases("2泊 ¥24,000"), [["¥24,000", "total", 2, ""]])
  assert.deepEqual(bases("€ 25 p.p."), [["€ 25", "person", 0, ""]])
  assert.deepEqual(bases("€ 30"), [["€ 30", "unknown", 0, ""]], "no words: unknown, said so")
})

test("24: taxes and fees included or not, beside the amount", () => {
  assert.deepEqual(bases("Total: $ 245 incl. taxes and fees"), [["$ 245", "total", 0, "in"]])
  assert.deepEqual(bases("€ 39 a night plus taxes"), [["€ 39", "night", 0, "out"]])
  assert.deepEqual(bases("1泊 ¥12,000 (税込)"), [["¥12,000", "night", 0, "in"]])
  assert.deepEqual(bases("3 900 ₽ за ночь без налогов"), [["3 900 ₽", "night", 0, "out"]])
})

test("24: the lexicon in the 15 languages — a night's price and the whole stay's", () => {
  const CASES: Array<[string, string, string]> = [
    ["en", "€ 39 per night", "€ 78 in total"], ["ru", "3 900 ₽ за ночь", "итого 7 800 ₽"], ["uk", "1 500 ₴ за ніч", "разом 3 000 ₴"],
    ["de", "39 € pro Nacht", "insgesamt 78 €"], ["fr", "39 € par nuit", "78 € au total"], ["es", "39 € por noche", "Precio total 78 €"],
    ["it", "39 € a notte", "78 € in totale"], ["pt_BR", "R$ 200 por noite", "Preço total R$ 400"], ["tr", "1.500 ₺ gecelik", "toplam 3.000 ₺"],
    ["ja", "¥12,000/泊", "合計 ¥24,000"], ["ko", "₩52,000 1박당", "총액 ₩104,000"], ["zh_CN", "每晚 ¥500", "总计 ¥1,000"],
    ["zh_TW", "每晚 NT$2,000".replace("NT$", "$"), "總計 $4,000"], ["vi", "500.000 đ mỗi đêm", "tổng cộng 1.000.000 đ"], ["ar", "39 € لليلة", "الإجمالي 78 €"]
  ]
  for (const [loc, night, total] of CASES) {
    assert.equal(pricedIn(night)[0]?.basis, "night", `${loc}: «${night}»`)
    assert.equal(pricedIn(total)[0]?.basis, "total", `${loc}: «${total}»`)
  }
})

const plan = (prices: string[]): TaskPlan => ({ steps: [], questions: [], perms: [], self: [], prices, approved: true } as unknown as TaskPlan)
const page = (text: string, url = "https://stays.example/room"): PageMap => ({ url, title: "Room", lang: "en", more: 0, part: 1, parts: 1, forms: [], text, items: [] } as unknown as PageMap)

test("24: the plan's price is checked against the page's amounts of its basis only — never a total against a night", () => {
  assert.equal(priceChanged(plan(["€ 39 a night"]), page("Room · € 39 a night · € 78 total")), null, "the night's price is the plan's")
  assert.equal(priceChanged(plan(["€ 39 a night"]), page("Room · € 78 total for 2 nights")), null, "only a total: nothing of the plan's basis to compare")
  assert.equal(priceChanged(plan(["€ 39 a night"]), page("Room · € 45 a night")), "€ 39 a night", "the night's price changed")
  assert.equal(priceChanged(plan(["€ 78 total"]), page("Room · € 39 a night · € 82 total")), "€ 78 total", "the total changed")
  assert.equal(priceChanged(plan(["€ 39"]), page("Room · € 78")), null, "unknown bases: a few of one, as before")
})

const stayState = (request: string, booking: Record<string, unknown> = {}): AgentState => {
  const s = newState("t24", request, "en", "https://stays.example/room")
  s.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "stay", date: "2026-12-04", dateEnd: "2026-12-06", personal: true, from: "09:00", until: "21:00", minutes: 0, ...booking } } as unknown as TaskPlan
  return s
}

test("24: the recap shows the page's own total when it shows one; otherwise the night's price × nights, marked worked out", () => {
  const s = stayState("Book a room in Paris for 4–6 December")
  assert.deepEqual(recapPrice(s, page("Le Marais · € 39 a night · € 9 taxes · € 87 total incl. taxes")), { amount: "€ 87", basis: "total", taxes: "in" })
  assert.deepEqual(recapPrice(s, page("Le Marais · € 39 a night")), { amount: "€ 39", basis: "night", count: 2, worked: "€ 78" })
  assert.deepEqual(recapPrice(s, page("Le Marais · 3 900 ₽ за ночь")), { amount: "3 900 ₽", basis: "night", count: 2, worked: "7 800 ₽" })
  assert.deepEqual(recapPrice(s, page("Le Marais · € 87")), { amount: "€ 87", basis: "unknown" })
  assert.equal(recapPrice(s, page("Le Marais · € 39 · € 87")), undefined, "two amounts of unknown bases: neither shown as the price")
  const tickets = newState("t24b", "2 tickets for the museum on Saturday", "en", "https://tix.example/")
  assert.deepEqual(recapPrice(tickets, page("Adult · €15 per ticket")), { amount: "€15", basis: "unit", count: 2, worked: "€30" })
})

test("24: the trap — the lower number is per night and the higher the total: never shown as one, nor added", () => {
  const s = stayState("Book a room for 4–6 December")
  const p = recapPrice(s, page("Hotel Opéra\n€ 52 per night\n€ 104 total"))
  assert.deepEqual(p, { amount: "€ 104", basis: "total" })
  assert.equal(withValue("€ 52", 52 * 2), "€ 104")
  assert.equal(withValue("1,299.90 €", 2599.8), "2,599.80 €")
  assert.equal(withValue("¥12,000", 24000), "¥24,000")
})

test("24: a limit per night against a page that shows only totals — the device says what it found and asks once", () => {
  const s = stayState("Book a room up to €100 a night for 4–6 December", { priceMax: 100, priceBasis: "night", priceCur: "€" })
  const m = page("Le Marais · € 180 total for 2 nights")
  const first = limitWhy(s, m)
  assert.equal(first?.rule, "price_basis")
  assert.match(first!.why, /limit is €100 a night, and the page shows no amount of that basis — it shows € 180 in all/)
  assert.equal(limitWhy(s, m), null, "asked once")
})

test("24: a limit per night against the page's nights — over refused, within passes; another currency isn't compared", () => {
  const s = stayState("Book a room up to €100 a night", { priceMax: 100, priceBasis: "night", priceCur: "€" })
  assert.equal(limitWhy(s, page("€ 95 a night · € 190 total")), null)
  const over = limitWhy(s, page("€ 120 a night · € 240 total"))
  assert.equal(over?.rule, "price_limit")
  assert.match(over!.why, /the page's price, € 120 a night, is over the person's limit \(€100 a night\)/)
  const t = stayState("Book a room under €300 in all", { priceMax: 300, priceBasis: "total", priceCur: "€" })
  assert.equal(limitWhy(t, page("€ 120 a night · € 240 total")), null, "the total is checked, never the night's × nights")
  assert.equal(limitWhy(stayState("x", { priceMax: 100, priceBasis: "night", priceCur: "€" }), page("$ 120 a night"))?.rule, "price_basis", "dollars aren't euros")
})

test("24: in a run — the booking's press over the limit is refused, the person's answer after it approves the press", async () => {
  const ROOM: PageMap = { ...page("Le Marais · 4–6 Dec · € 120 a night · € 240 total"), forms: [{ n: 0, fillable: true }], items: [{ id: "9", role: "button", label: "Reserve", type: "submit", form: 0 }] } as unknown as PageMap
  const acted: ToolCall[] = []
  const replies: ActReply[] = [
    { ok: true, call: { tool: "click", id: "9", why: "" }, verdict: { cls: "confirm", reason: "submit" }, target: 'button "Reserve"' },
    { ok: true, call: { tool: "ask_user", question: "It's €120 a night, over your €100. Book anyway?", why: "" }, verdict: { cls: "free", reason: "read" }, target: null }
  ]
  const io = {
    map: async () => ROOM, waitPage: async () => {}, act: async (c: ToolCall) => { acted.push(c); return { ok: true, note: "done" } },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6
  } as unknown as RunnerIO
  const s = stayState("Book a room up to €100 a night for 4–6 December", { priceMax: 100, priceBasis: "night", priceCur: "€" })
  s.stay = { in: "2026-12-04", out: "2026-12-06" }
  s.picked = { date: "2026-12-04" }
  let st = await drive(s, io)
  assert.ok(st.log.some((l) => /^refused: the page's price, € 120 a night, is over the person's limit/.test(l.result ?? "")), st.log.map((l) => l.result).join(" | "))
  assert.ok(!acted.some((c) => c.id === "9"), "no booking's press")
  assert.equal(st.status, "asked")
  assert.equal(st.ruleCounts?.price_limit, 1)
  st = await answer(st, io, "reply", ["Yes, book it"])
  assert.equal(limitWhy(st, ROOM), null, "their answer approves it")
})

test("24: the plan's prompt asks for each price's basis and the limit's; the panel's words exist in the 15 languages", () => {
  const act = readFileSync(new URL("../netlify/shared/act.mts", import.meta.url), "utf8")
  assert.match(act, /with the basis the page states beside it/)
  assert.match(act, /priceMax, priceBasis and priceCur: a price limit the request states/)
  for (const loc of ["en", "ru", "uk", "de", "fr", "es", "it", "pt_BR", "tr", "ja", "ko", "zh_CN", "zh_TW", "vi", "ar"]) {
    const l = JSON.parse(readFileSync(new URL(`../src/locales/${loc}.json`, import.meta.url), "utf8"))
    for (const k of ["agentRecapPriceTotal", "agentRecapPriceEach", "agentRecapPriceUnknown"]) assert.ok(l[k]?.includes("{0}"), `${loc} ${k}`)
    assert.ok(["{0}", "{1}", "{2}"].every((x) => l.agentRecapPriceWorked?.includes(x)), `${loc} agentRecapPriceWorked`)
    for (const k of ["agentBasisNight", "agentBasisPerson", "agentBasisUnit", "agentTaxIn", "agentTaxOut"]) assert.ok(l[k], `${loc} ${k}`)
  }
})
