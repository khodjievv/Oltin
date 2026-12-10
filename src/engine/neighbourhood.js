// The setting around a home in the 3D view.
//  - villas and mansions: a street with sidewalks, lamps and trees, a driveway to it,
//    and neighbouring villas on both sides of the street, so the home sits in a real neighbourhood
//  - penthouse towers: a city grid of streets, sidewalks, parks and neighbouring towers
import * as THREE from 'three';
import { pbrMat } from './assets.js';
import { buildVilla, towerGlass, rng } from '../models.js';

const PALETTES = ['white', 'wood', 'stone', 'dark', 'cream'];

let shared;
function mats() {
  return (shared ??= {
    asphalt: pbrMat('asphalt_02', { meters: 5, color: '#8f8d8a' }),
    walk: pbrMat('smooth_concrete_floor', { meters: 3, color: '#d6cec2', diffuse: false, roughness: 0.92 }),
    curb: new THREE.MeshStandardMaterial({ color: '#b9b3aa', roughness: 0.9 }),
    line: new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.8 }),
    grass: pbrMat('leafy_grass', { meters: 5, color: '#98b475' }),
    pole: new THREE.MeshStandardMaterial({ color: '#2b2d2f', roughness: 0.5, metalness: 0.6 }),
    head: new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd59a', emissiveIntensity: 0, roughness: 0.4 }),
    trunk: new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#4f6b35', roughness: 0.95, flatShading: true }),
    leaf2: new THREE.MeshStandardMaterial({ color: '#61803f', roughness: 0.95, flatShading: true }),
    podium: new THREE.MeshStandardMaterial({ color: '#c9c2b6', roughness: 0.85 }),
  });
}
const boxM = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  return m;
};
const flat = (w, d, mat, x, y, z) => {
  const m = boxM(w, 0.04, d, mat, x, y, z);
  m.castShadow = false;
  m.userData.noShadow = true;
  return m;
};
/** collects many small copies (trees, road dashes) and adds them as a few instanced meshes */
class Batch {
  constructor() {
    this.trees = [];
    this.dashes = [];
  }
  tree(x, z, s, r) {
    this.trees.push([x, z, s, r() < 0.5 ? 0 : 1]);
  }
  dash(x, z, w, d) {
    this.dashes.push([x, z, w, d]);
  }
  flush(parent, M) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    if (this.trees.length) {
      const trunkG = new THREE.CylinderGeometry(0.14, 0.2, 2.6, 6).translate(0, 1.3, 0);
      const crownG = new THREE.IcosahedronGeometry(1.7, 1).scale(1, 1.15, 1).translate(0, 3.6, 0);
      const trunks = new THREE.InstancedMesh(trunkG, M.trunk, this.trees.length);
      const crowns = [M.leaf, M.leaf2].map((mat, k) => new THREE.InstancedMesh(crownG, mat, this.trees.filter((t) => t[3] === k).length));
      const ci = [0, 0];
      this.trees.forEach(([x, z, s, k], i) => {
        m4.compose(v.set(x, 0, z), q.setFromAxisAngle(sc.set(0, 1, 0), (x * 7 + z * 3) % 6.28), sc.set(s, s, s));
        trunks.setMatrixAt(i, m4);
        crowns[k].setMatrixAt(ci[k]++, m4);
      });
      for (const im of [trunks, ...crowns]) {
        im.castShadow = true;
        parent.add(im);
      }
    }
    if (this.dashes.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.04, 1), M.line, this.dashes.length);
      this.dashes.forEach(([x, z, w, d], i) => im.setMatrixAt(i, m4.compose(v.set(x, 0.05, z), q.identity(), sc.set(w, 1, d))));
      im.userData.noShadow = true;
      parent.add(im);
    }
  }
}
function streetLamp(M, x, z, rot) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6, 8), M.pole);
  pole.position.y = 3;
  const arm = boxM(0.08, 0.08, 1.4, M.pole, 0, 5.9, 0.6);
  const head = boxM(0.34, 0.12, 0.6, M.head, 0, 5.78, 1.2);
  g.add(pole, arm, head);
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  return g;
}

/**
 * A street in front of (or beside) an estate, with neighbours. Built in a local frame where the
 * street runs along x at z = 0, the home's side is z < 0 and the far side is z > 0.
 * Returns axis-aligned world rectangles that grass and decorations must keep out of.
 */
export function neighbourhood(deco, u, kind, h, pad) {
  const M = mats();
  const c = u.focus.center, r = u.focus.radius;
  const r0 = rng(1 + (h % 997));
  const blocked = [];
  const night = (u.night ??= []);
  night.push([M.head, 2.2, 0]);

  // how far the home reaches toward its front: its own no-grass areas and the parking pad
  const rects = [...(u.noGrass || []), pad].filter(Boolean);
  const lake = u.noGrassZ != null;
  const frame = new THREE.Group();
  let toWorld;
  if (!lake) {
    const front = Math.max(c.z + r * 1.15, ...rects.map((b) => b[3]));
    const zs = front + 8;
    frame.position.set(c.x, 0, zs);
    toWorld = (x, z) => [c.x + x, zs + z];
  } else {
    // a lakeside home: the street runs beside it, away from the water
    const east = Math.max(c.x + r * 1.15, ...rects.map((b) => b[2]));
    const xs = east + 8;
    frame.position.set(xs, 0, c.z);
    frame.rotation.y = Math.PI / 2; // local +z → world +x, local +x → world −z
    toWorld = (x, z) => [xs + z, c.z - x];
  }
  const worldRect = (x0, z0, x1, z1) => {
    const a = toWorld(x0, z0), b = toWorld(x1, z1);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  const wet = (rect) => lake && rect[3] > u.noGrassZ - 2;

  // street: 9 m of asphalt, 3 m sidewalks with curbs, dashed centre line
  const L = 640, x0 = lake ? -(u.noGrassZ - 4 - c.z) : -L / 2, x1 = lake ? L / 2 : L / 2;
  const len = x1 - x0, mid = (x0 + x1) / 2;
  frame.add(flat(len, 9, M.asphalt, mid, 0.02, 0));
  for (const s of [-1, 1]) {
    frame.add(boxM(len, 0.16, 3, M.walk, mid, 0, s * 6));
    frame.add(boxM(len, 0.18, 0.25, M.curb, mid, 0, s * 4.6));
  }
  const batch = new Batch();
  for (let x = x0 + 3; x < x1 - 3; x += 9) batch.dash(x + 1.7, 0, 3.4, 0.16);
  blocked.push(worldRect(x0, -7.6, x1, 7.6));

  // driveway from the parking (or the mansion's gate) out to the street
  const [dx, dz] = (() => {
    if (u.noPad) return [0, Math.max(...rects.map((b) => b[3]))];
    return [(pad[0] + pad[2]) / 2, lake ? pad[2] : pad[3]];
  })();
  if (!lake) {
    const from = dz - (frame.position.z), lx = dx - c.x;
    if (from < -7.5) {
      frame.add(flat(5, -7.5 - from, M.asphalt, lx, 0.025, (from - 7.5) / 2));
      blocked.push(worldRect(lx - 2.5, from, lx + 2.5, -7.5));
    }
  } else {
    // pad's east edge to the street, at the pad's middle z
    const lz = dz - frame.position.x, lx = c.z - (pad[1] + pad[3]) / 2;
    if (lz < -7.5) {
      frame.add(flat(5, -7.5 - lz, M.asphalt, lx, 0.025, (lz - 7.5) / 2));
      blocked.push(worldRect(lx - 2.5, lz, lx + 2.5, -7.5));
    }
  }

  // lamps on both sidewalks (staggered) and trees between them
  for (let x = x0 + 8, i = 0; x < x1 - 4; x += 22, i++) {
    const s = i % 2 ? 1 : -1;
    frame.add(streetLamp(M, x, s * 5.4, s > 0 ? Math.PI : 0));
    batch.tree(x + 11, -s * 6.4, 0.9 + r0() * 0.3, r0);
  }

  // neighbours: walled villas, each with its own look, on both sides of the street
  const lot = 23; // half a villa plot
  const homeGap = r + lot + 6;
  const spots = [
    [-homeGap, -1], [homeGap, -1], [-homeGap - 52, -1], [homeGap + 52, -1],
    [-28, 1], [28, 1], [-80, 1], [80, 1],
  ];
  spots.forEach(([lx, side], i) => {
    const lz = side * (7.6 + 20.4);
    const rect = worldRect(lx - lot, lz - 20, lx + lot, lz + 20);
    if (wet(rect)) return;
    const seed = (h >>> (i % 16)) % 89 + i * 7 + 3;
    const v = buildVilla({ seed, palette: PALETTES[(seed + i) % PALETTES.length], floors: 2 + (seed % 2), width: 14 + (seed % 5), depth: 9 + (seed % 3) });
    v.position.set(lx, 0, lz);
    v.rotation.y = side > 0 ? Math.PI : 0; // every house faces the street
    frame.add(v);
    if (v.userData.night) night.push(...v.userData.night);
    blocked.push(rect);
  });

  batch.flush(frame, M);
  deco.add(frame);
  return blocked;
}

/** A city around a penthouse tower: street grid, sidewalks, parks and towers of every height. */
export function cityGrid(g, { W, N, fh, seed, night }) {
  const M = mats();
  const r = rng(seed * 13 + 7);
  const P = 110, ST = 16, B = P - ST; // block pitch, street width, block size
  const n = 3;
  const batch = new Batch();
  const half = (n + 0.5) * P;

  // asphalt everywhere, then blocks on top
  g.add(flat(half * 2, half * 2, M.asphalt, 0, -0.06, 0));
  // beyond the grid: more low city, kept simple, fading into the haze
  const far = new THREE.Mesh(new THREE.RingGeometry(half * 0.98, 2600, 64, 1), new THREE.MeshStandardMaterial({ color: '#a8a39b', roughness: 1 }));
  far.rotation.x = -Math.PI / 2;
  far.position.y = -0.08;
  far.userData.noShadow = true;
  g.add(far);
  const lines = [];
  for (let i = -n; i <= n + 1; i++) {
    const s = (i - 0.5) * P; // street centre lines
    lines.push(s);
  }
  for (const s of lines)
    for (let k = -half; k < half; k += 10) {
      batch.dash(s, k + 2, 0.18, 4);
      batch.dash(k + 2, s, 4, 0.18);
    }

  const glass = ['#56616b', '#6b7680', '#4a5560', '#7d8a93'].map((col) => {
    const m = towerGlass(1 / 16, 1 / (32 * fh), col);
    night.push([m, 0.35 + r() * 0.3, 0]);
    return m;
  });
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const cx = i * P, cz = j * P;
      if (i === 0 && j === 0) {
        // the home's own block: plaza ring of sidewalk around its paving
        g.add(boxM(B, 0.14, B, M.walk, cx, -0.06, cz));
        continue;
      }
      g.add(boxM(B, 0.16, B, M.walk, cx, -0.06, cz)); // sidewalk slab with curb
      const park = (Math.abs(i) + Math.abs(j) === 1 && r() < 0.6) || r() < 0.18;
      if (park) {
        g.add(boxM(B - 8, 0.2, B - 8, M.grass, cx, -0.04, cz));
        for (let k = 0; k < 22; k++) batch.tree(cx + (r() - 0.5) * (B - 14), cz + (r() - 0.5) * (B - 14), 1 + r() * 0.6, r);
        continue;
      }
      // trees along the block's edge
      for (let k = -B / 2 + 6; k < B / 2 - 4; k += 14) {
        batch.tree(cx + k, cz - B / 2 + 2, 0.8, r);
        batch.tree(cx + k, cz + B / 2 - 2, 0.8, r);
      }
      // 1–4 buildings on the block, taller toward the centre of town
      const near = 1 - Math.min(1, Math.hypot(i, j) / (n + 1));
      const count = 1 + Math.floor(r() * 4);
      const cell = (B - 16) / 2;
      const slots = [[-1, -1], [1, -1], [-1, 1], [1, 1]].sort(() => r() - 0.5).slice(0, count);
      for (const [sx, sz] of slots) {
        const w = count === 1 ? 24 + r() * 16 : 14 + r() * 10;
        const d = count === 1 ? 24 + r() * 16 : 14 + r() * 10;
        const x = count === 1 ? cx : cx + (sx * cell) / 2, z = count === 1 ? cz : cz + (sz * cell) / 2;
        const hgt = 12 + r() * (30 + near * N * fh * 0.85);
        const mat = glass[Math.floor(r() * glass.length)];
        g.add(boxM(w + 4, 5, d + 4, M.podium, x, 0, z));
        if (r() < 0.25 && hgt > 40) {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, hgt, 28), towerGlass(w / 8, hgt / fh / 32, '#5d6872'));
          c.position.set(x, 5 + hgt / 2, z);
          c.castShadow = true;
          night.push([c.material, 0.4, 0]);
          g.add(c);
        } else g.add(boxM(w, hgt, d, mat, x, 5, z));
        g.add(boxM(w * 0.5, 2.5, d * 0.5, M.podium, x, 5 + hgt, z));
      }
    }
  batch.flush(g, M);
}
