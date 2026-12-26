// El conductor entra a la sala de VDO.Ninja con lo que ya tiene en OBS, para que los invitados lo vean y escuchen.
// Vive fuera de lo que se redibuja: si el cuadro se moviera, la videollamada se cortaría.
let hostOn = false, media = { cameras: [], mics: [], vcam: '' }, hostTimer = null;

async function loadMedia() {
  const i = await fetch('/api/info').then(r => r.json()).catch(() => null);
  if (!i) return false;
  const changed = JSON.stringify([i.cameras, i.mics, i.vcam]) !== JSON.stringify([media.cameras, media.mics, media.vcam]);
  media = i;
  return changed;
}
const setVcam = (mode, source) => fetch('/api/vcam', { method: 'POST', body: JSON.stringify({ mode, source }) }).catch(() => {});

function hostUrl(cfg) {
  const mic = media.mics.find(m => m.name === cfg.obs.mic) || media.mics[0];
  const words = s => s.trim().replace(/ /g, '_');
  const extra = { push: cfg.host.sid, videodevice: 'CuervoStream_Virtual_Camera', label: cfg.host.name };
  if (mic && mic.device) extra.audiodevice = words(mic.device);
  return vdoLink(cfg, new URLSearchParams(extra) + '&webcam&autostart');
}

async function drawHost(cfg) {
  const box = $('host');
  if (!cfg.enabled) { if (hostOn) setVcam(''); hostOn = false; box.textContent = ''; return; }
  let bar = box.querySelector('.hostbar');
  if (!bar) {
    box.textContent = '';
    bar = el('div', 'hostbar', box);
    el('button', '', bar).type = 'button';
    el('span', 'note', bar);
  }
  const b = bar.firstChild, info = bar.lastChild;
  b.textContent = hostOn ? 'Salir de la videollamada' : 'Entrar a la videollamada (que me vean y escuchen)';
  b.className = hostOn ? 'on' : 'main';
  info.textContent = !hostOn ? '' : media.vcam === 'error'
    ? 'No arrancó la cámara virtual: cerrá CuervoStream, abrí "Configurar Windows.cmd" y volvé a probar.'
    : 'Usá auriculares y silenciá "Audio del escritorio" en OBS para que los invitados no salgan dos veces.';
  b.onclick = async () => {
    hostOn = !hostOn;
    box.querySelector('iframe')?.remove();
    clearInterval(hostTimer);
    await setVcam(hostOn ? cfg.host.video || 'camera' : '', cfg.obs.source);
    if (hostOn) {
      await new Promise(r => setTimeout(r, 1500)); // la cámara virtual tarda en aparecer
      await loadMedia();
      if (!hostOn) return;
      const f = el('iframe', 'hostframe', box);
      f.allow = 'camera;microphone;autoplay'; f.title = 'Tu lugar en la videollamada'; f.src = hostUrl(cfg);
      hostTimer = setInterval(async () => { if (await loadMedia()) drawHost(cfg); }, 3000);
    }
    drawHost(cfg);
  };
}
