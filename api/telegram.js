// Oltin Telegram bot: an AI assistant that helps clients find their dream home, in Uzbek, Russian or English.
//
//   POST /api/telegram                    Telegram sends every new message here (the webhook)
//   GET  /api/telegram?setup=<secret>     one-time: tells Telegram to use this address, and sets the bot's menu
//
// It knows every home on the site: the listings in src/data.js plus the owners' live listings in Firestore.
// It shows matching homes as photo cards with a link to the site, and when a client wants a viewing or a call
// it collects their phone number and sends the request to your Telegram chat (and to the admin panel's leads).
//
// Secrets (Vercel → Project → Settings → Environment Variables), never in the site's code:
//   TELEGRAM_BOT_TOKEN       from @BotFather
//   GEMINI_API_KEY           free AI, from aistudio.google.com/apikey
//   GROQ_API_KEY             optional second free AI, from console.groq.com/keys (used when Gemini is busy or over its limit)
//   OPENAI_API_KEY           optional paid AI, from platform.openai.com
//   With no AI key at all, or when every AI is down, the bot still works: it uses the site's own home finder (api/_finder.js).
//   TELEGRAM_WEBHOOK_SECRET  any long random text you make up (letters, digits, _ and -); guards the webhook
//   TELEGRAM_ADMIN_CHAT      your chat id (or a group's, negative): where client requests go. Optional but recommended.
//   GEMINI_MODEL / GROQ_MODEL / OPENAI_MODEL   optional model names (defaults below)
//   SITE_URL                 optional, default https://oltin-rose.vercel.app
//   FIREBASE_SERVICE_ACCOUNT already set for sign-in; lets the bot remember chats and see owners' listings
import { FLY_VIDEOS, PROPERTIES, UZS_RATE, VIDEO_TOURS, photoUrl } from '../src/data.js';
import { BLOCKED, admin, checkCode, cleanEmail, configured, isAdminUser, issueCode, reply, userForEmail, validEmail } from './_otp.js';
import { PLANS, TOPUP_MAX, credit, getWallet, livePayments, payListing, payPayload, provider, providers, readPayload } from './_wallet.js';
import { leadButtons, leadText, notifyAdmins } from './_notify.js';
import { SLOTS, X, bookingDays, dayLabel, tashDate } from './_bot-text.js';
import { morningReport, quickStats } from './_report.js';
import { rank, understand } from './_finder.js';
import { AVATAR_JPEG } from './_avatar.js';

export const config = { maxDuration: 60 };

const env = (k, d = '') => (process.env[k] || d).trim();
const SITE = () => env('SITE_URL', 'https://oltin-rose.vercel.app').replace(/\/$/, '');
// The AIs to try, in order. All speak the same chat-completions format; free ones first.
const AIS = () =>
  [
    // reasoning_effort "none": answer straight away instead of "thinking" first, which took several seconds
    { name: 'gemini', key: env('GEMINI_API_KEY'), url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: env('GEMINI_MODEL', 'gemini-flash-latest'), fast: { reasoning_effort: env('GEMINI_REASONING', 'none') } },
    { name: 'gemini-lite', fast: { reasoning_effort: 'none' }, key: env('GEMINI_API_KEY'), url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: env('GEMINI_LITE_MODEL', 'gemini-flash-lite-latest') },
    { name: 'groq', key: env('GROQ_API_KEY'), url: 'https://api.groq.com/openai/v1/chat/completions', model: env('GROQ_MODEL', 'openai/gpt-oss-120b') },
    { name: 'openai', key: env('OPENAI_API_KEY'), url: 'https://api.openai.com/v1/chat/completions', model: env('OPENAI_MODEL', 'gpt-4o-mini') },
  ]
    .filter((a) => a.key)
    .map((a) => (AI_NO_FAST.has(a.name) ? { ...a, fast: null } : a));
const down = new Map(); // an AI that just failed is skipped for a few minutes
const AI_NO_FAST = new Set(); // models that refused reasoning_effort
const HISTORY = 20; // messages remembered per chat
const MAX_CARDS = 4; // homes shown at once

// ---------------------------------------------------------------- texts the bot says without the AI
const T = {
  en: {
    start: 'Hi! I’m the Oltin assistant 🏡\nTell me about your dream home: type, area, budget, bedrooms, anything you want (a pool, mountain views…). I’ll find the best matches.\nI can also draw your dream home: try /draw 🎨',
    open: 'Open on the site', want: 'Book a viewing',
    askPhone: 'Great choice! Tap the button below to share your phone number, or just type it, and our agent will call you.',
    share: '📱 Share my phone number',
    thanks: 'Thank you! Our agent will contact you soon. Anything else I can help you find?',
    reset: 'Done, let’s start over. What kind of home are you looking for?',
    error: 'Sorry, something went wrong on my side. Please try again in a minute.',
    voice: 'I can only read text for now. Please type your message 🙂',
    tour: '🖼 Photos & tour', tour3d: '🏛 3D tour', similar: '🔎 Similar homes', mortgage: '💳 Mortgage',
    again: '🔁 Another version', interior: '🛋 Show the interior', realLike: '🏠 Real homes like this',
    mortTitle: (t) => `💳 <b>Mortgage for ${t}</b>`, down: 'Down payment', term: 'Term', yrs: 'yrs', monthly: 'Monthly payment', loan: 'Loan', rateNote: (r) => `Example at ${r}% a year. Our agent will find the best bank offer.`,
    sawPhoto: 'Nice photo! Let me look…', noEyes: 'I can’t look at photos right now. Describe what you like in words and I’ll find it.',
    drawn: '✨ An AI sketch of your idea, not a real listing. Want me to find real homes like this?',
    drawing: '🎨 Drawing it… about 20 seconds.',
    drawFail: 'Sorry, the drawing service is busy right now. Try again in a minute.',
    beds: 'bedrooms',
  },
  ru: {
    start: 'Здравствуйте! Я помощник Oltin 🏡\nРасскажите о доме мечты: тип, район, бюджет, спальни, пожелания (бассейн, вид на горы…). Я подберу лучшие варианты.\nЕщё могу нарисовать дом вашей мечты: /draw 🎨',
    open: 'Открыть на сайте', want: 'Записаться на просмотр',
    askPhone: 'Отличный выбор! Нажмите кнопку ниже, чтобы отправить номер телефона, или просто напишите его, и наш агент вам позвонит.',
    share: '📱 Отправить мой номер',
    thanks: 'Спасибо! Наш агент скоро свяжется с вами. Чем ещё могу помочь?',
    reset: 'Готово, начнём сначала. Какой дом вы ищете?',
    error: 'Извините, что-то пошло не так. Попробуйте ещё раз через минуту.',
    voice: 'Пока я понимаю только текст. Напишите, пожалуйста, сообщение 🙂',
    tour: '🖼 Фото и тур', tour3d: '🏛 3D-тур', similar: '🔎 Похожие дома', mortgage: '💳 Ипотека',
    again: '🔁 Другой вариант', interior: '🛋 Показать интерьер', realLike: '🏠 Настоящие дома как этот',
    mortTitle: (t) => `💳 <b>Ипотека: ${t}</b>`, down: 'Первый взнос', term: 'Срок', yrs: 'лет', monthly: 'Платёж в месяц', loan: 'Кредит', rateNote: (r) => `Пример при ${r}% годовых. Агент подберёт лучшее предложение банка.`,
    sawPhoto: 'Отличное фото! Сейчас посмотрю…', noEyes: 'Сейчас я не могу посмотреть фото. Опишите словами, что вам нравится, и я найду.',
    drawn: '✨ Эскиз вашей идеи от ИИ, это не реальный объект. Подобрать похожие настоящие дома?',
    drawing: '🎨 Рисую… примерно 20 секунд.',
    drawFail: 'Извините, сервис рисования сейчас занят. Попробуйте через минуту.',
    beds: 'спален',
  },
  uz: {
    start: 'Assalomu alaykum! Men Oltin yordamchisiman 🏡\nOrzuingizdagi uy haqida yozing: turi, hudud, byudjet, xonalar soni, istaklaringiz (basseyn, tog‘ manzarasi…). Men eng mosini topib beraman.\nOrzuingizdagi uyni chizib ham beraman: /draw 🎨',
    open: 'Saytda ochish', want: 'Ko‘rishga yozilish',
    askPhone: 'Ajoyib tanlov! Telefon raqamingizni yuborish uchun pastdagi tugmani bosing yoki raqamni yozing, agentimiz sizga qo‘ng‘iroq qiladi.',
    share: '📱 Raqamimni yuborish',
    thanks: 'Rahmat! Agentimiz tez orada siz bilan bog‘lanadi. Yana nimada yordam beray?',
    reset: 'Tayyor, boshidan boshlaymiz. Qanday uy qidiryapsiz?',
    error: 'Kechirasiz, xatolik yuz berdi. Bir daqiqadan so‘ng qayta urinib ko‘ring.',
    voice: 'Hozircha faqat matnni tushunaman. Iltimos, xabarni yozing 🙂',
    tour: '🖼 Rasmlar va tur', tour3d: '🏛 3D tur', similar: '🔎 O‘xshash uylar', mortgage: '💳 Ipoteka',
    again: '🔁 Boshqa variant', interior: '🛋 Ichkarisini ko‘rsat', realLike: '🏠 Shunga o‘xshash haqiqiy uylar',
    mortTitle: (t) => `💳 <b>Ipoteka: ${t}</b>`, down: 'Boshlang‘ich to‘lov', term: 'Muddat', yrs: 'yil', monthly: 'Oylik to‘lov', loan: 'Kredit', rateNote: (r) => `Yillik ${r}% bo‘yicha misol. Agentimiz eng yaxshi bank taklifini topadi.`,
    sawPhoto: 'Zo‘r rasm! Hozir ko‘rib chiqaman…', noEyes: 'Hozir rasmni ko‘ra olmayman. Nima yoqishini so‘z bilan yozing, men topib beraman.',
    drawn: '✨ G‘oyangizning sun’iy intellekt chizgan eskizi, haqiqiy e’lon emas. Shunga o‘xshash haqiqiy uylarni topib beraymi?',
    drawing: '🎨 Chizyapman… taxminan 20 soniya.',
    drawFail: 'Kechirasiz, rasm chizish xizmati hozir band. Bir daqiqadan so‘ng urinib ko‘ring.',
    beds: 'xona',
  },
};
const langOf = (code) => (/^ru|^be|^uk|^kk/.test(code || '') ? 'ru' : /^uz/.test(code || '') ? 'uz' : 'en');
/** guess the language of a message: Cyrillic means Russian unless it has Uzbek-only letters */
function detect(text, fallback) {
  if (/[қғҳў]/i.test(text)) return 'uz';
  if (/[а-яё]/i.test(text)) return 'ru';
  if (/\b(salom|assalomu|uy|uyi|kerak|qancha|xona|xonali|narx|narxi|bormi|menga|rahmat|qidiryapman|yaxshi|ha|yo'q|yo‘q|gacha|etaj|etajli|etajlik|kvartira|hovli|uchun|rasm|chizib|kerakmi)\b|[og][ʻ‘’'`]/i.test(text)) return 'uz';
  if (/[a-z]/i.test(text)) return /\b(the|i|want|looking|need|house|home|villa|price|hello|hi)\b/i.test(text) ? 'en' : fallback;
  return fallback;
}

// ---------------------------------------------------------------- Telegram
async function tg(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error('telegram', method, j.description || r.status);
  return j;
}
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
/** the AI writes light Markdown; Telegram gets safe HTML */
const md2html = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/^#{1,6}\s*(.+)$/gm, '<b>$1</b>');

async function say(chat, text, extra = {}) {
  const parts = [];
  for (let s = text; s.length; s = s.slice(3800)) parts.push(s.slice(0, 3800));
  for (const p of parts) {
    const r = await tg('sendMessage', { chat_id: chat, text: md2html(p), parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
    if (!r.ok) await tg('sendMessage', { chat_id: chat, text: p, ...extra }); // fall back to plain text
  }
}

// ---------------------------------------------------------------- homes
const abs = (u) => (!u ? '' : u.startsWith('http') ? u : SITE() + (u.startsWith('/') ? u : '/' + u));
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const som = (n) => {
  const v = (n * UZS_RATE) / 1e6; // millions of so'm
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, '')} mlrd so‘m` : `${Math.round(v)} mln so‘m`;
};

let ownerCache = { at: 0, list: [] };
async function ownerListings() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return [];
  if (Date.now() - ownerCache.at < 5 * 60_000) return ownerCache.list;
  try {
    const { db } = admin();
    const snap = await db.collection('listings').where('status', '==', 'live').limit(120).get();
    const now = Date.now();
    const list = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((l) => (l.expires || 0) > now)
      .map((l) => ({
        id: 'o-' + l.id, owner: true, title: l.title, type: l.type, district: l.district, address: l.address,
        price: +l.price || 0, area: +l.area || 0, plot: +l.plot || 0, beds: +l.beds || 0, baths: +l.baths || 0, levels: +l.levels || 0,
        description: l.desc || '', features: [], photo: abs((l.photos || [])[0]), photos: (l.photos || []).map(abs),
        url: `${SITE()}/#/owner/${l.id}`, app: `${SITE()}/?tg=1&owner=${l.id}`, coords: Array.isArray(l.coords) ? l.coords : null,
      }));
    ownerCache = { at: Date.now(), list };
  } catch (e) {
    console.error('owner listings', e.message);
  }
  return ownerCache.list;
}
async function allHomes() {
  const ours = PROPERTIES.map((p) => ({
    id: p.id, title: p.title, type: p.type, district: p.district, price: p.price, area: p.area, plot: p.plot || 0,
    beds: p.beds, baths: p.baths, levels: p.levels, year: p.year, status: p.status, description: p.description,
    features: p.features || [], featured: !!p.featured, mountains: !!p.model?.mountains, coords: p.coords,
    photo: abs(photoUrl(p.photos?.[0] || '', 1200)), photos: (p.photos || []).map((x) => abs(photoUrl(x, 1280))),
    url: `${SITE()}/h/${p.id}.html`, app: `${SITE()}/app.html?home=${p.id}`, has3d: true,
  }));
  return [...ours, ...(await ownerListings())];
}
/** one compact line per home for the AI */
const catalogue = (homes) =>
  homes
    .map((h) =>
      [h.id, h.title, h.type, h.district, usd(h.price), `${h.area}m²`, h.plot ? `plot ${h.plot}m²` : '', `${h.beds}bd/${h.baths}ba`, h.levels ? `${h.levels} levels` : '',
        h.year || '', h.status || '', videoOf(h) ? '🎬 video' : '', h.features.join(', '), h.description.slice(0, 220)]
        .filter(Boolean)
        .join(' | '),
    )
    .join('\n');

async function showHome(chat, h, lang) {
  const t = T[lang];
  const caption =
    `<b>${esc(h.title)}</b>\n${esc(h.type)} · ${esc(h.district)}\n` +
    `<b>${usd(h.price)}</b> (≈ ${som(h.price)})\n` +
    `${h.area} m² · ${h.beds} ${t.beds}${h.baths ? ` · ${h.baths} 🛁` : ''}` +
    (h.features.length ? `\n✨ ${esc(h.features.slice(0, 4).join(' · '))}` : '');
  const reply_markup = {
    inline_keyboard: [
      [{ text: t.tour, callback_data: `tour:${h.id}`.slice(0, 64) }, h.has3d ? { text: t.tour3d, web_app: { url: h.app } } : { text: t.open, web_app: { url: h.app } }],
      videoOf(h) ? [{ text: X[lang].video, callback_data: `vid:${h.id}`.slice(0, 64) }, { text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }] : [{ text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }],
    ],
  };
  const r = h.photo ? await tg('sendPhoto', { chat_id: chat, photo: h.photo, caption, parse_mode: 'HTML', reply_markup }) : { ok: false };
  if (!r.ok) await tg('sendMessage', { chat_id: chat, text: caption, parse_mode: 'HTML', reply_markup, disable_web_page_preview: true });
}

// ---------------------------------------------------------------- a full tour of one home, the mortgage calculator, similar homes
const MORT = { rate: 16, downs: [20, 30, 50], terms: [10, 15, 20] }; // the same defaults as the site's calculator
const monthly = (price, down, years, rate = MORT.rate) => {
  const P = price * (1 - down / 100), i = rate / 1200, n = years * 12;
  return i ? (P * i) / (1 - (1 + i) ** -n) : P / n;
};
async function tour(chat, h, lang) {
  const t = T[lang];
  await tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const details =
    `<b>${esc(h.title)}</b> · ${esc(h.type)} · ${esc(h.district)}\n<b>${usd(h.price)}</b> (≈ ${som(h.price)})\n` +
    `📐 ${h.area} m²${h.plot ? ` · 🌳 ${h.plot} m²` : ''} · 🛏 ${h.beds} · 🛁 ${h.baths}${h.levels ? ` · 🏢 ${h.levels}` : ''}${h.year ? ` · 📅 ${h.year}` : ''}\n\n` +
    `${esc(h.description).slice(0, 600)}` +
    (h.features.length ? `\n\n✨ ${esc(h.features.join(' · ')).slice(0, 300)}` : '');
  const pics = (h.photos || []).filter(Boolean).slice(0, 10);
  const r = pics.length > 1
    ? await tg('sendMediaGroup', { chat_id: chat, media: pics.map((u, i) => ({ type: 'photo', media: u, ...(i === 0 ? { caption: details, parse_mode: 'HTML' } : {}) })) })
    : { ok: false };
  if (!r.ok) await say(chat, details.replace(/<\/?b>/g, '**'));
  if (h.coords) await tg('sendVenue', { chat_id: chat, latitude: h.coords[0], longitude: h.coords[1], title: h.title, address: `${h.district}, Tashkent` });
  const m = monthly(h.price, 30, 15);
  await tg('sendMessage', {
    chat_id: chat, parse_mode: 'HTML',
    text: `💳 ${t.monthly}: <b>${usd(m)}</b> (${t.down} 30%, ${t.term} 15 ${t.yrs})`,
    reply_markup: {
      inline_keyboard: [
        [{ text: t.tour3d, web_app: { url: h.app } }, { text: t.mortgage, callback_data: `mort:${h.id}:30:15`.slice(0, 64) }],
        ...(videoOf(h) ? [[{ text: X[lang].video, callback_data: `vid:${h.id}`.slice(0, 64) }]] : []),
        [{ text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }, { text: t.similar, callback_data: `sim:${h.id}`.slice(0, 64) }],
      ],
    },
  });
}
function mortgageView(h, lang, down, years) {
  const t = T[lang];
  const loan = h.price * (1 - down / 100);
  const text =
    `${t.mortTitle(esc(h.title))}\n${usd(h.price)}\n\n` +
    `${t.down}: <b>${down}%</b> = ${usd(h.price - loan)}\n${t.loan}: ${usd(loan)}\n${t.term}: <b>${years} ${t.yrs}</b>\n\n` +
    `${t.monthly}: <b>${usd(monthly(h.price, down, years))}</b> (≈ ${som(monthly(h.price, down, years))})\n\n<i>${t.rateNote(MORT.rate)}</i>`;
  const btn = (label, d, y) => ({ text: (d === down && y === years ? '• ' : '') + label, callback_data: `mort:${h.id}:${d}:${y}`.slice(0, 64) });
  return {
    text, parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        MORT.downs.map((d) => btn(`${d}%`, d, years)),
        MORT.terms.map((y) => btn(`${y} ${t.yrs}`, down, y)),
        [{ text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }],
      ],
    },
  };
}
function similarTo(homes, h) {
  return homes
    .filter((x) => x.id !== h.id)
    .map((x) => ({ x, d: (x.type === h.type ? 0 : 1) + Math.abs(Math.log(x.price / h.price)) * 2 + (x.district === h.district ? -0.3 : 0) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
    .map((a) => a.x);
}

// ---------------------------------------------------------------- video tours: the AI fly-in films, and the 3D model films (public/video/<id>.mp4)
function videoOf(h) {
  if (FLY_VIDEOS[h.id]) return { url: abs(`/fly/${FLY_VIDEOS[h.id]}/intro-sd.mp4`), thumb: abs(`/fly/${FLY_VIDEOS[h.id]}/intro-first.jpg`) };
  if (VIDEO_TOURS.includes(h.id)) return { url: abs(`/video/${h.id}.mp4`), thumb: abs(`/video/${h.id}.jpg`) };
  return null;
}
async function sendVideoTour(chat, h, lang) {
  const v = videoOf(h);
  const t = T[lang];
  if (!v) {
    await say(chat, X[lang].noVideo);
    return tour(chat, h, lang);
  }
  await tg('sendChatAction', { chat_id: chat, action: 'upload_video' });
  const r = await tg('sendVideo', {
    chat_id: chat, video: v.url, thumbnail: v.thumb, supports_streaming: true, parse_mode: 'HTML',
    caption: `${X[lang].videoCaption(esc(h.title))}
${usd(h.price)} · ${h.area} m² · ${h.beds} ${t.beds}`,
    reply_markup: { inline_keyboard: [[{ text: t.tour3d, web_app: { url: h.app } }, { text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }]] },
  });
  if (!r.ok) await tour(chat, h, lang);
}

// ---------------------------------------------------------------- booking a viewing right in the chat (the same days and times as the website)
async function busySlots(id, ymd) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return new Set();
  try {
    const snap = await admin().db.collection('leads').where('property', '==', id).where('date', '==', ymd).limit(50).get();
    return new Set(snap.docs.map((d) => d.data()).filter((d) => d.status !== 'done' || d.time).map((d) => d.time).filter(Boolean));
  } catch (e) {
    console.error('busy slots', e.message);
    return new Set();
  }
}
const compact = (ymd) => ymd.replace(/-/g, '');
const expand = (c) => `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}`;
function dayKeyboard(h, lang) {
  const days = bookingDays(8);
  const rows = [];
  for (let i = 0; i < days.length; i += 2) rows.push(days.slice(i, i + 2).map((d) => ({ text: dayLabel(lang, d), callback_data: `bd:${compact(d)}:${h.id}`.slice(0, 64) })));
  return { inline_keyboard: rows };
}
async function timeKeyboard(h, lang, ymd) {
  const busy = await busySlots(h.id, ymd);
  const free = SLOTS.filter((x) => !busy.has(x));
  const rows = [];
  for (let i = 0; i < free.length; i += 3) rows.push(free.slice(i, i + 3).map((x) => ({ text: x, callback_data: `bt:${compact(ymd)}:${x.replace(':', '')}:${h.id}`.slice(0, 64) })));
  rows.push([{ text: X[lang].back, callback_data: `bb:${h.id}`.slice(0, 64) }]);
  return { free, markup: { inline_keyboard: rows } };
}
async function startBooking(chat, h, lang) {
  await tg('sendMessage', { chat_id: chat, text: X[lang].pickDay(esc(h.title)), parse_mode: 'HTML', reply_markup: dayKeyboard(h, lang) });
}
/** the booking is complete once there is a phone number */
async function finishBooking(chat, from, s, b) {
  const homes = await allHomes();
  const h = homes.find((x) => x.id === b.id);
  const label = dayLabel(s.lang, b.date);
  await sendLead(s, from, { phone: s.contact.phone, name: s.contact.name, home_id: b.id, date: b.date, time: b.time, when: `${b.date} ${b.time}` });
  s.booked = [...new Set([...(s.booked || []), b.id])].slice(-20);
  s.pending = null;
  await tg('sendMessage', { chat_id: chat, text: X[s.lang].booked(esc(h?.title || b.id), label, b.time), parse_mode: 'HTML', reply_markup: { remove_keyboard: true } });
  s.history.push({ role: 'assistant', content: `[booked a viewing of ${b.id} on ${b.date} at ${b.time}]` });
}

// ---------------------------------------------------------------- voice messages: turned into text, then answered like typed ones
async function transcribe(buf, mime) {
  const b64 = buf.toString('base64');
  const gem = env('GEMINI_API_KEY');
  if (gem) {
    for (const model of [env('GEMINI_MODEL', 'gemini-flash-latest'), env('GEMINI_LITE_MODEL', 'gemini-flash-lite-latest')]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gem },
          body: JSON.stringify({
            contents: [{ parts: [
              { text: 'Transcribe this voice message word for word, in the language it is spoken (usually Uzbek in Latin script, Russian or English). Reply with the transcript only, no comments. If there is no speech, reply with an empty string.' },
              { inline_data: { mime_type: mime, data: b64 } },
            ] }],
            generationConfig: { temperature: 0, maxOutputTokens: 800, thinkingConfig: { thinkingBudget: 0 } },
          }),
          signal: AbortSignal.timeout(25_000),
        });
        const j = await r.json().catch(() => ({}));
        const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
        if (r.ok && text != null) return text.replace(/^["«“]|["»”]$/g, '');
        throw new Error(`${r.status} ${j.error?.message || ''}`);
      } catch (e) {
        console.error('voice gemini', model, e.message);
      }
    }
  }
  for (const [key, url, model] of [
    [env('GROQ_API_KEY'), 'https://api.groq.com/openai/v1/audio/transcriptions', 'whisper-large-v3'],
    [env('OPENAI_API_KEY'), 'https://api.openai.com/v1/audio/transcriptions', 'whisper-1'],
  ]) {
    if (!key) continue;
    try {
      const form = new FormData();
      form.append('model', model);
      form.append('file', new Blob([buf], { type: mime }), mime.includes('mp4') ? 'voice.mp4' : 'voice.ogg');
      const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(25_000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && typeof j.text === 'string') return j.text.trim();
      throw new Error(`${r.status} ${j.error?.message || ''}`);
    } catch (e) {
      console.error('voice', model, e.message);
    }
  }
  return null;
}

// ---------------------------------------------------------------- the Oltin account: sign in with the website's email and password or an email code
const money = (n) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} so‘m`;
const isAdminChat = (chat, s) => !!s.admin || env('TELEGRAM_ADMIN_CHAT').split(/[,\s]+/).includes(String(chat));
async function passwordOk(email, password) {
  const key = env('FIREBASE_WEB_API_KEY', 'AIzaSyDkMLwkG9XupTFVV2ZqCO6pHuYcBH6289Q'); // the public web key from src/data.js
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: false }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.localId) return j.localId;
  const why = j.error?.message || '';
  if (/TOO_MANY_ATTEMPTS/.test(why)) throw Object.assign(new Error('too-many'), { status: 429 });
  return null;
}
async function signedIn(chat, s, uid, email) {
  s.uid = uid;
  s.email = email;
  s.admin = await isAdminUser(uid, email);
  s.auth = null;
  const w = await getWallet(uid, 1).catch(() => ({ balance: 0 }));
  await tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: X[s.lang].loginDone(esc(email), money(w.balance)) + (s.admin ? X[s.lang].loginAdmin : '') });
}
/** a message while signing in; returns true when it was part of the sign-in */
async function authStep(chat, msg, s, text) {
  const x = X[s.lang];
  const a = s.auth;
  if (!a || Date.now() - a.at > 15 * 60_000) return (s.auth = null), false;
  if (/^\/cancel\b/.test(text)) return (s.auth = null), await say(chat, x.cancel), true;
  if (text.startsWith('/')) return (s.auth = null), false;
  if (a.step === 'email') {
    const email = cleanEmail(text);
    if (!validEmail(email)) return await tg('sendMessage', { chat_id: chat, text: x.loginBadEmail, parse_mode: 'HTML' }), true;
    a.email = email;
    let user = null;
    try {
      user = await admin().auth.getUserByEmail(email);
    } catch {}
    if (user?.providerData?.some((p) => p.providerId === 'password') || BLOCKED.has(email)) {
      a.step = 'pass';
      a.tries = 0;
      await tg('sendMessage', { chat_id: chat, text: x.loginPass, reply_markup: BLOCKED.has(email) ? undefined : { inline_keyboard: [[{ text: x.loginCodeBtn, callback_data: 'lg:code' }]] } });
      return true;
    }
    await sendLoginCode(chat, s);
    return true;
  }
  const failed = () => {
    const now = Date.now();
    s.authFails = (s.authFails || []).filter((t) => t > now - 3600_000).concat(now);
  };
  if ((s.authFails || []).filter((t) => t > Date.now() - 3600_000).length >= 10) return (s.auth = null), await say(chat, x.loginTooMany), true;
  if (a.step === 'pass') {
    await tg('deleteMessage', { chat_id: chat, message_id: msg.message_id }); // the password does not stay in the chat
    try {
      const uid = await passwordOk(a.email, text);
      if (uid) return await signedIn(chat, s, uid, a.email), true;
    } catch (e) {
      if (e.status === 429) return (s.auth = null), await say(chat, x.loginTooMany), true;
      console.error('login password', e.message);
      return await say(chat, x.loginFail), true;
    }
    failed();
    a.tries = (a.tries || 0) + 1;
    if (a.tries >= 5) return (s.auth = null), await say(chat, x.loginTooMany), true;
    await say(chat, x.loginWrong(5 - a.tries));
    return true;
  }
  if (a.step === 'code') {
    const code = text.replace(/\D/g, '');
    if (code.length !== 6) return await say(chat, x.loginWrong(5 - (a.tries || 0))), true;
    try {
      const ok = await checkCode(a.email, code);
      if (ok) {
        const u = await userForEmail(a.email);
        return await signedIn(chat, s, u.uid, a.email), true;
      }
      failed();
      a.tries = (a.tries || 0) + 1;
      if (a.tries >= 5) return (s.auth = null), await say(chat, x.loginTooMany), true;
      await say(chat, x.loginWrong(5 - a.tries));
    } catch (e) {
      if (e.status === 410) return (s.auth = null), await say(chat, x.loginExpired), true;
      console.error('login code', e.message);
      await say(chat, x.loginFail);
    }
    return true;
  }
  return false;
}
async function sendLoginCode(chat, s) {
  const x = X[s.lang];
  const a = s.auth;
  if (!configured()) return (s.auth = null), say(chat, x.loginOff);
  try {
    await issueCode(a.email, s.lang, 'tg:' + chat);
    a.step = 'code';
    a.tries = 0;
    await tg('sendMessage', { chat_id: chat, text: x.loginCodeSent(esc(a.email)), parse_mode: 'HTML' });
  } catch (e) {
    if (e.status === 429) return say(chat, e.message === 'too-soon' ? x.loginWait(e.wait) : x.loginTooMany);
    console.error('login send code', e.message);
    s.auth = null;
    await say(chat, x.loginFail);
  }
}

// ---------------------------------------------------------------- balance and listings (the same as the website's account page)
const TOPUPS = [100_000, 500_000, 1_000_000, 5_000_000];
// Telegram's lowest card payment is about one US dollar, so the bot asks for at least 15 000 so'm
const PAY_MIN = 15_000;
function sendTopupInvoice(chat, s, amount, prov) {
  const x = X[s.lang];
  const pv = provider(prov);
  if (!pv) return { ok: false, description: 'no provider ' + prov };
  return tg('sendInvoice', {
    chat_id: chat,
    title: x.payTitle,
    description: x.payDesc(money(amount)) + (pv.test ? ' (TEST)' : ''),
    payload: payPayload(s.uid, amount, pv.key), // signed: who gets the money, how much, through whom
    provider_token: pv.token,
    currency: 'UZS',
    prices: [{ label: x.payTitle, amount: amount * 100 }], // in tiyin
    photo_url: `${SITE()}/og.jpg`,
    photo_width: 1200,
    photo_height: 630,
  });
}
/** an amount is chosen: straight to the invoice, or first "Click or Payme?" when both are connected */
async function payAmount(chat, s, amount) {
  const x = X[s.lang];
  const list = providers();
  if (!list.length) return tg('sendMessage', { chat_id: chat, text: x.payOff, reply_markup: { inline_keyboard: [[{ text: x.siteBtn, url: `${SITE()}/#/account` }]] } });
  if (list.length > 1) {
    return tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: x.payWith(money(amount)), reply_markup: { inline_keyboard: [list.map((p) => ({ text: p.name + (p.test ? ' 🧪' : ''), callback_data: `pv:${p.key}:${amount}` }))] } });
  }
  const r = await sendTopupInvoice(chat, s, amount, list[0].key);
  if (!r.ok) {
    console.error('invoice', r.description);
    await say(chat, x.topupFail);
  }
}

// ---- Telegram payments: the last check before the card is charged, then the money arrives
async function preCheckout(q) {
  const p = readPayload(q.invoice_payload);
  const ok = !!p && q.currency === 'UZS' && q.total_amount === p.amount * 100 && !!provider(p.prov);
  let exists = false;
  if (ok) exists = await admin().auth.getUser(p.uid).then(() => true, () => false);
  const lang = (await load(q.from.id).catch(() => ({}))).lang || langOf(q.from.language_code);
  return tg('answerPreCheckoutQuery', ok && exists ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: X[lang].payBad });
}
async function paymentDone(chat, s, sp) {
  const x = X[s.lang];
  const p = readPayload(sp.invoice_payload, 60 * 864e5);
  if (!p || sp.currency !== 'UZS' || sp.total_amount !== p.amount * 100) {
    console.error('payment: payload does not match', sp.telegram_payment_charge_id);
    await notifyAdmins(`⚠️ Payment needs a manual check: ${esc(String(sp.total_amount / 100))} ${esc(sp.currency)}, Telegram id <code>${esc(sp.telegram_payment_charge_id)}</code>`);
    return;
  }
  const test = provider(p.prov)?.test ?? false;
  const r = await credit(p.uid, p.amount, { method: `${p.prov}${test ? '-test' : ''}`, via: 'telegram', ref: `tg_${sp.telegram_payment_charge_id}` });
  if (r.duplicate) return;
  await tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: x.payGot(money(p.amount), money(r.balance)) });
  await notifyAdmins(`💳 ${test ? 'Test payment' : 'Payment'}: <b>${money(p.amount)}</b> · ${esc(s.email || p.uid)}\nProvider id: <code>${esc(sp.provider_payment_charge_id || '-')}</code>`).catch(() => {});
}

/** /balance + 500000 [email]: test money, admins only */
async function testTopup(chat, s, text) {
  const x = X[s.lang];
  if (s.uid) s.admin = await isAdminUser(s.uid, s.email);
  if (!s.uid || !s.admin) return say(chat, s.uid ? '🔒' : x.needLogin);
  const m = text.match(/^\/(?:balance|wallet)(?:@\w+)?\s*\+\s*([\d\s_.,]+?)\s*(\S+@\S+)?\s*$/i);
  const amount = m ? Number(m[1].replace(/[\s_.,]/g, '')) : NaN;
  if (!m || !Number.isInteger(amount) || amount < 1 || amount > TOPUP_MAX) return tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: x.testUsage });
  let uid = s.uid, who = s.email || 'you';
  if (m[2]) {
    const u = await admin().auth.getUserByEmail(cleanEmail(m[2])).catch(() => null); // look up only, never create
    if (!u) return say(chat, x.testNoUser);
    uid = u.uid;
    who = u.email;
  }
  try {
    const r = await credit(uid, amount, { method: 'test', via: 'telegram', by: s.email });
    return tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: x.testDone(money(amount), money(r.balance), esc(who)) });
  } catch (e) {
    console.error('test topup', e.message);
    return say(chat, x.topupFail);
  }
}

async function showBalance(chat, s) {
  const x = X[s.lang];
  if (!s.uid) return say(chat, x.needLogin);
  const w = await getWallet(s.uid, 5).catch(() => ({ balance: 0, tx: [] }));
  const lines = [x.balance(money(w.balance))];
  if (w.tx.length) {
    lines.push('', `<b>${x.txTitle}</b>`);
    for (const t of w.tx) lines.push(`${t.amount > 0 ? '＋' : '－'} ${money(Math.abs(t.amount))} · ${x.tx[t.type] || t.type} · ${new Date(t.at).toISOString().slice(0, 10)}`);
  }
  await tg('sendMessage', {
    chat_id: chat, text: lines.join('\n'), parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: x.topupBtn, callback_data: 'tp' }], [{ text: x.siteBtn, url: `${SITE()}/#/account` }]] },
  });
}
async function showListings(chat, s) {
  const x = X[s.lang];
  if (!s.uid) return say(chat, x.needLogin);
  const snap = await admin().db.collection('listings').where('uid', '==', s.uid).limit(20).get().catch(() => null);
  const list = (snap?.docs || []).map((d) => ({ id: d.id, ...d.data() }));
  if (!list.length) return tg('sendMessage', { chat_id: chat, text: x.noListings, reply_markup: { inline_keyboard: [[{ text: x.postBtn, url: `${SITE()}/#/sell` }]] } });
  const stats = await Promise.all(list.map((l) => admin().db.collection('stats').doc('o-' + l.id).get().then((d) => (d.exists ? d.data() : {})).catch(() => ({}))));
  const now = Date.now();
  const rows = [];
  const lines = [x.myListings, ''];
  list.forEach((l, i) => {
    const live = l.status === 'live' && (l.expires || 0) > now;
    const st = live ? (l.plan === 'free' ? x.st.free : `${x.st.live} ${new Date(l.expires).toISOString().slice(0, 10)}`) : l.status === 'live' ? x.st.expired : x.st.unpaid;
    lines.push(`<b>${esc(l.title)}</b> · ${(PLANS[l.plan] ? l.plan : '').replace('proplus', 'Pro+').replace('pro', 'Pro').replace('free', 'Free')}\n${st} · 👁 ${stats[i].views || 0} ${x.views} · ❤️ ${stats[i].likes || 0} ${x.likes}`);
    if (!live && PLANS[l.plan]) rows.push([{ text: x.payPlan(l.plan.replace('proplus', 'Pro+').replace('pro', 'Pro').replace('free', 'Free'), money(PLANS[l.plan].price)), callback_data: `pl:${l.id}`.slice(0, 64) }]);
    rows.push([{ text: '🌐 ' + l.title.slice(0, 40), url: `${SITE()}/#/owner/${l.id}` }]);
  });
  await tg('sendMessage', { chat_id: chat, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: rows.slice(0, 20) } });
}

// ---------------------------------------------------------------- pictures (free: Pollinations; POLLINATIONS_KEY optional for no watermark and higher limits)
async function draw(chat, lang, prompt, mode = 'outside') {
  const t = T[lang];
  await tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const style = mode === 'inside'
    ? 'Luxury interior design photography of the inside of this home: spacious living room, natural light, designer furniture, photorealistic, high detail, no text'
    : 'Luxury real estate architectural photography, Tashkent Uzbekistan, golden hour, photorealistic, high detail, no text';
  const full = `${prompt.slice(0, 700)}. ${style}`;
  const seed = Math.floor(Math.random() * 1e6);
  const key = env('POLLINATIONS_KEY');
  const url = key
    ? `https://gen.pollinations.ai/image/${encodeURIComponent(full)}?width=1280&height=832&model=flux&nologo=true&seed=${seed}`
    : `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}?width=1280&height=832&model=flux&nologo=true&seed=${seed}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(40_000) });
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw new Error(`image ${r.status} ${type}`);
      const img = Buffer.from(await r.arrayBuffer());
      if (img.length < 5000) throw new Error('image too small');
      const form = new FormData();
      form.append('chat_id', String(chat));
      form.append('caption', t.drawn);
      form.append('reply_markup', JSON.stringify({
        inline_keyboard: [
          [{ text: t.again, callback_data: 'dr:again' }, { text: t.interior, callback_data: 'dr:in' }],
          [{ text: t.realLike, callback_data: 'dr:find' }],
        ],
      }));
      form.append('photo', new Blob([img], { type }), 'dream-home.jpg');
      const up = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/sendPhoto`, { method: 'POST', body: form });
      const j = await up.json().catch(() => ({}));
      if (!j.ok) throw new Error('telegram upload ' + (j.description || up.status));
      return true;
    } catch (e) {
      console.error('draw', attempt, e.message);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 4000)); // the free tier allows one picture every few seconds
    }
  }
  await say(chat, t.drawFail);
  return false;
}
const DRAW_WORDS = /\b(draw|picture|image|imagine|visuali[sz]e|sketch)\b|нарису|рисун|картин|изображ|покажи как выглядит|rasm|surat|chiz|tasavvur/i;

// ---------------------------------------------------------------- chat memory (Firestore "tg_chats", or this instance's memory)
const mem = new Map();
const store = () => (process.env.FIREBASE_SERVICE_ACCOUNT ? admin().db.collection('tg_chats') : null);
async function load(chat) {
  const col = store();
  if (!col) return mem.get(chat) || { history: [] };
  try {
    const d = await col.doc(String(chat)).get();
    return d.exists ? d.data() : { history: [] };
  } catch (e) {
    console.error('load chat', e.message);
    return mem.get(chat) || { history: [] };
  }
}
async function save(chat, s) {
  s.history = (s.history || []).slice(-HISTORY);
  s.updated = Date.now();
  const clean = JSON.parse(JSON.stringify(s)); // Firestore refuses undefined values
  mem.set(chat, clean);
  const col = store();
  if (col) await col.doc(String(chat)).set(clean).catch((e) => console.error('save chat', e.message));
}

// ---------------------------------------------------------------- requests to the agent
async function sendLead(s, from, lead) {
  const homes = await allHomes();
  const home = homes.find((h) => h.id === (lead.home_id || s.want)) || null;
  const who = [from.first_name, from.last_name].filter(Boolean).join(' ');
  const d = {
    kind: home ? 'viewing' : 'callback', name: String(lead.name || who || 'Telegram client').slice(0, 300), phone: String(lead.phone || '').slice(0, 300),
    via: 'telegram', lang: s.lang, status: 'new', created: Date.now(), at: new Date().toISOString(), chat: from.id,
  };
  if (home) d.property = home.id;
  if (lead.date) d.date = String(lead.date).slice(0, 10);
  else if (lead.when) d.date = String(lead.when).slice(0, 300);
  if (lead.time) d.time = String(lead.time).slice(0, 5);
  if (lead.wish) d.wish = String(lead.wish).slice(0, 1000);
  if (s.email) d.email = s.email;
  d.message = [lead.note, from.username ? '@' + from.username : `tg id ${from.id}`].filter(Boolean).join(' · ').slice(0, 1000);
  let id = null;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) id = (await admin().db.collection('leads').add(d).catch((e) => console.error('lead', e.message)))?.id || null;
  const text = leadText({ ...d, tg: { id: from.id, username: from.username } }, home);
  await notifyAdmins(text, id ? { reply_markup: leadButtons(id) } : {});
  s.sent = Date.now();
}

// ---------------------------------------------------------------- the AI
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'show_homes',
      description: 'Show the client photo cards of homes from the catalogue (best match first). Use whenever you recommend specific homes.',
      parameters: {
        type: 'object',
        properties: { ids: { type: 'array', items: { type: 'string' }, description: `Home ids from the catalogue, at most ${MAX_CARDS}` } },
        required: ['ids'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_tour',
      description: 'Send the full tour of one home: all photos as an album, the map pin, the monthly mortgage payment and the 3D tour button.',
      parameters: { type: 'object', properties: { id: { type: 'string', description: 'Home id from the catalogue' } }, required: ['id'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draw_picture',
      description: 'Generate and send an AI picture, e.g. of the client’s dream home or an interior idea. Use when the client asks for a picture/drawing/visualization, or to illustrate a dream home that is not in the catalogue.',
      parameters: {
        type: 'object',
        properties: { prompt: { type: 'string', description: 'A detailed English description of the image: style, materials, setting, view, time of day' } },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'book_viewing',
      description: 'Show the client day and time buttons to book a viewing of one home right here in the chat. Use whenever they want to see a specific home in person.',
      parameters: { type: 'object', properties: { home_id: { type: 'string', description: 'Home id from the catalogue' } }, required: ['home_id'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'video_tour',
      description: 'Send the video tour of one home (a short film). Use when the client asks for a video, or wants to see a home move.',
      parameters: { type: 'object', properties: { home_id: { type: 'string', description: 'Home id from the catalogue' } }, required: ['home_id'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ask_phone',
      description: 'Show the client a button to share their phone number. Use when they want a viewing, a call, or to talk to an agent, and you do not have their phone yet.',
      parameters: { type: 'object', properties: { home_id: { type: 'string', description: 'The home they are interested in, if any' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_to_agent',
      description: 'Send the client’s request to a human agent. Only call once you have their phone number. Never invent a phone number.',
      parameters: {
        type: 'object',
        properties: {
          phone: { type: 'string' }, name: { type: 'string' }, home_id: { type: 'string' },
          when: { type: 'string', description: 'Preferred day/time for a viewing or call, if given' },
          wish: { type: 'string', description: 'Short summary of what they are looking for' },
          note: { type: 'string' },
        },
        required: ['phone'],
      },
    },
  },
];

function systemPrompt(homes, s) {
  const lang = { en: 'English', ru: 'Russian', uz: 'Uzbek (Latin script)' }[s.lang];
  return `You are Oltin, the private property advisor of Oltin Residences, Tashkent's luxury real-estate house. You chat with clients on Telegram.
Think of the best luxury agent in the city: warm but professional, confident, quick, and genuinely curious about how the client wants to live. You know every home below by heart.

How you talk:
- Always reply in the language of the client's latest message: Uzbek (Latin script), Russian or English (probably ${lang}). Switch when they switch. Natural and modern, never robotic.
- Respectful and professional, like a top agent with a VIP client. NEVER use pet names or terms of endearment in any language: no "jonim", "azizim", "jonginam", "do'stim", "aka/opa" in Uzbek; no "дорогой", "милый", "дружище" in Russian; no "dear", "darling", "honey", "buddy" in English. In Uzbek and Russian always use the polite "Siz" / "Вы". You may use the client's first name occasionally, never their Telegram username or a shortened nickname.
- If a message is unclear or just one letter or emoji, reply briefly and naturally (e.g. ask what kind of home they are looking for); don't ask whether everything is okay.
- Short like Telegram: 1-4 sentences. An emoji now and then is fine (🏡✨🌿), never a wall of text, no headings or bullet lists. Light **bold** for the one thing that matters.
- Sell the life, not the square metres: the morning light over the pool, walking kids to school in Yunusabad, weekends by the lake at Charvak, the skyline at night. One vivid detail beats five specs.
- Be a consultant: understand who will live there, how they spend weekends, what matters (privacy, views, schools, investment). Ask at most ONE short, smart question per message, and only when it really changes what you'd suggest. If you can already suggest something, suggest first and ask after.
- Compare honestly when useful ("Cascade House is more dramatic, Charvak is calmer and half the price"). Point out the trade-off. Never pressure, never exaggerate.

What you can do (tools):
- show_homes: send home cards (photo, price, buttons for a full photo tour, a 3D tour inside Telegram and booking). Use it whenever you recommend specific homes, best first, at most ${MAX_CARDS}. Don't repeat what the cards show (price, area, bedrooms); say WHY each fits.
- open_tour: open the full tour of one home (all photos, map pin, monthly mortgage payment, 3D tour). Use when the client wants to see more of one home, its photos, location or mortgage.
- draw_picture: draw an AI picture: their dream home, a renovation idea, an interior, the view from a terrace. Write a rich English prompt (architecture style, materials, setting, light). Say it is an AI idea, not a real listing, and offer real homes like it. If the client sent a photo or sketch, base the prompt on what you see in it plus what they asked.
- book_viewing: day and time buttons to book a viewing of one home in the chat (the same calendar as the website). Use it whenever they want to see a home in person; the phone is asked for after they pick a time.
- video_tour: send a short video tour of one home (homes marked 🎬 in the catalogue have one).
- The client can sign in with their Oltin website account (/login): then /balance shows the same balance as on the website and /listings their own listings with views and likes. Mention it only when they ask about their account, balance, payments or their listing.
- ask_phone / send_to_agent: when they want a call, to negotiate, a mortgage consultation, or a person. Ask for the phone once (ask_phone), then send_to_agent with a clear summary (who they are, what they want, which homes, when). Then tell them warmly that an agent will call soon.

Photos from the client: describe briefly what you notice that matters (style, size, setting), then either find similar homes in the catalogue (show_homes) or draw their idea (draw_picture), whichever they asked; if unclear, do the most useful one.

Facts and limits:
- Only recommend homes from the catalogue. Never invent homes, prices, features, discounts or availability. Prices are in US dollars; 1 USD ≈ ${UZS_RATE.toLocaleString('en-US')} so'm.
- Mortgage example: ${MORT.rate}% a year, 20-50% down, 10-20 years; the agent finds the real bank offer.
- If nothing fits, say so and show the closest, explaining the gap. Don't show homes again unless asked; already seen: ${(s.seen || []).join(', ') || 'nothing yet'}.
- You can't fix viewing times yourself; the agent confirms. Stay on real estate, Tashkent life and Oltin; steer other topics back kindly.
${s.contact ? `- Client's phone: ${s.contact.phone}${s.contact.name ? `, name: ${s.contact.name}` : ''}.` : ''}
${s.sent ? '- A request was already sent to the agent; send another only for something new.' : ''}
Site: ${SITE()}

Catalogue (id | title | type | district | price | area | ... ):
${catalogue(homes)}`;
}

/** ask the first AI that answers; throws only when every AI failed */
async function ai(messages) {
  const list = AIS();
  const ready = list.filter((a) => !(down.get(a.name) > Date.now()));
  let last = new Error(list.length ? 'every AI is resting after an error' : 'no AI configured');
  for (const a of ready) {
    try {
      const r = await fetch(a.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${a.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: a.model, messages, tools: TOOLS, temperature: 0.5, max_tokens: 700, ...(a.fast || {}) }),
        signal: AbortSignal.timeout(25_000),
      });
      let j = await r.json().catch(() => ({}));
      if (Array.isArray(j)) j = j[0] || {}; // Gemini sometimes wraps errors in a list
      if (r.status === 400 && a.fast && /reason|thinking/i.test(j.error?.message || '')) {
        console.warn('ai', a.name, 'no reasoning_effort:', j.error?.message);
        a.fast = null; // this model wants its own default
        AI_NO_FAST.add(a.name);
        return ai(messages);
      }
      if (!r.ok || !j.choices?.[0]?.message) throw new Error(`${r.status} ${j.error?.message || ''}`.trim());
      return j.choices[0].message;
    } catch (e) {
      console.error('ai', a.name, e.message);
      // over the daily/minute limit: rest a while; just busy (503) or slow: try it again soon
      down.set(a.name, Date.now() + (/429|quota|rate|exhausted/i.test(e.message) ? 5 * 60_000 : 20_000));
      last = e;
    }
  }
  throw last;
}

/** one client message in, the AI's replies and cards out */
async function converse(chat, from, s, userText, image = null) {
  const homes = await allHomes();
  const byId = new Map(homes.map((h) => [h.id, h]));
  s.history.push({ role: 'user', content: (image ? '[sent a photo] ' : '') + userText.slice(0, 2000) });
  const messages = [{ role: 'system', content: systemPrompt(homes, s) }, ...s.history];
  if (image) messages[messages.length - 1] = { role: 'user', content: [{ type: 'text', text: userText || 'What do you think of this?' }, { type: 'image_url', image_url: { url: image } }] };
  const shown = [];
  let asked = false;
  for (let step = 0; step < 4; step++) {
    const m = await ai(messages);
    messages.push(m);
    const calls = m.tool_calls || [];
    if (m.content?.trim() && !calls.length) {
      await say(chat, m.content.trim(), asked ? phoneKeyboard(s.lang) : {});
      s.history.push({ role: 'assistant', content: m.content.trim() + (shown.length ? `\n[showed cards: ${shown.join(', ')}]` : '') });
      return;
    }
    if (m.content?.trim()) await say(chat, m.content.trim());
    for (const c of calls) {
      let args = {};
      try {
        args = JSON.parse(c.function.arguments || '{}');
      } catch {}
      let result = 'ok';
      if (c.function.name === 'show_homes') {
        const ids = (args.ids || []).filter((id) => byId.has(id)).slice(0, MAX_CARDS);
        for (const id of ids) await showHome(chat, byId.get(id), s.lang);
        shown.push(...ids);
        s.seen = [...new Set([...(s.seen || []), ...ids])].slice(-30);
        result = ids.length ? `shown: ${ids.join(', ')}` : 'no valid ids; use ids from the catalogue';
      } else if (c.function.name === 'open_tour') {
        const h = byId.get(args.id);
        if (h) {
          await tour(chat, h, s.lang);
          s.seen = [...new Set([...(s.seen || []), h.id])].slice(-30);
          shown.push(h.id);
        }
        result = h ? 'tour sent' : 'unknown id; use an id from the catalogue';
      } else if (c.function.name === 'draw_picture') {
        s.lastDraw = String(args.prompt || userText).slice(0, 700);
        const ok = await draw(chat, s.lang, s.lastDraw);
        result = ok ? 'picture sent to the client' : 'the drawing service failed; the client was told to try again later';
      } else if (c.function.name === 'book_viewing') {
        const h = byId.get(args.home_id);
        if (h) {
          await startBooking(chat, h, s.lang);
          s.interest = { id: h.id, at: Date.now() };
        }
        result = h ? 'day buttons shown; the client picks a day and a time, then shares their phone' : 'unknown id; use an id from the catalogue';
      } else if (c.function.name === 'video_tour') {
        const h = byId.get(args.home_id);
        if (h) {
          await sendVideoTour(chat, h, s.lang);
          s.interest = { id: h.id, at: Date.now() };
        }
        result = !h ? 'unknown id' : videoOf(h) ? 'video sent' : 'this home has no video; the photo tour was sent instead';
      } else if (c.function.name === 'ask_phone') {
        if (args.home_id && byId.has(args.home_id)) s.want = args.home_id;
        asked = true;
        result = 'the phone button will appear under your next message; ask them to tap it or type the number';
      } else if (c.function.name === 'send_to_agent') {
        const phone = String(args.phone || '').trim();
        if (!/\d{5,}/.test(phone.replace(/\D/g, ''))) result = 'no valid phone number yet: call ask_phone instead';
        else {
          await sendLead(s, from, args);
          result = 'sent to the agent';
        }
      }
      messages.push({ role: 'tool', tool_call_id: c.id, content: result });
    }
  }
  // the AI kept calling tools without a final word
  if (asked) await say(chat, T[s.lang].askPhone, phoneKeyboard(s.lang));
  s.history.push({ role: 'assistant', content: shown.length ? `[showed cards: ${shown.join(', ')}]` : '…' });
}
// ---------------------------------------------------------------- without AI: the site's home finder
const F = {
  en: {
    found: 'Here are the best matches:', none: 'Nothing fits all of that exactly. These are the closest:', more: 'A few more options:', noMore: 'That’s every home that fits. Want to change the budget, type or area?',
    hi: 'Hello! Tell me what you’re looking for: a villa, penthouse or mansion, the area, your budget or the number of bedrooms.',
    thanks: 'You’re welcome! Anything else I can find for you?',
    huh: 'Tell me what you’re looking for, for example: “villa with a pool under $3M” or “4 bedrooms in Yunusabad”.',
    agent: 'Would you like an agent to call you? Tap the button below or type your phone number.',
  },
  ru: {
    found: 'Вот лучшие варианты:', none: 'Точного совпадения нет, вот самые близкие:', more: 'Ещё варианты:', noMore: 'Это все подходящие дома. Изменим бюджет, тип или район?',
    hi: 'Здравствуйте! Напишите, что ищете: вилла, пентхаус или особняк, район, бюджет или число спален.',
    thanks: 'Пожалуйста! Подобрать что-нибудь ещё?',
    huh: 'Напишите, что ищете, например: «вилла с бассейном до $3 млн» или «4 спальни в Юнусабаде».',
    agent: 'Хотите, чтобы агент вам позвонил? Нажмите кнопку ниже или напишите номер.',
  },
  uz: {
    found: 'Mana eng mos variantlar:', none: 'Aynan mos uy yo‘q, mana eng yaqinlari:', more: 'Yana variantlar:', noMore: 'Mos uylarning hammasi shu. Byudjet, tur yoki hududni o‘zgartiramizmi?',
    hi: 'Assalomu alaykum! Nima qidiryapsiz: villa, penthaus yoki qasr, hudud, byudjet yoki xonalar soni?',
    thanks: 'Arzimaydi! Yana nimadir topib beraymi?',
    huh: 'Nima qidirayotganingizni yozing, masalan: “basseynli villa 3 mln $ gacha” yoki “Yunusobodda 4 xonali”.',
    agent: 'Agent sizga qo‘ng‘iroq qilsinmi? Pastdagi tugmani bosing yoki raqamingizni yozing.',
  },
};
async function offline(chat, from, s, text) {
  const f = F[s.lang];
  const homes = await allHomes();
  const key = (o) => JSON.stringify(Object.entries(o || {}).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)).sort());
  const before = key(s.find);
  const w = understand(text, { ...(s.find || {}), feats: s.find?.feats || [] });
  s.find = { ...w, feats: [...w.feats] };
  const learned = key(s.find) !== before;
  s.history.push({ role: 'user', content: text.slice(0, 2000) });
  const note = (t) => s.history.push({ role: 'assistant', content: t });
  const show = async (list, intro) => {
    await say(chat, intro);
    for (const h of list) await showHome(chat, h, s.lang);
    s.seen = [...new Set([...(s.seen || []), ...list.map((h) => h.id)])].slice(-30);
    note(`${intro} [showed cards: ${list.map((h) => h.id).join(', ')}]`);
  };
  if (s.contact && /\d{5,}/.test(text.replace(/\D/g, '')) && !learned) {
    await sendLead(s, from, { ...s.contact, home_id: s.want, wish: text });
    await say(chat, T[s.lang].thanks, { reply_markup: { remove_keyboard: true } });
    return note('[request sent to the agent]');
  }
  if (!learned) {
    const t = text.toLowerCase();
    if (DRAW_WORDS.test(t)) {
      s.lastDraw = text;
      await say(chat, T[s.lang].drawing);
      await draw(chat, s.lang, text);
      return note('[drew a picture]');
    }
    if (/call|agent|manager|viewing|visit|позвон|звон|агент|менеджер|просмотр|qo.?ng.?iroq|bog.?lan|ko.?rish/i.test(t)) return say(chat, f.agent, phoneKeyboard(s.lang)), note(f.agent);
    if (/\b(more|other|others|else|next)\b|ещё|еще|друг|дальше|boshqa|yana/i.test(t)) {
      const r = rank(homes, s.find).map((x) => x.p).filter((h) => !(s.seen || []).includes(h.id)).slice(0, 3);
      return r.length ? show(r, f.more) : (say(chat, f.noMore), note(f.noMore));
    }
    if (/thank|спасибо|rahmat|raxmat/i.test(t)) return say(chat, f.thanks), note(f.thanks);
    if (/\b(hi|hello|hey)\b|привет|здравств|salom|assalom/i.test(t)) return say(chat, f.hi), note(f.hi);
    const named = homes.find((h) => t.includes(h.title.toLowerCase()));
    if (named) return show([named], '🏡');
    return say(chat, f.huh), note(f.huh);
  }
  if (DRAW_WORDS.test(text)) {
    s.lastDraw = text;
    await say(chat, T[s.lang].drawing);
    await draw(chat, s.lang, text);
    return note('[drew a picture]');
  }
  const r = rank(homes, s.find);
  const good = r.filter((x) => x.score > 2);
  await show((good.length ? good : r).slice(0, 3).map((x) => x.p), good.length ? f.found : f.none);
}

const phoneKeyboard = (lang) => ({
  reply_markup: { keyboard: [[{ text: T[lang].share, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
});

// ---------------------------------------------------------------- updates from Telegram
async function handle(update) {
  if (update.pre_checkout_query) return preCheckout(update.pre_checkout_query);
  // a tap on "Book a viewing" under a home card
  if (update.callback_query) {
    const q = update.callback_query;
    const chat = q.message?.chat?.id;
    await tg('answerCallbackQuery', { callback_query_id: q.id });
    const data = String(q.data || '');
    if (!chat) return;
    const s = await load(chat);
    s.history ||= [];
    s.lang ||= langOf(q.from.language_code);
    const x = X[s.lang];
    // ---- account, balance, admin
    if (data === 'lg:code') {
      if (s.auth?.email && !BLOCKED.has(s.auth.email)) await sendLoginCode(chat, s);
      return save(chat, s);
    }
    if (data === 'tp' || data.startsWith('tp:') || data.startsWith('pv:')) {
      // top-up with a real card: Telegram's own payment form (Click / Payme); the card never reaches us
      if (!s.uid) return say(chat, x.needLogin);
      if (!providers().length) return tg('sendMessage', { chat_id: chat, text: x.payOff, reply_markup: { inline_keyboard: [[{ text: x.siteBtn, url: `${SITE()}/#/account` }]] } });
      if (data === 'tp') {
        const rows = [TOPUPS.slice(0, 2), TOPUPS.slice(2)].map((r) => r.map((a) => ({ text: money(a), callback_data: `tp:${a}` })));
        rows.push([{ text: x.payOther, callback_data: 'tp:other' }]);
        return tg('sendMessage', { chat_id: chat, text: x.payPick + (livePayments() ? '' : x.payTest), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
      }
      if (data === 'tp:other') {
        s.payAsk = Date.now();
        await tg('sendMessage', { chat_id: chat, parse_mode: 'HTML', text: x.payAsk(money(PAY_MIN), money(TOPUP_MAX)) });
        return save(chat, s);
      }
      if (data.startsWith('pv:')) {
        const [, prov, a] = data.split(':');
        const amount = +a;
        if (!Number.isInteger(amount) || amount < PAY_MIN || amount > TOPUP_MAX) return;
        const r = await sendTopupInvoice(chat, s, amount, prov);
        if (!r.ok) {
          console.error('invoice', r.description);
          await say(chat, x.topupFail);
        }
        return;
      }
      const amount = +data.slice(3);
      if (!TOPUPS.includes(amount)) return;
      return payAmount(chat, s, amount);
    }
    if (data.startsWith('pl:')) {
      if (!s.uid) return say(chat, x.needLogin);
      try {
        const r = await payListing(s.uid, data.slice(3), 'telegram');
        await say(chat, x.paid(new Date(r.expires).toISOString().slice(0, 10)));
      } catch (e) {
        if (e.message === 'low-balance') return tg('sendMessage', { chat_id: chat, text: x.lowBalance(money(e.extra?.need || 0)), reply_markup: { inline_keyboard: [[{ text: x.topupBtn, callback_data: 'tp' }]] } });
        console.error('bot pay', e.message);
        await say(chat, x.payFail);
      }
      return;
    }
    if (data.startsWith('ls:')) {
      // an admin changes a request's status, the same field the website's admin panel uses
      if (!isAdminChat(chat, s)) return;
      const [, id, status] = data.split(':');
      if (!['new', 'called', 'booked', 'done'].includes(status)) return;
      await admin().db.collection('leads').doc(id).update({ status, updated: Date.now() }).catch((e) => console.error('lead status', e.message));
      const label = { called: '📞 Called', booked: '📅 Booked', done: '✅ Done', new: 'New' }[status];
      await tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: `${label} · ${q.from.first_name || ''}`.trim(), callback_data: 'noop' }], ...leadButtons(id).inline_keyboard] } });
      return;
    }
    if (data === 'nf') {
      s.noFollow = true;
      await say(chat, x.followOff);
      return save(chat, s);
    }
    if (data === 'noop') return;
    const homes = await allHomes();
    const home = (id) => homes.find((h) => h.id === id);
    const seen = (h) => (s.interest = { id: h.id, at: Date.now() });
    // ---- booking: day → time → (phone) → booked
    if (data.startsWith('bd:') || data.startsWith('bb:')) {
      const back = data.startsWith('bb:');
      const h = home(back ? data.slice(3) : data.split(':').slice(2).join(':'));
      if (!h) return;
      if (back) return tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: x.pickDay(esc(h.title)), parse_mode: 'HTML', reply_markup: dayKeyboard(h, s.lang) });
      const ymd = expand(data.split(':')[1]);
      const { free, markup } = await timeKeyboard(h, s.lang, ymd);
      return tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: free.length ? x.pickTime(`${esc(h.title)} · ${dayLabel(s.lang, ymd)}`) : x.noSlots, parse_mode: 'HTML', reply_markup: markup });
    }
    if (data.startsWith('bt:')) {
      const [, c, hm, ...rest] = data.split(':');
      const h = home(rest.join(':'));
      const time = `${hm.slice(0, 2)}:${hm.slice(2)}`;
      if (!h || !SLOTS.includes(time)) return;
      const b = { id: h.id, date: expand(c), time };
      if (!bookingDays(8).includes(b.date)) return;
      seen(h);
      await tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
      if (s.contact?.phone) await finishBooking(chat, q.from, s, b);
      else {
        s.pending = b;
        await say(chat, x.bookPhone(dayLabel(s.lang, b.date), b.time), phoneKeyboard(s.lang));
      }
      return save(chat, s);
    }
    if (data.startsWith('vid:') && home(data.slice(4))) {
      const h = home(data.slice(4));
      seen(h);
      await sendVideoTour(chat, h, s.lang);
      s.history.push({ role: 'assistant', content: `[sent the video tour of ${h.id}]` });
      return save(chat, s);
    }
    if (data.startsWith('tour:') && home(data.slice(5))) {
      const h = home(data.slice(5));
      seen(h);
      await tour(chat, h, s.lang);
      s.history.push({ role: 'assistant', content: `[client opened the full tour of ${h.id}]` });
      return save(chat, s);
    }
    if (data.startsWith('mort:')) {
      const [, id, d, y] = data.split(':');
      const h = home(id);
      if (!h) return;
      seen(h);
      await save(chat, s);
      const view = mortgageView(h, s.lang, +d || 30, +y || 15);
      const r = q.message?.text?.startsWith('💳 ') && q.message.text.includes('\n')
        ? await tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, ...view })
        : { ok: false };
      if (!r.ok) await tg('sendMessage', { chat_id: chat, ...view });
      return;
    }
    if (data.startsWith('sim:') && home(data.slice(4))) {
      const list = similarTo(homes, home(data.slice(4)));
      await say(chat, T[s.lang].similar);
      for (const h of list) await showHome(chat, h, s.lang);
      s.seen = [...new Set([...(s.seen || []), ...list.map((h) => h.id)])].slice(-30);
      s.history.push({ role: 'assistant', content: `[showed similar homes: ${list.map((h) => h.id).join(', ')}]` });
      return save(chat, s);
    }
    if (data.startsWith('dr:')) {
      const idea = s.lastDraw || 'a modern luxury villa with a pool and mountain views in Tashkent';
      if (data === 'dr:find') {
        const ask = { en: 'Find real homes in the catalogue most like this picture idea: ', ru: 'Найди настоящие дома, больше всего похожие на эту идею: ', uz: 'Shu g‘oyaga eng o‘xshash haqiqiy uylarni top: ' }[s.lang] + idea;
        try {
          if (!AIS().length) throw new Error('no AI');
          await converse(chat, q.from, s, ask);
        } catch {
          await offline(chat, q.from, s, idea);
        }
        return save(chat, s);
      }
      await say(chat, T[s.lang].drawing);
      await draw(chat, s.lang, idea, data === 'dr:in' ? 'inside' : 'outside');
      return save(chat, s);
    }
    if (!data.startsWith('want:')) return;
    s.want = data.slice(5);
    const wanted = home(s.want);
    if (wanted) {
      seen(wanted);
      await startBooking(chat, wanted, s.lang);
    } else if (s.contact?.phone) {
      await sendLead(s, q.from, { phone: s.contact.phone, name: s.contact.name, home_id: s.want });
      await say(chat, T[s.lang].thanks);
    } else await say(chat, T[s.lang].askPhone, phoneKeyboard(s.lang));
    s.history = [...(s.history || []), { role: 'assistant', content: `[client tapped "book a viewing" for ${s.want}]` }];
    return save(chat, s);
  }

  const msg = update.message;
  if (!msg || msg.chat.type !== 'private') return; // the bot only talks one-to-one
  const chat = msg.chat.id;
  const from = msg.from || {};
  const s = await load(chat);
  s.history ||= [];
  s.lang ||= langOf(from.language_code);

  // a finished card payment
  if (msg.successful_payment) {
    await paymentDone(chat, s, msg.successful_payment);
    return save(chat, s);
  }
  // a shared phone number
  if (msg.contact) {
    s.contact = { phone: msg.contact.phone_number, name: [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(' ') };
    if (s.pending) {
      await finishBooking(chat, from, s, s.pending);
      return save(chat, s);
    }
    await sendLead(s, from, { ...s.contact, home_id: s.want, wish: s.history.filter((h) => h.role === 'user').map((h) => h.content).slice(-3).join(' / ').slice(0, 900) });
    await say(chat, T[s.lang].thanks, { reply_markup: { remove_keyboard: true } });
    s.history.push({ role: 'user', content: `[shared phone number ${s.contact.phone}]` }, { role: 'assistant', content: '[request sent to the agent]' });
    return save(chat, s);
  }

  // a photo (or an image sent as a file): the AI looks at it
  const pic = msg.photo?.at(-1) || (msg.document?.mime_type?.startsWith('image/') ? msg.document : null);
  if (pic) {
    const caption = (msg.caption || '').trim();
    s.lang = caption ? detect(caption, s.lang) : s.lang;
    await say(chat, T[s.lang].sawPhoto);
    let image = null;
    try {
      const f = await tg('getFile', { file_id: pic.file_id });
      if (f.ok && (f.result.file_size || 0) < 8e6) {
        const r = await fetch(`https://api.telegram.org/file/bot${env('TELEGRAM_BOT_TOKEN')}/${f.result.file_path}`);
        if (r.ok) image = `data:${pic.mime_type || 'image/jpeg'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
      }
    } catch (e) {
      console.error('photo download', e.message);
    }
    try {
      if (!image || !AIS().length) throw new Error('cannot see the photo');
      await converse(chat, from, s, caption, image);
    } catch (e) {
      console.error('photo', e.message);
      if (s.history.at(-1)?.role === 'user') s.history.pop();
      await say(chat, T[s.lang].noEyes);
    }
    return save(chat, s);
  }

  let text = (msg.text || msg.caption || '').trim();
  // a voice message (or a round video): heard, shown back, then answered like a typed message
  const voice = msg.voice || msg.audio || msg.video_note;
  if (!text && voice) {
    if ((voice.duration || 0) > 120 || (voice.file_size || 0) > 15e6) return say(chat, X[s.lang].voiceLong);
    await tg('sendChatAction', { chat_id: chat, action: 'typing' });
    let heard = null;
    try {
      const f = await tg('getFile', { file_id: voice.file_id });
      if (f.ok) {
        const r = await fetch(`https://api.telegram.org/file/bot${env('TELEGRAM_BOT_TOKEN')}/${f.result.file_path}`);
        const mime = msg.video_note ? 'video/mp4' : voice.mime_type || 'audio/ogg';
        if (r.ok) heard = await transcribe(Buffer.from(await r.arrayBuffer()), mime);
      }
    } catch (e) {
      console.error('voice download', e.message);
    }
    if (!heard) return say(chat, X[s.lang].voiceFail);
    text = heard.slice(0, 1500);
    s.lang = detect(text, s.lang);
    await tg('sendMessage', { chat_id: chat, text: X[s.lang].heard(esc(text.length > 300 ? text.slice(0, 300) + '…' : text)), parse_mode: 'HTML', reply_to_message_id: msg.message_id });
  }
  if (!text) {
    await say(chat, T[s.lang].voice);
    return;
  }
  if (s.auth && !voice) {
    if (await authStep(chat, msg, s, text)) return save(chat, s);
  }
  // the amount typed after "Other amount"
  if (s.payAsk) {
    if (Date.now() - s.payAsk > 15 * 60e3 || text.startsWith('/') || voice) s.payAsk = null;
    else if (text) {
      const x = X[s.lang];
      const digits = text.replace(/[\s_.,']/g, '').replace(/(so['‘’`]?m|sum|сум|uzs)$/i, '');
      const amount = /^\d{1,9}$/.test(digits) ? Number(digits) : NaN;
      if (!(amount >= PAY_MIN && amount <= TOPUP_MAX)) {
        await say(chat, x.payBadAmount(money(PAY_MIN), money(TOPUP_MAX)));
        return save(chat, s);
      }
      s.payAsk = null;
      await save(chat, s);
      return payAmount(chat, s, amount);
    }
  }
  const cmd = (text.match(/^\/([a-z_]+)/i)?.[1] || '').toLowerCase();
  const x = X[s.lang];
  if (cmd === 'login' || cmd === 'signin' || /^\/start\s+login\b/.test(text)) {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) return say(chat, x.loginOff);
    if (s.uid) return showBalance(chat, s);
    s.auth = { step: 'email', at: Date.now() };
    await tg('sendMessage', { chat_id: chat, text: x.loginAsk, parse_mode: 'HTML' });
    return save(chat, s);
  }
  if (cmd === 'logout') {
    for (const k of ['uid', 'email', 'admin', 'auth']) delete s[k];
    await say(chat, x.logout);
    return save(chat, s);
  }
  if (cmd === 'cancel') {
    s.auth = null;
    s.payAsk = null;
    s.pending = null;
    await say(chat, x.cancel, { reply_markup: { remove_keyboard: true } });
    return save(chat, s);
  }
  if ((cmd === 'balance' || cmd === 'wallet') && /^\/\w+(@\w+)?\s*\+/.test(text)) {
    await testTopup(chat, s, text);
    return save(chat, s);
  }
  if (cmd === 'balance' || cmd === 'wallet') return showBalance(chat, s);
  if (cmd === 'listings' || cmd === 'account' || cmd === 'my') return showListings(chat, s);
  if (['stats', 'leads', 'report', 'admin'].includes(cmd)) {
    // admin rights are checked again every time, so removing someone from "admins" takes effect at once
    if (s.uid) s.admin = await isAdminUser(s.uid, s.email);
    if (!isAdminChat(chat, s)) {
      await save(chat, s);
      return say(chat, s.uid ? '🔒' : x.needLogin);
    }
    if (cmd === 'admin') return say(chat, '👑 **Admin**\n/stats: numbers for today and the week\n/leads: new requests, with status buttons\n/report: the morning report now\n\nNew requests from the website and the bot arrive here by themselves, and the report comes every morning at 8:00.');
    if (cmd === 'stats') return tg('sendMessage', { chat_id: chat, text: await quickStats(), parse_mode: 'HTML', disable_web_page_preview: true });
    if (cmd === 'report') return tg('sendMessage', { chat_id: chat, text: await morningReport(), parse_mode: 'HTML', disable_web_page_preview: true });
    const snap = await admin().db.collection('leads').orderBy('created', 'desc').limit(30).get();
    const open = snap.docs.filter((d) => (d.data().status || 'new') === 'new').slice(0, 8);
    if (!open.length) return say(chat, '✅ No new requests. Everything is handled.');
    const homes = await allHomes();
    for (const d of open.reverse()) {
      const l = d.data();
      await tg('sendMessage', { chat_id: chat, text: `${leadText(l, homes.find((h) => h.id === l.property))}\n<i>${new Date(l.created).toISOString().slice(0, 16).replace('T', ' ')} UTC</i>`, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: leadButtons(d.id) });
    }
    return;
  }
  const deep = text.match(/^\/start\s+want_([\w-]{1,60})/);
  if (deep) {
    s.want = deep[1];
    const wanted = (await allHomes()).find((h) => h.id === s.want);
    if (wanted) {
      s.interest = { id: wanted.id, at: Date.now() };
      await startBooking(chat, wanted, s.lang);
    } else if (s.contact?.phone) {
      await sendLead(s, from, { phone: s.contact.phone, name: s.contact.name, home_id: s.want });
      await say(chat, T[s.lang].thanks);
    } else await say(chat, T[s.lang].askPhone, phoneKeyboard(s.lang));
    s.history.push({ role: 'assistant', content: `[client asked for a viewing of ${s.want} from the 3D app]` });
    return save(chat, s);
  }
  if (/^\/start\b/.test(text)) {
    const fresh = { history: [], lang: s.lang, contact: s.contact, uid: s.uid, email: s.email, admin: s.admin, booked: s.booked, noFollow: s.noFollow };
    await say(chat, T[s.lang].start);
    return save(chat, fresh);
  }
  if (/^\/(reset|new|restart)\b/.test(text)) {
    await say(chat, T[s.lang].reset);
    return save(chat, { history: [], lang: s.lang, contact: s.contact, uid: s.uid, email: s.email, admin: s.admin, booked: s.booked, noFollow: s.noFollow });
  }
  if (/^\/draw\b/.test(text)) {
    const idea = text.replace(/^\/draw\S*\s*/, '') || 'a modern luxury villa with a pool and mountain views';
    s.lastDraw = idea;
    await say(chat, T[s.lang].drawing);
    await draw(chat, s.lang, idea);
    return save(chat, s);
  }
  if (/^\/(lang|language)\b/.test(text)) {
    await tg('sendMessage', {
      chat_id: chat, text: 'Tilni tanlang · Выберите язык · Choose a language',
      reply_markup: { inline_keyboard: [[{ text: 'O‘zbekcha', callback_data: 'lang:uz' }, { text: 'Русский', callback_data: 'lang:ru' }, { text: 'English', callback_data: 'lang:en' }]] },
    });
    return;
  }
  s.lang = detect(text, s.lang);
  // a typed phone number counts as sharing it
  const phone = text.match(/(\+?\d[\d\s()-]{7,}\d)/)?.[1];
  if (phone && phone.replace(/\D/g, '').length >= 9) s.contact = { phone: phone.replace(/[^\d+]/g, ''), name: [from.first_name, from.last_name].filter(Boolean).join(' ') };

  try {
    if (!AIS().length) throw new Error('no AI configured');
    await converse(chat, from, s, text);
  } catch (e) {
    // every AI failed or none is set up: answer with the site's own home finder instead
    console.error('converse', e.message);
    if (s.history.at(-1)?.role === 'user') s.history.pop();
    try {
      await offline(chat, from, s, text);
    } catch (e2) {
      console.error('offline', e2.message);
      await say(chat, T[s.lang].error);
    }
  }
  await save(chat, s);
}

async function langTap(q) {
  const chat = q.message?.chat?.id;
  const lang = q.data.slice(5);
  await tg('answerCallbackQuery', { callback_query_id: q.id });
  if (!chat || !T[lang]) return;
  const s = await load(chat);
  s.lang = lang;
  await say(chat, T[lang].start);
  await save(chat, s);
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 200_000) throw new Error('too large');
  }
  return JSON.parse(raw || '{}');
}

// the bot's command menu in each language; also refreshed by itself once per server start,
// so a new deploy updates the menu without opening the setup link
let menuDone = false;
async function setMenu() {
  menuDone = true;
  // card payments need Telegram's "about to charge" check (pre_checkout_query): make sure the webhook receives it
  const info = await tg('getWebhookInfo', {});
  const want = ['message', 'callback_query', 'pre_checkout_query'];
  if (info.ok && info.result?.url && !want.every((u) => info.result.allowed_updates?.includes(u))) {
    await tg('setWebhook', { url: info.result.url, secret_token: env('TELEGRAM_WEBHOOK_SECRET'), allowed_updates: want });
  }
  const cmds = {
    en: [['start', 'Start'], ['draw', 'Draw my dream home'], ['login', 'Sign in with my Oltin account'], ['balance', 'My balance'], ['listings', 'My listings'], ['reset', 'Start a new search'], ['lang', 'Change language']],
    ru: [['start', 'Начать'], ['draw', 'Нарисовать дом мечты'], ['login', 'Войти в аккаунт Oltin'], ['balance', 'Мой баланс'], ['listings', 'Мои объявления'], ['reset', 'Новый поиск'], ['lang', 'Сменить язык']],
    uz: [['start', 'Boshlash'], ['draw', 'Orzuimdagi uyni chizish'], ['login', 'Oltin akkauntiga kirish'], ['balance', 'Balansim'], ['listings', 'E’lonlarim'], ['reset', 'Yangi qidiruv'], ['lang', 'Tilni o‘zgartirish']],
  };
  for (const [lang, list] of Object.entries(cmds)) {
    const commands = list.map(([command, description]) => ({ command, description }));
    await tg('setMyCommands', lang === 'en' ? { commands } : { commands, language_code: lang });
  }
  await tg('setMyDescription', { description: 'Oltin Residences — your private property advisor in Tashkent. Find your dream home, take 3D tours, see photos and mortgage payments, or have your dream home drawn. Uzbek, Russian or English.' });
  await tg('setMyShortDescription', { short_description: 'Luxury homes in Tashkent: AI advisor, 3D tours and dream-home drawings.' });
}

export default async function handler(req, res) {
  const secret = env('TELEGRAM_WEBHOOK_SECRET');
  const missing = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET'].filter((k) => !env(k));
  if (missing.length) return reply(res, 503, { error: 'not-configured', need: missing });

  if (req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.get('setup') !== secret) return reply(res, 403, { error: 'forbidden' });
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const url = `https://${host}/api/telegram`;
    const hook = await tg('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query', 'pre_checkout_query'], drop_pending_updates: true });
    await setMenu();
    // ?avatar=1: make public/bot-avatar.jpg (the Oltin logo) the bot's profile photo
    let avatar = 'unchanged (add &avatar=1 to set it)';
    if (q.get('avatar') === '1') {
      try {
        const form = new FormData();
        form.append('photo', JSON.stringify({ type: 'static', photo: 'attach://avatar' }));
        form.append('avatar', new Blob([Buffer.from(AVATAR_JPEG, 'base64')], { type: 'image/jpeg' }), 'avatar.jpg');
        const r = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/setMyProfilePhoto`, { method: 'POST', body: form });
        const j = await r.json().catch(() => ({}));
        avatar = j.ok ? 'set' : j.description || String(r.status);
      } catch (e) {
        avatar = e.message;
      }
    }
    // ?name=...: the bot's display name (up to 64 characters)
    let name = 'unchanged';
    if (q.get('name')) {
      const r = await tg('setMyName', { name: q.get('name').slice(0, 64) });
      name = r.ok ? q.get('name').slice(0, 64) : r.description;
    }
    const menu = await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Oltin 3D', web_app: { url: `${SITE()}/app.html` } } });
    const me = await tg('getMe', {});
    return reply(res, hook.ok ? 200 : 502, { name, avatar, menuButton: menu.ok ? 'Oltin 3D mini app' : menu.description, ai: AIS().map((a) => `${a.name} (${a.model})`).join(' → ') + ' → site finder (no AI)', webhook: hook.ok ? url : hook.description, bot: me.result?.username ? '@' + me.result.username : null, adminChat: env('TELEGRAM_ADMIN_CHAT') ? 'set' : 'NOT SET: client requests will not reach your Telegram' });
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (req.headers['x-telegram-bot-api-secret-token'] !== secret) return reply(res, 403, { error: 'forbidden' });
  if (!menuDone) await setMenu().catch((e) => console.warn('menu', e.message));

  let update;
  try {
    update = await readJson(req);
  } catch {
    return reply(res, 200, {}); // never make Telegram retry a broken update
  }
  try {
    if (update.callback_query && String(update.callback_query.data || '').startsWith('lang:')) await langTap(update.callback_query);
    else await handle(update);
  } catch (e) {
    console.error('telegram update', e.stack || e.message);
  }
  return reply(res, 200, {}); // always 200, or Telegram keeps resending the same message
}
