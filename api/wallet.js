// POST /api/wallet  (Authorization: Bearer <Firebase ID token>)
//   { action: 'topup', amount }  →  adds so'm to the signed-in owner's balance  →  { balance }
//   { action: 'pay', id }        →  takes the plan price from the balance and puts the listing live  →  { balance, expires }
// The balance lives in Firestore wallets/{uid} (owners can read it, nobody can write it from the browser),
// with every change recorded in wallets/{uid}/tx.
//
// Top-ups: Payme and Click are not connected yet, so a top-up is made with the demo card and is demo money.
// Set the Vercel environment variable DEMO_TOPUP=off to close demo top-ups once real payments are wired in.
import { admin, body, reply } from './_otp.js';

const DAY = 864e5;
const PLANS = {
  free: { price: 0, days: 0 }, // no time limit, but 5 photos, a small card and the last place
  pro: { price: 199000, days: 30 },
  proplus: { price: 250000, days: 30 },
};
const TOPUP_MIN = 10_000;
const TOPUP_MAX = 50_000_000;
const BALANCE_MAX = 500_000_000;
const fail = (status, error, extra) => Object.assign(new Error(error), { status, extra });

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return reply(res, 503, { error: 'not-configured' });
  const { auth, db } = admin();

  let who;
  try {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    who = await auth.verifyIdToken(token);
  } catch {
    return reply(res, 401, { error: 'signed-out' });
  }
  if (!who.email_verified && !who.phone_number) return reply(res, 403, { error: 'not-verified' });

  let b;
  try {
    b = await body(req);
  } catch {
    return reply(res, 400, { error: 'bad-request' });
  }
  const walletRef = db.collection('wallets').doc(who.uid);
  const now = Date.now();

  try {
    if (b.action === 'get') {
      // read through the server, so the balance shows even before the database rules are published
      const [w, tx] = await Promise.all([walletRef.get(), walletRef.collection('tx').orderBy('at', 'desc').limit(20).get()]);
      return reply(res, 200, { balance: (w.exists && w.data().balance) || 0, tx: tx.docs.map((d) => d.data()) });
    }

    if (b.action === 'topup') {
      if (process.env.DEMO_TOPUP === 'off') throw fail(403, 'topup-off');
      const amount = Math.round(Number(b.amount));
      if (!Number.isFinite(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX) throw fail(400, 'bad-amount', { min: TOPUP_MIN, max: TOPUP_MAX });
      const balance = await db.runTransaction(async (tx) => {
        const w = await tx.get(walletRef);
        const next = (w.exists ? w.data().balance || 0 : 0) + amount;
        if (next > BALANCE_MAX) throw fail(400, 'too-much', { max: BALANCE_MAX });
        tx.set(walletRef, { balance: next, updated: now }, { merge: true });
        tx.create(walletRef.collection('tx').doc(), { type: 'topup', amount, method: 'demo-card', at: now });
        return next;
      });
      return reply(res, 200, { balance });
    }

    if (b.action === 'pay') {
      const id = String(b.id || '');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw fail(400, 'bad-request');
      const listingRef = db.collection('listings').doc(id);
      const out = await db.runTransaction(async (tx) => {
        const [l, w] = await Promise.all([tx.get(listingRef), tx.get(walletRef)]);
        if (!l.exists || l.data().uid !== who.uid) throw fail(404, 'no-listing');
        const d = l.data();
        if (d.status === 'live' && (d.expires || 0) > now) throw fail(409, 'already-live');
        const plan = PLANS[d.plan];
        if (!plan) throw fail(400, 'bad-plan');
        if (d.plan === 'free') {
          const mine = await tx.get(db.collection('listings').where('uid', '==', who.uid).where('plan', '==', 'free').where('status', '==', 'live'));
          if (mine.docs.some((x) => x.id !== id && (x.data().expires || 0) > now)) throw fail(409, 'free-used');
        }
        const balance = w.exists ? w.data().balance || 0 : 0;
        if (balance < plan.price) throw fail(402, 'low-balance', { need: plan.price - balance });
        const expires = now + (plan.days || 36500) * DAY; // "forever" is a hundred years
        if (plan.price > 0) {
          tx.set(walletRef, { balance: balance - plan.price, updated: now }, { merge: true });
          tx.create(walletRef.collection('tx').doc(), { type: 'plan', amount: -plan.price, plan: d.plan, listing: id, at: now });
        }
        tx.update(listingRef, { status: 'live', expires, paidAt: now, paid: plan.price });
        return { balance: balance - plan.price, expires };
      });
      return reply(res, 200, out);
    }

    throw fail(400, 'bad-request');
  } catch (e) {
    if (e.status) return reply(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error('wallet', e.message);
    return reply(res, 500, { error: 'failed' });
  }
}
