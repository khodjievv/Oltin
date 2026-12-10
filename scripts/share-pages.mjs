// Writes a small preview page per home (public/h/<id>.html) so links shared in Telegram,
// WhatsApp or Instagram show that home's photo and title, then forward to the live page.
// Also writes sitemap.xml and robots.txt when SITE.url is set in src/data.js.
import fs from 'node:fs';
import { PROPERTIES, SITE, photoUrl } from '../src/data.js';

const pub = new URL('../public/', import.meta.url);
const base = (SITE.url || '').replace(/\/$/, '');
const abs = (u) => (u.startsWith('http') ? u : base + u);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const usd = (n) => '$' + n.toLocaleString('en-US');

for (const p of PROPERTIES) {
  fs.mkdirSync(new URL('h/', pub), { recursive: true });
  const title = `${p.title} — ${usd(p.price)} · Oltin`;
  const desc = `${p.type} in ${p.district} · ${p.area} m² · ${p.beds} bedrooms. ${p.description}`.slice(0, 280);
  const target = `/#/home/${p.id}`;
  fs.writeFileSync(
    new URL(`h/${p.id}.html`, pub),
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Oltin">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(abs(photoUrl(p.photos[0], 1200)))}">
${base ? `<meta property="og:url" content="${base}/h/${p.id}.html">\n<link rel="canonical" href="${base}${target}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${target}">
</head><body><script>location.replace(${JSON.stringify(target)})</script><a href="${target}">${esc(p.title)}</a></body></html>
`,
  );
}
if (base) {
  const urls = ['/', '/#/choose', '/#/penthouses', '/#/villas', '/#/lifestyle', ...PROPERTIES.map((p) => `/h/${p.id}.html`)];
  fs.writeFileSync(new URL('sitemap.xml', pub), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${base}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(new URL('robots.txt', pub), `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
}
console.log(`share pages: ${PROPERTIES.length}${base ? ', sitemap.xml, robots.txt' : ' (set SITE.url in src/data.js for absolute links and a sitemap)'}`);
