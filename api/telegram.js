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
import { PROPERTIES, UZS_RATE, photoUrl } from '../src/data.js';
import { admin, reply } from './_otp.js';
import { rank, understand } from './_finder.js';

export const config = { maxDuration: 60 };

const env = (k, d = '') => (process.env[k] || d).trim();
const SITE = () => env('SITE_URL', 'https://oltin-rose.vercel.app').replace(/\/$/, '');
// The AIs to try, in order. All speak the same chat-completions format; free ones first.
const AIS = () =>
  [
    { name: 'gemini', key: env('GEMINI_API_KEY'), url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: env('GEMINI_MODEL', 'gemini-flash-latest') },
    { name: 'gemini-lite', key: env('GEMINI_API_KEY'), url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: env('GEMINI_LITE_MODEL', 'gemini-flash-lite-latest') },
    { name: 'groq', key: env('GROQ_API_KEY'), url: 'https://api.groq.com/openai/v1/chat/completions', model: env('GROQ_MODEL', 'openai/gpt-oss-120b') },
    { name: 'openai', key: env('OPENAI_API_KEY'), url: 'https://api.openai.com/v1/chat/completions', model: env('OPENAI_MODEL', 'gpt-4o-mini') },
  ].filter((a) => a.key);
const down = new Map(); // an AI that just failed is skipped for a few minutes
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
        description: l.desc || '', features: [], photo: abs((l.photos || [])[0]), url: `${SITE()}/#/owner/${l.id}`,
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
    features: p.features || [], featured: !!p.featured, mountains: !!p.model?.mountains,
    photo: abs(photoUrl(p.photos?.[0] || '', 1200)), url: `${SITE()}/h/${p.id}.html`,
  }));
  return [...ours, ...(await ownerListings())];
}
/** one compact line per home for the AI */
const catalogue = (homes) =>
  homes
    .map((h) =>
      [h.id, h.title, h.type, h.district, usd(h.price), `${h.area}m²`, h.plot ? `plot ${h.plot}m²` : '', `${h.beds}bd/${h.baths}ba`, h.levels ? `${h.levels} levels` : '',
        h.year || '', h.status || '', h.features.join(', '), h.description.slice(0, 220)]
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
  const reply_markup = { inline_keyboard: [[{ text: t.open, url: h.url }], [{ text: t.want, callback_data: `want:${h.id}`.slice(0, 64) }]] };
  const r = h.photo ? await tg('sendPhoto', { chat_id: chat, photo: h.photo, caption, parse_mode: 'HTML', reply_markup }) : { ok: false };
  if (!r.ok) await tg('sendMessage', { chat_id: chat, text: caption, parse_mode: 'HTML', reply_markup, disable_web_page_preview: true });
}

// ---------------------------------------------------------------- pictures (free: Pollinations; POLLINATIONS_KEY optional for no watermark and higher limits)
async function draw(chat, lang, prompt) {
  const t = T[lang];
  await tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const full = `${prompt.slice(0, 600)}. Luxury real estate architectural photography, Tashkent Uzbekistan, golden hour, photorealistic, high detail, no text`;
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
  const lines = [
    '🤖 <b>New client from the Telegram bot</b>',
    `<b>Name:</b> ${esc(lead.name || who || '—')}`,
    `<b>Phone:</b> ${esc(lead.phone || '—')}`,
    from.username ? `<b>Telegram:</b> @${esc(from.username)}` : `<b>Telegram:</b> <a href="tg://user?id=${from.id}">${esc(who || 'open chat')}</a>`,
    home ? `<b>Home:</b> <a href="${esc(home.url)}">${esc(home.title)}</a> (${usd(home.price)})` : '',
    lead.when ? `<b>When:</b> ${esc(lead.when)}` : '',
    lead.wish ? `<b>Looking for:</b> ${esc(lead.wish)}` : '',
    lead.note ? `<b>Note:</b> ${esc(lead.note)}` : '',
    `<b>Language:</b> ${s.lang}`,
  ].filter(Boolean);
  const to = env('TELEGRAM_ADMIN_CHAT');
  if (to) await tg('sendMessage', { chat_id: to, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true });
  else console.warn('TELEGRAM_ADMIN_CHAT is not set: lead only saved', lines.join(' / '));
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const d = {
      kind: home ? 'viewing' : 'callback', name: String(lead.name || who || 'Telegram client').slice(0, 300), phone: String(lead.phone || '').slice(0, 300),
      via: 'telegram', lang: s.lang, status: 'new', created: Date.now(), at: new Date().toISOString(),
    };
    if (home) d.property = home.id;
    if (lead.when) d.date = String(lead.when).slice(0, 300);
    if (lead.wish) d.wish = String(lead.wish).slice(0, 1000);
    const msg = [lead.note, from.username ? '@' + from.username : `tg id ${from.id}`].filter(Boolean).join(' · ');
    d.message = msg.slice(0, 1000);
    await admin().db.collection('leads').add(d).catch((e) => console.error('lead', e.message));
  }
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
  return `You are the assistant of Oltin Residences, a luxury real-estate agency in Tashkent, Uzbekistan, chatting with a client on Telegram.
Your job: understand what home the client dreams of and help them find it in the catalogue below, then help them book a viewing or a call with an agent.

Rules:
- Always reply in the language of the client's latest message: Uzbek (Latin script), Russian or English (probably ${lang}). If they switch language, switch with them.
- Be warm, short and concrete: 1-4 sentences, like a good agent on Telegram. No long lists, no headings. Light **bold** is fine.
- Only recommend homes from the catalogue, and never invent homes, prices or features. Prices are in US dollars; 1 USD ≈ ${UZS_RATE.toLocaleString('en-US')} so'm.
- When you recommend homes, call show_homes with their ids (best first, at most ${MAX_CARDS}) and write one short sentence about why they fit. Do not repeat the details the cards already show (price, area, bedrooms).
- If nothing fits exactly, say so honestly and show the closest options. If the request is vague, ask one question (type, budget, area or bedrooms), but if you can already suggest something, do.
- Don't show the same homes again unless asked; the client has already seen: ${(s.seen || []).join(', ') || 'nothing yet'}.
- When the client wants a viewing, a call, a price negotiation, a mortgage, or to talk to a person: if you have no phone number, call ask_phone. Once you have their phone, call send_to_agent (with what you know) and tell them an agent will contact them soon.
- You can draw pictures with draw_picture (e.g. "draw my dream house", "rasm chizib ber", "нарисуй"). Say in one short sentence that it is an AI idea, not a real listing, and offer to find real homes like it.
- You cannot book exact times yourself: the agent confirms. Do not promise discounts.
- Only talk about real estate and Oltin; politely steer other topics back.
${s.contact ? `- The client's phone number: ${s.contact.phone}${s.contact.name ? `, name: ${s.contact.name}` : ''}.` : ''}
${s.sent ? '- A request has already been sent to the agent for this client; send another only if they ask for something new.' : ''}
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
        body: JSON.stringify({ model: a.model, messages, tools: TOOLS, temperature: 0.5, max_tokens: 800 }),
        signal: AbortSignal.timeout(25_000),
      });
      let j = await r.json().catch(() => ({}));
      if (Array.isArray(j)) j = j[0] || {}; // Gemini sometimes wraps errors in a list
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
async function converse(chat, from, s, userText) {
  const homes = await allHomes();
  const byId = new Map(homes.map((h) => [h.id, h]));
  s.history.push({ role: 'user', content: userText.slice(0, 2000) });
  const messages = [{ role: 'system', content: systemPrompt(homes, s) }, ...s.history];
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
      } else if (c.function.name === 'draw_picture') {
        const ok = await draw(chat, s.lang, String(args.prompt || userText));
        result = ok ? 'picture sent to the client' : 'the drawing service failed; the client was told to try again later';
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
  // a tap on "Book a viewing" under a home card
  if (update.callback_query) {
    const q = update.callback_query;
    const chat = q.message?.chat?.id;
    await tg('answerCallbackQuery', { callback_query_id: q.id });
    if (!chat || !String(q.data || '').startsWith('want:')) return;
    const s = await load(chat);
    s.lang ||= langOf(q.from.language_code);
    s.want = q.data.slice(5);
    if (s.contact?.phone) {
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

  // a shared phone number
  if (msg.contact) {
    s.contact = { phone: msg.contact.phone_number, name: [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(' ') };
    await sendLead(s, from, { ...s.contact, home_id: s.want, wish: s.history.filter((h) => h.role === 'user').map((h) => h.content).slice(-3).join(' / ').slice(0, 900) });
    await say(chat, T[s.lang].thanks, { reply_markup: { remove_keyboard: true } });
    s.history.push({ role: 'user', content: `[shared phone number ${s.contact.phone}]` }, { role: 'assistant', content: '[request sent to the agent]' });
    return save(chat, s);
  }

  const text = (msg.text || msg.caption || '').trim();
  if (!text) {
    await say(chat, T[s.lang].voice);
    return;
  }
  if (/^\/start\b/.test(text)) {
    const fresh = { history: [], lang: s.lang, contact: s.contact };
    await say(chat, T[s.lang].start);
    return save(chat, fresh);
  }
  if (/^\/(reset|new|restart)\b/.test(text)) {
    await say(chat, T[s.lang].reset);
    return save(chat, { history: [], lang: s.lang, contact: s.contact });
  }
  if (/^\/draw\b/.test(text)) {
    const idea = text.replace(/^\/draw\S*\s*/, '') || 'a modern luxury villa with a pool and mountain views';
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

  await tg('sendChatAction', { chat_id: chat, action: 'typing' });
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

export default async function handler(req, res) {
  const secret = env('TELEGRAM_WEBHOOK_SECRET');
  const missing = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET'].filter((k) => !env(k));
  if (missing.length) return reply(res, 503, { error: 'not-configured', need: missing });

  if (req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.get('setup') !== secret) return reply(res, 403, { error: 'forbidden' });
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const url = `https://${host}/api/telegram`;
    const hook = await tg('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
    const cmds = {
      en: [['start', 'Start'], ['draw', 'Draw my dream home'], ['reset', 'Start a new search'], ['lang', 'Change language']],
      ru: [['start', 'Начать'], ['draw', 'Нарисовать дом мечты'], ['reset', 'Новый поиск'], ['lang', 'Сменить язык']],
      uz: [['start', 'Boshlash'], ['draw', 'Orzuimdagi uyni chizish'], ['reset', 'Yangi qidiruv'], ['lang', 'Tilni o‘zgartirish']],
    };
    for (const [lang, list] of Object.entries(cmds)) {
      const commands = list.map(([command, description]) => ({ command, description }));
      await tg('setMyCommands', lang === 'en' ? { commands } : { commands, language_code: lang });
    }
    await tg('setMyDescription', { description: 'Oltin Residences — find your dream home in Tashkent. Write in Uzbek, Russian or English.' });
    const me = await tg('getMe', {});
    return reply(res, hook.ok ? 200 : 502, { ai: AIS().map((a) => `${a.name} (${a.model})`).join(' → ') + ' → site finder (no AI)', webhook: hook.ok ? url : hook.description, bot: me.result?.username ? '@' + me.result.username : null, adminChat: env('TELEGRAM_ADMIN_CHAT') ? 'set' : 'NOT SET: client requests will not reach your Telegram' });
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (req.headers['x-telegram-bot-api-secret-token'] !== secret) return reply(res, 403, { error: 'forbidden' });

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
