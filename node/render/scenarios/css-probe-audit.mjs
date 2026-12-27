// Load the Web Tools app at each of its addresses, at 1280 and 390 px, and
// report the classes kits/app-css-probe.js finds missing from the prebuilt
// stylesheet and whether it loaded a fallback (prebuilt-css-srpuqh in
// web-tools-private's inquiries).
//
//   node node/render/scenarios/css-probe-audit.mjs [address ...]
//   node node/render/scenarios/css-probe-audit.mjs "?view=map" "?view=sessions"
//
// With no addresses it visits the app's views. Prints one line per load on
// stderr (address, width, missing classes, fallback loaded) and all results
// as JSON on stdout. An empty list with no fallback is a clean load.
// A browser harness: not part of npm test.
import { launch } from '../chromium.mjs';
import { serveRepo, guardAndRecord } from '../net-harness.mjs';
import { repoRoot } from '../../repo-root.mjs';
const root = repoRoot;
const views = process.argv.slice(2).length ? process.argv.slice(2) : ['', '?repo=mehrlander/web-tools', '?view=pages', '?view=atlas', '?view=config', '?view=files', '?view=stage', '?view=branches', '?view=sessions', '?view=writes', '?view=chats', '?view=lists', '?view=map', '?view=code', '?view=program&program=code', '?view=content', '?view=state', '?view=calls', '?view=context', '?view=inquiries', '?view=tasks', '?view=research', '?view=tending', '?view=public', '?view=here', '?view=token-usage', '?view=rendered', '?view=map&tab=policy', '?view=sessions&tab=table'];
const srv = await serveRepo(root);
const browser = await launch();
const all = {};
for (const v of views) for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => { if (m.text().includes('[app.css]')) logs.push(m.text()); });
  await guardAndRecord(page, { origin: srv.origin, root, reqs: [], siblingTrees: true });
  try {
    await page.goto(srv.origin + '/app/' + v, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(7000);
    // open the floor panel by its footer, then walk its tabs' pills
    await page.evaluate(() => { const d = Alpine.$data(document.querySelector('[data-fab-bottom-head]')); d.openPanel?.(); });
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => ({ missing: window.__appCssMissing || null, fallback: !!document.querySelector('script[data-app-css-fallback]') }));
    all[`${v || '(root)'} ${vp.width}`] = { ...r, logs };
    console.error(v || '(root)', vp.width, JSON.stringify(r.missing), r.fallback);
  } catch (e) { console.error(v, 'ERR', e.message.slice(0, 100)); }
  await ctx.close();
}
await browser.close(); srv.close();
console.log(JSON.stringify(all, null, 1));
