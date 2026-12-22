// Where each Map tab's opening diagram sits in the window, with no live read.
//
// For each tab named in MAP_TABS (comma-separated; default every tab whose
// `opener` cell in docs/map-tabs.csv is filled), opens the tab and prints one
// line: whether the diagram the registry names as its opener drew, and its
// top, height and bottom in px against the window's height.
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
// reader arrives, so start the run on a tab that is not in the list. An
// opener that did not draw is also named on a `map-opener: NOT DRAWN` line at
// the end of the run, and with MAP_STRICT=1 the run then fails.
//
// One tab, then a list, at a phone's size:
//   MAP_TABS=anatomy SHOT_TOKEN=1 SHOT_NO_LIVE_API=1 npm run shot -- app/index.html \
//     --query "view=map" --width 390 --height 844 --touch \
//     --script node/render/scenarios/map-openers-measure.mjs
//   MAP_TABS=lenovo,set,anatomy SHOT_TOKEN=1 SHOT_NO_LIVE_API=1 npm run shot -- ...
// The screenshot the run saves is of the last tab measured. Add --ref <branch>
// to measure a branch's committed tree.
import { readFileSync } from 'node:fs';

const WAIT = +(process.env.MAP_WAIT || 3500);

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

export default async function (page) {
  if (!process.env.SHOT_TOKEN || !process.env.SHOT_NO_LIVE_API)
    throw new Error('map-openers-measure: set SHOT_TOKEN=1 and SHOT_NO_LIVE_API=1, so the run reads nothing live');
  const reg = openers();
  const tabs = (process.env.MAP_TABS || [...reg.keys()].join(',')).split(',').map(s => s.trim()).filter(Boolean);
  await page.waitForFunction(() => window.__app?.goMap, null, { timeout: 30000 });
  const missing = [];
  for (const tab of tabs) {
    const id = reg.get(tab) || '';
    await page.evaluate(t => {
      window.scrollTo(0, 0);
      document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; });
      window.__app.goMap(t);
    }, tab);
    await page.waitForTimeout(WAIT);
    const m = await page.evaluate(id => {
      const el = [...document.querySelectorAll('[data-diagram]')].find(e => {
        const r = e.getBoundingClientRect();
        return e.getAttribute('data-diagram') === id && r.width > 0 && r.height > 0;
      });
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), height: Math.round(r.height), bottom: Math.round(r.bottom), window: innerHeight } : null;
    }, id);
    if (!m) missing.push(tab + (id ? ' (' + id + ')' : ' (no opener in the registry)'));
    console.log(`map-opener: tab=${tab} opener=${id || '-'} drew=${m ? 'yes' : 'no'}`
      + (m ? ` top=${m.top} height=${m.height} bottom=${m.bottom} window=${m.window} fits=${m.bottom <= m.window ? 'yes' : 'no'}` : ''));
  }
  if (missing.length) {
    console.log(`map-opener: NOT DRAWN ${missing.length} of ${tabs.length}: ${missing.join(', ')}`);
    if (process.env.MAP_STRICT) throw new Error(`map-openers-measure: ${missing.length} opener(s) did not draw: ${missing.join(', ')}`);
  }
}
