// Round 146, the director's decision 22: a tap whose page opens a new tab (window.open, caught by newtab.ts). A same-site
// address is opened here by the device in the tap's own step, through the same checks as any «go» (its address's words
// judged as a link's: never a payment or sign-in address); the step's result says where the page now is; no link item.
// Another site's address stays a link the model may go to, labelled with the address's own host and path words — never
// the pressed control's (a hotel list: «€ 39 (opens in a new tab)» stopped as pay).
import assert from "node:assert/strict"
import { test } from "node:test"

import { addressWords, drive, newState, NEW_TAB_ID, type ActReply, type AgentState, type RunnerIO } from "../src/shared/agent/runner.ts"
import type { MapItem, PageMap, StepResult, ToolCall } from "../src/shared/agent/types.ts"

const LIST = (label: string, lang = "en"): PageMap => ({ url: "https://stays.example/search?city=Paris&checkin=2026-12-04&checkout=2026-12-06", title: "Stays", lang, more: 0, part: 1, parts: 1, forms: [], text: "Stays in Paris · 4 Dec – 6 Dec",
  items: [{ id: "6", role: "button", label }, { id: "7", role: "button", label: "Hotel Opéra" }] as MapItem[] }) as PageMap
const ROOM: PageMap = { url: "https://stays.example/hotel/le-marais?checkin=2026-12-04", title: "Le Marais", lang: "en", more: 0, part: 1, parts: 1, forms: [], text: "Hotel Le Marais", items: [] as MapItem[] } as PageMap

function io(replies: ActReply[], opened: string, first: PageMap) {
  const asked: Array<Record<string, any>> = []
  const acted: ToolCall[] = []
  const went: string[] = []
  let page = first
  const r: RunnerIO & { asked: typeof asked; acted: typeof acted; went: string[] } = {
    asked, acted, went,
    map: async () => page,
    act: async (c) => {
      acted.push(c)
      return (c.tool === "click" && c.id === "6" ? { ok: true, note: "the page tried to open another page in a new tab", opened } : { ok: true, note: "the page changed", changed: true }) as StepResult
    },
    open: async (url) => {
      went.push(url)
      page = ROOM
    },
    waitPage: async () => {},
    ask: async (body) => {
      asked.push(JSON.parse(JSON.stringify(body)))
      return replies.shift() ?? { ok: true, call: { tool: "done", summary: "ok" }, verdict: { cls: "free", reason: "read" } }
    },
    save: async () => {}, entries: async () => [], policy: { amazon: true }, maxSteps: 12
  }
  return r
}
const tap = (): ActReply => ({ ok: true, call: { tool: "click", id: "6", why: "Open the hotel" }, verdict: { cls: "free", reason: "click" }, target: null })
const st = (): AgentState => newState("t22", "Find a hotel in Paris for 4–6 December", "en", LIST("Hotel Le Marais").url)

// The pressed control's words, in four scripts (a hotel's row; its price is decision 23's).
const PRESSED = [["en", "Hotel Le Marais"], ["ru", "Отель Ле Маре"], ["ja", "ホテル ル マレ"], ["ar", "فندق لو ماريه"]]

test("22: a same-site page a tap opens in a new tab is there after the tap, in one step, with no link item (four scripts)", async () => {
  for (const [lang, label] of PRESSED) {
    const x = io([tap()], "https://stays.example/hotel/le-marais?checkin=2026-12-04", LIST(label, lang))
    await drive(st(), x)
    assert.deepEqual(x.went, ["https://stays.example/hotel/le-marais?checkin=2026-12-04"], lang)
    assert.equal(x.acted.length, 1, `${lang}: the tap alone`)
    const line = x.asked[1].log.at(-1).result as string
    assert.match(line, /the device opened it here: the page is now \/hotel\/le-marais\?checkin=2026-12-04/, lang)
    assert.equal(x.asked[1].map.url, ROOM.url, `${lang}: the next step sees the opened page`)
    assert.ok(!x.asked[1].map.items.some((i: MapItem) => i.id === NEW_TAB_ID), lang)
  }
})

test("22: another site's address is a link with the address's own words, never the pressed control's (four scripts)", async () => {
  for (const [lang, label] of PRESSED) {
    const x = io([tap()], "https://partner.example/hotels/le-marais-paris?ref=42", LIST(label, lang))
    await drive(st(), x)
    assert.deepEqual(x.went, [], `${lang}: not opened by the device`)
    const item = (x.asked[1].map.items as MapItem[]).find((i) => i.id === NEW_TAB_ID)
    assert.ok(item, lang)
    assert.equal(item!.label, "partner.example hotels le marais paris ref (opens in a new tab)", lang)
    assert.ok(!item!.label.includes(label), `${lang}: not «${label}»`)
    assert.equal(item!.href, "partner.example/hotels/le-marais-paris?ref=42")
  }
})

test("22: a payment provider's address is never followed; a same-site payment or sign-in address isn't opened by the device", async () => {
  for (const url of ["https://checkout.payprovider.example/pay?session=abc", "https://www.paypal.com/checkoutnow?token=1"]) {
    const x = io([tap(), { ok: true, call: { tool: "go", id: NEW_TAB_ID, why: "" }, verdict: { cls: "free", reason: "click" }, target: null }], url, LIST("Hotel Le Marais"))
    await drive(st(), x)
    assert.deepEqual(x.went, [], url)
  }
  for (const url of ["https://stays.example/checkout/payment?booking=7", "https://stays.example/login?next=/hotel/1", "https://stays.example/account/sign-in"]) {
    const x = io([tap()], url, LIST("Hotel Le Marais"))
    await drive(st(), x)
    assert.deepEqual(x.went, [], `${url}: the device's «go» checks stop it`)
    assert.ok((x.asked[1].map.items as MapItem[]).some((i) => i.id === NEW_TAB_ID), `${url}: a link the model may choose, checked again then`)
  }
})

test("22: the address's words: host, path and query names, no ids", () => {
  assert.equal(addressWords("https://www.stays.example/fr-fr/hotel-le-marais/hotel/paris-fr.html?checkIn=2026-12-04&los=2"), "stays.example fr fr hotel le marais hotel paris fr html checkIn los")
  assert.equal(addressWords("https://stays.example/hotel/5f3a9c2e1b7d"), "stays.example hotel")
  assert.equal(addressWords("https://stays.example/%D0%BE%D1%82%D0%B5%D0%BB%D1%8C"), "stays.example отель")
  assert.equal(addressWords("not a url"), "new tab")
})
