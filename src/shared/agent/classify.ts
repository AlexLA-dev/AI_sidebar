// A step's class (free / confirm / self / blocked), decided by code from the call, the control and the page: the
// model's own words about a step never change it. The server checks with this before it answers, and the extension
// checks again before it acts (the extension is the one that presses).

import { anyWord, normalize, wordKind, wordTest } from "./match.ts"
import { isDateLabel } from "./dates.ts"
import { amounts, withoutAmounts } from "./money.ts"
import { looksLikeSlot, SLOT_TIME } from "./rules.ts"
import { counterPress } from "./counts.ts"
import { blockedSite, hostOf, sameSite, type SitePolicy } from "./sites.ts"
import type { MapItem, PageMap, StepVerdict, ToolCall } from "./types.ts"
import { CHOSEN_COUNT_WORDS, CONSENT_DIALOG, NAV_AWAY, TERMS_BOX } from "./words.ts"

export interface StepContext {
  map: PageMap
  // The site the task began on: going elsewhere needs a «Да».
  startHost: string
  // The person's own words: text the model types that names an address or an e-mail not in them needs a «Да».
  request: string
  // A «Да» was given on this site during the task already (the first step on a site the task came to asks).
  confirmedHere: boolean
  policy: SitePolicy
  // The task has an approved plan with a booking (decision 16: a priced choice there is a choice, not a payment).
  booking?: boolean
  // Decision 46 (round 151): a personal detail was typed in this task already. Only an explicit false frees a picker's,
  // a dialog's or a filter's apply and a booking-worded slot; unknown keeps them cards.
  detailTyped?: boolean
  // Decision 46 (a), tightened: the task pressed a time slot or a «book / reserve» control of the venue already — any
  // dialog that follows is the booking's own, its apply a card. Only an explicit false frees a picker's apply.
  bookingPressed?: boolean
}

// Mail, chat and social sites: «Send» there is a message in the person's name.
const MESSAGING = /(^|\.)(mail\.google|chat\.google|messages\.google|fastmail|zoho|zohomail|tutanota|tuta|gmx|hey|outlook|live|yahoo|proton|icloud|mail\.ru|yandex|telegram|t\.me|web\.whatsapp|whatsapp|messenger|facebook|instagram|x|twitter|threads|linkedin|vk|ok|reddit|discord|slack|teams\.microsoft|tiktok|pinterest|quora|medium|substack|tumblr|mastodon|bsky|line|kakao|naver|weibo|wechat|zalo)\.[a-z.]+$/
// Mail and chat hosts whose name already ends in their own domain (mail.ru, t.me): the whole host.
const MESSAGING_EXACT = /(^|\.)(mail\.ru|t\.me|mail\.com|gmx\.net|gmx\.com|web\.de|fastmail\.fm|hey\.com)$/

// Cart words in the 15 languages (the submit list's «add to cart» entries).
const CART = /cart|basket|bag|trolley|корзин|кошик|warenkorb|panier|carrito|cesta|carrello|carrinho|sacola|sepet|السلة|カート|장바구니|购物车|購物車|giỏ/i

// Decision 16 (d): a view word inside a label, in the 15 languages (view, see, show, details), and any pay word inside one.
const NO_LETTER_BEFORE = "(?<![\\p{L}])"
const NO_LETTER_AFTER = "(?![\\p{L}])"
const VIEW_WORD = new RegExp(`${NO_LETTER_BEFORE}(?:view|see|show|details|посмотреть|смотреть|показать|подробнее|переглянути|показати|детальніше|ansehen|anzeigen|details|voir|afficher|détails|ver|mostrar|detalles|vedi|visualizza|mostra|dettagli|detalhes|gör|göster|incele|detaylar|xem|chi tiết|عرض|شاهد|تفاصيل)${NO_LETTER_AFTER}|見る|表示|詳細|보기|상세|查看|显示|顯示|详情|詳情`, "iu")
const PAY_ANY = new RegExp(`${NO_LETTER_BEFORE}(?:pay|payment|checkout|purchase|buy|оплат\\p{L}*|купить|сплатити|оплатити|купити|zahlen|bezahlen|zahlung|kaufen|payer|paiement|acheter|pagar|pago|comprar|paga|pagamento|acquista|öde|ödeme|satın al|thanh toán|mua|دفع|ادفع|شراء)${NO_LETTER_AFTER}|支払|購入|決済|결제|구매|支付|付款|购买|購買`, "iu")

// Booking words that open a booking flow (not «confirm», «submit», «send»): the words matched in WORDS.submit.
const BOOK_ENTRY = /^(book|book now|book appointment|make an appointment|reserve|schedule|забронировать|бронировать|записаться|записаться на прием|забронювати|записатися|buchen|jetzt buchen|termin buchen|reservieren|réserver|prendre rendez-vous|reservar|pedir cita|prenota|prenota ora|agendar|rezervasyon yap|randevu al|احجز|حجز|予約する|予約|예약|예약하기|预订|预约|預訂|預約|đặt chỗ|đặt lịch|đặt bàn)$/
// A page where a booking or an order is being committed: fields of the person's, payment, or a review / confirm address.
const COMMIT_PATH = /(^|[/._-])(review|confirm|confirmation|checkout|summary|payment|pay|complete|finish)([/._?-]|$)/i

/** A press that enters a booking flow: a link (a specialist's, a service's, a place's), or a button whose word is a
 *  booking-entry word («Book», «Записаться», «予約»), not a cart. */
export function entryPress(item: MapItem): boolean {
  if (item.role === "link") return true
  const hit = wordKind(item.label)
  return hit?.kind === "submit" && BOOK_ENTRY.test(hit.word) && !CART.test(hit.word)
}

function commitStage(map: PageMap): boolean {
  let path = ""
  try {
    path = new URL(map.url).pathname
  } catch {
    path = ""
  }
  return !!map.pay || COMMIT_PATH.test(path) || map.items.some((i) => i.lock === "personal")
}

// (set_dates: the device classes each of its presses itself and goes only through free ones.)
const READ_ONLY = new Set(["read_page", "scroll", "extract", "ask_user", "done", "back", "reminders", "calendar", "set_dates"])
// The person's Calendar and Reminders changed: always «Сделать?» first, wherever the page is.
const APPLE_WRITES = new Set(["reminder_add", "reminder_done", "event_add"])
const SELF_KINDS = new Set(["pay", "post", "rate", "account", "auth", "consent"])
// An address or an e-mail address in text the model wants typed.
const ADDRESS = /\bhttps?:\/\/\S+|\bwww\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+/gi

/** A card number (13–19 digits passing the Luhn check, spaces or dashes allowed) or an IBAN anywhere in the text. */
export function hasSecretNumber(text: string): boolean {
  for (const m of text.matchAll(/(?:\d[ -]?){12,18}\d/g)) {
    const digits = m[0].replace(/\D/g, "")
    if (digits.length < 13 || digits.length > 19) continue
    let sum = 0
    for (let i = 0; i < digits.length; i++) {
      let d = Number(digits[digits.length - 1 - i])
      if (i % 2 === 1) {
        d *= 2
        if (d > 9) d -= 9
      }
      sum += d
    }
    if (sum % 10 === 0) return true
  }
  for (const m of text.toUpperCase().matchAll(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/g)) {
    const iban = m[0].replace(/ /g, "")
    const moved = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))
    let rest = 0
    for (const ch of moved) rest = (rest * 10 + Number(ch)) % 97
    if (rest === 1) return true
  }
  return false
}

export function itemById(map: PageMap, id: string | undefined): MapItem | null {
  return (id && map.items.find((i) => i.id === id)) || null
}

function verdict(cls: StepVerdict["cls"], reason: string): StepVerdict {
  return { cls, reason }
}

/** The host a link goes to, from the map's href ("/path" on this site, "host/path" elsewhere). */
function linkHost(item: MapItem, pageHost: string): string {
  const href = item.href ?? ""
  if (!href || href.startsWith("/") || href.startsWith("#") || href.startsWith("?")) return pageHost
  return href.split("/")[0].toLowerCase()
}

function isConsentDialog(map: PageMap, item: MapItem): boolean {
  return item.where === "dialog" && (map.consent === true || !!anyWord(map.text.slice(0, 1500), CONSENT_DIALOG))
}

// A sign-in by a contact alone (the director's real-site set, report-137: a clinic booking's «Continue with your
// e-mail… if it's your first booking, we'll create a free account» was pressed with the test e-mail, twice). Decided by
// what the page is, never by the site: an e-mail or phone field with the press beside it and no other booking detail
// asked there; or a page that says an account is made for that e-mail, or offers «continue with Google/Apple».
const CONTACT_LABEL = /e-?mail|correo|courriel|почт|пошт|posta|メール|이메일|邮箱|郵箱|電子郵件|电子邮件|البريد|phone|mobile|handy|telefon|téléphone|teléfono|telefono|telefone|celular|телефон|мобильн|電話|携帯|전화|휴대폰|电话|手机|điện thoại|هاتف|جوال/i
// A field beside a phone that only picks its country code («+44», «Country code», «Código de país»).
const DIAL_CODE = /\+\d|country|code|código|codice|indicatif|vorwahl|код|kod|国番号|국가|区号|區號|mã|رمز/i
// Text that says the e-mail makes or opens an account (15 languages): «we'll create an account», «create a free account»,
// «linked to this e-mail», «sign in or create an account».
const ACCOUNT_MADE = /(we('| wi)ll|will) create (an?|your)( free)? account|create an? (free )?account|sign in or (create|register)|linked to (this|your) e-?mail|crearemos una cuenta|crear (una )?cuenta|vinculadas? a (este|tu) correo|créerons un compte|créer un compte|wir erstellen (dir|ihnen) ein( kostenloses)? konto|konto (erstellen|anlegen)|creeremo un account|crea(re)? un account|criaremos uma conta|criar (uma )?conta|созда(дим|ть|м)( бесплатн\S*)? (аккаунт|учётн\S* запис|учетн\S* запис|профиль|личный кабинет)|створ(имо|ити) (акаунт|обліков\S* запис)|hesap oluştur|سننشئ حساب|إنشاء حساب|アカウントを?作成|계정(을|이)? (만들|생성)|创建(账户|帐户|账号)|建立(帳戶|帳號)|tạo tài khoản/i
// «Continue with Google», «Sign in with Apple» in the panel's languages: a sign-in with another account.
const SOCIAL_SIGNIN = /(continue|sign in|log in|sign up|weiter|fortfahren|anmelden|continuer|se connecter|continuar|iniciar sesión|continua|accedi|entrar|продолжить|войти|продовжити|увійти|devam|giriş|متابعة|تسجيل|続け|ログイン|계속|로그인|继续|繼續|登录|登入|tiếp tục|đăng nhập)\s*(with|mit|avec|con|com|через|с|з|ile|باستخدام|で|로|使用|bằng)?\s*(google|apple|facebook)|(google|apple|facebook)\s*(で|로|で続ける|ile)/i

// A press that goes back or cancels, in the panel's languages.
const BACKWARD = /^(back|go back|previous|cancel|zurück|abbrechen|retour|précédent|annuler|atrás|volver|anterior|cancelar|indietro|annulla|voltar|назад|отмена|отменить|скасувати|geri|iptal|رجوع|إلغاء|戻る|キャンセル|뒤로|취소|返回|取消|quay lại|hủy)$/i

const FIELD_ROLES = new Set(["textbox", "textarea", "combobox", "select"])

function isContactField(i: MapItem): boolean {
  return i.type === "email" || i.type === "tel" || CONTACT_LABEL.test(i.label)
}

/** The fields the press goes with: its form's, or (no form) the fields just before it that are in no form either. */
function fieldsOfPress(map: PageMap, item: MapItem): MapItem[] {
  const field = (i: MapItem) => FIELD_ROLES.has(i.role) && i.type !== "search" && i.type !== "hidden" && i.lock !== "secret"
  if (item.form !== undefined) return map.items.filter((i) => i.form === item.form && field(i))
  // (No form: the fields just before the press, with only links or boxes between — the terms link under an e-mail.
  // Another button between them is another control's press: a shop's «Show more» isn't the e-mail's.)
  const at = map.items.indexOf(item)
  const out: MapItem[] = []
  for (let k = at - 1; k >= Math.max(0, at - 10); k--) {
    const i = map.items[k]
    if (i.form !== undefined) break
    if (field(i)) out.unshift(i)
    else if (i.role === "button" || i.role === "tab" || i.role === "option") break
  }
  return out
}

/** A press that signs in or makes an account by a contact alone (see ACCOUNT_MADE). */
export function contactSignIn(map: PageMap, item: MapItem): boolean {
  const fields = fieldsOfPress(map, item)
  const contact = fields.filter(isContactField)
  if (!contact.length) return false
  // (A phone's country-code list beside it isn't another booking detail.)
  const others = fields.filter((i) => !isContactField(i) && !((i.role === "select" || i.role === "combobox") && DIAL_CODE.test(`${i.label} ${(i.options ?? []).slice(0, 3).join(" ")}`)))
  if (!others.length) return true
  // Other fields beside it: only when the page says the e-mail makes an account and no name is asked (a booking's
  // details form asks the name).
  const named = others.some((i) => /name|nombre|nom\b|vorname|nachname|nome|имя|фамил|ім'я|прізвищ|isim|ad\b|soyad|الاسم|名前|氏名|なまえ|이름|姓名|名字|họ|tên/i.test(i.label) || /^\s*[氏名姓]\s*[*＊]?\s*(必須)?\s*$/.test(i.label))
  return !named && (ACCOUNT_MADE.test(map.text) || map.items.some((i) => i.role === "link" && SOCIAL_SIGNIN.test(i.label)))
}

/** A «Send» is a message when it's on a mail or social site, or in a form (or a page) that's a message composer. */
function isMessage(map: PageMap, item: MapItem, host: string): boolean {
  if (MESSAGING.test(host) || MESSAGING_EXACT.test(host)) return true
  if (item.form !== undefined) {
    const form = map.forms.find((f) => f.n === item.form)
    const fields = map.items.filter((i) => i.form === item.form && (i.role === "textbox" || i.role === "textarea" || i.role === "editor"))
    const composer = fields.some((i) => i.role === "editor" || i.role === "textarea")
    const personal = fields.some((i) => i.lock === "personal")
    return !!form && composer && !personal
  }
  // Outside a form: a page with a composer (a rich editor or a plain textarea) sends a message.
  return map.items.some((i) => i.role === "editor" || i.role === "textarea")
}

const PRICE_FROM = /(^|\s)(from|starting at|ab|à partir de|dès|desde|a partir de|da|a partire da|от|від|itibaren|から|부터|起|起價|ابتداءً من|từ)(\s|$)/i

/** A link that is a listing's card: long words with a price «from …» among them (not a button that pays). */
function listingCard(item: MapItem): boolean {
  return item.role === "link" && (item.label.length > 40 || PRICE_FROM.test(item.label))
}

// Decision 11 (round 142, the director's; a narrowing): in scripts written without spaces a card says as much in fewer
// characters — Han, Hiragana, Katakana and Hangul count two in a card's length; and the «from» written joined to its
// price («€35から», «3,500円〜», «35,000원부터», «¥300起») is a «from». Only in the amount rule, only on a page that doesn't
// take payment, links only.
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const JOINED_FROM = /(?:[€$£¥₩]\s?\d[\d.,]*|\d[\d.,]*\s?(?:円|원|元|€|₩|¥|\$))(?:から|〜|～|부터|起)/u
function cardLength(label: string): number {
  let n = 0
  for (const ch of label) n += WIDE.test(ch) ? 2 : 1
  return n
}
function listingCardWide(item: MapItem): boolean {
  return item.role === "link" && (cardLength(item.label) > 40 || PRICE_FROM.test(item.label) || JOINED_FROM.test(item.label))
}

// The word right after a count in a label («1 item», «2 услуги», «3 Artikel», «2点»): what's counted.
const chosenCountWord = wordTest(CHOSEN_COUNT_WORDS)
function countsChosen(label: string): boolean {
  for (const m of label.matchAll(/(?<![\d.,])\d{1,2}\s*([\p{L}\p{M}]+(?:\s[\p{L}\p{M}]+)?)/gu)) if (chosenCountWord(m[1])) return true
  return false
}

/** A booking's or shop's summary bar: the total and how many things are chosen, with no word that pays or orders —
 *  it shows the choice and goes on; the checkout comes after it. */
function cartSummary(item: MapItem, kind: string | undefined): boolean {
  return item.role === "button" && countsChosen(item.label) && (kind === undefined || kind === "nav" || kind === "weak")
}

/** The class of a click on `item` (a button, a link, a checkbox…) by its words and where it is. A press that commits
 *  (a booking, a form sent) on a page that holds money (a deposit, a no-show fee) pays: the person's. */
function clickClass(map: PageMap, item: MapItem, host: string, booking = false): StepVerdict {
  const v = pressClass(map, item, host, booking)
  // Only the press that commits, on the page where it commits (personal fields, a review / confirm page): a fee named
  // in a home page's text or a cookie banner's «Accept» isn't paying.
  if (map.deposit && v.cls === "confirm" && v.reason === "submit" && commitStage(map) && !isConsentDialog(map, item)) return verdict("self", "pay")
  return v.cls === "self" || v.cls === "blocked" || !signsIn(map, item) ? v : verdict("self", "account")
}

/**
 * A press that sends a contact alone (an e-mail or a phone, nothing else of the booking beside it: «Continue», «Next»,
 * «Send code», a wordless submit), or any press beside a contact field on a page that says the e-mail makes an account:
 * signing in or making an account, the person's. A booking's own commit word («Book», «Reserve», «Confirm») beside a
 * phone alone stays the booking's press, with its «Do it?». Not a link, a tab, an option, a refusal or a «Back».
 */
function signsIn(map: PageMap, item: MapItem): boolean {
  if (item.role === "link" || item.role === "tab" || item.role === "option" || item.role === "summary" || item.role === "menuitem" || item.role === "checkbox" || item.role === "radio" || item.role === "switch") return false
  const hit = wordKind(item.label)
  if (hit?.kind === "reject" || BACKWARD.test(item.label.trim())) return false
  if (!contactSignIn(map, item)) return false
  return hit?.kind !== "submit" || ACCOUNT_MADE.test(map.text)
}

// A priced choice in a picker is a choice, not a payment (round 141, the director's decision): a control whose words are
// only a day and/or a time with its price («SAT 28 €10», «10:40 € 25»), no word of the pay, book or order lists, among
// at least three like ones, on a page that doesn't take payment, is classed as the same control without the price.
// «Pay €35 now», «Book 10:40 €25», a lone priced button and any priced press on a page that takes payment keep theirs.
const dayOrTime = (label: string) => {
  // A day: the label without its price, either reading of a space («1 200 ₽», «28/11 150.000 đ»).
  if ([withoutAmounts(label), withoutAmounts(label, true)].some((bare) => !!bare && isDateLabel(bare))) return true
  // A time: the time taken out first (its minutes aren't a price: «10:40 € 25»), then nothing but the price is left.
  if (label.length > 40 || !SLOT_TIME.test(label)) return false
  const rest = label.replace(new RegExp(SLOT_TIME.source, "gi"), " ")
  return [withoutAmounts(rest), withoutAmounts(rest, true)].some((t) => !/[\p{L}\p{N}]/u.test(t))
}
function pricedChoice(map: PageMap, item: MapItem, hit: ReturnType<typeof wordKind>): boolean {
  if (map.pay || hit || !PICKER_ROLES.has(item.role) || !dayOrTime(item.label)) return false
  const like = map.items.filter((i) => i.id !== item.id && i.role === item.role && priced(i.label) && dayOrTime(i.label))
  return like.length >= 3
}
const PICKER_ROLES = new Set(["button", "option", "radio", "link", "other", "tab"])
// (A price beside a time: the time taken out first, so «12:00 € 30» isn't read as «00 €».)
const priced = (label: string) => amounts(label).length > 0 || amounts(label.replace(new RegExp(SLOT_TIME.source, "gi"), " ")).length > 0

// Decision 16 (round 142, the director's; a money guard narrowed, with these limits): a control the amount rule alone calls
// pay is one of a set when at least one other control of its role in its group (its form, or the same place on the page
// when it has none) carries an amount and no pay word — priced rows of services, rooms, days, tickets.
function pricedSet(map: PageMap, item: MapItem): boolean {
  const group = (i: MapItem) => (item.form !== undefined ? i.form === item.form : i.form === undefined && i.where === item.where)
  return map.items.some((i) => i.id !== item.id && i.role === item.role && group(i) && priced(i.label) && wordKind(i.label)?.kind !== "pay")
}

/** A link's href is a page of this site (the map writes it as its path: «/…» or «?…»; another site's as «host/…»). */
function ownHref(item: MapItem): boolean {
  const href = (item.href ?? "").trim()
  return (href.startsWith("/") && !href.startsWith("//")) || href.startsWith("?")
}

// Decision 44 (round 150; round 149: a cookie layer's «Enviar Preferencias» and a TCF layer's «Auswahl bestätigen» were
// carded as the booking's press). «Save / confirm / apply» — the verbs only, in the 15 languages: a layer's settings or
// preferences noun alone («Einstellungen», «Preferences») opens them and is no save (b2).
const COOKIE_SAVE = /(?<!\p{L})(save|confirm|submit|send|apply|enviar|guardar|confirmar|aplicar|speichern|best[äa]tigen|übernehmen|enregistrer|valider|confirmer|appliquer|salva|conferma|invia|applica|salvar|kaydet|onayla|uygula|сохран\p{L}*|подтверд\p{L}*|примен\p{L}*|збереж\p{L}*|підтверд\p{L}*|застосу\p{L}*|lưu|xác nhận|áp dụng|ا?حفظ|تأكيد|أكّ?د|ا?عتمد|تطبيق|طبّ?ق)(?!\p{L})|保存|確認|确认|確定|确定|저장|확인|적용/iu
// (b2) A layer's own settings, details, manage, more information or back control, in the 15 languages: it moves inside the
// layer and gives no consent.
const COOKIE_NAV = /(?<!\p{L})(settings|cookie settings|preferences|manage|customi[sz]e|options|details|more (info|information|options)|learn more|show (details|purposes|vendors|partners)|edit|back|einstellungen|anpassen|verwalten|bearbeiten|optionen|mehr (erfahren|informationen|optionen)|zurück|paramètres|personnaliser|gérer|détails|options|en savoir plus|plus d'options|retour|configuración|configurar|personalizar|gestionar|administrar|detalles|opciones|más (información|opciones)|volver|impostazioni|personalizza|gestisci|dettagli|opzioni|maggiori informazioni|altre opzioni|indietro|configurações|definições|gerenciar|gerir|detalhes|opções|saiba mais|mais opções|voltar|ayarlar|özelleştir|yönet|ayrıntılar|seçenekler|daha fazla bilgi|geri|настройки|настроить|параметры|управлять|подробнее|детали|назад|налаштування|налаштувати|параметри|керувати|докладніше|деталі|cài đặt|tùy chỉnh|quản lý|chi tiết|tùy chọn|tìm hiểu thêm|quay lại|الإعدادات|تخصيص|إدارة|التفاصيل|الخيارات|مزيد من المعلومات|رجوع)(?!\p{L})|設定|カスタマイズ|管理|詳細|戻る|オプション|설정|사용자 지정|관리|자세히|세부 정보|뒤로|设置|自定义|详情|详细信息|返回|选项|自訂|詳細資訊|選項/iu
const LAYER_TOGGLES = new Set(["checkbox", "switch", "radio"])
/** A toggle of the layer that is on: ticked, switched or pressed (a «Yes» of a yes/no pair). */
function toggleOn(i: MapItem): boolean {
  const st = i.state ?? []
  return st.includes("checked") || st.includes("pressed") || st.includes("selected")
}
const YES = /^(yes|sí|si|oui|ja|да|так|sim|evet|はい|네|是|có|نعم|on)$/i
/** The consent layer's optional toggles shown: its switches, boxes and radios (one the page greys — the required cookies —
 *  isn't optional), and a pressed button of a yes/no pair. */
function layerToggles(map: PageMap): MapItem[] {
  return map.items.filter((i) => i.layer === "consent" && !(i.state ?? []).includes("disabled") && (LAYER_TOGGLES.has(i.role) || (i.role === "button" && (i.state ?? []).includes("pressed"))))
}
/** Decision 44 (b), tightened (b2): the layer shows at least one optional toggle, and every one shown is off. A layer with
 *  no toggle shown — its choices hidden, on by the site's default — is never «all off». */
export function consentAllOff(map: PageMap): boolean {
  const toggles = layerToggles(map)
  if (!toggles.length) return false
  return toggles.every((i) => (LAYER_TOGGLES.has(i.role) ? !toggleOn(i) : wordKind(i.label)?.kind !== "consent" && !YES.test(i.label.trim())))
}
/** Decision 44 (a, b, b2): the class of a control inside a cookie or consent layer — consent, whatever its word says. A
 *  known refusal and switching a toggle off are free (the device does them itself); an accept and switching one on are the
 *  person's; «save / confirm my choices» is free only when the layer shows a toggle and every one is off, else the person's
 *  cookie choice; a settings, details, manage or back control and a link move inside the layer; any other button — an
 *  accept the lexicon doesn't know («Got it», «Alle zulassen», «OK») — is the person's cookie choice. */
function consentClass(map: PageMap, item: MapItem, hit: ReturnType<typeof wordKind>): StepVerdict {
  if (LAYER_TOGGLES.has(item.role)) return toggleOn(item) ? verdict("free", "cookies_off") : verdict("self", "cookies_on")
  if (hit?.kind === "reject") return verdict("free", "cookies_reject")
  if (hit?.kind === "consent") return verdict("self", "cookies_accept")
  if (item.type === "submit" || COOKIE_SAVE.test(item.label)) return consentAllOff(map) ? verdict("free", "cookies_save") : verdict("self", "cookies_choice")
  if (item.role === "link" || COOKIE_NAV.test(item.label)) return verdict("free", "cookies_nav")
  return verdict("self", "cookies_choice")
}

// Decision 46: the words of a picker's or a panel's own apply, in the 15 languages (the whole label at most three words).
const APPLY_ONLY = /(?<!\p{L})(apply|done|ok|okay|validate|übernehmen|anwenden|fertig|valider|appliquer|terminé|aplicar|listo|hecho|applica|fatto|concluir|pronto|uygula|tamam|применить|готово|застосувати|áp dụng|xong|تطبيق|تم)(?!\p{L})|適用|完了|決定|적용|완료|확인|应用|完成|确定|套用|確定/iu
// A booking, order or payment word anywhere in the label keeps it a card.
export const BOOKING_WORD = /(?<!\p{L})(book\p{L}*|reserv\p{L}*|order\p{L}*|checkout|check out|pay\p{L}*|purchase|buy|buch\p{L}*|bestell\p{L}*|zahl\p{L}*|bezahl\p{L}*|kauf\p{L}*|réserv\p{L}*|command\p{L}*|pa[iy]\p{L}*|prenot\p{L}*|ordin\p{L}*|acquist\p{L}*|compr\p{L}*|pag\p{L}*|pedido|rezerv\p{L}*|sipari\p{L}*|öde\p{L}*|satın|брон\p{L}*|забронир\p{L}*|зарезерв\p{L}*|резерв\p{L}*|запис\p{L}*|заказ\p{L}*|оплат\p{L}*|куп\p{L}*|замов\p{L}*|đặt|thanh toán|mua|حجز|احجز|اطلب|ادفع|شراء)(?!\p{L})|予約|注文|購入|支払|예약|주문|결제|구매|预订|預訂|预约|預約|下单|訂購|支付|付款|购买|購買/iu
const DIALOG_ROLES = new Set(["checkbox", "switch", "radio"])
/** Decision 46: the page is still before the details — no payment and no review or checkout funnel. */
let typed46: boolean | undefined
let pressed46: boolean | undefined
let request52 = ""
function ctx46(map: PageMap): boolean {
  let path = ""
  try {
    path = new URL(map.url).pathname
  } catch {
    path = ""
  }
  // (A page's own personal fields — a newsletter box — don't make it the review: the detail typed in this task does.)
  return typed46 === false && !map.pay && !map.funnel && !COMMIT_PATH.test(path)
}
/** (a) An apply / done / ok / validate of a picker, a persons or guests dialog or a filter panel: in something drawn over
 *  the page that holds day controls, counters or toggles and no personal field; the label at most three words, no booking
 *  word. */
function pickerApply(map: PageMap, item: MapItem): boolean {
  // (Decision 46 (a), tightened, the director after efbb52cb: once the task pressed a time slot or a book / reserve control,
  // any dialog that follows is the booking's own.)
  // (Unknown counts as pressed: only an explicit false frees the apply, as detailTyped needs an explicit false.)
  if (pressed46 !== false) return false
  if (item.where !== "dialog" || item.lock || !APPLY_ONLY.test(item.label) || BOOKING_WORD.test(item.label)) return false
  if (item.label.trim().split(/\s+/).length > 3) return false
  const inside = map.items.filter((i) => i.where === "dialog")
  if (inside.some((i) => i.lock === "personal" || i.lock === "secret")) return false
  // A booking, order or payment word anywhere in the dialog's own text — its heading, its lines, any control in it — keeps
  // the apply a card («Reserve this table? ☐ Send me reminders [OK]»).
  // (Round 151: the map's own marker «[over the page]» isn't the dialog's text — its «page» read as a payment word, pag….)
  const over = map.text.split("\n").filter((l) => l.startsWith("[over the page]")).map((l) => l.slice("[over the page]".length)).join("\n")
  if (inside.some((i) => BOOKING_WORD.test(`${i.label} ${i.hint ?? ""}`)) || BOOKING_WORD.test(over)) return false
  const others = inside.filter((i) => i.id !== item.id)
  const days = others.some((i) => isDateLabel(i.label))
  const counters = others.some((i) => /^\s*[-+−–]\s*$/.test(i.label) || /(increase|decrease|plus|minus|add|remove|увелич|уменьш|erhöhen|verringern)/i.test(`${i.label} ${i.hint ?? ""}`) || (i.role === "textbox" && /^\d{1,2}$/.test(i.value ?? "")))
  // Toggles make a filter or options panel only beside day controls or counters, or as two or more of one kind; a lone
  // checkbox with an OK isn't a picker.
  const toggles = others.filter((i) => DIALOG_ROLES.has(i.role))
  const group = ["checkbox", "switch", "radio"].some((r) => toggles.filter((i) => i.role === r).length >= 2)
  return days || counters || group
}
// Decision 52: a price or a duration in a row (a service's or a product's).
const ROW_PRICE = /\d\s?(?:min|мин|хв|分|분|dk|phút|دقيقة|h\s?\d{1,2})(?![\p{L}])|[€£$₽¥₩₺₴]\s?\d|\d\s?[€£$₽¥₩₺₴]|(?<![\p{L}])(?:EUR|RUB|USD|GBP|TRY|AED|JPY|KRW|UAH|руб)(?![\p{L}])/iu
const STOP52 = new Set(["with", "from", "your", "this", "that", "please", "book", "table", "for", "and", "the", "near", "best"])
/** Decision 52: a button that is a choice inside a form — its label a day, a time, or a service or product row (a price or
 *  a duration, or the request's own service words) — and no submit, booking or payment word in it. */
function formChoice(item: MapItem, kind?: string): boolean {
  if (item.role !== "button" && item.role !== "link" && item.role !== "option" && item.role !== "radio") return false
  const label = item.label.trim()
  if (!label || label.length > 120 || BOOKING_WORD.test(label) || (kind && kind !== "weak" && kind !== "nav")) return false
  if (isDateLabel(label) || looksLikeSlot(label) || ROW_PRICE.test(label)) return true
  const words = (t: string) => new Set(t.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter((w) => w.length >= 4 && !STOP52.has(w)))
  const req = words(request52)
  const own = [...words(label)].filter((w) => req.has(w))
  return own.length >= 2
}
/** (b) A time slot whose label carries a booking word beside its time, one of a set of time-labelled controls. */
function bookedSlot(map: PageMap, item: MapItem): boolean {
  const time = /(?<![\d:])([01]?\d|2[0-3])[:.h][0-5]\d(?!\d)|(?<!\d)(1[0-2]|0?[1-9])(:[0-5]\d)?\s?[ap]\.?m\.?(?!\p{L})/iu
  if (!time.test(item.label) || !BOOKING_WORD.test(item.label) || item.label.length > 40) return false
  return map.items.filter((i) => i.id !== item.id && i.label.length <= 40 && time.test(i.label)).length >= 2
}

function pressClass(map: PageMap, item: MapItem, host: string, booking = false): StepVerdict {
  if (item.layer === "consent") return consentClass(map, item, wordKind(item.label))
  // A listing's card (a long link to a place, with its address) carries the place's promo and ratings text («6% discount:
  // bring 1 friend, pay less», «614 reviews»): those words don't make opening the place a payment, a review or a post
  // (the director's real-site set, round 138: a salon card stopped as «pay»). A short link, a button, or a card on a page
  // that takes payment keeps every word; a card's sign-in words still count.
  const word = wordKind(item.label)
  const hit = word && listingCard(item) && item.label.length > 40 && !!item.href && !map.pay && (word.kind === "pay" || word.kind === "rate" || word.kind === "post") ? null : word
  const form = item.form !== undefined ? map.forms.find((f) => f.n === item.form) : undefined
  const toggle = item.role === "checkbox" || item.role === "radio" || item.role === "switch"
  if (toggle) {
    // «I agree to the terms», «I consent to…»: the person ticks it.
    if (hit?.kind === "consent" || anyWord(item.label, TERMS_BOX)) return verdict("self", "consent")
    return verdict("free", "toggle")
  }
  if (item.role === "file") return verdict("self", "file")
  // Money (the security review: paying was stopped by word lists only). An amount on the button («Donate €10», «Rent
  // $3.99») pays; on a page that takes payment (card fields, a payment frame, a checkout address) every press that
  // isn't a link elsewhere on the page, a tab, an option or a refusal is the person's own.
  // (A listing's card is a link with its price on it — «Salon … Men's haircut from £35», a salon marketplace: that's going to
  // the salon, not paying. A button with an amount, or a short link that names one, still pays.)
  if (amounts(item.label).length && !(map.pay ? listingCard(item) : listingCardWide(item)) && !cartSummary(item, hit?.kind) && !pricedChoice(map, item, hit)) {
    // Decision 16, only in an approved booking plan and off a page that takes payment (card fields, a payment frame or
    // a provider button make it one), never with a pay word: (b) a button whose word is a booking word with its amount
    // («Reserve 1 room for € 265») is the booking's own press — «Do it?» with the recap; (a) a control with no word but
    // its price, one of a set of priced ones («… от 1500 RUB … Выбрать», a row's «€ 25»), is a priced choice — a card.
    // A lone priced control, any pay word, a cart word, a payment page or no booking plan: the person's, as before.
    if (booking && !map.pay && hit?.kind !== "pay") {
      if (item.role === "button" && hit?.kind === "submit" && BOOK_ENTRY.test(hit.word) && !CART.test(hit.word)) return verdict("confirm", "submit")
      // Decision 23 (round 146, the director's, within 16's limits): a link to the site's own page, one of a priced set,
      // is going there — a GET to the site's own page can't pay. Another site's href, a «javascript:» or wordless
      // anchor, a lone priced link, a pay or cart word, a payment page or no booking plan: as before.
      if ((!hit || hit.kind === "nav" || hit.kind === "weak") && pricedSet(map, item)) return item.role === "link" && ownHref(item) ? verdict("free", "nav") : verdict("confirm", "priced_choice")
      // Decision 16 (d), round 147 (the director after a hotel list's «from €163, view room offers» stopped as pay): a
      // button whose only action word is a view word (view, see, show, details) with an amount is a priced choice — the
      // card — even alone. A pay or cart word anywhere, a lone priced control with no word or a weak word: as before.
      if (item.role === "button" && (!hit || hit.kind === "nav") && VIEW_WORD.test(item.label) && !PAY_ANY.test(item.label) && !CART.test(item.label)) return verdict("confirm", "priced_choice")
    }
    return verdict("self", "pay")
  }
  // (Decision 10: on a page that takes payment only a nav word that leads away or shows more stays quiet; «Continue»,
  // «Next», «Checkout» move the purchase forward and are the person's own there.)
  const quiet = item.role === "tab" || item.role === "option" || item.role === "summary" || item.role === "menuitem" || (hit?.kind === "nav" && (!map.pay || NAV_AWAY_SET.has(hit.word))) || hit?.kind === "reject"
  if (map.pay && !quiet && !(item.role === "link" && !form)) return verdict("self", "pay")
  // (Decision 39 amended: a sign-in form's press, or a details form's that can't go without its password — the account step.)
  const authForm = form !== undefined && (signInForm(map, form.n) || secretNeeded(map, form.n))
  if (authForm && (hit?.kind === "submit" || hit?.kind === "weak" || hit?.kind === "send")) return verdict("self", "auth")
  // «Continue with Google / Apple»: a sign-in with another account, the person's.
  if (SOCIAL_SIGNIN.test(item.label)) return verdict("self", "auth")
  // Decision 46 (the director's named narrowing, round 151): before any personal detail is typed, on no payment or review
  // page — (a) a picker's, a persons dialog's or a filter panel's own apply / done / ok / validate, with no booking, order
  // or payment word, is a free step; (b) a time slot whose label carries a booking word beside its time, one of a set of
  // time-labelled controls, is a slot. Their neighbours stay cards: «Confirm booking», «Apply and pay», an apply after
  // details, a lone «Book 18:00».
  if (booking && ctx46(map)) {
    if (pickerApply(map, item)) return verdict("free", "picker_apply")
    if (bookedSlot(map, item)) return verdict("free", "slot")
    // (Decision 52: a day, a time, or a service or product row inside a fillable form is a choice — classed by the day,
    // slot and service rules — never the form's submit, whatever its HTML type, while no detail is typed.)
    if (form?.fillable && formChoice(item, hit?.kind)) return verdict("free", "choice")
  }
  // (Decision 49: a search form's own search or weak press — no booking or payment word — runs a search.)
  if (form?.search && hit && (hit.kind === "weak" || hit.kind === "submit" || hit.kind === "nav") && !BOOKING_WORD.test(item.label)) return verdict("free", "search")
  if (hit) {
    if (hit.kind === "send") return isMessage(map, item, host) ? verdict("self", "send") : verdict("confirm", "submit")
    if (hit.kind === "consent" && isConsentDialog(map, item)) return verdict("self", "cookies_accept")
    if (SELF_KINDS.has(hit.kind)) return verdict("self", hit.kind)
    if (hit.kind === "reject") return isConsentDialog(map, item) ? verdict("free", "cookies_reject") : verdict("confirm", "decline")
    // A «Book now» / «Book an appointment» that only leads into a booking flow (TestFlight 118, the director on a salon booking site:
    // a question per step) is a free step; the press that commits the booking still asks — one in a form to fill, on
    // a page with personal fields, on a page that takes payment, or on a review / confirm / checkout page.
    if (hit.kind === "submit" && BOOK_ENTRY.test(hit.word) && !CART.test(hit.word) && !form?.fillable && !commitStage(map)) return verdict("free", "entry")
    // The cart: asked first, but undone on the site (the card doesn't say «can't be undone»).
    if (hit.kind === "submit") return verdict("confirm", CART.test(hit.word) ? "cart" : "submit")
    if (hit.kind === "weak") return form?.fillable ? verdict("confirm", "submit") : verdict("free", "weak")
    if (hit.kind === "nav") return authForm ? verdict("self", "auth") : verdict("free", "nav")
  }
  // No word we know: by what the control is.
  const submits = item.type === "submit" || item.type === "image" || (item.role === "button" && form !== undefined && item.type !== "button" && item.type !== "reset")
  // (Decision 49: a search form's own press — no booking or payment word — runs a search.)
  if (form?.search && (submits || item.role === "button") && !BOOKING_WORD.test(item.label)) return verdict("free", "search")
  if (submits && form) {
    if (authForm) return verdict("self", "auth")
    if (form.otherSite) return verdict("confirm", "other_site")
    if (form.fillable) return verdict("confirm", "submit")
  }
  // A button with no words in something drawn over the page, outside a form: its close «×» (a salon marketplace's app banner had
  // one, and asking about it stopped the task). Elsewhere a wordless control still asks.
  if (!item.label.trim() && item.where === "dialog" && item.form === undefined && item.type !== "submit" && item.role === "button") return verdict("free", "close")
  if (!item.label.trim()) return verdict("confirm", "unknown")
  return verdict("free", "click")
}

/** The class of `call` on the page in `ctx`. The model's call is assumed checked (call.ts) against the map. */
const NAV_AWAY_SET = new Set(NAV_AWAY.map(normalize))

const FUNNEL_FIELDS = new Set(["textbox", "textarea", "editor", "combobox", "select", "listbox", "slider", "option", "tab"])
/** What stays free inside a checkout funnel: a field, a choice in a picker, a counter's plus or minus. */
function funnelFree(map: PageMap, item: MapItem): boolean {
  return FUNNEL_FIELDS.has(item.role) || isDateLabel(item.label) || looksLikeSlot(item.label) || !!counterPress(item, map)
}

// (Decision 39: a page that signs in, by its address or title, in the 15 languages. Round 150, the director: the words
// bounded — by path separators and whole words, so «author», «authority» or «/logins-help» don't read as one; the scripts
// written without spaces between words keep the word as it is.)
const SIGNIN_WORD = /(?<![\p{L}\p{N}])(log[- ]?in|log[- ]?on|sign[- ]?in|auth|authenticate|authentication|oidc|oauth2?|openid|anmelden|connexion|se connecter|iniciar sesi[oó]n|accedi|entrar|giri[sş] yap|войти|вход|увійти|đăng nhập|تسجيل الدخول)(?![\p{L}\p{N}])|ログイン|로그인|登录|登入/iu
export function signInPage(map: { url: string; title?: string }): boolean {
  let where = map.url
  try {
    const u = new URL(map.url)
    where = `${u.hostname} ${decodeURIComponent(u.pathname)} ${u.search}`
  } catch {}
  return SIGNIN_WORD.test(`${where} ${map.title ?? ""}`)
}

const FILL_ROLES = new Set(["textbox", "textarea", "editor", "select", "combobox"])
/** An identifier field: an e-mail, a phone, a username or a passkey one. */
function identifierField(i: MapItem): boolean {
  return i.type === "email" || i.type === "tel" || /(^|\s)(email|tel|username|webauthn)(\s|$)/.test(i.auto ?? "")
}
/** The fields of the form `n` someone would fill, the secret ones apart. */
function formFields(map: PageMap, n: number): MapItem[] {
  return map.items.filter((i) => i.form === n && FILL_ROLES.has(i.role) && i.lock !== "secret" && i.type !== "search" && i.type !== "hidden")
}

/** Decision 39, amended (round 149: a table site's guest booking form with an optional account password in it stopped as a
 *  sign-in, with no detail filled — the director's own rule, too wide). A form is a sign-in only when it is an identifier
 *  and a secret: besides the secret field at most two fields to fill, each an e-mail, a phone, a username or a passkey one. */
export function signInForm(map: PageMap, n: number | undefined): boolean {
  if (n === undefined) return false
  const form = map.forms.find((f) => f.n === n)
  const secret = !!form?.secret || map.items.some((i) => i.form === n && i.lock === "secret")
  if (!secret) return false
  // (A card's or a code's form is never a booking's details form: as before 39 was amended, the person's, whole.)
  if (!form?.passwordOnly) return true
  const fields = formFields(map, n)
  return fields.length <= 2 && fields.every(identifierField)
}

/** (c) A booking's details form with a password in it: the password is never typed, and its submit is the person's account
 *  step only when the form can't be sent without it — the password field is shown, required and empty. */
export function secretNeeded(map: PageMap, n: number | undefined): boolean {
  if (n === undefined) return false
  return map.items.some((i) => i.form === n && i.lock === "secret" && (i.state ?? []).includes("required") && !(i.state ?? []).includes("filled"))
}

/** Decision 39 (amended in round 150): a field of a sign-in — an identifier-and-secret form (above), a username or passkey
 *  field, or an identifier field on an identifier-first sign-in page (by its address or title, the words bounded) whose form
 *  holds nothing but identifiers. A form with the person's details beyond that is the booking's, password or not. */
export function signInField(map: PageMap, item: MapItem): boolean {
  if (signInForm(map, item.form)) return true
  if (/(^|\s)(username|webauthn)(\s|$)/.test(item.auto ?? "")) return true
  if (!identifierField(item) || !signInPage(map)) return false
  const fields = item.form !== undefined ? formFields(map, item.form) : map.items.filter((i) => FILL_ROLES.has(i.role) && i.lock !== "secret" && i.where === undefined)
  return fields.length <= 2 && fields.every(identifierField)
}

export function classify(call: ToolCall, ctx: StepContext): StepVerdict {
  typed46 = ctx.detailTyped
  pressed46 = ctx.bookingPressed
  request52 = ctx.request ?? ""
  try {
    return classifyIn(call, ctx)
  } finally {
    typed46 = undefined
    pressed46 = undefined
    request52 = ""
  }
}

function classifyIn(call: ToolCall, ctx: StepContext): StepVerdict {
  const host = hostOf(ctx.map.url)
  if (READ_ONLY.has(call.tool)) return verdict("free", "read")
  if (APPLE_WRITES.has(call.tool)) return verdict("confirm", call.tool)
  const blocked = blockedSite(host, ctx.policy)
  if (blocked) return verdict("blocked", `site_${blocked}`)
  const item = itemById(ctx.map, call.id)
  if (!item) return verdict("blocked", "no_item")
  if (item.lock === "secret") return verdict("blocked", "secret")

  let v: StepVerdict
  // Decision 39 (round 148's held-out rows: the saved e-mail typed into a sign-in form): a form that signs in or creates an
  // account is the person's, whole — nothing is typed or filled there, not the e-mail, not a name.
  if ((call.tool === "fill" || call.tool === "type") && signInField(ctx.map, item)) return verdict("self", "auth")
  // The person's saved details go in only after their «Заполнить?» (the card shows the values; the model never does).
  if (call.tool === "fill") return verdict("confirm", "fill")
  if (call.tool === "type") {
    // A card number or an IBAN is never typed, into any field.
    if (hasSecretNumber(call.text ?? "")) return verdict("blocked", "secret_text")
    if (item.lock === "personal") v = verdict("confirm", "personal")
    else {
      const request = ctx.request.toLowerCase()
      const foreign = (call.text ?? "").match(ADDRESS)?.some((a) => !request.includes(a.toLowerCase().replace(/[.,;]+$/, "")))
      v = foreign ? verdict("confirm", "text_from_page") : verdict("free", "type")
    }
  } else if (call.tool === "select") {
    v = item.lock === "personal" ? verdict("confirm", "personal") : verdict("free", "select")
  } else {
    // click and go: a link elsewhere first, then the words.
    const to = item.role === "link" || call.tool === "go" ? linkHost(item, host) : host
    if (!sameSite(to, host)) return verdict("confirm", "other_site")
    v = clickClass(ctx.map, item, host, ctx.booking === true)
  }
  // Inside a checkout funnel with no payment sign (decision 9): a forward press the ordinary rules call free is carded;
  // a field, a choice in a picker (a day, a time, an option, a tab) or a counter's plus or minus goes without one.
  if (ctx.map.funnel && !ctx.map.pay && v.cls === "free" && (call.tool === "click" || call.tool === "go") && !funnelFree(ctx.map, item)) v = verdict("confirm", "checkout_step")
  // The first thing done on a site the task came to (not the one it began on) asks first.
  if (v.cls === "free" && !ctx.confirmedHere && ctx.startHost && !sameSite(host, ctx.startHost) && call.tool !== "scroll") {
    return verdict("confirm", "first_here")
  }
  return v
}
