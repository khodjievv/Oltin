// Every morning at 8:00 Tashkent time (vercel.json "crons"), Vercel opens this address. It:
//   1. sends the admins the morning report (yesterday in numbers, today's viewings)
//   2. reminds clients of today's viewing in their Telegram chat
//   3. follows up once with bot clients who looked closely at a home 1-4 days ago and did not book it
//   4. on Mondays, emails the weekly homes letter to accounts with a confirmed email (with a one-click unsubscribe)
// Set CRON_SECRET in Vercel so only Vercel can start it. ?key=<TELEGRAM_WEBHOOK_SECRET>&only=report|remind|follow|digest runs one part by hand.
import { PROPERTIES, photoUrl } from '../src/data.js';
import { BLOCKED, admin, mailKey, reply, sendHtml, sha } from './_otp.js';
import { SITE, esc, notifyAdmins, tg } from './_notify.js';
import { X, tashDate } from './_bot-text.js';
import { morningReport } from './_report.js';

export const config = { maxDuration: 60 };
const DAY = 864e5;
const env = (k) => (process.env[k] || '').trim();

function allowed(req, q) {
  const secret = env('CRON_SECRET');
  if (secret) return req.headers.authorization === `Bearer ${secret}` || (env('TELEGRAM_WEBHOOK_SECRET') && q.get('key') === env('TELEGRAM_WEBHOOK_SECRET'));
  return /vercel-cron/i.test(req.headers['user-agent'] || '') || (env('TELEGRAM_WEBHOOK_SECRET') && q.get('key') === env('TELEGRAM_WEBHOOK_SECRET'));
}
const homeOf = (id) => PROPERTIES.find((p) => p.id === id);
const abs = (u) => (u.startsWith('http') ? u : SITE() + u);

async function remind() {
  const { db } = admin();
  const today = tashDate();
  const snap = await db.collection('leads').where('date', '==', today).limit(100).get();
  let sent = 0;
  for (const d of snap.docs) {
    const l = d.data();
    if (!l.time || l.reminded || l.status === 'done') continue;
    // the client's chat: the bot's own bookings carry it; a website booking finds it by the signed-in email
    let chats = l.chat ? [String(l.chat)] : [];
    if (!chats.length && l.email) chats = (await db.collection('tg_chats').where('email', '==', l.email).limit(3).get()).docs.map((c) => c.id);
    for (const chat of chats) {
      const lang = X[l.lang] ? l.lang : 'en';
      const r = await tg('sendMessage', { chat_id: chat, text: X[lang].remind(esc(homeOf(l.property)?.title || 'your home'), l.time), parse_mode: 'HTML' });
      if (r.ok) sent++;
    }
    await d.ref.update({ reminded: Date.now() });
  }
  return sent;
}

async function followUps() {
  const { db } = admin();
  const now = Date.now();
  const snap = await db.collection('tg_chats').where('updated', '>=', now - 5 * DAY).limit(500).get();
  let sent = 0;
  for (const d of snap.docs) {
    const s = d.data();
    const i = s.interest;
    if (!i || s.noFollow || (s.booked || []).includes(i.id) || (s.followed || {})[i.id]) continue;
    if (i.at > now - DAY || i.at < now - 4 * DAY) continue; // a day to think, and not after four
    if ((s.lastFollow || 0) > now - 3 * DAY) continue;
    const p = homeOf(i.id);
    if (!p) continue;
    const lang = X[s.lang] ? s.lang : 'en';
    const x = X[lang];
    const caption = x.follow(esc(p.title));
    const markup = { inline_keyboard: [[{ text: { en: '📅 Book a viewing', ru: '📅 Записаться', uz: '📅 Ko‘rishga yozilish' }[lang], callback_data: `want:${p.id}`.slice(0, 64) }], [{ text: x.stopFollow, callback_data: 'nf' }]] };
    let r = await tg('sendPhoto', { chat_id: d.id, photo: abs(photoUrl(p.photos?.[0] || '', 1200)), caption, parse_mode: 'HTML', reply_markup: markup });
    if (!r.ok) r = await tg('sendMessage', { chat_id: d.id, text: caption, parse_mode: 'HTML', reply_markup: markup });
    await d.ref.update({ [`followed.${i.id}`]: now, lastFollow: now }).catch(() => {});
    if (r.ok) sent++;
  }
  return sent;
}

// ---------------------------------------------------------------- the weekly homes letter
const MAIL = {
  en: { subject: 'This week at Oltin: homes picked for you', h: 'Homes worth a look this week', p: 'A few of the most loved homes on Oltin right now. Walk through any of them in 3D, or book a viewing in one tap.', see: 'See it in 3D', more: 'All homes', bot: 'Ask our assistant on Telegram', foot: 'You get this because you have an Oltin account.', un: 'Unsubscribe' },
  ru: { subject: 'Эта неделя в Oltin: дома для вас', h: 'Дома, которые стоит увидеть', p: 'Несколько самых популярных домов Oltin. Пройдитесь по любому в 3D или запишитесь на просмотр в одно касание.', see: 'Смотреть в 3D', more: 'Все дома', bot: 'Спросить помощника в Telegram', foot: 'Вы получили это письмо, потому что у вас есть аккаунт Oltin.', un: 'Отписаться' },
  uz: { subject: 'Oltinda bu hafta: siz uchun uylar', h: 'Bu hafta ko‘rishga arziydigan uylar', p: 'Oltindagi eng sevimli uylardan bir nechtasi. Istalganini 3D da ko‘ring yoki bir bosishda ko‘rishga yoziling.', see: '3D da ko‘rish', more: 'Barcha uylar', bot: 'Telegramdagi yordamchidan so‘rash', foot: 'Sizda Oltin akkaunti borligi uchun bu xatni oldingiz.', un: 'Obunadan chiqish' },
};
async function pickHomes(week) {
  // the most viewed homes, then the featured ones; a different mix each week
  const { db } = admin();
  const top = await db.collection('stats').orderBy('views', 'desc').limit(10).get().then((s) => s.docs.map((d) => d.id)).catch(() => []);
  const pool = [...new Set([...top.filter((id) => homeOf(id)), ...PROPERTIES.filter((p) => p.featured).map((p) => p.id), ...PROPERTIES.map((p) => p.id)])];
  const start = (week * 3) % Math.max(1, pool.length);
  return [...pool.slice(start), ...pool.slice(0, start)].slice(0, 3).map(homeOf);
}
function letter(lang, homes, email) {
  const m = MAIL[lang];
  const unsub = `${SITE()}/api/site?a=unsub&e=${encodeURIComponent(email)}&k=${mailKey(email)}`;
  const utm = 'utm_source=email&utm_medium=weekly&utm_campaign=homes';
  const card = (p) => `<tr><td style="padding:0 0 22px">
      <a href="${SITE()}/h/${p.id}.html?${utm}" style="text-decoration:none;color:#22281f">
      <img src="${esc(abs(photoUrl(p.photos?.[0] || '', 1000)))}" width="520" alt="${esc(p.title)}" style="display:block;width:100%;max-width:520px;height:auto;border-radius:14px">
      <p style="margin:12px 0 2px;font:12px Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#7d786b">${esc(p.district)} · ${esc(p.type)}</p>
      <p style="margin:0;font:italic 24px Georgia,serif;color:#1d3b2f">${esc(p.title)}</p>
      <p style="margin:4px 0 10px;font:15px Arial,sans-serif">$${p.price.toLocaleString('en-US')} · ${p.area} m² · ${p.beds} 🛏</p>
      <span style="display:inline-block;padding:10px 18px;border-radius:30px;background:#1d3b2f;color:#fff;font:13px Arial,sans-serif">${m.see} →</span></a></td></tr>`;
  const html = `<div style="background:#efe9df;padding:24px 12px"><table role="presentation" width="100%" style="max-width:560px;margin:auto;background:#f7f3ec;border-radius:18px;padding:28px 20px;color:#22281f"><tbody>
    <tr><td style="padding:0 0 18px"><p style="font:italic 30px Georgia,serif;color:#1d3b2f;margin:0">Oltin</p>
      <h1 style="font:500 22px Arial,sans-serif;margin:16px 0 8px">${m.h}</h1><p style="font:15px/1.5 Arial,sans-serif;margin:0;color:#4a4a3f">${m.p}</p></td></tr>
    ${homes.map(card).join('')}
    <tr><td style="font:14px Arial,sans-serif;padding:6px 0 0"><a href="${SITE()}/?${utm}#residences" style="color:#1d3b2f">${m.more}</a> · <a href="https://t.me/OltinAssistantBot?start=email" style="color:#1d3b2f">${m.bot}</a></td></tr>
    <tr><td style="font:12px Arial,sans-serif;color:#7d786b;padding:22px 0 0">${m.foot} <a href="${unsub}" style="color:#7d786b">${m.un}</a></td></tr>
  </tbody></table></div>`;
  const text = `${m.h}\n\n${homes.map((p) => `${p.title} — $${p.price.toLocaleString('en-US')}\n${SITE()}/h/${p.id}.html`).join('\n\n')}\n\n${m.un}: ${unsub}`;
  return { subject: m.subject, html, text, unsub };
}
async function digest(max = 300) {
  if (!env('GMAIL_USER') || !env('GMAIL_APP_PASSWORD')) return 'email not set up';
  const { db, auth } = admin();
  const now = Date.now();
  const week = Math.floor(now / (7 * DAY));
  const homes = (await pickHomes(week)).filter(Boolean);
  const people = [];
  let token;
  do {
    const page = await auth.listUsers(1000, token);
    for (const u of page.users) if (u.email && u.emailVerified && !u.disabled && !BLOCKED.has(u.email)) people.push(u);
    token = page.pageToken;
  } while (token);
  // the bot knows some people's language; everyone else gets Russian / Uzbek / English from their account language if any
  const langs = new Map();
  const chats = await db.collection('tg_chats').where('email', '>', '').limit(1000).get().catch(() => ({ docs: [] }));
  chats.docs.forEach((c) => langs.set(c.data().email, c.data().lang));
  let sent = 0;
  for (const u of people) {
    if (sent >= max) break; // Gmail sends about 500 a day; the rest go next week
    const ref = db.collection('mail_prefs').doc(sha(u.email));
    const pref = (await ref.get()).data() || {};
    if (pref.off || (pref.last || 0) > now - 6 * DAY) continue;
    const lang = X[langs.get(u.email)] ? langs.get(u.email) : 'ru';
    const l = letter(lang, homes, u.email);
    try {
      await sendHtml(u.email, l.subject, l.html, l.text, { 'List-Unsubscribe': `<${l.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
      await ref.set({ last: now }, { merge: true });
      sent++;
    } catch (e) {
      console.error('digest', e.message);
      if (/limit|quota|421|454|550 5\.4\.5/i.test(e.message)) break;
    }
  }
  return sent;
}

export default async function handler(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  if (!allowed(req, q)) return reply(res, 403, { error: 'forbidden' });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return reply(res, 503, { error: 'not-configured' });
  const only = q.get('only');
  const out = {};
  const run = async (name, f) => {
    if (only && only !== name) return;
    try {
      out[name] = await f();
    } catch (e) {
      console.error('cron', name, e.message);
      out[name] = 'failed: ' + e.message;
    }
  };
  await run('report', async () => notifyAdmins(await morningReport()));
  await run('remind', remind);
  await run('follow', followUps);
  const monday = new Date(Date.now() + 5 * 3600e3).getUTCDay() === 1;
  if (monday || only === 'digest') await run('digest', () => digest());
  return reply(res, 200, out);
}
