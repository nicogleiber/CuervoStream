// Pantalla partida: cuadros de invitados (VDO.Ninja), tu cámara y nombres.
const VDO = 'https://vdo.ninja/';
const SLOTS = ['s1', 's2', 's3'];
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const newCallCfg = () => ({
  enabled: false, room: 'ev' + rnd(10), password: rnd(10),
  host: { sid: 'host' + rnd(8), name: 'Conductor', from: 'obs' },
  guests: SLOTS.map((_, i) => ({ sid: 'inv' + (i + 1) + rnd(8), name: 'Invitado ' + (i + 1) })),
  obs: { password: '', source: '' }, audio: 'h', vertical: true,
  bg: '#141a2b', border: '#e5383b', borderW: 5, gap: 24, shape: null, nameBg: '#e5383b', nameFg: '#ffffff'
});
const withCall = p => { p.call ||= newCallCfg(); const d = newCallCfg(); for (const k in d) if (p.call[k] === undefined) p.call[k] = d[k]; return p; };

const vdoLink = (cfg, params) => VDO + '?' + new URLSearchParams({ room: cfg.room, password: cfg.password }) + '&' + params;
const guestLink = (cfg, g) => vdoLink(cfg, `push=${g.sid}&webcam&label=${encodeURIComponent(g.name)}`);
const hostLink = cfg => vdoLink(cfg, `push=${cfg.host.sid}&webcam&noaudio&label=${encodeURIComponent(cfg.host.name)}`);
const viewLink = (cfg, sid, extra = '') => vdoLink(cfg, `view=${sid}&solo&cleanoutput&transparent&cover&nocontrols${extra}`);

// Quiénes se ven: vos y los invitados puestos al aire que estén conectados.
function participants(cfg, c, assumePresent) {
  const list = SLOTS.map((id, i) => ({ id, name: cfg.guests[i].name, sid: cfg.guests[i].sid })).filter(g => c.on[g.id] && (assumePresent || c.present[g.id]));
  return list.length ? [{ id: 'host', name: cfg.host.name, sid: cfg.host.sid }, ...list] : [];
}

// Posición de cada cuadro. El primero de la lista devuelta para "grande" y "pip" es el destacado.
function layoutTiles(kind, ids, featured, f, gap) {
  const W = f === 'v' ? 1080 : 1920, H = f === 'v' ? 1920 : 1080, n = ids.length, out = {};
  if (!n || kind === 'off') return out;
  const order = [...ids].sort((a, b) => (b === featured) - (a === featured));
  const rect = (x, y, w, h, z = 1) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), z });
  const area = { x: gap, y: gap, w: W - 2 * gap, h: H - 2 * gap };
  if (n === 1) { out[ids[0]] = rect(area.x, area.y, area.w, area.h); return out; }
  if (kind === 'pip') {
    const w = f === 'v' ? 300 : 420, h = f === 'v' ? 380 : 236, m = gap + 36;
    out[order[0]] = rect(area.x, area.y, area.w, area.h);
    order.slice(1).forEach((id, i) => out[id] = rect(W - m - w, (f === 'v' ? 300 : 250) + i * (h + 20), w, h, 2));
  } else if (kind === 'grande') {
    const rest = order.slice(1);
    if (f === 'v') {
      const big = area.h * .64, w = (area.w - gap * (rest.length - 1)) / rest.length;
      out[order[0]] = rect(area.x, area.y, area.w, big);
      rest.forEach((id, i) => out[id] = rect(area.x + i * (w + gap), area.y + big + gap, w, area.h - big - gap));
    } else {
      const big = area.w * .7, h = Math.min((area.h - gap * (rest.length - 1)) / rest.length, area.h / 2);
      const top = area.y + (area.h - rest.length * h - (rest.length - 1) * gap) / 2;
      out[order[0]] = rect(area.x, area.y, big, area.h);
      rest.forEach((id, i) => out[id] = rect(area.x + big + gap, top + i * (h + gap), area.w - big - gap, h));
    }
  } else { // partes iguales
    const cols = f === 'v' ? 1 : 2, rows = Math.ceil(n / cols);
    const w = (area.w - gap * (cols - 1)) / cols, h = f === 'v' || n > 2 ? (area.h - gap * (rows - 1)) / rows : area.h;
    ids.forEach((id, i) => {
      const alone = cols === 2 && i === n - 1 && n % 2 === 1; // el que sobra va centrado
      out[id] = rect(alone ? area.x + (area.w - w) / 2 : area.x + (i % cols) * (w + gap), area.y + Math.floor(i / cols) * (h + gap), w, h);
    });
  }
  return out;
}

// Contorno de un cuadro, para agujerear el fondo donde va tu cámara.
function outline(r, s) {
  const [a, b, c, d] = (s ? s.r : [0, 0, 0, 0]).map(n => Math.min(+n || 0, r.w / 2, r.h / 2));
  const corner = (rad, x, y) => s && s.kind === 'cut' ? `L${x} ${y}` : `A${rad} ${rad} 0 0 1 ${x} ${y}`;
  const x2 = r.x + r.w, y2 = r.y + r.h;
  return `M${r.x + a} ${r.y}L${x2 - b} ${r.y}${corner(b, x2, r.y + b)}L${x2} ${y2 - c}${corner(c, x2 - c, y2)}L${r.x + d} ${y2}${corner(d, r.x, y2 - d)}L${r.x} ${r.y + a}${corner(a, r.x + a, r.y)}Z`;
}

// opts.live: con video real (salida de OBS). Sin eso son cuadros de muestra (vista previa).
function makeCall(stage, f, opts) {
  const root = el('div', 'call'); stage.prepend(root);
  const bg = el('div', 'bg', root), tiles = {}, extras = el('div', 'call', root);
  extras.style.zIndex = 3;
  let cfgKey = '';
  const tile = id => tiles[id] ||= (() => { const t = el('div', 'tile', root); t.style.opacity = 0; return t; })();
  let latest = null;
  function update(profile, c) {
    latest = c;
    const cfg = profile.call;
    if (!cfg || !cfg.enabled || (f === 'v' && !cfg.vertical)) { root.style.display = 'none'; if (opts.live) Object.keys(tiles).forEach(k => { tiles[k].remove(); delete tiles[k]; }); return { host: null }; }
    root.style.display = '';
    const key = cfg.room + cfg.password;
    if (key !== cfgKey) { cfgKey = key; Object.keys(tiles).forEach(k => { tiles[k].remove(); delete tiles[k]; }); }
    const people = participants(cfg, c, !opts.live);
    const kind = people.length ? c.layout : 'off';
    const pos = layoutTiles(kind, people.map(p => p.id), c.featured, f, c.frame ? cfg.gap : (c.layout === 'iguales' || c.layout === 'grande' ? 4 : 0));
    // En los cuadros el redondeo se limita para que no queden óvalos.
    const raw = cfg.shape || generalShape;
    const shape = raw && { kind: raw.kind, r: raw.r.map(n => Math.min(+n || 0, 80)) };
    // Tu cámara: con "obs" se ve la de abajo por un agujero (solo horizontal).
    const hostFromObs = f === 'h' && cfg.host.from === 'obs' && opts.obsReady();
    const hole = hostFromObs ? pos.host : null;
    const W = f === 'v' ? 1080 : 1920, H = f === 'v' ? 1920 : 1080, whole = `M0 0H${W}V${H}H0Z`;
    const covers = kind !== 'off' && (c.frame || c.layout !== 'pip');
    bg.style.display = covers ? '' : 'none';
    bg.style.background = c.frame ? cfg.bg : '#000';
    bg.style.clipPath = hole ? `path(evenodd, "${whole}${outline(hole, shape)}")` : 'none';
    const all = [{ id: 'host', sid: cfg.host.sid }, ...SLOTS.map((id, i) => ({ id, sid: cfg.guests[i].sid }))];
    for (const p of all) {
      const isHost = p.id === 'host';
      // Los invitados se cargan siempre (sala de espera); tu video solo si no sale de la cámara de OBS.
      if (isHost && (hostFromObs || !pos.host)) { if (tiles.host) { tiles.host.remove(); delete tiles.host; } continue; }
      const t = tile(p.id), r = pos[p.id];
      if (opts.live) {
        const src = viewLink(cfg, p.sid, (isHost || cfg.audio !== f ? '&noaudio' : '&mutespeaker'));
        let fr = t.querySelector('iframe');
        if (!fr || fr.dataset.src !== src) {
          fr?.remove(); fr = el('iframe', '', t); fr.allow = 'autoplay'; fr.dataset.src = src; fr.dataset.slot = p.id; fr.src = src;
          fr.onload = () => { fr.dataset.ready = '1'; setTimeout(() => volume(fr, latest), 1500); };
        }
        volume(fr, c);
      } else if (!t.firstChild) el('div', 'ph', t);
      if (!opts.live) t.firstChild.textContent = isHost ? 'Vos' : cfg.guests[SLOTS.indexOf(p.id)].name;
      if (r) {
        Object.assign(t.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', zIndex: r.z, opacity: 1, clipPath: 'none', borderRadius: '0' });
        if (shape) applyShape(t, shape);
        // Si tu cámara va en un cuadro chico encima de este, se le abre el hueco.
        if (hole && !isHost && hole.x < r.x + r.w && r.x < hole.x + hole.w && hole.y < r.y + r.h && r.y < hole.y + hole.h && pos.host.z > r.z)
          t.style.clipPath = `path(evenodd, "M0 0H${r.w}V${r.h}H0Z${outline({ x: hole.x - r.x, y: hole.y - r.y, w: hole.w, h: hole.h }, shape)}")`;
      } else Object.assign(t.style, { opacity: 0, zIndex: 0 });
    }
    extras.textContent = '';
    for (const p of people) {
      const r = pos[p.id]; if (!r) continue;
      if (c.frame && cfg.borderW > 0) {
        const s = el('div', 'frame', extras), w = cfg.borderW, id = 'm' + p.id;
        const outer = { x: 0, y: 0, w: r.w, h: r.h }, inner = { x: w, y: w, w: r.w - 2 * w, h: r.h - 2 * w };
        Object.assign(s.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', background: cfg.border, clipPath: `path(evenodd, "${outline(outer, shape)}${outline(inner, shape)}")` });
      }
      if (c.names) {
        const n = el('div', 'gname', extras); n.textContent = p.name;
        const a = area(f);
        Object.assign(n.style, { left: Math.max(r.x + 18, a.x) + 'px', top: Math.min(r.y + r.h - 16, (f === 'v' ? 1920 : 1080) - a.bottom) + 'px', background: cfg.nameBg, color: cfg.nameFg });
        if (cfg.nameFont) n.style.fontFamily = `"${cfg.nameFont}", Arial, sans-serif`;
        applyShape(n, cfg.shape);
      }
    }
    return { host: hole };
  }
  function volume(fr, c) {
    const id = fr.dataset.slot;
    if (id === 'host' || !fr.dataset.ready) return; // todavía no cargó VDO.Ninja
    const heard = !!c.on[id] && !c.mute[id];
    // "mute" es el altavoz del invitado en esta salida: los que esperan no se escuchan.
    fr.contentWindow?.postMessage({ mute: !heard }, 'https://vdo.ninja');
    if (heard) fr.contentWindow?.postMessage({ volume: (c.vol[id] ?? 100) / 100 }, 'https://vdo.ninja');
  }
  return { update, root };
}

/* ---------- Tu cámara dentro de OBS (obs-websocket, incluido en OBS) ---------- */
function makeObs(onReady) {
  let ws = null, ready = false, failed = false, pwd = null, source = '', want = null, n = 0, retry = 0, queue = Promise.resolve();
  const waiting = {};
  const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const sha = async s => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const req = (type, data) => new Promise((ok, fail) => {
    const id = String(++n); waiting[id] = { ok, fail };
    ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: id, requestData: data } }));
    setTimeout(() => { if (waiting[id]) { delete waiting[id]; fail(new Error('OBS no respondió')); } }, 4000);
  });
  function connect() {
    clearTimeout(retry);
    ws = new WebSocket('ws://127.0.0.1:4455');
    const sock = ws;
    ws.onmessage = async e => {
      const { op, d } = JSON.parse(e.data);
      if (op === 0) {
        const auth = d.authentication ? await sha(await sha(pwd + d.authentication.salt) + d.authentication.challenge) : undefined;
        sock.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication: auth, eventSubscriptions: 4 } /* avisos de cambio de escena */ }));
      } else if (op === 2) { ready = true; onReady(); apply(); }
      else if (op === 5 && d.eventType === 'CurrentProgramSceneChanged') apply();
      else if (op === 7) { const w = waiting[d.requestId]; delete waiting[d.requestId]; if (w) d.requestStatus.result ? w.ok(d.responseData) : w.fail(new Error(d.requestStatus.comment)); }
    };
    ws.onclose = () => { if (sock !== ws) return; const was = ready; ready = false; if (was) onReady(); if (source) retry = setTimeout(connect, 5000); };
  }
  const saved = () => { try { return JSON.parse(localStorage.getItem('envivo-cam')); } catch { return null; } };
  const store = v => { try { v ? localStorage.setItem('envivo-cam', JSON.stringify(v)) : localStorage.removeItem('envivo-cam'); } catch { /* sin almacenamiento */ } };
  const KEYS = ['positionX', 'positionY', 'scaleX', 'scaleY', 'alignment', 'boundsType', 'boundsAlignment', 'boundsWidth', 'boundsHeight', 'cropLeft', 'cropTop', 'cropRight', 'cropBottom'];
  // Acomoda la cámara en el hueco; sin hueco, la deja como estaba.
  function apply() {
    queue = queue.then(async () => {
      if (!ready) return;
      const dest = want;
      let prev = saved();
      if (!dest) {
        if (prev) { await req('SetSceneItemTransform', { sceneName: prev.scene, sceneItemId: prev.item, sceneItemTransform: prev.t }); store(null); }
        return;
      }
      const { currentProgramSceneName: scene } = await req('GetCurrentProgramScene');
      const { sceneItemId: item } = await req('GetSceneItemId', { sceneName: scene, sourceName: source });
      const { sceneItemTransform: t } = await req('GetSceneItemTransform', { sceneName: scene, sceneItemId: item });
      if (prev && (prev.scene !== scene || prev.item !== item)) { await req('SetSceneItemTransform', { sceneName: prev.scene, sceneItemId: prev.item, sceneItemTransform: prev.t }).catch(() => {}); prev = null; }
      if (!prev) {
        const orig = Object.fromEntries(KEYS.map(k => [k, t[k]]));
        if (orig.boundsType === 'OBS_BOUNDS_NONE') { delete orig.boundsWidth; delete orig.boundsHeight; }
        store({ scene, item, t: orig });
      }
      const { baseWidth, baseHeight } = await req('GetVideoSettings');
      const kx = baseWidth / 1920, ky = baseHeight / 1080, w = dest.w * kx, h = dest.h * ky;
      const sw = t.sourceWidth, sh = t.sourceHeight, ratio = w / h;
      const cutX = sw / sh > ratio ? Math.round((sw - sh * ratio) / 2) : 0, cutY = sw / sh < ratio ? Math.round((sh - sw / ratio) / 2) : 0;
      await req('SetSceneItemTransform', { sceneName: scene, sceneItemId: item, sceneItemTransform: { positionX: dest.x * kx, positionY: dest.y * ky, alignment: 5, boundsType: 'OBS_BOUNDS_STRETCH', boundsAlignment: 0, boundsWidth: w, boundsHeight: h, cropLeft: cutX, cropRight: cutX, cropTop: cutY, cropBottom: cutY } });
    }).catch(e => {
      console.warn('OBS: ' + e.message);
      // Si no se puede acomodar la cámara (nombre mal escrito, por ejemplo), se usa el video de VDO.Ninja.
      if (want && !failed) { failed = true; onReady(); }
    });
  }
  return {
    ready: () => ready && !failed,
    set(cfg, rect) {
      const nextSource = cfg.enabled && cfg.host.from === 'obs' ? cfg.obs.source.trim() : '';
      const changed = nextSource !== source || cfg.obs.password !== pwd;
      if (changed) failed = false;
      source = nextSource || source; pwd = cfg.obs.password; want = nextSource ? rect : null;
      if (changed && nextSource) { ready = false; const old = ws; ws = null; old?.close(); connect(); }
      else apply();
    }
  };
}
