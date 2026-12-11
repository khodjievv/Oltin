// Extra pages, shown instead of the home page when the address is #/…
//   #/choose        penthouse or villa (split screen)
//   #/penthouses    #/villas   a live scene + the homes of that kind
//   #/home/<id>     one home: the same live, movable day-to-night view as the intro, then details
//   #/lifestyle     cars, chauffeur and services
//   #/compare       saved homes side by side
//   #/design        the AI home designer: describe a dream home, see it drawn, then the closest real homes
import { PROPERTIES, photoUrl, CONTACT, FLY_VIDEOS, VIDEO_TOURS } from './data.js';
import { PhotoScene, SCENES, sceneFor, PHASES } from './scene.js';
import { t, tl, tDistrict, homes, fromPrice, applyStatic, getLang } from './i18n.js';
import { floorPlanHTML, bindFloorPlan, slotPicker, sendRequest, shareImage } from './extras.js';
import { openBrochure } from './brochure.js';
import { ACCOUNT_PAGES } from './account.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byId = Object.fromEntries(PROPERTIES.map((p) => [p.id, p]));
const KIND = { penthouses: ['Penthouse', 'Sky Apartment'], villas: ['Villa', 'Mansion'] };
const PIN = '<svg viewBox="0 0 16 16"><path d="M8 15s5-4.6 5-8.5A5 5 0 0 0 3 6.5C3 10.4 8 15 8 15Z" fill="none" stroke="currentColor"/><circle cx="8" cy="6.5" r="1.7" fill="currentColor"/></svg>';

// car photography: Unsplash licence
export const CARS = [
  { id: '1624804269473-828dcc30a210', k: 1 },
  { id: '1772990915311-0710c4e7e74a', k: 2 },
  { id: '1712385592326-383dcf3fbe35', k: 3 },
];
const CAR_HERO = '1677552072881-e343a1a5cde3';
const PENTHOUSE_SPLIT = '1776361964513-86fba5039617';

let ctx, scene = null, homeY = 0, onPage = false;
export const pageScene = () => scene;

export function initPages(c) {
  ctx = c;
  addEventListener('hashchange', route);
  const view = $('#pageView');
  view.addEventListener('click', (e) => {
    const f = e.target.closest('[data-fav]');
    if (f) return ctx.toggleFav(f.dataset.fav), rerenderSoft();
    const d3 = e.target.closest('[data-open3d]');
    if (d3) return ctx.openModal(d3.dataset.open3d, '3d');
    const ins = e.target.closest('[data-inside]');
    if (ins) return ctx.openModal(ins.dataset.inside, 'inside', { autoTour: true });
    const rm = e.target.closest('[data-unsave]');
    if (rm) return ctx.toggleFav(rm.dataset.unsave), render();
    const row = e.target.closest('.row[data-id]');
    if (row && !e.target.closest('a')) location.hash = `#/home/${row.dataset.id}`;
  });
}

export function route() {
  const legacy = location.hash.match(/^#home\/(.+)$/);
  if (legacy) return history.replaceState(null, '', `#/home/${legacy[1]}`), route();
  const m = location.hash.match(/^#\/([\w-]+)(?:\/([\w-]+))?/);
  if (!m || !PAGES[m[1]] || (m[1] === 'home' && !byId[m[2]])) return showHome();
  showPage();
}
export const rerender = () => onPage && render();
const rerenderSoft = () => {
  const m = location.hash.match(/^#\/(\w+)/);
  if (m && m[1] === 'compare') render();
};

function showHome() {
  const anchor = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
  if (onPage) {
    onPage = false;
    destroyScene();
    $('#pageView').hidden = true;
    $('#pageView').innerHTML = '';
    $('#pageHome').hidden = false;
    document.body.classList.remove('on-page', 'plain');
    ctx.hero?.resume();
    ctx.hero?.resize();
    ctx.onHomeShown?.();
    requestAnimationFrame(() => (anchor ? anchor.scrollIntoView() : scrollTo(0, homeY)));
  }
}
function showPage() {
  if (!onPage) {
    homeY = scrollY;
    onPage = true;
    ctx.hero?.pause();
    $('#pageHome').hidden = true;
    $('#pageView').hidden = false;
    document.body.classList.add('on-page');
  }
  ctx.closeModal?.();
  render();
  scrollTo(0, 0);
}
function destroyScene() {
  scene?.destroy();
  scene = null;
}

function render() {
  const [, page, arg] = location.hash.match(/^#\/([\w-]+)(?:\/([\w-]+))?/);
  destroyScene();
  const view = $('#pageView');
  view.innerHTML = PAGES[page].html(arg);
  document.body.classList.toggle('plain', !!PAGES[page].plain);
  view.firstElementChild?.classList.add('page-in');
  applyStatic(view);
  PAGES[page].bind?.(view, arg);
}

// ---------- shared pieces ----------
function timebarHTML(id) {
  return `<div class="timebar no-drag" id="${id}">
    <div class="time-now"><b class="tb-clock"></b><span class="tb-phase"></span></div>
    <input type="range" min="0" max="4" step="0.001" value="1.4" aria-label="${t('time.aria')}" />
    <div class="time-marks five">${PHASES.map((p) => `<button type="button" data-tod="${PHASES.indexOf(p)}">${t('phase.' + p)}</button>`).join('')}</div>
  </div>`;
}
function sceneHero(cfg, inner, foot = '') {
  const src = cfg.src.startsWith('/') ? cfg.src : photoUrl(cfg.src, 60);
  return `<section class="hero scene-hero" id="sceneHost">
    <div class="hero-ph" style="background-image:url('${src}')"></div>
    <div class="hero-scrim"></div>
    ${inner}
    <div class="hero-foot">${foot}${timebarHTML('pageTime')}</div>
    <div class="drag-hint" id="pageHint"><span class="hand"></span>${t('hero.drag')}</div>
  </section>`;
}
// a home's own fly-in video over its page hero: scrolling down the page moves the camera in
function pageVideo(host, dir) {
  const v = document.createElement('video');
  v.className = 'hero-vid';
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.poster = `/fly/${dir}/intro-first.jpg`;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;
  v.src = `/fly/${dir}/intro-${phone ? 'sd' : 'hd'}.mp4`;
  host.querySelector('.hero-scrim').before(v);
  host.classList.add('has-vid');
  let cur = 0;
  const tick = () => {
    if (!host.isConnected) return; // the page was left
    requestAnimationFrame(tick);
    const span = host.offsetHeight * 0.85;
    if (scrollY > span * 1.5) return;
    const p = Math.min(1, Math.max(0, scrollY / span));
    cur += (p - cur) * 0.12;
    if (Math.abs(p - cur) < 0.0005) cur = p;
    if (v.duration && !v.seeking) {
      const t = cur * (v.duration - 0.05);
      if (Math.abs(v.currentTime - t) > 1 / 60) v.currentTime = t;
    }
  };
  tick();
}
function startScene(view, cfg) {
  const host = $('#sceneHost', view);
  scene = new PhotoScene(host, cfg, { tod: 1.4 });
  const tb = $('#pageTime', view);
  ctx.bindTimebar(scene, $('input', tb), $('.tb-clock', tb), $('.tb-phase', tb));
  tb.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tod]');
    if (b) scene.setTOD(+b.dataset.tod);
  });
  scene.ready.then(() => host.classList.add('live')).catch(() => host.classList.add('live'));
  const hint = $('#pageHint', view);
  scene.onFirstDrag = () => hint.classList.add('gone');
  setTimeout(() => hint.classList.add('gone'), 8000);
}
const minPrice = (list) => Math.min(...list.map((p) => p.price));
const ofKind = (k) => PROPERTIES.filter((p) => KIND[k].includes(p.type)).sort((a, b) => b.price - a.price);

function splitHTML(teaser = false) {
  const range = (l, k) => {
    const lo = Math.min(...l.map((x) => x[k])), hi = Math.max(...l.map((x) => x[k]));
    return lo === hi ? String(lo) : lo + '–' + hi;
  };
  const card = (k, n, img, title, lead, see) => {
    const list = ofKind(k);
    return `<a class="pick-card" href="#/${k}">
      <div class="pick-media"><img src="${img}" alt="" loading="${teaser ? 'lazy' : 'eager'}"></div>
      <div class="pick-body">
        <div class="pick-top"><span class="pick-no">${n}</span><span>${homes(list.length)}</span></div>
        <h3>${t(title)}</h3>
        <p>${t(lead)}</p>
        <ul class="pick-facts">
          <li><b>${ctx.fmt(minPrice(list), true)}</b><span>${t('pick.from')}</span></li>
          <li><b>${range(list, 'area')} m²</b><span>${t('pick.size')}</span></li>
          <li><b>${range(list, 'beds')}</b><span>${t('pick.beds')}</span></li>
        </ul>
        <span class="pick-go">${t(see)}<i><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 18 18 6M9 6h9v9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></i></span>
      </div>
    </a>`;
  };
  return `<div class="pick ${teaser ? 'teaser' : ''}">
    <div class="pick-head">
      <span class="pick-eyebrow"><i></i>${t('pick.eyebrow')}</span>
      <h2>${t('split.title')}</h2>
      <p>${t('pick.p')}</p>
    </div>
    <div class="pick-grid">
      ${card('penthouses', '01', photoUrl(PENTHOUSE_SPLIT, 1400), 'pick.pentT', 'split.pP', 'split.seeP')}
      ${card('villas', '02', '/img/water-pavilion.jpg', 'pick.villaT', 'split.pV', 'split.seeV')}
    </div>
  </div>`;
}
export const splitTeaser = (el) => (el.innerHTML = splitHTML(true));

function ppmHTML(p) {
  const per = (x) => x.price / x.area;
  const avg = (l) => l.reduce((a, x) => a + per(x), 0) / l.length;
  const same = PROPERTIES.filter((x) => x.district === p.district);
  const city = avg(PROPERTIES), dist = same.length > 1 ? avg(same) : null;
  const ref = dist ?? city, refName = dist ? tDistrict(p.district) : t('city.Tashkent');
  const diff = Math.round(((per(p) - ref) / ref) * 100);
  const bars = [[t('ppm.this'), per(p), 'me'], ...(dist ? [[t('ppm.avg', { d: tDistrict(p.district) }), dist, '']] : []), [t('ppm.city'), city, '']];
  const max = Math.max(...bars.map((b) => b[1]));
  const verdict = Math.abs(diff) < 4 ? t('ppm.same', { d: refName }) : t(diff > 0 ? 'ppm.above' : 'ppm.below', { n: `<span data-count="${Math.abs(diff)}">${Math.abs(diff)}</span>`, d: refName });
  return `<div class="ppm"><p class="ppm-v">${verdict}</p>${bars.map(([l, v, c]) => `<div class="ppm-row ${c}"><span>${esc(l)}</span><i style="--w:${(v / max) * 100}%"></i><b data-count="${Math.round(v)}" data-money>${ctx.fmt(Math.round(v))}</b></div>`).join('')}</div>`;
}
/** the price block counts up from $0 and its bars grow, the first time it scrolls into view */
function animatePPM(root) {
  const box = root.querySelector('.ppm');
  if (!box) return;
  const els = [...box.querySelectorAll('[data-count]')];
  const show = (e) => els.forEach((el) => (el.textContent = el.hasAttribute('data-money') ? ctx.fmt(Math.round(+el.dataset.count * e)) : String(Math.round(+el.dataset.count * e))));
  box.classList.add('anim');
  show(0);
  const io = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    io.disconnect();
    box.classList.add('go');
    const t0 = performance.now(), D = 1600;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / D);
      show(1 - (1 - k) ** 3);
      if (k < 1 && box.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { threshold: 0.35 });
  io.observe(box);
}

// ---------- pages ----------
const PAGES = {
  choose: {
    plain: true,
    html: () => `<section class="choose-page">${splitHTML()}</section>`,
  },

  penthouses: { html: () => kindHTML('penthouses'), bind: (v) => kindBind(v, 'penthouses') },
  villas: { html: () => kindHTML('villas'), bind: (v) => kindBind(v, 'villas') },

  home: {
    html: (id) => {
      const p = byId[id];
      const fav = ctx.state.favs.has(p.id);
      const similar = PROPERTIES.filter((x) => x.id !== p.id && (KIND.villas.includes(x.type) === KIND.villas.includes(p.type))).slice(0, 3);
      return `${sceneHero(
        sceneFor(p),
        `<div class="hero-copy">
          <a class="back no-drag" href="#residences">← ${t('home.back')}</a>
          <span class="pill"><i></i>${t('status.' + p.status)} · ${t('type.' + p.type)}</span>
          <h1 class="home-h1">${esc(tl(p, 'title'))}</h1>
          <p class="home-loc">${PIN}${esc(tDistrict(p.district))}</p>
          <div class="hero-cta">
            <a class="btn btn-green no-drag" href="#book" data-jump="book">${t('cta.book')} <span class="arr">→</span></a>
            <button class="btn btn-glass no-drag" type="button" data-open3d="${p.id}"><span class="play"></span>${t('row.3d')}</button>
            <button class="btn btn-glass no-drag" type="button" data-inside="${p.id}"><span class="play"></span>${t('in.tourBtn')}</button>
            <button class="btn btn-glass no-drag" type="button" data-brochure>${t('bro.btn')} <span class="arr">↓</span></button>
          </div>
        </div>
        <div class="hero-card no-drag home-card">
          <span>${t('home.tip')}</span>
          <em>${fromPrice(ctx.fmt(p.price))}</em>
          <div class="hc-actions"><button type="button" data-fav="${p.id}" class="${fav ? 'on' : ''}">${t(fav ? 'info.saved' : 'info.save')}</button><button type="button" data-share>${t('home.share')}</button></div>
        </div>`,
        `<div class="home-facts no-drag"><span><b>${p.beds}</b>${t('spec.beds')}</span><span><b>${p.baths}</b>${t('spec.baths')}</span><span><b>${p.area.toLocaleString('en-US')} m²</b>${t('spec.area')}</span><span><b>${p.levels}</b>${t('spec.levels')}</span></div>`,
      )}
      <section class="home-body">
        <div class="info page-info" id="pageInfo"></div>
        <div class="home-side">
          <h4>${t('home.ppm')}</h4>
          ${ppmHTML(p)}
          ${Math.max(1, p.levels || 1) > 1 ? `<h4>${t('home.plan')}</h4>
          <div id="fpHost">${floorPlanHTML(p)}</div>` : ''}
          <h4>${t('home.gallery')}</h4>
          <div class="gallery">${p.photos.map((ph) => `<img src="${photoUrl(ph, 1000)}" alt="" loading="lazy">`).join('')}</div>
          ${VIDEO_TOURS.includes(p.id) ? `<h4>${{ en: 'Video tour', ru: 'Видео-тур', uz: 'Video sayohat' }[getLang()] || 'Video tour'}</h4>
          <video class="home-film" src="/video/${p.id}.mp4" poster="/video/${p.id}.jpg" controls playsinline muted preload="none"></video>` : ''}
          <button class="btn btn-line share-btn" type="button" data-share>${t('home.share')} ↗</button>
        </div>
      </section>
      <section class="book" id="book">
        <div class="book-in">
          <div><h2>${t('home.bookH')}</h2><p>${t('home.bookP')}</p></div>
          <form class="book-form" id="bookForm" novalidate>
            <div class="slots" id="slots"></div>
            <div class="book-row">
              <label class="f"><span>${t('form.yourName')}</span><input name="name" autocomplete="name"></label>
              <label class="f"><span>${t('form.phone')}</span><input name="phone" type="tel" placeholder="+998" autocomplete="tel"></label>
            </div>
            <button class="btn btn-lime wide" type="submit">${t('home.bookSend')}</button>
            <p class="consent">${t('form.consent')}</p>
            <p class="chat-alt">${t('home.chat')} <a href="${CONTACT.telegram}" target="_blank" rel="noopener">Telegram</a> · <a href="${CONTACT.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></p>
          </form>
        </div>
      </section>
      <section class="similar">
        <div class="sec-head"><h2>${t('home.similar')}</h2></div>
        <div class="cards">${similar.map(cardHTML).join('')}</div>
      </section>`;
    },
    bind: (view, id) => {
      const p = byId[id];
      // the page's own parts first, so a slow or failing 3D scene can never leave them dead
      bindFloorPlan();
      animatePPM(view);
      const safe = (fn) => { try { fn(); } catch (e) { console.warn(e); } };
      safe(() => startScene(view, sceneFor(p)));
      if (FLY_VIDEOS[p.id]) safe(() => pageVideo($('#sceneHost', view), FLY_VIDEOS[p.id]));
      safe(() => ctx.renderInfo(p, $('#pageInfo', view), { page: true }));
      slotPicker($('#slots', view), p.id);
      $('[data-brochure]', view).addEventListener('click', () => openBrochure(p));
      $('[data-jump]', view).addEventListener('click', (e) => (e.preventDefault(), $('#book', view).scrollIntoView({ behavior: 'smooth' })));
      view.querySelectorAll('[data-share]').forEach((sb) => sb.addEventListener('click', async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const r = await shareImage(p, `${t('from')} ${ctx.fmt(p.price)}`);
          if (r === 'saved') ctx.toast(t('home.shared'));
        } catch {
          ctx.toast('…');
        }
        b.disabled = false;
      }));
      const f = $('#bookForm', view);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(f));
        if (!d.date || !d.time) return ctx.toast(t('toast.pickSlot'));
        const bad = { name: !d.name.trim(), phone: d.phone.replace(/\D/g, '').length < 9 };
        for (const k in bad) f.elements[k].closest('.f').classList.toggle('bad', bad[k]);
        if (bad.name || bad.phone) return ctx.toast(t('toast.cbMissing'));
        await sendRequest('viewing', { ...d, property: p.id });
        ctx.toast(t('toast.booked', { d: d.date, t: d.time }));
        f.reset();
        $('#slots', view).repaint();
      });
      document.title = `${tl(p, 'title')} — Oltin`;
    },
  },

  about: {
    plain: true,
    html: () => {
      const districts = new Set(PROPERTIES.map((p) => p.district)).size;
      const row = (k, v) => (v ? `<div><small>${t(k)}</small><b>${esc(v)}</b></div>` : '');
      return `<section class="about">
      <div class="about-hero">
        <h1>${t('about.title')}</h1>
        <p>${t('about.lead')}</p>
      </div>
      <div class="about-nums">
        <div><b>${PROPERTIES.length}</b><span>${t('about.homes')}</span></div>
        <div><b>${districts}</b><span>${t('about.areas')}</span></div>
        <div><b>3</b><span>${t('about.langs')}</span></div>
      </div>
      <div class="about-vals">${[1, 2, 3].map((i) => `<div><span>0${i}</span><h2>${t('about.v' + i + 'h')}</h2><p>${t('about.v' + i)}</p></div>`).join('')}</div>
      <div class="about-office">
        <h2>${t('about.office')}</h2>
        <div class="about-info">
          ${row('about.office', CONTACT.address)}
          <div><small>${t('form.phone')}</small><b><a href="tel:${CONTACT.phone.replace(/\s/g, '')}">${esc(CONTACT.phone)}</a></b></div>
          <div><small>Email</small><b><a href="mailto:${CONTACT.email}">${esc(CONTACT.email)}</a></b></div>
          ${row('about.hours', CONTACT.hours)}
          ${row('about.licence', CONTACT.licence)}
        </div>
        <a class="btn btn-dark" href="#contact">${t('cta.book')} <span class="arr">→</span></a>
      </div>
    </section>`;
    },
  },

  privacy: {
    plain: true,
    html: () => `<section class="legal">
      <h1>${t('priv.title')}</h1>
      <p class="legal-lead">${t('priv.lead')}</p>
      ${[1, 2, 3, 4, 5].map((i) => `<div class="legal-row"><span>0${i}</span><div><h2>${t('priv.h' + i)}</h2><p>${t('priv.p' + i, { email: `<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`, phone: `<a href="tel:${CONTACT.phone.replace(/\s/g, '')}">${CONTACT.phone}</a>` })}</p></div></div>`).join('')}
    </section>`,
  },

  lifestyle: {
    html: () => `<section class="life-hero">
        <img src="${photoUrl(CAR_HERO, 2000)}" alt="">
        <div class="life-in"><span class="pill"><i></i>Oltin · ${t('nav.lifestyle')}</span><h1>${t('life.h1')}</h1><p>${t('life.p')}</p>
          <a class="btn btn-lime" href="#/choose">${t('life.cta')} <span class="arr">→</span></a></div>
      </section>
      <section class="section garage">
        <div class="sec-head"><h2>${t('life.garage')}</h2><p>${t('life.garageP')}</p></div>
        <div class="cars">${CARS.map((c) => `<figure class="car"><img src="${photoUrl(c.id, 1200)}" alt="${esc(t('car.' + c.k))}" loading="lazy"><figcaption><b>${t('car.' + c.k)}</b><span>${t('car.' + c.k + 'p')}</span></figcaption></figure>`).join('')}</div>
        <p class="fine">${t('life.note')}</p>
      </section>
      <section class="section services">
        <div class="sec-head"><h2>${t('life.services')}</h2></div>
        <div class="svc-grid">${[1, 2, 3, 4, 5, 6].map((i) => `<div class="svc">${SVC_ICON[i]}<b>${t('svc.' + i)}</b><p>${t('svc.' + i + 'p')}</p></div>`).join('')}</div>
      </section>
      <section class="split-wrap">${splitHTML(true)}</section>`,
  },

  compare: {
    plain: true,
    html: () => {
      const list = PROPERTIES.filter((p) => ctx.state.favs.has(p.id));
      const head = `<div class="sec-head"><h2>${t('cmp.h1')}</h2></div>`;
      if (list.length < 2)
        return `<section class="section compare">${head}<p class="cmp-empty">${t('cmp.empty')}</p>
          <div class="cards">${PROPERTIES.filter((p) => p.featured).slice(0, 3).map(cardHTML).join('')}</div>
          <a class="btn btn-green" href="#residences">${t('cmp.browse')} →</a></section>`;
      const rows = [
        ['', (p) => `<a href="#/home/${p.id}"><img src="${photoUrl(p.photos[0], 500)}" alt=""><b>${esc(tl(p, 'title'))}</b></a>`],
        [t('cmp.price'), (p) => ctx.fmt(p.price)],
        [t('cmp.ppm'), (p) => ctx.fmt(Math.round(p.price / p.area))],
        [t('cmp.district'), (p) => esc(tDistrict(p.district))],
        [t('spec.type'), (p) => t('type.' + p.type)],
        [t('spec.area'), (p) => `${p.area.toLocaleString('en-US')} m²`],
        [t('spec.plot'), (p) => (p.plot ? `${p.plot.toLocaleString('en-US')} m²` : '—')],
        [t('spec.beds'), (p) => p.beds],
        [t('spec.baths'), (p) => p.baths],
        [t('spec.levels'), (p) => p.levels],
        [t('spec.year'), (p) => p.year],
        [t('info.features'), (p) => tl(p, 'features').map(esc).join('<br>')],
        ['', (p) => `<button class="btn btn-line" data-unsave="${p.id}">${t('cmp.remove')}</button>`],
      ];
      // highlight the best value in numeric rows
      const best = { 2: 'min', 5: 'max', 7: 'max', 8: 'max' };
      const nums = { 2: (p) => p.price / p.area, 5: (p) => p.area, 7: (p) => p.beds, 8: (p) => p.baths };
      return `<section class="section compare">${head}<div class="cmp-scroll"><table class="cmp">${rows
        .map(([l, f], ri) => {
          let win = null;
          if (best[ri]) {
            const vals = list.map(nums[ri]);
            win = vals.indexOf(best[ri] === 'min' ? Math.min(...vals) : Math.max(...vals));
          }
          return `<tr><th>${l}</th>${list.map((p, i) => `<td class="${i === win ? 'win' : ''}">${f(p)}</td>`).join('')}</tr>`;
        })
        .join('')}</table></div></section>`;
    },
  },
};

function kindHTML(k) {
  const list = ofKind(k), P = k === 'penthouses';
  const cfg = P ? sceneFor(byId['oltin-sky-penthouse']) : SCENES['qibray-water-pavilion'];
  return `${sceneHero(
    cfg,
    `<div class="hero-copy">
      <span class="pill"><i></i>${homes(list.length)} · ${t('split.from', { p: ctx.fmt(minPrice(list), true) })}</span>
      <h1>${t(P ? 'kind.h1P' : 'kind.h1V')}</h1>
      <p class="lead">${t(P ? 'kind.pP' : 'kind.pV')}</p>
      <div class="hero-cta">
        <a class="btn btn-green no-drag" href="#kindRows" data-jump="kindRows">${t('kind.see')} <span class="arr">↓</span></a>
        <a class="btn btn-glass no-drag" href="#/${P ? 'villas' : 'penthouses'}">${t(P ? 'kind.switchP' : 'kind.switchV')}</a>
      </div>
    </div>`,
  )}
  <section class="rows" id="kindRows">${list.map(ctx.rowHTML).join('')}</section>`;
}
function kindBind(view, k) {
  startScene(view, k === 'penthouses' ? sceneFor(byId['oltin-sky-penthouse']) : SCENES['qibray-water-pavilion']);
  $('[data-jump]', view).addEventListener('click', (e) => (e.preventDefault(), $('#kindRows', view).scrollIntoView({ behavior: 'smooth' })));
  ctx.parallax?.();
}
function cardHTML(p) {
  return `<a class="card" href="#/home/${p.id}"><img src="${photoUrl(p.photos[0], 800)}" alt="" loading="lazy"><div><small>${esc(tDistrict(p.district))} · ${t('type.' + p.type)}</small><b>${esc(tl(p, 'title'))}</b><em>${fromPrice(ctx.fmt(p.price, true))}</em></div></a>`;
}

// our own line icons for the services
const ic = (d) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SVC_ICON = {
  1: ic('<path d="M6 30h36l-4-10a4 4 0 0 0-4-3H14a4 4 0 0 0-4 3Z"/><path d="M6 30v6h5v-3h26v3h5v-6"/><circle cx="14" cy="30" r="0.5"/><path d="M14 17l2-6h16l2 6"/>'),
  2: ic('<path d="M8 40V18l16-10 16 10v22"/><path d="M18 40V28h12v12"/><path d="M8 40h32"/><circle cx="24" cy="20" r="3"/>'),
  3: ic('<path d="M12 22a12 12 0 0 1 24 0Z"/><path d="M8 22h32M24 10V7M14 34h20M16 28l-2 12M32 28l2 12"/>'),
  4: ic('<path d="M24 6l14 5v10c0 9-6 16-14 20-8-4-14-11-14-20V11Z"/><path d="M18 24l4 4 8-9"/>'),
  5: ic('<circle cx="24" cy="16" r="6"/><path d="M12 40a12 12 0 0 1 24 0"/><path d="M36 10l4-4M38 16h5"/>'),
  6: ic('<path d="M10 38c8 0 8-14 14-14s6 14 14 14"/><path d="M24 24V10M18 14l6-6 6 6"/><path d="M6 42h36"/>'),
};

// ---------- the AI home designer ----------
const DZ = {
  en: { k: 'AI home designer', h: 'Describe your <em>dream home</em>', p: 'Style, setting, materials, the view you wake up to. The AI draws it in about 20 seconds, then we show the real Oltin homes closest to it.', ph: 'e.g. a white modern villa on a hill with an infinity pool facing the mountains, warm stone and glass', go: 'Draw my dream home', again: 'Another version', wait: 'Drawing your home…', note: 'An AI picture of your idea, not a real listing.', real: 'Real homes closest to your idea', fail: 'The drawing service is busy. Please try again in a minute.', ideas: ['Glass villa by the lake at Charvak', 'Penthouse with a rooftop pool over Tashkent City', 'Classic mansion with a fountain court', 'Mountain chalet in Chimgan with a spa'], tg: 'Continue in Telegram' },
  ru: { k: 'ИИ-дизайнер дома', h: 'Опишите <em>дом мечты</em>', p: 'Стиль, место, материалы, вид из окна. ИИ нарисует его примерно за 20 секунд, а мы покажем самые похожие настоящие дома Oltin.', ph: 'например: белая современная вилла на холме с бассейном-инфинити и видом на горы, тёплый камень и стекло', go: 'Нарисовать дом мечты', again: 'Другой вариант', wait: 'Рисую ваш дом…', note: 'Изображение вашей идеи от ИИ, а не реальный объект.', real: 'Настоящие дома, похожие на вашу идею', fail: 'Сервис рисования занят. Попробуйте через минуту.', ideas: ['Стеклянная вилла у озера Чарвак', 'Пентхаус с бассейном на крыше над Tashkent City', 'Классический особняк с фонтанным двором', 'Шале в Чимгане со спа'], tg: 'Продолжить в Telegram' },
  uz: { k: 'AI uy dizayneri', h: 'Orzuingizdagi <em>uyni</em> tasvirlang', p: 'Uslub, joy, materiallar, derazadan manzara. AI uni taxminan 20 soniyada chizadi, so‘ng Oltindagi eng o‘xshash haqiqiy uylarni ko‘rsatamiz.', ph: 'masalan: tepalikdagi oq zamonaviy villa, tog‘larga qaragan infinity basseyn, issiq tosh va shisha', go: 'Orzuimdagi uyni chizish', again: 'Boshqa variant', wait: 'Uyingizni chizyapman…', note: 'G‘oyangizning AI rasmi, haqiqiy e’lon emas.', real: 'G‘oyangizga eng yaqin haqiqiy uylar', fail: 'Rasm xizmati band. Bir daqiqadan so‘ng urinib ko‘ring.', ideas: ['Chorvoq ko‘li bo‘yida shisha villa', 'Tashkent City ustida tom basseynli penthaus', 'Favvorali hovlili klassik qasr', 'Chimyonda spa bilan tog‘ shalesi'], tg: 'Telegramda davom etish' },
};
PAGES.design = {
  plain: true,
  html: () => {
    const d = DZ[getLang()] || DZ.en;
    return `<section class="dz"><div class="dz-in">
      <span class="eyebrow">${d.k}</span><h1>${d.h}</h1><p class="dz-p">${d.p}</p>
      <form class="dz-form" id="dzForm"><textarea name="prompt" rows="3" maxlength="500" required placeholder="${esc(d.ph)}"></textarea>
        <div class="dz-ideas">${d.ideas.map((i) => `<button type="button" data-idea="${esc(i)}">${esc(i)}</button>`).join('')}</div>
        <button class="btn btn-green" type="submit">${d.go} <span class="arr">→</span></button></form>
      <div class="dz-out" id="dzOut" hidden><div class="dz-img"><img id="dzImg" alt=""><div class="dz-wait" id="dzWait"><i></i><span>${d.wait}</span></div></div>
        <p class="fine">${d.note}</p><div class="dz-acts"><button class="btn btn-ghost" type="button" data-again>${d.again}</button><a class="btn btn-ghost" id="dzTg" target="_blank" rel="noopener" href="https://t.me/OltinAssistantBot?start=design">${d.tg}</a></div>
        <h2>${d.real}</h2><div class="dz-homes" id="dzHomes"></div></div>
    </div></section>`;
  },
  bind(view) {
    const d = DZ[getLang()] || DZ.en;
    const f = $('#dzForm', view), out = $('#dzOut', view), img = $('#dzImg', view), wait = $('#dzWait', view);
    let last = '';
    const draw = async (prompt) => {
      last = prompt;
      out.hidden = false;
      wait.hidden = false;
      img.style.opacity = 0.25;
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      let r;
      try {
        r = await fetch('/api/site?a=design', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, lang: getLang() }) }).then((x) => (x.ok ? x.json() : Promise.reject(x.status)));
      } catch {
        wait.hidden = true;
        return ctx.toast(d.fail);
      }
      $('#dzHomes', view).innerHTML = r.homes.map((id) => byId[id]).filter(Boolean).map((p) => `<a class="dz-home" href="#/home/${p.id}"><img src="${photoUrl(p.photos[0], 700)}" alt="" loading="lazy"><b>${esc(tl(p, 'title'))}</b><span>${esc(tDistrict(p.district))} · ${ctx.fmt(p.price)}</span></a>`).join('');
      const pic = new Image();
      pic.onload = () => ((img.src = pic.src), (img.style.opacity = 1), (wait.hidden = true));
      pic.onerror = () => ((wait.hidden = true), ctx.toast(d.fail));
      pic.src = r.image;
    };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = f.elements.prompt.value.trim();
      if (v.length >= 3) draw(v);
    });
    view.addEventListener('click', (e) => {
      const i = e.target.closest('[data-idea]');
      if (i) return (f.elements.prompt.value = i.dataset.idea), f.elements.prompt.focus();
      if (e.target.closest('[data-again]') && last) draw(last);
    });
  },
};

Object.assign(PAGES, ACCOUNT_PAGES);
