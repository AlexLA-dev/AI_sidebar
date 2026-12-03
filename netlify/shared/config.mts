// Runtime configuration. Every value can be overridden from the Netlify UI
// (Project configuration → Environment variables) without a code change.

import { organizeConfig } from "../../src/shared/organize.ts"
import { AGENT_DEFAULTS, PLAN_PRODUCTS, PRO_TASTE_DEFAULTS, SIMILAR_LIGHT_WEEKLY, SIMILAR_PRO_ANSWERS, ULTRA_DEFAULTS, type PaidPlan } from "../../src/shared/plan.ts"

function env(name: string): string | undefined {
  const fromNetlify = (globalThis as { Netlify?: { env: { get(k: string): string | undefined } } }).Netlify?.env.get(name)
  return fromNetlify ?? process.env[name]
}

function parsed(raw: string | undefined): unknown {
  try {
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

function int(name: string, fallback: number): number {
  const raw = env(name)
  const value = raw ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(value) ? value : fallback
}

// 2.7: Find similar's light searches a week (Own key and Pro); its guards scale with it.
const LIGHT_WEEKLY = int("SIMILAR_LIGHT_WEEKLY", SIMILAR_LIGHT_WEEKLY)

export const config = {
  supabaseUrl: env("SUPABASE_URL") ?? "",
  supabaseServiceKey: env("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  // Answers go to Claude first; OpenAI (below) answers when Claude can't: no key, CLAUDE_ANSWERS=off,
  // an error before the first word (auth, credits, rate limit, overload, timeout) or a refusal.
  anthropicKey: (env("ANTHROPIC_API_KEY") ?? "").trim(),
  claudeEnabled: (env("CLAUDE_ANSWERS") ?? "on").trim() !== "off",
  // Claude only answers app builds whose consent screen names Anthropic (2.4 build 67 and later);
  // older builds, and requests without a build number, told their users about OpenAI only. 0: no check.
  claudeMinBuild: int("CLAUDE_MIN_BUILD", 67),
  claude: {
    free: {
      model: env("ANTHROPIC_MODEL_FREE") ?? "claude-sonnet-5-5",
      // "low": thinks only when a question needs it, so simple questions cost the least.
      effort: env("ANTHROPIC_EFFORT_FREE") ?? "low",
      maxTokens: int("ANTHROPIC_MAX_TOKENS_FREE", 3000)
    },
    pro: {
      model: env("ANTHROPIC_MODEL_PRO") ?? "claude-sonnet-5-5",
      // "medium": thinks briefly before answering, for deeper and more detailed answers.
      effort: env("ANTHROPIC_EFFORT_PRO") ?? "medium",
      maxTokens: int("ANTHROPIC_MAX_TOKENS_PRO", 8000)
    }
  },
  // No first word from Claude by then: OpenAI answers instead.
  claudeFirstTokenMs: int("ANTHROPIC_FIRST_TOKEN_MS", 20_000),
  // USD per million tokens, for the spend in the logs (Claude Sonnet 5.5 list prices).
  claudePriceIn: Number(env("ANTHROPIC_PRICE_IN") ?? 2),
  claudePriceOut: Number(env("ANTHROPIC_PRICE_OUT") ?? 10),

  openaiKey: env("OPENAI_API_KEY") ?? "",
  // Model per plan. "auto:smart" / "auto:fast" pick the newest full-size / mini GPT model from
  // OpenAI's model list (refreshed every few hours); any other value pins that model id.
  proModel: env("OPENAI_MODEL_PRO") ?? "auto:smart",
  freeModel: env("OPENAI_MODEL_FREE") ?? "auto:fast",
  // Tried in order when the model above is unavailable or the model list can't be fetched.
  fallbackModels: (env("OPENAI_MODEL") ?? "gpt-5-mini,gpt-4.1-mini").split(",").map((m) => m.trim()).filter(Boolean),
  maxOutputTokens: int("OPENAI_MAX_TOKENS", 1500),

  // "Google in ContextFlow": Gemini with Grounding with Google Search. Without a key the mode
  // answers SEARCH_UNAVAILABLE. "auto" picks the newest stable Gemini Flash from the model list.
  // Trimmed: a key pasted into the Netlify UI easily picks up a trailing space or newline.
  geminiKey: (env("GEMINI_API_KEY") ?? "").trim(),
  geminiModel: env("GEMINI_MODEL") ?? "auto",
  geminiFallbackModels: (env("GEMINI_FALLBACK_MODELS") ?? "gemini-3.8-flash,gemini-3.6-flash,gemini-2.5-flash").split(",").map((m) => m.trim()).filter(Boolean),
  geminiMaxOutputTokens: int("GEMINI_MAX_TOKENS", 4096),
  // Google answers count against Pro's weekly answers; these cap the search share (each grounded answer is billed per
  // search query on top of tokens). Free and Own key (2.8, Б8, the owner on 2026-11-24: «да»): Google answers have only
  // their own cap a day and don't take from the free answers. SEARCH_FREE_APART=off counts them in the free answers again.
  searchFreeDailyLimit: int("SEARCH_FREE_DAILY_LIMIT", 3),
  searchFreeApart: (env("SEARCH_FREE_APART") ?? "on").trim() !== "off",
  searchProWeeklyLimit: int("SEARCH_PRO_WEEKLY_LIMIT", 100),
  searchGlobalDailyLimit: int("SEARCH_GLOBAL_DAILY_LIMIT", 1500),

  appStoreBundleId: env("APPSTORE_BUNDLE_ID") ?? "com.contextflow.app",
  // Sandbox purchases are what App Review and TestFlight use, so they must be accepted in production too.
  acceptSandbox: (env("APPSTORE_ACCEPT_SANDBOX") ?? "true") !== "false",
  // Extra time after expiresDate before a subscription stops working on the server
  // (covers clock skew and the billing grace period while the device refreshes).
  entitlementLeewayMs: int("ENTITLEMENT_LEEWAY_HOURS", 48) * 3600_000,

  freeDailyLimit: int("FREE_DAILY_LIMIT", 5),
  // Answers in the guided first request that don't count against the free ones, per install, ever (2.6, tour.mts).
  tourFreeAnswers: int("TOUR_FREE_ANSWERS", 3),
  freeIpDailyLimit: int("FREE_IP_DAILY_LIMIT", 40),
  freeGlobalDailyLimit: int("FREE_GLOBAL_DAILY_LIMIT", 3000),
  proWeeklyLimit: int("PRO_WEEKLY_LIMIT", 375),
  // Ultra (2.6): everything in Pro (its answers, the same weekly allowance unless set apart) and read aloud,
  // find similar and more watched pages. Read aloud counts seconds of audio, find similar counts searches, a week
  // per subscription (Monday, UTC); the global caps only stop runaway spend (nobody sees them).
  ultra: {
    weeklyLimit: int("ULTRA_WEEKLY_LIMIT", int("PRO_WEEKLY_LIMIT", 375)),
    speakWeeklySeconds: int("ULTRA_SPEAK_WEEKLY_SECONDS", ULTRA_DEFAULTS.speakWeeklySeconds),
    // Room over the week's minutes for a text that's already playing (its later parts), so it never ends in another voice.
    speakFinishSeconds: int("ULTRA_SPEAK_FINISH_SECONDS", 300),
    speakGlobalDailySeconds: int("SPEAK_GLOBAL_DAILY_SECONDS", 200_000),
    // Audio made a week per subscription, as a share of the allowance (build 92: the allowance counts what's heard;
    // parts made ahead, never heard, repeats and hand-offs are ours, up to this).
    speakMadePercent: int("ULTRA_SPEAK_MADE_PERCENT", 150),
    // Find similar's daily safety caps (per install, for everyone) belong to its engine (config.similar, /api/v2/similar).
    similarWeekly: int("ULTRA_SIMILAR_WEEKLY", ULTRA_DEFAULTS.similarWeekly)
  },
  // 2.8 (В7.4): Pro's weekly tastes of Ultra, per subscription (src/shared/plan.ts PRO_TASTE_DEFAULTS); 0: none.
  taste: {
    speakWeeklySeconds: Math.max(0, int("PRO_TASTE_SPEAK_SECONDS", PRO_TASTE_DEFAULTS.speakWeeklySeconds)),
    similarWeekly: Math.max(0, int("PRO_TASTE_SIMILAR_WEEKLY", PRO_TASTE_DEFAULTS.similarWeekly))
  },
  // Read aloud (2.6, Ultra): Gemini TTS through our server with GEMINI_API_KEY, streamed as headerless PCM.
  // "auto" picks the newest stable model of the kind from the model list (like GEMINI_MODEL); Flash-Lite speaks
  // ~100 languages, the full Flash TTS the rest (TTS_FULL_LANGS, ISO 639-1/-3 codes Flash-Lite lacks).
  speak: {
    liteModel: (env("TTS_MODEL") ?? "auto").trim(),
    fullModel: (env("TTS_FULL_MODEL") ?? "auto").trim(),
    liteFallback: (env("TTS_FALLBACK_MODELS") ?? "gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview").split(",").map((m) => m.trim()).filter(Boolean),
    fullFallback: (env("TTS_FULL_FALLBACK_MODELS") ?? "gemini-3.8-flash-tts,gemini-3.1-flash-tts-preview").split(",").map((m) => m.trim()).filter(Boolean),
    fullLangs: (env("TTS_FULL_LANGS") ?? "ba,bem,bjn,crh,dyu,dz,fi,gn,ig,kab,lb,lt,ltg,min,my,oc,pag,sd,sl,so,ss,st,sv,sw,tg,th,ti,als,ug").split(",").map((l) => l.trim().toLowerCase()).filter(Boolean),
    voice: (env("TTS_VOICE") ?? "Kore").trim(),
    // Characters per request: the client sends a long text in parts (a first short one, for a quick start).
    maxChars: int("TTS_MAX_CHARS", 3000),
    // USD per million tokens, for the spend in the logs. Google doubles them from 2027-01-01 (see TTS_PRICES_2027).
    prices: {
      lite: { text: Number(env("TTS_PRICE_TEXT") ?? 0.5), audio: Number(env("TTS_PRICE_AUDIO") ?? 6) },
      full: { text: Number(env("TTS_FULL_PRICE_TEXT") ?? 0.5), audio: Number(env("TTS_FULL_PRICE_AUDIO") ?? 9) }
    },
    pricesFrom2027: (env("TTS_PRICES_2027") ?? "on").trim() !== "off",
    // Text for listening (/api/v2/speak-script, the owner's note): Claude Haiku rewrites tables, lists, code and
    // symbols into speech before the voice reads it. SPEAK_SCRIPT=off: the device's own rules only. The caps only stop
    // runaway clients (characters a request; requests a day per subscription and for everyone).
    scriptEnabled: (env("SPEAK_SCRIPT") ?? "on").trim() !== "off",
    scriptModel: (env("SPEAK_SCRIPT_MODEL") ?? "claude-haiku-5-5").trim(),
    scriptMaxChars: int("SPEAK_SCRIPT_MAX_CHARS", 6000),
    scriptDaily: int("SPEAK_SCRIPT_DAILY", 400),
    scriptGlobalDaily: int("SPEAK_SCRIPT_GLOBAL_DAILY", 60_000)
  },
  // Quick insert's AI (Claude Haiku 5.5): marking a template's blanks, filling them from the page, finding a
  // template by meaning. The owner's choice: Free fills its blanks with AI 5 times a day (apart from the 5
  // answers), Pro and Own key without a limit; marking and search have no limit for anyone. The caps
  // marked "safety" only stop abuse and runaway clients, nobody sees them.
  insert: {
    model: env("INSERT_MODEL") ?? "claude-haiku-5-5",
    fillFreeDaily: int("INSERT_FILL_FREE_DAILY", 5),
    // Safety: AI fills a day per paid subscription, marks and searches a day per install, and all of them a day.
    fillPaidDaily: int("INSERT_FILL_PAID_DAILY", 1000),
    markDaily: int("INSERT_MARK_DAILY", 300),
    ipDaily: int("INSERT_IP_DAILY", 1000),
    globalDaily: int("INSERT_GLOBAL_DAILY", 60_000),
    // Quick insert's counters accepted per install a day (apart from the funnel's).
    eventDaily: int("INSERT_EVENT_DAILY", 300),
    // USD per million tokens, for the spend in the logs (Claude Haiku 5.5 list prices up to 100K tokens).
    priceIn: Number(env("INSERT_PRICE_IN") ?? 0.1),
    priceOut: Number(env("INSERT_PRICE_OUT") ?? 0.5)
  },
  // Translating a page in place (2.7, /api/v2/translate): the same fast Haiku as quick insert. The owner's rule: a
  // page (one address in one language) counts as one answer, from Free's 5 a day or the Pro and Ultra week; more of
  // the same page (scrolling, new blocks, translating again after "Original") doesn't count again that week. The
  // character caps are safety only (nobody sees them): per page a week, per subscription or install a day, per
  // address a day and for everyone a day.
  translate: {
    enabled: (env("TRANSLATE") ?? "on").trim() !== "off",
    model: (env("TRANSLATE_MODEL") ?? env("INSERT_MODEL") ?? "claude-haiku-5-5").trim(),
    // Lines that came back without their tags or in their own language are tried once more with this model (bigger,
    // priced as answers in the logs).
    retryModel: (env("TRANSLATE_RETRY_MODEL") ?? "claude-sonnet-5-5").trim(),
    // How much the model thinks first: "low" is the quickest; "medium" or "high" if translations need more care.
    effort: (["low", "medium", "high"].includes((env("TRANSLATE_EFFORT") ?? "").trim()) ? (env("TRANSLATE_EFFORT") ?? "").trim() : "low") as "low" | "medium" | "high",
    pageChars: int("TRANSLATE_PAGE_CHARS", 300_000),
    dailyChars: int("TRANSLATE_DAILY_CHARS", 3_000_000),
    ipDailyChars: int("TRANSLATE_IP_DAILY_CHARS", 6_000_000),
    globalDailyChars: int("TRANSLATE_GLOBAL_DAILY_CHARS", 150_000_000),
    // A batch of blocks per model call (characters), the calls a request runs at once, and the whole request's time.
    batchChars: int("TRANSLATE_BATCH_CHARS", 2_500),
    firstBatchChars: int("TRANSLATE_FIRST_BATCH_CHARS", 900),
    parallel: int("TRANSLATE_PARALLEL", 4),
    budgetMs: int("TRANSLATE_BUDGET_MS", 50_000),
    // The page's controls translated alone (buttons, menus, labels) are free on every plan (build 107, the owner's
    // decision). A day's caps per install (per subscription for Pro and Ultra): plenty for a person (a page's controls
    // are 1,000 to 3,000 characters), useless as a free translator (80 characters a piece, 60,000 a day).
    controls: {
      dailyPages: int("TRANSLATE_CONTROLS_DAILY_PAGES", 40),
      dailyRequests: int("TRANSLATE_CONTROLS_DAILY_REQUESTS", 120),
      dailyChars: int("TRANSLATE_CONTROLS_DAILY_CHARS", 60_000),
      ipDailyChars: int("TRANSLATE_CONTROLS_IP_DAILY_CHARS", 600_000),
      globalDailyChars: int("TRANSLATE_CONTROLS_GLOBAL_DAILY_CHARS", 30_000_000)
    }
  },
  // Page watch's AI (2.5, the same Haiku as quick insert, INSERT_MODEL): a plan when a watch is made, a judge
  // after a change. The owner's choice: not counted against answers; these caps only stop runaway clients.
  watch: {
    planDaily: int("WATCH_PLAN_DAILY", 100),
    judgeDaily: int("WATCH_JUDGE_DAILY", 30),
    ipDaily: int("WATCH_IP_DAILY", 1000),
    globalDaily: int("WATCH_GLOBAL_DAILY", 40_000)
  },
  // «Проверить» и «Переписать» (2.7, /api/v2/write; the same Haiku as quick insert). The owner's rule: a tap is one
  // answer, from Free's 5 a day or the Pro and Ultra week. These caps are safety only (nobody sees them): taps per
  // subscription or install a day, per address a day and for everyone a day.
  write: {
    enabled: (env("WRITE") ?? "on").trim() !== "off",
    tapDaily: int("WRITE_TAP_DAILY", 300),
    ipDaily: int("WRITE_IP_DAILY", 3000),
    globalDaily: int("WRITE_GLOBAL_DAILY", 80_000),
    // Live underlines (Pro and Ultra, not counted as answers): paragraphs checked per subscription a day, per address,
    // for everyone. When one runs out the underlines stop for the day without a word.
    liveDaily: int("WRITE_LIVE_DAILY", 1500),
    liveIpDaily: int("WRITE_LIVE_IP_DAILY", 6000),
    liveGlobalDaily: int("WRITE_LIVE_GLOBAL_DAILY", 400_000)
  },
  // Calendar and Reminders (2.7, /api/v2/item; the same Haiku): free for everyone and not counted against answers
  // (the owner's choice); these caps only stop runaway clients.
  items: {
    installDaily: int("ITEMS_INSTALL_DAILY", 60),
    ipDaily: int("ITEMS_IP_DAILY", 600),
    globalDaily: int("ITEMS_GLOBAL_DAILY", 30_000)
  },
  // "Find similar" (2.6, Ultra; /api/v2/similar). SIMILAR_ENGINES says which engines people can reach in
  // production: "" (the default: none, the endpoint answers UNAVAILABLE), "a" (ours, checked), "b" (Google,
  // Gemini grounding, shown as is) or "a,b". Off production (deploy previews, `netlify dev`) the evaluation
  // script (tools/similar/eval.mts) reaches both with a token derived from the service key; nothing else does.
  similar: {
    engines: (env("SIMILAR_ENGINES") ?? "").split(",").map((s) => s.trim()).filter((s) => s === "a" || s === "b"),
    planModel: (env("SIMILAR_PLAN_MODEL") ?? "claude-haiku-5-5").trim(),
    searchModel: (env("SIMILAR_SEARCH_MODEL") ?? "claude-haiku-5-5").trim(),
    // Empty: web_search_20260209 (dynamic filtering) on Sonnet and Opus, web_search_20250305 on Haiku.
    searchTool: (env("SIMILAR_SEARCH_TOOL") ?? "").trim(),
    writeModel: (env("SIMILAR_WRITE_MODEL") ?? "claude-sonnet-5-5").trim(),
    // Candidate pages opened per search, and the whole run's time (the function has a minute).
    maxPages: int("SIMILAR_MAX_PAGES", 12),
    // 2.6 speed-up: items streamed to the panel as each passes the checks, and at most two follow-up searches for
    // items named without their own page. Searching stays one call ("single"): the parallel calls ("parallel", one
    // per search) were faster but brought more list pages, and in the 48-page comparison 7 items named from them
    // weren't really on them (0 before), so that part was rolled back.
    searchMode: (env("SIMILAR_SEARCH_MODE") ?? "single").trim() === "parallel" ? "parallel" as const : "single" as const,
    followUps: int("SIMILAR_FOLLOW_UPS", 2),
    // Build 93: what reviewers say about the top items (a review search for those without a rating of their own).
    reviews: (env("SIMILAR_REVIEWS") ?? "on").trim() !== "off",
    // Build 94: before saying an item lacks something, the brand's other models on its site (SIMILAR_SIBLINGS=off: none).
    siblings: (env("SIMILAR_SIBLINGS") ?? "on").trim() !== "off",
    streamItems: (env("SIMILAR_STREAM") ?? "on").trim() !== "off",
    // Near them: a shop abroad's delivery page is read before it's offered; one that ships only elsewhere is dropped.
    // On by default for 2.6, owner's call (2026-11-11: «Даже 1 ошибка из 8 для начала не плохо»); SIMILAR_SHIP_CHECK=off:
    // not read. `shipsTo` reads refusals and country names in any form; on delivery pages it hadn't seen it still said
    // "ships there" wrongly about one time in eight, so a model reading the page with a quote that must be on it is next.
    shipCheck: (env("SIMILAR_SHIP_CHECK") ?? "on").trim() !== "off",
    // Who reads a delivery page: a small model whose quote our code checks on the page (2.6, measured on 103 labelled
    // pages: fewer wrong "ships there" and wrong drops than the rules, and fewer "yes" found), or our rules alone.
    shipReader: (env("SIMILAR_SHIP_READER") ?? "model").trim() === "rules" ? ("rules" as const) : ("model" as const),
    // A second search call beside the plan's, from the start, for things of the same kind (one search), instead of a
    // later round when few were found (SIMILAR_ALT_SEARCH=off: the later round).
    altSearch: (env("SIMILAR_ALT_SEARCH") ?? "on").trim() !== "off",
    budgetMs: int("SIMILAR_BUDGET_MS", 52_000),
    // Pages a site won't open to servers may fill a list that has fewer than 3 checked items (marked "not opened").
    allowUnchecked: (env("SIMILAR_ALLOW_UNCHECKED") ?? "on").trim() !== "off",
    // Safety caps (the Ultra allowance itself comes with the Ultra plan): per install a day, and for everyone.
    installDaily: int("SIMILAR_INSTALL_DAILY", 40),
    globalDaily: int("SIMILAR_GLOBAL_DAILY", 5_000),
    // 2.7: the light search for Own key and Pro (the owner): searches a week per device; a week per network address
    // (several devices behind one) and for everyone a day scale with it (they only stop runaway spend); a Pro search
    // also counts as this many of Pro's answers. Its writer is the small model; it searches twice, opens 6 pages, and
    // skips reviews, "near me" and the delivery check.
    lightWeekly: LIGHT_WEEKLY,
    lightIpWeekly: int("SIMILAR_LIGHT_IP_WEEKLY", LIGHT_WEEKLY * 5),
    lightGlobalDaily: int("SIMILAR_LIGHT_GLOBAL_DAILY", LIGHT_WEEKLY * 200),
    proAnswers: int("SIMILAR_PRO_ANSWERS", SIMILAR_PRO_ANSWERS),
    lightWriteModel: (env("SIMILAR_LIGHT_WRITE_MODEL") ?? "claude-haiku-5-5").trim(),
    // USD, for the spend in the logs: Anthropic web search per search; Gemini 3.8 Flash per million tokens
    // (to 2026-12-31; $1.50/$7.50 from 2027) and Google Search grounding per query (after 5,000 free a month).
    searchPrice: Number(env("SIMILAR_SEARCH_PRICE") ?? 0.01),
    geminiPriceIn: Number(env("GEMINI_PRICE_IN") ?? 0.75),
    geminiPriceOut: Number(env("GEMINI_PRICE_OUT") ?? 3.75),
    groundingPrice: Number(env("GEMINI_GROUNDING_PRICE") ?? 0.014)
  },
  legacyIpDailyLimit: int("LEGACY_IP_DAILY_LIMIT", 10),

  ipPepper: env("CF_IP_PEPPER") ?? "contextflow-ip-v1",

  // Bearer token for GET /api/v2/admin/usage (the /analytics page). Unset = endpoint disabled.
  adminToken: (env("ADMIN_TOKEN") ?? "").trim(),
  // X App Conversion API (X Ads Manager → Send events to X App Conversion API → Generate access token).
  // Unset = nothing is sent to X.
  xAppConversionToken: (env("X_APP_CONVERSION_TOKEN") ?? "").trim(),
  // Own-key usage reports accepted per install per day (they only feed analytics).
  ownKeyReportDailyLimit: int("OWN_KEY_REPORT_DAILY_LIMIT", 1000),
  // Funnel events (app opened, extension switched on) accepted per id per day.
  eventDailyLimit: int("EVENT_DAILY_LIMIT", 30),
  // Requests with feature steps ("use", one step or a batch of up to 25) accepted per id per day.
  useEventDailyLimit: int("USE_EVENT_DAILY", 1000),
  // App Store offer code for free users who ran out of answers (Pro, first month off; set up in App Store
  // Connect on pro.monthly). PRO_OFFER_CODE=off stops offering it; PRO_OFFER_DISCOUNT is what the panel says.
  proOfferCode: (env("PRO_OFFER_CODE") ?? "CONTEXTFLOW50").trim(),
  proOfferDiscount: int("PRO_OFFER_DISCOUNT", 50),
  // Own key → Pro at a discount: a promotional offer on pro.monthly (App Store Connect) that the server signs
  // with an In-App Purchase key. Until all three are set, Own-key users are offered Pro at full price only.
  // PROMO_DISCOUNT is what the panel and the app say (the App Store shows the real price before paying).
  promoOfferId: (env("PROMO_OFFER_ID") ?? "").trim(),
  promoKeyId: (env("PROMO_KEY_ID") ?? "").trim(),
  // The key's .p8 text (PEM); newlines may come as "\n".
  promoPrivateKey: (env("PROMO_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n").trim(),
  promoDiscount: int("PROMO_DISCOUNT", 50),
  promoProductId: (env("PROMO_PRODUCT_ID") ?? "com.contextflow.pro.monthly").trim(),
  // Apps that may ask for a signature (the iOS and macOS apps share one bundle id).
  appBundleIds: (env("APP_BUNDLE_IDS") ?? "com.contextflow.app").split(",").map((s) => s.trim()).filter(Boolean),

  // Organizing the chats (2.5, Pro, by consent): /api/v2/organize turns message texts into vectors and checks
  // tag candidates, and keeps nothing; /api/v2/status gives the panel and the app the thresholds below.
  // ORGANIZE=off switches the suggestions off everywhere (the devices stop asking).
  organize: {
    enabled: (env("ORGANIZE") ?? "on").trim() !== "off",
    embedModel: (env("ORGANIZE_EMBED_MODEL") ?? "text-embedding-3-small").trim(),
    dims: int("ORGANIZE_DIMS", 256),
    // The tag check: Claude Haiku 5.5, and OpenAI's smallest model when Claude can't answer.
    judgeModel: (env("ORGANIZE_JUDGE_MODEL") ?? "claude-haiku-5-5").trim(),
    judgeFallback: (env("ORGANIZE_JUDGE_FALLBACK") ?? "gpt-5-nano").trim(),
    // Requests a Pro subscriber may make a day (vectors go in batches of up to 128 texts), and all together.
    embedDaily: int("ORGANIZE_EMBED_DAILY", 150),
    tagsDaily: int("ORGANIZE_TAGS_DAILY", 300),
    // Names by topic (2.6): "Name by topic", and checks of a chat's name as its topic changes.
    nameDaily: int("ORGANIZE_NAME_DAILY", 200),
    globalDaily: int("ORGANIZE_GLOBAL_DAILY", 100_000),
    // Calibrating the thresholds (tools/organize/calibrate.mts) on a deploy preview: this token stands in for
    // Pro there, never in production. Set it for the Deploy Previews context only.
    evalToken: (env("ORGANIZE_EVAL_TOKEN") ?? "").trim(),
    // The quality thresholds (src/shared/organize.ts): JSON with any of them, e.g. {"moveT":0.5}.
    thresholds: organizeConfig(parsed(env("ORGANIZE_THRESHOLDS"))),
    // USD per million tokens, for the spend in the logs (text-embedding-3-small; Claude Haiku 5.5 up to 100K).
    embedPrice: Number(env("ORGANIZE_EMBED_PRICE") ?? 0.02),
    judgePriceIn: Number(env("ORGANIZE_JUDGE_PRICE_IN") ?? 0.1),
    judgePriceOut: Number(env("ORGANIZE_JUDGE_PRICE_OUT") ?? 0.5)
  },
  // Invite a friend (2.7, plan section 5; /api/v2/invite). The friend: extra free answers a day for the first days.
  // The inviter: the App Store offer codes below (first month off, rule 3.1.1) once a friend has asked on two
  // different days. INVITE=off hides it (the panel and the app don't show it; codes already entered keep their bonus).
  invite: {
    enabled: (env("INVITE") ?? "on").trim() !== "off",
    friendDaily: int("INVITE_FRIEND_DAILY", 5),
    friendDays: int("INVITE_FRIEND_DAYS", 7),
    // A code can be entered while the install is this new (days).
    newDays: int("INVITE_NEW_DAYS", 7),
    // Days with answers that make a friend active.
    activeDays: int("INVITE_ACTIVE_DAYS", 2),
    // Friends one code takes in all, and a day (a cap per inviter).
    cap: int("INVITE_CAP", 20),
    codeDaily: int("INVITE_CODE_DAILY", 10),
    // Codes entered and invite screens asked for, per install or address a day.
    triesDaily: int("INVITE_TRIES_DAILY", 10),
    stateDaily: int("INVITE_STATE_DAILY", 200),
    // Ultra's offer code, set up in App Store Connect like Pro's (proOfferCode); empty: only Pro is offered.
    ultraOfferCode: (env("ULTRA_OFFER_CODE") ?? "").trim(),
    ultraOfferDiscount: int("ULTRA_OFFER_DISCOUNT", 50),
    // The director's proposal, not decided by the owner yet: when both discounts are used, the inviter takes extra
    // answers like the friend's instead (one week per active friend). Off until INVITE_INVITER_ANSWERS=on.
    inviterAnswers: (env("INVITE_INVITER_ANSWERS") ?? "off").trim() === "on"
  },
  // Apple DeviceCheck (invite a friend: one friend's bonus per device). A DeviceCheck key from developer.apple.com →
  // Keys; until it's set, codes are entered without the device check (address and install limits still hold).
  deviceCheck: {
    keyId: (env("DEVICECHECK_KEY_ID") ?? "").trim(),
    teamId: (env("DEVICECHECK_TEAM_ID") ?? "P9NCXXTCU8").trim(),
    // The key's .p8 text (PEM); newlines may come as "\n".
    privateKey: (env("DEVICECHECK_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n").trim()
  },
  // Collections (2.7, Pro, under the one AI consent): /api/v2/collect places a card, lays out a collection's sections,
  // compares cards and sums a collection up, with the organizing model above (Claude Haiku 5.5, OpenAI's smallest
  // when Claude can't), and keeps nothing. COLLECT=off switches the AI parts off (the devices get OFF).
  collect: {
    enabled: (env("COLLECT") ?? "on").trim() !== "off",
    // Requests a Pro subscriber may make a day, per op, and all together.
    placeDaily: int("COLLECT_PLACE_DAILY", 200),
    layoutDaily: int("COLLECT_LAYOUT_DAILY", 30),
    compareDaily: int("COLLECT_COMPARE_DAILY", 40),
    summaryDaily: int("COLLECT_SUMMARY_DAILY", 40),
    globalDaily: int("COLLECT_GLOBAL_DAILY", 20_000)
  },
  // The agent (2.7.1, /api/v2/act): Pro and Ultra only, one model call per step, every call checked by code
  // (src/shared/agent). AGENT=off switches it off (the panel gets OFF). The limits: the owner's (src/shared/plan.ts
  // AGENT_DEFAULTS); Amazon is blocked unless AGENT_BLOCK_AMAZON=off.
  agent: {
    enabled: (env("AGENT") ?? "on").trim() !== "off",
    // The driver: Claude Haiku 5.5; a step it failed twice in a row goes to the stronger model — within decision 54's one
    // count a task (hard.mts, HARD_CAP). The check of a step against the person's request: Claude Haiku 5.5.
    model: (env("AGENT_MODEL") ?? "claude-haiku-5-5").trim(),
    strongModel: (env("AGENT_STRONG_MODEL") ?? "claude-sonnet-5-5").trim(),
    checkModel: (env("AGENT_CHECK_MODEL") ?? "claude-haiku-5-5").trim(),
    // The task's plan before its first step (the plan card): one call.
    planModel: (env("AGENT_PLAN_MODEL") ?? "claude-haiku-5-5").trim(),
    // (Decision 42, round 149: the plan's own reasoning off by default — round 148's arm: 3.9 s against 15.2 s, no cut, the
    // same outcomes; a measuring request's planThinking «on» or «off» overrides it.)
    planThinkingOff: (env("AGENT_PLAN_THINKING") ?? "off").trim() !== "on",
    // (Decision 48, the owner 2026-11-30: «Добавляй сильную модель». One step from the stronger model before a question
    // goes to the person on a flexible request, and one at step 20 — at most two such steps a task, the driver as now.
    // On by default; AGENT_HARD_STEP=off restores the behaviour before it. More triggers or a higher cap need his word.)
    hardStep: (env("AGENT_HARD_STEP") ?? "on").trim() !== "off",
    // (Round 145, the director: medium — M1 15/24 against L1 13/24; a slower effort only when two or more runs better.)
    effort: (env("AGENT_EFFORT") ?? "medium").trim() as "low" | "medium" | "high",
    proDaily: int("AGENT_PRO_DAILY", AGENT_DEFAULTS.proDaily),
    ultraDaily: int("AGENT_ULTRA_DAILY", AGENT_DEFAULTS.ultraDaily),
    deferredPro: int("AGENT_DEFERRED_PRO", AGENT_DEFAULTS.deferredPro),
    deferredUltra: int("AGENT_DEFERRED_ULTRA", AGENT_DEFAULTS.deferredUltra),
    maxSteps: int("AGENT_MAX_STEPS", AGENT_DEFAULTS.maxSteps),
    // Safety caps: tasks a day per network address, and steps a day for everyone together.
    ipDaily: int("AGENT_IP_DAILY", 60),
    globalDailySteps: int("AGENT_GLOBAL_DAILY_STEPS", 200_000),
    blockAmazon: (env("AGENT_BLOCK_AMAZON") ?? "on").trim() !== "off",
    // More hosts to keep the agent off, or to let it act on (comma lists).
    blockHosts: (env("AGENT_BLOCK_HOSTS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    allowHosts: (env("AGENT_ALLOW_HOSTS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    // Signs a task's token (later steps prove the task was counted). Without it, one derived from the service key.
    taskSecret: (env("AGENT_TASK_SECRET") ?? "").trim(),
    // USD per million tokens, for the spend in the logs (list prices: Haiku 5.5 up to 100K tokens, Sonnet 5.5; Haiku's
    // cache read taken as a tenth of its input price, the usual ratio, not in the price list we checked).
    prices: {
      "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01 },
      "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1 }
    } as Record<string, { in: number; out: number; cacheRead: number }>
  },
  // Site counter (/api/v2/site): visits and App Store taps accepted per address per day, and in all per day.
  siteDailyLimit: int("SITE_DAILY_LIMIT", 300),
  siteGlobalDailyLimit: int("SITE_GLOBAL_DAILY_LIMIT", 20000)
}

/** Product id → plan, for every product we sell (src/shared/plan.ts; the app and App Store Connect match it). */
export const PRODUCTS: Readonly<Record<string, PaidPlan>> = Object.fromEntries(
  (Object.keys(PLAN_PRODUCTS) as PaidPlan[]).flatMap((plan) => PLAN_PRODUCTS[plan].map((id) => [id, plan]))
)

export type { PaidPlan, Plan } from "../../src/shared/plan.ts"
