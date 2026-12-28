// Configuración del programa: la escaleta y los momentos (incluidas las columnas).
let momentSel = null, dragged = null;
const currentMoment = () => { const list = profile().momentos; return list.find(m => m.id === momentSel) || list[0]; };
const TRI = { on: 'Prender', off: 'Apagar', '': 'No tocar' };

function panelProgram(body, head) {
  const p = profile();
  if (current() === 'escaleta') return panelRundown(body);
  const list = el('div', 'col', head);
  for (const m of p.momentos) {
    const b = button(list, (m.kind === 'columna' && !m.name.startsWith('Columna') ? 'Columna: ' : '') + m.name, () => { momentSel = m.id; drawInspector(); }, m === currentMoment() ? 'sel' : '');
    b.setAttribute('aria-current', m === currentMoment());
  }
  const acts = el('div', 'group', list);
  const add = m => { p.momentos.push(m); momentSel = m.id; changed(true); };
  button(acts, 'Nuevo momento', () => add(newMoment('Momento nuevo', { third: p.thirds[0]?.id || '' })), 'main');
  button(acts, 'Nueva columna', () => add(newMoment('Columna nueva', { kind: 'columna', sound: 'cortina-entrada' })));
  button(acts, 'Guardar lo que se ve', () => ask('Nombre del momento', 'Momento guardado', name => {
    const els = {};
    for (const [k] of LIVE_SHOW) els[k] = live[k] ? 'on' : 'off';
    add(newMoment(name, { els, third: live.onAir || '', screen: live.screen?.on ? live.screen.preset : '', layout: live.call?.layout || '',
      guests: ['s1', 's2', 's3'].filter(s => live.call?.on?.[s]), photos: live.video?.on && live.video.kind === 'foto' }));
  }));
  const m = currentMoment();
  if (!m) return;
  button(acts, 'Duplicar', () => add({ ...structuredClone(m), id: uid(), name: m.name + ' (copia)' }));
  button(acts, 'Borrar', () => {
    commitHistory(); p.momentos.splice(p.momentos.indexOf(m), 1); p.rundown = p.rundown.filter(x => x.momento !== m.id); momentSel = null; changed(true); toast(`Borraste "${m.name}"`, true);
  }, 'ghost');

  const name = field(head, 'Nombre', m, 'name', 'text', { maxLength: 40 });
  name.onchange = () => drawInspector();
  const g = group(body, 'Qué pone al aire');
  m.els ||= {}; m.thirds ||= []; m.guests ||= [];
  for (const [k, label] of LIVE_SHOW) { m.els[k] ??= ''; field(g, label, m.els, k, TRI); }
  field(g, 'Pantalla', m, 'screen', { '': 'Ninguna (la quita)', ...Object.fromEntries(screenOf(p).texts.map(t => [t.id, t.name])) });
  field(g, 'Zócalo al entrar', m, 'third', { '': 'Ninguno', ...Object.fromEntries(p.thirds.map(t => [t.id, t.name])) });
  field(g, 'Cortina o sonido', m, 'sound', { '': 'Ninguno', ...Object.fromEntries((live.sounds || []).map(x => [x.id, x.name])) });
  field(g, 'Invitados', m, 'layout', { '': 'No tocar', ...Object.fromEntries(LIVE_LAYOUTS) }, {}, true);
  if (m.layout && m.layout !== 'off' && p.call.guests.length) p.call.guests.forEach((x, i) => {
    const id = 's' + (i + 1), v = { on: m.guests.includes(id) };
    const c = field(g, 'Al aire: ' + x.name, v, 'on', 'check');
    c.oninput = () => { m.guests = c.checked ? [...m.guests, id] : m.guests.filter(s => s !== id); changed(); };
  });
  if (m.kind !== 'columna') return;

  const th = group(body, 'Zócalos de esta columna');
  for (const t of p.thirds) {
    const v = { on: m.thirds.includes(t.id) };
    const c = field(th, t.name, v, 'on', 'check');
    c.oninput = () => { m.thirds = c.checked ? [...m.thirds, t.id] : m.thirds.filter(x => x !== t.id); changed(); };
  }
  button(th, 'Crear un zócalo para esta columna', () => {
    const t = newThird(p.thirds.length + 1);
    if (LOOKS[p.look]) styleThird(t, p.look);
    t.name = m.name; t.lines[0].text = m.name; t.lines[1] && (t.lines[1].text = 'Tema del día');
    p.thirds.push(t); m.thirds.push(t.id); m.third ||= t.id; sel = t.id; changed(true);
  });
  note(th, 'Sus textos se escriben en la pestaña Zócalo.');

  const im = group(body, 'Imágenes de la columna');
  note(im, m.images || 'Usa la carpeta general de imágenes.');
  const choose = async extra => {
    const r = await fetch('/api/folders', { method: 'POST', body: JSON.stringify({ kind: 'images', only: true, ...extra }) });
    if (!r.ok) return toast(await r.text());
    const { dir } = await r.json();
    if (dir || !extra.pick) { m.images = dir; changed(true); }
  };
  button(im, 'Elegir carpeta…', () => choose({ pick: true }));
  const l = el('label', '', im); el('span', '', l).textContent = 'O pegá la ruta';
  const i = el('input', '', l); i.type = 'text'; i.value = m.images || ''; i.onchange = () => choose({ dir: i.value });
  field(im, 'Sacar la primera imagen al entrar', m, 'photos', 'check');

  const extra = group(body, 'Videos y apuntes');
  for (const [k, label, hint] of [['videos', 'Enlaces de videos (uno por línea)', 'https://…'], ['notes', 'Apuntes para vos (nunca salen al aire)', '']]) {
    el('span', '', extra).textContent = label;
    const a = el('textarea', '', extra); a.rows = k === 'notes' ? 6 : 3; a.value = m[k] || ''; a.placeholder = hint; a.setAttribute('aria-label', label);
    a.oninput = () => { m[k] = a.value; changed(); };
  }
}

function panelRundown(body) {
  const p = profile(), name = id => p.momentos.find(m => m.id === id)?.name || '?';
  const g = group(body, 'Orden del programa');
  note(g, 'Arrastrá para cambiar el orden.');
  const move = (from, to) => {
    if (from === to || from < 0 || to < 0 || to >= p.rundown.length) return;
    p.rundown.splice(to, 0, ...p.rundown.splice(from, 1)); changed(true);
  };
  p.rundown.forEach((step, n) => {
    const row = el('div', 'item drag', g); row.draggable = true;
    el('span', 'grip', row).textContent = '⠿';
    el('span', 'grow', row).textContent = `${n + 1}. ${name(step.momento)}`;
    const up = button(row, '↑', () => move(n, n - 1)); up.setAttribute('aria-label', 'Subir'); up.disabled = !n;
    const down = button(row, '↓', () => move(n, n + 1)); down.setAttribute('aria-label', 'Bajar'); down.disabled = n === p.rundown.length - 1;
    button(row, 'Quitar', () => { p.rundown.splice(n, 1); changed(true); }, 'ghost');
    row.ondragstart = e => { dragged = n; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(n)); };
    row.ondragover = e => { e.preventDefault(); row.classList.add('over'); };
    row.ondragleave = () => row.classList.remove('over');
    row.ondrop = e => { e.preventDefault(); move(dragged, n); };
  });
  const add = group(body, 'Agregar un paso');
  const acts = el('div', 'group', add);
  for (const m of p.momentos) button(acts, '+ ' + m.name, () => { p.rundown.push({ id: uid(), momento: m.id }); changed(true); });
}
