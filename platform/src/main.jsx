import React, { useEffect, useState, useSyncExternalStore } from 'react';
import CountUp from 'react-countup';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { Radar } from 'react-chartjs-2';
import { Chart, RadialLinearScale, PointElement, LineElement, Filler, Tooltip } from 'chart.js';
import { Accordion, Alert, Badge, Button, Card, Container, Form, Nav, Navbar, ProgressBar, Tab, Tabs } from 'react-bootstrap';
import { ArrowRight, ArrowUpRight, BookOpen, Crosshair, FlagTriangleRight, Moon, Shirt, Sun, Target } from 'lucide-react';
import 'bootstrap/dist/css/bootstrap.min.css';
import '@fontsource-variable/reddit-sans';
import './style.css';
import archive from './examples.json';
import { fieldGroups } from './fields.js';
import { checkBundle, predictKick } from '../model/predict.mjs';

const course = 'https://github.com/Soni-KR/penalty-kick-ml-learning-path';
const competition = 'https://www.kaggle.com/competitions/penalty-kick-outcome-prediction-challenge';
const percent = value => (100 * value).toFixed(1) + '%';
Chart.register(RadialLinearScale, PointElement, LineElement, Filler, Tooltip);
const axes = [
  ['player_last5_scored_percent', 'Kicker form', 'Penalties scored in the kicker’s last five.', 1],
  ['strong_foot_usage', 'Strong foot', 'Recorded strong-foot usage.', 100],
  ['goalkeeper_last5_saved_percent', 'Keeper form', 'Penalties saved by the opposing keeper in their last five.', 1],
  ['weak_foot_usage', 'Weak foot', 'Recorded weak-foot usage.', 100],
];
function profileValues(row) {
  return axes.map(([key,,,scale]) => {
    const raw = row?.[key];
    const value = Number(raw) * scale;
    return raw == null || raw === '' || !Number.isFinite(value) || value < 0 || value > 100 ? null : Math.round(value * 10) / 10;
  });
}
const radarOptions = (dark, tooltipLabel) => ({
  responsive: true, maintainAspectRatio: false, animation: false,
  plugins: { tooltip: { callbacks: { label: tooltipLabel } } },
  scales: { r: { min: 0, max: 100, angleLines: { color: dark ? '#5a7063' : '#c2d1cb' }, grid: { color: dark ? '#5a7063' : '#c2d1cb' },
    pointLabels: { color: dark ? '#e5f0e8' : '#314532', font: { family: '"Reddit Sans Variable", sans-serif', size: 13, weight: 600 } },
    ticks: { stepSize: 25, showLabelBackdrop: false, color: dark ? '#b7cabb' : '#465745', font: { size: 11 } } } },
});
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const watchMotion = notify => {
  motion.addEventListener('change', notify);
  return () => motion.removeEventListener('change', notify);
};
const views = [
  {id:'dashboard', label:'Dashboard'}, {id:'lab', label:'Prediction lab'},
  {id:'tactics', label:'Tactical analysis', description:'Compare the kicker and keeper on the player radar.', Icon:Crosshair},
  {id:'notes', label:'Model notes', description:'Understand the probabilities and decision rules.', Icon:BookOpen},
];
const currentView = () => views.find(v => '#' + v.id === window.location.hash)?.id ?? 'dashboard';
const mark = import.meta.env.BASE_URL + 'penaltykick.svg';
const pesLabels = ['KICK', 'STR', 'SAVE', 'WEAK', 'GAP', 'FOOT'];
const gapAxes = [
  ['skill_gap','Form gap','Kicker scoring rate minus keeper save rate, in percentage points.'],
  ['foot_advantage','Foot advantage','Strong-foot usage minus weak-foot usage, in percentage points.'],
];
const gapValue = (a,b) => a == null || b == null ? null : Math.round((a-b)*10)/10;
const profileAxes = [...axes, ...gapAxes];
function formatStat(value, index) {
  if (value == null) return 'Unknown';
  if (index < axes.length) return value + '%';
  return (value > 0 ? '+' : '') + value + ' pp';
}
// Negative gaps must fit on a radial axis. The table and tooltip retain their original units.
const chartScores = (raw,gaps) => [...raw,...gaps.map(n => n == null ? null : (n+100)/2)];
const hexBands = {id:'hexBands', beforeDraw(chart) {
  const {ctx,scales:{r}} = chart;
  ctx.save();
  for (const [level,fill] of [[100,'#756388'],[66.67,'#685678'],[33.33,'#79698a']]) {
    ctx.beginPath();
    pesLabels.forEach((_,i) => {
      const {x,y} = r.getPointPositionForValue(i,level);
      if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    });
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  }
  ctx.restore();
}};
const figures = [
  ['0.95581', 'Private leaderboard', 'Balanced-batch submission'],
  ['0.94394', 'Public leaderboard', 'Same submission, different split'],
  ['20,000', 'Training kicks', 'Labeled competition examples'],
  ['0.47', 'Single-kick cutoff', 'Chosen on training data'],
];

// Only the page is application code; interactive controls are existing React Bootstrap components.
function App() {
  const reduceMotion = useSyncExternalStore(watchMotion, () => motion.matches);
  const [dark, setDark] = useState(() => document.documentElement.dataset.bsTheme === 'dark');
  function toggleTheme() {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.bsTheme = next;
    try { localStorage.setItem('penaltykick-theme', next); } catch { /* Works for this session. */ }
    setDark(!dark);
  }
  const [view, setView] = useState(currentView);
  useEffect(() => {
    function navigate() { setView(currentView()); setMenu(false); }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    document.title = views.find(v => v.id === view).label + ' · PenaltyKick Lab';
    document.getElementById('content').focus({preventScroll:true});
    window.scrollTo(0, 0);
  }, [view]);
  const [mode, setMode] = useState('custom');
  const [bundle, setBundle] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [record, setRecord] = useState({});
  const [prediction, setPrediction] = useState(null);
  const [problem, setProblem] = useState('');
  const [exampleId, setExampleId] = useState(24298);
  const [rule, setRule] = useState('single');
  const [menu, setMenu] = useState(false);
  const sample = archive.examples.find(row => row.id === exampleId);
  const replay = mode === 'replay';
  const [compare, setCompare] = useState(false);
  const [profileView, setProfileView] = useState('radar');
  const values = profileValues(replay ? sample.profile : record);
  const median = profileValues(bundle?.defaults);
  const gaps = [gapValue(values[0],values[2]),gapValue(values[1],values[3])];
  const medianGaps = gapAxes.map(([key],i) => {
    const center = bundle?.numbers.find(item => item.name === key)?.center;
    return center == null ? null : Math.round(center*(i === 1 ? 100 : 1)*10)/10;
  });
  const showMedian = compare && Boolean(bundle);
  const selectedStats = [...values, ...gaps].map(formatStat);
  const medianStats = [...median, ...medianGaps].map(formatStat);
  const selectedPlot = chartScores(values, gaps);
  const medianPlot = chartScores(median, medianGaps);
  const tooltipLabel = item => item.dataset.label + ': ' + (item.datasetIndex === 0 ? selectedStats : medianStats)[item.dataIndex];
  const current = replay
    ? { probability: sample.probability, cutoff: rule === 'single' ? archive.trainingCutoff : archive.archiveCutoff }
    : prediction;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    fetch(import.meta.env.BASE_URL + 'model/penalty-model.json', { signal: controller.signal })
      .then(response => { if (!response.ok) throw Error(); return response.json(); })
      .then(model => {
        checkBundle(model);
        setBundle(model); setRecord(model.defaults);
      })
      .catch(error => { if (error.name !== 'AbortError') setLoadError(true); });
    return () => controller.abort();
  }, [retry]);

  function change(key, value) {
    setRecord(previous => ({ ...previous, [key]: value }));
    setPrediction(null); setProblem('');
  }
  function analyze(event) {
    event.preventDefault();
    if (!bundle) return;
    try {
      const raw = Object.fromEntries(fieldGroups.flatMap(group => group.fields.map(field => {
        const value = record[field.key];
        return [field.key, value == null || value === '' ? null : field.options ? value : Number(value)];
      })));
      setPrediction(predictKick(bundle, raw)); setProblem('');
    } catch { setPrediction(null); setProblem('Check the values and try again.'); }
  }

  return <>
    {/* Report the four named views separately even though navigation uses URL hashes. */}
    {import.meta.env.PROD && <Analytics route={'/' + view} path={'/' + view} />}
    <a className="skip" href="#content" onClick={e => {e.preventDefault(); document.getElementById("content").focus();}}>Skip to content</a>
    <Navbar as="header" expand="lg" expanded={menu} onToggle={setMenu} className="masthead">
      <Container className="rail">
        <Navbar.Brand href="#dashboard" className="wordmark"><img src={mark} width="34" height="34" alt=""/> PenaltyKick <span>Lab</span></Navbar.Brand>
        <Button variant="link" className="theme-toggle" onClick={toggleTheme} aria-label="Dark mode" aria-pressed={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
          {dark ? <Sun size={19} aria-hidden="true"/> : <Moon size={19} aria-hidden="true"/>}
        </Button>
        <Navbar.Toggle aria-controls="site-nav" aria-label="Toggle navigation" />
        <Navbar.Collapse id="site-nav">
          <Nav className="ms-auto align-items-md-center">
            {views.map(({id,label}) => <Nav.Link key={id} href={'#' + id} active={view === id}
              aria-current={view === id ? 'page' : undefined} onClick={() => setMenu(false)}>{label}</Nav.Link>)}
            <Button variant="outline-light" className="guide-link" href={course}><BookOpen size={16} aria-hidden="true"/> Learning path <ArrowUpRight size={15} aria-hidden="true"/></Button>
          </Nav>
        </Navbar.Collapse>
      </Container>
    </Navbar>

    <main id="content" tabIndex={-1}>
      {view === 'dashboard' && <section className="dash section">
        <Container className="rail">
          <p className="overline"><span className="rule"/> DATALEADERS 2.0</p>
          <h1>Matchday <span className="ink-mark">dashboard</span></h1>
          <p className="intro">Predict a penalty, scout the matchup, or explore how the model works.</p>
          <div className="dash-tools">
            <a className="tool-hit" href="#lab"><div className="featured-tool">
              <img className="featured-photo" src={import.meta.env.BASE_URL + 'match-photo.jpg'} alt="" />
              <div className="tw:relative"><span className="tool-kicker">01 / PREDICT</span>
                <h2>Prediction lab</h2><p>Set the match conditions and call the kick.</p>
                <span className="tool-open">Open lab <ArrowRight size={17} aria-hidden="true"/></span>
              </div>
            </div></a>
            <div className="other-tools">{views.slice(2).map(({id,label,description,Icon}) =>
              <a key={id} className="tool-hit" href={'#' + id}><Card className="dash-link">
                <span className="tool-icon"><Icon size={23} aria-hidden="true"/></span>
                <div><h2>{label}</h2><p>{description}</p></div><ArrowRight size={18} aria-hidden="true"/>
              </Card></a>)}</div>
          </div>
          <div className="snapshot-header"><div><h2 className="snapshot-title">Competition snapshot</h2>
            <small>From the DataLeaders 2.0 Penalty Kick Outcome Prediction Challenge.</small></div>
            <a className="dataset-link" href={competition + '/data'}>View dataset on Kaggle <ArrowUpRight size={16} aria-hidden="true"/></a></div>
          <dl className="stats">{figures.map(([number,label,detail]) =>
            <div key={label}><dt>{label}</dt><dd><span className="visually-hidden">{number}</span>
              <span aria-hidden="true">{reduceMotion ? number : <CountUp end={Number(number.replaceAll(',', ''))}
                decimals={number.split('.')[1]?.length ?? 0} separator="," duration={1.25} enableScrollSpy scrollSpyOnce />}</span>
            </dd><small>{detail}</small></div>)}</dl>
        </Container>
      </section>}

      {view === 'lab' && <section id="lab" className="section lab" aria-labelledby="lab-title">
        <Container className="rail">
          <p className="overline"><Crosshair size={15} aria-hidden="true"/> 01 / INTERACTIVE</p>
          <h1 id="lab-title"><span className="ink-mark">Prediction</span> lab</h1>
          <p className="intro">Build a kick of your own, or see what the model called on a competition example.</p>
          <div className="lab-grid">
            <Card className="input-card">
              <Tabs activeKey={mode} onSelect={key => setMode(key)} id="kick-mode" mountOnEnter>
                <Tab eventKey="custom" title="Custom kick">
                  {loadError ? <Alert variant="secondary" className="m-3">The fitted model couldn’t load. <Button variant="link" onClick={() => setRetry(n => n + 1)}>Retry</Button> or <Button variant="link" onClick={() => setMode('replay')}>open saved examples</Button>.</Alert> :
                    !bundle ? <p role="status" className="p-3">Loading the fitted model…</p> :
                    <Form onSubmit={analyze} className="lab-form">
                      <p className="instructions">Start from typical training values. Change a value, then run the model.</p>
                      {fieldGroups.map((group, index) => {
                        const controls = <div className="field-grid">{group.fields.map(field =>
                          <Form.Group key={field.key} controlId={'kick-' + field.key}>
                            <Form.Label>{field.label}</Form.Label>
                            {field.options ? <Form.Select value={record[field.key] ?? ''} onChange={e => change(field.key, e.target.value)}>
                              <option value="">Unknown</option>{field.options.map(o => <option key={o}>{o}</option>)}</Form.Select>
                              : <Form.Control type="number" step={field.step ?? 'any'} min={field.min} max={field.max}
                                placeholder="Unknown" value={record[field.key] ?? ''} onChange={e => change(field.key, e.target.value)}
                                aria-describedby={field.hint ? field.key + '-hint' : undefined}/>}
                            {field.hint && <Form.Text id={field.key + '-hint'}>{field.hint}</Form.Text>}
                          </Form.Group>)}</div>;
                        return index === 0 ? <fieldset key={group.title}><legend>{group.title}</legend>{controls}</fieldset>
                          : <Accordion key={group.title} flush><Accordion.Item eventKey="show">
                            <Accordion.Header>{group.title}</Accordion.Header><Accordion.Body>{controls}</Accordion.Body>
                          </Accordion.Item></Accordion>;
                      })}
                      {problem && <Alert variant="danger">{problem}</Alert>}
                      <div className="form-actions"><Button type="submit" variant="success">Analyze kick <ArrowRight size={17} aria-hidden="true"/></Button>
                        <Button variant="link" type="button" onClick={() => { setRecord(bundle.defaults); setPrediction(null); setProblem(''); }}>Reset values</Button></div>
                    </Form>}
                </Tab>
                <Tab eventKey="replay" title="Saved examples">
                  <div className="lab-form">
                    <Form.Group controlId="example"><Form.Label>Choose a competition kick</Form.Label>
                      <Form.Select value={exampleId} onChange={e => setExampleId(Number(e.target.value))}>
                        {archive.examples.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                      </Form.Select></Form.Group>
                    <dl className="facts">{sample.facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
                    <Form.Group controlId="rule"><Form.Label>Decision rule</Form.Label>
                      <Form.Select value={rule} onChange={e => setRule(e.target.value)}>
                        <option value="single">Single kick · training cutoff</option>
                        <option value="batch">Competition replay · top half of the original batch</option>
                      </Form.Select></Form.Group>
                    <p className="instructions mt-3">This replays a saved probability, not a known result. Switching rules can change the call without changing the probability.</p>
                  </div>
                </Tab>
              </Tabs>
            </Card>
            <Card className="output-card">
              <Card.Body>
                <div className="output-top"><span className="overline"><Target size={16} aria-hidden="true"/> MODEL READOUT</span>
                <Badge>{replay ? 'SAVED REPLAY' : 'SINGLE KICK'}</Badge></div>
                <div className="pitch" aria-hidden="true"><div/></div>
                <div role="status" aria-live="polite" aria-atomic="true">
                  <p className="result-label">Estimated goal probability</p>
                  <div className="probability">{current ? percent(current.probability) : '—'}</div>
                  <ProgressBar now={current ? current.probability * 100 : 0} aria-label="Estimated goal probability"/>
                  <div className="call"><span>{current ? (current.probability >= current.cutoff ? 'Predicted goal' : 'Predicted miss') : 'Awaiting a kick'}</span>
                    {current && <small>Cutoff {percent(current.cutoff)}</small>}</div>
                </div>
                <p className="output-note">{!current ? 'Your prediction appears here after you analyze the kick.' :
                  replay && rule === 'batch' ? 'This cutoff belongs to the original 6,000-kick batch. It is not a rule for new individual kicks.' :
                  'A score at or above the training cutoff is called a goal. This is an estimate, not a match result.'}</p>
              </Card.Body>
            </Card>
          </div>
        </Container>
      </section>}
      {view === 'tactics' && <section id="tactics" className="section tactics" aria-labelledby="tactics-title"><Container className="rail">
        <p className="overline"><Crosshair size={16} aria-hidden="true"/> 02 / MATCHUP SCOUTING</p>
        <h1 id="tactics-title">Tactical <span className="ink-mark">analysis</span></h1>
        <p className="intro">See the same six stats three ways: four percentages and two differences in percentage points (pp). None is the chance of scoring.</p>
        <Card><Card.Body className="scout-grid">
          <div className="scout-chart">
            <p className="overline">PLAYER PROFILE / SIX STATS</p>
            <h3>{replay ? sample.title : 'Your custom kick'}</h3>
            <div role="group" aria-label="Profile illustration" className="profile-views">
              {[['radar','Radar'],['card','FIFA-style card'],['map','PES-style map']].map(([id,label]) =>
                <Button key={id} variant="outline-light" size="sm" aria-pressed={profileView === id} onClick={() => setProfileView(id)}>{label}</Button>)}
            </div>
            {profileView === 'radar' && <><div className="radar-frame"><Radar aria-label="Six-axis penalty matchup radar. Exact values are listed alongside." role="img" options={radarOptions(dark, tooltipLabel)}
              data={{labels: profileAxes.map(axis => axis[1]), datasets: [
                {label:'Selected kick', data: selectedPlot, borderColor:dark ? '#98e4a5' : '#197045', backgroundColor:'#55ad632b', pointBackgroundColor:dark ? '#98e4a5' : '#197045', pointRadius:4, borderWidth:2, fill: values.every(v => v !== null), spanGaps:false},
                ...(showMedian ? [{label:'Training median', data:medianPlot, borderColor:dark ? '#edc58f' : '#7e5724', borderDash:[5,4], pointStyle:'rect', pointRadius:3, borderWidth:2, fill:false}] : [])
              ]}} /></div>
            <p className="scout-legend">● Selected kick {showMedian && <span> ┄ Training median</span>}</p>
            <p className="instructions">For form gap and foot advantage, the middle ring (50) means zero. Negative gaps sit inside it; positive gaps sit outside.</p></>}
            {profileView === 'card' && <div className="collector-card">
              <div className="collector-head"><span>PKL / MATCH EDITION</span><img src={mark} alt="" width="27" height="27"/></div>
              <Shirt className="collector-shirt" size={74} strokeWidth={1.25} aria-hidden="true"/>
              <strong className="collector-title">{replay ? sample.title : 'Custom matchup'}</strong>
              <dl className="collector-values">{profileAxes.map(([,label],i) => <div key={label}><dt>{label}</dt>
                <dd>{selectedStats[i]}{showMedian && <small>Median {medianStats[i]}</small>}</dd></div>)}</dl>
            </div>}
            {profileView === 'map' && <figure className="attribute-map">
              <div className="pes-hex"><Radar role="img" aria-label="Six-axis PES-style matchup hexagon. Exact values follow in the stats list." plugins={[hexBands]}
                options={{responsive:true,maintainAspectRatio:false,animation:false,layout:{padding:14},
                  scales:{r:{min:0,max:100,ticks:{display:false},grid:{display:false},angleLines:{display:false},pointLabels:{color:'#f9f1ff',padding:8,font:{size:14,weight:650}}}},
                  plugins:{tooltip:{callbacks:{label:tooltipLabel}}}}}
                data={{labels:pesLabels,datasets:[
                  {label:'Selected kick',data:selectedPlot,borderColor:'#66e2be',backgroundColor:'#49caa55c',pointRadius:2,borderWidth:2.5,fill:values.every(n=>n!=null),spanGaps:false},
                  ...(showMedian?[{label:'Training median',data:medianPlot,borderColor:'#ffe2a4',borderDash:[6,4],pointRadius:0,borderWidth:2,fill:false}]:[])
                ]}}/></div>
              <figcaption>Teal: selected kick.{showMedian && ' Dashed gold: training median.'} For GAP and FOOT, halfway out is zero; farther out means a more positive gap.</figcaption>
            </figure>}
          </div>
          <div className="scout-details"><Form.Group controlId="scout-kick"><Form.Label>Scout a kick</Form.Label>
            <Form.Select value={replay ? sample.id : 'custom'} onChange={e => {
              if (e.target.value === 'custom') setMode('custom');
              else { setExampleId(Number(e.target.value)); setMode('replay'); }
            }}><option value="custom">Your custom kick</option>{archive.examples.map(kick => <option key={kick.id} value={kick.id}>{kick.title}</option>)}</Form.Select></Form.Group>
            <Form.Check id="profile-compare" type="switch" className="my-3" disabled={!bundle} checked={showMedian} onChange={e => setCompare(e.target.checked)} label="Compare with training medians" />
            <dl className="scout-stats">{profileAxes.map(([,label,description],i) => <div key={label}><dt>{profileView === 'map' && pesLabels[i]+' · '}{label}<small>{description}</small></dt>
              <dd>{selectedStats[i]}{showMedian && <small>Median {medianStats[i]}</small>}</dd></div>)}</dl>
            <p className="instructions">Foot usage is recorded separately for each foot. These are inputs, not skill grades or a goal prediction.</p>
            <a href="#lab" className="text-action">{replay ? 'See this prediction' : 'Edit this kick'} <ArrowRight size={16} aria-hidden="true"/></a>
          </div>
        </Card.Body></Card>
      </Container></section>}
      {view === 'notes' && <section id="notes" className="section notes" aria-labelledby="notes-title"><Container className="rail">
        <p className="overline"><FlagTriangleRight size={16} aria-hidden="true"/> 03 / FIELD NOTES</p>
        <h1 id="notes-title">Behind the <span className="ink-mark">call</span></h1>
        <div className="notes-grid">
          <article><span className="index">01 / INPUT</span><h3>Read the situation</h3><p>Recent kicker and keeper form, the scoreline and match conditions describe each kick. The model learned from competition data, not match footage.</p></article>
          <article><span className="index">02 / ESTIMATE</span><h3>Score the kick</h3><p>CatBoost combines decision trees to estimate the chance of scoring. For a new kick, the app makes a goal call at 47% or above.</p></article>
          <article><span className="index">03 / COMPETITION</span><h3>Rank the batch</h3><p>The 0.95581 private score came from predicting goals for the top half of 6,000 ranked kicks. It is a leaderboard score, not 95.581% accuracy on new kicks.</p></article>
        </div>
        <div className="resources"><Button href={course + '/blob/main/notebooks/16_Complete_ML_Pipeline.ipynb'} variant="outline-light"><BookOpen size={16} aria-hidden="true"/> Read the pipeline <ArrowUpRight size={15} aria-hidden="true"/></Button>
          <a className="text-action" href={competition}>Kaggle challenge <ArrowUpRight size={16} aria-hidden="true"/></a></div>
      </Container></section>}
    </main>
    <footer><Container className="rail"><span><img src={mark} width="24" height="24" alt=""/> PenaltyKick Lab</span>
      {view === 'dashboard' && <small><a href={import.meta.env.BASE_URL + 'image-credit.html'}>Image credit</a></small>}</Container></footer>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
