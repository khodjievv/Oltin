// The click ripple for every .btn: a ring of light spreads from the pressed point.
export function initButtonFx() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('.btn');
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect();
    const z = r.width / (b.offsetWidth || r.width) || 1; // the page is zoomed on desktop
    const dot = document.createElement('span');
    dot.className = 'fx-ripple';
    dot.style.left = `${(e.clientX - r.left) / z}px`;
    dot.style.top = `${(e.clientY - r.top) / z}px`;
    dot.style.setProperty('--fx-s', String(Math.ceil((Math.hypot(r.width, r.height) / z / 12) * 2.2)));
    b.appendChild(dot);
    dot.addEventListener('animationend', () => dot.remove());
  }, { passive: true });
}
