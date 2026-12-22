/* Page frame: sidebar, top bar, guided demo and start-up. */
const PAGES = [
  ['overview', 'layout-dashboard', 'Overview', 'The whole situation at a glance.', Overview],
  ['live-map', 'map', 'Live Fire Map', 'See where the fire is, where it may go and what every part of the forest looks like.', LiveMap],
  ['prediction', 'radar', 'AI Prediction', 'See which areas may catch fire next.', Prediction],
  ['risk', 'triangle-alert', 'Risk Analysis', 'Find the most dangerous parts of the forest and learn why.', Risk],
  ['blackout', 'wifi-off', 'Blackout Mode', 'See how IGNITRA keeps working when sensors fail.', Blackout],
  ['firefighters', 'truck', 'Firefighter Management', 'Send crews where they help most and follow their progress.', Crews],
  ['simulation', 'flame', 'Simulation', 'Run the fire forward in time and change the weather.', Simulation],
  ['reports', 'chart-column', 'Reports', 'Measure the damage, the effort and how much AI planning helps.', Reports]
];
const Logo = ({ s = 42 }) => html`<img src="logo.png" width=${s} height=${s} alt="" />`;

const TOUR = [
  ['overview', 'Start here', 'This is Tamil Nadu, with an example fire in Chennai. The six cards describe that fire. Any state and district in India can be opened.', () => { app.level = 'state'; app.state = 'Tamil Nadu'; }],
  ['live-map', 'Look closer', 'This is the fire in Chennai. Red is fire. The outlined orange area may burn within an hour. Click any square for details.', () => { app.level = 'place'; for (let i = 0; i < FL.M; i++) if (app.S.belief.state[i] === FL.FUEL && FL.ai(app.S).p60[i] > 0.5) { app.cell = [i >> 6, i & 63]; break; } }],
  ['prediction', 'See the next hour', 'Compare the fire now with the fire the AI expects. Below, its predictions are checked against what the simulated fire does next.', null],
  ['risk', 'Understand the danger', 'Every area has a score out of 100. “Why is this area at risk?” explains it in plain words.', null],
  ['blackout', 'Break the sensors', 'Half the sensors have just failed. Watch the grey gaps fill in, then compare the result with and without AI.', () => { if (!app.S.blackout) toggleBlackout(); }],
  ['firefighters', 'Send the crews', 'The AI has suggested where each crew helps most. We have sent them and started the clock.', () => { FL.recommend(app.S, app.S.belief.state, FL.ai(app.S).p60).forEach(x => FL.assign(x.u, x.s.r, x.s.c)); app.S.auto = 'smart'; play(true); }],
  ['simulation', 'Change the weather', 'Wind, direction, temperature and plant moisture at the fire are at the top. Change any of them and see what happens.', null],
  ['reports', 'Measure the result', 'The final page compares ordinary dispatch with AI planning over 60 simulated fires.', () => play(false)]
];

function useRoute() {
  const read = () => { const h = location.hash.slice(1); return PAGES.some(p => p[0] === h) ? h : 'overview'; };
  const [r, set] = useState(read);
  useEffect(() => { const f = () => { set(read()); app.picking = false; scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
class Guard extends React.Component { // one broken page must never blank the site
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e) { console.error(e); }
  render() { return this.state.bad ? html`<${Card} title="This page could not be shown"><p class="mb-4">Reset the simulation to continue.</p><${Btn} kind="go" onClick=${() => { useDemo(); this.setState({ bad: false }); }}>Reset<//><//>` : this.props.children; }
}
function App() {
  useApp();
  const id = useRoute(), page = PAGES.find(p => p[0] === id), S = app.S, [menu, setMenu] = useState(false), [tour, setTour] = useState(-1), Page = page[4];
  useEffect(() => { setMenu(false); }, [id]);
  useEffect(() => { const f = e => { if (e.key === 'Escape') setMenu(false); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const step = k => { if (k >= TOUR.length) { setTour(-1); go('overview'); return; } setTour(k); go(TOUR[k][0]); if (TOUR[k][3]) TOUR[k][3](); bump(); };
  return html`<div class="shell">
    <a href=${'#' + id} class="skip" onClick=${e => { e.preventDefault(); document.getElementById('main').focus(); }}>Skip to content</a>
    ${menu && html`<div class="shade" onClick=${() => setMenu(false)}></div>`}
    <aside class=${'side ' + (menu ? 'open' : '')}><a class="brand" href="#overview"><${Logo} /><span>IGNITRA</span></a>
      <nav aria-label="Main">${PAGES.map(([k, ic, t]) => html`<a key=${k} href=${'#' + k} aria-current=${id === k ? 'page' : undefined} onClick=${() => setMenu(false)}><${Icon} n=${ic} /><span>${t}</span>${k === 'blackout' && S.blackout && html`<i class="live-dot"></i>`}</a>`)}</nav>
      <div class="side-foot"><${Btn} icon="play" class="w-full" onClick=${() => { app.run = app.runs.get(byName('Chennai').id); reset(); step(0); }}>Guided demo<//><p><${Icon} n="database" s=${16} /><span>${app.source === 'backend' ? 'Predictions from the Python backend' : 'Predictions from the built-in AI model. Works offline.'}</span></p></div></aside>
    <div class="body"><header class="top"><button class="menu-btn" aria-label="Open menu" aria-expanded=${menu} onClick=${() => setMenu(!menu)}><${Icon} n=${menu ? 'x' : 'menu'} s=${22} /></button>
        <div class="top-t"><span class="lg:hidden"><${Logo} s=${30} /></span><div class="text-lg font-semibold truncate">${page[2]}</div></div>
        <div class="top-r">${S.blackout && html`<a href="#blackout" class="mode"><${Icon} n="wifi-off" s=${16} /><span>Blackout</span></a>`}<span class="time" title="Simulated time"><${Icon} n="clock" s=${16} />${clock(S.fire.t)}</span>
          <${Btn} kind=${app.running ? 'hot' : 'go'} icon=${app.running ? 'pause' : 'play'} onClick=${() => play(!app.running)}>${app.running ? 'Pause' : 'Start'}<//></div></header>
      <p class="demo-line"><${Icon} n="database" s=${16} /><span>${app.data === 'demo' ? html`<b>Demonstration data.</b> The India and state maps are real. The fires, forests, weather and sensors are simulated, not real measurements.` : html`<b>Forest data from ${app.dataName}.</b> The fire, crews and sensor faults are simulated.`}</span></p>
      <main id="main" tabindex="-1">${id !== 'overview' && html`<div class="page-h"><h1>${page[2]}</h1><p>${page[3]}</p></div>`}${id === 'overview' ? '' : html`<${PlaceBar} />`}<${Guard} key=${id}><${Page} /><//></main>
      <footer>IGNITRA is a hackathon demonstration. Do not use it to make decisions in a real fire.</footer></div>
    ${tour >= 0 && html`<div class="tour" role="dialog" aria-label="Guided demo"><div class="flex-1"><b>${TOUR[tour][1]}</b><p>${TOUR[tour][2]}</p></div><div class="tour-b"><span class="note">${tour + 1} of ${TOUR.length}</span><${Btn} onClick=${() => setTour(-1)}>Close<//><${Btn} kind="go" onClick=${() => step(tour + 1)}>${tour === TOUR.length - 1 ? 'Finish' : 'Next'}<//></div></div>`}
    ${app.toast && html`<div class=${'toast ' + (tour >= 0 ? 'up' : '')} role="status">${app.toast}</div>`}</div>`;
}

function start(saved) {
  ['Chennai', 'Nilgiris', 'Uttara Kannada', 'Chandrapur', 'Mayurbhanj', 'Nainital'].forEach(n => { const p = byName(n); if (p) addRun(p); });
  if (saved && PLACES[saved.place]) openPlace(saved.place, true);
  if (saved && saved.env && ['temp', 'moist', 'wind', 'dir'].every(k => Number.isFinite(saved.env[k]))) setEnv(saved.env);
  const root = document.getElementById('root'); root.textContent = '';
  ReactDOM.createRoot(root).render(html`<${App} />`);
  findBackend();
}
if (window.claude?.hot) { window.claude.hot.snapshot?.(() => ({ env: app.S && app.S.env, place: app.run && app.place.id })); }
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
