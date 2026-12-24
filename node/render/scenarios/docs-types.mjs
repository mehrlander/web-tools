// The Context view's Types tab with the real document tree from a
// web-tools-private checkout.
//
// Checked: every type in docs/document-types.csv is drawn once; the counts
// drawn sum to the documents placed; a type opens on its documents and a word
// typed narrows them. The page must not scroll sideways.
//
//   npm run shot -- app/index.html --query "view=docs&tab=types" \
//     --script node/render/scenarios/docs-types.mjs --width 1440 --height 1000
//
// Optional: DOCUMENTS_STORE=<web-tools-private checkout>; DOC_TYPE=<type> to
// leave open.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findRepositoryCheckout } from '../../workspace-paths.mjs';

const TREE = 'data/documents/tree.json';
const CSVS = ['docs/document-types.csv', 'docs/document-kinds.csv', 'docs/vocabularies.csv'];

export default async (page, ctx) => {
  const root = ctx?.repoRoot || process.cwd();
  const store = process.env.DOCUMENTS_STORE || findRepositoryCheckout(root, 'web-tools-private') || path.resolve(root, '..', 'web-tools-private');
  const files = Object.fromEntries([[TREE, readFileSync(path.join(store, TREE), 'utf8')], ...CSVS.map(f => [f, readFileSync(path.join(root, f), 'utf8')])]);
  await page.waitForFunction(() => window.Alpine && window.GH && document.querySelector('[data-map-part="types"] section'), { timeout: 20000 });
  await page.evaluate(async files => {
    window.TOKEN = 'FAKE';
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async function (name, ...args) {
      return Object.hasOwn(files, name) ? { text: files[name] } : get.call(this, name, ...args);
    };
    const d = window.Alpine.$data(document.querySelector('[data-map-part="types"]'));
    d.authed = true; d.docTypes = null; d._dtTried = false; d.placed = null;
    await d.loadDocTypes(); await d.loadPlaced();
  }, files);
  await page.waitForSelector('[data-doc-type="unsorted"]', { timeout: 20000 });
  const r = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[data-map-part="types"]'));
    const drawn = [...document.querySelectorAll('[data-doc-type]')].map(e => e.dataset.docType);
    return { drawn, types: d.docTypes.types.map(t => t.type), sum: drawn.reduce((n, t) => n + d.dtCount(t), 0), documents: d.placed.documents,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  assert.deepEqual([...r.drawn].sort(), [...r.types, 'unsorted'].sort(), 'each type is drawn once');
  assert.equal(r.sum, r.documents, 'the counts drawn sum to the documents placed');
  assert.ok(r.sideways <= 1, 'no sideways scroll: ' + r.sideways);
  await page.click('[data-doc-type="skill"]');
  const all = await page.locator('[data-at="type-documents"] [data-part="item"]').count();
  await page.fill('[data-map-part="types"] [data-find-input]', 'succinct');
  await page.waitForTimeout(400);
  const some = await page.locator('[data-at="type-documents"] [data-part="item"]').count();
  assert.ok(some > 0 && some < all, `the search narrows: ${some} of ${all}`);
  await page.fill('[data-map-part="types"] [data-find-input]', '');
  await page.waitForTimeout(300);
  await page.click(`[data-doc-type="${process.env.DOC_TYPE || 'skill'}"]`);
  await page.waitForTimeout(300);
  console.log('types:', JSON.stringify({ drawn: r.drawn.length, documents: r.documents, all, some }));
};
