// alpineComponents/held-doc.js — which text a held call's document is read
// from. A doc-release/1 record names the branch that drafted it, but its held
// text is in the record, so the branch's copy can be main's wording unchanged
// (owner, 2026-12-16: "None of the 4 held edits could be marked on
// claude/chat-threads-rename's copy"). Read so, the edits are marked against
// main's text; a branch that carries the new text is still read as the copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, startAlpine } from './bootstrap.mjs';

const { window } = makeWindow({ html: `<!doctype html><html><body></body></html>` });
const TEXTS = { 'claude/rename': 'Old wording here.\n', main: 'Old wording here.\n', 'claude/carries': 'New wording here.\n' };
const reads = [], marks = [];
window.TOKEN = 'tkn';
window.GH = class { constructor(o) { this.ref = o.ref; } async get() { reads.push(this.ref); return { text: TEXTS[this.ref] }; } };
window.RepoAddress = { parse: (s) => { const m = /^([^@:]+)@([^:]+):(.+)$/.exec(s); return m && { repo: m[1], ref: m[2], path: m[3] }; } };
window.CallAnswer = { fileOf: (c) => { const a = window.RepoAddress.parse(c.file); return a && { repo: a.repo, ref: a.ref, path: a.path }; } };
window.HeldEdits = { mark: async (box, md, o) => { marks.push({ ref: o.file.ref, held: o.held }); return { count: 1 }; }, draft: () => ({ decisions: [] }) };
window.marked = { parse: (s) => '<p>' + s + '</p>' };
window.DOMPurify = { sanitize: (h) => h };
window.mdDoc = { html: (s) => '<p>' + s + '</p>' };
window.gh = { load: async () => {} };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/held-doc.js']);
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

const open = async (ref) => {
  reads.length = 0; marks.length = 0;
  window.opts = { call: { id: 'x-' + ref, file: 'me/home@' + ref + ':CLAUDE.md', edits: [{ from: 'Old wording here.', to: 'New wording here.' }] } };
  const host = window.document.createElement('div');
  host.setAttribute('x-data', 'heldDoc(window.opts)');
  window.document.body.replaceChildren(host);
  Alpine.initTree(host);
  for (let i = 0; i < 50 && !marks.length; i++) await tick();
  return Alpine.$data(host);
};

test('a branch without the held text is passed over for main, the edits marked against their old text', async () => {
  const d = await open('claude/rename');
  assert.deepEqual(reads, ['claude/rename', 'main']);
  assert.deepEqual(marks, [{ ref: 'main', held: false }]);
  assert.equal(d.reading, 'main');
});

test('a branch that carries the held text is read as the copy Approve releases', async () => {
  const d = await open('claude/carries');
  assert.deepEqual(reads, ['claude/carries']);
  assert.deepEqual(marks, [{ ref: 'claude/carries', held: true }]);
  assert.equal(d.reading, 'claude/carries');
});

test('the strip names the document Approve approves, with its repository and path', async () => {
  runLib(window, 'lib/kits/doc-kinds.js');
  await open('claude/carries');
  const strip = window.document.querySelector('[data-held-doc-strip]'), kind = window.DocKinds.of('CLAUDE.md');
  assert.ok(kind.kind.icon && strip.querySelector('i.' + kind.kind.icon), 'under the mark of its kind');
  assert.equal(strip.querySelector('i.' + kind.kind.icon).getAttribute('aria-label'), kind.kind.one);
  const name = window.document.querySelector('[data-held-doc-strip] [data-held-doc-name]');
  assert.match(name.textContent, /^\s*home:\s*CLAUDE\.md\s*$/, 'the address once');
  assert.equal(name.getAttribute('data-title-tip'), 'me/home:CLAUDE.md');
});
