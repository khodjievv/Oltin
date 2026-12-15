import './style.css';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { PROPERTIES, DISTRICTS, PRICE_RANGES, UZS_RATE, CONTACT, HERO_LISTING, SOLD, photoUrl } from './data.js';
import { PhotoScene, SCENES } from './scene.js';
import { initPages, route, rerender, splitTeaser, pageScene } from './pages.js';
import { runIntro, buildSVG, initBuild, slotPicker, sendRequest } from './extras.js';
import { t, tl, tDistrict, tArea, homes, fromPrice, applyStatic, setLang, onLangChange, getLang } from './i18n.js';
import { initAccount, onLangAccount } from './account.js';
import { initButtonFx } from './fx-buttons.js';
import { rollText } from './roll.js';
// phones and tablets get lighter scroll effects
const PHONE = matchMedia('(pointer: coarse)').matches || innerWidth < 760;

// the 3D engine (three.js + scanned assets) is only downloaded when someone opens a 3D tour
let engine;
const loadEngine = () =>
  (engine ??= Promise.all([import('./engine/stage.js'), import('./engine/signature.js'), import('./models.js'), import('./engine/decor.js'), import('./engine/interior.js'), import('./engine/walk.js'), import('./engine/dollhouse.js')]).then(([a, b, c, d, e, w, dh]) => ({
    Walk: w.Walk,
    Dollhouse: dh.Dollhouse,
    decorate: d.decorate,
    buildInside: e.buildInside,
    Stage: a.Stage,
    hasSignature: b.hasSignature,
    buildSignature: b.buildSignature,
    buildModel: c.buildModel,
  })));

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const byId = Object.fromEntries(PROPERTIES.map((p) => [p.id, p]));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const state = {
  type: 'All',
  district: 'All',
  price: 'any',
  sort: 'featured',
  savedOnly: false,
  showAll: false,
  currency: localStorage.getItem('oltin.currency') || 'USD',
  favs: new Set(JSON.parse(localStorage.getItem('oltin.favs') || '[]')),
};

// ---------- formatting ----------
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
function fmt(v, compact = false) {
  if (state.currency === 'USD') return compact ? (v >= 1e6 ? `$${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M` : `$${Math.round(v / 1e3)}K`) : usd.format(v);
  const u = v * UZS_RATE;
  if (compact) return u >= 1e9 ? `${(u / 1e9).toFixed(1)} ${t('m.bn')}` : `${Math.round(u / 1e6)} ${t('m.mln')}`;
  return u >= 1e9 ? `${(u / 1e9).toFixed(2).replace(/\.?0+$/, '')} ${t('m.bnUZS')}` : `${new Intl.NumberFormat('en-US').format(Math.round(u / 1e6))} ${t('m.mlnUZS')}`;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}
const ICON = {
  pin: '<svg viewBox="0 0 16 16"><path d="M8 15s5-4.6 5-8.5A5 5 0 0 0 3 6.5C3 10.4 8 15 8 15Z" fill="none" stroke="currentColor"/><circle cx="8" cy="6.5" r="1.7" fill="currentColor"/></svg>',
  bed: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M1.5 12.5v-8M1.5 9.5h13v3M14.5 9.5v-2a2 2 0 0 0-2-2H7v4"/><circle cx="4" cy="7.3" r="1.2"/></svg>',
  bath: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M1.5 8.5h13v1.5a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3Z M3.5 8.5V3.5a1.5 1.5 0 0 1 3 0"/></svg>',
  area: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>',
  floors: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M2 13.5h12M3 13.5v-5h10v5M5 8.5V4h6v4.5"/></svg>',
};
const tagOf = (p) => t('status.' + p.status);
const placeOf = (p) => `${tDistrict(p.district)}, ${t(p.district === 'Tashkent Region' ? 'city.Uzbekistan' : 'city.Tashkent')}`;
const TYPE_KEYS = ['Villa', 'Penthouse', 'Mansion', 'Sky Apartment'];

// ---------- controls ----------
function fill(sel, items, v) {
  sel.innerHTML = items.map(([val, l]) => `<option value="${esc(val)}">${esc(l)}</option>`).join('');
  if (v !== undefined) sel.value = v;
}
function initControls() {
  fillControls();
  $('#typeTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) (state.type = b.dataset.type), renderRows();
  });
  $('#fDistrict').addEventListener('change', (e) => ((state.district = e.target.value), renderRows()));
  $('#fPrice').addEventListener('change', (e) => ((state.price = e.target.value), renderRows()));
  $('#fSort').addEventListener('change', (e) => ((state.sort = e.target.value), renderRows()));
  $('#showMore').addEventListener('click', () => ((state.showAll = true), renderRows()));
  $$('.cur button').forEach((b) =>
    b.addEventListener('click', () => {
      state.currency = b.dataset.cur;
      localStorage.setItem('oltin.currency', state.currency);
      renderPrices();
      dispatchEvent(new Event('oltin:currency')); // owner pages show plans and balance in the same currency
    }),
  );
  $('#savedBtn').addEventListener('click', () => {
    if (document.body.classList.contains('on-page')) {
      state.savedOnly = true;
      state.showAll = true;
      renderRows();
      location.hash = '#residences';
      return;
    }
    state.savedOnly = !state.savedOnly;
    state.showAll = true;
    renderRows();
    $('#residences').scrollIntoView({ behavior: 'smooth' });
  });
  $('#burger').addEventListener('click', () => $('#hdr').classList.toggle('open'));
  // language and currency live in one small menu, so the top bar stays calm
  const prefs = $('#prefs'), pop = $('#prefsPop'), pBtn = $('#prefsBtn');
  const paintPrefs = () => ($('#prefsLbl').textContent = `${document.documentElement.lang.toUpperCase()} · ${state.currency}`);
  const openPrefs = (on) => ((pop.hidden = !on), pBtn.setAttribute('aria-expanded', String(on)));
  pBtn.addEventListener('click', () => openPrefs(pop.hidden));
  pop.addEventListener('click', (e) => e.target.closest('button') && setTimeout(() => (paintPrefs(), openPrefs(false))));
  document.addEventListener('click', (e) => !prefs.contains(e.target) && !pop.hidden && openPrefs(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && openPrefs(false));
  paintPrefs();
  $$('#nav a').forEach((a) => a.addEventListener('click', () => $('#hdr').classList.remove('open')));
}

function fillControls() {
  $('#typeTabs').innerHTML = ['All', ...TYPE_KEYS].map((v) => `<button data-type="${v}">${esc(t('tab.' + v))}</button>`).join('');
  const districts = DISTRICTS.map((d) => [d, tDistrict(d)]);
  const prices = PRICE_RANGES.map((r) => [r.id, t('price.' + r.id)]);
  fill($('#fDistrict'), [['All', t('sel.allDistricts')], ...districts], state.district);
  fill($('#fPrice'), prices, state.price);
  fill($('#fSort'), ['featured', 'price-desc', 'price-asc', 'newest'].map((k) => [k, t('sort.' + k)]), state.sort);
  const cp = $('#cProperty').value;
  fill($('#cProperty'), [['', t('form.notSure')], ...PROPERTIES.map((p) => [p.id, `${tl(p, 'title')} · ${tDistrict(p.district)}`])], cp);
  for (const [id, first] of [['#sDistrict', [['All', t('sel.anywhere')], ...districts]], ['#sType', [['All', t('sel.anyType')], ...TYPE_KEYS.map((k) => [k, t('type.' + k)])]], ['#sPrice', prices]]) {
    const el = $(id), v = el.value;
    fill(el, first, v || undefined);
  }
}

function filtered() {
  const pr = PRICE_RANGES.find((r) => r.id === state.price) || PRICE_RANGES[0];
  const list = PROPERTIES.filter(
    (p) => (state.type === 'All' || p.type === state.type) && (state.district === 'All' || p.district === state.district) && p.price >= pr.min && p.price < pr.max && (!state.savedOnly || state.favs.has(p.id)),
  );
  const sorts = {
    featured: (a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.price - a.price,
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    newest: (a, b) => b.year - a.year,
  };
  return list.sort(sorts[state.sort]);
}

// ---------- listing rows ----------
function rowHTML(p) {
  const fav = state.favs.has(p.id);
  return `
  <article class="row" data-id="${p.id}">
    <img class="ph" src="${photoUrl(p.photos[0], 2000)}" srcset="${photoUrl(p.photos[0], 1000)} 1000w, ${photoUrl(p.photos[0], 2000)} 2000w" sizes="100vw" alt="${esc(tl(p, 'title'))}" loading="lazy">
    <div class="row-in">
      <div class="row-top">
        <div>
          <div class="loc">${ICON.pin}${esc(placeOf(p))}</div>
          <h3>${esc(tl(p, 'title'))}</h3>
          <p class="desc">${esc(tl(p, 'description'))}</p>
          <div class="chips">
            <span>${ICON.bed}${p.beds}</span><span>${ICON.bath}${p.baths}</span><span>${ICON.floors}${p.levels}</span><span>${ICON.area}${p.area.toLocaleString('en-US')} m²</span>
          </div>
        </div>
        <span class="tag ${p.status === 'Exclusive' ? 'dark' : ''}">${tagOf(p)}</span>
      </div>
      <div></div>
      <div class="row-bottom">
        <div class="price">${fromPrice(fmt(p.price))}</div>
        <div class="row-actions">
          <button class="fav-btn ${fav ? 'on' : ''}" data-fav="${p.id}" aria-label="${t('row.save')}">${fav ? '♥' : '♡'}</button>
          <button class="btn btn-ghost" data-open3d="${p.id}">${t('row.3d')}</button>
          <button class="btn btn-white" data-open="${p.id}">${t('row.view')}</button>
        </div>
      </div>
    </div>
  </article>`;
}

function renderRows() {
  $$('#typeTabs button').forEach((b) => b.classList.toggle('on', b.dataset.type === state.type));
  $('#fDistrict').value = state.district;
  $('#fPrice').value = state.price;
  const list = filtered();
  const shown = state.showAll ? list : list.slice(0, 4);
  $('#results').innerHTML = `${homes(list.length)}${state.savedOnly ? ` · ${t('count.savedOnly')} — <button id="allBtn">${t('count.showAll')}</button>` : ''}`;
  $('#allBtn')?.addEventListener('click', () => ((state.savedOnly = false), renderRows()));
  $('#rows').innerHTML = shown.length ? shown.map(rowHTML).join('') : `<div class="empty">${t('rows.empty')}</div>`;
  $('#showMore').parentElement.hidden = shown.length >= list.length;
  $('#savedBtn').classList.toggle('on', state.savedOnly);
  parallax();
}
$('#rows').addEventListener('click', (e) => {
  const f = e.target.closest('[data-fav]');
  if (f) return toggleFav(f.dataset.fav);
  const d3 = e.target.closest('[data-open3d]');
  if (d3) return openModal(d3.dataset.open3d, '3d');
  const r = e.target.closest('.row');
  if (r) location.hash = `#/home/${r.dataset.id}`;
});

function toggleFav(id) {
  state.favs.has(id) ? state.favs.delete(id) : state.favs.add(id);
  localStorage.setItem('oltin.favs', JSON.stringify([...state.favs]));
  $('#savedCount').textContent = state.favs.size;
  renderRows();
  $$('#mFav, .page-info #mFav').forEach((mf) => (mf.textContent = t(state.favs.has(id) ? 'info.saved' : 'info.save')));
  $$(`.hc-actions [data-fav="${id}"]`).forEach((b) => ((b.textContent = t(state.favs.has(id) ? 'info.saved' : 'info.save')), b.classList.toggle('on', state.favs.has(id))));
  toast(t(state.favs.has(id) ? 'toast.saved' : 'toast.removed'));
}

function renderPrices() {
  $$('.cur button').forEach((b) => b.classList.toggle('on', b.dataset.cur === state.currency));
  renderRows();
  renderMapList();
  markers.forEach(({ m, p }) => m.setIcon(pin(p)));
  if (current) renderInfo(current);
  paintHeroCard();
  if (splitTeaser.ready) splitTeaser($('#splitTeaser'));
  rerender();
}

// subtle parallax on listing photos
function parallax() {
  const rows = $$('.row');
  if (PHONE) return; // phones: no photo parallax, scrolling stays smooth
  let raf = 0;
  const work = () => {
    raf = 0;
    const vh = innerHeight;
    for (const r of rows) {
      const b = r.getBoundingClientRect();
      if (b.bottom < 0 || b.top > vh) continue;
      const k = (b.top + b.height / 2 - vh / 2) / vh;
      r.querySelector('.ph').style.translate = `0 ${(-k * 5).toFixed(2)}%`;
    }
  };
  const run = () => raf || (raf = requestAnimationFrame(work));
  parallax.run = run;
  work();
}
addEventListener('scroll', () => parallax.run?.(), { passive: true });

// ---------- hero (real photo, movable view, day → night) ----------
let hero;
const tr = t;
const timebars = [];
function bindTimebar(stage, input, clockEl, phaseEl) {
  const show = (t) => {
    rollText(clockEl, stage.clockLabel(t));
    phaseEl.textContent = tr('phase.' + stage.phaseLabel(t));
    if (document.activeElement !== input) input.value = t;
  };
  stage.onTOD = show;
  timebars.push(() => show(stage.tod));
  input.addEventListener('input', () => stage.setTOD(+input.value));
  // marks under the bar follow the time
  const marks = input.parentElement.querySelectorAll('[data-tod]');
  const base = stage.onTOD;
  stage.onTOD = (v) => (base(v), marks.forEach((m) => m.classList.toggle('on', Math.round(v) === +m.dataset.tod)));
  show(stage.tod);
}
let paintHeroCard = () => {};
const heroHold = () => 0; // the hero has no fly-in video any more, so nothing pins it
function initHero() {
  const host = $('#top');
  hero = new PhotoScene(host, SCENES[HERO_LISTING], { tod: 1.4 });
  if (import.meta.env.DEV) window.__hero = hero;
  bindTimebar(hero, $('#tod'), $('#clock'), $('#phase'));
  $('#timebar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tod]');
    if (b) hero.setTOD(+b.dataset.tod);
  });
  hero.ready.then(() => host.classList.add('live')).catch(() => host.classList.add('live'));
  runIntro(hero.ready);
  const hint = $('#dragHint');
  hero.onFirstDrag = () => hint.classList.add('gone');
  setTimeout(() => hint.classList.add('gone'), 9000);

  const p = byId[HERO_LISTING];
  const card = $('#heroCard');
  paintHeroCard = () =>
    (card.innerHTML = `<span>${ICON.pin}${t('hero.cardLoc')}</span><b>${esc(tl(p, 'title'))}</b><em>${fromPrice(' ' + fmt(p.price))}</em><small>${t('hero.viewHome')}</small>`);
  paintHeroCard();
  card.addEventListener('click', () => (location.hash = `#/home/${p.id}`));
  $('#tourBtn').addEventListener('click', () => openModal(p.id, '3d'));

  // search bar
  $('#heroSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    Object.assign(state, { district: $('#sDistrict').value, type: $('#sType').value, price: $('#sPrice').value, showAll: true, savedOnly: false });
    renderRows();
    $('#residences').scrollIntoView({ behavior: 'smooth' });
  });
}

// ---------- areas ----------
function renderAreas() {
  const areas = DISTRICTS.map((d) => ({ d, list: PROPERTIES.filter((p) => p.district === d) })).sort((a, b) => b.list.length - a.list.length);
  $('#areaGrid').innerHTML = areas
    .map(
      ({ d, list }, i) => `<button class="area ${i === 0 ? 'big' : ''}" data-area="${esc(d)}">
        <img src="${photoUrl(list[0].photos[0], i === 0 ? 1200 : 700)}" alt="" loading="lazy">
        <span class="area-n">${homes(list.length)}</span>
        <div><b>${esc(tDistrict(d))}</b><small>${esc(tArea(d))}</small></div>
      </button>`,
    )
    .join('');
}
function initAreas() {
  renderAreas();
  $('#areaGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-area]');
    if (!b) return;
    Object.assign(state, { district: b.dataset.area, type: 'All', price: 'any', showAll: true, savedOnly: false });
    renderRows();
    $('#residences').scrollIntoView({ behavior: 'smooth' });
  });
}

// ---------- help / administration ----------
// Opens the Oltin bot straight in the Telegram app:
//  - inside Telegram (the site opened as the bot's Mini App): Telegram's own call, so it never leaves to a web page
//  - on a phone: the tg:// address opens the app directly; if Telegram is not installed, t.me opens after a moment
//    (it offers to install Telegram or open the web version)
//  - on a computer: t.me in a new tab, which opens Telegram Desktop or Telegram Web
function openTelegram(e) {
  const url = CONTACT.telegram;
  const name = (url.match(/t\.me\/([\w]{4,})/) || [])[1];
  if (!name) return; // no bot set: leave the link alone
  const tg = window.Telegram?.WebApp;
  if (tg?.initData) {
    e.preventDefault();
    try {
      tg.openTelegramLink(url);
      return;
    } catch {}
  }
  if (!PHONE) return; // computers: the normal link in a new tab
  e.preventDefault();
  let left = false;
  const gone = () => (left = true);
  addEventListener('pagehide', gone, { once: true });
  addEventListener('blur', gone, { once: true });
  document.addEventListener('visibilitychange', () => document.hidden && gone(), { once: true });
  location.href = `tg://resolve?domain=${name}`;
  setTimeout(() => {
    removeEventListener('blur', gone);
    if (!left && !document.hidden) location.href = url; // the app did not open: the t.me page helps from there
  }, 1500);
}
function initHelp() {
  const tel = 'tel:' + CONTACT.phone.replace(/[^+\d]/g, '');
  for (const id of ['#callBtn', '#hdCall']) $(id).href = tel;
  for (const id of ['#tgBtn', '#hdTg']) {
    $(id).href = CONTACT.telegram;
    $(id).addEventListener('click', openTelegram);
  }
  for (const id of ['#waBtn', '#hdWa']) $(id).href = CONTACT.whatsapp;
  $('#helpPhone').textContent = $('#hdPhone').textContent = CONTACT.phone;
  $('#ftrPhone').innerHTML = `<a href="${tel}">${esc(CONTACT.phone)}</a>`;

  const panel = $('#hdPanel'), btn = $('#hdBtn');
  const toggle = (open = panel.hidden) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.classList.toggle('open', open);
  };
  btn.addEventListener('click', () => toggle());
  $('#hdAi').addEventListener('click', async () => {
    toggle(false);
    (await import('./concierge.js')).openConcierge();
  });
  document.addEventListener('click', (e) => !e.target.closest('#helpdesk') && !panel.hidden && toggle(false));
  $$('[data-callback]').forEach((a) =>
    a.addEventListener('click', () => {
      toggle(false);
      setTimeout(() => $('#callbackForm [name=name]').focus({ preventScroll: true }), 700);
    }),
  );

  const f = $('#callbackForm');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const bad = { name: !d.name.trim(), phone: d.phone.replace(/\D/g, '').length < 9 };
    for (const k in bad) f.elements[k].closest('.f').classList.toggle('bad', bad[k]);
    if (bad.name || bad.phone) return toast(t('toast.cbMissing'));
    sendRequest('callback', d);
    f.reset();
    toast(t('toast.cbThanks'));
  });
  f.addEventListener('input', (e) => e.target.closest('.f')?.classList.remove('bad'));

  // the floating Help button appears once you scroll past the hero
  new IntersectionObserver(([e]) => $('#helpdesk').classList.toggle('show', !e.isIntersecting), { threshold: 0.35 }).observe($('#top'));
}

// ---------- property modal ----------
let current = null, mStage = null, tab = 'photos';
const mortgage = { down: 30, rate: 16, years: 15 };

function renderPhotos(p) {
  $('#panePhotos').innerHTML = `
    <img class="main" id="mainPh" src="${photoUrl(p.photos[0], 1800)}" alt="${esc(tl(p, 'title'))}">
    <div class="thumbs">${p.photos.map((id, i) => `<button class="${i ? '' : 'on'}" data-ph="${id}"><img src="${photoUrl(id, 240)}" alt=""></button>`).join('')}</div>`;
}
$('#panePhotos').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ph]');
  if (!b) return;
  $$('#panePhotos .thumbs button').forEach((x) => x.classList.toggle('on', x === b));
  $('#mainPh').src = photoUrl(b.dataset.ph, 1800);
});

function renderInfo(p, root = document.querySelector('#modalInfo'), opt = {}) {
  const $ = (s) => root.querySelector(s);
  const fav = state.favs.has(p.id);
  root.innerHTML = `
    ${opt.page ? '' : `<div class="loc">${ICON.pin}${esc(placeOf(p))}</div>
    <h2 id="mTitle">${esc(tl(p, 'title'))}</h2>`}
    <div class="price">${fromPrice(fmt(p.price))}</div>
    <div class="per">${fmt(Math.round(p.price / p.area))} ${t('info.perM2')} · ${tagOf(p)}</div>
    <div class="spec">
      <div><b>${t('type.' + p.type)}</b><span>${t('spec.type')}</span></div>
      <div><b>${p.area.toLocaleString('en-US')} m²</b><span>${t('spec.area')}</span></div>
      <div><b>${p.plot ? p.plot.toLocaleString('en-US') + ' m²' : p.year}</b><span>${t(p.plot ? 'spec.plot' : 'spec.year')}</span></div>
      <div><b>${p.beds}</b><span>${t('spec.beds')}</span></div>
      <div><b>${p.baths}</b><span>${t('spec.baths')}</span></div>
      <div><b>${p.levels}</b><span>${t('spec.levels')}</span></div>
    </div>
    <p>${esc(tl(p, 'description'))}</p>
    <h4>${t('info.features')}</h4>
    <ul class="feat">${tl(p, 'features').map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    <h4>${t('info.mortgage')}</h4>
    <div class="calc">
      <label class="r1">${t('info.down')} <output id="downOut">${mortgage.down}%</output><input type="range" id="mDown" min="20" max="80" step="5" value="${mortgage.down}"></label>
      <div class="calc-row">
        <label>${t('info.rate')}<input type="number" id="mRate" min="1" max="40" step="0.5" value="${mortgage.rate}"></label>
        <label>${t('info.term')}<select id="mYears">${[5, 10, 15, 20].map((y) => `<option ${y === mortgage.years ? 'selected' : ''} value="${y}">${t('info.years', { n: y })}</option>`).join('')}</select></label>
      </div>
      <div class="calc-out"><span>${t('info.monthly')}</span><strong id="mMonthly"></strong></div>
      <p class="fine">${t('info.fine')}</p>
    </div>
    <div class="info-actions">
      <button class="btn btn-dark" id="bookBtn">${t('info.book')}</button>
      <button class="btn btn-line" id="mFav">${t(fav ? 'info.saved' : 'info.save')}</button>
      <button class="btn btn-line" id="shareBtn">${t('info.copy')}</button>
    </div>`;
  const calc = () => {
    mortgage.down = +$('#mDown').value;
    mortgage.rate = +$('#mRate').value || 0;
    mortgage.years = +$('#mYears').value;
    $('#downOut').textContent = `${mortgage.down}%`;
    const P = p.price * (1 - mortgage.down / 100), i = mortgage.rate / 1200, n = mortgage.years * 12;
    $('#mMonthly').textContent = fmt(Math.round(i ? (P * i) / (1 - Math.pow(1 + i, -n)) : P / n));
  };
  ['#mDown', '#mRate', '#mYears'].forEach((s) => $(s).addEventListener('input', calc));
  calc();
  $('#bookBtn').addEventListener('click', () => {
    if (opt.page) return document.getElementById('book').scrollIntoView({ behavior: 'smooth' });
    closeModal();
    location.hash = `#/home/${p.id}`;
  });
  $('#mFav').addEventListener('click', () => toggleFav(p.id));
  $('#shareBtn').addEventListener('click', async () => {
    const url = `${location.origin}/h/${p.id}.html`;
    try {
      await navigator.clipboard.writeText(url);
      toast(t('toast.linkCopied'));
    } catch {
      toast(url);
    }
  });
}

function model3D(E, p, mode) {
  // "inside": the home's rooms at their real sizes, as a cut-away doll's house
  if (mode === 'inside') return E.decorate(E.buildInside(p), p.model.kind, p.id);
  // every home has its own model: villas are composed to match their photograph,
  // plus lawn, flowers, cars, garage, fountain, garden lamps and clouds around it
  return E.decorate(E.hasSignature(p.id) ? E.buildSignature(p.id) : E.buildModel(p), p.model.kind, p.id, { street: true });
}
function setTab(t) {
  tab = t;
  const live = t !== 'photos';
  $$('.media-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('#panePhotos').hidden = live;
  $('#pane3d').hidden = !live;
  $('#pane3d').classList.toggle('is-inside', t === 'inside');
  if (live) {
    renderMap();
    if (!mStage) {
      $('#mLoading').classList.remove('done');
      loadEngine().then((E) => {
        if (mStage) return;
        mStage = new E.Stage($('#modalCanvas'), { mode: 'orbit', tod: 0.3, auto: false, sunAzimuth: 2.6, maxPixelRatio: PHONE ? 1.25 : 1.5 });
        mStage.E = E;
        if (import.meta.env.DEV || /[?&]debug3d\b/.test(location.search)) window.__mStage = mStage;
        bindTimebar(mStage, $('#mTod'), $('#mClock'), $('#mPhase'));
        bindViewerCtrl();
        if (tab !== 'photos' && current) setTab(tab);
      });
      return;
    }
    if (!current) return; // the modal was closed while the 3D engine was loading
    mStage.resize();
    const key = current.id + '|' + t;
    if (mStage.modelFor !== key) {
      $('#mLoading').classList.remove('done');
      mStage.modelFor = key;
      mStage.walk?.dispose();
      mStage.walk = null;
      mStage.dh?.hide();
      mStage.setModel(model3D(mStage.E, current, t));
      mStage.ready.then(() => setTimeout(() => $('#mLoading').classList.add('done'), 300));
    }
    renderLevels();
    mStage._loop();
  } else mStage?.renderer.setAnimationLoop(null);
}

// ---------- inside view: walk through the home in first person, or see each level as a plan ----------
let inMode = 'walk';
function renderLevels() {
  const el = $('#vLevels');
  const F = mStage?.model?.userData.inside;
  if (tab !== 'inside' || !F) {
    mStage?.dh?.hide();
    mStage?.walk?.stop();
    $('#pane3d').classList.remove('is-walk');
    return void (el.hidden = true);
  }
  el.hidden = false;
  const total = F.levels.reduce((a, l) => a + l.m2, 0);
  const btns = F.levels.map((l, i) => `<button type="button" data-lv="${i}">${t('fp.level', { n: i + 1 })}<small>${l.m2.toLocaleString('en-US')} m²</small></button>`).join('');
  const modes = `<div class="lv-mode" role="group"><button type="button" data-mode="walk">${t('in.walk')}</button><button type="button" data-mode="plan">${t('in.plan')}</button></div>`;
  el.innerHTML = `${modes}<div class="lv-btns">${btns}</div><p class="lv-total">${t('in.total', { m: total.toLocaleString('en-US') })}<span>${t(inMode === 'walk' ? 'in.walkHint' : 'in.hint')}</span></p>`;
  if (!mStage.walk || mStage.walk.model !== mStage.model)
    mStage.walk = new mStage.E.Walk(mStage, { id: current.id, hint: t('in.walkHint'), garden: t(F.tower ? 'room.terrace' : 'in.garden'), onLevel: markLevel, playLabel: t('in.play') });
  setInMode(inMode);
}
function markLevel(i) {
  $$('#vLevels [data-lv]').forEach((b) => b.classList.toggle('on', +b.dataset.lv === i));
}
function setInMode(m) {
  inMode = m;
  $$('#vLevels [data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  const hint = $('#vLevels .lv-total span');
  if (hint) hint.textContent = t(m === 'walk' ? 'in.walkHint' : 'in.hint');
  $('#pane3d').classList.toggle('is-walk', m === 'walk');
  if (m === 'walk') {
    mStage.dh?.hide();
    mStage.walk.start();
    markLevel(0);
    if (autoTour) {
      autoTour = false;
      mStage.walk.autoplay(true);
    }
  } else {
    mStage.walk.stop();
    showLevel(0);
  }
}
function showLevel(i) {
  if (inMode === 'walk') return mStage.walk.goLevel(i);
  const F = mStage.model.userData.inside;
  F.levels.forEach((l, k) => {
    l.group.visible = k <= i;
    l.labels.forEach((s) => (s.visible = k === i));
  });
  markLevel(i);
  const f = mStage.model.userData.focus;
  f.center.y = F.Y0 + F.levels[i].y + 1;
  f.radius = F.planR;
  mStage.focus = f;
  if (!mStage.dh?.on) mStage.frame();
  // the dollhouse: walls cut low, a card on every room with its lights, and "Walk in"
  mStage.dh ??= new mStage.E.Dollhouse(mStage, $('#pane3d'), {
    t,
    onWalk: (room) => {
      setInMode('walk');
      const k = mStage.walk.stops.findIndex((s) => s.room === room);
      if (k >= 0) mStage.walk.jump(k);
    },
  });
  F.levels[i].labels.forEach((s) => (s.visible = false));
  mStage.dh.show(i);
}
$('#vLevels').addEventListener('click', (e) => {
  const m = e.target.closest('[data-mode]');
  if (m) return setInMode(m.dataset.mode);
  const b = e.target.closest('[data-lv]');
  if (b) showLevel(+b.dataset.lv);
});

// ---------- mini map of every home, with previous / next ----------
const KIND_COL = { villa: '#2f5a45', mansion: '#8a6a4a', tower: '#1d211e' };
function renderMap() {
  const el = $('#vMap');
  if (!current) return;
  const W = 236, H = 134;
  const city = PROPERTIES.filter((p) => p.coords[1] < 69.6), hills = PROPERTIES.filter((p) => p.coords[1] >= 69.6);
  const pos = {};
  const proj = (list, x0, y0, w, h) => {
    const la = list.map((p) => p.coords[0]), lo = list.map((p) => p.coords[1]);
    const [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
    for (const p of list) pos[p.id] = [x0 + ((p.coords[1] - o0) / (o1 - o0 || 1)) * w, y0 + (1 - (p.coords[0] - a0) / (a1 - a0 || 1)) * h];
  };
  proj(city, 22, 22, 120, 80);
  proj(hills, 178, 30, 36, 64);
  const dots = PROPERTIES.map((p) => {
    const [x, y] = pos[p.id], on = p.id === current.id, name = esc(tl(p, 'title'));
    const ring = on ? `<circle cx="${x}" cy="${y}" r="10" class="vm-ring"/>` : '';
    return `<g class="vm-dot${on ? ' on' : ''}" data-go="${p.id}" tabindex="0" role="button" aria-label="${name}"><title>${name}</title>${ring}<circle cx="${x}" cy="${y}" r="${on ? 6 : 4.5}" fill="${KIND_COL[p.model.kind]}"/></g>`;
  }).join('');
  const i = PROPERTIES.indexOf(current), n = PROPERTIES.length;
  const prev = PROPERTIES[(i - 1 + n) % n], next = PROPERTIES[(i + 1) % n];
  el.innerHTML = `<p class="vm-title">${t('map.title')} <span>${i + 1} / ${n}</span></p>
    <svg viewBox="0 0 ${W} ${H}" class="vm-svg">
      <rect x="6" y="8" width="150" height="108" rx="10" class="vm-city"/>
      <path d="M156 66 C170 62, 168 56, 180 54" class="vm-road"/>
      <path d="M164 116 l14 -34 l9 14 l10 -26 l16 46 z" class="vm-hill"/>
      <text x="81" y="129" class="vm-lab">${t('map.city')}</text><text x="190" y="129" class="vm-lab vm-lab-r">${t('map.mount')}</text>
      ${dots}
    </svg>
    <div class="vm-nav">
      <button type="button" data-go="${prev.id}" aria-label="${t('map.prev')}: ${esc(tl(prev, 'title'))}">‹ <span>${t('map.prev')}</span></button>
      <b>${esc(tl(current, 'title'))}</b>
      <button type="button" data-go="${next.id}" aria-label="${t('map.next')}: ${esc(tl(next, 'title'))}"><span>${t('map.next')}</span> ›</button>
    </div>`;
}
function switchHome(id) {
  const p = byId[id];
  if (!p || p === current) return;
  current = p;
  renderPhotos(p);
  renderInfo(p);
  $('#modalInfo').scrollTop = 0;
  setTab(tab);
}
$('#vMap').addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) switchHome(g.dataset.go);
});
$('#vMap').addEventListener('keydown', (e) => {
  const g = e.target.closest('g[data-go]');
  if (g && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), switchHome(g.dataset.go));
});
$('.media-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) setTab(b.dataset.tab);
});
function bindViewerCtrl() {
  $('.v-ctrl').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'rotate') {
      b.classList.toggle('on');
      mStage.setAutoRotate(b.classList.contains('on'));
    } else if (b.dataset.act === 'reset') mStage.reset();
    else document.fullscreenElement ? document.exitFullscreen() : $('#pane3d').requestFullscreen?.();
  });
}

let autoTour = false;
function openModal(id, startTab = 'photos', opts = {}) {
  const p = byId[id];
  if (!p) return;
  autoTour = !!opts.autoTour;
  if (autoTour) inMode = 'walk';
  current = p;
  const m = $('#modal');
  m.hidden = false;
  document.body.classList.add('lock');
  requestAnimationFrame(() => m.classList.add('open'));
  renderPhotos(p);
  renderInfo(p);
  $('#modalInfo').scrollTop = 0;
  setTab(startTab);
  hero?.pause();
  pageSceneOf()?.pause();
}
const pageSceneOf = () => (document.body.classList.contains('on-page') ? pageScene() : null);
function closeModal() {
  const m = $('#modal');
  m.classList.remove('open');
  document.body.classList.remove('lock');
  current = null;
  mStage?.renderer.setAnimationLoop(null);
  if (!document.body.classList.contains('on-page')) hero?.resume();
  pageSceneOf()?.resume();
  setTimeout(() => (m.hidden = true), 350);
}
$('#modal').addEventListener('click', (e) => e.target.closest('[data-close]') && closeModal());
addEventListener('keydown', (e) => e.key === 'Escape' && current && closeModal());

// ---------- map ----------
let map;
const markers = [], soldMarkers = [];
const pin = (p) => L.divIcon({ className: 'pin', html: `<span>${fmt(p.price, true)}</span>`, iconSize: null, iconAnchor: [0, 0] });
function renderMapList() {
  $('#mapList').innerHTML = PROPERTIES.map(
    (p) => `<li data-id="${p.id}"><img src="${photoUrl(p.photos[0], 160)}" alt="" loading="lazy"><div><b>${esc(tl(p, 'title'))}</b><small>${esc(tDistrict(p.district))} · ${t('type.' + p.type)}</small></div><em>${fmt(p.price, true)}</em></li>`,
  ).join('');
}
function initMap() {
  map = L.map('leaflet', { scrollWheelZoom: false }).setView([41.32, 69.28], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
    className: 'osm-tiles',
  }).addTo(map);
  for (const p of PROPERTIES) {
    const m = L.marker(p.coords, { icon: pin(p), riseOnHover: true }).addTo(map);
    m.bindTooltip(() => tl(p, 'title'), { direction: 'top', offset: [0, -30] });
    m.on('click', () => (location.hash = `#/home/${p.id}`));
    markers.push({ m, p });
  }
  for (const s of SOLD) {
    const m = L.marker(s.coords, { icon: L.divIcon({ className: 'pin sold', html: `<span>${t('map.sold')}</span>`, iconSize: null, iconAnchor: [0, 0] }) }).addTo(map);
    m.bindTooltip(() => `${s.title} · ${t('map.soldIn', { m: s.when })} · ${fmt(s.price, true)}`, { direction: 'top', offset: [0, -30] });
    soldMarkers.push(m);
  }
  map.fitBounds(PROPERTIES.filter((p) => p.district !== 'Tashkent Region').map((p) => p.coords), { padding: [50, 50] });
  renderMapList();
  $('#mapList').addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    const p = byId[li.dataset.id];
    $$('#mapList li').forEach((x) => x.classList.toggle('on', x === li));
    map.flyTo(p.coords, p.district === 'Tashkent Region' ? 11 : 15, { duration: 1.2 });
  });
  $('#mapList').addEventListener('dblclick', (e) => e.target.closest('li') && (location.hash = `#/home/${e.target.closest('li').dataset.id}`));
}

// ---------- contact ----------
let contactSlots;
function initContact() {
  const f = $('#contactForm');
  contactSlots = slotPicker($('#contactSlots'));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const bad = {
      name: !d.name.trim(),
      phone: d.phone.replace(/\D/g, '').length < 9,
      email: !!d.email && !/^\S+@\S+\.\S+$/.test(d.email),
    };
    for (const k in bad) f.elements[k].closest('.f').classList.toggle('bad', bad[k]);
    if (Object.values(bad).some(Boolean)) return toast(t('toast.checkFields'));
    sendRequest('viewing', d);
    f.reset();
    contactSlots.repaint();
    toast(d.time ? t('toast.booked', { d: d.date, t: d.time }) : t('toast.thanks'));
  });
  f.addEventListener('input', (e) => e.target.closest('.f')?.classList.remove('bad'));
}

// ---------- header & reveal ----------
function initChrome() {
  const hdr = $('#hdr');
  // the header only changes when it crosses the line, and is checked once per frame (not on every scroll event)
  let solid = null, hRaf = 0;
  const onScroll = () => {
    hRaf = 0;
    const s = scrollY > heroHold() + innerHeight - 80;
    if (s !== solid) hdr.classList.toggle('solid', (solid = s));
  };
  addEventListener('scroll', () => hRaf || (hRaf = requestAnimationFrame(onScroll)), { passive: true });
  onScroll();
  // aave-style stack: the intro stays put and recedes while the next panel slides up over it
  const top = $('#top');
  top.insertAdjacentHTML('beforeend', '<i class="hero-veil"></i>');
  $$('#pageHome > .choose, #pageHome > .areas, #pageHome > .cars-teaser, #pageHome > .help, #pageHome > .section').forEach((el) => el.classList.add('lift'));
  let raf = 0, lastE = -1;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade = [...top.querySelectorAll(':scope > .hero-copy, :scope > .hero-foot, :scope > .hero-card, :scope > .drag-hint')];
  const veil = top.querySelector('.hero-veil');
  const recede = () => {
    raf = 0;
    const k = Math.min(1, Math.max(0, (scrollY - heroHold()) / innerHeight));
    const e = +(1 - (1 - k) ** 2).toFixed(3);
    // only transform / opacity are written, straight onto the few moving parts and only when they change:
    // a CSS variable on the hero made the browser restyle everything inside it on every frame
    if (e !== lastE) {
      lastE = e;
      top.style.transform = still || !e ? '' : `scale(${1 - e * 0.07})`;
      const o = String(Math.max(0, 1 - e * 1.4));
      fade.forEach((el) => (el.style.opacity = e ? o : ''));
      veil.style.opacity = String(e * 0.6);
    }
    // the moving night sky pauses once you scroll on (it is fading under the next panel anyway), so the page moves smoothly
    hero && (hero.covered = k > (PHONE ? 0.03 : 0.2));
  };
  addEventListener('scroll', () => raf || (raf = requestAnimationFrame(recede)), { passive: true });
  recede();
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))), { threshold: 0.12 });
  $$('.choose-head, .sec-head, .steps li, .contact-grid > *, .area, .help-in > *, .faq details, .band > div, .ct-in').forEach((el) => (el.classList.add('reveal'), io.observe(el)));
}

function initLang() {
  applyStatic();
  $('#langSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (b) setLang(b.dataset.lang);
  });
  onLangChange(() => {
    fillControls();
    $$('.rate').forEach((el) => (el.textContent = UZS_RATE.toLocaleString('en-US')));
    renderPrices();
    renderAreas();
    timebars.forEach((f) => f());
    if (current) renderPhotos(current);
    contactSlots?.repaint();
    onLangAccount();
    soldMarkers.forEach((m) => m.setIcon(L.divIcon({ className: 'pin sold', html: `<span>${t('map.sold')}</span>`, iconSize: null, iconAnchor: [0, 0] })));
  });
}

function init() {
  initLang();
  initControls();
  $('#savedCount').textContent = state.favs.size;
  $('#statCount').textContent = PROPERTIES.length;
  $('#statDistricts').textContent = DISTRICTS.length;
  $$('.rate').forEach((el) => (el.textContent = UZS_RATE.toLocaleString('en-US')));
  initMap();
  renderPrices();
  initContact();
  initChrome();
  initHero();
  initAreas();
  initHelp();
  splitTeaser($('#splitTeaser'));
  splitTeaser.ready = true;
  $('#buildArt').innerHTML = buildSVG();
  initBuild($('#build'));
  // the 3D version replaces the drawing once the section is near (the drawing stays if WebGL is missing)
  // it is prepared well ahead and only when the phone is idle, so the page never stops mid-scroll
  let lastScroll = 0;
  addEventListener('scroll', () => (lastScroll = performance.now()), { passive: true });
  const idle = (f) => {
    // wait until the finger has rested for a moment, then use the browser's free time
    const go = () => (performance.now() - lastScroll < 180 ? setTimeout(go, 120) : window.requestIdleCallback ? requestIdleCallback(f, { timeout: 800 }) : setTimeout(f, 50));
    go();
  };
  const bObs = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    bObs.disconnect();
    idle(() => import('./build3d.js').then((m) => idle(() => m.initBuild3D($('#build'), $('#buildArt')))).catch((err) => console.warn('3D build view unavailable', err)));
  }, { rootMargin: '300% 0px' });
  bObs.observe($('#build'));
  initButtonFx();
  initTheme();
  initAccount({ toast }).catch((e) => console.warn('accounts unavailable', e));
  route();
  // installable app (works offline once visited)
  if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));
}
initPages({
  get hero() {
    return hero;
  },
  state, fmt, toast, rowHTML, renderInfo, openModal, closeModal: () => current && closeModal(), toggleFav, bindTimebar, parallax,
});
init();

// ---------- night mode: the moon / sun button in the header, remembered in this browser ----------
function initTheme() {
  const btn = document.getElementById('themeBtn');
  if (!btn) return;
  const root = document.documentElement;
  const paint = () => btn.setAttribute('aria-pressed', String(root.dataset.theme === 'night'));
  paint();
  btn.addEventListener('click', () => {
    const night = root.dataset.theme !== 'night';
    root.classList.add('theme-fade');
    if (night) root.dataset.theme = 'night';
    else delete root.dataset.theme;
    try { localStorage.setItem('oltin.theme', night ? 'night' : 'day'); } catch {}
    paint();
    setTimeout(() => root.classList.remove('theme-fade'), 500);
  });
}
