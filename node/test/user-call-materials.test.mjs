// alpineComponents/user-call-form.js — a call's materials pane. A PR or a
// branch opens as the branch page, framed in the pane, with GitHub as the mark
// beside its name; before 2026-11-03 its slide held only a button out to
// GitHub, which read as an empty container (owner, 2026-11-03).
//
// Driven over a fake GH holding one decision call with a PR, a branch and a
// plain URL among its materials.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private';
const CALL = { id: 'c0ffee02-mats', session: 'c0ffee02', kind: 'decision', question: 'Ship the widget?',
  brief: 'The widget is ready.', recommend: 'Ship it',
  materials: [{ kind: 'pr', ref: 'me/widget#12', label: 'The change' },
              { kind: 'branch', ref: 'me/widget@claude/try-it' },
              { kind: 'url', ref: 'https://example.com/notes', label: 'Notes elsewhere' },
              { kind: 'file', ref: 'me/private@abc1234:inquiries/widget.md', label: 'The record' }] };
const gh = fakeGH({
  files: { [STORE + ':user-calls/c0ffee02-mats.json']: CALL, 'me/private@abc1234:inquiries/widget.md': '---\nid: widget\ntitle: Widget\n---\n\n# Widget\n' },
  answers: { '/user': { login: 'owner' } },
});

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="form" x-data="userCallForm(window.__form)"></div></body></html>` });
window.GH = gh.GH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.marked = { parse: (t) => t };
window.DOMPurify = { sanitize: (h) => h };
window.__form = { src: STORE + ':user-calls/c0ffee02-mats.json' };

const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/user-call-form.js']);
const root = () => window.document.getElementById('form');
const data = () => Alpine.$data(root());
await until(() => data().c && data().mats.length, 'the materials');
await tick(4);
const mat = (kind) => data().mats.find((m) => m.src === kind);
const slideOf = (kind) => root().querySelectorAll('[data-slide]')[data().mats.findIndex((m) => m.src === kind)];

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('a PR material opens as the branch page, framed, with GitHub beside its name', () => {
  const m = mat('pr');
  assert.equal(m.label, 'The change · #12');
  assert.equal(m.href, 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=me/widget&pr=12');
  assert.equal(m.peek.kind, 'html');
  assert.equal(m.peek.url, m.href);
  assert.equal(m.gh, 'https://github.com/me/widget/pull/12');
});

test('a branch material does the same, at its branch', () => {
  const m = mat('branch');
  assert.equal(m.href, 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=me/widget@claude%2Ftry-it');
  assert.equal(m.peek.kind, 'html');
  assert.match(m.gh, /^https:\/\/github\.com\/me\/widget\/tree\/claude\/try-it$/);
});

test('the PR slide frames the page, with no button out to GitHub', async () => {
  const slide = await until(() => slideOf('pr'), 'the slides');
  assert.ok(slide.querySelector('iframe'), 'the slide holds the framed branch page');
  assert.equal(slide.querySelector('iframe').getAttribute('src'), mat('pr').href);
  assert.equal([...slide.querySelectorAll('a')].filter((a) => /github\.com/.test(a.getAttribute('href') || '')).length, 0);
});

test('the PR header carries the GitHub mark, shown, at the PR\'s own address', async () => {
  data().at = data().mats.findIndex((m) => m.src === 'pr');
  await tick(4);
  const a = root().querySelector('a[data-title-tip="On GitHub"]');
  assert.ok(a, 'the mark is in the header');
  assert.notEqual(a.style.display, 'none', 'shown while the PR is current');
  assert.equal(a.getAttribute('href'), mat('pr').gh);
  assert.ok(a.querySelector('i').classList.contains('ph-github-logo'));
});

test('a plain URL, which nothing here can frame, keeps its one way out', () => {
  const m = mat('url');
  assert.equal(m.peek, null);
  assert.deepEqual([...slideOf('url').querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent.trim()]),
    [['https://example.com/notes', 'Open Notes elsewhere']]);
});

// marked reads the closing fence of a leading YAML block as a heading's
// underline, so the fields drew as one large heading (owner's phone, 2026-12-24).
test('a document material is drawn without its front matter', async () => {
  const m = mat('file');
  assert.equal(m.peek.kind, 'md');
  data().go(data().mats.indexOf(m));
  await until(() => m.peek.html, 'the document');
  assert.equal(m.peek.html.trim(), '# Widget');
});

test('on its own page the call offers its note as one icon, which asks the FAB for the form', () => {
  const buttons = [...root().querySelectorAll('[data-note-on-call]')].filter((b) => b.closest('[data-call-question]'));
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].textContent.trim(), '', 'an icon, no words');
  assert.ok(buttons[0].querySelector('.ph-note-pencil'), 'the add-note glyph of docs/action-icons.csv');
  assert.ok(buttons[0].getAttribute('aria-label'));
  let asked = null;
  window.addEventListener('web-tools:open-drawer', (e) => { asked = e.detail; }, { once: true });
  buttons[0].click();
  assert.equal(asked?.note, true);
});
