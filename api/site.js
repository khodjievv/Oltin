// Small website services in one function (Vercel's free plan allows only a few):
//   POST /api/site?a=lead     a viewing / call-back request: saved for the admin panel and sent to the admins' Telegram
//   POST /api/site?a=view     { id }               counts one view of a listing (once per visitor per day)
//   POST /api/site?a=like     { id, dev, on }      a like (no dislikes), once per device
//   GET  /api/site?a=stats&ids=a,b&dev=…          views and likes for several listings
//   POST /api/site?a=design   { prompt, lang }     the AI home designer: a picture of the dream home + the closest real homes
//   GET  /api/site?a=img&p=…&s=…&k=…              the designer's picture (signed link, so only designer requests make pictures)
//   GET  /api/site?a=unsub&e=…&k=…                 stop the weekly homes email
import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { PROPERTIES } from '../src/data.js';
import { admin, body, ipOf, mailKey, reply, sha } from './_otp.js';
import { leadButtons, leadText, notifyAdmins, SITE } from './_notify.js';
import { rank, understand } from './_finder.js';
import { makeImage } from './_image.js';

const LEAD_KEYS = ['kind', 'name', 'phone', 'email', 'topic', 'date', 'time', 'message', 'property', 'via', 'wish', 'homes', 'lang', 'page', 'at'];
const ID = /^[A-Za-z0-9_-]{1,70}$/;
const ours = new Set(PROPERTIES.map((p) => p.id));
const fail = (status, error) => Object.assign(new Error(error), { status });

/** at most `max` actions of one kind per visitor per hour */
async function limit(req, kind, max) {
  const { db } = admin();
  const ref = db.collection('rate').doc(sha(`${kind}:${ipOf(req)}`));
  const now = Date.now();
  await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    const r = d.exists && d.data().hour > now - 3600_000 ? d.data() : { hour: now, n: 0 };
    if (r.n >= max) throw fail(429, 'too-many');
    tx.set(ref, { hour: r.hour, n: r.n + 1 });
  });
}
/** a listing id the counters accept: one of ours, or a live owner listing ("o-<id>") */
async function realListing(id) {
  if (!ID.test(id)) return false;
  if (ours.has(id)) return true;
  if (!id.startsWith('o-')) return false;
  const d = await admin().db.collection('listings').doc(id.slice(2)).get();
  return d.exists && d.data().status === 'live';
}
const counts = (d) => ({ views: d?.views || 0, likes: Math.max(0, d?.likes || 0) });

async function lead(req, res) {
  const b = await body(req);
  if (b.website) return reply(res, 200, { ok: true }); // the hidden honeypot field: a robot
  const d = { status: 'new', created: Date.now(), via: 'site' };
  for (const k of LEAD_KEYS) if (b[k] != null && b[k] !== '' && typeof b[k] !== 'object') d[k] = String(b[k]).slice(0, k === 'message' || k === 'wish' ? 1000 : 300);
  if (b.via === 'assistant') d.via = 'assistant';
  if (!d.phone && !d.email) throw fail(400, 'missing-contact');
  d.name ||= '—';
  d.phone ||= '';
  await limit(req, 'lead', 12);
  const ref = await admin().db.collection('leads').add(d);
  const p = PROPERTIES.find((x) => x.id === d.property);
  const home = p ? { title: p.title, url: `${SITE()}/h/${p.id}.html` } : null;
  await notifyAdmins(leadText(d, home), { reply_markup: leadButtons(ref.id) }).catch((e) => console.error('notify', e.message));
  return reply(res, 200, { ok: true, id: ref.id });
}

async function view(req, res) {
  const { id } = await body(req);
  if (!(await realListing(String(id || '')))) throw fail(400, 'bad-id');
  const { db } = admin();
  const day = new Date().toISOString().slice(0, 10);
  const stat = db.collection('stats').doc(id);
  try {
    await db.collection('seen').doc(sha(`${id}|${ipOf(req)}|${day}`)).create({ at: Date.now(), exp: new Date(Date.now() + 3 * 864e5) });
    await stat.set({ views: FieldValue.increment(1), updated: Date.now() }, { merge: true });
  } catch (e) {
    if (e.code !== 6) throw e; // 6 = already counted today
  }
  return reply(res, 200, counts((await stat.get()).data()));
}

async function like(req, res) {
  const b = await body(req);
  const id = String(b.id || ''), dev = String(b.dev || '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(dev) || !(await realListing(id))) throw fail(400, 'bad-request');
  await limit(req, 'like', 120);
  const { db } = admin();
  const stat = db.collection('stats').doc(id);
  const mark = db.collection('likes').doc(sha(`${id}|${dev}`));
  const liked = await db.runTransaction(async (tx) => {
    const m = await tx.get(mark);
    if (b.on && !m.exists) {
      tx.create(mark, { id, at: Date.now() });
      tx.set(stat, { likes: FieldValue.increment(1), updated: Date.now() }, { merge: true });
    } else if (!b.on && m.exists) {
      tx.delete(mark);
      tx.set(stat, { likes: FieldValue.increment(-1), updated: Date.now() }, { merge: true });
    }
    return !!b.on;
  });
  return reply(res, 200, { ...counts((await stat.get()).data()), liked });
}

async function stats(req, res, q) {
  const ids = String(q.get('ids') || '').split(',').filter((x) => ID.test(x)).slice(0, 40);
  const dev = q.get('dev') || '';
  const { db } = admin();
  if (!ids.length) return reply(res, 200, {});
  const docs = await db.getAll(...ids.map((id) => db.collection('stats').doc(id)));
  const out = {};
  docs.forEach((d, i) => (out[ids[i]] = counts(d.data())));
  if (/^[A-Za-z0-9-]{16,64}$/.test(dev)) {
    const marks = await db.getAll(...ids.map((id) => db.collection('likes').doc(sha(`${id}|${dev}`))));
    marks.forEach((m, i) => (out[ids[i]].liked = m.exists));
  }
  return reply(res, 200, out);
}

async function design(req, res) {
  const b = await body(req);
  const prompt = String(b.prompt || '').trim().slice(0, 500);
  if (prompt.length < 3) throw fail(400, 'empty');
  await limit(req, 'design', 20);
  // the closest real homes: the site's own finder, so it works without any AI key
  const w = understand(prompt, { feats: [] });
  const homes = rank(PROPERTIES.map((p) => ({ ...p, features: p.features || [] })), w).slice(0, 3).map((x) => x.p.id);
  const style = 'Luxury real estate architectural photography, Tashkent Uzbekistan, golden hour, photorealistic, high detail, no text, no people';
  const seed = crypto.randomInt(0, 1e6);
  const p = Buffer.from(`${prompt}. ${style}`).toString('base64url');
  const image = `/api/site?a=img&p=${p}&s=${seed}&k=${imgKey(p, seed)}`;
  return reply(res, 200, { image, homes });
}
const imgKey = (p, seed) => crypto.createHmac('sha256', process.env.FIREBASE_SERVICE_ACCOUNT || 'oltin').update(`img|${p}|${seed}`).digest('base64url').slice(0, 20);

/** the designer's picture; the same link always gives the same picture, so it is cached for a year */
async function img(req, res, q) {
  const p = String(q.get('p') || ''), seed = String(q.get('s') || ''), k = String(q.get('k') || '');
  if (p.length > 1500 || !/^\d{1,7}$/.test(seed) || k !== imgKey(p, seed)) return reply(res, 403, { error: 'forbidden' });
  try {
    const { buf, type } = await makeImage(Buffer.from(p, 'base64url').toString('utf8'), +seed);
    res.statusCode = 200;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
    return res.end(buf);
  } catch (e) {
    console.error('designer image', e.message);
    return reply(res, 502, { error: 'no-image' });
  }
}

async function unsub(req, res, q) {
  const email = String(q.get('e') || '').trim().toLowerCase();
  const ok = email && q.get('k') === mailKey(email);
  if (ok) await admin().db.collection('mail_prefs').doc(sha(email)).set({ off: true, at: Date.now() }, { merge: true });
  res.statusCode = ok ? 200 : 400;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Oltin</title>
    <div style="font:16px/1.5 Arial,sans-serif;max-width:440px;margin:15vh auto;padding:32px;background:#f7f3ec;border-radius:16px;color:#22281f;text-align:center">
    <p style="font:italic 30px Georgia,serif;color:#1d3b2f;margin:0 0 12px">Oltin</p>
    <p>${ok ? 'Done. You will not get the weekly homes email any more.<br>Отписка оформлена. · Obunadan chiqdingiz.' : 'This link is not valid.'}</p>
    <p><a href="${SITE()}" style="color:#1d3b2f">${SITE().replace(/^https?:\/\//, '')}</a></p></div>`);
}

export default async function handler(req, res) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return reply(res, 503, { error: 'not-configured' });
  const q = new URL(req.url, 'http://x').searchParams;
  const a = q.get('a');
  try {
    if (req.method === 'GET' && a === 'stats') return await stats(req, res, q);
    if (req.method === 'GET' && a === 'unsub') return await unsub(req, res, q);
    if (req.method === 'GET' && a === 'img') return await img(req, res, q);
    if (req.method !== 'POST') return reply(res, 405, { error: 'method' });
    if (a === 'lead') return await lead(req, res);
    if (a === 'view') return await view(req, res);
    if (a === 'like') return await like(req, res);
    if (a === 'design') return await design(req, res);
    return reply(res, 400, { error: 'unknown' });
  } catch (e) {
    if (e.status) return reply(res, e.status, { error: e.message });
    if (e instanceof SyntaxError) return reply(res, 400, { error: 'bad-json' });
    console.error('site', a, e.message);
    return reply(res, 500, { error: 'failed' });
  }
}
