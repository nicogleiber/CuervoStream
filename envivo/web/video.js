// El video al aire, en su propia fuente de OBS: así su sonido puede ir también a la videollamada.
const box = document.getElementById('box');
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
new EventSource('/events').onmessage = e => {
  const { live } = JSON.parse(e.data), v = live.video || {};
  const guests = Object.keys(live.call?.on || {}).some(id => live.call.on[id] && live.call.present[id]);
  box.style.left = (guests ? 656 : 1312) + 'px';
  video = v.on ? v : null;
  box.hidden = !video;
  if (!video) { box.textContent = ''; frame = null; seq = 0; return; }
  if (v.seq === seq) return;
  seq = v.seq;
  box.textContent = '';
  frame = document.createElement('iframe');
  frame.allow = 'autoplay; encrypted-media';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  // YouTube recién avisa que terminó si se le dice que alguien escucha.
  frame.onload = () => { if (v.kind === 'youtube') tell(JSON.stringify({ event: 'listening', id: 1 })); };
  frame.src = src(v);
  box.append(frame);
};
