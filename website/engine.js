/* IGNITRA engine: forest, fire spread, prediction, sensors and crews.
   Pure logic, no page code. Runs fully offline. backend/simulation.py mirrors the fire and model parts. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.FL = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 64, M = N * N, STEP_MIN = 10;
  // What one map cell can be
  const FUEL = 0, FIRE = 1, BURNED = 2, OUT = 3, WATER = 4, BREAK = 5;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const at = (r, c) => r * N + c;
  const inside = (r, c) => r >= 0 && c >= 0 && r < N && c < N;

  // Repeatable chance: the same seed always gives the same fire
  function chance(seed, t, i) {
    let x = (Math.imul(seed, 374761393) + Math.imul(t + 1, 668265263) + Math.imul(i + 1, 1103515245)) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  // ---------- Forest ----------
  // seed 0 is the forest the Python backend uses. Every other seed gives a different forest for another place.
  function makeForest(seed, green) {
    seed = seed || 0; green = green || 0;
    const q = k => (seed ? 6.283 * chance(seed, 90, k) : 0), q1 = q(1), q2 = q(2), q3 = q(3), q4 = q(4), q5 = q(5);
    const riverAt = seed ? 8 + 48 * chance(seed, 91, 1) : 45, lakeC = seed ? 8 + 46 * chance(seed, 91, 2) : 13, lakeR = seed ? 8 + 48 * chance(seed, 91, 3) : 50;
    const elev = new Float64Array(M), slope = new Float64Array(M), veg = new Float64Array(M),
      water = new Uint8Array(M), tBump = new Float64Array(M), mBump = new Float64Array(M);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const i = at(r, c), x = c / 63, y = r / 63;
      elev[i] = 1400 + 380 * Math.sin(3.1 * x + 0.5 + q1) * Math.cos(2.6 * y - 0.7 + q2) + 170 * Math.sin(7.3 * x - 4.1 * y + 1.2 + q3)
        + 90 * Math.cos(11.7 * y + 5.3 * x) + 45 * Math.sin(19 * x + 2) * Math.sin(17 * y + 1);
      const river = riverAt + 6 * Math.sin(r / 9 + q4) + 2.5 * Math.sin(r / 4 + 1), dRiver = Math.abs(c - river);
      const lake = Math.pow((c - lakeC) / 4.6, 2) + Math.pow((r - lakeR) / 3.2, 2);
      water[i] = dRiver < 0.75 || lake < 1 ? 1 : 0;
      if (seed && [...VILLAGES, ...BASES].some(b => Math.hypot(b.r - r, b.c - c) < 4)) water[i] = 0;
      veg[i] = clamp(60 + green + 24 * Math.sin(5.2 * x + 3.7 * y + q5) + 17 * Math.cos(9.1 * y - 6.3 * x + 1 + q1) + 16 * (chance(7, 0, i) - 0.5), 6, 98);
      if (water[i]) veg[i] = 0;
      tBump[i] = 1.6 * Math.sin(6.1 * x + 2.2 * y) - 0.0065 * (elev[i] - 1400);
      mBump[i] = 5 * Math.sin(4.3 * y - 2.9 * x + 0.8 + q2) + 9 * Math.exp(-dRiver / 2.5) + 7 * Math.exp(-Math.max(0, lake - 1) / 1.5);
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const r0 = Math.max(0, r - 1), r1 = Math.min(63, r + 1), c0 = Math.max(0, c - 1), c1 = Math.min(63, c + 1);
      const gy = (elev[at(r1, c)] - elev[at(r0, c)]) / ((r1 - r0) * 100), gx = (elev[at(r, c1)] - elev[at(r, c0)]) / ((c1 - c0) * 100);
      slope[at(r, c)] = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI;
    }
    return { elev, slope, veg, water, tBump, mBump, temp0: null, moist0: null, name: 'demo' };
  }

  const ENV0 = { temp: 36, moist: 12, wind: 26, dir: 65 }; // dir: compass bearing the wind blows toward
  const PRESETS = [
    { id: 'calm', name: 'Calm day', note: 'Mild and still', env: { temp: 26, moist: 20, wind: 6, dir: 65 } },
    { id: 'normal', name: 'Dry afternoon', note: 'The starting conditions', env: { ...ENV0 } },
    { id: 'windy', name: 'Strong wind', note: 'Same heat, wind doubles', env: { temp: 36, moist: 12, wind: 50, dir: 65 } },
    { id: 'drought', name: 'Heatwave', note: 'Very hot, very dry', env: { temp: 43, moist: 6, wind: 28, dir: 65 } },
    { id: 'rain', name: 'After rain', note: 'Cool and damp', env: { temp: 23, moist: 34, wind: 14, dir: 65 } }
  ];

  function weather(f, env) {
    const temp = new Float64Array(M), moist = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      temp[i] = f.temp0 ? f.temp0[i] + env.temp - ENV0.temp : env.temp + f.tBump[i];
      moist[i] = clamp(f.moist0 ? f.moist0[i] + env.moist - ENV0.moist : env.moist + f.mBump[i] - 0.2 * (env.temp - 30), 2, 80);
    }
    return { temp, moist };
  }

  // ---------- Fire spread, one 10-minute step ----------
  const NEAR = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  const windVec = env => { const a = env.dir * Math.PI / 180; return [-Math.cos(a), Math.sin(a)]; }; // [row, col]

  // Chance that each unburned cell catches fire in the next 10 minutes
  function ignition(f, state, w, env) {
    const p = new Float64Array(M), [wr, wc] = windVec(env);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const j = at(r, c);
      if (state[j] !== FIRE) continue;
      for (const [dr, dc] of NEAR) {
        const rr = r + dr, cc = c + dc;
        if (!inside(rr, cc)) continue;
        const i = at(rr, cc);
        if (state[i] !== FUEL) continue;
        const d = Math.hypot(dr, dc), along = (dr * wr + dc * wc) / d;
        const rise = Math.atan((f.elev[i] - f.elev[j]) / (100 * d)) * 180 / Math.PI;
        const q = 0.075 * (0.2 + f.veg[i] / 100) * Math.min(1.6, Math.exp(-0.06 * (w.moist[i] - 12)))
          * Math.max(0.5, 1 + 0.02 * (w.temp[i] - 28)) * Math.exp(0.036 * env.wind * along) * Math.exp(0.025 * clamp(rise, -20, 30))
          * (d > 1 ? 0.7 : 1);
        p[i] = 1 - (1 - p[i]) * (1 - Math.min(0.9, q));
      }
    }
    return p;
  }
  const burnSteps = veg => 3 + Math.floor(veg / 34);

  function spread(f, fire, env, seed, w) {
    w = w || weather(f, env);
    const p = ignition(f, fire.state, w, env), t = fire.t;
    for (let i = 0; i < M; i++) {
      if (fire.state[i] === FIRE) { if (++fire.age[i] >= burnSteps(f.veg[i])) fire.state[i] = BURNED; }
      else if (p[i] > 0 && chance(seed, t, i) < p[i]) { fire.state[i] = FIRE; fire.age[i] = 0; }
    }
    fire.t++;
    return p;
  }

  function newFire(f, starts) {
    const state = new Uint8Array(M), age = new Uint8Array(M);
    for (let i = 0; i < M; i++) if (f.water[i]) state[i] = WATER;
    for (const [r, c] of starts) if (state[at(r, c)] === FUEL) state[at(r, c)] = FIRE;
    return { state, age, t: 0 };
  }
  const copyFire = x => ({ state: x.state.slice(), age: x.age.slice(), t: x.t });

  // ---------- Prediction: a small neural network trained with scikit-learn ----------
  const REACH = 6, OFFS = [];
  for (let dr = -REACH; dr <= REACH; dr++) for (let dc = -REACH; dc <= REACH; dc++) if (dr || dc) OFFS.push([dr, dc, Math.hypot(dr, dc)]);

  function features(f, state, w, env) {
    const s1 = new Float64Array(M), s3 = new Float64Array(M), a1 = new Float64Array(M), a3 = new Float64Array(M),
      up = new Float64Array(M), dm = new Float64Array(M).fill(99), [wr, wc] = windVec(env);
    const K = OFFS.map(([dr, dc, d]) => { const al = (dr * wr + dc * wc) / d, e1 = Math.exp(-d / 1.2), e3 = Math.exp(-d / 3); return [dr, dc, d, al, e1, e3]; });
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const j = at(r, c);
      if (state[j] !== FIRE) continue;
      for (const [dr, dc, d, al, e1, e3] of K) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr > 63 || cc > 63) continue;
        const i = rr * N + cc;
        s1[i] += e1; s3[i] += e3; a1[i] += e1 * al; a3[i] += e3 * al;
        up[i] += e1 * clamp((f.elev[i] - f.elev[j]) / d, -60, 60);
        if (d < dm[i]) dm[i] = d;
      }
    }
    const rows = [], cells = [];
    for (let i = 0; i < M; i++) if (state[i] === FUEL && dm[i] < 99) {
      cells.push(i);
      rows.push([Math.log1p(4 * s1[i]), Math.log1p(s3[i]), a1[i] / s1[i], a3[i] / s3[i], dm[i], env.wind / 60, a1[i] / s1[i] * env.wind / 60,
        up[i] / s1[i] / 60, w.temp[i], w.moist[i], f.veg[i], f.slope[i]]);
    }
    return { rows, cells };
  }

  let model = null;
  const setModel = m => { model = m; };
  function predict(f, state, w, env) {
    const p30 = new Float64Array(M), p60 = new Float64Array(M);
    const { rows, cells } = features(f, state, w, env);
    for (let k = 0; k < rows.length; k++) {
      let x = rows[k].map((v, a) => (v - model.mean[a]) / model.scale[a]);
      for (let l = 0; l < model.weights.length; l++) {
        const W = model.weights[l], b = model.biases[l], out = b.slice();
        for (let a = 0; a < x.length; a++) { const xa = x[a], Wa = W[a]; if (xa) for (let z = 0; z < out.length; z++) out[z] += xa * Wa[z]; }
        x = l < model.weights.length - 1 ? out.map(v => (v > 0 ? v : 0)) : out.map(v => 1 / (1 + Math.exp(-v)));
      }
      p30[cells[k]] = x[0]; p60[cells[k]] = Math.max(x[0], x[1]);
    }
    return { p30, p60 };
  }

  // ---------- Risk score: 0 to 100, adding six plain factors ----------
  const FACTORS = [
    { id: 'veg', name: 'Vegetation', max: 24 }, { id: 'moist', name: 'Dryness', max: 24 }, { id: 'temp', name: 'Temperature', max: 16 },
    { id: 'wind', name: 'Wind speed', max: 14 }, { id: 'dir', name: 'Wind direction', max: 12 }, { id: 'slope', name: 'Slope', max: 10 }
  ];
  const LEVELS = [{ id: 'critical', name: 'Critical', min: 74 }, { id: 'high', name: 'High', min: 64 }, { id: 'medium', name: 'Medium', min: 54 }, { id: 'low', name: 'Low', min: -1 }];
  const levelOf = s => (s >= 74 ? 0 : s >= 64 ? 1 : s >= 54 ? 2 : 3);
  function riskMap(f, state, w, env) {
    const score = new Float64Array(M), parts = FACTORS.map(() => new Float64Array(M)), burning = [], [wr, wc] = windVec(env);
    for (let i = 0; i < M; i++) if (state[i] === FIRE) burning.push(i);
    for (let i = 0; i < M; i++) {
      if (f.water[i]) continue;
      let best = 0;
      const r = i >> 6, c = i & 63;
      for (const j of burning) { // facing: is this cell downwind of a nearby fire?
        const dr = r - (j >> 6), dc = c - (j & 63), d = Math.hypot(dr, dc);
        if (d === 0 || d > 16) continue;
        const v = Math.max(0, (dr * wr + dc * wc) / d) * (1 - d / 17) * Math.min(1, env.wind / 15);
        if (v > best) best = v;
      }
      const s = [f.veg[i] / 100, clamp((34 - w.moist[i]) / 28, 0, 1), clamp((w.temp[i] - 18) / 22, 0, 1), clamp(env.wind / 45, 0, 1), best, clamp(f.slope[i] / 25, 0, 1)];
      for (let k = 0; k < 6; k++) { parts[k][i] = s[k] * FACTORS[k].max; score[i] += parts[k][i]; }
    }
    return { score, parts };
  }

  // ---------- Sensors ----------
  function makeSensors() {
    const list = [];
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
      const k = a * 8 + b;
      list.push({ id: 'S-' + String(k + 1).padStart(2, '0'), k, r: Math.round(a * 8 + 3.5 + (chance(3, 1, k) - 0.5) * 5), c: Math.round(b * 8 + 3.5 + (chance(3, 2, k) - 0.5) * 5) });
    }
    const owner = new Uint8Array(M);
    for (let i = 0; i < M; i++) {
      let bd = 1e9;
      for (const s of list) { const d = Math.pow(s.r - (i >> 6), 2) + Math.pow(s.c - (i & 63), 2); if (d < bd) { bd = d; owner[i] = s.k; } }
    }
    return { list, owner };
  }

  // Everyday state: two sensors down for repair. Blackout: 18 offline, 15 giving bad data, mostly near the fire.
  function makeFaults(sens, blackout, fire, round) {
    const faults = {};
    if (!blackout) { faults[7] = 'offline'; faults[56] = 'offline'; return faults; }
    const hot = [];
    for (let i = 0; i < M; i++) if (fire.state[i] === FIRE) hot.push(i);
    const order = sens.list.map(s => {
      let d = 40;
      for (const j of hot) d = Math.min(d, Math.hypot(s.r - (j >> 6), s.c - (j & 63)));
      return [chance(11 + round, 5, s.k) * 0.65 + (d / 40) * 0.6, s.k];
    }).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    // spread the kinds of failure through the affected sensors
    const kinds = ['offline', 'wrong', 'offline', 'delayed', 'offline', 'conflict', 'offline', 'offline', 'wrong', 'offline', 'delayed'];
    let off = 0, bad = 0;
    for (let n = 0, q = 0; off + bad < 33; n++) {
      const kind = kinds[n % kinds.length];
      if (kind === 'offline') { if (off >= 18) continue; off++; } else { if (bad >= 15) continue; bad++; }
      faults[order[q++]] = kind;
    }
    return faults;
  }

  function readSensors(S) { // what every sensor reports right now
    const { f, sens, faults, fire } = S, now = S.weather, old = S.oldWeather || now;
    return sens.list.map(s => {
      const i = at(s.r, s.c), kind = faults[s.k] || 'ok', n = q => chance(29, fire.t + q, s.k) - 0.5;
      const o = { ...s, kind, temp: now.temp[i] + n(0), moist: now.moist[i] + n(1), late: 0, backup: null, trueTemp: now.temp[i], trueMoist: now.moist[i] };
      o.backup = o.temp + n(2);
      if (kind === 'offline') { o.temp = o.moist = o.backup = null; }
      if (kind === 'wrong') { const up = chance(31, 1, s.k) > 0.5; o.temp += up ? 19 : -17; o.moist = clamp(o.moist + (up ? -11 : 24), 1, 90); o.backup = o.temp + n(2); }
      if (kind === 'conflict') o.backup = o.temp + (chance(31, 2, s.k) > 0.5 ? 13 : -12);
      if (kind === 'delayed') { o.late = 30 + 10 * Math.floor(chance(31, 3, s.k) * 4); o.temp = old.temp[i] + n(0) + 2.4; }
      return o;
    });
  }

  // General knowledge the estimator may use: it is about 6.5 °C cooler for every 1,000 m of height
  const cooler = (f, i) => (f.elev[i] ? -0.0065 * (f.elev[i] - 1400) : 0);

  // Cross-check every reading, then fill the gaps from the sensors that can still be trusted
  function checkSensors(S, readings) {
    const { f } = S;
    const base = s => cooler(f, at(s.r, s.c));
    const live = readings.filter(o => o.temp !== null);
    const median = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
    for (const o of readings) {
      o.status = 'working'; o.why = 'Reading agrees with nearby sensors';
      if (o.temp === null) { o.status = 'offline'; o.why = 'No signal received'; continue; }
      const near = live.filter(q => q !== o).map(q => [Math.hypot(q.r - o.r, q.c - o.c), q]).sort((a, b) => a[0] - b[0]).slice(0, 7).map(x => x[1]);
      const dT = o.temp - base(o) - median(near.map(q => q.temp - base(q))), dM = o.moist - median(near.map(q => q.moist));
      if (o.late > 0) { o.status = 'unreliable'; o.why = `Data is ${o.late} minutes old`; }
      else if (Math.abs(o.backup - o.temp) > 6) { o.status = 'unreliable'; o.why = `Its two thermometers disagree by ${Math.abs(o.backup - o.temp).toFixed(0)} °C`; }
      else if (Math.abs(dT) > 7 || Math.abs(dM) > 17) { o.status = 'unreliable'; o.why = `Reads ${Math.abs(dT).toFixed(0)} °C ${dT > 0 ? 'hotter' : 'colder'} than nearby sensors suggest`; }
    }
    return readings;
  }

  function estimateWeather(S, readings) {
    const { f, sens } = S, good = readings.filter(o => o.status === 'working');
    const temp = new Float64Array(M), moist = new Float64Array(M), known = new Uint8Array(M), gap = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      const st = readings[sens.owner[i]].status;
      known[i] = st === 'working' ? 1 : st === 'offline' ? 0 : 2;
      if (known[i] === 1) { temp[i] = S.weather.temp[i]; moist[i] = S.weather.moist[i]; continue; }
      const r = i >> 6, c = i & 63;
      let sw = 0, t = 0, m = 0, dm = 99;
      for (const o of good) {
        const d = Math.hypot(o.r - r, o.c - c) + 0.5, wgt = 1 / (d * d), j = at(o.r, o.c);
        sw += wgt; t += wgt * (o.temp - cooler(f, j)); m += wgt * o.moist;
        if (d < dm) dm = d;
      }
      temp[i] = sw ? t / sw + cooler(f, i) : ENV0.temp; moist[i] = sw ? clamp(m / sw, 2, 80) : ENV0.moist; gap[i] = dm;
    }
    return { temp, moist, known, gap };
  }

  // In areas with no trusted sensor, the last known fire is moved forward with the same fire rules
  function updateBelief(S, hold) {
    const v = S.view, b = S.belief, truth = S.fire;
    const p = ignition(S.f, b.state, v, S.env);
    for (let i = 0; i < M; i++) {
      if (v.known[i] === 1) { b.state[i] = truth.state[i]; b.age[i] = truth.age[i]; b.acc[i] = 0; b.hidden[i] = 0; continue; }
      if (hold) continue; // conditions changed but no time has passed
      if (b.hidden[i] < 250) b.hidden[i]++;
      if (truth.state[i] === OUT || truth.state[i] === BREAK) { b.state[i] = truth.state[i]; continue; } // crews report their own work
      if (b.state[i] === FIRE) { if (++b.age[i] >= burnSteps(S.f.veg[i])) b.state[i] = BURNED; }
      else if (b.state[i] === FUEL && p[i] > 0) { b.acc[i] = 1 - (1 - b.acc[i]) * (1 - p[i]); if (b.acc[i] > 0.5) { b.state[i] = FIRE; b.age[i] = 0; b.acc[i] = 0; } }
    }
  }

  // ---------- Crews ----------
  const TYPES = {
    engine: { name: 'Fire engine', speed: 7, reach: 3.2, power: 3, cost: 6, ground: true },
    crew: { name: 'Hand crew', speed: 4, reach: 2.6, power: 2, cost: 5, ground: true },
    heli: { name: 'Helicopter', speed: 28, reach: 3, power: 3, cost: 14, ground: false }
  };
  const BASES = [{ name: 'North station', r: 3, c: 53 }, { name: 'South station', r: 53, c: 31 }];
  const VILLAGES = [{ name: 'North village', r: 14, c: 38 }, { name: 'West village', r: 44, c: 21 }];
  const makeUnits = () => [['engine', 1], ['engine', 1], ['engine', 0], ['crew', 1], ['crew', 0], ['heli', 0], ['engine', 0], ['heli', 1]].map(([type, b], k, all) => ({
    n: all.slice(0, k).filter(x => x[1] === b).length, id: 'Unit ' + String(k + 1).padStart(2, '0'), k, type, base: b, r: BASES[b].r, c: BASES[b].c, cap: k === 6 ? 40 : 100, status: k === 6 ? 'repair' : 'ready',
    dest: null, trail: [], travel: 0, used: 0, saved: 0, wait: 0
  })).map(u => ({ ...u, ...park(u) }));
  // parking places beside the station, so crews are easy to tell apart on the map
  const park = u => ({ r: BASES[u.base].r + 3.4 + 3.4 * (u.n >> 1), c: BASES[u.base].c + (u.n % 2 ? 2.8 : -2.8) });
  const STATUS = { ready: 'Available', moving: 'On the way', fighting: 'Fighting fire', holding: 'Guarding area', returning: 'Going to refill', refill: 'Refilling', repair: 'In repair' };
  const zoneOf = (r, c) => 'Zone ' + 'ABCDEFGHIJKLMNOP'[(clamp(Math.floor(r), 0, 63) >> 4) * 4 + (clamp(Math.floor(c), 0, 63) >> 4)];
  const dist = (a, b) => Math.hypot(a.r - b.r, a.c - b.c);
  const canAssign = u => (u.status === 'repair' ? 'It is being repaired' : u.status === 'refill' || u.status === 'returning' ? 'It is refilling' : u.cap < 20 ? 'Its supplies are too low' : '');
  function assign(u, r, c) { if (canAssign(u)) return false; u.dest = { r, c }; u.status = 'moving'; return true; }

  function moveUnits(S, state, p30, smart) {
    const done = [], v = S.view;
    for (const u of S.units) {
      const T = TYPES[u.type];
      if (u.status === 'repair') continue;
      if (u.status === 'refill') { if (--u.wait <= 0) { u.status = 'ready'; u.cap = 100; done.push(['ready', u]); } continue; }
      const goal = u.status === 'returning' ? park(u) : u.dest;
      if (goal && (u.status === 'moving' || u.status === 'returning')) {
        let left = T.speed;
        const from = { r: u.r, c: u.c };
        while (left > 0) {
          const d = dist(u, goal);
          if (d < 0.6) break;
          const k = Math.min(1, left, d), nr = u.r + (goal.r - u.r) / d * k, nc = u.c + (goal.c - u.c) / d * k;
          if (T.ground && u.status === 'moving') { // safety rule: ground crews never enter burning ground
            let hot = false;
            for (let a = -1; a <= 1 && !hot; a++) for (let b = -1; b <= 1; b++) { const rr = Math.round(nr) + a, cc = Math.round(nc) + b; if (inside(rr, cc) && state[at(rr, cc)] === FIRE) { hot = true; break; } }
            if (hot) { u.arrived = true; break; }
          }
          u.r = nr; u.c = nc; left -= k; u.travel += k * 0.1;
        }
        u.trail.push([from.r, from.c]); if (u.trail.length > 12) u.trail.shift();
        if (u.status === 'returning') { if (dist(u, goal) < 0.6) { u.status = 'refill'; u.wait = 2; } continue; }
        if (!(u.arrived || dist(u, goal) < 0.6) && left <= 0) continue;
        u.arrived = false;
      }
      if (u.status === 'ready') continue;
      // put out burning cells in reach
      const hot = [], edge = [], R = Math.ceil(T.reach);
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const rr = Math.round(u.r) + a, cc = Math.round(u.c) + b;
        if (!inside(rr, cc) || Math.hypot(a, b) > T.reach) continue;
        const i = at(rr, cc);
        if (state[i] === FIRE) {
          let danger = 0;
          if (smart) for (const [x, y] of NEAR) if (inside(rr + x, cc + y)) danger += p30[at(rr + x, cc + y)];
          hot.push([smart ? -danger : Math.hypot(a, b), i]);
        } else if (smart && state[i] === FUEL && p30[i] > 0.35) edge.push([-p30[i], i]);
      }
      let work = T.power;
      for (const [, i] of hot.sort((a, b) => a[0] - b[0])) { if (work < 1 || u.cap < T.cost) break; state[i] = OUT; u.cap -= T.cost; u.used += T.cost; u.saved++; work--; }
      if (smart) for (const [, i] of edge.sort((a, b) => a[0] - b[0])) { if (work < 0.5 || u.cap < T.cost) break; state[i] = BREAK; u.cap -= T.cost / 2; u.used += T.cost / 2; work -= 0.5; }
      if (u.cap < T.cost || (!hot.length && u.cap < 20)) { u.status = 'returning'; u.dest = null; done.push(['empty', u]); continue; }
      const was = u.status;
      u.status = hot.length ? 'fighting' : 'holding';
      if (was === 'moving') done.push(['arrive', u]);
      else if (was === 'fighting' && !hot.length) done.push(['clear', u]);
    }
    return done;
  }

  // Where each free unit would help most
  function recommend(S, state, p60) {
    const spots = [];
    for (let i = 0; i < M; i++) if (state[i] === FIRE) {
      const r = i >> 6, c = i & 63;
      let threat = 0;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (inside(r + a, c + b)) { const j = at(r + a, c + b); threat += p60[j] * (0.4 + S.f.veg[j] / 100); }
      let village = null;
      for (const v of VILLAGES) if (dist(v, { r, c }) < 14) village = v;
      if (threat > 0.4) spots.push({ r, c, threat: threat * (village ? 1.5 : 1), village });
    }
    const taken = S.units.filter(u => u.dest && (u.status === 'moving' || u.status === 'fighting')).map(u => u.dest), out = [];
    const free = S.units.filter(u => (u.status === 'ready' || u.status === 'holding') && !canAssign(u) && u.cap >= 25);
    while (free.length && spots.length) {
      let best = null;
      for (const u of free) for (const s of spots) {
        const d = Math.max(0, dist(u, s) - 2), eta = Math.max(1, Math.ceil(d / TYPES[u.type].speed));
        let crowd = 1;
        for (const q of taken) if (dist(q, s) < 6) crowd *= 0.45;
        const score = s.threat * crowd * (0.5 + TYPES[u.type].power / 6) / (1 + 0.35 * eta);
        if (!best || score > best.score) best = { u, s, score, eta: eta * STEP_MIN, km: d / 10 };
      }
      if (!best || best.score < 0.15) break;
      out.push(best); taken.push(best.s); free.splice(free.indexOf(best.u), 1);
    }
    return out;
  }

  // ---------- One full 10-minute step of a run ----------
  const STARTS = [[39, 9], [22, 24]], WARMUP = 9;
  function newRun(f, sens, env, seed, opts) {
    opts = opts || {};
    const S = { f, sens, env: { ...env }, seed, fire: newFire(f, opts.starts || STARTS), units: makeUnits(), faults: {}, blackout: false, round: 0, history: [], alerts: [], auto: opts.auto || null };
    S.weather = weather(f, S.env); S.oldWeather = S.weather;
    S.faults = makeFaults(sens, false, S.fire, 0);
    S.belief = { ...copyFire(S.fire), acc: new Float64Array(M), hidden: new Uint8Array(M) };
    look(S, true);
    for (let k = 0; k < (opts.warmup === undefined ? WARMUP : opts.warmup); k++) step(S);
    return S;
  }
  function look(S, hold) { // refresh what IGNITRA can see
    S.readings = checkSensors(S, readSensors(S));
    S.view = estimateWeather(S, S.readings);
    updateBelief(S, hold);
    S.ai = null; S.fullAi = null; S.risk = null;
    count(S);
  }
  const ai = S => S.ai || (S.ai = predict(S.f, S.belief.state, S.view, S.env));
  const risk = S => S.risk || (S.risk = riskMap(S.f, S.belief.state, S.view, S.env));

  function step(S) {
    if (S.auto === 'smart') for (const x of recommend(S, S.belief.state, ai(S).p60)) assign(x.u, x.s.r, x.s.c);
    if (S.auto === 'nearest') for (const u of S.units) if ((u.status === 'ready' || u.status === 'holding') && !canAssign(u)) {
      let b = null, bd = 1e9;
      for (let i = 0; i < M; i++) if (S.belief.state[i] === FIRE) { const d = Math.hypot((i >> 6) - u.r, (i & 63) - u.c); if (d < bd) { bd = d; b = i; } }
      if (b !== null) assign(u, b >> 6, b & 63);
    }
    const smart = S.auto !== 'nearest', busy = S.units.some(u => u.status !== 'ready' && u.status !== 'repair');
    const events = busy ? moveUnits(S, S.fire.state, smart ? ai(S).p30 : null, smart) : [];
    spread(S.f, S.fire, S.env, S.seed, S.weather);
    S.oldWeather = S.weather;
    look(S);
    return events;
  }

  function count(S) {
    const n = { t: S.fire.t, burning: 0, burned: 0, out: 0, breaks: 0, edge: 0, live: 0 }, s = S.belief.state;
    for (let i = 0; i < M; i++) {
      const x = s[i];
      if (x === BREAK) n.breaks++;
      if (x !== FIRE && x !== BURNED && x !== OUT) continue;
      if (x === FIRE) n.burning++; else if (x === BURNED) n.burned++; else n.out++;
      const r = i >> 6, c = i & 63;
      if (NEAR.slice(0, 4).some(([a, b]) => inside(r + a, c + b) && s[at(r + a, c + b)] === FUEL)) { n.edge++; if (x === FIRE) n.live++; }
    }
    n.affected = n.burning + n.burned + n.out;
    n.contained = n.affected === 0 ? 0 : n.burning === 0 ? 100 : Math.round(100 * (1 - n.live / Math.max(1, n.edge)));
    const h = S.history;
    if (h.length && h[h.length - 1].t === n.t) h[h.length - 1] = n; else h.push(n);
    S.now = n;
    return n;
  }

  // ---------- Checking predictions against what the simulated fire does next ----------
  function future(S, steps) {
    const x = copyFire(S.fire);
    for (let k = 0; k < steps; k++) spread(S.f, x, S.env, S.seed, S.weather);
    return x.state;
  }
  const lit = s => s === FIRE || s === BURNED || s === OUT;
  // A cell counts as found when the prediction is right there or in a cell next to it (within 100 m)
  function score(S, seen, p, later, thr) {
    let actual = 0, hit = 0, said = 0, right = 0;
    const beside = (i, test) => { const r = i >> 6, c = i & 63; return test(i) || NEAR.some(([a, b]) => inside(r + a, c + b) && test(at(r + a, c + b))); };
    const isNew = i => !lit(S.fire.state[i]) && lit(later[i]), isSaid = i => seen[i] === FUEL && p[i] >= thr;
    for (let i = 0; i < M; i++) {
      if (isNew(i)) { actual++; if (beside(i, isSaid)) hit++; }
      if (isSaid(i)) { said++; if (beside(i, isNew)) right++; }
    }
    const caught = actual ? hit / actual : 0, correct = said ? right / said : 0;
    return { actual, hit, said, right, caught: 100 * caught, correct: 100 * correct, match: caught + correct ? 200 * caught * correct / (caught + correct) : 0 };
  }
  function compareModes(S) { // full information, blackout with AI, blackout without gap-filling
    const later = future(S, 6), thr = model.threshold;
    const full = predict(S.f, S.fire.state, S.weather, S.env), mine = ai(S);
    const raw = new Uint8Array(M), rw = { temp: new Float64Array(M), moist: new Float64Array(M) };
    for (let i = 0; i < M; i++) {
      const o = S.readings[S.sens.owner[i]], j = at(o.r, o.c);
      raw[i] = o.kind === 'offline' || o.kind === 'wrong' || o.kind === 'delayed' ? (S.f.water[i] ? WATER : FUEL) : S.fire.state[i];
      rw.temp[i] = o.temp === null ? ENV0.temp : S.weather.temp[i] + o.temp - S.weather.temp[j];
      rw.moist[i] = o.moist === null ? ENV0.moist : clamp(S.weather.moist[i] + o.moist - S.weather.moist[j], 2, 80);
    }
    const none = predict(S.f, raw, rw, S.env);
    return { full, normal: score(S, S.fire.state, full.p60, later, thr), blackout: score(S, S.belief.state, mine.p60, later, thr), without: score(S, raw, none.p60, later, thr), raw };
  }

  // How sure: certainty of the model, reduced where data had to be estimated
  function trustAt(S, i) { return S.view.known[i] === 1 ? 0.97 : Math.max(0.35, 0.9 - 0.02 * S.view.gap[i] - 0.03 * Math.min(10, S.belief.hidden[i])); }
  function confidence(S, p) {
    let s = 0, n = 0;
    for (let i = 0; i < M; i++) if (p[i] > 0.05) { s += Math.max(p[i], 1 - p[i]) * trustAt(S, i); n++; }
    return n ? 100 * s / n : 100 * 0.97;
  }

  function scenario(f, sens, env, seed, auto, steps) {
    const S = newRun(f, sens, env, seed, { warmup: 6 });
    S.auto = auto;
    let done = null;
    for (let k = 0; k < steps; k++) { step(S); if (S.now.burning === 0) { done = (k + 1) * STEP_MIN; break; } }
    const sum = key => S.units.reduce((a, u) => a + u[key], 0);
    return { affected: S.now.affected, burned: S.now.burned, time: done, km: sum('travel'), used: sum('used'), saved: sum('saved'), history: S.history };
  }

  return { N, M, STEP_MIN, FUEL, FIRE, BURNED, OUT, WATER, BREAK, ENV0, PRESETS, FACTORS, LEVELS, TYPES, BASES, VILLAGES, STATUS, WARMUP, clamp, at, inside, chance,
    makeForest, weather, ignition, spread, newFire, copyFire, features, setModel, predict, riskMap, levelOf, makeSensors, makeFaults, newRun, look, step, ai, risk,
    park, recommend, assign, canAssign, zoneOf, dist, future, score, compareModes, trustAt, confidence, scenario, get model() { return model; } };
});
