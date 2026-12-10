// Oltin request inbox: a Cloudflare Worker that receives the site's booking and call-back forms
// and posts each one to your Telegram chat. The bot token lives in the Worker's secrets, never in the site.
//
// Secrets / variables (see README.md):  BOT_TOKEN, CHAT_ID, ALLOWED_ORIGIN (e.g. https://oltin.uz)

const LABELS = {
  kind: 'Request', name: 'Name', phone: 'Phone', home: 'Home', date: 'Date', time: 'Time',
  note: 'Message', message: 'Message', topic: 'Topic', lang: 'Language', page: 'Page', at: 'Sent',
};
const KIND = { viewing: '🏡 Viewing request', callback: '📞 Call-back request' };
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = !env.ALLOWED_ORIGIN || origin === env.ALLOWED_ORIGIN;
    const cors = {
      'Access-Control-Allow-Origin': allowed ? origin || '*' : 'null',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST' || !allowed) return new Response('Not allowed', { status: 403, headers: cors });

    const text = await req.text();
    if (text.length > 4000) return new Response('Too large', { status: 413, headers: cors });
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return new Response('Bad JSON', { status: 400, headers: cors });
    }
    if (data.website) return new Response('{}', { status: 200, headers: cors }); // honeypot field filled: a bot
    if (!data.phone && !data.name) return new Response('Missing contact', { status: 400, headers: cors });

    const lines = [`<b>${esc(KIND[data.kind] || 'New request')}</b>`];
    for (const [k, v] of Object.entries(data)) {
      if (k === 'kind' || v == null || v === '' || typeof v === 'object') continue;
      lines.push(`<b>${esc(LABELS[k] || k)}:</b> ${esc(String(v).slice(0, 500))}`);
    }
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.CHAT_ID, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    return new Response(JSON.stringify({ ok: r.ok }), { status: r.ok ? 200 : 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
