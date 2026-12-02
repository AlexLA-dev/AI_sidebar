// Round 147's head, the director's decision 31 (after a salon site's slots picker: the first day open with its times,
// the week's other days collapsed headers — spans, not buttons — each over a hidden list of its times): such a header is
// a day control for set_dates, the day rules and the walk; pressing it opens that day's times. Everything decided about
// confirming a day applies (the pressed header and its times shown). Another day's times open as well: not told apart.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"

import { answer, drive, newState, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { TaskPlan } from "../src/shared/agent/taskplan.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

let lib: { buildMap: (d: Document, o?: object) => PageMap }

function dom(html: string): Document {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://salon.example/venue/reservation")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  Object.defineProperty(document, "baseURI", { configurable: true, get: () => loc.href })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: get("cursor") ?? "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)", ...Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((s) => [[`border${s}Width`, "0px"], [`border${s}Style`, "none"]])) }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) {
    const hidden = !!el.closest("[style*='display:none'], [style*='display: none']")
    ;(el as any).getBoundingClientRect = () => (hidden ? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } : { top: 100, bottom: 140, left: 10, right: 300, width: 290, height: 40 })
  }
  return document as unknown as Document
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-dayheads-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { buildMap } from "${new URL("../src/content/agent/map.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "lib.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  lib = await import(pathToFileURL(out).href)
})

// The four scripts: a week's day headers, the 29th open.
const WEEK = {
  fr: ["Dimanche 29 novembre", "Lundi 30 novembre", "Mardi 1 décembre", "Mercredi 2 décembre", "Jeudi 3 décembre"],
  ru: ["Воскресенье, 29 ноября", "Понедельник, 30 ноября", "Вторник, 1 декабря", "Среда, 2 декабря", "Четверг, 3 декабря"],
  ja: ["11月29日(日)", "11月30日(月)", "12月1日(火)", "12月2日(水)", "12月3日(木)"],
  ar: ["الأحد 29 نوفمبر", "الاثنين 30 نوفمبر", "الثلاثاء 1 ديسمبر", "الأربعاء 2 ديسمبر", "الخميس 3 ديسمبر"]
} as const
type Lang = keyof typeof WEEK
const ISO = ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]

test("31 (map): a week of collapsed day headers over hidden times — each a day control, the open one expanded (four scripts)", () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const days = WEEK[lang].map((d, i) => `<div class="day"><span class="toggle"><span>${d}</span></span><div class="times"${i ? ' style="display:none"' : ""}>${["11:00", "11:30", "12:00"].map((t) => `<button>${t}</button>`).join("")}</div></div>`).join("")
    const doc = dom(`<h2>Choisir une date</h2>${days}`)
    const map = lib.buildMap(doc, { size: 10_000 })
    const heads = map.items.filter((i) => (WEEK[lang] as readonly string[]).includes(i.label))
    assert.equal(heads.length, 5, `${lang}: ${map.items.map((i) => `${i.role}:${i.label}`).join(" | ")}`)
    assert.ok(heads.every((h) => h.role === "button"), lang)
    assert.deepEqual(heads.map((h) => h.state?.includes("expanded") ? "open" : h.state?.includes("collapsed") ? "closed" : "?"), ["open", "closed", "closed", "closed", "closed"], lang)
  }
  // (A date in a paragraph, over no list of times, isn't one.)
  const doc = dom(`<p><span>Mardi 1 décembre</span></p><p>Our salon opens at 9.</p>`)
  assert.ok(!lib.buildMap(doc, { size: 10_000 }).items.some((i) => i.label === "Mardi 1 décembre"))
})

// ---- set_dates on such a picker: the stand as a map

function picker(lang: Lang, accordion = true) {
  const s = { open: 0, time: "", booked: "", acted: [] as ToolCall[] }
  const page = (): PageMap => {
    const items: Partial<MapItem>[] = []
    WEEK[lang].forEach((d, i) => {
      items.push({ id: `h${i}`, role: "button", label: d, state: [s.open === i || (!accordion && i === 0) ? "expanded" : "collapsed"] })
      if (s.open === i) for (const t of ["18:30", "19:30"]) items.push({ id: `t${i}-${t}`, role: "button", label: t, ...(s.time === `${i}-${t}` ? { state: ["pressed"] } : {}) })
      if (!accordion && i === 0 && s.open !== 0) for (const t of ["11:00", "11:30"]) items.push({ id: `t0-${t}`, role: "button", label: t })
    })
    // (The booking's last step: the person's details filled, then its press.)
    if (s.time) items.push({ id: "nm", role: "textbox", label: "Nom", form: 0, lock: "personal", value: "Anna" }, { id: "go", role: "button", label: "Réserver", type: "submit", form: 0 })
    return { url: "https://salon.example/venue/reservation", title: "Réservation", lang, more: 0, part: 1, parts: 1, forms: s.time ? [{ n: 0, fillable: true }] : [], text: `${s.booked ? `Booked: ${s.booked}` : ""}`, items: items.map((i) => ({ role: "button", label: "", ...i })) as MapItem[] } as PageMap
  }
  const io = (replies: ActReply[]): RunnerIO => ({
    map: async () => page(), waitPage: async () => {}, settleMs: 0,
    act: async (c: ToolCall) => {
      s.acted.push(c)
      if (c.tool === "click" && /^h\d$/.test(c.id ?? "")) { s.open = Number(c.id!.slice(1)); s.time = "" }
      if (c.tool === "click" && c.id?.startsWith("t")) s.time = c.id.slice(1)
      if (c.tool === "click" && c.id === "go" && s.time) s.booked = `${ISO[Number(s.time.split("-")[0])]} ${s.time.split("-")[1]}`
      return { ok: true, note: "the page changed", changed: true }
    },
    ask: async () => replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 10, today: () => "2026-11-20"
  } as unknown as RunnerIO)
  return { s, io }
}
const planned = (lang: Lang): AgentState => {
  const st = newState("dh", "Book a cut on 1 December at 18:30.", lang, "https://salon.example/venue/reservation")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-01", personal: false, from: "18:00", until: "20:00", minutes: 30 } } as unknown as TaskPlan
  return st
}
const reply = (call: ToolCall, cls = "free", reason = "x"): ActReply => ({ ok: true, call, verdict: { cls, reason }, target: null } as unknown as ActReply)

test("31: set_dates presses the third day's header, its times open; that day booked, confirmed by the press (four scripts)", async () => {
  for (const lang of Object.keys(WEEK) as Lang[]) {
    const p = picker(lang)
    const io = p.io([reply({ tool: "set_dates", date: "2026-12-01", why: "" }), reply({ tool: "click", id: "t2-18:30", date: "2026-12-01", time: "18:30", why: "" }), reply({ tool: "click", id: "go", why: "" }, "confirm", "submit")])
    let st = await drive(planned(lang), io)
    for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
    const all = st.log.map((l) => `${l.call.tool}${l.call.id ? ` ${l.call.id}` : ""} → ${l.result}`).join(" | ")
    assert.ok(p.s.acted.some((c) => c.tool === "click" && c.id === "h2"), `${lang}: the header pressed — ${all}`)
    assert.match(st.log.find((l) => l.call.tool === "set_dates")?.result ?? "", /1 Dec shows 18:30, 19:30.*the page shows .*1 Dec.* set/, `${lang}: ${all}`)
    assert.equal(p.s.booked, "2026-12-01 18:30", `${lang}: ${all}`)
  }
})

test("31: another day's times still open beside the pressed day's — not told apart, not confirmed; the booking's press refused", async () => {
  const p = picker("fr", false)
  const io = p.io([reply({ tool: "set_dates", date: "2026-12-01", why: "" }), reply({ tool: "click", id: "t2-18:30", date: "2026-12-01", time: "18:30", why: "" }), reply({ tool: "click", id: "go", why: "" }, "confirm", "submit")])
  let st = await drive(planned("fr"), io)
  for (let k = 0; k < 3 && st.status === "confirm"; k++) st = await answer(st, io, "yes")
  const set = st.log.find((l) => l.call.tool === "set_dates")?.result ?? ""
  assert.match(set, /another day's times open too .*not confirmed/, set)
  assert.equal(p.s.booked, "", st.log.map((l) => l.result).join(" | "))
})
