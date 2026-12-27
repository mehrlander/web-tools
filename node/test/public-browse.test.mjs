// alpineComponents/public-browse.js — windowing, memoized filtering, and
// precomputed totalSize keep large public repos from rendering thousands of DOM
// rows at once while keeping full file counts, filtering, and expansion intact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const TOTAL = 400;
const FILES = Array.from({ length: TOTAL }, (_, i) => ({
  path: `dir/${String(i).padStart(4, '0')}${i === 350 ? '-needle' : ''}.txt`,
  size: i + 1,
}));
const EXPECTED_BYTES = FILES.reduce((s, f) => s + f.size, 0);

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="pb" x-data="publicBrowse()"></div></body></html>`,
  url: 'https://localhost/web-tools/app/',
});
window.GH = class {
  static refFor() { return 'main'; }
  static async flatTree() { return FILES.map((f) => ({ ...f })); }
  rawUrl(p) { return 'https://raw.example/' + p; }
};
window.RepoAddress = {
  github: {
    tree: (r, ref) => `https://github.com/${r}/tree/${ref}`,
    blob: (r, ref, p) => `https://github.com/${r}/blob/${ref}/${p}`,
  },
};
window.Traffic = { fmtBytes: (n) => `${n} B` };
window.__app = { publicSeed: 'acme/big-repo' };

const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/public-browse.js']);
const el = window.document.getElementById('pb');
const data = Alpine.$data(el);
for (let i = 0; i < 30 && (data.loading || !el.querySelector('[data-part="item"]')); i++) await tick(2);

test('publicBrowse windows large repos to 150 rows while keeping full counts and totalSize', () => {
  assert.equal(data.files.length, TOTAL);
  assert.equal(data.filtered.length, TOTAL);
  assert.equal(data.totalSize, EXPECTED_BYTES);
  assert.equal(data.visible.length, 150);
  assert.equal(data.more, TOTAL - 150);
  assert.equal(el.querySelectorAll('[data-part="item"]').length, 150);
  assert.equal(el.querySelector('[data-find-input]').getAttribute('data-find-count'), String(TOTAL));
  assert.ok(el.querySelector('[data-public-more]'));
});

test('Show more expands by 200 and Show all renders the remaining rows', async () => {
  el.querySelector('[data-public-more-page]').click();
  await tick(3);
  assert.equal(data.limit, 350);
  assert.equal(el.querySelectorAll('[data-part="item"]').length, 350);
  assert.equal(data.more, 50);

  el.querySelector('[data-public-more-all]').click();
  await tick(3);
  assert.equal(data.limit, TOTAL);
  assert.equal(el.querySelectorAll('[data-part="item"]').length, TOTAL);
  assert.equal(data.more, 0);
});

test('filtering searches past the initial window and resets limit when changed', async () => {
  data.filter = 'needle';
  await tick(3);
  assert.equal(data.limit, 150, 'limit resets when filter changes');
  assert.equal(data.filtered.length, 1);
  assert.equal(data.filtered[0].path, 'dir/0350-needle.txt');
  assert.equal(el.querySelectorAll('[data-part="item"]').length, 1);

  data.filter = '';
  await tick(3);
  assert.equal(data.limit, 150);
  assert.equal(data.filtered.length, TOTAL);
  assert.equal(el.querySelectorAll('[data-part="item"]').length, 150);
});

test('filtered getter memoizes identical file list and query', () => {
  data.filter = 'txt';
  const a = data.filtered;
  const b = data.filtered;
  assert.equal(a, b, 'repeated read returns the memoized array');
});

test('what is typed or pasted names the repository and the ref it says', () => {
  window.AssistantMark = { PREFIX_RE: /^claude\//i };
  for (const [typed, repo, ref] of [['a/b', 'a/b', ''], ['a/b/', 'a/b', ''], ['a/b@dev', 'a/b', 'dev'], ['a/b@claude/x', 'a/b', 'claude/x'], ['a', '', ''],
    ['https://github.com/a/b', 'a/b', ''], ['github.com/a/b/tree/dev', 'a/b', 'dev'], ['https://github.com/a/b/blob/dev/lib/x.js?plain=1', 'a/b', 'dev'],
    ['https://github.com/a/b/tree/claude/x', 'a/b', 'claude/x'], ['https://github.com/a/b/issues/3', 'a/b', '']]) {
    assert.deepEqual({ ...data.parse(typed) }, { repo, ref }, typed);
  }
});

test('the last listing and the last file asked for are the ones shown, and a branch not named is the default one', async () => {
  const { refFor, flatTree } = window.GH, held = {}, asked = [];
  const hold = (k) => new Promise((r) => { held[k] = r; });
  window.GH.refFor = () => '';
  window.GH.flatTree = async (repo, ref) => { asked.push(repo + '@' + ref); await hold(repo); return [{ path: 'README.md', size: 1 }]; };
  window.fetch = async () => { const of = data.repo; await hold('text of ' + of); return { ok: true, text: async () => of }; };
  data.input = 'me/one'; const one = data.browse();
  data.input = 'me/two'; const two = data.browse();
  held['me/two'](); await two; held['me/one'](); await one;
  assert.deepEqual([data.repo, data.loading, asked], ['me/two', false, ['me/one@HEAD', 'me/two@HEAD']]);
  const early = data.open('README.md');
  data.input = 'me/one'; const again = data.browse(); held['me/one'](); await again;
  const late = data.open('README.md');
  held['text of me/one'](); await late; held['text of me/two'](); await early;
  assert.equal(data.preview.text, 'me/one');
  const noted = []; window.__note = (e, about) => noted.push(about.why);
  window.GH.flatTree = async () => { throw Object.assign(new Error('x'), { status: 403 }); };
  await data.browse();
  await until(() => /Try again within the hour/.test(el.textContent), 'the reason');
  assert.equal(noted.length, 1);
  Object.assign(window.GH, { refFor, flatTree });
});

test('a list GitHub cut short is counted as a part of the whole', async () => {
  window.GH.flatTree = async () => Object.assign(FILES.slice(0, 2), { truncated: true });
  data.input = 'acme/huge';
  await data.browse();
  await until(() => el.querySelector('[data-public-count]')?.textContent === '2+ files', '2+ files');
});
