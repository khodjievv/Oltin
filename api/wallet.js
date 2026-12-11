// POST /api/wallet  (Authorization: Bearer <Firebase ID token>)
//   { action: 'topup', amount }  →  adds so'm to the signed-in owner's balance  →  { balance }
//   { action: 'pay', id }        →  takes the plan price from the balance and puts the listing live  →  { balance, expires }
// The balance lives in Firestore wallets/{uid} (owners can read it, nobody can write it from the browser),
// with every change recorded in wallets/{uid}/tx.
//
// Top-ups: Payme and Click are not connected yet, so a top-up is made with the demo card and is demo money.
// Set the Vercel environment variable DEMO_TOPUP=off to close demo top-ups once real payments are wired in.
import { admin, body, reply } from './_otp.js';
import { getWallet, payListing, topup } from './_wallet.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return reply(res, 503, { error: 'not-configured' });
  const { auth } = admin();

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

  try {
    if (b.action === 'get') return reply(res, 200, await getWallet(who.uid));
    if (b.action === 'topup') return reply(res, 200, { balance: await topup(who.uid, b.amount, 'site') });
    if (b.action === 'pay') return reply(res, 200, await payListing(who.uid, String(b.id || ''), 'site'));
    return reply(res, 400, { error: 'bad-request' });
  } catch (e) {
    if (e.status) return reply(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error('wallet', e.message);
    return reply(res, 500, { error: 'failed' });
  }
}
