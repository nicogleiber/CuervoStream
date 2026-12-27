// Pantalla partida: cuadros de invitados (VDO.Ninja), tu cámara y nombres.
const VDO = 'https://vdo.ninja/';
const SLOTS = ['s1', 's2', 's3'];
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const newCallCfg = () => ({
  enabled: false, room: 'ev' + rnd(10), password: rnd(10),
  host: { sid: 'host' + rnd(8), name: 'Conductor' },
  guests: SLOTS.map((_, i) => ({ sid: 'inv' + (i + 1) + rnd(8), name: 'Invitado ' + (i + 1) })),
  obs: { source: '', mic: '' }, audio: 'h', vertical: true,
  bg: '#141a2b', border: '#e5383b', borderW: 5, gap: 24, shape: null, nameBg: '#e5383b', nameFg: '#ffffff'
});
const withCall = p => { p.call ||= newCallCfg(); const d = newCallCfg(); for (const k in d) if (p.call[k] === undefined) p.call[k] = d[k]; return p; };

const vdoLink = (cfg, params) => VDO + '?' + new URLSearchParams({ room: cfg.room, password: cfg.password }) + '&' + params;
const guestLink = (cfg, g) => vdoLink(cfg, `push=${g.sid}&webcam&label=${encodeURIComponent(g.name)}`);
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

/* ---------- disposiciones con un video al aire (solo horizontal) ---------- */
const videoBox = (layout, guests) => layout === 'mitades' ? { x: 960, y: 0, w: 960, h: 1080 }
  : layout === 'chico' ? { x: 1400, y: 180, w: 405, h: 720 }
  : { x: layout === 'grande' || guests ? 656 : 1312, y: 0, w: 608, h: 1080 };

// Dónde va cada uno. "ids" empieza por vos; sin invitados es solo ['host'].
function videoTiles(layout, ids) {
  const r = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), z: 1 }), alone = ids.length < 2;
  if (layout === 'chico') return alone ? { host: r(0, 0, 1920, 1080) } : layoutTiles('iguales', ids, 'host', 'h', 0);
  const out = {};
  if (layout === 'grande') {
    out.host = r(64, 720, 528, 296);
    ids.slice(1).forEach((id, i) => out[id] = r(1328, 720 - i * 320, 528, 296));
  } else if (layout === 'mitades') {
    const h = 1080 / ids.length;
    ids.forEach((id, i) => out[id] = r(0, i * h, 960, h));
  } else {
    out.host = r(0, 0, alone ? 1312 : 656, 1080);
    const others = ids.slice(1), h = 1080 / (others.length || 1);
    others.forEach((id, i) => out[id] = r(1264, i * h, 656, h));
  }
  return out;
}

// Con fondo y marcos los cuadros se separan entre sí y de los bordes.
const inset = (r, g) => {
  const left = r.x > 0 ? g / 2 : g, top = r.y > 0 ? g / 2 : g;
  return { ...r, x: r.x + left, y: r.y + top, w: r.w - left - (r.x + r.w < 1920 ? g / 2 : g), h: r.h - top - (r.y + r.h < 1080 ? g / 2 : g) };
};

// Contorno de un cuadro, para agujerear el fondo donde va tu cámara.
function outline(r, s) {
  const [a, b, c, d] = (s ? s.r : [0, 0, 0, 0]).map(n => Math.min(+n || 0, r.w / 2, r.h / 2));
  const corner = (rad, x, y) => s && s.kind === 'cut' ? `L${x} ${y}` : `A${rad} ${rad} 0 0 1 ${x} ${y}`;
  const x2 = r.x + r.w, y2 = r.y + r.h;
  return `M${r.x + a} ${r.y}L${x2 - b} ${r.y}${corner(b, x2, r.y + b)}L${x2} ${y2 - c}${corner(c, x2 - c, y2)}L${r.x + d} ${y2}${corner(d, r.x, y2 - d)}L${r.x} ${r.y + a}${corner(a, r.x + a, r.y)}Z`;
}

// opts.live: con video real (salida de OBS). Sin eso son cuadros de muestra (vista previa).
function makeCall(stage, f, opts) {
  const root = el('div', 'call'); root.style.isolation = 'isolate';
  // Un velo corto al cambiar la disposición: tapa el salto de la cámara y suaviza el cambio.
  const veil = el('div', 'veil');
  stage.prepend(root, veil);
  let shownKey = null;
  const bg = el('div', 'bg', root), tiles = {}, extras = el('div', 'call', root);
  extras.style.zIndex = 3;
  let cfgKey = '';
  const tile = id => tiles[id] ||= (() => { const t = el('div', 'tile', root); t.style.opacity = 0; return t; })();
  let latest = null;
  function update(profile, c, video = false, videoFrame = false) {
    // "video" es la disposición elegida cuando hay un video al aire.
    latest = c;
    const conf = profile.call, enabled = !!conf?.enabled && !(f === 'v' && !conf.vertical);
    if (!enabled && opts.live) { Object.keys(tiles).forEach(k => { tiles[k].remove(); delete tiles[k]; }); cfgKey = ''; }
    const cfg = conf || newCallCfg();
    const people = enabled ? participants(cfg, c, !opts.live) : [];
    const now = JSON.stringify([video, videoFrame, people.map(p => p.id), people.length && [c.layout, c.featured, c.frame]]);
    if (opts.live && shownKey !== null && now !== shownKey) {
      veil.style.background = (video ? videoFrame : c.frame) ? cfg.bg : '#000';
      veil.getAnimations().forEach(a => a.cancel());
      veil.animate([{ opacity: 0 }, { opacity: .92, offset: .18 }, { opacity: .92, offset: .42 }, { opacity: 0 }], { duration: 750, easing: 'ease-in-out' });
    }
    shownKey = now;
    if (!enabled && !video) { root.style.display = 'none'; return { host: null }; }
    root.style.display = '';
    const key = cfg.room + cfg.password;
    if (key !== cfgKey) { cfgKey = key; Object.keys(tiles).forEach(k => { tiles[k].remove(); delete tiles[k]; }); }
    const kind = video ? 'video' : !people.length ? 'off' : c.layout;
    let pos = layoutTiles(kind, people.map(p => p.id), c.featured, f, c.frame ? cfg.gap : (c.layout === 'iguales' || c.layout === 'grande' ? 4 : 0));
    let clip = null;
    // El video tiene su propio "Fondo y marcos", aparte del de los invitados.
    const framed = video ? videoFrame : c.frame;
    if (video) {
      pos = videoTiles(video, people.length ? people.map(p => p.id) : ['host']);
      clip = videoBox(video, people.length > 1);
      if (framed && cfg.gap) {
        const g = cfg.gap, full = video === 'chico' && people.length < 2;
        for (const id in pos) if (!full) pos[id] = inset(pos[id], g);
        if (video !== 'chico') clip = inset(clip, g);
      }
    }
    // En los cuadros el redondeo se limita para que no queden óvalos.
    const raw = cfg.shape || generalShape;
    const shape = !video && raw && { kind: raw.kind, r: raw.r.map(n => Math.min(+n || 0, 80)) };
    // Tu cámara es la que ya está en OBS: se ve por un agujero del fondo. Nunca se carga desde VDO.Ninja.
    const hole = pos.host || null; // en vertical la cámara la acomodás vos
    const W = f === 'v' ? 1080 : 1920, H = f === 'v' ? 1920 : 1080, whole = `M0 0H${W}V${H}H0Z`;
    // En "video en cuadro" y solo, tu cámara ocupa todo: no va ningún fondo encima del video.
    const covers = video ? !(video === 'chico' && !people.length) : kind !== 'off' && (c.frame || c.layout !== 'pip');
    bg.style.display = covers ? '' : 'none';
    bg.style.background = framed ? cfg.bg : '#000';
    const holes = (hole ? outline(hole, shape) : '') + (clip ? outline(clip, null) : '');
    bg.style.clipPath = holes ? `path(evenodd, "${whole}${holes}")` : 'none';
    const all = [{ id: 'host' }, ...SLOTS.map((id, i) => ({ id, sid: cfg.guests[i].sid }))];
    for (const p of enabled ? all : []) {
      const isHost = p.id === 'host';
      // Los invitados se cargan siempre (sala de espera). Tu cuadro solo se dibuja en la vista previa.
      if (isHost && (opts.live || !pos.host)) { if (tiles.host) { tiles.host.remove(); delete tiles.host; } continue; }
      const t = tile(p.id), r = pos[p.id];
      if (opts.live) {
        const src = viewLink(cfg, p.sid, (cfg.audio !== f ? '&noaudio' : '&mutespeaker'));
        let fr = t.querySelector('iframe');
        if (!fr || fr.dataset.src !== src) {
          fr?.remove(); fr = el('iframe', '', t); fr.allow = 'autoplay'; fr.dataset.src = src; fr.dataset.slot = p.id; fr.src = src;
          fr.onload = () => { fr.dataset.ready = '1'; setTimeout(() => volume(fr, latest), 1500); };
        }
        volume(fr, c);
      } else if (!t.firstChild) el('div', 'ph', t);
      if (!opts.live) t.firstChild.textContent = isHost ? 'Tu cámara' : cfg.guests[SLOTS.indexOf(p.id)].name;
      if (r) {
        Object.assign(t.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', zIndex: r.z, opacity: 1, clipPath: 'none', borderRadius: '0' });
        if (shape) applyShape(t, shape);
        // Si tu cámara va en un cuadro chico encima de este, se le abre el hueco.
        // Lo mismo con el video, que va por debajo de los gráficos.
        const over = q => q && q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h;
        const cut = [!isHost && over(hole) && pos.host.z > r.z ? hole : null, over(clip) ? clip : null].filter(Boolean)
          .map(q => outline({ x: q.x - r.x, y: q.y - r.y, w: q.w, h: q.h }, q === clip ? null : shape));
        if (cut.length) t.style.clipPath = `path(evenodd, "M0 0H${r.w}V${r.h}H0Z${cut.join('')}")`;
      } else Object.assign(t.style, { opacity: 0, zIndex: 0 });
    }
    extras.textContent = '';
    const border = (r, round) => {
      if (!framed || !(cfg.borderW > 0)) return;
      const s = el('div', 'frame', extras), w = cfg.borderW;
      const outer = { x: 0, y: 0, w: r.w, h: r.h }, inner = { x: w, y: w, w: r.w - 2 * w, h: r.h - 2 * w };
      Object.assign(s.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', background: cfg.border, clipPath: `path(evenodd, "${outline(outer, round)}${outline(inner, round)}")` });
    };
    if (video) { if (pos.host && !(video === 'chico' && !people.length)) border(pos.host, shape); border(clip, null); }
    for (const p of people) {
      const r = pos[p.id]; if (!r) continue;
      if (!(video && p.id === 'host')) border(r, shape);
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

/* ---------- Tu cámara dentro de OBS ---------- */
// Le dice a CuervoStream en qué cuadro va la cámara; sin cuadro, vuelve a como estaba.
let cameraSent = '';
function sendCamera(cfg, rect, video = false) {
  const body = JSON.stringify({ source: cfg.obs.source, video, rect: (cfg.enabled || video) && rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : null });
  if (body === cameraSent) return;
  cameraSent = body;
  fetch('/api/camera', { method: 'POST', body }).catch(() => { cameraSent = ''; });
}
