// The Activity view's Rendered pane, By page tab, over REAL data: the
// walkthrough records in web-tools-private's looks/ folder (a checkout's, else
// read through `gh api`), the registries in this checkout, and the last merged
// pull requests with their bodies and files, read once through `gh api`. The
// row RENDERED_OPEN=<id> names (view/map, pages/branch.html) is opened, else
// the first. The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=rendered" \
//     --script node/render/scenarios/rendered.mjs --width 390 --height 844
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

function storedLooks(root) {
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private');
  if (store) return execFileSync('git', ['ls-files', '-z', 'looks'], { cwd: store, encoding: 'utf8' }).split('\0').filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(path.join(store, f), 'utf8')));
  const tree = api('repos/mehrlander/web-tools-private/git/trees/main?recursive=1').tree;
  return tree.filter((t) => /^looks\/\d+\/\d+\/.+\.json$/.test(t.path))
    .map((t) => JSON.parse(Buffer.from(api('repos/mehrlander/web-tools-private/git/blobs/' + t.sha).content, 'base64').toString('utf8')));
}

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const looks = storedLooks(root);
  const closed = api('repos/mehrlander/web-tools/pulls?state=closed&sort=updated&direction=desc&per_page=100')
    .map((p) => ({ number: p.number, title: p.title, merged_at: p.merged_at, merge_commit_sha: p.merge_commit_sha, body: p.body }));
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
    if (open) window.__app.renderedItem = open;
    await d.readPages();
  }, { looks, closed, files, csv, open: process.env.RENDERED_OPEN || '' });
  await page.waitForSelector('[data-at="rendered-pages"] [data-rnd]', { timeout: 20000 });
  await page.waitForTimeout(600);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, 'the page scrolls sideways by ' + wide + 'px');
};
