// Writes one real, fast page per home (public/h/<id>.html): what Google indexes and what Telegram, WhatsApp
// and Instagram show when a home is shared. The full site's home pages live behind "#/" addresses, which
// search engines do not read, so these pages carry the text, photos, price and Google's real-estate data,
// with a big button into the 3D page. Also writes sitemap.xml and robots.txt.
import fs from 'node:fs';
import { FLY_VIDEOS, PROPERTIES, SITE, VIDEO_TOURS, photoUrl } from '../src/data.js';

const pub = new URL('../public/', import.meta.url);
const base = (SITE.url || '').replace(/\/$/, '');
const abs = (u) => (u.startsWith('http') ? u : base + u);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const usd = (n) => '$' + n.toLocaleString('en-US');
const BOT = 'https://t.me/OltinAssistantBot';

const css = `*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f5f1eb;color:#2d2b22}
a{color:inherit}.top{display:flex;justify-content:space-between;align-items:center;padding:18px clamp(18px,5vw,64px)}.logo{font:italic 30px Georgia,serif;color:#1d3b2f;text-decoration:none}
.hero{position:relative;height:min(68vh,640px);background:#1d3b2f}.hero img{width:100%;height:100%;object-fit:cover;display:block}
.hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(10,16,12,.75))}
.hero .t{position:absolute;z-index:1;left:clamp(18px,5vw,64px);right:clamp(18px,5vw,64px);bottom:28px;color:#fff}
.k{font-size:12px;letter-spacing:.16em;text-transform:uppercase;opacity:.85}h1{font-weight:400;font-size:clamp(34px,6vw,68px);line-height:1;margin:8px 0 10px}
.price{font-size:26px}.price small{font-size:14px;opacity:.8}main{max-width:1100px;margin:0 auto;padding:28px clamp(18px,5vw,64px) 64px}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 30px}.btn{display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:0 22px;border-radius:40px;background:#1d3b2f;color:#fff;text-decoration:none;font-size:14px;letter-spacing:.04em}
.btn.o{background:transparent;color:#1d3b2f;border:1px solid #1d3b2f}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:1px;background:rgba(45,43,34,.14);border-radius:14px;overflow:hidden;margin:0 0 28px}
.facts div{background:#fff;padding:14px 16px}.facts b{display:block;font-size:20px;font-weight:500}.facts span{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#7d786b}
h2{font-weight:400;font-size:28px;margin:30px 0 12px}ul.f{columns:2;padding-left:18px}.gal{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.gal img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px}
.more{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.more a{text-decoration:none;background:#fff;border-radius:12px;overflow:hidden}.more img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}.more p{margin:10px 12px 12px}
video{width:100%;border-radius:14px;background:#000}footer{padding:30px clamp(18px,5vw,64px);color:#7d786b;font-size:13px}`;

fs.mkdirSync(new URL('h/', pub), { recursive: true });
for (const p of PROPERTIES) {
  const title = `${p.title} — ${p.type} for sale in ${p.district}, Tashkent · ${usd(p.price)} | Oltin`;
  const desc = `${p.type} in ${p.district}, Tashkent · ${p.area} m² · ${p.beds} bedrooms · ${usd(p.price)}. ${p.description}`.slice(0, 300);
  const full = `/#/home/${p.id}`;
  const url = `${base}/h/${p.id}.html`;
  const photos = p.photos.map((ph) => abs(photoUrl(ph, 1400)));
  const video = FLY_VIDEOS[p.id] ? `/fly/${FLY_VIDEOS[p.id]}/intro-sd.mp4` : VIDEO_TOURS.includes(p.id) ? `/video/${p.id}.mp4` : '';
  const others = PROPERTIES.filter((x) => x.id !== p.id && x.type === p.type).concat(PROPERTIES.filter((x) => x.id !== p.id && x.type !== p.type)).slice(0, 3);
  // Google's structured data for a home for sale
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: p.title,
    description: p.description,
    url,
    image: photos,
    datePosted: `${p.year || 2025}-01-01`,
    offers: { '@type': 'Offer', price: p.price, priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
    about: {
      '@type': p.type === 'Penthouse' || p.type === 'Sky Apartment' ? 'Apartment' : 'SingleFamilyResidence',
      name: p.title,
      numberOfRooms: p.beds + 2,
      numberOfBedrooms: p.beds,
      numberOfBathroomsTotal: p.baths,
      floorSize: { '@type': 'QuantitativeValue', value: p.area, unitCode: 'MTK' },
      address: { '@type': 'PostalAddress', addressLocality: 'Tashkent', addressRegion: p.district, addressCountry: 'UZ' },
      ...(p.coords ? { geo: { '@type': 'GeoCoordinates', latitude: p.coords[0], longitude: p.coords[1] } } : {}),
      amenityFeature: (p.features || []).map((f) => ({ '@type': 'LocationFeatureSpecification', name: f, value: true })),
    },
  };
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Oltin', item: base + '/' },
    { '@type': 'ListItem', position: 2, name: `${p.type}s`, item: `${base}/#/${/Villa|Mansion/.test(p.type) ? 'villas' : 'penthouses'}` },
    { '@type': 'ListItem', position: 3, name: p.title, item: url },
  ] };
  fs.writeFileSync(
    new URL(`h/${p.id}.html`, pub),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Oltin">
<meta property="og:title" content="${esc(`${p.title} — ${usd(p.price)} · Oltin`)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(abs(photoUrl(p.photos[0], 1200)))}">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1d3b2f">
<link rel="preconnect" href="https://images.unsplash.com">
<link rel="icon" href="/icon.svg">
<style>${css}</style>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<script type="application/ld+json">${JSON.stringify(crumbs)}</script>
</head><body>
<header class="top"><a class="logo" href="/">Oltin</a><a class="btn o" href="${BOT}?start=want_${p.id}">Telegram</a></header>
<section class="hero"><img src="${esc(photos[0])}" alt="${esc(p.title)}, ${esc(p.type)} in ${esc(p.district)}, Tashkent" fetchpriority="high">
<div class="t"><div class="k">${esc(p.type)} · ${esc(p.district)}, Tashkent</div><h1>${esc(p.title)}</h1><div class="price">${usd(p.price)}</div></div></section>
<main>
<div class="cta"><a class="btn" href="${full}">Open the 3D tour →</a><a class="btn o" href="${full}">Book a private viewing</a><a class="btn o" href="${BOT}?start=want_${p.id}">Ask in Telegram</a></div>
<div class="facts"><div><b>${p.area.toLocaleString('en-US')} m²</b><span>Living area</span></div>${p.plot ? `<div><b>${p.plot.toLocaleString('en-US')} m²</b><span>Plot</span></div>` : ''}<div><b>${p.beds}</b><span>Bedrooms</span></div><div><b>${p.baths}</b><span>Bathrooms</span></div>${p.levels ? `<div><b>${p.levels}</b><span>Levels</span></div>` : ''}${p.year ? `<div><b>${p.year}</b><span>Year</span></div>` : ''}</div>
<p>${esc(p.description)}</p>
${(p.features || []).length ? `<h2>Features</h2><ul class="f">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
${video ? `<h2>Video tour</h2><video src="${video}" controls playsinline preload="none" poster="${esc(VIDEO_TOURS.includes(p.id) && !FLY_VIDEOS[p.id] ? `/video/${p.id}.jpg` : photos[0])}"></video>` : ''}
<h2>Photos</h2><div class="gal">${photos.map((u, i) => `<img src="${esc(u)}" alt="${esc(p.title)}, photo ${i + 1}" loading="lazy">`).join('')}</div>
<h2>More homes in Tashkent</h2><div class="more">${others.map((o) => `<a href="/h/${o.id}.html"><img src="${esc(abs(photoUrl(o.photos[0], 700)))}" alt="${esc(o.title)}" loading="lazy"><p><b>${esc(o.title)}</b><br>${esc(o.type)} · ${esc(o.district)} · ${usd(o.price)}</p></a>`).join('')}</div>
</main>
<footer>Oltin Residences · luxury homes in Tashkent · <a href="/">oltin</a> · Listings are illustrative.</footer>
</body></html>
`,
  );
}
if (base) {
  const now = new Date().toISOString().slice(0, 10);
  const urls = [['/', '1.0'], ...PROPERTIES.map((p) => [`/h/${p.id}.html`, '0.8'])];
  fs.writeFileSync(new URL('sitemap.xml', pub), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, pr]) => `  <url><loc>${base}${u}</loc><lastmod>${now}</lastmod><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(new URL('robots.txt', pub), `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`);
}
console.log(`share pages: ${PROPERTIES.length}${base ? ', sitemap.xml, robots.txt' : ' (set SITE.url in src/data.js for absolute links and a sitemap)'}`);
