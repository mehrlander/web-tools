// screenshot.mjs interaction scenario: the Map's Estate › Repos grid
// (?view=map&tab=estate) with its three pane tabs and the folder panel.
//
//   node node/render/screenshot.mjs app/index.html --query view=map\&tab=estate \
//     --script node/render/scenarios/map-estate-repos.mjs --out node/.preview/repos.png
//
// REPOS_TAB picks the pane tab (members, unfiled, hidden; members by default).
// REPOS_FOLDER names a folder path to tap in the folder panel, so the shot
// shows that folder's contents listed under the figure. REPOS_SIGNED_OUT=1
// skips the fixture token, for the signed-out pane.
//
// The sandbox blocks api.github.com and the real registry is private, so the
// scenario stubs the GH methods the estate and the folder panel touch, as
// estate-rows.mjs does: the config cache, the account list, each repo's
// metadata and one recursive git tree. Repo names are invented except the
// strings the public page already names.
export default async function (page) {
  const env = { tab: process.env.REPOS_TAB || 'members', folder: process.env.REPOS_FOLDER || '', out: !!process.env.REPOS_SIGNED_OUT };
  const ok = await page.evaluate((env) => {
    if (!window.Alpine || !window.__app || !window.GH) return 'no shell';
    if (env.out) return true;
    window.TOKEN = 'fixture-token';
    const CONFIGS = { repos: {
      'mehrlander/web-tools':         { config: { estate: true, icon: 'ph-toolbox',      group: 'core',   order: 1, note: 'Browser tools and kits; hosts this shell.' } },
      'mehrlander/web-tools-private': { config: { estate: true, icon: 'ph-shield-check', group: 'core',   order: 2, note: 'The private registry.', hidden: ['mehrlander/old-notes'] } },
      'mehrlander/home':              { config: { estate: true, icon: 'ph-house',        group: 'core',   order: 0, note: 'Knowledge base and agent memory layer.' } },
      'mehrlander/ledger':            { config: { estate: true, icon: 'ph-steps',        group: 'domain', order: 21, note: 'A subject repository: a budget and its working files.' } },
      'mehrlander/mnemonics':         { config: { estate: true, icon: 'ph-brain',        group: 'domain', order: 22, note: 'A subject repository: memory techniques.' } },
      'mehrlander/actions-ref':       { config: { estate: true, icon: 'ph-lightning',    group: 'domain', order: 23, note: 'A subject repository: an action reference.' } },
      'mehrlander/data-one':          { config: { estate: true, icon: 'ph-scales',       group: 'data',   order: 25, note: 'A data repo.' } },
      'mehrlander/old-notes':         { config: { estate: true, icon: 'ph-note',         group: 'data',   order: 40, note: 'Kept off the grid.' } },
      'mehrlander/set-aside':         { config: { conventions: 'optout' } },
    } };
    const ago = (h) => new Date(Date.now() - 36e5 * h).toISOString();
    const ACCOUNT = [
      ...Object.keys(CONFIGS.repos).map((n, i) => ({ full_name: n, description: '', private: n !== 'mehrlander/web-tools', archived: false, pushed_at: ago(3 + i) })),
      { full_name: 'mehrlander/scratch', description: 'Experiments, undecided.', private: true, archived: false, language: 'JavaScript', pushed_at: ago(30) },
      { full_name: 'mehrlander/web-tools-scans', description: 'Fetched files for web-tools.', private: true, archived: false, pushed_at: ago(80) },
      { full_name: 'mehrlander/old-site', description: 'A finished site.', private: false, archived: true, language: 'HTML', pushed_at: ago(4000) },
    ];
    // One recursive tree for every repo the panel picks.
    const TREE = ['README.md', 'package.json', 'app/index.html', 'app/view/app.html', 'app/view/README.md',
      'lib/entry.js', 'lib/kits/csv.js', 'lib/kits/diagram.js', 'lib/kits/traffic.js', 'lib/alpineComponents/map.js',
      'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js', 'docs/APP.md', 'docs/map-tabs.csv',
      'docs/environment/README.md', 'docs/environment/testing.md', 'node/test/map-tabs.test.mjs', 'node/render/screenshot.mjs',
      'pages/branch.html', 'pages/session.html', 'python/cite.py', 'skills/html-style/SKILL.md', 'skills/peeves/peeves.csv',
      'data/ui-units/units.csv', 'data/ui-units/coded.csv'].map((path, i) => ({ path, type: 'blob', size: 800 + i * 1700 }));

    const origGet = window.GH.prototype.get, origReq = window.GH.prototype.req;
    window.GH.prototype.repos = async function () { return ACCOUNT; };
    window.GH.prototype.get = async function (name) {
      if (/configs\.json$/.test(name) && this.repo === window.__app.REGISTRY_REPO) return { text: JSON.stringify(CONFIGS) };
      return origGet.call(this, name);
    };
    window.GH.prototype.req = async function (path) {
      if (typeof path === 'string' && path.startsWith('git/trees/')) return { tree: TREE, truncated: false };
      if (typeof path === 'string' && path.startsWith('/repos/')) {
        const repo = path.slice('/repos/'.length);
        return { default_branch: 'main', description: '', private: repo !== 'mehrlander/web-tools', pushed_at: ago(3 + repo.length) };
      }
      return origReq.call(this, path);
    };
    window.GH.prototype.ls = async function () { throw Object.assign(new Error('404'), { status: 404 }); };
    const host = [...document.querySelectorAll('[x-data]')].find(el => (el.getAttribute('x-data') || '').includes('estate('));
    if (!host) return 'no estate host';
    window.Alpine.$data(host).load();
    return true;
  }, env);
  if (ok !== true) throw new Error('map-estate-repos scenario: ' + ok);

  await page.waitForFunction((out) => {
    const host = [...document.querySelectorAll('[x-data]')].find(el => (el.getAttribute('x-data') || '').includes('reposView('));
    if (!host) return false;
    const d = window.Alpine.$data(host);
    return !d.loading && d.groupSections.length >= (out ? 1 : 3) && (out || d.unfiledRepos.length > 0);
  }, env.out, { timeout: 20000 });
  if (env.tab !== 'members') await page.click(`[data-repos-tab="${env.tab}"]`);
  if (env.tab === 'members' && !env.out) {
    await page.waitForSelector('[data-repo-folders] svg [data-i]', { timeout: 10000 });
    if (env.folder) {
      // Tap the folder on the figure, as a reader would, then let the list draw.
      await page.click(`[data-repo-folders] [data-folder="${env.folder.split('/')[0]}"]`);
      if (env.folder.includes('/')) await page.click(`[data-repo-folders] [data-folder="${env.folder}"]`);
    }
  }
  await page.waitForTimeout(400);
}
