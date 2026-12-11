// Furniture and outdoor fittings, built from simple shapes at real size (metres):
// chandeliers, beds, dining, kitchens, baths, a cinema, the two-headed garden lamp,
// garages with sectional doors and fountains with moving water.
// Each light-giving piece registers a night fixture, so it switches on after dusk and off by day.
import * as THREE from 'three';
import { pbrMat } from './assets.js';
import { boxGeo, plant, fixture } from './geo.js';

// ---------- shared materials ----------
let _M;
export function FM() {
  if (_M) return _M;
  const std = (color, roughness = 0.7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  _M = {
    oak: pbrMat('oak_wood_planks', { meters: 2, color: '#c9a888' }),
    tile: pbrMat('long_white_tiles', { meters: 1, color: '#efeae2', roughness: 0.35 }),
    stoneFloor: pbrMat('smooth_concrete_floor', { meters: 3, color: '#d9d2c6', diffuse: false, roughness: 0.6 }),
    wall: std('#f4f0e8', 0.9),
    walnut: std('#5a3e2c', 0.55),
    lightWood: std('#b98d64', 0.6),
    linen: std('#ece6da', 0.95),
    duvet: std('#f7f4ee', 0.95),
    taupe: std('#8f8276', 0.9),
    velvet: std('#2f4a3e', 0.85),
    leather: std('#6b4a33', 0.55),
    black: std('#1c1c1e', 0.4, 0.2),
    brass: std('#c9a46a', 0.3, 1),
    chrome: std('#dcdcdc', 0.15, 1),
    marble: std('#f1eee9', 0.18),
    darkStone: std('#3b3a38', 0.3),
    screen: std('#0c0d10', 0.15, 0.3),
    rugA: std('#cdbfa8', 1),
    rugB: std('#9d8f80', 1),
    gold: std('#c8a25a', 0.28, 1),
    curtain: std('#8a4a2a', 0.92, 0, { side: THREE.DoubleSide }),
    tvPic: new THREE.MeshBasicMaterial({ map: tvTexture(), toneMapped: false }),
    water: new THREE.MeshPhysicalMaterial({ color: '#7fc4cc', roughness: 0.05, transparent: true, opacity: 0.85, envMapIntensity: 1.4, emissive: '#2bc4dc', emissiveIntensity: 0 }),
    crystal: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, metalness: 0.1, envMapIntensity: 3, transparent: true, opacity: 0.75, emissive: '#ffe2b0', emissiveIntensity: 0 }),
    bulb: std('#fff4dc', 0.3, 0, { emissive: '#ffcf8a', emissiveIntensity: 0 }),
    shade: std('#f3ead9', 0.9, 0, { emissive: '#ffd9a0', emissiveIntensity: 0 }),
    lampMetal: std('#1f1c19', 0.45, 0.65),
    cabinet: std('#f7f5f0', 0.5),
    glassCab: new THREE.MeshPhysicalMaterial({ color: '#fff6e6', roughness: 0.05, transparent: true, opacity: 0.35, emissive: '#ffe1b0', emissiveIntensity: 0 }),
    fire: std('#ff9a3c', 0.8, 0, { emissive: '#ff7a1a', emissiveIntensity: 0.9 }),
    soot: std('#151312', 0.9),
    globe: std('#fbf8f2', 0.6, 0, { emissive: '#ffe6bf', emissiveIntensity: 0, transparent: true, opacity: 0.95 }),
    lantern: std('#f6ecd6', 0.25, 0, { emissive: '#ffc46e', emissiveIntensity: 0, transparent: true, opacity: 0.92 }),
  };
  return _M;
}

const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
/** box by its base */
const bx = (g, w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = mesh(boxGeo(w, h, d), mat, x, y + h / 2, z);
  g.add(m);
  return m;
};
const cy = (g, rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 20) => {
  const m = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z);
  g.add(m);
  return m;
};
const place = (g, x, y, z, rot = 0) => ((g.position.set(x, y, z), (g.rotation.y = rot)), g);

// ---------- chandelier (люстра) ----------
/** Two tiers of candle arms with hanging crystals. y is the ceiling height. */
export function chandelier(x, y, z, s = 1, fx = null, light = true) {
  const M = FM();
  const g = new THREE.Group();
  const drop = 0.9 * s;
  cy(g, 0.12 * s, 0.12 * s, 0.05, M.brass, 0, -0.05, 0, 16); // ceiling cup
  cy(g, 0.012, 0.012, drop - 0.3 * s, M.brass, 0, -drop + 0.3 * s - 0.05, 0, 6); // rod
  const body = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.07, 0.02], [0.05, 0.12], [0.11, 0.22], [0.04, 0.34], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a * s, b * s)), 16), M.brass);
  body.position.y = -drop - 0.06 * s;
  g.add(body);
  const bulbGeo = new THREE.SphereGeometry(0.035 * s, 10, 8);
  const cupGeo = new THREE.CylinderGeometry(0.03 * s, 0.022 * s, 0.05 * s, 10);
  const candleGeo = new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.09 * s, 8);
  const drops = [];
  for (const [r, n, yy] of [[0.48, 8, -drop], [0.3, 6, -drop + 0.22 * s]]) {
    const R = r * s;
    // the ring the arms meet
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.008 * s, 6, 40), M.brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = yy;
    g.add(ring);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r < 0.4 ? 0.3 : 0);
      const cx = Math.cos(a) * R, cz = Math.sin(a) * R;
      const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, yy + 0.02 * s, 0), new THREE.Vector3(cx * 0.7, yy - 0.14 * s, cz * 0.7), new THREE.Vector3(cx, yy, cz)), 10, 0.009 * s, 5), M.brass);
      g.add(arm);
      const cup = new THREE.Mesh(cupGeo, M.brass);
      cup.position.set(cx, yy + 0.02 * s, cz);
      g.add(cup);
      const candle = new THREE.Mesh(candleGeo, M.duvet);
      candle.position.set(cx, yy + 0.09 * s, cz);
      g.add(candle);
      const b = new THREE.Mesh(bulbGeo, M.bulb);
      b.position.set(cx, yy + 0.16 * s, cz);
      g.add(b);
      drops.push([cx * 0.82, yy - 0.12 * s, cz * 0.82], [cx * 0.55, yy - 0.2 * s, cz * 0.55]);
    }
  }
  const crys = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.03 * s, 0), M.crystal, drops.length);
  const m4 = new THREE.Matrix4();
  drops.forEach((p, i) => crys.setMatrixAt(i, m4.makeScale(1, 1.8, 1).setPosition(...p)));
  g.add(crys);
  g.traverse((o) => (o.castShadow = false));
  g.position.set(x, y, z);
  const lights = [];
  if (light) {
    const l = new THREE.PointLight('#ffcf96', 55 * s, 10 * s, 2);
    l.position.y = -drop + 0.1;
    g.add(l);
    lights.push(l);
  }
  fx?.push(fixture({ lights, mats: [[M.bulb, 3], [M.crystal, 0.5]], room: true }));
  return g;
}

// ---------- pieces ----------
/** a woven rug: plain colour, or a painted pattern (border, medallion) stretched once over it */
export function rug(w, d, mat) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.015, d), mat);
  m.position.y = 0.0125;
  m.receiveShadow = true;
  g.add(m);
  return g;
}
const _rugs = new Map();
/** a classic rug texture: border, double frame, centre medallion and corner motifs */
export function rugMat(field, border, ink = border) {
  const key = field + border + ink;
  if (_rugs.has(key)) return _rugs.get(key);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 360;
  const g = c.getContext('2d');
  g.fillStyle = border;
  g.fillRect(0, 0, 512, 360);
  g.fillStyle = field;
  g.fillRect(24, 24, 464, 312);
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.strokeRect(40, 40, 432, 280);
  g.lineWidth = 1.5;
  g.strokeRect(52, 52, 408, 256);
  // a scalloped band inside the border
  g.fillStyle = ink;
  for (let x = 30; x < 490; x += 16) for (const y of [12, 348]) (g.beginPath(), g.arc(x, y, 3, 0, 6.3), g.fill());
  for (let y = 30; y < 340; y += 16) for (const x of [12, 500]) (g.beginPath(), g.arc(x, y, 3, 0, 6.3), g.fill());
  g.save();
  g.translate(256, 180);
  g.globalAlpha = 0.9;
  g.fillStyle = border;
  g.beginPath();
  g.ellipse(0, 0, 96, 64, 0, 0, 6.3);
  g.fill();
  g.fillStyle = field;
  g.beginPath();
  g.ellipse(0, 0, 76, 48, 0, 0, 6.3);
  g.fill();
  g.fillStyle = ink;
  for (let i = 0; i < 8; i++) {
    g.rotate(Math.PI / 4);
    g.beginPath();
    g.ellipse(46, 0, 18, 6, 0, 0, 6.3);
    g.fill();
  }
  g.beginPath();
  g.arc(0, 0, 10, 0, 6.3);
  g.fill();
  g.restore();
  g.fillStyle = ink;
  for (const [x, y] of [[78, 78], [434, 78], [78, 282], [434, 282]]) {
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.fillRect(-11, -11, 22, 22);
    g.restore();
  }
  // a little noise, so it reads as wool and not as paint
  const im = g.getImageData(0, 0, 512, 360);
  for (let i = 0; i < im.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
    im.data[i] += n;
    im.data[i + 1] += n;
    im.data[i + 2] += n;
  }
  g.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
  _rugs.set(key, m);
  return m;
}
/** a soft picture for the TVs: a city at dusk */
function tvTexture() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 180;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 180);
  sky.addColorStop(0, '#20324a');
  sky.addColorStop(0.55, '#d98b57');
  sky.addColorStop(1, '#f3c27a');
  g.fillStyle = sky;
  g.fillRect(0, 0, 320, 180);
  g.fillStyle = 'rgba(255,236,200,0.9)';
  g.beginPath();
  g.arc(210, 112, 16, 0, 6.3);
  g.fill();
  let x = 0;
  while (x < 320) {
    const w = 10 + Math.random() * 22, h = 30 + Math.random() * 80;
    g.fillStyle = '#1d2230';
    g.fillRect(x, 180 - h, w, h);
    g.fillStyle = 'rgba(255,214,150,0.8)';
    for (let yy = 180 - h + 6; yy < 176; yy += 7) for (let xx = x + 3; xx < x + w - 3; xx += 5) if (Math.random() < 0.35) g.fillRect(xx, yy, 2, 3);
    x += w + 1;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/** a wall TV with a slim frame, its centre at height y */
export function tv(w = 1.6, y = 1.25) {
  const M = FM();
  const g = new THREE.Group();
  const h = w * 0.5625;
  bx(g, w + 0.04, h + 0.04, 0.04, M.black, 0, y - h / 2 - 0.02, 0);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.tvPic);
  s.position.set(0, y, 0.021);
  g.add(s);
  return g;
}
/** a pair of floor-length drapes on a brass rod, w wide, hung from height h */
export function curtains(w, h) {
  const M = FM();
  const g = new THREE.Group();
  const pw = Math.min(1.1, w * 0.22), ch = h - 0.25;
  const geo = new THREE.PlaneGeometry(pw, ch, 18, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / pw) * Math.PI * 7) * 0.05);
  geo.computeVertexNormals();
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(geo, M.curtain);
    m.position.set(s * (w / 2 - pw / 2), ch / 2 + 0.02, 0.08);
    m.castShadow = true;
    g.add(m);
    // a tie-back in brass
    const tie = new THREE.Mesh(new THREE.TorusGeometry(pw * 0.32, 0.015, 6, 16, Math.PI), M.gold);
    tie.position.set(s * (w / 2 - pw / 2), 1.05, 0.12);
    tie.rotation.x = Math.PI / 2;
    g.add(tie);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, w + 0.2, 10), M.gold);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(0, ch + 0.08, 0.1);
  g.add(rod);
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.gold);
    f.position.set(s * (w / 2 + 0.1), ch + 0.08, 0.1);
    g.add(f);
  }
  return g;
}
export function bed(fx) {
  const M = FM();
  const g = new THREE.Group();
  bx(g, 2.0, 0.32, 2.2, M.walnut, 0, 0.08, 0);
  bx(g, 1.9, 0.26, 2.05, M.linen, 0, 0.4, 0.05);
  bx(g, 1.92, 0.08, 1.5, M.duvet, 0, 0.66, 0.35);
  bx(g, 2.2, 1.25, 0.12, M.taupe, 0, 0.08, -1.08); // upholstered headboard
  for (const x of [-0.48, 0.48]) bx(g, 0.72, 0.16, 0.42, M.duvet, x, 0.66, -0.75);
  bx(g, 2.0, 0.04, 0.5, M.velvet, 0, 0.74, 0.95); // throw
  for (const x of [-1.42, 1.42]) {
    bx(g, 0.55, 0.5, 0.45, M.walnut, x, 0, -0.85); // bedside table
    cy(g, 0.06, 0.09, 0.3, M.brass, x, 0.5, -0.85, 10);
    const sh = cy(g, 0.13, 0.17, 0.2, M.shade, x, 0.78, -0.85, 14);
    sh.castShadow = false;
  }
  fx?.push(fixture({ mats: [[M.shade, 1.2]], room: true }));
  return g;
}
// ---------- kitchen colour schemes (2026 trends: olive and sage greens, dark teal, aubergine, mushroom, navy, warm wood) ----------
const KITCHENS = [
  { name: 'olive', base: '#6f7a4e', upper: '#efe9dc', island: '#b8895c', top: '#f2eee7', splash: '#d9cfbf', stool: '#a8643a', chair: '#7e8a5c', handle: 'brass', rug: ['#c9b48f', '#6f7a4e'] },
  { name: 'sage', base: '#9caf94', upper: '#f4f1ea', island: '#c8a27a', top: '#f6f3ee', splash: '#e8e2d6', stool: '#c48a5a', chair: '#b8c4ae', handle: 'brass', rug: ['#e2d8c4', '#8ea086'] },
  { name: 'teal', base: '#1f4e55', upper: '#f1ece2', island: '#1f4e55', top: '#ece7df', splash: '#6f9a98', stool: '#c9a46a', chair: '#2c6a6f', handle: 'brass', rug: ['#d8cbb3', '#1f4e55'] },
  { name: 'aubergine', base: '#4a2c3f', upper: '#f3ede4', island: '#b07a52', top: '#efe9e0', splash: '#d8c3b8', stool: '#d0a15f', chair: '#6b3d57', handle: 'brass', rug: ['#e1d3c2', '#6b3d57'] },
  { name: 'mushroom', base: '#a39484', upper: '#ece6dc', island: '#5c3f2c', top: '#f4f0ea', splash: '#c9bba9', stool: '#3f5a4a', chair: '#8b9a7d', handle: 'black', rug: ['#d6c9b6', '#5c3f2c'] },
  { name: 'navy', base: '#22324d', upper: '#f5f2ec', island: '#22324d', top: '#f7f4ef', splash: '#cfd6de', stool: '#b8643f', chair: '#3a4f73', handle: 'brass', rug: ['#e6ddcd', '#22324d'] },
  { name: 'terracotta', base: '#e9e0d1', upper: '#f6f2ea', island: '#b5603f', top: '#f3efe8', splash: '#d98f6b', stool: '#2f4a3e', chair: '#c2774f', handle: 'black', rug: ['#efe3cf', '#b5603f'] },
];
const _kit = new Map();
/** the materials of one colour scheme (made once) */
export function kitchenScheme(i = 0) {
  const P = KITCHENS[((i % KITCHENS.length) + KITCHENS.length) % KITCHENS.length];
  if (_kit.has(P.name)) return _kit.get(P.name);
  const M = FM();
  const std = (color, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const K = {
    base: std(P.base, 0.55), upper: std(P.upper, 0.55), island: std(P.island, 0.5), top: std(P.top, 0.2),
    splash: std(P.splash, 0.25), stool: std(P.stool, 0.6), chair: std(P.chair, 0.85), handle: P.handle === 'brass' ? M.brass : M.black,
    rugMat: rugMat(P.rug[0], P.rug[1]),
  };
  _kit.set(P.name, K);
  return K;
}
export const KITCHEN_SCHEMES = KITCHENS.length;

function chair(M, mat = M.taupe, legs = M.walnut) {
  const g = new THREE.Group();
  bx(g, 0.46, 0.06, 0.46, mat, 0, 0.45, 0);
  bx(g, 0.46, 0.5, 0.06, mat, 0, 0.5, -0.2);
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) bx(g, 0.04, 0.45, 0.04, legs, x, 0, z);
  return g;
}
/** a dining table with chairs on both long sides; its length along x is diningLength(n), depth (with chairs) 2.4 m */
export const diningLength = (n = 6) => 0.7 * Math.ceil(n / 2) + 0.6;
export function dining(n = 6, scheme = null) {
  const M = FM();
  const K = scheme == null ? null : kitchenScheme(scheme);
  const g = new THREE.Group();
  const L = diningLength(n);
  bx(g, L, 0.05, 1.0, K ? K.top : M.marble, 0, 0.73, 0);
  for (const x of [-L / 2 + 0.3, L / 2 - 0.3]) bx(g, 0.12, 0.73, 0.6, M.walnut, x, 0, 0);
  const per = Math.ceil(n / 2);
  for (let i = 0; i < per; i++) {
    const x = -L / 2 + 0.6 + (i * (L - 1.2)) / Math.max(1, per - 1);
    // chairs pulled out from the table edge (0.5) so they never cut into it
    g.add(place(chair(M, K ? K.chair : M.taupe, M.black), x, 0, -0.78, 0));
    g.add(place(chair(M, K ? K.chair : M.taupe, M.black), x, 0, 0.78, Math.PI));
  }
  if (K) {
    const r = rug(L + 1.4, 3.0, K.rugMat);
    g.add(r);
  }
  cy(g, 0.09, 0.07, 0.28, M.darkStone, 0, 0.78, 0, 12); // vase
  return g;
}
/**
 * A kitchen against a wall. The group's origin is the middle of the cabinet run, at the wall (z = 0);
 * everything stands in front of it (z > 0). Width along x: w for the run, plus 1.0 for the fridge on the right.
 * Depth: 0.7 without the island, 2.5 with it, 3.3 with stools.
 */
export function kitchen(w = 4.2, fx = null, { scheme = 0, island = true, stools = true } = {}) {
  const M = FM();
  const K = kitchenScheme(scheme);
  const g = new THREE.Group();
  // base cabinets with a stone top and a tiled splashback
  bx(g, w, 0.86, 0.62, K.base, 0, 0.02, 0.32);
  bx(g, w, 0.02, 0.6, M.black, 0, 0, 0.3); // shadow gap at the floor
  bx(g, w + 0.02, 0.04, 0.66, K.top, 0, 0.88, 0.33);
  bx(g, w, 0.62, 0.02, K.splash, 0, 0.92, 0.01);
  const doors = Math.max(2, Math.round(w / 0.6)), dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    bx(g, dw - 0.012, 0.004, 0.004, M.black, x, 0.62, 0.635); // door seam
    bx(g, 0.16, 0.018, 0.02, K.handle, x, 0.74, 0.65); // handle
  }
  // upper cabinets with glass fronts, lit inside at night
  const n = Math.max(2, Math.round(w / 0.9)), cw = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + cw * (i + 0.5);
    bx(g, cw - 0.02, 0.8, 0.34, K.upper, x, 1.6, 0.17);
    bx(g, cw - 0.16, 0.66, 0.02, M.glassCab, x, 1.67, 0.345);
    bx(g, cw - 0.2, 0.015, 0.28, M.glassCab, x, 1.98, 0.17); // glass shelf
  }
  // cooktop, extractor and a sink with a gooseneck tap on the run
  bx(g, 0.7, 0.012, 0.48, M.black, -w / 4, 0.92, 0.33);
  bx(g, 0.75, 0.05, 0.36, K.upper, -w / 4, 1.55, 0.2);
  bx(g, 0.6, 0.02, 0.42, M.chrome, w / 4, 0.905, 0.33);
  cy(g, 0.015, 0.018, 0.3, K.handle, w / 4, 0.92, 0.12, 10);
  bx(g, 0.02, 0.02, 0.17, K.handle, w / 4, 1.21, 0.2);
  // tall fridge column in the cabinet colour, at the right end
  bx(g, 0.95, 2.4, 0.66, K.base, w / 2 + 0.49, 0, 0.33);
  bx(g, 0.02, 1.2, 0.025, K.handle, w / 2 + 0.12, 0.7, 0.67);
  if (island) {
    // island 1.15 m in front of the run (a comfortable aisle), with a thick stone top
    const iw = Math.min(2.6, w * 0.7), iz = 0.66 + 1.0 + 0.5;
    bx(g, iw - 0.12, 0.86, 0.9, K.island, 0, 0.02, iz);
    bx(g, iw, 0.06, 1.0, K.top, 0, 0.88, iz);
    if (stools) {
      for (let i = -1; i <= 1; i++) {
        const x = i * (iw / 3.2), sz = iz + 0.82;
        cy(g, 0.2, 0.2, 0.06, K.stool, x, 0.68, sz, 18);
        bx(g, 0.36, 0.3, 0.04, K.stool, x, 0.74, sz + 0.2);
        cy(g, 0.025, 0.025, 0.68, M.black, x, 0, sz, 8);
        cy(g, 0.17, 0.17, 0.015, M.black, x, 0.25, sz, 18); // footrest ring
      }
    }
    // two globe pendants over the island
    for (const sgn of [-1, 1]) {
      const x = sgn * iw * 0.27;
      const globe = mesh(new THREE.IcosahedronGeometry(0.26, 2), M.globe, x, 2.2, iz);
      globe.castShadow = false;
      g.add(globe);
      cy(g, 0.006, 0.006, 0.6, K.handle, x, 2.45, iz, 4);
    }
  }
  if (fx) fx.push(fixture({ mats: [[M.globe, 1.6], [M.glassCab, 0.6]] }));
  return g;
}
export function fireplace() {
  // a carved white marble surround with a glowing firebox, candlesticks and a round brass mirror
  const M = FM();
  const g = new THREE.Group();
  bx(g, 1.9, 0.08, 0.6, M.marble, 0, 0, 0); // hearth
  for (const s of [-1, 1]) {
    bx(g, 0.34, 1.12, 0.32, M.marble, s * 0.68, 0.08, 0);
    bx(g, 0.26, 0.08, 0.36, M.marble, s * 0.68, 0.9, 0); // capital
  }
  bx(g, 1.72, 0.26, 0.34, M.marble, 0, 0.94, 0); // frieze
  bx(g, 1.95, 0.07, 0.44, M.marble, 0, 1.2, 0); // mantel shelf
  bx(g, 1.02, 0.78, 0.22, M.soot, 0, 0.1, -0.06);
  const fire = bx(g, 0.7, 0.2, 0.08, M.fire, 0, 0.14, 0.02);
  fire.castShadow = false;
  for (const x of [-0.28, 0, 0.28]) bx(g, 0.1, 0.06, 0.12, M.walnut, x, 0.12, 0.02);
  for (const s of [-1, 1]) {
    cy(g, 0.05, 0.06, 0.3 + (s > 0 ? 0.08 : 0), M.black, s * 0.72, 1.27, 0, 10);
    cy(g, 0.035, 0.035, 0.12, M.linen, s * 0.72, 1.6 + (s > 0 ? 0.08 : 0), 0, 10);
  }
  const ring = mesh(new THREE.TorusGeometry(0.46, 0.05, 10, 40), M.brass, 0, 2.05, -0.12);
  g.add(ring);
  const glass = mesh(new THREE.CircleGeometry(0.44, 40), M.chrome, 0, 2.05, -0.14);
  glass.castShadow = false;
  g.add(glass);
  const light = new THREE.PointLight('#ff8a3a', 3, 5, 2);
  light.position.set(0, 0.5, 0.6);
  g.add(light);
  g.userData.fireLight = light;
  return g;
}
export function living() {
  const M = FM();
  const g = new THREE.Group();
  g.add(rug(3.8, 2.8, M.rugA));
  g.add(plant('sofa_03', 0, -1.05, 1, 0));
  g.add(plant('modern_coffee_table_01', 0, 0.15, 1, Math.PI / 2));
  g.add(plant('modern_arm_chair_01', 1.55, 0.25, 1, -Math.PI / 2));
  g.add(plant('modern_arm_chair_01', -1.55, 0.25, 1, Math.PI / 2));
  bx(g, 2.2, 0.45, 0.42, M.walnut, 0, 0, 1.9); // media console facing the sofa
  g.add(place(tv(1.65, 1.2), 0, 0, 1.97, Math.PI));
  g.add(plant('potted_plant_01', -2.1, -1.2, 1, 0));
  return g;
}
export function study() {
  const M = FM();
  const g = new THREE.Group();
  bx(g, 1.6, 0.04, 0.75, M.walnut, 0, 0.74, 0);
  for (const x of [-0.75, 0.75]) bx(g, 0.04, 0.74, 0.7, M.black, x, 0, 0);
  g.add(place(chair(M, M.leather), 0, 0, 0.55, Math.PI));
  bx(g, 2.4, 2.2, 0.38, M.walnut, 0, 0, -1.0); // bookcase
  for (let i = 0; i < 4; i++) bx(g, 2.3, 0.03, 0.34, M.lightWood, 0, 0.35 + i * 0.5, -0.98);
  return g;
}
export function bath() {
  const M = FM();
  const g = new THREE.Group();
  const tub = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 6, 16), M.marble);
  tub.rotation.z = Math.PI / 2;
  tub.scale.set(0.8, 1, 1);
  tub.position.set(0, 0.32, 0.3);
  tub.castShadow = true;
  g.add(tub);
  bx(g, 1.5, 0.82, 0.55, M.walnut, 0, 0, -0.75);
  bx(g, 1.5, 0.05, 0.57, M.marble, 0, 0.82, -0.75);
  bx(g, 1.2, 0.9, 0.03, M.chrome, 0, 1.15, -1.03);
  return g;
}
export function wardrobe(w = 2.4) {
  const M = FM();
  const g = new THREE.Group();
  bx(g, w, 2.4, 0.6, M.lightWood, 0, 0, 0);
  for (let i = 1; i < 4; i++) bx(g, 0.02, 2.3, 0.02, M.walnut, -w / 2 + (i * w) / 4, 0.05, 0.31);
  return g;
}
export function cinema() {
  const M = FM();
  const g = new THREE.Group();
  g.add(place(tv(3.2, 1.4), 0, 0, -2.03, 0));
  for (let r = 0; r < 2; r++) for (let i = -1; i <= 1; i++) {
    const s = new THREE.Group();
    bx(s, 0.85, 0.45, 0.9, M.velvet, 0, 0, 0);
    bx(s, 0.85, 0.6, 0.2, M.velvet, 0, 0.45, 0.35);
    s.position.set(i * 0.95, r * 0.25, 0.2 + r * 1.3);
    g.add(s);
  }
  return g;
}
export function spa() {
  const M = FM();
  const g = new THREE.Group();
  bx(g, 2.2, 2.1, 1.8, M.lightWood, -0.8, 0, -0.6); // sauna
  bx(g, 1.8, 0.5, 1.4, M.tile, 1.2, 0, 0.4);
  const w = bx(g, 1.6, 0.04, 1.2, M.water, 1.2, 0.44, 0.4);
  w.castShadow = false;
  return g;
}
export function hall() {
  const M = FM();
  const g = new THREE.Group();
  cy(g, 0.6, 0.6, 0.04, M.marble, 0, 0.76, 0, 28);
  cy(g, 0.15, 0.3, 0.76, M.walnut, 0, 0, 0, 16);
  cy(g, 0.12, 0.08, 0.45, M.darkStone, 0, 0.8, 0, 14);
  return g;
}
export function terrace() {
  const g = new THREE.Group();
  g.add(plant('outdoor_table_chair_set_01', 0, 0, 1, Math.random() * 6));
  g.add(plant('potted_plant_01', 1.6, -1, 1.2, 0));
  g.add(plant('potted_plant_01', -1.6, -1, 1.2, 0));
  return g;
}

/**
 * Furnish one rectangular room (centre x/z, size w × d, floor y, ceiling height h).
 * Returns the group; lights go into fx.
 */
export function furnishRoom(kind, x, y, z, w, d, h, fx, { chandeliers = true, lights = true } = {}) {
  const g = new THREE.Group();
  const M = FM();
  const fit = (o, fw, fd) => {
    // shrink pieces that would not fit the room
    const k = Math.min(1, (w - 0.4) / fw, (d - 0.4) / fd);
    o.scale.multiplyScalar(Math.max(0.55, k));
    return o;
  };
  const rot = w < d ? Math.PI / 2 : 0;
  const add = (o, fw, fd) => {
    const [a, b] = rot ? [fd, fw] : [fw, fd];
    fit(o, a, b);
    o.rotation.y += rot;
    g.add(o);
  };
  const big = w * d;
  // pieces fixed to a wall, placed in the room's own frame (x across, z along its length)
  const hx = (rot ? d : w) / 2, hz = (rot ? w : d) / 2;
  const onWall = (o, lx, lz, lr) => {
    const p = new THREE.Group();
    o.position.set(lx, 0, lz);
    o.rotation.y = lr;
    p.add(o);
    p.rotation.y = rot;
    g.add(p);
  };
  const drapes = (side, maxW) => {
    const span = Math.min(maxW, 2 * hz * 0.7);
    if (span > 1.4 && h > 2.4) onWall(curtains(span, h), side * (hx - 0.03), 0, -side * Math.PI / 2);
  };
  switch (kind) {
    case 'living':
      if (big > 70) {
        // a large salon: two seating groups, each under its own chandelier
        const long = Math.max(w, d) / 4;
        for (const s of [-1, 1]) {
          const lv = living();
          const px = rot ? 0 : s * long, pz = rot ? s * long : 0;
          lv.position.set(px, 0, pz);
          lv.rotation.y = rot;
          g.add(lv);
          if (chandeliers) g.add(chandelier(px, h, pz, 1.2, fx, lights && s < 0));
        }
      } else {
        add(living(), 4.6, 4.4);
        if (chandeliers) g.add(chandelier(0, h, 0, big > 40 ? 1.25 : 1, fx, lights));
      }
      // the fireplace on the end wall, facing into the room
      g.add(rot ? place(fireplace(), 0, 0, -d / 2 + 0.25, 0) : place(fireplace(), -w / 2 + 0.25, 0, 0, Math.PI / 2));
      drapes(rot ? -1 : 1, 4.4);
      break;
    case 'kitchen': {
      // the room's own frame: x along its long side (2·hx), z across it (2·hz); the run stands on the back wall (z = −hz)
      const scheme = Math.abs(Math.round(x * 7.3 + z * 11.1 + w * 3.7 + d * 5.3 + y)) % KITCHEN_SCHEMES;
      const L = 2 * hx, D = 2 * hz;
      const island = D >= 3.3, stools = D >= 4.1;
      const nSeats = big > 40 ? 8 : 6;
      // the dining table needs its own part of the room, beside the kitchen
      const dinW = diningLength(nSeats) + 1.4;
      const withDining = big > 20 && L >= 2.4 + 1.2 + dinW;
      let kw = Math.min(4.6, (withDining ? L - dinW : L) - 1.4);
      let scale = 1;
      if (kw < 1.8) {
        scale = Math.max(0.6, (L - 0.3) / (1.8 + 1.0));
        kw = 1.8;
      }
      const k = kitchen(kw, fx, { scheme, island, stools });
      k.scale.setScalar(scale);
      const runLen = (kw + 1.0) * scale;
      const kx = withDining ? -hx + 0.2 + (kw / 2) * scale : -runLen / 2 + (kw / 2) * scale;
      onWall(k, kx, -hz + 0.02, 0);
      if (withDining) {
        const x0 = -hx + 0.2 + runLen + 0.5, x1 = hx - 0.3;
        const cx = (x0 + x1) / 2;
        const room = x1 - x0, len = diningLength(nSeats) + 1.2;
        const dn = dining(nSeats, scheme);
        // turn the table across the room if it fits better that way
        const turn = len > room && D > len;
        onWall(dn, cx, 0, turn ? Math.PI / 2 : 0);
        if (chandeliers) {
          const c = new THREE.Group();
          c.add(chandelier(0, h, 0, 0.85, fx, lights));
          onWall(c, cx, 0, 0);
        }
      }
      break;
    }
    case 'master':
      add(bed(fx), 4, 2.8);
      onWall(rug(3.2, 2.4, M.rugB), 0, 0.7, 0);
      if (hz > 2.4) onWall(tv(1.5, 1.3), 0, hz - 0.06, Math.PI);
      drapes(1, 3.4);
      if (chandeliers) g.add(chandelier(0, h, 0.4, 0.8, fx, false));
      break;
    case 'bedroom':
      add(bed(fx), 4, 2.8);
      onWall(rug(2.6, 1.9, M.rugB), 0, 0.6, 0);
      if (hz > 2.2) onWall(tv(1.2, 1.25), 0, hz - 0.06, Math.PI);
      drapes(1, 3);
      break;
    case 'dressing':
      add(wardrobe(Math.min(3, Math.max(w, d) - 0.6)), 3, 0.8);
      break;
    case 'study':
      add(study(), 2.6, 2.6);
      onWall(rug(2.2, 1.6, M.rugA), 0, 0.2, 0);
      drapes(1, 2.8);
      break;
    case 'bath':
    case 'wc':
      add(bath(), 1.8, 2.2);
      break;
    case 'hall':
      add(hall(), 1.4, 1.4);
      if (big > 9) onWall(rug(Math.min(3.2, hx * 1.3), Math.min(2.2, hz * 1.2), M.rugA), 0, 0, 0);
      if (chandeliers) g.add(chandelier(0, h, 0, 1.1, fx, false));
      break;
    case 'terrace':
      add(terrace(), 3.6, 2.6);
      break;
    case 'spa':
      add(spa(), 4, 2.6);
      break;
    case 'cinema':
      add(cinema(), 3.4, 4.4);
      break;
  }
  const fires = [];
  g.traverse((o) => o.userData.fireLight && fires.push(o.userData.fireLight));
  if (fires.length && fx) fx.push(fixture({ lights: fires }));
  g.position.set(x, y, z);
  return g;
}

// ---------- the two-headed garden lamp (from the client's reference photo) ----------
let lampGeo;
function lampParts() {
  if (lampGeo) return lampGeo;
  const V = (a, b) => new THREE.Vector2(a, b);
  // fluted, flared base and slim post with collars: one lathe profile, 8 sides for the cast-iron facets
  const post = new THREE.LatheGeometry([V(0, 0), V(0.17, 0), V(0.17, 0.05), V(0.13, 0.08), V(0.12, 0.35), V(0.085, 0.42), V(0.07, 0.75), V(0.09, 0.78), V(0.09, 0.84), V(0.05, 0.88), V(0.045, 2.45), V(0.07, 2.48), V(0.07, 2.56), V(0.04, 2.6), V(0.04, 2.68), V(0.06, 2.74), V(0.0, 2.86)], 8);
  const arm = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(new THREE.Vector3(0, 2.52, 0), new THREE.Vector3(0.15, 2.72, 0), new THREE.Vector3(0.32, 2.72, 0), new THREE.Vector3(0.42, 2.62, 0)), 16, 0.018, 6);
  const scroll = new THREE.TorusGeometry(0.06, 0.012, 6, 16, Math.PI * 1.5);
  // hexagonal lantern: glass body, cap, bottom and finial
  const glass = new THREE.CylinderGeometry(0.13, 0.1, 0.3, 6, 1, true);
  const cap = new THREE.CylinderGeometry(0.03, 0.17, 0.12, 6);
  const crown = new THREE.CylinderGeometry(0.15, 0.15, 0.03, 6);
  const bottom = new THREE.CylinderGeometry(0.1, 0.05, 0.07, 6);
  const finial = new THREE.SphereGeometry(0.025, 8, 6);
  lampGeo = { post, arm, scroll, glass, cap, crown, bottom, finial };
  return lampGeo;
}
/** Lamp post at x/z; adds its night fixture (glow, and a real light if `light`). */
export function gardenLamp(x, z, fx, { light = true, rot = 0 } = {}) {
  const M = FM(), P = lampParts();
  const g = new THREE.Group();
  g.add(mesh(P.post, M.lampMetal));
  const lights = [];
  for (const s of [-1, 1]) {
    const arm = mesh(P.arm, M.lampMetal);
    arm.scale.x = s;
    g.add(arm);
    const sc = mesh(P.scroll, M.lampMetal, s * 0.16, 2.6, 0);
    sc.rotation.z = s > 0 ? 0 : Math.PI / 2;
    g.add(sc);
    const lx = s * 0.42;
    g.add(mesh(P.crown, M.lampMetal, lx, 2.6, 0));
    g.add(mesh(P.cap, M.lampMetal, lx, 2.67, 0));
    g.add(mesh(P.finial, M.lampMetal, lx, 2.75, 0));
    const gl = mesh(P.glass, M.lantern, lx, 2.44, 0);
    gl.castShadow = false;
    g.add(gl);
    g.add(mesh(P.bottom, M.lampMetal, lx, 2.26, 0));
  }
  if (light) {
    const l = new THREE.PointLight('#ffc477', 14, 11, 2);
    l.position.set(0, 2.35, 0);
    g.add(l);
    lights.push(l);
  }
  fx?.push(fixture({ lights, mats: [[M.lantern, 2.2]] }));
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  return g;
}

// ---------- garage with sectional doors ----------
let doorTex;
function sectionalDoor() {
  if (doorTex) return doorTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3c3f';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5; i++) {
    const y = i * 51;
    const gr = g.createLinearGradient(0, y, 0, y + 51);
    gr.addColorStop(0, '#55585c');
    gr.addColorStop(0.5, '#46494d');
    gr.addColorStop(1, '#2d2f32');
    g.fillStyle = gr;
    g.fillRect(0, y + 2, 256, 47);
    for (let k = 0; k < 9; k++) {
      g.fillStyle = 'rgba(0,0,0,0.28)';
      g.fillRect(0, y + 6 + k * 5, 256, 1);
    }
  }
  doorTex = new THREE.CanvasTexture(c);
  doorTex.colorSpace = THREE.SRGBColorSpace;
  doorTex.anisotropy = 4;
  return doorTex;
}
/**
 * A garage for `doors` cars, centred at x/z, doors facing local +z (turn it with rot).
 * Returns { group, depth, width }.
 */
export function garage(x, z, rot, doors, fx, wallMat) {
  const M = FM();
  const g = new THREE.Group();
  const DW = 2.9, gap = 0.55, W = doors * DW + (doors + 1) * gap, D = 6.6, H = 3.1;
  const wall = wallMat || M.wall;
  bx(g, W, H, D, wall, 0, 0, 0);
  bx(g, W + 0.8, 0.28, D + 0.8, M.darkStone, 0, H, 0); // flat roof with a dark fascia
  const door = new THREE.MeshStandardMaterial({ map: sectionalDoor(), roughness: 0.45, metalness: 0.5 });
  const wl = new THREE.MeshStandardMaterial({ color: '#f6ecd6', emissive: '#ffcf8a', emissiveIntensity: 0, roughness: 0.4 });
  for (let i = 0; i < doors; i++) {
    const cx = -W / 2 + gap + DW / 2 + i * (DW + gap);
    bx(g, DW + 0.16, 2.46, 0.08, M.black, cx, 0, D / 2 + 0.03); // frame
    bx(g, DW, 2.38, 0.06, door, cx, 0, D / 2 + 0.08);
    const l = bx(g, 0.5, 0.06, 0.14, wl, cx, 2.72, D / 2 + 0.08); // light bar over each door
    l.castShadow = false;
  }
  fx?.push(fixture({ mats: [[wl, 3]] }));
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  return { group: g, depth: D, width: W };
}

// ---------- fountains with moving water ----------
let jetTex;
function streak() {
  if (jetTex) return jetTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 256);
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 64, y = Math.random() * 256, l = 10 + Math.random() * 40;
    const gr = g.createLinearGradient(0, y, 0, y + l);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, 2 + Math.random() * 3, l);
  }
  jetTex = new THREE.CanvasTexture(c);
  jetTex.wrapS = jetTex.wrapT = THREE.RepeatWrapping;
  return jetTex;
}
function jetMat() {
  const t = streak().clone();
  t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, color: '#e9f6fa', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
}
/** Arcing jets from (0,y0,0) outwards in n directions, landing at radius r. */
function jets(y0, n, r, peak, mat) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    const pts = [];
    for (let k = 0; k <= 12; k++) {
      const s = k / 12;
      pts.push(new THREE.Vector3(dx * r * s, y0 + peak * 4 * s * (1 - s) - s * y0 * 0.6, dz * r * s));
    }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 5), mat);
    m.castShadow = false;
    g.add(m);
  }
  return g;
}
/**
 * Fountain: 'classic' (round basin, tiered bowl) or 'modern' (long low basin with a row of jets).
 * Returns { group, update(t) }.
 */
export function fountain(x, z, style = 'modern', fx, stoneMat) {
  const M = FM();
  const g = new THREE.Group();
  const stone = stoneMat || M.marble;
  const mat = jetMat();
  const lights = [];
  if (style === 'classic') {
    cy(g, 3.4, 3.6, 0.55, stone, 0, 0, 0, 40);
    const w = cy(g, 3.15, 3.15, 0.05, M.water, 0, 0.46, 0, 40);
    w.castShadow = false;
    cy(g, 0.3, 0.45, 1.8, stone, 0, 0.5, 0, 16);
    const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.4, 0.02], [1.2, 0.25], [1.3, 0.38], [1.2, 0.4]].map(([a, b]) => new THREE.Vector2(a, b)), 32), stone);
    bowl.position.y = 2.2;
    g.add(bowl);
    cy(g, 1.15, 1.15, 0.04, M.water, 0, 2.52, 0, 32).castShadow = false;
    cy(g, 0.12, 0.18, 0.7, stone, 0, 2.5, 0, 12);
    g.add(jets(3.2, 8, 1.1, 0.35, mat));
    g.add(jets(2.55, 12, 2.6, 0.5, mat));
    const sheet = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 1.9, 32, 1, true), mat);
    sheet.position.y = 1.5;
    g.add(sheet);
  } else {
    bx(g, 9, 0.45, 2.6, stone, 0, 0, 0);
    bx(g, 8.6, 0.04, 2.2, M.water, 0, 0.38, 0).castShadow = false;
    for (let i = 0; i < 7; i++) {
      const j = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1.6, 6, 1, true), mat);
      j.position.set(-3.6 + i * 1.2, 0.4 + 0.8, 0);
      g.add(j);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat);
      top.position.set(-3.6 + i * 1.2, 2.0, 0);
      g.add(top);
    }
  }
  const l = new THREE.PointLight('#bfefff', 12, 8, 2);
  l.position.y = 0.6;
  g.add(l);
  lights.push(l);
  fx?.push(fixture({ lights, mats: [[M.water, 0.6]] }));
  g.position.set(x, 0, z);
  return { group: g, update: (t) => (mat.map.offset.y = -t * 0.9) };
}
