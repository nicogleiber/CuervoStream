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

function liveControls(root, p, live, { texts = true } = {}) {
  // Redibujar no tiene que sacarte el cursor mientras escribís.
  const act = document.activeElement, key = root.contains(act) ? act.dataset.key : null;
  const at = key && (act.type === 'text' || act.type === 'textarea') ? [act.value, act.selectionStart, act.selectionEnd] : null;
  root.textContent = ''; root.classList.add('lv');
  const make = (tag, text, cls, parent) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; parent.append(e); return e; };
  const button = (parent, key, text, cls, fn) => { const b = make('button', text, cls, parent); b.type = 'button'; b.dataset.key = key; b.onclick = fn; return b; };
  const toggle = (parent, key, name, on, fn) => { const b = button(parent, key, name + (on ? ' · AL AIRE' : ''), on ? 'on' : '', fn); b.setAttribute('aria-pressed', !!on); return b; };
  const section = title => { const s = make('section', '', '', root); make('h3', title, '', s); return s; };

  const g = make('div', '', 'lv-grid', section('En pantalla'));
  for (const [k, name] of LIVE_SHOW) toggle(g, k, name, live[k], () => sendLive({ action: k }));

  const tick = make('textarea', '', '', g.parentElement);
  tick.rows = 3; tick.maxLength = 2000; tick.dataset.key = 'tickertext'; tick.placeholder = 'Un titular por línea';
  tick.setAttribute('aria-label', 'Texto de la cinta');
  tick.value = tickerDraft ?? p.extras?.ticker?.text ?? '';
  tick.oninput = () => sendTicker(tick.value);

  const layoutButtons = (parent, prefix) => {
    const places = make('div', '', 'lv-grid', parent);
    for (const [k, name] of [['lado', 'Al costado'], ['mitades', 'Mitad y mitad'], ['chico', 'En cuadro'], ['grande', 'Grande']]) {
      const sel = (live.video?.layout || 'lado') === k;
      button(places, prefix + k, name, sel ? 'sel' : '', () => sendLive({ action: 'video-layout', id: k })).setAttribute('aria-pressed', sel);
    }
  };
  const field = (parent, key, label, value, set, type = 'text') => {
    const l = make('label', '', 'lv-field', parent); make('span', label, '', l);
    const i = make('input', '', '', l); i.type = type; i.dataset.key = key; i.value = value; i.oninput = () => set(i.value);
    return i;
  };

  // Pantalla de previa, pausa y cierre.
  const sc = live.screen || {}, cfgScreen = screenOf(p), ps = section('Pantalla');
  const chosen = show.preset ?? (sc.on ? sc.preset : null);
  const preset = cfgScreen.texts.find(t => t.id === chosen) || cfgScreen.texts[0] || { id: '', title: '', sub: '' };
  // Con la pantalla puesta se muestra lo que está al aire.
  const air = sc.on && sc.preset === preset.id, title = show.title ?? (air ? sc.title : preset.title), subtitle = show.sub ?? (air ? sc.sub : preset.sub);
  const pg = make('div', '', 'lv-grid', ps);
  for (const t of cfgScreen.texts) button(pg, 'p' + t.id, t.name || 'Sin nombre', preset.id === t.id ? 'sel' : '', () => { Object.assign(show, { preset: t.id, title: null, sub: null }); liveControls(root, p, live, { texts }); }).setAttribute('aria-pressed', preset.id === t.id);
  field(ps, 'sctitle', 'Título', title, x => { show.title = x; });
  field(ps, 'scsub', 'Texto de abajo', subtitle, x => { show.sub = x; });
  const min = field(ps, 'scmin', 'Cuenta regresiva (minutos, 0 = sin cuenta)', show.minutes, x => { show.minutes = x; show.timed = true; }, 'number'); min.min = 0; min.max = 600;
  // Al actualizar solo se reinicia la cuenta si se cambiaron los minutos.
  const putScreen = () => { sendLive({ action: 'screen', id: preset.id, text: show.title ?? title, sub: show.sub ?? subtitle, value: sc.on && !show.timed ? -1 : Math.round(+show.minutes) || 0 }); show.timed = false; };
  const sg = make('div', '', 'lv-grid', ps);
  button(sg, 'sgo', sc.on ? 'Actualizar pantalla' : 'Poner pantalla', '', putScreen);
  if (sc.on) button(sg, 'soff', 'Quitar pantalla · AL AIRE', 'on', () => sendLive({ action: 'screen-off' }));
  make('small', sc.on ? 'Tus micrófonos y los invitados están silenciados.' : 'Al ponerla se silencian tus micrófonos y los invitados.', '', ps);
  make('strong', sc.song ? 'Música: ' + songName(sc.song) : 'Música: elegí una carpeta en Configuración > Pantallas', '', ps);
  const mg = make('div', '', 'lv-grid', ps);
  button(mg, 'mprev', 'Tema anterior', '', () => sendLive({ action: 'music-prev' }));
  button(mg, 'mnext', 'Tema siguiente', '', () => sendLive({ action: 'music-next' }));
  button(mg, 'mon', sc.music ? 'Música: sí' : 'Música: no', sc.music ? 'sel' : '', () => sendLive({ action: 'music' })).setAttribute('aria-pressed', !!sc.music);
  const vol = make('input', '', '', ps); vol.type = 'range'; vol.min = 0; vol.max = 100; vol.value = sc.volume ?? 60; vol.dataset.key = 'mvol';
  vol.setAttribute('aria-label', 'Volumen de la música'); vol.onchange = () => sendLive({ action: 'music-vol', value: +vol.value });

  // Imágenes de la carpeta en pantalla partida.
  const ph = live.photo || {}, fotos = live.video?.on && live.video.kind === 'foto', is = section('Imágenes');
  const ig = make('div', '', 'lv-grid', is);
  toggle(ig, 'photos', fotos ? 'Quitar imágenes' : 'Sacar imágenes', fotos, () => sendLive({ action: 'photos' }));
  layoutButtons(is, 'i');
  make('small', ph.count ? `${ph.index + 1} de ${ph.count} · ${ph.file}` : 'Elegí una carpeta en Configuración > Pantallas.', '', is);
  const ng = make('div', '', 'lv-grid', is);
  button(ng, 'iprev', 'Anterior', '', () => sendLive({ action: 'photo-prev' }));
  button(ng, 'inext', 'Siguiente', '', () => sendLive({ action: 'photo-next' }));
  button(ng, 'iauto', ph.auto ? 'Pasan solas' : 'Pasan a mano', ph.auto ? 'sel' : '', () => sendLive({ action: 'photo-auto' })).setAttribute('aria-pressed', !!ph.auto);
  button(ng, 'ifit', ph.fit === 'llenar' ? 'Llenan el cuadro' : 'Se ven enteras', '', () => sendLive({ action: 'photo-fit' }));
  button(ng, 'iframe', 'Fondo y marcos', live.video?.frame ? 'sel' : '', () => sendLive({ action: 'video-frame' })).setAttribute('aria-pressed', !!live.video?.frame);
  const secs = field(is, 'isecs', 'Segundos por imagen', ph.secs || 8, () => {}, 'number'); secs.min = 2; secs.max = 600;
  secs.onchange = () => sendLive({ action: 'photo-secs', value: Math.round(+secs.value) });

  const v = section('Video'), on = live.video?.on && live.video.kind !== 'foto';
  layoutButtons(v, 'v');
  const link = make('input', '', '', v); link.type = 'text'; link.dataset.key = 'link'; link.value = clip.link;
  link.placeholder = 'Enlace de Short, TikTok o Reel'; link.setAttribute('aria-label', 'Enlace del video');
  link.oninput = () => { clip.link = link.value; };
  for (const [k, name] of [['loop', 'Repetir hasta que lo saque'], ['hideThird', 'Sacar el zócalo mientras está'], ['mute', 'Sin sonido']]) {
    const l = make('label', '', 'lv-check', v), box = make('input', '', '', l); make('span', name, '', l);
    box.type = 'checkbox'; box.checked = clip[k]; box.dataset.key = 'c' + k; box.onchange = () => { clip[k] = box.checked; };
  }
  const err = make('p', clip.error, 'lv-error', v); err.setAttribute('role', 'alert');
  const vf = !!live.video?.frame;
  button(make('div', '', 'lv-grid', v), 'vframe', 'Fondo y marcos', vf ? 'sel' : '', () => sendLive({ action: 'video-frame' })).setAttribute('aria-pressed', vf);
  const row = make('div', '', 'lv-grid', v);
  button(row, 'vgo', on ? 'Cambiar video' : 'Sacar al aire', '', async () => {
    const r = await sendLive({ action: 'video', text: clip.link, loop: clip.loop, mute: clip.mute, hideThird: clip.hideThird }).catch(() => null);
    clip.error = !r ? 'No hay conexión con CuervoStream.' : r.ok ? '' : (await r.text()).trim();
    err.textContent = clip.error;
  });
  if (on) {
    button(row, 'voff', 'Quitar video · AL AIRE', 'on', () => sendLive({ action: 'video-off' }));
    button(row, 'vplay', 'Play / Pausa', '', () => sendLive({ action: 'video-play' }));
    if (live.video.kind === 'instagram') make('small', 'Instagram no avisa cuando termina ni deja quitar el sonido: sacalo vos. Si no arrancó, tocá Play.', '', v);
  }

  // Un botón por zócalo con su nombre; debajo, los textos del que está al aire o del último que tocaste.
  const z = section('Zócalos'), names = make('div', '', 'lv-grid', z);
  for (const t of p.thirds) {
    const on = live.onAir === t.id;
    toggle(names, 't' + t.id, t.name || 'Sin nombre', on, () => { editThird = t.id; sendLive({ action: 'toggle', id: t.id }); });
  }
  const t = p.thirds.find(x => x.id === live.onAir) || p.thirds.find(x => x.id === editThird) || p.thirds[0];
  if (texts && t) {
    const card = make('div', '', 'lv-card' + (live.onAir === t.id ? ' air' : ''), z);
    card.style.marginTop = '8px';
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

  const cfg = p.call, c = live.call;
  if (cfg?.enabled && c) {
    const s = section('Invitados'), lay = make('div', '', 'lv-grid', s);
    for (const [k, name] of LIVE_LAYOUTS) button(lay, 'l' + k, name, c.layout === k ? 'sel' : '', () => sendLive({ action: 'layout', id: k }));
    for (const [k, name] of [['frame', 'Fondo y marcos'], ['names', 'Nombres']]) button(lay, k, name, c[k] ? 'sel' : '', () => sendLive({ action: k }));
    if (c.layout === 'grande' || c.layout === 'pip') {
      make('h3', 'Quién se ve grande', '', s).style.marginTop = '12px';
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
  if (key) {
    const back = root.querySelector(`[data-key="${key}"]`);
    if (back) { back.focus({ preventScroll: true }); if (at) { back.value = at[0]; back.setSelectionRange(at[1], at[2]); } }
  }
}
