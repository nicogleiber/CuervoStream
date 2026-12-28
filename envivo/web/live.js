// Lo que se usa mientras se transmite: mostrar, ocultar y cambiar textos. Lo comparten la PC y el celular.
const LIVE_SHOW = [['logos', 'Logos'], ['badge', 'Cartel EN VIVO'], ['clock', 'Reloj y temperatura'], ['ticker', 'Cinta de texto'], ['social', 'Redes y QR']];
const LIVE_LAYOUTS = [['off', 'Sin invitados'], ['iguales', 'Partes iguales'], ['grande', 'Uno grande'], ['pip', 'Cuadro en cuadro']];
const sendLive = body => fetch('/api/live', { method: 'POST', body: JSON.stringify(body) });
const pending = new Map(); // textos escritos que todavía no se mandaron
const clip = { link: '', loop: false, mute: false, hideThird: true, error: '' }; // lo elegido para el próximo video
let tickerTimer = null, tickerDraft = null, editThird = null;
const show = { preset: null, title: null, sub: null, minutes: 0, timed: false }; // lo elegido para la pantalla
function sendTicker(text) {
  tickerDraft = text; clearTimeout(tickerTimer);
  tickerTimer = setTimeout(() => sendLive({ action: 'ticker-text', text }).then(() => { if (tickerDraft === text) tickerDraft = null; }).catch(() => {}), 700);
}

function sendText(id, line, text) {
  const key = id + ':' + line;
  clearTimeout(pending.get(key)?.timer);
  const send = () => { pending.delete(key); sendLive({ action: 'text', id, line, text }).catch(() => {}); };
  pending.set(key, { text, send, timer: setTimeout(send, 600) });
}

// Preferencias de cada aparato (vista y pestañas). Si no se puede guardar, duran hasta cerrar.
const pref = (key, value) => {
  try { if (value === undefined) return localStorage.getItem('cs-' + key); localStorage.setItem('cs-' + key, value); } catch { }
  return null;
};
const prefs = { simple: pref('simple'), tab: 'vivo', media: 'fotos' };
const isSimple = phone => prefs.simple === null ? !!phone : prefs.simple === '1';
const MICS = { ok: ['ok', 'Micrófono: suena'], mudo: ['bad', 'Micrófono silenciado'], silencio: ['warn', 'Micrófono: no se escucha nada'], sin: ['bad', 'No hay micrófono'] };

// Menú propio para "Ir a este paso" (clic derecho en la PC, mantener apretado en el celular).
function stepMenu(x, y, name, go) {
  document.querySelector('.lv-menu')?.remove();
  const m = document.createElement('button');
  m.type = 'button'; m.className = 'lv-menu'; m.textContent = `Ir a este paso: ${name}`;
  document.body.append(m);
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
  const close = e => { if (e?.target !== m) { m.remove(); removeEventListener('pointerdown', close, true); } };
  m.onclick = () => { go(); m.remove(); removeEventListener('pointerdown', close, true); };
  setTimeout(() => addEventListener('pointerdown', close, true));
}
function holdOrRight(b, name, go) {
  let timer = 0;
  const stop = () => clearTimeout(timer);
  b.oncontextmenu = e => { e.preventDefault(); stop(); stepMenu(e.clientX, e.clientY, name, go); };
  b.onpointerdown = e => { if (e.pointerType !== 'mouse') timer = setTimeout(() => stepMenu(e.clientX, e.clientY, name, go), 500); };
  b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
}

function liveControls(root, p, live, opts = {}) {
  const { texts = true, phone = false, onMode, compact = false } = opts;
  const simple = !compact && isSimple(phone), full = !simple;
  // Redibujar no tiene que sacarte el cursor mientras escribís.
  const act = document.activeElement, key = root.contains(act) ? act.dataset.key : null;
  const at = key && (act.type === 'text' || act.type === 'textarea') ? [act.value, act.selectionStart, act.selectionEnd] : null;
  const redraw = () => liveControls(root, p, live, opts);
  root.textContent = ''; root.className = root.className.replace(/\b(lv|simple|tab-\w+)\b/g, '').trim();
  root.classList.add('lv');
  if (simple) root.classList.add('simple', 'tab-' + prefs.tab);
  const make = (tag, text, cls, parent) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; parent.append(e); return e; };
  const button = (parent, key, text, cls, fn) => { const b = make('button', text, cls, parent); b.type = 'button'; b.dataset.key = key; b.onclick = fn; return b; };
  const pressed = (parent, key, text, on, fn) => { const b = button(parent, key, text, on ? 'sel' : '', fn); b.setAttribute('aria-pressed', !!on); return b; };
  const toggle = (parent, key, name, on, fn) => { const b = button(parent, key, name + (on ? ' · AL AIRE' : ''), on ? 'on' : '', fn); b.setAttribute('aria-pressed', !!on); return b; };
  const section = (title, tab, parent = root) => { const s = make('section', '', 'lv-sec', parent); s.dataset.tab = tab; if (title) make('h3', title, '', s); return s; };
  const grid = parent => make('div', '', 'lv-grid', parent);
  const field = (parent, key, label, value, set, type = 'text') => {
    const l = make('label', '', 'lv-field', parent); make('span', label, '', l);
    const i = make('input', '', '', l); i.type = type; i.dataset.key = key; i.value = value; i.oninput = () => set(i.value);
    return i;
  };
  const slider = (parent, key, label, value, set) => {
    const l = make('label', '', 'lv-field', parent); make('span', label, '', l);
    const i = make('input', '', '', l); i.type = 'range'; i.min = 0; i.max = 100; i.value = value; i.dataset.key = key; i.onchange = () => set(+i.value);
  };

  const sc = live.screen || {}, cfgScreen = screenOf(p), moments = p.momentos || [], rundown = p.rundown || [];
  const momentName = id => moments.find(m => m.id === id)?.name || 'Momento borrado';
  const video = live.video?.on, photos = video && live.video.kind === 'foto', onThird = p.thirds.find(t => t.id === live.onAir);

  // Barra "Al aire ahora"
  const top = make('div', '', 'lv-now', root);
  const chips = make('div', '', 'lv-chips', top);
  const chip = (text, cls = '') => make('span', text, 'lv-chip ' + cls, chips);
  if (sc.on) chip('Pantalla', 'air');
  if (onThird) chip('Zócalo: ' + (onThird.name || ''), 'air');
  for (const [k, name] of LIVE_SHOW) if (live[k]) chip(name, 'air');
  if (video) chip(photos ? 'Imágenes' : 'Video', 'air');
  if (live.sfx?.url) chip('Último sonido: ' + ((live.sounds || []).find(x => x.id === live.sfx.id)?.name || ''));
  if (!chips.children.length) chip('Nada al aire');
  const lights = make('div', '', 'lv-chips', top), check = live.check || {};
  const light = (state, text) => make('span', text, 'lv-light ' + state, lights);
  if (phone && MICS[check.mic]) light(...MICS[check.mic]);
  light(check.camera ? 'ok' : 'bad', check.camera ? 'Cámara' : 'Falta la cámara');
  light(check.music ? 'ok' : 'warn', check.music ? 'Música' : 'Sin carpeta de música');
  light(check.images ? 'ok' : 'warn', check.images ? 'Imágenes' : 'Sin carpeta de imágenes');
  const tools = grid(top);
  button(tools, 'clear', 'Quitar todo', 'danger', () => sendLive({ action: 'clear' }));
  if (!compact) button(tools, 'mode', simple ? 'Vista completa' : 'Vista simple', '', () => { prefs.simple = simple ? '0' : '1'; pref('simple', prefs.simple); redraw(); onMode?.(); });

  // Escaleta
  const es = section('Escaleta', 'vivo');
  if (!rundown.length) make('small', 'Todavía está vacía: armala en Configuración > Programa.', '', es);
  else {
    const list = make('ol', '', 'lv-steps', es), now = rundown.findIndex(x => x.id === live.step);
    rundown.forEach((step, i) => {
      const li = make('li', '', step.id === live.step ? 'now' : live.passed?.[step.id] ? 'done' : '', list);
      const b = button(li, 'st' + step.id, `${i + 1}. ${momentName(step.momento)}${step.id === live.step ? ' · AHORA' : live.passed?.[step.id] ? ' ✓' : ''}`, '', () => {});
      holdOrRight(b, momentName(step.momento), () => sendLive({ action: 'step', id: step.id }));
    });
    const row = grid(es);
    button(row, 'prev', 'Anterior', '', () => sendLive({ action: 'prev' }));
    button(row, 'next', now + 1 < rundown.length ? `Siguiente: ${momentName(rundown[now + 1].momento)}` : 'Fin de la escaleta', 'go', () => sendLive({ action: 'next' }));
    button(row, 'reset', 'Volver a empezar', '', () => sendLive({ action: 'rundown-reset' }));
    make('small', phone ? 'Para saltar a un paso, mantenelo apretado.' : 'Para saltar a un paso, clic derecho.', '', es);
  }

  const ms = section('Momentos', 'vivo'), mg = grid(ms);
  for (const m of moments) pressed(mg, 'm' + m.id, m.name || 'Sin nombre', live.moment === m.id, () => sendLive({ action: 'momento', id: m.id }));

  // La columna en curso: apuntes (solo para vos) y sus videos.
  const column = moments.find(m => m.id === live.moment && m.kind === 'columna');
  if (column) {
    const cs = section((column.name.startsWith('Columna') ? '' : 'Columna: ') + column.name, 'vivo');
    if (column.notes) make('p', column.notes, 'lv-notes', cs);
    const links = (column.videos || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (links.length) {
      const vg = grid(cs);
      links.forEach((link, i) => button(vg, 'cv' + i, 'Video ' + (i + 1), '', async () => {
        const r = await sendLive({ action: 'video', text: link, loop: false, mute: false, hideThird: true }).catch(() => null);
        if (!r?.ok) stepNote(cs, r ? await r.text() : 'No hay conexión con CuervoStream.');
      }));
    }
  }
  function stepNote(parent, text) { const e = parent.querySelector('.lv-error') || make('p', '', 'lv-error', parent); e.setAttribute('role', 'alert'); e.textContent = text; }

  const air = section('En pantalla', 'vivo'), g = grid(air);
  for (const [k, name] of LIVE_SHOW) toggle(g, k, name, live[k], () => sendLive({ action: k }));
  pressed(g, 'lite', 'Modo liviano', live.lite, () => sendLive({ action: 'lite' }));
  if (full) {
    const tick = make('textarea', '', '', air);
    tick.rows = 3; tick.maxLength = 2000; tick.dataset.key = 'tickertext'; tick.placeholder = 'Un titular por línea';
    tick.setAttribute('aria-label', 'Texto de la cinta');
    tick.value = tickerDraft ?? p.extras?.ticker?.text ?? '';
    tick.oninput = () => sendTicker(tick.value);
  }

  // Pantalla de previa, pausa y cierre.
  const ps = section('Pantalla y música', 'vivo');
  const chosen = show.preset ?? (sc.on ? sc.preset : null);
  const preset = cfgScreen.texts.find(t => t.id === chosen) || cfgScreen.texts[0] || { id: '', title: '', sub: '' };
  if (full) {
    // Con la pantalla puesta se muestra lo que está al aire.
    const air = sc.on && sc.preset === preset.id, title = show.title ?? (air ? sc.title : preset.title), subtitle = show.sub ?? (air ? sc.sub : preset.sub);
    const pg = grid(ps);
    for (const t of cfgScreen.texts) pressed(pg, 'p' + t.id, t.name || 'Sin nombre', preset.id === t.id, () => { Object.assign(show, { preset: t.id, title: null, sub: null }); redraw(); });
    field(ps, 'sctitle', 'Título', title, x => { show.title = x; });
    field(ps, 'scsub', 'Texto de abajo', subtitle, x => { show.sub = x; });
    const min = field(ps, 'scmin', 'Cuenta regresiva (minutos, 0 = sin cuenta)', show.minutes, x => { show.minutes = x; show.timed = true; }, 'number'); min.min = 0; min.max = 600;
    // Al actualizar solo se reinicia la cuenta si se cambiaron los minutos.
    const putScreen = () => { sendLive({ action: 'screen', id: preset.id, text: show.title ?? title, sub: show.sub ?? subtitle, value: sc.on && !show.timed ? -1 : Math.round(+show.minutes) || 0 }); show.timed = false; };
    const sg = grid(ps);
    button(sg, 'sgo', sc.on ? 'Actualizar pantalla' : 'Poner pantalla', '', putScreen);
    if (sc.on) button(sg, 'soff', 'Quitar pantalla · AL AIRE', 'on', () => sendLive({ action: 'screen-off' }));
  } else {
    make('small', 'Cuenta regresiva', '', ps);
    const mins = grid(ps);
    for (const n of [0, 5, 10, 15]) pressed(mins, 'mn' + n, n ? n + ' min' : 'Sin cuenta', +show.minutes === n, () => { show.minutes = n; redraw(); });
    const pg = grid(ps);
    for (const t of cfgScreen.texts) {
      const on = sc.on && sc.preset === t.id;
      toggle(pg, 'p' + t.id, t.name || 'Sin nombre', on, () => sendLive(on ? { action: 'screen-off' } : { action: 'screen', id: t.id, text: t.title, sub: t.sub, value: +show.minutes || 0 }));
    }
  }
  make('small', sc.on ? 'Tus micrófonos y los invitados están silenciados.' : 'Al ponerla se silencian tus micrófonos y los invitados.', '', ps);
  make('strong', sc.song ? 'Música: ' + songName(sc.song) : 'Música: elegí una carpeta en Configuración > Pantallas', '', ps);
  const music = grid(ps);
  button(music, 'mprev', 'Tema anterior', '', () => sendLive({ action: 'music-prev' }));
  button(music, 'mnext', 'Tema siguiente', '', () => sendLive({ action: 'music-next' }));
  pressed(music, 'mon', sc.music ? 'Música: sí' : 'Música: no', sc.music, () => sendLive({ action: 'music' }));
  slider(ps, 'mvol', 'Volumen de la música', sc.volume ?? 60, value => sendLive({ action: 'music-vol', value }));

  // Botonera de sonidos
  const so = section('Sonidos', 'sonidos'), sg = make('div', '', 'lv-grid lv-pads', so);
  (live.sounds || []).forEach((x, i) => {
    const b = button(sg, 'fx' + x.id, x.name, 'pad' + (live.sfx?.id === x.id ? ' sel' : ''), () => sendLive({ action: 'sound', id: x.id }));
    if (i < 9 && !phone) make('kbd', String(i + 1), '', b);
  });
  button(grid(so), 'fxstop', 'Parar sonido', 'danger', () => sendLive({ action: 'sound-stop' }));
  slider(so, 'fxvol', 'Volumen de los sonidos', live.sfx?.vol ?? 80, value => sendLive({ action: 'sound-vol', value }));

  // Un botón grande por zócalo; en la vista completa, debajo sus textos.
  const z = section('Zócalos', 'zocalos'), names = make('div', '', 'lv-grid', z);
  const mine = column?.thirds?.length ? p.thirds.filter(t => column.thirds.includes(t.id)) : p.thirds;
  for (const t of mine) {
    const on = live.onAir === t.id, b = toggle(names, 't' + t.id, t.name || 'Sin nombre', on, () => { editThird = t.id; sendLive({ action: 'toggle', id: t.id }); });
    b.classList.add('pad');
    make('em', t.lines[0]?.text || '', '', b);
    const n = p.thirds.indexOf(t);
    if (n < 9 && !phone) make('kbd', '0+' + (n + 1), '', b);
  }
  button(grid(z), 'tnext', 'Siguiente zócalo', 'go', () => sendLive({ action: 'third-next' }));
  const t = p.thirds.find(x => x.id === live.onAir) || p.thirds.find(x => x.id === editThird) || p.thirds[0];
  if (full && texts && t) {
    const card = make('div', '', 'lv-card' + (live.onAir === t.id ? ' air' : ''), z);
    make('strong', 'Textos de ' + (t.name || 'este zócalo'), '', card);
    t.lines.forEach((line, i) => {
      const input = make('input', '', '', card), k = t.id + ':' + i;
      input.type = 'text'; input.maxLength = 200; input.dataset.key = k;
      input.value = pending.get(k)?.text ?? line.text;
      input.setAttribute('aria-label', `${t.name}, línea ${i + 1}`);
      input.oninput = () => sendText(t.id, i, input.value);
      input.onchange = () => { const w = pending.get(k); if (w) { clearTimeout(w.timer); w.send(); } };
      input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
    });
  }

  // Imágenes y video comparten el lugar en pantalla: un solo bloque con dos pestañas.
  const md = section('Imágenes y video', 'medios');
  const tabs = make('div', '', 'lv-tabs', md); tabs.setAttribute('role', 'tablist');
  for (const [k, name] of [['fotos', 'Imágenes'], ['video', 'Video']]) {
    const on = prefs.media === k, live_ = video && (k === 'fotos') === !!photos;
    const b = button(tabs, 'md' + k, name + (live_ ? ' · AL AIRE' : ''), on ? 'sel' : '', () => { prefs.media = k; redraw(); });
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', on);
  }
  const places = grid(md);
  for (const [k, name] of [['lado', 'Al costado'], ['mitades', 'Mitad y mitad'], ['chico', 'En cuadro'], ['grande', 'Grande']])
    pressed(places, 'ly' + k, name, (live.video?.layout || 'lado') === k, () => sendLive({ action: 'video-layout', id: k }));
  const vf = !!live.video?.frame;
  if (prefs.media === 'fotos') {
    const ph = live.photo || {};
    toggle(grid(md), 'photos', photos ? 'Quitar imágenes' : 'Sacar imágenes', photos, () => sendLive({ action: 'photos' }));
    make('small', ph.count ? `${ph.index + 1} de ${ph.count} · ${ph.file}` : 'Elegí una carpeta en Configuración > Pantallas.', '', md);
    const ng = grid(md);
    button(ng, 'iprev', 'Anterior', '', () => sendLive({ action: 'photo-prev' }));
    button(ng, 'inext', 'Siguiente imagen', '', () => sendLive({ action: 'photo-next' }));
    pressed(ng, 'iauto', ph.auto ? 'Pasan solas' : 'Pasan a mano', ph.auto, () => sendLive({ action: 'photo-auto' }));
    button(ng, 'ifit', ph.fit === 'llenar' ? 'Llenan el cuadro' : 'Se ven enteras', '', () => sendLive({ action: 'photo-fit' }));
    pressed(ng, 'vframe', 'Fondo y marcos', vf, () => sendLive({ action: 'video-frame' }));
    if (full) {
      const secs = field(md, 'isecs', 'Segundos por imagen', ph.secs || 8, () => {}, 'number'); secs.min = 2; secs.max = 600;
      secs.onchange = () => sendLive({ action: 'photo-secs', value: Math.round(+secs.value) });
    }
  } else {
    const on = video && !photos;
    if (full) {
      const link = make('input', '', '', md); link.type = 'text'; link.dataset.key = 'link'; link.value = clip.link;
      link.placeholder = 'Enlace de Short, TikTok o Reel'; link.setAttribute('aria-label', 'Enlace del video');
      link.oninput = () => { clip.link = link.value; };
      for (const [k, name] of [['loop', 'Repetir hasta que lo saque'], ['hideThird', 'Sacar el zócalo mientras está'], ['mute', 'Sin sonido']]) {
        const l = make('label', '', 'lv-check', md), box = make('input', '', '', l); make('span', name, '', l);
        box.type = 'checkbox'; box.checked = clip[k]; box.dataset.key = 'c' + k; box.onchange = () => { clip[k] = box.checked; };
      }
    } else if (!on) make('small', 'Los videos de una columna aparecen arriba al arrancarla. Para pegar un enlace, usá la vista completa.', '', md);
    const err = make('p', clip.error, 'lv-error', md); err.setAttribute('role', 'alert');
    const row = grid(md);
    pressed(row, 'vframe', 'Fondo y marcos', vf, () => sendLive({ action: 'video-frame' }));
    if (full) button(row, 'vgo', on ? 'Cambiar video' : 'Sacar al aire', '', async () => {
      const r = await sendLive({ action: 'video', text: clip.link, loop: clip.loop, mute: clip.mute, hideThird: clip.hideThird }).catch(() => null);
      clip.error = !r ? 'No hay conexión con CuervoStream.' : r.ok ? '' : (await r.text()).trim();
      err.textContent = clip.error;
    });
    if (on) {
      button(row, 'voff', 'Quitar video · AL AIRE', 'on', () => sendLive({ action: 'video-off' }));
      button(row, 'vplay', 'Play / Pausa', '', () => sendLive({ action: 'video-play' }));
      if (live.video.kind === 'instagram') make('small', 'Instagram no avisa cuando termina ni deja quitar el sonido: sacalo vos. Si no arrancó, tocá Play.', '', md);
    }
  }

  const cfg = p.call, c = live.call;
  if (cfg?.enabled && c) {
    const s = section('Invitados', 'invitados'), lay = make('div', '', 'lv-grid', s);
    for (const [k, name] of LIVE_LAYOUTS) button(lay, 'l' + k, name, c.layout === k ? 'sel' : '', () => sendLive({ action: 'layout', id: k }));
    for (const [k, name] of [['frame', 'Fondo y marcos'], ['names', 'Nombres']]) button(lay, k, name, c[k] ? 'sel' : '', () => sendLive({ action: k }));
    if (c.layout === 'grande' || c.layout === 'pip') {
      make('strong', 'Quién se ve grande', '', s);
      const who = make('div', '', 'lv-grid', s);
      const list = [['host', 'Yo'], ...cfg.guests.map((g, i) => ['s' + (i + 1), g.name]).filter(([id]) => c.on[id])];
      for (const [id, name] of list) button(who, 'w' + id, name, c.featured === id ? 'sel' : '', () => sendLive({ action: 'featured', id })).setAttribute('aria-pressed', c.featured === id);
    }
    cfg.guests.forEach((guest, i) => {
      const id = 's' + (i + 1), card = make('div', '', 'lv-card' + (c.on[id] ? ' air' : ''), s);
      card.style.marginTop = '8px';
      make('strong', `${guest.name}: ${c.present[id] ? (c.on[id] ? 'al aire' : 'en sala de espera') : 'no conectado'}`, '', card);
      const row = make('div', '', 'lv-grid', card);
      toggle(row, 'g' + id, c.on[id] ? 'Sacar' : 'Poner al aire', c.on[id], () => sendLive({ action: 'guest', id }));
      button(row, 'm' + id, c.mute[id] ? 'Activar audio' : 'Silenciar', c.mute[id] ? 'sel' : '', () => sendLive({ action: 'mute', id }));
      button(row, 'f' + id, 'Destacar', c.featured === id ? 'sel' : '', () => sendLive({ action: 'featured', id }));
      const vol = make('input', '', '', card); vol.type = 'range'; vol.min = 0; vol.max = 100; vol.value = c.vol[id] ?? 100; vol.dataset.key = 'v' + id;
      vol.setAttribute('aria-label', 'Volumen de ' + guest.name);
      vol.onchange = () => sendLive({ action: 'vol', id, value: +vol.value });
    });
  }

  // En el celular la vista simple va por pestañas, con "Siguiente" siempre a mano.
  if (simple) {
    const nav = make('div', '', 'lv-nav', root);
    if (rundown.length) button(nav, 'navnext', 'Siguiente ▸', 'go', () => sendLive({ action: 'next' }));
    const bar = make('div', '', 'lv-navtabs', nav); bar.setAttribute('role', 'tablist');
    const list = [['vivo', 'Vivo'], ['sonidos', 'Sonidos'], ['zocalos', 'Zócalos'], ['medios', 'Medios'], ...(cfg?.enabled ? [['invitados', 'Invitados']] : [])];
    for (const [k, name] of list) {
      const b = button(bar, 'nav' + k, name, prefs.tab === k ? 'sel' : '', () => { prefs.tab = k; redraw(); scrollTo(0, 0); });
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', prefs.tab === k);
    }
  }
  if (key) {
    const back = root.querySelector(`[data-key="${key}"]`);
    if (back) { back.focus({ preventScroll: true }); if (at) { back.value = at[0]; back.setSelectionRange(at[1], at[2]); } }
  }
}
