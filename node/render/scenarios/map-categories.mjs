// The Map's Docs › Categories subview with the REAL catalog view and group
// files from a web-tools-private checkout: the hierarchy, then a group
// picked, its list beside the card of one file rendered.
//
//   npm run shot -- app/index.html --query "view=map&tab=categories" \
//     --script node/render/scenarios/map-categories.mjs --width 1440 --height 1000
//
// Optional: CATALOG_STORE=<web-tools-private checkout> (default the one the
// workspace holds), CAT_GROUP=<group key> (default description), CAT_FILE=<row
// index> (default 0), CAT_AT=hierarchy to leave the page at the top,
// CAT_CHECKOUTS=<folder holding the repo checkouts> (default the workspace's).
//
// The registry is private, so a fake token opens the gate and GH.get answers
// the two registry files from the checkout. A file the card reads comes from
// a sibling checkout of its repo where there is one, else a stand-in page.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

const DIR = 'research/2026-11-22-doc-catalog-codes';

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const read = f => readFileSync(path.join(store, f), 'utf8');
  const files = { [DIR + '/catalog-view.json']: read(DIR + '/catalog-view.json') };
  if (existsSync(path.join(store, DIR, 'group-files.json'))) files[DIR + '/group-files.json'] = read(DIR + '/group-files.json');
  const group = process.env.CAT_GROUP || 'description';

  await page.waitForFunction(() => window.Alpine && window.GH
    && [...document.querySelectorAll('[x-data]')].some(el => el.getAttribute('x-data') === 'map()'), { timeout: 20000 });
  await page.exposeFunction('__catRead', (repo, p) => {
    const name = repo.split('/').pop();
    const at = process.env.CAT_CHECKOUTS ? path.join(process.env.CAT_CHECKOUTS, name) : findRepositoryCheckout(root, name);
    const f = at && path.join(at, p);
    return f && existsSync(f) ? readFileSync(f, 'utf8') : null;
  });
  await page.evaluate(async files => {
    window.TOKEN = 'FAKE';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      if (/web-tools-private$/.test(this.repo) && Object.hasOwn(files, name)) return { text: files[name] };
      if (/\.md$/i.test(name)) {
        const text = await window.__catRead(this.repo, name);
        return { text: text ?? '# ' + name.split('/').pop() + '\n\nA stand-in for ' + this.repo + '/' + name + ', which this checkout does not hold.\n' };
      }
      return get.call(this, name, ...args);
    };
    const el = [...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()');
    const d = window.Alpine.$data(el);
    d.mapTab = 'categories';
    d._docCatalogTried = false; d._catExtraTried = false;
    await d.loadDocCatalog();
    await d.loadCatGroupFiles();
  }, files);
  await page.waitForSelector('[data-cat-group]', { timeout: 20000 });

  const state = () => page.evaluate(() => {
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
    return { list: d.catList.length, total: d.catTotal, file: d.catFile, extra: d.catExtra.length };
  });
  await page.locator(`[data-cat-group="${group}"] button`).first().click();
  await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  const s = await state();
  const card = await page.evaluate(g => {
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
    return d.catHier.bands.flatMap(b => b.groups).find(x => x.key === g);
  }, group);
  if (s.extra) assert.equal(s.list, card.n, 'a group lists every file it counts');
  else assert.equal(s.list, card.catalog, 'without the group files a group lists its catalog files');

  const at = process.env.CAT_FILE || '';
  if (at && at !== '0') {
    const row = /^\d+$/.test(at) ? page.locator('[data-cat-list] [data-row]').nth(Number(at)) : page.locator(`[data-cat-list] [data-row="${at}"]`);
    await row.click();
    await page.waitForFunction(() => document.querySelector('[data-cat-list] [data-row][aria-selected="true"]')
      && document.querySelector('[data-cat-root] [data-ls="head"]')?.textContent.includes(
        document.querySelector('[data-cat-list] [data-row][aria-selected="true"] [data-part="title"]').textContent.split('/').pop()));
    await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  }
  if (process.env.CAT_AT === 'hierarchy') await page.locator('[data-cat-list] [aria-label="Back to the groups"]').click();
  else await page.evaluate(() => document.querySelector('[data-cat-root]').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(900);
  const w = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(w.scroll <= w.width + 1, JSON.stringify(w));
  console.log('Categories checks:', JSON.stringify({ group, ...(await state()) }));
};
