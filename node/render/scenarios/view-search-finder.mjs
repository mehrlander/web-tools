// screenshot.mjs interaction scenario: the sidebar finder answering a view
// prefix (inquiry view-search-9l12tr, question 4). By default `session:wayback`,
// which lists matching sessions in place above the row that opens Sessions
// with the words in its filter. Q=<text> types something else (`pages:hero`,
// `?` for the guide); ACT=1 then takes the last row, so the shot shows the
// view it opened with its filter typed.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/view-search-finder.mjs \
//     --out node/.preview/view-search-finder.png
//
// Add --width 390 --height 844 --touch for the phone shot.
export default async function (page) {
  const ok = await page.evaluate(() => {
    if (!window.Alpine || !window.__app || !window.GH) return 'no shell';
    window.TOKEN = 'fixture-token';
    const nf = () => Object.assign(new Error('404'), { status: 404 });
    const origGet = window.GH.prototype.get;
    window.GH.prototype.get = async function (name) {
      if (/^(state|lists)\//.test(name)) throw nf();
      return origGet.call(this, name);
    };
    window.__app.refreshConfigCache = async () => ({ skipped: true });
    return true;
  });
  if (ok !== true) throw new Error('view-search-finder scenario: ' + ok);
  await page.waitForSelector('#quick-find-input', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const A = window.__app;
    if (!A.estateRepos.length) A.estateRepos = [
      { repo: 'mehrlander/web-tools', short: 'web-tools', icon: 'ph-toolbox', group: 'core', order: 1 },
      { repo: A.REGISTRY_REPO, short: A.REGISTRY_REPO.split('/')[1], icon: 'ph-shield-check', group: 'core', order: 2 },
    ];
    // The session grep answers from a fixture: the renderer reaches no
    // registry, and the shot is of the finder, not of the index.
    window.EstateSearch.sessions = async () => ({ hits: [
      { id: '3485aecb', day: '2026-11-28', ask: 'Can the wayback lane read a prefix query?', frag: '…the wayback prefix query returns every capture…' },
      { id: 'a5dce315', day: '2026-12-02', ask: 'A session: prefix in the sidebar search', frag: '…replicate what the wayback search would do…' },
    ] });
    A.sidebarOpen = true;
  });
  await page.waitForSelector('#quick-find-input', { state: 'visible', timeout: 10000 });
  await page.evaluate(() => document.getElementById('quick-find-input').focus());
  await page.waitForTimeout(800);
  await page.fill('#quick-find-input', process.env.Q || 'session:wayback');
  await page.waitForTimeout(1500);
  if (process.env.ACT) {
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#quick-find-results [role=option]')];
      rows[rows.length - 1]?.click();
    });
    await page.waitForTimeout(3000);
  }
}
