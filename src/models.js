// 3D models for each listing: scanned PBR materials (Poly Haven), real plant models, metre-scale UVs.
import * as THREE from 'three';
import { pbrMat } from './engine/assets.js';
import { boxGeo, plant, fixture } from './engine/geo.js';
import { fountain, FM } from './engine/furniture.js';
import { buildFloors } from './engine/interior.js';

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES = {
  white: { wall: '#f3f0ea', wall2: '#e4ddd2', accent: '#d9b896', stone: '#efe6da', roof: '#6a6764', tower: '#8b989e' },
  wood: { wall: '#efe9df', wall2: '#b58a64', accent: '#c49a72', stone: '#e0d6c8', roof: '#5a5653', tower: '#8b989e' },
  dark: { wall: '#5d5a56', wall2: '#e8e2d8', accent: '#d2ad86', stone: '#cfc6b8', roof: '#3e3c3a', tower: '#6f7a80' },
  stone: { wall: '#eadfcd', wall2: '#d8c8ae', accent: '#c49a72', stone: '#e8dcc8', roof: '#7a6a5c', tower: '#8a9496' },
  cream: { wall: '#f1e9da', wall2: '#e6dac6', accent: '#c9a27a', stone: '#ece2d2', roof: '#8a7466', tower: '#8b989e' },
};

// ---------- shared window texture (lit windows at night) ----------
let windowTex;
function getWindowTexture() {
  if (windowTex) return windowTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 512);
  const r = rng(7);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 8; x++) {
      const lit = r() < 0.34;
      if (lit) {
        const w = 190 + r() * 65;
        g.fillStyle = `rgb(255,${(w - 25) | 0},${(w - 120) | 0})`;
      } else g.fillStyle = `rgb(${(10 + r() * 20) | 0},${(14 + r() * 20) | 0},${(24 + r() * 20) | 0})`;
      g.fillRect(x * 32 + 2, y * 16 + 2, 28, 12);
    }
  }
  windowTex = new THREE.CanvasTexture(c);
  windowTex.colorSpace = THREE.SRGBColorSpace;
  windowTex.wrapS = windowTex.wrapT = THREE.RepeatWrapping;
  return windowTex;
}

// curtain-wall pattern: glass panes with thin mullions and spandrel bands (same grid as the window texture)
let curtainTex;
function getCurtainTexture() {
  if (curtainTex) return curtainTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3d40';
  g.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 8; x++) {
      const v = 200 + ((x * 7 + y * 13) % 5) * 8;
      g.fillStyle = `rgb(${v - 8},${v},${v + 6})`;
      g.fillRect(x * 32 + 1, y * 16 + 3, 30, 12);
    }
  }
  curtainTex = new THREE.CanvasTexture(c);
  curtainTex.colorSpace = THREE.SRGBColorSpace;
  curtainTex.anisotropy = 8;
  curtainTex.wrapS = curtainTex.wrapT = THREE.RepeatWrapping;
  return curtainTex;
}

let roofMat;
function towerGlass(rx, ry, color) {
  const t = getWindowTexture().clone();
  const cm = getCurtainTexture().clone();
  t.repeat.set(rx, ry);
  t.offset.set(Math.random(), Math.random());
  t.needsUpdate = true;
  cm.repeat.copy(t.repeat);
  cm.offset.copy(t.offset);
  cm.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), map: cm, roughness: 0.1, metalness: 0.85, envMapIntensity: 1.6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0 });
  m.userData.roof = (roofMat ??= new THREE.MeshStandardMaterial({ color: '#2a2b2e', roughness: 0.9 }));
  return m;
}

function makeMats(palette = 'white') {
  const p = PALETTES[palette] || PALETTES.white;
  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const M = {
    p,
    wall: pbrMat('white_plaster_02', { meters: 3, color: p.wall, normalScale: 0.5, diffuse: false }),
    wall2: pbrMat('beige_wall_001', { meters: 2.5, color: p.wall2 }),
    accent: pbrMat('japanese_cedar_planks', { meters: 2, color: p.accent, roughness: 0.85 }),
    stone: pbrMat('white_sandstone_blocks_02', { meters: 2.4, color: p.stone }),
    roof: pbrMat('grey_roof_tiles', { meters: 2, color: p.roof }),
    trim: std('#b8ab98', 0.5, 0, { emissive: '#ffd29a', emissiveIntensity: 0 }),
    paving: pbrMat('smooth_concrete_floor', { meters: 4, color: '#ddd3c4', diffuse: false, roughness: 0.9 }),
    asphalt: pbrMat('asphalt_02', { meters: 4, color: '#bdbab5' }),
    gravel: pbrMat('gravel_floor_02', { meters: 2, color: '#e6dccb' }),
    white: std('#efebe4', 0.9),
    frame: std('#2b2a28', 0.45, 0.6),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.04, transparent: true, opacity: 0.35, envMapIntensity: 1.6, emissive: '#ffcf96', emissiveIntensity: 0 }),
    railing: new THREE.MeshPhysicalMaterial({ color: '#e8f0f0', roughness: 0.05, transparent: true, opacity: 0.16, envMapIntensity: 1.2 }),
    water: new THREE.MeshPhysicalMaterial({ color: '#7fc4cc', roughness: 0.04, transmission: 0, transparent: true, opacity: 0.85, envMapIntensity: 1.4, emissive: '#2bc4dc', emissiveIntensity: 0 }),
    lake: new THREE.MeshPhysicalMaterial({ color: '#5f8c92', roughness: 0.08, envMapIntensity: 1.3 }),
  };
  // [material, nightIntensity, dayIntensity]
  M.night = [
    [M.glass, 0.12, 0],
    [M.water, 0.9, 0],
    [M.trim, 0.25, 0],
  ];
  return M;
}

// ---------- primitives ----------
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const rf = mat.userData?.roof;
  const m = new THREE.Mesh(boxGeo(w, h, d), rf ? [mat, mat, rf, rf, mat, mat] : mat);
  m.position.set(x, y + h / 2, z); // y is the base
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 24) {
  const rf = mat.userData?.roof;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), rf ? [mat, rf, rf] : mat);
  m.position.set(x, y + h / 2, z);
  return m;
}
function hipRoof(w, d, h, mat, x, y, z) {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
  geo.rotateY(Math.PI / 4);
  geo.translate(0, 0.5, 0);
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  return m;
}
const VARS = 'abcd';
function tree(M, r, x, z, s = 1, y = 0) {
  return r() < 0.35
    ? plant('pachira_aquatica_01', x, z, 2.6 * s, r() * 6, y, 'd')
    : plant('shrub_02', x, z, 3.2 * s, r() * 6, y, VARS[(r() * 4) | 0]);
}
function cypress(M, x, z, h = 6) {
  return plant('shrub_02', x, z, [1.3, h / 1.6, 1.3], Math.random() * 6, 0, VARS[(Math.random() * 4) | 0]);
}
function hedgeRow(g, x0, z0, x1, z1, step = 2.2) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
  for (let i = 0; i <= n; i++) g.add(plant('shrub_02', x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, [0.75, 0.6, 0.75], Math.random() * 6, 0, VARS[(Math.random() * 4) | 0]));
}
function lounger(M, x, y, z, rotY = 0) {
  const g = new THREE.Group();
  g.add(box(0.75, 0.3, 1.9, M.white, 0, 0, 0));
  const back = box(0.75, 0.08, 0.8, M.white, 0, 0.3, -0.75);
  back.rotation.x = -0.6;
  back.position.y += 0.25;
  g.add(back);
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  return g;
}
// ---------- VILLA ----------
export function buildVilla(o = {}) {
  const r = rng(o.seed || 1);
  const M = makeMats(o.palette);
  const g = new THREE.Group();
  const W = o.width || 16, D = o.depth || 10, F = o.floors || 2, H = 3.3, base = 0.12, hz = -4;
  const PW = 46, PD = 40;

  g.add(box(W + 6, base, D + 16, M.paving, 0, 0, hz + 5));

  // ground floor: glass pavilion with solid walls
  let y = base;
  g.add(box(W - 0.8, H, D - 0.8, M.glass, 0, y, hz));
  g.add(box(0.5, H, D, M.wall, -W / 2 + 0.25, y, hz));
  g.add(box(W, H, 0.4, M.wall, 0, y, hz - D / 2 + 0.2));
  g.add(box(1.2, H, 1.2, M.stone, W / 2 - 0.6, y, hz + D / 2 - 0.6));
  g.add(box(W + 1.2, 0.45, D + 1.2, M.wall, 0, y + H, hz));
  y += H + 0.45;

  // upper floors, alternately cantilevered
  for (let i = 1; i < F; i++) {
    const w = W * (0.74 - 0.08 * (i - 1));
    const d = D * (0.92 - 0.05 * (i - 1));
    const sx = (i % 2 ? 1 : -1) * W * 0.14;
    const z = hz - (i - 1) * 0.6;
    g.add(box(W + 1, 1.0, 0.06, M.railing, 0, y, hz + D / 2 + 0.55)); // balcony railing
    g.add(box(w, H, d, i % 2 ? M.wall : M.wall2, sx, y, z));
    g.add(box(w * 0.62, H * 0.74, 0.15, M.glass, sx + w * 0.16, y + H * 0.13, z + d / 2 + 0.03));
    for (let k = 0; k < 7; k++) g.add(box(0.12, H * 0.9, 0.22, M.accent, sx - w / 2 + 0.35 + k * ((w * 0.28) / 6), y + H * 0.05, z + d / 2 + 0.1));
    g.add(box(w + 1.4, 0.4, d + 1.4, M.wall, sx, y + H, z));
    y += H + 0.4;
  }
  // roof pergola
  const sxTop = ((F - 1) % 2 ? 1 : -1) * W * 0.14;
  for (let k = 0; k < 6; k++) g.add(box(0.15, 0.15, 3.5, M.accent, sxTop - 2 + k * 0.8, y + 2.4, hz + 1));
  g.add(box(0.15, 2.4, 0.15, M.accent, sxTop - 2.2, y, hz + 2.6));
  g.add(box(0.15, 2.4, 0.15, M.accent, sxTop + 2.2, y, hz + 2.6));

  // pool
  const pw = Math.min(W * 0.75, 14), pd = 4.5, pz = hz + D / 2 + 6;
  g.add(box(pw + 1, 0.06, pd + 1, M.white, 0, base, pz));
  g.add(box(pw, 0.08, pd, M.water, 0, base, pz));
  for (let k = 0; k < 4; k++) g.add(lounger(M, -pw / 2 + 1.2 + k * 1.7, base, pz + pd / 2 + 2.3, Math.PI));
  g.add(cyl(0.05, 0.05, 2.6, M.frame, pw / 2 - 0.6, base, pz + pd / 2 + 2.5, 6));
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.6, 12), M.white);
  umb.position.set(pw / 2 - 0.6, base + 2.7, pz + pd / 2 + 2.5);
  g.add(umb);

  // driveway + car
  const dx = W / 2 + 5;
  g.add(box(5, 0.05, PD / 2 - hz, M.asphalt, dx, 0, (PD / 2 + hz) / 2));

  // boundary walls (gap for gate)
  g.add(box(PW, 1.6, 0.4, M.wall, 0, 0, -PD / 2 + 0.2));
  g.add(box(0.4, 1.6, PD, M.wall, -PW / 2 + 0.2, 0, 0));
  g.add(box(0.4, 1.6, PD, M.wall, PW / 2 - 0.2, 0, 0));
  g.add(box(dx - 2.5 + PW / 2, 1.6, 0.4, M.wall, (-PW / 2 + dx - 2.5) / 2, 0, PD / 2 - 0.2));
  g.add(box(PW / 2 - dx - 2.5, 1.6, 0.4, M.wall, (PW / 2 + dx + 2.5) / 2, 0, PD / 2 - 0.2));

  // greenery
  for (let k = 0; k < 16; k++) {
    const side = k % 3;
    let x, z;
    if (side === 0) { x = -PW / 2 + 2 + r() * 4; z = -PD / 2 + 3 + r() * (PD - 6); }
    else if (side === 1) { x = -PW / 2 + 4 + r() * (PW - 8); z = -PD / 2 + 2 + r() * 3; }
    else { x = PW / 2 - 2 - r() * 2.5; z = -PD / 2 + 3 + r() * (PD / 2); }
    g.add(r() < 0.45 ? cypress(M, x, z, 5 + r() * 3) : tree(M, r, x, z, 0.9 + r() * 0.6));
  }
  for (let k = 0; k < 5; k++) g.add(cypress(M, -pw / 2 - 2.5, pz - 2 + k * 1.4 - 1, 3 + r()));

  if (o.lake) {
    const lake = box(400, 0.05, 160, M.lake, 0, -0.02, PD / 2 + 82);
    lake.userData.noShadow = true;
    g.add(lake);
    g.add(box(PW, 0.05, 4, M.gravel, 0, -0.02, PD / 2 + 2));
  }

  g.userData.night = M.night;
  g.userData.focus = { center: new THREE.Vector3(0, 3, 0), radius: 25 };
  return g;
}

// ---------- MANSION ----------
export function buildMansion(o = {}) {
  const r = rng(o.seed || 2);
  const M = makeMats(o.palette || 'cream');
  const g = new THREE.Group();
  const grand = !!o.grand;
  const PW = grand ? 80 : 64, PD = grand ? 66 : 54;
  const W = grand ? 26 : 22, D = 13, H = 4.2, F = grand ? 3 : 2, z0 = -8, base = 0.3;

  g.add(box(W + 0.8, base, D + 0.8, M.stone, 0, 0, z0));
  g.add(box(W, H * F, D, M.wall, 0, base, z0));
  for (let f = 1; f < F; f++) g.add(box(W + 0.3, 0.18, D + 0.3, M.wall2, 0, base + f * H - 0.1, z0));
  g.add(box(W + 0.7, 0.35, D + 0.7, M.trim, 0, base + H * F - 0.35, z0));
  g.add(hipRoof(W + 0.8, D + 0.8, 4.2, M.roof, 0, base + H * F, z0));
  // chimneys
  g.add(box(1, 3, 1, M.wall2, -W / 3, base + H * F + 1, z0 - 2));
  g.add(box(1, 3, 1, M.wall2, W / 3, base + H * F + 1, z0 - 2));

  const fx = [];
  const wins = [];
  const cols = grand ? 9 : 7;
  facade(wins, 0, z0 + D / 2, W, 0, F, cols, base, H, (f, c) => f === 0 && c === Math.floor(cols / 2));
  facade(wins, 0, z0 - D / 2, W, Math.PI, F, cols, base, H);

  // wings
  const W2 = grand ? 11 : 9, D2 = 11, F2 = F - 1 || 1;
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + W2 / 2 - 0.4), z = z0 - 1.2;
    g.add(box(W2 + 0.6, base, D2 + 0.6, M.stone, x, 0, z));
    g.add(box(W2, H * F2 + 1, D2, M.wall, x, base, z));
    g.add(box(W2 + 0.4, 0.3, D2 + 0.4, M.trim, x, base + H * F2 + 0.7, z));
    g.add(hipRoof(W2 + 0.6, D2 + 0.6, 3.2, M.roof, x, base + H * F2 + 1, z));
    facade(wins, x, z + D2 / 2, W2, 0, F2, 3, base, H);
    facade(wins, x, z - D2 / 2, W2, Math.PI, F2, 3, base, H);
    facade(wins, s * (W / 2 + W2 - 0.4), z, D2, s * Math.PI / 2, F2, 3, base, H);
  }
  sashWindows(g, wins, M.wall2, fx);

  // portico
  const pz = z0 + D / 2 + 2.6, colH = H * 2 - 0.6, pwid = 12.5;
  for (let i = 0; i < 6; i++) g.add(cyl(0.38, 0.42, colH, M.white, -5.5 + i * 2.2, base, pz, 16));
  g.add(box(pwid, 0.9, 4.4, M.wall2, 0, base + colH, pz - 1.4));
  g.add(box(pwid + 0.2, 0.18, 4.6, M.trim, 0, base + colH + 0.9, pz - 1.4));
  const tri = new THREE.Shape([new THREE.Vector2(-pwid / 2, 0), new THREE.Vector2(pwid / 2, 0), new THREE.Vector2(0, 2.4)]);
  const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.8, bevelEnabled: false }), M.wall);
  ped.position.set(0, base + colH + 1.08, pz + 0.4);
  g.add(ped);
  for (let s = 0; s < 3; s++) g.add(box(pwid + 2 - s * 0.6, 0.18, 2.4 - s * 0.6, M.stone, 0, base * 0 + s * 0.18 - 0.05, pz + 2.2 - s * 0.3));
  g.add(box(2.2, 3, 0.2, M.accent, 0, base, z0 + D / 2 + 0.05)); // door

  // fountain court
  const fz = pz + 14;
  const W2g = grand ? 11 : 9, gx = W / 2 + W2g + 6.5, gz = z0 + D / 2 + 8, carZ = gz + 3.3 + 1.0 + 2.65;
  const ring = new THREE.Mesh(new THREE.RingGeometry(6, 10, 48), M.gravel);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.02, fz);
  g.add(ring);
  g.add(box(6, 0.03, PD / 2 - fz, M.gravel, 0, 0, (PD / 2 + fz) / 2));
  g.add(box(14, 0.03, fz - pz - 8, M.gravel, 0, 0, pz + 3 + (fz - pz - 8) / 2 - 0.5));
  const fountainC = fountain(0, fz, 'classic', fx, FM().marble);
  g.add(fountainC.group);
  // hedges and cypress avenue
  for (const s of [-1, 1]) {
    hedgeRow(g, s * 5, fz + 12, s * 5, PD / 2 - 2);
    for (let k = 0; k < 4; k++) g.add(cypress(M, s * (pwid / 2 + 2.5 + k * 3.5), pz + 1.5, 6 + r() * 2));
    hedgeRow(g, s * 13, fz - 6, s * 13, fz + 6);
  }
  for (let k = 0; k < (grand ? 30 : 20); k++) {
    const ang = r() * Math.PI * 2;
    const rr = 0.42 + r() * 0.06;
    const x = Math.cos(ang) * PW * rr, z = Math.sin(ang) * PD * rr;
    if (Math.abs(x) < 8 && z > 0) continue;
    if (x > W / 2 + 2 && z > z0 && z < gz + 12) continue; // garage and its drive
    g.add(tree(M, r, x, z, 1.1 + r() * 0.7));
  }
  if (grand) {
    // pool pavilion + tennis court behind
    g.add(box(16, 0.06, 7, M.white, -18, 0, z0 - 20));
    g.add(box(15, 0.08, 6, M.water, -18, 0, z0 - 20));
    g.add(box(11, 0.04, 23, std2('#6f8a7c'), 20, 0, z0 - 22));
    g.add(box(11.4, 0.03, 23.4, M.white, 20, 0, z0 - 22));
    g.add(box(11, 1, 0.05, M.white, 20, 0.04, z0 - 22));
  }
  // perimeter wall with gate piers
  g.add(box(PW, 2, 0.5, M.wall2, 0, 0, -PD / 2 + 0.25));
  g.add(box(0.5, 2, PD, M.wall2, -PW / 2 + 0.25, 0, 0));
  g.add(box(0.5, 2, PD, M.wall2, PW / 2 - 0.25, 0, 0));
  g.add(box(PW / 2 - 4, 2, 0.5, M.wall2, -(PW / 2 + 4) / 2, 0, PD / 2 - 0.25));
  g.add(box(PW / 2 - 4, 2, 0.5, M.wall2, (PW / 2 + 4) / 2, 0, PD / 2 - 0.25));
  for (const s of [-1, 1]) {
    g.add(box(1.2, 3, 1.2, M.wall2, s * 4, 0, PD / 2 - 0.25));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), M.trim);
    lamp.position.set(s * 4, 3.3, PD / 2 - 0.25);
    g.add(lamp);
  }

  // drive from the avenue to the garage wing
  g.add(box(gx + 4.5 - 3, 0.03, 7, M.gravel, (gx + 4.5 + 3) / 2, 0, carZ));
  g.userData.night = M.night;
  g.userData.fixtures = fx;
  g.traverse((o) => o.isLight && (o.intensity = 0));
  g.userData.update = (dt, t) => fountainC.update(t);
  g.userData.focus = { center: new THREE.Vector3(0, 4, 2), radius: grand ? 40 : 33 };
  g.userData.parking = [[gx - 1.72, carZ, Math.PI], [gx + 1.72, carZ, Math.PI]];
  g.userData.garage = [gx, gz, 0];
  g.userData.garageWall = M.wall;
  g.userData.noPad = true;
  const lamps = [];
  for (let z = fz + 12; z < PD / 2 - 2; z += 7) lamps.push([-4.3, z], [4.3, z]);
  lamps.push([-7.6, pz + 3.4], [7.6, pz + 3.4], [gx - 5, carZ - 4.2], [gx + 5, carZ - 4.2]);
  g.userData.lamps = lamps;
  g.userData.grassRing = [12, PW / 2 + 20];
  g.userData.noGrass = [[-W / 2 - 12, z0 - D / 2 - 8, W / 2 + 12, pz + 4], [-10.5, fz - 10.5, 10.5, fz + 10.5], [-3.2, fz, 3.2, PD / 2 + 1], [3, carZ - 3.6, gx + 4.5, carZ + 3.6]];
  return g;
}
function std2(c) {
  return new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
}

/**
 * Classic sash windows, drawn with instancing: stone surround, sill and cornice, dark reflective
 * glass recessed behind white sash bars. About 60% of the rooms behind them are lit at night.
 * list: [cx, cy, cz, rotY] (centre of the glass, rotY 0 = facing +z)
 */
function sashWindows(g, list, surroundMat, fx, w = 1.25, h = 2.2) {
  const lit = new THREE.MeshPhysicalMaterial({ color: '#2a3338', roughness: 0.05, metalness: 0.35, envMapIntensity: 1.7, emissive: '#ffcf96', emissiveIntensity: 0 });
  const dark = lit.clone();
  const white = new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.5 });
  const parts = [
    // [mat, w, h, d, ox, oy, oz] in window space (z out of the wall)
    [surroundMat, w + 0.42, h + 0.42, 0.1, 0, 0, 0.02],
    [white, w + 0.12, h + 0.12, 0.08, 0, 0, 0.06],
    [white, 0.06, h, 0.06, 0, 0, 0.15],
    [white, w, 0.06, 0.06, 0, -h / 6, 0.15],
    [white, w, 0.06, 0.06, 0, h / 6 + 0.02, 0.15],
    [surroundMat, w + 0.6, 0.12, 0.34, 0, -h / 2 - 0.27, 0.14], // sill
    [surroundMat, w + 0.7, 0.16, 0.28, 0, h / 2 + 0.3, 0.12], // cornice
  ];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const inst = (mat, items) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, items.length);
    items.forEach(([x, y, z, rot, bw, bh, bd, ox, oy, oz], i) => {
      q.setFromAxisAngle(Y, rot);
      p.set(ox, oy, oz).applyQuaternion(q).add(new THREE.Vector3(x, y, z));
      im.setMatrixAt(i, m4.compose(p, q, sc.set(bw, bh, bd)));
    });
    im.castShadow = im.receiveShadow = true;
    g.add(im);
  };
  const byMat = new Map();
  const r = rng(list.length * 7 + 3);
  const glassLit = [], glassDark = [];
  for (const [x, y, z, rot] of list) {
    for (const [mat, bw, bh, bd, ox, oy, oz] of parts) {
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push([x, y, z, rot, bw, bh, bd, ox, oy, oz]);
    }
    (r() < 0.6 ? glassLit : glassDark).push([x, y, z, rot, w, h, 0.02, 0, 0, 0.115]);
  }
  for (const [mat, items] of byMat) inst(mat, items);
  if (glassLit.length) inst(lit, glassLit);
  if (glassDark.length) inst(dark, glassDark);
  fx.push(fixture({ mats: [[lit, 1.3]], room: true }), fixture({ mats: [[dark, 0.35]], room: true }));
}
/** windows along a wall: centre cx/cz, length len, facing rot, cols per floor */
function facade(list, cx, cz, len, rot, floors, cols, y0, H, skip = () => false) {
  const ax = Math.cos(rot), az = -Math.sin(rot);
  for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
    if (skip(f, c)) continue;
    const u = -len / 2 + (len / cols) * (c + 0.5);
    list.push([cx + ax * u, y0 + f * H + 0.95 + 1.1, cz + az * u, rot]);
  }
}

// ---------- TOWER (penthouse / sky apartment) ----------
export function buildTower(o = {}) {
  const r = rng(o.seed || 5);
  const M = makeMats(o.palette || 'dark');
  const g = new THREE.Group();
  const N = o.floors || 36, fh = 3.4, W = o.width || 16, shape = o.shape || 'square';
  const by = 7;
  const night = [...M.night];
  const towerFx = [];

  g.add(box(320, 0.03, 320, M.asphalt, 0, -0.025, 0));
  g.add(box(90, 0.05, 90, M.paving, 0, -0.02, 0));
  g.add(box(W + 16, by, W + 16, M.wall2, 0, 0, 0));
  g.add(box(W + 16.2, 3.4, W + 16.2, M.glass, 0, 0.3, 0));
  g.add(box(W + 17, 0.4, W + 17, M.wall, 0, by, 0));

  const towerColor = M.p.tower;
  const slabMat = shape === 'twist' ? M.white : M.wall;
  let body;
  if (shape === 'round') {
    const mat = towerGlass((Math.PI * W) / 8, N / 32, towerColor);
    night.push([mat, 0.6, 0]);
    body = cyl(W / 2, W / 2, N * fh, mat, 0, by, 0, 48);
    g.add(body);
    const slabs = new THREE.InstancedMesh(new THREE.CylinderGeometry(W / 2 + 0.25, W / 2 + 0.25, 0.22, 48), slabMat, N);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) slabs.setMatrixAt(i, m4.makeTranslation(0, by + i * fh, 0));
    g.add(slabs);
  } else if (shape === 'twist') {
    const mat = towerGlass(W / 8, 1 / 32, towerColor);
    night.push([mat, 0.6, 0]);
    const floors = new THREE.InstancedMesh(new THREE.BoxGeometry(W, fh - 0.25, W), mat, N);
    const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(W + 0.6, 0.25, W + 0.6), slabMat, N);
    const q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.028);
      p.set(0, by + i * fh + 0.25 + (fh - 0.25) / 2, 0);
      floors.setMatrixAt(i, m4.compose(p, q, s1));
      p.set(0, by + i * fh + 0.125, 0);
      slabs.setMatrixAt(i, m4.compose(p, q, s1));
    }
    g.add(floors, slabs);
  } else {
    const mat = towerGlass(1 / 16, 1 / (32 * fh), towerColor); // box UVs are in metres: 2 m panes, one row per floor
    night.push([mat, 0.6, 0]);
    g.add(box(W, N * fh, W, mat, 0, by, 0));
    const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(W + 0.3, 0.22, W + 0.3), slabMat, N);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < N; i++) slabs.setMatrixAt(i, m4.makeTranslation(0, by + i * fh, 0));
    g.add(slabs);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.5, N * fh, 0.5, M.frame, (cx * W) / 2, by, (cz * W) / 2));
  }

  const top = by + N * fh;
  const twistTop = shape === 'twist' ? (N - 1) * 0.028 : 0;
  const goldGlass = new THREE.MeshPhysicalMaterial({ color: '#cbbfae', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.8, envMapIntensity: 1.5, emissive: '#ffcf96', emissiveIntensity: 0 });
  night.push([goldGlass, 1.6, 0]);

  if (o.highlight === 'top') {
    const ph = new THREE.Group();
    const round = shape === 'round';
    const inset = round ? W / 2 - 1.8 : W - 4;
    ph.add(round ? cyl(W / 2 + 0.5, W / 2 + 0.5, 0.5, M.wall, 0, 0, 0, 48) : box(W + 1, 0.5, W + 1, M.wall, 0, 0, 0));
    ph.add(round ? cyl(inset, inset, fh * 2, M.glass, 0, 0.5, -0.8, 48) : box(inset, fh * 2, inset, M.glass, 0, 0.5, -1));
    ph.add(round ? cyl(inset, inset, 0.2, M.wall, 0, 0.5 + fh, -0.8, 48) : box(inset + 0.4, 0.2, inset + 0.4, M.wall, 0, 0.5 + fh, -1));
    ph.add(round ? cyl(inset + 1, inset + 1, 0.5, M.wall, 0, 0.5 + fh * 2, -0.8, 48) : box(inset + 1.5, 0.5, inset + 1.5, M.wall, 0, 0.5 + fh * 2, -1));
    // two real floors of rooms inside the glass: the home's own plan, furnished, with chandeliers
    if (o.home) {
      const side = round ? inset * 2 * 0.68 : inset - 0.5;
      const F = buildFloors(o.home, { W: side, D: side, h: fh - 0.3, maxLevels: 2, labels: false, outer: false, fx: towerFx });
      F.group.position.set(0, 0.8, round ? -0.8 : -1);
      ph.add(F.group);
    }
    // gold crown
    if (round) {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(inset + 1, 0.18, 8, 64), M.trim);
      crown.rotation.x = Math.PI / 2;
      crown.position.set(0, 1 + fh * 2, -0.8);
      ph.add(crown);
    } else {
      const e = inset + 1.5;
      ph.add(box(e, 0.3, 0.3, M.trim, 0, 1 + fh * 2, -1 + e / 2));
      ph.add(box(e, 0.3, 0.3, M.trim, 0, 1 + fh * 2, -1 - e / 2));
      ph.add(box(0.3, 0.3, e, M.trim, e / 2, 1 + fh * 2, -1));
      ph.add(box(0.3, 0.3, e, M.trim, -e / 2, 1 + fh * 2, -1));
      for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ph.add(box(0.25, fh * 2, 0.25, M.trim, (cx * inset) / 2, 0.5, -1 + (cz * inset) / 2));
    }
    // terrace pool, railings, planters
    const tz = round ? W / 2 - 2.6 : W / 2 - 1.5;
    ph.add(box(W * 0.45, 0.35, 2, M.water, -W * 0.12, 0.5, tz));
    ph.add(lounger(M, W * 0.25, 0.5, tz - 0.4, Math.PI));
    ph.add(lounger(M, W * 0.25 + 1, 0.5, tz - 0.4, Math.PI));
    if (round) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(W / 2 + 0.4, W / 2 + 0.4, 1.1, 48, 1, true), M.railing);
      rail.position.y = 0.5 + 0.55;
      ph.add(rail);
    } else {
      const e = W + 0.8;
      ph.add(box(e, 1.1, 0.06, M.railing, 0, 0.5, e / 2));
      ph.add(box(0.06, 1.1, e, M.railing, e / 2, 0.5, 0));
      ph.add(box(0.06, 1.1, e, M.railing, -e / 2, 0.5, 0));
    }
    for (const s of [-1, 1]) {
      ph.add(box(1.2, 0.6, 1.2, M.wall2, s * (W / 2 - (round ? 3 : 1.2)), 0.5, tz - (round ? 1 : 0)));
      ph.add(tree(M, r, s * (W / 2 - (round ? 3 : 1.2)), tz - (round ? 1 : 0), 0.45, 1.1));
    }
    // spire
    ph.add(cyl(0.08, 0.25, 9, M.trim, 0, 1 + fh * 2, -1, 8));
    ph.position.y = top;
    ph.rotation.y = twistTop;
    g.add(ph);
  } else {
    const k = typeof o.highlight === 'number' ? o.highlight : Math.floor(N * 0.6);
    const yk = by + k * fh;
    const band = shape === 'round' ? cyl(W / 2 + 0.35, W / 2 + 0.35, fh - 0.2, goldGlass, 0, yk + 0.1, 0, 48) : box(W + 0.5, fh - 0.2, W + 0.5, goldGlass, 0, yk + 0.1, 0);
    g.add(band);
    for (const yy of [yk, yk + fh - 0.12]) {
      g.add(shape === 'round' ? cyl(W / 2 + 0.55, W / 2 + 0.55, 0.14, M.trim, 0, yy, 0, 48) : box(W + 0.8, 0.14, W + 0.8, M.trim, 0, yy, 0));
    }
    g.add(shape === 'round' ? cyl(W / 2 + 0.3, W / 2 + 0.3, 0.6, M.wall, 0, top, 0, 48) : box(W + 0.4, 0.6, W + 0.4, M.wall, 0, top, 0));
    g.add(box(W * 0.4, 2.4, W * 0.4, M.wall2, 0, top + 0.6, 0));
  }

  // landscaped plaza
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.add(tree(M, r, Math.cos(a) * (W / 2 + 13), Math.sin(a) * (W / 2 + 13), 1 + r() * 0.4));
  }
  g.add(box(10, 0.15, 3, M.water, 0, 0, W / 2 + 10.5));

  // neighbouring context towers
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4;
    const d = 85 + r() * 60;
    const h = 25 + r() * N * fh * 0.7;
    const w = 10 + r() * 8;
    const round = r() < 0.3;
    const mat = round ? towerGlass(w / 8, h / fh / 32, '#56616b') : towerGlass(1 / 16, 1 / (32 * fh), '#56616b');
    night.push([mat, 0.3 + r() * 0.3, 0]);
    const t = round ? cyl(w / 2, w / 2, h, mat, Math.cos(a) * d, 0, Math.sin(a) * d, 24) : box(w, h, w, mat, Math.cos(a) * d, 0, Math.sin(a) * d);
    g.add(t);
  }

  g.userData.night = night;
  g.traverse((o) => o.isLight && (o.intensity = 0));
  g.userData.fixtures = towerFx;
  const fullH = top + (o.highlight === 'top' ? fh * 2 + 2 : 3);
  const isTop = o.highlight === 'top';
  const focusY = isTop ? top - fh * 2 : by + (typeof o.highlight === 'number' ? o.highlight : N * 0.6) * fh;
  g.userData.focus = { center: new THREE.Vector3(0, focusY, 0), radius: W * (isTop ? 1.9 : 2.3) };
  g.userData.dir = [1, isTop ? 0.32 : 0.12, 1.1];
  g.userData.parking = [[-3.2, W / 2 + 20, Math.PI / 2], [3.2, W / 2 + 20, Math.PI / 2]];
  g.userData.grassRing = [W / 2 + 10, W / 2 + 16];
  return g;
}

export function buildModel(p) {
  const m = p.model;
  if (m.kind === 'villa') return buildVilla(m);
  if (m.kind === 'mansion') return buildMansion(m);
  return buildTower({ ...m, home: p });
}
