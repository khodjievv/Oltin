// Numbers for the admins: /stats and /report in the bot, and the morning report the cron sends at 8:00 Tashkent time.
import { PROPERTIES } from '../src/data.js';
import { admin } from './_otp.js';
import { SITE, esc } from './_notify.js';
import { tashDate } from './_bot-text.js';

const DAY = 864e5;
const n = (v) => Math.round(v).toLocaleString('en-US').replace(/,/g, ' ');
const safe = (p, d) => p.catch((e) => (console.error('report', e.message), d));

async function leadsSince(ms) {
  const snap = await admin().db.collection('leads').where('created', '>=', ms).orderBy('created', 'desc').limit(500).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function newUsersSince(ms) {
  let count = 0, verified = 0, token;
  do {
    const page = await admin().auth.listUsers(1000, token);
    for (const u of page.users) if (Date.parse(u.metadata.creationTime) >= ms) (count++, u.emailVerified && verified++);
    token = page.pageToken;
  } while (token);
  return { count, verified };
}
const homeTitle = (id) => PROPERTIES.find((p) => p.id === id)?.title || id;
function byVia(list) {
  const v = { site: 0, telegram: 0, assistant: 0 };
  for (const l of list) v[l.via === 'telegram' ? 'telegram' : l.via === 'assistant' ? 'assistant' : 'site']++;
  return `🌐 ${v.site} site · 🤖 ${v.telegram} bot${v.assistant ? ` · 💬 ${v.assistant} assistant` : ''}`;
}
async function topViewed(limit = 3) {
  const snap = await admin().db.collection('stats').orderBy('views', 'desc').limit(limit).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function listingTitle(id) {
  if (!id.startsWith('o-')) return homeTitle(id);
  const d = await admin().db.collection('listings').doc(id.slice(2)).get().catch(() => null);
  return d?.exists ? d.data().title : id;
}

/** a short snapshot for /stats */
export async function quickStats() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return 'Firebase is not connected (FIREBASE_SERVICE_ACCOUNT).';
  const now = Date.now();
  const { db } = admin();
  const [week, open, live, chats, users] = await Promise.all([
    safe(leadsSince(now - 7 * DAY), []),
    safe(db.collection('leads').where('status', '==', 'new').count().get().then((r) => r.data().count), '?'),
    safe(db.collection('listings').where('status', '==', 'live').get().then((s) => s.docs.filter((d) => (d.data().expires || 0) > now).length), '?'),
    safe(db.collection('tg_chats').where('updated', '>=', now - DAY).count().get().then((r) => r.data().count), '?'),
    safe(newUsersSince(now - 7 * DAY), { count: '?', verified: '?' }),
  ]);
  const day = week.filter((l) => l.created >= now - DAY);
  return [
    '📊 <b>Oltin right now</b>',
    '',
    `<b>Requests</b> today: ${day.length} (${byVia(day)})`,
    `<b>Requests</b> this week: ${week.length}`,
    `<b>Still new</b> (no one called yet): ${open}`,
    `<b>Owner listings live:</b> ${live}`,
    `<b>Bot chats</b> in the last 24 h: ${chats}`,
    `<b>New accounts</b> this week: ${users.count} (${users.verified} with a confirmed email)`,
    '',
    `/leads to handle the new ones · <a href="${SITE()}/#/admin">admin panel</a>`,
  ].join('\n');
}

/** the morning report: yesterday in numbers and today's viewings */
export async function morningReport() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return 'Firebase is not connected (FIREBASE_SERVICE_ACCOUNT).';
  const now = Date.now();
  const today = tashDate(now);
  const { db } = admin();
  // "yesterday" in Tashkent: from 00:00 to 24:00 local time
  const start = Date.parse(tashDate(now - DAY) + 'T00:00:00+05:00');
  const end = start + DAY;
  const [recent, todays, users, chats, open, top, topups] = await Promise.all([
    safe(leadsSince(start), []),
    safe(db.collection('leads').where('date', '==', today).limit(50).get().then((s) => s.docs.map((d) => d.data())), []),
    safe(newUsersSince(start), { count: 0, verified: 0 }),
    safe(db.collection('tg_chats').where('updated', '>=', start).count().get().then((r) => r.data().count), '?'),
    safe(db.collection('leads').where('status', '==', 'new').count().get().then((r) => r.data().count), '?'),
    safe(topViewed(3), []),
    safe(db.collectionGroup('tx').where('at', '>=', start).where('at', '<', end).get().then((s) => s.docs.map((d) => d.data())), null),
  ]);
  const y = recent.filter((l) => l.created < end);
  const viewings = todays.filter((l) => l.time && l.status !== 'done').sort((a, b) => a.time.localeCompare(b.time));
  const tops = await Promise.all(top.map(async (t) => `${esc(await listingTitle(t.id))}: 👁 ${n(t.views || 0)} · ❤️ ${n(t.likes || 0)}`));
  const money = topups ? topups.filter((t) => t.type === 'topup').reduce((a, t) => a + t.amount, 0) : null;
  const plans = topups ? topups.filter((t) => t.type === 'plan').length : null;
  return [
    `☀️ <b>Good morning! Oltin, ${today}</b>`,
    '',
    `<b>Yesterday</b>`,
    `• Requests: <b>${y.length}</b>${y.length ? ` (${byVia(y)})` : ''}`,
    `• New accounts: <b>${users.count}</b> (${users.verified} confirmed email)`,
    `• Bot conversations: <b>${chats}</b>`,
    money !== null ? `• Top-ups: <b>${n(money)} so‘m</b> · plans paid: <b>${plans}</b>` : '',
    `• Requests still waiting for a call: <b>${open}</b>`,
    '',
    viewings.length ? `<b>Today's viewings (${viewings.length})</b>` : '<b>No viewings booked for today.</b>',
    ...viewings.map((l) => `• ${esc(l.time)} · ${esc(homeTitle(l.property))} · ${esc(l.name || '')} ${esc(l.phone || '')}`),
    tops.length ? '' : '',
    tops.length ? '<b>Most viewed listings</b>' : '',
    ...tops.map((t) => `• ${t}`),
    '',
    `/leads · <a href="${SITE()}/#/admin">admin panel</a>`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}
