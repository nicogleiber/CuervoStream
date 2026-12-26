// El conductor entra a la videollamada: OBS envía su cámara y su micrófono directo a la sala.
// Acá solo se pide entrar o salir; lo hace el módulo de CuervoStream.
let media = { cameras: [], mics: [], oncall: false, callstate: '' };

async function loadMedia() {
  const i = await fetch('/api/info').then(r => r.json()).catch(() => null);
  if (!i) return false;
  const key = m => JSON.stringify([m.cameras, m.mics, m.oncall, m.callstate]);
  const changed = key(i) !== key(media);
  media = i;
  return changed;
}

async function setCall(cfg, on) {
  await fetch('/api/call', { method: 'POST', body: JSON.stringify({ on, room: cfg.room, password: cfg.password, stream: 'Conductor' + cfg.host.sid.slice(-6), source: cfg.obs.source, mic: cfg.obs.mic }) }).catch(() => {});
}

const callMessage = () => !media.oncall ? 'Los invitados todavía no te ven ni te escuchan.'
  : media.callstate === 'ok' ? 'Estás en la videollamada.'
  : media.callstate || 'Conectando…';
