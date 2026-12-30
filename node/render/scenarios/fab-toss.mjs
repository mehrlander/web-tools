// Scenario: toss-render address mode with the fab's toss integration.
// Tosses pages/index.html (which mounts its own fab) through __tossNavigate,
// proves the singleton guard suppressed the inner fab, then opens the shell
// fab's Render tab over a canned branchesForPath and its branch dropdown, and
// reads each row's verdict: the baseline and the branches that differ at first,
// the unchanged and the ones with no copy once the rest are asked for.
//
//   npm run shot -- pages/toss-render.html --script node/render/scenarios/fab-toss.mjs
//
// test:browser: pages/toss-render.html
export default async (page) => {
  // @main, not the working branch: the local resolver serves every ref from
  // the working tree anyway, and its jsDelivr matcher can't parse a slashed
  // ref, which would strand the inner page's lib chain.
  await page.evaluate(() => window.__tossNavigate(
    'mehrlander/web-tools@main:pages/index.html'));
  // Let the inner page's gh.load chain settle.
  await page.waitForTimeout(3000);

  // Singleton guard: the tossed page mounts x-data="fab()" but must not
  // render it (the shell's fab owns the viewport).
  const inner = page.frames().find(f => f !== page.mainFrame());
  if (!inner) throw new Error('no toss iframe found');
  const guard = await inner.evaluate(() => ({
    hosted: !!window.__fabHosted,
    fabLoaded: (window.__loadedScripts || []).some(s => s.path === 'alpineComponents/fab.js' && s.status === 'ok'),
    fabButtons: document.querySelectorAll('[aria-label="Web-tools panel"]').length,
  }));
  if (!guard.hosted) throw new Error('inner page missing __fabHosted stamp');
  if (!guard.fabLoaded) throw new Error('inner fab.js never loaded — guard not actually exercised');
  if (guard.fabButtons !== 0) throw new Error('inner fab mounted despite the guard');
  console.log('guard ok: inner fab.js loaded, __fabHosted set, 0 inner fab buttons');

  // Canned scan, so the render tab shows every row state without network.
  await page.evaluate(() => {
    window.GH.prototype.branchesForPath = async () => ({
      defaultBranch: 'main', defaultOid: 'A',
      branches: [
        { name: 'claude/fab-render-toss-render-ua6p3p', date: '2026-07-18T15:00:00Z', ago: '1h ago', sha: 'b1', subject: '', fileOid: 'B' },
        { name: 'claude/catalog-regroup-x1y2z3', date: '2026-07-18T09:00:00Z', ago: '7h ago', sha: 'b2', subject: '', fileOid: 'C' },
        { name: 'main', date: '2026-07-16T10:00:00Z', ago: '2d ago', sha: 'm', subject: '', fileOid: 'A' },
        { name: 'claude/lib-only-work-q9r8s7', date: '2026-07-12T10:00:00Z', ago: '6d ago', sha: 'b3', subject: '', fileOid: 'A' },
        { name: 'scratch/pre-catalog', date: '2026-05-20T10:00:00Z', ago: '1mo ago', sha: 'b4', subject: '', fileOid: null },
      ],
    });
  });

  // Open the shell fab's drawer and its Render tab. The tabs are icons, so the
  // name is the button's label and not its text.
  await page.click('[aria-label="Web-tools panel"]');
  await page.click('[role="tab"][aria-label="Render"]');

  // The scan is the dropdown's, read when the branch name is tapped.
  await page.click('[data-ref-toggle]');
  const rows = () => page.evaluate(() => {
    const menu = [...document.querySelectorAll('[data-ref-bar] ~ div')]
      .find(e => (e.getAttribute('x-show') || '') === 'refMenu');
    return [...menu.querySelectorAll('button')]
      .filter(b => (b.getAttribute('@click') || '').startsWith('goToRef') && b.getClientRects().length)
      .map(b => `${b.querySelector('span').textContent}: ${b.lastElementChild.textContent}`);
  });
  const expectRows = async (what, want) => {
    let got = [];
    for (let i = 0; i < 40; i++) {
      got = await rows();
      if (got.join('|') === want.join('|')) return console.log(`${what} ok: ${got.join(', ')}`);
      await page.waitForTimeout(100);
    }
    throw new Error(`${what}: expected ${want.join(', ')}; got ${got.join(', ') || 'no rows'}`);
  };
  const changed = ['main: baseline', 'claude/fab-render-toss-render-ua6p3p: differs', 'claude/catalog-regroup-x1y2z3: differs'];
  await expectRows('first rows', changed);
  await page.click('button:has-text("+ 2 more")');
  await expectRows('every row', [...changed, 'claude/lib-only-work-q9r8s7: same', 'scratch/pre-catalog: no file']);
};
