// The owner's review of TestFlight 2.8 (116), the agent's part (the Heptabase card «2.8 (116 сборка) - ревью и фидбек»):
// 1. «Now / Later» at the bottom of the plan card read as the booking's day or the run's: it says when the agent starts;
// 2. text selected on a page had no «Do» among its chips: «Do» opens the agent with the selection as its context, as
//    «+» → «Do» does, the plans for someone without Pro;
// 4. the ✓ steps under a task fold to one line, «12 steps ›», and open on a tap; the request and the result show without it;
// 5. Close never takes a finished task out of the chat: it stays as its record (the request, the result, the steps
//    folded), and a finished task comes back when the panel opens again. 15 languages each.
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { before, test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { build } from "esbuild"
import { parseHTML } from "linkedom"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")
const LOCALES = readdirSync(join(root, "src/locales")).filter((f) => f.endsWith(".json"))

test("the new strings in all 15 languages, translated, with their number where it belongs", () => {
  assert.equal(LOCALES.length, 15)
  const en = JSON.parse(read("src/locales/en.json"))
  const keys = ["agentRunWhen", "agentRunLater", "agentStartNow", "agentSelectionContext", ...["one", "two", "few", "many", "other"].map((f) => `agentStepsCount_${f}`)]
  for (const f of LOCALES) {
    const d = JSON.parse(read(`src/locales/${f}`))
    for (const k of keys) assert.ok(typeof d[k] === "string" && d[k].trim(), `${f} ${k}`)
    if (f !== "en.json") for (const k of ["agentRunWhen", "agentRunLater", "agentStartNow", "agentSelectionContext"]) assert.notEqual(d[k], en[k], `${f} ${k} is translated`)
    assert.match(d.agentStepsCount_other, /\{0\}/, f)
    assert.match(d.agentSelectionContext, /\{0\}/, f)
  }
})

test("1: the plan card says the choice is when the agent starts; its button «Start now» or «Set»", () => {
  const panel = read("src/content/agent/AgentPanel.tsx")
  assert.match(panel, /<span class="cf-agent-when-label" aria-hidden="true">\{t\("agentRunWhen"\)\}<\/span>/)
  assert.match(panel, /role="radiogroup" aria-label=\{t\("agentRunWhen"\)\}/)
  assert.match(panel, /onClick=\{\(\) => setMode\("later"\)\}>\{t\("agentRunLater"\)\}/)
  assert.match(panel, /\{mode === "later" \? t\("agentLaterSet"\) : t\("agentStartNow"\)\}/)
})

test("2: «Do» among a selection's chips (the pop-up's and the panel's), first where the agent is offered", () => {
  const app = read("src/content/App.tsx")
  assert.match(app, /const SEL_DO: Action = \{ id: "sel_do", label: "agentMode", prompt: "agentMode" \}/)
  assert.match(app, /const SEL_CHIPS = \["sel_do", /)
  // (Appended to the actions: the Mac buttons pick the ones before it by index.)
  assert.match(app, /\{ id: "sel_similar", label: "selSimilar", prompt: "selSimilar" \},[\s\S]{0,400}SEL_DO\n\]/)
  assert.match(app, /doFirst\(SEL_CHIPS\.flatMap\(\(id\) => forSelection\(selAction\(id\), bubble\.text\) \?\? \[\]\), agentHere\)/)
  assert.match(app, /if \(picked\.id === "sel_do"\) return doFromSelectionRef\.current\(\)/)
  // As «+» → «Do»: the plans without Pro, else the field in agent mode.
  const doFrom = app.slice(app.indexOf("doFromSelectionRef.current = () => {"), app.indexOf("doFromSelectionRef.current = () => {") + 500)
  assert.match(doFrom, /if \(!hasPro\(plan\)\) \{\s*setAgentUpsell\(true\)\s*return\s*\}/)
  assert.match(doFrom, /setAgentMode\(true\)/)
  // The selection goes with the task as its context (quoted, as the chat's turns are).
  assert.match(app, /agentMode \? void startAgent\(draft, undefined, historyMode \? "" : threadForAgent\(\)\)/)
  assert.match(app, /contextKind === "selection" && selection\?\.text\.trim\(\) \? \[\{ role: "user" as const, content: t\("agentSelectionContext"/)
  assert.match(read("src/shared/usage.ts"), /"sel_similar", "sel_do"\]/)
})

test("5: Close files a task that did something as its record; a finished task comes back with the panel", () => {
  const app = read("src/content/App.tsx")
  assert.match(app, /const keep = hasRecord\(agentTask\)\s*void sendBackground<\{ past\?: PanelAgent\[\] \}>\(\{ type: "agentClose", keep \}\)/)
  assert.match(app, /if \(r\?\.state && hasRecord\(r\.state\)\) setAgentTask\(r\.state\)/)
  assert.match(app, /const hasRecord = \(s: PanelAgent\): boolean => s\.status !== "plan" && \(s\.lines\.some/)
  // A record has no Close of its own (it folds by its line).
  assert.match(read("src/content/agent/AgentPanel.tsx"), /\{!past && <button type="button" class="cf-secondary" onClick=\{onClose\}>\{t\("close"\)\}<\/button>\}/)
})

// The card itself, drawn.
let ui: any
let dom: any
before(async () => {
  dom = parseHTML("<!doctype html><html><body></body></html>")
  Object.assign(globalThis, { window: dom.window, document: dom.document, Node: dom.window.Node, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement })
  const dir = mkdtempSync(join(tmpdir(), "cf-review116-"))
  const src = JSON.stringify(join(root, "src/content/agent/AgentPanel.tsx"))
  writeFileSync(join(dir, "entry.ts"), `
    import { h, render } from "preact"
    import { AgentPanel } from ${src}
    export function card(container: Element, props: unknown) { render(h(AgentPanel, props as never), container) }
  `)
  const out = join(dir, "entry.mjs")
  await build({
    entryPoints: [join(dir, "entry.ts")], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", nodePaths: [join(root, "node_modules")], loader: { ".css": "empty" },
    define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""', __VERSION__: '"2.8"', __SHADOW_MODE__: '"open"', __COOKIE_DEBUG__: "false", __TIPS__: "[]", __WATCH_EVERY_S__: "900", __RETURN_GAP_S__: "21600" }
  })
  ui = await import(pathToFileURL(out).href)
})
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
const line = (text: string) => ({ text, tool: "click", cls: "free", ok: true })
const done = (over: Record<string, unknown> = {}) => ({
  id: "t116", request: "Book me a men's haircut in 2–3 weeks", url: "https://barber.example/book", status: "done", step: 12, startedAt: Date.now() - 60_000,
  lines: ["Choosing the men's haircut", "Choosing Sarbast", "Choosing Wed 16 Dec", "Choosing 09:00", "Confirming the booking"].map(line),
  summary: "Booked: men's haircut with Sarbast, Wed 16 Dec at 09:00, €20.", undo: [], canUndo: false, ...over
})
function mount(state: Record<string, unknown>, past = false) {
  const el = dom.document.createElement("div")
  dom.document.body.appendChild(el)
  const closed: number[] = []
  ui.card(el, { state, past, onAnswer: () => undefined, onUndo: () => undefined, onClose: () => closed.push(1), onHelp: () => undefined })
  return { el, closed }
}

test("4: a finished task shows its request and its result; its steps fold to «5 steps ›» and open on a tap", async () => {
  const { el, closed } = mount(done())
  await tick()
  assert.ok(el.textContent.includes("Book me a men's haircut"), "the request")
  assert.ok(el.textContent.includes("Booked: men's haircut with Sarbast"), "the result")
  assert.ok(el.textContent.includes("Done"), "Done")
  assert.equal(el.querySelector(".cf-agent-lines"), null, "the steps are folded")
  const toggle = el.querySelector(".cf-agent-steps-toggle")
  assert.equal(toggle.textContent.replace("›", "").trim(), "5 steps")
  assert.equal(toggle.getAttribute("aria-expanded"), "false")
  toggle.dispatchEvent(new dom.window.Event("click", { bubbles: true }))
  await tick()
  assert.equal(el.querySelectorAll(".cf-agent-lines li").length, 5)
  assert.equal(el.querySelector(".cf-agent-steps-toggle").getAttribute("aria-expanded"), "true")
  // Close is there on the task that just ended.
  const close = [...el.querySelectorAll("button")].find((b: any) => b.textContent === "Close")
  close.dispatchEvent(new dom.window.Event("click", { bubbles: true }))
  assert.equal(closed.length, 1)
})

test("4: a running task's steps fold too (the strip shows the step it's at)", async () => {
  const { el } = mount(done({ id: "t116r", status: "running", summary: undefined }))
  await tick()
  assert.equal(el.querySelector(".cf-agent-lines"), null)
  assert.ok(el.querySelector(".cf-agent-steps-toggle"))
})

test("5: a record in the chat: the request, the result and the steps folded, open; no Close (it folds by its line)", async () => {
  const { el } = mount(done({ id: "t116p" }), true)
  // (Preact's effects run after the next frame — 100 ms at most here: the mount's own effect first.)
  await tick(150)
  assert.ok(el.textContent.includes("Booked: men's haircut with Sarbast"), "the result shows without a tap")
  assert.equal(el.querySelector(".cf-agent-lines"), null)
  assert.ok(el.querySelector(".cf-agent-steps-toggle"))
  assert.ok(![...el.querySelectorAll("button")].some((b: any) => b.textContent === "Close"))
  // Its line folds it to one line.
  el.querySelector(".cf-agent-row").dispatchEvent(new dom.window.Event("click", { bubbles: true }))
  await tick(20)
  assert.ok(el.querySelector(".cf-agent.folded"), el.innerHTML.slice(0, 300))
})
