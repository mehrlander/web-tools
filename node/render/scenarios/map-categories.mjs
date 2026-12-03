// The Map's Docs › Categories subview with the REAL catalog view and group
// files from a web-tools-private checkout: the list of group cards, one
// turned to its files face, its files as pills, over the content pane with
// one file rendered. Every card is checked: its pills number its count. A
// step in the content pane moves the pill picked. The page must not scroll
// sideways.
//
//   npm run shot -- app/index.html --query "view=map&tab=categories" \
//     --script node/render/scenarios/map-categories.mjs --width 1440 --height 1000
//
// Optional: CATALOG_STORE=<web-tools-private checkout> (default the one the
// workspace holds), CAT_GROUP=<group key, or r:<review key>> (default
// description), CAT_FILE=<pill index or repo:path> (default 0),
// CAT_FACE=<files|summary> for the face the picked card is left on (default
// files), CAT_STEP=<n> to step the content pane n files on (default 0),
// CAT_TIP=<approval|rules|codes|why> to leave that icon's panel-tip open on
// the card (turned back to its summary), CAT_CHECKOUTS=<folder holding the repo checkouts> (default the
// workspace's).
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
    d.authed = true;
    d._docCatalogTried = false; d._catExtraTried = false;
    await d.loadDocCatalog();
    await d.loadCatGroupFiles();
  }, files);
  await page.waitForSelector('[data-cat-card-id]', { timeout: 20000 });

  const state = () => page.evaluate(() => {
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
    return { card: d.catCardNow?.id, list: d.catList.length, file: d.catFile, extra: d.catExtra.length };
  });
  const pick = async id => {
    await page.evaluate(id => {
      const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
      d.catPickCard(d.catCards.find(c => c.id === id), 'step');
    }, id);
    await page.waitForFunction(id => {
      const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
      return d.catCardNow?.id === id && document.querySelectorAll('[data-cat-pills] [data-row]').length === d.catList.length;
    }, id, { timeout: 20000 });
    // The card turns to its files face before the count.
    await page.waitForTimeout(400);
    assert.equal((await state()).card, id, 'the card picked stays in view');
    assert.equal(await page.locator(`[data-cat-card-id="${id}"]`).getAttribute('data-cat-face'), 'files', `${id}: the card shows its files`);
  };

  // Every card's pills number its count: a group card counts every file it
  // places when group-files.json is there, else its catalog files; a review
  // card its list.
  const cards = await page.evaluate(() => {
    const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
    return d.catCards.map(c => ({ id: c.id, n: c.n, catalog: c.catalog, review: c.review }));
  });
  const { extra } = await state();
  for (const c of cards) {
    await pick(c.id);
    const pills = await page.locator('[data-cat-pills] [data-row]').count();
    const shown = await page.locator(`[data-cat-card-id="${c.id}"] [data-cat-n]`).textContent();
    const want = c.review || extra ? c.n : c.catalog;
    assert.equal(pills, want, `${c.id}: the pills number the card's count`);
    assert.equal(shown.replace(/,/g, ''), String(c.n), `${c.id}: the card shows its count`);
  }

  const target = /^r:/.test(group) ? group : 'g:' + group;
  await pick(target);
  await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });

  const at = process.env.CAT_FILE || '';
  if (at && at !== '0') {
    const row = /^\d+$/.test(at) ? page.locator('[data-cat-pills] [data-row]').nth(Number(at)) : page.locator(`[data-cat-pills] [data-row="${at}"]`);
    await row.click();
    await page.waitForFunction(() => {
      const on = document.querySelector('[data-cat-pills] [data-row][aria-selected="true"]');
      return on && document.querySelector('[data-cat-root] [data-ls="head"]')?.textContent.includes(on.getAttribute('data-row').split('/').pop());
    });
    await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  }
  const steps = Number(process.env.CAT_STEP || 0);
  if (steps) {
    const before = (await state()).file;
    for (let i = 0; i < steps; i++) {
      await page.evaluate(() => window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()')).catStepFile(1));
      await page.waitForTimeout(500);
    }
    const now = await state();
    assert.notEqual(now.file, before, 'a step in the content pane moves the file');
    assert.equal(await page.locator('[data-cat-pills] [data-row][aria-selected="true"]').getAttribute('data-row'), now.file, 'the pill picked follows the content pane');
    await page.waitForSelector('[data-cat-root] [data-ls="body"] [data-cat-doc] > :not(.loading)', { timeout: 20000 });
  }
  const tip = process.env.CAT_TIP || '';
  const face = tip ? 'summary' : process.env.CAT_FACE || 'files';
  if (face === 'summary') {
    await page.evaluate(id => {
      const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
      d.catFlip(d.catCards.find(c => c.id === id), -1);
    }, target);
    await page.waitForTimeout(600);
    assert.equal(await page.locator(`[data-cat-card-id="${target}"]`).getAttribute('data-cat-face'), 'summary', 'the card turns back to its summary');
  }
  if (tip) {
    await page.locator(`[data-cat-card-id="${target}"] [data-cat-tip="${tip}"]`).click();
    await page.waitForFunction(() => {
      const d = window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => e.getAttribute('x-data') === 'map()'));
      return d.catTip?.pinned && document.querySelector('[data-cat-tip-panel] [data-wt-panel-tip-close]');
    }, null, { timeout: 10000 });
  }
  await page.waitForTimeout(900);
  const w = await page.evaluate(() => {
    const pane = document.querySelector('[data-pane="map"]');
    return { width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
      pane: pane ? pane.clientWidth : 0, paneScroll: pane ? pane.scrollWidth : 0 };
  });
  assert.ok(w.scroll <= w.width + 1 && w.paneScroll <= w.pane + 1, 'no sideways scroll: ' + JSON.stringify(w));
  // Every card is one height on either face, the turned one included.
  const heights = await page.evaluate(() => [...document.querySelectorAll('[data-cat-card-id]')]
    .map(e => [e.dataset.catCardId, e.dataset.catFace, Math.round(e.getBoundingClientRect().height)]));
  assert.equal(new Set(heights.map(h => h[2])).size, 1, 'every card is one height: ' + JSON.stringify(heights));
  console.log('Card heights:', JSON.stringify(heights.filter(h => h[0] === target || h[0] === heights[0][0])));
  console.log('Categories checks:', JSON.stringify({ group, cards: cards.length, ...(await state()) }));
};
