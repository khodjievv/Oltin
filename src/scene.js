// A photograph brought to life with one WebGL2 shader (no 3D library).
//  - drag / swipe to move the view: smooth, eased, with gentle depth parallax
//  - time of day: day → sunset → dusk → night → midnight, graded from the photo itself
//  - rooms light up at random moments, garden and pool lights, moving waterfalls, stars and shooting stars
// Used for the intro and for every home's own page.
import { photoUrl } from './data.js';

// ---------- scenes ----------
// Rects are [u0, v0, u1, v1] in photo coordinates (0..1).
export const SCENES = {
  // two glass pavilions joined by a water wall (owner's picture)
  'chorvoq-cascade-house': {
    src: '/img/cascade-house.jpg',
    aspect: 1,
    base: 'day',
    zoom: 1.14,
    home: [0.5, 0.47],
    horizon: 0.36,
    zones: [
      { r: [0.118, 0.247, 0.415, 0.335], kind: 'glass', room: true }, // left, top floor
      { r: [0.125, 0.358, 0.3, 0.44], kind: 'glass', room: true }, // left, middle floor
      { r: [0.3, 0.358, 0.418, 0.44], kind: 'glass', room: true },
      { r: [0.03, 0.462, 0.31, 0.572], kind: 'glass' }, // left, garden floor
      { r: [0.31, 0.462, 0.418, 0.572], kind: 'glass' },
      { r: [0.588, 0.247, 0.892, 0.335], kind: 'glass', room: true }, // right, top floor
      { r: [0.598, 0.358, 0.75, 0.44], kind: 'glass', room: true }, // right, middle floor
      { r: [0.75, 0.358, 0.905, 0.44], kind: 'glass', room: true },
      { r: [0.592, 0.462, 0.72, 0.572], kind: 'glass' }, // right, garden floor
      { r: [0.72, 0.458, 0.995, 0.572], kind: 'glass', room: true },
    ],
    falls: [
      [0.416, 0.345, 0.596, 0.575],
      [0.335, 0.598, 0.665, 0.67],
    ],
    water: [
      [0.25, 0.565, 0.75, 0.6],
      [0.3, 0.675, 0.72, 1.0],
    ],
    mountainFall: [0.872, 0.045, 0.205],
    lamps: [
      [0.405, 0.73, 0.022], [0.6, 0.73, 0.022], [0.345, 0.8, 0.026], [0.655, 0.8, 0.026], [0.275, 0.88, 0.03], [0.72, 0.88, 0.03], [0.235, 0.97, 0.034], [0.765, 0.97, 0.034],
      [0.2, 0.628, 0.02], [0.8, 0.628, 0.02], [0.06, 0.585, 0.025], [0.95, 0.585, 0.025],
    ],
    depth: (u, v, sky) => {
      const near = Math.max(v > 0.78 ? (v - 0.78) / 0.22 : 0, u < 0.22 && v < 0.32 ? 0.8 : 0, (u < 0.16 || u > 0.86) && v > 0.6 ? 0.8 : 0);
      return Math.max(0, 0.45 + near * 0.55 - sky * 0.45);
    },
  },
  // pool pavilion at dusk (owner's picture)
  'qibray-water-pavilion': {
    src: '/img/water-pavilion.jpg',
    aspect: 675 / 1200,
    base: 'dusk',
    zoom: 1.05,
    home: [0.5, 0.48],
    horizon: 0.22,
    falls: [[0.29, 0.18, 0.535, 0.62]],
    water: [[0.0, 0.66, 1.0, 1.0], [0.27, 0.61, 0.6, 0.645]],
    zones: [
      { r: [0.27, 0.43, 0.99, 0.62], kind: 'light', room: true },
      { r: [0.22, 0.25, 0.99, 0.42], kind: 'light', room: true },
    ],
    lamps: [[0.03, 0.66, 0.05], [0.16, 0.6, 0.04]],
  },
  // the hillside villa at blue hour (Unsplash, Lissete Laverde)
  'chimgan-alpine-villa': {
    src: '1623298317883-6b70254edf31',
    aspect: 1.5,
    base: 'dusk',
    zoom: 1.12,
    home: [0.45, 0.52],
    horizon: 0.55,
    zones: [
      { r: [0.135, 0.43, 0.192, 0.57], kind: 'light', room: true },
      { r: [0.192, 0.47, 0.345, 0.635], kind: 'light', room: true },
      { r: [0.195, 0.635, 0.385, 0.795], kind: 'light' },
      { r: [0.385, 0.51, 0.488, 0.628], kind: 'light', room: true },
      { r: [0.385, 0.628, 0.492, 0.775], kind: 'light', room: true },
      { r: [0.492, 0.53, 0.56, 0.82], kind: 'light' },
      { r: [0.598, 0.5, 0.672, 0.66], kind: 'light', room: true },
      { r: [0.685, 0.49, 0.805, 0.755], kind: 'light' },
      { r: [0.13, 0.74, 0.255, 0.9], kind: 'light' },
      { r: [0.395, 0.745, 0.6, 0.86], kind: 'light' },
    ],
    depth: (u, v, sky) => {
      const near = (u < 0.2 && v < 0.62) || (u < 0.3 && v > 0.62) || (u > 0.74 && v < 0.75) ? 0.9 : v > 0.9 ? 0.6 : 0;
      return Math.max(0, 0.45 + near * 0.55 - sky * 0.45);
    },
  },
};
export const sceneFor = (p) => SCENES[p.id] || { src: p.scenePhoto || p.photos[0], aspect: 1.5, base: 'auto', zoom: 1.12, home: [0.5, 0.52], horizon: 0.45 };

// ---------- time of day ----------
export const PHASES = ['Day', 'Sunset', 'Dusk', 'Night', 'Midnight'];
const CLOCK = [14 * 60 + 20, 19 * 60 + 5, 19 * 60 + 50, 22 * 60 + 40, 24 * 60 + 30];
// grade for a photo taken in daylight
const KEYS_DAY = [
  { amb: [1, 1, 1], top: [0.3, 0.5, 0.9], bot: [0.7, 0.8, 0.92], sky: 0, stars: 0, lights: 0, lamps: 0 },
  { amb: [0.92, 0.6, 0.38], top: [0.2, 0.2, 0.45], bot: [1.0, 0.48, 0.2], sky: 0.85, stars: 0, lights: 0.25, lamps: 0.15 },
  { amb: [0.15, 0.19, 0.33], top: [0.02, 0.035, 0.12], bot: [0.26, 0.2, 0.36], sky: 0.95, stars: 0.35, lights: 1, lamps: 0.9 },
  { amb: [0.05, 0.065, 0.11], top: [0.003, 0.005, 0.018], bot: [0.025, 0.033, 0.07], sky: 1, stars: 1, lights: 1, lamps: 1 },
  { amb: [0.03, 0.04, 0.07], top: [0.0015, 0.0025, 0.01], bot: [0.012, 0.017, 0.04], sky: 1, stars: 1.35, lights: 0.65, lamps: 0.85 },
];
// grade for a photo taken at dusk with its lights already on
const KEYS_DUSK = [
  { amb: [2.4, 2.35, 2.3], top: [0.3, 0.5, 0.9], bot: [0.7, 0.8, 0.92], sky: 0.8, stars: 0, lights: 0, lamps: 0 },
  { amb: [2.0, 1.5, 1.05], top: [0.2, 0.2, 0.45], bot: [1.0, 0.48, 0.2], sky: 0.8, stars: 0, lights: 0.3, lamps: 0.15 },
  { amb: [1, 1, 1], top: [0.02, 0.035, 0.12], bot: [0.26, 0.2, 0.36], sky: 0, stars: 0.2, lights: 1, lamps: 0.9 },
  { amb: [0.3, 0.33, 0.43], top: [0.003, 0.005, 0.018], bot: [0.025, 0.033, 0.07], sky: 0.85, stars: 1, lights: 1, lamps: 1 },
  { amb: [0.17, 0.19, 0.27], top: [0.0015, 0.0025, 0.01], bot: [0.012, 0.017, 0.04], sky: 0.9, stars: 1.35, lights: 0.65, lamps: 0.85 },
];

const VERT = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uImg, uMask, uAux;
uniform float uLv[16];
uniform vec3 uAmb, uSkyTop, uSkyBot;
uniform float uSkyMix, uStars, uLampLv, uAvg, uTime, uDepthK, uHorizon, uAspect, uSharp;
uniform vec2 uOff, uTexel;
uniform vec4 uMap;
uniform vec4 uFall[3]; uniform int uNFall;
uniform vec4 uWater[3]; uniform int uNWater;
uniform vec3 uLamp[24]; uniform int uNLamp;
uniform vec4 uMet[3]; uniform float uMetP[3];
uniform vec4 uMtn;

float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
float inRect(vec2 p, vec4 r, float f){
  return smoothstep(r.x - f, r.x + f, p.x) * (1.0 - smoothstep(r.z - f, r.z + f, p.x)) * smoothstep(r.y - f, r.y + f, p.y) * (1.0 - smoothstep(r.w - f, r.w + f, p.y));
}
void main(){
  vec2 uv0 = uMap.xy + vUv * uMap.zw;
  vec4 aux0 = texture(uAux, uv0);
  vec2 uv = uv0 + uOff * (aux0.g - 0.5) * uDepthK;
  float fallW = 0.0, waterW = 0.0;
  for (int i = 0; i < 3; i++) { if (i >= uNFall) break; fallW = max(fallW, inRect(uv, uFall[i], 0.004)); }
  for (int i = 0; i < 3; i++) { if (i >= uNWater) break; waterW = max(waterW, inRect(uv, uWater[i], 0.035)); }
  // ripples on still water, a shiver on falling water
  uv.x += waterW * sin(uv.y * 900.0 + uTime * 2.3) * 0.0009;
  uv.y += waterW * sin(uv.x * 300.0 + uTime * 1.7) * 0.0006;
  uv.x += fallW * (noise(vec2(uv.x * 400.0, uv.y * 30.0 - uTime * 14.0)) - 0.5) * 0.0025;
  // past the photo's edge: a soft, blurred continuation of it
  vec2 ov = max(-uv, uv - 1.0);
  float outside = max(ov.x, ov.y);
  uv = clamp(uv, 0.001, 0.999);

  vec3 c = lin(texture(uImg, uv).rgb);
  vec3 bl = lin(texture(uImg, uv + vec2(uTexel.x, 0.0)).rgb) + lin(texture(uImg, uv - vec2(uTexel.x, 0.0)).rgb)
          + lin(texture(uImg, uv + vec2(0.0, uTexel.y)).rgb) + lin(texture(uImg, uv - vec2(0.0, uTexel.y)).rgb);
  c = max(c + (c - bl * 0.25) * uSharp, 0.0);
  if (outside > 0.0) {
    vec3 soft = lin(textureLod(uImg, uv, 5.0 + min(outside * 30.0, 2.5)).rgb) * (1.0 - smoothstep(0.0, 0.2, outside) * 0.45);
    c = mix(c, soft, smoothstep(0.0, 0.015, outside));
  }
  vec4 m = texture(uMask, uv);
  vec4 aux = texture(uAux, uv);
  float light = m.r, sky = m.b;
  int z = int(m.g * 15.0 + 0.5);
  float lv = uLv[z];
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));

  // split the photo into ambient light and its own lamps
  vec3 dark = mix(c * 0.07, vec3(L) * 0.05 + vec3(0.003, 0.005, 0.01), 0.5);
  vec3 amb = mix(c, dark, light);
  vec3 emis = max(c - amb, 0.0);
  vec3 col = amb * uAmb;

  // sky: new colour, the real clouds kept
  float h = smoothstep(0.0, uHorizon, uv.y);
  vec3 skyC = mix(uSkyTop, uSkyBot, h) * clamp(L / 0.35, 0.55, 1.5);
  col = mix(col, skyC, sky * uSkyMix);

  // stars and shooting stars
  vec2 sp = floor(uv * vec2(1500.0 * uAspect, 1500.0));
  float st = step(0.9975, hash(sp)) * (0.55 + 0.45 * sin(uTime * 1.7 + hash(sp + 3.0) * 40.0));
  col += vec3(0.75, 0.8, 1.0) * st * uStars * sky * (1.0 - h * 0.6) * 0.9;
  for (int i = 0; i < 3; i++) {
    float pr = uMetP[i];
    if (pr < 0.0) continue;
    vec2 head = uMet[i].xy + uMet[i].zw * pr;
    vec2 ab = uMet[i].zw * 0.3;
    vec2 q = uv - (head - ab);
    float t = clamp(dot(q, ab) / dot(ab, ab), 0.0, 1.0);
    vec2 dd = q - ab * t; dd.x *= uAspect;
    float fade = sin(3.14159 * clamp(pr, 0.0, 1.0));
    col += vec3(0.85, 0.9, 1.0) * smoothstep(0.0025, 0.0, length(dd)) * t * t * fade * sky * 2.0;
  }

  // lamps in the rooms
  col += emis * lv;
  float leaf = clamp((c.g - max(c.r, c.b)) * 10.0, 0.0, 1.0);
  col += vec3(1.0, 0.6, 0.3) * aux.b * lv * (0.1 + 1.5 * smoothstep(0.0, 0.5, L)) * (1.0 - 0.7 * leaf);
  col += vec3(1.0, 0.58, 0.28) * aux.r * uAvg * 0.25;

  // water: underwater lights at night, white falling water
  float ambL = dot(uAmb, vec3(0.3, 0.5, 0.2));
  col += (waterW * 0.4 + fallW) * vec3(0.35, 0.75, 1.0) * (0.1 + L * 1.5) * uLampLv * 0.35 * (1.0 - sky) * (1.0 - leaf);
  float streak = noise(vec2(uv.x * 260.0, uv.y * 7.0 - uTime * 6.0)) * noise(vec2(uv.x * 90.0, uv.y * 3.0 - uTime * 4.0));
  vec3 foam = vec3(0.92, 0.96, 1.0) * (min(ambL, 1.2) * 0.9 + uLampLv * 0.22);
  col = mix(col, foam * (0.5 + L * 0.8), fallW * smoothstep(0.25, 0.7, streak) * 0.55);

  // a thin waterfall on the mountain
  if (uMtn.w > 0.0) {
    float x = uMtn.x + sin(uv.y * 40.0) * 0.004 + (uv.y - uMtn.y) * 0.02;
    float wdt = mix(0.0016, 0.0045, smoothstep(uMtn.y, uMtn.z, uv.y));
    float rib = smoothstep(wdt, wdt * 0.3, abs(uv.x - x)) * smoothstep(uMtn.y, uMtn.y + 0.015, uv.y) * (1.0 - smoothstep(uMtn.z - 0.01, uMtn.z, uv.y));
    float n = 0.55 + 0.45 * noise(vec2(uv.x * 600.0, uv.y * 60.0 - uTime * 9.0));
    col = mix(col, vec3(0.9, 0.94, 1.0) * (min(ambL, 1.2) * 0.75 + 0.015) * n, rib * 0.8);
    float mist = exp(-pow((uv.x - x) / 0.02, 2.0)) * exp(-pow((uv.y - uMtn.z) / 0.015, 2.0));
    col += vec3(0.8, 0.85, 0.9) * mist * min(ambL, 1.2) * 0.22;
  }

  // garden lights
  for (int i = 0; i < 24; i++) {
    if (i >= uNLamp) break;
    vec2 d = uv - uLamp[i].xy; d.x *= uAspect;
    float r = uLamp[i].z, dd = dot(d, d);
    vec2 e = d * vec2(1.0, 2.4); // light pools lie flat on the ground
    col += vec3(1.0, 0.66, 0.36) * (exp(-dot(e, e) / (r * r)) * 0.2 + exp(-dd / (r * r * 0.01)) * 1.2) * uLampLv;
  }

  vec2 q2 = vUv - 0.5;
  col *= 1.0 - dot(q2, q2) * 0.5;
  col = col / (1.0 + col * 0.12);
  o = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
}`;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rand = (a, b) => a + Math.random() * (b - a);
const lerp3 = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);

function boxBlur(src, w, h, r, passes = 3) {
  let a = Float32Array.from(src), b = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0, n = 0;
        for (let k = -r; k <= r; k++) {
          const xx = x + k;
          if (xx >= 0 && xx < w) (s += a[y * w + xx]), n++;
        }
        b[y * w + x] = s / n;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0, n = 0;
        for (let k = -r; k <= r; k++) {
          const yy = y + k;
          if (yy >= 0 && yy < h) (s += b[yy * w + x]), n++;
        }
        a[y * w + x] = s / n;
      }
  }
  return a;
}
const srcUrl = (src, w) => (/^\d{9,}-[0-9a-f]+$/.test(src) ? photoUrl(src, w) : src);

export class PhotoScene {
  constructor(host, cfg, { tod = 1.35, auto = true } = {}) {
    this.host = host;
    this.cfg = cfg;
    this.tod = tod;
    this.auto = auto;
    this.zones = [{ level: 0, target: 0 }, ...(cfg.zones || []).map((z) => ({ ...z, level: 0, target: 0, at: Infinity }))];
    this.view = { cx: 0.5, cy: 0.5, tx: 0.5, ty: 0.5, vx: 0, vy: 0, mx: 0, my: 0, px: 0, py: 0 };
    this.lastInput = -1e9;
    this.time = 0;
    this.meteors = [null, null, null];
    this.nextMeteor = 2;
    this.off = [];
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hero-gl';
    const ph = host.querySelector('.hero-ph');
    ph ? ph.after(this.canvas) : host.prepend(this.canvas);
    const gl = (this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' }));
    this.ready = this._load().then(() => {
      if (this.dead) return;
      if (gl) this._initGL();
      this._initInput();
      this._buildPlan();
      this.resize();
      this.view.cx = this.view.tx = this.home[0];
      this.view.cy = this.view.ty = this.home[1];
      this._render(0, performance.now());
      this._on(window, 'resize', () => this.resize());
      this._loop();
    });
  }
  _on(t, ev, fn, o) {
    t.addEventListener(ev, fn, o);
    this.off.push(() => t.removeEventListener(ev, fn, o));
  }

  // ---------- loading & analysis ----------
  async _load() {
    const cfg = this.cfg, mobile = innerWidth < 760;
    const w = Math.min(mobile ? 1600 : 2400, Math.ceil((Math.max(innerWidth, innerHeight * cfg.aspect) * Math.min(devicePixelRatio, mobile ? 1.25 : 2) * 1.15) / 400) * 400);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = srcUrl(cfg.src, w);
    await img.decode();
    this.img = img;
    this.aspect = img.naturalWidth / img.naturalHeight;
    const W = 360, H = Math.round(360 / this.aspect);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    let sum = 0;
    for (let i = 0; i < W * H; i++) sum += (0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2]) / 255;
    const base = cfg.base === 'auto' ? (sum / (W * H) > 0.32 ? 'day' : 'dusk') : cfg.base;
    this.keys = base === 'day' ? KEYS_DAY : KEYS_DUSK;
    const zones = cfg.zones || [];
    const mask = new Uint8Array(W * H * 4), aux = new Uint8Array(W * H * 4);
    const light = new Float32Array(W * H), depth = new Float32Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x, u = (x + 0.5) / W, v = (y + 0.5) / H;
        const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
        const lum = 0.3 * r + 0.59 * gg + 0.11 * b;
        const sat = Math.max(r, gg, b) - Math.min(r, gg, b);
        let zone = 0;
        for (let k = 0; k < zones.length; k++) {
          const [u0, v0, u1, v1] = zones[k].r;
          if (u >= u0 && u <= u1 && v >= v0 && v <= v1) zone = k + 1;
        }
        const kind = zone ? zones[zone - 1].kind : null;
        // lamp light already in the photo (dusk photos only)
        let l = 0;
        if (base === 'dusk') {
          l = smooth(0.16, 0.42, lum) * smooth(0.02, 0.14, r - b);
          if (kind === 'light') l = Math.max(l, smooth(0.07, 0.24, lum) * smooth(0.0, 0.08, r - b));
        }
        // glass of a daylight photo: becomes a lit room at night (bright curtains glow more, dark frames stay dark)
        const glass = kind === 'glass' ? 1 : 0;
        // sky
        const blue = smooth(0.04, 0.14, b - r) * smooth(0.25, 0.45, b);
        const cloud = base === 'day' ? smooth(0.62, 0.82, lum) * (1 - smooth(0.06, 0.16, sat)) : 0;
        const nightSky = base === 'dusk' ? smooth(0.06, 0.16, b - r) * smooth(0.12, 0.24, b) : 0;
        const s = Math.max(blue, cloud, nightSky) * (1 - smooth((cfg.horizon || 0.45) - 0.02, (cfg.horizon || 0.45) + 0.08, v)) * (zone ? 0 : 1);
        mask[i * 4] = l * 255;
        mask[i * 4 + 1] = (zone / 15) * 255;
        mask[i * 4 + 2] = s * 255;
        mask[i * 4 + 3] = 255;
        aux[i * 4 + 2] = glass * 255;
        aux[i * 4 + 3] = 255;
        light[i] = l + glass * 0.3;
        depth[i] = cfg.depth ? cfg.depth(u, v, s) : Math.max(0, 0.45 + smooth(0.8, 1, v) * 0.4 - s * 0.45);
      }
    const glow = boxBlur(light, W, H, 6);
    const dep = boxBlur(depth, W, H, 8, 3);
    for (let i = 0; i < W * H; i++) {
      aux[i * 4] = Math.min(255, glow[i] * 3 * 255);
      aux[i * 4 + 1] = dep[i] * 255;
    }
    this.maskData = { W, H, mask, aux };
  }

  _initGL() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit, name, setup) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      setup();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(p, name), unit);
    };
    const { W, H, mask, aux } = this.maskData;
    tex(0, 'uImg', () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.img));
    // mipmaps: crisp when the photo is shown smaller than its size, and a cheap blur for the surround
    gl.activeTexture(gl.TEXTURE0);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    tex(1, 'uMask', () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, mask));
    tex(2, 'uAux', () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, aux));
    const U = (n) => gl.getUniformLocation(p, n);
    this.u = Object.fromEntries(
      ['uLv', 'uAmb', 'uSkyTop', 'uSkyBot', 'uSkyMix', 'uStars', 'uLampLv', 'uAvg', 'uTime', 'uDepthK', 'uHorizon', 'uAspect', 'uSharp', 'uOff', 'uTexel', 'uMap', 'uMet', 'uMetP'].map((n) => [n, U(n)]),
    );
    // fixed per scene
    const cfg = this.cfg, flat = (a, n) => new Float32Array(a.flat().concat(new Array(n).fill(0)).slice(0, n));
    const falls = cfg.falls || [], water = cfg.water || [], lamps = cfg.lamps || [];
    gl.uniform4fv(U('uFall'), flat(falls, 12));
    gl.uniform1i(U('uNFall'), falls.length);
    gl.uniform4fv(U('uWater'), flat(water, 12));
    gl.uniform1i(U('uNWater'), water.length);
    gl.uniform3fv(U('uLamp'), flat(lamps, 72));
    gl.uniform1i(U('uNLamp'), lamps.length);
    const mf = cfg.mountainFall;
    gl.uniform4f(U('uMtn'), mf ? mf[0] : 0, mf ? mf[1] : 0, mf ? mf[2] : 0, mf ? 1 : 0);
    gl.uniform1f(this.u.uHorizon, cfg.horizon || 0.45);
    gl.uniform1f(this.u.uAspect, this.aspect);
    gl.uniform2f(this.u.uTexel, 1 / this.img.naturalWidth, 1 / this.img.naturalHeight);
  }

  // ---------- view: drag / touch / mouse ----------
  _initInput() {
    const el = this.host, v = this.view;
    let drag = null;
    this._on(el, 'pointerdown', (e) => {
      if (e.target.closest('a, button, input, select, label, .no-drag')) return;
      drag = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, moved: false };
      v.vx = v.vy = 0;
      this.lastInput = performance.now();
    });
    this._on(window, 'pointermove', (e) => {
      const r = el.getBoundingClientRect();
      if (e.pointerType === 'mouse') {
        v.mx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
        v.my = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        el.classList.add('grabbing');
        this.onFirstDrag?.();
      }
      const now = performance.now(), dt = Math.max(12, now - drag.t);
      const ku = this.span[0] / r.width, kv = (this.span[1] / r.height) * 0.7;
      v.tx -= dx * ku;
      v.ty -= dy * kv;
      // velocity is smoothed so a jerky mouse still gives a calm glide
      v.vx = v.vx * 0.6 + ((-dx * ku) / dt) * 0.4;
      v.vy = v.vy * 0.6 + ((-dy * kv) / dt) * 0.4;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.t = now;
      this.lastInput = now;
    });
    const end = () => {
      drag = null;
      el.classList.remove('grabbing');
    };
    this._on(window, 'pointerup', end);
    this._on(window, 'pointercancel', end);
    el.tabIndex = 0;
    el.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight 1 2 3 4 5 [ ]');
    this._on(el, 'keydown', (e) => {
      if (e.target !== el) return;
      const n = '12345'.indexOf(e.key);
      if (n >= 0) return this.setTOD(n);
      if (e.key === '[' || e.key === ']') {
        const t = Math.min(4, Math.max(0, this.tod + (e.key === ']' ? 0.25 : -0.25)));
        return this.setTOD(t);
      }
      // left/right look around; up/down and space are left to scroll the page
      const d = { ArrowLeft: -0.04, ArrowRight: 0.04 }[e.key];
      if (!d) return;
      e.preventDefault();
      v.tx += d;
      this.onFirstDrag?.();
      this.lastInput = performance.now();
    });
  }

  resize() {
    const b = this.host.getBoundingClientRect();
    // a hidden host (another page is showing) still gets a sensible size
    const r = b.width ? b : { width: innerWidth, height: Math.max(innerHeight, 680) };
    // phones: a softer canvas (their screens are 3x) keeps scrolling smooth
    const dpr = Math.min(devicePixelRatio || 1, matchMedia('(pointer: coarse)').matches || innerWidth < 760 ? 1.25 : 1.75);
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.gl?.viewport(0, 0, this.canvas.width, this.canvas.height);
    const A = r.width / r.height, IA = this.aspect || this.cfg.aspect;
    const zoom = A < 1 ? 1.04 : this.cfg.zoom || 1.12;
    const cover = A > IA ? [1 / zoom, IA / A / zoom] : [A / IA / zoom, 1 / zoom];
    // zoomed out (up to ×2) so the house is seen from further away, never showing more than 1.1× the photo
    const k = Math.min(2, (this.cfg.maxSpan || 1.1) / Math.max(...cover));
    this.span = cover.map((x) => x * k);
    this.home = this.cfg.home || [0.5, 0.5];
    this.gl?.uniform1f(this.u.uSharp, Math.min(0.9, Math.max(0, (this.canvas.width / (this.img.naturalWidth * this.span[0]) - 1) * 0.6)));
    if (this.img && !this.gl) this._fallback();
  }

  _fallback() {
    if (this.fb) return;
    this.fb = this.img;
    this.img.className = 'hero-gl';
    this.canvas.replaceWith(this.img);
  }

  // ---------- time of day ----------
  _buildPlan() {
    // dusk → night → midnight → day → sunset … with random holds, so lights change at unpredictable moments
    this.plan = [
      { to: 2, hold: [9, 14] },
      { to: 3, hold: [12, 20] },
      { to: 4, hold: [9, 14] },
      { to: 0, hold: [7, 11] },
      { to: 1, hold: [6, 9] },
    ];
    this.step = { i: 0, from: this.tod, t: -2.5, dur: 8 };
    this.pausedUntil = 0;
  }
  setTOD(t, pause = 30) {
    this.tod = t;
    this.pausedUntil = this.time + pause;
    if (this.step) (this.step.from = t), (this.step.t = -pause);
    this.onTOD?.(t);
  }
  clockLabel(t = this.tod) {
    const i = Math.min(3, Math.floor(t));
    const m = Math.round(CLOCK[i] + (CLOCK[i + 1] - CLOCK[i]) * (t - i));
    return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  phaseLabel(t = this.tod) {
    return PHASES[Math.min(4, Math.round(t))];
  }
  _grade() {
    const t = Math.max(0, Math.min(4, this.tod)), i = Math.min(3, Math.floor(t)), f = smooth(0, 1, t - i);
    const a = this.keys[i], b = this.keys[i + 1];
    return { amb: lerp3(a.amb, b.amb, f), top: lerp3(a.top, b.top, f), bot: lerp3(a.bot, b.bot, f), sky: a.sky + (b.sky - a.sky) * f, stars: a.stars + (b.stars - a.stars) * f, lights: a.lights + (b.lights - a.lights) * f, lamps: a.lamps + (b.lamps - a.lamps) * f };
  }
  _advance(dt) {
    if (!this.auto || this.time < this.pausedUntil) return;
    const s = this.step, P = this.plan[s.i];
    s.t += dt;
    if (s.t < 0) return;
    const k = Math.min(1, s.t / s.dur), e = k * k * (3 - 2 * k);
    // midnight → day goes the short way round, through a quick dawn fade
    this.tod = s.from + (P.to - s.from) * e;
    this.onTOD?.(this.tod);
    if (k >= 1) {
      const [a, b] = P.hold;
      this.step = { i: (s.i + 1) % this.plan.length, from: this.tod, t: -rand(a, b), dur: rand(7, 11) };
    }
  }
  _updateLights(dt, G) {
    const now = this.time, on = G.lights > 0.5, midnight = this.tod > 3.45;
    this.zones[0].level = G.lights;
    let awake = 0;
    this.zones.forEach((z, i) => {
      if (!i) return;
      let want = on ? 1 : 0;
      if (midnight && z.room) want = z.sleep ? 0 : 1;
      if (z.goal !== want) {
        z.goal = want;
        z.at = now + (want ? rand(0.2, 6) : rand(0.3, 5));
      }
      if (now >= z.at) {
        z.target = z.goal;
        z.at = Infinity;
        if (z.target) z.flick = 0.35;
      }
      z.level += (z.target - z.level) * Math.min(1, dt * (z.target ? 5 : 2.2));
      if (z.flick > 0) {
        z.flick -= dt;
        if (Math.random() < 0.35) z.level *= 0.55;
      }
      if (z.room && !z.sleep) awake++;
    });
    // at midnight people go to bed one by one; one room stays awake
    const rooms = this.zones.filter((z) => z.room);
    if (midnight && rooms.length) {
      this.nextBed ??= now + rand(2, 5);
      if (now > this.nextBed && awake > 1) {
        const cand = rooms.filter((z) => !z.sleep);
        cand[(Math.random() * cand.length) | 0].sleep = true;
        this.nextBed = now + rand(2, 6);
      }
    } else if (!midnight) {
      rooms.forEach((z) => (z.sleep = false));
      this.nextBed = undefined;
    }
  }
  _meteors(dt, G) {
    const rate = G.stars;
    if (rate > 0.6) {
      this.nextMeteor -= dt * rate;
      if (this.nextMeteor <= 0) {
        const slot = this.meteors.findIndex((m) => !m);
        if (slot >= 0) {
          const [sx, sy] = this.span, cx = this.view.cx, cy = this.view.cy;
          const x = cx + rand(-0.45, 0.45) * sx, y = Math.max(0.01, cy - sy * 0.5 + rand(0.02, 0.2) * sy);
          const dir = Math.random() < 0.5 ? -1 : 1;
          this.meteors[slot] = { x, y, dx: dir * rand(0.1, 0.22) * sx, dy: rand(0.05, 0.12) * sy, p: 0, dur: rand(0.7, 1.3) };
        }
        this.nextMeteor = rand(1.2, 4.5);
      }
    }
    this.meteors.forEach((m, i) => {
      if (!m) return;
      m.p += dt / m.dur;
      if (m.p > 1) this.meteors[i] = null;
    });
  }

  // ---------- frame ----------
  _loop() {
    let last = performance.now();
    const frame = (now) => {
      this.raf = requestAnimationFrame(frame);
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (!this.visible || this.covered || document.hidden) return;
      this.time += dt;
      this._advance(dt);
      const G = this._grade();
      this._updateLights(dt, G);
      this._meteors(dt, G);
      this._render(dt, now, G);
    };
    this.visible = true;
    this.io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting && !this.paused));
    this.io.observe(this.host);
    this.raf = requestAnimationFrame(frame);
  }
  pause() {
    this.paused = true;
    this.visible = false;
  }
  resume() {
    this.paused = false;
    this.visible = true;
  }
  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.io?.disconnect();
    this.off.forEach((f) => f());
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    (this.fb || this.canvas).remove();
  }

  _render(dt, now, G = this._grade()) {
    const v = this.view, [sx, sy] = this.span;
    const lim = (c, s) => (s >= 1 ? Math.min(s / 2, Math.max(1 - s / 2, c)) : Math.min(1 - s / 2, Math.max(s / 2, c)));
    // glide: momentum on the target, then the view eases towards it
    v.tx += v.vx * dt * 1000;
    v.ty += v.vy * dt * 1000;
    const damp = Math.pow(0.02, dt);
    v.vx *= damp;
    v.vy *= damp;
    if (now - this.lastInput > 6000) {
      const k = Math.min(1, dt * 0.25);
      v.tx += (this.home[0] + Math.sin(this.time * 0.09) * 0.02 - v.tx) * k;
      v.ty += (this.home[1] - v.ty) * k;
    }
    v.tx = lim(v.tx, sx);
    v.ty = lim(v.ty, sy);
    const ease = 1 - Math.exp(-dt * 6);
    v.cx += (v.tx - v.cx) * ease;
    v.cy += (v.ty - v.cy) * ease;
    // the mouse leans the view gently: up, down, left and right, with a slow easing so it never jerks
    const pe = 1 - Math.exp(-dt * 1.8);
    v.px += (v.mx * 0.032 - v.px) * pe;
    v.py += (v.my * 0.024 - v.py) * pe;
    const cx = lim(v.cx + v.px, sx), cy = lim(v.cy + v.py, sy);

    if (!this.gl) {
      if (this.fb) this.fb.style.objectPosition = `${((cx - sx / 2) / Math.max(1e-3, 1 - sx)) * 100}% ${((cy - sy / 2) / Math.max(1e-3, 1 - sy)) * 100}%`;
      return;
    }
    const gl = this.gl, u = this.u;
    gl.uniform4f(u.uMap, cx - sx / 2, cy - sy / 2, sx, sy);
    // parallax is kept small: near things shift a little, nothing stretches
    gl.uniform2f(u.uOff, Math.max(-0.25, Math.min(0.25, cx - this.home[0])), Math.max(-0.25, Math.min(0.25, cy - this.home[1])));
    gl.uniform1f(u.uDepthK, 0.09);
    gl.uniform1f(u.uTime, this.time);
    gl.uniform3fv(u.uAmb, G.amb);
    gl.uniform3fv(u.uSkyTop, G.top);
    gl.uniform3fv(u.uSkyBot, G.bot);
    gl.uniform1f(u.uSkyMix, G.sky);
    gl.uniform1f(u.uStars, G.stars);
    gl.uniform1f(u.uLampLv, G.lamps);
    const lv = this.zones.map((z) => Math.max(0, Math.min(1, z.level)));
    gl.uniform1fv(u.uLv, new Float32Array([...lv, ...new Array(16).fill(0)].slice(0, 16)));
    gl.uniform1f(u.uAvg, lv.length > 1 ? lv.slice(1).reduce((a, b) => a + b, 0) / (lv.length - 1) : lv[0]);
    const met = new Float32Array(12), mp = new Float32Array([-1, -1, -1]);
    this.meteors.forEach((m, i) => m && (met.set([m.x, m.y, m.dx, m.dy], i * 4), (mp[i] = m.p)));
    gl.uniform4fv(u.uMet, met);
    gl.uniform1fv(u.uMetP, mp);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
