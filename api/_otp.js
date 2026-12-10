// Shared helpers for the email-code sign-in (Vercel serverless functions).
// Files starting with "_" are not served as routes.
//
// Secrets (Vercel → Project → Settings → Environment Variables), never in the site's code:
//   FIREBASE_SERVICE_ACCOUNT  the whole service-account JSON from Firebase (one line is fine)
//   GMAIL_USER                the Gmail address the codes are sent from
//   GMAIL_APP_PASSWORD        a Google "app password" for that Gmail (not the normal password)
import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import nodemailer from 'nodemailer';

export const CODE_TTL = 10 * 60 * 1000; // a code lives 10 minutes
export const RESEND_GAP = 45 * 1000; // one new code per address every 45 s
export const MAX_TRIES = 5; // wrong guesses before the code is thrown away
export const IP_LIMIT = 20; // codes per IP address per hour (a family or office shares one address)
export const BLOCKED = new Set(['admin@oltin-877da.firebaseapp.com']); // the admin account keeps its password

let svc = null;
export function configured() {
  return !!(process.env.FIREBASE_SERVICE_ACCOUNT && process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}
export function admin() {
  if (svc) return svc;
  const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const app = getApps()[0] || initializeApp({ credential: cert(key) });
  // the pepper for code hashes comes from the private key, so no extra secret is needed
  const pepper = crypto.createHash('sha256').update(key.private_key).digest();
  svc = { auth: getAuth(app), db: getFirestore(app), pepper };
  return svc;
}

export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const hashCode = (pepper, email, code) => crypto.createHmac('sha256', pepper).update(`${email}:${code}`).digest('hex');
export const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
export const cleanEmail = (v) => String(v || '').trim().toLowerCase();
export const validEmail = (e) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function ipOf(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}

/** read a JSON body whatever shape Vercel hands it over in */
export async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error('too large');
  }
  return JSON.parse(raw || '{}');
}

export function reply(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

const MAIL = {
  en: { subject: 'Your Oltin code: {code}', h: 'Your sign-in code', p: 'Enter this code on Oltin to sign in. It works for 10 minutes.', ignore: 'If you did not ask for it, you can ignore this email.' },
  ru: { subject: 'Ваш код Oltin: {code}', h: 'Код для входа', p: 'Введите этот код на сайте Oltin. Он действует 10 минут.', ignore: 'Если вы не запрашивали код, просто проигнорируйте это письмо.' },
  uz: { subject: 'Oltin kodingiz: {code}', h: 'Kirish kodi', p: 'Ushbu kodni Oltin saytida kiriting. U 10 daqiqa amal qiladi.', ignore: 'Agar kod so‘ramagan bo‘lsangiz, bu xatni e’tiborsiz qoldiring.' },
};

let mailer = null;
export async function sendMail(to, code, lang) {
  const m = MAIL[lang] || MAIL.en;
  // Google shows app passwords as "abcd efgh ijkl mnop": the spaces are not part of it
  mailer ||= nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, '') },
  });
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  await mailer.sendMail({
    from: `"Oltin" <${process.env.GMAIL_USER}>`,
    to,
    subject: m.subject.replace('{code}', code),
    text: `${m.h}: ${code}\n\n${m.p}\n\n${m.ignore}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:440px;margin:auto;padding:32px;background:#f7f3ec;border-radius:16px;color:#22281f">
      <p style="font:italic 26px Georgia,serif;color:#1d3b2f;margin:0 0 18px">Oltin</p>
      <p style="font-size:15px;margin:0 0 10px">${m.h}</p>
      <p style="font-size:38px;letter-spacing:8px;font-weight:bold;color:#1d3b2f;margin:0 0 18px">${spaced}</p>
      <p style="font-size:14px;margin:0 0 8px">${m.p}</p>
      <p style="font-size:12px;color:#7d786b;margin:0">${m.ignore}</p></div>`,
  });
}
