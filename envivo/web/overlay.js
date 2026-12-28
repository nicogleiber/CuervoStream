const f = new URLSearchParams(location.search).get('f') === 'v' ? 'v' : 'h';
const stage = document.getElementById('stage');
if (f === 'v') stage.classList.add('v');
const fit = () => stage.style.transform = `scale(${innerWidth / (f === 'v' ? 1080 : 1920)})`;
addEventListener('resize', fit); fit();
let box = null, boxKey = '', shown = null, logoKey = '', logosOn = null, clearLogos = () => {}, rev = -1;
// Invitados: la salida horizontal además acomoda tu cámara y avisa quién está conectado.
let last = null;
const call = makeCall(stage, f, { live: true });
const screen = makeScreen(stage, f, call.root.nextSibling);
const connected = new Set();
function drawCall({ p, live }) {
  const video = f === 'h' && live.video?.on && !live.screen?.on ? live.video.layout || 'lado' : '';
  // Con la pantalla puesta los invitados no se escuchan.
  const c = live.screen?.on ? { ...live.call, mute: { s1: true, s2: true, s3: true } } : live.call;
  const { host } = call.update(p, c, video, !!live.video?.frame, live.video?.kind === 'foto');
  if (f === 'h') sendCamera(p.call || newCallCfg(), host, !!video);
}
const report = (on, off = []) => post('/api/presence', { on, off }).catch(() => {});
addEventListener('message', e => {
  if (e.origin !== 'https://vdo.ninja' || !e.data) return;
  const fr = [...call.root.querySelectorAll('iframe')].find(x => x.contentWindow === e.source);
  if (!fr || fr.dataset.slot === 'host') return;
  const id = fr.dataset.slot;
  if (e.data.action === 'view-connection') {
    if (e.data.value) { connected.add(id); report([id]); if (last) drawCall(last); }
    else { connected.delete(id); report([], [id]); }
  }
  // Respuesta a la consulta periódica: respaldo por si se pierde un aviso.
  if (e.data.streamIDs) { if (Object.keys(e.data.streamIDs).length) connected.add(id); else connected.delete(id); }
});
setInterval(() => {
  for (const fr of call.root.querySelectorAll('iframe[data-ready]')) fr.contentWindow?.postMessage({ getStreamIDs: true }, 'https://vdo.ninja');
  for (const id of [...connected]) if (!call.root.querySelector(`iframe[data-slot="${id}"]`)) connected.delete(id);
  if (connected.size) report([...connected]);
}, 3000);
listen(async ({ state, live: real }) => {
  let p = state.profiles.find(x => x.id === state.active);
  if (!p) return;
  stage.classList.toggle('lite', !!real.lite);
  if (real.lite) p = still(p);
  // Con la pantalla al aire se ven solo los elementos que ella pide.
  let live = real;
  const sc = real.screen, opt = screenOf(p);
  if (sc?.on) live = { ...real, onAir: '', badge: false, clock: false, logos: opt.logos, social: opt.social, ticker: opt.ticker };
  screen.update(p, sc?.on ? { title: sc.title, sub: sc.sub, until: sc.until, song: sc.music ? sc.song : '', photo: real.photo?.file, fit: real.photo?.fit, lite: real.lite } : null);
  if (state.rev !== rev) { rev = state.rev; document.getElementById('fonts').href = '/fonts/all.css?' + rev; }
  const lk = JSON.stringify([p.logos, live.logos, p.shape, p.safe]);
  useGeneral(p);
  if (lk !== logoKey) {
    logoKey = lk;
    const toggled = logosOn !== null && logosOn !== live.logos, draw = () => {
      clearLogos(); clearLogos = live.logos ? renderLogos(stage, p.logos, f) : () => {};
      if (toggled && live.logos) stage.querySelectorAll('.logo').forEach(n => n.animate([{ opacity: 0, scale: .7 }, { opacity: 1, scale: 1 }], { duration: 500, easing: 'cubic-bezier(.2,.8,.2,1)' }));
    };
    logosOn = live.logos;
    if (toggled && !live.logos) Promise.all([...stage.querySelectorAll('.logo')].map(n => n.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: .7 }], { duration: 350, fill: 'forwards' }).finished)).finally(() => { if (logoKey === lk) draw(); });
    else draw();
  }
  useGeneral(p);
  renderExtras(stage, withExtras(p), live, f, true);
  last = { p, live }; drawCall(last);
  const t = p.thirds.find(x => x.id === live.onAir);
  const key = t ? JSON.stringify([t, p.shape]) : '';
  if (key === boxKey) return;
  const same = t && shown && shown.id === t.id;
  if (box) { if (same) { clearInterval(box._timer); box.remove(); } else removeThird(box, shown.outAnim); }
  box = null; boxKey = key; shown = t || null;
  if (!t) return;
  await document.fonts.ready;
  if (boxKey !== key) return;
  box = renderThird(stage, t, f);
  if (!same) animateThird(box, t.inAnim, false);
});
