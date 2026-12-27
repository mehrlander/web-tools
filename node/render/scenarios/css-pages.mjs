// Compare pages/ between two trees, headless, for a stylesheet change: the
// computed style of every element, the classes kits/app-css-probe.js finds
// missing and whether it loaded a fallback, and a screenshot of each side
// (prebuilt-css-srpuqh in web-tools-private's inquiries).
//
//   BASE=<baseline checkout> node node/render/scenarios/css-pages.mjs <page ...>
//   BASE=../wt-main OUT=/tmp/shots node node/render/scenarios/css-pages.mjs session "branch.html?x=1"
//
// Each page loads bare (or with the query or fragment given) at 1280x800 and
// 390x844, from BASE and then from this checkout, and waits for the FAB to
// mount and the page to go quiet. Prints per page and width the number of
// elements on each side, the elements whose computed style differs (the first
// eight; transitions, animations and background-position notation left out),
// and on the checkout's side the probe's missing classes and fallback. When the
// element counts differ the page loaded different content on each side, and
// the diff after that point is not about style. With OUT set, saves
// <page>-<width>-<side>.png there. A browser harness: not part of npm test.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launch } from '../chromium.mjs';
import { serveRepo, guardAndRecord } from '../net-harness.mjs';
import { repoRoot } from '../../repo-root.mjs';

if (!process.env.BASE) { console.error('Set BASE to the baseline checkout.'); process.exit(2); }
const pages = process.argv.slice(2);
if (!pages.length) { console.error('Name at least one page.'); process.exit(2); }
const out = process.env.OUT;
if (out) mkdirSync(out, { recursive: true });
const sides = { before: path.resolve(process.env.BASE), after: repoRoot };
const servers = Object.fromEntries(await Promise.all(Object.entries(sides).map(async ([k, root]) => [k, await serveRepo(root)])));
const browser = await launch();
const summary = [];

async function load(side, address, vp) {
  const root = sides[side], srv = servers[side];
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { if (m.text().includes('[app.css]')) logs.push(m.text()); });
  await guardAndRecord(page, { origin: srv.origin, root, reqs: [], siblingTrees: true });
  try {
    await page.goto(srv.origin + '/pages/' + address, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(9000);
    const shot = out ? path.join(out, `${address.replace(/[^\w.-]+/g, '_')}-${vp.width}-${side}.png`) : null;
    if (shot) await page.screenshot({ path: shot });
    const r = await page.evaluate(() => {
      const els = [...document.body.querySelectorAll('*')].filter((e) => !e.closest('script,style,template,[data-fab-class-primer]'));
      const dump = els.map((e) => {
        const cs = getComputedStyle(e), props = {};
        for (const p of cs) if (!p.startsWith('--') && !/transition|animation|background-position/.test(p)) props[p] = cs.getPropertyValue(p);
        return { path: e.tagName + (e.id ? '#' + e.id : '') + '.' + [...e.classList].slice(0, 4).join('.'), props };
      });
      return { dump, missing: window.__appCssMissing || null,
        fallback: !!document.querySelector('[data-app-css-fallback]'),
        compiler: !!document.querySelector('script[src*="tailwindcss/browser"]') };
    });
    return { ...r, logs, shot };
  } finally { await ctx.close(); }
}

for (const address of pages.map((p) => /\.html/.test(p) ? p : p + '.html')) {
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    let a, b;
    try { a = await load('before', address, vp); b = await load('after', address, vp); }
    catch (e) { console.log(address, vp.width, 'ERR', String(e.message).slice(0, 160)); summary.push({ address, width: vp.width, error: e.message }); continue; }
    const diffs = [];
    for (let i = 0; i < Math.min(a.dump.length, b.dump.length); i++) {
      if (a.dump[i].path !== b.dump[i].path) { diffs.push(`PATH ${i} ${a.dump[i].path} | ${b.dump[i].path}`); break; }
      const d = Object.keys(a.dump[i].props).filter((p) => a.dump[i].props[p] !== b.dump[i].props[p]);
      if (d.length) diffs.push(`${i} ${a.dump[i].path} ${d.slice(0, 5).map((p) => `${p}: ${a.dump[i].props[p]} -> ${b.dump[i].props[p]}`).join('; ')}`);
    }
    const row = { address, width: vp.width, elements: [a.dump.length, b.dump.length], differing: diffs.length,
      missing: b.missing, fallback: b.fallback, compiler: b.compiler, logs: b.logs };
    summary.push(row);
    console.log(`${address} ${vp.width}: elements ${a.dump.length}/${b.dump.length}, differing ${diffs.length}, missing ${JSON.stringify(b.missing)}, fallback ${b.fallback}, compiler ${b.compiler}`);
    for (const d of diffs.slice(0, 8)) console.log('   ', d.slice(0, 300));
  }
}
await browser.close();
for (const s of Object.values(servers)) s.close();
console.error(JSON.stringify(summary));
