// One place that turns a text description into a picture, used by the bot's /draw and the website's AI designer.
// Tries, in order: Pollinations (only with POLLINATIONS_KEY: its free no-key service now answers "402 payment
// required"), then Google's Gemini image model with the GEMINI_API_KEY the bot already has.
const env = (k, d = '') => (process.env[k] || d).trim();

async function pollinations(prompt, seed) {
  const key = env('POLLINATIONS_KEY');
  if (!key) throw new Error('pollinations: no key');
  const r = await fetch(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?width=1280&height=832&model=flux&nologo=true&seed=${seed}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(40_000),
  });
  const type = r.headers.get('content-type') || '';
  if (!r.ok || !type.startsWith('image/')) throw new Error(`pollinations ${r.status}`);
  return { buf: Buffer.from(await r.arrayBuffer()), type };
}

async function gemini(prompt) {
  const key = env('GEMINI_API_KEY');
  if (!key) throw new Error('gemini: no key');
  const models = [...new Set([env('GEMINI_IMAGE_MODEL'), 'gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'].filter(Boolean))];
  let last;
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `Create one wide landscape photograph (16:9). ${prompt}` }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const j = await r.json().catch(() => ({}));
      const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data || p.inline_data?.data);
      const d = part?.inlineData || part?.inline_data;
      if (!r.ok || !d) throw new Error(`gemini ${model} ${r.status} ${j.error?.message || j.candidates?.[0]?.finishReason || 'no image'}`);
      return { buf: Buffer.from(d.data, 'base64'), type: d.mimeType || d.mime_type || 'image/png' };
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** a picture for `prompt`; throws with every reason joined when no service could make one */
export async function makeImage(prompt, seed = Math.floor(Math.random() * 1e6)) {
  const errors = [];
  for (const f of [() => pollinations(prompt, seed), () => gemini(prompt)]) {
    try {
      const img = await f();
      if (img.buf.length < 5000) throw new Error('image too small');
      return img;
    } catch (e) {
      errors.push(e.message);
    }
  }
  throw new Error(errors.join(' | '));
}
