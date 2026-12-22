/* Shared state: the running simulation, the clock, alerts and the link to the Python backend. */
const { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } = React;
const html = htm.bind((type, props, ...kids) => {
  if (props && props.class !== undefined && typeof type === 'string') { const { class: c, ...rest } = props; props = { ...rest, className: c }; }
  return React.createElement(type, props, ...kids);
});

const app = {
  v: 0, listeners: new Set(), run: null, runs: new Map(), look: 'forest', level: 'state', state: 'Tamil Nadu', zoomToFire: false, sensors: FL.makeSensors(),
  running: false, speed: 1, cell: null, unit: 2, picking: false, stage: 0, toast: null, source: 'built-in'
};
// Each place in India keeps its own fire. These names always mean the place that is open now.
for (const k of ['S', 'forest', 'data', 'dataName', 'start', 'seen', 'place']) Object.defineProperty(app, k, { get: () => app.run && app.run[k], set: v => { app.run[k] = v; } });
const bump = () => { app.v++; app.listeners.forEach(f => f()); };
const useApp = () => useSyncExternalStore(f => { app.listeners.add(f); return () => app.listeners.delete(f); }, () => app.v);

const clock = t => { const m = 13 * 60 + t * 10; return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const duration = m => (m === null || m === undefined ? 'Not yet' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + Math.round(m % 60) + ' min' : ''));
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const toward = d => COMPASS[Math.round(((d % 360) + 360) % 360 / 45) % 8];
const place = (r, c) => FL.zoneOf(r, c);
const short = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((d % 360) + 360) % 360 / 45) % 8];

let toastTimer;
function toast(text) { app.toast = text; clearTimeout(toastTimer); toastTimer = setTimeout(() => { app.toast = null; bump(); }, 4500); bump(); }
function alertNow(level, text, key) {
  const S = app.S;
  if (key) { if (app.seen.has(key)) return; app.seen.add(key); }
  S.alerts.unshift({ level, text, t: S.fire.t, id: S.alerts.length + 1 });
}

function watch(events) { // turn what changed into plain-language alerts
  const S = app.S, s = S.belief.state, p = FL.ai(S).p60;
  for (let i = 0; i < FL.M; i++) if (s[i] === FL.FIRE) alertNow('red', `Fire detected in ${app.place.n}, ${place(i >> 6, i & 63)}`, 'fire' + place(i >> 6, i & 63));
  for (const v of FL.VILLAGES) {
    let near = 0;
    for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) if (FL.inside(v.r + a, v.c + b)) { const i = FL.at(v.r + a, v.c + b); near = Math.max(near, s[i] === FL.FIRE ? 1 : p[i]); }
    if (near > 0.3) alertNow('red', `${v.name} is in danger: fire may come within 600 m`, 'village' + v.name);
  }
  for (const [kind, u] of events) {
    if (kind === 'arrive') alertNow(u.status === 'fighting' ? 'orange' : 'green', `${u.id} reached ${place(u.r, u.c)}`);
    if (kind === 'empty') alertNow('yellow', `${u.id} is out of supplies and going to refill`);
    if (kind === 'ready') alertNow('green', `${u.id} is refilled and available`);
    if (kind === 'clear') alertNow('green', `${u.id} has put out the fire around it in ${place(u.r, u.c)}`);
  }
  if (S.now.affected && !S.now.burning) { alertNow('green', `The fire in ${app.place.n} is contained. Nothing is burning.`, 'over'); if (S.containedAt === undefined) S.containedAt = S.fire.t * 10; }
}
const anyFire = () => [...app.runs.values()].some(r => r.S.now.burning);
function tick() { // every place with a fire moves forward together
  const open = app.run;
  for (const r of app.runs.values()) if (r.S.now.burning) { app.run = r; watch(FL.step(r.S)); if (!r.S.now.burning) toast(`The fire in ${r.place.n} is out.`); }
  app.run = open;
  if (!anyFire()) app.running = false;
  askBackend(); bump();
}

let timer, stageTimer;
function loop() { clearTimeout(timer); if (!app.running) return; timer = setTimeout(() => { if (app.running) { tick(); loop(); } }, 1300 / app.speed); }
function play(on) {
  if (on && !anyFire()) { toast('Nothing is burning. Reset, or click the map on the Simulation page to start a fire.'); return; }
  app.running = on; loop(); bump();
}
function setSpeed(x) { app.speed = x; loop(); bump(); }
/* ---- Places: every district of India can be opened ---- */
const DISTRICTS = topojson.feature(INDIA, INDIA.objects.d).features;
const PLACES = DISTRICTS.map((f, id) => ({ id, n: f.properties.n, s: f.properties.s, x: f.properties.x, y: f.properties.y }));
const byName = (n, s) => PLACES.find(p => p.n === n && (!s || p.s === s));
const ALSO = { Ooty: 'Nilgiris', Udhagamandalam: 'Nilgiris', Madras: 'Chennai', Trichy: 'Tiruchirappalli', Tuticorin: 'Thoothukkudi', Kanchipuram: 'Kancheepuram', Mayiladuthurai: 'Nagapattinam', Kodaikanal: 'Dindigul', Nagercoil: 'Kanyakumari', Bangalore: 'Bengaluru Urban', Bengaluru: 'Bengaluru Urban',
  Mysore: 'Mysuru', Kochi: 'Ernakulam', Munnar: 'Idukki', Trivandrum: 'Thiruvananthapuram', Vizag: 'Visakhapatnam', Pondicherry: 'Puducherry', Bombay: 'Mumbai', Calcutta: 'Kolkata', Guwahati: 'Kamrup Metropolitan', 'New Delhi': 'Delhi', Kochin: 'Ernakulam' };
// Example dry-season weather by state: temperature, plant moisture, wind, direction the wind blows to, extra greenery. Not live weather.
const CLIMATE = { 'Tamil Nadu': [35, 13, 22, 290, 0], Kerala: [33, 17, 16, 70, 16], Karnataka: [35, 12, 18, 80, 4], 'Andhra Pradesh': [38, 12, 22, 320, 0], Telangana: [40, 10, 18, 300, -4], Maharashtra: [39, 10, 18, 90, 0], Goa: [33, 18, 18, 80, 14], Gujarat: [39, 10, 24, 60, -12],
  Rajasthan: [42, 8, 26, 70, -22], 'Madhya Pradesh': [40, 9, 18, 100, 4], Chhattisgarh: [40, 10, 16, 90, 12], Odisha: [38, 12, 20, 340, 12], Jharkhand: [38, 11, 18, 110, 8], 'West Bengal': [35, 15, 18, 350, 6], Bihar: [38, 13, 18, 100, -6], 'Uttar Pradesh': [39, 11, 18, 110, -6],
  Uttarakhand: [32, 10, 20, 45, 14], 'Himachal Pradesh': [29, 11, 18, 40, 12], Punjab: [38, 12, 16, 120, -10], Haryana: [40, 11, 18, 110, -10], Delhi: [40, 11, 20, 110, -8], Chandigarh: [38, 12, 16, 110, 0], 'Jammu and Kashmir': [25, 13, 16, 60, 8], Ladakh: [18, 9, 24, 60, -30],
  Assam: [31, 16, 14, 60, 14], 'Arunachal Pradesh': [26, 16, 16, 30, 18], Nagaland: [28, 14, 16, 30, 16], Manipur: [29, 14, 16, 40, 16], Mizoram: [30, 13, 16, 30, 18], Tripura: [33, 15, 14, 20, 12], Meghalaya: [26, 16, 16, 20, 14], Sikkim: [22, 16, 14, 340, 16] };
const placeEnv = p => { const [temp, moist, wind, dir] = CLIMATE[p.s] || [32, 17, 20, 60, 8], h = k => FL.chance(p.id + 500, 80, k); return { temp: temp + Math.round(3 * h(1) - 1.5), moist: moist + Math.round(2 * h(2) - 1), wind: wind + Math.round(6 * h(3) - 3), dir: (Math.round(dir / 45) * 45) % 360 }; };

function grow(run, env) { // build the example fire for the open place, trying again if it dies out at once
  const p = run.place, file = run.data === 'file';
  for (let k = 0; k < 12; k++) {
    const h = q => FL.chance(p.id + 900 + (run.pick === undefined ? k : run.pick) * 1000, 70, q);
    const starts = run.start || [[14 + Math.floor(36 * h(1)), 6 + Math.floor(24 * h(2))], [14 + Math.floor(36 * h(3)), 30 + Math.floor(26 * h(4))]];
    run.seen = new Set(); run.S = FL.newRun(run.forest, app.sensors, env, p.id + 42 + (run.pick === undefined ? k : run.pick), { warmup: 0, starts });
    watch([]);
    if (file) return;
    for (let j = 0; j < FL.WARMUP; j++) watch(FL.step(run.S));
    if (run.pick !== undefined || (run.S.now.burning >= 10 && run.S.now.burning <= 70)) { if (run.pick === undefined) run.pick = k; return; }
  }
  run.pick = 11;
}
function addRun(p) {
  const was = app.run, run = app.run = { place: p, data: 'demo', dataName: '', start: null, seen: new Set(), forest: FL.makeForest(p.id + 1, (CLIMATE[p.s] || [0, 0, 0, 0, 8])[4]), env0: placeEnv(p) };
  app.runs.set(p.id, run); grow(run, run.env0); app.run = was || run; return run;
}
function openPlace(id, quiet) {
  const isNew = !app.runs.has(id), run = app.runs.get(id) || addRun(PLACES[id]);
  app.run = run; app.state = run.place.s; if (app.level === 'india') app.level = 'state'; app.cell = null; app.picking = false; app.unit = 2; app.stage = run.S.blackout ? 4 : 0; clearTimeout(stageTimer);
  askBackend(); if (!quiet) toast(isNew ? `${run.place.n} opened. An example fire has started there.` : `Showing the fire in ${run.place.n}.`); else bump();
}
function reset(keepWeather) {
  clearTimeout(timer); clearTimeout(stageTimer);
  const old = app.S, env = keepWeather && old ? old.env : app.run.env0;
  app.running = false; app.stage = 0; app.cell = null; app.picking = false;
  grow(app.run, env);
  if (keepWeather && old && old.blackout) { app.stage = 4; blackout(true, true); }
  askBackend(); bump();
}
function setEnv(change) {
  const S = app.S;
  S.env = { ...S.env, ...change }; S.weather = FL.weather(S.f, S.env); S.oldWeather = S.weather;
  FL.look(S, true); askBackend(); bump();
}
function lightFire(r, c) {
  const S = app.S, i = FL.at(r, c);
  if (S.fire.state[i] !== FL.FUEL) { toast(S.f.water[i] ? 'Water cannot burn. Choose a forest cell.' : 'This cell has already burned or been treated.'); return; }
  S.fire.state[i] = FL.FIRE; S.fire.age[i] = 0; S.belief.state[i] = FL.FIRE; S.belief.age[i] = 0;
  app.seen.delete('over'); delete S.containedAt;
  FL.look(S, true); watch([]); askBackend(); toast(`New fire started in ${place(r, c)}. Press Start to watch it.`);
}
function blackout(on, quiet) {
  const S = app.S;
  S.blackout = on; if (on) S.round++;
  S.faults = FL.makeFaults(S.sens, on, S.fire, S.round);
  FL.look(S, true);
  if (on) { const n = sensorCount(S); alertNow('yellow', `Blackout: ${n.offline} sensors offline, ${n.unreliable} giving bad data. AI estimates are filling the gaps.`); }
  else if (!quiet) alertNow('green', 'Sensors restored. Live readings are back.');
  askBackend(); if (!quiet) bump();
}
function toggleBlackout() {
  clearTimeout(stageTimer);
  if (app.S.blackout) { app.stage = 0; blackout(false); return; }
  app.running = false; clearTimeout(timer); app.stage = 1; blackout(true);
  const next = () => { if (app.stage > 0 && app.stage < 4) { app.stage++; bump(); stageTimer = setTimeout(next, 1100); } };
  stageTimer = setTimeout(next, 1100);
}
function send(u, r, c) {
  const why = FL.canAssign(u);
  if (why) { toast(`${u.id} cannot be sent. ${why}.`); return; }
  FL.assign(u, r, c); app.picking = false; app.S.manual = true;
  toast(`${u.id} is going to ${place(r, c)}.${app.running ? '' : ' Press Start to move time forward.'}`);
}
function sensorCount(S) { const n = { working: 0, offline: 0, unreliable: 0 }; S.readings.forEach(o => n[o.status]++); return n; }

/* ---- Your own forest data: a CSV with row, col, temperature, moisture, vegetation, and optional slope, elevation, fire ---- */
function readCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(l => l.split(/[,;\t]/).map(x => x.trim()));
  const alias = { row: 'row', r: 'row', y: 'row', col: 'col', column: 'col', c: 'col', x: 'col', temperature: 'temp', temp: 'temp', moisture: 'moist', fuel_moisture: 'moist', humidity: 'moist',
    vegetation: 'veg', vegetation_density: 'veg', veg: 'veg', slope: 'slope', terrain_slope: 'slope', elevation: 'elev', fire: 'fire', fire_status: 'fire', burning: 'fire' };
  const head = lines[0].map(h => alias[h.toLowerCase().replace(/[^a-z]+/g, '_').replace(/_(c|pct|percent|deg|m)?_?$/, '')]);
  const need = ['row', 'col', 'temp', 'moist', 'veg'].filter(k => !head.includes(k));
  if (need.length) throw new Error('Missing columns: ' + need.map(k => ({ row: 'row', col: 'col', temp: 'temperature', moist: 'moisture', veg: 'vegetation' })[k]).join(', ') + '.');
  return lines.slice(1).map((l, n) => {
    const o = {};
    head.forEach((k, j) => { if (k) { o[k] = Number(l[j]); if (l[j] === '' || !Number.isFinite(o[k])) throw new Error(`Line ${n + 2} has a missing or non-number value.`); } });
    return o;
  });
}
function loadRows(rows, name) {
  if (rows.length !== FL.M) throw new Error(`Expected 4,096 rows (64 × 64 cells) but found ${rows.length.toLocaleString()}.`);
  const from1 = Math.min(...rows.map(o => o.row)) === 1 && Math.max(...rows.map(o => o.row)) === 64 ? 1 : 0;
  const vegScale = Math.max(...rows.map(o => o.veg)) <= 1 ? 100 : 1, moistScale = Math.max(...rows.map(o => o.moist)) <= 1 ? 100 : 1;
  const f = FL.makeForest(), done = new Set(), starts = [];
  f.name = 'file'; f.temp0 = new Float64Array(FL.M); f.moist0 = new Float64Array(FL.M); f.water.fill(0);
  if (!('elev' in rows[0])) f.elev.fill(0);
  for (const o of rows) {
    const r = o.row - from1, c = o.col - from1;
    if (!Number.isInteger(r) || !Number.isInteger(c) || !FL.inside(r, c)) throw new Error(`Row ${o.row}, column ${o.col} is outside the 64 × 64 grid.`);
    const i = FL.at(r, c); done.add(i);
    f.temp0[i] = o.temp; f.moist0[i] = o.moist * moistScale; f.veg[i] = o.veg * vegScale;
    f.slope[i] = 'slope' in o ? o.slope : 0;
    if ('elev' in o) f.elev[i] = o.elev;
    if (o.fire > 0) starts.push([r, c]);
  }
  if (done.size !== FL.M) throw new Error('Some cells appear twice and others are missing.');
  app.forest = f; app.data = 'file'; app.dataName = name; app.start = starts.length ? starts : FL.VILLAGES.map(v => [v.r + 9, v.c - 7]);
  reset(); toast(`Loaded ${name}. ${starts.length ? starts.length + ' burning cells found.' : 'No burning cells in the file, so two test fires were added.'}`);
}
function useDemo() { const p = app.place; app.forest = FL.makeForest(p.id + 1, (CLIMATE[p.s] || [0, 0, 0, 0, 8])[4]); app.data = 'demo'; app.dataName = ''; app.start = null; reset(); }

/* ---- Python backend. Used when the site is served by it; otherwise the same model runs in the page. ---- */
const API = window.IGNITRA_API !== undefined ? window.IGNITRA_API : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.protocol === 'http:' ? '' : null;
let askNo = 0;
async function askBackend() {
  if (app.source !== 'backend') return;
  const S = app.S, my = ++askNo, state = Array.from(S.belief.state), f = S.f;
  try {
    const res = await fetch(API + '/api/predict', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ state, temperature: Array.from(S.view.temp), moisture: Array.from(S.view.moist), vegetation: Array.from(f.veg), elevation: Array.from(f.elev), slope: Array.from(f.slope), wind: S.env.wind, dir: S.env.dir }) });
    if (!res.ok) throw new Error(res.status);
    const d = await res.json();
    if (my === askNo && app.S === S) { S.ai = { p30: Float64Array.from(d.p30), p60: Float64Array.from(d.p60) }; bump(); }
  } catch (e) { app.source = 'built-in'; toast('Backend connection lost. Predictions continue with the built-in model.'); }
}
async function findBackend() {
  if (API === null) return;
  try {
    const h = await (await fetch(API + '/api/health')).json();
    if (h.model !== 'ready') return;
    app.source = 'backend';
    if (h.dataset) loadRows(readCsv(await (await fetch(API + '/api/dataset')).text()), h.dataset);
    askBackend(); bump();
  } catch (e) { /* no backend: keep the built-in model */ }
}
