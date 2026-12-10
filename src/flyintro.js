// A video fly-in that you steer yourself: scroll / swipe moves the camera
// forward and back through the clip. When it reaches the end it hands over
// to the room tour; scrolling up in the first room brings it back.

/** homes that have an intro clip (files live in public/fly/<id>/) */
export const FLY = {
  'chorvoq-cascade-house': { dir: '/fly/cascade-house/' },
};

export class FlyIntro {
  constructor(pane, id, { onDone } = {}) {
    const small = Math.min(innerWidth, innerHeight) < 700 || innerWidth < 900;
    const dir = FLY[id].dir;
    this.onDone = onDone;
    this.cur = 0;
    this.target = 0;
    this.done = false;
    this.el = document.createElement('div');
    this.el.className = 'fly-intro';
    this.el.innerHTML = `<video muted playsinline preload="auto" disablepictureinpicture poster="${dir}intro-first.jpg" src="${dir}intro-${small ? 'sd' : 'hd'}.mp4"></video><span class="fly-cue" aria-hidden="true"></span>`;
    pane.appendChild(this.el);
    this.v = this.el.querySelector('video');
    this.ac = new AbortController();
    const sig = { signal: this.ac.signal };
    const nudge = (d) => {
      if (this.done) return;
      this.target = Math.max(0, Math.min(1, this.target + d));
      this.el.classList.add('moved');
    };
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault();
      nudge(e.deltaY / 1600);
    }, { ...sig, passive: false });
    let y = null;
    this.el.addEventListener('pointerdown', (e) => {
      y = e.clientY;
      this.el.setPointerCapture(e.pointerId);
    }, sig);
    this.el.addEventListener('pointermove', (e) => {
      if (y == null) return;
      nudge((y - e.clientY) / (this.el.clientHeight * 1.4));
      y = e.clientY;
    }, sig);
    const up = () => (y = null);
    this.el.addEventListener('pointerup', up, sig);
    this.el.addEventListener('pointercancel', up, sig);
    window.addEventListener('keydown', (e) => {
      if (this.done || !this.el.offsetParent) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') nudge(0.12);
      else if (e.key === 'ArrowUp' || e.key === 'PageUp') nudge(-0.12);
      else return;
      e.preventDefault();
    }, sig);
    this._tick = this._tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }
  _tick() {
    this.raf = requestAnimationFrame(this._tick);
    if (this.done) return;
    const v = this.v;
    this.cur += (this.target - this.cur) * 0.09;
    if (Math.abs(this.target - this.cur) < 0.0005) this.cur = this.target;
    if (v.duration && !v.seeking) {
      const t = this.cur * (v.duration - 0.05);
      if (Math.abs(v.currentTime - t) > 1 / 60) v.currentTime = t;
    }
    if (this.target >= 1 && this.cur > 0.985) this._finish();
  }
  _finish() {
    this.done = true;
    this.el.classList.add('out');
    this.onDone?.();
  }
  /** come back from the first room: the clip shows its last frame and plays backward as you scroll up */
  back() {
    this.done = false;
    this.cur = 1;
    this.target = 0.9;
    this.el.classList.remove('out');
  }
  get visible() {
    return !this.done;
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ac.abort();
    this.el.remove();
  }
}
