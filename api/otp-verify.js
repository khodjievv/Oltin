// POST /api/otp-verify  { email, code }  →  { token } (a Firebase custom token) when the code is right
// The account is found or created by email and marked verified: receiving the code proves the inbox.
import { BLOCKED, MAX_TRIES, admin, body, cleanEmail, configured, hashCode, reply, sameHash, sha, validEmail } from './_otp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (!configured()) return reply(res, 503, { error: 'not-configured' });
  let email, code;
  try {
    const b = await body(req);
    email = cleanEmail(b.email);
    code = String(b.code || '');
  } catch {
    return reply(res, 400, { error: 'bad-request' });
  }
  if (!validEmail(email) || BLOCKED.has(email) || !/^\d{6}$/.test(code)) return reply(res, 400, { error: 'bad-request' });

  const { db, auth, pepper } = admin();
  const ref = db.collection('otp').doc(sha(email));
  const now = Date.now();
  let ok = false;
  try {
    await db.runTransaction(async (tx) => {
      const doc = await tx.get(ref);
      if (!doc.exists) throw Object.assign(new Error('none'), { status: 410 });
      const d = doc.data();
      if (d.exp < now || d.tries >= MAX_TRIES) {
        tx.delete(ref);
        throw Object.assign(new Error('expired'), { status: 410 });
      }
      ok = sameHash(d.h, hashCode(pepper, email, code));
      if (ok) tx.delete(ref); // a code works once
      else tx.update(ref, { tries: d.tries + 1 });
    });
  } catch (e) {
    if (e.status === 410) return reply(res, 410, { error: 'expired' });
    console.error('otp-verify', e.message);
    return reply(res, 500, { error: 'failed' });
  }
  if (!ok) return reply(res, 401, { error: 'wrong' });

  try {
    let u;
    try {
      u = await auth.getUserByEmail(email);
      if (u.disabled) return reply(res, 403, { error: 'disabled' });
      if (!u.emailVerified) u = await auth.updateUser(u.uid, { emailVerified: true });
    } catch (e) {
      if (e.code !== 'auth/user-not-found') throw e;
      u = await auth.createUser({ email, emailVerified: true });
    }
    return reply(res, 200, { token: await auth.createCustomToken(u.uid) });
  } catch (e) {
    console.error('otp-verify token', e.message);
    return reply(res, 500, { error: 'failed' });
  }
}
