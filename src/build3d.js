// "From foundation to first light": a scroll-driven construction film in 3D.
// Blueprint lines draw themselves on a navy sheet, the ground is dug and the raft poured, columns
// rise in welding sparks inside scaffolding, a crane swings the slab and the roof into place, glass
// flies in and flashes, the house opens into an exploded view, the lawn spreads and the pool fills,
// the sun races to golden hour, and at first light the rooms, pool and lamps come on, a long
// two-tone limousine sweeps up the drive and parks in its bay, and fireworks open over the roof.
// Scroll drives everything; the view eases after it.
import * as THREE from 'three';
import { t } from './i18n.js';
import { BUILD_STAGES } from './extras.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (p, a, b) => clamp01((p - a) / (b - a));
const ease = (x) => 1 - Math.pow(1 - x, 3);
const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const back = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2));
const vis = (o, k) => ((o.visible = k > 0.002), Math.max(0.001, k));
const rnd = (a, b) => a + Math.random() * (b - a);

export function initBuild3D(section, host) {
  // reduced motion: no sparks, dust or fireworks (?motion in the address forces them on, for testing)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches && !/[?&]motion\b/.test(location.search);
  const canvas = document.createElement('canvas');
  canvas.className = 'build-3d';
  const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' });
  const maxDpr = Math.min(devicePixelRatio || 1, phone ? 1.1 : 1.25);
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const BLUE = new THREE.Color('#0d2436'), DAY = new THREE.Color('#e9e2d4'), GOLD = new THREE.Color('#efb47c'), NIGHT = new THREE.Color('#0e1522');
  scene.background = DAY.clone();
  scene.fog = new THREE.Fog(DAY.clone(), 90, 220);
  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.5, 600);

  const hemi = new THREE.HemisphereLight('#fff7ea', '#7b8a6a', 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); // phones: a lighter shadow map, same look at their size
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 160 });
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const M = {
    dirt: std('#a8927a', 1),
    pit: std('#6f5b47', 1),
    grass: std('#7f9a5c', 1),
    concrete: std('#d4cdc1', 0.85),
    slab: std('#ebe6dd', 0.8),
    stone: std('#d6c7ae', 0.9),
    timber: std('#7a4f33', 0.6),
    dark: std('#2c2a28', 0.6),
    crane: std('#d9a441', 0.55, 0.2),
    scaffold: std('#b9b2a4', 0.45, 0.7),
    plank: std('#a57c52', 0.8),
    warm: std('#f3e6cf', 0.9, 0, { emissive: '#ffcf8f', emissiveIntensity: 0 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#cfe0e4', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0, emissive: '#ffffff', emissiveIntensity: 0 }),
    tile: std('#2f7480', 0.35),
    water: std('#5fb3c0', 0.08, 0, { emissive: '#2bc4dc', emissiveIntensity: 0, transparent: true, opacity: 0.88 }),
    leaf: std('#4d6b45', 0.9),
    trunk: std('#5b4634', 0.9),
    lamp: std('#f6ecd6', 0.4, 0, { emissive: '#ffc46e', emissiveIntensity: 0 }),
    drive: std('#cfc6b6', 0.9),
    paint: std('#f4f1ea', 0.7),
    carLow: std('#1c2233', 0.18, 0.7), // midnight blue
    carTop: std('#d9d6cf', 0.2, 0.6), // silver upper
    chrome: std('#e8e8e8', 0.08, 1),
    carGlass: std('#0b0e13', 0.06, 0.5),
    tyre: std('#141414', 0.9),
    head: std('#fff6e0', 0.3, 0, { emissive: '#fff1cf', emissiveIntensity: 0 }),
    tail: std('#4a0b0b', 0.4, 0, { emissive: '#ff2a1a', emissiveIntensity: 0 }),
    cloud: std('#ffffff', 1, 0, { transparent: true, opacity: 0 }),
  };
  const DIRT = M.dirt.color.clone(), SHEET = new THREE.Color('#10293b');
  const box = (w, h, d, m, x, y, z, parent = scene) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0); // pivot at the base, so scale.y grows it from the ground
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  // ---------- particles: one soft round dot, faded by colour under additive blending ----------
  const dot = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const particles = (n, size) => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    pts.frustumCulled = false;
    scene.add(pts);
    const vel = new Float32Array(n * 3), life = new Float32Array(n), max = new Float32Array(n), base = new Float32Array(n * 3);
    let i = 0, alive = 0;
    return {
      pts,
      spawn(x, y, z, vx, vy, vz, l, c) {
        const k = i;
        i = (i + 1) % n;
        pos.set([x, y, z], k * 3);
        vel.set([vx, vy, vz], k * 3);
        base.set([c.r, c.g, c.b], k * 3);
        life[k] = max[k] = l;
        alive = 1;
      },
      step(dt, g, drag) {
        if (!alive) return;
        alive = 0;
        const d = Math.max(0, 1 - drag * dt);
        for (let k = 0; k < n; k++) {
          const j = k * 3;
          if (life[k] <= 0) {
            col[j] = col[j + 1] = col[j + 2] = 0;
            continue;
          }
          alive = 1;
          life[k] -= dt;
          vel[j + 1] += g * dt;
          for (let a = 0; a < 3; a++) (vel[j + a] *= d), (pos[j + a] += vel[j + a] * dt);
          const f = Math.max(0, life[k] / max[k]);
          for (let a = 0; a < 3; a++) col[j + a] = base[j + a] * f;
        }
        geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
      },
    };
  };
  const sparks = particles(700, 0.3);
  const fireworks = particles(2200, 1.0);
  const SPARK = new THREE.Color('#ffb04a'), DUST = new THREE.Color('#5a4a3a');
  const FW = ['#ffd27a', '#fff3d6', '#ffb347', '#8fd6a6', '#f5c56b'].map((c) => new THREE.Color(c).multiplyScalar(1.6));

  // ---------- ground ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), M.dirt);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const flat = (geo, m, y) => {
    const o = new THREE.Mesh(geo, m);
    o.rotation.x = -Math.PI / 2;
    o.position.y = y;
    o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const pit = flat(new THREE.PlaneGeometry(25, 17), M.pit, 0.01);
  const lawn = flat(new THREE.CircleGeometry(1, 72), M.grass, 0.02);
  const mounds = [[-17, -12, 3.2], [-20, -6, 2.4], [-13, -15, 2]].map(([x, z, s]) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(s, s * 0.9, 9).translate(0, (s * 0.9) / 2, 0), M.pit);
    m.position.set(x, 0, z);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  });

  const parts = [];
  const H = 3.3, base = 0.6;
  const y1 = base, y2 = base + H + 0.32;
  const layered = []; // objects that lift apart in the exploded view: [object, layer]
  const layer = (o, l) => (layered.push([o, l]), (o.userData.by = o.position.y), o);
  const solids = []; // what the blueprint is drawn from

  // ---------- foundations: the raft rises out of the dug ground ----------
  const found = layer(box(21, base, 13.5, M.concrete, 0, -base, 0), 0);
  found.userData.by = 0;
  solids.push(found);
  parts.push((p) => {
    const k = ease(seg(p, 0.13, 0.19));
    found.visible = k > 0.002;
    found.userData.by = -base * (1 - k);
    found.position.y = found.userData.by;
    const d = ease(seg(p, 0.1, 0.14));
    pit.scale.set(vis(pit, d), Math.max(0.001, d), 1);
    pit.visible = d > 0.002 && p < 0.76;
    mounds.forEach((m, i) => m.scale.setScalar(vis(m, back(seg(p, 0.11 + i * 0.01, 0.15 + i * 0.01)) * (1 - ease(seg(p, 0.66, 0.7))))));
  });

  // ---------- structure: columns rise, welded at the top ----------
  const colPos = [];
  for (const x of [-9.5, -4.75, 0, 4.75, 9.5]) for (const z of [-6.2, 6.2]) colPos.push([x, z]);
  const cols = colPos.map(([x, z], i) => [layer(box(0.38, H, 0.38, M.concrete, x, y1, z), 1), i, 0.2]);
  const cols2 = colPos.map(([x, z], i) => [layer(box(0.34, H, 0.34, M.concrete, x * 0.92, y2, z * 0.9), 3), i, 0.35]);
  const growing = [];
  for (const [c] of [...cols, ...cols2]) solids.push(c);
  parts.push((p) => {
    growing.length = 0;
    for (const [c, i, t0] of [...cols, ...cols2]) {
      const k = ease(seg(p, t0 + i * 0.005, t0 + 0.035 + i * 0.005));
      c.scale.y = vis(c, k);
      if (k > 0.02 && k < 0.985) growing.push(c);
    }
  });

  // ---------- scaffolding, two tiers, that grows with the frame and drops away before the garden ----------
  const scaffold = [0, 1].map((tier) => {
    const g = new THREE.Group();
    const h = tier ? H + 0.4 : H + base + 0.3, gy = tier ? y2 - 0.1 : 0;
    const pole = new THREE.BoxGeometry(0.07, h, 0.07).translate(0, h / 2, 0);
    const add = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      g.add(o);
      return o;
    };
    for (let x = -11.4; x <= 11.5; x += 2.85) for (const z of [-7.6, 7.6]) add(pole, M.scaffold, x, 0, z);
    for (let z = -4.75; z <= 4.8; z += 4.75) for (const x of [-11.4, 11.4]) add(pole, M.scaffold, x, 0, z);
    const railX = new THREE.BoxGeometry(22.9, 0.05, 0.05), railZ = new THREE.BoxGeometry(0.05, 0.05, 15.2);
    const plankX = new THREE.BoxGeometry(22.9, 0.06, 0.7);
    for (const y of [h * 0.5, h - 0.05]) {
      for (const z of [-7.6, 7.6]) add(railX, M.scaffold, 0, y, z), add(plankX, M.plank, 0, y - 0.08, z + (z < 0 ? 0.4 : -0.4));
      for (const x of [-11.4, 11.4]) add(railZ, M.scaffold, x, y, 0);
    }
    const brace = new THREE.BoxGeometry(0.05, Math.hypot(2.85, h * 0.5), 0.05);
    for (let x = -11.4 + 1.425; x < 11.4; x += 5.7) {
      const o = add(brace, M.scaffold, x, h * 0.25, 7.62);
      o.rotation.z = Math.atan2(2.85, h * 0.5);
    }
    g.position.y = gy;
    g.userData.gy = gy;
    scene.add(g);
    return g;
  });
  parts.push((p) => {
    scaffold.forEach((g, tier) => {
      const up = ease(seg(p, tier ? 0.35 : 0.21, tier ? 0.4 : 0.29));
      const down = inOut(seg(p, tier ? 0.52 : 0.535, tier ? 0.55 : 0.565));
      g.scale.y = Math.max(0.001, up);
      g.position.y = g.userData.gy - down * 14;
      g.visible = up > 0.002 && down < 0.99;
    });
  });

  // ---------- slab and roof: lifted by the crane ----------
  const slab1 = layer(box(22, 0.32, 14, M.slab, 0, y1 + H, 0), 2);
  const roof = layer(box(24, 0.42, 15.6, M.dark, 0, y2 + H, 0.4), 4);
  const soffit = layer(box(23.6, 0.06, 15.2, M.timber, 0, y2 + H - 0.06, 0.4), 4);
  solids.push(slab1, roof);
  const SLAB_F = slab1.position.clone(), ROOF_F = roof.position.clone();

  // crane: mast, jib, counterweight, a trolley that runs along the jib, cable and hook
  const crane = new THREE.Group();
  const MAST = new THREE.Vector3(17, 0, -12), JIB_Y = 27;
  {
    const add = (w, h, d, m, x, y, z) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z);
      o.castShadow = true;
      crane.add(o);
      return o;
    };
    add(0.8, JIB_Y + 1, 0.8, M.crane, 0, (JIB_Y + 1) / 2, 0);
    for (let y = 1.5; y < JIB_Y; y += 1.6) add(0.84, 0.06, 0.84, M.dark, 0, y, 0); // lattice rings
    add(32, 0.6, 0.6, M.crane, -11, JIB_Y, 0); // jib, reaching 27 m
    add(2.2, 1.5, 1.5, M.dark, 4.6, JIB_Y - 0.5, 0); // counterweight
    add(1.4, 1.2, 1.2, M.dark, 0, JIB_Y - 1.2, 0.9); // cab
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.4, 4), M.crane);
    tip.position.y = JIB_Y + 2;
    crane.add(tip);
  }
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), M.dark);
  const cable = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, -0.5, 0), M.dark);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), M.crane);
  crane.add(trolley, cable, hook);
  crane.position.copy(MAST);
  scene.add(crane);
  const STAGE_AT = new THREE.Vector3(6, 0, -19); // where loads wait on the ground
  const lift = (o, F, k) => {
    // rise off the ground, swing across high, lower into place, swaying a little until it settles
    const a = inOut(seg(k, 0, 0.3)), b = inOut(seg(k, 0.3, 0.7)), c = inOut(seg(k, 0.7, 1));
    const high = Math.max(F.y + 7, 17);
    o.position.set(STAGE_AT.x + (F.x - STAGE_AT.x) * b, STAGE_AT.y + (high - STAGE_AT.y) * a + (F.y - high) * c, STAGE_AT.z + (F.z - STAGE_AT.z) * b);
    o.rotation.y = (1 - inOut(k)) * 0.5 + Math.sin(k * 14) * 0.05 * (1 - k);
    return o.position.clone();
  };
  const aimCrane = (at, topY) => {
    const dx = at.x - MAST.x, dz = at.z - MAST.z, len = Math.min(26, Math.hypot(dx, dz));
    crane.rotation.y = Math.atan2(dz, -dx);
    trolley.position.set(-len, JIB_Y - 0.5, 0);
    const hy = topY + 1.2;
    cable.position.set(-len, JIB_Y - 0.7, 0);
    cable.scale.y = Math.max(0.1, JIB_Y - 0.7 - hy - 0.3);
    hook.position.set(-len, hy, 0);
  };
  parts.push((p) => {
    const ks = seg(p, 0.3, 0.355), kr = seg(p, 0.385, 0.44);
    const S = lift(slab1, SLAB_F, ks);
    const R = lift(roof, ROOF_F, kr);
    soffit.position.set(roof.position.x, roof.position.y - 0.06, roof.position.z);
    soffit.rotation.y = roof.rotation.y;
    slab1.visible = p > 0.25;
    roof.visible = soffit.visible = p > 0.33;
    if (p < 0.37) aimCrane(S, S.y + 0.32);
    else aimCrane(R, R.y + 0.42);
    if (p >= 0.44) {
      // after the roof: the hook winds up and the crane swings away
      crane.rotation.y += ease(seg(p, 0.44, 0.52)) * 1.2;
      cable.scale.y = Math.max(0.1, cable.scale.y * (1 - ease(seg(p, 0.44, 0.5))));
      hook.position.y = cable.position.y - cable.scale.y - 0.3;
    }
    const k = 1 - ease(seg(p, 0.12, 0.2)) + ease(seg(p, 0.53, 0.6));
    crane.position.y = -k * 34;
    crane.visible = k < 0.99;
  });

  // walls: a stone block, timber-clad upper side, warm interior back walls
  const stone = layer(box(4.2, H, 12.4, M.stone, -8.1, y1, 0), 1);
  const back1 = layer(box(16, H - 0.1, 0.25, M.warm, 1.9, y1, -5.9), 1);
  const back2 = layer(box(19, H - 0.1, 0.25, M.warm, 0, y2, -5.5), 3);
  const clad = layer(box(0.3, H, 11, M.timber, 9.1, y2, 0), 3);
  solids.push(stone, back1, back2, clad);
  parts.push((p) => {
    [[stone, 0.31], [back1, 0.32], [back2, 0.39], [clad, 0.4]].forEach(([w, a]) => (w.scale.y = vis(w, ease(seg(p, a, a + 0.04)))));
  });

  // ---------- glass: each pane flies in, turns into place and flashes as it seats ----------
  const panes = [];
  const addPane = (x, y, z, w, rotY, lv) => {
    const g = new THREE.PlaneGeometry(w, H - 0.15);
    g.translate(0, (H - 0.15) / 2, 0);
    const m = new THREE.Mesh(g, M.glass.clone());
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    scene.add(m);
    layer(m, lv ? 3 : 1);
    const mul = layer(box(0.08, H - 0.1, 0.08, M.dark, x + Math.cos(rotY) * (w / 2), y, z - Math.sin(rotY) * (w / 2)), lv ? 3 : 1);
    const n = new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY));
    panes.push({ m, mul, n, home: m.position.clone(), rotY, order: panes.length });
    solids.push(m);
  };
  for (let i = 0; i < 4; i++) addPane(-4.2 + i * 3.55 + 1.7, y1, 6.25, 3.5, 0, 0);
  for (let i = 0; i < 3; i++) addPane(9.6, y1, 4.2 - i * 4.1 - 2, 4.0, Math.PI / 2, 0);
  for (let i = 0; i < 5; i++) addPane(-8.6 + i * 3.6 + 1.8, y2, 5.6, 3.55, 0, 1);
  parts.push((p) => {
    for (const P of panes) {
      const a = 0.445 + P.order * 0.0055, b = a + 0.03;
      const k = seg(p, a, b), off = 1 - back(k);
      P.m.position.set(P.home.x + P.n.x * off * 16, P.m.position.y + off * 5, P.home.z + P.n.z * off * 16);
      P.m.rotation.y = P.rotY + off * 1.6;
      P.m.material.opacity = 0.42 * Math.min(1, k * 2.5);
      P.m.visible = k > 0.001;
      const fl = seg(p, b - 0.004, b + 0.02);
      P.m.material.emissiveIntensity = fl > 0 && fl < 1 ? 1.6 * (1 - fl) : 0;
      P.mul.scale.y = vis(P.mul, ease(seg(p, a + 0.015, b + 0.005)));
    }
  });
  // ---------- fit-out: partitions rise, then every room is furnished, piece by piece ----------
  const F = {
    sofa: std('#e6dac4', 0.95),
    cushion: std('#7a1f2b', 0.9),
    teal: std('#2f6f7a', 0.9),
    wood: std('#6b4630', 0.6),
    oak: std('#b88a5e', 0.6),
    white: std('#f4f1ea', 0.5),
    black: std('#1d1d1f', 0.4, 0.2),
    duvet: std('#f6f2ea', 0.95),
    head: std('#8a6a52', 0.9),
    rug: std('#d8c6a2', 1),
    rugB: std('#7a1f2b', 1),
    brass: std('#c9a45c', 0.3, 1),
    tub: std('#fbfbf9', 0.2),
    mirror: std('#dfe6ea', 0.05, 1),
    screen: std('#0d1117', 0.2, 0, { emissive: '#3f78b8', emissiveIntensity: 0 }),
    glow: std('#fff4dc', 0.3, 0, { emissive: '#ffcf8a', emissiveIntensity: 0 }),
  };
  const fit = [];
  let fitN = 0;
  const piece = (w, h, d, m, x, y, z, lv, t0) => {
    const o = layer(box(w, h, d, m, x, y, z), lv);
    fit.push([o, t0 ?? 0.455 + fitN++ * 0.0011]);
    return o;
  };
  // partitions: a media wall downstairs; upstairs two bedrooms, a bathroom and a lounge, with doorways
  piece(0.15, H - 0.1, 8.0, M.warm, 0.9, y1, -1.8, 1, 0.425);
  for (const x of [-3, 3.4]) piece(0.15, H - 0.1, 6.9, M.warm, x, y2, -1.95, 3, 0.43), piece(0.15, H - 0.1, 2.5, M.warm, x, y2, 3.75, 3, 0.43);
  piece(2.4, H - 0.1, 0.15, M.warm, -1.8, y2, 0, 3, 0.435);
  piece(2.8, H - 0.1, 0.15, M.warm, 2.0, y2, 0, 3, 0.435);
  // living room: rug, sofa facing the TV wall, armchair, coffee table, lamp, plant
  piece(4.4, 0.015, 4.8, F.rugB, 3.4, y1, -0.5, 1);
  piece(4.0, 0.02, 4.4, F.rug, 3.4, y1, -0.5, 1);
  piece(0.95, 0.42, 3.2, F.sofa, 5.3, y1, -0.5, 1);
  piece(0.25, 0.85, 3.2, F.sofa, 5.8, y1, -0.5, 1);
  for (const z of [-2.2, 1.2]) piece(0.95, 0.6, 0.22, F.sofa, 5.3, y1, z, 1);
  for (const z of [-1.4, 0.4]) piece(0.2, 0.4, 0.5, F.cushion, 5.55, y1 + 0.42, z, 1);
  piece(0.85, 0.42, 0.85, F.sofa, 3.3, y1, 2.6, 1);
  piece(0.85, 0.8, 0.2, F.sofa, 3.3, y1, 3.0, 1);
  piece(0.8, 0.38, 1.4, F.wood, 3.4, y1, -0.5, 1);
  piece(0.45, 0.45, 2.4, F.wood, 1.25, y1, -0.5, 1);
  piece(0.06, 0.9, 1.7, F.screen, 1.05, y1 + 1.0, -0.5, 1);
  piece(0.05, 1.5, 0.05, F.brass, 7.8, y1, -4.5, 1);
  piece(0.45, 0.35, 0.45, F.glow, 7.8, y1 + 1.5, -4.5, 1);
  piece(0.5, 0.5, 0.5, F.wood, 8.6, y1, 1.6, 1);
  piece(0.9, 1.0, 0.9, M.leaf, 8.6, y1 + 0.5, 1.6, 1);
  // kitchen and dining
  piece(5.6, 0.88, 0.65, F.white, -3, y1, -5.35, 1);
  piece(5.6, 0.05, 0.67, F.black, -3, y1 + 0.88, -5.35, 1);
  piece(5.6, 0.8, 0.38, F.white, -3, y1 + 1.8, -5.5, 1);
  piece(2.8, 0.9, 1.0, F.wood, -3, y1, -2.8, 1);
  piece(3.0, 0.05, 1.1, F.white, -3, y1 + 0.9, -2.8, 1);
  for (const x of [-4, -3, -2]) piece(0.4, 0.7, 0.4, F.black, x, y1, -1.95, 1);
  piece(2.8, 0.06, 1.1, F.oak, -3, y1 + 0.72, 2.4, 1);
  for (const x of [-4.2, -1.8]) piece(0.1, 0.72, 0.9, F.oak, x, y1, 2.4, 1);
  for (const x of [-4, -3, -2]) for (const [z, bz] of [[1.6, 1.4], [3.2, 3.4]]) piece(0.45, 0.46, 0.45, F.sofa, x, y1, z, 1), piece(0.45, 0.5, 0.06, F.sofa, x, y1 + 0.46, bz, 1);
  for (const x of [-4, -3, -2]) piece(0.02, 0.85, 0.02, F.black, x, y1 + 2.4, 2.4, 1), piece(0.32, 0.26, 0.32, F.glow, x, y1 + 2.15, 2.4, 1);
  // master bedroom
  piece(3.2, 0.02, 3.4, F.rugB, 6.3, y2, -2.0, 3);
  piece(2.1, 0.35, 2.3, F.wood, 6.3, y2, -2.6, 3);
  piece(2.0, 0.25, 2.2, F.duvet, 6.3, y2 + 0.35, -2.6, 3);
  piece(2.05, 0.06, 0.6, F.cushion, 6.3, y2 + 0.6, -1.8, 3);
  piece(2.4, 1.3, 0.15, F.head, 6.3, y2, -3.85, 3);
  for (const x of [5.85, 6.75]) piece(0.7, 0.18, 0.4, F.duvet, x, y2 + 0.6, -3.4, 3);
  for (const x of [4.75, 7.85]) piece(0.5, 0.5, 0.45, F.wood, x, y2, -3.5, 3), piece(0.25, 0.3, 0.25, F.glow, x, y2 + 0.5, -3.5, 3);
  piece(1.6, 0.45, 0.45, F.cushion, 6.3, y2, -0.9, 3);
  piece(0.6, 2.3, 2.4, F.wood, 8.55, y2, 2.4, 3);
  // second bedroom with a desk
  piece(2.6, 0.02, 2.4, F.rug, -6.2, y2, -1.8, 3);
  piece(1.9, 0.35, 2.1, F.wood, -6.2, y2, -2.7, 3);
  piece(1.8, 0.25, 2.0, F.duvet, -6.2, y2 + 0.35, -2.7, 3);
  piece(1.85, 0.06, 0.55, F.teal, -6.2, y2 + 0.6, -2.0, 3);
  piece(2.2, 1.2, 0.15, F.head, -6.2, y2, -3.85, 3);
  for (const x of [-6.6, -5.8]) piece(0.65, 0.18, 0.38, F.duvet, x, y2 + 0.6, -3.45, 3);
  piece(0.5, 0.5, 0.45, F.wood, -7.6, y2, -3.5, 3);
  piece(1.4, 0.75, 0.6, F.oak, -8.0, y2, 2.6, 3);
  piece(0.45, 0.46, 0.45, F.black, -8.0, y2, 1.9, 3);
  // bathroom: freestanding tub, vanity and mirror
  piece(1.8, 0.55, 0.85, F.tub, 0.2, y2, -4.6, 3);
  piece(1.6, 0.85, 0.5, F.wood, -1.6, y2, -0.4, 3);
  piece(1.6, 0.05, 0.52, F.tub, -1.6, y2 + 0.85, -0.4, 3);
  piece(1.2, 0.9, 0.03, F.mirror, -1.6, y2 + 1.2, -0.12, 3);
  // upstairs lounge
  for (const x of [-1.2, 1.6]) piece(0.8, 0.42, 0.8, F.sofa, x, y2, 3.2, 3), piece(0.8, 0.75, 0.18, F.sofa, x, y2, 2.75, 3);
  piece(0.5, 0.5, 0.5, F.oak, 0.2, y2, 3.2, 3);
  piece(0.7, 1.1, 0.7, M.leaf, 2.8, y2, 4.6, 3);
  parts.push((p) => {
    for (const [o, t0] of fit) o.scale.setScalar(vis(o, back(seg(p, t0, t0 + 0.02))));
    const on = (a) => ease(seg(p, a, a + 0.025));
    F.glow.emissiveIntensity = 2.6 * on(0.9);
    F.screen.emissiveIntensity = 1.2 * on(0.91);
  });

  // timber fins on the upper floor, one after another
  const fins = [];
  for (let i = 0; i < 12; i++) fins.push(layer(box(0.1, H, 0.32, M.timber, 3.2 + i * 0.5, y2, 5.85), 3));
  parts.push((p) => {
    const k = seg(p, 0.5, 0.545);
    fins.forEach((f, i) => (f.scale.y = vis(f, back(clamp01(k * 12 - i)))));
  });

  // ---------- garden: the lawn spreads, the pool fills, trees spring up, the drive is laid ----------
  const POOL = new THREE.Vector3(1, 0, 11.2);
  const rims = [[16, 1.3, 0, 2.45], [16, 1.3, 0, -2.45], [1.5, 3.6, -7.25, 0], [1.5, 3.6, 7.25, 0]].map(([w, d, dx, dz]) => box(w, 0.4, d, M.stone, POOL.x + dx, 0, POOL.z + dz));
  const basin = box(13, 0.02, 3.6, M.tile, POOL.x, 0.01, POOL.z);
  const water = box(13, 0.02, 3.6, M.water, POOL.x, 0.02, POOL.z);
  // the drive comes in from the east and ends in a parking court with three marked bays
  const drive = box(40, 0.04, 4.4, M.drive, 44, 0, 9.6);
  const court = box(13.4, 0.05, 13, M.drive, 18.8, 0, 1.2);
  const bayLines = [12.6, 15.8, 19, 22.2].map((x) => box(0.12, 0.012, 5.4, M.paint, x + 0.2, 0.05, 4.5));
  const stopLine = box(9.8, 0.012, 0.12, M.paint, 17.4, 0.05, 1.8);
  const trees = [];
  for (const [x, z, s] of [[-15, -4, 1.2], [-14, 6, 1], [15, -7, 1.3], [-6, -12, 1.1], [8, -12.5, 1.2], [-12.5, 13, 0.8], [-19, 1, 1.15], [27, -3, 1], [27, 15, 0.9], ...[-9, -5.8, -2.6, 0.6, 3.8, 7, 10.2].flatMap((x) => [[x, -22, 0.55], [x + 1.6, -26, 0.5]])]) {
    const tr = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 2.4, 8), M.trunk);
    trunk.position.y = 1.2;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1), M.leaf);
    crown.position.y = 3.2;
    crown.scale.set(1, 1.25, 1);
    for (const o of [trunk, crown]) (o.castShadow = o.receiveShadow = true), tr.add(o);
    tr.position.set(x, 0, z);
    tr.userData.s = s;
    scene.add(tr);
    trees.push(tr);
  }
  const hedge = box(18, 0.9, 0.9, M.leaf, 1, 0, 15.6);
  parts.push((p) => {
    lawn.scale.setScalar(vis(lawn, 70 * inOut(seg(p, 0.68, 0.75))));
    rims.forEach((r, i) => (r.scale.y = vis(r, back(seg(p, 0.69 + i * 0.006, 0.715 + i * 0.006)))));
    basin.visible = p > 0.69;
    const w = inOut(seg(p, 0.715, 0.765));
    water.visible = w > 0.002;
    water.position.y = 0.02 + w * 0.34;
    drive.scale.x = vis(drive, ease(seg(p, 0.72, 0.77)));
    court.scale.z = vis(court, ease(seg(p, 0.73, 0.77)));
    [...bayLines, stopLine].forEach((l, i) => (l.visible = p > 0.765 + i * 0.003));
    trees.forEach((tr, i) => tr.scale.setScalar(vis(tr, back(seg(p, 0.71 + i * 0.008, 0.75 + i * 0.008)) * tr.userData.s)));
    hedge.scale.set(vis(hedge, ease(seg(p, 0.75, 0.79))), Math.max(0.001, back(seg(p, 0.75, 0.79))), 1);
  });

  // ---------- a full-size tennis court with floodlights, to the west ----------
  const T = {
    surface: std('#2f5f8a', 0.7),
    runoff: std('#4f7d5a', 0.8),
    line: std('#f4f4f0', 0.6),
    post: std('#20302a', 0.5, 0.4),
    net: std('#151515', 0.8, 0, { transparent: true, opacity: 0.55 }),
    fence: std('#1f4a36', 0.7, 0, { transparent: true, opacity: 0.22, depthWrite: false }),
    flood: std('#f0f0ea', 0.3, 0, { emissive: '#fff6e0', emissiveIntensity: 0 }),
  };
  const tennis = new THREE.Group();
  tennis.position.set(-36, 0, 4);
  scene.add(tennis);
  {
    const c = (w, h, d, m, x, y, z) => box(w, h, d, m, x, y, z, tennis);
    c(20, 0.04, 38, T.runoff, 0, 0, 0);
    c(10.97, 0.045, 23.77, T.surface, 0, 0, 0);
    const L = (w, d, x, z) => (c(w, 0.012, d, T.line, x, 0.046, z).castShadow = false);
    for (const z of [-11.885, 11.885]) L(10.97, 0.08, 0, z), L(0.08, 0.3, 0, z * 0.988);
    for (const x of [-5.485, 5.485, -4.115, 4.115]) L(0.08, 23.77, x, 0);
    for (const z of [-6.4, 6.4]) L(8.23, 0.08, 0, z);
    L(0.08, 12.8, 0, 0);
    for (const x of [-6.4, 6.4]) c(0.1, 1.07, 0.1, T.post, x, 0, 0);
    c(12.8, 0.92, 0.03, T.net, 0, 0.05, 0);
    c(12.8, 0.07, 0.05, T.line, 0, 0.92, 0);
    for (const z of [-19, 19]) c(20, 3.2, 0.05, T.fence, 0, 0, z);
    for (const x of [-10, 10]) c(0.05, 3.2, 38, T.fence, x, 0, 0);
    for (let x = -10; x <= 10; x += 4) for (const z of [-19, 19]) c(0.08, 3.2, 0.08, T.post, x, 0, z);
    for (let z = -19; z <= 19; z += 4.75) for (const x of [-10, 10]) c(0.08, 3.2, 0.08, T.post, x, 0, z);
    for (const x of [-10.6, 10.6]) for (const z of [-11, 11]) {
      c(0.16, 8, 0.16, T.post, x, 0, z);
      c(0.9, 0.3, 0.55, T.flood, x - Math.sign(x) * 0.45, 7.9, z);
    }
    for (const x of [-8.2, 8.2]) c(0.45, 0.45, 1.8, F.oak, x, 0, 0);
  }
  const courtLights = [-5, 12].map((z) => {
    const l = new THREE.PointLight('#fff6e0', 0, 34, 1.6);
    l.position.set(-36, 9, z);
    scene.add(l);
    return l;
  });

  // ---------- a children's playground, to the east: swings, a slide tower, a seesaw, a sandpit ----------
  const P = { rubber: std('#c8694a', 0.95), yellow: std('#e8b23a', 0.5), teal: std('#2f8a8f', 0.5), coral: std('#e06a55', 0.5), sand: std('#e3cf9c', 1), chain: std('#8d8d8d', 0.4, 0.8) };
  const play = new THREE.Group();
  play.position.set(36, 0, -9);
  scene.add(play);
  const swings = [];
  let seesaw;
  {
    const c = (w, h, d, m, x, y, z, parent = play) => box(w, h, d, m, x, y, z, parent);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(7.5, 48), P.rubber);
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.035;
    pad.receiveShadow = true;
    play.add(pad);
    // swing set: A-frame legs, a top bar, two swings that keep moving
    for (const x of [-6, -1]) for (const s of [-1, 1]) {
      const leg = c(0.12, 2.75, 0.12, P.yellow, x, 0, -2.2 + s * 0.45);
      leg.rotation.x = s * 0.17;
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.3, 10), P.teal);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(-3.5, 2.68, -2.2);
    bar.castShadow = true;
    play.add(bar);
    for (const x of [-4.6, -2.4]) {
      const g = new THREE.Group();
      g.position.set(x, 2.66, -2.2);
      for (const dx of [-0.24, 0.24]) c(0.025, 1.95, 0.025, P.chain, dx, -1.95, 0, g);
      c(0.56, 0.05, 0.24, P.coral, 0, -2.0, 0, g);
      play.add(g);
      swings.push(g);
    }
    // slide tower: four posts, a deck, a little roof, a ladder and the slide
    for (const x of [1.8, 3.2]) for (const z of [-3, -1.6]) c(0.12, 2.5, 0.12, P.teal, x, 0, z);
    c(1.6, 0.1, 1.6, P.yellow, 2.5, 1.45, -2.3);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.0, 4), P.coral);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(2.5, 3.0, -2.3);
    roof.castShadow = true;
    play.add(roof);
    for (const x of [2.15, 2.85]) c(0.06, 1.6, 0.06, P.yellow, x, 0, -3.35);
    for (let y = 0.3; y < 1.5; y += 0.3) c(0.76, 0.05, 0.05, P.yellow, 2.5, y, -3.35);
    const slide = c(0.62, 0.06, 3.4, P.coral, 2.5, 0, 0);
    slide.geometry.translate(0, 0, 1.7);
    slide.position.set(2.5, 1.5, -1.5);
    slide.rotation.x = Math.atan2(1.3, 3.1);
    for (const dx of [-0.32, 0.32]) {
      const rail = c(0.05, 0.18, 3.4, P.coral, 2.5 + dx, 0, 0);
      rail.geometry.translate(0, 0, 1.7);
      rail.position.set(2.5 + dx, 1.52, -1.5);
      rail.rotation.x = slide.rotation.x;
    }
    // seesaw
    c(0.3, 0.45, 0.3, P.yellow, -3, 0, 3.5);
    seesaw = new THREE.Group();
    seesaw.position.set(-3, 0.5, 3.5);
    c(3.8, 0.08, 0.3, P.teal, 0, 0, 0, seesaw);
    for (const x of [-1.6, 1.6]) c(0.06, 0.35, 0.4, P.yellow, x, 0.08, 0, seesaw);
    play.add(seesaw);
    // sandpit with a wooden frame
    for (const [w, d, x, z] of [[2.6, 0.12, 3, 2.3], [2.6, 0.12, 3, 4.7], [0.12, 2.4, 1.76, 3.5], [0.12, 2.4, 4.24, 3.5]]) c(w, 0.3, d, F.oak, x, 0, z);
    c(2.36, 0.22, 2.28, P.sand, 3, 0, 3.5);
    c(1.8, 0.45, 0.45, F.oak, 0, 0, 6.2); // a bench for the parents
  }

  // ---------- fire pit lounge beside the pool ----------
  const pitG = new THREE.Group();
  pitG.position.set(-15, 0, 21);
  scene.add(pitG);
  const fireMat = std('#ff9a3c', 0.8, 0, { emissive: '#ff7a1a', emissiveIntensity: 0.4 });
  {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.45, 24), M.stone);
    ring.position.y = 0.225;
    ring.castShadow = ring.receiveShadow = true;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.47, 24), fireMat);
    core.position.y = 0.235;
    pitG.add(ring, core);
    const deck = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), M.stone);
    deck.rotation.x = -Math.PI / 2;
    deck.position.y = 0.04;
    deck.receiveShadow = true;
    pitG.add(deck);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4, ch = new THREE.Group();
      box(0.8, 0.38, 0.8, F.sofa, 0, 0, 0, ch);
      box(0.8, 0.7, 0.16, F.sofa, 0, 0, 0.36, ch);
      box(0.3, 0.12, 0.3, F.cushion, 0, 0.38, 0.05, ch);
      ch.position.set(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6);
      ch.rotation.y = -a - Math.PI / 2;
      pitG.add(ch);
    }
  }
  const fireLight = new THREE.PointLight('#ff8a3a', 0, 12, 2);
  fireLight.position.set(-15, 1.2, 21);
  scene.add(fireLight);

  parts.push((p) => {
    const tk = back(seg(p, 0.735, 0.77)), pk = back(seg(p, 0.745, 0.78)), fk = back(seg(p, 0.755, 0.79));
    tennis.scale.setScalar(vis(tennis, tk));
    play.scale.setScalar(vis(play, pk));
    pitG.scale.setScalar(vis(pitG, fk));
    const tm = performance.now() / 1000;
    swings.forEach((g, i) => (g.rotation.x = Math.sin(tm * 1.7 + i * 1.3) * 0.38));
    seesaw.rotation.z = Math.sin(tm * 1.1) * 0.2;
    const on = (a) => ease(seg(p, a, a + 0.025));
    T.flood.emissiveIntensity = 3 * on(0.93);
    courtLights.forEach((l) => (l.intensity = 70 * on(0.93)));
    const flick = 0.85 + 0.15 * Math.sin(tm * 13) * Math.sin(tm * 7.3);
    fireMat.emissiveIntensity = 0.4 + 2.2 * on(0.86) * flick;
    fireLight.intensity = 26 * on(0.86) * flick;
  });

  // garden lamps, and lamps along the drive
  const lamps = [];
  for (const [x, z] of [[-6.5, 8.6], [8.5, 8.6], [-9, 14.2], [11, 14.2], [-12, 0], [11.5, -1.5], [30, 7], [40, 7], [50, 7], [25.5, 0]]) {
    lamps.push(box(0.08, 1.1, 0.08, M.dark, x, 0, z), box(0.22, 0.2, 0.22, M.lamp, x, 1.1, z));
  }
  // phones get fewer real lights (each one costs every pixel); the glowing lamp heads and windows still show
  const lampSpots = [[-6.5, 8.6], [8.5, 8.6], [-12, 0], [25.5, 0], [36, 7]];
  const lampLights = (phone ? lampSpots.slice(0, 2) : lampSpots).map(([x, z]) => {
    const l = new THREE.PointLight('#ffc477', 0, 11, 2);
    l.position.set(x, 1.4, z);
    scene.add(l);
    return l;
  });
  const roomSpots = phone ? [[1, y1 + 2.2, 0], [0, y2 + 2.2, 0]] : [[-2, y1 + 2.2, 0], [4, y1 + 2.2, 0], [-4, y2 + 2.2, 0], [4, y2 + 2.2, 0]];
  const roomLights = roomSpots.map((q) => {
    const l = new THREE.PointLight('#ffcf96', 0, phone ? 18 : 14, 2);
    l.position.set(...q);
    scene.add(l);
    return l;
  });
  const poolLight = new THREE.PointLight('#3fd0e6', 0, 12, 2);
  poolLight.position.set(POOL.x, 0.6, POOL.z);
  scene.add(poolLight);
  // the lamps, floodlights, rooms, fire and pool light only exist from the golden hour on:
  // every light in the scene costs every pixel, even when it is turned down to 0
  const nightLights = [...courtLights, fireLight, ...lampLights, ...roomLights, poolLight];
  parts.push((p) => lamps.forEach((o) => (o.visible = p > 0.76)));

  // ---------- the limousine: long bonnet, tall chrome grille, two-tone paint, coach doors ----------
  // it sweeps up the drive at first light, turns into the middle bay and comes to rest
  const car = new THREE.Group();
  {
    const add = (geo, m, x, y, z) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      car.add(o);
      return o;
    };
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    // the car faces -x: front at x = -2.9, rear at x = +2.9
    add(B(5.8, 0.55, 2.05), M.carLow, 0, 0.62, 0); // lower body, midnight blue
    add(B(2.5, 0.22, 2.0), M.carLow, -1.6, 1.0, 0); // long bonnet
    add(B(3.1, 0.18, 2.02), M.carTop, 1.0, 0.98, 0); // silver shoulder of the cabin
    add(B(2.6, 0.58, 1.86), M.carGlass, 1.0, 1.36, 0); // glasshouse
    add(B(2.7, 0.08, 1.9), M.carTop, 1.0, 1.69, 0); // roof, silver
    add(B(0.1, 0.62, 0.78), M.chrome, -2.92, 0.84, 0); // the tall grille
    add(B(0.06, 0.1, 0.06), M.chrome, -2.84, 1.2, 0); // bonnet mascot
    add(B(5.82, 0.03, 2.07), M.chrome, 0, 0.9, 0); // coachline
    for (const z of [-0.72, 0.72]) {
      add(B(0.05, 0.16, 0.34), M.head, -2.92, 0.86, z);
      add(B(0.05, 0.22, 0.34), M.tail, 2.91, 0.78, z);
    }
    car.userData.wheels = [];
    for (const x of [-1.85, 1.75]) for (const z of [-1.0, 1.0]) {
      const wh = add(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 22), M.tyre, x, 0.42, z);
      wh.rotation.x = Math.PI / 2;
      const hub = add(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 16), M.chrome, x, 0.42, z);
      hub.rotation.x = Math.PI / 2;
      car.userData.wheels.push(wh, hub);
    }
    car.userData.beams = [-0.72, 0.72].map((z) => {
      const s = new THREE.SpotLight('#fff1cf', 0, 32, 0.42, 0.5, 1.6);
      s.position.set(-2.95, 0.86, z);
      s.target.position.set(-14, 0, z * 1.4);
      car.add(s, s.target);
      return s;
    });
  }
  scene.add(car);
  nightLights.push(...car.userData.beams);
  let nightOn = true;
  const setNight = (on) => {
    if (on === nightOn) return;
    nightOn = on;
    for (const l of nightLights) l.visible = on;
  };
  // path: in along the drive, round the back of the court, and nose-first into the middle bay
  const route = new THREE.CatmullRomCurve3([[72, 9.6], [44, 9.6], [30, 8.4], [24.6, 1.5], [21.5, -3.4], [18, -1.6], [17.6, 2.2], [17.6, 4.6]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const here = new THREE.Vector3();
  parts.push((p) => {
    const k = inOut(seg(p, 0.905, 0.975));
    route.getPoint(k, here);
    car.position.copy(here);
    const d = route.getTangent(Math.min(0.999, k));
    car.rotation.y = Math.atan2(d.z, -d.x);
    car.userData.wheels.forEach((w) => (w.rotation.y = -route.getLength() * k / 0.42));
    car.visible = p > 0.9;
    const on = seg(p, 0.9, 0.915);
    M.head.emissiveIntensity = 3 * on;
    M.tail.emissiveIntensity = 2 * on * (k > 0.97 ? 1.8 : 1); // brake lights as it stops
    car.userData.beams.forEach((b) => (b.intensity = 70 * on));
  });

  // ---------- sky: clouds, stars and the sun's arc ----------
  const clouds = [];
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(rnd(2.2, 3.8), 12, 8), M.cloud);
      s.position.set(rnd(-4, 4), rnd(-0.6, 0.8), rnd(-2, 2));
      s.scale.set(1.4, 0.55, 1);
      c.add(s);
    }
    c.userData = { x: rnd(-110, 110), y: rnd(36, 50), z: rnd(-130, -60), v: rnd(0.6, 1.2) };
    c.scale.setScalar(rnd(1.6, 2.4));
    scene.add(c);
    clouds.push(c);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 1500 }, (_, i) => (i % 3 === 1 ? 40 + Math.random() * 90 : (Math.random() - 0.5) * 420)), 3)),
    new THREE.PointsMaterial({ color: '#f3efe4', size: 0.6, map: dot, transparent: true, opacity: 0, fog: false, depthWrite: false }),
  );
  scene.add(stars);
  const SUN_DAY = new THREE.Vector3(-22, 34, 26), SUN_LOW = new THREE.Vector3(46, 5, 6);
  const fac = { b: 0, g: 0, n: 0 };
  parts.push((p) => {
    const b = 1 - ease(seg(p, 0.08, 0.16)), g = inOut(seg(p, 0.79, 0.88)), n = inOut(seg(p, 0.87, 0.95));
    Object.assign(fac, { b, g, n });
    scene.background.copy(DAY).lerp(GOLD, g).lerp(NIGHT, n).lerp(BLUE, b);
    scene.fog.color.copy(scene.background);
    M.dirt.color.copy(DIRT).lerp(SHEET, b);
    hemi.intensity = (1.6 - n * 1.38) * (1 - b * 0.55) * (1 - g * 0.3);
    hemi.color.set('#fff7ea').lerp(new THREE.Color('#ffd7a8'), g);
    // the sun races across in the golden hour: long shadows sweep the lawn
    sun.position.copy(SUN_DAY).lerp(SUN_LOW, inOut(seg(p, 0.79, 0.9)));
    sun.color.set('#fff1dc').lerp(new THREE.Color('#ff9f5a'), g).lerp(new THREE.Color('#9fb2ff'), n);
    sun.intensity = (3.2 + g * 0.6) * (1 - n) * (1 - b * 0.6) + 0.12;
    renderer.toneMappingExposure = 1 + n * 0.2;
    stars.material.opacity = Math.max(n, b * 0.7) * 0.95;
    M.cloud.opacity = 0.85 * ease(seg(p, 0.7, 0.8)) * (1 - n * 0.75);
    const on = (a) => ease(seg(p, a, a + 0.025));
    M.warm.emissiveIntensity = 1.5 * on(0.9);
    roomLights.forEach((l, i) => (l.intensity = 42 * on(0.9 + i * 0.012)));
    M.water.emissiveIntensity = 1.1 * on(0.925);
    poolLight.intensity = 30 * on(0.925);
    M.lamp.emissiveIntensity = 3 * on(0.94);
    lampLights.forEach((l) => (l.intensity = 12 * on(0.94)));
  });

  // ---------- the blueprint: every part drawn in light lines on a navy sheet first ----------
  const bpMat = new THREE.LineBasicMaterial({ color: '#8fd8ff', transparent: true, opacity: 0, fog: false, depthWrite: false });
  const bp = solids.map((m, i) => {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), bpMat);
    e.position.copy(m.position);
    if (m === found) e.position.y = 0;
    e.rotation.copy(m.rotation);
    e.userData.n = e.geometry.attributes.position.count;
    e.userData.i = i / solids.length;
    scene.add(e);
    return e;
  });
  const grid = new THREE.GridHelper(160, 80, '#5bb4e6', '#21506e');
  grid.material.transparent = true;
  grid.material.depthWrite = false;
  grid.position.y = 0.03;
  scene.add(grid);
  parts.push((p) => {
    const fade = 1 - ease(seg(p, 0.11, 0.2));
    bpMat.opacity = 0.95 * ease(seg(p, 0, 0.02)) * fade;
    grid.material.opacity = 0.55 * fade;
    grid.visible = fade > 0.002;
    for (const e of bp) {
      const k = seg(p, 0.004 + e.userData.i * 0.06, 0.03 + e.userData.i * 0.06);
      e.geometry.setDrawRange(0, Math.floor((e.userData.n * k) / 2) * 2);
      e.visible = fade > 0.002 && k > 0;
    }
  });

  // ---------- the exploded view: the layers part, labelled, and close again ----------
  const LIFT = [-1.6, 0, 3.2, 6.4, 10.5];
  const labels = [0, 1, 2, 3, 4].map((l) => {
    const el = document.createElement('div');
    el.className = 'bl';
    el.innerHTML = `<i></i><span data-t="build.l${l}">${t('build.l' + l)}</span>`;
    return el;
  });
  const anchors = [[10.6, 0.3, 6.8], [10.2, y1 + 1.6, 6.4], [11, y1 + H + 0.16, 7], [10, y2 + 1.6, 5.8], [12, y2 + H + 0.2, 8.2]].map((a) => new THREE.Vector3(...a));
  let ex = 0;
  const exploded = (p) => {
    ex = inOut(seg(p, 0.565, 0.61)) * (1 - inOut(seg(p, 0.645, 0.685)));
    for (const [o, l] of layered) o.position.y += ex * LIFT[l];
  };

  // ---------- camera: from straight above the plan, down and around, to a low shot of the parked car ----------
  const camPath = new THREE.CatmullRomCurve3(
    [[0.01, 84, 7], [-36, 42, 46], [-44, 15, 40], [-28, 22, 52], [10, 11, 54], [40, 22, 40], [34, 52, 70], [32, 7, 40], [-2, 9, 48]].map((a) => new THREE.Vector3(...a)),
    false, 'centripetal',
  );
  const lookPath = new THREE.CatmullRomCurve3(
    [[0, 0, 0], [0, 1, 1], [0, 3, 0], [0, 5, -2], [0, 3.5, 2], [0, 6.5, 0], [-2, 0, 4], [5, 3, 4], [9, 3.4, 3]].map((a) => new THREE.Vector3(...a)),
    false, 'centripetal',
  );
  const look = new THREE.Vector3();
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  section.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = section.querySelector('.build-stick').getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / r.width - 0.5;
    mouse.y = (e.clientY - r.top) / r.height - 0.5;
  });
  const placeCam = (p) => {
    camPath.getPoint(p, camera.position);
    lookPath.getPoint(p, look);
    camera.position.x += mouse.sx * 6;
    camera.position.y -= mouse.sy * 3.5;
    camera.lookAt(look);
  };

  // ---------- HUD: day counter and progress ----------
  const hud = document.createElement('div');
  hud.className = 'bh';
  hud.innerHTML = `<span class="bh-l" data-t="build.day">${t('build.day')}</span><b class="bh-n">001</b><span class="bh-of">/ 540</span><i class="bh-bar"><i></i></i>`;
  const hudN = hud.querySelector('.bh-n'), hudBar = hud.querySelector('.bh-bar i');
  const steps = [...section.querySelectorAll('[data-step]')];

  // ---------- the loop ----------
  let p = -1, target = 0, w = 0, h = 0, slow = 0, cur = -1, visible = false, raf = 0, last = performance.now(), time = 0, nextBurst = 0;
  const size = () => {
    const b = host.getBoundingClientRect();
    const W = Math.max(200, Math.round(b.width)), Hh = Math.max(200, Math.round(b.height));
    if (W === w && Hh === h) return;
    w = W;
    h = Hh;
    renderer.setSize(W, Hh, false);
    camera.aspect = W / Hh;
    const asp = W / Hh; // narrow screens: widen the view so the whole house still fits across
    camera.fov = asp >= 1.6 ? 32 : Math.min(78, (2 * Math.atan((Math.tan((16 * Math.PI) / 180) * 1.36) / asp) * 180) / Math.PI);
    camera.updateProjectionMatrix();
  };
  const readScroll = () => {
    const r = section.getBoundingClientRect();
    target = clamp01(-r.top / Math.max(1, r.height - innerHeight));
  };
  const burst = () => {
    const x = rnd(-12, 14), y = rnd(12, 18), z = rnd(-16, -6);
    const c = FW[(Math.random() * FW.length) | 0], c2 = FW[(Math.random() * FW.length) | 0];
    const sp = rnd(5, 7.5);
    for (let i = 0; i < 150; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), v = sp * (0.85 + Math.random() * 0.15);
      fireworks.spawn(x, y, z, Math.cos(a) * s * v, u * v, Math.sin(a) * s * v, rnd(1.4, 2.3), i % 3 ? c : c2);
    }
    for (let i = 0; i < 18; i++) fireworks.spawn(x, y - i * 0.9, z, 0, -1, 0, 0.3 + i * 0.02, c); // the rocket's trail
  };
  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    readScroll();
    size();
    p = p < 0 || calm ? target : Math.abs(target - p) < 0.00005 ? target : p + (target - p) * (1 - Math.exp(-dt * 7));
    // a slow computer gets a slightly softer picture instead of a stutter
    slow = slow * 0.95 + (dt > 0.024 ? 0.05 : 0);
    if (slow > 0.6 && dpr > 0.7) {
      dpr = Math.max(0.7, dpr - 0.2);
      renderer.setPixelRatio(dpr);
      w = 0;
      size();
      slow = 0;
    }
    setNight(p > 0.84);
    mouse.sx += (mouse.x - mouse.sx) * (1 - Math.exp(-dt * 2));
    mouse.sy += (mouse.y - mouse.sy) * (1 - Math.exp(-dt * 2));

    for (const [o] of layered) o.position.y = o.userData.by;
    for (const f of parts) f(p);
    exploded(p);

    if (!calm) {
      // dust while the ground is dug
      const dust = seg(p, 0.1, 0.14) * (1 - seg(p, 0.18, 0.22));
      if (dust > 0 && Math.random() < dust) for (let i = 0; i < 3; i++) sparks.spawn(rnd(-12, 12), 0.2, rnd(-8, 8), rnd(-0.6, 0.6), rnd(0.6, 1.6), rnd(-0.6, 0.6), rnd(1.2, 2.2), DUST);
      // welding sparks at the tops of the columns still rising
      for (const c of growing) {
        const top = c.position.y + H * c.scale.y;
        for (let i = 0; i < 3; i++) sparks.spawn(c.position.x, top, c.position.z, rnd(-2.4, 2.4), rnd(1, 4), rnd(-2.4, 2.4), rnd(0.35, 0.8), SPARK);
      }
      // fireworks over the roof once the car is home
      if (p > 0.96 && time > nextBurst) {
        burst();
        nextBurst = time + rnd(0.45, 1.1);
      }
    }
    sparks.step(dt, -9.8, 0.6);
    fireworks.step(dt, -3.2, 0.9);
    fireworks.pts.visible = p > 0.88;

    // the water shimmers, the clouds drift
    M.water.color.setHSL(0.52, 0.42, 0.52 + Math.sin(time * 2.2) * 0.03);
    for (const c of clouds) {
      const u = c.userData;
      c.position.set(((((u.x + p * 140 * u.v + time * u.v + 130) % 260) + 260) % 260) - 130, u.y, u.z);
    }

    placeCam(p);
    const lw = labels.map((el) => (ex > 0.01 ? el.offsetWidth : 0)); // read every width first, then write
    const hw = host.clientWidth;
    labels.forEach((el, i) => {
      const a = anchors[i].clone();
      a.y += ex * LIFT[i];
      a.project(camera);
      const o = clamp01(ex * 1.6 - (4 - i) * 0.08);
      el.style.opacity = o;
      el.style.left = `${Math.min(((a.x + 1) / 2) * hw, hw - lw[i] - 8)}px`; // keep each label fully on screen (phones are narrow)
      el.style.top = `${((1 - a.y) / 2) * 100}%`;
      el.style.visibility = o > 0.01 ? '' : 'hidden';
    });
    hudN.textContent = String(Math.max(1, Math.round(p * 540))).padStart(3, '0');
    hudBar.style.transform = `scaleX(${p})`;
    const now2 = BUILD_STAGES.filter((x) => p >= x).length;
    if (now2 !== cur) steps.forEach((s, i) => s.classList.toggle('on', i === (cur = now2)));

    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(frame);
  };
  let ready = false; // nothing is drawn until the shaders are ready, so the first frame never freezes the page
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    document.body.classList.toggle('in-build', visible); // phones hide the floating Help button over the film
    if (visible && ready && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }).observe(section);

  placeCam(0);
  // Shaders are prepared in the background (both light sets), and only then does the film replace the
  // drawing. Preparing them all at once used to freeze a phone for about a second in the middle of a scroll.
  const prep = async () => {
    try {
      await renderer.compileAsync(scene, camera); // night set (all lights)
      setNight(false);
      await renderer.compileAsync(scene, camera); // day set
    } catch {
      renderer.compile(scene, camera);
      setNight(false);
      renderer.compile(scene, camera);
    }
  };
  return prep().then(() => {
    section.classList.add('is-3d');
    host.innerHTML = '';
    host.append(canvas, hud, ...labels);
    ready = true;
    last = performance.now();
    frame(last);
    return { p: () => p };
  });
}
