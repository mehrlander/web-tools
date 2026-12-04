// screenshot.mjs interaction scenario: the sidebar finder with "peeves"
// typed, showing the Lists group (a list by title above the items that hold
// the word), the add-to-Jot row under no heading, and the "How search works"
// footer pinned under the groups.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/finder-lists.mjs \
//     --out node/.preview/finder-lists.png
//
// Add --width 390 --height 844 --touch for the phone shot. Q=<text> types
// something else.
export default async function (page) {
  const ok = await page.evaluate(() => {
    if (!window.Alpine || !window.__app || !window.GH) return 'no shell';
    window.TOKEN = 'fixture-token';
    const reg = window.__app.REGISTRY_REPO, hub = window.__app.DEFAULT_REPO || 'mehrlander/web-tools';
    const LISTS = {
      [reg]: {
        'to-do.json': { items: [{ id: 't1', text: 'Turn the peeves critic on the Lists view notes', created_at: '2026-12-01T00:00:00Z' }] },
        'jot.json': { items: [{ id: 'j1', text: 'peeves as a sidebar filter?', created_at: '2026-12-02T00:00:00Z' }] },
        'aphorisms.json': { title: 'Aphorisms', icon: 'quotes', items: [{ id: 'a1', text: 'Peeves are cheap; fixes are dear.' }] },
        'ui-insights.json': { title: 'UI insights', icon: 'lightbulb-filament', items: [{ id: 'u1', text: 'A heading nobody can name reads as a peeve.' }] },
      },
      [hub]: {
        'peeves.json': { title: 'Peeves', icon: 'prohibit', show_id: true,
          items: Array.from({ length: 64 }, (_, i) => ({ id: 'P' + String(i + 1).padStart(2, '0'), text: 'Peeve ' + (i + 1) })) },
        'house-policies.json': { title: 'House policies', icon: 'tree-structure', items: [{ id: 'salt', text: 'Salt the roads' }] },
      },
    };
    const nf = () => Object.assign(new Error('404'), { status: 404 });
    const origGet = window.GH.prototype.get, origReq = window.GH.prototype.req;
    window.GH.prototype.get = async function (name) {
      const m = String(name).match(/^lists\/(.+)$/);
      if (m) { const v = LISTS[this.repo]?.[m[1]]; if (v) return { text: JSON.stringify(v), sha: 's' + m[1] }; throw nf(); }
      if (/^state\//.test(name)) throw nf();
      return origGet.call(this, name);
    };
    window.GH.prototype.req = async function (path, ...rest) {
      if (path === 'contents/lists') {
        const names = Object.keys(LISTS[this.repo] || {});
        if (!names.length) throw nf();
        return names.map(name => ({ type: 'file', name }));
      }
      return origReq.call(this, path, ...rest);
    };
    window.__app.refreshConfigCache = async () => ({ skipped: true });
    window.__app.sidebarOpen = true;
    return true;
  });
  if (ok !== true) throw new Error('finder-lists scenario: ' + ok);
  await page.waitForSelector('#quick-find-input', { state: 'attached', timeout: 20000 });
  // Boot settles the sidebar to its starting state; open it after that.
  await page.waitForTimeout(600);
  // The sidebar shows at desktop width only with an estate to list.
  await page.evaluate(() => {
    const A = window.__app;
    if (!A.estateRepos.length) A.estateRepos = [
      { repo: 'mehrlander/web-tools', short: 'web-tools', icon: 'ph-toolbox', group: 'core', order: 1 },
      { repo: A.REGISTRY_REPO, short: A.REGISTRY_REPO.split('/')[1], icon: 'ph-shield-check', group: 'core', order: 2 },
    ];
    A.sidebarOpen = true;
  });
  await page.waitForSelector('#quick-find-input', { state: 'visible', timeout: 10000 });
  await page.evaluate(() => document.getElementById('quick-find-input').focus());
  await page.waitForTimeout(800);
  await page.fill('#quick-find-input', process.env.Q || 'peeves');
  await page.waitForTimeout(1200);
}
