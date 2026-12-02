// Round 147's head, the director's decisions 29 and 30 (after a salon site's service list drawn as closed groups — COUPE,
// BARBE, FORFAITS — whose rows appear only once a group's heading is pressed, and whose cut is «Classic … : Coupe» with no
// «homme»): (29) no row names the service and the list has closed groups — the device opens the group whose name shares a
// word with the service's first, then the others one by one (six at most), looking through the page again after each; it
// says what it opened in one line; never a link to another page. (30) no row carries the full name, but rows match it
// without one of its words — the closest is offered first on the other-service card; a row sharing no word never is.
import assert from "node:assert/strict"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import { parseHTML } from "linkedom"

import { DEFAULT_RULES } from "../src/shared/agent/rules.ts"
import { answer, drive, newState, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, ToolCall } from "../src/shared/agent/types.ts"

let lib: { closedGroups: (d: Document) => Array<{ id: string; name: string }>; rowsOn: (d: Document, t: string[]) => { rows: unknown[]; near: Array<{ text: string; score: number }>; words: number; closed: Array<{ id: string; name: string }> } }

function dom(html: string): Document {
  const { document, window } = parseHTML(`<!doctype html><html><head></head><body>${html}</body></html>`)
  const loc = new URL("https://salon.example/venue")
  Object.defineProperty(document, "location", { configurable: true, get: () => loc })
  ;(window as any).getComputedStyle = (el: Element) => {
    const inline = el.getAttribute("style") ?? ""
    const get = (p: string) => new RegExp(`${p}\\s*:\\s*([^;]+)`).exec(inline)?.[1]?.trim()
    return { display: get("display") ?? "block", visibility: "visible", contentVisibility: "visible", opacity: "1", pointerEvents: "auto", cursor: get("cursor") ?? "auto", textDecorationLine: "none", color: "rgb(20, 20, 20)", backgroundColor: "rgba(0, 0, 0, 0)", ...Object.fromEntries(["Top", "Right", "Bottom", "Left"].flatMap((s) => [[`border${s}Width`, "0px"], [`border${s}Style`, "none"]])) }
  }
  Object.assign(globalThis as any, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement })
  if ((document as any).defaultView !== window) Object.defineProperty(document, "defaultView", { configurable: true, get: () => window })
  for (const el of document.querySelectorAll("*")) {
    const hidden = /display:\s*none/.test(el.closest("[style*='display']")?.getAttribute("style") ?? "")
    ;(el as any).getBoundingClientRect = () => (hidden ? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } : { top: 100, bottom: 140, left: 10, right: 300, width: 290, height: 40 })
  }
  return document as unknown as Document
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "cf-groups-"))
  const entry = join(dir, "entry.ts")
  writeFileSync(entry, `export { closedGroups, rowsOn } from "${new URL("../src/content/agent/hands.ts", import.meta.url).pathname}"\n`)
  const out = join(dir, "lib.mjs")
  await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent", define: { __TARGET__: '"safari"', __API_BASE__: '""', __TEST_PLAN__: '""' } })
  lib = await import(pathToFileURL(out).href)
})

test("29 (hands): a run of closed groups — each found with its control; a link to another page, the footer and an open group aren't", () => {
  const doc = dom(`<h1>Salon</h1><h2>Choose a service</h2>
    <div><h3>CUT</h3></div><div><h3>BEARD</h3></div><div><h3>PACKAGES</h3><div style="display:none"><span>Package 1 · 60 min · €50</span><button>Choose</button></div></div>
    <div><button aria-expanded="false">Colour</button></div><div><h3><a href="/other-salon">Other salon</a></h3></div>
    <div><h3>OPEN GROUP</h3><div><span>Kids' cut · 20 min · €15</span><button>Choose</button></div></div>
    <footer><h3>About us</h3></footer>`)
  const names = lib.closedGroups(doc).map((g) => g.name)
  assert.deepEqual(names.filter((n) => n !== "Choose a service"), ["CUT", "BEARD", "PACKAGES", "Colour"])
})

test("30 (hands): the nearest rows carry how many of the service's words they share; a row sharing none isn't among them (four scripts)", () => {
  for (const [term, head, other, choose] of [["coupe homme", "Classic : Coupe", "Épilation", "Choisir"], ["мужская стрижка", "Стрижка машинкой", "Маникюр", "Выбрать"], ["men's haircut", "Classic haircut", "Nails", "Choose"], ["قص شعر رجالي", "قص شعر قصير", "تدليك", "اختر"]]) {
    const doc = dom([other, head, "Colour", "Massage", "Facial"].map((t, i) => `<div class="row"><span>${t}</span><span>${30 + i} min</span><span>€${20 + i}</span><button>${choose}</button></div>`).join(""))
    const found = lib.rowsOn(doc, [term])
    assert.equal(found.rows.length, 0, term)
    assert.ok(found.near.length >= 1 && found.near[0].text.includes(head) && found.near[0].score >= 1, `${term}: ${JSON.stringify(found.near)}`)
    assert.ok(!found.near.some((n) => n.text.includes(other)), `${term}: a row sharing no word isn't near`)
  }
})

// ---- the runner's side: the hands stubbed as the page would answer

const LANGS = {
  en: { asked: "Men's haircut", groups: ["Colour", "Nails", "Haircuts", "Beard", "Spa"], plain: ["One", "Two", "Three", "Four", "Five"] },
  ru: { asked: "Мужская стрижка", groups: ["Окрашивание", "Маникюр", "Стрижка", "Борода", "Спа"], plain: ["Первая", "Вторая", "Третья", "Четвёртая", "Пятая"] },
  ja: { asked: "メンズカット", groups: ["カラー", "ネイル", "メンズカット各種", "ヒゲ", "スパ"], plain: ["第一", "第二", "第三", "第四", "第五"] },
  ar: { asked: "قص شعر رجالي", groups: ["صبغ", "أظافر", "قص شعر", "لحية", "سبا"], plain: ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة"] }
} as const
type Lang = keyof typeof LANGS
const venue = (lang: string): PageMap => ({ url: "https://salon.example/venue", title: "Salon", lang, more: 0, part: 1, parts: 1, forms: [], text: "Salon · services", items: [{ id: "1", role: "button", label: "Reviews" }] }) as PageMap

/** The hands: closed groups `names`; opening group number `at` (0-based) shows the row naming the service (-1: none). */
function hands(lang: Lang, names: readonly string[], at: number, replies: Array<Record<string, unknown>> = []) {
  const acts: ToolCall[] = []
  const opened = new Set<string>()
  const refusals: string[] = []
  const queue = replies.map((c) => ({ ok: true, call: { why: "", ...c } as unknown as ToolCall, verdict: { cls: "free", reason: c.tool === "click" ? "click" : "read" } }))
  const x = {
    map: async () => venue(lang), waitPage: async () => {},
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "click" && c.id?.startsWith("g")) { opened.add(c.id); return { ok: true, note: "the page changed", changed: true } }
      if (c.tool === "rows") {
        const hit = at >= 0 && opened.has(`g${at}`)
        return { ok: true, note: "rows", data: JSON.stringify({ rows: hit ? [{ text: `${LANGS[lang].asked} · 30 min · €25 · Choose`, id: "r9", label: "Choose" }] : [], groups: [], near: [], service: opened.size * 2, words: 2, closed: names.map((n, i) => ({ id: `g${i}`, name: n })).filter((g) => !opened.has(g.id)) }) }
      }
      return { ok: true, note: "the page went on" }
    },
    ask: async (req: { refused?: string }) => { refusals.push(req.refused ?? ""); return queue.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  return { x, acts, refusals }
}
const planned = (lang: Lang): AgentState => {
  const st = newState("g147", `Book a ${LANGS[lang].asked} on 4 December.`, lang, "https://salon.example/venue")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: false, from: "09:00", until: "21:00", minutes: 45, serviceNamed: LANGS[lang].asked, match: [] } } as never
  return st
}
const opens = (acts: ToolCall[]) => acts.filter((a) => a.tool === "click" && a.id?.startsWith("g")).map((a) => a.id)

test("29: five closed groups, the one sharing the service's word opened first — found at once (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const t = hands(lang, LANGS[lang].groups, 2)
    await drive(planned(lang), t.x)
    assert.deepEqual(opens(t.acts), ["g2"], `${lang}: ${t.refusals[0]}`)
    assert.match(t.refusals[0], new RegExp(`the device opened the service list's closed groups itself \\(«${LANGS[lang].groups[2]}»\\); the device looked through the whole page for`), lang)
  }
})

test("29: no group shares a word, the match in the third — opened in page order until found (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const t = hands(lang, LANGS[lang].plain, 2)
    await drive(planned(lang), t.x)
    assert.deepEqual(opens(t.acts), ["g0", "g1", "g2"], lang)
    assert.match(t.refusals[0], /looked through the whole page for .*its button #r9/, lang)
  }
})

test("29: no match in any group — all five opened once, then the person is asked; never more than six", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const t = hands(lang, LANGS[lang].plain, -1)
    await drive(planned(lang), t.x)
    assert.deepEqual(opens(t.acts), ["g0", "g1", "g2", "g3", "g4"], lang)
    assert.match(t.refusals[0], /closed groups itself \(.*\); the device looked through the whole page for .*: no row names it/, lang)
  }
  const many = hands("en", ["A", "B", "C", "D", "E", "F", "G", "H"], -1)
  await drive(planned("en"), many.x)
  assert.equal(opens(many.acts).length, 6)
  // (A lone closed box on a page that isn't a service list: not a service list's group — nothing pressed.)
  const lone = hands("en", ["FAQ"], -1)
  await drive(planned("en"), lone.x)
  assert.deepEqual(opens(lone.acts), [])
})

// ---- 30: the closest row first on the card

function closest(lang: Lang, near: Array<{ text: string; score: number }>, replies: Array<Record<string, unknown>>) {
  const acts: ToolCall[] = []
  const queue = replies.map((c) => ({ ok: true, call: { why: "", ...c } as unknown as ToolCall, verdict: { cls: "free", reason: "click" } }))
  const ROWS: Record<string, string> = Object.fromEntries(near.map((n, i) => [`n${i}`, n.text]))
  const x = {
    map: async () => ({ ...venue(lang), text: near.map((n) => n.text).join("\n"), items: [{ id: "1", role: "button", label: "Reviews" }] } as PageMap), waitPage: async () => {},
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "rows") return { ok: true, note: "rows", data: JSON.stringify({ rows: [], groups: [], near: near.map((n, i) => ({ text: n.text, id: `n${i}`, label: "Choose", score: n.score })), service: 5, words: 2, closed: [] }) }
      if (c.tool === "rowtext") return { ok: true, note: "row", data: ROWS[c.id ?? ""] ?? "" }
      return { ok: true, note: "the page went on" }
    },
    ask: async () => queue.shift() ?? { ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 4, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  return { x, acts }
}
const HEAD = { en: "Classic haircut · 30 min · €25", ru: "Стрижка машинкой · 30 мин · 25 €", ja: "カット · 30分 · ¥2,500", ar: "قص الشعر · 30 دقيقة · 25 €" } as const
const OTHER = { en: "Colour · 90 min · €45", ru: "Окрашивание · 90 мин · 45 €", ja: "カラー · 90分 · ¥4,500", ar: "صبغ · 90 دقيقة · 45 €" } as const

test("30: the model presses another row — the card offers the closest row first (its own control on yes) (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    // (The hands' near rows, by the words they share: the head-word row shares one; the others none — never near.)
    const t = closest(lang, [{ text: HEAD[lang], score: 1 }, { text: OTHER[lang], score: 0 }], [{ tool: "click", id: "n1" }])
    let st = await drive(planned(lang), t.x)
    assert.equal(st.pending?.verdict.reason, "service_other", lang)
    assert.equal(st.pending?.serviceOther?.row, HEAD[lang], `${lang}: the closest row offered first`)
    assert.equal(st.pending?.call.id, "n0", lang)
    st = await answer(st, t.x, "yes")
    assert.ok(t.acts.some((a) => a.tool === "click" && a.id === "n0"), `${lang}: yes presses the closest row's own control`)
    assert.ok(!t.acts.some((a) => a.tool === "click" && a.id === "n1"), lang)
    assert.equal(st.serviceOK, HEAD[lang], lang)
  }
})

test("30: no to the closest row — the next card is the pressed row, as before; a row sharing no word is never «closest»", async () => {
  const t = closest("en", [{ text: HEAD.en, score: 1 }, { text: OTHER.en, score: 0 }], [{ tool: "click", id: "n1" }, { tool: "click", id: "n1" }])
  let st = await drive(planned("en"), t.x)
  assert.equal(st.pending?.serviceOther?.row, HEAD.en)
  st = await answer(st, t.x, "no")
  assert.ok(st.serviceDeclined?.includes(HEAD.en))
  // (Only rows that share no word: the card is about the pressed row.)
  const u = closest("en", [{ text: OTHER.en, score: 0 }], [{ tool: "click", id: "n0" }])
  const su = await drive(planned("en"), u.x)
  assert.equal(su.pending?.serviceOther?.row, OTHER.en)
  assert.equal(su.serviceRows?.closest, undefined)
})

// ---- the director's question on decision 29 (round 148): a group press is classed like any press, and stays in the list

test("29: a closed «group» that is a sign-in, a payment or a submit control is never pressed; the list's groups are (four scripts)", async () => {
  const BAD: Record<Lang, string[]> = { en: ["Sign in", "Pay now"], ru: ["Войти", "Оплатить"], ja: ["ログイン", "支払う"], ar: ["تسجيل الدخول", "ادفع الآن"] }
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const names = [...BAD[lang], ...LANGS[lang].groups]
    // (The service's row behind the fourth name — «Haircuts»-like, index 4 in this list.)
    const t = hands(lang, names, 4)
    await drive(planned(lang), t.x)
    assert.ok(!opens(t.acts).includes("g0") && !opens(t.acts).includes("g1"), `${lang}: ${opens(t.acts).join(", ")}`)
    assert.ok(opens(t.acts).includes("g4"), `${lang}: ${opens(t.acts).join(", ")}`)
  }
})

test("29 (hands): menus, filters, pop-ups, a form's toggle and a lone toggle are never closed groups — only the list's run (four scripts)", () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const g = LANGS[lang].groups
    const doc = dom(`<h1>Salon</h1><h2>Services</h2>
      <div class="bar"><button aria-expanded="false" aria-haspopup="menu">Sort</button><div role="listbox"><div aria-expanded="false" tabindex="0">Filters</div></div></div>
      <form><button type="button" aria-expanded="false">Guests</button></form>
      <section><div><button aria-expanded="false">More</button></div></section>
      <div class="list">${g.map((n) => `<div class="grp"><h3>${n}</h3><div class="rows"></div></div>`).join("")}</div>`)
    const names = lib.closedGroups(doc).map((x) => x.name)
    assert.deepEqual(names, [...g], `${lang}: ${names.join(" | ")}`)
  }
})

test("29 amended: the first group opened shows no service row — the run isn't a service list, nothing more of it is opened (four scripts)", async () => {
  for (const lang of Object.keys(LANGS) as Lang[]) {
    const t = hands(lang, ["Ils parlent de nous", "Qu'est-ce que Planity ?", "FAQ"], -1)
    const act = t.x.act
    ;(t.x as any).act = async (c: ToolCall) => {
      const r: any = await act(c)
      // (What opens is text, never a service row.)
      if (c.tool === "rows" && r.data) { const d = JSON.parse(r.data); d.service = 0; r.data = JSON.stringify(d) }
      return r
    }
    const st = await drive(planned(lang), t.x)
    assert.deepEqual(opens(t.acts), ["g0"], `${lang}: ${opens(t.acts).join(", ")}`)
    assert.ok(st.log.some((l) => /showed no service row: the device opens no more of these headings/.test(l.result ?? "")), lang)
  }
})

test("29 (c), the probe's page: a plan word naming the kind of place («barber») that fits the venue's title isn't a service term — the groups are opened", async () => {
  const acts: ToolCall[] = []
  const opened = new Set<string>()
  const x = {
    map: async () => ({ url: "https://salon.example/neat-rivoli", title: "NEAT Rivoli - Barbershop", lang: "fr", more: 0, part: 1, parts: 1, forms: [], text: "Barbier › Paris › Paris 1er › NEAT Rivoli - Barbershop", items: [{ id: "1", role: "link", label: "NEAT Rivoli - Barbershop" }] }) as unknown as PageMap,
    waitPage: async () => {},
    act: async (c: ToolCall) => {
      acts.push(c)
      if (c.tool === "click" && c.id?.startsWith("g")) { opened.add(c.id); return { ok: true, note: "the page changed", changed: true } }
      if (c.tool === "rows") {
        const words = c.words ?? []
        // (The breadcrumb names «Barbier»: a row for «barber», none for «coupe homme»; COUPE opened shows «Classic NEAT : Coupe».)
        const crumbs = words.some((w) => /barb/i.test(w)) ? [{ id: "1", text: "Barbier Paris Paris 1er NEAT Rivoli - Barbershop", label: "NEAT Rivoli - Barbershop" }] : []
        return { ok: true, note: "rows", data: JSON.stringify({ rows: crumbs, groups: [], near: opened.has("g0") ? [{ id: "r1", text: "Classic NEAT : Coupe 30min 35 € Choisir", label: "Choisir", score: 1 }] : [], service: opened.size * 2, words: 2, closed: [{ id: "g0", name: "COUPE" }, { id: "g1", name: "BARBE" }, { id: "g2", name: "FORFAITS" }] }) }
      }
      return { ok: true, note: "the page went on" }
    },
    ask: async () => ({ ok: true, call: { tool: "done", summary: "x", why: "" }, verdict: { cls: "free", reason: "read" } }),
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 3, planning: false,
    device: async () => ({ reminders: "yes", calendar: "none" }), rules: async () => DEFAULT_RULES, playbook: { get: async () => null, put: async () => {} }
  } as unknown as RunnerIO
  const st = newState("g149", "Prends-moi rendez-vous pour une coupe homme", "fr", "https://salon.example/neat-rivoli")
  st.plan = { steps: [], questions: [], perms: [], self: [], prices: [], approved: true, booking: { kind: "appointment", date: "2026-12-04", personal: false, from: "09:00", until: "21:00", minutes: 45, match: ["coupe homme", "barber"] } } as never
  await drive(st, x)
  assert.ok(opens(acts).includes("g0"), `${opens(acts).join(", ")}`)
  assert.ok(!acts.filter((a) => a.tool === "rows").some((a) => (a.words ?? []).includes("barber")), "«barber» fits the title: not a service term")
})
