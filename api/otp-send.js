// POST /api/otp-send  { email, lang }  →  emails a 6-digit sign-in code
// Only a salted hash of the code is stored (Firestore "otp" collection, which visitors cannot read).
import { FieldValue } from 'firebase-admin/firestore';
import { BLOCKED, CODE_TTL, IP_LIMIT, RESEND_GAP, admin, body, cleanEmail, configured, hashCode, ipOf, newCode, reply, sendMail, sha, validEmail } from './_otp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
  if (!configured()) return reply(res, 503, { error: 'not-configured' });
  let email, lang;
  try {
    const b = await body(req);
    email = cleanEmail(b.email);
    lang = ['en', 'ru', 'uz'].includes(b.lang) ? b.lang : 'en';
  } catch {
    return reply(res, 400, { error: 'bad-request' });
  }
  if (!validEmail(email) || BLOCKED.has(email)) return reply(res, 400, { error: 'bad-email' });

  const { db, pepper } = admin();
  const now = Date.now();
  const ipRef = db.collection('otp_ip').doc(sha(ipOf(req)));
  const ref = db.collection('otp').doc(sha(email));
  try {
    const code = newCode();
    await db.runTransaction(async (tx) => {
      const [ipDoc, doc] = await Promise.all([tx.get(ipRef), tx.get(ref)]);
      const ip = ipDoc.exists && ipDoc.data().hour > now - 3600_000 ? ipDoc.data() : { hour: now, n: 0 };
      if (ip.n >= IP_LIMIT) throw Object.assign(new Error('ip'), { status: 429, wait: Math.ceil((ip.hour + 3600_000 - now) / 1000) });
      if (doc.exists && doc.data().sent > now - RESEND_GAP) throw Object.assign(new Error('soon'), { status: 429, wait: Math.ceil((doc.data().sent + RESEND_GAP - now) / 1000) });
      tx.set(ipRef, { hour: ip.hour, n: ip.n + 1 });
      tx.set(ref, { h: hashCode(pepper, email, code), exp: now + CODE_TTL, sent: now, tries: 0 });
    });
    try {
      await sendMail(email, code, lang);
    } catch (e) {
      // the email never left: forget the code and give the try back, so the visitor is not made to wait
      await Promise.allSettled([ref.delete(), ipRef.update({ n: FieldValue.increment(-1) })]);
      throw e;
    }
    return reply(res, 200, { ok: true, ttl: CODE_TTL / 1000 });
  } catch (e) {
    if (e.status === 429) return reply(res, 429, { error: 'too-many', wait: e.wait });
    console.error('otp-send', e.message);
    return reply(res, 500, { error: 'send-failed' });
  }
}
