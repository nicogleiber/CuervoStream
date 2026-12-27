// Elegir, mover y cambiar el tamaño de los elementos sobre la vista previa.
const SNAP = 24;
const pv = document.getElementById('preview');
const NAMES = { third: 'Zócalo', 'logo-canal': 'Logo del canal', 'logo-programa': 'Logo del programa', badge: 'Cartel EN VIVO', clock: 'Reloj y clima', ticker: 'Cinta de texto', social: 'Redes y QR' };
const GOTO = { third: ['zocalos'], 'logo-canal': ['logos', 'canal'], 'logo-programa': ['logos', 'programa'], badge: ['carteles', 'badge'], clock: ['reloj', 'clock'], ticker: ['carteles', 'ticker'], social: ['reloj', 'social'] };

const nodeOf = key => key && pv.querySelector(`[data-el="${key}"]`);
// Rectángulo del elemento en medidas de la transmisión (1920×1080 o 1080×1920).
function rectOf(node) {
  const k = +pv.dataset.scale, a = node.getBoundingClientRect(), b = pstage.getBoundingClientRect();
  return { x: (a.left - b.left) / k, y: (a.top - b.top) / k, w: a.width / k, h: a.height / k };
}
const place = (box, r) => { const k = +pv.dataset.scale; Object.assign(box.style, { left: r.x * k + 'px', top: r.y * k + 'px', width: r.w * k + 'px', height: r.h * k + 'px' }); };

function drawSelection() {
  pv.querySelectorAll('.selbox,.guide').forEach(n => n.remove());
  const node = nodeOf(picked);
  if (!node) return;
  const box = el('div', 'selbox', pv); box.tabIndex = 0; box.setAttribute('role', 'button');
  box.setAttribute('aria-label', NAMES[picked] + ': flechas para mover');
  if (picked !== 'ticker') el('i', '', box);
  place(box, rectOf(node));
  box.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const r = rectOf(node), step = e.shiftKey ? 20 : 2;
    move(picked, { ...r, x: r.x + d[0] * step, y: r.y + d[1] * step });
    pv.querySelector('.selbox')?.focus();
  };
}

// Guarda la posición nueva según cómo se ubica cada elemento.
function move(key, r) {
  const p = profile(), W = fmt === 'v' ? 1080 : 1920, H = fmt === 'v' ? 1920 : 1080, a = area(fmt);
  r.x = Math.round(clampNum(r.x, a.x, W - a.x - r.w)); r.y = Math.round(key === 'ticker' ? clampNum(r.y, 0, H - r.h) : clampNum(r.y, a.top, H - a.bottom - r.h));
  if (key === 'third') {
    const t = third(), pos = t[fmt], center = r.x + r.w / 2;
    pos.align = Math.abs(center - W / 2) < SNAP * 1.5 ? 'center' : center < W / 2 ? 'left' : 'right';
    if (pos.align !== 'center') pos.margin = Math.max(0, Math.round(pos.align === 'left' ? r.x : W - r.x - r.w));
    pos.bottom = Math.max(0, Math.round(H - r.y - r.h));
  } else if (key === 'ticker') p.extras.ticker.up[fmt] = Math.max(0, Math.round(H - r.y - r.h));
  else {
    const o = key.startsWith('logo-') ? p.logos[key.slice(5)] : p.extras[key];
    (o.free ||= {})[fmt] = { x: r.x, y: r.y };
  }
  changed(true);
}
function resize(key, from, to) {
  const p = profile(), k = to.w / from.w, clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  if (key === 'third') { const t = third(); t.width = Math.round(clamp(t.width * k, 200, 1840) / 10) * 10; }
  else if (key.startsWith('logo-')) p.logos.size[fmt] = Math.round(clamp(p.logos.size[fmt] * k, 40, 500) / 2) * 2;
  else p.extras[key].scale = Math.round(clamp(p.extras[key].scale * k, .5, 3) * 100) / 100;
  changed(true);
}
// Imanes: márgenes y centro de la pantalla, con línea guía.
function magnet(r) {
  const k = +pv.dataset.scale, W = fmt === 'v' ? 1080 : 1920, H = fmt === 'v' ? 1920 : 1080, a = area(fmt), m = profile().logos.margin[fmt], L = Math.max(m, a.x), T = Math.max(m, a.top), B = Math.max(m, a.bottom);
  pv.querySelectorAll('.guide').forEach(n => n.remove());
  const line = (vertical, at) => { const g = el('div', 'guide', pv); Object.assign(g.style, vertical ? { left: at * k + 'px', top: 0, width: '1px', height: '100%' } : { top: at * k + 'px', left: 0, height: '1px', width: '100%' }); };
  for (const [target, at] of [[L, L], [(W - r.w) / 2, W / 2], [W - L - r.w, W - L]]) if (Math.abs(r.x - target) < SNAP) { r.x = target; line(true, at); break; }
  for (const [target, at] of [[T, T], [(H - r.h) / 2, H / 2], [H - B - r.h, H - B]]) if (Math.abs(r.y - target) < SNAP) { r.y = target; line(false, at); break; }
  return r;
}

pv.addEventListener('pointerdown', e => {
  if (mode !== 'config') return;
  const handle = e.target.closest('.selbox i'), inBox = e.target.closest('.selbox');
  let key = inBox ? picked : null;
  if (!key) {
    // El de más arriba entre los que contienen el punto.
    const hit = [...pv.querySelectorAll('[data-el]')].reverse().find(n => { const a = n.getBoundingClientRect(); return e.clientX >= a.left && e.clientX <= a.right && e.clientY >= a.top && e.clientY <= a.bottom; });
    key = hit?.dataset.el || null;
    picked = key;
    if (!key) return drawSelection();
    const [t, i] = GOTO[key]; tab = t; if (i) item[t] = i;
    drawRail(); drawPreview(); drawInspector();
  }
  const node = nodeOf(picked), box = pv.querySelector('.selbox');
  if (!node || !box) return;
  e.preventDefault(); box.focus({ preventScroll: true });
  const start = rectOf(node), k = +pv.dataset.scale, x0 = e.clientX, y0 = e.clientY;
  let now = { ...start }, moved = false;
  const onMove = ev => {
    const dx = (ev.clientX - x0) / k, dy = (ev.clientY - y0) / k;
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
    moved = true;
    if (handle) now = { ...start, w: Math.max(40, start.w + dx), h: Math.max(30, start.h * Math.max(40, start.w + dx) / start.w) };
    else now = picked === 'ticker' ? { ...start, y: start.y + dy } : magnet({ ...start, x: start.x + dx, y: start.y + dy });
    place(box, now);
  };
  const onUp = ev => {
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
    pv.querySelectorAll('.guide').forEach(n => n.remove());
    if (!moved || ev.type === 'pointercancel') return drawSelection();
    handle ? resize(picked, start, now) : move(picked, now);
  };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
});
