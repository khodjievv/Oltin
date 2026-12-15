// Interiors built from a home's floor plan: every room at its real size (m²), with walls,
// doorways, windows, a front door, ceilings with cove light and downlights, stairs, furniture
// and chandeliers. Used for the walk-through "Inside" view (first person, garden and garage
// around it) and to fill the penthouse glass with real rooms.
import * as THREE from 'three';
import { roomsFor, layout } from '../extras.js';
import { t } from '../i18n.js';
import { boxGeo, fixture, plant, mergeStatic } from './geo.js';
import { pbrMat } from './assets.js';
import { FM, furnishRoom, rugMat, curtains } from './furniture.js';

const WET = new Set(['kitchen', 'bath', 'wc', 'spa']);
const STONE = new Set(['hall', 'terrace']);
const TRAY = new Set(['living', 'master', 'kitchen', 'hall', 'study', 'cinema']);

function bx(g, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

let _IM;
function IM() {
  if (_IM) return _IM;
  _IM = {
    ceiling: new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.95 }),
    crown: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }),
    cove: new THREE.MeshStandardMaterial({ color: '#fff3dc', roughness: 0.5, emissive: '#ffcf8f', emissiveIntensity: 0 }),
    down: new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.3, emissive: '#fff0d6', emissiveIntensity: 0 }),
    door: new THREE.MeshStandardMaterial({ color: '#4a3324', roughness: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.04, transparent: true, opacity: 0.2, envMapIntensity: 1.4, depthWrite: false }),
    stair: new THREE.MeshStandardMaterial({ color: '#efe9df', roughness: 0.4 }),
    panel: new THREE.MeshStandardMaterial({ color: '#d9ccb4', roughness: 0.75 }),
    skirting: new THREE.MeshStandardMaterial({ color: '#f7f3ec', roughness: 0.5 }),
  };
  return _IM;
}

/** A label sprite: room name over its area. */
export function label(name, sub, scale = 1) {
  const c = document.createElement('canvas');
  const dpr = 2;
  c.width = 360 * dpr;
  c.height = 120 * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = 'rgba(248,245,239,0.94)';
  g.beginPath();
  g.roundRect(6, 10, 348, 100, 18);
  g.fill();
  g.fillStyle = '#1d211e';
  g.textAlign = 'center';
  g.font = '500 34px "Inter Tight", system-ui, sans-serif';
  g.fillText(name, 180, 54, 330);
  g.fillStyle = '#2f5a45';
  g.font = '600 30px "Inter Tight", system-ui, sans-serif';
  g.fillText(sub, 180, 92, 330);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(4.5 * scale, 1.5 * scale, 1);
  s.renderOrder = 20;
  s.userData.noShadow = true;
  return s;
}

/**
 * Build the floors of a home. The front (living, kitchen, hall) faces +z.
 *  W, D: footprint in metres (default: from the home's area per level)
 *  h: storey height, maxLevels, labels, fx (fixture list), outer (outer walls), door (front door on level 1)
 * Returns { group, levels: [{ group, y, W, D, m2, labels, ceil, floors, walls, rooms }], door, stair }
 */
export function buildFloors(p, o = {}) {
  const M = FM(), I = IM();
  const all = roomsFor(p);
  const plan = o.maxLevels ? mergeLevels(all, o.maxLevels) : all;
  const h = o.h || 3.0, T = 0.14;
  const per = p.area / all.length;
  const W = o.W || Math.sqrt(per * 1.5), D = o.D || per / W;
  const fx = o.fx || [];
  const full = o.ceilings === true; // ceilings, door and stairs: only for the walk-through
  const group = new THREE.Group();
  const levels = [];
  const coveFx = { mats: [[I.cove, 1.8], [I.down, 2.2]], room: true };
  let door = null, stair = null;
  plan.forEach((rooms, l) => {
    const lg = new THREE.Group();
    lg.userData.levelRoot = true;
    const y = l * (h + 0.3);
    const cells = layout(rooms, W, D);
    const n = {};
    const labels = [], ceil = [], floors = [], walls = [], info = [];
    const downs = [];
    const doorways = [];
    // slab under the level (no shadow, so daylight still reaches the rooms below)
    bx(lg, W + 0.3, 0.3, D + 0.3, M.wall, 0, y - 0.3, 0).castShadow = false;
    // every doorway on this level (each partition has one in the middle of the room edge that draws it), and the front door
    const allDoors = [];
    for (const r of cells) {
      const cx = -W / 2 + r.x + r.w / 2, cz = D / 2 - r.y - r.h / 2;
      if (r.x + r.w < W - 0.05 && r.h > 2.2) allDoors.push({ v: true, at: cx + r.w / 2, c: cz });
      if (r.y + r.h < D - 0.05 && r.w > 2.2) allDoors.push({ v: false, at: cz - r.h / 2, c: cx });
    }
    if (full && l === 0 && o.door !== false) {
      const hc = cells.find((r) => r.k === 'hall') || cells[0];
      allDoors.push({ v: false, at: D / 2, c: Math.max(-W / 2 + 1.2, Math.min(W / 2 - 1.2, -W / 2 + hc.x + hc.w / 2)) });
    }
    let seed = 0;
    for (const c of p.id || 'x') seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    for (const r of cells) {
      const cx = -W / 2 + r.x + r.w / 2, cz = D / 2 - r.y - r.h / 2;
      const x0 = cx - r.w / 2, x1 = cx + r.w / 2, z0 = cz - r.h / 2, z1 = cz + r.h / 2;
      const doorsOn = (v, at, lo, hi) => allDoors.filter((dd) => dd.v === v && Math.abs(dd.at - at) < 0.05 && dd.c > lo && dd.c < hi).map((dd) => dd.c);
      const sides = {
        x0: { outer: r.x < 0.05, doors: doorsOn(true, x0, z0, z1) },
        x1: { outer: r.x + r.w > W - 0.05, doors: doorsOn(true, x1, z0, z1) },
        z0: { outer: r.y + r.h > D - 0.05, doors: doorsOn(false, z0, x0, x1) },
        z1: { outer: r.y < 0.05, doors: doorsOn(false, z1, x0, x1) },
      };
      const fm = WET.has(r.k) ? M.tile : STONE.has(r.k) ? M.stoneFloor : M.oak;
      const f = bx(lg, r.w - 0.02, 0.04, r.h - 0.02, fm, cx, y, cz);
      f.castShadow = false;
      floors.push(f);
      lg.add(furnishRoom(r.k, cx, y + 0.04, cz, r.w - T, r.h - T, h, fx, { chandeliers: o.chandeliers !== false, sides: full ? sides : null, seed: seed + l * 977 }));
      // partitions on the right and back edges, each with a doorway in the middle
      const wall = (x0, z0, x1, z1) => {
        const len = Math.hypot(x1 - x0, z1 - z0), along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
        const dw = len > 2.2 ? 1.1 : 0;
        const pieces = dw ? [[0, (len - dw) / 2], [(len + dw) / 2, len]] : [[0, len]];
        for (const [a, b] of pieces) {
          const m = (a + b) / 2, L = b - a;
          const px = along ? Math.min(x0, x1) + m : x0, pz = along ? z0 : Math.min(z0, z1) + m;
          bx(lg, along ? L : T, h - 0.05, along ? T : L, M.wall, px, y, pz);
          if (full && L > 0.3) {
            // the lower third in the home's panel colour, a rail on top and a skirting board at the floor
            const pn = bx(lg, along ? L : T + 0.02, 0.92, along ? T + 0.02 : L, I.panel, px, y, pz);
            pn.castShadow = false;
            (bx(lg, along ? L : T + 0.05, 0.05, along ? T + 0.05 : L, I.crown, px, y + 0.92, pz).castShadow = false);
            (bx(lg, along ? L : T + 0.04, 0.12, along ? T + 0.04 : L, I.skirting, px, y, pz).castShadow = false);
          }
          walls.push(along ? [px - L / 2, pz, px + L / 2, pz] : [px, pz - L / 2, px, pz + L / 2]);
        }
        if (dw) {
          const m = len / 2;
          doorways.push({ along, at: along ? z0 : x0, c: along ? Math.min(x0, x1) + m : Math.min(z0, z1) + m, w: dw });
          const px = along ? Math.min(x0, x1) + m : x0, pz = along ? z0 : Math.min(z0, z1) + m;
          bx(lg, along ? dw : T, h - 2.3, along ? T : dw, M.wall, px, y + 2.3, pz); // lintel
          bx(lg, along ? dw + 0.16 : T + 0.04, 0.08, along ? T + 0.04 : dw + 0.16, M.walnut, px, y + 2.22, pz); // door head
        }
      };
      if (r.x + r.w < W - 0.05) wall(cx + r.w / 2, cz - r.h / 2, cx + r.w / 2, cz + r.h / 2);
      if (r.y + r.h < D - 0.05) wall(cx - r.w / 2, cz - r.h / 2, cx + r.w / 2, cz - r.h / 2);
      n[r.k] = (n[r.k] || 0) + 1;
      const name = t('room.' + r.k) + (r.k === 'bedroom' ? ` ${n[r.k]}` : '');
      info.push({ k: r.k, name, m2: r.m2, x0: cx - r.w / 2, x1: cx + r.w / 2, z0: cz - r.h / 2, z1: cz + r.h / 2, cx, cz });
      if (o.labels !== false) {
        const sc = Math.max(0.75, Math.min(1.35, Math.sqrt(r.w * r.h) / 6));
        const s = label(name, `${r.m2} m²`, sc);
        s.position.set(cx, y + h + 0.9, cz);
        s.userData.plan = { y: y + h + 0.9, s: sc };
        s.userData.walk = { y: y + 2.05, s: 0.34 };
        lg.add(s);
        labels.push(s);
      }
      if (full) {
        // ceiling: a tray with a warm cove light in the main rooms, crown moulding, downlights
        const top = y + h - 0.05;
        const c = bx(lg, r.w, 0.05, r.h, I.ceiling, cx, top - 0.05, cz);
        c.castShadow = false;
        ceil.push(c);
        const cm = (w, d, x, z) => (bx(lg, w, 0.09, d, I.crown, x, top - 0.14, z).castShadow = false);
        cm(r.w - 0.02, 0.09, cx, cz - r.h / 2 + 0.11);
        cm(r.w - 0.02, 0.09, cx, cz + r.h / 2 - 0.11);
        cm(0.09, r.h - 0.02, cx - r.w / 2 + 0.11, cz);
        cm(0.09, r.h - 0.02, cx + r.w / 2 - 0.11, cz);
        if (TRAY.has(r.k) && r.w > 3.4 && r.h > 3.4) {
          const bw = 0.55, iw = r.w - 2 * bw - 0.3, id = r.h - 2 * bw - 0.3;
          const drop = (w, d, x, z) => (bx(lg, w, 0.16, d, I.ceiling, x, top - 0.26, z).castShadow = false);
          drop(r.w - 0.3, bw, cx, cz - r.h / 2 + 0.15 + bw / 2);
          drop(r.w - 0.3, bw, cx, cz + r.h / 2 - 0.15 - bw / 2);
          drop(bw, id, cx - r.w / 2 + 0.15 + bw / 2, cz);
          drop(bw, id, cx + r.w / 2 - 0.15 - bw / 2, cz);
          const cv = (w, d, x, z) => (bx(lg, w, 0.03, d, I.cove, x, top - 0.12, z).castShadow = false);
          cv(iw, 0.05, cx, cz - id / 2 - 0.02);
          cv(iw, 0.05, cx, cz + id / 2 + 0.02);
          cv(0.05, id, cx - iw / 2 - 0.02, cz);
          cv(0.05, id, cx + iw / 2 + 0.02, cz);
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) downs.push([cx + a * (r.w / 2 - 0.45), top - 0.27, cz + b * (r.h / 2 - 0.45)]);
        } else {
          const nx = Math.max(1, Math.round(r.w / 2.2)), nz = Math.max(1, Math.round(r.h / 2.2));
          for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (nx * nz > 1 || !['bedroom', 'dressing'].includes(r.k)) downs.push([cx - r.w / 2 + (r.w * (i + 0.5)) / nx, top - 0.11, cz - r.h / 2 + (r.h * (k + 0.5)) / nz]);
        }
      }
    }
    if (full) hangArt(lg, info, doorways, W, D, y, T, l + (p.id || '').length);
    if (downs.length) {
      const dg = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14);
      const im = new THREE.InstancedMesh(dg, I.down, downs.length);
      const m4 = new THREE.Matrix4();
      downs.forEach(([x, yy, z], i) => im.setMatrixAt(i, m4.makeTranslation(x, yy, z)));
      im.castShadow = false;
      lg.add(im);
      ceil.push(im);
    }
    // front door, in the outer wall beside the hall
    let doorX = null;
    if (full && l === 0 && o.door !== false) {
      const hall = info.find((r) => r.k === 'hall') || info[0];
      doorX = Math.max(-W / 2 + 1.2, Math.min(W / 2 - 1.2, hall.cx));
    }
    // outer walls: solid piers between tall windows (a low sill under each)
    const outer = (len, cx, cz, along, dX) => {
      const nb = Math.max(2, Math.round(len / 3.2)), step = len / nb, pier = 0.7, gw = step - pier;
      const at = (c, w, hh, yy, mat, thick = T) => bx(lg, along ? w : thick, hh, along ? thick : w, mat, along ? cx + c : cx, yy, along ? cz : cz + c);
      let di = -1;
      if (dX != null) {
        let best = Infinity;
        for (let i = 0; i < nb; i++) {
          const d = Math.abs(-len / 2 + step * i + pier + gw / 2 - dX);
          if (d < best) (best = d), (di = i);
        }
      }
      for (let i = 0; i < nb; i++) {
        const c0 = -len / 2 + step * i;
        at(c0 + pier / 2, pier, h, y, M.wall);
        const gc = c0 + pier + gw / 2;
        if (i === di) {
          // a tall walnut door, swung open, with glass sidelights and a transom
          const dw = Math.min(1.3, gw - 0.3), side = (gw - dw) / 2;
          for (const sg of [-1, 1]) at(gc + sg * (dw / 2 + side / 2), side, 2.5, y, I.glass, 0.04).castShadow = false;
          at(gc, gw, h - 2.55, y + 2.55, I.glass, 0.04).castShadow = false;
          at(gc, gw, 0.06, y + 2.5, M.walnut);
          for (const sg of [-1, 1]) at(gc + sg * (dw / 2 + 0.03), 0.06, 2.5, y, M.walnut);
          const leaf = new THREE.Group();
          bx(leaf, dw - 0.04, 2.45, 0.06, I.door, (dw - 0.04) / 2, 0, 0);
          bx(leaf, 0.04, 0.5, 0.05, M.brass, dw - 0.2, 1.0, 0.06);
          leaf.position.set(cx + gc - dw / 2, y + 0.02, cz - 0.03);
          leaf.rotation.y = 1.35;
          lg.add(leaf);
          door = { x: cx + gc, z: cz, w: dw };
          walls.push([cx - len / 2, cz, cx + gc - dw / 2, cz], [cx + gc + dw / 2, cz, cx + len / 2, cz]);
          continue;
        }
        at(gc, gw, 0.5, y, M.wall);
        at(gc, gw, h - 0.6, y + 0.5, I.glass, 0.04).castShadow = false;
        at(gc, gw, 0.1, y + h - 0.1, M.walnut);
        if (full) {
          // curtains (pardalar) on every window, drawn to the sides, on a brass rod
          const cu = curtains(gw + 0.3, h - 0.08);
          const inX = along ? 0 : cx < 0 ? 1 : -1, inZ = along ? (cz < 0 ? 1 : -1) : 0;
          cu.position.set(along ? cx + gc : cx + inX * (T / 2 + 0.01), y, along ? cz + inZ * (T / 2 + 0.01) : cz + gc);
          cu.rotation.y = along ? (inZ > 0 ? 0 : Math.PI) : inX > 0 ? Math.PI / 2 : -Math.PI / 2;
          cu.traverse((q) => (q.castShadow = false));
          lg.add(cu);
        }
      }
      at(len / 2 - 0.15, 0.3, h, y, M.wall);
      if (di < 0) walls.push(along ? [cx - len / 2, cz, cx + len / 2, cz] : [cx, cz - len / 2, cx, cz + len / 2]);
    };
    if (o.outer !== false) {
      outer(W, 0, -D / 2, true);
      outer(W, 0, D / 2, true, doorX);
      outer(D, -W / 2, 0, false);
      outer(D, W / 2, 0, false);
    }
    // a straight stair in the hall up to the next level
    if (full && l === 0 && plan.length > 1) {
      const hall = info.find((r) => r.k === 'hall') || info[0];
      const alongX = hall.x1 - hall.x0 >= hall.z1 - hall.z0;
      const len = Math.max(2.4, Math.min(4.6, (alongX ? hall.x1 - hall.x0 : hall.z1 - hall.z0) - 0.6));
      const steps = 16, rise = (h + 0.3) / steps, run = len / steps;
      const sg = new THREE.Group();
      for (let i = 0; i < steps; i++) {
        const st = bx(sg, alongX ? run + 0.02 : 1.1, rise * (i + 1), alongX ? 1.1 : run + 0.02, I.stair, 0, 0, 0);
        st.position[alongX ? 'x' : 'z'] = -len / 2 + run * (i + 0.5);
      }
      bx(sg, alongX ? len : 0.04, 0.9, alongX ? 0.04 : len, I.glass, 0, h * 0.5, 0).position[alongX ? 'z' : 'x'] = 0.56;
      // against the hall's back wall
      const sx = alongX ? hall.cx : hall.x0 + 0.65, sz = alongX ? hall.z0 + 0.65 : hall.cz;
      sg.position.set(sx, y + 0.04, sz);
      lg.add(sg);
      stair = { x: sx, z: sz, alongX, len, bottom: alongX ? [sx - len / 2 - 0.6, sz] : [sx, sz - len / 2 - 0.6], top: alongX ? [sx + len / 2 + 0.5, sz] : [sx, sz + len / 2 + 0.5] };
    }
    // a flat roof over the top level (walk-through only)
    if (full && l === plan.length - 1) {
      const roof = bx(lg, W + 0.8, 0.3, D + 0.8, M.wall, 0, y + h, 0);
      roof.castShadow = false;
      ceil.push(roof);
    }
    group.add(lg);
    levels.push({ group: lg, y, W, D, m2: rooms.reduce((a, r) => a + r.m2, 0), labels, ceil, floors, walls, rooms: info });
  });
  if (full) fx.push(fixture(coveFx));
  return { group, levels, W, D, h, fx, door, stair };
}
// ---------- each home gets its own interior style ----------
// warm, lived-in palettes: cream walls, gold trim, rich wood, coloured drapes and patterned rugs
const THEMES = [
  { name: 'classic', wall: '#ecdcbc', floor: ['oak_wood_planks', '#7a4f33'], fabric: '#7a1f2b', sofa: '#efe4cf', wood: '#5a3a26', cabinet: '#f6efe2', curtain: '#7a1f2b', rug: ['#ead9b8', '#7a1f2b', '#b8893e'], trim: '#c9a45c', ratio: 1.5 },
  { name: 'gallery', wall: '#eadcc4', floor: ['oak_wood_planks', '#5e3d28'], fabric: '#2f4f6f', sofa: '#ece2cf', wood: '#3d2a1f', cabinet: '#f8f3ea', curtain: '#a35a2f', rug: ['#e9dcc2', '#2f4f6f', '#c9a45c'], trim: '#c9a45c', ratio: 1.3 },
  { name: 'marble', wall: '#f1e6d2', floor: ['long_white_tiles', '#efe9df'], fabric: '#1f4a3c', sofa: '#f1e8d6', wood: '#4a3222', cabinet: '#f6f1e8', curtain: '#8a5a2b', rug: ['#efe4cc', '#1f4a3c', '#c9a45c'], trim: '#c9a45c', ratio: 1.8 },
  { name: 'sage', wall: '#e6dfc6', floor: ['oak_wood_planks', '#b88a5e'], fabric: '#5d7148', sofa: '#efe6d2', wood: '#7a5636', cabinet: '#f0eee2', curtain: '#8a6a3a', rug: ['#ece2c8', '#5d7148', '#a77b45'], trim: '#b89558', ratio: 1.4 },
  { name: 'terracotta', wall: '#ecd8bc', floor: ['oak_wood_planks', '#8a5a38'], fabric: '#9a3f22', sofa: '#eadbc2', wood: '#4a3024', cabinet: '#f5ecdf', curtain: '#9a3f22', rug: ['#efdcbc', '#9a3f22', '#d1a65a'], trim: '#c9a45c', ratio: 1.65 },
  { name: 'stone', wall: '#e8dac4', floor: ['oak_wood_planks', '#6e4a32'], fabric: '#6b4a35', sofa: '#e4d8c4', wood: '#2f2a26', cabinet: '#efe7da', curtain: '#6b3a2a', rug: ['#e6d8bf', '#6b4a35', '#b88d52'], trim: '#b89558', ratio: 1.25 },
];
function hashId(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
// matched to each home's character, so no two neighbours on the map look alike inside
const STYLE = {
  'durmen-grand-estate': 'terracotta', 'yakkasaray-courtyard-villa': 'classic', 'tashkent-city-crown': 'marble',
  'chimgan-alpine-villa': 'stone', 'mirabad-embassy-sky': 'gallery', 'chorvoq-cascade-house': 'sage',
  'qibray-water-pavilion': 'marble', 'oltin-sky-penthouse': 'gallery', 'yunusabad-glass-villa': 'stone',
  'mirabad-heritage-mansion': 'classic', 'charvak-lakeside-retreat': 'sage', 'crown-twist-residence': 'marble',
  'botanical-garden-villa': 'terracotta', 'ankhor-riverside-sky': 'stone',
};
export function themeFor(p) {
  return THEMES.find((t) => t.name === STYLE[p.id]) || THEMES[hashId(p.id || '') % THEMES.length];
}
const _swap = new Map();
/** repaint a built interior in the home's style: walls, floors, upholstery, wood and cabinetry */
function applyTheme(group, th) {
  const M = FM();
  if (!_swap.has(th.name)) {
    const tint = (m, c) => {
      const n = m.clone();
      n.color = new THREE.Color(c);
      return n;
    };
    _swap.set(
      th.name,
      new Map([
        [M.wall, tint(M.wall, th.wall)],
        [M.oak, th.floor[0] === 'oak_wood_planks' ? tint(M.oak, th.floor[1]) : pbrMat(th.floor[0], { meters: th.floor[0] === 'long_white_tiles' ? 1.2 : 3, color: th.floor[1], roughness: 0.3, diffuse: th.floor[0] !== 'smooth_concrete_floor' })],
        [M.velvet, tint(M.velvet, th.fabric)],
        [M.linen, tint(M.linen, th.sofa)],
        [M.walnut, tint(M.walnut, th.wood)],
        [M.cabinet, tint(M.cabinet, th.cabinet)],
        [M.rugA, rugMat(th.rug[0], th.rug[1], th.rug[2])],
        [M.rugB, rugMat(th.rug[1], th.rug[0], th.rug[2])],
        [M.curtain, tint(M.curtain, th.curtain)],
        [IM().crown, Object.assign(tint(IM().crown, th.trim), { metalness: 0.75, roughness: 0.32 })],
        [IM().panel, tint(IM().panel, '#' + new THREE.Color(th.wall).lerp(new THREE.Color(th.fabric), 0.32).getHexString())],
      ]),
    );
  }
  const map = _swap.get(th.name);
  group.traverse((o) => {
    // sofas and armchairs are re-covered in the home's upholstery colour
    if (o.userData.asset && /sofa|arm_chair/.test(o.userData.asset.id)) o.userData.asset.tint = th.sofa;
    if (o.isMesh && map.has(o.material)) o.material = map.get(o.material);
  });
}

function mergeLevels(all, max) {
  if (all.length <= max) return all;
  const out = all.slice(0, max - 1);
  out.push(all.slice(max - 1).flat());
  return out;
}

/**
 * Model for the "Inside" view: the whole home with ceilings, a front door and stairs, ready to
 * walk through in first person. Villas and mansions sit in their garden (decorate() adds the
 * garage, cars, lamps and fountain); penthouses sit on top of their tower, above the city.
 */
export function buildInside(p) {
  const fx = [];
  const tower = p.model?.kind === 'tower';
  const th = themeFor(p);
  const per = p.area / Math.max(1, p.levels);
  const Wt = Math.sqrt(per * th.ratio);
  const F = buildFloors(p, { fx, ceilings: true, h: 3.5, W: Wt, D: per / Wt });
  applyTheme(F.group, th);
  // thousands of walls, panels, shelves and frames become a few dozen meshes: far fewer draw calls, much smoother
  for (const L of F.levels) mergeStatic(L.group, new Set([...L.ceil, ...L.floors]));
  F.theme = th.name;
  const g = new THREE.Group();
  const M = FM();
  const Y0 = tower ? 96 : 0;
  F.group.position.y = Y0;
  g.add(F.group);
  const W = F.W, D = F.D;
  if (tower) {
    // the tower under the penthouse, a terrace with a glass rail, and the city around
    const body = new THREE.MeshPhysicalMaterial({ color: '#9fb1b8', roughness: 0.12, metalness: 0.4, envMapIntensity: 1.3 });
    bx(g, W + 8, 0.35, D + 8, M.stoneFloor, 0, Y0 - 0.35, 0).castShadow = false;
    bx(g, W + 4, Y0 - 0.35, D + 4, body, 0, 0, 0);
    const rail = IM().glass;
    for (const [w, d, x, z] of [[W + 8, 0.04, 0, -(D / 2 + 4)], [W + 8, 0.04, 0, D / 2 + 4], [0.04, D + 8, -(W / 2 + 4), 0], [0.04, D + 8, W / 2 + 4, 0]]) bx(g, w, 1.1, d, rail, x, Y0, z).castShadow = false;
    // the city below: towers with window grids that light up at night
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#9aa6ab';
    x.fillRect(0, 0, 64, 128);
    for (let r = 0; r < 16; r++)
      for (let k = 0; k < 8; k++) {
        x.fillStyle = Math.random() < 0.3 ? '#ffd9a0' : Math.random() < 0.5 ? '#41505a' : '#5b6a73';
        x.fillRect(k * 8 + 1, r * 8 + 2, 6, 5);
      }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const em = document.createElement('canvas');
    em.width = 64;
    em.height = 128;
    const ex = em.getContext('2d');
    ex.drawImage(c, 0, 0);
    const img = ex.getImageData(0, 0, 64, 128);
    for (let i = 0; i < img.data.length; i += 4) if (img.data[i] < 200) img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
    ex.putImageData(img, 0, 0);
    const etex = new THREE.CanvasTexture(em);
    etex.colorSpace = THREE.SRGBColorSpace;
    etex.wrapS = etex.wrapT = THREE.RepeatWrapping;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // one material for every tower; the boxes carry metre UVs, so 8 windows span 10 m and 16 floors 51 m
    tex.repeat.set(1 / 10, 1 / 51);
    etex.repeat.copy(tex.repeat);
    const cityMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: etex, emissive: '#ffcf8f', emissiveIntensity: 0, roughness: 0.4, metalness: 0.3 });
    for (let i = 0; i < 52; i++) {
      const a = rnd() * Math.PI * 2, d = 90 + rnd() * 320, hh = 25 + rnd() * (rnd() < 0.15 ? 130 : 70), s2 = 14 + rnd() * 18;
      bx(g, s2, hh, s2 * (0.7 + rnd() * 0.6), cityMat, Math.cos(a) * d, 0, Math.sin(a) * d).castShadow = false;
    }
    const towers = [[cityMat, 1.4]];
    fx.push(fixture({ mats: towers }));
  } else {
    // a stone terrace round the house and a path from the front door
    bx(g, W + 6, 0.05, D + 6, M.stoneFloor, 0, -0.35, 0).castShadow = false;
    const dx = F.door ? F.door.x : 0;
    bx(g, 2.4, 0.05, 14, M.stoneFloor, dx, -0.35, D / 2 + 3 + 7).castShadow = false;
    // trees and clipped hedges along the back and sides
    const R = Math.max(W, D) / 2 + 9;
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (i / 13) * Math.PI;
      const x = Math.cos(a) * R * 1.2, z = Math.sin(a) * R;
      g.add(plant('shrub_02', x, z - 2, 3.2 + (i % 3) * 0.4, i * 1.7, 0, 'abcd'[i % 4]));
    }
  }
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), pbrMat('leafy_grass', { meters: 5, color: '#98b475' }));
  lawn.geometry.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 120));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.34;
  lawn.receiveShadow = true;
  g.add(lawn);
  g.userData.ground = false;
  g.traverse((o) => o.isLight && (o.intensity = 0));
  g.userData.fixtures = fx;
  F.Y0 = Y0;
  F.tower = tower;
  F.lawn = lawn;
  F.planR = Math.max(W, D) * 0.62;
  g.userData.inside = F;
  // a wide focus so the garden things land outside the walls; the plan view narrows it again
  const R = tower ? F.planR + 4 : F.planR + 13;
  g.userData.focus = { center: new THREE.Vector3(0, Y0 + 1, 0), radius: R };
  g.userData.dir = [0.55, 1.25, 0.95];
  const dx = F.door ? F.door.x : 0;
  g.userData.noGrass = [[-W / 2 - 3.5, -D / 2 - 3.5, W / 2 + 3.5, D / 2 + 3.5], [dx - 1.6, D / 2, dx + 1.6, D / 2 + 18]];
  g.userData.fountain = [[dx - 7.5, D / 2 + 12], [dx + 7.5, D / 2 + 12], [dx - 9, D / 2 + 8], [dx + 9, D / 2 + 8]];
  if (tower) {
    g.userData.parking = [[W / 2 + 16, D / 2 + 14, -Math.PI / 2], [W / 2 + 16, D / 2 + 17.4, -Math.PI / 2]];
    g.userData.lamps = [];
  }
  return g;
}
export { fixture };

// ---------- framed art: modern abstract pieces (arches, suns, line drawings, colour fields) ----------
const ART_PALETTES = [
  ['#ece2d0', '#c2774f', '#2f4a3e', '#d9b56c'],
  ['#f1ebe2', '#1f4e55', '#e0a96d', '#9caf94'],
  ['#efe6d8', '#6b3d57', '#c9a46a', '#d8c3b8'],
  ['#e8e2d6', '#22324d', '#b8643f', '#efe9df'],
  ['#ede3d1', '#7e8a5c', '#a8643a', '#3b3a38'],
  ['#f3ede4', '#8a6a4a', '#c48a5a', '#4a2c3f'],
  ['#e9eef0', '#3f6d8a', '#d6b38a', '#1d2a22'],
];
const _art = new Map();
function artMat(seed) {
  const key = seed % 28;
  if (_art.has(key)) return _art.get(key);
  let r = (key + 1) * 9301;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const P = ART_PALETTES[key % ART_PALETTES.length], style = Math.floor(key / ART_PALETTES.length) % 4;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = P[0];
  g.fillRect(0, 0, 256, 320);
  if (style === 0) {
    // an arch with a sun
    g.fillStyle = P[1];
    g.beginPath();
    g.moveTo(58, 300);
    g.lineTo(58, 150);
    g.arc(128, 150, 70, Math.PI, 0);
    g.lineTo(198, 300);
    g.fill();
    g.fillStyle = P[3];
    g.beginPath();
    g.arc(128 + (rnd() - 0.5) * 60, 96, 30, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = P[2];
    g.fillRect(0, 262, 256, 58);
  } else if (style === 1) {
    // stacked soft shapes
    for (let i = 0; i < 4; i++) {
      g.fillStyle = P[1 + (i % 3)];
      g.beginPath();
      g.ellipse(70 + rnd() * 116, 60 + i * 64, 40 + rnd() * 34, 26 + rnd() * 16, rnd() * 0.6, 0, Math.PI * 2);
      g.fill();
    }
  } else if (style === 2) {
    // a one-line drawing over a colour block
    g.fillStyle = P[3];
    g.fillRect(40, 60, 150, 190);
    g.strokeStyle = P[2];
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(30, 230);
    for (let i = 0; i < 6; i++) g.bezierCurveTo(30 + rnd() * 200, 40 + rnd() * 240, 30 + rnd() * 200, 40 + rnd() * 240, 40 + rnd() * 180, 60 + rnd() * 200);
    g.stroke();
  } else {
    // colour fields
    const cuts = [0, 110 + rnd() * 40, 230 + rnd() * 30, 320];
    for (let i = 0; i < 3; i++) {
      g.fillStyle = P[1 + i];
      g.fillRect(24, cuts[i] + 14, 208, cuts[i + 1] - cuts[i] - 22);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  _art.set(key, m);
  return m;
}
const FRAMES = ['#1c1c1e', '#c9a46a', '#b98d64', '#f4f0e8'];
const _frames = FRAMES.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: c === '#c9a46a' ? 0.35 : 0.6, metalness: c === '#c9a46a' ? 0.8 : 0 }));
const NO_ART = new Set(['kitchen', 'bath', 'wc', 'spa', 'dressing', 'cinema', 'terrace']);
/** framed art on the inside walls of each room (never over a doorway or on the window walls) */
function hangArt(lg, rooms, doorways, W, D, y, T, seed) {
  let k = seed * 7;
  const clear = (along, at, c, half) => !doorways.some((d) => d.along === along && Math.abs(d.at - at) < 0.05 && Math.abs(d.c - c) < d.w / 2 + half + 0.25);
  for (const r of rooms) {
    if (NO_ART.has(r.k)) continue;
    const edges = [];
    // [along x?, wall line, from, to, facing (+1 = art faces +x / +z)]
    if (r.z0 > -D / 2 + 0.05) edges.push([true, r.z0, r.x0, r.x1, 1]);
    if (r.z1 < D / 2 - 0.05) edges.push([true, r.z1, r.x0, r.x1, -1]);
    if (r.x0 > -W / 2 + 0.05) edges.push([false, r.x0, r.z0, r.z1, 1]);
    if (r.x1 < W / 2 - 0.05) edges.push([false, r.x1, r.z0, r.z1, -1]);
    let hung = 0;
    for (const [along, at, a, b, face] of edges.sort((p, q) => q[3] - q[2] - (p[3] - p[2]))) {
      if (hung >= 2 || b - a < 2.6) continue;
      const big = b - a > 4.2;
      const aw = big ? 1.05 : 0.75, ah = big ? 1.3 : 0.95;
      // near one end of the wall, so beds, sofas and TVs in the middle stay clear
      const side = (k++ % 2) * 2 - 1;
      const c = (a + b) / 2 + side * ((b - a) / 2 - 0.45 - aw / 2);
      if (!clear(along, at, c, aw / 2)) continue;
      const art = new THREE.Group();
      const fr = _frames[k % _frames.length];
      bx(art, aw, ah, 0.04, fr, 0, 0, 0);
      const cv = new THREE.Mesh(new THREE.PlaneGeometry(aw - 0.1, ah - 0.1), artMat(k * 3 + seed));
      cv.position.set(0, ah / 2, 0.021);
      art.add(cv);
      const off = T / 2 + 0.035;
      if (along) art.position.set(c, y + 1.4, at + face * off);
      else art.position.set(at + face * off, y + 1.4, c);
      art.rotation.y = along ? (face > 0 ? 0 : Math.PI) : face > 0 ? Math.PI / 2 : -Math.PI / 2;
      art.traverse((o) => (o.castShadow = false));
      lg.add(art);
      hung++;
    }
  }
}
