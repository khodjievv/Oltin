// Signature 3D models: one per villa, composed to match that home's own photograph.
// Built from the same scanned materials, plant models and night fixtures as the rest of the engine.
import * as THREE from 'three';
import { furnishRoom } from './furniture.js';
import { pbrMat, getWaterNormals } from './assets.js';
import { box, ground, plant, fixture } from './geo.js';

// ---------- falling-water texture ----------
let streakCanvas;
function streakTexture(rx, ry) {
  if (!streakCanvas) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const g = c.getContext('2d');
    const draw = (x, y, w, len, a) => {
      const gr = g.createLinearGradient(0, y, 0, y + len);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.35, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x, y, w, len);
    };
    g.fillStyle = 'rgba(235,246,250,0.28)';
    g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 320; i++) {
      const x = Math.random() * 128, w = 0.6 + Math.random() * 2.4, a = 0.2 + Math.random() * 0.6;
      const y = Math.random() * 256, len = 40 + Math.random() * 180;
      draw(x, y, w, len, a);
      draw(x, y - 256, w, len, a); // seamless vertical wrap
    }
    streakCanvas = c;
  }
  const t = new THREE.CanvasTexture(streakCanvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function materials() {
  const wn = getWaterNormals();
  const M = {
    wn,
    plaster: pbrMat('white_plaster_02', { meters: 3, color: '#f3f0ea', normalScale: 0.5, diffuse: false }),
    cream: pbrMat('white_plaster_02', { meters: 3, color: '#efe3cc', normalScale: 0.5, diffuse: false }),
    charcoal: pbrMat('concrete_floor_02', { meters: 3, color: '#4f4c48' }),
    stone: pbrMat('white_sandstone_blocks_02', { meters: 2.4, color: '#efe6da' }),
    stoneDark: pbrMat('white_sandstone_blocks_02', { meters: 2.4, color: '#8e857b' }),
    cedar: pbrMat('japanese_cedar_planks', { meters: 2, color: '#d2a273', roughness: 0.85 }),
    walnut: pbrMat('japanese_cedar_planks', { meters: 2, color: '#5a3e2c', roughness: 0.8 }),
    terracotta: pbrMat('beige_wall_001', { meters: 2.5, color: '#c7876a' }),
    roof: pbrMat('grey_roof_tiles', { meters: 2, color: '#7a6a5c' }),
    paving: pbrMat('smooth_concrete_floor', { meters: 4, color: '#ddd3c4', diffuse: false, roughness: 0.9 }),
    oak: pbrMat('oak_wood_planks', { meters: 2, color: '#e8d6c0', roughness: 0.8 }),
    grass: pbrMat('leafy_grass', { meters: 5, color: '#98b475' }),
    tiles: pbrMat('long_white_tiles', { meters: 1, color: '#9fd6df', emissive: '#2bc4dc', emissiveIntensity: 0 }),
    frame: new THREE.MeshStandardMaterial({ color: '#2b2a28', roughness: 0.45, metalness: 0.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.03, transparent: true, opacity: 0.2, envMapIntensity: 1.6, ior: 1.5 }),
    rail: new THREE.MeshPhysicalMaterial({ color: '#e8f0f0', roughness: 0.05, transparent: true, opacity: 0.16, envMapIntensity: 1.2 }),
    fabric: new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.95 }),
    water: new THREE.MeshPhysicalMaterial({
      color: '#5cb9c6', roughness: 0.04, transparent: true, opacity: 0.66, normalMap: wn,
      normalScale: new THREE.Vector2(0.18, 0.18), envMapIntensity: 1.3, emissive: '#2fc6dc', emissiveIntensity: 0,
    }),
    lake: new THREE.MeshPhysicalMaterial({ color: '#4f7f88', roughness: 0.06, normalMap: wn, normalScale: new THREE.Vector2(0.1, 0.1), envMapIntensity: 1.3 }),
    rock: new THREE.MeshStandardMaterial({ color: '#5f6a62', roughness: 1, flatShading: true }),
    snow: new THREE.MeshStandardMaterial({ color: '#f2f4f6', roughness: 0.9, flatShading: true }),
  };
  return M;
}

const warm = (color = '#fff4e4') => new THREE.MeshStandardMaterial({ color, emissive: '#ffd29a', emissiveIntensity: 0, roughness: 0.6 });
const V = 'abcd';
const rv = () => V[(Math.random() * 4) | 0];

/** Shared builder state for one model. */
function context() {
  const g = new THREE.Group();
  const M = materials();
  const ctx = { g, M, fx: [], falls: [], down: warm(), downLights: [], poolMats: false };
  return ctx;
}

function platform({ g, M }, x, z, w, d, h, mat = M.paving) {
  if (h > 0) g.add(box(w, h, d, mat, x, 0, z));
}

/**
 * One storey: floor, walls (glazed on the sides listed in `glaze`: f b l r), a lit interior,
 * optional furniture and a roof slab with an optional timber soffit. Returns the top height.
 */
function vol(ctx, o) {
  const { g, M } = ctx;
  const { x = 0, z = 0, w, d, y = 0, h = 3.4, clad = 'plaster', glaze = 'f', roofMat = 'plaster', soffit = null, over = 0.8, furnish = false, inner = '#fff4e4', roof = true } = o;
  const C = M[clad];
  const T = 0.3;
  g.add(box(w, 0.06, d, M.oak, x, y, z));
  const glassRun = (len, along, px, pz) => {
    const n = Math.max(1, Math.round(len / 2.4));
    if (along === 'x') {
      g.add(box(len, h, 0.04, M.glass, px, y, pz));
      for (let i = 0; i <= n; i++) g.add(box(0.08, h, 0.12, M.frame, px - len / 2 + (i * len) / n, y, pz));
    } else {
      g.add(box(0.04, h, len, M.glass, px, y, pz));
      for (let i = 0; i <= n; i++) g.add(box(0.12, h, 0.08, M.frame, px, y, pz - len / 2 + (i * len) / n));
    }
  };
  const side = (s) => glaze.includes(s);
  side('f') ? glassRun(w, 'x', x, z + d / 2) : g.add(box(w, h, T, C, x, y, z + d / 2 - T / 2));
  side('b') ? glassRun(w, 'x', x, z - d / 2) : g.add(box(w, h, T, C, x, y, z - d / 2 + T / 2));
  side('l') ? glassRun(d, 'z', x - w / 2, z) : g.add(box(T, h, d, C, x - w / 2 + T / 2, y, z));
  side('r') ? glassRun(d, 'z', x + w / 2, z) : g.add(box(T, h, d, C, x + w / 2 - T / 2, y, z));

  // lit interior: a warm back wall (or ceiling panel when the back is glass) and a room light
  const wm = warm(inner);
  if (!side('b')) g.add(box(w - 0.8, h - 0.15, 0.06, wm, x, y + 0.06, z - d / 2 + T + 0.05));
  g.add(box(w * 0.6, 0.04, d * 0.45, wm, x, y + h - 0.06, z));
  const pl = new THREE.PointLight('#ffc98f', 230, Math.max(w, d) * 1.4, 2);
  pl.position.set(x, y + h - 0.7, z);
  g.add(pl);
  ctx.fx.push(fixture({ lights: [pl], mats: [[wm, 6]], room: true }));

  // every storey is furnished: a living room with a chandelier where furnish is set, then
  // kitchens, bedrooms and studies above; the storey's own light already lights the room
  const KINDS = ['kitchen', 'master', 'bedroom', 'study'];
  const kind = furnish ? 'living' : KINDS[(ctx.rooms = (ctx.rooms || 0) + 1) % KINDS.length];
  g.add(furnishRoom(kind, x, y + 0.06, z + 0.4, w - 1.2, d - 1.6, h, ctx.fx, { lights: false }));
  if (!roof) return y + h;
  g.add(box(w + 2 * over, 0.42, d + 2 * over, M[roofMat], x, y + h, z));
  if (soffit) {
    g.add(box(w + 2 * over - 0.04, 0.05, d + 2 * over - 0.04, M[soffit], x, y + h - 0.05, z));
    if (over > 0.6) {
      const n = Math.max(2, Math.round(w / 3.2));
      for (let i = 0; i < n; i++) g.add(box(0.16, 0.02, 0.16, ctx.down, x - w / 2 + ((i + 0.5) * w) / n, y + h - 0.07, z + d / 2 + over * 0.5));
    }
  }
  return y + h + 0.42;
}

/** A raised pool: tiled basin with a coping edge and moving water. */
function pool(ctx, x, z, w, d, y, rim = 0.45) {
  const { g, M } = ctx;
  g.add(box(w, rim, d, M.tiles, x, y, z));
  const e = 0.35;
  g.add(box(w + 2 * e, rim + 0.05, e, M.paving, x, y, z - d / 2 - e / 2));
  g.add(box(w + 2 * e, rim + 0.05, e, M.paving, x, y, z + d / 2 + e / 2));
  g.add(box(e, rim + 0.05, d, M.paving, x - w / 2 - e / 2, y, z));
  g.add(box(e, rim + 0.05, d, M.paving, x + w / 2 + e / 2, y, z));
  const wm = ground(w, d, M.water, x, y + rim + 0.005, z);
  wm.userData.noShadow = true;
  g.add(wm);
  if (!ctx.poolMats) {
    ctx.poolMats = true;
    const l = new THREE.PointLight('#7fe6f0', 90, 14, 2);
    l.position.set(x, y + rim + 0.4, z);
    g.add(l);
    ctx.fx.push(fixture({ lights: [l], mats: [[M.water, 0.55], [M.tiles, 0.9]] }));
  }
}

/** A sheet of falling water facing +z, from y0 up to y0 + h. */
function fall(ctx, x, y0, z, w, h, strong = true) {
  const tex = streakTexture(w / 3, h / 5);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: '#eef8fb', transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.25,
    emissive: '#9fe3ff', emissiveMap: tex, emissiveIntensity: 0,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y0 + h / 2, z);
  m.userData.noShadow = true;
  ctx.g.add(m);
  const back = m.clone();
  back.material = mat.clone();
  back.material.map = back.material.emissiveMap = tex;
  back.position.z -= 0.18;
  ctx.g.add(back);
  ctx.falls.push({ tex, speed: 0.55 + (h > 3 ? 0.25 : 0) });
  if (strong) {
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.52, w * 0.56, 0.25, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    foam.scale.z = 0.25;
    foam.position.set(x, y0 + 0.12, z + 0.2);
    foam.userData.noShadow = true;
    ctx.g.add(foam);
    const l = new THREE.PointLight('#8fe0ff', 150, h + 8, 2);
    l.position.set(x, y0 + 0.6, z + 1.4);
    ctx.g.add(l);
    ctx.fx.push(fixture({ lights: [l], mats: [[mat, 1.4], [back.material, 1.4]] }));
  } else ctx.fx.push(fixture({ mats: [[mat, 0.9]] }));
}

function trees(ctx, list, y = 0) {
  for (const [x, z, s, kind] of list) {
    if (kind === 'palm' || (!kind && Math.random() < 0.3)) ctx.g.add(plant('pachira_aquatica_01', x, z, 2.6 * s, Math.random() * 6, y, 'd'));
    else if (kind === 'cypress') ctx.g.add(plant('shrub_02', x, z, [1.3, 4 * s, 1.3], Math.random() * 6, y, rv()));
    else ctx.g.add(plant('shrub_02', x, z, 3.3 * s, Math.random() * 6, y, rv()));
  }
}
/** Trees scattered in a band around a rectangle, leaving the front open. */
function garden(ctx, x0, x1, z0, z1, n, band = 9) {
  let k = 0, guard = 0;
  while (k < n && guard++ < 400) {
    const x = x0 - band + Math.random() * (x1 - x0 + 2 * band);
    const z = z0 - band + Math.random() * (z1 - z0 + band);
    if (x > x0 - 1.5 && x < x1 + 1.5 && z > z0 - 1.5) continue;
    trees(ctx, [[x, z, 0.85 + Math.random() * 0.6]]);
    k++;
  }
}
function hedge(ctx, x0, z0, x1, z1, y = 0) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.2));
  for (let i = 0; i <= n; i++) ctx.g.add(plant('shrub_02', x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, [0.75, 0.6, 0.75], Math.random() * 6, y, rv()));
}
function bollards(ctx, pts) {
  const mat = warm();
  const ls = [];
  pts.forEach(([x, z], i) => {
    ctx.g.add(box(0.14, 0.7, 0.14, ctx.M.frame, x, 0, z));
    ctx.g.add(box(0.13, 0.08, 0.13, mat, x, 0.62, z));
    if (i % 2 === 0 && ls.length < 3) {
      const p = new THREE.PointLight('#ffcf96', 30, 7, 2);
      p.position.set(x, 0.6, z);
      ctx.g.add(p);
      ls.push(p);
    }
  });
  ctx.fx.push(fixture({ lights: ls, mats: [[mat, 8]] }));
}
function lounger(ctx, x, y, z, rot = Math.PI) {
  const l = new THREE.Group();
  l.add(box(0.75, 0.32, 1.95, ctx.M.walnut, 0, 0, 0));
  l.add(box(0.7, 0.12, 1.4, ctx.M.fabric, 0, 0.32, 0.25));
  const b = box(0.7, 0.1, 0.75, ctx.M.fabric, 0, 0, 0);
  b.rotation.x = 0.7;
  b.position.set(0, 0.62, -0.75);
  l.add(b);
  l.position.set(x, y, z);
  l.rotation.y = rot;
  ctx.g.add(l);
}
/**
 * A mountain range behind the house: two layered ridgelines on an arc (far = hazy blue, near = darker),
 * each with a jagged ridged-noise crest, rock below the crest and snow on the highest peaks.
 */
function mountains(ctx, snow = true) {
  const layer = (R, base, amp, haze, rock, seed) => {
    const N = 360, rows = [0, 0.5, 0.82, 0.93, 1];
    const pos = [], col = [], idx = [];
    const ph = [seed * 1.7, seed * 3.1, seed * 5.3, seed * 7.9];
    const ridge = (t) => {
      let h = 0, amp2 = 1, f = 3;
      for (let k = 0; k < 4; k++) {
        const r = 1 - Math.abs(Math.sin(t * f + ph[k]));
        h += r * r * amp2;
        amp2 *= 0.48;
        f *= 2.15;
      }
      return h / 1.9;
    };
    const cHaze = new THREE.Color(haze), cRock = new THREE.Color(rock), cSnow = new THREE.Color('#eef1f4');
    for (let i = 0; i <= N; i++) {
      const t = i / N, ang = -Math.PI * (0.03 + 0.94 * t);
      const h = base + amp * ridge(t * 4.2) * (0.55 + 0.45 * Math.sin(t * Math.PI));
      const x = Math.cos(ang) * R, z = Math.sin(ang) * R;
      rows.forEach((v) => {
        pos.push(x, -6 + (h + 6) * v, z);
        const c = v < 0.6 ? cHaze.clone().lerp(cRock, v / 0.6 * 0.5) : cRock.clone().lerp(cHaze, 0.25 * (1 - v));
        if (snow && v > 0.9 && h > base + amp * 0.62) c.lerp(cSnow, 0.85);
        col.push(c.r, c.g, c.b);
      });
      if (i < N) for (let r = 0; r < rows.length - 1; r++) {
        const p = i * rows.length + r, q = p + rows.length;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.userData.noShadow = true;
    m.castShadow = m.receiveShadow = false;
    ctx.g.add(m);
  };
  layer(1500, 120, 320, '#9aa7b3', '#6f7378', 1.3);
  layer(980, 40, 150, '#7f8d86', '#4f5a52', 2.9);
}
function lawn(ctx) {
  const l = ground(2400, 2400, ctx.M.grass, 0, 0.01, 0);
  l.userData.noShadow = true;
  ctx.g.add(l);
  ctx.g.userData.ground = false;
}

function finish(ctx, { center, radius, dir, lake = false, parking, noGrass = [] }) {
  const { g, M } = ctx;
  g.userData.parking = parking;
  g.userData.noGrass = noGrass;
  if (lake) g.userData.noGrassZ = radius * 1.3 - 1;
  if (lake) {
    const w = ground(900, 400, M.lake, 0, 0.03, radius * 1.3 + 200);
    w.userData.noShadow = true;
    g.add(w);
  }
  ctx.fx.push(fixture({ mats: [[ctx.down, 9]] }));
  g.traverse((o) => o.isLight && (o.intensity = 0));
  g.userData.fixtures = ctx.fx;
  g.userData.focus = { center: new THREE.Vector3(...center), radius };
  g.userData.dir = dir;
  const falls = ctx.falls;
  g.userData.update = (dt, t) => {
    M.wn.offset.set(t * 0.012, t * 0.008);
    for (const f of falls) f.tex.offset.y = t * f.speed;
  };
  return g;
}

const P = -Math.PI / 2;
// ---------- recipes, one per photographed home ----------
const RECIPES = {
  // Two glass pavilions on a stone terrace, a waterfall from the bridge between them, tiers of water below.
  'chorvoq-cascade-house'(ctx) {
    const { M } = ctx;
    const PL = 1.4;
    lawn(ctx);
    platform(ctx, 0, -7, 46, 22, PL);
    let top = PL;
    for (const s of [-1, 1]) {
      let y = PL;
      for (let f = 0; f < 3; f++) y = vol(ctx, { x: s * 12, z: -7, w: 14, d: 12, y, h: 3.4, glaze: 'flr', clad: 'charcoal', roofMat: 'walnut', soffit: 'walnut', over: f === 2 ? 1.6 : 1.0, furnish: f === 0 });
      top = y;
    }
    // bridge between the pavilions, planted on top
    const by = PL + 2 * 3.82;
    ctx.g.add(box(10, 0.8, 5, M.charcoal, 0, by - 0.8, -3.5));
    ctx.g.add(box(10, 0.04, 5, M.walnut, 0, by - 0.84, -3.5));
    hedge(ctx, -4, -3.5, 4, -3.5, by);
    fall(ctx, 0, PL + 0.45, -0.9, 7, by - 0.85 - PL - 0.45);
    pool(ctx, 0, 0.6, 14, 3.6, PL);
    // cascading tiers down to the garden
    const tiers = [PL, PL - 0.35, PL - 0.7, PL - 1.05];
    tiers.forEach((ty, i) => {
      const zc = 5.2 + i * 2.2, w = 20 + i * 3;
      ctx.g.add(box(w, ty, 2.2, M.stone, 0, 0, zc));
      const wm = ground(w - 0.5, 2.0, M.water, 0, ty + 0.01, zc);
      wm.userData.noShadow = true;
      ctx.g.add(wm);
      fall(ctx, 0, i < 3 ? tiers[i + 1] : 0, zc + 1.11, w - 0.6, ty - (i < 3 ? tiers[i + 1] : 0), false);
      for (const s of [-1, 1]) ctx.g.add(box(3.5, ty, 2.2, M.paving, s * (w / 2 + 1.75), 0, zc));
    });
    const stream = ground(4, 30, M.water, 0, 0.03, 28);
    stream.userData.noShadow = true;
    ctx.g.add(stream);
    bollards(ctx, [[-3.5, 18], [3.5, 18], [-3.5, 26], [3.5, 26], [-3.5, 34], [3.5, 34]]);
    trees(ctx, [[-22, 4, 1], [22, 5, 1.1], [-26, -14, 1.3], [26, -16, 1.2], [-8, -22, 1.4], [9, -23, 1.3], [-16, 14, 0.9, 'palm'], [17, 14, 0.9, 'palm']]);
    garden(ctx, -24, 24, -18, 6, 14);
    mountains(ctx);
    return finish(ctx, { center: [0, 5, -2], radius: 27, dir: [0.18, 0.26, 1], parking: [[25, 12, P], [25, 15.4, P]], noGrass: [[-3, 12, 3, 46], [-24, -19, 24, 5]] });
  },

  // A dark-roofed glass pavilion with a stone wall; a water curtain falls from the roof into the pool.
  'qibray-water-pavilion'(ctx) {
    const PL = 0.6;
    lawn(ctx);
    platform(ctx, 0, -4, 32, 22, PL);
    const y1 = vol(ctx, { x: 0, z: -6, w: 20, d: 12, y: PL, h: 3.8, glaze: 'fr', clad: 'stone', roofMat: 'charcoal', soffit: 'walnut', over: 0.6, furnish: true });
    ctx.g.add(box(1.4, 8, 13, ctx.M.stoneDark, -10.7, PL, -6));
    const y2 = vol(ctx, { x: 1, z: -7, w: 18, d: 10, y: y1, h: 3.4, glaze: 'f', clad: 'charcoal', roofMat: 'charcoal', soffit: 'walnut', over: 2.2 });
    pool(ctx, 1, 3.4, 18, 6.2, PL);
    fall(ctx, 2, PL + 0.45, 0.6, 7, y2 - 0.5 - PL - 0.45);
    for (const x of [-6, -3.5, 7, 9.5]) lounger(ctx, x, PL, 8.6);
    for (const [x, z] of [[-12.5, 2], [-12.5, 6], [13, 1], [13, 7], [-4, -0.8], [8, -0.8]]) ctx.g.add(plant('potted_plant_01', x, z, 1.3, Math.random() * 6, PL));
    trees(ctx, [[-15, 4, 1, 'palm'], [15.5, 3, 1.1, 'palm'], [-17, -8, 1.2, 'palm'], [17, -10, 1.1, 'palm'], [-6, -16, 1.4], [8, -17, 1.3], [0, 13, 0.7, 'palm']]);
    garden(ctx, -16, 16, -15, 7, 12);
    bollards(ctx, [[-4, 11], [4, 11], [-4, 16], [4, 16]]);
    return finish(ctx, { center: [0, 4, -2], radius: 20, dir: [0.55, 0.24, 1], parking: [[21, 4, P], [21, 7.4, P]], noGrass: [[-17, -16, 17, 8]] });
  },

  // White stacked boxes with terracotta walls and a long pool.
  'yunusabad-glass-villa'(ctx) {
    const PL = 0.3;
    lawn(ctx);
    platform(ctx, 0, -2, 34, 24, PL);
    const y1 = vol(ctx, { x: 0, z: -5, w: 18, d: 11, y: PL, h: 3.4, glaze: 'f', clad: 'terracotta', roofMat: 'plaster', over: 0.6, furnish: true });
    const y2 = vol(ctx, { x: 2.5, z: -4.5, w: 17, d: 10, y: y1, h: 3.2, glaze: 'f', clad: 'plaster', roofMat: 'plaster', over: 0.5 });
    ctx.g.add(box(0.7, 3.2, 10.8, ctx.M.terracotta, 11.4, y1, -4.5));
    ctx.g.add(box(17, 1.05, 0.05, ctx.M.rail, 2.5, y1 + 0.42, 1.2));
    vol(ctx, { x: -3, z: -6, w: 9, d: 7, y: y2, h: 3, glaze: 'fr', clad: 'plaster', roofMat: 'plaster', over: 0.4 });
    pool(ctx, -1, 6, 18, 4.6, PL, 0.3);
    for (const x of [-7, -4.5, -2]) lounger(ctx, x, PL, 10.6);
    trees(ctx, [[-15, 6, 1, 'palm'], [14, 8, 1, 'palm'], [-14, -10, 1.2], [15, -12, 1.1], [0, -16, 1.3]]);
    hedge(ctx, -17, 12, 17, 12);
    garden(ctx, -17, 17, -14, 10, 10);
    return finish(ctx, { center: [0, 4, -1], radius: 20, dir: [0.8, 0.3, 1], parking: [[21.5, 0, P], [21.5, 3.4, P]], noGrass: [[-18, -15, 18, 11]] });
  },

  // A glass box pavilion and a stone tower with an outside stair, by an infinity pool over the lake.
  'charvak-lakeside-retreat'(ctx) {
    const { M } = ctx;
    const PL = 0.4;
    platform(ctx, 0, -6, 40, 26, PL, M.paving);
    lawn(ctx);
    vol(ctx, { x: -7, z: -4, w: 11, d: 9, y: PL, h: 3.6, glaze: 'flrb', roofMat: 'charcoal', over: 0.4, furnish: true });
    // stone tower
    ctx.g.add(box(6.5, 9.5, 7, M.stoneDark, 5, PL, -4.5));
    ctx.g.add(box(1.6, 7.6, 0.05, M.glass, 5, PL + 1, -0.97));
    const tw = warm();
    ctx.g.add(box(1.5, 7.4, 0.05, tw, 5, PL + 1.1, -1.05));
    ctx.fx.push(fixture({ mats: [[tw, 5]], room: true }));
    for (let i = 0; i < 14; i++) ctx.g.add(box(1.4, 0.14, 0.34, M.plaster, 9.1, PL + i * 0.38, 0.6 - i * 0.34));
    ctx.g.add(box(0.05, 1, 5, M.rail, 9.8, PL + 4.5, -2));
    pool(ctx, 0, 6, 26, 5, 0, PL + 0.05);
    for (const x of [-9, -6.5]) lounger(ctx, x, PL, 0.4);
    trees(ctx, [[-17, -2, 1.1], [17, -6, 1.2], [-12, -16, 1.3], [12, -18, 1.4], [-20, -12, 1.2, 'cypress'], [20, 2, 1, 'palm']]);
    garden(ctx, -20, 20, -19, 6, 10);
    mountains(ctx);
    return finish(ctx, { center: [0, 3, -1], radius: 19, dir: [0.4, 0.2, 1], lake: true, parking: [[24.5, -5, P], [24.5, -1.6, P]], noGrass: [[-21, -20, 21, 9]] });
  },

  // A white cantilevered box, timber-lined upstairs, glass all along the garden.
  'botanical-garden-villa'(ctx) {
    const PL = 0.3;
    lawn(ctx);
    platform(ctx, 0, -3, 32, 20, PL);
    const y1 = vol(ctx, { x: -2, z: -5, w: 16, d: 10, y: PL, h: 3.5, glaze: 'flr', clad: 'plaster', roofMat: 'plaster', over: 0.3, furnish: true });
    vol(ctx, { x: 1.5, z: -4.5, w: 21, d: 11.5, y: y1, h: 3.5, glaze: 'f', clad: 'plaster', roofMat: 'plaster', soffit: 'cedar', over: 0.9, inner: '#e4b787' });
    ctx.g.add(box(21, 1.05, 0.05, ctx.M.rail, 1.5, y1, 1.3));
    for (const [x, z] of [[-8, 3], [6, 3], [12, 1]]) ctx.g.add(plant('potted_plant_01', x, z, 1.2, Math.random() * 6, PL));
    ctx.g.add(plant('outdoor_table_chair_set_01', 6, 4.5, 1, 0.3, PL));
    bollards(ctx, [[-10, 9], [-4, 9], [2, 9], [8, 9]]);
    trees(ctx, [[-17, 3, 1.1], [17, 4, 1.2], [-15, -12, 1.4], [15, -13, 1.3], [-3, -17, 1.5], [-20, 10, 1, 'palm'], [20, 12, 0.9, 'palm']]);
    garden(ctx, -16, 16, -14, 7, 18);
    return finish(ctx, { center: [0, 4, -1], radius: 20, dir: [0.9, 0.24, 1], parking: [[20.5, -3, P], [20.5, 0.4, P]], noGrass: [[-17, -14, 17, 8]] });
  },

  // Cream wings around a courtyard pool, with cypresses and a pergola.
  'yakkasaray-courtyard-villa'(ctx) {
    const { M } = ctx;
    const PL = 0.3;
    lawn(ctx);
    platform(ctx, 0, -3, 30, 24, PL);
    const y1 = vol(ctx, { x: 0, z: -11, w: 22, d: 7, y: PL, h: 3.6, glaze: 'f', clad: 'cream', roofMat: 'roof', over: 0.6, furnish: true });
    vol(ctx, { x: 0, z: -11, w: 14, d: 7, y: y1, h: 3.2, glaze: 'f', clad: 'cream', roofMat: 'roof', over: 0.6 });
    vol(ctx, { x: -9, z: -1, w: 6, d: 13, y: PL, h: 3.4, glaze: 'r', clad: 'cream', roofMat: 'roof', over: 0.5 });
    vol(ctx, { x: 9, z: -1, w: 6, d: 13, y: PL, h: 3.4, glaze: 'l', clad: 'cream', roofMat: 'roof', over: 0.5 });
    pool(ctx, 0, -1, 7, 8, PL, 0.3);
    for (let k = 0; k < 6; k++) ctx.g.add(box(0.18, 0.18, 6, M.walnut, -2.5 + k, PL + 3, 6.5));
    for (const x of [-2.6, 2.6]) ctx.g.add(box(0.2, 3, 0.2, M.walnut, x, PL, 9.3));
    for (const x of [-4.6, 4.6]) for (const z of [-5, -1, 3]) trees(ctx, [[x, z, 0.8, 'cypress']], PL);
    hedge(ctx, -14, 10, -4, 10);
    hedge(ctx, 4, 10, 14, 10);
    trees(ctx, [[-17, -10, 1.3], [17, -12, 1.2], [-17, 6, 1.1], [17, 7, 1]]);
    garden(ctx, -15, 15, -16, 9, 10);
    return finish(ctx, { center: [0, 3, -2], radius: 19, dir: [0.35, 0.55, 1], parking: [[19.5, -1, P], [19.5, 2.4, P]], noGrass: [[-16, -16, 16, 10]] });
  },

  // Dark stone and charcoal volumes on a hillside among the pines, mountains behind.
  'chimgan-alpine-villa'(ctx) {
    const { M } = ctx;
    lawn(ctx);
    ctx.g.add(box(90, 3, 34, M.stoneDark, 0, 0, -30)); // the slope behind
    platform(ctx, 0, -3, 28, 18, 0.4, M.walnut);
    const y1 = vol(ctx, { x: -2, z: -5, w: 16, d: 10, y: 0.4, h: 3.4, glaze: 'f', clad: 'stoneDark', roofMat: 'charcoal', over: 0.6, furnish: true });
    vol(ctx, { x: 2.5, z: -6.5, w: 15, d: 9, y: y1, h: 3.3, glaze: 'fr', clad: 'charcoal', roofMat: 'charcoal', soffit: 'walnut', over: 1.4 });
    ctx.g.add(box(2, 10.5, 2.2, M.stoneDark, -9.5, 0, -8));
    ctx.g.add(box(16, 1.05, 0.05, M.rail, 2.5, y1, -1.4));
    lounger(ctx, 6, 0.4, 3.5);
    ctx.g.add(plant('outdoor_table_chair_set_01', -4, 3.6, 1, 0.2, 0.4));
    bollards(ctx, [[-6, 8], [0, 8], [6, 8]]);
    const pines = [];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, r = 16 + Math.random() * 18;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8 - 6;
      if (z > 4 && Math.abs(x) < 10) continue;
      pines.push([x, z, 1 + Math.random() * 0.8, 'cypress']);
    }
    trees(ctx, pines);
    mountains(ctx);
    return finish(ctx, { center: [0, 4, -3], radius: 19, dir: [0.7, 0.25, 1], parking: [[18.5, 1, P], [18.5, 4.4, P]], noGrass: [[-15, -13, 15, 7]] });
  },
};

export function hasSignature(id) {
  return id in RECIPES;
}
export function buildSignature(id) {
  return RECIPES[id](context());
}
