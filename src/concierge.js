// The home-finder assistant behind the Help button.
// It runs in the browser: it reads what the visitor types (English, Russian or Uzbek), answers in that language,
// keeps what it learned (type, budget, bedrooms, area, wishes), ranks the homes and never shows the same picks twice in a row.
// It understands small talk, "show others", "cheaper", "bigger", questions about one home, and can hand the visitor to an agent.
import { PROPERTIES, UZS_RATE, photoUrl } from './data.js';
import { getLang, tl, tDistrict } from './i18n.js';
import { sendRequest } from './extras.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: v >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: v >= 1e6 ? 2 : 0 }).format(v);
const pick = (a) => (Array.isArray(a) ? a[Math.floor(Math.random() * a.length)] : a);

const TYPE_NAME = {
  en: { Villa: 'villa', Penthouse: 'penthouse', Mansion: 'mansion', 'Sky Apartment': 'sky apartment' },
  ru: { Villa: 'вилла', Penthouse: 'пентхаус', Mansion: 'особняк', 'Sky Apartment': 'апартаменты' },
  uz: { Villa: 'villa', Penthouse: 'penthaus', Mansion: 'qasr', 'Sky Apartment': 'osmon kvartira' },
};
const FEAT_NAME = {
  en: { pool: 'pool', view: 'view', mountain: 'mountains', lake: 'water', garden: 'garden', spa: 'spa', cinema: 'cinema', gym: 'gym', elevator: 'lift', parking: 'garage', security: 'security', smart: 'smart home' },
  ru: { pool: 'бассейн', view: 'вид', mountain: 'горы', lake: 'вода', garden: 'сад', spa: 'спа', cinema: 'кинозал', gym: 'спортзал', elevator: 'лифт', parking: 'гараж', security: 'охрана', smart: 'умный дом' },
  uz: { pool: 'basseyn', view: 'manzara', mountain: 'tog‘lar', lake: 'suv', garden: 'bog‘', spa: 'spa', cinema: 'kinozal', gym: 'sport zal', elevator: 'lift', parking: 'garaj', security: 'qo‘riqlash', smart: 'aqlli uy' },
};
const S = {
  en: {
    title: 'Oltin assistant', sub: 'Tell me about your dream home', ph: 'Type what you are looking for…', send: 'Send', reset: 'Start over', beds: 'bd', open: 'Open',
    hi: 'Hi! I’ll help you find your home. Tell me what you want — for example <i>“a villa with a pool and mountain views under $3M”</i>. I also speak Russian and Uzbek.',
    chips: ['Villa with a pool', 'Penthouse with a view', 'Under $2M', 'Family home, 6 bedrooms', 'Show me the most luxurious'],
    lang: 'Sure — I’ll speak English from now on. What kind of home are you looking for?',
    greet: ['Hello! What kind of home are you dreaming of?', 'Hi there! Tell me the type, budget or area you like.'],
    thanks: ['You’re welcome! Anything else I can find for you?', 'Happy to help! Want to see other options?'],
    bye: 'Good luck with your search! I’m here whenever you need me.',
    found: (n, w) => [`Here ${n === 1 ? 'is the best match' : `are ${n} homes`} for ${w}:`, `I picked ${n === 1 ? 'one home' : n + ' homes'} for ${w}:`],
    any: 'you',
    more: (n) => [`Here are ${n} more:`, `A few other options:`],
    noMore: 'That’s every home that fits. Want to change the budget or the type?',
    same: 'These are still the best fits for what you asked. Say “show others” to see more, or change the budget, area or type.',
    none: 'Nothing fits all of that exactly — these are the closest:',
    huh: ['I’m not sure I understood. Tell me a type (villa, penthouse, mansion), a budget, an area or what the home should have.', 'Could you say it another way? For example: “4 bedrooms in Yunusabad under $2.5M”.'],
    ask: { type: 'By the way — do you prefer a <b>villa</b>, a <b>penthouse</b> or a <b>mansion</b>?', budget: 'What budget do you have in mind? For example “up to $3M”.' },
    offer: 'Would you like an agent to call you about these homes?', yes: 'Yes, call me', no: 'Not now',
    form: 'Leave your name and phone — an agent will call you back.', name: 'Name', phone: 'Phone', ok: 'Request a call',
    thanksLead: 'Thank you! An agent will call you soon.', bad: 'Please enter your name and a phone number.',
    about: (p, f) => `<b>${p.title}</b> is a ${p.beds}-bedroom ${TYPE_NAME.en[p.type]} in ${p.district}, ${p.area} m², ${usd(p.price)}. Highlights: ${f}.`,
    budgetQ: 'Prices go from <b>$980K</b> (a sky apartment in Mirabad) to <b>$7.4M</b> (an estate in Qibray). What budget suits you?',
    count: (n) => `We have ${n} homes: villas, penthouses, mansions and sky apartments around Tashkent and in the mountains.`,
    reset2: 'Okay, let’s start fresh. What are you looking for?',
    cheaper: 'Cheaper options:', bigger: 'Bigger homes:',
  },
  ru: {
    title: 'Помощник Oltin', sub: 'Расскажите о доме мечты', ph: 'Напишите, что ищете…', send: 'Отправить', reset: 'Сначала', beds: 'сп.', open: 'Открыть',
    hi: 'Здравствуйте! Помогу подобрать дом. Напишите, что ищете — например <i>«вилла с бассейном и видом на горы до $3 млн»</i>.',
    chips: ['Вилла с бассейном', 'Пентхаус с видом', 'До $2 млн', 'Семейный дом, 6 спален', 'Самый роскошный'],
    lang: 'Хорошо, теперь говорю по-русски. Какой дом вы ищете?',
    greet: ['Здравствуйте! Какой дом вы ищете?', 'Привет! Расскажите о типе дома, бюджете или районе.'],
    thanks: ['Пожалуйста! Подобрать что-нибудь ещё?', 'Рад помочь! Показать другие варианты?'],
    bye: 'Удачи в поиске! Пишите, если понадоблюсь.',
    found: (n, w) => [`Вот ${n === 1 ? 'лучший вариант' : `${n} дома`} — ${w}:`, `Подобрал ${n === 1 ? 'один дом' : n + ' дома'} — ${w}:`],
    any: 'по вашему запросу',
    more: (n) => [`Ещё ${n}:`, 'Другие варианты:'],
    noMore: 'Это все подходящие дома. Изменим бюджет или тип?',
    same: 'Это по-прежнему лучшие варианты. Напишите «покажи другие» или измените бюджет, район или тип.',
    none: 'Точного совпадения нет — вот самые близкие:',
    huh: ['Не совсем понял. Назовите тип (вилла, пентхаус, особняк), бюджет, район или что должно быть в доме.', 'Скажите по-другому, например: «4 спальни в Юнусабаде до $2,5 млн».'],
    ask: { type: 'Кстати, что вам ближе: <b>вилла</b>, <b>пентхаус</b> или <b>особняк</b>?', budget: 'На какой бюджет ориентируетесь? Например «до $3 млн».' },
    offer: 'Хотите, чтобы агент позвонил по этим домам?', yes: 'Да, позвоните', no: 'Не сейчас',
    form: 'Оставьте имя и телефон — агент перезвонит.', name: 'Имя', phone: 'Телефон', ok: 'Жду звонка',
    thanksLead: 'Спасибо! Агент скоро позвонит.', bad: 'Введите имя и номер телефона.',
    about: (p, f) => `<b>${p.title}</b> — ${TYPE_NAME.ru[p.type]}, ${p.beds} спален, ${p.area} м², район ${tDistrict(p.district)}, ${usd(p.price)}. Особенности: ${f}.`,
    budgetQ: 'Цены от <b>$980 тыс.</b> (апартаменты в Мирабаде) до <b>$7,4 млн</b> (поместье в Кибрае). Какой бюджет вам подходит?',
    count: (n) => `У нас ${n} домов: виллы, пентхаусы, особняки и апартаменты в Ташкенте и в горах.`,
    reset2: 'Хорошо, начнём заново. Что ищете?',
    cheaper: 'Варианты дешевле:', bigger: 'Дома побольше:',
  },
  uz: {
    title: 'Oltin yordamchisi', sub: 'Orzuingizdagi uy haqida yozing', ph: 'Nima qidiryapsiz…', send: 'Yuborish', reset: 'Boshidan', beds: 'xona', open: 'Ochish',
    hi: 'Salom! Uy topishga yordam beraman. Nima qidirayotganingizni yozing — masalan <i>“basseynli, tog‘ manzarali villa, $3 mln gacha”</i>.',
    chips: ['Basseynli villa', 'Manzarali penthaus', '$2 mln gacha', 'Oilaviy uy, 6 xona', 'Eng hashamatlisi'],
    lang: 'Yaxshi, endi o‘zbekcha gaplashaman. Qanday uy qidiryapsiz?',
    greet: ['Assalomu alaykum! Qanday uy qidiryapsiz?', 'Salom! Uy turi, byudjet yoki hududni yozing.'],
    thanks: ['Arzimaydi! Yana nimadir topib beraymi?', 'Xursandman! Boshqa variantlarni ko‘rsataymi?'],
    bye: 'Omad! Kerak bo‘lsam, yozing.',
    found: (n, w) => [`${w} — ${n === 1 ? 'eng mos uy' : `${n} ta uy`}:`, `${w} — ${n === 1 ? 'bitta uy' : n + ' ta uy'} tanladim:`],
    any: 'So‘rovingiz bo‘yicha',
    more: (n) => [`Yana ${n} ta:`, 'Boshqa variantlar:'],
    noMore: 'Mos uylarning hammasi shu. Byudjet yoki turini o‘zgartiramizmi?',
    same: 'Bular hali ham eng mos variantlar. «Boshqasini ko‘rsat» deb yozing yoki byudjet, hudud yoki turini o‘zgartiring.',
    none: 'Aniq mos uy yo‘q — eng yaqinlari:',
    huh: ['Tushunmadim. Uy turi (villa, penthaus, qasr), byudjet, hudud yoki uyda nima bo‘lishini yozing.', 'Boshqacha yozing, masalan: “Yunusobodda 4 xonali, $2,5 mln gacha”.'],
    ask: { type: 'Aytgancha, <b>villa</b>, <b>penthaus</b> yoki <b>qasr</b> — qaysi biri?', budget: 'Byudjetingiz qancha? Masalan “$3 mln gacha”.' },
    offer: 'Agent shu uylar bo‘yicha qo‘ng‘iroq qilsinmi?', yes: 'Ha, qo‘ng‘iroq qiling', no: 'Hozir emas',
    form: 'Ism va telefoningizni qoldiring — agent qo‘ng‘iroq qiladi.', name: 'Ism', phone: 'Telefon', ok: 'Qo‘ng‘iroq so‘rash',
    thanksLead: 'Rahmat! Agent tez orada qo‘ng‘iroq qiladi.', bad: 'Ism va telefon raqamini kiriting.',
    about: (p, f) => `<b>${p.title}</b> — ${TYPE_NAME.uz[p.type]}, ${p.beds} xona, ${p.area} m², ${tDistrict(p.district)}, ${usd(p.price)}. Afzalliklari: ${f}.`,
    budgetQ: 'Narxlar <b>$980 ming</b>dan (Mirobod, kvartira) <b>$7,4 mln</b>gacha (Qibray, qasr). Sizga qaysi byudjet mos?',
    count: (n) => `Bizda ${n} ta uy bor: villalar, penthauslar, qasrlar va kvartiralar — Toshkentda va tog‘larda.`,
    reset2: 'Yaxshi, boshidan boshlaymiz. Nima qidiryapsiz?',
    cheaper: 'Arzonroq variantlar:', bigger: 'Kattaroq uylar:',
  },
};
let cl = 'en'; // the language of the chat: follows the visitor, not only the site
const L = () => S[cl];

// ---- which language is a message in, and did the visitor ask to switch?
function langAsked(s) {
  if (/(speak|talk|answer|write|in|switch to)\s+(uzbek|o.?zbek)|o.?zbek(cha| tilida)|узбекск|по-узбекски|ўзбек/i.test(s)) return 'uz';
  if (/(speak|talk|answer|write|in|switch to)\s+russian|по-русски|на русском|русск(ий|ом)|ruscha|rus tilida/i.test(s)) return 'ru';
  if (/(speak|talk|answer|write|in|switch to)\s+english|по-английски|на английском|inglizcha|ingliz tilida/i.test(s)) return 'en';
  if (/^\s*(uzbek|o.?zbek|узбек)\s*\??\s*$/i.test(s)) return 'uz';
  if (/^\s*(russian|русский|rus)\s*\??\s*$/i.test(s)) return 'ru';
  if (/^\s*(english|англ\S*|ingliz)\s*\??\s*$/i.test(s)) return 'en';
  return null;
}
function langOf(s) {
  if (/[ўқғҳ]/i.test(s)) return 'uz';
  if (/[а-яё]/i.test(s)) return 'ru';
  if (/o‘|g‘|o'|g'|\b(salom|assalomu|rahmat|kerak|qancha|menga|uy|uylar|ko.?rsat|bormi|yo.?q|xona|arzon|qimmat|gacha|bilan|qaysi|yaxshi|katta|kichik|tog|hovuz|basseyn|manzara|boshqa|yana|narx|necha)\b/i.test(s)) return 'uz';
  if (/\b(the|want|need|with|show|under|looking|house|home|villa|bedroom|price|how|what|please|cheap|big|more|hello|hi|thanks)\b/i.test(s)) return 'en';
  return null;
}

// words that point to each type, area and feature, in all three languages
const TYPE_WORDS = {
  Villa: /villa|вилл|dacha|дач|hovli|cottage|коттедж/i,
  Penthouse: /pent|пентх|sky|небоскр|tower|башн|osmon/i,
  Mansion: /mansion|estate|особняк|поместь|усадьб|qasr|saroy|palace|двор(е|ц)/i,
  'Sky Apartment': /apartment|flat|квартир|апартам|kvartira/i,
};
const AREA_WORDS = {
  Mirabad: /mirabad|мирабад/i, 'Mirzo Ulugbek': /ulugbek|ulug‘bek|улугбек/i, Qibray: /qibray|кибрай|қибрай/i,
  Shaykhantahur: /shay?kh?antah?ur|шайхантахур/i, 'Tashkent City': /tashkent city|ташкент сити|toshkent siti|city centre|center|центр|markaz/i,
  Yakkasaray: /yakkasaray|яккасарай/i, Yunusabad: /yunus?obod|yunusabad|юнусабад/i,
  'Tashkent Region': /chorvoq|charvak|чарвак|chimgan|чимган|region|область|viloyat|out of town|за город|shahar tashqari/i,
};
const FEATURES = [
  ['pool', /pool|бассейн|basseyn|hovuz/i, /pool/i],
  ['view', /view|вид|panoram|панорам|manzara|skyline/i, /view|panoram|glazing|skyline/i],
  ['mountain', /mountain|гор[ыау]|tog‘|tog'|chimgan|чимган|ski/i, /mountain|ski/i],
  ['lake', /lake|озер|ko‘l|water|вод|suv/i, /lake|water|river|canal/i],
  ['garden', /garden|сад|bog‘|bog'|green|зелен/i, /garden|lawn|courtyard/i],
  ['spa', /\bspa\b|(^|[\s,])спа([\s,.!?]|$)|sauna|саун|hammam|хамам|hammom/i, /spa|sauna|hammam/i],
  ['cinema', /cinema|кино|kino|theat/i, /cinema/i],
  ['gym', /gym|fitness|фитнес|зал|sport/i, /gym|fitness|tennis/i],
  ['elevator', /lift|elevator|лифт/i, /elevator|lift/i],
  ['parking', /garage|parking|гараж|парков|avto/i, /garage|parking/i],
  ['security', /secur|охран|безопас|xavfsiz/i, /secur|concierge|gated/i],
  ['smart', /smart|умн|aqlli/i, /smart/i],
];

/** read a message and fold it into what we already know */
export function understand(text, want = {}) {
  const s = ' ' + text.toLowerCase().replace(/,/g, '.') + ' ';
  const w = { ...want, feats: new Set(want.feats || []) };
  for (const [type, re] of Object.entries(TYPE_WORDS)) if (re.test(s)) w.type !== type && (delete w.area, w.autoMax && (delete w.max, delete w.autoMax), (w.type = type));
  for (const [area, re] of Object.entries(AREA_WORDS)) if (re.test(s)) w.area = area;
  for (const [k, re] of FEATURES) if (re.test(s)) w.feats.add(k);
  // budget: "$3M", "3 million", "3 млн", "3 mln", "2.5m", "under 900k", "до 1 500 000"
  const m = s.match(/(\d+(?:\.\d+)?)\s*(m\b|mln|млн|million|миллион|k\b|тыс|ming)/) || s.match(/\$\s?(\d[\d\s]{4,})/);
  if (m) {
    let v = parseFloat(m[1].replace(/\s/g, ''));
    if (/^(m|mln|млн|million|миллион)/.test(m[2] || '')) v *= 1e6;
    else if (/^(k|тыс|ming)/.test(m[2] || '')) v *= 1e3;
    if (/сум|so‘m|som\b|sum\b|uzs/.test(s)) v /= UZS_RATE;
    if (v > 1e4) {
      const above = /(from|over|above|more than|от|больше|dan ko|dan yuqori)\s*\$?\s*\d/.test(s);
      above ? ((w.min = v), delete w.max) : (w.max = v);
    }
  }
  const b = s.match(/(\d+)\s*(bed|bd|br|спал|комнат|xona|yotoq)/);
  if (b) w.beds = +b[1];
  if (/family|семь|oila|children|дет|bola/.test(s)) w.beds = Math.max(w.beds || 0, 5);
  if (/cheap|недорог|арзон|arzon|budget|эконом/.test(s) && !w.max) w.max = 2e6;
  if (/biggest|largest|самый больш|eng katta|luxur|роскош|hashamat/.test(s)) w.big = true;
  return w;
}

/** rank every home against what the visitor wants */
export function rank(w) {
  return PROPERTIES.map((p) => {
    let score = 0;
    const why = [];
    const feats = (p.features || []).join(' ') + ' ' + p.description;
    if (w.type) {
      const near = (w.type === 'Penthouse' && p.type === 'Sky Apartment') || (w.type === 'Sky Apartment' && p.type === 'Penthouse') || (w.type === 'Villa' && p.type === 'Mansion') || (w.type === 'Mansion' && p.type === 'Villa');
      if (p.type === w.type) (score += 4), why.push('type');
      else if (near) score += 1.5;
      else score -= 3;
    }
    if (w.max) {
      if (p.price <= w.max) (score += 3), why.push('budget');
      else score -= Math.min(6, ((p.price - w.max) / w.max) * 8);
    }
    if (w.min) p.price >= w.min ? ((score += 2), why.push('budget')) : (score -= 3);
    if (w.beds) p.beds >= w.beds ? ((score += 2), why.push('beds')) : (score -= (w.beds - p.beds) * 1.2);
    if (w.area) p.district === w.area ? ((score += 3), why.push('area')) : (score -= 0.5);
    const hit = [];
    for (const k of w.feats || []) {
      const f = FEATURES.find((x) => x[0] === k);
      if (f && f[2].test(feats)) (score += 1.6), hit.push(k);
      else if (k === 'mountain' && p.model?.mountains) (score += 1.6), hit.push(k);
    }
    if (w.big) score += p.area / 600;
    if (p.featured) score += 0.2;
    return { p, score, why, hit };
  }).sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- the chat window
let box = null, want = {}, seen = new Set(), last = [], asked = new Set(), offered = false, focus = null;
function el() {
  if (box) return box;
  box = document.createElement('div');
  box.className = 'cg';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Oltin assistant');
  document.body.appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('submit', onSubmit);
  return box;
}
function chrome() {
  const l = L();
  $('.cg-head b', box).textContent = l.title;
  $('.cg-head small', box).textContent = l.sub;
  $('.cg-in input', box).placeholder = l.ph;
  $('[data-cg-reset]', box).title = l.reset;
}
function chips(list) {
  $('.cg-chips', box)?.remove();
  if (!list?.length) return;
  const d = document.createElement('div');
  d.className = 'cg-chips';
  d.innerHTML = list.map((c) => `<button type="button" data-chip>${esc(c)}</button>`).join('');
  $('.cg-in', box).before(d);
}
function frame(greeting = true) {
  el().innerHTML = `<div class="cg-head"><span class="cg-ava">✦</span><div><b></b><small></small></div>
      <button class="cg-reset" data-cg-reset>↺</button><button class="cg-x" data-cg-close aria-label="Close">×</button></div>
    <div class="cg-log" aria-live="polite"></div>
    <form class="cg-in" data-cg="ask"><input name="q" autocomplete="off"><button aria-label="Send">➤</button></form>`;
  want = {}; seen = new Set(); last = []; asked = new Set(); offered = false; focus = null;
  chrome();
  if (greeting) say(L().hi), chips(L().chips);
}
const log = () => $('.cg-log', box);
function say(html, who = 'bot') {
  const d = document.createElement('div');
  d.className = 'cg-msg ' + who;
  d.innerHTML = html;
  log().appendChild(d);
  log().scrollTop = log().scrollHeight;
  return d;
}
function typing(then) {
  const d = say('<span class="cg-dots"><i></i><i></i><i></i></span>');
  setTimeout(() => (d.remove(), then()), 400 + Math.random() * 400);
}
function cardHTML({ p, why = [], hit = [] }) {
  const l = L();
  const tags = [...why.filter((k) => k === 'budget' || k === 'area').map((k) => ({ en: { budget: 'in budget', area: 'right area' }, ru: { budget: 'в бюджете', area: 'нужный район' }, uz: { budget: 'byudjetda', area: 'kerakli hudud' } })[cl][k]), ...hit.map((k) => '✓ ' + FEAT_NAME[cl][k])].slice(0, 4);
  return `<a class="cg-card" href="#/home/${p.id}" data-cg-open>
    <img src="${esc(photoUrl(p.photos[0], 240))}" alt="" loading="lazy">
    <span><b>${esc(tl(p, 'title'))}</b><small>${esc(tDistrict(p.district))} · ${p.beds} ${l.beds} · ${usd(p.price)}</small>
    ${tags.length ? `<em>${tags.map(esc).join(' · ')}</em>` : ''}</span><i>${l.open} →</i></a>`;
}
const cards = (list) => `<div class="cg-cards">${list.map(cardHTML).join('')}</div>`;

/** a short phrase of what the visitor wants, in the chat language */
function wantText() {
  const T = TYPE_NAME[cl], F = FEAT_NAME[cl];
  const bits = [];
  if (want.type) bits.push(T[want.type]);
  if (want.beds) bits.push(`${want.beds}+ ${({ en: 'bedrooms', ru: 'спален', uz: 'xona' })[cl]}`);
  if (want.area) bits.push(tDistrict(want.area));
  if (want.max) bits.push(({ en: 'under ', ru: 'до ', uz: '' })[cl] + usd(want.max) + (cl === 'uz' ? ' gacha' : ''));
  if (want.min) bits.push(({ en: 'from ', ru: 'от ', uz: '' })[cl] + usd(want.min) + (cl === 'uz' ? ' dan' : ''));
  for (const f of want.feats || []) bits.push(F[f]);
  return bits.length ? bits.join(', ') : L().any;
}
/** show homes, never the same three in a row */
function show(list, intro) {
  last = list.map((x) => x.p.id);
  list.forEach((x) => seen.add(x.p.id));
  say(`${intro}${cards(list)}`);
}
function results(fresh) {
  const l = L();
  const r = rank(want);
  const good = r.filter((x) => x.score > 2);
  const pool = good.length ? good : r;
  const top = pool.slice(0, 3);
  if (!fresh && top.every((x) => last.includes(x.p.id))) return say(l.same), chips(cl === 'ru' ? ['Покажи другие', 'Дешевле', 'Сначала'] : cl === 'uz' ? ['Boshqasini ko‘rsat', 'Arzonroq', 'Boshidan'] : ['Show others', 'Cheaper', 'Start over']);
  show(top, good.length ? pick(l.found(top.length, wantText())) : l.none);
  followUp();
}
function followUp() {
  const l = L();
  const miss = !want.type && !asked.has('type') ? 'type' : !want.max && !want.min && !asked.has('budget') ? 'budget' : null;
  if (miss) {
    asked.add(miss);
    return setTimeout(() => say(l.ask[miss]), 450);
  }
  if (!offered) {
    offered = true;
    setTimeout(() => say(`${l.offer}<div class="cg-acts"><button data-cg-yes>${l.yes}</button><button data-cg-no>${l.no}</button></div>`), 450);
  }
}
function moreResults() {
  const l = L();
  const r = rank(want).filter((x) => !seen.has(x.p.id));
  if (!r.length) return say(l.noMore);
  show(r.slice(0, 3), pick(l.more(Math.min(3, r.length))));
}
/** a home named in the message ("tell me about Cascade House", "сколько стоит Durmen") */
function homeNamed(s) {
  const lower = s.toLowerCase();
  return PROPERTIES.find((p) => {
    const names = [p.title, tl(p, 'title'), ...p.id.split('-')].map((x) => x.toLowerCase()).filter((x) => x.length > 4 && !/villa|house|residence|tashkent|mansion|estate|penthouse|garden/.test(x));
    return names.some((n) => lower.includes(n)) || lower.includes(p.title.toLowerCase());
  });
}
function about(p) {
  focus = p;
  seen.add(p.id);
  const feats = (p.features || []).slice(0, 4).join(', ').toLowerCase();
  say(`${L().about(p, feats)}${cards([{ p }])}`);
}
function callForm() {
  const l = L();
  $('.cg-acts', box)?.remove();
  say(`${l.form}<form class="cg-lead" data-cg="lead"><input name="name" placeholder="${l.name}" autocomplete="name" required>
    <input name="phone" type="tel" placeholder="${l.phone}" autocomplete="tel" value="+998 " required><button>${l.ok}</button></form>`);
  setTimeout(() => $('.cg-lead input', box)?.focus());
}

function reply(text) {
  const s = text.toLowerCase();
  // 1. language: asked for, or simply written in
  const asked2 = langAsked(text);
  const seenLang = asked2 || langOf(text);
  const switched = seenLang && seenLang !== cl;
  if (seenLang) cl = seenLang;
  if (switched) chrome();
  const l = L();
  // what is left once the language request is taken out
  const rest = asked2 ? s.replace(/(please|пожалуйста|iltimos)?\s*(speak|talk|answer|write|switch to|in)?\s*(uzbek|o.?zbek\S*|russian|english|по-\S+|на \S+ском|русск\S*|узбекск\S*|ruscha|inglizcha|rus tilida|ingliz tilida|o.?zbek tilida|ўзбек\S*)/gi, '').trim() : s;
  const before = JSON.stringify({ ...want, feats: [...(want.feats || [])] });
  if (rest) want = understand(rest, want);
  const learned = JSON.stringify({ ...want, feats: [...(want.feats || [])] }) !== before;

  if (asked2 && !learned) return say(l.lang), chips(l.chips);
  if (/^(start over|reset|again|заново|сначала|boshidan|qaytadan)\b/i.test(rest)) return frame(false), say(l.reset2), chips(l.chips);
  if (!learned) {
    if (/\b(hi|hello|hey|good (morning|evening))\b|привет|здравств|добрый|salom|assalom/i.test(rest)) return say(pick(l.greet)), chips(l.chips);
    if (/thank|thx|спасибо|благодар|rahmat|raxmat/i.test(rest)) return say(pick(l.thanks));
    if (/\b(bye|goodbye)\b|(^|\s)пока([\s!.]|$)|до свидан|xayr/i.test(rest)) return say(l.bye);
    if (/call|agent|manager|contact|позвон|звон|агент|менеджер|qo.?ng.?iroq|bog.?lan/i.test(rest)) return callForm();
    if (/\b(more|other|others|else|next)\b|ещё|еще|друг|другие|дальше|boshqa|yana/i.test(rest)) return moreResults();
    if (/cheaper|less expensive|дешевл|подешевле|arzonroq|arzon/i.test(rest)) {
      const base = last.length ? Math.min(...last.map((id) => PROPERTIES.find((p) => p.id === id).price)) : want.max || 3e6;
      want.max = Math.round(base * 0.92);
      want.autoMax = true;
      const r = rank(want).filter((x) => x.p.price <= want.max).slice(0, 3);
      return r.length ? (show(r, l.cheaper), followUp()) : say(l.noMore);
    }
    if (/bigger|larger|more room|больше|просторн|kattaroq|katta/i.test(rest)) {
      want.beds = Math.max(...(last.length ? last.map((id) => PROPERTIES.find((p) => p.id === id).beds) : [3])) + 1;
      const r = rank(want).filter((x) => x.p.beds >= want.beds).slice(0, 3);
      return r.length ? (show(r, l.bigger), followUp()) : say(l.noMore);
    }
    const named = homeNamed(rest);
    if (named) return about(named);
    if (/how much|price|cost|budget|сколько стоит|цен|стоимост|narx|qancha|necha pul/i.test(rest)) return focus ? about(focus) : say(l.budgetQ);
    if (/how many|сколько дом|nechta|qancha uy/i.test(rest)) return say(l.count(PROPERTIES.length));
    if (/best|top|recommend|лучш|посоветуй|tavsiya|eng yaxshi/i.test(rest)) return results(true);
    if (switched) return say(l.lang), chips(l.chips);
    return say(pick(l.huh)), chips(l.chips);
  }
  results(true);
}

function onClick(e) {
  if (e.target.closest('[data-cg-close]')) return closeConcierge();
  if (e.target.closest('[data-cg-reset]')) return frame();
  if (e.target.closest('[data-cg-open]')) return closeConcierge();
  const chip = e.target.closest('[data-chip]');
  if (chip) return ask(chip.textContent);
  if (e.target.closest('[data-cg-no]')) return e.target.closest('.cg-acts').remove();
  if (e.target.closest('[data-cg-yes]')) return callForm();
}
function ask(q) {
  q = q.trim();
  if (!q) return;
  say(esc(q), 'me');
  $('.cg-chips', box)?.remove();
  typing(() => reply(q));
}
function onSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.cg === 'ask') {
    ask(f.q.value);
    f.q.value = '';
    return;
  }
  if (f.dataset.cg === 'lead') {
    const name = f.elements.name.value.trim(), phone = f.elements.phone.value.trim();
    if (!name || phone.replace(/\D/g, '').length < 9) return say(L().bad);
    const wish = wantText();
    const homes = [...seen].slice(0, 6);
    sendRequest('callback', { name, phone, via: 'assistant', wish: wish === L().any ? '' : wish, homes: homes.join(', '), property: focus?.id || last[0] || '' });
    f.replaceWith(Object.assign(document.createElement('p'), { className: 'cg-ok', textContent: '✓ ' + L().thanksLead }));
  }
}
export function openConcierge() {
  if (!el().childElementCount) (cl = S[getLang()] ? getLang() : 'en'), frame();
  box.hidden = false;
  document.body.classList.add('cg-on');
  setTimeout(() => $('.cg-in input', box)?.focus(), 50);
}
export function closeConcierge() {
  if (!box) return;
  box.hidden = true;
  document.body.classList.remove('cg-on');
}
addEventListener('keydown', (e) => e.key === 'Escape' && box && !box.hidden && closeConcierge());
