// test:browser: app/index.html
// Drive the app's sidebar Repos index to a seeded, token-free state and open
// the menu a row carries, so it renders headlessly: the index
// is normally filled from the private registry's config cache over the viewer's
// token, which the sandbox has neither of. Fills `estateRepos`/`estateConfigs`
// directly (the groups and the menu's items are pure getters over them), so what
// the shot proves is the rendering, not the load.
//
//   npm run shot -- app/index.html --script node/render/scenarios/sidebar-repo-menus.mjs
//
// MENU=none leaves the menu closed for a shot of the rows alone.
// HOVER=1 opens by hovering rather than clicking, which is what proves the
// desktop path; the headless browser reports a fine pointer, so the hover guard
// passes there the same way it does on a laptop.

const REPOS = [
  { repo: 'me/web-tools', short: 'web-tools', icon: 'ph-toolbox', group: 'core', order: 11, priv: false },
  { repo: 'me/web-tools-private', short: 'web-tools-private', icon: 'ph-vault', group: 'core', order: 12, priv: true },
  { repo: 'me/home', short: 'home', icon: 'ph-house-line', group: 'core', order: 13, priv: true },
  { repo: 'me/ledger', short: 'ledger', icon: 'ph-scales', group: 'data', order: 20, priv: true },
  { repo: 'me/scratch', short: 'scratch', icon: 'ph-note-pencil', group: 'data', order: 21, priv: true },
];

// web-tools keeps a leftover `tracker` key, which adds no row: its GitHub menu
// matches every other repo's.
const CONFIGS = {
  'me/web-tools': { estate: true, icon: 'ph-toolbox', group: 'core', order: 11, tracker: 'tracker/board.md' },
  'me/web-tools-private': { estate: true, icon: 'ph-vault', group: 'core', order: 12 },
  'me/home': { estate: true, icon: 'ph-house-line', group: 'core', order: 13 },
  'me/ledger': { estate: true, icon: 'ph-scales', group: 'data', order: 20 },
  'me/scratch': { estate: true, icon: 'ph-note-pencil', group: 'data', order: 21 },
};

export default async (page) => {
  await page.waitForFunction(() => window.__app && window.Alpine, null, { timeout: 15000 });
  await page.evaluate(([repos, configs]) => {
    const s = window.__app;
    s.goDashboard();
    s.estateRepos = repos;
    s.estateConfigs = configs;
    s.drawer = true;
  }, [REPOS, CONFIGS]);
  await page.waitForTimeout(600);

  if (process.env.MENU === 'none') return;
  // The row's trailing button, found by its tip rather than by position, so this
  // keeps working if the row's layout moves. A suffix match: the tip leads with
  // the repo's public/private state.
  const btn = page.locator('aside button[data-title-tip$="Actions for web-tools"]').first();
  if (process.env.HOVER) {
    await btn.hover();
    await page.waitForTimeout(500);   // clears the ~140 ms open delay
  } else {
    await btn.click();
    await page.waitForTimeout(400);
  }
  const menu = await page.evaluate(() => {
    const el = document.querySelector('[data-at-open="repo-menu-open"]'), r = el?.getBoundingClientRect();
    return r?.width ? { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, text: el.innerText.replace(/\s+/g, ' ').trim() } : null;
  });
  console.log('menu:', JSON.stringify(menu));
  if (!menu) throw new Error('the row\'s menu did not open');
  if (!menu.inside) throw new Error('the row\'s menu leaves the window');
  if (!/Config.*Copy browse link/.test(menu.text)) throw new Error('the row\'s menu lists: ' + menu.text);
};
