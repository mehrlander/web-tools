// kits/held-edits.js, the browser kit (held-edits.test.mjs holds the hook,
// skills/hooks/held-edits.py): a document's held edits on its render, as the
// viewer's Preview and the Docs view's document card (alpineComponents/
// held-doc.js) draw them. Held here: the options the card relies on (phase 1b
// of inquiry doc-release-u24wev): `call` draws one call's edits alone, `head:
// false` leaves out the head line the card replaces with its strip, `always`
// draws past the reader's switch, and `onChange` hears a chip's decision,
// which `draft` then reads.
//
// md-diff, marked and the release list are stubbed: their own suites hold them.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWindow, until, withReads } from './bootstrap.mjs';

const DOC = 'One.\n\nTwo.\n\nThree.\n';
const call = (id, edits, branch = 'claude/docs/docs') => ({ id, open: true, kind: 'documentation', question: 'Q ' + id,
  file: 'me/widget@' + branch + ':docs/x.md', edits });
const CALLS = [call('c1-a', [{ from: 'One.', to: 'First.' }, { from: 'Three.', to: 'Third.' }]), call('c1-b', [{ from: 'Two.', to: 'Second.' }])];

const { window } = makeWindow();
window.GH = function () {};
withReads(window);
window.TOKEN = 'tkn';
window.esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
window.gh = { load: async () => {} };
window.marked = { parse: (s) => String(s).split('\n\n').map((p) => '<p>' + p + '</p>').join('') };
window.UserCalls = { fileKey: (f) => String(f).replace(/@[^:]+:/, ':'), href: (c) => '#' + c.id };
// Held edits come from the doc-release store alone; the user-call store holds none.
const RELEASES = { list: async () => CALLS, href: (c) => '#' + c.id, isHold: (c) => c?._source === 'doc-release' || /^doc-/.test(c?.schema || '') };
window.DocReleases = RELEASES;
window.CallAnswer = { summary: (d) => d.join(',') };
window.mdDiff = {
  blocks: (md) => String(md).split('\n\n').map((text) => ({ text })),
  render: async (host, a, b) => { host.innerHTML = '<div class="md-diff-change"><span class="md-diff-idx"></span>' + b + '</div>'; },
};
window.eval(readFileSync(new URL('../../lib/kits/repo-address.js', import.meta.url), 'utf8'));
window.eval(readFileSync(new URL('../../lib/kits/panel-tip.js', import.meta.url), 'utf8'));
window.eval(readFileSync(new URL('../../lib/kits/held-edits.js', import.meta.url), 'utf8'));
const H = window.HeldEdits;
const render = () => {
  const box = window.document.createElement('div');
  box.innerHTML = window.marked.parse(DOC);
  window.document.body.append(box);
  return box;
};
const file = { repo: 'me/widget', ref: 'main', path: 'docs/x.md' };

test('every open call on the file draws, under a head line, by default', async () => {
  const box = render();
  const r = await H.mark(box, DOC, { file });
  assert.equal(r.count, 3);
  assert.ok(box.querySelector('[data-held-edits-head]'), 'the head line counts them');
  box.remove();
});

test('an edit whose text is not on the page is counted and said, before a tap and after', async () => {
  const box = render(), was = RELEASES.list;
  RELEASES.list = async () => [call('c2', [{ from: 'One.', to: 'First.' }, { from: 'Not here.', to: 'x' }]), call('c3', [{ from: 'Nor here.', to: 'y' }])];
  const says = () => [...box.querySelectorAll('[data-held-call]')].map((x) => x.dataset.heldCall + ' ' + x.querySelector('[data-held-count]').textContent + ' '
    + (x.querySelector('[data-held-missed]')?.getAttribute('aria-label') || ''));
  const want = ['c2 2 1 edit is not shown: the text to change was not found on this page', 'c3 1 1 edit is not shown: the text to change was not found on this page'];
  try {
    await H.mark(box, DOC, { file });
    assert.deepEqual(says(), want);
    box.querySelector('[data-act="confirmed"]').click();
    assert.deepEqual(says(), want);
  } finally { RELEASES.list = was; H.forget({ id: 'c2' }); box.remove(); }
});

test('held records that could not be read are said, not taken for none', async () => {
  const box = render(), was = RELEASES.list, noted = [];
  window.__note = (e, o) => noted.push(o.why);
  try {
    RELEASES.list = async () => { throw Object.assign(new Error('403'), { status: 403 }); };
    await H.mark(box, DOC, { file });
    assert.match(box.querySelector('[data-held-unread]').textContent, /Held edits could not be read/);
    assert.equal(noted.length, 1);
    RELEASES.list = async () => Object.assign([], { unread: [{ id: '44-2', error: 'the answer was cut short' }] });
    await H.mark(box, DOC, { file });
    assert.match(box.querySelector('[data-held-unread]').textContent, /1 held record could not be read: 44-2/);
    RELEASES.list = async () => [];
    await H.mark(box, DOC, { file });
    assert.equal(box.querySelector('[data-held-edits-head]'), null, 'and nothing is said when there is nothing');
  } finally { RELEASES.list = was; delete window.__note; box.remove(); }
});

test('the reader\'s switch reaches the readings on the page and holds on to none that left it', async () => {
  const box = render(), gone = render();
  await H.mark(box, DOC, { file });
  await H.mark(gone, DOC, { file });
  gone.remove();
  try {
    H.setOn(false);
    await until(() => !box.querySelector('[data-held-edit]'), 'the edits to go');
    assert.ok(gone.querySelector('[data-held-edit]'));
  } finally { H.setOn(true); await until(() => box.querySelector('[data-held-edit]'), 'the edits again'); box.remove(); }
});

test('`call` draws that call\'s edits alone, and `head: false` leaves the head line to the host', async () => {
  const box = render();
  const r = await H.mark(box, DOC, { file, call: 'c1-a', head: false });
  assert.equal(r.count, 2);
  assert.deepEqual([...box.querySelectorAll('[data-held-edit]')].map((x) => x.dataset.heldEdit), ['c1-a:0', 'c1-a:1']);
  assert.equal(box.querySelector('[data-held-edits-head]'), null);
  box.remove();
});

test('`always` draws past the reader\'s switch, which still hides them on a reading', async () => {
  H.setOn(false);
  const box = render();
  try {
    assert.equal((await H.mark(box, DOC, { file, call: 'c1-a', head: false })).count, 0, 'a reading honours the switch');
    assert.equal((await H.mark(box, DOC, { file, call: 'c1-a', head: false, always: true })).count, 2);
  } finally { H.setOn(true); box.remove(); }
});

test('a chip\'s decision reaches `onChange` and the draft, and `forget` drops it', async () => {
  const heard = [];
  const box = render();
  await H.mark(box, DOC, { file, call: 'c1-a', head: false, onChange: (c) => heard.push(c.id) });
  box.querySelector('[data-held-edit="c1-a:1"] [data-act="discarded"]').click();
  assert.deepEqual(heard, ['c1-a']);
  assert.deepEqual([...H.draft(CALLS[0]).decisions], ['open', 'discarded']);
  H.forget(CALLS[0]);
  assert.deepEqual([...H.draft(CALLS[0]).decisions], ['open', 'open']);
  box.remove();
});

test('each number\'s tip is its own edit\'s line, and says so where none is written', async () => {
  CALLS[0].edits[0].why = 'Names the file.';
  const box = render();
  await H.mark(box, DOC, { file, call: 'c1-a', head: false });
  const tip = (i) => box.querySelector(`[data-held-edit="c1-a:${i}"] [data-act="call"]`).dataset.titleTip;
  assert.equal(tip(0), 'Names the file.');
  assert.equal(tip(1), 'Edit 2 of 2. No line written about it.');
  delete CALLS[0].edits[0].why;
  box.remove();
});

test('the number drops a panel at the number, with its reasons, and a note kept in the draft', async () => {
  CALLS[0].edits[0].why = 'Names the file.';
  const box = render();
  await H.mark(box, DOC, { file, call: 'c1-a', head: false });
  const chip = box.querySelector('[data-held-edit="c1-a:0"]');
  chip.querySelector('[data-act="call"]').click();
  const panel = box.querySelector('[data-held-edit-panel="c1-a:0"]');
  assert.ok(panel, 'the panel opens in place, not a new page');
  assert.match(panel.textContent, /Names the file\./);
  const ta = panel.querySelector('textarea');
  ta.value = 'Keep it.';
  ta.dispatchEvent(new window.Event('input'));
  assert.equal(H.draft(CALLS[0]).notes[0], 'Keep it.');
  assert.deepEqual([...panel.querySelectorAll('a, button, textarea')].map((x) => x.getAttribute('aria-label') || x.placeholder), ['Your note on edit 1'],
    'the panel offers a note and no full form');
  chip.querySelector('[data-act="call"]').click();
  assert.equal(box.querySelector('[data-held-edit-panel]'), null, 'a second tap closes it');
  chip.querySelector('[data-act="call"]').click();
  assert.equal(box.querySelector('[data-held-edit-panel] textarea').value, 'Keep it.', 'and a third shows the kept note');
  H.forget(CALLS[0]);
  delete CALLS[0].edits[0].why;
  box.remove();
});

test('a hold of one edit speaks for it, and the panel gives the backstory', async () => {
  const rel = { id: '9-1', kind: 'documentation', _source: 'doc-release', question: 'Names the file', why: 'The owner asked where it lives', session: 'abcd1234', created: '2026-12-27T22:08:52+00:00',
    file: CALLS[0].file, open: true, edits: [{ from: CALLS[0].edits[0].from, to: CALLS[0].edits[0].to }], proposition: { n: 9, title: 'Where files live', animal: '🐰' } };
  const box = render();
  await H.mark(box, DOC, { file, record: rel, head: false, always: true });
  box.querySelector('[data-held-edit="9-1:0"] [data-act="call"]').click();
  const panel = box.querySelector('[data-held-edit-panel]');
  assert.match(panel.textContent, /^Names the file/);
  assert.match(panel.querySelector('[data-held-edit-backstory]').textContent, /The owner asked where it lives.*🐰 9.*Where files live.*Dec 27/s);
  assert.deepEqual([...panel.querySelectorAll('a')].map((x) => x.getAttribute('href').split('/pages/')[1]), ['matter.html#id=9', 'session.html#id=abcd1234']);
  window.document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(box.querySelector('[data-held-edit-panel]'), null, 'a press outside closes it');
  box.remove();
});

test('a button opens the reasons and backstory alone, on hover or a tap, and a click closes it', async () => {
  const box = window.document.createElement('div'), btn = window.document.createElement('button');
  box.append(btn);
  window.document.body.append(box);
  H.story(btn, { edits: [{ why: 'Names the file' }], why: 'The owner asked where it lives', session: 'abcd1234' }, 0);
  const panel = () => box.querySelector('[data-edit-story]');
  btn.click();
  await until(panel, 'the panel to open on a tap');
  assert.match(panel().textContent, /^Names the file.*The owner asked where it lives/s);
  assert.equal(panel().querySelector('textarea'), null);
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  panel().click();
  assert.equal(panel(), null, 'a click on the panel closes it');
  const enter = new window.Event('pointerenter');
  enter.pointerType = 'mouse';
  btn.dispatchEvent(enter);
  await until(panel, 'the panel to open on hover');
  btn.click();
  assert.deepEqual([panel(), btn.getAttribute('aria-expanded')], [null, 'false']);
  box.remove();
});

test('branch-free doc-release/1 records mark on main and pass opts.record directly', async () => {
  const rel = {
    schema: 'doc-release/1', id: 'rel-x', open: true, status: 'held',
    kind: 'documentation', question: 'Rel X', _source: 'doc-release',
    file: 'me/widget:docs/x.md', edits: [{ from: 'Two.', to: '2.' }],
  };
  window.DocReleases = {
    list: async () => [],
    href: (c) => '?view=docs&item=' + c.id, isHold: RELEASES.isHold,
  };
  const box = render();
  try {
    const r = await H.mark(box, DOC, { file, call: 'rel-x', record: rel });
    assert.equal(r.count, 1);
    const head = box.querySelector('[data-held-edits-head]');
    assert.equal(head.querySelector('[data-held-count]').getAttribute('aria-label'), '1 held edit in doc-releases/');
    assert.equal(head.querySelector('a').getAttribute('href'), '?view=docs&item=rel-x');
  } finally {
    window.DocReleases = RELEASES;
    box.remove();
  }
});

test('a host with a slot in its header gets the head line there, and a later document clears it', async () => {
  const host = window.document.createElement('div');
  host.dataset.heldEditsHost = '';
  host.innerHTML = '<div><span data-held-edits-slot></span></div>';
  window.document.body.append(host);
  const slot = host.querySelector('[data-held-edits-slot]');
  const box = render();
  host.append(box);
  await H.mark(box, DOC, { file });
  assert.ok(slot.querySelector('[data-held-edits-head]'), 'the head line is in the slot');
  assert.equal(box.querySelector('[data-held-edits-head]'), null, 'and not on the document');
  assert.equal(slot.querySelectorAll('[data-held-call]').length, 2, 'one cluster per call');
  box.querySelector('[data-held-edit="c1-a:0"] [data-act="confirmed"]').click();
  assert.equal(slot.querySelector('[data-held-call="c1-a"] [data-held-tally="confirmed"]').textContent, '1');
  H.forget(CALLS[0]);
  // The next document the host reads has no held edit: its mark clears the slot.
  box.remove();
  const next = render();
  host.append(next);
  await H.mark(next, DOC, { file: { ...file, path: 'docs/other.md' } });
  assert.equal(slot.querySelector('[data-held-edits-head]'), null);
  H.unmark(next);
  host.remove();
});

test('slides that share one header each draw in the slot they name, and a neighbour does not clear it', async () => {
  const strip = window.document.createElement('div');
  strip.innerHTML = '<div data-slots></div>';
  window.document.body.append(strip);
  const slide = () => {
    const el = window.document.createElement('div'), slot = window.document.createElement('span'), box = render();
    slot.dataset.heldEditsSlot = '';
    strip.querySelector('[data-slots]').append(slot);
    el.dataset.heldEditsHost = '';
    el.__heldSlot = slot;
    el.append(box);
    strip.append(el);
    return { slot, box };
  };
  const a = slide(), b = slide();
  await H.mark(a.box, DOC, { file });
  await H.mark(b.box, DOC, { file: { ...file, path: 'docs/other.md' } });
  assert.ok(a.slot.querySelector('[data-held-edits-head]'), 'the first slide keeps its line');
  assert.equal(b.slot.querySelector('[data-held-edits-head]'), null, 'the second has no held edit');
  assert.equal(a.box.querySelector('[data-held-edits-head]'), null);
  strip.remove();
});
