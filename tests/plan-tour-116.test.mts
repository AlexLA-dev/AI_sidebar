// 2.8 (116), the owner's TestFlight notes on the tour after buying Pro or Ultra:
//  1. Its clip was a small phone on the card and told nothing: a tap opens it large over the panel (Close, a tap
//     beside it, Esc), and on a Mac's panel the card's own copy is larger.
//  2. The tour is long: each card says where it is ("3 of 9"); «Later» puts it away and the "…" menu goes on from that
//     step; «Skip tour» (the old Skip) ends it for good.
//  3. «Watch this page…» and «Watching» are one under the other in the "…" menu, and their two rings crossed: parts
//     that cross are lit as one, with one ring.
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

import { partsCross } from "../src/content/holes.ts"
import { FIRST_RUN_KEYS } from "../src/shared/firstRun.ts"
import { cleanPlanTourLater, laterFits, resumeAt } from "../src/shared/planTourLater.ts"
import { STORAGE } from "../src/shared/types.ts"
import { FEATURES } from "../src/shared/usage.ts"

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")

// ------------------------------------------------------------ 3. one ring for parts that cross

test("two menu rows, each lit a little wider than itself, cross: one ring", () => {
  // The "…" menu's rows are 44 px apart; each part is the row with 5 px all round (Tour.tsx PAD).
  const watch = { top: 95, left: 0, width: 260, height: 54 }
  const watching = { top: 139, left: 0, width: 260, height: 54 }
  assert.equal(partsCross([watch, watching]), true)
})

test("parts apart keep a ring each", () => {
  const actions = { top: 300, left: 10, width: 300, height: 40 }
  const input = { top: 500, left: 10, width: 300, height: 50 }
  assert.equal(partsCross([actions, input]), false)
  assert.equal(partsCross([actions]), false)
  // Edge to edge is not crossing.
  assert.equal(partsCross([{ top: 0, left: 0, width: 10, height: 10 }, { top: 10, left: 0, width: 10, height: 10 }]), false)
})

test("the shade draws per-part rings only for parts apart", () => {
  const tour = read("../src/content/Tour.tsx")
  assert.match(tour, /const apart = parts\.length > 1 && !partsCross\(parts\)/)
  assert.match(tour, /\{apart && parts\.map\(/)
  assert.match(tour, /class=\{`cf-tour-hole \$\{apart \? "group" : ""\}`\}/)
})

// ------------------------------------------------------------ 2. the count, «Later», the menu

test("a put-away tour is read back only as one", () => {
  assert.equal(cleanPlanTourLater(null), null)
  assert.equal(cleanPlanTourLater("ultra"), null)
  assert.equal(cleanPlanTourLater({ tier: "max", step: "pro_sort" }), null)
  assert.equal(cleanPlanTourLater({ tier: "pro", step: "" }), null)
  assert.deepEqual(cleanPlanTourLater({ tier: "ultra", full: true, step: "pro_sort", at: 5 }), { tier: "ultra", full: true, step: "pro_sort", at: 5 })
  assert.deepEqual(cleanPlanTourLater({ tier: "pro", step: "pro_sort" }), { tier: "pro", full: false, step: "pro_sort", at: 0 })
})

test("the menu offers it on its plan (Pro's on Ultra too), never after a plan left", () => {
  const pro = { tier: "pro" as const, full: false, step: "pro_sort", at: 1 }
  const ultra = { tier: "ultra" as const, full: false, step: "ultra_similar", at: 1 }
  assert.equal(laterFits("pro", pro), true)
  assert.equal(laterFits("ultra", pro), true)
  assert.equal(laterFits("free", pro), false)
  assert.equal(laterFits("ultra", ultra), true)
  assert.equal(laterFits("pro", ultra), false)
  assert.equal(laterFits("ultra", null), false)
})

test("it goes on from its step, or from the start when that step isn't in the tour", () => {
  const steps = ["ultra_listen", "ultra_similar", "pro_media", "ultra_watch"]
  assert.equal(resumeAt(steps, { tier: "ultra", full: true, step: "pro_media", at: 0 }), 2)
  assert.equal(resumeAt(steps, { tier: "ultra", full: true, step: "gone_step", at: 0 }), 0)
  assert.equal(resumeAt(steps, null), 0)
})

test("the plan tour's card has its count, «Skip tour» and «Later»", () => {
  const guide = read("../src/content/Guide.tsx")
  assert.match(guide, /\{count && <span class="cf-tour-count">\{t\("tourStep", count\[0\], count\[1\]\)\}<\/span>\}/)
  assert.match(guide, /t\(onLater \? "tourSkipAll" : "tourSkip"\)/)
  assert.match(guide, /\{onLater && spec\.next !== "tourDone" && <button type="button" class="cf-secondary" onClick=\{onLater\}>\{t\("tourLater"\)\}<\/button>\}/)
  const app = read("../src/content/App.tsx")
  assert.match(app, /count=\{planTour\.current && planTour\.current\.steps\.includes\(guide\) \? \[planTour\.current\.steps\.indexOf\(guide\) \+ 1, planTour\.current\.steps\.length\] : undefined\}/)
  // Only a plan's tour has «Later» (the guided first request keeps its one Skip).
  assert.match(app, /onLater=\{planTour\.current \? \(\) => \{\s*setPageMenu\(false\)\s*endGuide\("later"\)\s*setLaterNote\(true\)/)
})

test("«Later» and a panel closed on it keep the step; «Skip tour» and the end don't", () => {
  const app = read("../src/content/App.tsx")
  assert.match(app, /const keep = \(a === "later" \|\| \(a === "exit" && what === "closed"\)\) && tour\.steps\.indexOf\(step\) < tour\.steps\.length - 1/)
  assert.match(app, /const later = keep \? \{ tier: tour\.tier, full: tour\.full, step, at: Date\.now\(\) \} : null\s*setTourLater\(later\)\s*void setPlanTourLater\(later\)/)
  // Starting it again (from the menu, or going on) clears what was put away.
  assert.match(app, /setTourLater\(null\)\s*void setPlanTourLater\(null\)/)
  assert.match(app, /const first = steps\[resumeAt\(steps, later \?\? null\)\]/)
})

test("the «…» menu offers to go on, out in the menu (not under Other)", () => {
  const menu = read("../src/content/ux/PageMenu.tsx")
  const item = menu.indexOf('class="cf-page-tour-later"')
  const other = menu.indexOf('class={`cf-page-other ')
  assert.ok(item > 0 && other > item)
  const app = read("../src/content/App.tsx")
  assert.match(app, /tourLater=\{laterFits\(plan, tourLater\) && !guide \?/)
  assert.match(app, /startPlanTour\(later\.tier, "plan_later", undefined, later\)/)
})

test("the put-away tour is stored, cleared for a new user, and counted", () => {
  assert.equal(STORAGE.planTourLater, "cf:planTourLater")
  assert.ok(FIRST_RUN_KEYS.includes(STORAGE.planTourLater))
  const tour = FEATURES.tour
  assert.ok(tour.actions.includes("later"))
  assert.ok(tour.via?.includes("plan_later"))
  assert.ok((tour.fields?.what as readonly string[]).includes("pro_askChats"))
  assert.ok((FEATURES.menu.fields?.what as readonly string[]).includes("plan_tour_later"))
})

// ------------------------------------------------------------ 1. the clip, large

test("a tap on the card's clip opens it large; a Mac's card has it larger", () => {
  const clip = read("../src/content/TourClip.tsx")
  assert.match(clip, /<button type="button" class="cf-guide-clip-open" aria-label=\{t\("tourClipOpen"\)\}/)
  assert.match(clip, /export function ClipBig/)
  assert.match(clip, /if \(e\.key !== "Escape"\) return/)
  assert.match(clip, /if \(e\.target === e\.currentTarget\) onClose\(\)/)
  assert.match(clip, /class="cf-clip-big-close" aria-label=\{t\("close"\)\}/)
  const guide = read("../src/content/Guide.tsx")
  assert.match(guide, /<TourClip name=\{spec\.clip\} mouse=\{!touch\} paused=\{big\} onOpen=\{\(\) => setBig\(true\)\} \/>/)
  assert.match(guide, /\{big && spec\.clip && <ClipBig name=\{spec\.clip\} onClose=\{\(\) => setBig\(false\)\} \/>\}/)
  const css = read("../src/content/styles.css")
  assert.match(css, /\.cf-guide-clip\.mouse \{ width: min\(196px, 52%\); \}/)
  assert.match(css, /\.cf-clip-big \{[^}]*position: absolute; inset: 0;[^}]*container-type: size;/)
  assert.match(css, /\.cf-clip-big-frame \{[^}]*width: min\(100cqw, calc\(100cqh \* 540 \/ 794\)\)/)
})

// ------------------------------------------------------------ the words, in every language

test("the new words are in all 15 languages, translated", () => {
  const keys = ["tourLater", "tourSkipAll", "tourClipOpen", "ptContinue", "ptLaterNote"]
  const files = readdirSync(new URL("../src/locales/", import.meta.url)).filter((f) => f.endsWith(".json"))
  assert.equal(files.length, 15)
  const en = JSON.parse(read("../src/locales/en.json")) as Record<string, string>
  for (const f of files) {
    const d = JSON.parse(read(`../src/locales/${f}`)) as Record<string, string>
    for (const k of keys) {
      assert.ok(typeof d[k] === "string" && d[k].length > 0, `${f} ${k}`)
      if (f !== "en.json") assert.notEqual(d[k], en[k], `${f} ${k} is the English`)
    }
    for (const n of ["{0}", "{1}", "{2}"]) assert.ok(d.ptContinue.includes(n), `${f} ptContinue ${n}`)
  }
})

test("a card taller than the room beside what it lights up is moved up to keep its buttons in the panel", () => {
  const guide = read("../src/content/Guide.tsx")
  assert.match(guide, /if \(el\.offsetTop \+ h > room - 8\) setLift\(Math\.max\(8, room - h - 8\)\)/)
  assert.match(guide, /else if \(el\.offsetTop < 8\) setLift\(8\)/)
  assert.match(guide, /lift !== null \? \{ top: `\$\{lift\}px` \} : cardPlace\(hole, panel\.clientHeight\)/)
})
