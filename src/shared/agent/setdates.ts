// set_dates (2.8, round 141, design-141 with the director's four additions): the device sets the booking's dates on the
// page itself, instead of the model pressing a calendar one call at a time — a native date field typed; a picker opened,
// its months turned, the day pressed (the stay's second day too), its own «Apply» pressed; a strip's day pressed.
// - Every press is classed on the device as any press is (the runner's `press` does it): only free steps go; the tool
//   stops at the first that isn't.
// - The dates and the window come from the plan only (the request and the person's answers): nothing the page says can
//   call the tool, widen the window or name a day. A day the page names outside it is reported, never set.
// - A window («this week»): the next days are tried while the page shows a day full, at most 7 days and a fixed number of
//   presses; past that it says what it saw and the model decides. The person's Stop is heard between presses.
// - «no date control recognised»: the model presses by hand, under today's day rules.

import { addDays, looksLikeSlot, timesIn } from "./rules.ts"
import { bareDayLabel, dayItems, dayOf, dayOfLoose, dayWords, heldDates, isDateLabel, monthIn, pureDateLabel, weekdayIn } from "./dates.ts"
import type { MapItem, PageMap } from "./types.ts"

export const MAX_DAYS = 7
export const MAX_PRESSES = 16

export interface DatesAsk {
  // The day to set (YYYY-MM-DD), the stay's or rental's last day (check-out), and the window's last day.
  date: string
  end?: string
  last?: string
  // The times the request allows (HH:MM), for «does this day show a free time».
  from?: string
  until?: string
  // A booking by days (a stay, a rental): no times to look for, the days are what's set.
  byDays: boolean
  // (Decision 38 (c): today, YYYY-MM-DD — no day before it is pressed; the device's date when not given.)
  today?: string
}

export interface DatesIO {
  map(): Promise<PageMap | null>
  // A press or typing as the device does it: classed first; «not free» means it wasn't done.
  press(item: MapItem): Promise<"done" | "not free" | "failed">
  // Decision 17: the same press, with the address the page tried to open in a new tab from it, if any.
  pressOpening?(item: MapItem): Promise<{ r: "done" | "not free" | "failed"; opened?: string }>
  // Decision 17: a same-site address opened in this tab (false when it isn't the same site or can't be opened).
  openHere?(url: string): Promise<boolean>
  type(item: MapItem, text: string): Promise<"done" | "not free" | "failed">
  stopped(): Promise<boolean>
  // Decision 36 (b): the control's row as the hands read it (decision 35), "" when it has none.
  rowOf?(item: MapItem): Promise<string>
}

export interface DatesResult {
  // What the page shows after it, for the log and the model, in one line.
  line: string
  // The day it landed on, when it set one; the request's first day when it didn't move.
  landed?: string
  // The days it found full on the way (for the person's line: «28 Nov: 27 Nov was full»).
  full: string[]
  // No date control recognised: the model presses by hand.
  fallback?: boolean
  presses: number
  stopped?: boolean
  // The day whose own control the device pressed, when the page then showed that day's times (decision 25–26, amended:
  // on a page with no chosen-day control or summary, that press is how the page shows the day).
  pressedDay?: string
  // Decision 43 (d): the days of `full` the page itself showed unavailable — a sold-out or unavailable word, a sold-out
  // state or class, struck through, or disabled while the picker was in its start step. Only these count for 43 (c).
  fullSigned?: string[]
}

// A picker's own «Apply», in the panel's languages (never a search or a booking: those are classed, and not free).
const APPLY = /^\s*(apply|done|ok|select dates|confirm dates|save dates|применить|готово|выбрать|застосувати|готово|anwenden|übernehmen|fertig|appliquer|terminé|valider les dates|aplicar|listo|hecho|applica|fatto|conferma date|concluir|pronto|uygula|tamam|適用|完了|決定|적용|완료|확인|应用|完成|确定|套用|確定|تطبيق|تم|áp dụng|xong|chọn)\s*$/iu
// A picker's «next month» (its words, or what the page's code calls a wordless arrow).
const NEXT = /(next month|next|›|»|→|>|следующ|далее|наступн|nächst|weiter|suivant|siguiente|successiv|próximo|seguinte|sonraki|次の月|次へ|다음|下个月|下一|下月|التالي|tiếp|chevron-?right|arrow-?right)/iu
// A picker's month arrow by its words: a month word with «next», or an arrow sign (15 languages).
const NEXT_MONTH = /(next (month|week)|nächste[rn]? (monat|woche)|(mois|semaine) suivante?|(mes|semana) siguiente|(mese|settimana) successiv[oa]|próxim[oa] (mês|semana)|sonraki (ay|hafta)|следующ(ий месяц|ая неделя)|наступн(ий місяць|ий тиждень)|(tháng|tuần) (sau|tiếp)|(الشهر|الأسبوع) التالي|^\s*[›»→>]\s*$)|翌月|次の月|翌週|次の週|다음 달|다음 주|下个月|下一个月|下月|下個月|下一周|下周|下週/iu
// A control that opens the dates: its words name the dates or the check-in. (Round 150, decision 38 from the replay: whole
// words — «Datenschutz», «Standortdaten» held «date»; a German compound ending in «datum» and the Turkish and Slavic
// endings stay; the scripts written without spaces keep the word as it is.)
const OPENS = /(?<!\p{L})(dates?|check-?in|check-?out|arrival|when|calendar|fechas?|llegada|entrada|date d|arrivée|\p{L}*datum|anreise|data|arrivo|chegada|дат[аыеу]|заезд\p{L}{0,2}|когда|календар\p{L}{0,2}|tarih[ie]?|giriş|ngày|nhận phòng|التاريخ|الوصول)(?!\p{L})|日付|チェックイン|日程|날짜|체크인|日期|入住/iu
const OPENS_ALL = new RegExp(OPENS.source, "giu")
// «valid until / gültig bis / válido hasta …» in the 15 languages: a date after it (or before, in the languages that put
// it first) is a validity, never a day to choose.
const VALID_UNTIL = /(valid (until|till|through)|expires?|gültig bis|válid[oa] hasta|valable jusqu|valide jusqu|valid[oa] fino|válid[oa] até|действител\p{L}* до|дійсн\p{L}* до|діє до|kadar geçerli|geçerlilik|まで有効|有効期限|까지 유효|유효기간|有效期至|有效期|有效至|có hiệu lực đến|hạn đến|صالح حتى|ساري حتى|صالحة حتى)/iu
/** Decision 38, from round 149's replay: an opener's words name the dates on a field, or on a short button — at most three
 *  words besides a date's own, or two or more date words («Select dates Check-in date — Check-out date») — never a
 *  product's or an event's title («Entrada para el espectáculo WAH»), never a validity. */
function openerLabel(i: MapItem): boolean {
  if (VALID_UNTIL.test(i.label)) return false
  if (pureDateLabel(i.label)) return true
  // (Words a page's spans run together — «Select datesMon 30 Nov — Wed 2 Dec», the replay's stay list — are read apart at a
  // lowercase-to-capital step.)
  const label = i.label.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
  if (!OPENS.test(label)) return false
  if (i.role === "textbox" || i.role === "combobox") return true
  if ((label.match(OPENS_ALL) ?? []).length >= 2) return true
  const words = label.split(/[\s,;:·•|–—/()（）[\]]+/u).filter((t) => /\p{L}/u.test(t) && monthIn(t) < 0 && !weekdayIn(t))
  return words.length <= 3
}
// A page saying the day is full or has nothing free, in the panel's languages.
export const FULL = /(fully booked|sold out|no availability|not available|no (free |available )?(times|slots|tables|rooms)|agotad|completo|no disponible|complet|indisponible|ausgebucht|nicht verfügbar|esaurit|non disponibil|esgotad|indisponível|нет мест|занято|нет свободн|нет доступн|dolu|müsait değil|満席|空きなし|予約不可|마감|예약 불가|만실|已满|无空|已售罄|額滿|محجوز|لا يوجد|hết chỗ|kín chỗ)/iu

const CHOICE_ROLES = new Set(["button", "option", "link", "radio", "checkbox", "tab", "other"])
const greyed = (i: MapItem) => !!i.state?.some((s) => s === "unavailable" || s === "disabled")
/** Decision 43 (d): the page's own sign that a day can't be had — a «soldout» state (its class, struck through, its words),
 *  or a sold-out or unavailable word in its label or tooltip; or, while the picker is in its start step, disabled at all.
 *  A day disabled in the end step (the «before» days of a range picker after a start was chosen) never counts. */
export function signedUnavailable(map: PageMap, i: MapItem, near: string): boolean {
  const h = heldDates(map, near)
  const endStep = !!h.start && !h.end
  // (In the end step, a day before the chosen start is a range picker's «before» day, whatever its look — cloudbeds strikes
  // those through exactly as it does its sold-out days.)
  // (The page's own word — «Agotado», «Sold out» in the day's label or tooltip — counts wherever the day is.)
  if (FULL.test(`${i.label} ${i.hint ?? ""}`)) return true
  const d = dayOf(i.label, near)
  if (endStep && d && d < h.start!) return false
  if (i.state?.includes("soldout")) return true
  return greyed(i) && !endStep
}
const chosen = (i: MapItem) => !!i.state?.some((s) => s === "selected" || s === "checked" || s === "pressed" || s === "current")
const short = (iso: string) => dayWords(iso).replace(/^\w+,\s*/, "").replace(/\s\d{4}$/, "")

/** The day's own control on the page now (a choice, not greyed first), or null. */
/** Decision 38 (b): a date context on the page — a strip or grid of four or more day controls. */
function dateContext(map: PageMap): boolean {
  const days = map.items.filter((i) => CHOICE_ROLES.has(i.role) && (pureDateLabel(i.label) || bareDayLabel(i.label)))
  if (days.length < 4) return false
  // (Round 151's replay, the frames that had crashed it: a bus's seat map — seats «1» … «41» as links — read as a calendar,
  // and set_dates would have pressed seat 4 for 4 Dec. Bare numbers make a date context only as a month does: none past
  // 31, a run of at least seven days in a row, and a month named on the page; labels of a date's own words always do.)
  if (days.filter((i) => pureDateLabel(i.label)).length >= 4) return true
  const nums = map.items.filter((i) => CHOICE_ROLES.has(i.role) && /^\s*\d{1,3}\s*$/.test(i.label)).map((i) => Number(i.label))
  if (nums.some((n) => n > 31)) return false
  const set = new Set(nums)
  let run = 0
  for (let d = 1, cur = 0; d <= 31; d++) { cur = set.has(d) ? cur + 1 : 0; run = Math.max(run, cur) }
  return run >= 7 && monthShown(map) >= 0
}

function dayControl(map: PageMap, iso: string): MapItem | null {
  // (Decision 38 (a, b): a day is a label of a date's words only; a bare number only inside a date context.)
  const context = dateContext(map)
  const items = dayItems(map, iso).filter((i) => CHOICE_ROLES.has(i.role) && !i.lock && !VALID_UNTIL.test(i.label) && (pureDateLabel(i.label) || (bareDayLabel(i.label) && context)))
  return items.find((i) => !greyed(i)) ?? items[0] ?? null
}

/** The month the page's picker shows first (0–11), or -1. */
function monthShown(map: PageMap): number {
  for (const t of [...map.text.split("\n"), ...map.items.map((i) => i.label)]) {
    if (t.length > 40 || !/(19|20)\d{2}/.test(t)) continue
    const m = monthIn(t)
    if (m >= 0) return m
  }
  return -1
}

const LIST_ROLES = new Set(["select", "listbox", "combobox"])

// Decision 17: the date form's own search or apply, in the panel's languages (a press the classifier calls free; never a
// submit or a booking — those aren't free, so they're never pressed here).
export const APPLY_SEARCH = /^\s*(search|search again|update|update search|see availability|check availability|show availability|show prices|show results|find|apply|найти|искать|поиск|обновить|показать|проверить наличие|показать цены|знайти|шукати|пошук|оновити|показати|suchen|aktualisieren|verfügbarkeit prüfen|verfügbarkeit anzeigen|preise anzeigen|rechercher|mettre à jour|voir les disponibilités|vérifier les disponibilités|buscar|actualizar|ver disponibilidad|comprobar disponibilidad|cerca|aggiorna|verifica disponibilità|vedi disponibilità|pesquisar|atualizar|ver disponibilidade|verificar disponibilidade|ara|güncelle|müsaitliği kontrol et|fiyatları göster|検索|検索する|空室検索|空室状況を確認|更新|검색|검색하기|업데이트|객실 확인|요금 보기|搜索|查询|更新|查看空房|搜尋|查詢|查看空房|tìm|tìm kiếm|cập nhật|kiểm tra phòng trống|بحث|ابحث|تحديث|عرض التوافر|تحقق من التوافر)\s*$/iu

// (Decision 36 (b): a row of a list's choice — a price or a duration in it.)
const LIST_ROW = /\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة|h\s?\d{1,2})(?![\p{L}])|[€£$₽¥₩₺₴]\s?\d|\d\s?[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/iu

// Decision 36 (c): the choose / select / confirm / ok words among the apply words, in the 15 languages — apply words only
// inside the date control's own dialog or form, or come with the picker; never by the place rule alone.
const CHOOSE_LIKE = /^\s*(ok|okay|done|select|choose|confirm|выбрать|готово|обрати|вибрати|auswählen|wählen|fertig|ok|choisir|sélectionner|valider|terminé|elegir|seleccionar|listo|hecho|scegli|seleziona|fatto|escolher|selecionar|pronto|concluir|seç|tamam|選択|選ぶ|決定|完了|선택|확인|완료|选择|确定|完成|選擇|確定|chọn|xong|اختر|اختيار|تم|موافق)\s*$/iu

/** Decision 36 (f): the control's row carries no words but its own label and day or time words (a month, a weekday, a
 *  number, a time) — a specialist's or a service's «Выбрать» has a name beside it. */
function onlyDayWords(row: string, label: string): boolean {
  const rest = row.toLocaleLowerCase().split(label.trim().toLocaleLowerCase()).join(" ").replace(/\d{1,2}[:.]\d{2}/g, " ").replace(/\s+/g, " ").trim()
  if (!/\p{L}/u.test(rest)) return true
  // (A whole date as the page writes it — «Thứ Sáu, 4 tháng 12», «Пятница, 4 декабря» — or words each a month or weekday.)
  if (rest.length <= 40 && isDateLabel(rest)) return true
  return rest.split(/[\s,.;:·•|()\[\]«»"'\/–—-]+/u).filter((t) => /\p{L}/u.test(t)).every((t) => monthIn(t) >= 0 || weekdayIn(t))
}

/** Decision 36, with no control qualifying by (a): the old rule of the place — the one control there, its label no other
 *  control's, not a choose / select / confirm word, not in a list's row. */
async function placeApplies(io: DatesIO, map: PageMap, cands: MapItem[]): Promise<MapItem[]> {
  const fold = (x: string) => x.trim().toLocaleLowerCase()
  const out: MapItem[] = []
  for (const i of cands) {
    if (CHOOSE_LIKE.test(i.label)) continue
    if (map.items.some((x) => x.id !== i.id && fold(x.label) === fold(i.label))) continue
    const row = io.rowOf ? await io.rowOf(i).catch(() => "") : ""
    if (row && LIST_ROW.test(row)) continue
    out.push(i)
  }
  return out
}

/** Decision 36: the controls that may be the date control's own apply or search — among `cands`, only those (a) inside the
 *  pressed day's own dialog or form, or not on the page before the picker opened; (b) whose label no other control on the
 *  page carries, and whose row isn't a list's choice (a price or a duration in it). */
async function ownApplies(io: DatesIO, map: PageMap, day: MapItem | null, before: Set<string> | undefined, cands: MapItem[]): Promise<MapItem[]> {
  const fold = (x: string) => x.trim().toLocaleLowerCase()
  const out: MapItem[] = []
  for (const i of cands) {
    const inDialog = !!day && day.where === "dialog" && i.where === "dialog"
    const inForm = !!day && day.form !== undefined && i.form === day.form
    const appeared = !!before && before.size > 0 && !before.has(i.id)
    if (!inDialog && !inForm && !appeared) continue
    if (map.items.filter((x) => x.id !== i.id && fold(x.label) === fold(i.label)).length) continue
    const row = io.rowOf ? await io.rowOf(i).catch(() => "") : ""
    if (row && LIST_ROW.test(row)) continue
    // (36 (f): a choose / select / confirm / ok word is the picker's apply only when nothing but day or time words stand
    // in its row beside it.)
    if (CHOOSE_LIKE.test(i.label) && row && !onlyDayWords(row, i.label)) continue
    out.push(i)
  }
  return out
}

/** Decision 17: after the days were pressed and the page doesn't show them, the one free search or apply of the date
 *  control's form (its group when it has none) is pressed by the device, once; a same-site address that press tries to
 *  open in a new tab is opened here. Two or more candidates, or none: nothing pressed, and the line names them. */
async function applyDates(io: DatesIO, map: PageMap, near: MapItem | null, before?: Set<string>): Promise<string> {
  const form = near?.form
  const group = (i: MapItem) => (form !== undefined ? i.form === form : near ? i.where === near.where : true)
  const all = map.items.filter((i) => (i.role === "button" || i.role === "link" || i.role === "other") && !greyed(i) && APPLY_SEARCH.test(i.label) && group(i))
  // (Decision 36: the date form's own — in its dialog or form, or come with the picker; no twin label, no list's row.
  // A date form with neither — a page's own search beside its date fields — keeps decision 17's rule: its form's one.)
  const scoped = await ownApplies(io, map, near, before, all)
  const cands = scoped.length ? scoped : await placeApplies(io, map, all)
  if (cands.length > 1) return ` (more than one control could apply them: ${cands.slice(0, 4).map((c) => `«${c.label.slice(0, 30)}»`).join(", ")} — press the one of the date form)`
  if (!cands.length) return ""
  const it = cands[0]
  const res = io.pressOpening ? await io.pressOpening(it) : { r: await io.press(it) }
  if (res.r === "not free") return ` (its «${it.label.slice(0, 30)}» isn't a free step: press it yourself)`
  if (res.r !== "done") return ` (its «${it.label.slice(0, 30)}» didn't take)`
  if (res.opened) return (await io.openHere?.(res.opened)) ? `; the device pressed «${it.label.slice(0, 30)}», and opened here the page it opened in a new tab` : `; the device pressed «${it.label.slice(0, 30)}», which tried to open another site in a new tab (not followed)`
  return `; the device pressed the date form's «${it.label.slice(0, 30)}»`
}

/** The times the page offers now: its time controls, and a time list's options (a form's «Time» select). */
function timesShown(map: PageMap): string[] {
  const own = map.items.filter((i) => !greyed(i) && looksLikeSlot(i.label)).flatMap((i) => timesIn(i.label))
  const listed = map.items.filter((i) => LIST_ROLES.has(i.role) && !greyed(i)).flatMap((i) => (i.options ?? []).filter(looksLikeSlot).flatMap(timesIn))
  return [...new Set([...own, ...listed])]
}

/** Whether the page shows a free time inside the request's window for the day it has chosen. */
function freeTimes(map: PageMap, ask: DatesAsk): string[] {
  return timesShown(map).filter((t) => (!ask.from || t >= ask.from) && (!ask.until || t <= ask.until)).sort()
}

/** Sets one day (and the stay's end) on the page: «set», «greyed», «no control», «stopped» or «not free». */
async function setOne(io: DatesIO, day: string, end: string | undefined, budget: { presses: number; endSet?: boolean; before?: Set<string>; today?: string; opened?: boolean; signed?: Set<string> }): Promise<"set" | "greyed" | "no control" | "stopped" | "not free"> {
  const tried = new Set<string>()
  let picked = false
  // (Decision 38 (c): a day before today is never pressed — the walk goes on to the next.)
  if (budget.today && day < budget.today) return "greyed"
  for (let k = 0; k < 8 && budget.presses < MAX_PRESSES; k++) {
    if (await io.stopped()) return "stopped"
    const map = await io.map()
    if (!map) return "no control"
    // A native date field: typed (and the second one for the end).
    const fields = map.items.filter((i) => i.type === "date" && !i.lock)
    if (fields.length && !picked) {
      budget.presses++
      const r = await io.type(fields[0], day)
      if (r !== "done") return r === "not free" ? "not free" : "no control"
      if (end && fields[1]) {
        budget.presses++
        if ((await io.type(fields[1], end)) === "done") budget.endSet = true
      }
      return "set"
    }
    const it = picked ? null : dayControl(map, day)
    if (it) {
      if (greyed(it) && tried.has(`grey:${it.id}`)) {
        if (signedUnavailable(map, it, day)) budget.signed?.add(day)
        return "greyed"
      }
      tried.add(`grey:${it.id}`)
      budget.presses++
      const r = await io.press(it)
      if (r === "not free") return "not free"
      if (greyed(it)) {
        if (signedUnavailable(map, it, day)) budget.signed?.add(day)
        return "greyed"
      }
      picked = true
      if (end) {
        const after = await io.map()
        const e = after ? dayControl(after, end) : null
        if (e && !greyed(e)) {
          budget.presses++
          const pe = await io.press(e)
          if (pe === "not free") return "not free"
          if (pe === "done") budget.endSet = true
        }
      }
      // The picker's own «Apply» when it has one: the only such control in the pressed day's own form (its place when it
      // has none) — round 148: a ru service list's rows each had «Выбрать», and the first of them was pressed as the
      // picker's apply, choosing another service. Two or more, or none there: nothing pressed.
      // (Decision 36: in the day's own dialog or form, or come with the picker; no twin label; no list's row.)
      const now = await io.map()
      const dayNow = now?.items.find((i) => i.id === it.id) ?? it
      const words = (now?.items ?? []).filter((i) => (i.role === "button" || i.role === "link" || i.role === "other") && APPLY.test(i.label) && !greyed(i))
      const scoped = now ? await ownApplies(io, now, dayNow, budget.before, words) : []
      const own = (i: MapItem) => (dayNow.form !== undefined ? i.form === dayNow.form : i.where === dayNow.where)
      const applies = scoped.length ? scoped : now ? await placeApplies(io, now, words.filter(own)) : []
      const apply = applies.length === 1 ? applies[0] : null
      if (apply) {
        budget.presses++
        if ((await io.press(apply)) === "not free") return "not free"
      }
      return "set"
    }
    if (picked) return "set"
    // The day isn't there: a later month's arrow when the picker shows an earlier month, else what opens the dates.
    const shown = monthShown(map)
    const want = Number(day.slice(5, 7)) - 1
    // (Decision 38 (d): once the picker is opened, only its own arrow — come with it, or in its dialog.)
    const ownNow = (i: MapItem) => !budget.opened || i.where === "dialog" || (!!budget.before && !budget.before.has(i.id))
    // (Round 151's replay gate: «다음: 마지막 단계» — a booking flow's «Next: last step» — matched «next» as the month arrow.
    // A month word or an arrow anywhere; a bare «next» word only inside the picker, at most two words.)
    const nextOk = (i: MapItem) => NEXT_MONTH.test(i.label) || (!i.label && NEXT.test(i.hint ?? "")) || (NEXT.test(i.label) && i.label.trim().split(/\s+/).length <= 2 && !/[:：]/.test(i.label) && (i.where === "dialog" || !!budget.opened))
    const next = map.items.find((i) => (i.role === "button" || i.role === "link" || i.role === "other") && !greyed(i) && !tried.has(i.id) && i.label.length <= 30 && nextOk(i) && ownNow(i))
    if (shown >= 0 && next && (shown < want || (shown === 11 && want === 0))) {
      tried.add(next.id)
      budget.presses++
      if ((await io.press(next)) === "not free") return "not free"
      continue
    }
    // (Decision 38: one opener a task — its words name the dates, or it is a date's words only, never a day before today;
    // after it, nothing more but the picker's own controls.)
    const today = budget.today ?? new Date().toISOString().slice(0, 10)
    // (A range chip «SUN 29 –» — a weekday and a number, no month — is read by its weekday too: a past first day is never pressed.)
    const past = (l: string) => { const d = dayOfLoose(l, today); return !!d && d < today }
    const opener = budget.opened ? null : map.items.find((i) => !tried.has(i.id) && !i.lock && (i.role === "button" || i.role === "combobox" || i.role === "textbox" || i.role === "link" || i.role === "other") && i.label.length <= 60 && openerLabel(i) && !looksLikeSlot(i.label) && !past(i.label))
    if (opener) {
      tried.add(opener.id)
      budget.opened = true
      budget.presses++
      if ((await io.press(opener)) === "not free") return "not free"
      continue
    }
    return "no control"
  }
  return picked ? "set" : "no control"
}

/** The tool: sets the request's day (or goes through its window) and says what the page shows. */
export async function setDates(ask: DatesAsk, io: DatesIO): Promise<DatesResult> {
  // (Decision 36 (a): the controls on the page before the device touched the dates — a picker's own apply isn't one of them,
  // unless it sits in the picker's dialog or form.)
  const first = await io.map()
  const budget: { presses: number; endSet?: boolean; applied?: boolean; before?: Set<string>; today?: string; opened?: boolean; signed?: Set<string> } = { signed: new Set<string>(), presses: 0, before: new Set((first?.items ?? []).map((i) => i.id)), today: ask.today }
  const full: string[] = []
  const last = ask.last && ask.last > ask.date ? ask.last : ask.date
  const nights = ask.end ? Math.max(1, Math.round((Date.parse(ask.end) - Date.parse(ask.date)) / 86_400_000)) : 0
  let day = ask.date
  for (let n = 0; n < MAX_DAYS && day <= last; n++, day = addDays(day, 1)) {
    const end = ask.end ? addDays(day, nights) : undefined
    const r = await setOne(io, day, end, budget)
    if (r === "stopped") return { line: "stopped by the person", full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses, stopped: true }
    if (r === "no control") {
      if (n === 0) return { line: "no date control recognised: set the day by pressing the page's own controls", full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses, fallback: true }
      break
    }
    if (r === "not free") return { line: `stopped before a press that isn't a free step (the dates aren't set for ${short(day)}): go on by hand`, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses }
    let map = await io.map()
    let dayItem = map ? dayControl(map, day) : null
    // (Round 146, decision 25: a date field of the page still showing another day — its applied days, beside the typed
    // ones — means the page hasn't taken them: not «shown», so its own apply or search is pressed.)
    const otherField = (m: PageMap) => m.items.some((i) => !!i.value && /^\d{4}-\d{2}-\d{2}$/.test(i.value) && i.value !== day && i.value !== end)
    let shows = map ? ((dayItem && chosen(dayItem)) || map.items.some((i) => (i.value ?? "").includes(day))) && !otherField(map) : false
    // (Decision 17: set, but the page's own date field or summary doesn't show it: its own search or apply, once.)
    let applied = ""
    if (map && r === "set" && !shows && !budget.applied) {
      budget.applied = true
      applied = await applyDates(io, map, dayItem ?? map.items.find((i) => i.type === "date") ?? null, budget.before)
      if (/the device pressed/.test(applied)) {
        map = await io.map()
        dayItem = map ? dayControl(map, day) : null
        shows = map ? ((dayItem && chosen(dayItem)) || map.items.some((i) => (i.value ?? "").includes(day))) && !otherField(map) : false
      }
    }
    const text = map ? `${map.text}\n${map.items.map((i) => i.label).join("\n")}` : ""
    // A stay: the days are what's set; whether rooms are free is the page's next answer (its own Search or the list).
    if (ask.byDays) {
      if (r === "greyed") {
        full.push(day)
        if (day < last && budget.presses < MAX_PRESSES) continue
        break
      }
      // Half a stay set says so in plain words, and what's missing (round 141: «27 Nov set» read as the whole stay).
      const half = !end
        ? `only the first day, ${short(day)}, is set: the request doesn't say how many nights, so the last day isn't set — press the stay's last day on the page yourself (it's allowed)`
        : !budget.endSet
          ? `only the first day, ${short(day)}, is set: the last day, ${short(end)}, couldn't be pressed here — press ${short(end)} on the page yourself (it's allowed), then its «Apply» or Search`
          : ""
      return { line: `${half || `${short(day)} – ${short(end!)} set`}${applied}${shows || half ? "" : applied ? "" : " (the page doesn't show them chosen yet: read it, or press its Search)"}${full.length ? `; ${full.map(short).join(", ")} couldn't be chosen` : ""}`, landed: day, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses }
    }
    // (Decision 31: a day's text header pressed while another day's times are open too — the times on the page can't be
    // told apart: not read as this day's.)
    const otherOpen = map && dayItem?.state?.some((x) => x === "expanded" || x === "collapsed") ? map.items.find((i) => i.id !== dayItem.id && i.label.length <= 40 && isDateLabel(i.label) && i.state?.includes("expanded")) : undefined
    if (otherOpen && r !== "greyed") return { line: `${short(day)} pressed, but the page shows another day's times open too («${otherOpen.label.slice(0, 30)}»): its times can't be told apart — not confirmed`, landed: day, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses }
    const times = map ? freeTimes(map, ask) : []
    if (r !== "greyed" && times.length) return { line: `${short(day)} shows ${times.slice(0, 6).join(", ")}${applied}${full.length ? ` (${full.map(short).join(", ")} full)` : ""}`, landed: day, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses, ...(dayItem ? { pressedDay: day } : {}) }
    // No times on the page at all, and nothing saying the day is full: the day is set, and its times are the page's next
    // step (a form whose times come later, or a list it hasn't drawn yet). Never read as full (the stand's form with a
    // «Time» list read as three full days, round 141).
    if (r !== "greyed" && map && !timesShown(map).length && !FULL.test(text)) return { line: `${short(day)} set; the page shows no times for it yet (read it, or go on to its times)${full.length ? ` (${full.map(short).join(", ")} full)` : ""}`, landed: day, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses }
    // A full day: the next one in the window, else what was seen.
    if (r === "greyed" || FULL.test(text) || !times.length) full.push(day)
    if (day >= last || budget.presses >= MAX_PRESSES) break
  }
  const seen = full.length ? `${full.map(short).join(", ")}: no free time inside the request's window` : "the dates couldn't be set"
  const further = day <= last && full.length >= MAX_DAYS ? "; not looked further" : budget.presses >= MAX_PRESSES ? "; not looked further (too many presses)" : ""
  return { line: `${seen}${further}`, full, fullSigned: full.filter((d) => budget.signed?.has(d)), presses: budget.presses }
}
