// Smaller features: intro curtain, house-building animation, floor plans, viewing slots, share image, request inbox.
import { t, getLang, tl, tDistrict } from './i18n.js';
import { CONTACT, photoUrl } from './data.js';
import { saveLead } from './account.js';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- intro: a night sky with falling stars that slides down to reveal the house ----------
export function runIntro(ready) {
  const el = document.getElementById('intro');
  if (!el) return Promise.resolve();
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const size = () => ((cv.width = innerWidth * dpr), (cv.height = innerHeight * dpr));
  size();
  addEventListener('resize', size);
  // the sky is painted once (faint stars, the Milky Way); only the bright stars twinkle and one shooting star passes now and then
  const bg = document.createElement('canvas'), bgx = bg.getContext('2d');
  const TINTS = ['255,255,255', '255,244,226', '226,236,255', '255,236,214', '214,228,255'];
  let bright = [];
  const paint = () => {
    const W = (bg.width = cv.width), H = (bg.height = cv.height), A = (W * H) / (dpr * dpr);
    // the Milky Way: a soft diagonal band of light
    bgx.save();
    bgx.translate(W * 0.5, H * 0.45);
    bgx.rotate(-0.5);
    for (let i = 0; i < 90; i++) {
      const x = rand(-0.75, 0.75) * W, y = rand(-1, 1) * rand(0, 1) * H * 0.13, r = rand(0.04, 0.14) * Math.max(W, H);
      const gr = bgx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(210,220,255,${rand(0.006, 0.018)})`);
      gr.addColorStop(1, 'rgba(210,220,255,0)');
      bgx.fillStyle = gr;
      bgx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // dust of tiny stars, thicker along the band
    for (let i = 0; i < A / 900; i++) {
      const x = rand(-0.75, 0.75) * W, y = rand(-1, 1) * rand(0, 1) * rand(0, 1) * H * 0.16;
      bgx.fillStyle = `rgba(${TINTS[i % 5]},${rand(0.15, 0.55)})`;
      bgx.fillRect(x, y, rand(0.4, 1.1) * dpr, rand(0.4, 1.1) * dpr);
    }
    bgx.restore();
    // the field: many faint stars, fewer middle ones
    for (let i = 0; i < A / 1400; i++) {
      const m = Math.pow(Math.random(), 3); // most stars are faint
      const x = Math.random() * W, y = Math.random() * H, r = (0.35 + m * 1.1) * dpr;
      bgx.fillStyle = `rgba(${TINTS[(Math.random() * 5) | 0]},${0.25 + m * 0.6})`;
      bgx.beginPath();
      bgx.arc(x, y, r, 0, 6.3);
      bgx.fill();
    }
    // bright stars: drawn live, with a glow and a four-point sparkle
    bright = Array.from({ length: Math.round(A / 38000) + 6 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H * 0.85, r: rand(1, 2.1) * dpr, p: rand(0, 6.3), s: rand(0.5, 1.2), c: TINTS[i % 5], spike: i % 3 === 0 }));
  };
  paint();
  addEventListener('resize', paint);
  const star = (x, y, r, a, c, spike) => {
    const glow = g.createRadialGradient(x, y, 0, x, y, r * 7);
    glow.addColorStop(0, `rgba(${c},${0.5 * a})`);
    glow.addColorStop(0.25, `rgba(${c},${0.12 * a})`);
    glow.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = glow;
    g.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);
    if (spike) {
      const L = r * 9 * a;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const sg = g.createLinearGradient(x - dx * L, y - dy * L, x + dx * L, y + dy * L);
        sg.addColorStop(0, `rgba(${c},0)`);
        sg.addColorStop(0.5, `rgba(${c},${0.55 * a})`);
        sg.addColorStop(1, `rgba(${c},0)`);
        g.strokeStyle = sg;
        g.lineWidth = 0.8 * dpr;
        g.beginPath();
        g.moveTo(x - dx * L, y - dy * L);
        g.lineTo(x + dx * L, y + dy * L);
        g.stroke();
      }
    }
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath();
    g.arc(x, y, r * 0.7, 0, 6.3);
    g.fill();
  };
  let meteor = null;
  let raf, t0 = performance.now(), last = t0, next = rand(0.9, 1.6);
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000), W = cv.width, H = cv.height;
    last = now;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = 1;
    g.drawImage(bg, 0, 0);
    for (const b of bright) star(b.x, b.y, b.r, 0.55 + 0.45 * Math.sin(now / 1000 * b.s + b.p), b.c, b.spike);
    // one shooting star at a time, every few seconds: a bright head and a long fading tail
    next -= dt;
    if (!meteor && next <= 0) {
      const ang = rand(2.55, 2.8); // falling down and to the left
      meteor = { x: rand(0.45, 1) * W, y: rand(0.02, 0.3) * H, a: ang, v: rand(0.55, 0.8) * Math.max(W, H), life: 0, dur: rand(0.9, 1.3) };
    }
    if (meteor) {
      const m = meteor;
      m.life += dt;
      const k = m.life / m.dur, ease = 1 - Math.pow(1 - Math.min(1, k), 2);
      m.x += Math.cos(m.a) * m.v * dt * (1 - ease * 0.6);
      m.y += Math.sin(m.a) * m.v * dt * (1 - ease * 0.6);
      const a = Math.sin(Math.PI * Math.min(1, k)); // fades in and out
      const len = Math.max(W, H) * 0.14 * (0.4 + a * 0.6), tx = m.x - Math.cos(m.a) * len, ty = m.y - Math.sin(m.a) * len;
      const gr = g.createLinearGradient(m.x, m.y, tx, ty);
      gr.addColorStop(0, `rgba(255,252,240,${0.9 * a})`);
      gr.addColorStop(0.3, `rgba(210,225,255,${0.35 * a})`);
      gr.addColorStop(1, 'rgba(210,225,255,0)');
      g.strokeStyle = gr;
      g.lineCap = 'round';
      g.lineWidth = 1.3 * dpr;
      g.beginPath();
      g.moveTo(m.x, m.y);
      g.lineTo(tx, ty);
      g.stroke();
      star(m.x, m.y, 1.4 * dpr, a, '255,250,235', false);
      if (k >= 1) (meteor = null), (next = rand(2.5, 4.5));
    }
  };
  raf = requestAnimationFrame(frame);
  const bar = el.querySelector('.intro-bar i');
  const min = new Promise((r) => setTimeout(r, sessionStorage.getItem('oltin.seen') ? 900 : 2200));
  const tick = setInterval(() => (bar.style.width = `${Math.min(92, ((performance.now() - t0) / 30) | 0)}%`), 100);
  return Promise.all([min, Promise.race([ready.catch(() => {}), new Promise((r) => setTimeout(r, 6000))])]).then(() => {
    clearInterval(tick);
    bar.style.width = '100%';
    sessionStorage.setItem('oltin.seen', '1');
    setTimeout(() => el.classList.add('out'), 200);
    setTimeout(() => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', size);
      removeEventListener('resize', paint);
      el.remove();
    }, 1700);
    document.body.classList.add('intro-done');
  });
}

// ---------- a house being built as you scroll ----------
/** where each of the nine stages begins (after the first), as a share of the scroll */
export const BUILD_STAGES = [0.1, 0.2, 0.3, 0.44, 0.56, 0.68, 0.8, 0.9];
export function buildSVG() {
  // side elevation of a two-storey villa, 1000 × 520
  const cols = [180, 330, 480, 630, 780];
  const panes = [];
  for (let f = 0; f < 2; f++) for (let i = 0; i < 8; i++) panes.push(`<rect class="b-pane" data-f="${f}" data-i="${i}" x="${200 + i * 70}" y="${f ? 175 : 305}" width="64" height="${f ? 106 : 116}"/>`);
  const trees = [70, 925].map((x, i) => `<g class="b-tree" style="transform-origin:${x}px 440px"><path d="M${x} 440 v-70" stroke="#5b4a36" stroke-width="5"/><ellipse cx="${x}" cy="${330 - i * 10}" rx="${42 - i * 6}" ry="${62 - i * 6}" fill="#40624d"/></g>`).join('');
  return `<svg viewBox="0 0 1000 520" class="build-svg" aria-hidden="true">
    <defs><linearGradient id="bSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="b-sky1"/><stop offset="1" class="b-sky2"/></linearGradient></defs>
    <rect class="b-skybg" width="1000" height="520" fill="url(#bSky)"/>
    <g class="b-stars">${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 97) % 1000}" cy="${(i * 53) % 160 + 10}" r="${i % 3 ? 1.2 : 1.8}"/>`).join('')}</g>
    <path class="b-ground" d="M0 440 H1000"/>
    <rect class="b-found" x="150" y="425" width="700" height="24"/>
    <g class="b-crane"><path d="M880 440 V60 M880 80 H560 M880 80 H950 M880 60 L860 80 M880 60 L900 80 M600 80 V150" /><rect x="935" y="80" width="22" height="26"/><rect x="590" y="150" width="20" height="14"/></g>
    ${cols.map((x, i) => `<rect class="b-col" data-i="${i}" x="${x}" y="290" width="16" height="135"/><rect class="b-col b-col2" data-i="${i}" x="${x + 20}" y="165" width="14" height="118"/>`).join('')}
    <rect class="b-slab" data-i="0" x="140" y="283" width="740" height="16"/>
    <rect class="b-slab" data-i="1" x="120" y="150" width="800" height="18"/>
    ${panes.join('')}
    <rect class="b-stone" x="150" y="299" width="48" height="126"/>
    <g class="b-fins">${Array.from({ length: 12 }, (_, i) => `<rect x="${650 + i * 18}" y="168" width="6" height="113"/>`).join('')}</g>
    <rect class="b-pool" x="560" y="433" width="300" height="0"/>
    ${trees}
    <g class="b-lamps">${[230, 420, 610, 800].map((x) => `<circle cx="${x}" cy="436" r="3"/><ellipse cx="${x}" cy="436" rx="26" ry="9"/>`).join('')}</g>
  </svg>`;
}
export function initBuild(section) {
  const svg = section.querySelector('svg'), steps = [...section.querySelectorAll('[data-step]')];
  const q = (s) => [...svg.querySelectorAll(s)];
  const seg = (p, a, b) => clamp01((p - a) / (b - a));
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const parts = {
    ground: q('.b-ground'), found: q('.b-found'), crane: q('.b-crane'), cols: q('.b-col'), slabs: q('.b-slab'), panes: q('.b-pane'),
    stone: q('.b-stone'), fins: q('.b-fins'), pool: q('.b-pool'), trees: q('.b-tree'), lamps: q('.b-lamps'), stars: q('.b-stars'),
  };
  let p = -1;
  const draw = () => {
    if (section.classList.contains('is-3d')) return; // the 3D film has replaced the drawing and drives itself
    const r = section.getBoundingClientRect();
    const np = clamp01(-r.top / Math.max(1, r.height - innerHeight));
    if (Math.abs(np - p) < 0.001) return;
    p = np;
    parts.ground.forEach((e) => (e.style.strokeDashoffset = 1000 * (1 - ease(seg(p, 0, 0.08)))));
    parts.found.forEach((e) => (e.style.transform = `scaleX(${ease(seg(p, 0.04, 0.14))})`));
    parts.crane.forEach((e) => (e.style.transform = `translateY(${(1 - ease(seg(p, 0.06, 0.16)) + ease(seg(p, 0.66, 0.76))) * 520}px)`));
    parts.cols.forEach((e) => {
      const i = +e.dataset.i, up = e.classList.contains('b-col2') ? 0.1 : 0;
      e.style.transform = `scaleY(${ease(seg(p, 0.14 + up + i * 0.012, 0.22 + up + i * 0.012))})`;
    });
    parts.slabs.forEach((e) => {
      const i = +e.dataset.i, k = ease(seg(p, 0.22 + i * 0.12, 0.3 + i * 0.12));
      e.style.transform = `translateX(${(1 - k) * -900}px)`;
    });
    parts.panes.forEach((e) => {
      const k = seg(p, 0.46 + +e.dataset.f * 0.04 + +e.dataset.i * 0.012, 0.5 + +e.dataset.f * 0.04 + +e.dataset.i * 0.012);
      e.style.opacity = k;
    });
    parts.stone.forEach((e) => (e.style.transform = `scaleY(${ease(seg(p, 0.56, 0.62))})`));
    parts.fins.forEach((e) => (e.style.opacity = seg(p, 0.6, 0.66)));
    parts.pool.forEach((e) => e.setAttribute('height', 14 * ease(seg(p, 0.68, 0.76))));
    parts.trees.forEach((e) => (e.style.transform = `scale(${ease(seg(p, 0.7, 0.8))})`));
    const night = ease(seg(p, 0.8, 0.92));
    section.style.setProperty('--night', night);
    parts.panes.forEach((e) => e.classList.toggle('lit', p > 0.86 + ((+e.dataset.i * 7 + +e.dataset.f * 3) % 10) * 0.012));
    parts.lamps.forEach((e) => (e.style.opacity = seg(p, 0.9, 0.95)));
    parts.stars.forEach((e) => (e.style.opacity = night));
    // the 3D story drives the steps itself once it runs
    if (!section.classList.contains('is-3d')) {
      const cur = BUILD_STAGES.filter((x) => p >= x).length;
      steps.forEach((s, i) => s.classList.toggle('on', i === cur));
    }
  };
  let raf = 0;
  addEventListener('scroll', () => raf || (raf = requestAnimationFrame(() => ((raf = 0), draw()))), { passive: true });
  addEventListener('resize', draw);
  draw();
}

// ---------- floor plans (illustrative, generated from the home's size and rooms) ----------
export function roomsFor(p) {
  const levels = Math.max(1, p.levels), per = p.area / levels;
  const L = [];
  const bedsLeft = { n: p.beds };
  for (let l = 0; l < levels; l++) {
    const rooms = [];
    if (l === 0) {
      rooms.push(['living', 0.3], ['kitchen', 0.2], ['hall', 0.09], ['wc', 0.04]);
      if (levels === 1 || p.beds > 4) rooms.push(['study', 0.1]), bedsLeft.n -= levels === 1 ? 0 : 1;
      if (levels === 1) {
        rooms.push(['master', 0.15]);
        for (let b = 1; b < p.beds; b++) rooms.push(['bedroom', 0.08]);
      } else rooms.push(['terrace', 0.14]);
    } else {
      const share = Math.ceil(bedsLeft.n / (levels - l));
      if (l === 1) rooms.push(['master', 0.24], ['dressing', 0.06]);
      for (let b = l === 1 ? 1 : 0; b < share; b++) rooms.push(['bedroom', 0.13]);
      rooms.push(['bath', 0.06]);
      if (l === levels - 1 && p.features.some((f) => /spa|sauna|hammam/i.test(f))) rooms.push(['spa', 0.1]);
      if (l === levels - 1 && p.features.some((f) => /cinema/i.test(f))) rooms.push(['cinema', 0.1]);
      bedsLeft.n -= share - (l === 1 ? 0 : 0);
    }
    const sum = rooms.reduce((a, r) => a + r[1], 0);
    L.push(rooms.map(([k, w]) => ({ k, m2: Math.round((per * w) / sum) })));
  }
  return L;
}
export function layout(rooms, W, H) {
  // two bands: public rooms at the front, private rooms behind
  const half = Math.ceil(rooms.length / 2), bands = [rooms.slice(0, half), rooms.slice(half)];
  const tot = rooms.reduce((a, r) => a + r.m2, 0);
  const out = [];
  let y = 0;
  bands.forEach((band) => {
    const bt = band.reduce((a, r) => a + r.m2, 0), bh = H * (bt / tot);
    let x = 0;
    band.forEach((r) => {
      const w = W * (r.m2 / bt);
      out.push({ ...r, x, y, w, h: bh });
      x += w;
    });
    y += bh;
  });
  return out;
}
export function floorPlanHTML(p) {
  const levels = roomsFor(p), W = 640, H = 400;
  const svgs = levels.map((rooms, l) => {
    const n = {};
    const cells = layout(rooms, W, H)
      .map((r) => {
        n[r.k] = (n[r.k] || 0) + 1;
        const name = t('room.' + r.k) + (['bedroom'].includes(r.k) ? ` ${n[r.k]}` : '');
        const small = r.w < 90 || r.h < 60;
        return `<g class="fp-room" data-name="${esc(name)}" data-m2="${r.m2}" tabindex="0"><rect x="${r.x + 20}" y="${r.y + 20}" width="${r.w}" height="${r.h}"/><text x="${r.x + 20 + r.w / 2}" y="${r.y + 20 + r.h / 2}">${esc(small ? name.split(' ')[0].slice(0, 7) : name)}</text>${small ? '' : `<text class="m2" x="${r.x + 20 + r.w / 2}" y="${r.y + 38 + r.h / 2}">${r.m2} m²</text>`}</g>`;
      })
      .join('');
    const windows = [0.12, 0.3, 0.55, 0.78].map((f) => `<path class="fp-win" d="M${20 + W * f} 20 h${W * 0.1}"/><path class="fp-win" d="M${20 + W * f} ${H + 20} h${W * 0.1}"/>`).join('');
    return `<svg viewBox="0 0 ${W + 40} ${H + 40}" class="fp-svg" data-level="${l}" ${l ? 'hidden' : ''}><rect class="fp-wall" x="20" y="20" width="${W}" height="${H}"/>${cells}${windows}</svg>`;
  });
  const tabs = levels.length > 1 ? `<div class="fp-tabs">${levels.map((_, l) => `<button data-lv="${l}" class="${l ? '' : 'on'}">${t('fp.level', { n: l + 1 })}</button>`).join('')}</div>` : '';
  return `<div class="fp">${tabs}<div class="fp-plans">${svgs.join('')}</div><p class="fp-info" aria-live="polite">${t('fp.hint')}</p><p class="fine">${t('fp.note')}</p></div>`;
}
let fpBound = false;
/** level tabs and room taps for every floor plan on the site (pages are re-drawn, so this listens on the document once) */
export function bindFloorPlan() {
  if (fpBound) return;
  fpBound = true;
  document.addEventListener('click', (e) => {
    const root = e.target.closest?.('.fp');
    if (!root) return;
    const b = e.target.closest('.fp-tabs [data-lv]');
    if (b) {
      const from = +(root.querySelector('.fp-tabs .on')?.dataset.lv || 0), to = +b.dataset.lv;
      if (from === to) return;
      root.querySelectorAll('.fp-tabs [data-lv]').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelectorAll('.fp-svg').forEach((s) => {
        const show = s.dataset.level === b.dataset.lv;
        s.hidden = !show;
        if (show) {
          s.classList.remove('fp-in-up', 'fp-in-down');
          void s.getBoundingClientRect();
          s.classList.add(to > from ? 'fp-in-up' : 'fp-in-down');
        }
      });
      root.querySelectorAll('.fp-room.on').forEach((x) => x.classList.remove('on'));
      root.querySelector('.fp-info').innerHTML = t('fp.hint');
      return;
    }
    const r = e.target.closest('.fp-room');
    if (r) {
      root.querySelectorAll('.fp-room').forEach((x) => x.classList.toggle('on', x === r));
      root.querySelector('.fp-info').innerHTML = `<b>${esc(r.dataset.name)}</b> · ${r.dataset.m2} m²`;
    }
  });
}

// ---------- viewing slots ----------
const SLOTS = ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
export function slotPicker(el, homeId = '') {
  const loc = { en: 'en-GB', ru: 'ru-RU', uz: 'uz-Latn-UZ' }[getLang()];
  const days = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  while (days.length < 10) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) days.push(new Date(d));
  }
  const iso = (x) => x.toISOString().slice(0, 10);
  let day = iso(days[0]), time = '';
  const fmtDay = (x) => {
    try {
      return [new Intl.DateTimeFormat(loc, { weekday: 'short' }).format(x), x.getDate(), new Intl.DateTimeFormat(loc, { month: 'short' }).format(x)];
    } catch {
      return [x.toDateString().slice(0, 3), x.getDate(), x.toDateString().slice(4, 7)];
    }
  };
  const paint = () => {
    el.innerHTML = `<span class="slot-l">${t('slots.day')}</span>
      <div class="slot-days">${days.map((x) => {
        const [w, n, m] = fmtDay(x);
        return `<button type="button" data-day="${iso(x)}" class="${iso(x) === day ? 'on' : ''}"><small>${w}</small><b>${n}</b><small>${m}</small></button>`;
      }).join('')}</div>
      <span class="slot-l">${t('slots.time')}</span>
      <div class="slot-times">${SLOTS.map((s) => {
        const taken = false; // no live calendar yet: every slot is offered, the office confirms by phone
        return `<button type="button" data-time="${s}" ${taken ? 'disabled' : ''} class="${s === time ? 'on' : ''}">${s}${s === '20:00' ? `<small>${t('slots.evening')}</small>` : ''}${taken ? `<small>${t('slots.taken')}</small>` : ''}</button>`;
      }).join('')}</div>
      <input type="hidden" name="date" value="${day}"><input type="hidden" name="time" value="${time}">`;
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.day) (day = b.dataset.day), (time = '');
    if (b.dataset.time) time = b.dataset.time;
    paint();
  });
  el.repaint = paint;
  paint();
  return el;
}

// ---------- requests: kept in the browser, and sent to the inbox when one is set ----------
export async function sendRequest(kind, data) {
  const key = { callback: 'oltin.callbacks', viewing: 'oltin.requests' }[kind] || 'oltin.requests';
  const entry = { ...data, kind, lang: getLang(), at: new Date().toISOString(), page: location.href };
  const all = JSON.parse(localStorage.getItem(key) || '[]');
  all.push(entry);
  localStorage.setItem(key, JSON.stringify(all));
  // the server saves it for the admin panel and sends it to the admins' Telegram;
  // if the server can't be reached, the browser saves it to the admin panel itself, so nothing is lost
  let sent = false;
  if (CONTACT.inbox) {
    try {
      const r = await fetch(CONTACT.inbox, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(entry) });
      sent = r.ok;
    } catch {}
  }
  if (!sent) saveLead(entry).catch((e) => console.warn('lead not saved', e));
  return { sent };
}

// ---------- share as an image (for Telegram / Instagram stories) ----------
export async function shareImage(p, priceText) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = photoUrl(p.photos[0], 1400);
  await img.decode();
  await document.fonts?.ready;
  const ph = 930, s = Math.max(W / img.naturalWidth, ph / img.naturalHeight);
  g.drawImage(img, (W - img.naturalWidth * s) / 2, (ph - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  g.fillStyle = '#f5f1eb';
  g.fillRect(0, ph, W, H - ph);
  g.fillStyle = '#1d3b2f';
  g.fillRect(0, ph, W, 10);
  g.font = 'italic 64px "Instrument Serif", Georgia, serif';
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.fillText('Oltin', 70, 120);
  g.fillStyle = '#7d786b';
  g.font = '500 28px "Inter Tight", Arial, sans-serif';
  g.fillText(`${tDistrict(p.district)} · ${t('type.' + p.type)}`.toUpperCase(), 70, ph + 80);
  g.fillStyle = '#2d2b22';
  g.font = '300 66px "Inter Tight", Arial, sans-serif';
  const words = tl(p, 'title').toUpperCase().split(' ');
  let line = '', y = ph + 165;
  for (const w of words) {
    if (g.measureText(line + w).width > W - 140 && line) (g.fillText(line.trim(), 70, y), (y += 72), (line = ''));
    line += w + ' ';
  }
  g.fillText(line.trim(), 70, y);
  g.font = 'italic 52px "Instrument Serif", Georgia, serif';
  g.fillStyle = '#b8643f';
  g.fillText(priceText, 70, H - 70);
  g.font = '500 24px "Inter Tight", Arial, sans-serif';
  g.fillStyle = '#1d3b2f';
  const tag = t('share.tag');
  g.fillText(tag, W - 70 - g.measureText(tag).width, H - 78);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  const file = new File([blob], `oltin-${p.id}.jpg`, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: tl(p, 'title') });
      return 'shared';
    } catch {}
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'saved';
}
