// Dibuja zócalos y logos. Lo usan la salida de OBS y la vista previa del panel.
const uid = () => Math.random().toString(36).slice(2, 9);
const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
const STYLES = { noticiero: 'Noticiero', neon: 'Neón', placa: 'Placa', vidrio: 'Cristal', linea: 'Línea', capas: 'Capas', degrade: 'Degradé', etiqueta: 'Etiquetas' };
// Las plantillas que se sacaron pasan a la más parecida de las nuevas.
const OLD_STYLES = { energico: 'placa', liquido: 'degrade', minimal: 'linea', deportivo: 'capas' };
const styleOf = t => OLD_STYLES[t.style] || t.style;
const INS = { izquierda: 'Deslizar desde la izquierda', derecha: 'Deslizar desde la derecha', abajo: 'Deslizar desde abajo', fundido: 'Fundido', lineas: 'Revelado por líneas', rebote: 'Rebote', corte: 'Corte directo' };
const IDLES = { nada: 'Quieto', gesto: 'Un brillo cada tanto', suave: 'Movimiento suave', marcado: 'Movimiento marcado', ondas: 'Cascada' };
const CORNERS = { ai: 'Arriba izquierda', ad: 'Arriba derecha', bi: 'Abajo izquierda', bd: 'Abajo derecha' };

const newLine = (text, bg, h) => ({ text, w: 100, h, bg, fg: '#ffffff', font: 'Arial', weight: '700', align: 'left', shadow: 'global' });
function newThird(n) {
  return {
    id: uid(), name: 'Zócalo ' + n, style: 'placa', gap: 6, padX: 30, padY: 0, width: 900, align: 'left', shadow: true, inAnim: 'izquierda', outAnim: 'izquierda',
    idle: 'gesto', idleSecs: 8, intensity: 1, autoHide: 0,
    h: { margin: 90, bottom: 90, scale: 1 }, v: { margin: 40, bottom: 320, scale: 1 },
    lines: [newLine('Nombre y apellido', '#e5383b', 84), newLine('Cargo o tema', '#1d2333', 56)]
  };
}
function newProfile(name) {
  const t = newThird(1);
  return {
    id: uid(), name, thirds: [t],
    logos: {
      canal: { src: '/ejemplo-canal.svg', on: true, pos: 'ad', idle: 'nada', fx: 'nada', every: 15 },
      programa: { src: '/ejemplo-programa.svg', on: true, pos: 'ai', idle: 'nada', fx: 'nada', every: 20 },
      shared: false, swap: 'cubo', swapEvery: 10, size: { h: 170, v: 180 }, margin: { h: 60, v: 70 }
    }
  };
}

function renderThird(stage, t, f) {
  // La plantilla manda salvo que haya una forma elegida.
  const box = el('div', `third st-${styleOf(t)} idle-${t.idle}` + (t.shadow ? ' shadow' : ''), stage);
  if (t.idle !== 'nada') box.classList.add('moving');
  const p = t[f], W = f === 'v' ? 1080 : 1920, align = p.align || t.align;
  box.dataset.el = 'third';
  const a = area(f), margin = Math.max(p.margin, a.x), bottom = Math.max(p.bottom, a.bottom);
  const width = Math.min(t.width, (W - 2 * margin) / p.scale);
  box.style.cssText = `width:${width}px;bottom:${bottom}px;--k:${t.intensity};--sh:0 8px 16px #0009;scale:${p.scale};`;
  if (align === 'center') { box.style.left = (W - width) / 2 + 'px'; box.style.transformOrigin = '50% 100%'; }
  else if (align === 'right') { box.style.right = margin + 'px'; box.style.transformOrigin = '100% 100%'; }
  else { box.style.left = margin + 'px'; box.style.transformOrigin = '0 100%'; }
  const inner = el('div', 'in', box);
  // Separación entre líneas (negativa = se pisan un poco) y relleno.
  const gap = t.gap ?? (styleOf(t) === 'linea' ? 2 : 6), padY = t.padY || 0;
  t.lines.forEach((l, n) => {
    const line = el('div', 'line', inner);
    if (l.shadow === 'si') line.classList.add('lshadow');
    // "no" quita la sombra propia del texto y de la caja; la global es del zócalo entero.
    line.style.cssText = `width:${l.w}%;height:${l.h + 2 * padY}px;margin-top:${n ? gap : 0}px;font-size:${l.h * .62}px;color:${l.fg};background:${l.bg};--c:${l.bg};font-family:"${l.font.replace(/["\\;]/g, '')}",sans-serif;font-weight:${l.weight};` +
      `align-self:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[l.align]};justify-content:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[l.align]}`;
    if (t.padX !== undefined) line.style.paddingLeft = line.style.paddingRight = t.padX + 'px';
    applyShape(line, l.shape || t.shape);
    const span = el('span', '', line); span.textContent = l.text;
    el('i', 'shine', line);
  });
  // Si el texto no entra, se achica en vez de cortarse.
  for (const line of inner.children) {
    const span = line.firstChild, cs = getComputedStyle(line), free = line.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (span.offsetWidth > free) span.style.scale = free / span.offsetWidth;
  }
  if (t.idle === 'gesto') box._timer = setInterval(() => { box.classList.remove('gesture'); void box.offsetWidth; box.classList.add('gesture'); }, Math.max(2, t.idleSecs) * 1000);
  return box;
}

function animateThird(box, kind, out) {
  const lines = [...box.querySelectorAll('.line')];
  const frames = {
    izquierda: [{ translate: '-130% 0', opacity: 0 }, { translate: '0 0', opacity: 1 }],
    derecha: [{ translate: '130% 0', opacity: 0 }, { translate: '0 0', opacity: 1 }],
    abajo: [{ translate: '0 400px', opacity: 0 }, { translate: '0 0', opacity: 1 }],
    fundido: [{ opacity: 0 }, { opacity: 1 }],
    rebote: [{ translate: '0 300px', opacity: 0 }, { translate: '0 -35px', opacity: 1, offset: .65 }, { translate: '0 12px', offset: .82 }, { translate: '0 0', opacity: 1 }],
    lineas: [{ clipPath: 'inset(0 100% 0 0)', opacity: 0 }, { clipPath: 'inset(0 0 0 0)', opacity: 1 }]
  }[kind];
  if (!frames) return Promise.resolve();
  const opt = { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both', direction: out ? 'reverse' : 'normal' };
  const list = kind === 'lineas' ? lines : [box];
  return Promise.all(list.map((e, i) => e.animate(frames, { ...opt, delay: (kind === 'lineas' ? (out ? list.length - 1 - i : i) * 180 : 0) }).finished));
}
function removeThird(box, kind) { clearInterval(box._timer); animateThird(box, kind, true).finally(() => box.remove()); }

// Un SVG se inserta como dibujo solo para "trazo", después de quitarle todo lo que pueda ejecutar o cargar cosas.
async function inlineSvg(src) {
  const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName !== 'svg') return null;
  svg.querySelectorAll('script,foreignObject,style,a,animate,set,iframe').forEach(n => n.remove());
  for (const n of [svg, ...svg.querySelectorAll('*')])
    for (const a of [...n.attributes])
      if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !a.value.startsWith('#'))) n.removeAttribute(a.name);
  if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${parseFloat(svg.getAttribute('width')) || 300} ${parseFloat(svg.getAttribute('height')) || 300}`);
  return document.importNode(svg, true);
}
function trace(svg) {
  svg.querySelectorAll('path,line,polyline,polygon,circle,ellipse,rect').forEach(s => {
    // Las formas ocultas o dentro de <defs> no se pueden medir: se saltean.
    if (!s.getTotalLength || s.closest('defs,clipPath,mask') || !s.getClientRects().length) return;
    const len = s.getTotalLength(), cs = getComputedStyle(s);
    const color = cs.stroke !== 'none' ? cs.stroke : (cs.fill.startsWith('url') || cs.fill === 'none' ? '#fff' : cs.fill);
    s.animate([
      { strokeDasharray: len, strokeDashoffset: len, fillOpacity: 0, stroke: color, strokeWidth: 3 },
      { strokeDasharray: len, strokeDashoffset: 0, fillOpacity: 0, stroke: color, strokeWidth: 3, offset: .7 },
      { strokeDasharray: len, strokeDashoffset: 0, fillOpacity: 1 }
    ], { duration: 2200, easing: 'ease-in-out' });
  });
}

// Destello: una luz que cruza el logo, recortada con su propia forma.
function glint(target) {
  for (const face of target.querySelectorAll('.face')) {
    const src = face.dataset.src, g = el('i', 'glint', face);
    g.style.maskImage = g.style.webkitMaskImage = `url("${src}")`;
    g.animate([{ backgroundPosition: '150% 0' }, { backgroundPosition: '-50% 0' }], { duration: 1400, easing: 'ease-in-out' }).finished.finally(() => g.remove());
  }
  target.animate([{ scale: 1 }, { scale: 1.06, offset: .45 }, { scale: 1 }], { duration: 1400, easing: 'ease-in-out' });
}

const FX = {
  nada: 'Sin efecto', desaparecer: 'Desaparece y vuelve', izquierda: 'Se corre al costado', abajo: 'Se corre hacia abajo',
  giro: 'Giro 3D', agua: 'Destello', trazo: 'Trazo que se dibuja (solo SVG)'
};
function runFx(node, kind, corner) {
  const mot = node.firstChild, side = corner.endsWith('i') ? -1 : 1;
  const o = { duration: 2600, easing: 'ease-in-out' };
  if (kind === 'desaparecer') mot.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .4, offset: .25 }, { opacity: 0, scale: .4, offset: .7 }, { opacity: 1, scale: 1 }], o);
  if (kind === 'izquierda') mot.animate([{ translate: '0' }, { translate: `${side * 180}% 0`, offset: .3 }, { translate: `${side * 180}% 0`, offset: .7 }, { translate: '0' }], o);
  if (kind === 'abajo') mot.animate([{ translate: '0' }, { translate: `0 ${corner[0] === 'a' ? 60 : 200}%`, offset: .4 }, { translate: '0' }], o);
  if (kind === 'giro') mot.animate([{ rotate: 'y 0deg' }, { rotate: 'y 360deg' }], { ...o, duration: 1400 });
  if (kind === 'agua') glint(mot);
  if (kind === 'trazo') { const s = mot.querySelector('svg'); if (s) trace(s); }
}

// Devuelve una función para desarmar (frena los temporizadores).
function renderLogos(stage, logos, f) {
  const timers = [], W = logos.size[f], a = area(f), M = Math.max(logos.margin[f], a.x), SW = f === 'v' ? 1080 : 1920, SH = f === 'v' ? 1920 : 1080;
  const place = (pos, l) => {
    const n = el('div', 'logo', stage);
    n.dataset.el = l === logos.canal ? 'logo-canal' : 'logo-programa';
    n.style.cssText = `width:${W}px;height:${W}px;${pos[0] === 'a' ? 'top:' + Math.max(logos.margin[f], a.top) + 'px' : 'bottom:' + Math.max(logos.margin[f], a.bottom) + 'px'};${pos[1] === 'i' ? 'left' : 'right'}:${M}px`;
    const free = l.free?.[f];
    if (free) Object.assign(n.style, { left: clampNum(free.x, a.x, SW - a.x - W) + 'px', top: clampNum(free.y, a.top, SH - a.bottom - W) + 'px', right: 'auto', bottom: 'auto' });
    el('div', 'mot', n); return n;
  };
  const face = (mot, l) => {
    const d = el('div', 'face', mot); d.dataset.src = l.src.replace(/["\\\n]/g, '');
    const img = el('img', '', d); img.src = l.src; img.alt = '';
    if (l.shape) applyShape(d, l.shape);
    if (l.fx === 'trazo' && /\.svg$/i.test(l.src)) inlineSvg(l.src).then(s => { if (s) { img.replaceWith(s); trace(s); } });
    return d;
  };
  const every = (secs, fn) => timers.push(setInterval(fn, Math.max(3, secs) * 1000));
  const list = [logos.canal, logos.programa].filter(l => l.on && l.src);
  if (logos.shared && list.length === 2) {
    const n = place(logos.canal.pos, logos.canal), mot = n.firstChild, faces = list.map(l => face(mot, l));
    n.classList.add('li-' + logos.canal.idle);
    faces[1].style.opacity = 0;
    let cur = 0, busy = false;
    every(logos.swapEvery, () => {
      if (busy) return; busy = true;
      const a = faces[cur], b = faces[cur = 1 - cur], o = { duration: 900, easing: 'ease-in-out', fill: 'both' };
      const d = W / 2;
      let k;
      if (logos.swap === 'cubo') {
        b.style.opacity = 1;
        a.animate([{ transform: `translateZ(-${d}px) rotateY(0) translateZ(${d}px)` }, { transform: `translateZ(-${d}px) rotateY(-90deg) translateZ(${d}px)` }], o);
        k = b.animate([{ transform: `translateZ(-${d}px) rotateY(90deg) translateZ(${d}px)` }, { transform: `translateZ(-${d}px) rotateY(0) translateZ(${d}px)` }], o);
      } else {
        const dy = logos.swap === 'deslizar' ? '60px' : '0px';
        a.animate([{ opacity: 1, translate: '0' }, { opacity: 0, translate: `0 -${dy}` }], o);
        k = b.animate([{ opacity: 0, translate: `0 ${dy}` }, { opacity: 1, translate: '0' }], o);
      }
      k.finished.then(() => { a.style.opacity = 0; b.style.opacity = 1; a.getAnimations().forEach(x => x.cancel()); b.getAnimations().forEach(x => x.cancel()); busy = false; });
    });
    if (logos.canal.fx !== 'nada') every(logos.canal.every, () => runFx(n, logos.canal.fx, logos.canal.pos));
  } else {
    const used = {};
    for (const l of list) {
      const n = place(l.pos, l); face(n.firstChild, l); n.classList.add('li-' + l.idle);
      // Dos logos en la misma esquina sin alternar: se ponen uno al lado del otro.
      if (used[l.pos] && !l.free?.[f]) n.style[l.pos[1] === 'i' ? 'left' : 'right'] = M + W + 20 + 'px';
      if (!l.free?.[f]) used[l.pos] = true;
      if (l.fx !== 'nada') every(l.every, () => runFx(n, l.fx, l.pos));
    }
  }
  return () => { timers.forEach(clearInterval); stage.querySelectorAll('.logo').forEach(n => n.remove()); };
}

function listen(cb) { new EventSource('/events').onmessage = e => cb(JSON.parse(e.data)); }
const post = (url, body) => fetch(url, { method: 'POST', body: JSON.stringify(body) });

/* ---------- Extras: reloj y clima, cinta, EN VIVO, redes con QR ---------- */
const newExtras = () => ({
  clock: { style: 'bloque', show: 'ambos', accent: '#e5383b', shape: null, pos: 'ad', every: 8, scale: 1, bg: '#1d2333', fg: '#ffffff', showCity: true, solid: true, cities: [{ name: 'Buenos Aires', lat: -34.6037, lon: -58.3816 }] },
  ticker: { scale: 1, shape: null, source: 'propios', label: 'AHORA', text: 'Escribí acá tus titulares, uno por línea', rss: '', speed: 110, bg: '#1d2333', fg: '#ffffff', labelBg: '#e5383b', up: { h: 0, v: 0 } },
  badge: { shape: null, text: 'EN VIVO', pos: 'ai', bg: '#e5383b', fg: '#ffffff', scale: 1 },
  social: { style: 'tarjeta', shape: null, title: 'Seguinos', text: '@tucanal', url: '', pos: 'bd', scale: 1, bg: '#1d2333', fg: '#ffffff' }
});
const withExtras = p => { const d = newExtras(); p.extras ||= {}; for (const k in d) { p.extras[k] ||= {}; for (const j in d[k]) if (p.extras[k][j] === undefined) p.extras[k][j] = d[k][j]; } return p; };

const skyIcon = s => !s ? '' : /thunder/.test(s) ? '⛈️' : /snow|sleet/.test(s) ? '🌨️' : /rain/.test(s) ? '🌧️' : /fog/.test(s) ? '🌫️' : /partlycloudy|fair/.test(s) ? (/night/.test(s) ? '🌙' : '⛅') : /cloudy/.test(s) ? '☁️' : /night/.test(s) ? '🌙' : '☀️';

function qrSvg(text) {
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return 'data:image/svg+xml,' + encodeURIComponent(q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }));
}

// Cada extra se arma una vez y solo se vuelve a armar si cambia su configuración.
// Cómo entra cada cartel; la salida es lo mismo al revés.
function enter(node, key, out) {
  const side = node.closest('.stack')?.dataset.pos?.[1] === 'i' ? -60 : 60;
  const from = key === 'ticker' ? { translate: '0 100%' } : key === 'badge' ? { opacity: 0, scale: .8 } : { opacity: 0, translate: side + 'px 0' };
  return node.animate([from, { opacity: 1, scale: 1, translate: '0 0' }], { duration: out ? 350 : 500, easing: out ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.2,.8,.2,1)', direction: out ? 'reverse' : 'normal', fill: 'both' });
}
function renderExtras(stage, profile, live, f, motion) {
  const x = profile.extras, L = profile.logos;
  const tickerOn = live.ticker;
  const a = area(f), tickAt = x.ticker.up[f];
  const have = stage._extras ||= {};
  const part = (key, on, cfg, build) => {
    const id = on ? JSON.stringify(cfg) : '';
    if (have[key]?.id === id) return;
    const old = have[key]; delete have[key];
    if (old && !on && motion) enter(old.node, key, true).finished.finally(old.stop);
    else old?.stop();
    if (!on) return;
    const node = el('div', 'x x-' + key, stage); node.dataset.el = key; const stop = build(node) || (() => {});
    if (cfg[0].font) node.style.fontFamily = `"${cfg[0].font}", Arial, sans-serif`;
    const free = cfg[0].free?.[f];
    if (free) { // ya armado, se conoce su tamaño y se puede meter dentro del área segura
      const z = cfg[0].scale || 1, W = f === 'v' ? 1080 : 1920, H = f === 'v' ? 1920 : 1080;
      node.style.left = clampNum(free.x, a.x, W - a.x - node.offsetWidth * z) / z + 'px';
      node.style.top = clampNum(free.y, a.top, H - a.bottom - node.offsetHeight * z) / z + 'px';
    }
    have[key] = { id, node, stop: () => { stop(); node.remove(); } };
    if (!old && motion) enter(node, key);
  };
  // Los extras de una misma esquina se apilan sin pisar a los logos.
  const corner = (node, cfg) => {
    const { pos, scale } = cfg, free = cfg.free?.[f];
    // zoom también multiplica left/top, por eso se divide.
    if (free) { node.style.zoom = scale; Object.assign(node.style, { position: 'absolute', left: free.x / scale + 'px', top: free.y / scale + 'px', zIndex: 2 }); return; }
    const M = L.margin[f];
    let stack = stage.querySelector(`.stack[data-pos="${pos}"]`);
    if (!stack) { stack = el('div', 'stack', stage); stack.dataset.pos = pos; }
    const logo = live.logos && [L.canal, L.programa].some(l => l.on && l.src && !(L.shared ? L.canal : l).free?.[f] && (L.shared ? L.canal.pos : l.pos) === pos);
    const side = Math.max(M, a.x), tape = pos[0] === 'b' && live.ticker && x.ticker.up[f] < 40 ? x.ticker.up[f] + 66 * (x.ticker.scale || 1) + 12 : 0;
    const gap = Math.max(M, pos[0] === 'a' ? a.top : a.bottom, tape) + (logo ? L.size[f] + 16 : 0);
    stack.style.cssText = `${pos[0] === 'a' ? 'top:' + gap + 'px' : 'bottom:' + gap + 'px'};${pos[1] === 'i' ? 'left' : 'right'}:${side}px;align-items:${pos[1] === 'i' ? 'flex-start' : 'flex-end'}`;
    node.style.zoom = scale;
    stack.append(node);
  };
  const layout = [safeOn, profile.shape, L.canal.free, L.programa.free, L.margin[f], L.size[f], L.shared, live.logos, L.canal.pos, L.programa.pos, L.canal.on, L.programa.on, live.ticker, x.ticker.up[f], x.ticker.scale];

  part('badge', live.badge, [x.badge, layout], n => {
    corner(n, x.badge); n.style.background = x.badge.bg; n.style.color = x.badge.fg;
    applyShape(n, x.badge.shape);
    el('i', 'dot', n); el('span', '', n).textContent = x.badge.text;
  });

  part('clock', live.clock, [x.clock, layout], n => {
    const c = x.clock; corner(n, c); n.classList.add('ck-' + c.style, 'show-' + c.show); n.style.color = c.fg; n.style.setProperty('--bg', c.bg); n.style.setProperty('--accent', c.accent);
    const time = el('b', '', n), info = el('div', 'info', n), place = el('div', 'place', info), credit = el('small', '', info);
    const bare = c.style === 'minimal' || (c.style === 'simple' && !c.solid);
    n.classList.toggle('bare', bare);
    for (const part of c.style === 'dividido' ? [time, info] : bare ? [] : [n]) applyShape(part, c.shape);
    // Con una sola ciudad se puede ocultar su nombre; con varias hace falta para saber cuál es.
    const named = c.cities.length > 1 || c.showCity !== false;
    const tick = () => time.textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    let i = 0, alive = true;
    const show = async () => {
      const city = c.cities[i++ % c.cities.length];
      if (!city) return;
      const r = await fetch(`/api/weather?lat=${city.lat}&lon=${city.lon}`).catch(() => null);
      if (!alive) return;
      const w = r && r.ok ? await r.json() : null;
      const name = named ? city.name : '';
      place.textContent = w ? [c.style === 'simple' ? '' : skyIcon(w.symbol), Math.round(w.temp) + '°', name].filter(Boolean).join(c.style === 'simple' ? ' ' : '  ') : name;
      info.hidden = !place.textContent;
      credit.textContent = w ? 'Datos: MET Norway' : '';
    };
    tick(); show();
    const a = setInterval(tick, 1000), b = setInterval(show, Math.max(4, c.every) * 1000);
    return () => { alive = false; clearInterval(a); clearInterval(b); };
  });

  part('social', live.social, [x.social, layout], n => {
    const s = x.social; corner(n, s); n.classList.add('qr-' + s.style); n.style.color = s.fg;
    if (s.style !== 'minimal') { n.style.background = s.bg; applyShape(n, s.shape, 48); }
    if (s.url.trim()) { const img = el('img', '', n); try { img.src = qrSvg(s.url.trim()); } catch { img.remove(); } if (s.shape || generalShape) { const q = applyShape(img, s.shape); if (q.style.borderRadius.startsWith('999')) q.style.borderRadius = '16px'; if (q.style.clipPath !== 'none') q.style.clipPath = 'none'; } }
    const d = el('div', '', n); el('b', '', d).textContent = s.title;
    for (const line of s.text.split('\n').filter(Boolean)) el('div', '', d).textContent = line;
  });

  part('ticker', tickerOn, [x.ticker, f, profile.shape, safeOn], n => {
    const t = x.ticker; const z = t.scale || 1; n.style.cssText = `zoom:${z};bottom:${tickAt / z}px;padding:0 ${a.x / z}px;background:${t.bg};color:${t.fg}`;
    if (t.label) { const l = el('b', '', n); l.textContent = t.label; l.style.background = t.labelBg; }
    const win = el('div', 'win', n), track = el('div', 'track', win);
    let alive = true, news = [];
    const own = t.source === 'rss' ? [] : t.text.split('\n').map(s => s.trim()).filter(Boolean);
    const load = async () => {
      if (t.source === 'propios') return;
      const r = await fetch('/api/feed').catch(() => null);
      if (r && r.ok) { const d = await r.json(); news = d.items.map(i => d.title ? `${i} (${d.title})` : i); }
    };
    const run = () => {
      if (!alive) return;
      const items = [...own, ...news];
      track.textContent = items.join('   •   ');
      if (!items.length) return setTimeout(run, 3000);
      const from = win.clientWidth, dist = from + track.scrollWidth;
      track.animate([{ translate: from + 'px' }, { translate: -track.scrollWidth + 'px' }], { duration: dist / Math.max(30, t.speed) * 1000 }).finished.then(run, () => {});
    };
    load().then(run);
    const timer = setInterval(load, 5 * 60000);
    return () => { alive = false; clearInterval(timer); };
  });
}

/* ---------- Formas de las esquinas ---------- */
const newShape = (kind = 'round', r = 16) => ({ kind, r: [r, r, r, r] });
const PRESETS = { plantilla: 'Según cada plantilla', minimal: 'Minimalista', cuadrado: 'Cuadrado', redondeado: 'Redondeado', pildora: 'Muy redondeado', cortado: 'Cortado en diagonal' };
const presetShape = p => ({ plantilla: null, minimal: newShape('round', 6), cuadrado: newShape('round', 0), redondeado: newShape('round', 22), pildora: newShape('round', 999), cortado: newShape('cut', 22) })[p];
let generalShape = null; // lo fija quien dibuja, según el programa

/* ---------- Áreas seguras: nada se dibuja donde la pantalla o las redes lo pueden tapar ---------- */
const SAFE = { h: { x: 96, top: 54, bottom: 54 }, v: { x: 54, top: 150, bottom: 230 } };
let safeOn = true;
const area = f => safeOn ? SAFE[f] : { x: 0, top: 0, bottom: 0 };
const clampNum = (n, a, b) => Math.max(a, Math.min(n, Math.max(a, b)));

function applyShape(node, own, max = 999) {
  const s = own || generalShape;
  if (!s) return node;
  const [a, b, c, d] = s.r.map(n => Math.min(max, Math.max(0, +n || 0)));
  if (s.kind === 'cut') {
    const m = n => `min(${n}px, 50%)`;
    node.style.borderRadius = '0';
    node.style.clipPath = `polygon(${m(a)} 0, calc(100% - ${m(b)}) 0, 100% ${m(b)}, 100% calc(100% - ${m(c)}), calc(100% - ${m(c)}) 100%, ${m(d)} 100%, 0 calc(100% - ${m(d)}), 0 ${m(a)})`;
  } else {
    node.style.borderRadius = `${a}px ${b}px ${c}px ${d}px`;
    node.style.clipPath = 'none';
    node.style.overflow = 'hidden';
  }
  return node;
}
const useGeneral = p => { generalShape = p.shape || null; safeOn = p.safe !== false; };

/* ---------- Estilos completos: visten todos los gráficos de una vez ---------- */
// [nombre, plantilla de zócalo, tipografía, fondo principal, texto, fondo secundario, texto, acento, forma, reloj, redes]
const LOOKS = {
  cuervo: ['Cuervo', 'placa', 'Segoe UI', '#9b1b30', '#ffffff', '#0c0c16', '#ffffff', '#3f45c4', 'cuadrado', 'fila', 'tarjeta'],
  noticiero: ['Noticiero', 'noticiero', 'Arial', '#c1121f', '#ffffff', '#f4f4f5', '#14213d', '#c1121f', 'cuadrado', 'dividido', 'tarjeta'],
  neon: ['Neón', 'neon', 'Trebuchet MS', '#22d3ee', '#ffffff', '#d946ef', '#ffffff', '#22d3ee', 'redondeado', 'bloque', 'vertical'],
  cristal: ['Cristal', 'vidrio', 'Segoe UI', '#475569', '#ffffff', '#0f172a', '#e2e8f0', '#7dd3fc', 'redondeado', 'bloque', 'tarjeta'],
  revista: ['Revista', 'linea', 'Georgia', '#e11d48', '#ffffff', '#f8fafc', '#ffffff', '#e11d48', 'cuadrado', 'simple', 'minimal'],
  capas: ['Capas', 'capas', 'Bahnschrift', '#facc15', '#111111', '#18181b', '#ffffff', '#facc15', 'cuadrado', 'fila', 'tarjeta'],
  atardecer: ['Atardecer', 'degrade', 'Verdana', '#ea580c', '#ffffff', '#7c3aed', '#ffffff', '#fbbf24', 'redondeado', 'fila', 'vertical'],
  etiquetas: ['Etiquetas', 'etiqueta', 'Arial', '#ffffff', '#111111', '#111111', '#ffffff', '#111111', 'minimal', 'bloque', 'tarjeta']
};
// Estilos cuyos carteles usan un fondo propio en vez del color secundario del zócalo.
const PANEL = { neon: ['#160b26', '#ffffff'], revista: ['#111318', '#ffffff'], etiquetas: ['#ffffff', '#111111'] };
function styleThird(t, key) {
  const [, style, font, bg, fg, bg2, fg2] = LOOKS[key];
  Object.assign(t, { style, shape: null });
  t.lines.forEach((l, i) => Object.assign(l, { font, bg: i ? bg2 : bg, fg: i ? fg2 : fg, shape: null }));
}
function applyLook(p, key) {
  const [, , font, bg, fg, bg2, fg2, accent, shape, clock, social] = LOOKS[key], x = p.extras;
  p.look = key; p.preset = shape; p.shape = presetShape(shape);
  p.thirds.forEach(t => styleThird(t, key));
  const [panel, ink] = PANEL[key] || [bg2, fg2], base = { bg: panel, fg: ink, font, shape: null };
  Object.assign(x.clock, base, { accent, style: clock, solid: clock !== 'simple' });
  Object.assign(x.social, base, { style: social });
  Object.assign(x.ticker, base, { labelBg: accent });
  // El rótulo de la cinta y el cartel van en blanco: con acento claro se usa el color principal.
  const dark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 < 150; };
  const strong = [accent, bg, bg2].find(dark) || '#9b1b30';
  x.ticker.labelBg = strong;
  Object.assign(x.badge, { bg: strong, fg: '#ffffff', font, shape: null });
  if (p.call) Object.assign(p.call, { bg: dark(panel) ? panel : '#111318', border: accent, nameBg: bg, nameFg: fg, nameFont: font, shape: null });
}

/* ---------- pantalla de previa, pausa y cierre ---------- */
const SCREENS = {
  noticiero: ['Noticiero', 'Arial', '#14213d', '#c1121f', '#ffffff'],
  neon: ['Neón', 'Trebuchet MS', '#0b0718', '#d946ef', '#ffffff'],
  cancha: ['Cancha', 'Impact', '#0a2a66', '#b3122f', '#ffffff'],
  tecno: ['Tecnológica', 'Bahnschrift', '#061018', '#22d3ee', '#e6fbff'],
  vinilo: ['Vinilo', 'Georgia', '#2a1810', '#f59e0b', '#fff4e0'],
  noche: ['Noche de estudio', 'Segoe UI', '#0f1030', '#fb7185', '#fff7f9']
};
const newScreen = () => ({
  template: 'noticiero', titleFont: '', textFont: '', bg: '', accent: '', fg: '', media: '', doneText: '¡Ya arrancamos!',
  logos: true, social: true, ticker: false, song: true, images: false,
  texts: [{ id: 'previa', name: 'Previa', title: 'Ya empezamos', sub: 'Acomodate, en un ratito arrancamos' },
    { id: 'pausa', name: 'Pausa', title: 'Ya volvemos', sub: 'No te vayas' },
    { id: 'cierre', name: 'Cierre', title: 'Gracias por acompañar', sub: 'Nos vemos en el próximo vivo' }]
});
const screenOf = p => Object.assign(newScreen(), p.screen || {});
const songName = file => (file || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');

// Dibuja la pantalla. "show" es { title, sub, until, song, photo, fit }.
function makeScreen(stage, f, before) {
  const root = el('div', 'scr'); root.hidden = true;
  stage.insertBefore(root, before || null);
  const back = el('div', 'scr-back', root);
  el('i', 'fx1', back); el('i', 'fx2', back); el('i', 'fx3', back);
  const media = el('div', 'scr-media', root), shade = el('div', 'scr-shade', root);
  const body = el('div', 'scr-body', root), main = el('div', 'scr-main', body), side = el('div', 'scr-side', body);
  const title = el('h1', '', main), sub = el('p', '', main), count = el('div', 'scr-count', main);
  const song = el('div', 'scr-song', root);
  el('i', '', song); el('i', '', song); el('i', '', song);
  const songText = el('span', '', song);
  let timer = 0, mediaSrc = '', photoSrc = '', data = null, visible = false;

  function tick() {
    if (!data?.until) { count.hidden = true; return; }
    const left = Math.ceil((data.until - Date.now()) / 1000);
    count.hidden = false; count.classList.toggle('done', left <= 0);
    if (left <= 0) { count.textContent = data.done; return; }
    const h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60, s = left % 60, two = n => String(n).padStart(2, '0');
    count.textContent = (h ? h + ':' + two(m) : two(m)) + ':' + two(s);
  }
  function update(profile, show) {
    if (!show) {
      if (!visible) return;
      visible = false; clearInterval(timer);
      const out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' });
      out.finished.then(() => { if (!visible) { root.hidden = true; media.textContent = ''; mediaSrc = ''; side.textContent = ''; photoSrc = ''; } out.cancel(); }, () => {});
      return;
    }
    const s = screenOf(profile), [, font, bg, accent, fg] = SCREENS[s.template] || SCREENS.noticiero;
    data = { until: show.until, done: s.doneText };
    root.className = 'scr scr-' + (SCREENS[s.template] ? s.template : 'noticiero') + (f === 'v' ? ' v' : '');
    root.style.cssText = `--bg:${s.bg || bg};--ac:${s.accent || accent};--fg:${s.fg || fg}`;
    title.style.fontFamily = `"${s.titleFont || font}", Arial, sans-serif`;
    sub.style.fontFamily = count.style.fontFamily = `"${s.textFont || s.titleFont || font}", Arial, sans-serif`;
    title.textContent = show.title; sub.textContent = show.sub;
    if (s.media !== mediaSrc) {
      mediaSrc = s.media; media.textContent = '';
      if (mediaSrc) {
        const video = /\.(mp4|webm)$/i.test(mediaSrc), n = el(video ? 'video' : 'img', '', media);
        if (video) Object.assign(n, { muted: true, loop: true, autoplay: true, playsInline: true });
        n.src = mediaSrc;
      }
    }
    const clipBg = media.querySelector('video'); // en modo liviano el fondo queda quieto
    if (clipBg) show.lite ? clipBg.pause() : clipBg.play().catch(() => {});
    back.hidden = !!mediaSrc; shade.hidden = !mediaSrc;
    const photo = s.images && show.photo ? '/folder/images/' + encodeURIComponent(show.photo) : '';
    body.classList.toggle('split', !!photo); side.hidden = !photo;
    side.classList.toggle('fill', show.fit === 'llenar');
    if (photo !== photoSrc) {
      photoSrc = photo;
      const old = [...side.children];
      if (photo) {
        const n = el('img', '', side); n.src = photo;
        n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600 }).finished.then(() => old.forEach(o => o.remove()), () => {});
      } else side.textContent = '';
    }
    song.hidden = !(s.song && show.song); songText.textContent = songName(show.song);
    // El título se achica si no entra.
    title.style.fontSize = '';
    for (let size = parseFloat(getComputedStyle(title).fontSize); title.scrollHeight > size * 2.5 && size > 40; size -= 6) title.style.fontSize = size - 6 + 'px';
    clearInterval(timer); timer = setInterval(tick, 250); tick();
    if (!visible) {
      visible = true; root.hidden = false;
      root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
      main.animate([{ translate: '0 40px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 800, delay: 200, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    }
  }
  return { root, update };
}

// Modo liviano: el mismo programa sin movimientos decorativos (las entradas y salidas quedan).
const still = p => ({ ...p,
  thirds: p.thirds.map(t => ({ ...t, idle: 'nada' })),
  logos: { ...p.logos, canal: { ...p.logos.canal, idle: 'nada', fx: 'nada' }, programa: { ...p.logos.programa, idle: 'nada', fx: 'nada' } } });

/* ---------- momentos, columnas y escaleta ---------- */
const newMoment = (name, extra = {}) => ({
  id: uid(), name, kind: 'momento', els: { logos: 'on', clock: 'on', ticker: 'off', social: '', badge: '' },
  third: '', screen: '', layout: 'off', guests: [], sound: '', photos: false, images: '', videos: '', notes: '', thirds: [], ...extra
});
function newProgram(p) {
  const first = p.thirds[0]?.id || '';
  const momentos = [
    newMoment('Previa', { screen: 'previa', layout: '' }),
    newMoment('Arranque', { third: first, sound: 'cortina-entrada' }),
    newMoment('Charla', { third: first }),
    newMoment('Entrevista', { third: first, layout: 'grande', guests: ['s1'] }),
    newMoment('Columna', { kind: 'columna', third: first, thirds: first ? [first] : [], sound: 'cortina-entrada' }),
    newMoment('Pausa', { screen: 'pausa', layout: '' }),
    newMoment('Cierre', { screen: 'cierre', layout: '', sound: 'cortina-salida' })
  ];
  const rundown = [0, 1, 2, 5, 6].map(i => ({ id: uid(), momento: momentos[i].id }));
  return { momentos, rundown };
}
// Completa lo que le falte a un programa guardado con una versión anterior. Devuelve true si agregó algo.
function withProgram(p) {
  if (p.momentos && p.screen) return false;
  if (!p.momentos) Object.assign(p, newProgram(p));
  p.screen = screenOf(p);
  return true;
}
