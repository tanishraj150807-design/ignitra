/* Small building blocks used on every page. */
const Icon = ({ n, s = 20, class: c = '' }) => html`<svg class=${'shrink-0 ' + c} viewBox="0 0 24 24" width=${s} height=${s} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[n] || '' }}></svg>`;

function Tip({ t }) { // the "?" next to an unfamiliar word
  const [at, setAt] = useState(null), ref = useRef();
  const open = () => { const b = ref.current.getBoundingClientRect(), w = Math.min(270, innerWidth - 24); setAt({ left: FL.clamp(b.left + b.width / 2 - w / 2, 12, innerWidth - w - 12), width: w, ...(b.top > 150 ? { bottom: innerHeight - b.top + 8 } : { top: b.bottom + 8 }) }); };
  const close = () => setAt(null);
  useEffect(() => { if (!at) return; addEventListener('scroll', close, true); return () => removeEventListener('scroll', close, true); }, [at]);
  return html`<span class="inline-flex align-middle"><button ref=${ref} type="button" class="tip-btn" aria-label=${'What is this? ' + t} onMouseEnter=${open} onMouseLeave=${close} onFocus=${open} onBlur=${close} onClick=${open}><${Icon} n="circle-help" s=${16} /></button>
    ${at && ReactDOM.createPortal(html`<div class="tip" role="tooltip" style=${at}>${t}</div>`, document.body)}</span>`;
}
const Card = ({ title, tip, note, right, class: c = '', children }) => html`<section class=${'card ' + c}>
  ${title && html`<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-4"><div><h2 class="h2">${title}${tip && html` <${Tip} t=${tip} />`}</h2>${note && html`<p class="note">${note}</p>`}</div>${right}</div>`}
  ${children}</section>`;
const Btn = ({ icon, kind = 'plain', children, ...p }) => html`<button type="button" ...${p} class=${`btn btn-${kind} ${p.class || ''}`}>${icon && html`<${Icon} n=${icon} s=${18} />`}${children}</button>`;
const Tabs = ({ items, value, onChange, label }) => html`<div class="tabs" role="group" aria-label=${label}>${items.map(([k, t]) => html`<button type="button" key=${k} aria-pressed=${value === k} onClick=${() => onChange(k)}>${t}</button>`)}</div>`;
const Check = ({ id, on, set, children }) => html`<label class="check" for=${id}><input id=${id} type="checkbox" checked=${on} onChange=${e => set(e.target.checked)} /><span>${children}</span></label>`;
const Stat = ({ label, value, unit, note, tone = 'ink', tip }) => html`<div class="stat"><div class="stat-l">${label}${tip && html` <${Tip} t=${tip} />`}</div><div class=${'stat-v text-' + tone}>${value}${unit && html`<small> ${unit}</small>`}</div>${note && html`<div class="note">${note}</div>`}</div>`;
const Bar = ({ value, max = 100, tone = 'leaf' }) => html`<div class="bar"><i class=${'bg-' + tone} style=${{ width: FL.clamp(100 * value / max, 0, 100) + '%' }}></i></div>`;
const Badge = ({ tone, children }) => html`<span class=${'badge badge-' + tone}>${children}</span>`;
const LEVEL_TONE = ['critical', 'ember', 'sun', 'leaf'];
const pct = v => Math.round(v) + '%';

const KEYS = { live: ['fire', 'high', 'medium', 'safe', 'unknown'], done: ['burned', 'out', 'brk', 'water'] };
const KEY_NAME = { fire: 'Active fire', high: 'High risk', medium: 'Medium risk', safe: 'Safe', unknown: 'Unknown', burned: 'Burned out', out: 'Put out', brk: 'Firebreak', water: 'Water', critical: 'Critical risk', next: 'Fire likely in 60 min', chance: 'Fire likely', maybe: 'Fire possible', bad: 'Unreliable sensor', low: 'Low risk', forest: 'Forest' };
const KEY_BG = { ...COLOR, next: COLOR.high, chance: COLOR.high, maybe: COLOR.medium, bad: 'repeating-linear-gradient(135deg,#f7d13d 0 2px,#8d8458 2px 6px)', low: COLOR.safe, forest: '#2e6034' };
const Legend = ({ k }) => html`<ul class="legend">${(app.look === 'forest' && k.includes('safe') ? ['fire', 'forest', ...k.filter(x => !['fire', 'high', 'medium', 'safe'].includes(x))] : k).map(x => html`<li key=${x}><i class=${x === 'next' || x === 'chance' ? 'ring' : ''} style=${{ background: KEY_BG[x] }}></i>${KEY_NAME[x]}</li>`)}</ul>`;

function CellInfo({ cell }) {
  const S = app.S;
  if (!cell) return html`<div class="empty"><${Icon} n="crosshair" s=${26} /><p>Click any square on the map to see its temperature, moisture, vegetation and fire chance.</p></div>`;
  const i = FL.at(cell[0], cell[1]), p = FL.ai(S), known = S.view.known[i], s = S.belief.state[i], cls = cellClass(S, i, S.belief.state, p.p60, FL.risk(S).score);
  const fuel = s === FL.FUEL, tone = { fire: 'fire', high: 'ember', medium: 'sun', safe: 'leaf' }[cls] || 'stone';
  const rows = [
    ['thermometer', 'Temperature', S.view.temp[i].toFixed(1) + ' °C'],
    ['droplets', 'Moisture', S.view.moist[i].toFixed(0) + '%', 'How damp the leaves and grass are. Under about 15% they catch fire easily.'],
    ['trees', 'Vegetation density', S.f.veg[i].toFixed(0) + '%', 'How much of the ground is covered by plants that can burn.'],
    ['flame', 'Fire chance, 30 min', fuel ? pct(100 * p.p30[i]) : cls === 'fire' ? 'Burning now' : 'Cannot burn'],
    ['flame', 'Fire chance, 60 min', fuel ? pct(100 * p.p60[i]) : cls === 'fire' ? 'Burning now' : 'Cannot burn']
  ];
  return html`<div><div class="flex items-center justify-between gap-3 mb-3"><div><div class="text-xl font-semibold">Row ${cell[0] + 1}, column ${cell[1] + 1}</div><div class="note">${place(...cell)}, 100 m × 100 m</div></div><${Badge} tone=${tone}>${CLASS_NAME[cls]}<//></div>
    <dl class="rows">${rows.map(([ic, a, b, t]) => html`<div key=${a}><dt><${Icon} n=${ic} s=${18} class="text-mute" />${a}${t && html`<${Tip} t=${t} />`}</dt><dd>${b}</dd></div>`)}</dl>
    <p class=${'mt-3 text-sm ' + (known === 1 ? 'text-mute' : 'text-sun')}>${known === 1 ? 'Based on a working sensor.' : `${known === 0 ? 'The sensor here is offline' : 'The sensor here cannot be trusted'}. These values are AI estimates, about ${pct(100 * FL.trustAt(S, i))} sure.`}</p></div>`;
}

const RC = Recharts, AX = { stroke: '#5f7896', tick: { fill: '#a9bbd1', fontSize: 13 }, tickLine: false };
const TT = { contentStyle: { background: '#0a1524', border: '1px solid #35507a', borderRadius: 10, color: '#eaf1fa' }, labelStyle: { color: '#eaf1fa', fontWeight: 600 }, itemStyle: { color: '#eaf1fa' }, cursor: { fill: 'rgba(255,255,255,.05)', stroke: '#5f7896' } };
const Chart = ({ h = 240, label, children }) => html`<div role="img" aria-label=${label} style=${{ height: h }}><${RC.ResponsiveContainer} width="100%" height="100%">${children}<//></div>`;
const Leg = props => html`<div class="legend justify-start mb-2">${props.items.map(([c, t]) => html`<span key=${t} class="inline-flex items-center gap-2"><i style=${{ background: c }}></i>${t}</span>`)}</div>`;

/* Find any district by name */
function PlaceSearch({ id }) {
  const [q, setQ] = useState(''), [hi, setHi] = useState(0), [on, setOn] = useState(false), t = q.trim().toLowerCase();
  const list = useMemo(() => { if (!t) return []; const alias = Object.entries(ALSO).filter(([a]) => a.toLowerCase().startsWith(t)).map(([a, n]) => ({ ...byName(n), a })).filter(p => p.n);
    const hit = PLACES.filter(p => p.n.toLowerCase().includes(t)).sort((a, b) => (b.n.toLowerCase().startsWith(t) - a.n.toLowerCase().startsWith(t)) || a.n.localeCompare(b.n)), st = PLACES.filter(p => p.s.toLowerCase().startsWith(t));
    const seen = new Set(); return [...alias, ...hit, ...st].filter(p => !seen.has(p.id) && seen.add(p.id)).slice(0, 8); }, [t]);
  const pick = p => { setQ(''); setOn(false); openPlace(p.id); document.activeElement && document.activeElement.blur(); };
  const key = e => { if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(hi + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(hi - 1, 0)); } else if (e.key === 'Enter' && list[hi]) pick(list[hi]); else if (e.key === 'Escape') setOn(false); };
  return html`<div class="search"><${Icon} n="search" s=${18} /><input id=${id} type="text" role="combobox" aria-expanded=${on && !!t} aria-controls=${id + '-list'} aria-label="Search for a district or city" autocomplete="off" placeholder="Search a district, e.g. Chennai" value=${q} onInput=${e => { setQ(e.target.value); setHi(0); setOn(true); }} onChange=${() => {}} onFocus=${() => setOn(true)} onBlur=${() => setTimeout(() => setOn(false), 150)} onKeyDown=${key} />
    ${on && t && html`<ul id=${id + '-list'} role="listbox">${list.length ? list.map((p, k) => html`<li key=${p.id} role="option" aria-selected=${k === hi} onMouseDown=${e => { e.preventDefault(); pick(p); }} onMouseEnter=${() => setHi(k)}><b>${p.a ? `${p.a} (${p.n})` : p.n}</b><span>${p.s}</span></li>`) : html`<li class="none">No district found. Check the spelling.</li>`}</ul>`}</div>`;
}
const MapTabs = () => html`<${Tabs} label="Map" value=${app.level} onChange=${v => { app.level = v; bump(); }} items=${[['india', 'India'], ['state', 'State map'], ['place', 'Fire close-up']]} />`;
const MapHead = () => html`<div class="flex flex-wrap items-center gap-2 mb-3"><${MapTabs} />${app.level !== 'place' && html`<select id="state-pick" class="field flex-1 min-w-[170px]" aria-label="Choose a state" value=${app.level === 'state' ? app.state : ''} onChange=${e => e.target.value && openState(e.target.value)}><option value="">Choose a state</option>${STATES.map(s => html`<option key=${s}>${s}</option>`)}</select>`}</div>`;
function PlaceBar() {
  const p = app.place, n = app.S.now;
  return html`<div class="place-bar"><div class="flex items-center gap-2.5"><${Icon} n="map-pin" s=${22} class=${n.burning ? 'text-fire2' : 'text-leaf2'} /><span><b class="text-lg">${p.n}</b>, ${p.s}</span></div>
    <span class="note">${n.burning ? `${n.burning} hectares burning` : 'No active fire'}</span><${PlaceSearch} id="place-search" /></div>`;
}
function FireList() {
  return html`<ul class="fires">${[...app.runs.values()].map(r => html`<li key=${r.place.id}><button type="button" aria-pressed=${r === app.run} onClick=${() => openPlace(r.place.id)}><${Icon} n=${r.S.now.burning ? 'flame' : 'check'} s=${18} class=${r.S.now.burning ? 'text-fire2' : 'text-leaf2'} /><span class="flex-1"><b>${r.place.n}</b><span class="note block">${r.place.s}</span><span class="fire-now">${r.S.now.burning ? html`<span><b>${r.S.now.burning} ha</b> burning</span>` : 'Fire is out'}<i></i>${r.S.now.contained}% contained</span></span></button></li>`)}</ul>`;
}
const DIRS = [[315, 'NW'], [0, 'N'], [45, 'NE'], [270, 'W'], null, [90, 'E'], [225, 'SW'], [180, 'S'], [135, 'SE']];
function Conditions() { // what the weather is at the fire, and controls to change it
  const S = app.S, e = S.env, f = fireWeather(S), p = FL.ai(S).p60, thr = FL.model.threshold;
  let likely = 0; for (let i = 0; i < FL.M; i++) if (S.belief.state[i] === FL.FUEL && p[i] >= thr) likely++;
  const word = (v, a) => a.find(x => v < x[0])[1], set = (k, v, lo, hi) => setEnv({ [k]: FL.clamp(v, lo, hi) });
  const near = Math.round(e.dir / 45) * 45 % 360, items = [
    ['wind', 'wind', 'Wind speed', 'km/h', 0, 60, 2, word(e.wind, [[10, 'Light. Fire moves slowly.'], [25, 'Moderate. Fire moves steadily.'], [40, 'Strong. Fire moves fast.'], [999, 'Very strong. Fire is hard to stop.']]), null],
    ['temp', 'thermometer', 'Temperature', '°C', 10, 48, 1, word(e.temp, [[25, 'Mild. Plants dry slowly.'], [35, 'Warm. Plants are drying.'], [40, 'Hot. Plants dry quickly.'], [999, 'Extreme heat. Plants dry very fast.']]), f && `${f.temp.toFixed(1)} °C at the fire`],
    ['moist', 'droplets', 'Plant moisture', '%', 3, 40, 1, word(e.moist, [[8, 'Very dry. Catches fire at once.'], [15, 'Dry. Catches fire easily.'], [25, 'Damp. Fire slows down.'], [999, 'Wet. Fire struggles to spread.']]), f && `${f.moist.toFixed(0)}% at the fire`]];
  const cur = FL.PRESETS.find(q => ['temp', 'moist', 'wind'].every(k => q.env[k] === e[k])), env0 = app.run.env0, home = ['temp', 'moist', 'wind', 'dir'].every(k => env0[k] === e[k]);
  return html`<${Card} title=${f ? `Conditions at the fire in ${app.place.n}` : `No fire is burning in ${app.place.n}`} note=${f ? 'Change any value and the map updates straight away.' : 'Reset the simulation, or press “Start a new fire” and click the map.'}>
    <div class="flex flex-wrap gap-2 mb-4"><button type="button" class="chip" aria-pressed=${home} onClick=${() => setEnv(env0)}>Starting weather</button>${FL.PRESETS.map(q => html`<button type="button" key=${q.id} class="chip" title=${q.note} aria-pressed=${!home && cur === q} onClick=${() => setEnv({ temp: q.env.temp, moist: q.env.moist, wind: q.env.wind })}>${q.name}</button>`)}</div>
    <div class="cond">
      ${[items[0], 'dir', items[1], items[2]].map(x => x === 'dir' ? html`<div key="dir"><div class="cond-l"><${Icon} n="compass" s=${20} />Wind blows to</div><div class="flex items-center gap-4"><div class="flex-1"><div class="cond-v capitalize">${toward(e.dir)}</div><div class="note mt-1">The fire spreads mostly this way.</div></div>
          <div class="dial" role="group" aria-label="Direction the wind blows to">${DIRS.map((d, k) => d ? html`<button type="button" key=${k} aria-label=${'Wind blows to the ' + toward(d[0])} aria-pressed=${near === d[0]} onClick=${() => setEnv({ dir: d[0] })}>${d[1]}</button>` : html`<svg key="c" viewBox="0 0 24 24" width="28" height="28" style=${{ transform: `rotate(${e.dir}deg)` }} aria-hidden="true"><path d="M12 2l6 9h-4v11h-4V11H6z" fill="#ff8c1f" /></svg>`)}</div></div></div>`
        : (([k, ic, name, unit, lo, hi, st, say, at]) => html`<div key=${k}><div class="cond-l"><${Icon} n=${ic} s=${20} />${name}</div><div class="flex items-center gap-2"><div class="cond-v flex-1">${e[k]}<small> ${unit}</small></div><button type="button" class="step" aria-label=${'Lower ' + name.toLowerCase()} disabled=${e[k] <= lo} onClick=${() => set(k, e[k] - st, lo, hi)}><${Icon} n="minus" /></button><button type="button" class="step" aria-label=${'Raise ' + name.toLowerCase()} disabled=${e[k] >= hi} onClick=${() => set(k, e[k] + st, lo, hi)}><${Icon} n="plus" /></button></div>
          <div class="slider"><input id=${'s-' + k} type="range" aria-label=${name} min=${lo} max=${hi} value=${e[k]} onInput=${ev => set(k, +ev.target.value, lo, hi)} onChange=${() => {}} style=${{ '--p': 100 * (e[k] - lo) / (hi - lo) + '%' }} /></div><div class="note">${say}${at ? ` It is ${at}.` : ''}</div></div>`)(x))}</div>
    ${f && html`<p class="cond-sum"><${Icon} n="radar" s=${22} class="text-ember" /><span>${likely ? html`With this weather, about <b>${likely} more hectares</b> may burn in the next hour, spreading mostly to the <b>${toward(e.dir)}</b>.` : html`With this weather, the AI expects <b>almost no new fire</b> in the next hour.`}</span></p>`}<//>`;
}
