// A printable two-page brochure for one home: photos, specs, price, floor plan and a QR code to its 3D tour.
// The visitor saves it as a PDF from the print dialog ("Save as PDF"), or prints it.
import qrcode from 'qrcode-generator';
import { photoUrl, CONTACT, UZS_RATE } from './data.js';
import { t, tl, tDistrict } from './i18n.js';
import { floorPlanHTML } from './extras.js';

const SITE = 'https://oltin-rose.vercel.app';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
const uzs = (v) => {
  const u = v * UZS_RATE;
  return `≈ ${u >= 1e9 ? `${(u / 1e9).toFixed(2).replace(/\.?0+$/, '')} ${t('m.bnUZS')}` : `${new Intl.NumberFormat('en-US').format(Math.round(u / 1e6))} ${t('m.mlnUZS')}`}`;
};

function qrSVG(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

export function brochureHTML(p) {
  const url = `${SITE}/#/home/${p.id}`;
  const ph = p.photos.length ? p.photos : [];
  const small = ph.slice(1, 3);
  const spec = (n, k) => `<div><b>${n}</b><span>${t(k)}</span></div>`;
  return `<div class="brochure" aria-hidden="true">
    <section class="bro-page">
      <header class="bro-top"><span class="bro-logo">Oltin</span><span>${t('bro.kicker')}</span></header>
      <div class="bro-hero" style="background-image:url('${photoUrl(ph[0] || '', 1600)}')"></div>
      <div class="bro-title">
        <div>
          <p class="bro-loc">${esc(tDistrict(p.district))} · ${t('type.' + p.type)}</p>
          <h1>${esc(tl(p, 'title'))}</h1>
        </div>
        <div class="bro-price"><b>${usd(p.price)}</b><span>${uzs(p.price)}</span></div>
      </div>
      <div class="bro-specs">${spec(p.beds, 'spec.beds')}${spec(p.baths, 'spec.baths')}${spec(p.area.toLocaleString('en-US') + ' m²', 'spec.area')}${spec(p.levels, 'spec.levels')}</div>
      <div class="bro-row">${small.map((s) => `<div class="bro-ph" style="background-image:url('${photoUrl(s, 900)}')"></div>`).join('')}</div>
    </section>
    <section class="bro-page">
      <header class="bro-top"><span class="bro-logo">Oltin</span><span>${esc(tl(p, 'title'))}</span></header>
      <h2>${t('bro.about')}</h2>
      <p class="bro-desc">${esc(tl(p, 'description'))}</p>
      <h2>${t('home.plan')}</h2>
      <div class="bro-plan">${floorPlanHTML(p)}</div>
      <div class="bro-foot">
        <div class="bro-qr">${qrSVG(url)}<p>${t('bro.scan')}</p></div>
        <div class="bro-contact">
          <h3>${t('bro.contact')}</h3>
          <p>${esc(CONTACT.phone)}</p>
          <p class="bro-url">${esc(url.replace('https://', ''))}</p>
          <p class="bro-note">${t('ftr.demo')}</p>
          <p class="bro-note">${t('ftr.made')} khodjievv</p>
        </div>
      </div>
    </section>
  </div>`;
}

const loaded = (src) => new Promise((res) => {
  const i = new Image();
  i.onload = i.onerror = res;
  i.src = src;
});

/** Build the sheet, wait for its photos, then open the print dialog; the sheet is removed afterwards. */
export async function openBrochure(p) {
  document.querySelector('.brochure')?.remove();
  const wrap = document.createElement('div');
  wrap.innerHTML = brochureHTML(p);
  const sheet = wrap.firstElementChild;
  document.body.append(sheet);
  const urls = [...sheet.querySelectorAll('[style*="background-image"]')].map((el) => el.style.backgroundImage.slice(5, -2));
  await Promise.race([Promise.all(urls.map(loaded)), new Promise((r) => setTimeout(r, 6000))]);
  const done = () => {
    sheet.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  const title = document.title;
  document.title = `${tl(p, 'title')} — Oltin brochure`; // the suggested PDF file name
  window.print();
  document.title = title;
}
