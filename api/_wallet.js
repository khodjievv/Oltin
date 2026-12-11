import crypto from 'node:crypto';
// The balance, shared by the website (api/wallet.js) and the Telegram bot: wallets/{uid} in Firestore,
// every change written to wallets/{uid}/tx. Only the server changes it.
import { admin } from './_otp.js';

export const DAY = 864e5;
export const PLANS = {
  free: { price: 0, days: 0 }, // no time limit, but 5 photos, a small card and the last place
  pro: { price: 199000, days: 30 },
  proplus: { price: 250000, days: 30 },
};
export const TOPUP_MIN = 10_000;
export const TOPUP_MAX = 50_000_000;
export const BALANCE_MAX = 500_000_000;
export const fail = (status, error, extra) => Object.assign(new Error(error), { status, extra });
// Real card payments go through Telegram's own payment form, connected in @BotFather → Payments.
// One token per provider (a test token contains ":TEST:"); the client picks one when there are several.
const PROVIDER_ENV = [['click', 'Click', 'TELEGRAM_PAYMENT_TOKEN_CLICK'], ['payme', 'Payme', 'TELEGRAM_PAYMENT_TOKEN_PAYME'], ['card', '💳 Card', 'TELEGRAM_PAYMENT_TOKEN']];
export const isTestToken = (t) => String(t).includes(':TEST:');
export const providers = () =>
  PROVIDER_ENV.map(([key, name, env]) => ({ key, name, token: (process.env[env] || '').trim() }))
    .filter((p) => /^\d+:(TEST|LIVE):\S+$/.test(p.token)) // a real provider token; "off" or anything else switches it off
    .map((p) => ({ ...p, test: isTestToken(p.token) }));
export const provider = (key) => providers().find((p) => p.key === key) || null;
export const payToken = () => providers()[0]?.token || '';
export const livePayments = () => providers().some((p) => !p.test);
// demo top-ups (the website's demo card) close by themselves once real payments are live:
// otherwise anyone could add free money that then pays for real listings
export const demoTopupOpen = () => process.env.DEMO_TOPUP !== 'off' && !livePayments();

export async function getWallet(uid, n = 20) {
  const ref = admin().db.collection('wallets').doc(uid);
  const [w, tx] = await Promise.all([ref.get(), ref.collection('tx').orderBy('at', 'desc').limit(n).get()]);
  return { balance: (w.exists && w.data().balance) || 0, tx: tx.docs.map((d) => d.data()) };
}

/** add money (demo card until Payme / Click are connected); `via` records where it was done: site or telegram */
export async function topup(uid, amount, via = 'site') {
  if (!demoTopupOpen()) throw fail(403, 'topup-off');
  amount = Math.round(Number(amount));
  if (!Number.isFinite(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) throw fail(400, 'bad-amount', { min: TOPUP_MIN, max: TOPUP_MAX });
  const { db } = admin();
  const ref = db.collection('wallets').doc(uid);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const w = await tx.get(ref);
    const next = (w.exists ? w.data().balance || 0 : 0) + amount;
    if (next > BALANCE_MAX) throw fail(400, 'too-much', { max: BALANCE_MAX });
    tx.set(ref, { balance: next, updated: now }, { merge: true });
    tx.create(ref.collection('tx').doc(), { type: 'topup', amount, method: 'demo-card', via, at: now });
    return next;
  });
}

/** pay for a listing's plan from the balance and put it live */
export async function payListing(uid, id, via = 'site') {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id || ''))) throw fail(400, 'bad-request');
  const { db } = admin();
  const listingRef = db.collection('listings').doc(id);
  const walletRef = db.collection('wallets').doc(uid);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const [l, w] = await Promise.all([tx.get(listingRef), tx.get(walletRef)]);
    if (!l.exists || l.data().uid !== uid) throw fail(404, 'no-listing');
    const d = l.data();
    if (d.status === 'live' && (d.expires || 0) > now) throw fail(409, 'already-live');
    const plan = PLANS[d.plan];
    if (!plan) throw fail(400, 'bad-plan');
    if (d.plan === 'free') {
      const mine = await tx.get(db.collection('listings').where('uid', '==', uid).where('plan', '==', 'free').where('status', '==', 'live'));
      if (mine.docs.some((x) => x.id !== id && (x.data().expires || 0) > now)) throw fail(409, 'free-used');
    }
    const balance = w.exists ? w.data().balance || 0 : 0;
    if (balance < plan.price) throw fail(402, 'low-balance', { need: plan.price - balance });
    const expires = now + (plan.days || 36500) * DAY; // "forever" is a hundred years
    if (plan.price > 0) {
      tx.set(walletRef, { balance: balance - plan.price, updated: now }, { merge: true });
      tx.create(walletRef.collection('tx').doc(), { type: 'plan', amount: -plan.price, plan: d.plan, listing: id, via, at: now });
    }
    tx.update(listingRef, { status: 'live', expires, paidAt: now, paid: plan.price, ...(d.plan === 'proplus' ? { model3d: 'queued' } : {}) });
    return { balance: balance - plan.price, expires };
  });
}

/**
 * Adds money that was really paid (or, for admins, test money). `ref` makes it count once:
 * the same payment id arriving twice (Telegram can resend an update) adds nothing the second time.
 */
export async function credit(uid, amount, { method, via, ref, by } = {}) {
  amount = Math.round(Number(amount));
  if (!uid || !Number.isFinite(amount) || amount < 1 || amount > TOPUP_MAX) throw fail(400, 'bad-amount', { min: 1, max: TOPUP_MAX });
  const { db } = admin();
  const ref0 = db.collection('wallets').doc(uid);
  const txRef = ref ? ref0.collection('tx').doc(String(ref).replace(/[^\w-]/g, '_').slice(0, 120)) : ref0.collection('tx').doc();
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const [w, seen] = await Promise.all([tx.get(ref0), tx.get(txRef)]);
    const bal = (w.exists ? w.data().balance || 0 : 0);
    if (seen.exists) return { balance: bal, duplicate: true };
    const next = bal + amount;
    if (next > BALANCE_MAX) throw fail(400, 'too-much', { max: BALANCE_MAX });
    tx.set(ref0, { balance: next, updated: now }, { merge: true });
    tx.create(txRef, { type: 'topup', amount, method, via, at: now, ...(ref ? { ref: String(ref) } : {}), ...(by ? { by } : {}) });
    return { balance: next, duplicate: false };
  });
}

// An invoice's payload says who is paying and how much, signed so that nobody can change it on the way.
const payKey = () => crypto.createHmac('sha256', process.env.TELEGRAM_WEBHOOK_SECRET || process.env.TELEGRAM_BOT_TOKEN || 'oltin').update('pay').digest();
const signPay = (body) => crypto.createHmac('sha256', payKey()).update(body).digest('base64url').slice(0, 22);
export function payPayload(uid, amount, prov) {
  const body = `t2|${uid}|${amount}|${Date.now().toString(36)}|${prov}`;
  return `${body}|${signPay(body)}`;
}
/** checks an invoice payload; returns { uid, amount, prov } or null */
export function readPayload(payload, maxAgeMs = 2 * DAY) {
  const parts = String(payload || '').split('|');
  if (parts.length !== 6 || parts[0] !== 't2') return null;
  const body = parts.slice(0, 5).join('|');
  const sig = signPay(body);
  if (sig.length !== parts[5].length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(parts[5]))) return null;
  const amount = Number(parts[2]);
  const at = parseInt(parts[3], 36);
  if (!Number.isInteger(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX || !(Date.now() - at < maxAgeMs)) return null;
  return { uid: parts[1], amount, prov: parts[4] };
}
