// The browse panel's root list, with a stubbed repo listing standing in for the
// token's /user/repos. The reported problem was that only web-tools appeared,
// which was a consequence of pathPicker fetching every root's tree up front:
// the roots list had to stay tiny. It no longer does, so this shot proves a long
// list renders and costs no tree calls to show.
//
// The rows come in the listing's own order. The page once put repos it had read
// from first and dropped that (de5da2be4, 2026-07-30): Tab takes the top row, so
// the page chooses none. diff-tool-at.mjs drives the same panel by keystroke.
//
// test:browser: pages/diff-tool.html
export default async function (page) {
  await page.waitForFunction(() => window.Alpine && document.body._x_dataStack, null, { timeout: 15000 });
  const listing = [
    'mehrlander/web-tools', 'mehrlander/home', 'mehrlander/chat-histories',
    'mehrlander/web-tools-private', 'mehrlander/wa-bills', 'mehrlander/budget-drs',
  ];
  await page.evaluate((names) => {
    // Stub the listing, not the component: gh.repos() needs a real token and the
    // sandbox has none. Everything below it is the shipped path.
    window.gh.repos = async () => names.map(full_name => ({ full_name }));
    const app = Alpine.$data(document.body);
    app.slots.A.src = 'gh';
    app.tab = 'sources';
  }, listing);
  await page.waitForTimeout(400);

  const input = await page.$('section input[placeholder^="owner/repo"]');
  if (!input) throw new Error('the GitHub address field was not found');
  await input.click();
  await input.type('@');
  await page.waitForTimeout(1200);

  const state = await page.evaluate(() => {
    const p = document.getElementById('grab-A').__pathPicker;
    return {
      open: !!p.open,
      roots: p.tree.map(n => n.name),
      allUnloaded: p.tree.every(n => n.children === null),
      error: p.error,
    };
  });
  console.log('ROOTS ' + JSON.stringify(state));
  if (!state.open) throw new Error('typing @ did not open the panel');
  if (state.roots.join() !== listing.join()) throw new Error('expected the listing in its own order, got ' + state.roots.join(', '));
  if (!state.allUnloaded) throw new Error('showing the list should not have loaded any tree');
}
