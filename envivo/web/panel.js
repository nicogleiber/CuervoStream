const $ = id => document.getElementById(id);
let S = null, live = {}, sel = null, fmt = 'h', fonts = { installed: [], google: [] }, clearLogos = () => {}, pbox = null;
let saveTimer = null, saving = false, dirty = false, pstage = null, director = null;
// mode: 'live' es lo que se usa transmitiendo; 'config' es todo el diseño.
let mode = 'live', tab = 'estilos', view = 'design', picked = null;
const openPanels = new Set(['l0']);
const profile = () => S.profiles.find(p => p.id === S.active) || S.profiles[0];
const third = () => profile().thirds.find(t => t.id === sel) || profile().thirds[0];
const complete = p => { const q = withCall(withExtras(p)); withProgram(q); return q; };

const ICONS = {
  programa: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  pantallas: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M10 8v6M14 8v6M8 22h8"/>',
  estilos: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.500-2s0-2.500 2-2.500H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.500" cy="11" r="1"/><circle cx="11" cy="7.500" r="1"/><circle cx="15.500" cy="8.500" r="1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  zocalos: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 14h10M7 17h6"/>',
  logos: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  carteles: '<path d="M3 10v4h3l8 4V6l-8 4zM18 9a4 4 0 0 1 0 6"/>',
  extras: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 17.5h7M17.5 14v7"/>',
  invitados: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.500 6.500 0 0 1 13 0M16 5a3.5 3.500 0 0 1 0 6.500M18 14a6 6 0 0 1 3.500 6"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  play: '<path d="M7 5l12 7-12 7z"/>'
};
const TABS = { estilos: 'Estilos', zocalos: 'Zócalo', logos: 'Logos', reloj: 'Reloj y QR', carteles: 'Carteles', pantallas: 'Pantallas', programa: 'Programa', invitados: 'Invitados', ajustes: 'Ajustes' };
// Paneles con más de un elemento: primero se elige cuál.
const ITEMS = { logos: { canal: 'Canal', programa: 'Programa' }, reloj: { clock: 'Reloj y temperatura', social: 'Redes y QR' }, carteles: { badge: 'EN VIVO', ticker: 'Cinta' } };
const P = { tamano: 'Tamaño', color: 'Color', tipo: 'Tipografía', forma: 'Forma', posicion: 'Alineación' };
const PROPS = {
  programa: { escaleta: 'Escaleta', momentos: 'Momentos' },
  pantallas: { plantilla: 'Plantilla', texto: 'Textos', color: 'Colores y letra', extras: 'Qué muestra', carpetas: 'Carpetas' },
  zocalos: { texto: 'Texto', ...P, animacion: 'Animación' },
  logos: { archivo: 'Archivo', tamano: P.tamano, forma: P.forma, posicion: P.posicion, animacion: 'Animación' },
  reloj: { contenido: 'Texto', ...P },
  carteles: { contenido: 'Texto', ...P },
  invitados: { sala: 'Sala', camara: 'Audio', tamano: P.tamano, color: P.color, tipo: P.tipo, forma: P.forma, mensajes: 'Mensajes' }
};
const item = { logos: 'canal', reloj: 'clock', carteles: 'badge' }, prop = {};

/* ---------- guardar y deshacer ---------- */
let past = [], future = [], base = '', histTimer = null;
const snap = () => JSON.stringify({ active: S.active, profiles: S.profiles });
function commitHistory() {
  clearTimeout(histTimer); histTimer = null;
  const now = snap();
  if (now === base) return;
  past.push(base); if (past.length > 60) past.shift();
  base = now; future = []; drawTop();
}
function travel(from, to) {
  if (histTimer) commitHistory();
  if (!from.length) return;
  to.push(base); base = from.pop();
  Object.assign(S, JSON.parse(base));
  dirty = true; flush(); drawAll();
}
const undo = () => travel(past, future), redo = () => travel(future, past);

function status(msg) { const s = $('status'); if (s) s.textContent = msg; }
let toastTimer;
function toast(msg, withUndo) {
  const t = $('toast'); t.textContent = ''; el('span', '', t).textContent = msg;
  if (withUndo) button(t, 'Deshacer', () => { undo(); t.textContent = ''; });
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.textContent = '', 6000);
}
async function flush() {
  if (saving) return;
  saving = true;
  while (dirty) {
    dirty = false;
    const r = await fetch('/api/state', { method: 'PUT', body: JSON.stringify(S) }).catch(() => null);
    if (r && r.ok) { S.rev = (await r.json()).rev; status('Guardado'); }
    else if (r && r.status === 409) { toast('Otra ventana guardó cambios. Recargando…'); setTimeout(() => location.reload(), 1200); return; }
    else status('No se pudo guardar. Reiniciá CuervoStream.');
  }
  saving = false;
}
function changed(redraw) {
  dirty = true; status('Guardando…');
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 350);
  clearTimeout(histTimer); histTimer = setTimeout(commitHistory, 600);
  drawPreview(); drawDeck();
  if (redraw) { drawInspector(); drawTop(); }
}

/* ---------- piezas de interfaz ---------- */
const icon = (name, parent) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[name]; parent.append(s); return s; };
const button = (parent, text, fn, cls, ic) => { const b = el('button', cls, parent); b.type = 'button'; if (ic) icon(ic, b); if (text) el('span', '', b).textContent = text; b.onclick = fn; return b; };
function group(parent, title) { const g = el('div', 'card', parent); if (title) el('strong', '', g).textContent = title; return g; }
// Panel plegable que recuerda si estaba abierto.
function panel(parent, key, title) {
  const d = el('details', 'panel', parent); d.open = openPanels.has(key);
  el('summary', '', d).textContent = title;
  d.ontoggle = () => d.open ? openPanels.add(key) : openPanels.delete(key);
  return el('div', '', d);
}
// Un control atado a obj[key]. type: text, number, color, check o un objeto de opciones.
function field(parent, label, obj, key, type, extra = {}, redraw = false) {
  const l = el('label', '', parent); el('span', '', l).textContent = label;
  let i;
  if (typeof type === 'object') {
    i = el('select', '', l);
    for (const [v, t] of Object.entries(type)) { const o = el('option', '', i); o.value = v; o.textContent = t; }
    i.value = obj[key];
  } else {
    i = el('input', '', l); i.type = type === 'check' ? 'checkbox' : type;
    const { list, ...rest } = extra; Object.assign(i, rest);
    if (type === 'check') i.checked = obj[key]; else i.value = obj[key];
    if (list) i.setAttribute('list', list);
  }
  let hex = null;
  if (type === 'color') {
    hex = el('input', 'hex', l); hex.type = 'text'; hex.value = i.value.toUpperCase(); hex.maxLength = 7; hex.spellcheck = false;
    hex.setAttribute('aria-label', label + ', código #HEX');
    hex.oninput = () => {
      const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.value.trim());
      if (!m) return;
      const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
      i.value = '#' + h; i.oninput(null);
    };
    hex.onchange = () => { hex.value = i.value.toUpperCase(); };
  }
  i.oninput = e => {
    if (hex && e) hex.value = i.value.toUpperCase();
    if (type === 'check') obj[key] = i.checked;
    else if (type === 'number') { const n = parseFloat(i.value); if (!isFinite(n) || (extra.min !== undefined && n < extra.min)) return; obj[key] = n; }
    else obj[key] = i.value;
    changed(redraw);
  };
  return i;
}
// Editor de esquinas. "Usar la general" deja el elemento siguiendo el estilo de todo.
function shapeField(parent, obj, label = 'Esquinas') {
  const box = el('div', 'col', parent);
  const draw = () => {
    box.textContent = '';
    const s = obj.shape, mode = { v: !s ? 'general' : s.kind };
    const m = field(box, label, mode, 'v', { general: 'Usar la general', round: 'Redondeadas', cut: 'Cortadas en diagonal' });
    m.oninput = () => { obj.shape = m.value === 'general' ? null : { kind: m.value, r: s ? s.r : [16, 16, 16, 16] }; draw(); changed(); };
    if (!s) return;
    const all = { v: s.r[0] }, inputs = [];
    const a = field(box, 'Las cuatro', all, 'v', 'number', { min: 0, max: 999, step: 2 });
    a.oninput = () => { const n = parseFloat(a.value); if (!(n >= 0)) return; s.r = [n, n, n, n]; inputs.forEach(i => i.value = n); changed(); };
    const d = el('details', '', box); el('summary', '', d).textContent = 'Cada esquina por separado';
    d.open = new Set(s.r).size > 1;
    ['Arriba izquierda', 'Arriba derecha', 'Abajo derecha', 'Abajo izquierda'].forEach((n, k) => inputs.push(field(d, n, s.r, k, 'number', { min: 0, max: 999, step: 2 })));
  };
  draw();
}
function dialog(title, build) {
  const d = $('dlg'); d.textContent = ''; el('h2', '', d).textContent = title;
  build(d); if (!d.open) d.showModal();
}
// No se usa prompt(): dentro de OBS no siempre aparece.
function ask(title, value, done) {
  dialog(title, d => {
    const form = el('form', 'col', d); form.method = 'dialog';
    const i = el('input', '', form); i.type = 'text'; i.value = value; i.required = true; i.setAttribute('aria-label', title);
    const row = el('div', 'group', form);
    button(row, 'Cancelar', () => d.close());
    el('button', 'main', row).textContent = 'Aceptar';
    form.onsubmit = () => { if (i.value.trim()) done(i.value.trim()); };
    setTimeout(() => i.select());
  });
}
function copy(text, b) {
  const label = b.querySelector('span'), t = label.textContent;
  const manual = () => ask('Copiá el enlace (Ctrl+C)', text, () => {});
  if (!navigator.clipboard) return manual();
  navigator.clipboard.writeText(text).then(() => { label.textContent = '¡Copiado!'; setTimeout(() => label.textContent = t, 1200); }, manual);
}
async function help() {
  const info = () => fetch('/api/info').then(r => r.json());
  const i = await info();
  dialog('Conectar el celular', d => {
    el('p', '', d).textContent = `PIN: ${i.pin}\nCon el celular en el mismo wifi, escaneá el código o escribí la dirección completa, con "http://":\n${i.urls.join('\n') || 'No encontré una red'}`;
    if (i.urls[0]) { const img = el('img', 'qr', d); img.src = qrSvg(i.urls[0]); img.alt = 'Código QR de ' + i.urls[0]; }
    el('h3', '', d).textContent = 'Equipos que intentaron entrar';
    const list = el('div', 'visitors', d); list.setAttribute('aria-live', 'polite');
    const show = data => {
      list.textContent = '';
      for (const v of data.visitors) el('p', v.live ? 'ok' : '', list).textContent = `${v.device} (${v.ip}): ${v.live ? 'conectado ahora' : v.status + ', hace ' + v.ago + ' s'}`;
      if (!data.visitors.length) el('p', '', list).textContent = 'Todavía no llegó nada. Si ya probaste en el celular, el pedido no llega a la PC: abrí "Configurar Windows.cmd", revisá el antivirus y que no sea la red de invitados del wifi.';
    };
    show(i);
    const timer = setInterval(async () => { if (!d.open || !list.isConnected) return clearInterval(timer); show(await info()); }, 2000);
    el('p', 'note', d).textContent = 'Los gráficos ya están en tu escena. Para sumarlos a otra: Herramientas > Agregar gráficos a esta escena.\nCon el panel a la vista, teclado numérico: 1 a 9 sonidos y 0+1 a 0+9 zócalos; Espacio: siguiente paso; Escape: quitar todo.\nDesde cualquier programa, con Ctrl+Alt: 1 a 9 zócalos, 0 ocultar, L logos, V cartel, C reloj, T cinta, R redes, G/D/P disposiciones, X sin invitados.';
    button(d, 'Cerrar', () => d.close(), 'main');
  });
}

/* ---------- barra y pestañas ---------- */
function drawTop() {
  const top = $('top'), was = $('status')?.textContent || ''; top.textContent = '';
  document.body.classList.toggle('live', mode === 'live'); document.body.classList.toggle('config', mode === 'config');
  const mark = el('img', '', top); mark.src = '/cuervo.svg'; mark.alt = ''; mark.height = 30;
  el('strong', 'brand', top).textContent = 'CuervoStream';
  const s = el('select', '', top); s.setAttribute('aria-label', 'Programa');
  for (const p of S.profiles) { const o = el('option', '', s); o.value = p.id; o.textContent = p.name; }
  s.value = profile().id; s.onchange = () => { S.active = s.value; sel = null; picked = null; changed(true); };
  if (mode === 'config') {
    button(top, 'Nuevo programa', () => ask('Nombre del programa nuevo', '', n => { const p = complete(newProfile(n)); S.profiles.push(p); S.active = p.id; changed(true); }));
    button(top, 'Renombrar', () => ask('Nombre del programa', profile().name, n => { profile().name = n; changed(true); }));
  }
  el('span', 'spacer', top);
  el('span', '', top).id = 'status'; status(was);
  if (mode === 'config') {
    const u = button(top, '', undo, 'ghost', 'undo'); u.title = 'Deshacer (Ctrl+Z)'; u.setAttribute('aria-label', 'Deshacer'); u.disabled = !past.length;
    const r = button(top, '', redo, 'ghost', 'redo'); r.title = 'Rehacer (Ctrl+Y)'; r.setAttribute('aria-label', 'Rehacer'); r.disabled = !future.length;
    button(top, 'Conectar', help, '', 'link');
    button(top, 'Volver a En vivo', () => setMode('live'), 'main', 'back');
  } else button(top, 'Configuración', () => setMode('config'), '', 'gear');
}
function setMode(m) { mode = m; picked = null; drawAll(); }
function go(t, i) { mode = 'config'; tab = t; if (i) item[t] = i; drawAll(); }
function drawRail() {
  const rail = $('rail'); rail.textContent = ''; document.body.dataset.tab = tab;
  for (const [k, name] of Object.entries(TABS)) {
    const b = button(rail, name, () => { picked = null; tab = k; drawRail(); drawPreview(); drawInspector(); drawDeck(); }, '', k);
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', tab === k);
  }
}

/* ---------- vista previa ---------- */
// "auto": en la pestaña En vivo se ve lo que está al aire; en las demás, todo lo editable.
const designing = () => mode === 'config' && view === 'design';
function drawPreview() {
  const simple = mode === 'live' && isSimple(false);
  document.body.classList.toggle('simple', simple);
  if (simple) { clearLogos(); if (pbox) clearInterval(pbox._timer); if (pstage) Object.values(pstage._extras || {}).forEach(e => e.stop()); pbox = pstage = null; $('preview').textContent = ''; return; }
  const box = $('preview'), W = fmt === 'v' ? 1080 : 1920, H = fmt === 'v' ? 1920 : 1080;
  const avail = box.parentElement.clientWidth, maxH = Math.max(300, innerHeight - (mode === 'live' ? 150 : 330));
  const scale = Math.min(avail / W, (fmt === 'v' ? Math.max(maxH, 460) : maxH) / H);
  box.style.width = W * scale + 'px'; box.style.height = H * scale + 'px'; box.dataset.scale = scale;
  clearLogos(); if (pbox) clearInterval(pbox._timer);
  if (pstage) Object.values(pstage._extras || {}).forEach(e => e.stop());
  box.textContent = '';
  const stage = pstage = el('div', 'stage ' + fmt, box); stage.style.transform = `scale(${scale})`;
  const p = profile(), all = designing();
  useGeneral(p);
  const seen = all ? { ...live, logos: true, clock: true, ticker: true, badge: true, social: true } : live;
  if (live.call && (tab === 'invitados' || !all)) {
    const c = all ? { ...live.call, layout: live.call.layout === 'off' ? 'iguales' : live.call.layout, on: { s1: true, s2: true, s3: true } } : live.call;
    makeCall(stage, fmt, { live: false }).update(p, all ? c : { ...c, present: live.call.present });
  }
  // La pantalla se ve en su pestaña, o si está al aire.
  const editing = mode === 'config' && tab === 'pantallas', sc = live.screen || {};
  let drawn = seen;
  if (editing || (sc.on && !all)) {
    const o = screenOf(p), t = o.texts.find(x => x.id === screenSample) || o.texts[0] || {};
    drawn = { ...seen, onAir: '', badge: false, clock: false, logos: o.logos, social: o.social, ticker: o.ticker };
    makeScreen(stage, fmt).update(p, sc.on && !editing ? { title: sc.title, sub: sc.sub, until: sc.until, song: sc.music ? sc.song : '', photo: live.photo?.file, fit: live.photo?.fit }
      : { title: t.title || '', sub: t.sub || '', until: Date.now() + 300500, song: 'Nombre del tema', photo: live.photo?.file, fit: live.photo?.fit });
  }
  clearLogos = drawn.logos ? renderLogos(stage, p.logos, fmt) : () => {};
  renderExtras(stage, p, drawn, fmt);
  const onAir = p.thirds.find(t => t.id === drawn.onAir), shown = editing || (sc.on && !all) ? null : all ? third() : onAir;
  pbox = shown ? renderThird(stage, shown, fmt) : null;
  if (safeOn && mode === 'config') { const a = area(fmt); Object.assign(el('div', 'safe', stage).style, { left: a.x + 'px', right: a.x + 'px', top: a.top + 'px', bottom: a.bottom + 'px' }); }
  drawTools();
  if (window.drawSelection) drawSelection();
}
function drawTools() {
  const bar = $('tools'); bar.textContent = '';
  const seg = (items, value, set) => { const g = el('div', 'seg', bar); for (const [k, t] of items) { const b = button(g, t, () => set(k), value === k ? 'sel' : ''); b.setAttribute('aria-pressed', value === k); } };
  seg([['h', 'Horizontal'], ['v', 'Vertical']], fmt, k => { fmt = k; drawPreview(); drawInspector(); });
  if (mode === 'config') seg([['air', 'Al aire'], ['design', 'Diseño']], view === 'design' ? 'design' : 'air', k => { view = k; drawPreview(); });
  if (mode === 'config' && tab === 'zocalos' && pbox) {
    button(bar, 'Probar entrada', () => animateThird(pbox, third().inAnim, false), '', 'play');
    button(bar, 'Probar salida', () => animateThird(pbox, third().outAnim, true).then(() => setTimeout(drawPreview, 500)), '', 'play');
  }
}

/* ---------- controles de vivo (siempre a mano) ---------- */
const liveAct = (action, id, value) => sendLive({ action, id, value });
function toggle(parent, text, on, fn) {
  const b = button(parent, text, fn, on ? 'on' : ''); b.setAttribute('aria-pressed', !!on);
  if (on) el('span', 'badge', b).textContent = 'AL AIRE';
  return b;
}
function drawDeck() {
  if (!S) return;
  liveControls($('deck'), profile(), live, { texts: mode === 'live', compact: mode !== 'live', onMode: () => drawPreview() });
}

/* ---------- panel de propiedades: un panel por elemento, una pestaña por propiedad ---------- */
const elementOf = () => tab === 'logos' || tab === 'reloj' || tab === 'carteles' ? item[tab] : null;
const current = () => { const p = Object.keys(PROPS[tab] || {}); return p.includes(prop[tab]) ? prop[tab] : p[0]; };
function drawInspector() {
  const head = $('ihead'), tabs = $('subtabs'), body = $('ibody'), scroll = head.parentElement.scrollTop;
  head.textContent = ''; tabs.textContent = ''; body.textContent = '';
  el('h2', '', head).textContent = TABS[tab];
  if (ITEMS[tab]) {
    const seg = el('div', 'seg wide', head);
    for (const [k, name] of Object.entries(ITEMS[tab])) {
      const b = button(seg, name, () => { item[tab] = k; picked = null; drawPreview(); drawInspector(); }, elementOf() === k ? 'sel' : '');
      b.setAttribute('aria-pressed', elementOf() === k);
    }
  }
  for (const [k, name] of Object.entries(PROPS[tab] || {})) {
    const b = button(tabs, name, () => { prop[tab] = k; drawInspector(); });
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', current() === k);
  }
  ({ estilos: panelLooks, zocalos: panelThirds, logos: panelLogos, reloj: panelExtra, carteles: panelExtra, pantallas: panelScreens, programa: panelProgram, invitados: panelGuests, ajustes: panelSettings })[tab](body, head);
  $('room').hidden = !(tab === 'invitados' && current() === 'mensajes' && profile().call.enabled);
  if (!$('room').hidden) drawRoom(profile().call);
  head.parentElement.scrollTop = scroll;
}
function panelLooks(body) {
  note(body, 'Un toque cambia zócalos, reloj, cartel, cinta, redes e invitados. Los textos y los logos no se tocan.');
  const grid = el('div', 'looks', body);
  for (const [k, [name, , font, bg, fg, bg2, fg2, accent]] of Object.entries(LOOKS)) {
    const on = profile().look === k;
    const b = button(grid, '', () => { applyLook(profile(), k); changed(true); toast(`Estilo ${name} aplicado`, true); }, on ? 'look sel' : 'look');
    b.setAttribute('aria-pressed', on);
    const one = el('span', 'sw', b), two = el('span', 'sw', b);
    one.textContent = name; two.textContent = 'Cargo o tema';
    const [first, second] = k === 'revista' ? ['#111318', '#111318'] : [bg, bg2];
    one.style.cssText = `background:${first};color:${fg};font-family:"${font}";border-left:5px solid ${accent}`;
    two.style.cssText = `background:${second};color:${fg2};font-family:"${font}";border-left:5px solid transparent`;
  }
}
const num = (g, label, o, k, min, max, step) => field(g, label, o, k, 'number', { min, max, step });
const fontInput = (g, label, o, k) => field(g, label, o, k, 'text', { list: 'fontlist', placeholder: 'La de la plantilla' });
const note = (g, text) => el('small', '', g).textContent = text;

function panelThirds(body, head) {
  const list = el('div', 'col', head), ts = profile().thirds;
  ts.forEach((t, n) => {
    const row = el('div', 'item', list);
    const b = button(row, `${n + 1}. ${t.name}`, () => { sel = t.id; drawPreview(); drawInspector(); }, t === third() ? 'sel' : '');
    b.setAttribute('aria-current', t === third());
    toggle(row, live.onAir === t.id ? '' : 'Mostrar', live.onAir === t.id, () => liveAct('toggle', t.id));
  });
  const acts = el('div', 'group', list);
  button(acts, 'Nuevo', () => { const t = newThird(ts.length + 1); if (LOOKS[profile().look]) styleThird(t, profile().look); ts.push(t); sel = t.id; changed(true); }, 'main');
  button(acts, 'Duplicar', () => { const t = structuredClone(third()); t.id = uid(); t.name += ' (copia)'; ts.push(t); sel = t.id; changed(true); });
  button(acts, 'Borrar', () => { const t = third(); commitHistory(); ts.splice(ts.indexOf(t), 1); if (!ts.length) ts.push(newThird(1)); sel = null; changed(true); toast(`Borraste "${t.name}"`, true); }, 'ghost');

  const t = third(), s = current();
  const name = field(head, 'Nombre del zócalo', t, 'name', 'text', { maxLength: 40 });
  name.onchange = () => drawInspector();
  // Un bloque por línea dentro de la pestaña elegida.
  const lines = build => t.lines.forEach((ln, n) => build(group(body, `Línea ${n + 1}: ${ln.text}`), ln));
  if (s === 'texto') {
    const g = group(body);
    t.lines.forEach((ln, n) => field(g, 'Línea ' + (n + 1), ln, 'text', 'text'));
    t.guest ??= '';
    field(g, 'Aparece al sacar al aire a', t, 'guest', { '': 'A nadie', ...Object.fromEntries(profile().call.guests.map((x, i) => ['s' + (i + 1), x.name])) });
    note(g, 'Para que se vaya solo, poné los segundos en la pestaña Animación.');
    const count = { n: t.lines.length };
    const c = field(g, 'Cantidad de líneas', count, 'n', { 1: '1', 2: '2', 3: '3' });
    c.oninput = () => { t.hidden ||= []; while (t.lines.length > +c.value) t.hidden.unshift(t.lines.pop()); while (t.lines.length < +c.value) t.lines.push(t.hidden.shift() || newLine('Otra línea', '#1d2333', 56)); changed(true); };
  }
  if (s === 'tamano') {
    const g = group(body, 'Zócalo completo');
    num(g, 'Ancho', t, 'width', 200, 1840, 10);
    num(g, `Escala ${fmt === 'v' ? 'vertical' : 'horizontal'}`, t[fmt], 'scale', .3, 2.5, .05);
    t.gap ??= styleOf(t) === 'linea' ? 2 : 6; t.padX ??= 30; t.padY ??= 0;
    const sp = group(body, 'Espaciado');
    num(sp, 'Separación entre líneas', t, 'gap', -40, 80, 2);
    note(sp, 'Con números negativos las líneas se pisan.');
    num(sp, 'Relleno a los costados', t, 'padX', 0, 200, 2);
    num(sp, 'Relleno arriba y abajo', t, 'padY', 0, 80, 2);
    lines((p, ln) => { num(p, 'Ancho (%)', ln, 'w', 20, 100, 5); num(p, 'Alto', ln, 'h', 24, 200, 2); });
  }
  if (s === 'color') {
    lines((p, ln) => { field(p, 'Color de fondo', ln, 'bg', 'color'); field(p, 'Color del texto', ln, 'fg', 'color'); field(p, 'Sombra de esta línea', ln, 'shadow', { global: 'No', si: 'Sí' }); });
    field(group(body, 'Zócalo completo'), 'Sombra de todo el zócalo', t, 'shadow', 'check');
  }
  if (s === 'tipo') {
    lines((p, ln) => { fontInput(p, 'Tipografía', ln, 'font'); field(p, 'Grosor', ln, 'weight', { 400: 'Normal', 700: 'Negrita' }); });
    fontPicker(group(body, 'Tipografías de Google'), f => t.lines.forEach(l => l.font = f));
  }
  if (s === 'forma') {
    const g = group(body, 'Zócalo completo');
    t.style = styleOf(t);
    field(g, 'Plantilla', t, 'style', STYLES);
    shapeField(g, t);
    lines((p, ln) => shapeField(p, ln, 'Esquinas (si es distinta)'));
  }
  if (s === 'posicion') {
    const g = group(body, fmt === 'v' ? 'En vertical' : 'En horizontal');
    const pos = { a: t[fmt].align || t.align };
    const a = field(g, 'Ubicación en pantalla', pos, 'a', { left: 'Izquierda', center: 'Centrado', right: 'Derecha' });
    a.oninput = () => { t[fmt].align = a.value; changed(); };
    num(g, 'Margen al costado', t[fmt], 'margin', 0, 1600, 10);
    num(g, 'Altura desde abajo', t[fmt], 'bottom', 0, 1700, 10);
    lines((p, ln) => field(p, 'Alineación del texto', ln, 'align', { left: 'Izquierda', center: 'Centrada', right: 'Derecha' }));
  }
  if (s === 'animacion') {
    const g = group(body);
    field(g, 'Entrada', t, 'inAnim', INS); field(g, 'Salida', t, 'outAnim', INS); field(g, 'En reposo', t, 'idle', IDLES);
    num(g, 'Brillo cada (seg.)', t, 'idleSecs', 2);
    field(g, 'Intensidad', t, 'intensity', { '0.5': 'Baja', 1: 'Media', 2: 'Alta' });
    num(g, 'Ocultar solo a los (seg., 0 = no)', t, 'autoHide', 0);
  }
}
function fontPicker(box, apply) {
  note(box, 'Se bajan una vez y después funcionan sin internet.');
  const row = el('div', 'group', box);
  for (const f of fonts.google) button(row, f.name + (f.ready ? ' ✓' : ''), async () => {
    if (!f.ready) {
      status('Bajando ' + f.name + '…');
      const r = await fetch('/api/gfont?family=' + encodeURIComponent(f.name), { method: 'POST' }).catch(() => null);
      if (!r || !r.ok) return toast('No pude bajar la tipografía. Revisá internet.');
      f.ready = true; $('fonts').href = '/fonts/all.css?' + Date.now(); fontList();
      $('fonts').onload = () => document.fonts.ready.then(drawPreview);
    }
    apply(f.name); changed(true); toast(f.name + ' aplicada', true);
  });
}
// Elegir una esquina devuelve el elemento a su lugar fijo.
function cornerField(g, obj) {
  const i = field(g, 'Esquina', obj, 'pos', CORNERS);
  i.addEventListener('input', () => { delete obj.free?.[fmt]; drawPreview(); drawInspector(); });
  if (obj.free?.[fmt]) { note(g, 'Lo moviste a mano en este formato.'); button(g, 'Volver a la esquina', () => { delete obj.free[fmt]; changed(true); }); }
}
function panelLogos(body) {
  const L = profile().logos, l = L[item.logos], s = current(), g = group(body);
  if (s === 'archivo') {
    const lab = el('label', '', g); el('span', '', lab).textContent = 'Archivo (SVG, PNG, JPG, WebP)';
    const file = el('input', '', g); file.type = 'file'; file.accept = '.svg,.png,.jpg,.jpeg,.webp'; file.setAttribute('aria-label', 'Archivo del logo');
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      const r = await fetch('/api/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: f });
      if (!r.ok) return toast(await r.text());
      l.src = (await r.json()).url; changed(true);
    };
    field(g, 'Mostrar este logo', l, 'on', 'check');
  }
  if (s === 'tamano') { num(g, `Tamaño ${fmt === 'v' ? 'vertical' : 'horizontal'}`, L.size, fmt, 40, 500, 10); note(g, 'Vale para los dos logos.'); }
  if (s === 'forma') shapeField(g, l);
  if (s === 'posicion') { cornerField(g, l); num(g, 'Margen a los bordes', L.margin, fmt, 0, 400, 10); }
  if (s === 'animacion') {
    field(g, 'En reposo', l, 'idle', { nada: 'Quieto', flotar: 'Flota', pulso: 'Pulso', latido: 'Latido', balanceo: 'Balanceo' });
    field(g, 'Efecto cada tanto', l, 'fx', FX);
    num(g, 'Cada cuántos segundos', l, 'every', 3);
    const a = group(body, 'Los dos logos juntos');
    field(a, 'Alternar en el mismo lugar', L, 'shared', 'check');
    note(a, 'Usa la posición y los efectos del logo del canal.');
    field(a, 'Cambio', L, 'swap', { cubo: 'Cubo 3D', fundido: 'Fundido', deslizar: 'Deslizar' });
    num(a, 'Cambiar cada (seg.)', L, 'swapEvery', 3);
  }
}
function panelExtra(body) {
  const x = profile().extras, k = item[tab], s = current(), o = x[k];
  const air = el('div', 'group', body); toggle(air, live[k] ? 'Quitar del aire' : 'Poner al aire', live[k], () => liveAct(k));
  const g = group(body);
  const area = (label, key) => { el('span', '', g).textContent = label; const a = el('textarea', '', g); a.rows = 4; a.value = o[key]; a.setAttribute('aria-label', label); a.oninput = () => { o[key] = a.value; changed(); }; };
  if (s === 'contenido') {
    if (k === 'badge') field(g, 'Texto', o, 'text', 'text');
    if (k === 'social') { field(g, 'Título', o, 'title', 'text'); area('Usuarios (uno por línea)', 'text'); field(g, 'Enlace del QR (vacío = sin QR)', o, 'url', 'text'); }
    if (k === 'clock') clockContent(g, o);
    if (k === 'ticker') {
      area('Mis textos (uno por línea)', 'text');
      field(g, 'Fuente', o, 'source', { propios: 'Mis textos', rss: 'Noticias por RSS', ambos: 'Las dos cosas' });
      field(g, 'Dirección RSS', o, 'rss', 'text');
      button(g, 'Probar el RSS', async () => {
        await flush();
        const r = await fetch('/api/feed').catch(() => null);
        const text = r && r.ok ? (await r.json()).items.slice(0, 5).join('\n') : r ? await r.text() : 'Sin conexión';
        dialog('Titulares del RSS', d => { el('p', '', d).textContent = text; button(d, 'Cerrar', () => d.close()); });
      });
      field(g, 'Rótulo', o, 'label', 'text');
    }
  }
  if (s === 'tamano') { o.scale ||= 1; num(g, 'Tamaño (1 = normal)', o, 'scale', .5, 3, .1); }
  if (s === 'color') {
    field(g, 'Color de fondo', o, 'bg', 'color'); field(g, 'Color del texto', o, 'fg', 'color');
    if (k === 'clock') field(g, 'Color de acento', o, 'accent', 'color');
    if (k === 'ticker') field(g, 'Color del rótulo', o, 'labelBg', 'color');
  }
  if (s === 'tipo') {
    o.font ||= '';
    fontInput(g, 'Tipografía', o, 'font');
    fontPicker(group(body, 'Tipografías de Google'), f => o.font = f);
  }
  if (s === 'forma') {
    if (k === 'clock') field(g, 'Plantilla', o, 'style', { bloque: 'Bloque', minimal: 'Sin fondo', fila: 'En una fila', dividido: 'Dividido', simple: 'Hora - temperatura' }, {}, true);
    if (k === 'clock' && o.style === 'simple') field(g, 'Con fondo', o, 'solid', 'check');
    if (k === 'social') field(g, 'Plantilla', o, 'style', { tarjeta: 'Tarjeta', minimal: 'Minimalista', vertical: 'QR arriba', solo: 'Solo el QR' });
    if (k === 'ticker') note(g, 'La cinta va de lado a lado.');
    else shapeField(g, o);
  }
  if (s === 'posicion') {
    if (k === 'ticker') num(g, `Altura desde abajo (${fmt === 'v' ? 'vertical' : 'horizontal'}, 0 = al borde)`, o.up, fmt, 0, 1700, 10);
    else cornerField(g, o);
  }
  if (s === 'animacion') num(g, 'Velocidad de la cinta', o, 'speed', 30, 400, 10);
}
function clockContent(g, o) {
  field(g, 'Mostrar', o, 'show', { ambos: 'Hora y temperatura', hora: 'Solo la hora', clima: 'Solo la temperatura' });
  if (o.cities.length < 2) field(g, 'Mostrar el nombre de la ciudad', o, 'showCity', 'check');
  o.cities.forEach((c, i) => { const row = el('div', 'item', g); el('span', 'spacer', row).textContent = c.name; button(row, 'Quitar', () => { o.cities.splice(i, 1); changed(true); }, 'ghost'); });
  const add = el('div', 'item', g), q = el('input', 'spacer', add); q.type = 'text'; q.placeholder = 'Agregar ciudad…'; q.setAttribute('aria-label', 'Ciudad a agregar');
  const found = el('div', 'col', g);
  const search = async () => {
    if (!q.value.trim()) return;
    found.textContent = 'Buscando…';
    const r = await fetch('/api/cities?q=' + encodeURIComponent(q.value)).catch(() => null);
    if (!r || !r.ok) return found.textContent = 'No pude buscar. Revisá internet.';
    const list = await r.json(); found.textContent = list.length ? '' : 'No encontré esa ciudad.';
    for (const c of list) button(found, c.display_name, () => { o.cities.push({ name: c.display_name.split(',')[0], lat: +c.lat, lon: +c.lon }); changed(true); });
  };
  button(add, 'Buscar', search); q.onkeydown = e => { if (e.key === 'Enter') search(); };
  field(g, 'Cambiar de ciudad cada (seg.)', o, 'every', 'number', { min: 4 });
  note(g, 'Búsqueda: © OpenStreetMap. Clima: MET Norway.');
}
// Mientras la pestaña Sala está a la vista, se actualiza el estado de la videollamada.
let callTimer = null;
function watchCall() {
  if (callTimer) return;
  const check = async () => {
    if (mode !== 'config' || tab !== 'invitados' || current() !== 'sala') { clearInterval(callTimer); callTimer = null; return; }
    // No se redibuja mientras estás escribiendo o eligiendo.
    if (!$('ibody').contains(document.activeElement) && await loadMedia()) drawInspector();
  };
  callTimer = setInterval(check, 2000);
  loadMedia().then(changed => { if (changed) drawInspector(); });
}

function panelGuests(body) {
  const cfg = profile().call, s = current();
  if (s === 'sala' || !cfg.enabled) {
    const g = group(body);
    field(g, 'Invitados en este programa', cfg, 'enabled', 'check', {}, true);
    if (!cfg.enabled) { director?.remove(); director = null; $('room').textContent = ''; note(g, 'Activalos para ver la sala, los enlaces y la pantalla partida.'); return; }
  }
  if (s === 'sala') {
    const me = group(body, 'Vos');
    field(me, 'Tu nombre', cfg.host, 'name', 'text');
    const options = (names, value) => {
      const list = { '': names.length ? `Automático (${names[0]})` : 'Automático' };
      for (const n of names) list[n] = n;
      if (value && !names.includes(value)) list[value] = value + ' (no está)';
      return list;
    };
    field(me, 'Cámara de OBS', cfg.obs, 'source', options(media.cameras, cfg.obs.source));
    field(me, 'Micrófono de OBS', cfg.obs, 'mic', options(media.mics.map(m => m.name), cfg.obs.mic));
    const b = button(me, media.oncall ? 'Salir de la videollamada' : 'Entrar a la videollamada', async () => {
      await setCall(cfg, !media.oncall); await loadMedia(); drawInspector();
    }, media.oncall ? 'on' : 'main');
    b.disabled = !media.oncall && (!media.cameras.length || !media.mics.length);
    el('small', '', me).textContent = callMessage(); me.lastChild.setAttribute('aria-live', 'polite');
    note(me, !media.cameras.length || !media.mics.length
      ? 'Para entrar hacen falta en OBS una fuente "Dispositivo de captura de video" y un micrófono.'
      : 'Usá auriculares y silenciá "Audio del escritorio" en OBS. Si cambiás cámara o micrófono estando dentro, salí y volvé a entrar.');
    watchCall();
    cfg.guests.forEach((guest, i) => {
      const c = group(body, 'Invitado ' + (i + 1));
      field(c, 'Nombre', guest, 'name', 'text');
      const row = el('div', 'group', c);
      const b = button(row, 'Copiar su enlace', () => copy(guestLink(cfg, guest), b), '', 'link');
      button(row, 'Ver', () => open(viewLink(cfg, guest.sid, '&noaudio&vb=600'), '_blank', 'width=480,height=300'), 'ghost');
    });
    button(body, 'Crear sala nueva', () => dialog('¿Crear una sala nueva?', d => {
      el('p', '', d).textContent = 'Los enlaces anteriores dejan de servir y hay que volver a mandarlos.';
      const row = el('div', 'group', d); button(row, 'Cancelar', () => d.close());
      button(row, 'Crear sala', () => { const n = newCallCfg(); Object.assign(cfg, { room: n.room, password: n.password }); director?.remove(); director = null; d.close(); changed(true); }, 'on');
    }), 'ghost');
  }
  if (s === 'camara') {
    const a = group(body, 'Audio y vertical');
    field(a, 'El audio sale por', cfg, 'audio', { h: 'La salida horizontal', v: 'La salida vertical' });
    field(a, 'Invitados también en vertical', cfg, 'vertical', 'check');
  }
  if (s === 'tamano') { const g = group(body, 'Cuadros'); num(g, 'Grosor del marco', cfg, 'borderW', 0, 30, 1); num(g, 'Separación', cfg, 'gap', 0, 80, 4); }
  if (s === 'color') {
    const g = group(body);
    field(g, 'Color del fondo', cfg, 'bg', 'color'); field(g, 'Color del marco', cfg, 'border', 'color');
    field(g, 'Fondo del nombre', cfg, 'nameBg', 'color'); field(g, 'Texto del nombre', cfg, 'nameFg', 'color');
  }
  if (s === 'tipo') { cfg.nameFont ||= ''; fontInput(group(body), 'Tipografía de los nombres', cfg, 'nameFont'); fontPicker(group(body, 'Tipografías de Google'), f => cfg.nameFont = f); }
  if (s === 'forma') shapeField(group(body), cfg);
}
// La sala de dirección de VDO.Ninja, para mensajes privados. Queda abierta al cambiar de panel.
function drawRoom(cfg) {
  const box = $('room');
  if (box.dataset.room === cfg.room && box.firstChild) return;
  director?.remove(); director = null; box.textContent = ''; box.dataset.room = cfg.room;
  const g = group(box, 'Mensaje privado a un invitado');
  const who = el('select', '', g); who.setAttribute('aria-label', 'Invitado');
  cfg.guests.forEach((guest, i) => { const o = el('option', '', who); o.value = i; o.textContent = guest.name; });
  const msg = el('input', '', g); msg.type = 'text'; msg.placeholder = 'Ej.: en 1 minuto entrás'; msg.setAttribute('aria-label', 'Mensaje');
  const send = () => {
    if (!director) return toast('Primero abrí la sala de dirección.');
    if (!msg.value.trim()) return;
    director.contentWindow.postMessage({ function: 'targetGuest', target: profile().call.guests[who.value].sid, action: 'sendDirectorChat', value: msg.value.trim() }, 'https://vdo.ninja');
    msg.value = ''; toast('Mensaje enviado a VDO.Ninja');
  };
  const row = el('div', 'group', g);
  button(row, 'Enviar', send, 'main'); msg.onkeydown = e => { if (e.key === 'Enter') send(); };
  button(row, 'Abrir sala de dirección', () => {
    if (director) return;
    director = el('iframe', '', g); director.title = 'Sala de dirección de VDO.Ninja';
    director.style.cssText = 'width:100%;height:420px;border:1px solid var(--line);border-radius:8px';
    director.allow = 'autoplay;clipboard-write';
    director.src = VDO + '?' + new URLSearchParams({ director: profile().call.room, password: profile().call.password }) + '&noaudio';
  });
}
let screenSample = 'previa'; // qué texto se ve en la vista previa
function panelScreens(body) {
  const p = profile(), o = p.screen = screenOf(p), s = current(), def = SCREENS[o.template] || SCREENS.noticiero;
  const g = group(body);
  if (s === 'plantilla') {
    const grid = el('div', 'looks', g);
    for (const [k, [name, font, bg, accent, fg]] of Object.entries(SCREENS)) {
      const b = button(grid, '', () => { Object.assign(o, { template: k, bg: '', accent: '', fg: '', titleFont: '', textFont: '' }); changed(true); }, o.template === k ? 'look sel' : 'look');
      b.setAttribute('aria-pressed', o.template === k);
      const one = el('span', 'sw', b); one.textContent = name;
      one.style.cssText = `background:${bg};color:${fg};font-family:"${font}";border-bottom:6px solid ${accent}`;
    }
    note(g, 'Cada plantilla tiene su movimiento. Al elegirla vuelven sus colores y letras.');
    const bg = group(body, 'Fondo propio (imagen o video)');
    const file = el('input', '', bg); file.type = 'file'; file.accept = '.png,.jpg,.jpeg,.webp,.mp4,.webm'; file.setAttribute('aria-label', 'Imagen o video de fondo');
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      toast('Subiendo…', true);
      const r = await fetch('/api/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: f });
      if (!r.ok) return toast(await r.text());
      o.media = (await r.json()).url; changed(true);
    };
    if (o.media) button(bg, 'Volver al fondo de la plantilla', () => { o.media = ''; changed(true); });
  }
  if (s === 'texto') {
    for (const t of o.texts) {
      const c = group(body);
      const focus = () => { screenSample = t.id; };
      for (const [k, label] of [['name', 'Nombre del botón'], ['title', 'Título'], ['sub', 'Texto de abajo']]) field(c, label, t, k, 'text').addEventListener('input', () => { focus(); drawPreview(); });
      button(c, 'Ver en la vista previa', () => { focus(); drawPreview(); });
      if (o.texts.length > 1) button(c, 'Borrar este texto', () => { o.texts.splice(o.texts.indexOf(t), 1); changed(true); });
    }
    button(body, 'Agregar otro texto', () => { o.texts.push({ id: uid(), name: 'Nuevo', title: 'Escribí el título', sub: '' }); changed(true); });
    field(group(body), 'Cuando la cuenta llega a cero', o, 'doneText', 'text');
  }
  if (s === 'color') {
    for (const [k, label, d] of [['bg', 'Fondo', def[2]], ['accent', 'Color que resalta', def[3]], ['fg', 'Letras', def[4]]]) {
      const v = { c: o[k] || d }, i = field(g, label, v, 'c', 'color');
      i.oninput = () => { o[k] = i.value; changed(); };
    }
    fontInput(g, 'Tipografía del título', o, 'titleFont');
    fontInput(g, 'Tipografía del resto', o, 'textFont');
    button(g, 'Volver a los de la plantilla', () => { Object.assign(o, { bg: '', accent: '', fg: '', titleFont: '', textFont: '' }); changed(true); });
  }
  if (s === 'extras') {
    for (const [k, label] of [['logos', 'Logos'], ['social', 'Redes y QR'], ['ticker', 'Cinta de texto'], ['song', 'Nombre del tema que suena'], ['images', 'Imágenes de la carpeta']]) field(g, label, o, k, 'check');
    note(g, 'La cuenta regresiva se elige en En vivo, al poner la pantalla. Las redes, el QR y la cinta se editan en sus pestañas.');
  }
  if (s === 'carpetas') {
    note(g, 'Los archivos se usan en orden alfabético. Si querés otro orden, numeralos: 01, 02, 03…');
    folderCards(body);
  }
}
async function folderCards(body) {
  const wrap = el('div', 'col', body);
  const draw = info => {
    wrap.textContent = '';
    for (const [kind, title, what] of [['music', 'Carpeta de música', 'temas'], ['images', 'Carpeta de imágenes', 'imágenes'], ['sounds', 'Carpeta de sonidos', 'sonidos']]) {
      const c = group(wrap, title), f = info[kind];
      note(c, f.dir ? `${f.dir} · ${f.count} ${what}` : 'Sin elegir.');
      const send = async extra => {
        const r = await fetch('/api/folders', { method: 'POST', body: JSON.stringify({ kind, ...extra }) });
        if (!r.ok) return toast(await r.text());
        draw(await r.json());
      };
      button(c, 'Elegir carpeta…', () => send({ pick: true }));
      const l = el('label', '', c); el('span', '', l).textContent = 'O pegá la ruta';
      const i = el('input', '', l); i.type = 'text'; i.value = f.dir; i.onchange = () => send({ dir: i.value });
    }
  };
  draw(await (await fetch('/api/folders')).json());
}

function panelSettings(body) {
  const lw = group(body, 'Modo liviano'), v0 = { on: !!live.lite };
  const l0 = field(lw, 'Sin movimientos decorativos', v0, 'on', 'check'); l0.oninput = () => liveAct('lite');
  note(lw, 'Deja quietos los fondos animados y los adornos. Las entradas y salidas siguen.');
  const sa = group(body, 'Áreas seguras'), area_ = { on: profile().safe !== false };
  const chk = field(sa, 'Mantener todo dentro', area_, 'on', 'check');
  chk.oninput = () => { profile().safe = chk.checked; changed(); };
  note(sa, 'Deja un margen para que la tele o los botones de las redes no tapen nada. La línea punteada lo marca.');
  const g = group(body, 'Forma de todos los elementos');
  const v = { p: profile().preset || 'plantilla' };
  const i = field(g, 'Estilo general', v, 'p', PRESETS);
  i.oninput = () => { const p = profile(); p.preset = i.value; p.shape = presetShape(i.value); changed(true); };
  el('small', '', g).textContent = 'Cada elemento puede apartarse del general en sus propias opciones.';
  const c = group(body, 'Conexión');
  button(c, 'Conectar con OBS y celular', help, '', 'link');
}

function fontList() {
  const dl = $('fontlist'); dl.textContent = '';
  for (const n of [...fonts.google.filter(f => f.ready).map(f => f.name), ...fonts.installed]) el('option', '', dl).value = n;
}
function drawAll() { drawTop(); drawRail(); drawPreview(); drawInspector(); drawDeck(); }

addEventListener('resize', () => S && drawPreview());
// Atajos con el teclado numérico: 1 a 9 sonidos; con el 0 apretado, 1 a 9 zócalos.
let zeroDown = false;
addEventListener('keyup', e => {
  if (e.code === 'Numpad0') zeroDown = false;
  if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) e.preventDefault();
});
addEventListener('blur', () => { zeroDown = false; });
addEventListener('keydown', e => {
  if (!S || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || $('dlg').open) return;
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if (k === 'y') { e.preventDefault(); redo(); }
    return;
  }
  if (e.key === 'Escape' && picked && mode === 'config') { picked = null; drawSelection(); return; }
  const num = /^Numpad([0-9])$/.exec(e.code);
  if (num) {
    e.preventDefault();
    if (num[1] === '0') { zeroDown = true; return; }
    if (e.repeat) return;
    const n = +num[1] - 1;
    if (zeroDown) { const t = profile().thirds[n]; if (t) liveAct('toggle', t.id); }
    else { const x = (live.sounds || [])[n]; if (x) liveAct('sound', x.id); }
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) liveAct('next'); return; }
  if (e.key === 'Escape') liveAct('clear');
});

(async () => {
  fonts = await (await fetch('/api/fonts')).json(); fontList();
  listen(msg => {
    live = msg.live;
    const first = !S;
    // Mientras hay cambios sin guardar, mandan los de esta ventana.
    if (first || (!dirty && !saving && msg.state.rev > S.rev)) {
      S = msg.state;
      S.profiles ||= [];
      if (!S.profiles.length) { const p = complete(newProfile('Mi programa')); S.profiles = [p]; S.active = p.id; dirty = true; }
      S.profiles.forEach(p => { if (!p.call || !p.momentos) dirty = true; complete(p); });
      base = snap(); past = []; future = [];
      if (dirty) flush();
      drawAll();
    } else {
      drawPreview(); drawDeck();
      // No se redibuja el panel mientras estás escribiendo.
      if ((tab === 'zocalos' || tab === 'reloj' || tab === 'carteles') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) drawInspector();
    }
  });
})();
