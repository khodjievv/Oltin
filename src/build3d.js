// "From foundation to first light": a villa that assembles in 3D as you scroll.
// Progress 0..1 drives each stage; the camera turns slowly around the house while it rises.
// Light-weight on purpose: plain materials, one shadowed sun, renders only when the view changes.
import * as THREE from 'three';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const ease = (x) => 1 - Math.pow(1 - x, 3);

export function initBuild3D(section, host) {
  const canvas = document.createElement('canvas');
  canvas.className = 'build-3d';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const DAY = new THREE.Color('#e7e1d6'), NIGHT = new THREE.Color('#151c27');
  scene.background = DAY.clone();
  scene.fog = new THREE.Fog(DAY.clone(), 70, 160);
  const camera = new THREE.PerspectiveCamera(30, 1000 / 560, 0.5, 400);

  const hemi = new THREE.HemisphereLight('#fff7ea', '#7b8a6a', 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 3.2);
  sun.position.set(-22, 34, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const M = {
    dirt: std('#a8927a', 1),
    grass: std('#7f9a5c', 1),
    concrete: std('#d4cdc1', 0.85),
    slab: std('#ebe6dd', 0.8),
    stone: std('#d6c7ae', 0.9),
    timber: std('#7a4f33', 0.6),
    dark: std('#2c2a28', 0.6),
    crane: std('#d9a441', 0.55, 0.2),
    warm: std('#f3e6cf', 0.9, 0, { emissive: '#ffcf8f', emissiveIntensity: 0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#cfe0e4', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0, envMapIntensity: 1 }),
    water: std('#5fb3c0', 0.1, 0, { emissive: '#2bc4dc', emissiveIntensity: 0 }),
    leaf: std('#4d6b45', 0.9),
    trunk: std('#5b4634', 0.9),
    lamp: std('#f6ecd6', 0.4, 0, { emissive: '#ffc46e', emissiveIntensity: 0 }),
  };
  const box = (w, h, d, m, x, y, z, base = true) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (base) g.translate(0, h / 2, 0); // pivot at the base, so scale.y "grows" it from the ground
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    return o;
  };

  // ground: bare earth that turns to lawn
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), M.dirt);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const parts = [];
  const H = 3.3, base = 0.6;
  const y1 = base, y2 = base + H + 0.32;

  // 01 foundations
  const found = box(21, base, 13.5, M.concrete, 0, 0, 0);
  parts.push((p) => {
    const k = ease(seg(p, 0.02, 0.13));
    found.scale.set(Math.max(0.001, k), Math.max(0.001, k), 1);
    found.visible = k > 0.002;
  });

  // 02 structure: columns rise, ground floor then upper floor
  const colPos = [];
  for (const x of [-9.5, -4.75, 0, 4.75, 9.5]) for (const z of [-6.2, 6.2]) colPos.push([x, z]);
  const cols = colPos.map(([x, z], i) => [box(0.38, H, 0.38, M.concrete, x, y1, z), i]);
  const cols2 = colPos.map(([x, z], i) => [box(0.34, H, 0.34, M.concrete, x * 0.92, y2, z * 0.9), i]);
  parts.push((p) => {
    for (const [c, i] of cols) {
      const k = ease(seg(p, 0.14 + i * 0.008, 0.21 + i * 0.008));
      c.scale.y = Math.max(0.001, k);
      c.visible = k > 0.002;
    }
    for (const [c, i] of cols2) {
      const k = ease(seg(p, 0.3 + i * 0.006, 0.36 + i * 0.006));
      c.scale.y = Math.max(0.001, k);
      c.visible = k > 0.002;
    }
  });

  // 03 slabs and roof slide in
  const slab1 = box(22, 0.32, 14, M.slab, 0, y1 + H, 0);
  const roof = box(24, 0.42, 15.6, M.dark, 0, y2 + H, 0.4);
  const soffit = box(23.6, 0.06, 15.2, M.timber, 0, y2 + H - 0.06, 0.4);
  parts.push((p) => {
    const a = ease(seg(p, 0.22, 0.3)), b = ease(seg(p, 0.37, 0.46));
    slab1.position.x = (1 - a) * -60;
    roof.position.x = soffit.position.x = (1 - b) * 60;
    slab1.visible = a > 0.001;
    roof.visible = soffit.visible = b > 0.001;
  });

  // walls: a stone block, timber-clad upper side, warm interior back walls
  const stone = box(4.2, H, 12.4, M.stone, -8.1, y1, 0);
  const back1 = box(16, H - 0.1, 0.25, M.warm, 1.9, y1, -5.9);
  const back2 = box(19, H - 0.1, 0.25, M.warm, 0, y2, -5.5);
  const clad = box(0.3, H, 11, M.timber, 9.1, y2, 0);
  parts.push((p) => {
    const k = ease(seg(p, 0.3, 0.42));
    for (const w of [stone, back1, back2, clad]) {
      w.scale.y = Math.max(0.001, k);
      w.visible = k > 0.002;
    }
  });

  // 04 glass, bay by bay, with slim black mullions
  const panes = [];
  const addPane = (x, y, z, w, rotY, f, i) => {
    const g = new THREE.PlaneGeometry(w, H - 0.15);
    g.translate(0, (H - 0.15) / 2, 0);
    const m = new THREE.Mesh(g, M.glass.clone());
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    scene.add(m);
    const mul = box(0.08, H - 0.1, 0.08, M.dark, x + Math.cos(rotY) * (w / 2), y, z - Math.sin(rotY) * (w / 2));
    panes.push([m, mul, f, i]);
  };
  for (let i = 0; i < 4; i++) addPane(-4.2 + i * 3.55 + 1.7, y1, 6.25, 3.5, 0, 0, i);
  for (let i = 0; i < 5; i++) addPane(-8.6 + i * 3.6 + 1.8, y2, 5.6, 3.55, 0, 1, i);
  for (let i = 0; i < 3; i++) addPane(9.6, y1, 4.2 - i * 4.1 - 2, 4.0, Math.PI / 2, 0, 4 + i);
  parts.push((p) => {
    for (const [m, mul, f, i] of panes) {
      const k = seg(p, 0.47 + f * 0.05 + i * 0.012, 0.52 + f * 0.05 + i * 0.012);
      m.material.opacity = 0.42 * k;
      m.visible = mul.visible = k > 0.001;
      mul.scale.y = Math.max(0.001, k);
    }
  });
  // timber fins on the upper floor
  const fins = [];
  for (let i = 0; i < 12; i++) fins.push(box(0.1, H, 0.32, M.timber, 3.2 + i * 0.5, y2, 5.85));
  parts.push((p) => {
    const k = seg(p, 0.6, 0.66);
    fins.forEach((f, i) => {
      const kk = clamp01(k * 12 - i);
      f.scale.y = Math.max(0.001, ease(kk));
      f.visible = kk > 0.001;
    });
  });

  // 05 garden and water
  const deck = box(16, 0.18, 6.2, M.stone, 1, 0, 11.2);
  const pool = box(13, 0.06, 3.6, M.water, 1, 0.16, 11.2);
  const trees = [];
  for (const [x, z, s] of [[-15, -4, 1.2], [-14, 6, 1], [15, -6, 1.3], [14.5, 4, 0.9], [-6, -12, 1.1], [8, -12.5, 1.2], [-12.5, 13, 0.8]]) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.4, 8), M.trunk);
    trunk.position.y = 1.2;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), M.leaf);
    crown.position.y = 3.2;
    crown.scale.set(1, 1.25, 1);
    for (const o of [trunk, crown]) (o.castShadow = o.receiveShadow = true), t.add(o);
    t.position.set(x, 0, z);
    t.userData.s = s;
    scene.add(t);
    trees.push(t);
  }
  const hedge = box(18, 0.9, 0.9, M.leaf, 1, 0, 15.6);
  parts.push((p) => {
    const g = ease(seg(p, 0.66, 0.74));
    ground.material = g > 0.5 ? M.grass : M.dirt;
    M.grass.color.set('#7f9a5c');
    const dk = ease(seg(p, 0.66, 0.7));
    deck.scale.set(1, Math.max(0.001, dk), 1);
    deck.visible = dk > 0.002;
    const w = ease(seg(p, 0.69, 0.76));
    pool.scale.set(Math.max(0.001, w), 1, 1);
    pool.visible = w > 0.002;
    trees.forEach((t, i) => {
      const k = ease(seg(p, 0.7 + i * 0.01, 0.78 + i * 0.01));
      t.scale.setScalar(Math.max(0.001, k * t.userData.s));
      t.visible = k > 0.002;
    });
    const hk = ease(seg(p, 0.74, 0.8));
    hedge.scale.set(Math.max(0.001, hk), Math.max(0.001, hk), 1);
    hedge.visible = hk > 0.002;
  });

  // crane: arrives early, leaves when the glass is in
  const crane = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.7, 26, 0.7), M.crane);
  mast.position.y = 13;
  const jib = new THREE.Mesh(new THREE.BoxGeometry(22, 0.6, 0.6), M.crane);
  jib.position.set(-6, 25.5, 0);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2, 1.4, 1.4), M.dark);
  counter.position.set(4.2, 25, 0);
  const cable = new THREE.Mesh(new THREE.BoxGeometry(0.04, 12, 0.04), M.dark);
  cable.position.set(-12, 19.5, 0);
  for (const o of [mast, jib, counter, cable]) (o.castShadow = true), crane.add(o);
  crane.position.set(14, 0, -10);
  scene.add(crane);
  parts.push((p) => {
    const k = 1 - ease(seg(p, 0.04, 0.12)) + ease(seg(p, 0.62, 0.72));
    crane.position.y = -k * 30;
    crane.visible = k < 0.99;
    crane.rotation.y = -0.4 + p * 1.2;
  });

  // garden lamps
  const lamps = [];
  for (const [x, z] of [[-6.5, 8.6], [8.5, 8.6], [-9, 14.2], [11, 14.2], [-12, 0], [12.5, 0]]) {
    const post = box(0.08, 1.1, 0.08, M.dark, x, 0, z);
    const head = box(0.22, 0.2, 0.22, M.lamp, x, 1.1, z);
    lamps.push([post, head]);
  }
  const lampLights = [[-6.5, 8.6], [8.5, 8.6], [-12, 0]].map(([x, z]) => {
    const l = new THREE.PointLight('#ffc477', 0, 10, 2);
    l.position.set(x, 1.4, z);
    scene.add(l);
    return l;
  });
  const roomLights = [[-2, y1 + 2.2, 0], [4, y1 + 2.2, 0], [0, y2 + 2.2, 0]].map((p) => {
    const l = new THREE.PointLight('#ffcf96', 0, 14, 2);
    l.position.set(...p);
    scene.add(l);
    return l;
  });
  parts.push((p) => {
    const vis = p > 0.78;
    lamps.forEach(([a, b]) => (a.visible = b.visible = vis));
  });

  // 06 first light: dusk falls, rooms and the pool light up one after another
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 600 }, (_, i) => (i % 3 === 1 ? 40 + Math.random() * 60 : (Math.random() - 0.5) * 300)), 3)),
    new THREE.PointsMaterial({ color: '#f3efe4', size: 0.5, transparent: true, opacity: 0, fog: false }),
  );
  scene.add(stars);
  parts.push((p) => {
    const n = ease(seg(p, 0.8, 0.93));
    scene.background.copy(DAY).lerp(NIGHT, n);
    scene.fog.color.copy(scene.background);
    hemi.intensity = 1.6 - n * 1.35;
    sun.intensity = 3.2 * (1 - n) + 0.15;
    sun.color.set('#fff1dc').lerp(new THREE.Color('#9fb2ff'), n);
    renderer.toneMappingExposure = 1 + n * 0.15;
    stars.material.opacity = n * 0.9;
    const on = (a) => ease(seg(p, a, a + 0.03));
    M.warm.emissiveIntensity = 1.4 * on(0.86);
    roomLights.forEach((l, i) => (l.intensity = 40 * on(0.86 + i * 0.02)));
    M.water.emissiveIntensity = 0.9 * on(0.9);
    M.lamp.emissiveIntensity = 3 * on(0.92);
    lampLights.forEach((l) => (l.intensity = 10 * on(0.92)));
  });

  // camera: a slow quarter-turn around the house as it rises
  const look = new THREE.Vector3(0, 3, 2);
  const placeCam = (p) => {
    const a = -0.85 + p * 1.0, r = 52 - p * 6;
    camera.position.set(Math.sin(a) * r, 15 - p * 4, Math.cos(a) * r);
    camera.lookAt(look);
  };

  let p = -1, w = 0, h = 0, visible = false;
  const size = () => {
    const b = host.getBoundingClientRect();
    const W = Math.max(200, b.width), Hh = Math.round(W * 0.56);
    if (W === w && Hh === h) return false;
    w = W;
    h = Hh;
    renderer.setSize(W, Hh, false);
    camera.aspect = W / Hh;
    camera.updateProjectionMatrix();
    return true;
  };
  const draw = (force) => {
    if (!visible && !force) return;
    const r = section.getBoundingClientRect();
    const np = clamp01(-r.top / Math.max(1, r.height - innerHeight));
    const resized = size();
    if (!resized && !force && Math.abs(np - p) < 0.0005) return;
    p = np;
    for (const f of parts) f(p);
    placeCam(p);
    renderer.render(scene, camera);
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) draw(true);
  }).observe(section);
  addEventListener('scroll', () => requestAnimationFrame(() => draw()), { passive: true });
  addEventListener('resize', () => draw(true));
  host.innerHTML = '';
  host.appendChild(canvas);
  draw(true);
  return { p: () => p };
}
