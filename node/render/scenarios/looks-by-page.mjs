// The Activity view's Walkthroughs tab, By page pane, over REAL data: the
// walkthrough records in a web-tools-private checkout's looks/ folder, the
// registries in this checkout, and the last merged pull requests with their
// files, read once through `gh api`. Each target row is opened when
// LOOKS_OPEN=<label> names it. The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=looks" \
//     --script node/render/scenarios/looks-by-page.mjs --width 390 --height 844
//
// The fake token opens the gate; GH.prototype.req and get answer the pull
// request list, each one's files and the two registries from what this script
// read, so the page makes no network call of its own.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

const api = (route) => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 64 << 20 }));

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const looks = execFileSync('git', ['ls-files', 'looks'], { cwd: store, encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(store, f), 'utf8')));
  const closed = api('repos/mehrlander/web-tools/pulls?state=closed&sort=updated&direction=desc&per_page=100')
    .map((p) => ({ number: p.number, title: p.title, merged_at: p.merged_at }));
  const files = {};
  for (const p of closed.filter((p) => p.merged_at).sort((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, 60)) {
    files[p.number] = api(`repos/mehrlander/web-tools/pulls/${p.number}/files?per_page=100`).map((f) => ({ filename: f.filename }));
  }
  const csv = { 'docs/components.csv': readFileSync(path.join(root, 'docs/components.csv'), 'utf8'), 'docs/kits.csv': readFileSync(path.join(root, 'docs/kits.csv'), 'utf8') };
  await page.waitForFunction(() => window.Alpine && window.GH && window.Looks
    && [...document.querySelectorAll('[x-data]')].some((el) => el.getAttribute('x-data') === 'looks()'), { timeout: 20000 });
  await page.evaluate(async ({ looks, closed, files, csv, open }) => {
    window.TOKEN = 'FAKE';
    const req = window.GH.prototype.req, get = window.GH.prototype.get;
    window.GH.prototype.req = async function (route, ...rest) {
      if (/^pulls\?state=closed/.test(route)) return closed;
      const m = /^pulls\/(\d+)\/files/.exec(route);
      return m ? files[m[1]] || [] : req.call(this, route, ...rest);
    };
    window.GH.prototype.get = async function (name, ...rest) { return csv[name] ? { text: csv[name] } : get.call(this, name, ...rest); };
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find((e) => e.getAttribute('x-data') === 'looks()'));
    d.error = ''; d.loading = false;
    d.rows = looks.sort(window.Looks.order).map(window.Looks.row);
    d.started = Promise.resolve();
    d.setPane('pages');
    await new Promise((r) => { const t = setInterval(() => { if (!d.pagesBusy) { clearInterval(t); r(); } }, 50); });
    if (open) d.open = (d.pageRows.find((r) => r.label === open) || {}).target || '';
  }, { looks, closed, files, csv, open: process.env.LOOKS_OPEN || '' });
  await page.waitForSelector('[data-at="looks-pages"] li[data-part="item"]', { timeout: 20000 });
  await page.waitForTimeout(400);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, 'the page scrolls sideways by ' + wide + 'px');
};
