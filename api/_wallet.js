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
export const demoTopupOpen = () => process.env.DEMO_TOPUP !== 'off';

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
    tx.update(listingRef, { status: 'live', expires, paidAt: now, paid: plan.price });
    return { balance: balance - plan.price, expires };
  });
}
