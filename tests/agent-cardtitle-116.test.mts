// The owner's review of 2.8 (116), a barber's «Select services» page: the task was a men's haircut, and the device asked
// «The page has no "Men's Haircut". Choose "€20" instead?» — the pressed control was the price box «€20» inside the card
// titled «Men's Haircut · 30min». A control whose name is only a price or a duration is matched with the card it sits in
// (its title a heading in the card's own header block), and the plan's service is found with no question. Four scripts.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { bareMark, drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

let lib: { rowOfControl: (el: Element) => string }

function dom(html: string): Document {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  ;(window as any).getComputedStyle = () => ({ display: "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)" })
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 300, width: 290, height: 40 })
  return document as unknown as Document
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-cardtitle-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { rowOfControl } from "${new URL("../src/content/agent/hands.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "lib.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  lib = await import(pathToFileURL(out).href)
})

// The list's title, the cards (title, duration, price), in four scripts.
const W = {
  en: { list: "Sarbast & Kiriakos Hair Services", asked: "Men's Haircut", cards: [["Men's Haircut", "30min", "€20"], ["Men's Haircut & Beard Correction", "30min", "€25"], ["Children's Haircut", "30min", "€15"]] },
  ru: { list: "Услуги салона", asked: "Мужская стрижка", cards: [["Мужская стрижка", "30 мин", "1500 ₽"], ["Мужская стрижка и борода", "45 мин", "2000 ₽"], ["Детская стрижка", "30 мин", "900 ₽"]] },
  ja: { list: "メニュー", asked: "メンズカット", cards: [["メンズカット", "30分", "¥3000"], ["メンズカット＋シェービング", "45分", "¥4500"], ["キッズカット", "30分", "¥2000"]] },
  ar: { list: "خدمات الحلاقة", asked: "قص شعر رجالي", cards: [["قص شعر رجالي", "30 دقيقة", "AED 50"], ["قص شعر رجالي ولحية", "45 دقيقة", "AED 70"], ["قص للأطفال", "30 دقيقة", "AED 30"]] },
} as const
type Lang = keyof typeof W

// The page's shape: each card's title and duration in a header block of their own, the price box (the control) below.
const page = (w: (typeof W)[Lang]) => `<h1>Select services</h1><h2>${w.list}</h2><div class="list">${w.cards.map(([t, d, p]) => `<div class="card"><div class="head"><h3>${t}</h3><p>${d}</p></div><div class="foot"><button aria-pressed="false">${p}</button></div></div>`).join("")}</div>`

test("a price box's row is its card: the card's title, its duration and its price (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const doc = dom(page(w))
    const rows = Array.from(doc.querySelectorAll("button")).map((b) => lib.rowOfControl(b).replace(/\s+/g, ""))
    w.cards.forEach(([t, d, p], i) => assert.equal(rows[i], `${t}${d}${p}`.replace(/\s+/g, ""), `${lang} card ${i}`))
    // (Never the list's title, nor another card.)
    assert.ok(rows.every((r) => !r.includes(w.list.replace(/\s+/g, ""))), lang)
  }
})

test("neighbour: a row that names itself stops below a group's heading, as before (decision 35)", () => {
  const doc = dom(`<section><h2>Haircuts</h2><div class="row"><span>Men's cut · 30 min</span> <button>€20</button></div></section>`)
  assert.equal(lib.rowOfControl(doc.querySelector("button")!), "Men's cut · 30 min €20")
  // A named control in a card under its own heading: the row stays the control's own block.
  const named = dom(`<section><h2>Haircuts</h2><div class="row"><button>Men's cut 30 min €20</button></div><div class="row"><button>Kids' cut 30 min €15</button></div></section>`)
  assert.equal(lib.rowOfControl(named.querySelector("button")!), "Men's cut 30 min €20")
})

test("a label of a price, a duration and marks names no service; one with a word does", () => {
  for (const l of ["€20", "€ 20", "20 €", "1500 ₽", "¥3000", "AED 50", "30 min · $15", "30分", "₩20,000 ✓", "1h 30"]) assert.ok(bareMark(l), l)
  for (const l of ["Men's Haircut €20", "Мужская стрижка 1500 ₽", "メンズカット ¥3000", "Book €20", "from €20"]) assert.ok(!bareMark(l), l)
})

// The runner: the price box pressed, its row read by the hands.
const map = (labels: string[]): PageMap => ({ url: "https://barber.example/book/services", title: "Select services", lang: "en", more: 0, part: 1, parts: 1, forms: [],
  text: "Select services\nMen's Haircut 30min €20\nMen's Haircut & Beard Correction 30min €25\nChildren's Haircut 30min €15",
  items: labels.map((label, n) => ({ id: `p${n}`, role: "button", label })) }) as PageMap
function io(press: string, rows: Record<string, string>, near: Record<string, string> = {}) {
  const acts: ToolCall[] = []
  const replies = [{ ok: true, call: { tool: "click", id: press, why: "Choosing the haircut" } as ToolCall, verdict: { cls: "free", reason: "click" } }]
  const x = {
    map: async () => map(["€20", "€25", "€15"]), waitPage: async () => {},
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "rows") return { ok: true, note: "rows", data: JSON.stringify({ rows: [], groups: [], near: [] }) }
      if (c.tool === "rowtext") return { ok: true, note: rows[c.id ?? ""] ? "row" : "row unread", data: rows[c.id ?? ""] ?? "", ...(near[c.id ?? ""] ? { near: near[c.id ?? ""] } : {}) }
      return { ok: true, note: "the page went on" }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 3, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  return { x, acts }
}
const planned = (named: string): AgentState => {
  const st = newState("ct", `Book a ${named} in 2–3 weeks.`, "en", "https://barber.example/book/services")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-16", personal: false, from: "09:00", until: "21:00", minutes: 30, serviceNamed: named, match: [] } } as never
  return st
}
const CARDS = { p0: "Men's Haircut 30min €20", p1: "Men's Haircut & Beard Correction 30min €25", p2: "Children's Haircut 30min €15" }

test("the review's case: «€20» in the «Men's Haircut» card is the plan's service — no «the page has no …» question", async () => {
  const t = io("p0", CARDS)
  const st = await drive(planned("Men's Haircut"), t.x)
  assert.notEqual(st.pending?.verdict.reason, "service_other", st.pending?.serviceOther ? JSON.stringify(st.pending.serviceOther) : "")
  // (Decision 16 (a), unchanged: a word-less priced button of a priced set is the person's card — it now names the row.)
  assert.equal(st.pending?.verdict.reason, "priced_choice")
  assert.equal(st.pending?.row, "Men's Haircut 30min €20")
  assert.equal(st.serviceChoosing?.row, "Men's Haircut 30min")
})

test("neighbour: «€15» in the «Children's Haircut» card is another service — the card names that row, not the price", async () => {
  const t = io("p2", CARDS)
  const st = await drive(planned("Men's Haircut"), t.x)
  assert.equal(st.status, "confirm")
  assert.equal(st.pending?.verdict.reason, "service_other")
  assert.equal(st.pending?.serviceOther?.row, CARDS.p2)
  assert.ok(!t.acts.some((a) => a.tool === "click" && a.id === "p2"), "not pressed before the person's yes")
})

test("neighbour: a price box whose row can't be read takes the words before it — the service found there, no question", async () => {
  const t = io("p0", {}, { p0: "Men's Haircut 30min" })
  const st = await drive(planned("Men's Haircut"), t.x)
  assert.notEqual(st.pending?.verdict.reason, "service_other")
  // And when those words name another service, the card still comes.
  const u = io("p2", {}, { p2: "Children's Haircut 30min" })
  const su = await drive(planned("Men's Haircut"), u.x)
  assert.equal(su.pending?.verdict.reason, "service_other")
})
