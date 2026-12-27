// A picture of every diagram the app draws: for each row of docs/figures.csv,
// the row's address opened headless and the element that carries
// data-diagram="<id>" shot whole (node/render/screenshot.mjs, --clip). The Map
// view's Diagrams tab shows the pictures as a gallery.
//
// The images go to web-tools-private's thumbs/ (shot-store.mjs), since a
// diagram can show private data. The app is opened as a signed-in reader
// (SHOT_TOKEN) with the live API off (SHOT_LIVE_API empty), so a diagram that
// reads web-tools-private draws from the checkout beside this one.
//
// Writes thumbs/mehrlander/web-tools/diagrams/<id>.png and, beside them,
// diagram-shots.json, which the tab reads first:
//
//   { "<id>": { "file": "<id>.png", "w": 1052, "h": 640, "shot_at": "YYYY-MM-DD" } }
//   { "<id>": { ..., "phone": { "file": "<id>.phone.png", "w": 358, "h": 420 } } }   a diagram in PHONE
//   { "<id>": { "file": "", "why": "<why there is no picture>" } }
//
// THE RECIPE. A row's `view` is the whole recipe for most diagrams. RECIPES
// holds the rest by id: `query` where the diagram needs more of an address
// than the row gives, `act` for a tap the address cannot carry (JS run in the
// page before the shot), `page` where the app frames a page that has to be
// opened itself, `width` for another window, `live` where the diagram draws
// from files only the live GitHub API serves (shot when the run is started
// with SHOT_LIVE_API=proxy, kept as stored otherwise), and `why` where no
// headless run reaches the diagram, which leaves no picture and tells the tab
// what to say. A row whose `drawn` is no gets no picture and the reason that
// no view draws it. An address whose element does not appear is recorded with
// `why` as well, and the previous picture is removed, so the gallery never
// shows a picture of a diagram that has stopped drawing. A render that failed,
// or met GitHub's rate limit, never asked the page: the earlier picture and
// entry stay, and the run ends 1 with the failures listed.
//
// Not byte-deterministic, so no commit hook owns it: `npm run diagram-shots`,
// once per session at most, with `--only <id>[,<id>]` for some.

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { HUB, rowsOf, head, evalFrom, run, shotArgs, needHits, dayOf, whyNot } from './ui-recipes.mjs';
import { STORE_ROOT, requireStore } from './shot-store.mjs';

export const DIAGRAM_SHOTS = 'thumbs/mehrlander/web-tools/diagrams';

const { only: ONLY, jobs: JOBS } = shotArgs('diagram-shots');
const WIDTH = 1180, HEIGHT = 1000;
// A diagram whose row has phone=yes gets a second picture,
// <id>.phone.png, from a window this size.
const PHONE_WIDTH = 390, PHONE_HEIGHT = 844;

// Taps, as JS for the page. Each waits for what it tapped to draw.
const sleep = (ms) => `await new Promise((ok) => setTimeout(ok, ${ms}));`;
const tap = (sel, ms = 900) => `(async () => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.click(); ${sleep(ms)} return !!e; })()`;

// Run last, before the shot: hides what the window pins over the page (the
// FAB's launcher, the floor bar, a sticky header), which a shot of a tall
// element would otherwise catch lying across the diagram. Anything the
// diagram sits inside is kept. A rule in a stylesheet, since a component that
// binds its own style attribute writes over an inline one, and with no
// transition, since an element that transitions every property stays painted
// for the transition's length after it is hidden.
const clearChrome = (id) => `(() => { const d = document.querySelector('[data-diagram="${id}"]'); let n = 0;
  for (const e of document.querySelectorAll('body *')) { const p = getComputedStyle(e).position;
    if ((p === 'fixed' || p === 'sticky') && !(d && (e.contains(d) || d.contains(e)))) { e.setAttribute('data-shot-hide', ''); n++; } }
  const css = document.createElement('style');
  css.textContent = '[data-shot-hide], [data-shot-hide] * { visibility: hidden !important; transition: none !important; }';
  document.head.append(css);
  return n; })()`;

const NOT_DRAWN = 'No view draws it: its function has no caller in the app.';
// A tap on the first visible element whose Alpine click handler holds `call`,
// for a row a template draws with no attribute of its own to select by.
const tapCall = (call, ms = 1500) => `(async () => { const e = [...document.querySelectorAll('[\\@click]')].find(x => x.getAttribute('@click').includes(${JSON.stringify(call)}) && x.offsetParent); if (e) e.click(); ${sleep(ms)} return !!e; })()`;
const LIVE = 'It draws from session files the app reads through the live GitHub API, which a headless run keeps off unless it is started with SHOT_LIVE_API=proxy.';
const LIVE_ON = process.env.SHOT_LIVE_API === 'proxy';
const RECIPES = {
  // One box draws all three; a reader's last choice is kept, so each is tapped.
  'map-themes-ribbons': { act: tap('[data-theme-view="ribbons"]') },
  'map-themes-bars': { act: tap('[data-theme-view="bars"]') },
  'map-themes-dots': { act: tap('[data-theme-view="dots"]') },
  // The hub's folders: its tree is the one a headless run answers locally.
  // Its card's folder button is the one whose card names web-tools alone.
  'map-repos-radial': { act: `(async () => { const e = [...document.querySelectorAll('button[aria-pressed]')].find(x => (x.getAttribute('@click.stop') || '').includes('folderRepo') && /(^|\\n)\\s*web-tools\\s*(\\n|$)/.test(x.parentElement.parentElement.innerText)); if (e) e.click(); ${sleep(5000)} return !!e; })()` },
  // The toolbar's Parts of a registry opens the card, and the tabs' flow is
  // drawn for a picked tab.
  'map-registry-card': { act: tap('[data-at="registry-figure-toggle"]') },
  'floor-anatomy': { query: 'view=map&tab=anatomy&floortab=new' },
  'map-context-paths': { act: tap('[data-context-question]', 2500) },
  'viewer-xlsx-chart': { query: 'repo=mehrlander/web-tools&file=docs/examples/demonstration-charts.xlsx', wait: 12000 },
  // The app frames pages/repo-atlas.html, and a selector does not reach into
  // a frame, so the page itself is opened.
  'atlas-treemap': { page: 'pages/repo-atlas.html', query: 'repo=mehrlander/web-tools', wait: 12000 },
  // The app frames pages/inspection.html to show the file.
  'bakeoff-process': { page: 'pages/inspection.html', query: 'src=mehrlander/web-tools:pages/demos/inspection-bakeoff.json&how=1' },
  'viewer-tabular-histogram': { why: 'It is drawn inside the file viewer after a reader opens a delimited file, switches to Columns and picks a numeric column; no address holds those steps.' },
  // A phone-width window: a compact form is as wide as its tiles, not its pane.
  'program-figure-compact': { query: 'view=map&tab=lenovo', width: 400 },
  'program-figure-stages-compact': { query: 'view=map&tab=session-processing&lane=record', width: 400 },
  'session-series': { query: 'view=map&tab=session-processing', width: 400 },
  // The strip draws the parts beside the shown one too, and the shot takes the
  // first match: only the addressed part keeps the mark.
  'session-series-part': { act: `(() => { const e = [...document.querySelectorAll('[data-diagram="session-series-part"]')]; for (const x of e) if (x.dataset.seriesCard !== 'threads-3') delete x.dataset.diagram; return !!e.length; })()` },
  // The estate's repositories come from the config cache, a live read.
  'map-reach-routes': { live: true },
  'program-figure-lanes': { query: 'view=map&tab=lenovo' },
  'program-figure-stages': { query: 'view=map&tab=session-processing&lane=record' },
  // A skill's process is in the card of a picked skill.
  'map-skill-process': { query: 'view=map&tab=skills&skill=facets', wait: 11000 },
  // Four diagrams draw from files the app reads through the live GitHub API.
  // A run with SHOT_LIVE_API=proxy shoots them; any other run keeps the
  // picture the store has, or records LIVE where it has none.
  'usage-compactions-scatter': { live: true, act: tap('[data-at="usage-tab-compactions"]', 4000), wait: 40000 },
  // One long session's brief; the panel is in the tip its cost figure opens.
  'brief-cost-sparkline': { live: true, query: 'view=sessions&session=5bb7471f', wait: 40000 },
  'brief-cost-panel': { live: true, query: 'view=sessions&session=5bb7471f', act: tap('[data-fact-btn][data-at="cost"]', 2500), wait: 40000 },
  'sessions-topic-grid': { live: true, wait: 40000 },
};

requireStore('diagram-shots');
const OUT = path.join(STORE_ROOT, DIAGRAM_SHOTS);
const TMP = path.join(HUB, 'node/.preview/diagram-shots');
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });

const rows = rowsOf(path.join(HUB, 'docs/figures.csv'));
// The rows whose `phone` column says a phone shows a different drawing.
const PHONE = new Set(rows.filter(r => r.phone === 'yes').map(r => r.id));
const work = rows.filter(r => !ONLY.length || ONLY.includes(r.id));
needHits('diagram-shots', ONLY, o => rows.some(r => r.id === o), 'diagram in docs/figures.csv');
console.log(`${work.length} diagrams, ${JOBS} at a time`);

const store = path.join(OUT, 'diagram-shots.json');
const all = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};
const today = dayOf(), failed = [];
// A PNG's size, from its header.
const sizeOf = (png) => { const b = readFileSync(png); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

const shootOne = async (r) => {
  const rec = RECIPES[r.id] || {};
  const file = `${r.id}.png`, phoneFile = `${r.id}.phone.png`, dest = path.join(OUT, file);
  const none = (why) => { rmSync(dest, { force: true }); rmSync(path.join(OUT, phoneFile), { force: true }); return { file: '', why }; };
  if (r.drawn === 'no') return none(NOT_DRAWN);
  if (rec.why) return none(rec.why);
  if (rec.live && !LIVE_ON) return all[r.id]?.file && existsSync(dest) ? all[r.id] : none(LIVE);
  const query = (rec.query || r.view).replace(/^\?/, '');
  // One shot of the diagram in a window `width` wide, to `name` in the store:
  // its entry, 'gone' where the page answered without the diagram, or 'failed'.
  const shoot = async (name, width, height) => {
    const png = path.join(TMP, name), to = path.join(OUT, name);
    rmSync(png, { force: true });
    const a = ['node/render/screenshot.mjs', rec.page || 'app/index.html', '--query', query, '--width', String(width),
      '--height', String(height), '--wait', String(rec.wait || 9000), '--out', png,
      '--clip', `[data-diagram="${r.id}"]`];
    if (!rec.page && !process.env.UI_WORKTREE) a.push('--ref', head);
    a.push('--eval', `(async () => { ${rec.act ? 'await ' + rec.act + ';' : ''} ${clearChrome(r.id)}; return JSON.stringify({ limited: /API rate limit exceeded/.test(document.body.innerText) }); })()`);
    const env = rec.live ? { ...process.env, SHOT_LIVE_API: 'proxy', SHOT_SIBLINGS: 'none', SHOT_TOKEN: '1' }
      : { ...process.env, SHOT_LIVE_API: '', SHOT_TOKEN: '1' };
    let res = await run('node', a, HUB, env);
    if (!existsSync(png)) res = await run('node', a, HUB, env);
    if (!existsSync(png)) {
      const limited = evalFrom(res.out)?.limited;
      if (/^clip: none$/m.test(res.out) && !limited) { rmSync(to, { force: true }); return 'gone'; }
      failed.push(`${name}: ${limited ? "GitHub's rate limit" : whyNot(res)}`);
      return 'failed';
    }
    writeFileSync(to, readFileSync(png));
    return { file: name, ...sizeOf(to) };
  };
  const wide = await shoot(file, rec.width || WIDTH, rec.height || HEIGHT);
  if (wide === 'failed') return all[r.id] || { file: '', why: 'The headless run failed before it could look for the diagram.' };
  if (wide === 'gone') { rmSync(path.join(OUT, phoneFile), { force: true }); return { file: '', why: `The headless run found no diagram at ${r.view}.` }; }
  const out = { ...wide, shot_at: today };
  // The same diagram in a phone-width window, for one drawn differently there.
  if (PHONE.has(r.id)) { const ph = await shoot(phoneFile, PHONE_WIDTH, PHONE_HEIGHT); if (ph === 'failed' ? existsSync(path.join(OUT, phoneFile)) && all[r.id]?.phone : ph !== 'gone') out.phone = ph === 'failed' ? { shot_at: all[r.id].shot_at, ...all[r.id].phone } : ph; }
  else rmSync(path.join(OUT, phoneFile), { force: true });
  return out;
};

const queue = work.slice();
const worker = async () => {
  for (let r = queue.shift(); r; r = queue.shift()) {
    all[r.id] = await shootOne(r);
    console.log(`${r.id}: ${all[r.id].file ? `${all[r.id].w}x${all[r.id].h}` : 'no picture: ' + all[r.id].why}`);
  }
};
await Promise.all(Array.from({ length: JOBS }, worker));
// A picture whose row has gone is removed with its entry.
const ids = new Set(rows.map(r => r.id));
for (const k of Object.keys(all)) if (!ids.has(k)) { rmSync(path.join(OUT, `${k}.png`), { force: true }); rmSync(path.join(OUT, `${k}.phone.png`), { force: true }); delete all[k]; }
writeFileSync(store, JSON.stringify(Object.fromEntries(rows.filter(r => all[r.id]).map(r => [r.id, all[r.id]])), null, 1) + '\n');
const shown = Object.values(all).filter(x => x.file).length;
console.log(`${shown} pictures, ${Object.keys(all).length - shown} without, in ${path.relative(path.dirname(STORE_ROOT), store)}`);
if (failed.length) {
  console.log(`${failed.length} did not render, and what was there is kept:\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
