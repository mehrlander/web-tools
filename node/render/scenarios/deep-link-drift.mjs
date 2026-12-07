// screenshot.mjs interaction scenario: does a deep link stay where it opened?
// A goose chase is a deep link that opens the right place and then moves on
// its own: the address, the view or the app's selection changes with no
// input. This scenario loads the page, sets a fixture token and reloads the
// same address, then samples those, and the highlighted row, each second and reports every
// change. No input is sent, so any change is drift.
//
//   SHOT_GIT_API=siblings SHOT_LIVE_API=proxy DRIFT_SECONDS=20 \
//   node node/render/screenshot.mjs app/index.html \
//     --query 'view=docs&session=28cc5a0f&item=28cc5a0f-conversation-final' \
//     --width 390 --height 844 --wait 500 \
//     --script node/render/scenarios/deep-link-drift.mjs
//
// SHOT_GIT_API=siblings reads web-tools-private and the other repositories
// from the checkouts beside this one; SHOT_LIVE_API=proxy fetches what those
// rules miss through the agent proxy, so a missing read does not send the app
// to its token view, which would itself read as drift.
//
// Prints DRIFT lines: one per sample, then `DRIFT result: steady` or
// `DRIFT result: moved` with each change. The process exit code is unchanged,
// since screenshot.mjs owns it; a caller reads the result line.

const SECONDS = Number(process.env.DRIFT_SECONDS || 20);

function sample() {
  // The selection as the app holds it, which a heading read cannot tell
  // apart from a pane that is not in view: every Alpine component's `picked`
  // (the Waiting component keeps one key per tab, e.g. picked.docs), and the
  // app root's per-view item fields (inquiriesItem and the like) with its view.
  const picked = {};
  for (const el of document.querySelectorAll('[x-data]')) {
    const d = el._x_dataStack?.[0];
    if (!d) continue;
    if (d.picked && typeof d.picked === 'object') Object.assign(picked, JSON.parse(JSON.stringify(d.picked)));
    for (const k of Object.keys(d)) if (/Item$/.test(k) && typeof d[k] === 'string' && d[k]) picked[k] = d[k];
  }
  const app = window.__app;
  const sel = [...document.querySelectorAll('[aria-selected="true"], [aria-current="true"]')]
    .find(e => e.offsetParent !== null);
  return {
    t: Math.round(performance.now()),
    address: decodeURIComponent(location.search + location.hash),
    view: app?.view || '',
    picked: JSON.stringify(picked),
    selected: (sel?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
  };
}

export default async (page) => {
  const target = page.url().replace(/[?&]view=here[^#]*/, '');
  await page.evaluate(() => { try { localStorage.setItem('ghToken', 'ghp_' + 'f'.repeat(36)); } catch (e) {} });
  await page.goto(target, { waitUntil: 'load' });
  const rows = [];
  for (let i = 0; i < SECONDS; i++) {
    const s = await page.evaluate(sample);
    rows.push(s);
    console.log(`DRIFT ${JSON.stringify(s)}`);
    await page.waitForTimeout(1000);
  }
  // The first seconds are still booting: compare from the first sample with
  // a selection, and report each later change.
  const base = rows.findIndex(r => Object.values(JSON.parse(r.picked)).some(Boolean));
  const changes = [], notes = [];
  if (base < 0) changes.push('never settled: no component held a selection');
  else for (let i = base + 1; i < rows.length; i++) {
    for (const k of ['address', 'view', 'picked', 'selected']) {
      if (rows[i][k] === rows[i - 1][k]) continue;
      const line = `${rows[i].t}ms ${k}: ${JSON.stringify(rows[i - 1][k])} -> ${JSON.stringify(rows[i][k])}`;
      // The highlighted row's text also changes when its content arrives (a
      // word count filling in); that is a note, not drift, unless the
      // selection itself moved in the same sample.
      (k === 'selected' ? notes : changes).push(line);
    }
  }
  console.log(`DRIFT result: ${changes.length ? 'moved' : 'steady'}`);
  for (const c of changes) console.log(`DRIFT change ${c}`);
  for (const n of notes) console.log(`DRIFT note ${n}`);
};
