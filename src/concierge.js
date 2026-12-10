// The home-finder assistant behind the Help button.
// It runs in the browser: it reads what the visitor types (English, Russian or Uzbek),
// pulls out the type, budget, bedrooms, area and wishes, ranks the homes and explains the picks.
// It asks for what is missing, and can hand the visitor to an agent as a call-back request.
import { PROPERTIES, UZS_RATE, photoUrl } from './data.js';
import { getLang, tl, tDistrict } from './i18n.js';
import { sendRequest } from './extras.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: v >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(v);

const S = {
  en: {
    title: 'Oltin assistant', sub: 'Tell me about your dream home',
    hi: 'Hi! I’ll help you find your home. Describe what you want — for example <i>“a villa with a pool and mountain views under $3M”</i>.',
    chips: ['Villa with a pool', 'Penthouse with a view', 'Under $2M', 'Family home, 6 bedrooms', 'Near the mountains'],
    ph: 'Type what you are looking for…', send: 'Send',
    found: (n) => (n === 1 ? 'I found one home that fits:' : `Here are the ${n} best matches:`),
    none: 'Nothing fits all of that exactly. These are the closest:',
    ask: { type: 'Do you prefer a <b>villa</b>, a <b>penthouse</b> or a <b>mansion</b>?', budget: 'What budget do you have in mind? (for example “up to $3M”)' },
    why: { type: 'type', budget: 'in budget', beds: 'bedrooms', area: 'area', feat: 'has' },
    open: 'Open', more: 'Want a call from an agent about these homes?', yes: 'Yes, call me', no: 'Keep looking',
    form: 'Leave your name and phone — an agent will call you back.', name: 'Name', phone: 'Phone', ok: 'Request a call',
    thanks: 'Thank you! An agent will call you soon.', bad: 'Please enter your name and a phone number.',
    reset: 'Start over', beds: 'bd',
  },
  ru: {
    title: 'Помощник Oltin', sub: 'Расскажите о доме мечты',
    hi: 'Здравствуйте! Помогу подобрать дом. Опишите, что ищете — например <i>«вилла с бассейном и видом на горы до $3 млн»</i>.',
    chips: ['Вилла с бассейном', 'Пентхаус с видом', 'До $2 млн', 'Семейный дом, 6 спален', 'Рядом с горами'],
    ph: 'Напишите, что ищете…', send: 'Отправить',
    found: (n) => (n === 1 ? 'Нашёл один подходящий дом:' : `Лучшие варианты (${n}):`),
    none: 'Точного совпадения нет. Вот самые близкие:',
    ask: { type: 'Что вам ближе: <b>вилла</b>, <b>пентхаус</b> или <b>особняк</b>?', budget: 'На какой бюджет ориентируетесь? (например «до $3 млн»)' },
    why: { type: 'тип', budget: 'в бюджете', beds: 'спален', area: 'район', feat: 'есть' },
    open: 'Открыть', more: 'Хотите, чтобы агент позвонил по этим домам?', yes: 'Да, позвоните', no: 'Ищем дальше',
    form: 'Оставьте имя и телефон — агент перезвонит.', name: 'Имя', phone: 'Телефон', ok: 'Жду звонка',
    thanks: 'Спасибо! Агент скоро позвонит.', bad: 'Введите имя и номер телефона.',
    reset: 'Сначала', beds: 'сп.',
  },
  uz: {
    title: 'Oltin yordamchisi', sub: 'Orzuingizdagi uy haqida yozing',
    hi: 'Salom! Uy topishga yordam beraman. Nima qidirayotganingizni yozing — masalan <i>“basseynli, tog‘ manzarali villa, $3 mln gacha”</i>.',
    chips: ['Basseynli villa', 'Manzarali penthaus', '$2 mln gacha', 'Oilaviy uy, 6 xona', 'Tog‘ yonida'],
    ph: 'Nima qidiryapsiz…', send: 'Yuborish',
    found: (n) => (n === 1 ? 'Bitta mos uy topdim:' : `Eng mos ${n} ta uy:`),
    none: 'Aniq mos uy yo‘q. Eng yaqinlari:',
    ask: { type: '<b>Villa</b>, <b>penthaus</b> yoki <b>qasr</b> — qaysi biri?', budget: 'Byudjetingiz qancha? (masalan “$3 mln gacha”)' },
    why: { type: 'turi', budget: 'byudjetda', beds: 'xona', area: 'hudud', feat: 'bor' },
    open: 'Ochish', more: 'Agent shu uylar bo‘yicha qo‘ng‘iroq qilsinmi?', yes: 'Ha, qo‘ng‘iroq qiling', no: 'Qidirishda davom',
    form: 'Ism va telefoningizni qoldiring — agent qo‘ng‘iroq qiladi.', name: 'Ism', phone: 'Telefon', ok: 'Qo‘ng‘iroq so‘rash',
    thanks: 'Rahmat! Agent tez orada qo‘ng‘iroq qiladi.', bad: 'Ism va telefon raqamini kiriting.',
    reset: 'Boshidan', beds: 'xona',
  },
};
const L = () => S[getLang()] || S.en;

// words that point to each type, area and feature, in all three languages
const TYPE_WORDS = {
  Villa: /villa|вилл|dacha|дач|house|дом\b|uy\b|hovli/i,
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
  ['spa', /spa|спа|sauna|саун|hammam|хамам/i, /spa|sauna|hammam/i],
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
  for (const [type, re] of Object.entries(TYPE_WORDS)) if (re.test(s)) w.type !== type && (delete w.area, (w.type = type));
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
let box = null, want = {}, shown = [], asked = new Set();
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
function frame() {
  const l = L();
  el().innerHTML = `<div class="cg-head"><span class="cg-ava">✦</span><div><b>${l.title}</b><small>${l.sub}</small></div>
      <button class="cg-reset" data-cg-reset title="${l.reset}">↺</button><button class="cg-x" data-cg-close aria-label="Close">×</button></div>
    <div class="cg-log" aria-live="polite"></div>
    <div class="cg-chips">${l.chips.map((c) => `<button type="button" data-chip>${esc(c)}</button>`).join('')}</div>
    <form class="cg-in" data-cg="ask"><input name="q" autocomplete="off" placeholder="${l.ph}" aria-label="${l.ph}"><button aria-label="${l.send}">➤</button></form>`;
  want = {}; shown = []; asked = new Set();
  say(l.hi);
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
  setTimeout(() => (d.remove(), then()), 450 + Math.random() * 350);
}
function cardHTML({ p, why, hit }) {
  const l = L();
  const tags = [...why.filter((k) => k !== 'type').map((k) => l.why[k]), ...hit.map((k) => '✓ ' + k)].slice(0, 4);
  return `<a class="cg-card" href="#/home/${p.id}" data-cg-open>
    <img src="${esc(photoUrl(p.photos[0], 240))}" alt="" loading="lazy">
    <span><b>${esc(tl(p, 'title'))}</b><small>${esc(tDistrict(p.district))} · ${p.beds} ${l.beds} · ${usd(p.price)}</small>
    ${tags.length ? `<em>${tags.map(esc).join(' · ')}</em>` : ''}</span><i>${l.open} →</i></a>`;
}
function answer(text) {
  const l = L();
  want = understand(text, want);
  const r = rank(want);
  const good = r.filter((x) => x.score > 2);
  const top = (good.length ? good : r).slice(0, 3);
  shown = top.map((x) => x.p.id);
  say(`${good.length ? l.found(top.length) : l.none}<div class="cg-cards">${top.map(cardHTML).join('')}</div>`);
  // ask one thing that would sharpen the picks, then offer an agent
  const miss = !want.type && !asked.has('type') ? 'type' : !want.max && !want.min && !asked.has('budget') ? 'budget' : null;
  if (miss) {
    asked.add(miss);
    setTimeout(() => say(l.ask[miss]), 500);
  } else if (!asked.has('agent')) {
    asked.add('agent');
    setTimeout(() => say(`${l.more}<div class="cg-acts"><button data-cg-yes>${l.yes}</button><button data-cg-no>${l.no}</button></div>`), 500);
  }
}
function onClick(e) {
  const l = L();
  if (e.target.closest('[data-cg-close]')) return closeConcierge();
  if (e.target.closest('[data-cg-reset]')) return frame();
  if (e.target.closest('[data-cg-open]')) return closeConcierge();
  const chip = e.target.closest('[data-chip]');
  if (chip) return ask(chip.textContent);
  if (e.target.closest('[data-cg-no]')) return e.target.closest('.cg-acts').remove();
  if (e.target.closest('[data-cg-yes]')) {
    e.target.closest('.cg-acts').remove();
    say(`${l.form}<form class="cg-lead" data-cg="lead"><input name="name" placeholder="${l.name}" autocomplete="name" required>
      <input name="phone" type="tel" placeholder="${l.phone}" autocomplete="tel" value="+998 " required><button>${l.ok}</button></form>`);
    setTimeout(() => $('.cg-lead input', box)?.focus());
  }
}
function ask(q) {
  q = q.trim();
  if (!q) return;
  say(esc(q), 'me');
  $('.cg-chips', box)?.remove();
  typing(() => answer(q));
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
    const wish = [want.type, want.area, want.max && `≤ ${usd(want.max)}`, want.min && `≥ ${usd(want.min)}`, want.beds && `${want.beds}+ beds`, ...(want.feats || [])].filter(Boolean).join(', ');
    sendRequest('callback', { name, phone, via: 'assistant', wish, homes: shown.join(', '), property: shown[0] || '' });
    f.replaceWith(Object.assign(document.createElement('p'), { className: 'cg-ok', textContent: '✓ ' + L().thanks }));
  }
}
export function openConcierge() {
  if (!el().childElementCount || box.dataset.lang !== getLang()) frame(), (box.dataset.lang = getLang());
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
