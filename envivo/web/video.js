// El video al aire, en su propia fuente de OBS: así su sonido puede ir también a la videollamada.
// Se dibuja en 1920x1080 y se ajusta a la ventana, igual que los gráficos: si no, con zoom sale corrido y chico.
const stage = document.getElementById('stage');
const scale = () => stage.style.transform = `scale(${innerWidth / 1920})`;
addEventListener('resize', scale); scale();
const box = document.getElementById('box'), crop = document.createElement('div');
crop.id = 'crop'; box.append(crop);
let video = null, seq = 0, frame = null;
const src = v => {
  if (v.kind === 'youtube') return `https://www.youtube.com/embed/${v.id}?autoplay=1&controls=0&playsinline=1&rel=0&enablejsapi=1&mute=${v.mute ? 1 : 0}${v.loop ? `&loop=1&playlist=${v.id}` : ''}`;
  if (v.kind === 'tiktok') return `https://www.tiktok.com/player/v1/${v.id}?autoplay=1&controls=0&music_info=0&description=0&rel=0&muted=${v.mute ? 1 : 0}&loop=${v.loop ? 1 : 0}`;
  return `https://www.instagram.com/reel/${v.id}/embed/`;
};
const tell = message => frame?.contentWindow?.postMessage(message, new URL(frame.src).origin);
const ended = () => { if (video && !video.loop) fetch('/api/live', { method: 'POST', body: JSON.stringify({ action: 'video-end', value: video.seq }) }); };
addEventListener('message', e => {
  if (!frame || e.source !== frame.contentWindow) return;
  let d = e.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
  if (!d) return;
  if (d['x-tiktok-player']) {
    if (d.type === 'onPlayerReady' && !video.mute) tell({ 'x-tiktok-player': true, type: 'unMute' });
    if (d.type === 'onStateChange' && d.value === 0) ended();
  } else if (d.info?.playerState === 0 || (d.event === 'onStateChange' && d.info === 0)) ended();
});
// Instagram no deja quitar su marco: se agranda el insertado y se recorta todo menos el video (9:16).
function fit(box, kind) {
  const w = Math.min(box.w, box.h * 9 / 16), h = w * 16 / 9;
  Object.assign(crop.style, kind === 'instagram'
    ? { left: (box.w - w) / 2 + 'px', top: (box.h - h) / 2 + 'px', width: w + 'px', height: h + 'px' }
    : { left: 0, top: 0, width: '100%', height: '100%' });
  if (frame) Object.assign(frame.style, kind === 'instagram'
    ? { width: w * 64 / 45 + 'px', height: h + 400 + 'px', left: -(w * 64 / 45 - w) / 2 + 'px', top: '-54px' }
    : { width: '100%', height: '100%', left: 0, top: 0 });
}
const SLIDE = { duration: 600, easing: 'cubic-bezier(.65,0,.35,1)' };
new EventSource('/events').onmessage = e => {
  const { state, live } = JSON.parse(e.data), v = live.video || {};
  const guests = Object.keys(live.call?.on || {}).some(id => live.call.on[id] && live.call.present[id]);
  let at = videoBox(v.layout, guests);
  const cfg = state.profiles.find(p => p.id === state.active)?.call;
  const gap = cfg?.gap ?? 24;
  if (v.frame && v.layout !== 'chico') at = inset(at, gap);
  if (!v.on && video) { // sale achicándose apenas
    video = null;
    const leaving = box.animate([{ translate: '0 0' }, { translate: (1920 - box.offsetLeft) + 'px 0' }], { ...SLIDE, fill: 'forwards' });
    leaving.finished.then(() => { if (!video) { box.hidden = true; crop.textContent = ''; frame = null; seq = 0; } leaving.cancel(); }, () => {});
    return;
  }
  Object.assign(box.style, { left: at.x + 'px', top: at.y + 'px', width: at.w + 'px', height: at.h + 'px' });
  video = v.on ? v : null;
  box.hidden = !video;
  if (!video) { crop.textContent = ''; frame = null; seq = 0; return; }
  if (v.seq === seq) return fit(at, v.kind);
  seq = v.seq;
  // Entra desde la derecha, empujando a la cámara. Sin transición: ya está en su lugar.
  box.style.transition = 'none'; void box.offsetWidth; box.style.transition = '';
  box.animate([{ translate: (1920 - at.x) + 'px 0' }, { translate: '0 0' }], SLIDE);
  crop.textContent = '';
  frame = document.createElement('iframe');
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  // YouTube recién avisa que terminó si se le dice que alguien escucha.
  let started = false;
  frame.onload = () => {
    if (v.kind === 'youtube') tell(JSON.stringify({ event: 'listening', id: 1 }));
    // Instagram arranca con un clic: se hace solo, una vez.
    if (v.kind === 'instagram' && !started) {
      started = true;
      setTimeout(() => { if (seq === v.seq) fetch('/api/live', { method: 'POST', body: JSON.stringify({ action: 'video-play' }) }); }, 2500);
    }
  };
  frame.src = src(v);
  crop.append(frame);
  fit(at, v.kind);
};
