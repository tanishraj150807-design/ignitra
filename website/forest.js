/* Draws the fire area as an aerial picture of a forest: trees, river, villages, burnt ground, flames and smoke. */
const FS = 1536, FU = FS / 64; // picture size, and pixels per map square
const sheetOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; };

const TREES = (() => { // twelve tree tops seen from above, light from the upper left
  const tones = [[38, 84, 44], [46, 96, 48], [30, 72, 42], [58, 106, 50], [74, 112, 48], [34, 78, 50], [88, 118, 52], [42, 90, 40], [28, 66, 38], [64, 100, 44], [108, 118, 56], [50, 88, 52]];
  return tones.map((t, k) => {
    const c = sheetOf(48), g = c.getContext('2d'), rnd = q => FL.chance(77, k, q);
    g.fillStyle = 'rgba(8,18,10,.42)'; g.beginPath(); g.ellipse(28, 29, 16, 14, 0.7, 0, 7); g.fill();
    const blob = (x, y, r, m) => { g.fillStyle = `rgb(${t.map(v => Math.min(255, v * m) | 0)})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    blob(22, 22, 13, 0.62);
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + rnd(i); blob(22 + Math.cos(a) * 9, 22 + Math.sin(a) * 9, 5.5 + 2 * rnd(i + 20), 0.7 + 0.1 * rnd(i + 40)); }
    for (let i = 0; i < 9; i++) blob(20 + 12 * (rnd(i + 60) - 0.5), 20 + 12 * (rnd(i + 80) - 0.5), 4.2, 0.95 + 0.18 * rnd(i + 90));
    for (let i = 0; i < 5; i++) blob(17 + 8 * (rnd(i + 100) - 0.5), 17 + 8 * (rnd(i + 110) - 0.5), 2.8, 1.32);
    return c;
  });
})();

let pic = null, picFor = null;
function forestPicture(f) {
  if (picFor === f) return pic;
  const live = sheetOf(FS), burnt = sheetOf(FS), g = live.getContext('2d'), b = burnt.getContext('2d');
  const small = sheetOf(64), sg = small.getContext('2d'), im = sg.createImageData(64, 64), veg = soften(f.veg);
  for (let i = 0; i < FL.M; i++) { // ground: dry grass where plants are thin, green floor where they are thick
    const v = FL.clamp(veg[i] / 85, 0, 1), n = 0.93 + 0.14 * FL.chance(5, 1, i), k = i * 4;
    im.data[k] = (158 - 104 * v) * n; im.data[k + 1] = (142 - 58 * v) * n; im.data[k + 2] = (90 - 42 * v) * n; im.data[k + 3] = 255;
  }
  sg.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, FS, FS);
  // paths from the stations to the villages
  const at = p => [(p.c + 0.5) * FU, (p.r + 0.5) * FU], road = (x, y, bend) => { const [ax, ay] = at(x), [bx, by] = at(y); g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2 + bend, (ay + by) / 2 + bend * 0.6, bx, by); };
  const roads = [[FL.BASES[0], FL.VILLAGES[0], 90], [FL.BASES[1], FL.VILLAGES[1], -80], [FL.VILLAGES[0], FL.VILLAGES[1], 130]];
  // water with a pale bank
  const wet = soften(f.water), wc = sheetOf(512), wg = wc.getContext('2d'), wi = wg.createImageData(512, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const r = FL.clamp(y / 8 - 0.44, 0, 62.99), c = FL.clamp(x / 8 - 0.44, 0, 62.99), i = (r | 0) * 64 + (c | 0), a = r % 1, d = c % 1, w = (wet[i] * (1 - d) + wet[i + 1] * d) * (1 - a) + (wet[i + 64] * (1 - d) + wet[i + 65] * d) * a, k = (y * 512 + x) * 4;
    if (w < 0.24) continue;
    const deep = FL.clamp((w - 0.3) * 1.8, 0, 1), q = w < 0.3 ? [176, 160, 116] : [54 - 26 * deep, 112 - 32 * deep, 128 - 20 * deep];
    wi.data[k] = q[0]; wi.data[k + 1] = q[1]; wi.data[k + 2] = q[2]; wi.data[k + 3] = w < 0.27 ? 170 : 255;
  }
  wg.putImageData(wi, 0, 0); g.drawImage(wc, 0, 0, FS, FS);
  g.lineCap = 'round';
  for (const [x, y, bend] of roads) { road(x, y, bend); g.strokeStyle = 'rgba(60,48,30,.55)'; g.lineWidth = 9; g.stroke(); road(x, y, bend); g.strokeStyle = '#b79c70'; g.lineWidth = 6; g.stroke(); }
  const probe = sheetOf(FS / 4).getContext('2d', { willReadFrequently: true }); probe.scale(0.25, 0.25); // keep trees off the paths
  for (const [x, y, bend] of roads) { const [ax, ay] = at(x), [bx, by] = at(y); probe.beginPath(); probe.moveTo(ax, ay); probe.quadraticCurveTo((ax + bx) / 2 + bend, (ay + by) / 2 + bend * 0.6, bx, by); probe.lineWidth = 20; probe.stroke(); }
  const path = probe.getImageData(0, 0, FS / 4, FS / 4).data, homes = [...FL.VILLAGES, ...FL.BASES];
  b.drawImage(live, 0, 0); b.fillStyle = 'rgba(26,20,17,.86)'; b.fillRect(0, 0, FS, FS);
  for (let r = 0; r < 64; r++) for (let q = 0; q < 6; q++) for (let c = 0; c < 64; c++) {
    const i = FL.at(r, c), h = k => FL.chance(41 + q, k, i);
    if (h(1) * 92 > f.veg[i] + 4) continue;
    const x = (c + h(2)) * FU, y = (r + (q + h(3)) / 6) * FU, rr = Math.min(63, y / FU | 0), cc = Math.min(63, x / FU | 0);
    if (wet[FL.at(rr, cc)] > 0.2 || path[((Math.min(FS - 1, y) >> 2) * (FS / 4) + (Math.min(FS - 1, x) >> 2)) * 4 + 3] > 40 || homes.some(p => Math.hypot(p.r + 0.5 - y / FU, p.c + 0.5 - x / FU) < 1.9)) continue;
    const s = 15 + 11 * h(4) + f.veg[i] * 0.07, dry = f.veg[i] < 35 ? [4, 6, 9, 10] : null, t = dry ? dry[h(5) * 4 | 0] : h(5) * 12 | 0;
    g.drawImage(TREES[t], x - s / 2, y - s / 2, s, s);
    if (q < 3) { b.strokeStyle = h(6) > 0.5 ? '#0c0a09' : '#4b433d'; b.lineWidth = 1.6; b.beginPath(); b.moveTo(x, y); b.lineTo(x + 4 + 4 * h(7), y + 3 + 3 * h(8)); b.stroke(); }
  }
  for (let i = 0; i < 2600; i++) { b.fillStyle = FL.chance(9, 1, i) > 0.5 ? 'rgba(150,142,134,.28)' : 'rgba(0,0,0,.4)'; b.beginPath(); b.arc(FS * FL.chance(9, 2, i), FS * FL.chance(9, 3, i), 2 + 6 * FL.chance(9, 4, i), 0, 7); b.fill(); }
  // hills: light and shade
  for (let i = 0; i < FL.M; i++) { const r = i >> 6, c = i & 63, e = f.elev, d = e[FL.at(r, Math.min(63, c + 1))] - e[FL.at(r, Math.max(0, c - 1))] + e[FL.at(Math.min(63, r + 1), c)] - e[FL.at(Math.max(0, r - 1), c)], k = i * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = d > 0 ? 255 : 0; im.data[k + 3] = Math.min(95, Math.abs(d) * 0.75); }
  sg.putImageData(im, 0, 0); g.globalCompositeOperation = 'soft-light'; g.drawImage(small, 0, 0, FS, FS); g.globalCompositeOperation = 'source-over';
  // houses
  homes.forEach((p, n) => { const [x, y] = at(p), base = n > 1; for (let k = 0; k < (base ? 3 : 7); k++) { const a = k * 2.4 + n, d = base ? 9 + k * 5 : 6 + k * 4.4, hx = x + Math.cos(a) * d, hy = y + Math.sin(a) * d; g.save(); g.translate(hx, hy); g.rotate(a * 1.3); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-5, -3, 15, 11); g.fillStyle = base ? '#c9d2da' : ['#a8553a', '#b8683f', '#8f4a36'][k % 3]; g.fillRect(-7, -5, 14, 10); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-7, -5, 14, 5); g.restore(); } });
  b.drawImage(wc, 0, 0, FS, FS);
  pic = { live, burnt }; picFor = f; return pic;
}

function drawScene(g, S, kind, opt, P, state) { // called with 14 units per map square
  const A = forestPicture(S.f), known = S.view.known, hid = i => (opt.hide || kind === 'sensors') && known[i] !== 1, thr = FL.model.threshold, key = opt.key || 'p60';
  g.globalAlpha = 1; g.imageSmoothingQuality = 'high'; g.drawImage(A.live, 0, 0, SIZE, SIZE);
  const patch = (test, rad) => { g.beginPath(); let n = 0; for (let i = 0; i < FL.M; i++) if (test(i)) { const x = ((i & 63) + 0.5) * PX, y = ((i >> 6) + 0.5) * PX, r = rad * PX * (0.86 + 0.3 * FL.chance(6, 6, i)); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); n++; } return n; };
  const is = (...k) => i => k.includes(state[i]) && !hid(i);
  if (patch(is(FL.BURNED, FL.OUT, FL.FIRE), 0.86)) { g.save(); g.clip(); g.drawImage(A.burnt, 0, 0, SIZE, SIZE); g.restore(); }
  if (patch(is(FL.OUT), 0.7)) { g.fillStyle = 'rgba(120,160,205,.38)'; g.fill(); }
  if (patch(is(FL.BREAK), 0.74)) { g.fillStyle = '#b98a5e'; g.fill(); }
  if (kind === 'chance') { g.fillStyle = 'rgba(6,16,26,.3)'; g.fillRect(0, 0, SIZE, SIZE); }
  const likely = i => state[i] === FL.FUEL && !hid(i) && P[key][i] >= thr;
  if (kind === 'chance') { g.fillStyle = COLOR.medium; for (let i = 0; i < FL.M; i++) if (state[i] === FL.FUEL && P[key][i] >= 0.05 && P[key][i] < thr) { g.globalAlpha = 0.22 + P[key][i]; g.fillRect((i & 63) * PX, (i >> 6) * PX, PX, PX); } g.globalAlpha = 1; }
  if (kind === 'chance' || opt.next) { // where fire is expected: orange area with one clear outline
    g.fillStyle = COLOR.high; for (let i = 0; i < FL.M; i++) if (likely(i)) { g.globalAlpha = 0.3 + 0.4 * P[key][i]; g.fillRect((i & 63) * PX, (i >> 6) * PX, PX, PX); } g.globalAlpha = 1;
    const lit = i => likely(i) || is(FL.FIRE, FL.BURNED, FL.OUT)(i); g.beginPath();
    for (let r = 0; r < 64; r++) for (let c = 0; c < 64; c++) { if (!likely(FL.at(r, c))) continue; const x = c * PX, y = r * PX, out = (a, b) => !FL.inside(a, b) || !lit(FL.at(a, b));
      if (out(r - 1, c)) { g.moveTo(x, y); g.lineTo(x + PX, y); } if (out(r + 1, c)) { g.moveTo(x, y + PX); g.lineTo(x + PX, y + PX); } if (out(r, c - 1)) { g.moveTo(x, y); g.lineTo(x, y + PX); } if (out(r, c + 1)) { g.moveTo(x + PX, y); g.lineTo(x + PX, y + PX); } }
    g.lineCap = 'round'; g.strokeStyle = 'rgba(40,16,0,.55)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#fff3df'; g.lineWidth = 2.4; g.stroke();
  }
  if (patch(is(FL.FIRE), 0.72)) { g.fillStyle = 'rgba(214,40,12,.82)'; g.fill(); patch(is(FL.FIRE), 0.42); g.fillStyle = '#ff9a2b'; g.fill(); }
  if (opt.hide || kind === 'sensors') { // no trusted sensor: covered by grey haze
    const t = tint.getContext('2d'), im = t.createImageData(64, 64), a = new Float32Array(FL.M); for (let i = 0; i < FL.M; i++) a[i] = known[i] === 1 ? 0 : 1; const s = soften(a);
    for (let i = 0; i < FL.M; i++) { const y = kind === 'sensors' && known[i] === 2, k = i * 4; im.data[k] = y ? 196 : 138; im.data[k + 1] = y ? 176 : 148; im.data[k + 2] = y ? 92 : 164; im.data[k + 3] = 255 * s[i] * (y ? 0.6 : 0.84); }
    t.putImageData(im, 0, 0); g.drawImage(tint, 0, 0, SIZE, SIZE);
    if (kind === 'sensors') { g.globalAlpha = 0.75; g.strokeStyle = '#f7d13d'; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i < FL.M; i++) if (known[i] === 2) { const x = (i & 63) * PX, y = (i >> 6) * PX; g.moveTo(x, y + PX); g.lineTo(x + PX, y); } g.stroke(); g.globalAlpha = 1; }
  }
  g.globalAlpha = 0.22; g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); for (let k = 16; k < 64; k += 16) { g.moveTo(k * PX, 0); g.lineTo(k * PX, SIZE); g.moveTo(0, k * PX); g.lineTo(SIZE, k * PX); } g.stroke(); g.globalAlpha = 1;
}

/* Moving flames and smoke */
const PUFF = (() => { const c = sheetOf(64), g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(226,224,220,.75)'); q.addColorStop(0.5, 'rgba(190,188,186,.38)'); q.addColorStop(1, 'rgba(170,170,172,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return c; })();
const GLOW = (() => { const c = sheetOf(64), g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, 'rgba(255,150,40,.6)'); q.addColorStop(1, 'rgba(255,70,10,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return c; })();
const FLAME = (() => { const c = sheetOf(40, 60), g = c.getContext('2d'); for (const [s, col] of [[1, '#e8330f'], [0.74, '#ff8a1c'], [0.44, '#ffe07a']]) { g.save(); g.translate(20, 58); g.scale(s, s); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-22, -2, -20, -24, -8, -34); g.bezierCurveTo(-7, -26, -3, -24, -2, -30); g.bezierCurveTo(0, -42, 2, -48, 4, -56); g.bezierCurveTo(8, -42, 20, -30, 17, -14); g.bezierCurveTo(15, -4, 8, 0, 0, 0); g.fill(); g.restore(); } return c; })();
function drawFx(cv, S, opt, kind, time) {
  const g = cv.getContext('2d'), u = cv.width / 64, state = opt.state || S.belief.state, src = [];
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < FL.M; i++) if (state[i] === FL.FIRE && !((opt.hide || kind === 'sensors') && S.view.known[i] !== 1)) src.push(i);
  if (!src.length) return;
  const skip = Math.max(1, Math.ceil(src.length / 170));
  for (let k = 0; k < src.length; k += skip) { const i = src[k]; g.drawImage(GLOW, ((i & 63) - 1.2) * u, ((i >> 6) - 1.2) * u, 3.4 * u, 3.4 * u); }
  for (let k = 0; k < src.length; k += skip) { const i = src[k], f = 0.75 + 0.25 * Math.sin(time * 9 + i * 1.7) + 0.12 * Math.sin(time * 17 + i), h = 1.75 * u * f, w = 1.15 * u, x = ((i & 63) + 0.5 + 0.12 * Math.sin(time * 6 + i)) * u, y = ((i >> 6) + 0.95) * u; g.drawImage(FLAME, x - w / 2, y - h, w, h); }
  const a = S.env.dir * Math.PI / 180, go = 5 + S.env.wind / 4, n = Math.min(70, 14 + src.length);
  for (let k = 0; k < n; k++) { const i = src[Math.floor(FL.chance(8, 1, k) * src.length)], life = (time * 0.09 + FL.chance(8, 2, k)) % 1, d = life * go, side = (FL.chance(8, 3, k) - 0.5) * 4 * life, x = (i & 63) + 0.5 + Math.sin(a) * d + Math.cos(a) * side, y = (i >> 6) - Math.cos(a) * d + Math.sin(a) * side, r = 1.2 + life * 4.2; g.globalAlpha = 0.5 * (1 - life) * Math.min(1, life * 7); g.drawImage(PUFF, (x - r) * u, (y - r) * u, 2 * r * u, 2 * r * u); }
  g.globalAlpha = 1;
}
