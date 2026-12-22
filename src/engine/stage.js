// Realistic real-time stage: HDRI sky that moves from afternoon to night, matching sun light,
// image-based lighting, soft shadows, bloom, and night lights that switch on at random moments.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadHDR, loadModel, pbrMat } from './assets.js';
import { fixture } from './geo.js';

// One location (Qwantani, Poly Haven) photographed at four times of day.
export const PHASES = [
  { id: 'qwantani_late_afternoon_puresky', label: 'Afternoon', clock: [16, 30], sky: 0.9, sun: 16, sunColor: '#fff1de', exp: 0.72, bloom: 0.05 },
  { id: 'qwantani_sunset_puresky', label: 'Sunset', clock: [19, 5], sky: 0.75, sun: 13, sunColor: '#ffb27a', exp: 0.78, bloom: 0.2 },
  { id: 'qwantani_dusk_2_puresky', label: 'Dusk', clock: [19, 45], sky: 0.3, sun: 0.0, sunColor: '#ff9a6a', exp: 0.92, bloom: 0.22 },
  { id: 'qwantani_night_puresky', label: 'Night', clock: [22, 40], sky: 0.12, sun: 1.1, sunColor: '#9fb2ff', exp: 1.08, bloom: 0.3 },
];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;
const skyFrag = /* glsl */ `
  uniform sampler2D tA; uniform sampler2D tB;
  uniform float mixv, gainA, gainB, rotA, rotB, maxA, maxB;
  uniform vec3 groundCol;
  varying vec3 vDir;
  #define PI 3.141592653589793
  vec2 eq(vec3 d, float rot) {
    float phi = atan(d.z, d.x) + rot;
    return vec2(fract(phi / (2.0 * PI) + 0.5), asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5);
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 a = texture2D(tA, eq(d, rotA)).rgb * gainA;
    vec3 b = texture2D(tB, eq(d, rotB)).rgb * gainB;
    vec3 c = mix(min(a, vec3(maxA)), min(b, vec3(maxB)), mixv);
    c = mix(c, groundCol, smoothstep(0.0, -0.12, d.y));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.userData.shared) return;
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (m.userData.shared) continue;
      for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap']) if (m[k] && !m[k].userData?.shared) m[k].dispose();
      m.dispose();
    }
  });
}

// Poly Haven plant files hold several variants side by side (name_a, name_b…).
// Returns the meshes of one variant (or all), as parts with a matrix that centres them on the base.
function extractParts(src, v) {
  src.updateMatrixWorld(true);
  const meshes = [];
  src.traverse((o) => o.isMesh && (!v || o.name.endsWith('_' + v)) && meshes.push(o));
  const off = new THREE.Matrix4();
  if (v) {
    const box = new THREE.Box3();
    meshes.forEach((m) => box.expandByObject(m));
    const c = box.getCenter(new THREE.Vector3());
    off.makeTranslation(-c.x, -box.min.y, -c.z);
  }
  return meshes.map((m) => ({ geometry: m.geometry, material: m.material, matrix: off.clone().multiply(m.matrixWorld) }));
}
const NO_SHADOW = new Set(['potted_plant_01', 'shrub_04']);

export class Stage {
  constructor(canvas, opts = {}) {
    this.opts = { mode: 'orbit', shadows: true, sunAzimuth: -2.3, tod: 0.6, auto: true, ...opts };
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, this.opts.maxPixelRatio || 1.25));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = this.opts.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; // redrawn only when the sun or the model changes
    r.shadowMap.needsUpdate = true;

    const s = (this.scene = new THREE.Scene());
    s.fog = new THREE.Fog('#cfc9bd', 80, 600);
    this.camera = new THREE.PerspectiveCamera(this.opts.fov || 35, 1, 0.1, 3000);

    // sky dome (blends two HDRIs) + an env scene for image-based lighting
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { tA: { value: null }, tB: { value: null }, mixv: { value: 0 }, gainA: { value: 1 }, gainB: { value: 1 }, rotA: { value: 0 }, rotB: { value: 0 }, maxA: { value: 8 }, maxB: { value: 8 }, groundCol: { value: new THREE.Color() } },
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 32), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.sky.visible = false;
    s.add(this.sky);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(this.sky.geometry, this.skyMat));
    this.pmrem = new THREE.PMREMGenerator(r);

    this.sun = new THREE.DirectionalLight('#ffffff', 0);
    const sh = this.sun.shadow;
    this.sun.castShadow = this.opts.shadows;
    sh.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 1024 : 2048); // lighter on phones
    sh.bias = -0.0002;
    sh.normalBias = 0.03;
    sh.radius = 3;
    s.add(this.sun, this.sun.target);

    this.groundMat = pbrMat('dry_ground_rocks', { meters: 5, color: '#d8cfc2' });
    const g = new THREE.Mesh(new THREE.CircleGeometry(900, 64), this.groundMat);
    const uv = g.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1800, uv.getY(i) * 1800);
    g.rotation.x = -Math.PI / 2;
    g.position.y = -0.03;
    g.receiveShadow = true;
    this.groundMesh = g;
    s.add(g);

    // post-processing
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(s, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 2.6);
    // cap very bright pixels, so facing the sun gives a glow and not a white screen
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('mix( outputColor, texel, alpha )', 'mix( outputColor, vec4( min( texel.rgb, vec3( 4.0 ) ), texel.a ), alpha )');
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    if (this.opts.mode === 'orbit') {
      const c = (this.controls = new OrbitControls(this.camera, canvas));
      c.enableDamping = true;
      c.dampingFactor = 0.07;
      c.autoRotate = true;
      c.autoRotateSpeed = 0.4;
      c.maxPolarAngle = Math.PI * 0.47;
      c.screenSpacePanning = true;
    } else this._initLook();

    this.fixtures = [];
    this.phases = PHASES.map((p) => ({ ...p, tex: null }));
    this.tod = this.opts.tod;
    this.time = 0;
    this.nextLife = 0;
    this.manualUntil = 0;
    this._envTod = -1;
    this.clock = new THREE.Clock();
    this.visible = true;
    this.ready = new Promise((r) => (this._firstSky = r));
    this.allSkies = this._loadSkies();

    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) canvas.addEventListener(ev, () => (this.lastInput = performance.now()), { passive: true });
    window.addEventListener('keydown', () => (this.lastInput = performance.now()));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement);
    this.io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this._loop();
    });
    this.io.observe(canvas);
    document.addEventListener('visibilitychange', () => this._loop());
    this.resize();
    this._buildPlan();
  }

  async _loadSkies() {
    // Phones get the 1k skies, loaded one at a time: the four 2k skies (~19 MB, ~130 MB once decoded)
    // were too much for an iPhone, above all inside Telegram, and the model never appeared.
    const phone = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 820;
    const res = this.opts.skyRes || (phone ? '1k' : '2k');
    // load the starting phase first so something shows quickly, then the rest
    const first = Math.min(3, Math.round(this.tod));
    const order = [first, ...[0, 1, 2, 3].filter((i) => i !== first)];
    // never leave the model hidden behind the loader: show it even if the sky is slow or fails
    const giveUp = setTimeout(() => this._firstSky(), phone ? 9000 : 15000);
    let shown = false;
    for (const i of order) {
      const p = this.phases[i];
      try {
        p.tex = await loadHDR(p.id, res).catch((e) => (res !== '2k' ? loadHDR(p.id, '2k') : Promise.reject(e)));
      } catch (e) {
        console.warn('sky failed', p.id, e);
        if (!shown) this._firstSky();
        continue;
      }
      const u = p.tex.userData;
      p.gain = p.sky / Math.max(u.avg, 1e-4);
      p.maxSky = i === 3 ? 0.6 : i === 2 ? 2 : 8;
      p.rot = u.sunPhi - this.opts.sunAzimuth;
      p.sunDir = new THREE.Vector3(Math.cos(this.opts.sunAzimuth), 0, Math.sin(this.opts.sunAzimuth));
      const elev = Math.max(u.sunTheta, i === 3 ? 0.6 : 0.02);
      p.sunDir.multiplyScalar(Math.cos(elev)).setY(Math.sin(elev)).normalize();
      const hl = u.horizon.r * 0.2126 + u.horizon.g * 0.7152 + u.horizon.b * 0.0722;
      p.fog = u.horizon.clone().multiplyScalar((p.sky * 0.75) / Math.max(hl, 1e-4)).lerp(new THREE.Color(p.sky * 0.75, p.sky * 0.75, p.sky * 0.75), 0.4);
      if (!shown) {
        shown = true;
        clearTimeout(giveUp);
        this.sky.visible = true;
        this._envTod = -1;
        this.applyTOD();
        this._firstSky();
      }
    }
    this._envTod = -1;
    this.applyTOD();
  }

  // ---------- time of day ----------
  _buildPlan() {
    const R = (a, b) => a + Math.random() * (b - a);
    // random hold times so day ↔ night changes at unpredictable moments
    this.plan = [
      { to: 1, dur: 5, hold: R(3, 6) },
      { to: 2, dur: 5, hold: R(1, 2) },
      { to: 3, dur: 5, hold: R(12, 22) },
      { to: 2, dur: 5, hold: R(0.5, 1.5) },
      { to: 1, dur: 5, hold: R(1, 2) },
      { to: 0, dur: 7, hold: R(7, 14) },
    ];
    this.step = { i: 0, from: this.tod, t: -R(2, 4) };
  }

  _advanceCycle(dt) {
    if (!this.opts.auto || this.time < this.manualUntil) return;
    const st = this.step, p = this.plan[st.i];
    st.t += dt;
    if (st.t < 0) return;
    if (st.t <= p.dur) {
      this.tod = st.from + (p.to - st.from) * ease(st.t / p.dur);
    } else if (st.t > p.dur + p.hold) {
      st.i = (st.i + 1) % this.plan.length;
      if (st.i === 0) this._buildPlan();
      st.from = this.tod;
      st.t = 0;
    } else this.tod = p.to;
  }

  /** Set time of day manually (0 afternoon … 3 night). Auto cycle resumes after a pause. */
  setTOD(v, pause = 25) {
    this.tod = Math.min(3, Math.max(0, v));
    this.manualUntil = this.time + pause;
    // restart the cycle from the nearest stage after the pause
    let best = 0;
    this.plan.forEach((p, i) => Math.abs(p.to - this.tod) < Math.abs(this.plan[best].to - this.tod) && (best = i));
    this.step = { i: (best + 1) % this.plan.length, from: this.tod, t: -2 };
    this.applyTOD();
  }

  applyTOD() {
    const avail = this.phases.filter((p) => p.tex);
    if (!avail.length) return;
    const t = this.tod;
    let i = Math.min(2, Math.floor(t)), f = t - i;
    let A = this.phases[i], B = this.phases[i + 1];
    if (!A.tex) A = B.tex ? B : avail[0];
    if (!B.tex) (B = A), (f = 0);
    const u = this.skyMat.uniforms;
    u.tA.value = A.tex;
    u.tB.value = B.tex;
    u.mixv.value = f;
    u.gainA.value = A.gain;
    u.gainB.value = B.gain;
    u.rotA.value = A.rot;
    u.rotB.value = B.rot;
    u.maxA.value = A.maxSky;
    u.maxB.value = B.maxSky;
    const lerp = (a, b) => a + (b - a) * f;
    const fog = A.fog.clone().lerp(B.fog, f);
    u.groundCol.value.copy(fog).multiplyScalar(0.55);
    this.scene.fog.color.copy(fog);

    const P0 = PHASES[i], P1 = PHASES[Math.min(3, i + 1)];
    const dir = A.sunDir.clone().lerp(B.sunDir, f).normalize();
    this.sunDir = dir;
    this.sun.color.set(P0.sunColor).lerp(new THREE.Color(P1.sunColor), f);
    this.sun.intensity = lerp(P0.sun, P1.sun) * smooth(-0.02, 0.08, dir.y);
    const inn = this.walk?.on ? 0.74 + 0.4 * Math.min(1, Math.max(0, (this.tod - 1.2) / 1.6)) : 1;
    this.renderer.toneMappingExposure = lerp(P0.exp, P1.exp) * inn;
    this.scene.environmentIntensity = 0.5;
    this.bloom.strength = lerp(P0.bloom, P1.bloom) * (inn < 1 ? 0.35 : 1);
    this._placeSun();

    if (Math.abs(this._envTod - t) > 0.035) {
      this._envTod = t;
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000, { size: 128 });
      this.scene.environment = this.envRT.texture;
      old?.dispose();
    }
    this.onTOD?.(t);
  }

  _placeSun() {
    this.renderer.shadowMap.needsUpdate = true;
    const f = this.focus || { center: new THREE.Vector3(), radius: 30 };
    const R = f.radius;
    this.sun.target.position.copy(f.center);
    this.sun.position.copy(f.center).addScaledVector(this.sunDir || new THREE.Vector3(0, 1, 0), R * 3);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -R * 1.3;
    sc.right = sc.top = R * 1.3;
    sc.near = R * 0.5;
    sc.far = R * 6;
    sc.updateProjectionMatrix();
  }

  clockLabel(t = this.tod) {
    const i = Math.min(2, Math.floor(t)), f = t - i;
    const a = PHASES[i].clock, b = PHASES[i + 1].clock;
    const m = a[0] * 60 + a[1] + (b[0] * 60 + b[1] - a[0] * 60 - a[1]) * f;
    const hh = Math.floor(m / 60), mm = Math.floor(m % 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  phaseLabel(t = this.tod) {
    return PHASES[Math.min(3, Math.round(t))].label;
  }

  // ---------- night lights ----------
  _updateFixtures(dt) {
    const dark = smooth(1.45, 2.15, this.tod);
    const now = this.time;
    for (const f of this.fixtures) {
      const want = dark > 0.5 ? 1 : 0;
      if (f.goal !== want) {
        f.goal = want;
        f.at = now + (want ? 0.2 + Math.random() * 5.5 : Math.random() * 3);
      }
      if (now >= f.at) {
        f.target = f.goal;
        f.at = Infinity;
        f.flick = f.target ? 0.35 : 0;
      }
      if (f.flick > 0) f.flick -= dt;
      const k = Math.min(1, dt * (f.target ? 7 : 4));
      f.level += (f.target - f.level) * k;
      let lv = f.level;
      if (f.flick > 0 && Math.random() < 0.35) lv *= 0.45;
      // night lights stay soft: enough to read the rooms, never a glare
      for (const [l, base] of f.lights) l.intensity = base * lv * 0.42;
      for (const [m, max] of f.mats) m.emissiveIntensity = Math.min(max, 2.2) * lv * 0.6;
    }
    // during the night, someone switches a room off or on now and then
    if (dark > 0.98 && now > this.nextLife) {
      this.nextLife = now + 3 + Math.random() * 6;
      const rooms = this.fixtures.filter((f) => f.room);
      if (rooms.length) {
        const f = rooms[(Math.random() * rooms.length) | 0];
        if (f.target === 1) {
          f.target = 0;
          f.at = now + 2.5 + Math.random() * 5;
        }
      }
    }
  }

  // ---------- model ----------
  setModel(model) {
    if (this.model) {
      this.scene.remove(this.model);
      disposeTree(this.model);
    }
    this.model = model;
    this.fixtures = [...(model.userData.fixtures || [])];
    // legacy emissive lists → fixtures
    for (const [m, nv, dv = 0] of model.userData.night || []) {
      const f = fixture({ mats: [[m, nv]] });
      f.base = dv;
      this.fixtures.push(f);
    }
    const slots = new Map();
    model.traverse((o) => {
      if (o.isMesh && !o.userData.shared) {
        if (o.userData.noShadow) o.castShadow = false;
        else if (!o.material.transparent) o.castShadow = true;
        o.receiveShadow = true;
      }
      if (o.userData.asset) {
        const { id, variant, tint } = o.userData.asset;
        const key = id + '|' + (variant || '') + '|' + (tint || '');
        if (!slots.has(key)) slots.set(key, []);
        slots.get(key).push(o);
      }
    });
    // repeated models are drawn with GPU instancing: one draw call per part, however many copies
    model.updateMatrixWorld(true);
    const inv = model.matrixWorld.clone().invert();
    for (const [key, list] of slots) {
      const [id, variant, tint] = key.split('|');
      loadModel(id)
        .then((src) => {
          if (this.model !== model) return;
          const m4 = new THREE.Matrix4();
          for (const part of extractParts(src, variant || null)) {
            let mat = part.material;
            if (tint && mat?.color) {
              // a fabric cover: the model's shape and folds, in the home's colour
              mat = mat.clone();
              mat.map = null;
              mat.color = new THREE.Color(tint);
              mat.roughness = 0.9;
              mat.metalness = 0;
            }
            // copies inside a level of a home go into that level, so hiding a floor (plan / dollhouse) hides its furniture too
            const byRoot = new Map();
            for (const slot of list) {
              let r = slot.parent;
              while (r && r !== model && !r.userData.levelRoot) r = r.parent;
              const root = r && r !== model ? r : model;
              if (!byRoot.has(root)) byRoot.set(root, []);
              byRoot.get(root).push(slot);
            }
            for (const [root, slots] of byRoot) {
              const rinv = root === model ? inv : root.matrixWorld.clone().invert();
              const im = new THREE.InstancedMesh(part.geometry, mat, slots.length);
              slots.forEach((slot, i) => im.setMatrixAt(i, m4.copy(rinv).multiply(slot.matrixWorld).multiply(part.matrix)));
              im.castShadow = !NO_SHADOW.has(id);
              im.receiveShadow = true;
              im.userData.shared = true;
              im.computeBoundingSphere();
              root.add(im);
            }
            this.renderer.shadowMap.needsUpdate = true;
          }
        })
        .catch((e) => console.warn(e));
    }
    model.visible = false;
    this.scene.add(model);
    const show = () => this.model === model && ((model.visible = true), (this.renderer.shadowMap.needsUpdate = true));
    (this.renderer.compileAsync ? this.renderer.compileAsync(model, this.camera, this.scene) : Promise.resolve()).then(show, show);
    this.groundMesh.visible = model.userData.ground !== false;
    this.focus = model.userData.focus;
    this.frame();
    this.applyTOD();
  }

  frame() {
    const v = this.model.userData.view;
    const cam = this.camera;
    if (v) {
      cam.position.set(...v.pos);
      this.target = new THREE.Vector3(...v.target);
    } else {
      const f = this.focus;
      const dir = new THREE.Vector3(...(this.model.userData.dir || [1, 0.42, 1.15])).normalize();
      const vfov = (cam.fov * Math.PI) / 180;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
      const dist = (f.radius / Math.sin(Math.min(vfov, hfov) / 2)) * (this.opts.zoom || 0.75);
      cam.position.copy(f.center).addScaledVector(dir, dist);
      this.target = f.center.clone();
    }
    cam.lookAt(this.target);
    const dist = cam.position.distanceTo(this.target);
    cam.near = Math.max(0.1, dist / 400);
    cam.far = 5000;
    cam.updateProjectionMatrix();
    this.scene.fog.near = dist * 2.5;
    this.scene.fog.far = dist * 30;
    if (this.controls) {
      this.controls.target.copy(this.target);
      this.controls.minDistance = (this.focus?.radius || 10) * 0.25;
      this.controls.maxDistance = dist * 3;
      this.controls.update();
    }
    this.home = { pos: cam.position.clone(), target: this.target.clone() };
    if (this.look) this._resetLook();
  }

  reset() {
    if (this.walk?.on) return this.walk.restart();
    if (!this.home) return;
    this.camera.position.copy(this.home.pos);
    if (this.controls) {
      this.controls.target.copy(this.home.target);
      this.controls.update();
    } else this._resetLook();
  }

  // ---------- hero "look around" control: drag sideways to circle the house ----------
  _initLook() {
    this.look = { yaw: 0, pitch: 0, vy: 0, vp: 0, mx: 0, my: 0, drag: false, idle: 0 };
    const L = this.look, el = this.canvas;
    let lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => {
      L.drag = true;
      lx = e.clientX;
      ly = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.classList.add('grabbing');
    });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      L.mx = (e.clientX - r.left) / r.width - 0.5;
      L.my = (e.clientY - r.top) / r.height - 0.5;
      if (!L.drag) return;
      L.vy = L.vy * 0.5 - (e.clientX - lx) * 0.00175;
      L.vp = L.vp * 0.5 + (e.clientY - ly) * 0.001;
      L.yaw += L.vy;
      L.pitch += L.vp;
      lx = e.clientX;
      ly = e.clientY;
      L.idle = 0;
    });
    const up = () => {
      L.drag = false;
      el.classList.remove('grabbing');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  _resetLook() {
    const off = this.home.pos.clone().sub(this.home.target);
    this.look.sph = new THREE.Spherical().setFromVector3(off);
    this.look.yaw = this.look.pitch = 0;
  }
  _updateLook(dt) {
    const L = this.look;
    if (!L?.sph) return;
    L.idle += dt;
    if (!L.drag) {
      L.yaw += L.vy;
      L.pitch += L.vp;
      L.vy *= 0.92;
      L.vp *= 0.9;
      if (L.idle > 4) L.yaw += Math.sin(this.time * 0.08) * dt * 0.012; // slow drift when idle
    }
    const lim = this.opts.yawLimit ?? 0.9;
    L.yaw = Math.max(-lim, Math.min(lim, L.yaw));
    L.pitch = Math.max(-0.12, Math.min(0.22, L.pitch));
    const e = 1 - Math.exp(-dt * 2.2);
    L.sx = (L.sx || 0) + (L.mx - (L.sx || 0)) * e;
    L.sy = (L.sy || 0) + (L.my - (L.sy || 0)) * e;
    const s = L.sph.clone();
    s.theta += L.yaw - L.sx * 0.16;
    s.phi = Math.max(0.6, Math.min(1.55, s.phi - L.pitch + L.sy * 0.09));
    this.camera.position.setFromSpherical(s).add(this.target);
    this.camera.lookAt(this.target);
  }

  // ---------- loop ----------
  _loop() {
    const run = this.visible && !document.hidden;
    this.renderer.setAnimationLoop(run ? () => this.tick() : null);
    if (run) this.clock.getDelta();
  }
  resize() {
    const p = this.canvas.parentElement;
    const w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // narrow / portrait screens: keep the horizontal framing of a 16:10 screen so the house still fits
    this.baseFov ??= this.camera.fov;
    const ref = 1.6;
    this.camera.fov = aspect >= ref ? this.baseFov : Math.min(this.fovCap || 75, (2 * Math.atan((Math.tan((this.baseFov * Math.PI) / 360) * ref) / aspect) * 180) / Math.PI);
    if (this.opts.shiftX && aspect > 1) this.camera.setViewOffset(w, h, -w * this.opts.shiftX, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  _adapt(raw) {
    // keep it smooth on weaker GPUs: lower the render resolution when frames are slow
    if (raw > 0.1) return;
    const P = (this.perf ??= { t: 0, n: 0, pr: this.renderer.getPixelRatio(), max: this.renderer.getPixelRatio() });
    P.t += raw;
    P.n++;
    if (P.t < 1.5) return;
    const avg = P.t / P.n;
    P.t = P.n = 0;
    let pr = P.pr;
    if (avg > 1 / 38 && pr > 0.6) pr = Math.max(0.6, pr - 0.15);
    else if (avg < 1 / 58 && pr < P.max) pr = Math.min(P.max, pr + 0.1);
    if (pr !== P.pr) {
      P.pr = pr;
      this.renderer.setPixelRatio(pr);
      this.resize();
    }
  }
  tick() {
    let raw = this.clock.getDelta();
    const idle = this.opts.mode === 'orbit' && !this.walk?.on && performance.now() - (this.lastInput || 0) > 1500;
    if (idle) {
      this._acc = (this._acc || 0) + raw;
      if (this._acc < 1 / 30 - 0.004) return; // a little under 1/30, or a 60 Hz screen drops to 20 pictures a second
      raw = this._acc;
    }
    this._acc = 0;
    if (!idle) this._adapt(raw);
    const dt = Math.min(raw, 0.1);
    this.time += dt;
    const prev = this.tod;
    this._advanceCycle(dt);
    if (prev !== this.tod || this._envTod < 0) this.applyTOD();
    this._updateFixtures(dt);
    this.model?.userData.update?.(dt, this.time);
    if (this.walk?.on) this.walk.update(dt);
    else this.controls?.update(dt);
    this._updateLook(dt);
    this.sky.position.copy(this.camera.position);
    this.composer.render();
  }
  setAutoRotate(on) {
    if (this.controls) this.controls.autoRotate = on;
  }
  dispose() {
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    this.io.disconnect();
    this.controls?.dispose();
    if (this.model) disposeTree(this.model);
    this.envRT?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
