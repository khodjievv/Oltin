// "Dollhouse" view of a home's inside, like a smart-home app: the level is seen from above at an angle with
// every wall cut at 1.7 m, each room carries a small glass card (name, size, temperature, its lights), lights
// fade on and off with a warm glow, and "Walk in" flies into that room for the first-person tour.
import * as THREE from 'three';

const CUT = 1.7; // walls, wardrobes and everything taller are cut here
const ease = (k) => 1 - (1 - k) ** 3;

export class Dollhouse {
  constructor(stage, pane, { t, onWalk }) {
    this.stage = stage;
    this.pane = pane;
    this.t = t;
    this.onWalk = onWalk;
    this.on = false;
    this.level = 0;
    this.lights = [];
    this.plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    this.layer = document.createElement('div');
    this.layer.className = 'dh-layer';
    this.layer.hidden = true;
    pane.appendChild(this.layer);
    this.bar = document.createElement('div');
    this.bar.className = 'dh-bar';
    this.bar.hidden = true;
    pane.appendChild(this.bar);
    this.layer.addEventListener('click', (e) => this._click(e));
    this.bar.addEventListener('click', (e) => this._click(e));
    this._tick = this._tick.bind(this);
  }

  get F() {
    return this.stage.model?.userData.inside;
  }

  /** show one level as a dollhouse */
  show(li) {
    const F = this.F;
    if (!F) return;
    const first = !this.on;
    this.on = true;
    this.level = li;
    const L = F.levels[li];
    const S = this.stage;
    S.renderer.localClippingEnabled = true;
    this.plane.constant = F.Y0 + L.y + CUT;
    this._clip(true); // materials already cut are left alone, so switching floors never rebuilds a shader
    if (S.renderer.shadowMap) S.renderer.shadowMap.needsUpdate = true;
    // a higher, three-quarter camera, like looking into a doll's house
    if (first) S.frame();
    const cam = S.camera, c = new THREE.Vector3(0, F.Y0 + L.y + 0.6, 0);
    const vfov = (cam.fov * Math.PI) / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
    const dist = (F.planR * 1.05) / Math.sin(Math.min(vfov, hfov) / 2);
    const pos = c.clone().addScaledVector(new THREE.Vector3(0.62, 1.25, 0.95).normalize(), dist);
    cam.near = Math.max(0.1, dist / 400);
    cam.updateProjectionMatrix();
    if (S.controls) {
      S.controls.maxDistance = dist * 2.2;
      S.controls.minDistance = F.planR * 0.4;
    }
    if (first) {
      cam.position.copy(pos);
      cam.lookAt(c);
      if (S.controls) (S.controls.target.copy(c), S.controls.update());
      this.tw = null;
    } else {
      // glide up or down to the next floor, keeping the angle the visitor turned the house to
      const from = { pos: cam.position.clone(), target: (S.controls?.target || S.target || c).clone() };
      const keep = from.pos.clone().sub(from.target);
      const to = { pos: c.clone().add(keep.lengthSq() > 1 ? keep : pos.clone().sub(c)), target: c.clone() };
      this.tw = { from, to, t0: performance.now() };
    }
    S.target = c.clone();
    S.home = { pos: pos.clone(), target: c.clone() };
    this.layer.classList.add('switching');
    clearTimeout(this._sw);
    this._sw = setTimeout(() => this.layer.classList.remove('switching'), 380);
    this._rooms(F, L, li);
    this.layer.hidden = this.bar.hidden = false;
    this._paintBar();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this._tick);
  }

  hide() {
    if (!this.on) return;
    this.on = false;
    cancelAnimationFrame(this.raf);
    this._clip(false);
    this._dropLights();
    this.layer.hidden = this.bar.hidden = true;
    this.layer.innerHTML = '';
  }

  dispose() {
    this.hide();
    this.layer.remove();
    this.bar.remove();
  }

  // every material inside the home is cut by the plane (shared materials are restored on hide)
  _clip(on) {
    const F = this.F;
    if (!F) return;
    this._planes ??= [this.plane];
    const planes = on ? this._planes : null;
    const seen = new Set();
    for (const L of F.levels)
      L.group.traverse((o) => {
        if (!o.isMesh || o.isSprite) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m || seen.has(m)) continue;
          seen.add(m);
          if (m.clippingPlanes === planes) continue;
          m.clippingPlanes = planes;
          m.clipShadows = !!on;
        }
      });
    // furniture models are drawn as instanced copies under the model; cut those too
    this.stage.model.traverse((o) => {
      if (!o.isInstancedMesh) return;
      const m = o.material;
      if (!m || seen.has(m) || m.clippingPlanes === planes) return;
      seen.add(m);
      m.clippingPlanes = planes;
    });
    this._clipped = on;
  }

  _glowMat() {
    if (this._gm) return this._gm;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,214,150,1)');
    gr.addColorStop(0.45, 'rgba(255,190,110,0.55)');
    gr.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._gm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this._geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    return this._gm;
  }

  _rooms(F, L, li) {
    this._dropLights();
    const gm = this._glowMat();
    let h = 0;
    for (const c of String(this.stage.model?.uuid || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    this.rooms = L.rooms.map((r, i) => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      // a warm pool of light on the floor (its own material copy, so each room fades on its own)
      const mat = gm.clone();
      mat.opacity = 0;
      const light = new THREE.Mesh(this._geo, mat);
      light.scale.set(w * 1.15, 1, d * 1.15);
      light.position.set(r.cx, F.Y0 + L.y + 0.07, r.cz);
      light.renderOrder = 5;
      light.visible = false;
      this.stage.scene.add(light);
      this.lights.push(light);
      const temp = 21 + ((h >>> (i % 16)) % 4) + (r.k === 'bath' ? 2 : 0);
      return { r, light, on: false, k: 0, temp, idx: i };
    });
    this.layer.innerHTML = this.rooms
      .map(
        (o) => `<div class="dh-card${this.rooms.length > 6 ? ' small' : ''}" data-i="${o.idx}">
          <b>${o.r.name}</b><span>${o.r.m2} m² · ${o.temp}°C</span>
          <div class="dh-acts"><button type="button" class="dh-light" data-light="${o.idx}" aria-pressed="false" aria-label="${this.t('dh.lights')}"><i></i>${this.t('dh.lights')}</button>${o.r.k === 'wc' ? '' : `<button type="button" class="dh-go" data-walk="${o.idx}">${this.t('dh.walk')} →</button>`}</div>
        </div>`,
      )
      .join('');
    this.cards = [...this.layer.querySelectorAll('.dh-card')];
  }

  _dropLights() {
    for (const l of this.lights) {
      l.parent?.remove(l);
      l.material?.dispose?.();
    }
    this.lights = [];
    this.rooms = [];
  }

  _paintBar() {
    const all = this.rooms.length && this.rooms.every((o) => o.on);
    const eve = this.stage.tod > 1.8;
    this.bar.innerHTML = `<button type="button" data-all aria-pressed="${all}"><i class="dh-bulb"></i>${this.t(all ? 'dh.allOff' : 'dh.allOn')}</button><button type="button" data-eve aria-pressed="${eve}">${eve ? '☀' : '☾'} ${this.t(eve ? 'dh.day' : 'dh.evening')}</button>`;
  }

  _set(o, on) {
    o.on = on;
    o.from = o.k;
    o.t0 = performance.now();
    const b = this.layer.querySelector(`[data-light="${o.idx}"]`);
    b?.setAttribute('aria-pressed', String(on));
    this.cards[o.idx]?.classList.toggle('lit', on);
    this.stage.lastInput = performance.now();
  }

  _click(e) {
    const lb = e.target.closest('[data-light]');
    if (lb) {
      const o = this.rooms[+lb.dataset.light];
      this._set(o, !o.on);
      return this._paintBar();
    }
    const wb = e.target.closest('[data-walk]');
    if (wb) return this.onWalk?.(this.rooms[+wb.dataset.walk].r, this.level);
    if (e.target.closest('[data-all]')) {
      const on = !this.rooms.every((o) => o.on);
      this.rooms.forEach((o, i) => setTimeout(() => this._set(o, on), i * 90));
      setTimeout(() => this._paintBar(), this.rooms.length * 90 + 20);
      return;
    }
    if (e.target.closest('[data-eve]')) {
      const S = this.stage;
      const eve = S.tod > 1.8;
      const from = S.tod, to = eve ? 0.35 : 2.35, t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1400);
        S.setTOD(from + (to - from) * ease(k));
        S.lastInput = now;
        if (k < 1) requestAnimationFrame(step);
        else this._paintBar();
      };
      requestAnimationFrame(step);
      // turning to evening also turns the lights on, room by room
      if (!eve) this.rooms.forEach((o, i) => setTimeout(() => this._set(o, true), 500 + i * 110));
    }
  }

  // cards follow their rooms on screen; lights fade
  _tick(now) {
    if (!this.on) return;
    this.raf = requestAnimationFrame(this._tick);
    const S = this.stage, F = this.F;
    if (!F || !this.rooms) return;
    if (this.tw) {
      const k = Math.min(1, (now - this.tw.t0) / 650), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
      S.camera.position.lerpVectors(this.tw.from.pos, this.tw.to.pos, e);
      const tg = this.tw.from.target.clone().lerp(this.tw.to.target, e);
      if (S.controls) (S.controls.target.copy(tg), S.controls.update());
      else S.camera.lookAt(tg);
      S.lastInput = now;
      if (k >= 1) this.tw = null;
    }
    const rect = S.canvas.getBoundingClientRect();
    const pr = this.pane.getBoundingClientRect();
    const v = new THREE.Vector3();
    const y = F.Y0 + F.levels[this.level].y + 0.9;
    for (const o of this.rooms) {
      const target = o.on ? 1 : 0;
      if (o.k !== target) {
        const k = Math.min(1, (now - (o.t0 || now)) / 700);
        o.k = o.from + (target - o.from) * ease(k);
        if (k >= 1) o.k = target;
        o.light.material.opacity = o.k * 0.85;
        o.light.visible = o.k > 0.001;
      }
      const c = this.cards[o.idx];
      if (!c) continue;
      v.set(o.r.cx, y, o.r.cz).project(S.camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      c.style.opacity = vis ? '' : '0';
      const x = rect.left - pr.left + ((v.x + 1) / 2) * rect.width;
      const yy = rect.top - pr.top + ((1 - v.y) / 2) * rect.height;
      c.style.transform = `translate(${x.toFixed(1)}px, ${yy.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }
}
