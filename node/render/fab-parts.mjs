// Every part of the launcher, joined. fab.js reads its parts (kits/fab-*.js,
// FAB_KITS) as they are first used, so a script that calls one of their methods
// or writes their state by hand waits for this first: a part that joins later
// brings its own starting values with it.
export async function fabParts(page, timeout = 20000) {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]')?._x_dataStack, null, { timeout });
  await page.evaluate(async () => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    const keys = (window.FabParts?.kits || []).map(f => /fab-(\w+)\.js$/.exec(f)[1]);
    const open = await Promise.all(keys.map(k => d.openPart(k))), shut = keys.filter((k, i) => !open[i]);
    if (shut.length) throw new Error('the launcher parts did not open: ' + shut.map(k => k + ', ' + d.partErr[k]).join('; '));
  });
}
