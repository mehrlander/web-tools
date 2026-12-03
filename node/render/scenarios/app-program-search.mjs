// screenshot.mjs interaction scenario: the Sessions program's search box with a
// query run, over the session records in web-tools-private's checkout, read
// through the sibling-contents shim.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/app-program-search.mjs --out node/.preview/app-program-search.png
//   (a phone: add --width 390 --height 844 --touch --scale 2)
//
// The app boots tokenless in a render, so a token is set here for the shim,
// which ignores it. Logs SEARCH with what the answer held, so the log says
// what the PNG shows.
//
//   SEARCH_Q="release button"  (default) the query typed into the box
const Q = process.env.SEARCH_Q || 'release button';
const C = 'document.querySelector(\'[data-program-page]\')?.closest(\'[x-data]\')?._x_dataStack?.[0]';
export default async function (page) {
  await page.waitForFunction(() => window.__shell && window.Alpine, null, { timeout: 30000 });
  await page.evaluate(() => { window.TOKEN = 'shot-token'; window.__shell.goProgram('sessions'); });
  await page.waitForFunction(`(() => { const x = ${C}; return x?.page && x.searchable(x.page); })()`, null, { timeout: 90000 });
  await page.evaluate(`(() => { const x = ${C}; x.sfQ = ${JSON.stringify(Q)}; return x.sfRun(true); })()`);
  await page.waitForFunction(`(() => { const x = ${C}; return x.sf.ran && !x.sf.busy; })()`, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await page.evaluate(`(() => { const x = ${C}, s = x.sf;
    console.log('SEARCH ' + JSON.stringify({ q: s.q, kind: s.kind, err: s.err || null, named: s.named.length, finds: s.finds.length,
      hits: s.hits.length, reach: s.reach, seats: Object.keys(x.sfSeats).length, top: s.hits.slice(0, 5).map(h => h.label) })); })()`);
}
