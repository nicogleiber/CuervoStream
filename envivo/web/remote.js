const app = document.getElementById('app');
let last = null;
const make = (tag, text, cls, parent = app) => { const e = document.createElement(tag); e.textContent = text || ''; if (cls) e.className = cls; parent.append(e); return e; };
function login() {
  app.textContent = ''; app.className = 'lv'; make('h2', 'PIN de CuervoStream');
  const i = make('input'); i.type = 'text'; i.inputMode = 'numeric'; i.maxLength = 6; i.setAttribute('aria-label', 'PIN');
  const b = make('button', 'Entrar'), err = make('p'); err.setAttribute('role', 'alert');
  b.onclick = async () => { const r = await fetch('/api/login', { method: 'POST', body: JSON.stringify({ pin: i.value }) }); r.ok ? start() : err.textContent = await r.text(); };
  i.onkeydown = e => { if (e.key === 'Enter') b.click(); };
}
function draw() {
  const { state, live } = last, p = state.profiles.find(x => x.id === state.active);
  if (!p) { app.textContent = 'Abrí primero el panel en la PC.'; return; }
  let title = app.querySelector('h2'), body = app.querySelector('#controls');
  if (!body) { app.textContent = ''; app.className = 'col'; title = make('h2'); body = make('div'); body.id = 'controls'; }
  title.textContent = p.name;
  liveControls(body, p, live, { phone: true });
}
function start() {
  const es = new EventSource('/events');
  es.onerror = () => { if (es.readyState === 2) login(); };
  es.onmessage = e => { last = JSON.parse(e.data); draw(); };
}
start();
