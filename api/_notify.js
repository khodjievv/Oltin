// Messages to the admins' Telegram: the chat in TELEGRAM_ADMIN_CHAT, plus every chat where an admin account
// signed in to the bot with /login (tg_chats with admin: true). Used by the bot, the website's forms and the morning report.
import { admin } from './_otp.js';

const env = (k, d = '') => (process.env[k] || d).trim();
export const SITE = () => env('SITE_URL', 'https://oltin-rose.vercel.app').replace(/\/$/, '');
export const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export async function tg(method, payload) {
  if (!env('TELEGRAM_BOT_TOKEN')) return { ok: false, description: 'no bot token' };
  const r = await fetch(`https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error('telegram', method, j.description || r.status);
  return j;
}

/** every chat that should get admin news */
export async function adminChats() {
  const set = new Set();
  const fixed = env('TELEGRAM_ADMIN_CHAT');
  if (fixed) fixed.split(/[,\s]+/).filter(Boolean).forEach((c) => set.add(c));
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const snap = await admin().db.collection('tg_chats').where('admin', '==', true).limit(50).get();
      snap.docs.forEach((d) => set.add(d.id));
    } catch (e) {
      console.error('admin chats', e.message);
    }
  }
  return [...set];
}

export async function notifyAdmins(html, extra = {}) {
  const chats = await adminChats();
  if (!chats.length) console.warn('no admin chat: set TELEGRAM_ADMIN_CHAT or /login in the bot with an admin account');
  await Promise.all(chats.map((chat_id) => tg('sendMessage', { chat_id, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...extra })));
  return chats.length;
}

/** status buttons under a lead, the same statuses as the admin panel */
export const leadButtons = (id) => ({
  inline_keyboard: [[
    { text: '📞 Called', callback_data: `ls:${id}:called` },
    { text: '📅 Booked', callback_data: `ls:${id}:booked` },
    { text: '✅ Done', callback_data: `ls:${id}:done` },
  ]],
});

const KIND = { viewing: '🏡 Viewing request', callback: '📞 Call-back request', assistant: '💬 From the site assistant' };
const VIA = { telegram: 'Telegram bot', site: 'Website', assistant: 'Website assistant' };
/** one lead, as the admins see it */
export function leadText(d, home) {
  const tme = d.tg ? (d.tg.username ? `@${esc(d.tg.username)}` : `<a href="tg://user?id=${d.tg.id}">${esc(d.name || 'open chat')}</a>`) : '';
  return [
    `<b>${KIND[d.kind] || '📨 New request'}</b> · ${VIA[d.via] || 'Website'}`,
    `<b>Name:</b> ${esc(d.name || '—')}`,
    `<b>Phone:</b> ${esc(d.phone || '—')}`,
    d.email ? `<b>Email:</b> ${esc(d.email)}` : '',
    tme ? `<b>Telegram:</b> ${tme}` : '',
    home ? `<b>Home:</b> <a href="${esc(home.url)}">${esc(home.title)}</a>` : d.property ? `<b>Home:</b> ${esc(d.property)}` : '',
    d.date || d.time ? `<b>When:</b> ${esc([d.date, d.time].filter(Boolean).join(' '))}` : '',
    d.topic ? `<b>Topic:</b> ${esc(d.topic)}` : '',
    d.wish ? `<b>Looking for:</b> ${esc(d.wish)}` : '',
    d.message ? `<b>Message:</b> ${esc(d.message)}` : '',
    d.lang ? `<b>Language:</b> ${esc(d.lang)}` : '',
  ].filter(Boolean).join('\n');
}
