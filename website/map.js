/* The interactive forest map: Leaflet with a canvas that draws the 64 x 64 grid. */
const COLOR = { fire: '#ff2d20', core: '#ffd9a0', high: '#ff8c1f', medium: '#f7d13d', safe: '#35a463', unknown: '#8b95a5', burned: '#1d1a1c', out: '#4d5b78', water: '#2f7db8', brk: '#b98a5e', critical: '#ff5a1f' };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const PX = 14, SIZE = FL.N * PX;

let land = null, landFor = null;
function landImages(f) { // shaded hills, plus a top sheet with smooth water and height lines (one every 50 m)
  if (landFor === f) return land;
  const sheet = () => { const cv = document.createElement('canvas'); cv.width = cv.height = SIZE; const g = cv.getContext('2d'); return { cv, g, im: g.createImageData(SIZE, SIZE) }; };
  const A = sheet(), B = sheet(), H = new Float32Array(SIZE * SIZE), wet = soften(f.water);
  const mix = (e, y, x) => { y = FL.clamp(y, 0, 62.99); x = FL.clamp(x, 0, 62.99); const r = y | 0, c = x | 0, a = y - r, b = x - c, i = r * 64 + c; return (e[i] * (1 - b) + e[i + 1] * b) * (1 - a) + (e[i + 64] * (1 - b) + e[i + 65] * b) * a; };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) H[y * SIZE + x] = mix(f.elev, y / PX - 0.5, x / PX - 0.5);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const q = y * SIZE + x, k = q * 4, x1 = Math.min(SIZE - 1, x + 7), x0 = Math.max(0, x - 7), y1 = Math.min(SIZE - 1, y + 7), y0 = Math.max(0, y - 7);
    const L = FL.clamp(0.86 + (H[y * SIZE + x1] - H[y * SIZE + x0] + H[y1 * SIZE + x] - H[y0 * SIZE + x]) / 150, 0.45, 1.25);
    A.im.data[k] = 62 * L; A.im.data[k + 1] = 98 * L; A.im.data[k + 2] = 80 * L; A.im.data[k + 3] = 255;
    const w = mix(wet, y / PX - 0.5, x / PX - 0.5), d = B.im.data;
    if (w > 0.3) { d[k] = w > 0.36 ? 52 : 150; d[k + 1] = w > 0.36 ? 134 : 205; d[k + 2] = w > 0.36 ? 196 : 235; d[k + 3] = 255; }
    else if (x < SIZE - 1 && y < SIZE - 1) { const a = Math.floor(H[q] / 50); if (a !== Math.floor(H[q + 1] / 50) || a !== Math.floor(H[q + SIZE] / 50)) { d[k] = 30; d[k + 1] = 28; d[k + 2] = 20; d[k + 3] = a % 4 === 0 ? 120 : 62; } }
  }
  A.g.putImageData(A.im, 0, 0); B.g.putImageData(B.im, 0, 0); land = { base: A.cv, top: B.cv }; landFor = f; return land;
}
function soften(a) { // average each square with its neighbours
  const o = new Float32Array(FL.M);
  for (let r = 0; r < 64; r++) for (let c = 0; c < 64; c++) { let v = 0, n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (FL.inside(r + y, c + x)) { const w = (2 - Math.abs(y)) * (2 - Math.abs(x)); v += w * a[FL.at(r + y, c + x)]; n += w; } o[FL.at(r, c)] = v / n; }
  return o;
}
const tint = document.createElement('canvas'); tint.width = tint.height = 64;
function drawTint(g, colorOf, a) { // risk colours, blended softly from square to square
  const t = tint.getContext('2d'), im = t.createImageData(64, 64);
  const ch = [0, 1, 2].map(() => new Float32Array(FL.M));
  for (let i = 0; i < FL.M; i++) { const h = parseInt(colorOf(i).slice(1), 16); ch[0][i] = h >> 16; ch[1][i] = h >> 8 & 255; ch[2][i] = h & 255; im.data[i * 4 + 3] = 255; }
  ch.forEach((v, k) => { v = soften(soften(v)); for (let i = 0; i < FL.M; i++) im.data[i * 4 + k] = v[i]; });
  t.putImageData(im, 0, 0); g.save(); g.globalAlpha = a; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(tint, 0, 0, SIZE, SIZE); g.restore();
}

// Name and colour for one cell as IGNITRA sees it
function cellClass(S, i, state, p60, score, hideUnknown) {
  if (hideUnknown && S.view.known[i] !== 1) return 'unknown';
  const s = state[i];
  if (s === FL.FIRE) return 'fire'; if (s === FL.BURNED) return 'burned'; if (s === FL.OUT) return 'out'; if (s === FL.WATER) return 'water'; if (s === FL.BREAK) return 'brk';
  if (p60[i] >= FL.model.threshold || FL.levelOf(score[i]) <= 1) return 'high';
  if (p60[i] >= 0.1 || FL.levelOf(score[i]) === 2) return 'medium';
  return 'safe';
}
const CLASS_NAME = { fire: 'Active fire', high: 'High risk', medium: 'Medium risk', safe: 'Safe', unknown: 'Unknown: no trusted sensor here', burned: 'Burned out', out: 'Fire put out by crews', water: 'Water', brk: 'Firebreak made by crews' };

function drawMap(cv, S, kind, opt) {
  const g = cv.getContext('2d'), f = S.f, R = FL.risk(S), P = opt.p || FL.ai(S), state = opt.state || S.belief.state;
  g.setTransform(cv.width / SIZE, 0, 0, cv.width / SIZE, 0, 0);
  const wood = app.look === 'forest';
  if (wood && kind !== 'risk') return drawScene(g, S, kind, opt, P, state);
  const sheets = landImages(f);
  g.globalAlpha = 1; g.drawImage(wood ? forestPicture(f).live : sheets.base, 0, 0, SIZE, SIZE);
  const riskColor = i => [COLOR.critical, COLOR.high, COLOR.medium, COLOR.safe][FL.levelOf(R.score[i])];
  if (kind === 'risk') drawTint(g, riskColor, wood ? 0.5 : 0.72);
  else if (kind !== 'chance') drawTint(g, i => (S.view.known[i] !== 1 && (opt.hide || kind === 'sensors') ? (S.view.known[i] === 2 && kind === 'sensors' ? '#a99b5c' : COLOR.unknown) : P.p60[i] >= 0.1 && P.p60[i] < FL.model.threshold && FL.levelOf(R.score[i]) > 2 ? COLOR.medium : riskColor(i)), 0.66);
  g.globalAlpha = 1; if (!wood) g.drawImage(sheets.top, 0, 0);
  const box = (i, color, a) => { g.globalAlpha = a; g.fillStyle = color; g.fillRect((i & 63) * PX, (i >> 6) * PX, PX, PX); };
  for (let i = 0; i < FL.M; i++) {
    const s = state[i], x = (i & 63) * PX, y = (i >> 6) * PX, known = S.view.known[i];
    if (kind === 'sensors' && known !== 1) {
      if (known === 2) { g.globalAlpha = 0.8; g.strokeStyle = '#f7d13d'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 1, y + PX - 1); g.lineTo(x + PX - 1, y + 1); g.stroke(); }
      continue;
    }
    if (s === FL.WATER || (opt.hide && known !== 1)) continue;
    if (s === FL.FIRE && !(opt.hide && known !== 1)) { box(i, COLOR.fire, 1); g.fillStyle = COLOR.core; g.fillRect(x + 4.5, y + 4.5, PX - 9, PX - 9); continue; }
    if (kind === 'chance') { // probability only
      if (s === FL.BURNED || s === FL.OUT || s === FL.BREAK) { box(i, COLOR[cellClass(S, i, state, P.p60, R.score)], 0.85); continue; }
      const p = P[opt.key][i];
      if (p >= FL.model.threshold) { box(i, COLOR.high, 0.55 + 0.45 * p); g.globalAlpha = 1; g.strokeStyle = '#fff3df'; g.lineWidth = 1.2; g.strokeRect(x + 1.2, y + 1.2, PX - 2.4, PX - 2.4); }
      else if (p >= 0.05) box(i, COLOR.medium, 0.35 + p * 1.2);
      continue;
    }
    if (kind === 'risk') {
      if (s !== FL.FUEL) { box(i, COLOR[cellClass(S, i, state, P.p60, R.score)], 0.85); continue; }
      continue;
    }
    const k = cellClass(S, i, state, P.p60, R.score, opt.hide);
    if (s !== FL.FUEL) box(i, COLOR[k], 0.88);
    else if (P.p60[i] >= FL.model.threshold) box(i, COLOR.high, 0.75);
    if (kind === 'filled' && known !== 1) { g.globalAlpha = 0.75; g.fillStyle = '#e9f1fb'; g.fillRect(x + PX / 2 - 1, y + PX / 2 - 1, 2, 2); }
    if (opt.next && s === FL.FUEL && k !== 'unknown' && P.p60[i] >= FL.model.threshold) { g.globalAlpha = 1; g.strokeStyle = '#fff3df'; g.lineWidth = 1.8; g.strokeRect(x + 1.5, y + 1.5, PX - 3, PX - 3); }
  }
  g.globalAlpha = 0.07; g.strokeStyle = '#06121f'; g.lineWidth = 1; g.beginPath();
  for (let k = 1; k < 64; k++) { g.moveTo(k * PX, 0); g.lineTo(k * PX, SIZE); g.moveTo(0, k * PX); g.lineTo(SIZE, k * PX); }
  g.stroke();
  g.globalAlpha = 0.45; g.strokeStyle = '#eaf1fa'; g.lineWidth = 1; g.beginPath();
  for (let k = 16; k < 64; k += 16) { g.moveTo(k * PX, 0); g.lineTo(k * PX, SIZE); g.moveTo(0, k * PX); g.lineTo(SIZE, k * PX); }
  g.stroke(); g.globalAlpha = 1;
}
function drawGlow(cv, S, opt, kind) {
  const g = cv.getContext('2d'), state = opt.state || S.belief.state, half = 4;
  g.setTransform(cv.width / 256, 0, 0, cv.width / 256, 0, 0); g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < FL.M; i++) if (state[i] === FL.FIRE && !((opt.hide || kind === 'sensors') && S.view.known[i] !== 1)) {
    const x = ((i & 63) + 0.5) * half, y = ((i >> 6) + 0.5) * half, q = g.createRadialGradient(x, y, 0, x, y, 12);
    q.addColorStop(0, 'rgba(255,70,20,.34)'); q.addColorStop(1, 'rgba(255,60,20,0)'); g.fillStyle = q; g.fillRect(x - 12, y - 12, 24, 24);
  }
}

const CanvasLayer = L.ImageOverlay.extend({
  _initImage() {
    const c = this._image = this.options.canvas;
    L.DomUtil.addClass(c, 'leaflet-image-layer'); if (this._zoomAnimated) L.DomUtil.addClass(c, 'leaflet-zoom-animated');
    if (this.options.className) L.DomUtil.addClass(c, this.options.className);
    c.onselectstart = c.onmousemove = L.Util.falseFn;
  }
});
const newCanvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const BOUNDS = [[0, 0], [64, 64]], ll = (r, c) => [64 - (r + 0.5), c + 0.5];
const iconSvg = (n, s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;
const UNIT_ICON = { engine: 'truck', crew: 'shovel', heli: 'heli' };
const UNIT_TONE = { ready: 'ok', holding: 'ok', moving: 'go', fighting: 'hot', returning: 'off', refill: 'off', repair: 'off' };

/* kind: live | filled | sensors | chance | risk */
function ForestMap({ kind = 'live', pkey = 'p60', state, p, hide, next, units, paths, stations, wind, cell, onCell, onUnit, wheel, label, tag, places = true }) {
  const v = useApp(), box = useRef(), M = useRef(null), cb = useRef({});
  cb.current = { onCell, onUnit };
  useEffect(() => {
    const map = L.map(box.current, { crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 0.75, scrollWheelZoom: !!wheel, maxBounds: BOUNDS, maxBoundsViscosity: 1, keyboard: !!wheel, doubleClickZoom: false, wheelPxPerZoomLevel: 110 });
    const grid = newCanvas(FS), glow = newCanvas(768);
    map.setView([32, 32], 2);
    new CanvasLayer('', BOUNDS, { canvas: grid, className: 'cells' }).addTo(map);
    new CanvasLayer('', BOUNDS, { canvas: glow, className: 'fx' }).addTo(map);
    const marks = L.layerGroup().addTo(map), m = { map, grid, glow, marks, fit: 0 };
    const fit = () => {
      if (!box.current || !box.current.clientWidth) return;
      const wide = map.getZoom() > m.fit + 0.05 && m.fit;
      map.invalidateSize({ animate: false });
      const z = Math.log2(Math.min(box.current.clientWidth, box.current.clientHeight) / 64);
      map.setMinZoom(z); map.setMaxZoom(z + 3); m.fit = z;
      if (!wide) map.setView([32, 32], z, { animate: false });
    };
    const ro = new ResizeObserver(fit); ro.observe(box.current); fit();
    map.on('click', e => { const r = Math.floor(64 - e.latlng.lat), c = Math.floor(e.latlng.lng); if (FL.inside(r, c) && cb.current.onCell) cb.current.onCell(r, c); });
    M.current = m;
    // flames and smoke move only while the map is on screen
    let seen = true; const io = new IntersectionObserver(e => { seen = e[0].isIntersecting; }); io.observe(box.current);
    const fx = calm ? 0 : setInterval(() => { if (seen && !document.hidden && app.look === 'forest' && m.fx) drawFx(glow, app.S, m.fx.opt, m.fx.kind, performance.now() / 1000); }, 80);
    return () => { clearInterval(fx); io.disconnect(); ro.disconnect(); map.stop(); setTimeout(() => map.remove(), 600); /* let a running zoom finish first */ M.current = null; };
  }, []);
  useEffect(() => {
    const m = M.current, S = app.S; if (!m) return;
    const opt = { key: pkey, state, p, hide, next };
    drawMap(m.grid, S, kind, opt); m.fx = { opt, kind }; m.glow.classList.toggle('glow', app.look !== 'forest');
    if (app.look === 'forest') drawFx(m.glow, S, opt, kind, performance.now() / 1000); else drawGlow(m.glow, S, opt, kind);
    m.marks.clearLayers();
    const add = (r, c, cls, inner, size, extra) => L.marker(ll(r, c), { icon: L.divIcon({ className: '', html: `<div class="${cls}">${inner}</div>`, iconSize: size, iconAnchor: [size[0] / 2, size[1] / 2] }), keyboard: false, interactive: false, ...extra }).addTo(m.marks);
    if (places) for (const x of FL.VILLAGES) add(x.r, x.c, 'pin-place', iconSvg('house', 13) + `<span>${x.name}</span>`, [110, 24]);
    if (tag && S.now.burning) { // weather at the fire, pinned beside its largest part
      const z = {}, b = S.belief.state; let top = null;
      for (let i = 0; i < FL.M; i++) if (b[i] === FL.FIRE) { const k = place(i >> 6, i & 63), o = z[k] || (z[k] = { n: 0, r: 64, c: 0 }); o.n++; o.c += i & 63; o.r = Math.min(o.r, i >> 6); if (!top || o.n > top.n) top = o; }
      const f = fireWeather(S), W = box.current.clientWidth || 600, u = W / 64, mid = top.c / top.n, hw = 118, busy = [[0, 0, 56, 150], [W - 150, W - 62, W, W], [0, W - 60, 150, W]];
      for (const x of FL.VILLAGES) busy.push([x.c * u - 56, x.r * u - 14, x.c * u + 56, x.r * u + 14]);
      for (const x of FL.BASES) busy.push([x.c * u - 60, x.r * u - 14, x.c * u + 60, x.r * u + 86]);
      const spots = []; for (const dr of [-3, 15, -7, 19, -11, 23, 27]) for (const dc of [0, -10, 10, -18, 18, 26, -26]) spots.push([(top.r + dr) * u, FL.clamp((mid + dc) * u, hw + 4, W - hw - 4), Math.abs(dr - 4) + Math.abs(dc) * 0.6]);
      const hotCells = [], pp = FL.ai(S).p60; for (let i = 0; i < FL.M; i++) if (b[i] === FL.FIRE || (b[i] === FL.FUEL && pp[i] >= FL.model.threshold)) hotCells.push(i);
      const cost = q => q[2] + (q[0] < 48 || q[0] > W - 16 ? 500 : 0) + busy.reduce((a, b) => a + (q[1] + hw > b[0] && q[1] - hw < b[2] && q[0] + 14 > b[1] && q[0] - 14 < b[3] ? 100 : 0), 0) + hotCells.reduce((n, i) => n + (Math.abs(((i & 63) + 0.5) * u - q[1]) < hw + u && Math.abs(((i >> 6) + 0.5) * u - q[0]) < 14 + u ? 6 : 0), 0);
      const at = spots.map(q => [q, cost(q)]).sort((a, b) => a[1] - b[1])[0][0], r = at[0] / u;
      add(r, at[1] / u, 'fire-tag', `${iconSvg('flame', 15)}<span>${S.env.wind} km/h ${short(S.env.dir)}</span><span>${f.temp.toFixed(0)} °C</span><span>${f.moist.toFixed(0)}% moist</span>`, [220, 26], { zIndexOffset: 400 });
    }
    if (stations) for (const o of S.readings) add(o.r, o.c, 'dot dot-' + o.status, '', [12, 12]);
    if (cell) L.rectangle([[64 - cell[0], cell[1]], [63 - cell[0], cell[1] + 1]], { color: '#ffffff', weight: 3, fill: false, interactive: false }).addTo(m.marks);
    if (units) {
      for (const b of FL.BASES) add(b.r, b.c, 'pin-place base', iconSvg('tent-tree', 13) + `<span>${b.name}</span>`, [118, 24], { zIndexOffset: -50 });
      for (const u of S.units) {
        const going = u.status === 'moving' && u.dest ? u.dest : u.status === 'returning' ? FL.park(u) : null;
        if (paths && u.trail.length) L.polyline([...u.trail, [u.r, u.c]].map(q => ll(q[0], q[1])), { color: '#cfe0f5', weight: 2, opacity: 0.7, interactive: false }).addTo(m.marks);
        if (paths && going) { L.polyline([ll(u.r, u.c), ll(going.r, going.c)], { color: '#fff', weight: 2.5, dashArray: '3 7', interactive: false }).addTo(m.marks); L.circleMarker(ll(going.r, going.c), { radius: 6, color: '#fff', weight: 2.5, fill: false, interactive: false }).addTo(m.marks); }
        const mk = add(u.r, u.c, `unit unit-${UNIT_TONE[u.status]}${units === 'pick' && app.unit === u.k ? ' unit-sel' : ''}`, iconSvg(UNIT_ICON[u.type], 15) + `<b>${u.k + 1}</b>`, [44, 26], { interactive: !!onUnit, zIndexOffset: 100, title: `${u.id}, ${FL.STATUS[u.status]}` });
        if (onUnit) mk.on('click', () => cb.current.onUnit && cb.current.onUnit(u.k));
      }
    }
  });
  const zoom = d => { const { map, fit } = M.current; map.setZoom(d ? FL.clamp(map.getZoom() + d, fit, fit + 3) : fit); if (!d) map.setView([32, 32], fit); };
  const e = app.S.env;
  return html`<div class="map" role="group" aria-label=${label || 'Forest map'}>
    <div ref=${box} class="absolute inset-0"></div>
    <div class="map-zoom"><button aria-label="Zoom in" onClick=${() => zoom(0.75)}><${Icon} n="plus" /></button><button aria-label="Zoom out" onClick=${() => zoom(-0.75)}><${Icon} n="minus" /></button><button aria-label="Show whole forest" onClick=${() => zoom(0)}><${Icon} n="maximize" /></button></div>
    <div class="map-place"><${Icon} n="map-pin" s=${15} />${app.place.n}</div>
    ${kind !== 'risk' && html`<button type="button" class="map-look" onClick=${() => { app.look = app.look === 'forest' ? 'risk' : 'forest'; bump(); }}><${Icon} n=${app.look === 'forest' ? 'gauge' : 'trees'} s=${17} />${app.look === 'forest' ? 'Risk colours' : 'Forest view'}</button>`}
    ${wind && html`<div class="map-wind"><svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="none" stroke="#5f7896" stroke-width="1.5" /><g transform=${`rotate(${e.dir} 20 20)`}><path d="M20 5l7 13h-4.500v15h-5V18H13z" fill="#eaf1fa" /></g></svg><span><b>${e.wind} km/h</b><span class="wt"><br />Wind to ${toward(e.dir)}</span></span></div>`}
  </div>`;
}

// Average temperature and plant moisture where it is burning now
function fireWeather(S) {
  let t = 0, m = 0, n = 0;
  for (let i = 0; i < FL.M; i++) if (S.belief.state[i] === FL.FIRE) { t += S.view.temp[i]; m += S.view.moist[i]; n++; }
  return n ? { temp: t / n, moist: m / n, n } : null;
}

/* Real maps: the whole of India, or one state with its districts. */
const STATE_LINES = topojson.mesh(INDIA, INDIA.objects.d, (a, b) => a === b || a.properties.s !== b.properties.s);
const STATES = [...new Set(PLACES.map(p => p.s))].sort();
const CITIES = ['Chennai', 'Delhi', 'Mumbai', 'Kolkata', 'Hyderabad', 'Jaipur', 'Lucknow', 'Bhopal', 'Srinagar', 'Ahmedabad', 'Patna', 'Nagpur', 'Bengaluru Urban', 'Kamrup Metropolitan', 'Ernakulam', 'Visakhapatnam', 'Ranchi', 'Raipur'];
const CITY_NAME = { 'Bengaluru Urban': 'Bengaluru', 'Kamrup Metropolitan': 'Guwahati', Ernakulam: 'Kochi' };
const LAND = ['#2f8a5c', '#38966a', '#287a51', '#43a075'];
const fireBox = p => { const dy = 3.2 / 110.6, dx = 3.2 / (111.3 * Math.cos(p.y * Math.PI / 180)); return [[p.y - dy, p.x - dx], [p.y + dy, p.x + dx]]; }; // 6.4 km × 6.4 km
function openState(s) { app.state = s; app.level = 'state'; bump(); }

function RealMap({ state, wheel }) {
  useApp();
  const box = useRef(), M = useRef(null), mine = p => !state || p.s === state;
  const look = p => { const r = app.runs.get(p.id), hot = r && r.S.now.burning, sel = state && r && r === app.run;
    return { color: sel ? '#ffd34d' : state ? '#e4f5ea' : '#12402c', weight: sel ? 3 : state ? (mine(p) ? 1 : 0.4) : 0.5, opacity: mine(p) ? 1 : 0.25, fillOpacity: 1, fillColor: !mine(p) ? '#1d3450' : hot && sel && M.current && M.current.near ? '#2f8a5c' : hot ? '#d92b1f' : r ? '#5d6b80' : state ? LAND[(p.id * 7 + Math.round(p.x * 3)) % 4] : LAND[STATES.indexOf(p.s) * 3 % 4] }; };
  useEffect(() => {
    const map = L.map(box.current, { zoomControl: false, attributionControl: false, zoomSnap: 0, zoomDelta: 1, scrollWheelZoom: !!wheel, doubleClickZoom: false, renderer: L.canvas({ padding: 0.4 }), wheelPxPerZoomLevel: 110, maxBoundsViscosity: 0.8 });
    const m = { map, shapes: [], pins: L.layerGroup(), names: L.layerGroup(), fit: 0, grid: null }, B0 = L.latLngBounds([6.5, 67.6], [37.3, 97.9]);
    map.fitBounds(B0, { animate: false });
    const tip = L.tooltip({ className: 'dist-tip', direction: 'top', offset: [0, -6], opacity: 1 }), hover = (p, on) => {
      if (state && mine(p)) { m.shapes[p.id].setStyle(on ? { ...look(p), fillColor: app.runs.has(p.id) && app.runs.get(p.id).S.now.burning ? '#ff4a3d' : '#74cf9e' } : look(p)); return; }
      for (const q of PLACES) if (q.s === p.s) m.shapes[q.id].setStyle(on ? { ...look(q), fillColor: app.runs.has(q.id) && app.runs.get(q.id).S.now.burning ? '#ff4a3d' : state ? '#33557c' : '#74cf9e' } : look(q)); };
    L.geoJSON(DISTRICTS.map((f, id) => ({ ...f, id })), { style: f => look(PLACES[f.id]), onEachFeature: (f, l) => {
      m.shapes[f.id] = l; const p = PLACES[f.id];
      l.on('mouseover', () => hover(p, true)); l.on('mouseout', () => { hover(p, false); map.removeLayer(tip); });
      l.on('mousemove', e => { tip.setLatLng(e.latlng).setContent(state && mine(p) ? `<b>${p.n}</b><br>${app.runs.has(p.id) ? (app.run.place.id === p.id ? 'Click for the fire close-up' : 'Click to select this fire') : 'Click to open this district'}` : `<b>${p.s}</b><br>Click to open this state`); if (!map.hasLayer(tip)) tip.addTo(map); });
      l.on('click', () => { map.removeLayer(tip); if (!state || !mine(p)) openState(p.s); else if (app.run.place.id === p.id) { app.level = 'place'; bump(); } else openPlace(p.id); });
    } }).addTo(map);
    L.geoJSON(STATE_LINES, { interactive: false, style: { color: '#f4fff8', weight: state ? 2.2 : 1.3, opacity: state ? 0.9 : 0.85, fill: false } }).addTo(map);
    let B = B0; if (state) { B = L.latLngBounds([]); PLACES.filter(mine).forEach(p => B.extend(m.shapes[p.id].getBounds())); }
    m.names.addTo(map); m.pins.addTo(map);
    if (state) L.control.scale({ imperial: false, position: 'bottomright', maxWidth: 110 }).addTo(map);
    const text = (p, t, cls) => L.marker([p.y, p.x], { interactive: false, keyboard: false, icon: L.divIcon({ className: '', html: `<div class="${cls}">${t}</div>`, iconSize: [130, 18], iconAnchor: [65, 9] }) }).addTo(m.names);
    m.label = () => { // place names, leaving out any that would sit on top of another
      m.names.clearLayers(); const z = map.getZoom(), v = map.getBounds(), used = [], px = p => map.latLngToContainerPoint([p.y, p.x]);
      for (const r of app.runs.values()) { const q = px(r.place); used.push([q.x, q.y - 16, r.place.n.length * 4 + 20, 16]); }
      const all = state || z > 6.6, list = !all ? CITIES.map(n => byName(n)).filter(Boolean) : PLACES.filter(p => mine(p) && v.contains([p.y, p.x])).sort((a, b) => size(b) - size(a));
      for (const p of list) { if (app.runs.has(p.id)) continue; const t = all ? p.n : CITY_NAME[p.n] || p.n, q = px(p), w = t.length * 3.5 + 3; if (used.some(u => Math.abs(u[0] - q.x) < u[2] + w && Math.abs(u[1] - q.y) < u[3] + 8)) continue; used.push([q.x, q.y, w, 8]); text(p, t, 'dist-name' + (all ? '' : ' city')); }
      if (state) for (const s of STATES) if (s !== state) { // neighbouring states
        const near = PLACES.filter(p => p.s === s && v.pad(-0.06).contains([p.y, p.x])); if (!near.length) continue;
        const c = { x: near.reduce((a, p) => a + p.x, 0) / near.length, y: near.reduce((a, p) => a + p.y, 0) / near.length }, q = px(c), w = s.length * 4.5; if (used.some(u => Math.abs(u[0] - q.x) < u[2] + w && Math.abs(u[1] - q.y) < u[3] + 10)) continue; used.push([q.x, q.y, w, 10]); text(c, s, 'dist-name next-state'); }
    };
    const size = p => { const b = m.shapes[p.id].getBounds(); return (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth()); };
    map.on('zoomend', () => { const near = map.getZoom() > 9.5; if (near !== m.near) { m.near = near; if (m.over) m.over.setOpacity(near ? 1 : 0); m.shapes[app.run.place.id].setStyle(look(app.run.place)); } });
    map.on('zoomend moveend', m.label);
    const fit = () => { if (!box.current || !box.current.clientWidth) return; const wide = m.fit && map.getZoom() > m.fit + 0.05; map.setMinZoom(0); map.invalidateSize({ animate: false }); m.fit = map.getBoundsZoom(B, false, [24, 24]); if (!wide) map.fitBounds(B, { animate: false, padding: [12, 12] }); map.setMinZoom(m.fit - 0.01); map.setMaxZoom(14.5); if (!map.options.maxBounds) map.setMaxBounds(B.pad(state ? 0.6 : 0.25)); m.label(); };
    const ro = new ResizeObserver(fit); ro.observe(box.current); M.current = m; m.home = () => map.flyToBounds(B, { duration: calm ? 0 : 0.6, padding: [12, 12] });
    return () => { ro.disconnect(); map.stop(); setTimeout(() => map.remove(), 600); M.current = null; };
  }, []);
  useEffect(() => {
    const m = M.current; if (!m) return;
    m.pins.clearLayers();
    for (const p of PLACES) if (app.runs.has(p.id)) m.shapes[p.id].setStyle(look(p));
    const sel = app.runs.get(app.run.place.id); if (state && mine(sel.place)) m.shapes[sel.place.id].bringToFront(); if (m.last && m.last !== sel.place.id) m.shapes[m.last].setStyle(look(PLACES[m.last])); m.last = sel.place.id;
    if (state && mine(app.place)) { // the simulated fire area at its true size, visible when you zoom in
      if (!m.grid) { m.grid = newCanvas(FS); m.over = new CanvasLayer('', fireBox(app.place), { canvas: m.grid, opacity: m.near ? 1 : 0 }).addTo(m.map); }
      m.over.setBounds(L.latLngBounds(fireBox(app.place))); drawMap(m.grid, app.S, 'filled', { next: true });
    }
    for (const r of app.runs.values()) {
      if (!mine(r.place)) continue;
      const n = r.S.now;
      L.marker([r.place.y, r.place.x], { keyboard: false, zIndexOffset: r === app.run ? 500 : 100, title: `Fire in ${r.place.n}`, icon: L.divIcon({ className: '', html: `<div class="fire-pin${n.burning ? '' : ' out'}${r === app.run ? ' now' : ''}">${iconSvg(n.burning ? 'flame' : 'check', 14)}<b>${r.place.n}</b></div>`, iconSize: [150, 34], iconAnchor: [75, 32] }) }).on('click', () => { if (state && r === app.run) { app.level = 'place'; bump(); } else openPlace(r.place.id); }).addTo(m.pins);
    }
    if (m.count !== app.runs.size) { m.count = app.runs.size; m.label(); }
    if (app.zoomToFire && state) { app.zoomToFire = false; m.map.flyToBounds(fireBox(app.place), { duration: calm ? 0 : 1.4, padding: [30, 30] }); }
  });
  const zoom = d => { const { map } = M.current; if (d) map.setZoom(map.getZoom() + d); else M.current.home(); };
  return html`<div class="map india" role="group" aria-label=${state ? `Map of ${state}. Choose a district.` : 'Map of India. Choose a state.'}>
    <div ref=${box} class="absolute inset-0"></div>
    <div class="map-zoom"><button aria-label="Zoom in" onClick=${() => zoom(1)}><${Icon} n="plus" /></button><button aria-label="Zoom out" onClick=${() => zoom(-1)}><${Icon} n="minus" /></button><button aria-label=${state ? 'Show the whole state' : 'Show all of India'} onClick=${() => zoom(0)}><${Icon} n="maximize" /></button></div>
    <div class="map-place"><${Icon} n="map-pin" s=${15} />${state || 'India'}</div></div>`;
}
/* A real map with what is happening in the selected place under it */
function AreaMap({ wheel }) {
  const st = app.level === 'state' ? app.state : null, S = app.S, f = fireWeather(S), here = st && app.place.s === st;
  return html`<${RealMap} key=${st || 'india'} state=${st} wheel=${wheel} />
    ${here ? html`<div class="strip"><div class="basis-full sm:basis-auto flex-1"><b class="text-lg">${app.place.n}</b><div class="note">${f ? `${S.now.burning} hectares burning` : 'Fire is out'}</div></div>
      ${[['wind', `${S.env.wind} km/h ${short(S.env.dir)}`, 'Wind'], ['thermometer', `${(f ? f.temp : S.env.temp).toFixed(0)} °C`, 'Temperature'], ['droplets', `${(f ? f.moist : S.env.moist).toFixed(0)}%`, 'Plant moisture']].map(([ic, v, t]) => html`<div key=${t} class="strip-v"><${Icon} n=${ic} s=${18} class="text-ember" /><span><b>${v}</b><br /><span class="note">${t}</span></span></div>`)}
      <div class="flex flex-wrap gap-2"><${Btn} icon="search" onClick=${() => { app.zoomToFire = true; bump(); }}>Zoom to fire<//><${Btn} kind="go" icon="flame" onClick=${() => { app.level = 'place'; bump(); }}>Fire close-up<//></div></div>`
    : html`<p class="note mt-3">${st ? `No district is selected in ${st}. Click one to start an example fire there.` : 'Click a state to open its map.'}</p>`}`;
}
