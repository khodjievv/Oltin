// "Inside" room tour, at eye level: you arrive through the front door, then scroll (or swipe)
// to fly quickly from room to room, through the doorways. Drag sideways to look around.
// Each stop stands at one end of the room and looks across it, towards the windows.
const EYE = 1.62, CELL = 0.25, PAD = 0.3;
const ORDER = ['hall', 'living', 'kitchen', 'study', 'terrace', 'master', 'dressing', 'bedroom', 'bath', 'spa', 'cinema'];

export class Walk {
  constructor(stage, opts = {}) {
    this.stage = stage;
    this.cam = stage.camera;
    this.canvas = stage.canvas;
    this.model = stage.model;
    this.F = this.model.userData.inside;
    this.opts = opts;
    this.on = false;
    this.level = 0;
    this.x = this.z = 0;
    this.yaw = 0;
    this.pitch = -0.05;
    this.eyeY = 0;
    this.fly = null;
    this.settle = 0;
    this.idx = 0;
    this.grids = this.F.levels.map((L, i) => this._grid(i));
    this.stops = this._stops();
    this._ui();
    this._bind();
  }

  // ---------- where the camera may pass: walls, garage, cars, lamps and the fountain block ----------
  _grid(li) {
    const F = this.F, L = F.levels[li];
    const outside = li === 0 ? (F.tower ? 3.7 : 30) : 0.2;
    const x0 = -F.W / 2 - outside, z0 = -F.D / 2 - outside;
    const nx = Math.ceil((F.W + 2 * outside) / CELL), nz = Math.ceil((F.D + 2 * outside) / CELL);
    const g = new Uint8Array(nx * nz);
    const mark = (ax, az, bx, bz, r) => {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + r - x0) / CELL));
      const k0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) / CELL)), k1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz) + r - z0) / CELL));
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6;
      for (let k = k0; k <= k1; k++)
        for (let i = i0; i <= i1; i++) {
          const px = x0 + (i + 0.5) * CELL, pz = z0 + (k + 0.5) * CELL;
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
          if (Math.hypot(px - ax - t * dx, pz - az - t * dz) < r) g[k * nx + i] = 1;
        }
    };
    for (const [a, b, c, d] of L.walls) mark(a, b, c, d, PAD);
    if (li === 0 && !F.tower) for (const [a, b, c, d] of this.model.userData.solid || []) for (let z = b; z <= d; z += CELL) mark(a, z, c, z, PAD);
    return { g, nx, nz, x0, z0 };
  }
  free(x, z, li = this.level) {
    const G = this.grids[li];
    const i = Math.floor((x - G.x0) / CELL), k = Math.floor((z - G.z0) / CELL);
    return i >= 0 && k >= 0 && i < G.nx && k < G.nz && !G.g[k * G.nx + i];
  }
  nearestFree(x, z, li = this.level) {
    if (this.free(x, z, li)) return [x, z];
    for (let r = CELL; r < 8; r += CELL)
      for (let a = 0; a < Math.PI * 2; a += CELL / r) {
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.free(px, pz, li)) return [px, pz];
      }
    return [x, z];
  }
  _sight(ax, az, bx, bz, li) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
    for (let i = 1; i <= n; i++) if (!this.free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, li)) return false;
    return true;
  }
  /** the way from a to b round the walls and through the doorways, as corner points */
  _route(ax, az, bx, bz, li = this.level) {
    const G = this.grids[li];
    const cell = (x, z) => Math.floor((z - G.z0) / CELL) * G.nx + Math.floor((x - G.x0) / CELL);
    const N = G.nx * G.nz, prev = new Int32Array(N).fill(-1);
    const start = cell(ax, az), goal = cell(bx, bz);
    if (goal < 0 || goal >= N || start < 0 || start >= N) return [[bx, bz]];
    const q = new Int32Array(N);
    let h = 0, t = 0;
    q[t++] = start;
    prev[start] = start;
    const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (h < t) {
      const c = q[h++];
      if (c === goal) break;
      const ci = c % G.nx, ck = (c / G.nx) | 0;
      for (const [di, dk] of D8) {
        const i = ci + di, k = ck + dk;
        if (i < 0 || k < 0 || i >= G.nx || k >= G.nz) continue;
        const n = k * G.nx + i;
        if (prev[n] >= 0 || G.g[n]) continue;
        if (di && dk && (G.g[ck * G.nx + i] || G.g[k * G.nx + ci])) continue;
        prev[n] = c;
        q[t++] = n;
      }
    }
    if (prev[goal] < 0) return [[bx, bz]];
    const pts = [];
    for (let c = goal; c !== start; c = prev[c]) pts.push([G.x0 + ((c % G.nx) + 0.5) * CELL, G.z0 + (((c / G.nx) | 0) + 0.5) * CELL]);
    pts.reverse();
    if (pts.length) pts[pts.length - 1] = [bx, bz];
    else pts.push([bx, bz]);
    const out = [];
    let px = ax, pz = az;
    for (let i = 0; i < pts.length; i++) {
      const nxt = pts[i + 1];
      if (!nxt || !this._sight(px, pz, nxt[0], nxt[1], li)) {
        out.push(pts[i]);
        [px, pz] = pts[i];
      }
    }
    return out;
  }

  // ---------- the tour: one stop per room, level by level ----------
  _stops() {
    const out = [];
    this.F.levels.forEach((L, li) => {
      const rooms = L.rooms.filter((r) => r.k !== 'wc').sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));
      for (const r of rooms) {
        const w = r.x1 - r.x0, d = r.z1 - r.z0, alongX = w >= d;
        // stand at the inner end of the room and look across it to the outside wall and its windows
        const sgn = alongX ? (r.cx >= 0 ? 1 : -1) : r.cz >= 0 ? 1 : -1;
        const len = alongX ? w : d, back = Math.min(len * 0.3, 2.6);
        let x = alongX ? r.cx - sgn * (len / 2 - back) : r.cx, z = alongX ? r.cz : r.cz - sgn * (len / 2 - back);
        [x, z] = this.nearestFree(x, z, li);
        const lx = alongX ? r.cx + (sgn * len) / 2 : r.cx, lz = alongX ? r.cz : r.cz + (sgn * len) / 2;
        out.push({ li, room: r, x, z, yaw: Math.atan2(-(lx - x), -(lz - z)) });
      }
    });
    return out;
  }
  _floorY(x, z, li = this.level) {
    const F = this.F, L = F.levels[li];
    const inside = Math.abs(x) < F.W / 2 + 0.05 && Math.abs(z) < F.D / 2 + 0.05;
    if (li > 0 || inside) return F.Y0 + L.y + 0.04;
    return F.tower ? F.Y0 : -0.3;
  }

  // ---------- start / stop ----------
  start() {
    if (this.on) return;
    this.on = true;
    const S = this.stage;
    if (S.controls) S.controls.enabled = false;
    this.cam.rotation.order = 'YXZ';
    // a wide lens for rooms: about half the zoom of the outside view, wider still on tall phone screens
    this._fov = [S.baseFov ?? this.cam.fov, S.fovCap];
    S.baseFov = 66;
    S.fovCap = 100;
    S.resize?.();
    this.cam.near = 0.05;
    this.cam.far = 2500;
    this.cam.updateProjectionMatrix();
    S.scene.fog.near = 60;
    S.scene.fog.far = 900;
    this.F.levels.forEach((L) => {
      L.group.visible = true;
      L.ceil.forEach((c) => (c.visible = true));
    });
    this.hud.hidden = false;
    this.restart();
    S.applyTOD();
  }
  /** every home has its own entrance: a slide in from its own side of the garden (or the sky) */
  restart() {
    const F = this.F, d = F.door || { x: 0, z: F.D / 2 };
    let h = 0;
    for (const c of this.opts.id || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const r = (k) => ((h >>> k) % 1000) / 1000;
    const first = this.stops[0];
    this.level = 0;
    this.opts.onLevel?.(0);
    this._labels(true);
    let sx, sz, sy;
    if (F.tower) {
      // from the open sky over the city, straight in through the glass
      const a = (r(3) - 0.5) * 1.6;
      const dist = 26 + r(7) * 14;
      sx = Math.sin(a) * dist;
      sz = F.D / 2 + Math.cos(a) * dist;
      sy = F.Y0 + EYE + 6 + r(11) * 10;
    } else {
      // from a point in the garden, at an angle and height that belong to this home
      const a = (r(3) - 0.5) * 2.2;
      const dist = Math.max(F.W, F.D) * 0.5 + 10 + r(7) * 12;
      sx = d.x + Math.sin(a) * dist;
      sz = F.D / 2 + Math.cos(a) * dist;
      sy = EYE + 1.5 + r(11) * 5;
    }
    this.x = sx;
    this.z = sz;
    this.eyeY = sy;
    this.yaw = Math.atan2(-(d.x - sx), -(d.z - sz));
    this.pitch = Math.atan2(this._floorY(d.x, d.z - 1, 0) + 1.4 - sy, Math.hypot(d.x - sx, d.z - sz)); // looking at the front door
    const pts = F.tower ? [[first.x, first.z]] : [[d.x, F.D / 2 + 1.2], [first.x, first.z]];
    this._slide(pts, first, 3.4);
    this.fly.through = false; // the entrance comes in through the open front door
    this.idx = 0;
    this._show();
  }
  stop() {
    if (!this.on) return;
    this.autoplay(false);
    this.on = false;
    this.fly = null;
    this.fade.style.opacity = '';
    this.fade.style.transition = '';
    if (this.stage.controls) this.stage.controls.enabled = true;
    this.cam.rotation.order = 'XYZ';
    if (this._fov) {
      [this.stage.baseFov, this.stage.fovCap] = this._fov;
      this._fov = null;
      this.stage.resize?.();
    }
    this.F.levels.forEach((L) => L.ceil.forEach((c) => (c.visible = false)));
    this._labels(false);
    this.hud.hidden = true;
    this.stage.applyTOD();
  }
  dispose() {
    this.stop();
    clearTimeout(this._ft);
    this.ac.abort();
    this.hud.remove();
    this.fade.remove();
  }
  _labels(tour) {
    // the room's name shows in the bar at the top instead of floating in the room
    this.F.levels.forEach((L) => L.labels.forEach((s) => tour && (s.visible = false)));
  }

  // ---------- sliding between rooms: straight and quick, never walking ----------
  _slide(pts, stop, dur) {
    const P = [[this.x, this.z], ...pts];
    const segs = [];
    let total = 0;
    for (let i = 1; i < P.length; i++) {
      const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      segs.push(l);
      total += l;
    }
    let through = false;
    for (let i = 1; i < P.length && !through; i++) through = !this._sight(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], stop.li);
    this.settle = 0;
    this.fly = {
      P, segs, total: total || 1e-6, t: 0, stop, through: through || stop.li !== this.level,
      dur: dur ?? Math.max(0.65, Math.min(1.1, 0.5 + total / 30)),
      y0: this.eyeY, y1: this._floorY(stop.x, stop.z, stop.li) + EYE,
      yaw0: this.yaw, dyaw: Math.atan2(Math.sin(stop.yaw - this.yaw), Math.cos(stop.yaw - this.yaw)), p0: this.pitch,
    };
    this.fade.style.transition = 'none';
  }
  go(i) {
    if (!this.on || i < 0 || i >= this.stops.length || i === this.idx) return;
    const to = this.stops[i];
    this.idx = i;
    this._show();
    if (to.li !== this.level) {
      this.level = to.li;
      this.opts.onLevel?.(to.li);
    }
    this._slide([[to.x, to.z]], to);
  }
  next() {
    this.go(Math.min(this.stops.length - 1, this.idx + 1));
  }
  prev() {
    if (this.idx === 0 && this.opts.onTop) return this.opts.onTop();
    this.go(Math.max(0, this.idx - 1));
  }
  /** stand in a room straight away, with no slide (used after the video intro) */
  jump(i) {
    const s = this.stops[i];
    if (!s) return;
    this.fly = null;
    this.fade.style.opacity = '';
    this.idx = i;
    this.x = s.x;
    this.z = s.z;
    this.eyeY = this._floorY(s.x, s.z, s.li) + EYE;
    this.yaw = s.yaw;
    this.pitch = -0.17;
    this.settle = 0;
    if (s.li !== this.level) {
      this.level = s.li;
      this.opts.onLevel?.(s.li);
    }
    this._show();
  }
  /** the guided tour: stays in each room a few seconds, gently looking across it, then flies on */
  autoplay(on) {
    on = !!on && this.on;
    if (on && this.idx >= this.stops.length - 1 && !this.fly) this.go(0);
    this.auto = on;
    this.dwell = 0;
    this.baseYaw = this.yaw;
    const b = this.hud.querySelector('[data-play]');
    b.setAttribute('aria-pressed', String(on));
    this.hud.classList.toggle('playing', on);
  }
  goLevel(li) {
    const i = this.stops.findIndex((s) => s.li === li);
    if (i >= 0) this.go(i);
  }
  _show() {
    const s = this.stops[this.idx];
    this.hud.querySelector('.wh-room').textContent = `${s.room.name} · ${s.room.m2} m²`;
    this.hud.querySelector('.wh-n').textContent = `${this.idx + 1} / ${this.stops.length}`;
    this.hud.querySelector('[data-go="-1"]').disabled = this.idx === 0;
    this.hud.querySelector('[data-go="1"]').disabled = this.idx === this.stops.length - 1;
  }

  // ---------- UI and input ----------
  _ui() {
    const pane = this.canvas.parentElement;
    this.hud = document.createElement('div');
    this.hud.className = 'walk-hud';
    this.hud.hidden = true;
    this.hud.innerHTML = `<div class="wh-bar"><button type="button" data-go="-1" aria-label="${this.opts.prevLabel || 'Previous room'}">↑</button><p class="wh-room"></p><span class="wh-n"></span><button type="button" data-go="1" aria-label="${this.opts.nextLabel || 'Next room'}">↓</button><button type="button" class="wh-play" data-play aria-pressed="false" aria-label="${this.opts.playLabel || 'Play guided tour'}" title="${this.opts.playLabel || 'Play guided tour'}"><i class="i-play">▶</i><i class="i-pause">❚❚</i></button></div><div class="wh-bar-prog" aria-hidden="true"><i></i></div>`;
    pane.appendChild(this.hud);
    this.fade = document.createElement('div');
    this.fade.className = 'walk-fade';
    pane.appendChild(this.fade);
  }
  _bind() {
    this.ac = new AbortController();
    const sig = { signal: this.ac.signal };
    const el = this.canvas;
    this.hud.addEventListener('click', (e) => {
      if (e.target.closest('[data-play]')) return this.autoplay(!this.auto);
      const b = e.target.closest('[data-go]');
      if (b) (this.autoplay(false), +b.dataset.go > 0 ? this.next() : this.prev());
    }, sig);
    // drag sideways to look around; slide up or down to move to the next or previous room
    let down = null;
    el.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      down = { x: e.clientX, y: e.clientY, lx: e.clientX };
      this.autoplay(false);
      el.setPointerCapture(e.pointerId);
    }, sig);
    el.addEventListener('pointermove', (e) => {
      if (!this.on) return;
      if (e.pointerType === 'mouse') {
        const r = el.getBoundingClientRect();
        this.hmx = (e.clientX - r.left) / r.width - 0.5;
        this.hmy = (e.clientY - r.top) / r.height - 0.5;
      }
      if (!down) return;
      if (Math.abs(e.clientX - down.x) > Math.abs(e.clientY - down.y) * 0.8) {
        this.yawT = (this.yawT ?? this.yaw) - (e.clientX - down.lx) * 0.0042 * (this.cam.fov / 60);
        this.settle = 0;
      }
      down.lx = e.clientX;
    }, sig);
    el.addEventListener('pointerup', (e) => {
      if (!this.on || !down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      down = null;
      if (Math.abs(dy) > 45 && Math.abs(dy) > Math.abs(dx) * 1.3) dy < 0 ? this.next() : this.prev();
    }, sig);
    el.addEventListener('pointercancel', () => (down = null), sig);
    // scroll down → next room, up → previous; one room per scroll gesture
    let acc = 0, lock = 0;
    el.addEventListener('wheel', (e) => {
      if (!this.on) return;
      e.preventDefault();
      const now = performance.now();
      if (now < lock) return void (acc = 0);
      this.autoplay(false);
      acc += e.deltaY;
      if (Math.abs(acc) < 40) return;
      acc > 0 ? this.next() : this.prev();
      acc = 0;
      lock = now + 700;
    }, { ...sig, passive: false });
    window.addEventListener('keydown', (e) => {
      if (!this.on || this.blocked || !this.canvas.offsetParent) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      const k = e.key;
      if (k.startsWith('Arrow') || k.startsWith('Page')) this.autoplay(false);
      if (k === 'ArrowDown' || k === 'PageDown') this.next();
      else if (k === 'ArrowUp' || k === 'PageUp') this.prev();
      else if (k === 'ArrowLeft') this.yawT = (this.yawT ?? this.yaw) + 0.3;
      else if (k === 'ArrowRight') this.yawT = (this.yawT ?? this.yaw) - 0.3;
      else return;
      e.preventDefault();
    }, sig);
  }

  update(dt) {
    if (!this.on) return;
    const f = this.fly;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
      let d = e * f.total, i = 0;
      while (i < f.segs.length - 1 && d > f.segs[i]) d -= f.segs[i++];
      const a = f.P[i], b = f.P[i + 1], u = f.segs[i] ? Math.min(1, d / f.segs[i]) : 1;
      this.x = a[0] + (b[0] - a[0]) * u;
      this.z = a[1] + (b[1] - a[1]) * u;
      this.eyeY = f.y0 + (f.y1 - f.y0) * e;
      this.yaw = f.yaw0 + f.dyaw * e;
      this.pitch = f.p0 + (-0.17 - f.p0) * e;
      // a soft veil while the slide passes through a wall or a floor
      this.fade.style.opacity = f.through ? String(0.55 * Math.sin(Math.PI * f.t) ** 2) : '0';
      if (f.t >= 1) {
        this.fly = null;
        this.fade.style.opacity = '';
        this.fade.style.transition = '';
      }
    }
    // guided tour: after arriving, look slowly from one side of the room to the other, then move on
    if (this.auto) {
      if (f) {
        this.dwell = 0;
        this.baseYaw = null;
      } else {
        this.baseYaw ??= this.yaw;
        this.dwell += dt;
        const HOLD = this.idx === 0 ? 5 : 4.2;
        const k = Math.min(1, this.dwell / HOLD);
        this.yaw = this.baseYaw + Math.sin(k * Math.PI * 2) * 0.32 * Math.min(1, this.dwell / 0.8);
        this.hud.style.setProperty('--wh-k', k.toFixed(3));
        if (this.dwell >= HOLD) {
          if (this.idx < this.stops.length - 1) this.next();
          else this.autoplay(false);
        }
      }
    }
    // drag glides out; the mouse leans the view a little towards where it points
    if (f) this.yawT = null;
    else if (this.yawT != null) {
      this.yaw += (this.yawT - this.yaw) * (1 - Math.exp(-dt * 7));
      if (Math.abs(this.yawT - this.yaw) < 1e-4) this.yawT = null;
    }
    const e = 1 - Math.exp(-dt * 2.2);
    this.hx = (this.hx || 0) + ((this.hmx || 0) - (this.hx || 0)) * e;
    this.hy = (this.hy || 0) + ((this.hmy || 0) - (this.hy || 0)) * e;
    this.cam.position.set(this.x, this.eyeY, this.z);
    this.cam.rotation.set(this.pitch - this.hy * 0.12, this.yaw - this.hx * 0.22, 0, 'YXZ');
  }
}
