// Karte / Dungeon: Bild mit Raster, Spielfiguren, Nebel des Krieges mit Sichtlinien, Wände, Marker, Ping.
// Daten pro Karte: maps/{id} = { name, img, w, h, grid, ox, oy, cellM, showGrid, walls{x_y}, fog{x_y}, tokens{}, marks{}, ping{} }

const k = (x, y) => `${x}_${y}`;
let ctx = null;          // { C, cp, write, writeMany, chars, toast, modal, closeModal, h, uid, rerender }
let wrap = null, canvas = null, g2 = null;
const imgCache = {};
const st = { sel: null, tool: 'move', brush: 0, zoom: null, mid: null, painting: null, pingAnim: 0, lastPing: 0 };

export function initMap(c) { ctx = c; }
export const mapState = st;

const maps = () => ctx.C().maps || {};
export function currentMapId(gm) {
  const all = Object.keys(maps());
  if (gm && st.mid && maps()[st.mid]) return st.mid;
  const act = ctx.C().activeMap;
  if (act && maps()[act]) return act;
  return gm ? all[0] || null : null;
}
const M = () => maps()[st.mid] || null;
const num = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);

function geom(m) {
  const g = Math.max(8, num(m.grid, 50)); const ox = num(m.ox) % g; const oy = num(m.oy) % g;
  const w = num(m.w, 1200), hgt = num(m.h, 900);
  return { g, ox, oy, w, h: hgt, cols: Math.ceil((w - ox) / g) + (ox > 0 ? 1 : 0), rows: Math.ceil((hgt - oy) / g) + (oy > 0 ? 1 : 0), x0: ox > 0 ? -1 : 0, y0: oy > 0 ? -1 : 0 };
}
const cellRect = (G, x, y) => [G.ox + x * G.g, G.oy + y * G.g, G.g, G.g];

// Sichtlinie (Bresenham): Wände blockieren alles dahinter – die Wand selbst ist sichtbar
function los(walls, x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy, x = x0, y = y0;
  while (!(x === x1 && y === y1)) {
    if (!(x === x0 && y === y0) && walls[k(x, y)]) return false;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return true;
}
function visionOf(m, t) {
  const r = Math.max(0, num(t.vision, defVision(m))); const walls = m.walls || {}; const out = [];
  for (let y = t.y - r; y <= t.y + r; y++) for (let x = t.x - r; x <= t.x + r; x++) {
    if ((x - t.x) ** 2 + (y - t.y) ** 2 > r * r + r) continue;
    if (los(walls, t.x, t.y, x, y)) out.push(k(x, y));
  }
  return out;
}
const defVision = (m) => Math.round(12 / Math.max(0.5, num(m.cellM, 2)));
const defMove = (m) => Math.round(10 / Math.max(0.5, num(m.cellM, 2)));
const heroes = (m) => Object.entries(m.tokens || {}).map(([id, t]) => ({ id, ...t })).filter((t) => t.hero);

function visibleNow(m) {
  const s = new Set();
  heroes(m).forEach((t) => visionOf(m, t).forEach((c) => s.add(c)));
  return s;
}
// Bewegungsreichweite: Felder, die ohne Wand in N Schritten (inkl. Diagonale) erreichbar sind
function reach(m, t) {
  const n = num(t.move, defMove(m)); const walls = m.walls || {}; const seen = new Map([[k(t.x, t.y), 0]]); const q = [[t.x, t.y]];
  while (q.length) {
    const [x, y] = q.shift(); const d = seen.get(k(x, y)); if (d >= n) continue;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + ax, ny = y + ay, kk = k(nx, ny);
      if (seen.has(kk) || walls[kk]) continue;
      if (ax && ay && (walls[k(x + ax, y)] || walls[k(x, y + ay)])) continue; // nicht durch Ecken
      seen.set(kk, d + 1); q.push([nx, ny]);
    }
  }
  return seen;
}

// ---------- Oberfläche (Werkzeugleiste wird normal gerendert, Leinwand bleibt bestehen) ----------
export function mapHtml(gm) {
  const { h } = ctx; const all = Object.entries(maps()).map(([id, v]) => ({ id, ...v })).sort((a, b) => num(a.o) - num(b.o));
  st.mid = currentMapId(gm); const m = M();
  if (!gm && !m) return '<section class="card"><h2>Karte</h2><p class="muted">Die Spielleitung hat noch keine Karte freigegeben.</p></section>';
  const act = ctx.C().activeMap;
  const tools = gm
    ? [['move', '✋ Bewegen'], ['reveal', '☀️ Aufdecken'], ['hide', '🌑 Verdecken'], ['wall', '🧱 Wand'], ['unwall', '⌫ Wand weg'], ['mark', '📌 Marker'], ['ping', '📍 Ping']]
    : [['move', '✋ Bewegen'], ['ping', '📍 Ping']];
  if (!tools.some(([t]) => t === st.tool)) st.tool = 'move';
  const sel = m && st.sel && m.tokens?.[st.sel];
  return `${gm ? `<section class="card"><div class="row between wrap"><h2>Karten</h2>
      <label class="btn sm">🖼 Neue Karte (Bild)<input type="file" accept="image/*" id="mapUpload" hidden></label></div>
      ${all.length ? `<div class="chips">${all.map((x) => `<button class="chip ${x.id === st.mid ? 'on' : ''}" data-a="mapPick" data-id="${x.id}">${h(x.name || 'Karte')}${x.id === act ? ' 👁' : ''}</button>`).join('')}</div>` : '<p class="muted small">Lade ein Dungeon- oder Gebietsbild hoch (Foto, Screenshot, PDF-Seite als Bild).</p>'}
      ${m ? `<div class="row wrap">${m && st.mid === act ? '<span class="ok small">👁 Spieler sehen diese Karte</span>' : `<button class="btn sm primary" data-a="mapActivate">👁 Für Spieler anzeigen</button>`}
        <button class="btn sm" data-a="mapHeroes">+ Helden platzieren</button><button class="btn sm" data-a="mapToken">+ Figur / Gegner</button>
        <button class="btn sm" data-a="mapFogReset">Nebel zurücksetzen</button></div>` : ''}
    </section>` : ''}
  ${m ? `${gm ? `<details data-d="mapset"><summary>⚙ Raster & Einstellungen</summary><div class="dbody">
      <div class="g3"><label>Name<input data-p="maps/${st.mid}/name" value="${h(m.name || '')}"></label>
      <label>Feldgröße (Pixel)<input data-p="maps/${st.mid}/grid" data-t="n" type="number" value="${num(m.grid, 50)}"></label>
      <label>Meter pro Feld<input data-p="maps/${st.mid}/cellM" data-t="n" type="number" step="0.5" value="${num(m.cellM, 2)}"></label>
      <label>Raster verschieben X<input data-p="maps/${st.mid}/ox" data-t="n" type="number" value="${num(m.ox)}"></label>
      <label>Raster verschieben Y<input data-p="maps/${st.mid}/oy" data-t="n" type="number" value="${num(m.oy)}"></label>
      <label>&nbsp;<span class="chk"><input type="checkbox" data-p="maps/${st.mid}/hideGrid" data-t="b" ${m.hideGrid ? 'checked' : ''}> Raster ausblenden</span></label></div>
      <p class="muted small">Feldgröße so einstellen, dass das Raster auf die Kästchen der Karte passt. Standard: Sicht ${defVision(m)} Felder, Bewegung ${defMove(m)} Felder (10 m) – pro Figur änderbar.</p>
      <button class="btn sm danger" data-a="mapDelete">Karte löschen</button></div></details>` : ''}
    <div class="maptools">${tools.map(([t, l]) => `<button class="chip ${st.tool === t ? 'on' : ''}" data-a="mapTool" data-k="${t}">${l}</button>`).join('')}
      ${gm && ['reveal', 'hide', 'wall', 'unwall'].includes(st.tool) ? `<button class="chip" data-a="mapBrush">Pinsel ${st.brush * 2 + 1}×${st.brush * 2 + 1}</button>` : ''}
      <span class="grow"></span><button class="chip" data-a="mapZoom" data-d="-1">−</button><button class="chip" data-a="mapZoom" data-d="0">⤢</button><button class="chip" data-a="mapZoom" data-d="1">+</button></div>
    ${sel ? `<div class="mapsel"><b>${h(sel.name)}</b> ausgewählt – tippe ein Feld zum Ziehen.
      ${gm || sel.hero ? `<label>Sicht<input class="num" data-p="maps/${st.mid}/tokens/${st.sel}/vision" data-t="n" type="number" value="${num(sel.vision, defVision(m))}"></label>
      <label>Bewegung<input class="num" data-p="maps/${st.mid}/tokens/${st.sel}/move" data-t="n" type="number" value="${num(sel.move, defMove(m))}"></label>` : ''}
      ${gm && !sel.hero ? `<label class="chk"><input type="checkbox" data-p="maps/${st.mid}/tokens/${st.sel}/hidden" data-t="b" ${sel.hidden ? 'checked' : ''}> versteckt</label>` : ''}
      ${gm ? `<button class="ic" data-a="mapTokDel">🗑</button>` : ''}<button class="ic" data-a="mapDesel">✕</button></div>` : ''}
    <div id="mapHost"></div>
    ${gm ? marksList(m) : ''}` : ''}`;
}

function marksList(m) {
  const { h } = ctx; const ms = Object.entries(m.marks || {});
  if (!ms.length) return '';
  return `<section class="card"><h3>Marker</h3>${ms.map(([id, x]) => `<div class="perk"><div><b>${h(x.icon || '📌')} ${h(x.title || 'Marker')}</b> ${x.hidden ? '<span class="muted small">(nur SL)</span>' : '<span class="ok small">(sichtbar)</span>'}<p class="small">${h(x.text || '')}</p></div>
    <div class="row"><button class="ic" data-a="mapMarkToggle" data-id="${id}" title="Für Spieler sichtbar machen">${x.hidden ? '👁' : '🙈'}</button><button class="ic" data-a="mapMarkDel" data-id="${id}">✕</button></div></div>`).join('')}</section>`;
}

export function mountMap(gm) {
  const host = document.getElementById('mapHost'); if (!host) return;
  if (!wrap) {
    wrap = document.createElement('div'); wrap.className = 'mapwrap';
    canvas = document.createElement('canvas'); wrap.appendChild(canvas); g2 = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', (e) => onDown(e)); canvas.addEventListener('pointermove', (e) => onMove(e));
    window.addEventListener('pointerup', () => onUp());
  }
  wrap.dataset.gm = gm ? '1' : ''; host.replaceWith(wrap); wrap.id = 'mapHost';
  draw();
}

function zoomFit(m) { const W = Math.min(wrap?.clientWidth || window.innerWidth - 20, 1600); return W / num(m.w, 1200); }
function img(m) {
  if (!m.img) return null;
  const c = imgCache[st.mid];
  if (c && c.src === m.img) return c.ok ? c.im : null;
  const im = new Image(); const entry = { src: m.img, im, ok: false }; imgCache[st.mid] = entry;
  im.onload = () => { entry.ok = true; draw(); }; im.src = m.img; return null;
}

export function draw() {
  const m = M(); if (!m || !canvas) return;
  const gm = wrap.dataset.gm === '1'; const G = geom(m);
  if (canvas.width !== G.w) canvas.width = G.w; if (canvas.height !== G.h) canvas.height = G.h;
  if (st.zoom == null) st.zoom = zoomFit(m);
  canvas.style.width = `${G.w * st.zoom}px`; canvas.style.height = `${G.h * st.zoom}px`;
  canvas.style.touchAction = st.tool === 'move' || st.tool === 'mark' || st.tool === 'ping' ? 'pan-x pan-y' : 'none';
  const c = g2; c.clearRect(0, 0, G.w, G.h);
  const im = img(m); if (im) c.drawImage(im, 0, 0, G.w, G.h); else { c.fillStyle = '#2a241c'; c.fillRect(0, 0, G.w, G.h); }
  const walls = m.walls || {}; const fog = m.fog || {}; const vis = visibleNow(m);
  // Wände (bei Bildkarten nur für SL sichtbar, ohne Bild für alle als Mauerwerk)
  for (const key of Object.keys(walls)) {
    const [x, y] = key.split('_').map(Number); const [rx, ry, rw, rh] = cellRect(G, x, y);
    if (gm) { c.fillStyle = im ? 'rgba(200,60,40,.38)' : '#6b5d4c'; c.fillRect(rx, ry, rw, rh); }
    else if (!im && (fog[key] || vis.has(key))) { c.fillStyle = '#6b5d4c'; c.fillRect(rx, ry, rw, rh); }
  }
  if (!m.hideGrid) {
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1; c.beginPath();
    for (let x = G.ox; x <= G.w; x += G.g) { c.moveTo(x + .5, 0); c.lineTo(x + .5, G.h); }
    for (let y = G.oy; y <= G.h; y += G.g) { c.moveTo(0, y + .5); c.lineTo(G.w, y + .5); }
    c.stroke();
  }
  // Bewegungsreichweite
  const sel = st.sel && m.tokens?.[st.sel] ? { id: st.sel, ...m.tokens[st.sel] } : null;
  if (sel) {
    c.fillStyle = 'rgba(90,170,255,.28)'; c.strokeStyle = 'rgba(120,190,255,.9)'; c.lineWidth = 2;
    reach(m, sel).forEach((d, key) => { const [x, y] = key.split('_').map(Number); const [rx, ry, rw, rh] = cellRect(G, x, y); c.fillRect(rx + 2, ry + 2, rw - 4, rh - 4); c.strokeRect(rx + 3, ry + 3, rw - 6, rh - 6); });
  }
  // Marker
  Object.entries(m.marks || {}).forEach(([, mk]) => {
    const key = k(mk.x, mk.y); if (!gm && (mk.hidden || !(fog[key] || vis.has(key)))) return;
    const [rx, ry, rw] = cellRect(G, mk.x, mk.y);
    c.font = `${rw * .7}px serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.globalAlpha = mk.hidden ? .6 : 1;
    c.fillText(mk.icon || '📌', rx + rw / 2, ry + rw / 2); c.globalAlpha = 1;
  });
  // Nebel
  for (let y = G.y0; y < G.rows; y++) for (let x = G.x0; x < G.cols; x++) {
    const key = k(x, y); if (vis.has(key)) continue;
    const a = fog[key] ? (gm ? .25 : .55) : (gm ? .5 : 1);
    const [rx, ry, rw, rh] = cellRect(G, x, y); c.fillStyle = `rgba(8,6,4,${a})`; c.fillRect(rx, ry, rw, rh);
  }
  // Figuren
  Object.entries(m.tokens || {}).forEach(([id, t]) => {
    const key = k(t.x, t.y);
    if (!gm && !t.hero && (t.hidden || !vis.has(key))) return;
    const [rx, ry, rw] = cellRect(G, t.x, t.y); const cx = rx + rw / 2, cy = ry + rw / 2, r = rw * .42;
    c.globalAlpha = t.hidden ? .5 : 1;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = t.color || (t.hero ? '#3d6fa8' : '#a8402f'); c.fill();
    c.lineWidth = Math.max(2, rw * .06); c.strokeStyle = id === st.sel ? '#f0c870' : '#120f0c'; c.stroke();
    c.fillStyle = '#fff'; c.font = `bold ${rw * .38}px Inter, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(initials(t.name), cx, cy + 1);
    c.font = `600 ${Math.max(10, rw * .24)}px Inter, sans-serif`; c.lineWidth = 3; c.strokeStyle = '#000'; c.strokeText(t.name || '', cx, ry + rw + rw * .16); c.fillText(t.name || '', cx, ry + rw + rw * .16);
    c.globalAlpha = 1;
  });
  // Ping
  const p = m.ping; if (p && Date.now() - p.t < 4000) {
    const age = (Date.now() - p.t) / 1000; const [rx, ry, rw] = cellRect(G, p.x, p.y);
    for (let i = 0; i < 3; i++) { const rr = ((age * 1.2 + i / 3) % 1) * rw * 2; c.beginPath(); c.arc(rx + rw / 2, ry + rw / 2, rr, 0, Math.PI * 2); c.strokeStyle = `rgba(240,200,112,${1 - rr / (rw * 2)})`; c.lineWidth = 4; c.stroke(); }
    if (!st.pingAnim) st.pingAnim = requestAnimationFrame(() => { st.pingAnim = 0; draw(); });
  }
}
const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// ---------- Eingabe ----------
function cellAt(e) {
  const m = M(); const G = geom(m); const r = canvas.getBoundingClientRect();
  const px = (e.clientX - r.left) / st.zoom, py = (e.clientY - r.top) / st.zoom;
  return [Math.floor((px - G.ox) / G.g), Math.floor((py - G.oy) / G.g)];
}
function onDown(e) {
  const m = M(); if (!m) return; const gm = wrap.dataset.gm === '1'; const [x, y] = cellAt(e); const P = `maps/${st.mid}`;
  if (['reveal', 'hide', 'wall', 'unwall'].includes(st.tool)) { st.painting = {}; paint(x, y); e.preventDefault(); return; }
  if (st.tool === 'ping') { ctx.write(ctx.cp(`${P}/ping`), { x, y, t: Date.now() }); return; }
  if (st.tool === 'mark') { return markDialog(x, y); }
  // Bewegen
  const vis = gm ? null : visibleNow(m);
  const hit = Object.entries(m.tokens || {}).find(([, t]) => t.x === x && t.y === y && (gm || t.hero || (!t.hidden && vis.has(k(x, y)))));
  if (hit && hit[0] !== st.sel) { st.sel = hit[0]; ctx.rerender(); return; }
  const mk = Object.entries(m.marks || {}).find(([, q]) => q.x === x && q.y === y && (gm || (!q.hidden && (m.fog?.[k(x, y)] || visibleNow(m).has(k(x, y))))));
  if (!st.sel && mk) return showMark(mk[1]);
  if (st.sel) {
    const t = m.tokens?.[st.sel]; if (!t) { st.sel = null; return ctx.rerender(); }
    if (!gm && !t.hero) return ctx.toast('Gegner bewegt die Spielleitung');
    if (hit && hit[0] === st.sel) { st.sel = null; return ctx.rerender(); }
    if (m.walls?.[k(x, y)]) return ctx.toast('Da ist eine Wand');
    const up = { [ctx.cp(`${P}/tokens/${st.sel}/x`)]: x, [ctx.cp(`${P}/tokens/${st.sel}/y`)]: y };
    if (t.hero) visionOf(m, { ...t, x, y }).forEach((c) => { if (!m.fog?.[c]) up[ctx.cp(`${P}/fog/${c}`)] = true; });
    const far = !reach(m, t).has(k(x, y));
    ctx.writeMany(up); if (far) ctx.toast('Weiter als die Bewegungsreichweite');
  }
}
function onMove(e) { if (st.painting) { const [x, y] = cellAt(e); paint(x, y); } }
function onUp() {
  if (!st.painting) return; const ch = st.painting; st.painting = null;
  const P = `maps/${st.mid}`; const up = {};
  for (const [key, v] of Object.entries(ch)) up[ctx.cp(`${P}/${v[0]}/${key}`)] = v[1];
  if (Object.keys(up).length) ctx.writeMany(up);
}
function paint(x, y) {
  const m = M(); const b = st.brush; const G = geom(m);
  const [field, val] = { reveal: ['fog', true], hide: ['fog', null], wall: ['walls', true], unwall: ['walls', null] }[st.tool];
  for (let yy = y - b; yy <= y + b; yy++) for (let xx = x - b; xx <= x + b; xx++) {
    if (xx < G.x0 || yy < G.y0 || xx >= G.cols || yy >= G.rows) continue;
    st.painting[k(xx, yy)] = [field, val];
    // sofortige Vorschau
    m[field] = m[field] || {}; if (val) m[field][k(xx, yy)] = true; else delete m[field][k(xx, yy)];
  }
  draw();
}

function markDialog(x, y) {
  const { h } = ctx;
  const mm = ctx.modal(`<h3>Marker setzen</h3>
    <div class="chips" id="mkIcons">${['📌', '❓', '🧩', '⚠️', '💰', '🚪', '🗝️', '💀', '📜', '✨'].map((i, n) => `<button type="button" class="chip ${n ? '' : 'on'}" data-i="${i}">${i}</button>`).join('')}</div>
    <label>Titel<input id="mkTitle" placeholder="z. B. Rätsel am Tor"></label>
    <label>Text (für SL bzw. wenn freigegeben)<textarea id="mkText" rows="4" placeholder="Inschrift, Lösung, Falle (MS 12) …"></textarea></label>
    <label class="chk"><input type="checkbox" id="mkHidden" checked> Nur für die Spielleitung sichtbar</label>
    <div class="row end"><button class="btn" id="mkCancel">Abbrechen</button><button class="btn primary" id="mkSave">Setzen</button></div>`);
  let icon = '📌';
  mm.querySelectorAll('#mkIcons .chip').forEach((b) => b.addEventListener('click', () => { icon = b.dataset.i; mm.querySelectorAll('#mkIcons .chip').forEach((c) => c.classList.toggle('on', c === b)); }));
  mm.querySelector('#mkCancel').onclick = ctx.closeModal;
  mm.querySelector('#mkSave').onclick = () => {
    ctx.write(ctx.cp(`maps/${st.mid}/marks/${ctx.uid()}`), { x, y, icon, title: mm.querySelector('#mkTitle').value.trim(), text: mm.querySelector('#mkText').value.trim(), hidden: mm.querySelector('#mkHidden').checked });
    ctx.closeModal(); void h;
  };
}
function showMark(mk) {
  const { h } = ctx;
  const mm = ctx.modal(`<h3>${h(mk.icon || '📌')} ${h(mk.title || 'Marker')}</h3><p style="white-space:pre-wrap">${h(mk.text || '')}</p><div class="row end"><button class="btn" id="mkOk">OK</button></div>`);
  mm.querySelector('#mkOk').onclick = ctx.closeModal;
}

// ---------- Aktionen (werden in app.js registriert) ----------
export const mapActions = {
  mapPick({ id }) { st.mid = id; st.sel = null; st.zoom = null; ctx.rerender(); },
  mapTool({ k: t }) { st.tool = t; if (t !== 'move') st.sel = null; ctx.rerender(); },
  mapBrush() { st.brush = (st.brush + 1) % 3; ctx.rerender(); },
  mapZoom({ d }) {
    const m = M(); if (!m) return;
    st.zoom = +d === 0 ? zoomFit(m) : Math.max(.15, Math.min(4, st.zoom * (+d > 0 ? 1.35 : 1 / 1.35))); draw();
  },
  mapDesel() { st.sel = null; ctx.rerender(); },
  mapActivate() { ctx.write(ctx.cp('activeMap'), st.mid); ctx.toast('Spieler sehen jetzt diese Karte'); },
  mapHeroes() {
    const m = M(); const have = new Set(Object.values(m.tokens || {}).map((t) => t.ch)); const up = {};
    const G = geom(m); const walls = m.walls || {}; const taken = new Set(Object.values(m.tokens || {}).map((t) => k(t.x, t.y)));
    const cx = Math.floor(G.cols / 2), cy = Math.floor(G.rows / 2);
    const free = []; for (let y = 0; y < G.rows; y++) for (let x = 0; x < G.cols; x++) if (!walls[k(x, y)] && !taken.has(k(x, y))) free.push([x, y]);
    free.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    ctx.chars().filter((c) => !have.has(c.id)).forEach((c, i) => {
      const [fx, fy] = free[i] || [cx + i, cy];
      const t = { ch: c.id, hero: true, name: c.name || 'Held', x: fx, y: fy };
      up[ctx.cp(`maps/${st.mid}/tokens/${ctx.uid()}${i}`)] = t;
      visionOf(m, t).forEach((cc) => { up[ctx.cp(`maps/${st.mid}/fog/${cc}`)] = true; });
    });
    if (Object.keys(up).length) ctx.writeMany(up); else ctx.toast('Alle Helden sind schon auf der Karte');
  },
  mapToken() {
    const m = M(); const G = geom(m);
    const mm = ctx.modal(`<h3>Figur / Gegner</h3><div class="g2"><label>Name<input id="tkName" placeholder="Troll"></label><label>Anzahl<input id="tkN" type="number" value="1"></label></div>
      <div class="chips" id="tkCol">${['#a8402f', '#7a3fa8', '#3f8a4f', '#a8833f', '#555', '#3d6fa8'].map((c, i) => `<button type="button" class="chip ${i ? '' : 'on'}" data-c="${c}" style="background:${c}">&nbsp;&nbsp;</button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="tkHid" checked> Versteckt (erst sichtbar, wenn du es aufhebst)</label>
      <p class="muted small">Die Figur erscheint in der Kartenmitte – dann antippen und ins Zielfeld tippen.</p>
      <div class="row end"><button class="btn" id="tkCancel">Abbrechen</button><button class="btn primary" id="tkSave">Hinzufügen</button></div>`);
    let col = '#a8402f';
    mm.querySelectorAll('#tkCol .chip').forEach((b) => b.addEventListener('click', () => { col = b.dataset.c; mm.querySelectorAll('#tkCol .chip').forEach((c) => c.classList.toggle('on', c === b)); }));
    mm.querySelector('#tkCancel').onclick = ctx.closeModal;
    mm.querySelector('#tkSave').onclick = () => {
      const name = mm.querySelector('#tkName').value.trim() || 'Gegner'; const n = Math.max(1, Math.min(20, num(mm.querySelector('#tkN').value, 1)));
      const up = {}; const sx = Math.floor(G.cols / 2), sy = Math.floor(G.rows / 2) - 2;
      for (let i = 0; i < n; i++) up[ctx.cp(`maps/${st.mid}/tokens/${ctx.uid()}${i}`)] = { name: n > 1 ? `${name} ${i + 1}` : name, x: sx + (i % 5), y: sy - Math.floor(i / 5), color: col, hidden: mm.querySelector('#tkHid').checked };
      ctx.writeMany(up); ctx.closeModal();
    };
  },
  mapTokDel() { if (st.sel) { ctx.write(ctx.cp(`maps/${st.mid}/tokens/${st.sel}`), null); st.sel = null; } },
  mapFogReset() { if (confirm('Gesamten erkundeten Bereich wieder verdecken?')) ctx.write(ctx.cp(`maps/${st.mid}/fog`), null); },
  mapDelete() {
    if (!confirm('Diese Karte löschen?')) return;
    const up = { [ctx.cp(`maps/${st.mid}`)]: null }; if (ctx.C().activeMap === st.mid) up[ctx.cp('activeMap')] = null;
    ctx.writeMany(up); st.mid = null; st.sel = null;
  },
  mapMarkToggle({ id }) { const mk = M()?.marks?.[id]; ctx.write(ctx.cp(`maps/${st.mid}/marks/${id}/hidden`), !mk?.hidden); },
  mapMarkDel({ id }) { ctx.write(ctx.cp(`maps/${st.mid}/marks/${id}`), null); },
};

// Bild verkleinern (max. 2400 px) und als JPEG speichern
export async function uploadMap(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), hgt = Math.round(bmp.height * s);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hgt; cv.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
  let q = .82, data = cv.toDataURL('image/jpeg', q);
  while (data.length > 1_800_000 && q > .4) { q -= .12; data = cv.toDataURL('image/jpeg', q); }
  const id = ctx.uid();
  await ctx.write(ctx.cp(`maps/${id}`), { name: file.name.replace(/\.[^.]+$/, '').slice(0, 40), img: data, w, h: hgt, grid: Math.round(Math.min(w, hgt) / 20), cellM: 2, o: Date.now() });
  st.mid = id; st.zoom = null; st.sel = null; ctx.toast('Karte hochgeladen – jetzt Raster einstellen');
}
