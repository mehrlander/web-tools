// The Docs view's Zoning tab with the REAL catalog view, group files,
// zoning and desks from a web-tools-private checkout: each zone a panel,
// inside it a panel per desk, inside a desk its kind rows (owner,
// 2026-12-16).
//
// Checked: the zones are panels in CAT_ZONE's order; every file the bands
// place is counted once across the zones; a desk is named once per zone; a
// kind that straddles zones shows in each, and its shares sum to its whole;
// no label shows two spellings of one edit value (Write once, Write-once);
// the strip draws Zoning before Documents. The page must not scroll
// sideways.
//
//   npm run shot -- app/index.html --query "view=docs&tab=zoning" \
//     --script node/render/scenarios/docs-zoning.mjs --width 1440 --height 1000
//
// Optional: CATALOG_STORE=<web-tools-private checkout> (default the one the
// workspace holds).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

const DIR = 'research/2026-11-22-doc-catalog-codes';
const MAP = () => window.Alpine.$data([...document.querySelectorAll('[x-data]')].find(e => /^map\(/.test(e.getAttribute('x-data'))));

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.CATALOG_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const files = {};
  for (const f of ['catalog-view.json', 'group-files.json', 'zoning.csv', 'first-desks.csv'])
    if (existsSync(path.join(store, DIR, f))) files[DIR + '/' + f] = readFileSync(path.join(store, DIR, f), 'utf8');
  assert.ok(files[DIR + '/catalog-view.json'], 'the store holds catalog-view.json: ' + store);

  await page.waitForFunction(() => window.Alpine && window.GH
    && [...document.querySelectorAll('[x-data]')].some(el => /^map\(/.test(el.getAttribute('x-data'))), { timeout: 20000 });
  await page.addScriptTag({ content: 'window.__zoneMap = ' + MAP.toString() + ';' });
  await page.evaluate(async files => {
    window.TOKEN = 'FAKE';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      if (/web-tools-private$/.test(this.repo) && Object.hasOwn(files, name)) return { text: files[name] };
      return get.call(this, name, ...args);
    };
    const d = window.__zoneMap();
    d.mapTab = 'zoning';
    d.authed = true;
    d._docCatalogTried = false; d._catExtraTried = false; d._catMarksTried = false;
    await d.loadDocCatalog();
    await d.loadCatGroupFiles();
    await d.loadCatMarks();
  }, files);
  await page.waitForSelector('[data-zone-kind]', { timeout: 20000 });
  await page.waitForTimeout(500);

  const r = await page.evaluate(() => {
    const d = window.__zoneMap(), v = d.zoneView;
    const placed = d.catCards.reduce((a, c) => a + d.catKinds(c).list.reduce((b, k) => b + k.n, 0), 0);
    const rows = v.flatMap(z => z.desks.flatMap(s => s.kinds.map(k => ({ z: z.key, key: k.key, n: k.n, of: k.of }))));
    const whole = new Map();
    for (const k of rows) whole.set(k.key, (whole.get(k.key) || 0) + k.n);
    const labels = [...document.querySelectorAll('[data-zone-kind]')].map(e => e.textContent.trim().split(/\s+\d/)[0]);
    const strip = [...document.querySelectorAll('[data-docs-sections] [role="tab"]')].map(b => b.textContent.trim());
    return { zones: v.map(z => z.key), total: v.reduce((a, z) => a + z.n, 0), placed,
      dupDesks: v.filter(z => new Set(z.desks.map(s => s.key)).size !== z.desks.length).map(z => z.key),
      badShares: rows.filter(k => whole.get(k.key) !== k.of).map(k => k.key),
      straddle: [...new Set(rows.filter(k => k.n !== k.of).map(k => k.key))].length, kinds: whole.size,
      spellings: labels.filter(l => /^write.once$/i.test(l)).filter((l, i, a) => a.indexOf(l) === i),
      strip: strip.slice(0, 2), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  console.log('zoning:', JSON.stringify(r));
  assert.deepEqual(r.zones, r.zones.slice().sort((a, b) => ['garden', 'stream', 'scaffold', 'generated', 'unzoned'].indexOf(a) - ['garden', 'stream', 'scaffold', 'generated', 'unzoned'].indexOf(b)), 'zones in order');
  assert.equal(r.total, r.placed, 'every placed file counted once across the zones');
  assert.deepEqual(r.dupDesks, [], 'a desk is named once per zone');
  assert.deepEqual(r.badShares, [], 'a straddling kind\'s shares sum to its whole');
  assert.ok(r.spellings.length <= 1, 'one spelling of write-once: ' + r.spellings);
  assert.deepEqual(r.strip, ['Zoning', 'Documents'], 'Zoning leads the strip, before Documents');
  assert.ok(r.sideways <= 1, 'no sideways scroll: ' + r.sideways);
};
