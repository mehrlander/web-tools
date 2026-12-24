// Where each Map tab's opening diagram sits in the window, with no live read.
//
// For each tab named in MAP_TABS (comma-separated; default every tab whose
// `opener` cell in docs/map-tabs.csv is filled), opens the tab and prints one
// line: whether the diagram the registry names as its opener drew, and its
// top, height and bottom in px against the limit, the top of the floor panel's header.
//
// The render it belongs to spends none of the GitHub allowance. Two switches
// of node/render/screenshot.mjs do that, and this scenario refuses to run
// without them:
//   SHOT_TOKEN=1        opens the app as a signed-in reader with a stand-in
//                       token, so a tab that reads web-tools-private draws
//                       from the sibling checkout (node/render/cdn.mjs)
//   SHOT_NO_LIVE_API=1  answers every other api.github.com read with a local
//                       404, logged as `api off <path>` and counted as
//                       `blocked` on the run's render-api line
// A tab that needs data neither answers (a pull request's files, a search, a
// branch other than a sibling checkout's) draws its empty or error state, and
// its line here reads drew=no.
//
// Each tab is reached by navigation (goMap) from the tab before it, as a
// reader arrives, so start the run on a tab that is not in the list (npm run
// map-openers starts on Policy). An opener that did not draw, or that ends
// below the limit, is also named on a `map-opener: NOT DRAWN` or
// `map-opener: PAST THE FLOOR HEADER` line at the end of the run, and with
// MAP_STRICT=1 the run then fails. An opening diagram has to end above the
// floor panel's header (docs/fab.md) on a phone's first screen, 390 by 844 px
// (inquiry diagram-kit-o08dnw, Decisions, 2026-12-24). The header is fixed to
// the window's foot, and its top is read from the page;
// .github/workflows/map-openers.yml runs this in
// strict mode on a pull request that can change one.
//
// A tab is measured once its opener's box has held still for MAP_SETTLE ms
// (default 700), or given up on after MAP_WAIT ms (default 8000).
//
// NEEDS_REGISTRY names the openers that draw only from web-tools-private.
// Where no checkout of it sits beside this one, as on the CI runner, those are
// reported as `drew=skipped` and named on a `map-opener: NOT MEASURED` line,
// which a GitHub run also puts in its summary, and strict mode holds the
// rest. Run it beside a web-tools-private checkout to hold them all.
//
// Every tab in strict mode, then a list of tabs:
//   npm run map-openers
//   MAP_TABS=lenovo,set,anatomy npm run map-openers
// The screenshot the run saves is of the last tab measured. Add --ref <branch>
// to measure a branch's committed tree.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { siblingRoot } from '../cdn.mjs';

const WAIT = +(process.env.MAP_WAIT || 8000), SETTLE = +(process.env.MAP_SETTLE || 700);
const NEEDS_REGISTRY = new Set(['connections', 'coverage', 'lenovo', 'records', 'session-processing', 'scheduled', 'zoning']);

// docs/map-tabs.csv, read just far enough for the tab and opener columns.
function openers() {
  const rows = [];
  let row = [], cell = '', q = false;
  for (const ch of readFileSync('docs/map-tabs.csv', 'utf8')) {
    if (q) { if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') { q = true; if (cell) cell += '"'; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  const [head, ...body] = rows, t = head.indexOf('tab'), o = head.indexOf('opener');
  return new Map(body.filter(r => r[o]).map(r => [r[t], r[o]]));
}

export default async function (page, { repoRoot }) {
  if (!process.env.SHOT_TOKEN || !process.env.SHOT_NO_LIVE_API)
    throw new Error('map-openers-measure: set SHOT_TOKEN=1 and SHOT_NO_LIVE_API=1, so the run reads nothing live');
  const reg = openers();
  const tabs = (process.env.MAP_TABS || [...reg.keys()].join(',')).split(',').map(s => s.trim()).filter(Boolean);
  await page.waitForFunction(() => window.__app?.goMap, null, { timeout: 30000 });
  const registry = !(process.env.SHOT_SIBLINGS != null && !process.env.SHOT_SIBLINGS.split(',').includes('web-tools-private'))
    && existsSync(siblingRoot(repoRoot, 'web-tools-private') + '/.git');
  const bar = () => page.evaluate(() => {
    const r = document.querySelector('[data-fab-bottom-head]')?.getBoundingClientRect();
    return r?.height && r.top < innerHeight ? Math.round(r.top) : 0;
  });
  let limit = 0;
  for (const start = Date.now(); !(limit = await bar()) && Date.now() - start < 15000;) await page.waitForTimeout(100);
  if (!limit) throw new Error("map-openers-measure: the floor panel's header ([data-fab-bottom-head]) did not draw, so there is no limit to measure against");
  const missing = [], past = [], skipped = [];
  for (const tab of tabs) {
    const id = reg.get(tab) || '';
    await page.evaluate(t => {
      window.scrollTo(0, 0);
      document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; });
      window.__app.goMap(t);
    }, tab);
    const read = () => page.evaluate(id => {
      const el = [...document.querySelectorAll('[data-diagram]')].find(e => {
        const r = e.getBoundingClientRect();
        return e.getAttribute('data-diagram') === id && r.width > 0 && r.height > 0;
      });
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), height: Math.round(r.height), bottom: Math.round(r.bottom) } : null;
    }, id);
    let m = null, since = Date.now();
    for (const start = Date.now(); Date.now() - start < WAIT;) {
      const now = await read();
      if (JSON.stringify(now) !== JSON.stringify(m)) { m = now; since = Date.now(); }
      else if (m && Date.now() - since >= SETTLE) break;
      await page.waitForTimeout(100);
    }
    const skip = !m && !registry && NEEDS_REGISTRY.has(tab);
    if (skip) skipped.push(tab);
    if (!m && !skip) missing.push(tab + (id ? ' (' + id + ')' : ' (no opener in the registry)'));
    if (m && m.bottom > limit) past.push(`${tab} (${id}, ends at ${m.bottom}, the floor header starts at ${limit} px)`);
    console.log(`map-opener: tab=${tab} opener=${id || '-'} drew=${m ? 'yes' : skip ? 'skipped' : 'no'}`
      + (m ? ` top=${m.top} height=${m.height} bottom=${m.bottom} limit=${limit} fits=${m.bottom <= limit ? 'yes' : 'no'}` : ''));
  }
  if (skipped.length) {
    const line = `NOT MEASURED ${skipped.length} of ${tabs.length}: ${skipped.join(', ')}. These diagrams draw only from web-tools-private, which has no checkout here. This run says nothing about whether they fit; run \`npm run map-openers\` beside a checkout to measure them.`;
    console.log('map-opener: ' + line);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n');
  }
  if (missing.length) console.log(`map-opener: NOT DRAWN ${missing.length} of ${tabs.length}: ${missing.join(', ')}`);
  if (past.length) console.log(`map-opener: PAST THE FLOOR HEADER ${past.length} of ${tabs.length}: ${past.join(', ')}`);
  if (process.env.MAP_STRICT && missing.length + past.length)
    throw new Error(`map-openers-measure: ${missing.length} opener(s) did not draw, ${past.length} end past the floor panel's header: ${[...missing, ...past].join(', ')}. The rule is in docs/diagrams.md, "A Map tab's opening diagram".`);
}
