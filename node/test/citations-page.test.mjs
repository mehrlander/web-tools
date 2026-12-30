// pages/citations.html: the chapters are listed when one of its two files cannot be
// read, a chapter's bills open under it, and a long list is drawn a part at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/citations.html' });
const chapter = (n) => ({ bills: n, citations: n, topBills: { ['HB ' + n]: n } });
const bills = (n) => ({ bills: 9, chapters: n, biennia: ['a'], citations: { rcw: 99 }, index: Object.fromEntries(Array.from({ length: n }, (_, i) => ['RCW ' + (i + 1) + '.01', chapter(i + 1)])) });
const BILLS = 'mehrlander/wa-bills:bills/index/citation-index.json', REG = 'mehrlander/web-tools-private:state/entities.json';
const reg = { rcwByRepo: { home: { 'RCW 2.01': 5 }, fn: { 'RCW 2.01': 1, 'RCW 3.01': 9 }, bills: { 'RCW 1.01': 50 } } };
async function open(files, hash = '') {
  const p = await openPage(window, 'citations.html', { gh: fakeGH({ files }), hash });
  await until(() => !p.data().loading, 'the files');
  await tick();
  return { p, d: p.data(), rows: () => [...p.root.querySelectorAll('td a')].map((a) => a.textContent) };
}

test('the chapters the repositories discuss come first, the most discussed at the top', async () => {
  const { d, rows } = await open({ [BILLS]: bills(5), [REG]: reg });
  assert.deepEqual(rows(), ['RCW 3.01', 'RCW 2.01']);
  assert.match(d.headline, /^9 bills · 99 RCW citations · 2\/2 chapters we discuss/);
  d.go({ only: 'all' });
  await until(() => rows().length === 5, 'every chapter');
  assert.deepEqual(rows(), ['RCW 3.01', 'RCW 2.01', 'RCW 5.01', 'RCW 4.01', 'RCW 1.01']);
});

test('without the second file every chapter is listed, whatever the address says, and the page says why', async () => {
  const files = { [BILLS]: bills(5), [REG]: 503 }, { p, rows } = await open(files, '#only=joined');
  assert.equal(rows().length, 5);
  await p.says('Which repositories discuss a chapter could not be read');
  await p.says('(503)');
  files[REG] = reg;
  await p.tap('Try again');
  await until(() => rows().length === 2, 'the chapters discussed');
});

test('without the first file the page says why, and reads it again at a tap', async () => {
  const files = { [BILLS]: 500, [REG]: reg }, { p, rows } = await open(files);
  await p.says('The bill index could not be read: GitHub had a fault of its own (500)');
  files[BILLS] = bills(5);
  await p.tap('Try again');
  await until(() => rows().length === 2, 'the chapters');
});

test('a chapter\'s bills open under it', async () => {
  const { p } = await open({ [BILLS]: bills(5), [REG]: reg });
  const opener = p.root.querySelector('td button');
  assert.equal(opener.textContent.trim(), '3');
  await p.tap(opener);
  assert.equal(opener.getAttribute('aria-expanded'), 'true');
  await p.says('heaviest citers of RCW 3.01');
  const body = [...p.root.querySelectorAll('tbody')].find((b) => /RCW 3\.01/.test(b.textContent));
  assert.match(body.textContent, /HB 3/);
});

test('a long list is drawn 200 chapters at a time, and searched whole', async () => {
  const { p, d, rows } = await open({ [BILLS]: bills(450), [REG]: reg }, '#only=all');
  assert.equal(rows().length, 200);
  await p.tap('Show 200 more of 450');
  assert.equal(rows().length, 400);
  d.go({ q: 'RCW 1.01' });
  await until(() => rows().length === 1, 'the last chapter');
});
