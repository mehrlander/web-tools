// alpineComponents/file-review.js: the pair a card shows and the words it uses
// when it cannot show it. Answers that come out of order, reads that fail, and
// a file renamed or deleted on the branch. What opening a card costs, and what
// each kind of file is shown as, are in file-review-card.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
const REPO = 'me/w', gates = new Map(), renders = [], kits = [], drawn = [];
let missing = [];
// Text at a ref, held back while a gate on it is shut.
const at = (ref, text) => async () => { await gates.get(ref); return text; };
const files = {
  [REPO + '@tip:a.md']: at('tip', '---\nname: a\n---\n# At the tip\n'), [REPO + '@old:a.md']: at('old', '# Old\n'), [REPO + '@one:a.md']: at('one', '# One\n'),
  [REPO + '@two:a.md']: at('two', '# Two\n'),
  [REPO + '@tip:new.js']: 'new name', [REPO + '@one:new.js']: 'renamed already', [REPO + '@old:was.js']: 'old name',
  [REPO + '@tip:doc.pdf']: new Uint8Array([1, 2, 3]), [REPO + '@tip:gone.js']: 403,
};
const commits = [{ sha: 'two', parents: [{ sha: 'one' }], commit: { message: 'second' } }, { sha: 'one', parents: [{ sha: 'old' }], commit: { message: 'first' } }];
let history = commits;
const fake = fakeGH({ files, answers: { commits: () => history } });
window.GH = fake.GH;
window.gh = globalThis.gh = { load: async (f) => {
  kits.push(f);
  if (missing.includes(f)) throw new Error('offline');
  if (f === 'kits/cm6-merge.js') window.cm6Merge = globalThis.cm6Merge = { langFor: () => 'js', split: async (host, o) => { host.textContent = o.a + '|' + o.b; return { destroy() {} }; }, unified: async (host, o) => { host.textContent = o.original + '|' + o.doc; return { destroy() {} }; } };
  if (f === 'kits/md-diff.js') window.mdDiff = { render: async (host, a, b, o) => { drawn.push({ a, b, addr: o.addr }); host.textContent = a + '|' + b; } };
} };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/guide-render.js', 'lib/kits/source-peek.js', 'lib/alpineComponents/file-review.js'], { plugins: ['collapse'] });
const guide = window.GuideRender;
window.GuideRender = { ...guide, needMarked: async () => { if (missing.includes('marked')) throw new Error('offline'); }, render: (src) => ({ html: '<p>' + window.esc(src) + '</p>' }) };

// Each card starts from its own pair, not the last case's pick.
const card = (o) => { window.__compareRef = null; return mount(window, 'fileReview', { props: { repo: REPO, ref: 'tip', base: 'old', baseName: 'main', path: 'a.md', status: 'modified', read: true, open: true, ...o } }); };
const done = (d) => until(() => d.loaded && !d.loading, 'the card to load');
const pick = (base, baseName = base) => window.dispatchEvent(new window.CustomEvent('web-tools:compare-ref', { detail: { repo: REPO, ref: 'tip', base, baseName } }));
const gate = (ref) => { let open; gates.set(ref, new Promise((r) => { open = () => { gates.delete(ref); r(); }; })); return open; };

test('the comparison shown is the last one picked, whatever order the answers come in', async () => {
  const { data: d, done: end } = await card();
  pick('one'); await done(d);
  assert.equal(d.baseText, '# One\n', 'a pick while the first read is on its way is kept');
  const slow = gate('two');
  pick('two'); pick('old'); await done(d);
  slow(); await tick();
  assert.equal(d.baseName, 'old'); assert.equal(d.baseText, '# Old\n');
  const late = gate('one');
  d.versionScope = ['one', 'two']; await d.loadVersions();
  d.stepVersion(d.versionChoices[1]); d.stepVersion(d.versionChoices[0]);
  late(); await done(d);
  assert.deepEqual([d.newText, d.baseText], ['---\nname: a\n---\n# At the tip\n', '# One\n']);
  end();
});

test('a step to an earlier version moves everything that shows or links the file', async () => {
  const { data: d, done: end } = await card();
  await done(d); await until(() => /At the tip/.test(d.readHtml), 'the document');
  d.versionScope = ['one', 'two']; await d.loadVersions();
  d.stepVersion(d.versionChoices[1]); await done(d);
  d.setTab('read'); await until(() => /# One/.test(d.readHtml), 'the document at that version');
  for (const url of [d.newUrl, d.rawUrl]) assert.match(url, /\/one\/a\.md$/);
  // No comparison, after a step: the tip alone, and no tab that would compare.
  d.setTab('diff'); d.pickCompare({ off: true }); await done(d);
  assert.equal(d.newText.includes('At the tip'), true);
  assert.deepEqual([d._tabUsable('diff'), d._tabUsable('mddiff')], [false, false]); assert.equal(d.tab, 'read');
  end();
});

test('a file renamed on the branch is compared under the name each commit has for it', async () => {
  const { data: d, done: end } = await card({ path: 'new.js', prevPath: 'was.js', status: 'renamed' });
  await done(d); assert.equal(d.baseText, 'old name');
  assert.equal(d.baseUrl, 'https://github.com/' + REPO + '/blob/old/was.js', 'and its link names the commit, not the words for it');
  // One edit alone, both of whose sides are after the rename.
  d.versionScope = ['one', 'two']; await d.loadVersions();
  d.stepVersion(d.versionChoices[0]); await done(d);
  assert.deepEqual([d.baseText, d.status], ['renamed already', 'modified']);
  end();
});

test('a file that cannot be read says so, and a missing one is not called unchanged', async () => {
  const none = await card({ path: 'nowhere.js', status: '' });
  await until(() => none.data.error, 'the reason');
  assert.match(none.data.error, /GitHub has no nowhere\.js at either ref/); assert.equal(none.data.status, '');
  const refused = await card({ path: 'gone.js' });
  await until(() => refused.data.error, 'the reason'); assert.match(refused.data.error, /Forbidden/);
  const { data: d, done: end } = await card(); await done(d);
  history = 403; d.versionScope = ['one']; await d.loadVersions();
  assert.equal(d.versions, null); assert.match(d.versionsNote, /could not be read: .*Forbidden/);
  history = commits; await d.loadVersions();
  assert.equal(d.versions.length, 1, 'the next opening asks again'); assert.equal(d.versionsNote, '');
  none.done(); refused.done(); end();
});

test('a document with no renderer shows its source, and a diff brings its own kit', async () => {
  missing = ['marked'];
  const plain = await card(); await until(() => plain.data.readHtml, 'the source');
  assert.match(plain.data.readHtml, /^<pre[^]*# At the tip/);
  missing = ['kits/cm6-merge.js']; window.cm6Merge = null;
  const { data: d, el, done: end } = await card({ path: 'new.js', prevPath: 'was.js', status: 'renamed' }); await done(d);
  d.setTab('diff'); await until(() => /unavailable \(offline\)/.test(readerSees(el)), 'the reason');
  missing = []; d.setView('split'); await until(() => /old name\|new name/.test(el.textContent), 'the comparison');
  plain.done(); end();
});

test('a PDF that will not draw is asked for once', async () => {
  missing = ['kits/pdf.js']; kits.length = 0;
  const { data: d, done: end } = await card({ path: 'doc.pdf', status: 'added' });
  await until(() => /Could not read the PDF: offline/.test(d.pdfNote), 'the reason'); await tick();
  assert.equal(kits.filter((k) => k === 'kits/pdf.js').length, 1);
  missing = []; end();
});

test('a card opened again draws the pane it was left on, and copies only what is there', async () => {
  const { data: d, el, done: end } = await card(); await done(d);
  d.setTab('mddiff'); await until(() => drawn.length, 'the rendered comparison');
  assert.deepEqual(JSON.parse(JSON.stringify(drawn.at(-1))), { a: '# Old\n', b: '# At the tip\n', addr: { repo: REPO, ref: 'tip', path: 'a.md', base: 'old' } }, 'without the frontmatter, and with the address a copied change names');
  d.toggle(); d.toggle(); await until(() => drawn.length > 1, 'it drawn again');
  d.setTab('diff'); assert.equal(d.copyable, null, 'no patch, nothing to copy');
  end();
});

test('the GitHub menu asks for the last commit when it opens, and a hosted card on its load', async () => {
  const asked = () => fake.requests.filter((r) => /commits/.test(r.path) && r.query?.per_page === '1').length;
  const { data: d, done: end } = await card({ status: 'removed' }); await done(d);
  assert.equal(asked(), 0);
  assert.equal(d.quickView, null, 'a deleted document has nothing to open'); end();
  const { data: e, el, done: close } = await card(); await done(e); assert.equal(asked(), 0);
  const menu = el.querySelector('[x-ref=ghMenu]'); menu.open = true; menu.dispatchEvent(new window.Event('toggle'));
  await until(() => e.lastCommit === 'two', 'the commit'); assert.equal(asked(), 1); close();
  const hosted = await card({ hosted: true }); await until(() => hosted.data.lastCommit, 'the hosted card\'s'); hosted.done();
});
