const app = document.getElementById('app');
const post = (url, body) => fetch(url, { method: 'POST', body: JSON.stringify(body) });
let tab = 'zocalos', last = null;
const make = (tag, text, cls, parent = app) => { const e = document.createElement(tag); e.textContent = text || ''; if (cls) e.className = cls; parent.append(e); return e; };
const big = (text, on, fn) => { const b = make('button', text + (on ? ' · AL AIRE' : ''), on ? 'on' : ''); b.style.cssText = 'padding:16px;font-size:17px;min-height:56px'; b.setAttribute('aria-pressed', !!on); b.onclick = fn; return b; };
function login() {
  app.textContent = ''; make('h2', 'PIN de CuervoStream');
  const i = make('input'); i.inputMode = 'numeric'; i.maxLength = 6; i.setAttribute('aria-label', 'PIN');
  const err = make('p');
  big('Entrar', false, async () => { const r = await post('/api/login', { pin: i.value }); r.ok ? start() : err.textContent = await r.text(); });
}
function draw() {
  const { state, live } = last, p = state.profiles.find(x => x.id === state.active);
  app.textContent = '';
  if (!p) return make('p', 'Abrí primero el panel en la PC.');
  make('h2', p.name);
  const guests = !!p.call?.enabled;
  if (tab === 'invitados' && !guests) tab = 'zocalos';
  const nav = make('nav'); nav.style.cssText = 'display:flex;gap:6px;position:sticky;top:0;background:#14161c;padding:6px 0';
  for (const [k, name] of [['zocalos', 'Zócalos'], ['pantalla', 'Pantalla'], ...(guests ? [['invitados', 'Invitados']] : [])]) {
    const b = make('button', name, '', nav); b.style.cssText = 'flex:1;min-height:48px' + (tab === k ? ';background:#4338ca;border-color:#818cf8' : '');
    b.onclick = () => { tab = k; draw(); };
  }
  const act = (action, id) => post('/api/live', { action, id });
  if (tab === 'zocalos') {
    for (const t of p.thirds) big(t.name + ' · ' + t.lines[0].text, live.onAir === t.id, () => act('toggle', t.id));
    big('Ocultar zócalo', false, () => act('hide'));
  }
  if (tab === 'pantalla') {
    for (const [k, name] of [['logos', 'Logos'], ['badge', 'Cartel EN VIVO'], ['clock', 'Reloj y clima'], ['ticker', 'Cinta de texto'], ['social', 'Redes y QR']]) big(name, live[k], () => act(k));
  }
  if (tab === 'invitados') {
    const c = live.call;
    for (const [k, name] of [['off', 'Sin invitados'], ['iguales', 'Partes iguales'], ['grande', 'Uno grande'], ['pip', 'Cuadro en cuadro']]) big((c.layout === k ? '✓ ' : '') + name, false, () => act('layout', k));
    big('Fondo y marcos' + (c.frame ? ' ✓' : ''), false, () => act('frame'));
    p.call.guests.forEach((g, i) => {
      const id = 's' + (i + 1);
      make('h3', `${g.name}: ${c.present[id] ? (c.on[id] ? 'al aire' : 'en sala de espera') : 'no conectado'}`);
      big(c.on[id] ? 'Sacar del aire' : 'Poner al aire', c.on[id], () => act('guest', id));
      big(c.mute[id] ? 'Activar audio' : 'Silenciar', false, () => act('mute', id));
    });
  }
}
function start() {
  const es = new EventSource('/events');
  es.onerror = () => { if (es.readyState === 2) login(); };
  es.onmessage = e => { last = JSON.parse(e.data); draw(); };
}
start();
