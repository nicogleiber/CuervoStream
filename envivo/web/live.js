// Lo que se usa mientras se transmite: mostrar, ocultar y cambiar textos. Lo comparten la PC y el celular.
const LIVE_SHOW = [['logos', 'Logos'], ['badge', 'Cartel EN VIVO'], ['clock', 'Reloj y temperatura'], ['ticker', 'Cinta de texto'], ['social', 'Redes y QR']];
const LIVE_LAYOUTS = [['off', 'Sin invitados'], ['iguales', 'Partes iguales'], ['grande', 'Uno grande'], ['pip', 'Cuadro en cuadro']];
const sendLive = body => fetch('/api/live', { method: 'POST', body: JSON.stringify(body) });
const pending = new Map(); // textos escritos que todavía no se mandaron

function sendText(id, line, text) {
  const key = id + ':' + line;
  clearTimeout(pending.get(key)?.timer);
  const send = () => { pending.delete(key); sendLive({ action: 'text', id, line, text }).catch(() => {}); };
  pending.set(key, { text, send, timer: setTimeout(send, 600) });
}

function liveControls(root, p, live, { texts = true } = {}) {
  // Redibujar no tiene que sacarte el cursor mientras escribís.
  const act = document.activeElement, key = root.contains(act) ? act.dataset.key : null;
  const at = key && act.type === 'text' ? [act.value, act.selectionStart, act.selectionEnd] : null;
  root.textContent = ''; root.classList.add('lv');
  const make = (tag, text, cls, parent) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; parent.append(e); return e; };
  const button = (parent, key, text, cls, fn) => { const b = make('button', text, cls, parent); b.type = 'button'; b.dataset.key = key; b.onclick = fn; return b; };
  const toggle = (parent, key, name, on, fn) => { const b = button(parent, key, name + (on ? ' · AL AIRE' : ''), on ? 'on' : '', fn); b.setAttribute('aria-pressed', !!on); return b; };
  const section = title => { const s = make('section', '', '', root); make('h3', title, '', s); return s; };

  const z = section('Zócalos');
  p.thirds.forEach((t, n) => {
    const on = live.onAir === t.id, card = make('div', '', 'lv-card' + (on ? ' air' : ''), z);
    toggle(card, 't' + t.id, (on ? 'Ocultar ' : 'Mostrar ') + t.name, on, () => sendLive({ action: 'toggle', id: t.id }));
    if (texts) t.lines.forEach((line, i) => {
      const input = make('input', '', '', card), k = t.id + ':' + i;
      input.type = 'text'; input.maxLength = 200; input.dataset.key = k;
      input.value = pending.get(k)?.text ?? line.text;
      input.setAttribute('aria-label', `${t.name}, línea ${i + 1}`);
      input.oninput = () => sendText(t.id, i, input.value);
      input.onchange = () => { const w = pending.get(k); if (w) { clearTimeout(w.timer); w.send(); } };
      input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
    });
  });

  const g = make('div', '', 'lv-grid', section('En pantalla'));
  for (const [k, name] of LIVE_SHOW) toggle(g, k, name, live[k], () => sendLive({ action: k }));

  const cfg = p.call, c = live.call;
  if (cfg?.enabled && c) {
    const s = section('Invitados'), lay = make('div', '', 'lv-grid', s);
    for (const [k, name] of LIVE_LAYOUTS) button(lay, 'l' + k, name, c.layout === k ? 'sel' : '', () => sendLive({ action: 'layout', id: k }));
    for (const [k, name] of [['frame', 'Fondo y marcos'], ['names', 'Nombres']]) button(lay, k, name, c[k] ? 'sel' : '', () => sendLive({ action: k }));
    button(lay, 'fh', 'Destacarme', c.featured === 'host' ? 'sel' : '', () => sendLive({ action: 'featured', id: 'host' }));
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
