// Round 148, the director's decision 35 (after round 148's gate: a pressed «Choose» in a list of opened groups was read as
// «Joe's Barbers Choose a service Colour Nails H…» — the whole list for one row — the service's word was found in a group's
// heading, and the press went on as «the plan's service» to «Booked»): a row is one service, or it isn't a row.
// (a) the hands' row is the widest block around the control holding no other control of its kind, at most one price and one
//     duration, and no group's heading — else nothing; (b) a group's heading, the venue's name or the page's title never
//     make a row fit; (c) a press on a service list whose row can't be read is the person's card, never a silent press;
// (d) decision 29 tests rows after opening a group, never the group's name.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import { termFits } from "../src/shared/agent/venues.ts"
import type { PageMap, ToolCall } from "../src/shared/agent/types.ts"

let lib: { closedGroups: (d: Document) => Array<{ id: string; name: string }>; rowOfControl: (el: Element) => string; wordsBefore: (el: Element) => string; rowsOn: (d: Document, t: string[]) => { rows: Array<{ text: string }>; near: Array<{ text: string }> } }

function dom(html: string): Document {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://salon.example/venue")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: get("cursor") ?? "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)" }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) (el as any).getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 300, width: 290, height: 40 })
  return document as unknown as Document
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-rowread-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { rowOfControl, wordsBefore, rowsOn, closedGroups } from "${new URL("../src/content/agent/hands.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "lib.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  lib = await import(pathToFileURL(out).href)
})

// The four scripts: the venue, the list's title, groups (the third shares the service's word), rows, the button.
const W = {
  en: { venue: "Joe's Barbers", pick: "Choose a service", groups: ["Colour", "Nails", "Haircuts"], asked: "Men's haircut", rows: ["Men's haircut", "Kids' cut"], kid: "Kids' cut", choose: "Choose" },
  ru: { venue: "Барбершоп Джо", pick: "Выбор услуги", groups: ["Окрашивание", "Маникюр", "Стрижки"], asked: "Мужская стрижка", rows: ["Мужская стрижка", "Детская стрижка"], kid: "Детская стрижка", choose: "Выбрать" },
  ja: { venue: "ジョーズ・バーバー", pick: "メニューを選択", groups: ["カラー", "ネイル", "メンズカット各種"], asked: "メンズカット", rows: ["メンズカット", "キッズカット"], kid: "キッズカット", choose: "選択" },
  ar: { venue: "حلاق جو", pick: "اختر خدمة", groups: ["صبغ", "أظافر", "قص شعر رجالي"], asked: "قص شعر رجالي", rows: ["قص شعر رجالي", "قص للأطفال"], kid: "قص للأطفال", choose: "اختيار" }
} as const
type Lang = keyof typeof W

test("35a: rows sharing one box — each «Choose» gets nothing as its row, and its own words before it as the nearest (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const doc = dom(`<h1>${w.venue}</h1><div class="list">${w.rows.map((r, i) => `${r} · ${30 - i * 10} min · €${25 - i * 10} <button>${w.choose}</button>`).join(" ")}</div>`)
    const btns = Array.from(doc.querySelectorAll("button"))
    assert.deepEqual(btns.map((b) => lib.rowOfControl(b)), ["", ""], lang)
    assert.equal(lib.wordsBefore(btns[0]), `${w.rows[0]} · 30 min · €25`, lang)
    assert.equal(lib.wordsBefore(btns[1]), `${w.rows[1]} · 20 min · €15`, lang)
  }
})

test("35a: rows in boxes of their own inside opened groups — each row its own words, never the list (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const groups = w.groups.map((g, i) => `<div class="grp"><h3>${g}</h3><div class="rows">${i === 2 ? w.rows.map((r, k) => `<div class="row"><span>${r}</span> · <span>${30 - k * 10} min</span> · <span>€${25 - k * 10}</span><button>${w.choose}</button></div>`).join("") : ""}</div></div>`).join("")
    const doc = dom(`<h1>${w.venue}</h1><h2>${w.pick}</h2>${groups}`)
    const rows = Array.from(doc.querySelectorAll("button")).map((b) => lib.rowOfControl(b))
    assert.deepEqual(rows, w.rows.map((r, k) => `${r} · ${30 - k * 10} min · €${25 - k * 10}${w.choose}`).map((x) => rows.find((y) => y.startsWith(x.slice(0, 4))) ?? x), lang)
    for (const r of rows) {
      assert.ok(!r.includes(w.venue) && !r.includes(w.pick) && !r.includes(w.groups[0]), `${lang}: ${r}`)
    }
    assert.ok(rows[0].startsWith(w.rows[0]) && rows[1].startsWith(w.rows[1]), `${lang}: ${rows.join(" | ")}`)
  }
})

test("35b/d: a group's heading carrying the service's word over a row that doesn't — the row doesn't fit; no rows found by the heading (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    // (One row in the group: the widest one-row block would take the heading in — it must not.)
    const doc = dom(`<h1>${w.venue}</h1><div class="grp"><h3>${w.groups[2]}</h3><div class="rows"><div class="row"><span>${w.kid}</span> · <span>20 min</span> · <span>€15</span><button>${w.choose}</button></div></div></div>`)
    const row = lib.rowOfControl(doc.querySelector("button")!)
    assert.ok(row.startsWith(w.kid) && !row.includes(w.groups[2]), `${lang}: ${row}`)
    assert.equal(termFits(row, w.asked), false, `${lang}: ${row}`)
    assert.equal(lib.rowsOn(doc, [w.asked]).rows.length, 0, `${lang}: the group's name alone finds no row`)
  }
})

test("35a: a row with its title as a heading keeps the title; a row button carrying its own price is its own row", () => {
  const doc = dom(`<div class="list"><div class="row"><h3>Men's haircut</h3><span>30 min · €25</span><button>Choose</button></div><div class="row"><h3>Kids' cut</h3><span>20 min · €15</span><button>Choose</button></div></div>`)
  const [a, b] = Array.from(doc.querySelectorAll("button")).map((x) => lib.rowOfControl(x))
  assert.ok(a.startsWith("Men's haircut") && !a.includes("Kids"), a)
  assert.ok(b.startsWith("Kids' cut") && !b.includes("Men"), b)
  const own = dom(`<div class="list"><button>Men's haircut · 30 min · €25</button><button>Kids' cut · 20 min · €15</button></div>`)
  assert.equal(lib.rowOfControl(own.querySelector("button")!), "Men's haircut · 30 min · €25")
})

// ---- (c) the runner: a press on a service list whose row the hands can't read

const planned = (lang: Lang): AgentState => {
  const st = newState("r35", `Book a ${W[lang].asked} on 4 December.`, lang, "https://salon.example/venue")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: false, from: "09:00", until: "21:00", minutes: 45, serviceNamed: W[lang].asked, match: [] } } as never
  return st
}

test("35c: the row can't be read — the person's card, worded as not read with the words before it; never «the plan's service» (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const text = w.rows.map((r, i) => `${r} · ${30 - i * 10} min · €${25 - i * 10} ${w.choose}`).join(" ") + ` ${w.groups[0]} · 60 min · €50 ${w.choose}`
    const acts: ToolCall[] = []
    const replies = [{ ok: true, call: { tool: "click", id: "c1", why: "" }, verdict: { cls: "free", reason: "click" } }]
    const io = {
      map: async () => ({ url: "https://salon.example/venue", title: w.venue, lang, more: 0, part: 1, parts: 1, forms: [], text,
        items: [{ id: "c0", role: "button", label: w.choose }, { id: "c1", role: "button", label: w.choose }, { id: "c2", role: "button", label: w.choose }] }) as unknown as PageMap,
      act: async (c: ToolCall) => {
        acts.push(c)
        if (c.tool === "rows") return { ok: true, note: "no row", data: JSON.stringify({ rows: [], groups: [], service: 3, near: [] }) }
        if (c.tool === "rowtext") return { ok: true, note: "row unread", data: "", near: `${w.rows[1]} · 20 min · €15` }
        return { ok: true, note: "the page changed", changed: true }
      },
      waitPage: async () => {}, ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 6, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const st = await drive(planned(lang), io)
    assert.equal(st.pending?.verdict.reason, "service_other", `${lang}: ${st.status} ${st.log.map((l) => l.result).join(" | ")}`)
    assert.equal(st.pending?.serviceOther?.unread, true, lang)
    assert.equal(st.pending?.serviceOther?.row, `${w.rows[1]} · 20 min · €15`, lang)
    assert.equal(st.servicePressed, undefined, `${lang}: never «the plan's service»`)
    assert.ok(!acts.some((a) => a.tool === "click" && a.id === "c1"), `${lang}: no silent press`)
  }
})

test("a list's own title over its groups (an h2 over h3 groups) is never a closed group to open (four scripts)", () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const doc = dom(`<h1>${w.venue}</h1><h2>${w.pick}</h2>${w.groups.map((g) => `<div class="grp"><h3 style="cursor:pointer">${g}</h3><div class="rows"></div></div>`).join("")}`)
    const names = lib.closedGroups(doc).map((g) => g.name)
    assert.ok(!names.includes(w.pick), `${lang}: ${names.join(" | ")}`)
    assert.deepEqual(names, [...w.groups], lang)
  }
})

test("35c, round 148's real rows: a cookie layer's own button on a service list (one of its kind) is never the unread-row card (four scripts)", async () => {
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const acts: ToolCall[] = []
    const replies = [{ ok: true, call: { tool: "click", id: "ck", why: "" }, verdict: { cls: "free", reason: "click" } }]
    const io = {
      map: async () => ({ url: "https://salon.example/venue", title: w.venue, lang, more: 0, part: 1, parts: 1, forms: [], text: w.rows.map((r) => `${r} · 30 min · €25 ${w.choose}`).join(" "),
        items: [{ id: "c0", role: "button", label: w.choose }, { id: "c1", role: "button", label: w.choose }, { id: "ck", role: "button", label: "Cookie settings" }] }) as unknown as PageMap,
      act: async (c: ToolCall) => {
        acts.push(c)
        if (c.tool === "rows") return { ok: true, note: "no row", data: JSON.stringify({ rows: [], groups: [], service: 3, near: [] }) }
        if (c.tool === "rowtext") return { ok: true, note: "row unread", data: "", near: "cookies" }
        return { ok: true, note: "the page changed", changed: true }
      },
      waitPage: async () => {}, ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    const st = await drive(planned(lang), io)
    assert.notEqual(st.pending?.verdict.reason, "service_other", `${lang}: ${st.log.map((l) => l.result).join(" | ")}`)
    assert.ok(acts.some((a) => a.tool === "click" && a.id === "ck"), lang)
  }
})

test("35c amended: a lone choose word with no readable row is the card; a layer's «Настроить параметры» / «Закрыть» never is (four scripts)", async () => {
  const run = async (lang: Lang, items: Array<{ id: string; label: string; where?: string }>, press: string, text: string) => {
    const replies = [{ ok: true, call: { tool: "click", id: press, why: "" }, verdict: { cls: "free", reason: "click" } }]
    const io = {
      map: async () => ({ url: "https://salon.example/venue", title: W[lang].venue, lang, more: 0, part: 1, parts: 1, forms: [], text, items: items.map((i) => ({ role: "button", ...i })) }) as unknown as PageMap,
      act: async (c: ToolCall) => {
        if (c.tool === "rows") return { ok: true, note: "no row", data: JSON.stringify({ rows: [], groups: [], service: 3, near: [] }) }
        if (c.tool === "rowtext") return { ok: true, note: "row unread", data: "", near: "" }
        return { ok: true, note: "the page changed", changed: true }
      },
      waitPage: async () => {}, ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
      save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4, planning: false,
      device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
    } as unknown as RunnerIO
    return drive(planned(lang), io)
  }
  for (const lang of Object.keys(W) as Lang[]) {
    const w = W[lang]
    const list = w.rows.map((r) => `${r} · 30 min · €25`).join(" ") + " Kids · 20 min · €15"
    const lone = await run(lang, [{ id: "c0", label: w.choose }], "c0", list)
    assert.equal(lone.pending?.verdict.reason, "service_other", `${lang}: lone`)
    for (const label of ["Настроить параметры", "Закрыть"]) {
      const st = await run(lang, [{ id: "c0", label: w.choose }, { id: "c1", label: w.choose }, { id: "k", label, where: "dialog" }], "k", `${list} Мы используем cookie`)
      assert.notEqual(st.pending?.verdict.reason, "service_other", `${lang}: ${label}`)
    }
  }
})
