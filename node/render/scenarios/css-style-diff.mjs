// Compare the computed style of every element in the Web Tools app between two
// trees, headless, to show a stylesheet change draws the same
// (prebuilt-css-srpuqh in web-tools-private's inquiries).
//
//   BASE=<baseline checkout> node node/render/scenarios/css-style-diff.mjs <width> [query] [open]
//   BASE=../web-tools-main node node/render/scenarios/css-style-diff.mjs 390 "?view=sessions" open
//
// Serves BASE and this checkout in turn, loads app/<query>, waits for idle,
// optionally opens the floor panel, and prints each element whose computed
// style differs (transitions, animations and background-position notation
// left out). When the two element counts differ the page loaded different
// content on each side, and the diff after that point is not about style.
// A browser harness: not part of npm test.
import { launch } from '../chromium.mjs';
import { serveRepo, guardAndRecord } from '../net-harness.mjs';
import { repoRoot } from '../../repo-root.mjs';
if (!process.env.BASE) { console.error('Set BASE to the baseline checkout.'); process.exit(2); }
const roots = { before: process.env.BASE, after: repoRoot };
const vp = { width: +process.argv[2] || 390, height: 844 };
const browser = await launch();
process.on('unhandledRejection', (e) => { console.log('ERR', String(e).slice(0, 120)); process.exit(0); });
const dumps = {};
for (const [k, root] of Object.entries(roots)) {
  const srv = await serveRepo(root);
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await guardAndRecord(page, { origin: srv.origin, root, reqs: [] });
  await page.goto(srv.origin + '/app/' + (process.argv[3] || ''), { waitUntil: 'load' });
  await page.waitForTimeout(9000);
  await page.waitForLoadState('load');
  await page.waitForTimeout(2000);
  if (process.argv[4] === 'open') { await page.evaluate(() => Alpine.$data(document.querySelector('[data-fab-bottom-head]')).openPanel()); await page.waitForTimeout(3000); }
  const ev = async (fn) => { for (let i = 0; ; i++) { try { return await page.evaluate(fn); } catch (e) { if (i > 3) throw e; await page.waitForTimeout(4000); } } };
  dumps[k + 'view'] = await ev(() => Alpine.$data(document.querySelector('[data-fab-bottom-head]')).bottom);
  dumps[k] = await ev(() => {
    const out = [];
    const els = [...document.body.querySelectorAll('*')].filter(e => !e.closest('script,style,template,[data-fab-class-primer]'));
    for (const e of els) {
      const cs = getComputedStyle(e); const props = {};
      for (const p of cs) if (!p.startsWith('--') && !/transition|animation|background-position/.test(p)) props[p] = cs.getPropertyValue(p);
      out.push({ path: e.tagName + (e.id ? '#' + e.id : '') + '.' + [...e.classList].slice(0, 4).join('.'), props });
    }
    return out;
  });
  await ctx.close(); srv.close();
}
const a = dumps.before, b = dumps.after;
console.log('elements', a.length, b.length, 'panel', dumps.beforeview, dumps.afterview);
let n = 0;
for (let i = 0; i < Math.min(a.length, b.length) && n < 25; i++) {
  if (a[i].path !== b[i].path) { console.log('PATH', i, a[i].path, '|', b[i].path); n++; continue; }
  const d = Object.keys(a[i].props).filter(p => a[i].props[p] !== b[i].props[p]);
  if (d.length) { n++; console.log(i, a[i].path, d.slice(0, 6).map(p => `${p}: ${a[i].props[p]} -> ${b[i].props[p]}`).join('; ')); }
}
await browser.close();
