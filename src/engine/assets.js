// Real-world assets from Poly Haven (CC0): scanned PBR textures, HDRI skies, plant/furniture models.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const API = 'https://api.polyhaven.com';
const filesCache = new Map();
function files(id) {
  if (!filesCache.has(id)) {
    filesCache.set(
      id,
      // our own copy first (public/ph, see the asset list there); Poly Haven's API only as a fallback
      fetch(`/ph/${id}.json`)
        .then((r) => (r.ok && (r.headers.get('content-type') || '').includes('json') ? r.json() : Promise.reject()))
        .catch(() =>
          fetch(`${API}/files/${id}`).then((r) => {
            if (!r.ok) throw new Error(`Poly Haven asset not found: ${id}`);
            return r.json();
          }),
        ),
    );
  }
  return filesCache.get(id);
}

// The first sky gives the scene its light, and the model is shown only once it is in. On a slow
// phone connection it used to share the line with ~9 MB of wall, floor and furniture textures and
// arrived after 6-9 s. Those now wait for it (at most 3 s), so the model appears much sooner and
// its textures stream in right after.
let skyGate = null;
const afterSky = (x) => (skyGate ? skyGate.then(() => x) : x);

const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');
const matCache = new Map();

/**
 * Scanned PBR material. Geometry UVs are in metres (see geo.js), so `meters` is the real-world
 * size of one texture tile. Maps stream in asynchronously; the material is usable immediately.
 */
export function pbrMat(id, { meters = 2, color = '#ffffff', roughness = 1, metalness = 0, normalScale = 1, res = '1k', diffuse = true, ...extra } = {}) {
  const key = `${id}|${meters}|${color}|${roughness}|${diffuse}|${JSON.stringify(extra)}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  m.normalScale.set(normalScale, normalScale);
  m.userData.shared = true;
  matCache.set(key, m);
  files(id)
    .then(afterSky)
    .then((f) => {
      const pick = (k) => f[k]?.[res]?.jpg?.url || f[k]?.[res]?.png?.url;
      const set = (slot, url, srgb) => {
        if (!url) return;
        texLoader.load(url, (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(1 / meters, 1 / meters);
          t.anisotropy = 8;
          if (srgb) t.colorSpace = THREE.SRGBColorSpace;
          m[slot] = t;
          m.needsUpdate = true;
        });
      };
      if (diffuse) set('map', pick('Diffuse'), true);
      set('normalMap', pick('nor_gl'));
      set('roughnessMap', pick('Rough') || pick('arm'));
    })
    .catch((e) => console.warn(e.message));
  return m;
}

const modelCache = new Map();
/** Loads a Poly Haven glTF model once; returns a Promise of its scene (clone before adding). */
export function loadModel(id) {
  if (!modelCache.has(id)) {
    modelCache.set(
      id,
      files(id).then(afterSky).then(
        (f) =>
          new Promise((resolve, reject) => {
            // the .gltf references its .bin and textures by relative path; map them to the CDN URLs
            const g = f.gltf['1k'].gltf;
            const inc = Object.entries(g.include || {});
            const manager = new THREE.LoadingManager();
            manager.setURLModifier((url) => {
              const hit = inc.find(([k]) => url.endsWith(k) || decodeURIComponent(url).endsWith(k));
              return hit ? hit[1].url : url;
            });
            const loader = new GLTFLoader(manager);
            loader.load(
              g.url,
              (g) => {
                g.scene.traverse((o) => {
                  if (o.isMesh) {
                    o.castShadow = o.receiveShadow = true;
                    o.userData.shared = true;
                    const mats = Array.isArray(o.material) ? o.material : [o.material];
                    mats.forEach((mm) => (mm.userData.shared = true));
                  }
                });
                resolve(g.scene);
              },
              undefined,
              reject,
            );
          }),
      ),
    );
  }
  return modelCache.get(id);
}

const hdrLoader = new HDRLoader();
const hdrCache = new Map();
/** Equirectangular HDR sky. Also finds the sun direction (brightest pixel). */
export function loadHDR(id, res = '2k') {
  if (!hdrCache.has(id)) {
    const p = files(id)
      .then((f) => hdrLoader.loadAsync(f.hdri[res].hdr.url))
      .then((t) => {
        t.mapping = THREE.EquirectangularReflectionMapping;
        t.userData.shared = true;
        Object.assign(t.userData, analyse(t));
        return t;
      });
    hdrCache.set(id, p);
    skyGate ??= Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  return hdrCache.get(id);
}

// Sun direction (brightest pixel), average sky luminance, and horizon colour of an HDR.
function analyse(t) {
  const { data, width, height } = t.image;
  const toF = data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat : (v) => v;
  let best = -1, bi = 0, sum = 0, n = 0;
  const hz = [0, 0, 0];
  let hn = 0;
  const hzRow0 = Math.floor(height * 0.42), hzRow1 = Math.floor(height * 0.49);
  for (let y = 0; y < height / 2; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const r = toF(data[i]), g = toF(data[i + 1]), b = toF(data[i + 2]);
      const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
      if (l > best) (best = l), (bi = y * width + x);
      if (l < 50) (sum += l), n++; // ignore the sun disc itself
      if (y >= hzRow0 && y <= hzRow1) (hz[0] += r), (hz[1] += g), (hz[2] += b), hn++;
    }
  }
  const u = (bi % width) / width, v = Math.floor(bi / width) / height;
  const phi = (u - 0.5) * Math.PI * 2, theta = (0.5 - v) * Math.PI;
  return {
    sunPhi: phi,
    sunTheta: theta,
    avg: sum / n,
    horizon: new THREE.Color(hz[0] / hn, hz[1] / hn, hz[2] / hn),
  };
}

let waterNormals;
export function getWaterNormals() {
  if (!waterNormals) {
    waterNormals = texLoader.load('/ph/waternormals.jpg');
    waterNormals.wrapS = waterNormals.wrapT = THREE.RepeatWrapping;
    waterNormals.userData.shared = true;
  }
  return waterNormals;
}
