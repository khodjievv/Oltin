// Interiors built from a home's floor plan: every room at its real size (m²), with walls,
// doorways, windows, floors, furniture and chandeliers, and a floating label with the room's
// name and area. Used for the "Inside" view and to fill the penthouse glass with real rooms.
import * as THREE from 'three';
import { roomsFor, layout } from '../extras.js';
import { t } from '../i18n.js';
import { boxGeo, fixture } from './geo.js';
import { pbrMat } from './assets.js';
import { FM, furnishRoom } from './furniture.js';

const WET = new Set(['kitchen', 'bath', 'wc', 'spa']);
const STONE = new Set(['hall', 'terrace']);

function bx(g, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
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
  const r = 18;
  g.beginPath();
  g.roundRect(6, 10, 348, 100, r);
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
 * Build the floors of a home.
 *  W, D: footprint in metres (default: from the home's area per level)
 *  h: storey height, maxLevels, labels, fx (fixture list), glass (outer walls glazed all round)
 * Returns { group, levels: [{ group, y, W, D, m2, labels: [] }] }
 */
export function buildFloors(p, o = {}) {
  const M = FM();
  const all = roomsFor(p);
  const plan = o.maxLevels ? mergeLevels(all, o.maxLevels) : all;
  const h = o.h || 3.0, T = 0.14;
  const per = p.area / all.length;
  const W = o.W || Math.sqrt(per * 1.5), D = o.D || per / W;
  const fx = o.fx || [];
  const group = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#dfe9ec', roughness: 0.04, transparent: true, opacity: 0.22, envMapIntensity: 1.4 });
  const levels = [];
  plan.forEach((rooms, l) => {
    const lg = new THREE.Group();
    const y = l * (h + 0.3);
    const cells = layout(rooms, W, D);
    const n = {};
    const labels = [];
    // slab under the level
    bx(lg, W + 0.3, 0.3, D + 0.3, M.wall, 0, y - 0.3, 0);
    for (const r of cells) {
      const cx = -W / 2 + r.x + r.w / 2, cz = -D / 2 + r.y + r.h / 2;
      const fm = WET.has(r.k) ? M.tile : STONE.has(r.k) ? M.stoneFloor : M.oak;
      const f = bx(lg, r.w - 0.02, 0.04, r.h - 0.02, fm, cx, y, cz);
      f.castShadow = false;
      lg.add(furnishRoom(r.k, cx, y + 0.04, cz, r.w - T, r.h - T, h, fx, { chandeliers: o.chandeliers !== false }));
      // partitions on the right and lower edges, each with a doorway in the middle
      const wall = (x0, z0, x1, z1) => {
        const len = Math.hypot(x1 - x0, z1 - z0), along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
        const door = len > 2.2 ? 1.0 : 0;
        const pieces = door ? [[0, (len - door) / 2], [(len + door) / 2, len]] : [[0, len]];
        for (const [a, b] of pieces) {
          const m = (a + b) / 2, L = b - a;
          const px = along ? Math.min(x0, x1) + m : x0, pz = along ? z0 : Math.min(z0, z1) + m;
          bx(lg, along ? L : T, h - 0.05, along ? T : L, M.wall, px, y, pz);
        }
        if (door) {
          const m = len / 2;
          const px = along ? Math.min(x0, x1) + m : x0, pz = along ? z0 : Math.min(z0, z1) + m;
          bx(lg, along ? door : T, 0.6, along ? T : door, M.wall, px, y + h - 0.65, pz); // lintel
        }
      };
      if (r.x + r.w < W - 0.05) wall(cx + r.w / 2, cz - r.h / 2, cx + r.w / 2, cz + r.h / 2);
      if (r.y + r.h < D - 0.05) wall(cx - r.w / 2, cz + r.h / 2, cx + r.w / 2, cz + r.h / 2);
      n[r.k] = (n[r.k] || 0) + 1;
      if (o.labels !== false) {
        const name = t('room.' + r.k) + (r.k === 'bedroom' ? ` ${n[r.k]}` : '');
        const s = label(name, `${r.m2} m²`, Math.max(0.75, Math.min(1.35, Math.sqrt(r.w * r.h) / 6)));
        s.position.set(cx, y + h + 0.9, cz);
        lg.add(s);
        labels.push(s);
      }
    }
    // outer walls: solid piers between tall windows (a low sill under each)
    const outer = (len, cx, cz, along) => {
      const n = Math.max(2, Math.round(len / 3.2)), step = len / n, pier = 0.7, gw = step - pier;
      const at = (c, w, hh, yy, mat, thick = T) => bx(lg, along ? w : thick, hh, along ? thick : w, mat, along ? cx + c : cx, yy, along ? cz : cz + c);
      for (let i = 0; i < n; i++) {
        const c0 = -len / 2 + step * i;
        at(c0 + pier / 2, pier, h, y, M.wall); // solid pier
        const gc = c0 + pier + gw / 2;
        at(gc, gw, 0.5, y, M.wall); // sill
        at(gc, gw, h - 0.6, y + 0.5, glassMat, 0.04).castShadow = false; // window
        at(gc, gw, 0.1, y + h - 0.1, M.walnut); // head
      }
      at(len / 2 - 0.15, 0.3, h, y, M.wall); // closing pier
    };
    if (o.outer !== false) {
      outer(W, 0, -D / 2, true);
      outer(W, 0, D / 2, true);
      outer(D, -W / 2, 0, false);
      outer(D, W / 2, 0, false);
    }
    group.add(lg);
    levels.push({ group: lg, y, W, D, m2: rooms.reduce((a, r) => a + r.m2, 0), labels });
  });
  return { group, levels, W, D, h, fx };
}
function mergeLevels(all, max) {
  if (all.length <= max) return all;
  const out = all.slice(0, max - 1);
  out.push(all.slice(max - 1).flat());
  return out;
}

/** Model for the "Inside" view: every level of the home as a cut-away doll's house. */
export function buildInside(p) {
  const fx = [];
  const F = buildFloors(p, { fx });
  const g = new THREE.Group();
  g.add(F.group);
  // a stone terrace and a lawn around the house so it does not float
  const M = FM();
  const pad = bx(g, F.W + 6, 0.05, F.D + 6, M.stoneFloor, 0, -0.35, 0);
  pad.castShadow = false;
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), pbrMat('leafy_grass', { meters: 5, color: '#98b475' }));
  lawn.geometry.attributes.uv.array.forEach((v, i, a) => (a[i] = v * 120));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.34;
  lawn.receiveShadow = true;
  g.add(lawn);
  g.userData.ground = false;
  g.traverse((o) => o.isLight && (o.intensity = 0));
  g.userData.fixtures = fx;
  g.userData.inside = F;
  const R = Math.max(F.W, F.D) * 0.62;
  g.userData.focus = { center: new THREE.Vector3(0, 1, 0), radius: R };
  g.userData.dir = [0.55, 1.25, 0.95];
  g.userData.parking = [];
  g.userData.noDecor = true;
  return g;
}
export { fixture };
