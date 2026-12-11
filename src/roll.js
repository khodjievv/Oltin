// A rolling clock: each digit that changes slides up out of view while the new one rises from below
// (or the other way round when the time goes backwards), like a split-flap / odometer counter.
export function rollText(el, text) {
  const prev = el._roll || '';
  if (prev === text) return;
  const up = text >= prev; // "19:24" after "19:23" rolls up; dragging back in time rolls down
  el._roll = text;
  if (!el._cells || el._cells.length !== text.length) {
    el.textContent = '';
    el.classList.add('roll');
    el._cells = [...text].map((ch) => {
      const c = document.createElement('span');
      c.className = 'roll-c';
      const s = document.createElement('span');
      s.textContent = ch;
      c.appendChild(s);
      el.appendChild(c);
      return c;
    });
    return;
  }
  [...text].forEach((ch, i) => {
    const c = el._cells[i];
    const cur = c.lastElementChild;
    if (!cur || cur.textContent === ch) return;
    const next = document.createElement('span');
    next.textContent = ch;
    next.className = up ? 'roll-in-up' : 'roll-in-down';
    cur.className = up ? 'roll-out-up' : 'roll-out-down';
    c.appendChild(next);
    // drop old digits once they have rolled away (keep at most two in a cell)
    setTimeout(() => cur.remove(), 380);
    while (c.children.length > 2) c.firstElementChild.remove();
  });
}
