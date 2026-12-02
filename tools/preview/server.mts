// Local preview of the whole product without external services:
// serves sample pages and runs the real Netlify handlers with an in-memory
// database and a scripted "model". Used for UI checks and App Store screenshots.
//
//   node --experimental-strip-types tools/preview/server.mts   (port 8787)
//   CF_API_BASE=http://localhost:8787 npm run build:chrome      (extension pointing at it)
//   PREVIEW_RESET_IN_S=180 …                                   (2.8: the free answers come back 3 minutes after the stand
//                                                              starts, as resetsAt says; past it, an install that hit the
//                                                              limit ran out «on an earlier day»)
//   LIMITED_BEFORE=1 …                                         (every install ran out of free answers before:
//                                                              the panel offers the Pro code)
//   PREVIEW_PLAN=byok …                                        (the same with the Own key plan)
//   PREVIEW_PROMO=1 …                                          (Own key → Pro at a discount is set up, with a
//                                                              throwaway key: /api/v2/promo signs)
//   PREVIEW_PLAN=pro …                                         (every request comes as Pro: a test-signed
//                                                              subscription is added on the server side)
//   PREVIEW_PLAN=ultra …                                       (the same as Ultra, 2.6: read aloud speaks a tone
//                                                              as long as the text would take)
//   SPEAK_PROXY=https://deploy-preview-57--aisidebar.netlify.app SPEAK_EVAL_KEY=<private key .pem> …
//                                                              (read aloud with the real voices: /api/v2/speak goes
//                                                              to that deploy preview, each request signed with the
//                                                              measuring key, see netlify/shared/plan.mts evalCheck)
//   ORGANIZE_PROXY=https://<deploy preview> SPEAK_EVAL_KEY=<private key .pem> …
//                                                              (organizing with the real vectors, tag checks and chat
//                                                              names: /api/v2/organize goes to that deploy preview,
//                                                              signed the same way)
//   PREVIEW_SPEAK_USED=1700 …                                  (Ultra: that many of the week's read-aloud seconds used)
//   SPEAK_PACE=1.28 …                                          (read aloud: the voice that much slower than the words
//                                                              say, as the owner heard on 97: 60 s shown, 77 s played)
//   SPEAK_FAIL_FROM_PART=1 …                                   (read aloud: every part from that one on fails with
//                                                              502, as a connection lost mid-text)
//   PREVIEW_CLAUDE=credits|overloaded|refusal|off …            (answers come from a scripted Claude; these make
//                                                              it fail that way, so OpenAI answers; off: no key)
//   AGENT=off …                                                (2.8: the agent switched off: the status says so and
//                                                              /api/v2/act answers OFF; GET /agent?on=0|1 flips it
//                                                              while the stand runs)
//   PREVIEW_ACT=1 …                                            (2.8: /api/v2/act scripted, no model: the plan step
//                                                              plans nothing, then each step (ACT_STEP_MS apart, 6 s)
//                                                              types into the page's next empty text field, then done;
//                                                              time to flip the switch mid-task)
//   STATUS_DELAY_MS=800 …                                      (/api/v2/status answers that late, as over a phone's
//                                                              network: what waiting for the plan costs)
//   FIRST_WORD_DELAY_MS=4000 …                                 (an answer's first word comes that late: time to
//                                                              stop the question before any of its answer)
//   SIMILAR_PROXY=https://<deploy preview> SIMILAR_EVAL_TOKEN_FILE=<file with the preview's eval token> …
//                                                              (2.7: Find similar for real, through that deploy
//                                                              preview's evaluation path: Free none, Own key and Pro
//                                                              the light search counted here as the server counts it
//                                                              (SIMILAR_LIGHT_WEEKLY, a Pro one 10 answers), Ultra full)

import { createServer } from "node:http"
import { readFileSync } from "node:fs"

process.env.SUPABASE_URL = "https://db.local"
process.env.SUPABASE_SERVICE_ROLE_KEY = "local"
process.env.OPENAI_API_KEY = "local"
if (process.env.PREVIEW_CLAUDE !== "off") process.env.ANTHROPIC_API_KEY = "local"
// The extension in Chromium has no app build to send; CLAUDE_MIN_BUILD=67 tries the old-build path.
process.env.CLAUDE_MIN_BUILD = process.env.CLAUDE_MIN_BUILD ?? "0"
process.env.GEMINI_API_KEY = "local"
process.env.FREE_DAILY_LIMIT = process.env.FREE_DAILY_LIMIT ?? "5"

const counters = new Map<string, number>()
// PREVIEW_SPEAK_USED=1700: the Ultra subscriber has used that many of the week's read-aloud seconds (the few-minutes-left note).
if (process.env.PREVIEW_SPEAK_USED) counters.set("speak:tx:2000000888", Number(process.env.PREVIEW_SPEAK_USED))
// The guided first request's free answers per install, ever (2.6: cf_tour_take in the 2.6 migration).
const tours = new Map<string, number>()
const aiRequests: string[] = []
// The panel's funnel events since /reset ("media_notice:video"…), to check what it reports.
const panelEvents: string[] = []
// Which ids each event since /reset carried (GET /event-ids, 2.7 activation): "f.a app install", never the ids themselves.
const eventIds: string[] = []
// The last /api/v2/similar request body (GET /last-similar): the engine and the page the panel sent.
let lastSimilarRequest: unknown = null
// The last /api/v2/chat request body, for e2e checks of what the extension sends (GET /last-request).
let lastChatRequest: unknown = null
// The last /api/v2/write request body («Проверить» и «Переписать», GET /last-write).
let lastWriteRequest: unknown = null
// How /api/v2/write answers from now on (GET /set-write?delay=<ms>&mode=ok|hang|fail, 2.7 (107): the owner's Check that
// hung for a minute): after a delay, never (the socket stays open), or with a 502. Live checks only when live=1.
// PREVIEW_RESET_IN_S=N (2.8): the free answers come back N seconds after the stand starts, as the server would say it
// (resetsAt in status and in a 402), so a reminder set at the limit fires within minutes. The counters don't reset.
const fakeReset = Number(process.env.PREVIEW_RESET_IN_S) > 0 ? new Date(Date.now() + Number(process.env.PREVIEW_RESET_IN_S) * 1000).toISOString() : null
let limitHit = false
let writeMode: { delay: number; mode: "ok" | "hang" | "fail"; live: boolean } = { delay: Number(process.env.WRITE_DELAY_MS ?? 0), mode: "ok", live: false }
// Every /api/v2/write since /reset: when it came, whether it was a live check, how it ended ("ok", "hang", "fail", "aborted").
const writeLog: Array<{ at: number; live: boolean; action: string; chars: number; end: string; ms: number }> = []
// The last answer's analytics event: provider, fallback reason, tokens, cost (GET /last-answer).
let lastAnswerEvent: unknown = null
type Item = { subject: string; limit: number | null; amount?: number }
// Each counter's limit as last asked (GET /use-up fills the free day's counters to it).
const limits = new Map<string, number>()
const rpc: Record<string, (a: any) => unknown> = {
  cf_consume: ({ p_items }) => {
    const items = p_items as Item[]
    for (const i of items) if (i.limit !== null) limits.set(i.subject, i.limit)
    // As cf_consume: an item counts as its amount (a long page), allowed only when all of it fits.
    const blocked = items.find((i) => i.limit !== null && (counters.get(i.subject) ?? 0) + (i.amount ?? 1) > i.limit)
    if (!blocked) items.forEach((i) => counters.set(i.subject, (counters.get(i.subject) ?? 0) + (i.amount ?? 1)))
    return { allowed: !blocked, blocked: blocked?.subject ?? null, counters: items.map((i) => ({ ...i, n: counters.get(i.subject) ?? 0 })) }
  },
  // As cf_refund: each item's amount given back (the stand's Find similar gives back a search that found nothing).
  cf_refund: ({ p_items }) => {
    for (const i of p_items as Item[]) counters.set(i.subject, Math.max(0, (counters.get(i.subject) ?? 0) - (i.amount ?? 1)))
    return null
  },
  cf_peek: ({ p_items }) => (p_items as Item[]).map((i) => ({ ...i, n: counters.get(i.subject) ?? 0 })),
  cf_touch_install: () => null,
  cf_log: ({ p_kind, p_data }) => {
    if (p_kind === "chat") lastAnswerEvent = p_data
    if (p_kind === "limit") limitHit = true
    return null
  },
  cf_entitlement_upsert: ({ p }) => p,
  cf_entitlement_get: () => null,
  cf_entitlement_by_token: () => null,
  // PREVIEW_RESET_IN_S: an install that hit the free limit counts as one that ran out on an earlier day once the
  // stand's own reset time has passed (2.8's return, watched on a device without waiting for midnight UTC).
  cf_limited_before: () => process.env.LIMITED_BEFORE === "1" || (fakeReset !== null && limitHit && Date.now() >= Date.parse(fakeReset)),
  cf_tour_take: ({ p_install, p_max }) => {
    const n = tours.get(p_install) ?? 0
    if (n >= p_max) return false
    tours.set(p_install, n + 1)
    return true
  },
  cf_tour_give_back: ({ p_install }) => {
    tours.set(p_install, Math.max(0, (tours.get(p_install) ?? 0) - 1))
    return null
  }
}

// Delay between streamed words; the App Store preview video slows it down to a readable pace.
const STREAM_DELAY_MS = Number(process.env.STREAM_DELAY_MS ?? 8)
// Before an answer's first word (0 by default): time to stop a question before any of its answer comes.
const FIRST_WORD_DELAY_MS = Number(process.env.FIRST_WORD_DELAY_MS ?? 0)
const TRANSLATE_DELAY_MS = Number(process.env.TRANSLATE_DELAY_MS ?? 0)

const answers: [RegExp, string][] = JSON.parse(readFileSync(new URL("./answers.json", import.meta.url), "utf8")).map(
  ([re, text]: [string, string]) => [new RegExp(re, "i"), text]
)

// Google mode: a grounded answer with sources and a Search Suggestions snippet shaped like Gemini's.
const GOOGLE_ANSWERS = {
  en: {
    query: "four-day work week results",
    parts: [
      "**Yes — most trials of a four-day week kept productivity steady while cutting burnout.**",
      "\n\n**What the largest trials found**\n- In the UK pilot, 56 of 61 companies kept the four-day week after six months.",
      "\n- Revenue stayed roughly flat, while sick days fell by about two thirds.",
      "\n\n**Where it struggles**\n- Shift-based and customer-facing teams need rotating days off to keep coverage."
    ],
    sources: [["autonomy.work", "a"], ["4dayweek.com", "b"], ["bbc.com", "c"]]
  },
  ru: {
    query: "результаты четырёхдневной рабочей недели",
    parts: [
      "**Да — в большинстве экспериментов четырёхдневка сохранила продуктивность и снизила выгорание.**",
      "\n\n**Что показали крупные эксперименты**\n- В британском пилоте 56 из 61 компании остались на четырёх днях через полгода.",
      "\n- Выручка почти не изменилась, а больничных стало примерно на две трети меньше.",
      "\n\n**Где сложнее**\n- Сменным командам и поддержке клиентов нужны скользящие выходные, чтобы не терять покрытие."
    ],
    sources: [["autonomy.work", "a"], ["rbc.ru", "b"], ["bbc.com", "c"]]
  }
}

function suggestionsHtml(query: string): string {
  const href = `https://www.google.com/search?q=${encodeURIComponent(query)}&client=app-vertex-grounding&safesearch=active`
  return `<style>.container{align-items:center;border-radius:8px;display:flex;font-family:Google Sans,Roboto,sans-serif;font-size:14px;line-height:20px;padding:8px 12px}.chip{display:inline-block;border:solid 1px;border-radius:16px;min-width:14px;padding:5px 16px;text-align:center;user-select:none;margin:0 8px;-webkit-tap-highlight-color:transparent}.carousel{overflow:auto;scrollbar-width:none;white-space:nowrap;margin-right:-12px}.headline{display:flex;margin-right:4px}@media (prefers-color-scheme:light){.container{background-color:#fafafa;box-shadow:0 0 0 1px #0000000f}.chip{background-color:#fff;border-color:#d2d2d2;color:#5e5e5e;text-decoration:none}}@media (prefers-color-scheme:dark){.container{background-color:#1f1f1f;box-shadow:0 0 0 1px #ffffff26}.chip{background-color:#2c2c2c;border-color:#3c4043;color:#fff;text-decoration:none}}</style><div class="container"><div class="headline"><svg width="18" height="18" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#4285f4"/></svg></div><div class="carousel"><a class="chip" href="${href}">${query}</a></div></div>`
}

function geminiStream(lastQuestion: string): Response {
  const answer = /[а-яё]/i.test(lastQuestion) ? GOOGLE_ANSWERS.ru : GOOGLE_ANSWERS.en
  const text = answer.parts.join("")
  const supports = answer.parts.map((part, i) => {
    const segment = part.replace(/^\s+/, "").split("\n").pop() as string
    const before = answer.parts.slice(0, i).join("") + part.slice(0, part.length - segment.length)
    const startIndex = Buffer.byteLength(before)
    return { segment: { startIndex, endIndex: startIndex + Buffer.byteLength(segment), text: segment }, groundingChunkIndices: i === 1 ? [0, 1] : [i % 3] }
  })
  const grounding = {
    webSearchQueries: [answer.query],
    searchEntryPoint: { renderedContent: suggestionsHtml(answer.query) },
    groundingChunks: answer.sources.map(([title, id]) => ({ web: { uri: `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${id}`, title } })),
    groundingSupports: supports
  }
  const stream = new ReadableStream({
    async start(c) {
      const enc = new TextEncoder()
      const words = text.match(/\S+\s*|\s+/g) ?? []
      await new Promise((r) => setTimeout(r, 600))
      for (const [i, w] of words.entries()) {
        const last = i === words.length - 1
        const frame = { candidates: [{ content: { role: "model", parts: [{ text: w }] }, ...(last ? { finishReason: "STOP", groundingMetadata: grounding } : {}) }] }
        c.enqueue(enc.encode(`data: ${JSON.stringify(frame)}\r\n\r\n`))
        await new Promise((r) => setTimeout(r, STREAM_DELAY_MS))
      }
      c.close()
    }
  })
  return new Response(stream, { headers: { "Content-Type": "text/event-stream" } })
}

function findAnswer(system: string, query: string): string {
  // Long words of the description (their stem: the first 5 letters); chats with most of them first. Each "why" is the
  // chat's line with most of them, as the AI's why tells what fits (build 98: the result opens at that message), else
  // the chat's first answer.
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 6).map((w) => w.slice(0, 5))
  const scored: Array<{ id: string; why: string; n: number }> = []
  for (const m of system.matchAll(/<<<CHAT \d+ id=(\S+)\nTitle: ([^\n]*)\n[\s\S]*?CHAT>>>/g)) {
    const text = m[0].toLowerCase()
    const n = words.filter((w) => text.includes(w)).length
    const lines = [...m[0].matchAll(/\n(?:Q|A|Note): ([^\n]*)/g)].map((x) => x[1].replace(/[*_]/g, ""))
    const fits = lines.map((line) => ({ line, k: words.filter((w) => line.toLowerCase().includes(w)).length })).sort((x, y) => y.k - x.k)[0]
    const answer = fits && fits.k > 0 ? fits.line : /\nA: ([^\n]*)/.exec(m[0])?.[1]?.replace(/[*_]/g, "") ?? m[2]
    if (n) scored.push({ id: m[1], why: answer.length > 90 ? `${answer.slice(0, 89)}…` : answer, n })
  }
  return JSON.stringify({ results: scored.sort((a, b) => b.n - a.n).slice(0, 5).map(({ id, why }) => ({ id, why })) })
}

// "Ask your chats": a short overview built from the chats the request carried.
function historyAnswer(system: string, question: string): string {
  const chats = [...system.matchAll(/<<<CHAT \d+ id=(\S+)\nTitle: ([^\n]*)\nDate: ([^\n]*)\n(?:Pages: ([^\n(]*))?/g)]
  const ru = /[а-яё]/i.test(question)
  // Build 94: a client that opens chats from the answer gets them as [name](chat:<id>), as the prompt asks.
  const links = system.includes("[Title](chat:<id>)")
  const head = ru ? `**По вашим чатам (${chats.length}):**` : `**From your chats (${chats.length}):**`
  const lines = chats.slice(0, 5).map((m) => `- **${links ? `[${m[2]}](chat:${m[1]})` : m[2]}** — ${(m[4] ?? "").trim() || (ru ? "без страницы" : "no page")} *(${m[3].slice(0, 10)})*`)
  const tail = ru ? "\n\nСпросите подробнее про любой из них — я отвечу по тому, что вы читали и записали." : "\n\nAsk about any of them for details: I answer from what you read and noted."
  return [head, ...lines].join("\n") + tail
}

/** The scripted answer to the last question, whichever model is asked. */
function scripted(system: string, last: string): string {
  // 2.7: asked for a reminder by a client that can add one: a short answer and the marker for the card.
  if (JSON.stringify(system).includes("[[cf:add]]") && /remind me|напомни/i.test(last)) {
    return /напомни/i.test(last) ? "Хорошо: напоминание в пятницу в 9:00 — забронировать отель. Проверьте и добавьте.\n\n[[cf:add]]" : "Sure: a reminder on Friday at 9:00 to book the hotel. Check it and tap Add.\n\n[[cf:add]]"
  }
  // AI search: the chats that share a word (4+ letters) with the description, as JSON.
  if (system.startsWith("You find chats")) return findAnswer(system, last)
  if (system.includes("asking about their own earlier ContextFlow chats")) return historyAnswer(system, last)
  return answers.find(([re]) => re.test(last))?.[1] ?? answers[answers.length - 1][1]
}

// What the server last asked Claude (model, effort, max_tokens), for checks (GET /last-claude).
let lastClaudeRequest: unknown = null
// Quick insert's scripted Haiku: marks what looks like it changes (a name after a greeting, dates, times,
// long numbers), fills blanks from the page the same way, finds templates sharing a word's start.
const MONTHS = "января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря|January|February|March|April|May|June|July|August|September|October|November|December"
const DAYS = "понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday"
function scriptedInsert(system: string, content: string): unknown {
  const between = (tag: string) => content.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))?.[1] ?? ""
  const found = (text: string) => ({
    // A conversation's title first (quick insert sends the one around the field: "Conversation: Maria Keller").
    name: text.match(/^Conversation: ([A-ZА-ЯЁ][a-zа-яё]+)/m)?.[1] ?? text.match(/(?:Здравствуйте|Привет|Добрый день|Hi|Hello|Dear),?\s+([A-ZА-ЯЁ][a-zа-яё]+)/)?.[1] ?? text.match(/^([A-ZА-ЯЁ][a-zа-яё]+)(?:\s+[A-ZА-ЯЁ][a-zа-яё]+)?:/m)?.[1] ?? "",
    date: text.match(new RegExp(`\\d{1,2}\\s+(?:${MONTHS})`))?.[0] ?? "",
    day: text.match(new RegExp(`(?:${DAYS})`, "i"))?.[0] ?? "",
    time: text.match(/\b\d{1,2}:\d{2}\b/)?.[0] ?? "",
    number: text.match(/\b\d{4,}[\w-]*/)?.[0] ?? ""
  })
  if (system.startsWith("You turn a message")) {
    const text = between("message")
    const f = found(text)
    const blanks = [["Имя", f.name], ["дата", f.date], ["день", f.day], ["время", f.time], ["номер", f.number]].filter(([, v]) => v).map(([label, value]) => ({ label, value }))
    const words = text.replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 4)
    return { title: words.slice(0, 3).join(" ") || "Шаблон", keywords: words.slice(3, 5).map((w) => w.toLowerCase()), blanks }
  }
  if (system.startsWith("You fill the blanks")) {
    const page = between("page")
    const f = found(page)
    const labels = [...content.matchAll(/"([^"]+)"/g)].map((m) => m[1])
    const pick = (label: string) => /им|name/i.test(label) ? f.name : /дат|date/i.test(label) ? f.date : /ден|day/i.test(label) ? f.day : /врем|time/i.test(label) ? f.time : /номер|код|number|code|order/i.test(label) ? f.number : ""
    return { values: labels.map((label) => ({ label, value: pick(label) })) }
  }
  const query = (content.match(/looking for: (.*)/)?.[1] ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 2).map((w) => w.slice(0, 4))
  const ids = [...content.matchAll(/^(\S+) \| (.*)$/gm)].filter((m) => query.some((q) => m[2].toLowerCase().includes(q))).map((m) => m[1])
  return { ids }
}

// Page watch's scripted Haiku: the price from the page's markup when it's there, a threshold when the words
// have a number ("below 40"), any change otherwise; after a change, met unless the words say a number it isn't under.
// Calendar and Reminders (2.7): /api/v2/item's Haiku, scripted from the device's "now" in its message: a hotel to book
// next Friday at 9 (a guess), a flight on the 14th of next month, 10:40 to 13:10 from Sheremetyevo.
function scriptedItems(content: string): unknown {
  const now = /Now on their device: \w+, (\d{4})-(\d{2})-(\d{2})T/.exec(content)
  const today = now ? new Date(Number(now[1]), Number(now[2]) - 1, Number(now[3])) : new Date()
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const friday = new Date(today)
  friday.setDate(today.getDate() + (((5 - today.getDay() + 7) % 7) || 7))
  const flight = new Date(today.getFullYear(), today.getMonth() + 1, 14)
  const items = []
  if (/hotel|отел/i.test(content)) items.push({ kind: "reminder", title: /отел/i.test(content) ? "Забронировать отель" : "Book the hotel", date: ymd(friday), time: "09:00", confidence: "guess" })
  if (/flight|рейс|SU ?\d/i.test(content)) items.push({ kind: "event", title: "Flight SU 1234 Moscow → Sochi", date: ymd(flight), time: "10:40", end_time: "13:10", location: "Sheremetyevo, Terminal B", notes: "Seat 12A", confidence: "sure" })
  return { items }
}

// «Проверить» и «Переписать» (2.7): /api/v2/write's Haiku, scripted. A check fixes common typos and the names the page
// spells differently (one or two letters off); a rewrite follows its tone plainly. WRITE_PROXY=<deploy preview> sends
// the requests there instead (the real model).
const TYPOS: Record<string, string> = {
  teh: "the", recieve: "receive", definately: "definitely", tommorow: "tomorrow", wich: "which", untill: "until", occured: "occurred",
  seperate: "separate", thier: "their", alot: "a lot", wierd: "weird", adress: "address", accomodation: "accommodation",
  dashbord: "dashboard", aply: "apply",
  // Arabic (2.7 (107)): two misspellings as common as "teh".
  "لاكن": "لكن", "ذالك": "ذلك",
  "сдесь": "здесь", "извените": "извините", "прийду": "приду", "вобщем": "в общем", "расчитываю": "рассчитываю", "впринципе": "в принципе",
  // German (2.7 (107)): the list of fixes with its longer labels.
  "vieleicht": "vielleicht", "nähmlich": "nämlich", "seperat": "separat", "wiederrum": "wiederum"
}
// Japanese, Chinese and Thai (2.7 audit): fixed as phrases, these scripts having no spaces to find a word by.
const PHRASE_FIXES: Array<[string, string]> = [["こんにちわ", "こんにちは"], ["学校に行きました", "学校へ行きました"], ["图书管", "图书馆"], ["เมือวาน", "เมื่อวาน"]]
function nearName(a: string, b: string): boolean {
  if (a === b || a[0] !== b[0] || Math.abs(a.length - b.length) > 2) return false
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length] <= 2
}
function scriptedWrite(system: string, content: string): unknown {
  const between = (tag: string) => content.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))?.[1] ?? ""
  const message = between("message")
  const context = `${between("conversation")}\n${between("page")}`
  const names = [...new Set(context.match(/(?<![\p{L}])\p{Lu}\p{Ll}{2,}(?![\p{L}])/gu) ?? [])]
  // Whom the message greets, spelled as the page spells them.
  const greeted = /^(?:hi|hey|hello|dear)\s+(\p{Lu}\p{L}+)/iu.exec(message)?.[1] ?? ""
  const firstName = greeted ? names.find((n) => n === greeted || nearName(n, greeted)) ?? greeted : ""
  // Compose (2.7 (108)): a greeting by the page's first name, then the request as a sentence.
  if (system.startsWith("You write a message")) {
    const request = between("request").trim()
    return { text: `Hi ${names[0] ?? "there"},\n\n${request ? `${request[0].toUpperCase()}${request.slice(1).replace(/[.!]*$/, ".")}` : "Thanks for your message."}` }
  }
  if (system.startsWith("You proofread")) {
    let text = message.replace(/\p{L}+/gu, (w) => {
      const fix = TYPOS[w.toLowerCase()]
      return fix ? (w[0] === w[0].toUpperCase() ? fix[0].toUpperCase() + fix.slice(1) : fix) : w
    })
    text = text.replace(/(?<![\p{L}])\p{Lu}\p{Ll}{2,}(?![\p{L}])/gu, (w) => names.find((n) => nearName(n, w)) ?? w)
    text = text.replace(/(^|\s)i(?=[\s'’])/g, "$1I").replace(/ {2,}/g, " ")
    for (const [wrong, right] of PHRASE_FIXES) text = text.split(wrong).join(right)
    return { text }
  }
  const sentences = message.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (/Make it shorter/.test(content)) return { text: sentences.slice(0, 2).join(" ") }
  if (/warmer/.test(content)) return { text: `Hi ${firstName || "there"}, thanks so much for getting back to me!\n\n${message}\n\nHave a great day!` }
  if (/more formal/.test(content)) return { text: `Dear ${firstName || "Sir or Madam"},\n\n${message.replace(/^(hi|hey|hello)[^\n]*\n+/i, "").replace(/\p{L}+/gu, (w) => TYPOS[w] ?? w)}` }
  return { text: message.replace(/\b(I think|maybe|just|sorry,? ?|I was wondering if)\s*/gi, "").replace(/\s+([,.])/g, "$1") }
}

const TRANSLATIONS: Record<string, Record<string, string>> = JSON.parse(readFileSync(new URL("./translations.json", import.meta.url), "utf8"))
/** The scripted translation of a batch ("§n text" lines): each known line in the system prompt's language, its tags renumbered as the page's. */
function scriptedTranslation(system: string, content: string): string {
  const into = /web page into ([^.]+)\./.exec(system)?.[1] ?? "English"
  // "zh" is Traditional Chinese (the store's zh-Hant first screens); Simplified is "zh_CN".
  const NAMES: [RegExp, string][] = [[/Russian/, "ru"], [/German/, "de"], [/French/, "fr"], [/Italian/, "it"], [/Spanish/, "es"], [/Traditional Chinese/, "zh"],
    [/Chinese/, "zh_CN"], [/Turkish/, "tr"], [/Arabic/, "ar"], [/Japanese/, "ja"], [/Korean/, "ko"], [/Portuguese/, "pt"], [/Ukrainian/, "uk"], [/Vietnamese/, "vi"]]
  const to = NAMES.find(([re]) => re.test(into))?.[1] ?? "en"
  const out: string[] = []
  for (const m of content.matchAll(/^§(\d+) (.*)$/gm)) {
    const src = m[2]
    const plain = src.replace(/<\/?\d+\/?>/g, "").replace(/\s+/g, " ").trim()
    const tags = [...src.matchAll(/<(\d+)>/g)].map((t) => t[1])
    const known = TRANSLATIONS[plain]?.[to]
    out.push(`§${m[1]} ${known ? known.replace(/<(\/?)(\d+)>/g, (_, slash, k) => `<${slash}${tags[Number(k) - 1] ?? k}>`) : src}`)
  }
  return out.join("\n")
}
/** A Claude answer streamed as server-sent events, a few words at a time. */
function claudeStream(model: string, text: string): Response {
  const ev = (type: string, data: Record<string, unknown> = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
  const words = text.match(/\S+\s*|\s+/g) ?? []
  const stream = new ReadableStream({
    async start(c) {
      const enc = new TextEncoder()
      c.enqueue(enc.encode(ev("message_start", { message: { id: "msg_local", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } } })))
      c.enqueue(enc.encode(ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })))
      for (const w of words) {
        c.enqueue(enc.encode(ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: w } })))
        await new Promise((r) => setTimeout(r, STREAM_DELAY_MS))
      }
      c.enqueue(enc.encode(ev("content_block_stop", { index: 0 })))
      c.enqueue(enc.encode(ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: words.length } }) + ev("message_stop")))
      c.close()
    }
  })
  return new Response(stream, { headers: { "Content-Type": "text/event-stream" } })
}

function scriptedWatch(system: string, content: string): unknown {
  const words = content.match(/in their words: (.*)/)?.[1] ?? ""
  const between = (tag: string) => content.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`))?.[1] ?? ""
  if (system.startsWith("Someone on a web page")) {
    const selection = between("selection")
    const price = /\d/.test(selection) && /[€$£¥₽]/.test(selection)
    const n = Number(words.match(/(\d+(?:[.,]\d+)?)/)?.[1]?.replace(",", "."))
    return {
      what: !selection ? "page" : price ? "price" : /stock|sold|налич/i.test(selection) ? "stock" : "status",
      source: !selection ? "page" : price && content.includes("- ld-price:") ? "ld-price" : "text",
      rule: price && n && /below|under|ниже|меньше|дешевле/i.test(words) ? { kind: "below", n } : { kind: "change" },
      label: !selection ? "The page" : price ? "Price" : /stock|sold|налич/i.test(selection) ? "Availability" : "Status",
      site: /shop|localhost/.test(content) ? "shop" : "other"
    }
  }
  const now = between("now")
  return { met: true, line: `Now: ${now}` }
}

const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  if (url.startsWith("https://db.local/rest/v1/rpc/")) {
    const fn = url.split("/rpc/")[1].split("?")[0]
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    return new Response(JSON.stringify(rpc[fn]?.(body) ?? null), { headers: { "Content-Type": "application/json" } })
  }
  // Read aloud (2.6): a tone as long as the text takes to say (about 14 characters a second; SPEAK_PACE=1.28: that much
  // slower, as a real voice can be), in three pieces.
  if (url === "https://generativelanguage.googleapis.com/v1beta/interactions") {
    const body = JSON.parse(String(init?.body))
    const text = String(body.input?.[0]?.content?.[0]?.text ?? "")
    const samples = Math.max(2400, Math.round((text.length / 14) * (Number(process.env.SPEAK_PACE) || 1) * 24_000))
    const pcm = Buffer.alloc(samples * 2)
    for (let i = 0; i < samples; i++) pcm.writeInt16LE(Math.round(Math.sin((i / 24_000) * 2 * Math.PI * 330) * 6000 * Math.min(1, (samples - i) / 2400)), i * 2)
    const third = Math.ceil(pcm.length / 6) * 2
    const frames = [0, 1, 2].map((k) => pcm.subarray(k * third, (k + 1) * third)).filter((b) => b.length).map((b) =>
      `event: step.delta\ndata: ${JSON.stringify({ index: 0, delta: { type: "audio", data: b.toString("base64") }, event_type: "step.delta" })}\n\n`)
    frames.push(`event: interaction.completed\ndata: ${JSON.stringify({ interaction: { status: "completed", usage: { total_input_tokens: Math.ceil(text.length / 4), total_output_tokens: Math.round((samples / 24_000) * 25) } }, event_type: "interaction.completed" })}\n\n`)
    return new Response(frames.join(""), { headers: { "Content-Type": "text/event-stream" } })
  }
  if (url.startsWith("https://generativelanguage.googleapis.com/v1beta/models")) {
    if (!url.includes(":streamGenerateContent")) return new Response(JSON.stringify({ models: [{ name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] }] }))
    const body = JSON.parse(String(init?.body))
    return geminiStream(body.contents[body.contents.length - 1].parts[0].text)
  }
  // Organizing (2.5): vectors from the words of a text (texts sharing words are alike), so the stand's chats get
  // suggestions without OpenAI; the tag check says yes to every candidate.
  if (url === "https://api.openai.com/v1/embeddings") {
    const body = JSON.parse(String(init?.body))
    const data = (body.input as string[]).map((text, index) => ({ index, embedding: wordVector(text, body.dimensions) }))
    return new Response(JSON.stringify({ data, usage: { total_tokens: data.length * 40 } }), { headers: { "Content-Type": "application/json" } })
  }
  // Organizing's tag check: not streamed; it asks for a JSON format too (netlify/shared/organize.mts TAG_SCHEMA),
  // so it is told from quick insert's and page watch's by its system prompt.
  const judging = (b: { stream?: boolean; system?: unknown; output_config?: { format?: unknown } }) =>
    !b.stream && (!b.output_config?.format || String(b.system).startsWith("You help a person keep their own tags"))
  // Organizing's chat name (2.6): the first question's first words, and a name never "fits" (so the stand renames).
  if (url.startsWith("https://api.anthropic.com/v1/messages") && String(JSON.parse(String(init?.body)).system).startsWith("You name a person's chat")) {
    const body = JSON.parse(String(init?.body))
    const question = /(?:Question|Note): (.+)/.exec(String(body.messages[0].content))?.[1] ?? "Chat"
    const title = question.split(/\s+/).slice(0, 4).join(" ").replace(/[?.!,]+$/, "")
    return new Response(JSON.stringify({ id: "msg_name", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify({ fits: false, title: `Topic: ${title}` }) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 900, output_tokens: 20 } }), { headers: { "Content-Type": "application/json" } })
  }
  if (url.startsWith("https://api.anthropic.com/v1/messages") && judging(JSON.parse(String(init?.body)))) {
    const body = JSON.parse(String(init?.body))
    const tags = [...String(body.messages[0].content).matchAll(/<examples tag="([^"]+)">/g)].map((m) => ({ tag: m[1], fits: true, confidence: 0.9 }))
    return new Response(JSON.stringify({ id: "msg_judge", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify({ tags }) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1600, output_tokens: 40 } }), { headers: { "Content-Type": "application/json" } })
  }
  // In-page translation (2.7): es-guide.html's lines from translations.json, streamed line by line like the real
  // Haiku; a line it doesn't know comes back as it is (the page then keeps the original there).
  if (url.startsWith("https://api.anthropic.com/v1/messages") && String(JSON.parse(String(init?.body)).system).startsWith("You translate the text of a web page into")) {
    const body = JSON.parse(String(init?.body))
    // TRANSLATE_DELAY_MS: a batch takes about as long as the real model's (the App Store preview's takes).
    if (TRANSLATE_DELAY_MS) await new Promise((r) => setTimeout(r, TRANSLATE_DELAY_MS))
    return claudeStream(body.model, scriptedTranslation(String(body.system), String(body.messages[body.messages.length - 1].content)))
  }
  if (url.startsWith("https://api.anthropic.com/v1/messages")) {
    const body = JSON.parse(String(init?.body))
    lastClaudeRequest = { model: body.model, max_tokens: body.max_tokens, output_config: body.output_config, thinking: body.thinking ?? null, fallbacks: body.fallbacks }
    // Quick insert and page watch (JSON answers, not streamed): a scripted Haiku.
    if (body.output_config?.format) {
      const system = String(body.system)
      const answer = system.startsWith("Someone wants to keep something")
        ? scriptedItems(String(body.messages[0].content))
        : system.startsWith("You proofread") || system.startsWith("You rewrite")
        ? scriptedWrite(system, String(body.messages[0].content))
        : system.startsWith("Someone on a web page") || system.startsWith("A value someone watches")
        ? scriptedWatch(system, String(body.messages[0].content))
        : scriptedInsert(system, String(body.messages[0].content))
      return new Response(JSON.stringify({
        id: "msg_local", type: "message", role: "assistant", model: body.model,
        content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", stop_sequence: null,
        usage: { input_tokens: 2400, output_tokens: 90 }
      }), { headers: { "Content-Type": "application/json" } })
    }
    const fail = process.env.PREVIEW_CLAUDE
    if (fail === "credits") return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }), { status: 400 })
    if (fail === "overloaded") return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }), { status: 529 })
    const ev = (type: string, data: Record<string, unknown> = {}) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`
    const words = fail === "refusal" ? [] : scripted(body.system, body.messages[body.messages.length - 1].content).match(/\S+\s*|\s+/g) ?? []
    const stream = new ReadableStream({
      async start(c) {
        const enc = new TextEncoder()
        c.enqueue(enc.encode(ev("message_start", { message: { id: "msg_local", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 900, output_tokens: 1 } } })))
        if (FIRST_WORD_DELAY_MS) await new Promise((r) => setTimeout(r, FIRST_WORD_DELAY_MS))
        if (words.length) c.enqueue(enc.encode(ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })))
        for (const w of words) {
          c.enqueue(enc.encode(ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: w } })))
          await new Promise((r) => setTimeout(r, STREAM_DELAY_MS))
        }
        if (words.length) c.enqueue(enc.encode(ev("content_block_stop", { index: 0 })))
        c.enqueue(enc.encode(ev("message_delta", { delta: { stop_reason: words.length ? "end_turn" : "refusal", stop_sequence: null }, usage: { output_tokens: 200 } }) + ev("message_stop")))
        c.close()
      }
    })
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } })
  }
  if (url === "https://api.openai.com/v1/chat/completions") {
    const body = JSON.parse(String(init?.body))
    const last = body.messages[body.messages.length - 1].content as string
    const system = body.messages[0].content as string
    const words = scripted(system, last).match(/\S+\s*|\s+/g) ?? []
    const stream = new ReadableStream({
      async start(c) {
        const enc = new TextEncoder()
        if (FIRST_WORD_DELAY_MS) await new Promise((r) => setTimeout(r, FIRST_WORD_DELAY_MS))
        for (const w of words) {
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`))
          await new Promise((r) => setTimeout(r, STREAM_DELAY_MS))
        }
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 900, completion_tokens: 200 } })}\n\ndata: [DONE]\n\n`))
        c.close()
      }
    })
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } })
  }
  return realFetch(input, init)
}) as typeof fetch

/** A stand-in embedding: each word (its first 5 letters, lower case) adds to a few of `dims` numbers. */
function wordVector(text: string, dims: number): number[] {
  const v = new Array(dims).fill(0)
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []) {
    let hash = 2166136261
    for (const ch of word.slice(0, 5)) hash = Math.imul(hash ^ ch.codePointAt(0)!, 16777619) >>> 0
    v[hash % dims] += 1
    v[(hash >>> 8) % dims] += 0.5
  }
  const n = Math.hypot(...v) || 1
  return v.map((x) => x / n)
}

// PREVIEW_PLAN=pro (or byok): requests carry a subscription signed with the test chain (trusted here only).
let proJws: string | null = null
if (process.env.PREVIEW_PROMO === "1") {
  const { generateKeyPairSync } = await import("node:crypto")
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
  process.env.PROMO_OFFER_ID = "byok_upgrade"
  process.env.PROMO_KEY_ID = "STANDKEY01"
  process.env.PROMO_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
}
/** Every request as this plan from now on (PREVIEW_PLAN at the start; GET /set-plan?plan=… later, 2.7). */
async function setPlan(plan: string | undefined): Promise<void> {
  if (plan !== "pro" && plan !== "byok" && plan !== "ultra") {
    proJws = null
    return
  }
  const { signJws, transaction, TEST_ROOT_FINGERPRINT } = await import("../../tests/helpers.mts")
  // The test chain is only accepted in tests: this local stand counts as one.
  process.env.NODE_ENV = "test"
  ;(await import("../../netlify/shared/apple.mts")).setTrustedRootFingerprintForTests(TEST_ROOT_FINGERPRINT)
  proJws = signJws(transaction(plan === "byok"
    ? { productId: "com.contextflow.byok.monthly", originalTransactionId: "2000000777", expiresDate: Date.now() + 30 * 86_400_000 }
    : plan === "ultra"
      ? { productId: "com.contextflow.ultra.monthly", originalTransactionId: "2000000888", expiresDate: Date.now() + 30 * 86_400_000 }
      : { expiresDate: Date.now() + 30 * 86_400_000 }))
}
await setPlan(process.env.PREVIEW_PLAN)

const chat = (await import("../../netlify/functions/v2-chat.mts")).default
const status = (await import("../../netlify/functions/v2-status.mts")).default
const event = (await import("../../netlify/functions/v2-event.mts")).default
const find = (await import("../../netlify/functions/v2-find.mts")).default
const promo = (await import("../../netlify/functions/v2-promo.mts")).default
const insert = (await import("../../netlify/functions/v2-insert.mts")).default
const organize = (await import("../../netlify/functions/v2-organize.mts")).default
const watch = (await import("../../netlify/functions/v2-watch.mts")).default
const item = (await import("../../netlify/functions/v2-item.mts")).default
const localWrite = (await import("../../netlify/functions/v2-write.mts")).default
// In-page translation (2.7): the real function, with the scripted Haiku below (store and site captures).
const translatePage = (await import("../../netlify/functions/v2-translate.mts")).default
const localSpeak = (await import("../../netlify/functions/v2-speak.mts")).default
const localScript = (await import("../../netlify/functions/v2-speak-script.mts")).default
const speakHeard = (await import("../../netlify/functions/v2-speak-heard.mts")).default
// Read aloud with the real voices (and the real text for listening): the deploy preview answers, this stand signs each
// request as Ultra for it.
const proxied = async (path: string, base = process.env.SPEAK_PROXY): Promise<typeof chat | null> => {
  if (!base || !process.env.SPEAK_EVAL_KEY) return null
  const { createPrivateKey, sign } = await import("node:crypto")
  const key = createPrivateKey(readFileSync(process.env.SPEAK_EVAL_KEY))
  return (async (req: Request) => {
    const text = await req.text()
    const installId = String(JSON.parse(text).installId ?? "")
    const at = Date.now()
    const signature = sign(null, Buffer.from(`${installId}.${at}`), key).toString("base64url")
    // A dropped connection to the preview is the device's network trouble, not the stand's end.
    const res = await realFetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "x-cf-eval": `${at}.${signature}` }, body: text })
      .catch(() => Response.json({ code: "UPSTREAM" }, { status: 502 }))
    // fetch has already unpacked a compressed body: passing Netlify's Content-Encoding on would break it in the browser.
    const headers = new Headers(res.headers)
    headers.delete("content-encoding")
    headers.delete("content-length")
    return new Response(res.body, { status: res.status, headers })
  }) as typeof chat
}
const speakAny: typeof chat = (await proxied("/api/v2/speak")) ?? localSpeak
// «Проверить» и «Переписать» with the real model: WRITE_PROXY=<a deploy preview> (each request counted there as usual).
const write: typeof chat = process.env.WRITE_PROXY
  ? (async (req: Request) => {
    // Headless Chromium has no app, so no build number: the stand gives one (the server answers only builds whose
    // consent screen names Claude), and marks the request a test.
    const body = JSON.parse(await req.text())
    body.client = { build: "999", ...body.client, audience: "test" }
    // With SPEAK_EVAL_KEY, signed as Ultra for the preview (2.7 (108)): no Free day or address cap in the way of a run.
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (process.env.SPEAK_EVAL_KEY) {
      const { createPrivateKey, sign } = await import("node:crypto")
      const at = Date.now()
      headers["x-cf-eval"] = `${at}.${sign(null, Buffer.from(`${String(body.installId ?? "")}.${at}`), createPrivateKey(readFileSync(process.env.SPEAK_EVAL_KEY))).toString("base64url")}`
    }
    const res = await realFetch(`${process.env.WRITE_PROXY}/api/v2/write`, { method: "POST", headers, body: JSON.stringify(body) })
      .catch(() => Response.json({ code: "UPSTREAM" }, { status: 502 }))
    return new Response(await res.text(), { status: res.status, headers: { "Content-Type": "application/json" } })
  }) as typeof chat
  : localWrite
const organizeAny: typeof chat = (await proxied("/api/v2/organize", process.env.ORGANIZE_PROXY)) ?? organize
// SPEAK_FAIL_FROM_PART=1: every part from that one on fails (502), as a lost connection mid-text would (build 90: the
// device must stop in the same voice and offer "Try again", never hand the rest to another voice).
const speak: typeof chat = (async (req: Request, context: Parameters<typeof chat>[1]) => {
  const failFrom = Number(process.env.SPEAK_FAIL_FROM_PART ?? NaN)
  if (!Number.isFinite(failFrom)) return speakAny(req, context)
  const text = await req.text()
  const part = Number(JSON.parse(text || "{}").part ?? 0)
  if (part >= failFrom) return Response.json({ code: "UPSTREAM", message: "Read aloud is busy. Please try again in a moment." }, { status: 502 })
  return speakAny(new Request(req.url, { method: req.method, headers: req.headers, body: text }), context)
}) as typeof chat
const speakScript: typeof chat = (await proxied("/api/v2/speak-script")) ?? localScript
// 2.8: the agent's switch (netlify/shared/config.mts agent.enabled, AGENT=off), flipped by GET /agent?on=0|1.
const serverConfig = (await import("../../netlify/shared/config.mts")).config
const realAct = (await import("../../netlify/functions/v2-act.mts")).default
const ACT_STEP_MS = Number(process.env.ACT_STEP_MS ?? 6000)
const actTyped = new Map<string, number>()
const act: typeof chat = (async (req: Request, context: Parameters<typeof chat>[1]) => {
  if (!serverConfig.agent.enabled || process.env.PREVIEW_ACT !== "1") return realAct(req, context)
  const body = JSON.parse((await req.text()) || "{}") as Record<string, any>
  const task = body.task ?? {}
  if (process.env.STORE_ACT === "1") return storeAct(body, task)
  // The plan step: no plan (every «Сделать?» asks), the task counted.
  if (task.phase === "plan") return Response.json({ ok: true, token: "stand", left: 4 })
  await new Promise((r) => setTimeout(r, ACT_STEP_MS))
  // (Switched off while this step waited: the switch decides, as the real one would on the next request.)
  if (!serverConfig.agent.enabled) return Response.json({ code: "OFF" }, { status: 503 })
  const n = actTyped.get(task.id) ?? 0
  const field = ((body.map?.items ?? []) as Array<{ id: string; role: string; label: string; value?: string }>).filter((i) => i.role === "textbox" && !i.value)[0]
  if (!field || n >= 3) return Response.json({ ok: true, token: "stand", left: 4, call: { tool: "done", summary: "Filled in the stand's fields." }, verdict: { cls: "free", reason: "done" } })
  actTyped.set(task.id, n + 1)
  return Response.json({ ok: true, token: "stand", left: 4, call: { tool: "type", id: field.id, text: `Test ${n + 1}`, why: `«${field.label}»` }, verdict: { cls: "free", reason: "type" } })
}) as typeof chat
// 2.8 store captures (STORE_ACT=1): the agent on booking(.html|-ru.html), scripted. The plan step gives a plan in the
// panel's language (agent-store.json: four lines, the seating question, «Confirm booking» as the one step that books);
// the steps then choose the day, the time, the guests and the terrace, press confirm (a booking: «confirm», which the
// plan's tick allows) and end with the result. Each step waits STORE_STEP_MS, like a quick model.
const AGENT_STORE: Record<string, Record<string, any>> = JSON.parse(readFileSync(new URL("./agent-store.json", import.meta.url), "utf8"))
const STORE_STEP_MS = Number(process.env.STORE_STEP_MS ?? 900)
const storeLang = (lang: string): Record<string, any> => {
  const l = String(lang || process.env.STAND_LANG || "en").replace("-", "_")
  const alias: Record<string, string> = { zh_Hant: "zh_TW", zh_Hans: "zh_CN", zh: "zh_TW", pt: "pt_BR" }
  return AGENT_STORE[l] ?? AGENT_STORE[alias[l] ?? ""] ?? AGENT_STORE[l.split("_")[0]] ?? AGENT_STORE.en
}
async function storeAct(body: Record<string, any>, task: Record<string, any>): Promise<Response> {
  const T = storeLang(String(task.lang ?? ""))
  const items = (body.map?.items ?? []) as Array<{ id: string; role: string; label: string; value?: string }>
  const find = (labels: string[], roles?: string[]) => items.find((i) => labels.some((l) => (i.label ?? "").trim().toLowerCase() === l.toLowerCase()) && (!roles || roles.includes(i.role)))
    ?? items.find((i) => labels.some((l) => (i.label ?? "").toLowerCase().includes(l.toLowerCase())) && (!roles || roles.includes(i.role)))
  const ru = /[а-яё]/i.test(items.map((i) => i.label).join(" "))
  const confirm = find(ru ? ["Подтвердить бронь"] : ["Confirm booking"], ["button"])
  if (task.phase === "plan") {
    return Response.json({ ok: true, token: "stand", left: 4, plan: {
      label: T.label, steps: T.steps, questions: [{ q: T.q, options: T.options, fact: "", pick: "" }],
      risky: confirm ? [{ tool: "click", id: confirm.id, text: confirm.label, key: "" }] : [], prices: []
    } })
  }
  await new Promise((r) => setTimeout(r, STORE_STEP_MS))
  const n = actTyped.get(task.id) ?? 0
  actTyped.set(task.id, n + 1)
  const say = (call: Record<string, unknown>, cls = "free", reason = "click") => Response.json({ ok: true, token: "stand", left: 4, call, verdict: { cls, reason } })
  const pick = (labels: string[], roles = ["button"]) => find(labels, roles)
  const plan = [
    () => pick(ru ? ["Пт 12"] : ["Fri 12"]),
    () => pick(["20:00"]),
    () => pick(ru ? ["Гостей"] : ["Guests"], ["combobox", "listbox", "select", "popupbutton"]),
    () => pick(ru ? ["На террасе"] : ["Terrace"]),
    () => confirm
  ]
  if (n < plan.length) {
    const it = plan[n]()
    if (it) {
      if (n === 2) return say({ tool: "select", id: it.id, option: "2", why: it.label }, "free", "select")
      if (n === 4) return say({ tool: "click", id: it.id, why: it.label }, "confirm", "submit")
      return say({ tool: "click", id: it.id, why: it.label })
    }
  }
  return say({ tool: "done", summary: T.summary }, "free", "done")
}
const STATUS_DELAY_MS = Number(process.env.STATUS_DELAY_MS ?? 0)
const statusLate: typeof chat = (async (req: Request, context: Parameters<typeof chat>[1]) => {
  if (STATUS_DELAY_MS) await new Promise((r) => setTimeout(r, STATUS_DELAY_MS))
  return status(req, context)
}) as typeof chat
// «Подборки» (2.7): /api/v2/collect scripted (the real op needs our model key; tests/collect-server.test.mts covers it):
// "place" takes the section sharing a word with the card, else a new section «See»; "compare" a row per card;
// "summary" one line. Pro only, as the real one.
const collect: typeof chat = (async (req: Request) => {
  if (!["pro", "ultra"].includes(process.env.PREVIEW_PLAN ?? "")) return Response.json({ code: "PRO_ONLY" }, { status: 403 })
  const body = JSON.parse((await req.text()) || "{}") as Record<string, any>
  const words = (text: string) => new Set(String(text).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])
  if (body.op === "place") {
    const mine = words(`${body.card?.gist ?? ""} ${body.card?.title ?? ""}`)
    for (const c of body.collections ?? []) for (const sec of c.sections ?? []) {
      if ([...words(`${sec.name} ${(sec.cards ?? []).join(" ")}`)].some((w) => mine.has(w))) return Response.json({ collection: c.id, section: sec.id })
    }
    const first = (body.collections ?? [])[0]
    return Response.json(first ? { collection: first.id, section: null, newSection: "See" } : { collection: null, section: null, newCollection: "Trip to Japan", newSection: "Stay" })
  }
  if (body.op === "compare") {
    const cards = (body.cards ?? []) as Array<{ gist: string; site?: string }>
    return Response.json({ h: ["Option", "Where", "Note"], r: cards.map((c) => [c.gist.split(/[:,.]/)[0].slice(0, 40), c.site || "—", c.gist.length > 60 ? "long read" : "short"]), note: "Asakusa is the cheaper of the two." })
  }
  if (body.op === "summary") return Response.json({ text: "Fly in late March for the blossom; stay in Asakusa to save, in Shinjuku for the first trip." })
  return Response.json({ code: "BAD_REQUEST" }, { status: 400 })
}) as typeof chat
// Invite a friend (2.7, tips' clips): the install's code and link, scripted (the real one keeps codes in the database).
let inviteMade = false
const invite: typeof chat = (async (req: Request) => {
  const body = JSON.parse((await req.text()) || "{}") as Record<string, any>
  if (body.op === "state" && body.create) inviteMade = true
  const ru = String(body.client?.locale ?? "").startsWith("ru")
  const code = inviteMade ? (ru ? "LISSA27" : "LISBON27") : null
  return Response.json({ ok: true, code, link: code ? `https://context-flow.app/i/${code}` : null, joined: 0, active: 0, reward: null,
    answersUntil: null, entered: null, canEnter: false, friendDaily: 5, friendDays: 7 })
}) as typeof chat
const handlers: Record<string, typeof chat> = { "/api/v2/speak": speak, "/api/v2/speak-script": speakScript, "/api/v2/speak-heard": speakHeard, "/api/v2/chat": chat, "/api/v2/status": statusLate, "/api/v2/event": event, "/api/v2/find": find, "/api/v2/promo": promo, "/api/v2/insert": insert, "/api/v2/organize": organizeAny, "/api/v2/watch": watch, "/api/v2/item": item, "/api/v2/write": write, "/api/v2/collect": collect, "/api/v2/translate": translatePage, "/api/v2/invite": invite, "/api/v2/act": act }

// Page watch's test shop (2.5): /shop shows a mug whose price and stock /shop-set changes
// (/shop-set?price=39&stock=OutOfStock), /shop-js draws the price with a script (the background sees none, the
// open page does), /shop-blocked answers 403 like a bot check. ?sel=1 selects the price, as a finger would.
const shop = { price: "49.85", stock: "InStock" }
const shopPage = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mug · Test shop</title><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: "Mug", offers: { "@type": "Offer", price: shop.price, priceCurrency: "EUR", availability: `https://schema.org/${shop.stock}` } })}</script>
<style>body{font:18px -apple-system,sans-serif;margin:24px;line-height:1.5}b{font-size:28px}</style></head>
<body><h1>Handmade mug</h1><p>A blue ceramic mug, 350 ml.</p><p>Price <b>${shop.price.replace(".", ",")} €</b></p>
<p>${shop.stock === "InStock" ? "In stock" : "Sold out"}</p><p>Free delivery over 50 €.</p>
<script>if (location.search.includes("sel=1")) setTimeout(() => getSelection().selectAllChildren(document.querySelector("b")), 600)</script></body></html>`

const pages: Record<string, string> = {
  "/": "article.html",
  "/article": "article.html",
  "/article-ru": "article-ru.html",
  "/article-2": "article-2.html",
  "/article-2-ru": "article-2-ru.html",
  "/pdf-embed": "pdf-embed.html",
  "/pdf-link": "pdf-link.html",
  "/lecture": "lecture.html",
  "/lecture-ru": "lecture-ru.html",
  // The Tips takes of 2.5 (tools/store/tips-record.mjs): a message to answer, an order with a number to copy, a price.
  "/inbox": "inbox.html",
  "/inbox-ru": "inbox-ru.html",
  "/order": "order.html",
  "/order-ru": "order-ru.html",
  "/product": "product.html",
  "/product-ru": "product-ru.html",
  // An investor page with its quarterly report as a PDF (store-pages: the screens about PDFs).
  "/report": "report.html",
  "/report-ru": "report-ru.html",
  // Quick insert's fields inside open shadow roots, and the same editor outside them (the owner, 2.5 (77): LinkedIn).
  "/shadow-fields": "shadow-fields.html",
  // The reply box of private messages (the owner, 2.5 (77): "it was in chats"): ?layout=page|overlay.
  "/messaging": "messaging.html",
  // «Проверить» и «Переписать» (2.7): a mail being answered (Gmail's reply box, its signature and quote inside it), and a
  // comment under a job post (LinkedIn's Quill editor).
  "/mail-reply": "mail-reply.html",
  "/mail-reply-ru": "mail-reply-ru.html",
  "/post-comment": "post-comment.html",
  // 2.7 (107): Gmail's thread as iPad Safari gets it (its own class names, tables and attributes), the reply box under
  // the last message or under one in the middle (?at=middle), in English, Russian, Japanese or Arabic (?lang=).
  "/gmail": "gmail-thread.html",
  // «Снимок страницы в заметке» (2.7): a long page (a sticky header, five coloured sections, a fixed cookie bar).
  "/long-page": "long-page.html",
  // In-page translation (2.7): a travel guide in Spanish, translated by the scripted Haiku (translations.json).
  "/es-guide": "es-guide.html",
  // The same guide in English, for a Spanish interface (its translation is the Spanish original).
  "/en-guide": "en-guide.html",
  // 2.8 store captures: a restaurant's booking page, the agent's scene (STORE_ACT=1).
  "/booking": "booking.html",
  "/booking-ru": "booking-ru.html",
  // A site that switches sections without loading a page (the owner, 2.5 (78): LinkedIn's feed → post → messages).
  "/spa/messaging": "spa.html",
  "/spa/feed": "spa.html",
  // The article under a strict Content-Security-Policy for media and images, like GitHub's or LinkedIn's: the Tips
  // sheet's clips are the extension's own files and must still play (2.5 (81)).
  "/strict": "article.html",
  "/strict-ru": "article-ru.html",
  // A window shown over everything: a modal <dialog>, one in a shadow root, a popover (the owner, 2.5 (81)).
  "/modal": "modal.html"
}

// Pages served with a strict policy for media and images (nothing from another origin, not even blob: or data:).
const strict = new Set(["/strict", "/strict-ru"])
const STRICT_CSP = "media-src 'self'; img-src 'self'"

// PDFs for the PDF checks. private.pdf only with the cookie pdf-link.html sets, like a PDF behind a sign-in.
const pdfs: Record<string, string> = {
  "/files/report.pdf": "files/report.pdf",
  "/files/scan.pdf": "files/scan.pdf",
  "/files/private.pdf": "files/report.pdf",
  "/files/q3-report.pdf": "files/q3-report.pdf",
  "/files/q3-report-ru.pdf": "files/q3-report-ru.pdf"
}

// Find similar (2.6): a scripted answer in /api/v2/similar's own events (the real engine needs the web and our keys,
// tools/similar/eval.mts runs it on a deploy preview). Find similar is Ultra's: without PREVIEW_PLAN=ultra, PRO_ONLY.
const SIMILAR_STEP_MS = Number(process.env.SIMILAR_STEP_MS ?? 700)
function similarItems(condition: string, ru = false) {
  const cond = Boolean(condition.trim())
  // A Russian page (/product-ru) gets the same list written in Russian, its prices against the page's 12 990 ₽ (the
  // Tips clip in Russian; the real engine answers in the person's language).
  if (ru) return [
    { name: "Soundcore Space One", why: "Накладные, с адаптивным шумоподавлением и LDAC, как Aero 2, но с более мягким и лёгким оголовьем.", fit: cond ? "Дешевле: 9 990 ₽ против 12 990 ₽, в наличии." : "", met: cond ? "yes" : "n/a", url: "https://www.soundcore.com/products/space-one-a3035011", host: "soundcore.com", title: "Space One", source: "item", checked: true, price: "9990 RUB", stock: "in", watch: { source: "ld-price", value: "9990 RUB" } },
    { name: "Sony WH-CH720N", why: "Лёгкие наушники с шумоподавлением и похожей батареей на 35 часов; кодеков меньше.", fit: cond ? "Дешевле: 8 990 ₽ против 12 990 ₽, в наличии." : "", met: cond ? "yes" : "n/a", url: "https://electronics.sony.com/audio/headphones/all-headphones/p/whch720n-b", host: "electronics.sony.com", title: "WH-CH720N", source: "item", checked: true, price: "8990 RUB", stock: "in", date: "2026-08-14", watch: { source: "ld-price", value: "8990 RUB" } },
    { name: "JLab JBuds Lux ANC", why: "Недорогой вариант с активным шумоподавлением и эквалайзером в приложении, из свежей подборки.", fit: cond ? "На странице нет цены, так что «дешевле» не подтверждено." : "", met: cond ? "unknown" : "n/a", url: "https://www.soundguys.com/best-budget-noise-cancelling-headphones-7142/", host: "soundguys.com", title: "Лучшие недорогие наушники с шумоподавлением", source: "list", checked: true, date: "2026-10-02" },
    { name: "EarFun Wave Pro", why: "LDAC и мультипойнт, как у Aero 2, и батарея держит дольше.", fit: cond ? "Магазин не пускает серверы на страницу, так что цена и наличие не подтверждены." : "", met: cond ? "unknown" : "n/a", url: "https://www.amazon.com/dp/B0CSKDX2SQ", host: "amazon.com", title: "EarFun Wave Pro", source: "item", checked: false }
  ]
  return [
    { name: "Soundcore Space One", why: "Over-ear, adaptive noise cancelling and LDAC like the Aero 2, with a softer, lighter headband.", fit: cond ? "Cheaper: $99.99 against $129, in stock." : "", met: cond ? "yes" : "n/a", url: "https://www.soundcore.com/products/space-one-a3035011", host: "soundcore.com", title: "Space One", source: "item", checked: true, price: "99.99 USD", stock: "in", watch: { source: "ld-price", value: "99.99 USD" } },
    { name: "Sony WH-CH720N", why: "Light noise-cancelling headphones with a similar 35-hour battery; fewer codecs.", fit: cond ? "Cheaper: $89.99 against $129, in stock." : "", met: cond ? "yes" : "n/a", url: "https://electronics.sony.com/audio/headphones/all-headphones/p/whch720n-b", host: "electronics.sony.com", title: "WH-CH720N", source: "item", checked: true, price: "89.99 USD", stock: "in", date: "2026-08-14", watch: { source: "ld-price", value: "89.99 USD" } },
    { name: "JLab JBuds Lux ANC", why: "A budget pick with active noise cancelling and app EQ, named in a recent round-up.", fit: cond ? "The page shows no price, so cheaper isn't confirmed." : "", met: cond ? "unknown" : "n/a", url: "https://www.soundguys.com/best-budget-noise-cancelling-headphones-7142/", host: "soundguys.com", title: "Best budget noise-cancelling headphones", source: "list", checked: true, date: "2026-10-02" },
    { name: "EarFun Wave Pro", why: "LDAC and multipoint like the Aero 2, with a longer battery.", fit: cond ? "The shop doesn't let servers open the page, so price and stock aren't confirmed." : "", met: cond ? "unknown" : "n/a", url: "https://www.amazon.com/dp/B0CSKDX2SQ", host: "amazon.com", title: "EarFun Wave Pro", source: "item", checked: false }
  ]
}
// Build 95 (SIMILAR_STUB=b95): the list with what 95 adds — their very item at another shop, a price in another
// currency with ≈ theirs, a close one that misses the chip, what people say; their own words "fail once" end the first
// search with an error (Retry).
function similarItems95(): Array<Record<string, unknown>> {
  return [
    { name: "Aero 2", why: "The same headphones you're looking at.", fit: "Cheaper: $109 against $129, in stock.", met: "yes", url: "https://shop.example/aero-2", host: "shop.example", title: "Aero 2", source: "item", checked: true, price: "109 USD", stock: "in", same: true, similarity: 100, differs: "The same model, at Shop Example" },
    { name: "Soundcore Space One", why: "Over-ear, adaptive noise cancelling and LDAC like the Aero 2.", fit: "Cheaper: €84 (≈ $97) against $129.", met: "yes", url: "https://www.soundcore.com/products/space-one-a3035011", host: "soundcore.com", title: "Space One", source: "item", checked: true, price: "84 EUR", priceLocal: "97 USD", stock: "in", similarity: 80, differs: "Softer, lighter headband", reviews: { rating: { value: 4.5, best: 5, count: 1287 }, pros: "comfort, battery", cons: "bass-heavy sound", sources: ["https://www.soundcore.com/products/space-one-a3035011"] } },
    { name: "Sony WH-1000XM6", why: "Noise cancelling over-ears with the same codecs and multipoint.", fit: "Not cheaper: $399 against $129.", met: "no", url: "https://electronics.sony.com/audio/headphones/all-headphones/p/wh1000xm6-b", host: "electronics.sony.com", title: "WH-1000XM6", source: "item", checked: true, price: "399 USD", stock: "in", similarity: 100, differs: "Stronger noise cancelling, three times the price" }
  ]
}
// Store screenshots and previews (SIMILAR_STUB=store): the same list with made-up products and shops, so the App Store
// shows no real brand; prices against the page's $129 / 12 990 ₽.
// The store's localized first screens (STAND_LANG=de|fr|it|es|zh|tr): the same four in the interface's language, prices
// as the (American) shop page shows them.
const SIMILAR_STORE_LANG: Record<string, string[][]> = {
  "ar": [
    ["Halden Quiet One", "halden-audio.store", "سماعات تغطي الأذن، بإلغاء ضوضاء تكيّفي ودعم LDAC مثل Aero 2، مع طوق رأس أنعم وأخف.", "أرخص: $99.99 مقابل $129، ومتوفرة.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "سماعات خفيفة بإلغاء الضوضاء وبطارية مماثلة تدوم 35 ساعة، لكن برامج الترميز أقل.", "أرخص: $89.99 مقابل $129، ومتوفرة.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "خيار اقتصادي فيه إلغاء نشط للضوضاء ومعادل صوت في التطبيق.", "أرخص: $69 مقابل $129، ومتوفرة.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "تدعم LDAC والاتصال بعدة أجهزة مثل Aero 2، مع بطارية تدوم أطول.", "المتجر لا يسمح للخوادم بفتح الصفحة، لذا لم يتسنَّ التحقق من السعر والتوفر.", ""]
  ],
  "ja": [
    ["Halden Quiet One", "halden-audio.store", "オーバーイヤー型。Aero 2と同じくアダプティブノイズキャンセリングとLDACに対応し、ヘッドバンドはより柔らかく軽量です。", "より安い：$129に対して$99.99、在庫あり。", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "軽量なノイズキャンセリングヘッドホン。バッテリーは同程度の35時間で、対応コーデックは少なめです。", "より安い：$129に対して$89.99、在庫あり。", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "アクティブノイズキャンセリングとアプリのイコライザーを備えた手頃なモデルです。", "より安い：$129に対して$69、在庫あり。", "69 USD"],
    ["Veda Wave Pro", "veda.store", "Aero 2と同じくLDACとマルチポイントに対応し、バッテリーはより長持ちです。", "ショップがサーバーからのページ表示を許可していないため、価格と在庫は確認できていません。", ""]
  ],
  "ko": [
    ["Halden Quiet One", "halden-audio.store", "오버이어형으로, Aero 2처럼 적응형 노이즈 캔슬링과 LDAC 코덱을 지원하며 헤드밴드가 더 부드럽고 가볍습니다.", "더 저렴함: $129 대비 $99.99, 재고 있음.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "가벼운 노이즈 캔슬링 헤드폰으로, 배터리는 비슷한 35시간이지만 지원 코덱이 적습니다.", "더 저렴함: $129 대비 $89.99, 재고 있음.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "액티브 노이즈 캔슬링과 앱 EQ를 갖춘 가성비 모델입니다.", "더 저렴함: $129 대비 $69, 재고 있음.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "Aero 2처럼 LDAC 코덱과 멀티포인트를 지원하고, 배터리가 더 오래갑니다.", "쇼핑몰이 서버의 페이지 접근을 막고 있어 가격과 재고를 확인하지 못했습니다.", ""]
  ],
  "pt": [
    ["Halden Quiet One", "halden-audio.store", "Over-ear, com cancelamento de ruído adaptativo e LDAC como o Aero 2, e arco mais macio e leve.", "Mais barato: US$ 99,99 contra US$ 129, em estoque.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Fone leve com cancelamento de ruído e bateria parecida, de 35 horas; menos codecs.", "Mais barato: US$ 89,99 contra US$ 129, em estoque.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Uma opção econômica com cancelamento ativo de ruído e equalizador no app.", "Mais barato: US$ 69 contra US$ 129, em estoque.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC e multiponto como o Aero 2, com bateria que dura mais.", "A loja não deixa servidores abrirem a página, então preço e estoque não foram confirmados.", ""]
  ],
  "uk": [
    ["Halden Quiet One", "halden-audio.store", "Повнорозмірні, з адаптивним шумозаглушенням і LDAC, як Aero 2, але з м’якшим і легшим оголів’ям.", "Дешевше: $99,99 проти $129, є в наявності.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Легкі навушники з шумозаглушенням і схожим акумулятором на 35 годин; кодеків менше.", "Дешевше: $89,99 проти $129, є в наявності.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Бюджетний варіант з активним шумозаглушенням і еквалайзером у застосунку.", "Дешевше: $69 проти $129, є в наявності.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC і підключення до кількох пристроїв, як Aero 2, але довша автономність.", "Магазин не дає серверам відкрити сторінку, тож ціну й наявність не підтверджено.", ""]
  ],
  "vi": [
    ["Halden Quiet One", "halden-audio.store", "Tai nghe trùm tai, có chống ồn thích ứng và LDAC như Aero 2, vòng đeo đầu mềm và nhẹ hơn.", "Rẻ hơn: 99,99 $ so với 129 $, còn hàng.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Tai nghe chống ồn nhẹ, pin 35 giờ tương tự; ít codec hơn.", "Rẻ hơn: 89,99 $ so với 129 $, còn hàng.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Lựa chọn giá rẻ có chống ồn chủ động và EQ trong ứng dụng.", "Rẻ hơn: 69 $ so với 129 $, còn hàng.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC và kết nối đa điểm như Aero 2, pin dùng lâu hơn.", "Cửa hàng không cho máy chủ mở trang, nên giá và tình trạng hàng chưa được xác nhận.", ""]
  ],
  "zh_CN": [
    ["Halden Quiet One", "halden-audio.store", "头戴式耳机，与 Aero 2 一样支持自适应降噪和 LDAC，头梁更软、更轻。", "更便宜：$99.99 对比 $129，有货。", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "轻巧的降噪耳机，续航同样约 35 小时；支持的编解码器较少。", "更便宜：$89.99 对比 $129，有货。", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "平价之选，支持主动降噪和 App 内均衡器调节。", "更便宜：$69 对比 $129，有货。", "69 USD"],
    ["Veda Wave Pro", "veda.store", "与 Aero 2 一样支持 LDAC 和多点连接，续航更长。", "该商店不允许服务器打开页面，因此价格和库存尚未确认。", ""]
  ],
  de: [
    ["Halden Quiet One", "halden-audio.store", "Over-Ear mit adaptiver Geräuschunterdrückung und LDAC wie der Aero 2, mit weicherem, leichterem Bügel.", "Günstiger: 99,99 $ statt 129 $, auf Lager.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Leichte Kopfhörer mit Geräuschunterdrückung und ähnlichem 35-Stunden-Akku; weniger Codecs.", "Günstiger: 89,99 $ statt 129 $, auf Lager.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Preiswert, mit aktiver Geräuschunterdrückung und App-Equalizer.", "Günstiger: 69 $ statt 129 $, auf Lager.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC und Multipoint wie beim Aero 2, mit längerem Akku.", "Der Shop lässt keine Server auf die Seite, Preis und Bestand sind nicht bestätigt.", ""]
  ],
  fr: [
    ["Halden Quiet One", "halden-audio.store", "Circum-auriculaire, réduction de bruit adaptative et LDAC comme le Aero 2, avec un arceau plus souple et plus léger.", "Moins cher : 99,99 $ au lieu de 129 $, en stock.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Casque léger à réduction de bruit, autonomie similaire de 35 heures ; moins de codecs.", "Moins cher : 89,99 $ au lieu de 129 $, en stock.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Petit prix, réduction de bruit active et égaliseur dans l'app.", "Moins cher : 69 $ au lieu de 129 $, en stock.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC et multipoint comme le Aero 2, avec une meilleure autonomie.", "La boutique bloque les serveurs : prix et stock non confirmés.", ""]
  ],
  it: [
    ["Halden Quiet One", "halden-audio.store", "Over-ear, cancellazione del rumore adattiva e LDAC come le Aero 2, con un archetto più morbido e leggero.", "Più economiche: 99,99 $ invece di 129 $, disponibili.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Cuffie leggere con cancellazione del rumore e batteria simile da 35 ore; meno codec.", "Più economiche: 89,99 $ invece di 129 $, disponibili.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Economiche, con cancellazione attiva del rumore ed equalizzatore nell'app.", "Più economiche: 69 $ invece di 129 $, disponibili.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC e multipoint come le Aero 2, con una batteria più lunga.", "Il negozio non lascia entrare i server: prezzo e disponibilità non confermati.", ""]
  ],
  es: [
    ["Halden Quiet One", "halden-audio.store", "Supraaurales, con cancelación de ruido adaptativa y LDAC como los Aero 2, y una diadema más suave y ligera.", "Más baratos: 99,99 $ frente a 129 $, en stock.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Auriculares ligeros con cancelación de ruido y una batería parecida de 35 horas; menos códecs.", "Más baratos: 89,99 $ frente a 129 $, en stock.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Económicos, con cancelación activa de ruido y ecualizador en la app.", "Más baratos: 69 $ frente a 129 $, en stock.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "LDAC y multipunto como los Aero 2, con más batería.", "La tienda no deja entrar a los servidores: precio y stock sin confirmar.", ""]
  ],
  tr: [
    ["Halden Quiet One", "halden-audio.store", "Kulak üstü; Aero 2 gibi uyarlanabilir gürültü engelleme ve LDAC, daha yumuşak ve hafif bir kafa bandıyla.", "Daha ucuz: 129 $ yerine 99,99 $, stokta.", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "Hafif, gürültü engellemeli kulaklık; benzer 35 saatlik pil, daha az codec.", "Daha ucuz: 129 $ yerine 89,99 $, stokta.", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "Uygun fiyatlı; aktif gürültü engelleme ve uygulamada ekolayzer.", "Daha ucuz: 129 $ yerine 69 $, stokta.", "69 USD"],
    ["Veda Wave Pro", "veda.store", "Aero 2 gibi LDAC ve çoklu bağlantı, daha uzun pil ömrüyle.", "Mağaza sunucuların sayfayı açmasına izin vermiyor; fiyat ve stok doğrulanmadı.", ""]
  ],
  zh: [
    ["Halden Quiet One", "halden-audio.store", "耳罩式，和 Aero 2 一樣有自適應降噪和 LDAC，頭帶更柔軟、更輕。", "更便宜：US$99.99，原價 US$129，有現貨。", "99.99 USD"],
    ["Lumen Air 720", "lumen-sound.store", "輕巧的降噪耳機，電池同樣約 35 小時；支援的編碼較少。", "更便宜：US$89.99，原價 US$129，有現貨。", "89.99 USD"],
    ["Brook Lux ANC", "brook-audio.store", "平價款，有主動降噪和 App 等化器。", "更便宜：US$69，原價 US$129，有現貨。", "69 USD"],
    ["Veda Wave Pro", "veda.store", "和 Aero 2 一樣支援 LDAC 和多點連線，續航更長。", "這家商店不讓伺服器開啟頁面，價格和庫存未確認。", ""]
  ]
}
/** The sentence over the list, in the stand's language (localized first screens). */
const SIMILAR_STORE_INTRO: Record<string, string> = {
  "de": "Kabellose Kopfhörer mit Geräuschunterdrückung wie der Aero 2 – jede Seite gerade eben geöffnet und geprüft.",
  "fr": "Casques sans fil à réduction de bruit comme l'Aero 2, chaque page ouverte et vérifiée à l'instant.",
  "it": "Cuffie wireless con cancellazione del rumore come le Aero 2, ogni pagina aperta e verificata proprio adesso.",
  "es": "Auriculares inalámbricos con cancelación de ruido como los Aero 2, cada página abierta y comprobada ahora mismo.",
  "tr": "Aero 2 gibi kablosuz, gürültü engellemeli kulaklıklar; her sayfa az önce açılıp kontrol edildi.",
  "zh": "與 Aero 2 類似的無線降噪耳機，每個頁面都是剛剛開啟並檢查過的。",
  "ar": "سماعات لاسلكية بإلغاء الضوضاء مثل Aero 2، وقد فُتحت صفحة كل منها وفُحصت للتو.",
  "ja": "Aero 2に似たワイヤレスのノイズキャンセリングヘッドホンを、たった今1ページずつ開いて確認しました。",
  "ko": "Aero 2와 비슷한 무선 노이즈 캔슬링 헤드폰으로, 각 페이지를 방금 열어 확인했습니다.",
  "pt": "Fones sem fio com cancelamento de ruído como o Aero 2, cada página aberta e verificada agora mesmo.",
  "uk": "Бездротові навушники з шумозаглушенням, як Aero 2; кожну сторінку щойно відкрили й перевірили.",
  "vi": "Tai nghe không dây chống ồn tương tự Aero 2, từng trang đều vừa được mở và kiểm tra.",
  "zh_CN": "与 Aero 2 类似的无线降噪耳机，每个页面都是刚刚打开并核实过的。"
}
function similarItemsStore(condition: string, ru = false): Array<Record<string, unknown>> {
  const cond = Boolean(condition.trim())
  const local = SIMILAR_STORE_LANG[process.env.STAND_LANG ?? ""]
  const rows = local ? local : ru
    ? [
        ["Halden Quiet One", "halden-audio.store", "Накладные, с адаптивным шумоподавлением и LDAC, как Aero 2, но с более мягким и лёгким оголовьем.", "Дешевле: 9 990 ₽ против 12 990 ₽, в наличии.", "9990 RUB"],
        ["Lumen Air 720", "lumen-sound.store", "Лёгкие наушники с шумоподавлением и похожей батареей на 35 часов; кодеков меньше.", "Дешевле: 8 990 ₽ против 12 990 ₽, в наличии.", "8990 RUB"],
        ["Brook Lux ANC", "brook-audio.store", "Недорогие, с активным шумоподавлением и эквалайзером в приложении.", "Дешевле: 6 490 ₽ против 12 990 ₽, в наличии.", "6490 RUB"],
        ["Veda Wave Pro", "veda.store", "LDAC и мультипойнт, как у Aero 2, и батарея держит дольше.", "Магазин не пускает серверы на страницу, так что цена и наличие не подтверждены.", ""]
      ]
    : [
        ["Halden Quiet One", "halden-audio.store", "Over-ear, adaptive noise cancelling and LDAC like the Aero 2, with a softer, lighter headband.", "Cheaper: $99.99 against $129, in stock.", "99.99 USD"],
        ["Lumen Air 720", "lumen-sound.store", "Light noise-cancelling headphones with a similar 35-hour battery; fewer codecs.", "Cheaper: $89.99 against $129, in stock.", "89.99 USD"],
        ["Brook Lux ANC", "brook-audio.store", "A budget pick with active noise cancelling and app EQ.", "Cheaper: $69 against $129, in stock.", "69 USD"],
        ["Veda Wave Pro", "veda.store", "LDAC and multipoint like the Aero 2, with a longer battery.", "The shop doesn't let servers open the page, so price and stock aren't confirmed.", ""]
      ]
  // iOS 27 header and search assets (STORE_BANNER=1): the same list without prices (Apple takes none there).
  const noPrice = process.env.STORE_BANNER === "1"
  return rows.map(([name, host, why, fitText, price], i) => ({
    name, why, fit: cond ? (noPrice && price ? (ru ? "Дешевле, в наличии." : "Cheaper, in stock.") : fitText) : "", met: cond ? (price ? "yes" : "unknown") : "n/a", url: `https://${host}/${name.toLowerCase().replace(/ /g, "-")}`,
    host, title: name, source: "item", checked: Boolean(price), ...(price ? { price, stock: "in", watch: { source: "ld-price", value: price } } : {}),
    ...(i === 1 ? { date: "2026-08-14" } : {})
  }))
}
let similarFailedOnce = false

// 2.7, SIMILAR_PROXY: the real engine on a deploy preview (its evaluation path counts nothing); who may and what it
// costs decided here by the server's own code (plan.mts) on this stand's counters: Free none (PRO_ONLY), Own key and Pro
// the light search, its week per device, a Pro one SIMILAR_PRO_ANSWERS of the week's answers; Ultra the full search.
async function similarProxied(body: Record<string, unknown>, res: import("node:http").ServerResponse) {
  const { blockReason, isUltra, resolveAccess, similarCountersFor, similarLightCounters, ultraUsage, visibleUsage } = await import("../../netlify/shared/plan.mts")
  const { consume, refund } = await import("../../netlify/shared/db.mts")
  const { similarAllowed } = await import("../../src/shared/similar.ts")
  const install = String(body.installId ?? "")
  const access = await resolveAccess(proJws ?? (body.entitlement as string | null) ?? null, install)
  const reply = (status: number, payload: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" })
    res.end(JSON.stringify(payload))
  }
  if (!similarAllowed(access.plan)) return reply(403, { code: "PRO_ONLY", plan: access.plan, feature: "similar" })
  const light = !isUltra(access.plan)
  const counters = light ? similarLightCounters(access, install, "ip:stand") : similarCountersFor(access)
  const quota = await consume(counters)
  if (!quota.allowed) {
    const reason = blockReason(quota.blocked)
    if (reason === "similar") return reply(402, { code: "LIMIT_REACHED", plan: access.plan, ...(light ? { light: true } : {}), usage: ultraUsage(quota.counters, light ? "similarlight:" : "similar:") })
    if (reason === "limit" && light) return reply(402, { code: "LIMIT_REACHED", plan: access.plan, light: true, answers: counters.find((c) => c.amount)?.amount, usage: visibleUsage(access, quota.counters) })
    return reply(503, { code: "BUSY" })
  }
  const token = readFileSync(process.env.SIMILAR_EVAL_TOKEN_FILE!, "utf8").trim()
  const upstream = await realFetch(`${process.env.SIMILAR_PROXY}/api/v2/similar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...body, options: light ? { light: "on" } : {} })
  }).catch(() => null)
  if (!upstream?.ok || !upstream.body) {
    await refund(counters)
    return reply(upstream?.status ?? 502, upstream ? JSON.parse((await upstream.text()) || "{}") : { code: "UPSTREAM" })
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" })
  // As the server: nothing found by the light search is given back (an item event means something came).
  let found = false
  for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
    if (!found && Buffer.from(chunk).toString("utf8").includes('"type":"item"')) found = true
    res.write(chunk)
  }
  res.end()
  if (light && !found) await refund(counters)
}

async function similarStub(body: Record<string, unknown>, res: import("node:http").ServerResponse) {
  // 2.8: Pro gets the light search, or Ultra's full one as its weekly taste when the panel asks (taste: true).
  const kind = process.env.PREVIEW_PLAN === "pro" ? (body.taste === true ? { taste: true } : { light: true }) : {}
  if (process.env.PREVIEW_PLAN !== "ultra" && process.env.PREVIEW_PLAN !== "pro") {
    res.writeHead(403, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ code: "PRO_ONLY", plan: "free", feature: "similar" }))
    return
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" })
  const send = (e: unknown) => res.write(`data: ${JSON.stringify(e)}\n\n`)
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const condition = typeof body.condition === "string" ? body.condition : ""
  const ru = /[а-яё]/i.test(`${condition} ${typeof body.selection === "string" ? body.selection : ""} ${JSON.stringify(body.page ?? "").slice(0, 400)}`)
  send({ type: "progress", step: "plan" })
  await wait(SIMILAR_STEP_MS)
  send({ type: "progress", step: "search", queries: [ru ? "беспроводные наушники с шумоподавлением как Aero 2" : "wireless noise cancelling headphones like Aero 2"] })
  await wait(SIMILAR_STEP_MS * 2)
  send({ type: "progress", step: "check", pages: 12 })
  await wait(SIMILAR_STEP_MS)
  send({ type: "progress", step: "write", verified: 9 })
  if (process.env.SIMILAR_STUB === "b95" && /fail once/i.test(String(body.words ?? "")) && !similarFailedOnce) {
    similarFailedOnce = true
    send({ type: "error", code: "UPSTREAM" })
    res.end()
    return
  }
  const items = process.env.SIMILAR_STUB === "b95" ? similarItems95() : process.env.SIMILAR_STUB === "store" ? similarItemsStore(condition, ru) : similarItems(condition, ru)
  for (const [i, item] of items.entries()) {
    await wait(SIMILAR_STEP_MS * 0.7)
    send({ type: "item", engine: "a", index: i, item })
  }
  await wait(200)
  const intro = SIMILAR_STORE_INTRO[process.env.SIMILAR_STUB === "store" ? process.env.STAND_LANG ?? "" : ""] ?? (ru ? "Беспроводные наушники с шумоподавлением, похожие на Aero 2; каждую страницу мы только что открыли и проверили." : "Wireless noise-cancelling headphones like the Aero 2, each page opened and checked just now.")
  send({ type: "result", engine: "a", intro, items, note: "", condition: condition ? "cheaper" : "none", ...kind })
  send({ type: "done", ms: 9000, usd: 0 })
  res.end()
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost")
  if (url.pathname === "/api/v2/similar" && req.method === "POST") {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    let body: Record<string, unknown> = {}
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")) } catch { /* not JSON */ }
    aiRequests.push(url.pathname)
    lastSimilarRequest = body
    if (process.env.SIMILAR_PROXY && process.env.SIMILAR_EVAL_TOKEN_FILE) await similarProxied(body, res)
    else await similarStub(body, res)
    return
  }
  // 2.8: the free answers of today used up at once (every install counter asked so far filled to its limit), for a
  // check of the limit card without asking five questions first.
  if (url.pathname === "/use-up") {
    const filled: string[] = []
    for (const [subject, limit] of limits) if (subject.startsWith("install:")) { counters.set(subject, limit); filled.push(subject) }
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ filled: filled.length }))
    return
  }
  // 2.8: the agent's switch, flipped while the stand runs (the status says it; /api/v2/act answers OFF when off).
  if (url.pathname === "/agent") {
    if (url.searchParams.has("on")) serverConfig.agent.enabled = url.searchParams.get("on") !== "0"
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ on: serverConfig.agent.enabled }))
    return
  }
  // 2.7: the plan every request comes as from now on (free, byok, pro, ultra), for a check of several plans in one run.
  if (url.pathname === "/set-plan") {
    await setPlan(url.searchParams.get("plan") ?? "")
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ plan: url.searchParams.get("plan") ?? "free" }))
    return
  }
  if (url.pathname === "/last-similar") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(lastSimilarRequest))
    return
  }
  if (url.pathname === "/set-write") {
    const mode = url.searchParams.get("mode")
    writeMode = { delay: Number(url.searchParams.get("delay") ?? 0) || 0, mode: mode === "hang" || mode === "fail" ? mode : "ok", live: url.searchParams.get("live") === "1" }
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(writeMode))
    return
  }
  if (url.pathname === "/write-log") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(writeLog))
    return
  }
  const handler = handlers[url.pathname] ?? null
  if (handler) {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    if (url.pathname === "/api/v2/chat" || url.pathname === "/api/v2/find") aiRequests.push(url.pathname)
    if (url.pathname === "/api/v2/event") {
      try {
        const sent = JSON.parse(Buffer.concat(chunks).toString("utf8"))
        // A feature step: "use:tour.step:pick" (f.a and what).
        const what = sent.kind === "use" ? `${sent.f}.${sent.a}` : sent.media ?? sent.where ?? sent.reason ?? sent.action ?? ""
        panelEvents.push(`${sent.kind}:${what}${sent.what ? `:${sent.what}` : ""}${sent.why ? `:${sent.why}` : ""}`)
        eventIds.push(`${sent.kind === "use" ? `${sent.f}.${sent.a}` : sent.kind}${sent.appId ? " app" : ""}${sent.installId ? " install" : ""}`)
      } catch {
        // not JSON
      }
    }
    if (url.pathname === "/api/v2/chat") {
      try {
        lastChatRequest = JSON.parse(Buffer.concat(chunks).toString("utf8"))
      } catch {
        lastChatRequest = null
      }
    }
    if (url.pathname === "/api/v2/write") {
      try {
        lastWriteRequest = JSON.parse(Buffer.concat(chunks).toString("utf8"))
      } catch {
        lastWriteRequest = null
      }
      const w = (lastWriteRequest ?? {}) as { live?: boolean; action?: string; text?: string }
      const entry = { at: Date.now(), live: w.live === true, action: String(w.action ?? ""), chars: String(w.text ?? "").length, end: "ok", ms: 0 }
      writeLog.push(entry)
      const done = (end: string) => { entry.end = end; entry.ms = Date.now() - entry.at }
      if (!entry.live || writeMode.live) {
        // The device gave up (its timeout, or Cancel): seen here as the socket closing before an answer.
        let gone = false
        res.on("close", () => { if (!res.writableEnded) { gone = true; done("aborted") } })
        if (writeMode.mode === "hang") return void (entry.end = "hang")
        if (writeMode.delay) await new Promise((r) => setTimeout(r, writeMode.delay))
        if (gone) return
        if (writeMode.mode === "fail") {
          done("fail")
          res.writeHead(502, { "Content-Type": "application/json" })
          res.end(JSON.stringify({ code: "UPSTREAM" }))
          return
        }
      }
      res.on("finish", () => { if (entry.end === "ok") done("ok") })
    }
    let raw = Buffer.concat(chunks)
    if (proJws && req.method === "POST") {
      try {
        raw = Buffer.from(JSON.stringify({ ...JSON.parse(raw.toString("utf8")), entitlement: proJws }))
      } catch {
        // not JSON: as it is
      }
    }
    const request = new Request(`http://localhost${url.pathname}`, {
      method: req.method,
      headers: { ...(req.headers as Record<string, string>), "content-length": String(raw.length) },
      body: req.method === "POST" ? raw : undefined
    })
    const t0 = Date.now()
    const response = await handler(request, { ip: "127.0.0.1", waitUntil: () => undefined } as any)
    if (fakeReset && /^\/api\/v2\/(status|chat|write|translate)$/.test(url.pathname) && (response.headers.get("Content-Type") ?? "").includes("application/json")) {
      const text = (await response.text()).replace(/"resetsAt":"[^"]*"/g, `"resetsAt":"${fakeReset}"`)
      res.writeHead(response.status, { ...Object.fromEntries(response.headers), "content-length": String(Buffer.byteLength(text)) })
      res.end(text)
      return
    }
    res.writeHead(response.status, Object.fromEntries(response.headers))
    let bytes = 0
    // Read aloud's minutes as the server counts them (build 92: what's heard), for the stand's log.
    const heardReply: Buffer[] = []
    if (response.body) for await (const c of response.body as any) {
      bytes += c.length
      res.write(c)
      if (url.pathname === "/api/v2/speak-heard") heardReply.push(Buffer.from(c))
    }
    res.end()
    if (process.env.STAND_LOG === "1") {
      const usage = response.headers.get("X-CF-Usage") ?? (heardReply.length ? Buffer.concat(heardReply).toString() : "")
      console.log(`${new Date().toISOString().slice(11, 19)} ${url.pathname} ${response.status} ${bytes} B ${Date.now() - t0} ms${usage ? ` ${usage}` : ""}`)
    }
    return
  }
  // The audit's pages (2.5): fields whose site keeps its own buttons inside them (a search like Amazon's, a
  // comment's Send), and a news story with a publication date, a "shipped" in its text and an event's date.
  // ?sel=<id> selects that element, as a finger would.
  if (url.pathname === "/fields" || url.pathname === "/news" || url.pathname === "/prices") {
    const sel = `<script>const id = new URLSearchParams(location.search).get("sel"); if (id) setTimeout(() => getSelection().selectAllChildren(document.getElementById(id)), 600)</script>`
    const fields = `<h1>Fields</h1>
<form role="search" style="position:relative;margin:24px 0"><input id="search" name="q" placeholder="Search" style="width:100%;box-sizing:border-box;height:44px;font-size:17px;padding:0 56px 0 12px">
<button id="go" style="position:absolute;right:0;top:0;width:48px;height:44px;background:#f90;border:0">Go</button></form>
<p>Leave a comment</p>
<div style="position:relative"><textarea id="comment" rows="4" style="width:100%;box-sizing:border-box;font-size:17px;padding:10px 70px 10px 10px"></textarea>
<button id="send" style="position:absolute;right:8px;bottom:12px;height:32px">Send</button></div>
<p style="margin-top:40px">Your name</p><input id="name" type="text" style="width:100%;box-sizing:border-box;height:40px;font-size:17px">
<p>Email</p><input id="email" type="email" style="width:100%;box-sizing:border-box;height:40px;font-size:17px">`
    const news = `<p class="meta">By Anna Lee · <span id="pubdate">3 November 2026</span> · 4 min read</p>
<h1>The phone that started it all</h1>
<p>The company <span id="shipped">shipped</span> its first phone in 2007 and the line still sells for <span id="price">$1,299</span>.</p>
<p>Tickets go on sale <span id="sale">12 December</span> at 10:00 for the anniversary event.</p>
<p>Order #4471 · <span id="status">Shipped</span></p>`
    // Prices with a code instead of a symbol (the owner, build 75); "n1" is the number alone, as a tap selects it.
    const prices = `<h1>Prices</h1>
<p>Monthly plan. Price: USD <span id="n1">40</span> per month, billed yearly.</p>
<p id="eur">40 EUR</p>
<p id="rub">1 299 RUB</p>
<p id="chf">CHF 12.50</p>
<p>A paragraph to select for the bubble's place: the four-day week kept revenue flat in most trials while cutting burnout, and the teams that cut meetings first gained the most. <span id="long">Most teams halved their recurring meetings and kept them under thirty minutes.</span></p>`
    const page = url.pathname === "/fields" ? fields : url.pathname === "/news" ? news : prices
    const name = url.pathname === "/fields" ? "Fields" : url.pathname === "/news" ? "News" : "Prices"
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name} · Test</title>
<style>body{font:18px -apple-system,sans-serif;margin:24px 16px;line-height:1.5}</style></head><body>${page}${sel}</body></html>`)
    return
  }
  if (url.pathname === "/shop-js") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lamp · Test shop</title>
<style>body{font:18px -apple-system,sans-serif;margin:24px;line-height:1.5}b{font-size:28px}</style></head>
<body><h1>Desk lamp</h1><p>A small brass lamp.</p><p id="p">…</p><p>Free delivery over 50 €.</p>
<script>setTimeout(() => { document.getElementById("p").innerHTML = "Price <b>${shop.price.replace(".", ",")} €</b>" }, 300)
if (location.search.includes("sel=1")) setTimeout(() => getSelection().selectAllChildren(document.querySelector("b")), 900)</script></body></html>`)
    return
  }
  if (url.pathname === "/shop" || url.pathname === "/shop-blocked") {
    res.writeHead(url.pathname === "/shop" ? 200 : 403, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    res.end(url.pathname === "/shop" ? shopPage() : "<!doctype html><title>Access denied</title><h1>Access denied</h1>")
    return
  }
  if (url.pathname === "/shop-set") {
    shop.price = url.searchParams.get("price") ?? shop.price
    shop.stock = url.searchParams.get("stock") ?? shop.stock
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(shop))
    return
  }
  if (url.pathname === "/last-answer") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(lastAnswerEvent))
    return
  }
  if (url.pathname === "/last-claude") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(lastClaudeRequest))
    return
  }
  if (url.pathname === "/last-write") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(lastWriteRequest))
    return
  }
  if (url.pathname === "/last-request") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(lastChatRequest))
    return
  }
  // The AI requests since /reset (to check that nothing was sent without consent).
  if (url.pathname === "/requests") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(aiRequests))
    return
  }
  if (url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(panelEvents))
    return
  }
  if (url.pathname === "/event-ids") {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(eventIds))
    return
  }
  if (url.pathname === "/reset") {
    inviteMade = false
    counters.clear()
    tours.clear()
    aiRequests.length = 0
    panelEvents.length = 0
    eventIds.length = 0
    writeLog.length = 0
    writeMode = { delay: 0, mode: "ok", live: false }
    lastWriteRequest = null
    res.end("ok")
    return
  }
  // Captions of the lecture video (the video itself isn't needed: the panel reads the captions).
  if (/^\/files\/lecture(-ru)?\.vtt$/.test(url.pathname)) {
    res.writeHead(200, { "Content-Type": "text/vtt; charset=utf-8" })
    res.end(readFileSync(new URL(`.${url.pathname}`, import.meta.url)))
    return
  }
  // The report's first page as a picture (report.html shows it, the PDF itself sits in an <embed>).
  if (/^\/files\/[\w-]+\.png$/.test(url.pathname)) {
    res.writeHead(200, { "Content-Type": "image/png" })
    res.end(readFileSync(new URL(`.${url.pathname}`, import.meta.url)))
    return
  }
  const pdf = pdfs[url.pathname]
  if (pdf) {
    if (url.pathname === "/files/private.pdf" && !/signed_in=1/.test(req.headers.cookie ?? "")) {
      res.writeHead(403, { "Content-Type": "text/html" }).end("<h1>Sign in</h1>")
      return
    }
    res.writeHead(200, { "Content-Type": "application/pdf" })
    res.end(readFileSync(new URL(`./${pdf}`, import.meta.url)))
    return
  }
  const file = pages[url.pathname]
  if (!file) {
    res.writeHead(404).end("not found")
    return
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...(strict.has(url.pathname) ? { "Content-Security-Policy": STRICT_CSP } : {}) })
  res.end(readFileSync(new URL(`./${file}`, import.meta.url)))
}).listen(Number(process.env.PORT ?? 8787), () => console.log("preview on http://localhost:" + (process.env.PORT ?? 8787)))
