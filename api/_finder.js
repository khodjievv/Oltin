// The site's home-finder brain (from src/concierge.js), without the chat window, for the server.
// The Telegram bot uses it when no AI is available, so the bot always works for free.
import { UZS_RATE } from '../src/data.js';

// words that point to each type, area and feature, in all three languages
export const TYPE_WORDS = {
  Villa: /villa|вилл|dacha|дач|hovli|cottage|коттедж/i,
  Penthouse: /pent|пентх|sky|небоскр|tower|башн|osmon/i,
  Mansion: /mansion|estate|особняк|поместь|усадьб|qasr|saroy|palace|двор(е|ц)/i,
  'Sky Apartment': /apartment|flat|квартир|апартам|kvartira/i,
};
export const AREA_WORDS = {
  Mirabad: /mirabad|мирабад/i, 'Mirzo Ulugbek': /ulugbek|ulug‘bek|улугбек/i, Qibray: /qibray|кибрай|қибрай/i,
  Shaykhantahur: /shay?kh?antah?ur|шайхантахур/i, 'Tashkent City': /tashkent city|ташкент сити|toshkent siti|city centre|center|центр|markaz/i,
  Yakkasaray: /yakkasaray|яккасарай/i, Yunusabad: /yunus?obod|yunusabad|юнусабад/i,
  'Tashkent Region': /chorvoq|charvak|чарвак|chimgan|чимган|region|область|viloyat|out of town|за город|shahar tashqari/i,
};
export const FEATURES = [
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

/** rank homes against what the client wants (same scoring as the site's assistant) */
export function rank(homes, w) {
  return homes
    .map((p) => {
      let score = 0;
      const feats = (p.features || []).join(' ') + ' ' + (p.description || '');
      if (w.type) {
        const near = (w.type === 'Penthouse' && p.type === 'Sky Apartment') || (w.type === 'Sky Apartment' && p.type === 'Penthouse') || (w.type === 'Villa' && p.type === 'Mansion') || (w.type === 'Mansion' && p.type === 'Villa');
        score += p.type === w.type ? 4 : near ? 1.5 : -3;
      }
      if (w.max) score += p.price <= w.max ? 3 : -Math.min(6, ((p.price - w.max) / w.max) * 8);
      if (w.min) score += p.price >= w.min ? 2 : -3;
      if (w.beds) score += p.beds >= w.beds ? 2 : -(w.beds - p.beds) * 1.2;
      if (w.area) score += p.district === w.area ? 3 : -0.5;
      for (const k of w.feats || []) {
        const f = FEATURES.find((x) => x[0] === k);
        if ((f && f[2].test(feats)) || (k === 'mountain' && p.mountains)) score += 1.6;
      }
      if (w.big) score += p.area / 600;
      if (p.featured) score += 0.2;
      return { p, score };
    })
    .sort((a, b) => b.score - a.score);
}
