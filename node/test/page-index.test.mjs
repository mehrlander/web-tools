// pages/index.html, the cards of node/build/pages-index.mjs: what a card with no picture
// says of itself, how often a picture that failed is asked for, what the source button
// does with an answer that is not the source, and a search that finds nothing here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, makeWindow, repoRoot } from './bootstrap.mjs';

const html = readFileSync(path.join(repoRoot, 'pages/index.html'), 'utf8');
const { hasWords } = makeWindow().window, script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];

function page({ token = 't', src = async () => 'data:x', wait = 0, fetch } = {}) {
  const notes = [], w = { GH: { token: () => token, job: (name, cause, fn) => fn() }, UserCalls: {}, PageThumbs: { FACE: loadKit('page-thumbs.js').PageThumbs.FACE, src },
    hasWords, __note: (e, about) => notes.push(about.why), __ghRateWait: () => wait };
  const d = new Function('window', 'fetch', script + '\nreturn index();')(w, fetch);
  return { d, notes, card: d.groups[0].items[0], says: (p) => d.FACE[p.shotWhy][1] };
}

test('a card with no picture says why, and a failed one is not asked for at every drawing', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  const out = page({ token: '' });
  assert.equal(out.says(out.card), 'Screenshots need a token');
  let asked = 0;
  const p = page({ src: async () => { asked++; if (asked < 3) throw new Error('500'); return ''; } });
  assert.equal(p.says(p.card), 'Loading screenshot');
  for (let i = 0; i < 4; i++) await p.d.loadShot(p.card);
  assert.deepEqual([asked, p.says(p.card), p.notes], [1, 'Screenshot could not be read', ['A page card has no screenshot']]);
  t.mock.timers.tick(61000);
  await p.d.loadShot(p.card);
  t.mock.timers.tick(61000);
  await p.d.loadShot(p.card);
  assert.deepEqual([asked, p.says(p.card)], [3, 'No screenshot taken'], 'and one there is none of says that');
  const spent = page({ wait: 1000, src: async () => { asked++; } });
  await spent.d.loadShot(spent.card);
  assert.deepEqual([asked, spent.says(spent.card)], [3, 'Screenshot could not be read'], 'nothing is asked while the hour is spent');
});

test('an answer that is not the source is not shown as it, and the next tap asks again', async () => {
  const answers = [{ ok: false, status: 404, text: async () => 'the site\'s 404 page' }, { ok: true, text: async () => '<!doctype html>' }];
  const p = page({ fetch: async () => answers.shift() });
  await p.d.show(p.card, 'html');
  assert.match(p.card.source, /could not be read: answered HTTP 404/);
  assert.deepEqual(p.notes, ['The source of a page is not shown']);
  await p.d.show(p.card, 'html');
  await p.d.show(p.card, 'html');
  assert.deepEqual([p.card.source, answers.length], ['<!doctype html>', 0]);
});

test('a search that finds nothing in this folder counts what the others hold', () => {
  const { d } = page(), other = d.groups.find((g) => g.top !== 'main').items[0];
  d.q = other.label;
  if (d.filteredGroups.length) d.q = other.title;
  assert.ok(d.elsewhere > 0);
  d.filter = 'all';
  assert.equal(d.elsewhere, 0, 'every folder is already looked in');
});
