// Decoration shared by every 3D tour: lawn grass and flowers, luxury SUVs on a parking pad,
// and slow clouds. Placement comes from the model's focus, or hints the model leaves in userData:
//   parking: [[x, z, rotY], ...]   noGrass: [[x0, z0, x1, z1], ...]   grassRing: [r0, r1]   lawn: true
import * as THREE from 'three';
import { pbrMat } from './assets.js';
import { ground, fixture, mergeStatic } from './geo.js';
import { garage, fountain, gardenLamp } from './furniture.js';
import { neighbourhood } from './neighbourhood.js';

// ---------- grass ----------
function grassClump() {
  const pos = [], col = [];
  const base = new THREE.Color('#24361a'), tip = new THREE.Color('#6f8f3c');
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * Math.PI * 2, w = 0.035 + Math.random() * 0.03, h = 0.22 + Math.random() * 0.3;
    const ox = (Math.random() - 0.5) * 0.25, oz = (Math.random() - 0.5) * 0.25;
    const lean = (Math.random() - 0.5) * 0.18;
    const dx = Math.cos(a) * w, dz = Math.sin(a) * w;
    pos.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox + lean * Math.sin(a + 1.2), h, oz + lean * Math.cos(a + 1.2));
    col.push(...base.toArray(), ...base.toArray(), ...tip.clone().offsetHSL((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.08).toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // normals point up so the blades light like the lawn under them instead of flashing white
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  return g;
}
const FLOWERS = ['#f4f1ea', '#f3d36b', '#b9a0d8', '#e9a3a8', '#ffffff'];

function scatter(group, sample, n, makeMesh) {
  const mesh = makeMesh(n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let k = 0;
  for (let tries = 0; k < n && tries < n * 6; tries++) {
    const pt = sample();
    if (!pt) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
    const sc = 0.55 + Math.random() * 0.6;
    mesh.setMatrixAt(k++, m4.compose(p.set(pt[0], 0.01, pt[1]), q, s.set(sc, sc * (0.8 + Math.random() * 0.5), sc)));
    if (mesh.instanceColor || mesh.userData.colors) mesh.setColorAt(k - 1, new THREE.Color(FLOWERS[(Math.random() * FLOWERS.length) | 0]));
  }
  mesh.count = k;
  mesh.userData.noShadow = true;
  mesh.castShadow = false;
  group.add(mesh);
}

// ---------- cars (generic, no brand marks): four body styles built from side profiles ----------
// profiles are [z, y] points with the front of the car at +z
const TYPES = {
  suv: { L: 5.15, W: 2.0, wr: 0.43, wb: 3.0, grille: true, body: [[-2.57, 0.42], [-2.57, 1.12], [1.6, 1.14], [2.48, 1.02], [2.57, 0.78], [2.57, 0.42]], cab: [[-2.5, 1.12], [-2.4, 1.8], [0.85, 1.82], [1.68, 1.12]] },
  offroad: { L: 4.85, W: 1.98, wr: 0.45, wb: 2.85, grille: true, spare: true, body: [[-2.42, 0.5], [-2.42, 1.22], [2.32, 1.22], [2.42, 1.1], [2.42, 0.5]], cab: [[-2.36, 1.22], [-2.36, 2.02], [1.0, 2.02], [1.2, 1.24]] },
  sedan: { L: 5.25, W: 1.92, wr: 0.36, wb: 3.15, body: [[-2.62, 0.32], [-2.62, 0.8], [-2.0, 0.88], [1.45, 0.86], [2.45, 0.74], [2.62, 0.52], [2.62, 0.32]], cab: [[-1.98, 0.88], [-1.15, 1.42], [0.45, 1.44], [1.48, 0.86]] },
  coupe: { L: 4.62, W: 1.96, wr: 0.35, wb: 2.62, body: [[-2.31, 0.28], [-2.31, 0.74], [-1.6, 0.82], [1.15, 0.76], [2.2, 0.58], [2.31, 0.42], [2.31, 0.28]], cab: [[-1.58, 0.82], [-0.55, 1.22], [0.3, 1.22], [1.2, 0.76]] },
};
function profileGeo(pts, width) {
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2, 0, 0);
  return g;
}
const geoCache = new Map();
function car(type, { paint = '#16181b', roof = null }) {
  const T = TYPES[type] || TYPES.suv;
  const g = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: paint, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 });
  const top = roof ? new THREE.MeshPhysicalMaterial({ color: roof, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }) : body;
  const glass = new THREE.MeshPhysicalMaterial({ color: '#141a1e', metalness: 0.4, roughness: 0.05, envMapIntensity: 1.5 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8e8', metalness: 1, roughness: 0.12 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.85 });
  const head = new THREE.MeshStandardMaterial({ color: '#f2f2ee', emissive: '#fff6e6', emissiveIntensity: 0, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: '#5a0d10', emissive: '#ff2a1a', emissiveIntensity: 0, roughness: 0.3 });
  if (!geoCache.has(type)) geoCache.set(type, { body: profileGeo(T.body, T.W - 0.1), cab: profileGeo(T.cab, T.W - 0.3) });
  const G = geoCache.get(type);
  const add = (geo, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  add(G.body, body);
  add(G.cab, glass);
  // roof panel over the glasshouse, and a thin pillar band so it reads as a roof, not a bubble
  const c = T.cab, rz0 = c[1][0], rz1 = c[2][0], ry = Math.max(c[1][1], c[2][1]);
  add(new THREE.BoxGeometry(T.W - 0.32, 0.07, rz1 - rz0 + 0.05), top, 0, ry + 0.02, (rz0 + rz1) / 2);
  const box = (w, h, d, m, x, y, z) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z);
  const fy = T.body[T.body.length - 2][1], ry0 = T.body[1][1];
  for (const x of [-1, 1]) {
    box(0.42, 0.11, 0.06, head, x * (T.W / 2 - 0.36), fy - 0.06, T.L / 2 + 0.03);
    box(0.36, 0.13, 0.06, tail, x * (T.W / 2 - 0.34), ry0 - 0.12, -T.L / 2 - 0.03);
  }
  if (T.grille) box(0.8, 0.36, 0.05, chrome, 0, fy - 0.32, T.L / 2 + 0.04);
  box(T.W - 0.3, 0.04, 0.05, chrome, 0, T.body[0][1] + 0.22, -T.L / 2 - 0.04);
  if (T.spare) {
    const sp = add(new THREE.CylinderGeometry(0.4, 0.4, 0.26, 24), tyre, 0, 1.05, -T.L / 2 - 0.16);
    sp.rotation.x = Math.PI / 2;
  }
  const wg = new THREE.CylinderGeometry(T.wr, T.wr, 0.28, 28);
  wg.rotateZ(Math.PI / 2);
  const rg = new THREE.CylinderGeometry(T.wr * 0.64, T.wr * 0.64, 0.3, 20);
  rg.rotateZ(Math.PI / 2);
  for (const x of [-1, 1]) for (const z of [T.wb / 2, -T.wb / 2]) {
    add(wg, tyre, x * (T.W / 2 - 0.08), T.wr, z);
    add(rg, chrome, x * (T.W / 2 - 0.06), T.wr, z);
  }
  g.userData.lamps = [head, tail];
  return g;
}
const PAINTS = [{ paint: '#16181b' }, { paint: '#e6e3dc', roof: '#1b1d20' }, { paint: '#1d3b2f' }, { paint: '#5b5f63' }, { paint: '#c9c6bf' }, { paint: '#5e1f24' }, { paint: '#b8a07a' }, { paint: '#2b2d30', roof: '#b8a07a' }];
const TYPE_LIST = Object.keys(TYPES);
const hashStr = (s = '') => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;

// ---------- clouds ----------
let cloudTex;
function cloudTexture() {
  if (cloudTex) return cloudTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d');
  for (let i = 0; i < 46; i++) {
    const x = 70 + Math.random() * 372, y = 70 + Math.random() * 70 - Math.abs(x - 256) * 0.12, r = 26 + Math.random() * 48;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  cloudTex = new THREE.CanvasTexture(c);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}
function clouds(group) {
  const sky = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, emissive: '#8f97a3', emissiveIntensity: 0.25 });
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + Math.random() * 0.4, d = 650 + Math.random() * 500;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    const w = 280 + Math.random() * 300;
    m.scale.set(w, w * 0.36, 1);
    m.position.set(Math.cos(a) * d, 150 + Math.random() * 160, Math.sin(a) * d);
    m.lookAt(0, m.position.y * 0.6, 0);
    m.userData.noShadow = true;
    m.castShadow = m.receiveShadow = false;
    sky.add(m);
  }
  group.add(sky);
  return sky;
}

// ---------- entry ----------
const inRect = (x, z, [x0, z0, x1, z1], pad = 0) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad;

export function decorate(model, kind, id = '', { street = false } = {}) {
  const u = model.userData;
  if (u.noDecor) return model;
  const c = u.focus.center, r = u.focus.radius;
  const deco = new THREE.Group();
  const fx = (u.fixtures ??= []);
  const updates = [];
  const h = hashStr(id);
  const estate = kind !== 'tower'; // garages, fountains and garden lamps belong to villas and mansions

  // a proper lawn under homes that sat on bare ground
  if (kind === 'mansion') {
    const l = ground(2400, 2400, pbrMat('leafy_grass', { meters: 5, color: '#98b475' }), 0, 0.005, 0);
    l.userData.noShadow = true;
    deco.add(l);
    u.ground = false;
  }

  // cars: each home gets its own pair of body styles and paints
  const parking = u.parking || [[c.x + r * 0.62, c.z + r * 0.72, -Math.PI / 2], [c.x + r * 0.62, c.z + r * 0.72 + 3.4, -Math.PI / 2]];
  const lamps = [];
  const t0 = h % TYPE_LIST.length, step = 1 + ((h >>> 3) % (TYPE_LIST.length - 1));
  parking.forEach(([x, z, rot], i) => {
    const type = TYPE_LIST[(t0 + i * step) % TYPE_LIST.length];
    const cr = car(type, PAINTS[((h >>> 5) + i * 3) % PAINTS.length]);
    cr.position.set(x, 0.02, z);
    cr.rotation.y = rot;
    deco.add(cr);
    lamps.push(...cr.userData.lamps);
  });
  const xs = parking.map((p) => p[0]), zs = parking.map((p) => p[1]);
  const pad = [Math.min(...xs) - 4, Math.min(...zs) - 4, Math.max(...xs) + 4, Math.max(...zs) + 4];
  if (!u.noPad) {
    const pv = ground(pad[2] - pad[0], pad[3] - pad[1], pbrMat('smooth_concrete_floor', { meters: 4, color: '#d7cdbd', diffuse: false, roughness: 0.9 }), (pad[0] + pad[2]) / 2, 0.015, (pad[1] + pad[3]) / 2);
    deco.add(pv);
  }
  fx.push(fixture({ mats: lamps.map((m) => [m, 2.5]) }));
  const blocked = [...(u.noGrass || []), pad];

  // garage behind the cars, doors facing them
  if (estate && u.garage !== false && parking.length) {
    let gx, gz, gr;
    if (u.garage) [gx, gz, gr] = u.garage;
    else {
      const rot = parking[0][2], fxd = Math.sin(rot), fzd = Math.cos(rot);
      const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cz = zs.reduce((a, b) => a + b, 0) / zs.length;
      const back = 2.65 + 1.1 + 3.3;
      gx = cx - fxd * back;
      gz = cz - fzd * back;
      gr = rot;
    }
    const G = garage(gx, gz, gr, Math.max(2, parking.length), fx, u.garageWall);
    deco.add(G.group);
    const e = Math.max(G.width, G.depth) / 2 + 0.6;
    blocked.push([gx - e, gz - e, gx + e, gz + e]);
  }

  // a fountain on open lawn in front of the house
  const free = (x, z, rad) => {
    if (u.noGrassZ != null && z + rad > u.noGrassZ) return false;
    if (Math.hypot(x - c.x, z - c.z) > r * 1.25) return false;
    for (const b of blocked) if (inRect(x, z, b, rad)) return false;
    return true;
  };
  if (estate && kind === 'villa' && u.fountain !== false) {
    const front = blocked.filter((b) => b !== pad).reduce((m, b) => Math.max(m, b[3] < c.z + r ? b[3] : -Infinity), c.z);
    const spots = u.fountain || [[-9, front + 5], [9, front + 5], [0, front + 6], [-12, front + 8], [12, front + 8]];
    const spot = spots.find(([x, z]) => free(x, z, 5.2));
    if (spot) {
      const F = fountain(spot[0], spot[1], 'modern', fx);
      deco.add(F.group);
      updates.push(F.update);
      blocked.push([spot[0] - 5.2, spot[1] - 1.8, spot[0] + 5.2, spot[1] + 1.8]);
    }
  }

  // the two-headed garden lamp along drives and paths (villas and mansions, not towers)
  if (estate) {
    let spots = u.lamps;
    if (!spots) {
      spots = [];
      spots.push([pad[0] - 0.8, pad[1] - 0.8], [pad[2] + 0.8, pad[1] - 0.8], [pad[0] - 0.8, pad[3] + 0.8], [pad[2] + 0.8, pad[3] + 0.8]);
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i % 2 ? 1 : -1) * (0.25 + Math.floor(i / 2) * 0.28);
        spots.push([c.x + Math.cos(a) * r * 0.78, c.z + Math.sin(a) * r * 0.78]);
      }
      spots = spots.filter(([x, z]) => free(x, z, 0.7)).slice(0, 8);
    }
    spots.forEach(([x, z], i) => deco.add(gardenLamp(x, z, fx, { light: i < 5, rot: Math.atan2(c.x - x, c.z - z) })));
    for (const [x, z] of spots) blocked.push([x - 0.6, z - 0.6, x + 0.6, z + 0.6]);
  }

  // a street with neighbours in front of villas and mansions (outside view only)
  if (estate && street) blocked.push(...neighbourhood(deco, u, kind, h, u.noPad ? null : pad));

  // solid things a walker cannot pass: garage, fountain, lamps, cars
  u.solid = blocked.slice((u.noGrass || []).length + 1).concat(parking.map(([x, z, rot]) => {
    const a = Math.abs(Math.sin(rot)) > 0.5, hx = a ? 2.5 : 1.1, hz = a ? 1.1 : 2.5;
    return [x - hx, z - hz, x + hx, z + hz];
  }));

  // grass and flowers
  const no = blocked;
  const [r0, r1] = u.grassRing || [r * 0.92, r * 1.75];
  const sample = () => {
    const a = Math.random() * Math.PI * 2, d = r0 + (r1 - r0) * Math.pow(Math.random(), 1.6);
    const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (u.noGrassZ != null && z > u.noGrassZ) return null;
    for (const [x0, z0, x1, z1] of no) if (x > x0 && x < x1 && z > z0 && z < z1) return null;
    return [x, z];
  };
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.5 });
  scatter(deco, sample, kind === 'tower' ? 2600 : 9000, (n) => new THREE.InstancedMesh(grassClump(), grassMat, n));
  const petal = new THREE.IcosahedronGeometry(0.06, 0);
  petal.translate(0, 0.3, 0);
  scatter(deco, sample, kind === 'tower' ? 160 : 420, (n) => {
    const m = new THREE.InstancedMesh(petal, new THREE.MeshStandardMaterial({ roughness: 0.7 }), n);
    m.userData.colors = true;
    return m;
  });

  const sky = clouds(deco);
  deco.traverse((o) => o.isLight && (o.intensity = 0));
  // the garden, street and neighbours never move: merge them per material (the clouds keep turning, so they stay apart)
  const keep = new Set();
  sky.traverse((o) => keep.add(o));
  mergeStatic(deco, keep);
  model.add(deco);
  const prev = u.update;
  u.update = (dt, t) => {
    prev?.(dt, t);
    sky.rotation.y = t * 0.004;
    for (const f of updates) f(t);
  };
  return model;
}
