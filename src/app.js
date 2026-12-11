// Oltin 3D: the Telegram mini app (app.html).
// Only the homes: a photo strip, the details, and each home's real-time 3D model (outside, or the rooms inside),
// with a day-to-night slider. "Book a viewing" hands the client back to the bot.
import './app.css';
import { PROPERTIES, UZS_RATE, photoUrl } from './data.js';
import { rollText } from './roll.js';

const BOT = 'OltinAssistantBot';
const TG = window.Telegram?.WebApp;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const som = (n) => {
  const v = (n * UZS_RATE) / 1e6;
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, '')} mlrd so‘m` : `${Math.round(v)} mln so‘m`;
};

// ---------- language: the client's Telegram language, or ?lang=
const q = new URLSearchParams(location.search);
const code = (q.get('lang') || TG?.initDataUnsafe?.user?.language_code || navigator.language || 'en').slice(0, 2);
const lang = code === 'ru' ? 'ru' : code === 'uz' ? 'uz' : 'en';
document.documentElement.lang = lang;
const L = {
  en: { all: 'All', Villa: 'Villas', Penthouse: 'Penthouses', Mansion: 'Mansions', 'Sky Apartment': 'Sky apartments', one: { Villa: 'Villa', Penthouse: 'Penthouse', Mansion: 'Mansion', 'Sky Apartment': 'Sky apartment' }, d3: '3D model', book: 'Book a viewing', beds: 'bedrooms', baths: 'baths', levels: 'levels', plot: 'plot', out: 'Outside', in: 'Inside', loading: 'Building the 3D model…', level: (n) => `Level ${n}`, phase: { Day: 'Day', Sunset: 'Sunset', Dusk: 'Dusk', Night: 'Night', Midnight: 'Midnight', Afternoon: 'Afternoon' } },
  ru: { all: 'Все', Villa: 'Виллы', Penthouse: 'Пентхаусы', Mansion: 'Особняки', 'Sky Apartment': 'Апартаменты', one: { Villa: 'Вилла', Penthouse: 'Пентхаус', Mansion: 'Особняк', 'Sky Apartment': 'Апартаменты' }, d3: '3D-модель', book: 'Записаться на просмотр', beds: 'спален', baths: 'ванных', levels: 'этажа', plot: 'участок', out: 'Снаружи', in: 'Внутри', loading: 'Строим 3D-модель…', level: (n) => `${n} этаж`, phase: { Day: 'День', Sunset: 'Закат', Dusk: 'Сумерки', Night: 'Ночь', Midnight: 'Полночь', Afternoon: 'День' } },
  uz: { all: 'Hammasi', Villa: 'Villalar', Penthouse: 'Penthauslar', Mansion: 'Qasrlar', 'Sky Apartment': 'Osmon kvartiralar', one: { Villa: 'Villa', Penthouse: 'Penthaus', Mansion: 'Qasr', 'Sky Apartment': 'Osmon kvartira' }, d3: '3D model', book: 'Ko‘rishga yozilish', beds: 'xona', baths: 'hammom', levels: 'qavat', plot: 'yer', out: 'Tashqari', in: 'Ichkari', loading: '3D model qurilmoqda…', level: (n) => `${n}-qavat`, phase: { Day: 'Kun', Sunset: 'Quyosh botishi', Dusk: 'Shom', Night: 'Tun', Midnight: 'Yarim tun', Afternoon: 'Kun' } },
}[lang];

TG?.ready();
TG?.expand();
// swiping down inside the app scrolls the list or turns the 3D model; it must never close the app
// (Telegram 7.7+; older apps get the overscroll fix below and in app.css)
try {
  TG?.disableVerticalSwipes?.();
} catch {}
if (TG && !(TG.isVersionAtLeast?.('7.7'))) {
  // old Telegram: keep the page scrolled 1px from the top, so a downward swipe scrolls instead of closing
  try { TG.enableClosingConfirmation?.(); } catch {} // a stray swipe asks first instead of closing
  const nudge = () => { if (window.scrollY < 1) window.scrollTo(0, 1); };
  document.documentElement.style.minHeight = 'calc(100% + 2px)';
  addEventListener('touchstart', nudge, { passive: true });
  addEventListener('scroll', () => { if (window.scrollY < 1) requestAnimationFrame(nudge); }, { passive: true });
}
TG?.setHeaderColor?.('#0f1f17');
TG?.setBackgroundColor?.('#0f1f17');

// ---------- the list
const TYPES = ['Villa', 'Penthouse', 'Mansion', 'Sky Apartment'].filter((t) => PROPERTIES.some((p) => p.type === t));
let type = 'all';
const tabs = $('#tabs');
function renderTabs() {
  const n = (t) => PROPERTIES.filter((p) => t === 'all' || p.type === t).length;
  tabs.innerHTML = ['all', ...TYPES].map((t) => `<button type="button" data-t="${t}" class="${t === type ? 'on' : ''}">${t === 'all' ? L.all : L[t]}<small>${n(t)}</small></button>`).join('');
}
tabs.addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]');
  if (!b) return;
  type = b.dataset.t;
  TG?.HapticFeedback?.selectionChanged();
  renderTabs();
  renderList();
  scrollTo({ top: 0, behavior: 'smooth' });
});

const cube = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 1.5 14 5v6l-6 3.5L2 11V5z"/><path d="M2 5l6 3.5L14 5M8 8.5v6"/></svg>';
function card(p) {
  const pics = (p.photos || []).map((id) => photoUrl(id, 900));
  const specs = [`${p.area} m²`, `${p.beds} ${L.beds}`, `${p.baths} ${L.baths}`, p.levels ? `${p.levels} ${L.levels}` : '', p.plot ? `${L.plot} ${p.plot} m²` : ''].filter(Boolean);
  return `<article class="a-card" data-id="${p.id}">
    <div class="a-ph">
      <div class="strip">${pics.map((u, i) => `<img src="${u}" alt="" ${i ? 'loading="lazy"' : ''} />`).join('')}</div>
      ${pics.length > 1 ? `<div class="dots">${pics.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
      <span class="tag">${esc(L.one[p.type] || p.type)}${p.status ? ' · ' + esc(p.status) : ''}</span>
      <button class="go3d" type="button" data-3d="${p.id}">${cube}${L.d3}</button>
    </div>
    <div class="a-info">
      <h3>${esc(p.title)}</h3>
      <div class="where">${esc(p.district)}, Tashkent${p.year ? ' · ' + p.year : ''}</div>
      <div class="price"><b>${usd(p.price)}</b><small>≈ ${som(p.price)}</small></div>
      <div class="specs">${specs.map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      <p>${esc(p.description)}</p>
      <div class="a-acts"><button class="b3d" type="button" data-3d="${p.id}">${L.d3}</button><button class="a-book" type="button" data-book="${p.id}">${L.book}</button></div>
    </div>
  </article>`;
}
const list = $('#list');
function renderList() {
  const homes = PROPERTIES.filter((p) => type === 'all' || p.type === type).sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.price - a.price);
  list.innerHTML = homes.map(card).join('');
  list.querySelectorAll('.strip').forEach((s) =>
    s.addEventListener('scroll', () => {
      const i = Math.round(s.scrollLeft / s.clientWidth);
      s.parentElement.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('on', k === i));
    }, { passive: true }),
  );
}
list.addEventListener('click', (e) => {
  const d3 = e.target.closest('[data-3d]');
  if (d3) return open3D(d3.dataset['3d']);
  const bk = e.target.closest('[data-book]');
  if (bk) book(bk.dataset.book);
});

/** back to the bot, which asks for the phone number and tells the agent */
function book(id) {
  TG?.HapticFeedback?.impactOccurred('medium');
  const url = `https://t.me/${BOT}?start=want_${id}`;
  if (TG?.openTelegramLink) {
    TG.openTelegramLink(url);
    setTimeout(() => TG.close(), 300);
  } else location.href = url;
}

// ---------- the 3D viewer (the site's engine, downloaded only when first opened)
let engine, stage, current, mode = 'out';
const loadEngine = () =>
  (engine ??= Promise.all([import('./engine/stage.js'), import('./engine/signature.js'), import('./models.js'), import('./engine/decor.js'), import('./engine/interior.js')]).then(([a, b, c, d, e]) => ({
    Stage: a.Stage, hasSignature: b.hasSignature, buildSignature: b.buildSignature, buildModel: c.buildModel, decorate: d.decorate, buildInside: e.buildInside,
  })));
const v3 = $('#v3');
const modes = $('#v3modes');
modes.children[0].textContent = L.out;
modes.children[1].textContent = L.in;
$('#v3loadT').textContent = L.loading;
$('#v3book').textContent = L.book;

function model(E, p) {
  if (mode === 'in') return E.decorate(E.buildInside(p), p.model.kind, p.id);
  return E.decorate(E.hasSignature(p.id) ? E.buildSignature(p.id) : E.buildModel(p), p.model.kind, p.id, { street: true });
}
// inside: the rooms level by level, the levels above hidden, like the site's floor plans
const lvBox = $('#v3lv');
function showLevel(i) {
  const F = stage.model?.userData.inside;
  if (!F) return;
  F.levels.forEach((l, k) => {
    l.group.visible = k <= i;
    l.labels.forEach((x) => (x.visible = k === i));
    (l.ceil || []).forEach((c) => (c.visible = false)); // look down into the rooms
  });
  [...lvBox.children].forEach((b, k) => b.classList.toggle('on', k === i));
  const f = stage.model.userData.focus;
  f.center.y = F.Y0 + F.levels[i].y + 1;
  f.radius = F.planR;
  stage.focus = f;
  stage.frame();
}
function renderLevels() {
  const F = mode === 'in' && stage.model?.userData.inside;
  lvBox.hidden = !F;
  if (!F) return;
  lvBox.innerHTML = F.levels.map((l, i) => `<button type="button" data-lv="${i}">${L.level(i + 1)}<small>${l.m2.toLocaleString('en-US')} m²</small></button>`).join('');
  stage.setAutoRotate(false);
  showLevel(0);
}
lvBox.addEventListener('click', (e) => {
  const b = e.target.closest('[data-lv]');
  if (b) showLevel(+b.dataset.lv);
});
function showTime(t) {
  rollText($('#v3clock'), stage.clockLabel(t));
  $('#v3phase').textContent = L.phase[stage.phaseLabel(t)] || stage.phaseLabel(t);
  if (document.activeElement !== $('#v3tod')) $('#v3tod').value = t;
}
async function open3D(id) {
  const p = PROPERTIES.find((x) => x.id === id);
  if (!p) return;
  current = p;
  TG?.HapticFeedback?.impactOccurred('light');
  $('#v3t').textContent = p.title;
  $('#v3s').textContent = `${L.one[p.type] || p.type} · ${p.district} · ${usd(p.price)}`;
  $('#v3book').onclick = () => book(p.id);
  v3.hidden = false;
  document.body.style.overflow = 'hidden';
  TG?.BackButton?.show();
  $('#v3load').classList.remove('done');
  let E;
  try {
    E = await loadEngine();
    if (current !== p) return;
    if (!stage) {
      stage = new E.Stage($('#v3c'), { mode: 'orbit', tod: 0.3, auto: true, sunAzimuth: 2.6, maxPixelRatio: 1.25 });
      stage.onTOD = showTime;
      $('#v3c').addEventListener('webglcontextlost', (e) => (e.preventDefault(), fail()));
    }
  } catch (e) {
    console.error(e);
    return fail();
  }
  stage.resize();
  stage.setModel(model(E, p));
  stage.setAutoRotate(mode === 'out');
  renderLevels();
  stage._loop();
  showTime(stage.tod);
  stage.ready.then(() => setTimeout(() => current === p && $('#v3load').classList.add('done'), 250));
}
function fail() {
  $('#v3loadT').textContent = { en: 'Your phone could not open the 3D model. Try again or close other apps.', ru: 'Телефону не хватило ресурсов для 3D. Попробуйте ещё раз или закройте другие приложения.', uz: 'Telefon 3D modelni ocha olmadi. Qayta urinib ko‘ring yoki boshqa ilovalarni yoping.' }[lang];
  $('#v3load').querySelector('i').style.display = 'none';
}
function close3D() {
  $('#v3load').querySelector('i').style.display = '';
  $('#v3loadT').textContent = L.loading;
  v3.hidden = true;
  current = null;
  document.body.style.overflow = '';
  TG?.BackButton?.hide();
  stage?.renderer.setAnimationLoop(null);
}
$('#v3x').addEventListener('click', close3D);
TG?.BackButton?.onClick(close3D);
$('#v3tod').addEventListener('input', (e) => stage?.setTOD(+e.target.value));
modes.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-m]');
  if (!b || b.dataset.m === mode || !current) return;
  mode = b.dataset.m;
  [...modes.children].forEach((x) => x.classList.toggle('on', x === b));
  $('#v3load').classList.remove('done');
  const E = await loadEngine();
  stage.setModel(model(E, current));
  stage.reset();
  stage.setAutoRotate(mode === 'out');
  renderLevels();
  stage.ready.then(() => setTimeout(() => $('#v3load').classList.add('done'), 250));
});
addEventListener('resize', () => stage && !v3.hidden && stage.resize());

// ?capture: lets scripts/video-tours.mjs film the 3D model frame by frame
if (q.has('capture')) window.__cap = { get stage() { return stage; } };

renderTabs();
renderList();
// opened from a home card in the bot: straight into that home's 3D model
const start = q.get('home') || TG?.initDataUnsafe?.start_param;
if (start && PROPERTIES.some((p) => p.id === start)) open3D(start);
// The 3D model is what people come here for: while they look at the list, quietly fetch the engine
// and the first sky (1 MB) so the model opens in a few seconds even on a cheap phone. Skipped on
// "save data" connections; the browser keeps both, so opening 3D later costs nothing extra.
else if (!navigator.connection?.saveData) {
  const warm = () => {
    loadEngine().catch(() => {});
    for (const href of ['/ph/qwantani_late_afternoon_puresky.json', '/ph/qwantani_late_afternoon_puresky/qwantani_late_afternoon_puresky_1k.hdr']) {
      const l = document.createElement('link');
      l.rel = 'prefetch';
      l.href = href;
      document.head.append(l);
    }
  };
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(warm, { timeout: 2500 }) : setTimeout(warm, 1200));
  document.readyState === 'complete' ? idle() : addEventListener('load', idle, { once: true });
}
