// Geometry helpers with real-world (metre) UVs so scanned textures keep true scale.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
    }
  }
  return g;
}

/** Box placed by its base (y = bottom). */
export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 32) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  const uv = g.attributes.uv;
  const circ = Math.PI * 2 * Math.max(rt, rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Horizontal plane (facing up) with metre UVs. */
export function ground(w, d, mat, x = 0, y = 0, z = 0) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
}

/** Placeholder for a Poly Haven model, filled in by the Stage once loaded. */
export function plant(id, x, z, s = 1, rotY = Math.random() * Math.PI * 2, y = 0, variant = null) {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  o.rotation.y = rotY;
  o.scale.set(...(Array.isArray(s) ? s : [s, s, s]));
  o.userData.asset = { id, variant };
  return o;
}

/**
 * A night-time light fixture. `lights` are THREE lights (intensity scaled 0..base),
 * `mats` are [material, emissiveIntensity] pairs. `room` fixtures may toggle during the night.
 */
export function fixture({ lights = [], mats = [], room = false } = {}) {
  return { lights: lights.map((l) => [l, l.intensity]), mats, room, level: 0, target: 0, at: Infinity };
}

/**
 * Merge the still parts of `root` (every plain mesh, at any depth) into one mesh per material, so the
 * graphics card gets a few dozen draw calls instead of thousands. Meshes in `keep`, meshes with their own
 * userData or children, sprites and instanced meshes stay as they are. Run it once the parts are placed.
 */
export function mergeStatic(root, keep = new Set()) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const groups = new Map();
  const victims = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSprite || o.isSkinnedMesh || keep.has(o)) return;
    if (Array.isArray(o.material) || o.children.length || Object.keys(o.userData).length || !o.visible) return;
    const g = o.geometry;
    if (!g?.attributes?.position || g.morphAttributes?.position) return;
    const key = [o.material.uuid, Object.keys(g.attributes).sort().join(','), !!g.index, o.castShadow, o.receiveShadow, o.renderOrder].join('|');
    if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, order: o.renderOrder, list: [] });
    groups.get(key).list.push(o);
  });
  const m4 = new THREE.Matrix4();
  for (const { mat, cast, recv, order, list } of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((o) => o.geometry.clone().applyMatrix4(m4.copy(inv).multiply(o.matrixWorld)));
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = recv;
    mesh.renderOrder = order;
    root.add(mesh);
    victims.push(...list);
  }
  for (const o of victims) o.parent?.remove(o);
  return victims.length;
}
