// screenshot.mjs interaction scenario: the Activity view's list-detail strip
// on Sessions and Branches (kits/linked-swiper.js), read from the
// web-tools-private checkout beside this one with a placeholder token, as
// session-list.mjs reads it.
//
//   PANE=branches npm run shot -- app/index.html \
//     --script node/render/scenarios/activity-strips.mjs --width 1440 --height 900
//
// PANE=sessions|branches|state (default sessions) names the pane. PICK=1
// opens the strip on the list's row IX (default 10, past the store's newest
// long sessions: a record of hundreds of megabytes, and the strip reads the
// shown session's neighbours too, closes headless Chromium's page, on main's
// takeover as here); with CLOSE=1 the strip then closes
// through All sessions or All branches, and the eval reports whether Back was
// the way out. The eval line reports the strip, its rows, the selected row,
// the head row, the address and history.state after each step.
export default async (page) => {
  const pane = process.env.PANE || 'sessions';
  // As inquiries-item.mjs: a placeholder token in the page, so the shell's
  // identity check never runs, then the pane by its own route.
  // The estate read its token at boot, so it reads again.
  await page.evaluate(async (pane) => {
    window.TOKEN = 'local-preview';
    await window.Alpine.$data(document.querySelector('[x-data^="estate"]')).load();
    if (pane === 'branches') window.__app.goBranches();
    else if (pane === 'state') window.__app.goState();
    else window.__app.goSessions();
  }, pane);
  const row = pane === 'branches' ? '[x-ref="branchCards"] [data-part="item"]'
    : pane === 'state' ? '[x-data^="stateView"] [data-part="item"]' : '[x-ref="sessionCards"] [data-part="item"]';
  const AT = { branches: ['branch-strip', 'brow'], sessions: ['session-strip', 'srow'], state: ['state-strip', 'strow'] }[pane];
  await page.waitForSelector(row, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const report = (step) => page.evaluate(({ step, pane, AT }) => {
    const [at, key] = AT;
    const strip = document.querySelector(`[data-at="${at}"]`);
    const head = strip?.querySelector('[data-ls="head"]');
    return {
      step, shown: !!strip && strip.offsetParent !== null,
      rows: strip?.querySelectorAll(`[data-${key}]`).length || 0,
      selected: strip?.querySelector(`[data-${key}][aria-selected="true"]`)?.getAttribute(`data-${key}`) || '',
      stacked: !!strip?.querySelector('[data-ls-stacked]') || !!strip?.querySelector('[data-pattern="linked-swiper"][data-ls-stacked]'),
      head: head?.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) || '',
      address: location.search, state: history.state, depth: history.length, scrollY: Math.round(document.scrollingElement.scrollTop),
    };
  }, { step, pane, AT });
  console.log('strip:', JSON.stringify(await report('closed')));
  if (!process.env.PICK) return;
  // The second row, opened the way its name's tap opens it.
  // State opens a file by its caret: KEY names it (default sessions).
  if (pane === 'state') await page.evaluate((k) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="stateView"]'));
    d.toggleOpen(d.rowOf(k));
  }, process.env.KEY || 'sessions');
  else await page.evaluate(({ pane, ix }) => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="estate"]'));
    const rows = pane === 'branches' ? d.openRows : d.sessionDeckRows;
    const row = rows[Math.min(ix, rows.length - 1)];
    if (pane === 'branches') d.openBranchDetail(row); else d.openSessionDetail(row);
  }, { pane, ix: +(process.env.IX ?? 10) });
  await page.waitForTimeout(4000);
  console.log('strip:', JSON.stringify(await report('picked')));
  if (process.env.STEP) {
    await page.keyboard.press('Tab');
    const key = AT[1];
    await page.evaluate((key) => document.querySelector(`[data-${key}][aria-selected="true"]`)?.nextElementSibling?.click(), key);
    await page.waitForTimeout(1500);
    console.log('strip:', JSON.stringify(await report('stepped')));
  }
  if (!process.env.CLOSE) return;
  await page.click(`[data-at="${AT[0]}-close"]`);
  await page.waitForTimeout(1500);
  console.log('strip:', JSON.stringify(await report('closed again')));
};
