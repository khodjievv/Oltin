// Listing photos, kept in the free Firestore database (Firebase Storage needs a paid plan).
//   GET  /api/photo?id=<photo id>                                    →  the JPEG (cached for a year)
//   POST /api/photo  (Authorization: Bearer <Firebase ID token>)
//     { action: 'put', listing, n, data }  data = base64 JPEG, under 700 KB  →  { url, id }
//     { action: 'delete', listing }        →  removes the owner's photos of that listing
// Each photo is one document in "photos" (only this server reads or writes it; the rules give the browser no access).
import { admin, body, reply } from './_otp.js';

const MAX_BYTES = 700 * 1024; // a Firestore document holds up to 1 MiB
const MAX_PHOTOS = 25;
const okId = (s) => typeof s === 'string' && /^[A-Za-z0-9]{10,40}$/.test(s);
const photoId = (uid, listing, n) => `${uid}_${listing}_${String(n).padStart(2, '0')}`;

export default async function handler(req, res) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return reply(res, 503, { error: 'not-configured' });
  const { auth, db } = admin();
  const col = db.collection('photos');

  if (req.method === 'GET') {
    const id = String(req.query?.id || new URL(req.url, 'http://x').searchParams.get('id') || '');
    if (!/^[A-Za-z0-9_]{20,100}$/.test(id)) return reply(res, 400, { error: 'bad-id' });
    const d = await col.doc(id).get();
    if (!d.exists) return reply(res, 404, { error: 'not-found' });
    const buf = Buffer.from(d.data().data);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.end(buf);
  }
  if (req.method !== 'POST') return reply(res, 405, { error: 'method' });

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
  if (!okId(b.listing)) return reply(res, 400, { error: 'bad-listing' });

  try {
    if (b.action === 'put') {
      const n = Number(b.n);
      if (!Number.isInteger(n) || n < 0 || n >= MAX_PHOTOS) return reply(res, 400, { error: 'bad-n' });
      const buf = Buffer.from(String(b.data || ''), 'base64');
      // must be a JPEG (starts FF D8 FF) and small enough
      if (buf.length < 100 || buf.length > MAX_BYTES || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return reply(res, 400, { error: 'bad-photo' });
      // a listing that already exists can only get photos from its owner
      const l = await db.collection('listings').doc(b.listing).get();
      if (l.exists && l.data().uid !== who.uid) return reply(res, 403, { error: 'not-owner' });
      const id = photoId(who.uid, b.listing, n);
      await col.doc(id).set({ uid: who.uid, listing: b.listing, n, data: buf, at: Date.now() });
      return reply(res, 200, { id, url: `/api/photo?id=${id}` });
    }
    if (b.action === 'delete') {
      const snap = await col.where('uid', '==', who.uid).where('listing', '==', b.listing).get();
      await Promise.all(snap.docs.map((d) => d.ref.delete()));
      return reply(res, 200, { ok: true, removed: snap.size });
    }
    return reply(res, 400, { error: 'bad-action' });
  } catch (e) {
    console.error('photo', e);
    return reply(res, 500, { error: 'failed' });
  }
}
