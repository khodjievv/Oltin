// Owner accounts: sign-in (Google, Apple, Facebook, Microsoft or phone), an SMS code to confirm the phone,
// Pro / Pro+ plans, the listing form with photos, Payme / Click checkout and the "From owners" listings.
//
// With ACCOUNT.firebase filled in (src/data.js) it uses Firebase Auth, Firestore and Storage.
// Left empty, it runs as a clearly marked demo: nothing leaves the browser and no SMS is sent.
// A listing becomes "live" only when payment is confirmed; in live mode that is done by the server
// (see server/PAYMENTS.md), never by the browser.
import { ACCOUNT, PROPERTIES, UZS_RATE } from './data.js';
import { t, getLang, applyStatic } from './i18n.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LIVE = !!ACCOUNT.firebase.apiKey;
const TYPES = ['Villa', 'Mansion', 'Penthouse', 'Apartment', 'Townhouse'];
const DISTRICTS = [...new Set(PROPERTIES.map((p) => p.district))].sort();
const DAY = 864e5;

// an owner's photo that no longer loads leaves a clean empty frame, not a broken-picture icon
document.addEventListener('error', (e) => { if (e.target.matches?.('.own-ph img, .own-main, .own-strip img, .my-row img')) e.target.style.visibility = 'hidden'; }, true);

const planName = (k) => t('plan.' + k);
// every amount is written 1,000,000; plans and balances are kept in so'm and shown in the visitor's currency
const group = (n) => new Intl.NumberFormat('en-US').format(Math.round(n));
const som = (v) => `${group(v)} ${getLang() === 'ru' ? 'сум' : 'so‘m'}`;
const usd = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
const usd2 = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(v);
const bigSom = (u) => (u >= 1e9 ? `${(u / 1e9).toFixed(2).replace(/\.?0+$/, '')} ${t('m.bnUZS')}` : u >= 1e6 ? `${group(u / 1e6)} ${t('m.mlnUZS')}` : som(u));
const uzs = (v) => `≈ ${bigSom(v * UZS_RATE)}`; // v in USD
const cur = () => (localStorage.getItem('oltin.currency') === 'UZS' ? 'UZS' : 'USD');
const money = (v) => (cur() === 'USD' ? usd2(Math.round((v / UZS_RATE) * 100) / 100) : som(v)); // v in so'm
/** an amount in so'm that follows the currency switch */
const M = (v) => `<span data-som="${v}">${money(v)}</span>`;
const paintMoney = (root = document) => root.querySelectorAll('[data-som]').forEach((el) => (el.textContent = money(+el.dataset.som)));
const date = (ms) => new Date(ms).toLocaleDateString(getLang() === 'uz' ? 'uz-Latn-UZ' : getLang(), { day: 'numeric', month: 'long' });
const digits = (s) => String(s || '').replace(/\D/g, '');
const tgName = (s) => (String(s || '').trim().replace(/^@|^https?:\/\/t\.me\//, '').match(/^[A-Za-z0-9_]{4,32}$/) || [''])[0];

let ctx = null; // { toast }
let user = null; // { uid, name, email, phone, provider }
const watchers = new Set();
// signed in with a confirmed email (Google and other providers confirm it themselves)
const verified = () => !!user?.verified;
// typing "admin" as the email signs in to this account; its password lives only in Firebase, never in this code
const ADMIN_EMAIL = 'admin@oltin-877da.firebaseapp.com';
const isAdminUser = () => user?.email === ADMIN_EMAIL;

// ---------------------------------------------------------------- Firebase (loaded only when needed)
let fbP = null;
function FB() {
  return (fbP ||= Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]).then(([app, A, F]) => {
    const a = app.initializeApp(ACCOUNT.firebase);
    const auth = A.getAuth(a);
    auth.languageCode = getLang();
    return { A, F, auth, db: F.getFirestore(a) };
  }));
}

// ---------------------------------------------------------------- auth
const demoUser = () => JSON.parse(localStorage.getItem('oltin.user') || 'null');
function setUser(u) {
  if (u?.uid !== user?.uid) {
    adminP = null;
    lastBalance = null;
    if (u?.verified) setTimeout(() => wallet.get().catch(() => {}), 0);
  }
  user = u;
  if (!LIVE) u ? localStorage.setItem('oltin.user', JSON.stringify(u)) : localStorage.removeItem('oltin.user');
  watchers.forEach((fn) => fn(user));
  paintButton();
}
const fromFirebase = (u) => u && { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || u.phoneNumber || '', email: u.email || '', phone: u.phoneNumber || '', provider: u.providerData[0]?.providerId || 'password', verified: !!(u.emailVerified || u.phoneNumber) };

const PROVIDER = {
  google: (A) => new A.GoogleAuthProvider(),
  apple: (A) => { const p = new A.OAuthProvider('apple.com'); p.addScope('name'); p.addScope('email'); return p; },
  facebook: (A) => new A.FacebookAuthProvider(),
  microsoft: (A) => new A.OAuthProvider('microsoft.com'),
};

async function signInWith(kind) {
  if (!LIVE) return setUser({ uid: 'demo-' + Math.random().toString(36).slice(2, 10), name: '', email: '', phone: '', provider: kind, verified: true });
  const { A, auth } = await FB();
  const p = PROVIDER[kind](A);
  try {
    await A.signInWithPopup(auth, p);
  } catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return A.signInWithRedirect(auth, p);
    throw e;
  }
  setUser(fromFirebase(auth.currentUser));
}

// ---- email + password: a new account gets a confirmation link in its inbox
const back = () => ({ url: `${location.origin}/#/account` });
async function emailAuth(mode, email, pass, name) {
  if (!LIVE) return setUser({ uid: 'demo-' + Math.random().toString(36).slice(2, 10), name: name || email.split('@')[0], email, phone: '', provider: 'password', verified: true });
  const { A, auth } = await FB();
  if (mode === 'up') {
    const c = await A.createUserWithEmailAndPassword(auth, email, pass);
    if (name) await A.updateProfile(c.user, { displayName: name });
    await A.sendEmailVerification(c.user, back());
  } else await A.signInWithEmailAndPassword(auth, email, pass);
  setUser(fromFirebase(auth.currentUser));
}
async function resendLink() {
  const { A, auth } = await FB();
  await A.sendEmailVerification(auth.currentUser, back());
}
/** after the visitor clicks the link: refresh the account (and its token, which the database rules read) */
async function recheck() {
  if (!LIVE) return verified();
  const { auth } = await FB();
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  setUser(fromFirebase(auth.currentUser));
  return verified();
}
async function resetPassword(email) {
  if (!LIVE) return;
  const { A, auth } = await FB();
  await A.sendPasswordResetEmail(auth, email);
}

// ---- email code, no password: our server (api/otp-*.js) emails 6 digits and answers with a sign-in token
let demoMail = null;
async function otpCall(path, data) {
  let r;
  try {
    r = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  } catch {
    return { status: 0 };
  }
  let j = {};
  try { j = await r.json(); } catch {}
  return { ...j, status: r.status };
}
/** returns a code to show on screen only in demo mode (no Firebase) */
async function sendEmailCode(email) {
  if (!LIVE) return (demoMail = { email, code: String(Math.floor(100000 + Math.random() * 900000)) }).code;
  const r = await otpCall('otp-send', { email, lang: getLang() });
  if (r.ok) return null;
  if (r.status === 429) {
    const s = r.wait || 45;
    throw s > 90 ? t('otp.waitMin', { m: Math.ceil(s / 60) }) : t('otp.wait', { s });
  }
  if (r.status === 400) throw t('err.email');
  if ([0, 404, 405, 503].includes(r.status)) throw Object.assign(new Error('otp off'), { off: true });
  throw t('otp.failed');
}
/** true when the code is right (and the visitor is now signed in); 'expired' when a new code is needed */
async function verifyEmailCode(email, code) {
  if (!LIVE) {
    if (demoMail?.email !== email || demoMail.code !== code) return false;
    setUser({ uid: 'demo-' + Math.random().toString(36).slice(2, 10), name: email.split('@')[0], email, phone: '', provider: 'email-code', verified: true });
    return true;
  }
  const r = await otpCall('otp-verify', { email, code });
  if (r.token) {
    const { A, auth } = await FB();
    await A.signInWithCustomToken(auth, r.token);
    await auth.currentUser.getIdToken(true);
    setUser(fromFirebase(auth.currentUser));
    return true;
  }
  return r.status === 410 ? 'expired' : false;
}

let pending = null; // confirmation for the code step
let captcha = null;
async function sendCode(phone) {
  if (!LIVE) {
    pending = { code: String(Math.floor(100000 + Math.random() * 900000)), phone };
    return pending.code;
  }
  const { A, auth } = await FB();
  captcha ||= new A.RecaptchaVerifier(auth, 'authCaptcha', { size: 'invisible' });
  try {
    pending = auth.currentUser ? await A.linkWithPhoneNumber(auth.currentUser, phone, captcha) : await A.signInWithPhoneNumber(auth, phone, captcha);
  } catch (e) {
    // a used reCAPTCHA cannot be reused: drop it so the next try starts clean
    try { captcha.clear(); } catch {}
    captcha = null;
    const box = document.getElementById('authCaptcha');
    if (box) box.innerHTML = '';
    throw e;
  }
  pending.phone = phone;
  return null;
}
async function confirmCode(code) {
  if (!LIVE) {
    if (code !== pending?.code) throw { code: 'auth/invalid-verification-code' };
    return setUser({ ...(user || { uid: 'demo-' + Math.random().toString(36).slice(2, 10), name: '', email: '', provider: 'phone' }), phone: pending.phone });
  }
  const { auth } = await FB();
  await pending.confirm(code);
  await auth.currentUser.reload();
  setUser(fromFirebase(auth.currentUser));
}
export async function signOut() {
  if (LIVE) await (await FB()).A.signOut((await FB()).auth);
  setUser(null);
  if (/^#\/(account|sell\/)/.test(location.hash)) location.hash = '#/sell';
}
function errText(e) {
  const c = e?.code || '';
  if (/popup-closed|cancelled-popup/.test(c)) return t('err.popup');
  if (/invalid-phone/.test(c)) return t('err.phone');
  if (/invalid-verification-code|code-expired/.test(c)) return t('err.code');
  if (/too-many-requests|quota/.test(c)) return t('err.tooMany');
  if (/operation-not-allowed/.test(c)) return t('err.sms');
  if (/billing-not-enabled/.test(c)) return t('err.sms');
  if (/email-already-in-use/.test(c)) return t('err.emailUsed');
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return t('err.login');
  if (/weak-password/.test(c)) return t('err.weak');
  if (/invalid-email|missing-email/.test(c)) return t('err.email');
  console.warn(e);
  // show the short Firebase code, so a failed sign-in can be reported exactly
  return t('err.generic') + (c ? ` (${c.replace('auth/', '')})` : '');
}

// ---------------------------------------------------------------- listings store
const demoList = () => JSON.parse(localStorage.getItem('oltin.listings') || '[]');
const demoSave = (l) => localStorage.setItem('oltin.listings', JSON.stringify(l));
const isLive = (l) => l.status === 'live' && (l.expires || 0) > Date.now();
// Pro+ first, then Pro, and free listings last
const RANK = { proplus: 2, pro: 1, free: 0 };
const order = (a, b) => (RANK[b.plan] ?? 1) - (RANK[a.plan] ?? 1) || b.created - a.created;

const store = {
  async listLive() {
    if (!LIVE) return demoList().filter(isLive).sort(order);
    const { F, db } = await FB();
    const snap = await F.getDocs(F.query(F.collection(db, 'listings'), F.where('status', '==', 'live'), F.limit(120)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(isLive).sort(order);
  },
  async listMine() {
    if (!user) return [];
    if (!LIVE) return demoList().filter((l) => l.uid === user.uid).sort((a, b) => b.created - a.created);
    const { F, db } = await FB();
    const snap = await F.getDocs(F.query(F.collection(db, 'listings'), F.where('uid', '==', user.uid)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.created - a.created);
  },
  async get(id) {
    if (!LIVE) return demoList().find((l) => l.id === id) || null;
    const { F, db } = await FB();
    try {
      const d = await F.getDoc(F.doc(db, 'listings', id));
      return d.exists() ? { id: d.id, ...d.data() } : null;
    } catch {
      return null;
    }
  },
  async create(data, blobs, onProgress) {
    if (!LIVE) {
      const photos = [];
      for (let i = 0; i < blobs.length; i++) {
        photos.push(await blobToDataURL(blobs[i]));
        onProgress((i + 1) / blobs.length);
      }
      const l = { ...data, id: 'd' + Date.now().toString(36), photos, uid: user.uid, status: 'unpaid', created: Date.now() };
      try {
        demoSave([...demoList(), l]);
      } catch {
        l.photos = l.photos.slice(0, 3); // browser storage is small in the demo
        demoSave([...demoList(), l]);
      }
      return l.id;
    }
    // photos go to our server, which keeps them in the free database (Firebase Storage needs a paid plan)
    const { F, db } = await FB();
    const ref = F.doc(F.collection(db, 'listings'));
    let done = 0;
    const photos = [];
    for (let i = 0; i < blobs.length; i += 3) {
      const part = await Promise.all(blobs.slice(i, i + 3).map(async (b, k) => {
        const data = (await blobToDataURL(b)).split(',')[1];
        const r = await photoCall({ action: 'put', listing: ref.id, n: i + k, data });
        onProgress(++done / blobs.length);
        return r.url;
      }));
      photos.push(...part);
    }
    await F.setDoc(ref, { ...data, photos, uid: user.uid, status: 'unpaid', created: Date.now() });
    return ref.id;
  },
  async remove(l) {
    if (!LIVE) return demoSave(demoList().filter((x) => x.id !== l.id));
    const { F, db } = await FB();
    await photoCall({ action: 'delete', listing: l.id }).catch(() => {});
    await F.deleteDoc(F.doc(db, 'listings', l.id));
  },
};
// ---------------------------------------------------------------- balance (wallets/{uid}, changed only by api/wallet.js)
const demoWalletKey = () => 'oltin.wallet.' + user.uid;
function demoWallet(action, d) {
  const w = JSON.parse(localStorage.getItem(demoWalletKey()) || '{"balance":0,"tx":[]}');
  if (action === 'topup') {
    w.balance += d.amount;
    w.tx.unshift({ type: 'topup', amount: d.amount, at: Date.now() });
  } else {
    const all = demoList();
    const l = all.find((x) => x.id === d.id);
    const price = ACCOUNT.plans[l.plan].price;
    if (w.balance < price) throw Object.assign(new Error('low'), { code: 'wallet/low-balance', need: price - w.balance });
    w.balance -= price;
    if (price) w.tx.unshift({ type: 'plan', amount: -price, plan: l.plan, at: Date.now() });
    l.status = 'live';
    l.expires = Date.now() + ACCOUNT.plans[l.plan].days * DAY;
    demoSave(all);
  }
  localStorage.setItem(demoWalletKey(), JSON.stringify(w));
  return { balance: w.balance };
}
const wallet = {
  async get() {
    if (!user) return { balance: 0, tx: [] };
    const w = !LIVE ? JSON.parse(localStorage.getItem(demoWalletKey()) || '{"balance":0,"tx":[]}') : await wallet.call('get', {});
    paintBalance(w.balance);
    return { balance: w.balance || 0, tx: w.tx || [] };
  },
  async call(action, data) {
    if (!LIVE) return action === 'get' ? JSON.parse(localStorage.getItem(demoWalletKey()) || '{"balance":0,"tx":[]}') : demoWallet(action, data);
    const { auth } = await FB();
    const token = await auth.currentUser.getIdToken();
    let r;
    try {
      r = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...data }) });
    } catch {
      throw Object.assign(new Error('offline'), { code: 'wallet/offline' });
    }
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok) throw Object.assign(new Error(j.error || 'failed'), { code: 'wallet/' + (j.error || r.status), need: j.need });
    if (typeof j.balance === 'number') paintBalance(j.balance);
    return j;
  },
  topup: (amount) => wallet.call('topup', { amount }),
  pay: (id) => wallet.call('pay', { id }),
};
const walletErr = (e) => {
  const c = String(e?.code || '').replace('wallet/', '');
  if (c === 'low-balance') return t('bal.low', { need: money(e.need || 0) });
  if (c === 'free-used') return t('bal.freeUsed');
  if (c === 'topup-off') return t('bal.topupOff');
  if (c === 'too-much') return t('bal.tooMuch');
  if (c === 'signed-out' || c === 'not-verified') return t('acc.p');
  return t('err.generic') + (c ? ` (${c})` : '');
};
const TOPUPS = [100000, 250000, 500000, 1000000];
/** amount chips; `need` (so'm still missing) comes first when the balance is short */
const topupHTML = (need = 0) => {
  const amounts = need > 0 ? [Math.max(10000, Math.ceil(need / 1000) * 1000), ...TOPUPS.filter((a) => a > need)].slice(0, 4) : TOPUPS;
  return `<div class="topup"><div class="topup-chips">${amounts.map((a, i) => `<button type="button" class="btn ${i === 0 && need > 0 ? 'btn-green' : 'btn-ghost'}" data-topup="${a}">+ ${M(a)}</button>`).join('')}
    <button type="button" class="btn btn-ghost topup-plus" data-topup-more aria-expanded="false" aria-label="${esc(t('bal.other'))}">+</button></div>
    <form class="topup-custom" data-topup-form hidden><label><span>${t('bal.other')}</span><span class="price-in"><input name="amount" type="text" inputmode="numeric" autocomplete="off" placeholder="${cur() === 'USD' ? '100' : '1,000,000'}"><b>${cur() === 'USD' ? '$' : getLang() === 'ru' ? 'сум' : 'so‘m'}</b></span></label><button class="btn btn-green" type="submit">${t('bal.topBtn')}</button></form>
    <p class="fine">${t('bal.demo')}</p></div>`;
};
/** the demo card checkout, then the server adds the money */
async function topUp(amount) {
  const keys = ['payTo', 'number', 'name', 'expiry', 'cvc', 'pay', 'processing', 'paid', 'note', 'walletNote', 'errNumber', 'errName', 'errExp', 'errCvc', 'declined', 'card', 'total', 'chooseCard', 'holder', 'expires', 'namePh', 'fine', 'done'];
  const { openCheckout } = await import('./ui/checkout-modal.js');
  return new Promise((done) => {
    openCheckout({
      amount,
      merchant: `Oltin · ${t('bal.h')}`,
      locale: { en: 'en-US', ru: 'ru-RU', uz: 'uz-Latn-UZ' }[getLang()] || 'en-US',
      text: Object.fromEntries(keys.map((k) => [k, t('lc.' + k)])),
      closeLabel: t('pay.close'),
      onPaid: async () => {
        try {
          await wallet.topup(amount);
          ctx.toast(t('bal.added', { sum: money(amount) }));
          done(true);
        } catch (e) {
          ctx.toast(walletErr(e));
          done(false);
        }
      },
    });
  });
}
const balanceHTML = (w) => `<div class="bal-card" id="balCard">
    <div class="bal-now"><span>${t('bal.h')}</span><b>${M(w.balance)}</b></div>
    ${topupHTML()}
    <details class="bal-tx"${w.tx.length ? '' : ' hidden'}><summary>${t('bal.history')}</summary><ul>${w.tx
      .map((x) => `<li><span>${x.type === 'topup' ? t('bal.tx.topup') : t('bal.tx.plan', { plan: planName(x.plan) })}</span><small>${date(x.at)}</small><b class="${x.amount > 0 ? 'in' : 'out'}">${x.amount > 0 ? '+' : '−'} ${M(Math.abs(x.amount))}</b></li>`)
      .join('')}</ul></details>
  </div>`;

// ---------------------------------------------------------------- leads (call-backs, viewings, assistant) for the admin panel
const LEAD_KEYS = ['kind', 'name', 'phone', 'email', 'topic', 'date', 'time', 'message', 'property', 'via', 'wish', 'homes', 'lang', 'page', 'at'];
const demoLeads = () =>
  ['oltin.callbacks', 'oltin.requests']
    .flatMap((k) => JSON.parse(localStorage.getItem(k) || '[]'))
    .map((l, i) => ({ id: 'l' + i, status: 'new', created: Date.parse(l.at) || 0, ...l }));
/** store a request where the admin panel can read it (anyone may add one; only admins can read them) */
export async function saveLead(entry) {
  if (!LIVE) return;
  const d = { status: 'new', created: Date.now() };
  for (const k of LEAD_KEYS) if (entry[k] != null && entry[k] !== '') d[k] = String(entry[k]).slice(0, k === 'message' || k === 'wish' ? 1000 : 300);
  const { F, db } = await FB();
  await F.addDoc(F.collection(db, 'leads'), d);
}
let adminP = null;
/** an admin is an account whose uid has a document in the "admins" collection (added by hand in the Firebase console) */
export function isAdmin() {
  if (!user) return Promise.resolve(false);
  if (!LIVE || isAdminUser()) return Promise.resolve(true);
  return (adminP ||= FB()
    .then(({ F, db }) => F.getDoc(F.doc(db, 'admins', user.uid)))
    .then((d) => d.exists())
    .catch(() => false));
}
const leads = {
  async list() {
    if (!LIVE) return demoLeads().map((l) => ({ ...l, status: localStorage.getItem('oltin.lead.' + l.id) || l.status }));
    const { F, db } = await FB();
    const snap = await F.getDocs(F.query(F.collection(db, 'leads'), F.orderBy('created', 'desc'), F.limit(500)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  },
  async setStatus(id, status) {
    if (!LIVE) return localStorage.setItem('oltin.lead.' + id, status);
    const { F, db } = await FB();
    await F.updateDoc(F.doc(db, 'leads', id), { status, updated: Date.now() });
  },
};

/** POST /api/photo with the signed-in owner's ID token */
async function photoCall(payload) {
  const { auth } = await FB();
  const token = await auth.currentUser.getIdToken();
  const r = await fetch('/api/photo', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error(j.error || 'failed'), { code: 'photo/' + (j.error || r.status) });
  return j;
}
const blobToDataURL = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

/** shrink a photo before upload: long side 1600 px (900 px in the demo), JPEG under 650 KB */
async function shrink(file) {
  const max = LIVE ? 1600 : 900;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const out = (q) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  if (!LIVE) return out(0.72);
  for (const q of [0.82, 0.72, 0.6, 0.5]) {
    const b = await out(q);
    if (b.size < 650 * 1024) return b;
  }
  c.width = Math.round(c.width * 0.7);
  c.height = Math.round(c.height * 0.7);
  c.getContext('2d').drawImage(await createImageBitmap(file), 0, 0, c.width, c.height);
  return out(0.6);
}

// ---------------------------------------------------------------- payment links

// ---------------------------------------------------------------- sign-in dialog
const ICONS = {
  google: '<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>',
  apple: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9a4.8 4.8 0 0 0-3.8-2c-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.3 3-2.5a10 10 0 0 0 1.4-2.8 4.3 4.3 0 0 1-2.3-4.2zM13.9 5c.7-.8 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>',
  microsoft: '<svg viewBox="0 0 24 24"><path fill="#F25022" d="M2 2h9.5v9.5H2z"/><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z"/><path fill="#00A4EF" d="M2 12.5h9.5V22H2z"/><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z"/></svg>',
  email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 7 8.5-7"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
};

let dlg = null, afterAuth = null, resendT = 0;
function dialog() {
  if (dlg) return dlg;
  dlg = document.createElement('div');
  dlg.className = 'auth';
  dlg.hidden = true;
  dlg.innerHTML = `<div class="auth-bg" data-auth-close></div>
    <div class="auth-panel" role="dialog" aria-modal="true" aria-labelledby="authTitle">
      <button class="x" data-auth-close aria-label="Close">×</button>
      <div class="auth-body"></div>
      <div id="authCaptcha"></div>
    </div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', onDialogClick);
  dlg.addEventListener('submit', onDialogSubmit);
  addEventListener('keydown', (e) => e.key === 'Escape' && !dlg.hidden && closeAuth());
  return dlg;
}
// the padlock card (React + motion) loads only when a code has been sent
let unmountPad = null, otpEmail = '';
function dropPad() {
  unmountPad?.();
  unmountPad = null;
}
function mountOtp(el, email) {
  otpEmail = email;
  import('./ui/otp-mount.js').then(({ mountPadlock }) => {
    if (!el.isConnected) return;
    dropPad();
    unmountPad = mountPadlock(el, {
      expiresIn: 600,
      copy: {
        title: t('otp.title'), description: t('otp.desc', { email }), openTitle: t('otp.openT'), openDescription: t('otp.openP'),
        expires: t('otp.expires'), expired: t('otp.expiredL'), checking: t('otp.checking'), wrong: t('otp.wrong'),
        accepted: t('otp.accepted'), resend: t('otp.resend'),
      },
      onVerify: async (code) => {
        const p = $('.auth-err', dlg);
        if (p) p.hidden = true;
        const ok = await verifyEmailCode(email, code);
        if (ok === 'expired') showErr(t('otp.expired'));
        return ok === true;
      },
      onOpen: () => setTimeout(() => $('.auth-otp', dlg) === el && step('done'), 1100),
      onResend: () => sendEmailCode(email).then((demoCode) => {
        const d = $('.auth-democode', dlg);
        if (d && demoCode) d.textContent = t('acc.demoCode', { code: demoCode });
      }, showErr),
    });
  }, showErr);
}

function step(name, extra = {}) {
  dropPad();
  const body = $('.auth-body', dialog());
  const demo = !LIVE ? `<p class="auth-demo">${t('acc.demo')}</p>` : '';
  const err = `<p class="auth-err" role="alert" hidden></p>`;
  if (name === 'choose') {
    body.innerHTML = `<span class="auth-mark">Oltin</span><h2 id="authTitle">${t('acc.title')}</h2><p class="auth-p">${t('acc.p')}</p>
      <div class="auth-providers">${ACCOUNT.providers.map((k) => `<button type="button" class="auth-prov" data-prov="${k}">${ICONS[k]}<span>${t('acc.' + k)}</span></button>`).join('')}</div>
      <div class="auth-or"><span>${t('acc.or')}</span></div>
      <button type="button" class="auth-prov" data-go-email>${ICONS.email}<span>${t('acc.email')}</span></button>
      ${err}<p class="auth-fine">${t('acc.terms')}</p>${demo}`;
  } else if (name === 'email') {
    body.innerHTML = `<span class="auth-mark">Oltin</span><h2 id="authTitle">${t('otp.t')}</h2><p class="auth-p">${t('otp.p')}</p>
      <form class="auth-form" data-form="otp-email">
        <label>${t('acc.emailL')}<input name="email" type="text" inputmode="email" autocapitalize="off" spellcheck="false" autocomplete="email" required value="${esc(extra.email || '')}"></label>
        ${err}<button class="btn btn-green" type="submit">${t('otp.send')}</button>
        <div class="auth-links"><button type="button" class="link" data-use-pass>${t('otp.usePass')}</button><button type="button" class="link" data-back>← ${t('acc.back')}</button></div>
      </form>${demo}`;
    setTimeout(() => $('input', body).focus());
  } else if (name === 'otp') {
    body.innerHTML = `<div class="auth-otp"></div>
      ${extra.demoCode ? `<p class="auth-democode">${t('acc.demoCode', { code: extra.demoCode })}</p>` : ''}${err}
      <p class="auth-fine">${t('otp.spam')}</p>
      <div class="auth-links"><button type="button" class="link" data-go-email>${t('otp.change')}</button></div>`;
    mountOtp($('.auth-otp', body), extra.email);
  } else if (name === 'pass') {
    const up = extra.mode === 'up';
    body.innerHTML = `<span class="auth-mark">Oltin</span><h2 id="authTitle">${t(up ? 'acc.upT' : 'acc.inT')}</h2>
      <div class="auth-tabs"><button type="button" data-mode="in" class="${up ? '' : 'on'}">${t('acc.inTab')}</button><button type="button" data-mode="up" class="${up ? 'on' : ''}">${t('acc.upTab')}</button></div>
      <form class="auth-form" data-form="email" data-mode="${up ? 'up' : 'in'}">
        ${up ? `<label>${t('acc.nameL')}<input name="name" autocomplete="name" maxlength="60"></label>` : ''}
        <label>${t('acc.emailL')}<input name="email" type="text" inputmode="email" autocapitalize="off" spellcheck="false" autocomplete="username" required value="${esc(extra.email || '')}"></label>
        <label>${t('acc.passL')}<input name="pass" type="password" minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}" required></label>
        ${up ? `<p class="auth-hint">${t('acc.passHint')}</p>` : ''}
        ${err}<button class="btn btn-green" type="submit">${t(up ? 'acc.create' : 'acc.signIn')}</button>
        <div class="auth-links">${up ? '' : `<button type="button" class="link" data-forgot>${t('acc.forgot')}</button>`}<button type="button" class="link" data-use-code>${t('otp.useCode')}</button></div>
      </form>${demo}`;
    setTimeout(() => $('input', body).focus());
  } else if (name === 'check') {
    body.innerHTML = `<span class="auth-ok mail">✉</span><h2 id="authTitle">${t('acc.checkT')}</h2><p class="auth-p">${t('acc.checkP', { email: `<b>${esc(user?.email || '')}</b>` })}</p>
      ${err}<button type="button" class="btn btn-green" data-recheck>${t('acc.confirmed')}</button>
      <div class="auth-links"><button type="button" class="link" data-resend-mail disabled></button><button type="button" class="link" data-other>${t('acc.other')}</button></div>
      <p class="auth-fine">${t('acc.spam')}</p>`;
    resendTimer(30, '[data-resend-mail]');
  } else if (name === 'phone') {
    body.innerHTML = `<span class="auth-step">1 / 2</span><h2 id="authTitle">${t('acc.phoneT')}</h2><p class="auth-p">${t('acc.phoneP')}</p>
      <form class="auth-form" data-form="phone"><label>${t('acc.phoneL')}<input name="phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(extra.phone || '+998 ')}" required></label>
      ${err}<button class="btn btn-green" type="submit">${t('acc.send')}</button></form>${demo}`;
    setTimeout(() => { const i = $('input', body); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
  } else if (name === 'code') {
    body.innerHTML = `<span class="auth-step">2 / 2</span><h2 id="authTitle">${t('acc.codeT')}</h2><p class="auth-p">${t('acc.codeP', { phone: `<b>${esc(extra.phone)}</b>` })}</p>
      <form class="auth-form" data-form="code"><label>${t('acc.codeL')}<input class="auth-code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
      ${extra.demoCode ? `<p class="auth-democode">${t('acc.demoCode', { code: extra.demoCode })}</p>` : ''}
      ${err}<button class="btn btn-green" type="submit">${t('acc.verify')}</button>
      <div class="auth-links"><button type="button" class="link" data-resend disabled></button><button type="button" class="link" data-go-phone>${t('acc.change')}</button></div></form>`;
    setTimeout(() => $('input', body).focus());
    resendTimer(30);
  } else if (name === 'done') {
    body.innerHTML = `<span class="auth-ok">✓</span><h2 id="authTitle">${t('acc.doneT')}</h2><p class="auth-p">${t('acc.doneE', { email: `<b>${esc(user.email || user.name)}</b>` })}</p>
      <button type="button" class="btn btn-green" data-auth-done>${t('acc.continue')}</button>`;
  }
  body.dataset.step = name;
}
function resendTimer(s, sel = '[data-resend]') {
  clearInterval(resendT);
  const tick = () => {
    const b = $(sel, dlg);
    if (!b) return clearInterval(resendT);
    b.disabled = s > 0;
    b.textContent = s > 0 ? t('acc.resendIn', { s }) : t('acc.resend');
    if (s-- <= 0) clearInterval(resendT);
  };
  tick();
  resendT = setInterval(tick, 1000);
}
function showErr(e) {
  const p = $('.auth-err', dlg);
  if (!p) return;
  p.textContent = typeof e === 'string' ? e : errText(e);
  p.hidden = false;
}
const busy = (on) => dlg.querySelectorAll('button, input').forEach((b) => (b.disabled = on));

async function onDialogClick(e) {
  if (e.target.closest('[data-auth-close]')) return closeAuth();
  const prov = e.target.closest('[data-prov]');
  if (prov) {
    busy(true);
    try {
      await signInWith(prov.dataset.prov);
      step(verified() ? 'done' : 'check');
    } catch (err) {
      busy(false);
      showErr(err);
    }
    return;
  }
  if (e.target.closest('[data-go-phone]')) return step('phone', { phone: pending?.phone });
  if (e.target.closest('[data-go-email]')) return step('email', { email: otpEmail });
  if (e.target.closest('[data-use-pass]')) return step('pass', { mode: 'in', email: $('[name=email]', dlg)?.value.trim() });
  if (e.target.closest('[data-use-code]')) return step('email', { email: $('[name=email]', dlg)?.value.trim() });
  if (e.target.closest('[data-back]')) return step('choose');
  const mode = e.target.closest('[data-mode]');
  if (mode && mode.tagName === 'BUTTON') return step('pass', { mode: mode.dataset.mode, email: $('[name=email]', dlg)?.value });
  if (e.target.closest('[data-forgot]')) {
    const email = $('[name=email]', dlg)?.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email || '')) return showErr(t('err.email'));
    try {
      await resetPassword(email);
      showErr(t('acc.resetSent', { email }));
    } catch (err) {
      showErr(err);
    }
    return;
  }
  if (e.target.closest('[data-resend-mail]')) {
    try {
      await resendLink();
      resendTimer(30, '[data-resend-mail]');
    } catch (err) {
      showErr(err);
    }
    return;
  }
  if (e.target.closest('[data-other]')) {
    await signOut();
    return step('email');
  }
  if (e.target.closest('[data-recheck]')) {
    busy(true);
    try {
      if (await recheck()) return step('done');
      busy(false);
      showErr(t('acc.notYet'));
    } catch (err) {
      busy(false);
      showErr(err);
    }
    return;
  }
  if (e.target.closest('[data-resend]')) return sendAndShowCode(pending.phone);
  if (e.target.closest('[data-auth-done]')) {
    const then = afterAuth;
    closeAuth();
    then?.();
  }
}
async function sendAndShowCode(phone) {
  busy(true);
  try {
    const demoCode = await sendCode(phone);
    step('code', { phone, demoCode });
  } catch (err) {
    busy(false);
    showErr(err);
    captcha?.clear?.();
    captcha = null;
  }
}
async function onDialogSubmit(e) {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === 'otp-email') {
    const email = f.email.value.trim().toLowerCase();
    if (email === 'admin') return step('pass', { mode: 'in', email: 'admin' }); // the admin keeps its password
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showErr(t('err.email'));
    busy(true);
    try {
      const demoCode = await sendEmailCode(email);
      step('otp', { email, demoCode });
    } catch (err) {
      busy(false);
      if (!err?.off) return showErr(err);
      step('pass', { mode: 'in', email });
      showErr(t('otp.off'));
    }
    return;
  }
  if (f.dataset.form === 'email') {
    let email = f.email.value.trim(), pass = f.pass.value;
    if (f.dataset.mode === 'in' && email.toLowerCase() === 'admin') email = ADMIN_EMAIL;
    if (!/^\S+@\S+\.\S+$/.test(email)) return showErr(t('err.email'));
    if (pass.length < 6) return showErr(t('err.weak'));
    busy(true);
    try {
      await emailAuth(f.dataset.mode, email, pass, f.elements.name?.value?.trim());
      if (isAdminUser()) return closeAuth(), (location.hash = '#/admin');
      step(verified() ? 'done' : 'check');
    } catch (err) {
      busy(false);
      showErr(/operation-not-allowed/.test(err?.code || '') ? t('err.emailOff') : err);
    }
    return;
  }
  if (f.dataset.form === 'phone') {
    let v = f.phone.value.replace(/[\s()-]/g, '');
    if (/^\d{9}$/.test(v)) v = '+998' + v;
    if (/^998\d{9}$/.test(v)) v = '+' + v;
    if (!/^\+\d{10,15}$/.test(v)) return showErr(t('err.phone'));
    return sendAndShowCode(v);
  }
  if (f.dataset.form === 'code') {
    busy(true);
    try {
      await confirmCode(f.code.value.trim());
      step('done');
    } catch (err) {
      busy(false);
      showErr(err);
    }
  }
}

/** open sign-in; `then` runs once the email is confirmed */
export function openAuth(then) {
  afterAuth = then || null;
  dialog().hidden = false;
  document.body.classList.add('lock');
  step(user && !verified() ? 'check' : 'choose');
}
function closeAuth() {
  if (!dlg) return;
  dlg.hidden = true;
  dropPad();
  clearInterval(resendT);
  afterAuth = null;
  if (!$('#modal') || $('#modal').hidden) document.body.classList.remove('lock');
}
const requireAuth = (then) => (verified() ? then() : openAuth(then));

// ---------------------------------------------------------------- header: balance beside My account
let lastBalance = null;
function paintBalance(v) {
  if (typeof v === 'number') lastBalance = v;
  const btn = $('#acctBtn');
  if (!btn) return;
  let el = $('#hdrBal');
  if (!el) {
    el = document.createElement('a');
    el.id = 'hdrBal';
    el.className = 'hdr-bal';
    el.href = '#/account';
    btn.before(el);
  }
  const show = verified() && !isAdminUser() && lastBalance !== null;
  el.hidden = !show;
  if (show) {
    el.innerHTML = `<span class="hdr-bal-l">${t('bal.h')}</span><b>${M(lastBalance)}</b>`;
    el.setAttribute('aria-label', `${t('bal.h')}: ${money(lastBalance)}`);
  }
}

// ---------------------------------------------------------------- header button
function paintButton() {
  const b = $('#acctBtn');
  if (!b) return;
  const initials = (user?.name || '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  b.innerHTML = isAdminUser()
    ? `<span class="acct-ava">A</span><span class="acct-t">Admin</span>`
    : verified()
    ? `<span class="acct-ava">${esc(initials || '✓')}</span><span class="acct-t">${t('acc.account')}</span>`
    : `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor"><circle cx="8" cy="5.5" r="3"/><path d="M2.5 14.5c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2"/></svg><span class="acct-t">${t('acc.signIn')}</span>`;
  paintBalance();
}

// ---------------------------------------------------------------- views and likes (counted by the server: api/site.js, stats/{id})
const EYE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1 8s2.6-5 7-5 7 5 7 5-2.6 5-7 5-7-5-7-5z"/><circle cx="8" cy="8" r="2.2"/></svg>';
const HEART = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14s-5.5-3.4-5.5-7.4A3 3 0 0 1 8 4.4a3 3 0 0 1 5.5 2.2C13.5 10.6 8 14 8 14z"/></svg>';
const compactN = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
function deviceId() {
  let d = localStorage.getItem('oltin.dev');
  if (!d || !/^[A-Za-z0-9-]{16,64}$/.test(d)) localStorage.setItem('oltin.dev', (d = crypto.randomUUID?.() || Array.from({ length: 32 }, () => ((Math.random() * 16) | 0).toString(16)).join('')));
  return d;
}
const counter = (id, n = {}) => `<span class="own-stat" data-stat="${esc(id)}" title="${t('own.views')} · ${t('own.likes')}">${EYE}<b data-v>${compactN(n.views || 0)}</b><i class="h">${HEART}</i><b data-l>${compactN(n.likes || 0)}</b></span>`;
function paintStat(el, n) {
  el.querySelector('[data-v]').textContent = compactN(n.views || 0);
  el.querySelector('[data-l]').textContent = compactN(n.likes || 0);
}
/** fill every counter under root with the latest numbers */
async function paintStats(root) {
  if (!LIVE || !root) return;
  const els = [...root.querySelectorAll('[data-stat]')];
  const ids = [...new Set(els.map((e) => e.dataset.stat))].slice(0, 40);
  if (!ids.length) return;
  try {
    const r = await fetch(`/api/site?a=stats&ids=${ids.map(encodeURIComponent).join(',')}&dev=${deviceId()}`);
    if (!r.ok) return;
    const all = await r.json();
    els.forEach((e) => all[e.dataset.stat] && paintStat(e, all[e.dataset.stat]));
    root.querySelectorAll('[data-like]').forEach((b) => all[b.dataset.like] && b.classList.toggle('on', !!all[b.dataset.like].liked));
  } catch {}
}
const post = (a, data) => fetch(`/api/site?a=${a}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// ---------------------------------------------------------------- cards and sections
function card(l, big = false) {
  const plus = l.plan === 'proplus';
  const free = l.plan === 'free';
  return `<a class="own-card${big && !free ? ' big' : ''}${free ? ' free' : ''}" href="#/owner/${esc(l.id)}">
    <div class="own-ph"><img src="${esc(l.photos[0])}" alt="${esc(l.title)}" loading="lazy">${plus ? '<span class="own-badge">Pro+</span>' : ''}<span class="own-n">${l.photos.length}</span>${counter('o-' + l.id)}</div>
    <div class="own-tx"><span class="own-loc">${esc(l.district)} · ${t('type.' + l.type)}</span><b>${esc(l.title)}</b>
      <span class="own-pr">${usd(l.price)} <small>${uzs(l.price)}</small></span>
      <span class="own-meta">${l.area} ${getLang() === 'ru' ? 'м²' : 'm²'} · ${l.beds} ${t('form.beds').toLowerCase()} · ${l.levels} ${t('form.levels').toLowerCase()}</span></div>
  </a>`;
}
export async function renderOwners() {
  const host = $('#ownersHost');
  if (!host) return;
  let list = [];
  try {
    list = (await store.listLive()).filter((l) => l.plan === 'proplus').slice(0, 6);
  } catch (e) {
    console.warn(e);
  }
  host.innerHTML = `<div class="sec-head own-head"><div><span class="eyebrow">${t('sell.eyebrow')}</span><h2>${t('own.title')}</h2><p>${t('own.p')}</p></div>
      <div class="own-actions"><a class="btn btn-ghost" href="#/owners">${t('own.all')}</a><a class="btn btn-green" href="#/sell">${t('own.cta')} <span class="arr">→</span></a></div></div>
    ${list.length ? `<div class="own-grid">${list.map((l, i) => card(l, i === 0)).join('')}</div>` : `<div class="own-empty"><p>${t('own.empty')}</p><a class="btn btn-green" href="#/sell">${t('own.cta')}</a></div>`}`;
  paintStats(host);
}

// ---------------------------------------------------------------- pages (#/sell, #/sell/<plan>, #/account, #/owners, #/owner/<id>)
const planCard = (k) => {
  const p = ACCOUNT.plans[k];
  const n = { free: 4, pro: 4, proplus: 7 }[k];
  return `<div class="plan${k === 'proplus' ? ' plus' : ''}${k === 'free' ? ' free' : ''}">
    ${k === 'proplus' ? `<span class="plan-tag">${t('sell.popular')}</span>` : ''}
    <h3>${planName(k)}</h3>
    <div class="plan-price"><b>${M(p.price)}</b><span>${p.days ? t('sell.days', { n: p.days }) : t('sell.forever')}</span></div>
    <ul>${Array.from({ length: n }, (_, i) => `<li>${t(`plan.${k}.${i + 1}`, { n: p.photos, d: p.days })}</li>`).join('')}</ul>
    <a class="btn ${k === 'proplus' ? 'btn-green' : 'btn-ghost'}" href="#/sell/${k}">${t('sell.choose', { plan: planName(k) })}</a>
  </div>`;
};

function formHTML(plan) {
  const P = ACCOUNT.plans[plan];
  const num = (n, l, o = {}) => `<label>${t(l)}<input name="${n}" type="number" inputmode="numeric" min="${o.min ?? 1}" ${o.max ? `max="${o.max}"` : ''} ${o.req === false ? '' : 'required'} value="${o.v ?? ''}"></label>`;
  return `<section class="sell-form-page">
    <a class="back" href="#/sell">← ${t('nav.sell')}</a>
    <h1>${t('form.h1', { plan: planName(plan) })}</h1>
    <form class="sell-form" id="sellForm" novalidate>
      <fieldset><legend>${t('form.photos')}</legend><p class="hint">${t('form.photosP', { n: P.photos })}</p>
        <label class="drop" id="drop"><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden id="files"><span>${t('form.drop')}</span></label>
        <div class="up-thumbs" id="thumbs"></div></fieldset>
      <fieldset><legend>${t('form.home')}</legend><div class="grid2">
        <label>${t('form.type')}<select name="type">${TYPES.map((k) => `<option value="${k}">${t('type.' + k)}</option>`).join('')}</select></label>
        <label>${t('form.district')}<input name="district" list="districtList" required maxlength="60"><datalist id="districtList">${DISTRICTS.map((d) => `<option value="${esc(d)}">`).join('')}</datalist></label>
        <label class="wide">${t('form.titleL')}<input name="title" required maxlength="80" placeholder="${esc(t('form.titlePh'))}"></label>
        <label class="wide">${t('form.address')}<input name="address" maxlength="120" autocomplete="street-address"></label>
        <label class="price-l">${t('form.price')}<span class="price-in"><input name="price" type="text" inputmode="numeric" autocomplete="off" required placeholder="1,000,000"><span class="ccy" role="radiogroup" aria-label="${esc(t('form.ccy'))}">${['USD', 'UZS'].map((c) => `<button type="button" role="radio" data-ccy="${c}" aria-checked="${c === cur()}">${c}</button>`).join('')}</span></span><small class="uzs" id="uzsOut"></small></label>
        ${num('area', 'form.area', { min: 20 })}
        ${num('plot', 'form.plot', { req: false, min: 0 })}
        ${num('beds', 'form.beds', { max: 30 })}
        ${num('baths', 'form.baths', { max: 30 })}
        ${num('levels', 'form.levels', { max: 80, v: 1 })}
        <label class="wide">${t('form.desc')}<textarea name="desc" rows="5" maxlength="3000" required placeholder="${esc(t('form.descPh'))}"></textarea></label>
      </div></fieldset>
      <fieldset><legend>${t('form.you')}</legend><div class="grid2">
        <label>${t('form.fullName')}<input name="name" required maxlength="80" autocomplete="name" value="${esc(user?.name || '')}"></label>
        <label>${t('form.phoneL')}<input name="phone" type="tel" inputmode="tel" required maxlength="20" autocomplete="tel" value="${esc(user?.phone || '+998 ')}"></label>
        <label>${t('form.tg')}<input name="tg" maxlength="40" placeholder="@username"></label>
      </div>
      <label class="check"><input type="checkbox" name="owner" required><span>${t('form.owner')}</span></label></fieldset>
      <p class="form-err" role="alert" hidden></p>
      <button class="btn btn-green big" type="submit">${P.price ? t('form.publish', { price: M(P.price) }) : t('form.publishFree')} <span class="arr">→</span></button>
      <p class="fine">${P.price ? t('bal.cost', { price: M(P.price), d: P.days }) : t('bal.costFree', { d: P.days })}</p>
    </form>
  </section>`;
}

function bindForm(view, plan) {
  const P = ACCOUNT.plans[plan];
  const form = $('#sellForm', view);
  const files = [];
  const thumbs = $('#thumbs', view);
  const err = $('.form-err', view);
  const say = (m) => ((err.textContent = m), (err.hidden = !m), m && err.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  const paint = () => {
    thumbs.innerHTML = files.map((f, i) => `<figure class="thumb"><img src="${f.url}" alt="">${i === 0 ? `<span class="cover">${t('form.cover')}</span>` : `<button type="button" data-cover="${i}">${t('form.cover')}</button>`}<button type="button" class="rm" data-rm="${i}" aria-label="${t('form.remove')}">×</button></figure>`).join('');
  };
  const add = (list) => {
    for (const f of list) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) continue;
      if (files.length >= P.photos) {
        say(t('form.tooMany', { n: P.photos, plan: planName(plan) }));
        break;
      }
      files.push({ file: f, url: URL.createObjectURL(f) });
    }
    paint();
  };
  $('#files', view).addEventListener('change', (e) => (add(e.target.files), (e.target.value = '')));
  const drop = $('#drop', view);
  drop.addEventListener('dragover', (e) => (e.preventDefault(), drop.classList.add('over')));
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => (e.preventDefault(), drop.classList.remove('over'), add(e.dataTransfer.files)));
  thumbs.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    const cv = e.target.closest('[data-cover]');
    if (rm) URL.revokeObjectURL(files.splice(+rm.dataset.rm, 1)[0].url);
    if (cv) files.unshift(files.splice(+cv.dataset.cover, 1)[0]);
    paint();
  });
  // the price: typed in USD or so'm, shown as 1,000,000 while typing, kept in USD
  let ccy = cur();
  const priceNum = () => +digits(form.price.value);
  const priceUSD = () => (ccy === 'USD' ? priceNum() : Math.round(priceNum() / UZS_RATE));
  const showOther = () => {
    const n = priceNum();
    $('#uzsOut', view).textContent = !n ? '' : ccy === 'USD' ? uzs(n) : `≈ ${usd(n / UZS_RATE)}`;
  };
  form.price.addEventListener('input', () => {
    const el = form.price;
    const before = digits(el.value.slice(0, el.selectionStart)).length; // keep the caret after the same digit
    const d = digits(el.value).replace(/^0+/, '').slice(0, 15);
    el.value = d ? group(+d) : '';
    let pos = 0;
    for (let seen = 0; pos < el.value.length && seen < before; pos++) if (/\d/.test(el.value[pos])) seen++;
    el.setSelectionRange(pos, pos);
    showOther();
  });
  view.querySelectorAll('[data-ccy]').forEach((b) =>
    b.addEventListener('click', () => {
      ccy = b.dataset.ccy;
      view.querySelectorAll('[data-ccy]').forEach((x) => x.setAttribute('aria-checked', x === b));
      showOther();
      form.price.focus();
    }),
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('');
    if (files.length < ACCOUNT.minPhotos) return say(t('form.need', { n: ACCOUNT.minPhotos }));
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    const v = Object.fromEntries(new FormData(form));
    if (digits(v.phone).length < 9) return say(t('err.phone'));
    if (priceUSD() < 1000) return say(t('form.priceMin', { min: ccy === 'USD' ? usd(1000) : som(1000 * UZS_RATE) }));
    const data = {
      plan, type: TYPES.includes(v.type) ? v.type : 'Villa', title: v.title.trim(), district: v.district.trim(), address: v.address.trim(),
      price: priceUSD(), ccy, area: +v.area, plot: +v.plot || 0, beds: +v.beds, baths: +v.baths, levels: +v.levels, desc: v.desc.trim(),
      name: v.name.trim(), phone: v.phone.replace(/[^\d+]/g, '').slice(0, 16), tg: tgName(v.tg),
    };
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    try {
      const blobs = [];
      for (const f of files) blobs.push(await shrink(f.file));
      const label = btn.innerHTML;
      let id;
      try {
        id = await store.create(data, blobs, (k) => (btn.textContent = t('form.saving', { n: Math.round(k * 100) })));
      } catch (err2) {
        console.warn(err2);
        btn.disabled = false;
        btn.innerHTML = label;
        return say(t('err.generic') + (err2?.code ? ` (${err2.code})` : ''));
      }
      btn.textContent = t('bal.publishing');
      try {
        await wallet.pay(id); // the price leaves the balance and the home goes live, both on the server
      } catch (err3) {
        // the listing is saved: it waits in My account until it is paid for
        form.hidden = true;
        $('#sellHost', view).insertAdjacentHTML('beforeend', `<div class="own-empty"><p>${walletErr(err3)}</p><a class="btn btn-green" href="#/account">${t('my.h1')}</a></div>`);
        return;
      }
      ctx.toast(t('bal.published'));
      renderOwners();
      location.hash = `#/owner/${id}`;
    } catch (err2) {
      console.warn(err2);
      btn.disabled = false;
      btn.innerHTML = `${t('form.next')} <span class="arr">→</span>`;
      say(t('err.generic'));
    }
  });
}

function detailHTML(l) {
  const plus = l.plan === 'proplus';
  const wa = digits(l.phone);
  return `<section class="own-page">
    <a class="back" href="#/owners">← ${t('own.title').replace(/<[^>]+>/g, '')}</a>
    <div class="own-gal"><img class="own-main" id="ownMain" src="${esc(l.photos[0])}" alt="${esc(l.title)}">
      <div class="own-strip">${l.photos.map((p, i) => `<button type="button" data-ph="${i}" class="${i ? '' : 'on'}"><img src="${esc(p)}" alt="" loading="lazy"></button>`).join('')}</div></div>
    <div class="own-info">
      <span class="own-loc">${esc(l.district)} · ${t('type.' + l.type)}${plus ? ' · <span class="own-badge inline">Pro+</span>' : ''}</span>
      <h1>${esc(l.title)}</h1>
      <div class="own-price">${usd(l.price)} <small>${uzs(l.price)}</small></div>
      <div class="own-social">${counter('o-' + l.id)}<button type="button" class="own-like" data-like="o-${esc(l.id)}" aria-pressed="false">${HEART}<span>${t('own.like')}</span></button></div>
      <dl class="own-dl">
        <div><dt>${t('form.area')}</dt><dd>${l.area}</dd></div>
        ${l.plot ? `<div><dt>${t('form.plot').replace(/\s*\(.*\)/, '')}</dt><dd>${l.plot}</dd></div>` : ''}
        <div><dt>${t('form.beds')}</dt><dd>${l.beds}</dd></div><div><dt>${t('form.baths')}</dt><dd>${l.baths}</dd></div><div><dt>${t('form.levels')}</dt><dd>${l.levels}</dd></div>
      </dl>
      <p class="own-desc">${esc(l.desc).replace(/\n/g, '<br>')}</p>
      <div class="own-contact"><span>${t('own.owner')}</span><b>${esc(l.name)}</b>
        <a class="btn btn-green" href="tel:+${wa}">${t('own.call')} · ${esc(l.phone)}</a>
        ${plus && l.tg ? `<a class="btn btn-ghost" href="https://t.me/${esc(l.tg)}" target="_blank" rel="noopener">${t('own.write')}</a>` : ''}
        ${plus ? `<a class="btn btn-ghost" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div>
      <p class="fine">${t('own.posted', { d: date(l.created) })}</p>
    </div>
  </section>`;
}

function statusText(l) {
  if (l.plan === 'free' && isLive(l)) return `<span class="st live">${t('my.st.free')}</span>`;
  if (l.status === 'live' && l.expires > Date.now()) return `<span class="st live">${t('my.st.live', { d: date(l.expires) })}</span>`;
  if (l.status === 'live') return `<span class="st">${t('my.st.expired')}</span>`;
  return `<span class="st wait">${t('my.st.unpaid')}</span>`;
}

const loading = '<div class="own-loading" aria-busy="true"></div>';
export const ACCOUNT_PAGES = {
  sell: {
    plain: true,
    html: (plan) => (plan && ACCOUNT.plans[plan] ? `<div id="sellHost">${loading}</div>` : `<section class="sell-page">
        <div class="sell-hero"><span class="eyebrow">${t('sell.eyebrow')}</span><h1>${t('sell.h1')}</h1><p>${t('sell.p')}</p></div>
        <div class="plans three">${planCard('free')}${planCard('pro')}${planCard('proplus')}</div>
        <div class="sell-steps"><h2>${t('sell.steps')}</h2><ol>${[1, 2, 3, 4].map((i) => `<li><span>0${i}</span>${t('sell.s' + i)}</li>`).join('')}</ol></div>
      </section>`),
    bind(view, plan) {
      // advertising a home starts with signing in: the dialog opens as soon as the sell page does
      if (!plan || !ACCOUNT.plans[plan]) return void (verified() || openAuth());
      const P = ACCOUNT.plans[plan];
      const show = async () => {
        const host = $('#sellHost', view);
        if (!host) return;
        // pay first: the form opens once the balance covers the plan
        const w = P.price ? await wallet.get().catch(() => ({ balance: 0, tx: [] })) : { balance: 0 };
        if (!$('#sellHost', view)) return;
        const need = P.price - w.balance;
        const bar = P.price ? `<div class="bal-bar"><span>${t('bal.h')}: <b>${M(w.balance)}</b></span><span>${t('bal.plan', { plan: planName(plan) })}: <b>${M(P.price)}</b></span></div>` : '';
        if (need > 0) {
          host.innerHTML = `<section class="sell-form-page"><a class="back" href="#/sell">← ${t('nav.sell')}</a>${bar}
            <div class="bal-gate"><h1>${t('bal.gateH')}</h1><p>${t('bal.gateP', { plan: planName(plan), price: M(P.price), need: M(need) })}</p>${topupHTML(need)}</div></section>`;
          view._afterTopup = show;
          return;
        }
        host.innerHTML = formHTML(plan);
        if (bar) $('.sell-form-page h1', host).insertAdjacentHTML('afterend', bar);
        applyStatic(view);
        bindForm(view, plan);
      };
      requireAuth(show);
      if (!verified()) $('#sellHost', view).innerHTML = `<div class="own-empty"><p>${t('acc.p')}</p><button class="btn btn-green" data-open-auth>${t('acc.signIn')}</button></div>`;
    },
  },
  account: {
    plain: true,
    html: () => `<section class="my-page"><div class="my-head"><h1>${t('my.h1')}</h1><div id="myWho"></div></div><div id="myBal"></div><h2>${t('my.listings')}</h2><div id="myList">${loading}</div></section>`,
    async bind(view) {
      const paint = async () => {
        if (!verified()) {
          $('#myWho', view).innerHTML = '';
          $('#myList', view).innerHTML = `<div class="own-empty"><p>${t('acc.p')}</p><button class="btn btn-green" data-open-auth>${t('acc.signIn')}</button></div>`;
          return;
        }
        $('#myWho', view).innerHTML = `<span>${t('acc.welcome', { name: esc(user.name || user.email || user.phone) })}</span><a class="btn btn-ghost" href="#/admin" data-admin-link hidden>Admin</a><button class="btn btn-ghost" data-sign-out>${t('acc.signOut')}</button>`;
        isAdmin().then((a) => a && $('[data-admin-link]', view)?.removeAttribute('hidden'));
        const [mine, w] = await Promise.all([store.listMine(), wallet.get().catch(() => ({ balance: 0, tx: [] }))]);
        $('#myBal', view).innerHTML = balanceHTML(w);
        $('#myList', view).innerHTML = mine.length
          ? `<div class="my-list">${mine.map((l) => `<div class="my-row"><img src="${esc(l.photos[0])}" alt=""><div><b>${esc(l.title)}</b><span>${planName(l.plan)} · ${usd(l.price)}</span>${statusText(l)}${isLive(l) ? counter('o-' + l.id) : ''}</div>
              <div class="my-acts">${!isLive(l) ? `<button class="btn btn-green" data-pay="${esc(l.id)}">${ACCOUNT.plans[l.plan]?.price ? t('form.publish', { price: M(ACCOUNT.plans[l.plan].price) }) : t('form.publishFree')}</button>` : `<a class="btn btn-ghost" href="#/owner/${esc(l.id)}">${t('my.view')}</a>`}<button class="link" data-del="${esc(l.id)}">${t('my.delete')}</button></div></div>`).join('')}</div>
             <a class="btn btn-ghost" href="#/sell">${t('my.new')}</a>`
          : `<div class="own-empty"><p>${t('my.none')}</p><a class="btn btn-green" href="#/sell">${t('my.new')}</a></div>`;
        view._mine = mine;
        paintStats(view);
      };
      view._paint = paint;
      view._afterTopup = paint;
      await paint();
    },
  },
  admin: {
    plain: true,
    html: () => `<section class="adm"><div class="adm-head"><div><span class="eyebrow">Oltin</span><h1>Admin panel</h1><p>Call-back requests, booked viewings and assistant chats.</p></div><div id="admWho"></div></div><div id="admBody">${loading}</div></section>`,
    async bind(view) {
      const body = $('#admBody', view);
      let all = [], filter = 'all', q = '';
      const KIND = { callback: 'Call-back', viewing: 'Viewing', assistant: 'Assistant' };
      const kindOf = (l) => (l.via === 'assistant' ? 'assistant' : l.kind === 'viewing' ? 'viewing' : 'callback');
      const when = (l) => new Date(l.created || Date.parse(l.at) || 0).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const home = (id) => PROPERTIES.find((p) => p.id === id);
      const STAT = ['new', 'called', 'booked', 'done', 'lost'];
      const paintList = () => {
        const rows = all.filter((l) => (filter === 'all' || l.status === filter || kindOf(l) === filter) && (!q || JSON.stringify(l).toLowerCase().includes(q)));
        const n = (f) => all.filter(f).length;
        $('#admList', view).innerHTML = rows.length
          ? `<div class="adm-table" role="table">${rows
              .map((l) => {
                const h = home(l.property);
                const detail = [l.date && l.time ? `📅 ${l.date} · ${l.time}` : '', l.topic && `Topic: ${l.topic}`, l.wish && `Wants: ${l.wish}`, l.message, l.email && `✉ ${l.email}`].filter(Boolean).map(esc).join('<br>');
                return `<div class="adm-row s-${esc(l.status)}" role="row">
                  <span class="adm-when">${when(l)}</span>
                  <span class="adm-kind k-${kindOf(l)}">${KIND[kindOf(l)]}</span>
                  <span class="adm-who"><b>${esc(l.name || '—')}</b><a href="tel:${esc((l.phone || '').replace(/[^\d+]/g, ''))}">${esc(l.phone || '')}</a></span>
                  <span class="adm-home">${h ? `<a href="#/home/${h.id}">${esc(h.title)}</a>` : '—'}</span>
                  <span class="adm-det">${detail || '<i>—</i>'}</span>
                  <select data-lead="${esc(l.id)}" aria-label="Status">${STAT.map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
                </div>`;
              })
              .join('')}</div>`
          : '<div class="own-empty"><p>No requests here yet.</p></div>';
        view.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
        $('#admStats', view).innerHTML = [
          ['Total', all.length], ['New', n((l) => l.status === 'new')], ['Called', n((l) => l.status === 'called')],
          ['Viewings', n((l) => kindOf(l) === 'viewing')], ['Assistant', n((l) => kindOf(l) === 'assistant')], ['Today', n((l) => Date.now() - (l.created || 0) < DAY)],
        ].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
      };
      const paint = async () => {
        if (!user) {
          $('#admWho', view).innerHTML = '';
          body.innerHTML = `<div class="own-empty"><p>Sign in with the admin account to see requests.</p><button class="btn btn-green" data-open-auth>${t('acc.signIn')}</button></div>`;
          return;
        }
        $('#admWho', view).innerHTML = `<span>${esc(user.email || user.name)}</span><button class="btn btn-ghost" data-sign-out>${t('acc.signOut')}</button>`;
        if (!(await isAdmin())) {
          body.innerHTML = `<div class="adm-setup"><h2>This account is not an admin yet</h2>
            <p>To make it one, open the Firebase console → <b>Firestore Database</b> → <b>Data</b> → <b>+ Start collection</b>.</p>
            <ol><li>Collection ID: <code>admins</code></li><li>Document ID: <code id="admUid">${esc(user.uid)}</code> <button class="link" data-copy-uid>copy</button></li><li>Add a field <code>role</code> = <code>admin</code>, then <b>Save</b>, and reload this page.</li></ol></div>`;
          return;
        }
        body.innerHTML = `<div class="adm-stats" id="admStats"></div>
          <div class="adm-bar"><div class="adm-filters">${['all', 'new', 'called', 'booked', 'done', 'callback', 'viewing', 'assistant'].map((f) => `<button data-f="${f}">${f}</button>`).join('')}</div>
          <input type="search" placeholder="Search name, phone, home…" id="admQ"><button class="btn btn-ghost" data-refresh>Refresh</button></div><div id="admList">${loading}</div>`;
        try {
          all = await leads.list();
        } catch (e) {
          console.warn(e);
          $('#admList', view).innerHTML = `<div class="own-empty"><p>Could not load requests (${esc(e.code || e.message)}). Check that the latest database rules are published.</p></div>`;
          return;
        }
        paintList();
      };
      body.addEventListener('click', async (e) => {
        const f = e.target.closest('[data-f]');
        if (f) return (filter = f.dataset.f), paintList();
        if (e.target.closest('[data-refresh]')) return paint();
        if (e.target.closest('[data-copy-uid]')) return navigator.clipboard?.writeText(user.uid).then(() => ctx?.toast?.('Copied'));
      });
      body.addEventListener('input', (e) => e.target.id === 'admQ' && ((q = e.target.value.trim().toLowerCase()), paintList()));
      body.addEventListener('change', async (e) => {
        const sel = e.target.closest('[data-lead]');
        if (!sel) return;
        const l = all.find((x) => x.id === sel.dataset.lead);
        try {
          await leads.setStatus(l.id, sel.value);
          l.status = sel.value;
          paintList();
        } catch (err) {
          ctx?.toast?.('Could not save: ' + (err.code || err.message));
        }
      });
      view._paint = paint;
      await paint();
    },
  },
  owners: {
    plain: true,
    html: () => `<section class="owners-page"><div class="sec-head own-head"><div><span class="eyebrow">${t('sell.eyebrow')}</span><h1>${t('own.title')}</h1><p>${t('own.p')}</p></div><a class="btn btn-green" href="#/sell">${t('own.cta')} <span class="arr">→</span></a></div><div id="ownAll">${loading}</div></section>`,
    async bind(view) {
      const list = await store.listLive().catch(() => []);
      $('#ownAll', view).innerHTML = list.length ? `<div class="own-grid">${list.map((l) => card(l, l.plan === 'proplus')).join('')}</div>` : `<div class="own-empty"><p>${t('own.empty')}</p><a class="btn btn-green" href="#/sell">${t('own.cta')}</a></div>`;
      paintStats(view);
    },
  },
  owner: {
    plain: true,
    html: () => `<div id="ownOne">${loading}</div>`,
    async bind(view, id) {
      const l = await store.get(id);
      const ok = l && (isLive(l) || l.uid === user?.uid);
      $('#ownOne', view).innerHTML = ok ? detailHTML(l) : `<div class="own-empty"><p>${t('own.empty')}</p><a class="btn btn-ghost" href="#/owners">${t('own.all')}</a></div>`;
      if (ok && LIVE && isLive(l)) {
        // one view per visitor per day (the server checks), then the likes this device already gave
        post('view', { id: 'o-' + l.id }).then((n) => n && view.querySelectorAll('[data-stat]').forEach((e) => paintStat(e, n)));
        paintStats(view);
      }
      $('#ownOne', view).addEventListener('click', async (e) => {
        const lk = e.target.closest('[data-like]');
        if (lk) {
          if (!LIVE) return;
          const on = !lk.classList.contains('on');
          lk.classList.toggle('on', on); // feels instant; the server's answer corrects it
          lk.setAttribute('aria-pressed', String(on));
          const n = await post('like', { id: lk.dataset.like, dev: deviceId(), on });
          if (n) {
            lk.classList.toggle('on', n.liked);
            view.querySelectorAll('[data-stat]').forEach((x) => paintStat(x, n));
          }
          return;
        }
        const b = e.target.closest('[data-ph]');
        if (!b) return;
        $('#ownMain', view).src = l.photos[+b.dataset.ph];
        view.querySelectorAll('[data-ph]').forEach((x) => x.classList.toggle('on', x === b));
      });
    },
  },
};

// ---------------------------------------------------------------- start
export async function initAccount(c) {
  ctx = c;
  paintButton();
  $('#acctBtn')?.addEventListener('click', () => (isAdminUser() ? (location.hash = '#/admin') : verified() ? (location.hash = '#/account') : openAuth(() => (location.hash = '#/account'))));
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-open-auth]')) return openAuth(() => dispatchEvent(new HashChangeEvent('hashchange')));
    if (e.target.closest('[data-sign-out]')) return signOut();
    const more = e.target.closest('[data-topup-more]');
    if (more) {
      const f = more.closest('.topup').querySelector('[data-topup-form]');
      f.hidden = !f.hidden;
      more.setAttribute('aria-expanded', String(!f.hidden));
      if (!f.hidden) f.amount.focus();
      return;
    }
    const tu = e.target.closest('[data-topup]');
    if (tu) {
      const view = tu.closest('#pageView');
      if (await topUp(+tu.dataset.topup)) view?._afterTopup?.();
      return;
    }
    const pay = e.target.closest('[data-pay]');
    if (pay) {
      const view = pay.closest('#pageView');
      pay.disabled = true;
      try {
        await wallet.pay(pay.dataset.pay);
        ctx.toast(t('bal.published'));
        renderOwners();
        view?._paint?.();
      } catch (err) {
        pay.disabled = false;
        ctx.toast(walletErr(err));
        if (err?.code === 'wallet/low-balance') $('#balCard', view)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      const view = del.closest('#pageView');
      const l = view?._mine?.find((x) => x.id === del.dataset.del);
      if (l && confirm(t('my.confirmDelete'))) {
        await store.remove(l);
        view._paint?.();
        renderOwners();
      }
    }
  });
  // the currency switch in the header: plans, prices and the balance follow it
  addEventListener('oltin:currency', () => (paintMoney(), paintBalance()));
  // the custom top-up amount: typed in the visitor's currency, written 1,000,000
  document.addEventListener('input', (e) => {
    const el = e.target.closest?.('[data-topup-form] [name=amount]');
    if (!el) return;
    const d = digits(el.value).replace(/^0+/, '').slice(0, 12);
    el.value = d ? group(+d) : '';
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest?.('[data-topup-form]');
    if (!f) return;
    e.preventDefault();
    const n = +digits(f.amount.value);
    const amount = cur() === 'USD' ? Math.round((n * UZS_RATE) / 1000) * 1000 : n;
    if (amount < 10000 || amount > 50000000) return ctx.toast(t('bal.range', { min: money(10000), max: money(50000000) }));
    const view = f.closest('#pageView');
    if (await topUp(amount)) view?._afterTopup?.();
  });
  if (LIVE) {
    // Firebase is ~700 KB: start it straight away only on account pages or after
    // a sign-in redirect; otherwise once the page has loaded and gone quiet.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      FB().then(({ A, auth }) => {
        A.onAuthStateChanged(auth, (u) => setUser(fromFirebase(u)));
        A.getRedirectResult(auth).then((r) => r && openAuth()).catch((e) => console.warn(e));
      }).catch((e) => console.warn(e));
    };
    const needNow = () => /^#\/(account|admin|sell|owner)/.test(location.hash);
    const fbKeys = Object.keys(localStorage).some((k) => k.startsWith('firebase:'));
    if (needNow() || /[?&](apiKey|mode|oobCode)=/.test(location.search)) start();
    else {
      addEventListener('hashchange', () => needNow() && start());
      document.addEventListener('pointerdown', (e) => e.target.closest?.('#acctBtn,[data-auth],[href^="#/account"],[href^="#/sell"]') && start(), true);
      const later = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: fbKeys ? 1500 : 4000 }) : setTimeout(start, 2500));
      document.readyState === 'complete' ? later() : addEventListener('load', later, { once: true });
    }
  } else {
    user = demoUser();
    paintButton();
  }
  watchers.add(() => {
    const m = location.hash.match(/^#\/(account|admin|sell\/\w+)/);
    if (m && (m[1] === 'account' || m[1] === 'admin')) $('#pageView')?._paint?.();
  });
  const oh = $('#ownersHost');
  if (oh && 'IntersectionObserver' in window && !location.hash) {
    const io = new IntersectionObserver((es) => {
      if (es.some((x) => x.isIntersecting)) { io.disconnect(); renderOwners(); }
    }, { rootMargin: '800px 0px' });
    io.observe(oh);
  } else renderOwners();
}
export const onLangAccount = () => (paintButton(), renderOwners());
