// Composes App Store screenshots from the raw UI captures made by capture.mjs.
//   node tools/store/compose.mjs <rawDir> <outDir> <lang:en|ru>
// Output: <outDir>/{iphone,ipad,mac}/NN-name.png + strip.png (all screens side by side, for review).
//
// Every set is laid out as one wide "panorama": the background gradient and the
// flowing brand ribbon run continuously across the screens, so neighbouring
// screenshots join up in the App Store carousel. Each screen is rendered on its
// own with the panorama shifted by -index × width.
import { chromium } from "playwright"
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

// CF_ROOT lets the script run from a folder that has Playwright installed.
const root = process.env.CF_ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), "../..")
// set: "main" (the product page), "notes" (the custom product page for note-takers), or a product page
// optimization test: "ask", "google", "chat" (each leads with another hook; iPhone and iPad only).
const [rawArg, outArg, lang = "en", set = "main"] = process.argv.slice(2)
const RAW = resolve(rawArg)
const OUT = resolve(outArg)
const TMP = join(OUT, ".tmp")
mkdirSync(TMP, { recursive: true })
const file = (p) => pathToFileURL(p).href
const APP_ICON = file(join(root, "ContextFlow/Shared (App)/Assets.xcassets/AppIcon.appiconset/icon-ios-1024.png"))
const EXT_ICON = file(join(root, "extension/icons/icon-128.png"))

// ------------------------------------------------------------------- copy

// Captions: two short lines, action + outcome; each claim is visible in the shot below it.
const COPY_ALL = {
  en: {
    summary: ["Summarize any", "page in Safari"],
    google: ["Google answers", "with sources"],
    select: ["Select text,", "get answers"],
    chat: ["Compare pages", "in one chat"],
    notes: ["Keep notes", "right in the chat"],
    translate: ["Translate", "foreign pages"],
    cppHero: ["Notes on any page,", "right in Safari"],
    cppPages: ["Every note keeps", "its page"],
    cppRecall: ["Ask AI about all", "you've collected"],
    cppShare: ["Send it to", "your notes app"],
    cppGoogle: ["Fresh facts", "with sources"],
    askHero: ["Ask this page", "anything"],
    googleHero: ["Fresh answers", "from Google"],
    chatHero: ["One chat for", "all your tabs"],
    hero: ["Summarize any", "page in Safari"],
    follows: ["One chat follows", "you page to page"],
    sync: ["One chat on", "iPhone, iPad, Mac"],
    selAsk: ["Select text, ask", "or save a note"],
    appChat: ["All your chats,", "in the app too"],
    find: ["Find any chat", "by word or tag"],
    pro: ["Pro: ask about", "videos and PDFs"],
    cppPdf: ["Pro: ask about", "PDFs in Safari"],
    shopAsk: ["Worth buying?", "Ask before you pay"],
    shopReviews: ["What the reviews", "really say"],
    shopSel: ["Select a spec,", "ask why it matters"],
    fill: ["Templates fill in", "names and dates"],
    watch: ["Know when the", "price changes"],
    copied: ["Paste what you", "copied, anywhere"],
    remind: ["Remind me about", "this page"],
    pins: ["Pin and highlight", "what matters"],
    organize: ["Pro: suggests", "where it belongs"],
    organize25: ["Suggests where", "it belongs"],
    videos25: ["Ask about", "videos and PDFs"],
    qiButton: "The ContextFlow button by any field",
    qiShortcut: "⌃⇧V in any field",
    v26Similar: ["Cheaper options,", "every link checked"],
    // 2.7: the custom page for people moving to Safari (English only; the browser they leave is never named).
    arcAsk: ["AI on the page,", "right in Safari"],
    arcKeys: ["The key points", "of any page"],
    arcWeb: ["Ask the web, get", "answers with sources"],
    v26Organize: ["Chats that keep", "themselves in order"],
    v26Listen: ["Listen to any page", "or answer"],
    v26AskChats: ["Ask all your chats", "at once"],
    v26Chips: ["Select text for", "quick actions"],
    v26Remind: ["A reminder with", "your own note"],
    // 2.7: the version's new screens.
    v27Translate: ["Translate the page", "right where it is"],
    v27Links: "Links still work",
    v27Spaces: ["Work, home, shopping:", "a space for each"],
    v27Match: "Opens the chat that fits the page",
    cut27: "Cut text lands here too",
    v28Agent: ["Tell it what to do,", "it books, you confirm"],
    v28Stops: "Stops before you pay",
    v27Side: "Left or right: drag it there",
    v27Check: ["Check and rewrite", "with the page in mind"],
    v27Underlines: "Pro: underlines as you type",
    v27Calendar: ["Add it to Calendar", "or Reminders"],
    v27Snapshot: ["Notes with a picture", "of the page"],
    v27Whole: "Whole page in Pro",
    v27Collections: ["Everything for one task,", "sorted for you"],
    v27Compare: "Pro: compare and sum up",
    guideHost: "viajardespacio.es",
    v26Search: ["Find a chat by", "what it was about"],
    v26Pick: ["Cheaper, newer,", "in stock: you pick"],
    v26WatchNote: ["Watch a price with", "your own note"],
    v26Foreign: ["Read any language", "in yours"],
    v26Translate: ["Translate just", "the part you need"],
    v26Explain: ["Jargon, explained", "in plain words"],
    v26Media: ["Ask about", "PDFs and videos"],
    v26Watching: ["Every price you watch,", "in one list"],
    v26LockScreen: "Keeps playing with the screen locked",
    v26Langs: "100+ languages",
    v26Checked: "Each link opened and checked",
    v26Undo: "One tap to move, Undo to put back",
    ppoPrice: ["Know when", "a price drops"],
    ppoCopies: ["Your last 5 copies", "in any Safari field"],
    ppoSelect: ["Select text,", "get an answer"],
    ppoGoogle: ["Google answers", "with sources"],
    ppoDevices: ["Same chats on", "iPhone, iPad, Mac"],
    ppoLater: ["Come back to", "a page later"],
    ppoMedia: ["Ask about", "videos and PDFs"],
    bannerTitle: "Changed: Price",
    bannerBody: "Now: $99",
    bannerTime: "now",
    erased: "Erased after 24 hours",
    alsoStock: "Also stock and dates",
    mailHost: "mail.northwind.studio",
    shop25Host: "soundhouse.store",
    shopHost: "soundhaus.com",
    reportHost: "northwind.com",
    syncedIcloud: "Synced through iCloud",
    askChat: "Ask or add a note",
    transcript: "Answers from the transcript",
    freeNotes: "Notes are free, no limits",
    wholeChat: "Whole chat: notes + pages",
    withLinks: "With links and sources",
    backToPage: "Tap a page to go back",
    free: "5 free answers a day",
    nosignup: "No sign-up needed",
    langs: "Русский → English",
    context: "Keeps context across sites",
    synced: "On all your devices",
    shortcut: "⌃⇧E opens the panel",
    host: "weeklyreview.com",
    host2: "techledger.com",
    foreignHost: "delovoyobzor.ru"
  },
  ru: {
    summary: ["Перескажет", "любую страницу"],
    google: ["Ответы Google", "с источниками"],
    select: ["Выделите текст", "и спросите"],
    chat: ["Сравнит статьи", "в одном чате"],
    notes: ["Заметки", "прямо в чате"],
    translate: ["Переведёт", "на русский"],
    cppHero: ["Заметки на любой", "странице в Safari"],
    cppPages: ["Каждая заметка", "помнит страницу"],
    cppRecall: ["Спросите ИИ", "по всем заметкам"],
    cppShare: ["Отправьте", "в свой заметочник"],
    cppGoogle: ["Свежие факты", "с источниками"],
    askHero: ["Задайте странице", "любой вопрос"],
    googleHero: ["Свежие ответы", "из Google"],
    chatHero: ["Один чат", "на все вкладки"],
    hero: ["Пересказ страницы", "прямо в Safari"],
    follows: ["Чат идёт с вами", "по всем сайтам"],
    sync: ["Один чат на всех", "ваших устройствах"],
    selAsk: ["Выделите текст:", "вопрос или заметка"],
    appChat: ["Все чаты —", "и в приложении"],
    find: ["Найдёте любой чат", "по слову или тегу"],
    pro: ["Pro: вопросы", "к видео и PDF"],
    cppPdf: ["Pro: вопросы", "к PDF в Safari"],
    shopAsk: ["Стоит ли брать?", "Спросите до покупки"],
    shopReviews: ["Что на самом деле", "пишут в отзывах"],
    shopSel: ["Выделите характеристику", "и спросите"],
    fill: ["Шаблон сам впишет", "имя и дату"],
    watch: ["Узнаете, когда", "изменится цена"],
    copied: ["Скопированное —", "в любое поле"],
    remind: ["Напомнит", "об этой странице"],
    pins: ["Закрепите и", "отметьте главное"],
    organize: ["Pro: подскажет,", "куда это отнести"],
    organize25: ["Подскажет, куда", "это отнести"],
    videos25: ["Вопросы", "к видео и PDF"],
    qiButton: "Кнопка ContextFlow у любого поля",
    qiShortcut: "⌃⇧V в любом поле",
    v26Similar: ["Найдёт дешевле", "и проверит ссылки"],
    v26Organize: ["Чаты сами", "наводят порядок"],
    v26Listen: ["Слушайте страницу", "или ответ"],
    v26AskChats: ["Спросите сразу", "все свои чаты"],
    v26Chips: ["Быстрые действия", "у выделенного"],
    v26Remind: ["Напоминание", "с вашей заметкой"],
    v27Translate: ["Перевод прямо", "на странице"],
    v27Links: "Ссылки работают",
    v27Spaces: ["Работа, дом, покупки:", "свои пространства"],
    v27Match: "Откроет подходящий чат",
    cut27: "И вырезанное тоже",
    v28Agent: ["Скажите, что сделать,", "забронирует, вы подтвердите"],
    v28Stops: "Остановится перед оплатой",
    v27Side: "Слева или справа — перетащите",
    v27Check: ["Проверит и перепишет", "с учётом страницы"],
    v27Underlines: "Pro: подчеркнёт ошибки на ходу",
    v27Calendar: ["Сразу в Календарь", "или Напоминания"],
    v27Snapshot: ["Заметка со снимком", "страницы"],
    v27Whole: "Страница целиком — в Pro",
    v27Collections: ["Всё для одной задачи,", "разложено само"],
    v27Compare: "Pro: сравнение и сводка",
    guideHost: "viajardespacio.es",
    v26Search: ["Найдёт чат", "по смыслу"],
    v26Pick: ["Дешевле, новее,", "в наличии — на выбор"],
    v26WatchNote: ["Следите за ценой", "со своей заметкой"],
    v26Foreign: ["Любой язык —", "по-русски"],
    v26Translate: ["Переведёт только", "нужный кусок"],
    v26Explain: ["Сложное —", "простыми словами"],
    v26Media: ["Вопросы", "к PDF и видео"],
    v26Watching: ["Все слежения", "в одном списке"],
    v26LockScreen: "Играет и при заблокированном экране",
    v26Langs: "Больше 100 языков",
    v26Checked: "Каждая ссылка открыта и проверена",
    v26Undo: "Одно касание — перенос, «Отменить» — назад",
    ppoPrice: ["Узнаете, когда", "цена упадёт"],
    ppoCopies: ["Последние 5 копий", "в любом поле Safari"],
    ppoSelect: ["Выделите текст —", "получите ответ"],
    ppoGoogle: ["Ответы Google", "с источниками"],
    ppoDevices: ["Одни чаты на", "iPhone, iPad и Mac"],
    ppoLater: ["Вернитесь", "к странице позже"],
    ppoMedia: ["Вопросы", "к видео и PDF"],
    bannerTitle: "Изменилось: Цена",
    bannerBody: "Сейчас: 10 990 ₽",
    bannerTime: "сейчас",
    erased: "Стирается через 24 часа",
    alsoStock: "А ещё наличие и даты",
    mailHost: "mail.sevveter.studio",
    shop25Host: "zvukodom.store",
    shopHost: "zvukodom.ru",
    reportHost: "norvind.ru",
    syncedIcloud: "Синхронизация через iCloud",
    askChat: "Вопрос или заметка к чату",
    transcript: "Ответ по расшифровке видео",
    freeNotes: "Заметки — бесплатно и без лимитов",
    wholeChat: "«Весь чат»: заметки и страницы",
    withLinks: "Со ссылками и источниками",
    backToPage: "Нажмите — и вы снова на странице",
    free: "5 бесплатных ответов в день",
    nosignup: "Без регистрации",
    langs: "English → Русский",
    context: "Помнит контекст между сайтами",
    synced: "На всех ваших устройствах",
    shortcut: "⌃⇧E — открыть панель",
    host: "delovoyobzor.ru",
    host2: "tehrynok.ru",
    foreignHost: "weeklyreview.com"
  },
  // 2.7: the first three screens (summary, translation, Find similar) in the live ads' languages; English for the rest.
  de: { hero: ["Jede Seite in Safari", "zusammenfassen"], nosignup: "Ohne Anmeldung", v27Translate: ["Die ganze Seite", "direkt übersetzen"],
    v27Links: "Links funktionieren weiter", v26Similar: ["Günstigere Optionen,", "jeder Link geprüft"] },
  fr: { hero: ["Résumez n'importe quelle", "page dans Safari"], nosignup: "Sans inscription", v27Translate: ["Traduisez la page", "sans la quitter"],
    v27Links: "Les liens fonctionnent toujours", v26Similar: ["Moins cher,", "chaque lien vérifié"] },
  it: { hero: ["Riassumi qualsiasi", "pagina in Safari"], nosignup: "Senza registrazione", v27Translate: ["Traduci la pagina", "senza lasciarla"],
    v27Links: "I link funzionano ancora", v26Similar: ["Più economico,", "ogni link verificato"] },
  es: { hero: ["Resume cualquier", "página en Safari"], nosignup: "Sin registro", v27Translate: ["Traduce la página", "sin salir de ella"],
    v27Links: "Los enlaces siguen funcionando", v26Similar: ["Opciones más baratas,", "cada enlace comprobado"], guideHost: "slowtravel.com" },
  tr: { hero: ["Safari'de her sayfayı", "özetleyin"], nosignup: "Kayıt gerekmez", v27Translate: ["Sayfayı olduğu yerde", "çevirin"],
    v27Links: "Bağlantılar çalışmaya devam eder", v26Similar: ["Daha ucuz seçenekler,", "her bağlantı kontrol edildi"] },
  ar: {"hero": ["لخّص أي صفحة", "في Safari"], "nosignup": "دون تسجيل", "v27Translate": ["ترجم الصفحة", "دون مغادرتها"], "v27Links": "الروابط تبقى فعّالة", "v26Similar": ["بدائل أرخص،", "مع فحص كل رابط"]},
  ja: {"hero": ["Safariで", "どのページも要約"], "nosignup": "登録不要", "v27Translate": ["今見ているページを", "その場で翻訳"], "v27Links": "リンクもそのまま使える", "v26Similar": ["より安い選択肢、", "全リンク確認済み"]},
  ko: {"hero": ["Safari에서", "어떤 페이지든 요약"], "nosignup": "회원가입 없이", "v27Translate": ["보고 있는 페이지를", "그 자리에서 번역"], "v27Links": "링크도 그대로 작동", "v26Similar": ["더 저렴한 선택지,", "모든 링크 확인 완료"]},
  pt_BR: {"hero": ["Resuma qualquer", "página no Safari"], "nosignup": "Sem cadastro", "v27Translate": ["Traduza a página", "sem sair dela"], "v27Links": "Links seguem funcionando", "v26Similar": ["Opções mais baratas,", "cada link verificado"]},
  uk: {"hero": ["Підсумуйте будь-яку", "сторінку в Safari"], "nosignup": "Без реєстрації", "v27Translate": ["Перекладіть сторінку", "не залишаючи її"], "v27Links": "Посилання й далі працюють", "v26Similar": ["Дешевші варіанти,", "усі посилання перевірено"]},
  vi: {"hero": ["Tóm tắt mọi trang", "ngay trong Safari"], "nosignup": "Không cần đăng ký", "v27Translate": ["Dịch trang web", "ngay tại chỗ"], "v27Links": "Liên kết vẫn hoạt động", "v26Similar": ["Lựa chọn rẻ hơn,", "kiểm tra từng liên kết"]},
  zh_CN: {"hero": ["在 Safari 中", "总结任何网页"], "nosignup": "无需注册", "v27Translate": ["直接在网页上", "翻译整个页面"], "v27Links": "链接照样能点", "v26Similar": ["更便宜的选择，", "每个链接都已检查"]},
  zh_TW: { hero: ["在 Safari 中", "摘要任何網頁"], nosignup: "無需註冊", v27Translate: ["直接在網頁上", "翻譯整頁"],
    v27Links: "連結照樣能點", v26Similar: ["更便宜的選擇，", "每個連結都已檢查"] }
}
// The caption page's language: CJK glyphs and Arabic shaping follow it.
// Arabic: the captions and badges read right to left; the device and its Safari stay as drawn.
const RTL_CSS = lang === "ar" ? ".cap, .pill { direction: rtl; } .pill { padding: 20px 20px 20px 38px; }" : ""
const HTML_LANG = { zh_TW: "zh-Hant", zh_CN: "zh-Hans", pt_BR: "pt-BR" }[lang] ?? lang
const BOOKING_HOST = "tabernadolargo.pt"
const COPY = { ...COPY_ALL.en, ...(COPY_ALL[lang] ?? {}) }

// The day on the iPad's status bar: the captures' page dates show today too.
const TODAY = (() => {
  const d = new Date()
  if (lang === "ru") {
    const s = d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" }).replace(",", "")
    return s[0].toUpperCase() + s.slice(1)
  }
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", "")
})()

// ----------------------------------------------------------------- devices

const DEVICES = {
  iphone: { W: 1290, H: 2796, captionTop: 230, captionMax: 1130, captionSize: 124 },
  ipad: { W: 2064, H: 2752, captionTop: 150, captionMax: 1800, captionSize: 150 },
  mac: { W: 2880, H: 1800, captionTop: 105, captionMax: 2500, captionSize: 112, oneLine: true }
}

// Where the captured page lands on the canvas: screen origin, scale, and the
// browser chrome drawn above the page. The iPhone is drawn large and runs off
// the bottom edge so the panel text stays legible in the App Store.
const GEO = {
  iphone: { scale: 0.84, x: (1290 - 1290 * 0.84) / 2, y: 620, top: 162, rawW: 1290 },
  ipad: { scale: 0.78, x: (2064 - 2064 * 0.78) / 2, y: 534, top: 172, rawW: 2064 },
  mac: { scale: 0.9, x: (2880 - 2360 * 0.9) / 2, y: 290, top: 104, rawW: 2360 }
}

// Call-outs magnify the element that proves the caption: `select` lists the
// elements (their union is shown), `mag` the magnification over the device.
const SOURCES = [".cf-sources-title", ".cf-source-list"]
// The 2.4 product page: Safari first, the chat that follows you, the same chat on every device, then
// a selection, notes, the chats in the app, search and tags, Pro (videos and PDFs), Google.
// `app` shots are the ContextFlow app in the simulator; `trio` shows each device's notes capture together.
const TRIO = (k) => ({ name: "devices", trio: { mac: "mac-notes", ipad: "ipad-notes", iphone: "iphone-notes" }, caption: COPY.sync,
  pills: [{ text: COPY.syncedIcloud, icon: "☁︎", ...{ iphone: { x: 50, y: 560 }, ipad: { x: 70, y: 470 }, mac: { x: 110, y: 270 } }[k] }] })
// The 2.5 product page (10 screens, the same on every device), in the owner's order: the most popular first, then
// the most impressive new features, then depth (the first three are what search results show). No Pro on the
// shots (the owner): no "Pro:" in captions, the panel's "Get Pro" hidden. Each caption is what its screen shows.
// Shot 05's plaques on iPhone and iPad: under the field and its button, above the list (tuned to the captures).
const COPIED_PILLS = {
  iphone: [{ text: COPY.qiButton, icon: "✦", right: 50, y: 1300 }, { text: COPY.erased, icon: "⏱", right: 50, y: 1440 }],
  ipad: [{ text: COPY.qiButton, icon: "✦", right: 360, y: 1250 }, { text: COPY.erased, icon: "⏱", right: 360, y: 1420 }]
}
const SETS_25 = Object.fromEntries(["iphone", "ipad", "mac"].map((k) => {
  const P = { iphone: { x: 50, y: 830, x2: { right: 50, y: 970 } }, ipad: { x: 70, y: 2360, x2: { x: 70, y: 2520 } }, mac: { x: 110, y: 1400, x2: { x: 110, y: 1560 } } }[k]
  const at = { x: P.x, y: P.y }
  const mag = (phone, pad, mac) => ({ iphone: phone, ipad: pad, mac }[k])
  return [k, [
    { name: "summary", shot: `${k}-summary`, caption: COPY.hero, icon: k === "iphone",
      pills: [{ text: COPY.nosignup, icon: "✓", ...at }, { text: k === "mac" ? COPY.shortcut : COPY.freeNotes, icon: k === "mac" ? "⌘" : "✎", ...P.x2 }] },
    { name: "fill", shot: `${k}-fill`, caption: COPY.fill, host: COPY.mailHost,
      callout: { select: [".cf-qi-fill-text", ".cf-qi-fill-row"], pad: 10, mag: mag(1.25, 1.6, 1.8), maxW: mag(1190, 1400, 1250) } },
    { name: "watch", shot: `${k}-watch`, caption: COPY.watch, host: COPY.shop25Host,
      callout: { select: [".cf-later-text"], pad: 16, mag: mag(1.45, 1.8, 2.0), maxW: mag(1190, 1400, 1250) },
      pills: [{ text: COPY.alsoStock, icon: "👁", ...at }] },
    { name: "select", shot: `${k}-selask`, caption: COPY.selAsk, callout: { select: [".cf-bubble"], pad: 0, mag: mag(1.4, 1.7, 2.1), maxW: mag(1150, 1300, 1300), radius: mag(16, 16, 12) } },
    // iPhone and iPad: the button by the field hides while its list is open, so a card over the field shows the
    // capture from the moment before (the field and the button), and the plaques sit in the free space between the
    // field and the list. A Mac has no button by the field: the list opens with ⌃⇧V.
    k === "mac"
      ? { name: "copied", shot: `${k}-copied`, caption: COPY.copied, host: COPY.mailHost,
          pills: [{ text: COPY.qiShortcut, icon: "⌨", ...at }, { text: COPY.erased, icon: "⏱", ...P.x2 }] }
      : { name: "copied", shot: `${k}-copied`, caption: COPY.copied, host: COPY.mailHost,
          callout: { from: `${k}-copiedbtn`, select: ["@#reply", ".cf-qi-btn"], pad: 14, mag: mag(1.04, 1.03), maxW: mag(1230, 1900), radius: 14 },
          pills: COPIED_PILLS[k] },
    { name: "remind", shot: `${k}-remind`, caption: COPY.remind,
      callout: { select: [".cf-sheet"], pad: 6, mag: mag(1.15, 1.5, 1.7), maxW: mag(1190, 1400, 1250) } },
    { name: "pins", shot: `${k}-pins`, caption: COPY.pins },
    { name: "videos", shot: `${k}-video`, caption: COPY.videos25, callout: { select: [".cf-used"], pad: 6, mag: mag(2.2, 2.6, 2.6), maxW: mag(760, 900, 900), radius: 14 } },
    { name: "organize", shot: `${k}-organize`, caption: COPY.organize25, second: true,
      callout: { select: [".cf-org"], pad: 10, mag: mag(1.3, 1.7, 1.9), maxW: mag(1190, 1400, 1250) } },
    TRIO(k)
  ]]
}))
const SETS = SETS_25

// Product page test (2.6) against the 2.5 set: the most popular first, Pro shown and labelled, every device whole
// with its Safari bar in view, layouts that vary from screen to screen (centred, to the left or right with a
// magnified card beside it), plaques only under the caption, never over the UI or the caption.
const PPO_GEO = {
  iphone: { scale: 0.72, y: 680, at: { center: 180.6, left: 60, right: 301 } },
  ipad: { scale: 0.73, y: 680, at: { center: 278, left: 110, right: 447 } }
}
const SETS_PPO = Object.fromEntries(["iphone", "ipad"].map((k) => {
  const phone = k === "iphone"
  const G = PPO_GEO[k]
  const geo = (at) => ({ scale: G.scale, x: G.at[at], y: G.y })
  const v = (iphone, ipad) => (phone ? iphone : ipad)
  const card = (select, place, extra = {}) => ({ select, pad: 14, mag: 9, maxW: place.w, place, ...extra })
  return [k, [
    { name: "summary", shot: `${k}-summary`, caption: COPY.hero, icon: phone, geo: geo("center"),
      pills: [{ text: COPY.nosignup, icon: "✓", center: true, y: v(515, 490) }] },
    { name: "price", shot: `${k}-watchpage`, caption: COPY.ppoPrice, host: COPY.shop25Host, geo: geo("center"),
      banner: { title: COPY.bannerTitle, body: COPY.bannerBody, time: COPY.bannerTime, left: v(50, 260), top: v(830, 820), w: v(1190, 1544), font: v(50, 62) } },
    { name: "copies", shot: `${k}-copied5done`, caption: COPY.ppoCopies, host: COPY.mailHost, geo: geo("left"),
      callouts: [card(["all:.cf-qi-row"], { right: 40, top: v(1250, 1250), w: v(1010, 1500) }, { from: `${k}-copied5`, pad: 10 })] },
    { name: "templates", shot: `${k}-fill`, caption: COPY.fill, host: COPY.mailHost, geo: geo("right"),
      callout: { select: [".cf-qi-fill-text", ".cf-qi-fill-row"], pad: 12, mag: v(1.3, 1.7), maxW: v(1190, 1500) } },
    { name: "select", shot: `${k}-selanswer`, caption: COPY.ppoSelect, geo: geo("left"),
      // iPhone: over the page above the panel; iPad: over the page, left of the panel (clear of the answer).
      callouts: [card([".cf-bubble"], phone ? { right: 40, top: 980, w: 1000 } : { left: 60, top: 1250, w: 1100 }, { from: `${k}-selask`, pad: 0, radius: 16 })] },
    { name: "google", shot: `${k}-google`, caption: COPY.ppoGoogle, geo: geo("center"),
      callout: { select: [".cf-sources-title", ".cf-source-list"], pad: 12, mag: v(1.25, 1.7), maxW: v(1190, 1400) } },
    { ...TRIO(k), caption: COPY.ppoDevices },
    { name: "later", shot: `${k}-remind`, caption: COPY.ppoLater, geo: geo("right"),
      callout: { select: [".cf-sheet"], pad: 6, mag: v(1.15, 1.5), maxW: v(1190, 1300) } },
    { name: "pins", shot: `${k}-pins`, caption: COPY.pins, geo: geo("center") },
    { name: "media", shot: `${k}-pdf`, caption: COPY.ppoMedia, pro: true, host: COPY.reportHost, geo: geo("center"),
      // The PDF's chip and the video's (from the lecture page) over the bottom of the answer, clear of the Safari bar.
      callouts: [card([".cf-used"], { left: 40, top: v(2120, 2160), w: v(560, 700) }, { radius: 14 }),
        card([".cf-used"], { right: 40, top: v(2310, 2380), w: v(660, 800) }, { from: `${k}-video`, radius: 14 })] }
  ]]
}))


// 2.6: the version's 10 screens (iPhone, iPad, Mac) and the custom pages' (iPhone, iPad). The most popular first,
// then 2.6's new features; Pro and Ultra labelled over the caption (the owner: show paid features where one picture
// explains them). iPhone and iPad keep the PPO layouts (the whole device with its Safari bar, centred or to one side
// with a magnified card beside it); a Mac's window stays centred under its one-line caption.
const V26 = (k) => {
  const phone = k === "iphone", mac = k === "mac"
  const G = PPO_GEO[k]
  const geo = (at) => (mac ? undefined : { scale: G.scale, x: G.at[at], y: G.y })
  const v = (iphone, ipad, m = ipad) => ({ iphone, ipad, mac: m }[k])
  const card = (select, place, extra = {}) => ({ select, pad: 14, mag: 9, maxW: place.w, place, ...extra })
  const pill = (text, icon, y) => (mac ? [] : [{ text, icon, center: true, y: y ?? v(515, 490) }])
  return {
    summary: { name: "summary", shot: `${k}-summary`, caption: COPY.hero, icon: phone, geo: geo("center"), pills: pill(COPY.nosignup, "✓") },
    similar: { name: "similar", shot: `${k}-similar`, caption: COPY.v26Similar, plan: "Ultra", host: COPY.shop25Host, geo: geo("left"),
      // The selection's chips (a moment earlier) over the page's picture, above the panel.
      callouts: [card([".cf-bubble"], mac ? { left: 560, top: 470, w: 780 } : phone ? { right: 40, top: 900, w: 1000 } : { left: 60, top: 1750, w: 740 }, { from: `${k}-similarchip`, pad: 0, radius: 16 })] },
    pick: { name: "pick", shot: `${k}-similarpick`, caption: COPY.v26Pick, plan: "Ultra", host: COPY.shop25Host, geo: geo("right"),
      callout: { select: [".cf-similar-pick"], pad: 8, mag: v(1.3, 1.7, 1.8), maxW: v(1190, 1400, 1250) } },
    price: { name: "price", shot: `${k}-watchpage`, caption: COPY.ppoPrice, host: COPY.shop25Host, geo: geo("center"),
      banner: { title: COPY.bannerTitle, body: COPY.bannerBody, time: COPY.bannerTime, left: v(50, 260, 1740), top: v(830, 820, 330), w: v(1190, 1544, 1060), font: v(50, 62, 44) } },
    watchnote: { name: "watchnote", shot: `${k}-watchnote`, caption: COPY.v26WatchNote, host: COPY.shop25Host, geo: geo("right"),
      callout: { select: [".cf-watch"], pad: 6, mag: v(1.15, 1.5, 1.7), maxW: v(1190, 1300, 1250) } },
    organize: { name: "organize", shot: `${k}-organize`, caption: COPY.v26Organize, plan: "Pro", second: true, geo: geo("center"),
      callout: { select: [".cf-org"], pad: 10, mag: v(1.3, 1.7, 1.9), maxW: v(1190, 1400, 1250) } },
    listen: { name: "listen", shot: `${k}-${mac ? "listen" : "listenbtn"}`, caption: COPY.v26Listen, plan: "Ultra", geo: geo("center"),
      callout: mac ? { select: [".cf-listen"], pad: 8, mag: 2, maxW: 1300 } : { select: ["[data-cf=listen-row]"], pad: 10, mag: v(1.7, 2.1), maxW: v(1150, 1400) },
      pills: pill(COPY.v26LockScreen, "♪") },
    askchats: { name: "askchats", shot: `${k}-askchats`, caption: COPY.v26AskChats, plan: "Pro", geo: geo("center") },
    search: { name: "search", shot: `${k}-aisearch`, caption: COPY.v26Search, plan: "Pro", geo: geo("center"),
      callout: { select: ["all:.cf-find-why"], pad: 10, mag: v(1.3, 1.6, 1.8), maxW: v(1190, 1400, 1250) } },
    // The selection's chips magnified where they are.
    chips: { name: "chips", shot: `${k}-chips`, caption: COPY.v26Chips, geo: geo("center"),
      callout: { select: [".cf-bubble"], pad: 0, mag: v(1.3, 1.5, 1.6), maxW: v(1190, 1500, 1500), radius: 16 } },
    templates: { name: "templates", shot: `${k}-fill`, caption: COPY.fill, host: COPY.mailHost, geo: geo("right"),
      callout: { select: [".cf-qi-fill-text", ".cf-qi-fill-row"], pad: 12, mag: v(1.3, 1.7, 1.8), maxW: v(1190, 1500, 1250) } },
    copies: { name: "copies", shot: `${k}-copied5done`, caption: COPY.ppoCopies, host: COPY.mailHost, geo: geo("left"),
      callouts: [card(["all:.cf-qi-row"], mac ? { left: 40, top: 600, w: 900 } : { right: 40, top: 1250, w: v(1010, 1500) }, { from: `${k}-copied5`, pad: 10 })] },
    remind: { name: "remind", shot: `${k}-remindnote`, caption: COPY.v26Remind, geo: geo("right"),
      callout: { select: [".cf-sheet"], pad: 6, mag: v(1.15, 1.5, 1.7), maxW: v(1190, 1300, 1250) } },
    google: { name: "google", shot: `${k}-google`, caption: COPY.ppoGoogle, geo: geo("center"),
      callout: { select: [".cf-sources-title", ".cf-source-list"], pad: 12, mag: v(1.25, 1.7, 1.8), maxW: v(1190, 1400, 1250) } },
    media: { name: "media", shot: `${k}-pdf`, caption: COPY.v26Media, plan: "Pro", host: COPY.reportHost, geo: geo("center"),
      callout: { select: [".cf-used"], pad: 6, mag: v(2.2, 2.6, 2.6), maxW: v(760, 900, 900), radius: 14 } },
    pins: { name: "pins", shot: `${k}-pins`, caption: COPY.pins, geo: geo("center") },
    watching: { name: "watching", shot: `${k}-watch`, caption: COPY.v26Watching, host: COPY.shop25Host, geo: geo("center"),
      callout: { select: [".cf-later-text"], pad: 16, mag: v(1.45, 1.8, 2.0), maxW: v(1190, 1400, 1250) } },
    shopask: { name: "shopask", shot: `${k}-shopask`, caption: COPY.shopAsk, host: COPY.shop25Host, geo: geo("center") },
    foreign: { name: "foreign", shot: `${k}-foreign`, caption: COPY.v26Foreign, foreign: true, geo: geo("center") },
    translate: { name: "translate", shot: `${k}-translatesel`, caption: COPY.v26Translate, foreign: true, geo: geo("center") },
    explain: { name: "explain", shot: `${k}-explainsel`, caption: COPY.v26Explain, geo: geo("center") },
    devices: { ...TRIO(k), caption: COPY.ppoDevices }
  }
}
// 2.7: the version's 10 screens. Summary and translation first (the live ads' words), Find similar, then 2.7's new
// features between 2.6's paid ones; a plan's chip only where the feature itself is paid, its paid part otherwise in a
// pill. Spaces on iPad and Mac with the panel on the left (2.7: either side).
const V27 = (k) => {
  const phone = k === "iphone", mac = k === "mac"
  const G = PPO_GEO[k]
  const geo = (at) => (mac ? undefined : { scale: G.scale, x: G.at[at], y: G.y })
  const v = (iphone, ipad, m = ipad) => ({ iphone, ipad, mac: m }[k])
  const pill = (text, icon, y) => (mac ? [] : [{ text, icon, center: true, y: y ?? v(515, 490) }])
  const all = V26(k)
  return {
    summary: all.summary,
    translate: { name: "translate", shot: `${k}-translate`, caption: COPY.v27Translate, host: COPY.guideHost, geo: geo("center"),
      callout: { select: ["@#p1"], pad: 12, mag: v(1.35, 1.6, 2.3), maxW: v(1190, 1400, 1500) }, pills: pill(COPY.v27Links, "🔗") },
    similar: all.similar,
    collections: { name: "collections", shot: `${k}-collections`, caption: COPY.v27Collections, host: COPY.guideHost, geo: geo("center"),
      callout: { select: [".cf-col-table"], pad: 10, mag: v(1.3, 1.6, 1.8), maxW: v(1190, 1300, 1250) }, pills: pill(COPY.v27Compare, "▦") },
    spaces: { name: "spaces", shot: `${k}-spaces`, caption: COPY.v27Spaces, geo: geo("center"),
      callout: { select: ["[role=menu]"], pad: 6, mag: v(1.3, 1.6, 1.8), maxW: v(1190, 1300, 1250) }, pills: pill(phone ? COPY.v27Match : COPY.v27Side, phone ? "↻" : "⇆") },
    check: { name: "check", shot: `${k}-check`, caption: COPY.v27Check, host: COPY.mailHost, geo: geo("center"),
      callout: { select: [".cf-wr"], pad: 6, mag: v(1.2, 1.5, 1.7), maxW: v(1190, 1300, 1250) }, pills: pill(COPY.v27Underlines, "✎") },
    organize: all.organize,
    listen: all.listen,
    calendar: { name: "calendar", shot: `${k}-calendar`, caption: COPY.v27Calendar, host: COPY.guideHost, geo: geo("center"),
      callout: { select: [".cf-add-card"], pad: 6, mag: v(1.2, 1.5, 1.7), maxW: v(1190, 1300, 1250) } },
    snapshot: { name: "snapshot", shot: `${k}-snapshot`, caption: COPY.v27Snapshot, host: COPY.guideHost, geo: geo("center"),
      callout: { select: [".cf-shot-thumb"], pad: 8, mag: v(1.6, 2, 2.2), maxW: v(900, 1100, 1000) }, pills: pill(COPY.v27Whole, "▣") }
  }
}
// 2.8: the agent frame's headline and badge in each language (release28/out/<locale>/scene.json).
const V28_COPY = {
 "en": {
  "v28Agent": [
   "Tell it what to do,",
   "it books, you confirm"
  ],
  "v28Stops": "Stops before you pay"
 },
 "ru": {
  "v28Agent": [
   "Скажите, что сделать,",
   "бронирует он, решаете вы"
  ],
  "v28Stops": "Остановится перед оплатой"
 },
 "de": {
  "v28Agent": [
   "Sag, was zu tun ist,",
   "es bucht, du bestätigst"
  ],
  "v28Stops": "Stoppt vor dem Bezahlen"
 },
 "fr": {
  "v28Agent": [
   "Dites-lui quoi faire,",
   "il réserve, vous validez"
  ],
  "v28Stops": "S’arrête avant de payer"
 },
 "it": {
  "v28Agent": [
   "Digli cosa fare,",
   "prenota, tu confermi"
  ],
  "v28Stops": "Si ferma prima di pagare"
 },
 "es": {
  "v28Agent": [
   "Dile qué hacer,",
   "él reserva, tú confirmas"
  ],
  "v28Stops": "Se detiene antes de pagar"
 },
 "pt_BR": {
  "v28Agent": [
   "Diga o que fazer,",
   "ele reserva, você aprova"
  ],
  "v28Stops": "Ele para antes de pagar"
 },
 "tr": {
  "v28Agent": [
   "Ne yapacağını söyleyin,",
   "ayırtsın, siz onaylayın"
  ],
  "v28Stops": "Ödemeden önce durur"
 },
 "uk": {
  "v28Agent": [
   "Скажіть, що зробити,",
   "бронює він, вирішуєте ви"
  ],
  "v28Stops": "Зупиняється перед оплатою"
 },
 "vi": {
  "v28Agent": [
   "Bạn nói cần làm gì,",
   "nó đặt, bạn xác nhận"
  ],
  "v28Stops": "Dừng trước khi trả tiền"
 },
 "ar": {
  "v28Agent": [
   "قل له ماذا يفعل،",
   "هو يحجز وأنت تؤكّد"
  ],
  "v28Stops": "يتوقف قبل الدفع"
 },
 "ja": {
  "v28Agent": [
   "やることを伝えるだけ",
   "予約して、確定はあなた"
  ],
  "v28Stops": "支払いの前で止まります"
 },
 "ko": {
  "v28Agent": [
   "할 일을 말하면",
   "예약하고, 확정은 내가"
  ],
  "v28Stops": "결제 전에 멈춰요"
 },
 "zh_CN": {
  "v28Agent": [
   "说出要做的事",
   "它来预订，你来确认"
  ],
  "v28Stops": "付款前会停下"
 },
 "zh_TW": {
  "v28Agent": [
   "說出要做的事",
   "它來預訂，你來確認"
  ],
  "v28Stops": "付款前會停下"
 }
}
// 2.8: the agent («Do», Pro) on a restaurant's booking page: the finished task (its steps folded) over the booked page
// in the phone, the plan card («Start the agent: Now | Later, with a reminder») beside it. VARIANT=a: the plan card in the
// phone instead, the finished task over the page.
const V28 = (k) => {
  const phone = k === "iphone", mac = k === "mac"
  const G = PPO_GEO[k]
  const geo = (at) => (mac ? undefined : { scale: G.scale, x: G.at[at], y: G.y })
  const v = (iphone, ipad, m = ipad) => ({ iphone, ipad, mac: m }[k])
  const pill = (text, icon, y) => (mac ? [] : [{ text, icon, center: true, y: y ?? v(515, 490) }])
  const done = (place) => ({ select: [".cf-agent"], pad: 8, mag: 9, maxW: place.w, place, from: `${k}-agentdone` })
  const plan = (place) => ({ select: [".cf-agent-plan"], pad: 8, mag: 9, maxW: place.w, place, from: `${k}-agentplan` })
  const a = { name: "agent", shot: `${k}-agentplan`, caption: (V28_COPY[lang] ?? V28_COPY.en).v28Agent, plan: "Pro", host: BOOKING_HOST, geo: geo("center"), pills: pill((V28_COPY[lang] ?? V28_COPY.en).v28Stops, "✋"),
    callouts: [{ select: [".cf-agent-plan"], pad: 6, mag: v(1.15, 1.45, 1.6), maxW: v(1150, 1250, 1150) },
      done(v({ left: 50, top: 640, w: 760 }, { left: 80, top: 620, w: 900 }, { left: 60, top: 300, w: 820 }))] }
  const b = { name: "agent", shot: `${k}-agentdone`, caption: (V28_COPY[lang] ?? V28_COPY.en).v28Agent, plan: "Pro", host: BOOKING_HOST, geo: geo("center"), pills: pill((V28_COPY[lang] ?? V28_COPY.en).v28Stops, "✋"),
    callouts: [plan(v({ right: 40, top: 1560, w: 900 }, { right: 60, top: 1500, w: 1000 }, { left: 700, top: 700, w: 960 }))] }
  return { agent: process.env.VARIANT === "a" ? a : b }
}
const SETS_V28 = Object.fromEntries(["iphone", "ipad", "mac"].map((k) => [k, [V28(k).agent]]))
const V27_ORDER = ["summary", "translate", "similar", "collections", "spaces", "check", "organize", "listen", "calendar", "snapshot"]
const SETS_V27 = Object.fromEntries(["iphone", "ipad", "mac"].map((k) => [k, V27_ORDER.map((n) => V27(k)[n])]))
// The localized first three (the ads' markets), iPhone and iPad.
const SETS_V27_FIRST = Object.fromEntries(["iphone", "ipad", "mac"].map((k) => [k, V27_ORDER.slice(0, 3).map((n) => V27(k)[n])]))

// 2.7: the page for people moving to Safari. Ask the page first (the app's icon and "No sign-up needed", as on the
// version's first screen), then the summary's key points, web answers with sources, the same chats everywhere,
// Find similar.
const ARC27 = (k) => {
  const phone = k === "iphone"
  const G = PPO_GEO[k]
  const geo = (at) => ({ scale: G.scale, x: G.at[at], y: G.y })
  const v = (iphone, ipad) => (phone ? iphone : ipad)
  const all = V26(k)
  return {
    askpage: { name: "askpage", shot: `${k}-askpage`, caption: COPY.arcAsk, icon: phone, geo: geo("center"), pills: [{ text: COPY.nosignup, icon: "✓", center: true, y: v(515, 490) }],
      callout: { select: [".cf-msg.user", ".cf-msg.ai"], clip: CLIP27[k].ask, pad: 10, mag: v(1.3, 1.6), maxW: v(1190, 1400) } },
    keypoints: { name: "keypoints", shot: `${k}-keypoints`, caption: COPY.arcKeys, geo: geo("right"),
      callout: { select: [".cf-msg.ai"], clip: CLIP27[k].keys, pad: 10, mag: v(1.3, 1.6), maxW: v(1190, 1400) } },
    web: { ...all.google, name: "web", caption: COPY.arcWeb },
    devices: all.devices,
    similar: all.similar
  }
}
// Where the magnified card stops (CSS px of the capture): the question and the answer's first lines; the summary's
// "In short" and first points.
const CLIP27 = { iphone: { ask: [328, 602], keys: [0, 600] }, ipad: { ask: [155, 450], keys: [0, 450] } }
const V26_ORDER = ["summary", "similar", "price", "organize", "listen", "askchats", "chips", "templates", "remind", "devices"]
const SETS_V26 = Object.fromEntries(["iphone", "ipad", "mac"].map((k) => [k, V26_ORDER.map((n) => V26(k)[n])]))
// Custom product pages (iPhone and iPad), one audience each.
const CPP26 = {
  "cpp-shop": ["similar", "pick", "price", "watchnote", "watching"],
  "cpp-study": ["askchats", "search", "organize", "media", "pins"],
  "cpp-work": ["templates", "copies", "remind", "chips", "google"],
  "cpp-listen": ["listen", "summary", "explain", "remind", "devices"],
  "cpp-lang": ["foreign", "translate", "explain", "listen", "chips"]
}
const cppSets = (names) => Object.fromEntries(["iphone", "ipad"].map((k) => [k, names.map((n) => V26(k)[n])]))
CPP26["cpp-arc"] = ["askpage", "keypoints", "web", "devices", "similar"]
const arcSets = () => Object.fromEntries(["iphone", "ipad"].map((k) => [k, CPP26["cpp-arc"].map((n) => ARC27(k)[n])]))
// 2.7's custom product pages (iPhone and iPad), shot on build 110, as store-27-refresh-plan.md has them: each page's
// 2.6 screens that stay, with 2.7's new ones. "translate27" is the page translated where it is; "translate" stays the
// selection's. Copies on the work page say cut text lands there too (2.7).
const CPP27 = {
  "cpp-lang": ["translate27", "foreign", "translate", "explain", "listen"],
  "cpp-study": ["collections", "askchats", "snapshot", "organize", "media"],
  "cpp-work": ["check", "calendar", "templates", "copies", "spaces"],
  "cpp-shop": ["similar", "pick", "collections", "price", "watchnote"],
  "cpp-listen": ["listen", "summary", "explain", "remind", "devices"],
  "cpp-arc": ["askpage", "spaces", "keypoints", "web", "devices", "similar"]
}
const NEW27 = ["collections", "spaces", "check", "calendar", "snapshot"]
const cpp27Sets = (key) => Object.fromEntries(["iphone", "ipad"].map((k) => {
  const v26 = V26(k), v27 = V27(k), arc = ARC27(k)
  const pick = (n) => {
    if (n === "translate27") return v27.translate
    if (NEW27.includes(n)) return v27[n]
    if (key === "cpp-arc" && arc[n]) return arc[n]
    if (key === "cpp-work" && n === "copies") return { ...v26.copies, pills: [{ text: COPY.cut27, icon: "✂︎", center: true, y: k === "iphone" ? 515 : 490 }] }
    return v26[n]
  }
  return [k, CPP27[key].map(pick)]
}))

const SETS_24 = {
  iphone: [
    { name: "summary", shot: "iphone-summary", caption: COPY.hero, icon: true,
      pills: [{ text: COPY.nosignup, icon: "✓", x: 50, y: 830 }, { text: COPY.freeNotes, icon: "✎", right: 50, y: 970 }] },
    { name: "follows", shot: "iphone-chat", caption: COPY.follows, dark: true, second: true, pills: [{ text: COPY.context, icon: "↻", x: 50, y: 830 }] },
    TRIO("iphone"),
    { name: "select", shot: "iphone-selask", caption: COPY.selAsk, callout: { select: [".cf-bubble"], pad: 0, mag: 1.4, maxW: 1150, radius: 16 } },
    { name: "notes", shot: "iphone-notes", caption: COPY.notes, pills: [{ text: COPY.freeNotes, icon: "✎", x: 50, y: 830 }] },
    { name: "app", shot: "iphone-app-chat", app: true, caption: COPY.appChat },
    { name: "find", shot: "iphone-app-list", app: true, caption: COPY.find },
    { name: "pro", shot: "iphone-video", caption: COPY.pro, callout: { select: [".cf-used"], pad: 6, mag: 2.2, maxW: 760, radius: 14 } },
    { name: "google", shot: "iphone-google", caption: COPY.google, callout: { select: SOURCES, pad: 12, mag: 1.25, maxW: 1190 } }
  ],
  ipad: [
    { name: "summary", shot: "ipad-summary", caption: COPY.hero,
      pills: [{ text: COPY.nosignup, icon: "✓", x: 70, y: 2360 }, { text: COPY.freeNotes, icon: "✎", x: 70, y: 2520 }] },
    { name: "follows", shot: "ipad-chat", caption: COPY.follows, dark: true, second: true, callout: { select: [".md-table"], pad: 10, mag: 1.6, maxW: 1400 } },
    TRIO("ipad"),
    { name: "select", shot: "ipad-selask", caption: COPY.selAsk, callout: { select: [".cf-bubble"], pad: 0, mag: 1.7, maxW: 1300, radius: 16 } },
    { name: "notes", shot: "ipad-notes", caption: COPY.notes, callout: { select: [".cf-bubble-note", ".cf-input"], pad: 10, mag: 1.6, maxW: 1400 } },
    { name: "app", shot: "ipad-app-chat", app: true, caption: COPY.appChat },
    { name: "find", shot: "ipad-list", caption: COPY.find, callout: { select: [".cf-search", ".cf-tag-bar"], pad: 10, mag: 1.6, maxW: 1400 } },
    { name: "pro", shot: "ipad-video", caption: COPY.pro, callout: { select: [".cf-used"], pad: 6, mag: 2.6, maxW: 900, radius: 14 } },
    { name: "google", shot: "ipad-google", caption: COPY.google, callout: { select: SOURCES, pad: 10, mag: 1.7, maxW: 1400 } }
  ],
  mac: [
    { name: "summary", shot: "mac-summary", caption: COPY.hero,
      pills: [{ text: COPY.nosignup, icon: "✓", x: 110, y: 1400 }, { text: COPY.shortcut, icon: "⌘", x: 110, y: 1560 }] },
    { name: "follows", shot: "mac-chat", caption: COPY.follows, dark: true, second: true, callout: { select: [".md-table"], pad: 10, mag: 1.8, maxW: 1250 } },
    TRIO("mac"),
    { name: "select", shot: "mac-selask", caption: COPY.selAsk, callout: { select: [".cf-bubble"], pad: 0, mag: 2.1, maxW: 1300, radius: 12 } },
    { name: "notes", shot: "mac-notes", caption: COPY.notes, callout: { select: [".cf-bubble-note", ".cf-input"], pad: 10, mag: 1.8, maxW: 1250 } },
    { name: "find", shot: "mac-list", caption: COPY.find, callout: { select: [".cf-search", ".cf-tag-bar"], pad: 10, mag: 1.8, maxW: 1250 } },
    { name: "pro", shot: "mac-video", caption: COPY.pro, callout: { select: [".cf-used"], pad: 6, mag: 2.6, maxW: 900, radius: 14 } },
    { name: "google", shot: "mac-google", caption: COPY.google, callout: { select: SOURCES, pad: 10, mag: 1.9, maxW: 1250 } }
  ]
}

// The 2.3 product page, which the custom product page and the page tests below are built from.
const SETS_23 = {
  iphone: [
    { name: "summary", shot: "iphone-summary", caption: COPY.summary, icon: true,
      pills: [{ text: COPY.free, icon: "✦", x: 50, y: 830 }, { text: COPY.nosignup, icon: "✓", right: 50, y: 970 }] },
    { name: "google", shot: "iphone-google", caption: COPY.google, callout: { select: SOURCES, pad: 12, mag: 1.25, maxW: 1190 } },
    { name: "select", shot: "iphone-select", caption: COPY.select, callout: { select: [".cf-bubble"], pad: 0, mag: 1.45, maxW: 1150, radius: 16 } },
    { name: "notes", shot: "iphone-notes", caption: COPY.notes, pills: [{ text: COPY.synced, icon: "☁︎", x: 50, y: 830 }] },
    // The panel is as wide as the phone, so the table can't be magnified much: a pill instead.
    { name: "chat", shot: "iphone-chat", caption: COPY.chat, dark: true, second: true, pills: [{ text: COPY.context, icon: "↻", x: 50, y: 830 }] },
    { name: "translate", shot: "iphone-translate", caption: COPY.translate, foreign: true, pills: [{ text: COPY.langs, icon: "文", x: 50, y: 830 }] }
  ],
  ipad: [
    { name: "summary", shot: "ipad-summary", caption: COPY.summary,
      pills: [{ text: COPY.free, icon: "✦", x: 70, y: 2520 }, { text: COPY.nosignup, icon: "✓", x: 70, y: 2360 }] },
    { name: "google", shot: "ipad-google", caption: COPY.google, callout: { select: SOURCES, pad: 10, mag: 1.7, maxW: 1400 } },
    { name: "select", shot: "ipad-select", caption: COPY.select, callout: { select: [".cf-bubble"], pad: 0, mag: 1.8, maxW: 1300, radius: 16 } },
    { name: "notes", shot: "ipad-notes", caption: COPY.notes, callout: { select: [".cf-bubble-note", ".cf-input"], pad: 10, mag: 1.6, maxW: 1400 } },
    { name: "chat", shot: "ipad-chat", caption: COPY.chat, dark: true, second: true, callout: { select: [".md-table"], pad: 10, mag: 1.6, maxW: 1400 } },
    { name: "translate", shot: "ipad-translate", caption: COPY.translate, foreign: true, pills: [{ text: COPY.langs, icon: "文", x: 70, y: 2520 }] }
  ],
  mac: [
    { name: "summary", shot: "mac-summary", caption: COPY.summary,
      pills: [{ text: COPY.free, icon: "✦", x: 110, y: 1400 }, { text: COPY.shortcut, icon: "⌘", x: 110, y: 1560 }] },
    { name: "google", shot: "mac-google", caption: COPY.google, callout: { select: SOURCES, pad: 10, mag: 1.9, maxW: 1250 } },
    { name: "select", shot: "mac-select", caption: COPY.select, callout: { select: [".cf-bubble"], pad: 0, mag: 2.3, maxW: 1300, radius: 12 } },
    { name: "notes", shot: "mac-notes", caption: COPY.notes, callout: { select: [".cf-bubble-note", ".cf-input"], pad: 10, mag: 1.8, maxW: 1250 } },
    { name: "chat", shot: "mac-chat", caption: COPY.chat, dark: true, second: true, callout: { select: [".md-table"], pad: 10, mag: 1.8, maxW: 1250 } },
    { name: "translate", shot: "mac-translate", caption: COPY.translate, foreign: true, pills: [{ text: COPY.langs, icon: "文", x: 110, y: 1560 }] }
  ]
}

// The custom product page for people who take notes while they read: notes first, then what they give.
const NOTES_SETS = {
  iphone: [
    { name: "notes", shot: "iphone-notes", caption: COPY.cppHero, icon: true,
      pills: [{ text: COPY.freeNotes, icon: "✎", x: 50, y: 830 }, { text: COPY.synced, icon: "☁︎", right: 50, y: 970 }] },
    { name: "pages", shot: "iphone-chats", caption: COPY.cppPages, callout: { select: [".cf-pages-pop"], pad: 8, mag: 1.2, maxW: 1150 }, pills: [{ text: COPY.backToPage, icon: "↩", x: 50, y: 830 }] },
    { name: "recall", shot: "iphone-recall", caption: COPY.cppRecall, pills: [{ text: COPY.wholeChat, icon: "◎", x: 50, y: 830 }] },
    { name: "share", shot: "iphone-pick", caption: COPY.cppShare, callout: { select: [".cf-pickbar"], pad: 6, mag: 1.25, maxW: 1190 }, pills: [{ text: COPY.withLinks, icon: "🔗", x: 50, y: 830 }] },
    { name: "google", shot: "iphone-google", caption: COPY.cppGoogle, callout: { select: SOURCES, pad: 12, mag: 1.25, maxW: 1190 } },
    { name: "summary", shot: "iphone-summary", caption: COPY.summary, pills: [{ text: COPY.free, icon: "✦", x: 50, y: 830 }] }
  ],
  ipad: [
    { name: "notes", shot: "ipad-notes", caption: COPY.cppHero, callout: { select: [".cf-bubble-note", ".cf-input"], pad: 10, mag: 1.6, maxW: 1400 },
      pills: [{ text: COPY.freeNotes, icon: "✎", x: 70, y: 2360 }, { text: COPY.synced, icon: "☁︎", x: 70, y: 2520 }] },
    { name: "pages", shot: "ipad-chats", caption: COPY.cppPages, callout: { select: [".cf-pages-pop"], pad: 8, mag: 1.6, maxW: 1400 } },
    { name: "recall", shot: "ipad-recall", caption: COPY.cppRecall, pills: [{ text: COPY.wholeChat, icon: "◎", x: 70, y: 2520 }] },
    { name: "share", shot: "ipad-pick", caption: COPY.cppShare, callout: { select: [".cf-pickbar"], pad: 6, mag: 1.6, maxW: 1400 } },
    { name: "google", shot: "ipad-google", caption: COPY.cppGoogle, callout: { select: SOURCES, pad: 10, mag: 1.7, maxW: 1400 } },
    { name: "summary", shot: "ipad-summary", caption: COPY.summary, pills: [{ text: COPY.free, icon: "✦", x: 70, y: 2520 }] }
  ]
}

// Product page optimization tests: the same screens as the product page, each set led by another hook
// (own questions about the page; fresh Google answers with sources; one chat across tabs with notes).
const askScreen = (k) => k === "iphone"
  ? { name: "ask", shot: "iphone-ask", caption: COPY.askHero, icon: true,
      pills: [{ text: COPY.free, icon: "✦", x: 50, y: 830 }, { text: COPY.nosignup, icon: "✓", right: 50, y: 970 }] }
  : { name: "ask", shot: "ipad-ask", caption: COPY.askHero,
      pills: [{ text: COPY.free, icon: "✦", x: 70, y: 2520 }, { text: COPY.nosignup, icon: "✓", x: 70, y: 2360 }] }
const byName = (k) => Object.fromEntries([...NOTES_SETS[k], ...SETS_23[k]].map((s) => [s.name, s]))
const plain = (spec) => ({ ...spec, icon: false })
// A page test on the 2.4 page: the same screens, led by the own-question hook (the treatment of the 2.3 test, on the new UI).
const ask24 = (k) => k === "iphone"
  ? { name: "ask", shot: "iphone-ask", caption: COPY.askHero, icon: true,
      pills: [{ text: COPY.nosignup, icon: "✓", x: 50, y: 830 }, { text: COPY.freeNotes, icon: "✎", right: 50, y: 970 }] }
  : { name: "ask", shot: "ipad-ask", caption: COPY.askHero,
      pills: [{ text: COPY.nosignup, icon: "✓", x: 70, y: 2360 }, { text: COPY.freeNotes, icon: "✎", x: 70, y: 2520 }] }
const TEST_SETS = {
  ask24: Object.fromEntries(["iphone", "ipad"].map((k) => [k, [ask24(k), ...SETS_24[k].slice(1)]])),
  ask: Object.fromEntries(["iphone", "ipad"].map((k) => {
    const n = byName(k)
    return [k, [askScreen(k), n.select, n.google, n.chat, n.notes, plain(SETS_23[k][0])]]
  })),
  google: Object.fromEntries(["iphone", "ipad"].map((k) => {
    const n = byName(k)
    return [k, [{ ...n.google, caption: COPY.googleHero, icon: k === "iphone", pills: [{ text: COPY.withLinks, icon: "🔗", x: k === "iphone" ? 50 : 70, y: k === "iphone" ? 830 : 2520 }] },
      { ...askScreen(k), caption: COPY.askHero, icon: false, pills: [] }, n.select, n.chat, n.notes, plain(SETS_23[k][0])]]
  })),
  chat: Object.fromEntries(["iphone", "ipad"].map((k) => {
    const n = byName(k)
    const at = k === "iphone" ? { x: 50, y: 830 } : { x: 70, y: 2520 }
    return [k, [{ ...n.chat, caption: COPY.chatHero, icon: k === "iphone", callout: undefined,
        pills: [{ text: COPY.context, icon: "↻", ...at }, { text: COPY.synced, icon: "☁︎", ...(k === "iphone" ? { right: 50, y: 970 } : { x: 70, y: 2360 }) }] },
      n.notes, n.recall, { ...askScreen(k), icon: false, pills: [] }, n.google, plain(SETS_23[k][0])]]
  }))
}

// Custom product pages for Apple Ads groups: the new screens only (the PDF report, and the product page with
// reviews). The pages put them next to 2.4 screens and set one caption size per page.
const CPP_SETS = Object.fromEntries(["iphone", "ipad"].map((k) => {
  const phone = k === "iphone"
  return [k, [
    { name: "pdf", shot: `${k}-pdf`, caption: COPY.cppPdf, host: COPY.reportHost, callout: { select: [".cf-used"], pad: 6, mag: phone ? 2.2 : 2.6, maxW: phone ? 760 : 900, radius: 14 } },
    { name: "shop-ask", shot: `${k}-shop-ask`, caption: COPY.shopAsk, host: COPY.shopHost, icon: phone },
    { name: "shop-reviews", shot: `${k}-shop-reviews`, caption: COPY.shopReviews, host: COPY.shopHost,
      ...(phone ? {} : { callout: { select: [".md-table"], pad: 10, mag: 1.6, maxW: 1400 } }) },
    { name: "shop-select", shot: `${k}-shop-select`, caption: COPY.shopSel, host: COPY.shopHost,
      callout: { select: [".cf-bubble"], pad: 0, mag: phone ? 1.4 : 1.7, maxW: phone ? 1150 : 1300, radius: 16 } }
  ]]
}))

// ------------------------------------------------------------------- icons

const svg = {
  signal: (c) => `<svg viewBox="0 0 18 12" width="54" height="36"><g fill="${c}"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></g></svg>`,
  wifi: (c) => `<svg viewBox="0 0 16 12" width="48" height="36"><path fill="${c}" d="M8 2.2c2.4 0 4.6.9 6.3 2.4l1.2-1.3C13.4 1.4 10.8.3 8 .3S2.6 1.4.5 3.3l1.2 1.3C3.4 3.1 5.6 2.2 8 2.2zm0 3.6c1.4 0 2.7.5 3.7 1.4l1.3-1.3A7.2 7.2 0 0 0 8 4c-1.9 0-3.7.7-5 1.9l1.3 1.3c1-.9 2.3-1.4 3.7-1.4zM8 9.4c-.7 0-1.3.3-1.8.7L8 12l1.8-1.9c-.5-.4-1.1-.7-1.8-.7z"/></svg>`,
  battery: (c) => `<svg viewBox="0 0 27 13" width="81" height="39"><rect x=".5" y=".5" width="23" height="12" rx="3.5" fill="none" stroke="${c}" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2" fill="${c}"/><path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2z" fill="${c}" opacity=".45"/></svg>`,
  back: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M15 5l-7 7 7 7" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  fwd: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M9 5l7 7-7 7" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  more: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><g fill="${c}"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g></svg>`,
  lock: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="${c}" d="M7 10V8a5 5 0 0 1 10 0v2h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10H7zm2 0h6V8a3 3 0 0 0-6 0v2z"/></svg>`,
  sidebar: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M9 5v14" stroke="${c}" stroke-width="1.8"/></svg>`,
  share: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 3v12M8 7l4-4 4 4M6 11v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  plus: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 5v14M5 12h14" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`,
  tabs: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><rect x="3" y="7" width="13" height="13" rx="2.5" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M8 4h10a3 3 0 0 1 3 3v10" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  reload: (c) => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4h-4" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

// --------------------------------------------------------------- panorama

// One continuous background for the whole set: soft sky gradient + a flowing ribbon.
function panorama(device, count, index, dark) {
  const { W, H } = device
  const TW = W * count
  // Ribbon passes behind the devices at varying heights (Catmull-Rom → cubic Bézier).
  const ys = [0.6, 0.47, 0.66, 0.5, 0.63, 0.48, 0.6]
  const pts = [[-W * 0.5, H * ys[0]]]
  for (let i = 0; i <= count; i++) pts.push([i * W + (i === count ? W * 0.5 : W * 0.5), H * ys[(i + 1) % ys.length]])
  pts.unshift([-W, H * 0.62])
  pts.push([TW + W, H * 0.55])
  let d = `M${pts[1][0]},${pts[1][1]}`
  for (let i = 1; i < pts.length - 2; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]]
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p2[0]},${p2[1]}`
  }
  const sw = Math.round(Math.min(W, H) * 0.16)
  const op = dark ? 0.75 : 0.55
  return `
  <div class="bg" style="left:${-index * W}px;width:${TW}px">
    <svg width="${TW}" height="${H}" viewBox="0 0 ${TW} ${H}">
      <defs>
        <linearGradient id="rib" x1="0" x2="${TW}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#7DD3FC"/><stop offset=".35" stop-color="#3B82F6"/>
          <stop offset=".65" stop-color="#818CF8"/><stop offset="1" stop-color="#38BDF8"/>
        </linearGradient>
        <filter id="soft" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="${Math.round(sw / 4)}"/></filter>
      </defs>
      <path d="${d}" fill="none" stroke="url(#rib)" stroke-width="${sw}" stroke-linecap="round" opacity="${op}" filter="url(#soft)"/>
      <path d="${d}" fill="none" stroke="url(#rib)" stroke-width="${Math.round(sw / 22)}" stroke-linecap="round" opacity="${dark ? 0.9 : 0.7}" transform="translate(0 ${-sw * 0.42})"/>
      <path d="${d}" fill="none" stroke="url(#rib)" stroke-width="${Math.round(sw / 40)}" stroke-linecap="round" opacity="${dark ? 0.6 : 0.35}" transform="translate(0 ${sw * 0.5})"/>
    </svg>
  </div>`
}

// ------------------------------------------------------------- components

function caption(device, lines, dark, size) {
  const [a, b] = lines
  const text = device.oneLine ? `<span class="l1">${a}</span> <span class="l2">${b}</span>` : `<span class="l1">${a}</span><br><span class="l2">${b}</span>`
  return `<h1 class="cap ${dark ? "on-dark" : ""}" style="top:${device.captionTop}px;font-size:${size}px;max-width:${device.captionMax}px">${text}</h1>`
}

function pills(list = [], dark, scale = 1) {
  return list
    .map((p) => {
      const pos = p.center ? "left:50%" : p.right != null ? `right:${p.right}px` : `left:${p.x}px`
      const origin = p.center ? "center" : p.right != null ? "right" : "left"
      return `<div class="pill ${dark ? "on-dark" : ""}" style="${pos};top:${p.y}px;transform:${p.center ? "translateX(-50%) " : ""}scale(${scale});transform-origin:${origin} top"><i>${p.icon}</i><span>${p.text}</span></div>`
    })
    .join("")
}

// iPhone 6.9" at @3x: 1290 × 2796 screen; scaled into the slot.
function iphone(shot, dark, host, g = GEO.iphone) {
  const fg = dark ? "#fff" : "#000"
  const { scale, x, y } = g
  const bezel = 30
  return `
  <div class="phone" style="left:${x - bezel}px;top:${y - bezel}px;width:${1290 * scale + bezel * 2}px;height:${2796 * scale + bezel * 2}px">
    <div class="phone-screen" style="width:1290px;height:2796px;transform:scale(${scale})">
      <div class="ios-status" data-sample="top" style="color:${fg}">
        <div class="t">9:41</div>
        <div class="ic">${svg.signal(fg)}${svg.wifi(fg)}${svg.battery(fg)}</div>
      </div>
      <img class="web" src="${file(join(RAW, shot + ".png"))}" style="top:162px;width:1290px;height:2400px">
      <div class="ios-bar ${dark ? "dark" : ""}" data-sample="bottom">
        <div class="btn">${svg.back(fg)}</div>
        <div class="url"><span class="aa">aA</span><span>${host}</span><span class="rl">${svg.reload(fg)}</span></div>
        <div class="btn">${svg.more(fg)}</div>
      </div>
      <div class="home" style="background:${fg}"></div>
      <div class="island"></div>
    </div>
  </div>`
}

// iPad 13" at @2x: 2064 × 2752 screen (status 48 + toolbar 124 + page 2580).
function ipad(shot, dark, host, g = GEO.ipad) {
  const fg = dark ? "#f2f2f7" : "#1c1c1e"
  const { scale, x, y } = g
  const bezel = 44
  return `
  <div class="tablet" style="left:${x - bezel}px;top:${y - bezel}px;width:${2064 * scale + bezel * 2}px;height:${2752 * scale + bezel * 2}px">
    <div class="tablet-screen" style="width:2064px;height:2752px;transform:scale(${scale})">
      <div class="ipad-top ${dark ? "dark" : ""}">
        <div class="st" style="color:${fg}"><b>9:41</b>&nbsp;&nbsp;${TODAY}<span class="ic">${svg.wifi(fg)}${svg.battery(fg)}</span></div>
        <div class="tb">
          <div class="grp"><i>${svg.sidebar(fg)}</i><i>${svg.back(fg)}</i><i class="dim">${svg.fwd(fg)}</i></div>
          <div class="url"><i>${svg.lock(fg)}</i><span>${host}</span></div>
          <div class="grp"><i class="ext"><img src="${EXT_ICON}"></i><i>${svg.share(fg)}</i><i>${svg.plus(fg)}</i><i>${svg.tabs(fg)}</i></div>
        </div>
      </div>
      <img class="web" src="${file(join(RAW, shot + ".png"))}" style="top:172px;width:2064px;height:2580px">
    </div>
  </div>`
}

// Safari window on macOS at @2x: 2360 × (104 toolbar + 1520 page).
const MAC_W = 2360
const MAC_H = 1520
function macWindow(shot, dark, host, g = GEO.mac) {
  const fg = dark ? "#e5e5ea" : "#3a3a3c"
  const { scale, x, y } = g
  return `
  <div class="win ${dark ? "dark" : ""}" style="left:${x}px;top:${y}px;width:${MAC_W}px;height:${MAC_H + 104}px;transform:scale(${scale})">
    <div class="mac-tb">
      <div class="lights"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div>
      <div class="grp"><i>${svg.sidebar(fg)}</i><i>${svg.back(fg)}</i><i class="dim">${svg.fwd(fg)}</i></div>
      <div class="url"><i>${svg.lock(fg)}</i><span>${host}</span></div>
      <div class="grp right"><i class="ext"><img src="${EXT_ICON}"></i><i>${svg.share(fg)}</i><i>${svg.plus(fg)}</i><i>${svg.tabs(fg)}</i></div>
    </div>
    <img class="web" src="${file(join(RAW, shot + ".png"))}" style="top:104px;width:${MAC_W}px;height:${MAC_H}px">
  </div>`
}

// The ContextFlow app as the simulator shows it (1320 × 2868 on the 6.9" iPhone, 2064 × 2752 on the
// 13" iPad), status bar included; the iPad's status bar date is redrawn in the page's language.
function appScreen(kind, shot) {
  const src = file(join(RAW, shot + ".png"))
  if (kind === "iphone") {
    const { scale, x, y } = GEO.iphone
    const bezel = 30
    return `
  <div class="phone" style="left:${x - bezel}px;top:${y - bezel}px;width:${1290 * scale + bezel * 2}px;height:${2796 * scale + bezel * 2}px">
    <div class="phone-screen" style="width:1290px;height:2796px;transform:scale(${scale})">
      <img class="web" src="${src}" style="top:0;width:1290px;height:${Math.round((2868 * 1290) / 1320)}px">
    </div>
  </div>`
  }
  const { scale, x, y } = GEO.ipad
  const bezel = 44
  const date = lang === "en" ? "" : `<div class="app-st"><b>9:41</b>&nbsp;&nbsp;${TODAY}</div>`
  return `
  <div class="tablet" style="left:${x - bezel}px;top:${y - bezel}px;width:${2064 * scale + bezel * 2}px;height:${2752 * scale + bezel * 2}px">
    <div class="tablet-screen" style="width:2064px;height:2752px;transform:scale(${scale})">
      <img class="web" src="${src}" style="top:0;width:2064px;height:2752px">${date}
    </div>
  </div>`
}

// The same chat on the three devices: Mac behind, iPad and iPhone in front (portrait canvases),
// or the three in a row with the Mac in the middle (the Mac's landscape canvas).
const TRIO_AT = {
  iphone: { mac: [36, 690, 0.53], ipad: [24, 1430, 0.42], iphone: [770, 1640, 0.37] },
  ipad: { mac: [160, 640, 0.74], ipad: [110, 1500, 0.4], iphone: [1340, 1430, 0.42] },
  mac: { mac: [560, 400, 0.74], ipad: [120, 560, 0.4], iphone: [2240, 650, 0.37] }
}
function trio(kind, shots) {
  const at = TRIO_AT[kind]
  const wrap = (k, html, w, h) => `<div style="position:absolute;left:${at[k][0]}px;top:${at[k][1]}px;width:${w}px;height:${h}px;transform:scale(${at[k][2]});transform-origin:0 0;z-index:${k === "mac" ? 1 : k === "ipad" ? 2 : 3}">${html}</div>`
  return wrap("mac", macWindow(shots.mac, false, COPY.host, { scale: 1, x: 0, y: 0 }), MAC_W, MAC_H + 104)
    + wrap("ipad", ipad(shots.ipad, false, COPY.host, { scale: 1, x: 44, y: 44 }), 2064 + 88, 2752 + 88)
    + wrap("iphone", iphone(shots.iphone, false, COPY.host, { scale: 1, x: 30, y: 30 }), 1290 + 60, 2796 + 60)
}

// Magnified copy of the elements that prove the caption, centred over where they
// sit on the device (cropped from the same capture).
function callout(kind, shot, spec, dark, geo = GEO[kind]) {
  // `from`: another capture of the same scene (a moment earlier), cropped at the same place on the screen.
  shot = spec.from ?? shot
  const meta = JSON.parse(readFileSync(join(RAW, shot + ".json"), "utf8"))
  const rects = spec.select.map((sel) => meta[sel]).filter(Boolean)
  if (rects.length === 0) throw new Error(`${shot}: none of ${spec.select.join(", ")} was captured`)
  const ms = meta.scale
  const x0 = Math.min(...rects.map((r) => r.x)) - spec.pad
  const x1 = Math.max(...rects.map((r) => r.x + r.width)) + spec.pad
  // `clip`: [top, bottom] in CSS px, the part of a tall element that proves the caption (2.7: a summary's first points).
  const y0 = Math.max(Math.min(...rects.map((r) => r.y)) - spec.pad, spec.clip?.[0] ?? -Infinity)
  const y1 = Math.min(Math.max(...rects.map((r) => r.y + r.height)) + spec.pad, spec.clip?.[1] ?? Infinity)
  const g = geo
  const { W, H } = DEVICES[kind]
  // The element on the canvas…
  const on = { x: g.x + x0 * ms * g.scale, y: g.y + (g.top + y0 * ms) * g.scale, w: (x1 - x0) * ms * g.scale, h: (y1 - y0) * ms * g.scale }
  // …and the magnified card over it.
  const w = Math.min(on.w * spec.mag, spec.maxW)
  const f = w / ((x1 - x0) * ms)
  const h = (y1 - y0) * ms * f
  // `place`: the card where the layout wants it (left/right, top/bottom), else over where the element sits.
  const P = spec.place
  const left = P ? (P.left ?? W - P.right - w) : Math.max(50, Math.min(W - 50 - w, on.x + on.w / 2 - w / 2))
  const top = P ? (P.top ?? H - P.bottom - h) : Math.max(40, Math.min(H - 40 - h, on.y + on.h / 2 - h / 2))
  const radius = spec.radius ? spec.radius * ms * f : 36
  return `<div class="zoom ${dark ? "on-dark" : ""}" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px;border-radius:${radius}px">
    <div style="width:100%;height:100%;background:url('${file(join(RAW, shot + ".png"))}') ${-x0 * ms * f}px ${-y0 * ms * f}px / ${g.rawW * f}px auto no-repeat"></div>
  </div>`
}

// An iOS notification banner with the app's icon and the exact text the app sends (src/background/watch.ts:
// watchChanged / watchChangedBody), floating over the top of the device as iOS shows it over Safari.
function banner(b) {
  return `<div class="ios-banner" style="left:${b.left}px;top:${b.top}px;width:${b.w}px;font-size:${b.font}px">
    <img src="${APP_ICON}" style="width:${b.font * 2.4}px;height:${b.font * 2.4}px;border-radius:${b.font * 0.56}px">
    <div class="bt"><b>${b.title}</b><span>${b.body}</span></div><i>${b.time}</i></div>`
}

// ------------------------------------------------------------------- page

const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: var(--W); height: var(--H); overflow: hidden; }
body { position: relative; background: linear-gradient(180deg, #F4F9FF 0%, #E7F0FF 55%, #E3EEFF 100%); font-family: Inter, sans-serif; -webkit-font-smoothing: antialiased; }
body.dark { background: radial-gradient(120% 70% at 50% 62%, #16306F 0%, #0B1633 48%, #070D1F 100%); }
.bg { position: absolute; top: 0; height: 100%; }
.bg svg { display: block; }
.cap { position: absolute; left: 0; right: 0; margin: 0 auto; text-align: center; font-family: "Inter Display", Inter, sans-serif; font-weight: 800; line-height: 1.06; letter-spacing: -0.015em; color: #0B1530; }
.cap .l2 { background: linear-gradient(90deg, #0EA5E9, #2563EB 70%, #4F46E5); -webkit-background-clip: text; background-clip: text; color: transparent; }
.cap.on-dark { color: #fff; }
.cap.on-dark .l2 { background: linear-gradient(90deg, #7DD3FC, #93C5FD 60%, #A5B4FC); -webkit-background-clip: text; background-clip: text; }
.appicon { position: absolute; left: 50%; transform: translateX(-50%); border-radius: 23%; box-shadow: 0 14px 40px rgba(37, 99, 235, .28); }
.pill { position: absolute; z-index: 5; display: flex; align-items: center; gap: 20px; padding: 20px 38px 20px 20px; border-radius: 999px; background: rgba(255,255,255,.96); color: #0B1530; font: 600 44px/1.1 Inter, sans-serif; letter-spacing: -0.01em; white-space: nowrap; box-shadow: 0 26px 60px rgba(20, 45, 110, .22), 0 2px 8px rgba(20, 45, 110, .10); }
.pill i { flex: none; width: 72px; height: 72px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 38px; font-weight: 700; color: #fff; background: linear-gradient(135deg, #38BDF8, #2563EB); }
.pill.on-dark { background: rgba(23, 33, 64, .92); color: #fff; border: 2px solid rgba(147, 197, 253, .25); box-shadow: 0 26px 60px rgba(0,0,0,.45); }

/* iPhone */
.phone { position: absolute; z-index: 2; border-radius: 172px; padding: 30px; background: #0b0b0d; box-shadow: 0 0 0 6px #3a3b40, 0 0 0 9px #1a1a1d, 0 70px 140px rgba(16, 38, 96, .35), 0 20px 50px rgba(16, 38, 96, .25); }
body.dark .phone { box-shadow: 0 0 0 6px #4a4c55, 0 0 0 9px #22232a, 0 70px 160px rgba(0,0,0,.6), 0 0 120px rgba(59,130,246,.35); }
.phone-screen { position: absolute; left: 30px; top: 30px; transform-origin: 0 0; border-radius: 190px; overflow: hidden; background: #fff; }
.web { position: absolute; left: 0; display: block; }
.ios-status { position: absolute; top: 0; left: 0; right: 0; height: 162px; display: flex; align-items: center; justify-content: space-between; padding: 22px 96px 0 150px; font: 600 52px Inter, sans-serif; letter-spacing: -0.01em; }
.ios-status .ic { display: flex; align-items: center; gap: 18px; }
.island { position: absolute; top: 33px; left: 50%; width: 375px; height: 111px; margin-left: -187px; border-radius: 60px; background: #000; }
.ios-bar { position: absolute; left: 0; right: 0; top: 2562px; height: 234px; display: flex; align-items: flex-start; gap: 24px; padding: 30px 40px 0; }
.ios-bar .btn { flex: none; width: 138px; height: 138px; border-radius: 50%; padding: 36px; background: rgba(242,242,247,.96); box-shadow: 0 6px 24px rgba(0,0,0,.10), inset 0 0 0 1.5px rgba(0,0,0,.05); }
.ios-bar .url { flex: 1; height: 138px; border-radius: 69px; display: flex; align-items: center; justify-content: center; gap: 22px; font: 500 46px Inter, sans-serif; color: #000; background: rgba(242,242,247,.96); box-shadow: 0 6px 24px rgba(0,0,0,.10), inset 0 0 0 1.5px rgba(0,0,0,.05); position: relative; }
.ios-bar .url .aa { position: absolute; left: 44px; font-weight: 600; font-size: 40px; }
.ios-bar .url .rl { position: absolute; right: 40px; width: 52px; height: 52px; }
.ios-bar.dark .btn, .ios-bar.dark .url { background: rgba(44,44,46,.96); color: #fff; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.08); }
.home { position: absolute; bottom: 24px; left: 50%; width: 420px; height: 15px; margin-left: -210px; border-radius: 8px; }

/* iPad */
.tablet { position: absolute; z-index: 2; border-radius: 96px; background: #0b0b0d; box-shadow: 0 0 0 5px #3a3b40, 0 0 0 8px #1a1a1d, 0 80px 160px rgba(16, 38, 96, .32), 0 24px 60px rgba(16, 38, 96, .22); }
body.dark .tablet { box-shadow: 0 0 0 5px #4a4c55, 0 0 0 8px #22232a, 0 80px 180px rgba(0,0,0,.6), 0 0 140px rgba(59,130,246,.35); }
.tablet-screen { position: absolute; left: 44px; top: 44px; transform-origin: 0 0; border-radius: 70px; overflow: hidden; background: #fff; }
.ipad-top { position: absolute; top: 0; left: 0; right: 0; height: 172px; background: #f6f6f8; border-bottom: 2px solid #e2e2e6; }
.ipad-top.dark { background: #1c1c1e; border-color: #2c2c2e; }
.ipad-top .st { height: 48px; display: flex; align-items: center; padding: 6px 44px 0; font: 500 28px Inter, sans-serif; }
.ipad-top .st .ic { margin-left: auto; display: flex; gap: 12px; transform: scale(.75); transform-origin: right center; }
.ipad-top .tb { height: 124px; display: flex; align-items: center; padding: 0 36px; gap: 30px; }
.ipad-top .grp { display: flex; gap: 34px; }
.ipad-top .grp i, .mac-tb .grp i { display: block; width: 52px; height: 52px; }
.grp i.dim { opacity: .35; }
.grp i.ext { border-radius: 12px; background: rgba(37,99,235,.14); padding: 6px; }
.grp i.ext img { width: 100%; height: 100%; display: block; }
.ipad-top .url { flex: 1; margin: 0 auto; max-width: 980px; height: 76px; border-radius: 20px; background: #e9e9ed; display: flex; align-items: center; justify-content: center; gap: 14px; font: 500 32px Inter, sans-serif; color: #1c1c1e; }
.ipad-top.dark .url { background: #2c2c2e; color: #f2f2f7; }
.ipad-top .url i, .mac-tb .url i { display: block; width: 30px; height: 30px; }

/* Mac */
.win { position: absolute; z-index: 2; transform-origin: 0 0; border-radius: 26px; overflow: hidden; background: #fff; box-shadow: 0 0 0 2px rgba(0,0,0,.12), 0 90px 180px rgba(16, 38, 96, .35), 0 30px 70px rgba(16, 38, 96, .22); }
.win.dark { box-shadow: 0 0 0 2px rgba(255,255,255,.14), 0 90px 200px rgba(0,0,0,.6), 0 0 160px rgba(59,130,246,.35); }
.mac-tb { position: absolute; top: 0; left: 0; right: 0; height: 104px; display: flex; align-items: center; gap: 44px; padding: 0 36px; background: #f6f6f6; border-bottom: 2px solid #dedede; }
.win.dark .mac-tb { background: #2a2a2d; border-color: #3a3a3d; }
.mac-tb .lights { display: flex; gap: 16px; }
.mac-tb .lights i { width: 26px; height: 26px; border-radius: 50%; display: block; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
.mac-tb .grp { display: flex; gap: 30px; align-items: center; }
.mac-tb .grp i { width: 40px; height: 40px; }
.mac-tb .grp i.ext { width: 54px; height: 54px; }
.mac-tb .grp.right { margin-left: auto; }
.mac-tb .url { position: absolute; left: 50%; width: 900px; margin-left: -450px; height: 64px; border-radius: 16px; background: #e8e8ea; display: flex; align-items: center; justify-content: center; gap: 12px; font: 500 30px Inter, sans-serif; color: #2c2c2e; }
.win.dark .mac-tb .url { background: #3a3a3d; color: #f2f2f7; }

.app-st { position: absolute; top: 0; left: 0; width: 640px; height: 50px; padding: 8px 0 0 44px; background: #f2f2f7; font: 500 30px Inter, sans-serif; color: #000; }
.ios-banner { position: absolute; z-index: 6; display: flex; align-items: center; gap: 0.75em; padding: 0.8em 1em; border-radius: 1.6em; background: rgba(248, 248, 250, .99); box-shadow: 0 40px 90px rgba(20, 45, 110, .30), 0 6px 18px rgba(20, 45, 110, .14); font-family: Inter, sans-serif; color: #000; line-height: 1.25; }
.ios-banner img { flex: none; display: block; }
.ios-banner .bt { flex: 1; display: flex; flex-direction: column; }
.ios-banner b { font-weight: 650; }
.ios-banner i { align-self: flex-start; font-style: normal; color: #8a8a8e; font-size: .85em; }
.pro-chip.ultra { background: linear-gradient(90deg, #A78BFA, #7C3AED 70%, #4F46E5); box-shadow: 0 16px 40px rgba(124, 58, 237, .32); }
.pro-chip { position: absolute; left: 50%; transform: translateX(-50%); padding: 14px 40px; border-radius: 999px; font: 800 64px/1 "Inter Display", Inter, sans-serif; letter-spacing: .02em; color: #fff; background: linear-gradient(90deg, #0EA5E9, #2563EB 70%, #4F46E5); box-shadow: 0 16px 40px rgba(37, 99, 235, .3); }
.zoom { position: absolute; z-index: 4; border-radius: 40px; overflow: hidden; background: #fff; box-shadow: 0 0 0 3px rgba(37,99,235,.18), 0 40px 90px rgba(20, 45, 110, .30), 0 8px 24px rgba(20, 45, 110, .14); }
.zoom.on-dark { background: #1c1c1e; box-shadow: 0 0 0 3px rgba(147,197,253,.35), 0 40px 100px rgba(0,0,0,.55), 0 0 90px rgba(59,130,246,.35); }
`

function page(device, count, index, spec, size) {
  const dark = Boolean(spec.dark)
  const host = spec.host ?? (spec.foreign ? COPY.foreignHost : spec.second ? COPY.host2 : COPY.host)
  let body = panorama(device, count, index, dark)
  const planned = Boolean(spec.plan ?? spec.pro)
  body += caption(device.oneLine && planned ? { ...device, captionTop: 128 } : device, spec.caption, dark, size)
  if (spec.icon) body += `<img class="appicon" src="${APP_ICON}" style="top:70px;width:132px;height:132px">`
  const kind = Object.keys(DEVICES).find((k) => DEVICES[k] === device)
  // `geo`: where this screen puts the device (PPO layouts); the call-outs map onto the same place.
  const g = spec.geo ? { ...GEO[kind], ...spec.geo } : GEO[kind]
  const plan = spec.plan ?? (spec.pro ? "Pro" : null)
  if (plan) body += `<div class="pro-chip ${plan === "Ultra" ? "ultra" : ""}" style="${kind === "mac" ? "top:28px;font-size:52px;padding:10px 32px" : `top:${device.captionTop - (kind === "iphone" ? 118 : 132)}px`}">${plan}</div>`
  if (spec.trio) body += trio(kind, spec.trio)
  else if (spec.app) body += appScreen(kind, spec.shot)
  else if (kind === "iphone") body += iphone(spec.shot, dark, host, g)
  else if (kind === "ipad") body += ipad(spec.shot, dark, host, g)
  else body += macWindow(spec.shot, dark, host, g)
  for (const c of spec.callouts ?? (spec.callout ? [spec.callout] : [])) body += callout(kind, spec.shot, c, dark, g)
  if (spec.banner) body += banner(spec.banner)
  body += pills(spec.pills, dark, { iphone: 1, ipad: 1.25, mac: 1.3 }[kind])
  return `<!doctype html><html lang="${HTML_LANG}"><head><meta charset="utf-8"><style>:root{--W:${device.W}px;--H:${device.H}px}${CSS}${RTL_CSS}</style></head>
<body class="${dark ? "dark" : ""}">${body}
<script>
// Status bar takes the colour of the page right under it (dimmed by the sheet backdrop or not).
for (const el of document.querySelectorAll("[data-sample]")) {
  const img = el.parentElement.querySelector("img.web")
  const run = () => {
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight
    const g = c.getContext("2d"); g.drawImage(img, 0, 0)
    const y = el.dataset.sample === "top" ? 2 : img.naturalHeight - 2
    const [r, gg, b] = g.getImageData(10, y, 1, 1).data
    el.style.background = "rgb(" + r + "," + gg + "," + b + ")"
  }
  img.complete ? run() : img.addEventListener("load", run)
}
</script></body></html>`
}

// --------------------------------------------------------------- render

const browser = await chromium.launch({
  executablePath: existsSync("/opt/pw-browsers/chromium-1194/chrome-linux/chrome") ? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" : undefined,
  args: ["--allow-file-access-from-files", "--font-render-hinting=none"]
})

// One caption size per set: the largest that fits every caption line (uniform typography).
async function fitSize(device, specs) {
  const p = await browser.newPage({ viewport: { width: device.W, height: 400 } })
  await p.setContent(`<style>${CSS}</style><div id="m"></div>`)
  const size = await p.evaluate(async ({ lines, max, base, one }) => {
    await document.fonts.load(`800 100px "Inter Display"`)
    const span = document.createElement("span")
    span.style.cssText = `font-family:"Inter Display",Inter,sans-serif;font-weight:800;letter-spacing:-0.015em;white-space:nowrap;position:absolute`
    document.body.appendChild(span)
    let s = base
    for (; s > 40; s -= 2) {
      span.style.fontSize = s + "px"
      const ok = lines.every((l) => { span.textContent = l; return span.getBoundingClientRect().width <= max })
      if (ok) break
    }
    return s
  }, { lines: specs.flatMap((s) => (device.oneLine ? [s.caption.join(" ")] : s.caption)), max: device.captionMax - 40, base: device.captionSize, one: device.oneLine })
  await p.close()
  return size
}

for (const [kind, specs] of Object.entries(set === "v28" ? SETS_V28 : set === "v27first" ? SETS_V27_FIRST : set === "v27" ? SETS_V27 : set === "v26" ? SETS_V26 : set.startsWith("cpp27-") ? cpp27Sets(set.slice(6)) : set === "cpp-arc" ? arcSets() : CPP26[set] ? cppSets(CPP26[set]) : set === "ppo" ? SETS_PPO : set === "notes" ? NOTES_SETS : set === "cpp" ? CPP_SETS : TEST_SETS[set] ?? SETS)) {
  const device = DEVICES[kind]
  const size = await fitSize(device, specs)
  const dir = join(OUT, kind)
  mkdirSync(dir, { recursive: true })
  const outputs = []
  for (const [i, spec] of specs.entries()) {
    const html = join(TMP, `${kind}-${i}.html`)
    writeFileSync(html, page(device, specs.length, i, spec, size))
    const p = await browser.newPage({ viewport: { width: device.W, height: device.H }, deviceScaleFactor: 1 })
    await p.goto(file(html))
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(250)
    const out = join(dir, `${String(i + 1).padStart(2, "0")}-${spec.name}.png`)
    await p.screenshot({ path: out, clip: { x: 0, y: 0, width: device.W, height: device.H } })
    await p.close()
    outputs.push(out)
  }
  // Review strip: all screens of the set side by side, downscaled.
  const strip = await browser.newPage({ viewport: { width: 2400, height: 800 } })
  const h = Math.round((2400 / (device.W * specs.length + 40 * (specs.length - 1))) * device.H)
  await strip.setViewportSize({ width: 2400, height: h })
  const stripHtml = join(TMP, `${kind}-strip.html`)
  writeFileSync(stripHtml, `<body style="margin:0;display:flex;gap:${Math.round((40 * 2400) / (device.W * specs.length))}px;background:#fff">${outputs.map((o) => `<img src="${file(o)}" style="flex:1;min-width:0;height:auto">`).join("")}</body>`)
  await strip.goto(file(stripHtml))
  await strip.waitForTimeout(400)
  await strip.screenshot({ path: join(dir, "strip.png") })
  await strip.close()
  console.log(`${kind}: ${outputs.length} screens, caption ${size}px → ${dir}`)
}
await browser.close()
