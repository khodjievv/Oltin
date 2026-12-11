// Films each home's 3D model into a short video tour: a slow orbit while the light goes from afternoon
// to night, with the windows and garden lights coming on. Writes public/video/<id>.mp4 and <id>.jpg
// (the poster), and lists them in VIDEO_TOURS in src/data.js. The bot sends these as "🎬 Video tour".
//
//   npx vite --port 5199 &           (the dev server, in another terminal)
//   node scripts/video-tours.mjs [id …] [--size=1280x720] [--fps=24] [--seconds=9]
// Needs Playwright (Chromium) and ffmpeg.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { PROPERTIES } from '../src/data.js';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const [W, H] = arg('size', '1280x720').split('x').map(Number);
const FPS = +arg('fps', 24), SECONDS = +arg('seconds', 9), FRAMES = FPS * SECONDS;
const BASE = arg('base', 'http://localhost:5199');
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const homes = ids.length ? PROPERTIES.filter((p) => ids.includes(p.id)) : PROPERTIES;
const out = new URL('../public/video/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync('/tmp/oltin-film-');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const listDone = () => {
  const done = PROPERTIES.map((p) => p.id).filter((id) => fs.existsSync(new URL(`${id}.mp4`, out)));
  const dataUrl = new URL('../src/data.js', import.meta.url);
  const data = fs.readFileSync(dataUrl, 'utf8').replace(/export const VIDEO_TOURS = \[[^\]]*\];/, `export const VIDEO_TOURS = ${JSON.stringify(done).replace(/","/g, '", "').replace(/"/g, "'")};`);
  fs.writeFileSync(dataUrl, data);
  return done;
};
const skip = process.argv.includes('--skip-done');
for (const p of homes) {
  if (skip && fs.existsSync(new URL(`${p.id}.mp4`, out))) continue;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await film(p);
      listDone();
      break;
    } catch (e) {
      console.warn(`${p.id}: attempt ${attempt} failed: ${e.message.split('\n')[0]}`);
    }
  }
}
await browser.close();
console.log(`VIDEO_TOURS: ${listDone().length} homes`);

async function film(p) {
  const t0 = Date.now();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.warn('  page error', e.message));
  await page.goto(`${BASE}/app.html?capture&lang=en&home=${p.id}`, { waitUntil: 'load' });
  await page.addStyleTag({ content: '.v3 > :not(canvas){display:none!important}.a-top,.a-list{display:none!important}.v3{inset:0!important}' });
  await page.waitForFunction(() => window.__cap?.stage?.model, null, { timeout: 120_000 });
  await page.evaluate(async () => {
    const s = window.__cap.stage;
    await Promise.race([s.allSkies, new Promise((r) => setTimeout(r, 60_000))]);
    s.renderer.setAnimationLoop(null); // the script draws every frame itself, at a steady pace
    s.renderer.setPixelRatio(1);
    s.resize();
    s.setAutoRotate(true);
    s.controls.autoRotateSpeed = 1.6;
  });
  await page.waitForTimeout(4000); // textures and furniture stream in
  const dir = `${tmp}/${p.id}`;
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < FRAMES; i++) {
    const k = i / (FRAMES - 1);
    const jpg = await page.evaluate(({ k, dt }) => {
      const s = window.__cap.stage;
      // afternoon → sunset → dusk → early night, eased so each phase gets its moment
      s.tod = 0.3 + (2.65 - 0.3) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
      s.manualUntil = Infinity;
      s.time += dt;
      s.applyTOD();
      s._updateFixtures(dt);
      s.model?.userData.update?.(dt, s.time);
      s.controls.update(dt);
      s.sky.position.copy(s.camera.position);
      s.composer.render();
      return s.renderer.domElement.toDataURL('image/jpeg', 0.92);
    }, { k, dt: 1 / FPS });
    fs.writeFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, Buffer.from(jpg.split(',')[1], 'base64'));
    if (i === Math.round(FRAMES * 0.3)) fs.copyFileSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, new URL(`${p.id}.jpg`, out));
  }
  await page.close();
  // H.264, small enough for Telegram to stream, plays everywhere
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-vf', 'fade=t=in:st=0:d=0.6,fade=t=out:st=' + (SECONDS - 0.8) + ':d=0.8,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', new URL(`${p.id}.mp4`, out).pathname]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${p.id}: ${(fs.statSync(new URL(`${p.id}.mp4`, out)).size / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - t0) / 1000)} s`);
}
