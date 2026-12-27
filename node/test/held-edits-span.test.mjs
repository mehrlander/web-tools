// kits/held-edits.js on the Docs view's held reading (alpineComponents/
// held-doc.js): the call's staging-branch copy is what the card reads, and
// each held edit is drawn where its `to` stands, against main's `from`.
//
// The case that set this down (2026-12-07): a call on docs/CONVERSATION.md
// whose first edit replaced the hard-wrapped opening paragraph AND the rule
// under it, and whose second replaced a bullet together with its
// sub-bullets. Neither is one block's text, so neither was ever placed, and
// the card read main's wording with no mark. Run against the real marked,
// md-doc and md-diff's blocks(); md-diff's render is stubbed, since what is
// held here is where an edit lands and with which two sides.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow } from './bootstrap.mjs';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';

const MAIN = [
  '# Conversation',
  '',
  'Use these rules when chat is the only output channel. Local `CLAUDE.md` rules',
  'override these defaults. Apply repo- and branch-scoped rules per workstream.',
  '',
  '---',
  '',
  '## Every reply',
  '',
  '* **Closing state.** Use exactly one, last.',
  '  - 🟢 **Ready to continue:** A clear path.',
  '  - 🟡 **Pending:** Waiting on an action.',
  '* **Branch anchor.** The first reply names the branch.',
  '* **Guide.** Shape:',
  '',
  '  ```markdown',
  '  ## What this PR does',
  '  <one sentence>',
  '  ```',
  '',
].join('\n');
const EDITS = [
  { from: 'Use these rules when chat is the only output channel. Local `CLAUDE.md` rules\noverride these defaults. Apply repo- and branch-scoped rules per workstream.\n\n---',
    to: 'How a session shapes its replies in chat, from the first line to the closing state.' },
  { from: '* **Closing state.** Use exactly one, last.\n  - 🟢 **Ready to continue:** A clear path.\n  - 🟡 **Pending:** Waiting on an action.',
    to: '* **Closing state.** The reader checks it first. Use one of the following:\n  - 🟢 **Ready to continue:** A clear path, never an instruction.\n  - 🟡 **Pending:** Waiting on an action.\n  - ⚪ **Standing by:** Nothing requested yet.' },
  { from: 'The first reply names the branch.', to: 'The first reply that changes files names the branch.' },
  { from: '  ```markdown\n  ## What this PR does\n  <one sentence>\n  ```', to: '  ```markdown\n  ## What this PR does\n  <one sentence: the reason>\n  ```' },
];
let BRANCH = MAIN;
for (const e of EDITS) BRANCH = BRANCH.replace(e.from, () => e.to);

const { window } = makeWindow();
window.marked = marked;
// kits/md-doc.js sanitizes through DOMPurify, and shows text without it.
window.DOMPurify = createDOMPurify(window);
global.DOMParser = window.DOMParser;
for (const kit of ['guide-render.js', 'md-doc.js', 'md-diff.js']) {
  new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits', kit), 'utf8'))(window, window.document);
}
const drawn = [];
window.mdDiff.render = async (host, a, b) => {
  drawn.push({ a, b });
  host.innerHTML = '<div class="md-diff-change"><span class="md-diff-idx"></span></div>';
};
const CALL = { id: '28cc5a0f-x', open: true, kind: 'documentation', question: 'Q', file: 'me/widget@docs/docs:docs/CONVERSATION.md', edits: EDITS };
window.GH = function () {};
window.TOKEN = 'tkn';
window.esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
window.gh = { load: async () => {} };
window.UserCalls = { fileKey: (f) => String(f).replace(/@[^:]+:/, ':'), href: (c) => '#' + c.id };
// Held edits come from the doc-release store alone; the user-call store holds none.
window.DocReleases = { list: async () => [CALL], href: (c) => '#' + c.id };
window.CallAnswer = { summary: (d) => d.join(',') };
window.eval(readFileSync(new URL('../../lib/kits/held-edits.js', import.meta.url), 'utf8'));
const H = window.HeldEdits;

const render = (md) => {
  const box = window.document.createElement('div');
  box.innerHTML = window.mdDoc.html(md, { proseClass: '' });
  window.document.body.append(box);
  return box;
};

test('on the branch copy (`held`), every edit is found by its `to`, multi-block ones included', async () => {
  drawn.length = 0;
  const box = render(BRANCH);
  const r = await H.mark(box, BRANCH, { file: { repo: 'me/widget', ref: 'docs/docs', path: 'docs/CONVERSATION.md' },
                                        call: CALL.id, held: true, head: false, always: true });
  assert.equal(r.count, 4);
  assert.deepEqual([...box.querySelectorAll('[data-held-edit]')].map((x) => x.dataset.heldEdit).sort(),
                   EDITS.map((_, i) => CALL.id + ':' + i));
  // Each is drawn main's side against the branch's.
  const opening = drawn.find((d) => d.b === EDITS[0].to);
  assert.equal(opening.a, EDITS[0].from);
  assert.ok(drawn.some((d) => d.a === EDITS[1].from && d.b === EDITS[1].to), 'the bullet and its sub-bullets are one change');
  assert.ok(drawn.some((d) => d.b.includes(EDITS[2].to) && d.a.includes(EDITS[2].from)), 'a phrase inside a bullet keeps its bullet');
  // Each change stands in place of what it draws: no part of its text is left beside it.
  const plain = box.cloneNode(true);
  for (const x of plain.querySelectorAll('[data-held-edit-box]')) x.remove();
  assert.match(plain.textContent, /Conversation/);
  assert.doesNotMatch(plain.textContent, /How a session shapes|never an instruction|the reason/);
  H.unmark(box);
  box.remove();
});

test('on main\'s text the same edits are found by their `from`, and unmark puts every element back', async () => {
  drawn.length = 0;
  const box = render(MAIN);
  // Elements and their text; the whitespace between blocks may move.
  const shape = () => [...box.querySelectorAll('*')].map((x) => x.tagName + ':' + x.textContent.replace(/\s+/g, ' ').trim()).join('\n');
  const before = shape();
  const r = await H.mark(box, MAIN, { file: { repo: 'me/widget', ref: 'main', path: 'docs/CONVERSATION.md' },
                                      call: CALL.id, head: false, always: true });
  assert.equal(r.count, 4);
  assert.equal(box.querySelector('hr'), null, 'the rule the opening edit removes is inside its change');
  H.unmark(box);
  assert.equal(shape(), before);
  box.remove();
});

test('`held` draws only the calls held on the branch on screen', async () => {
  const box = render(BRANCH);
  const r = await H.mark(box, BRANCH, { file: { repo: 'me/widget', ref: 'docs/other', path: 'docs/CONVERSATION.md' },
                                        call: CALL.id, held: true, head: false, always: true });
  assert.equal(r.count, 0);
  box.remove();
});

test('an edit that is two items of a longer list is found as those items', async () => {
  drawn.length = 0;
  const main = '# T\n\n* **One.** First.\n\n* **Two.** Second.\n  - sub a\n\n* **Three.** Third.\n\n* **Four.** Fourth.\n';
  const e = { from: '* **Two.** Second.\n  - sub a\n\n* **Three.** Third.', to: '* **Three.** Third, moved up.\n\n* **Two.** Second.\n  - sub a\n  - sub b' };
  const branch = main.replace(e.from, () => e.to);
  const call = { ...CALL, id: '28cc5a0f-list', edits: [e] };
  const list = window.DocReleases.list;
  window.DocReleases.list = async () => [call];
  try {
    for (const [md, ref, held] of [[branch, 'docs/docs', true], [main, 'main', false]]) {
      const box = render(md);
      const r = await H.mark(box, md, { file: { repo: 'me/widget', ref, path: 'docs/CONVERSATION.md' }, call: call.id, held, head: false, always: true });
      assert.equal(r.count, 1, held ? 'on the branch copy' : 'on main');
      assert.ok(drawn.some((d) => d.a === e.from && d.b === e.to));
      assert.equal(box.querySelectorAll('li').length - box.querySelectorAll('[data-held-edit-box] li').length, 2, 'One and Four stay outside the change');
      H.unmark(box);
      box.remove();
    }
  } finally { window.DocReleases.list = list; }
});

// The case of 2026-12-15 (doc release 5bb7471f-closing-state-holding-line):
// an edit that is the head of one list item, its lead sentence and sub-list,
// while the same item goes on with a paragraph the edit leaves alone. It is
// no element's whole text and no one block's, so it went undrawn and the
// reading said "1 of the 3 held edits could not be marked on main's text".
test('an edit that is the head of a longer list item is drawn inside that item', async () => {
  const md = [
    '## Every reply', '',
    '* **Closing state.** Use exactly one, last.', '  - 🟢 **Ready to continue:** A clear path.', '  - 🟡 **Pending:** Waiting.', '',
    '  **Resource-supported states.** Make the lead its link.', '',
    '* **Branch anchor.** The first reply names the branch.', '',
  ].join('\n');
  const edit = { from: '* **Closing state.** Use exactly one, last.\n  - 🟢 **Ready to continue:** A clear path.\n  - 🟡 **Pending:** Waiting.',
                 to: '* **Closing state.** Use exactly one, last. Name what it does.\n  - 🟢 **Ready to continue:** A clear path.\n  - 🟡 **Pending:** Waiting.' };
  const call = { ...CALL, id: '5bb7471f-x', file: 'me/widget:docs/CONVERSATION.md', edits: [edit] };
  const saved = window.DocReleases.list;
  window.DocReleases.list = async () => [call];
  drawn.length = 0;
  const box = render(md);
  const before = box.innerHTML;
  const r = await H.mark(box, md, { file: { repo: 'me/widget', ref: 'main', path: 'docs/CONVERSATION.md' }, call: call.id, head: false, always: true });
  assert.equal(r.count, 1);
  const holder = box.querySelector('[data-held-edit-box]');
  assert.equal(holder.parentElement.tagName, 'LI', 'drawn inside the item it heads');
  assert.ok(holder.parentElement.textContent.includes('Resource-supported states'), 'the rest of the item stays as it was');
  assert.deepEqual(drawn[0], { a: '**Closing state.** Use exactly one, last.\n- 🟢 **Ready to continue:** A clear path.\n- 🟡 **Pending:** Waiting.',
                               b: '**Closing state.** Use exactly one, last. Name what it does.\n- 🟢 **Ready to continue:** A clear path.\n- 🟡 **Pending:** Waiting.' },
                   'both sides lose the bullet marker, so the drawing nests no second bullet');
  H.unmark(box);
  assert.equal(box.innerHTML.replace(/\s+/g, ''), before.replace(/\s+/g, ''));
  box.remove();
  window.DocReleases.list = saved;
});

// A skill's front matter is not rendered on the reading, so an edit to its
// `description:` had nowhere to land (537f7a2a-doc-hold-skill, 2026-12-16).
test('an edit inside the YAML front matter is drawn as YAML at the head of the reading', async () => {
  const md = '---\nname: tend\ndescription: Cultivate a workspace.\n---\n# Tend\n\nBody text.\n';
  const edit = { from: 'description: Cultivate a workspace.', to: 'description: Cultivate a workspace and its inquiries.' };
  const call = { ...CALL, id: '537f7a2a-x', file: 'me/widget:skills/tend/SKILL.md', edits: [edit] };
  const saved = window.DocReleases.list;
  window.DocReleases.list = async () => [call];
  drawn.length = 0;
  const box = render(md.replace(/^---[\s\S]*?---\n/, ''));
  const before = box.innerHTML;
  const r = await H.mark(box, md, { file: { repo: 'me/widget', ref: 'main', path: 'skills/tend/SKILL.md' }, call: call.id, head: false, always: true });
  assert.equal(r.count, 1);
  assert.ok(box.firstElementChild.matches('[data-held-edit-box]'), 'drawn at the head of the reading');
  assert.deepEqual(drawn[0], { a: '```yaml\n' + edit.from + '\n```', b: '```yaml\n' + edit.to + '\n```' });
  H.unmark(box);
  assert.equal(box.innerHTML, before, 'unmark leaves no placeholder');
  box.remove();
  window.DocReleases.list = saved;
});

// Two calls can hold edits to different lines of one list (doc-hold.py
// touching), and each one's sides are the whole list. Drawn one after the
// other, the second found no list left on the reading and nothing said so.
test('edits two calls hold in one block are both drawn, the one inside the other after it', async () => {
  const md = '## R\n\n* **State.** Use one:\n  - **Ready:** Go on.\n  - **Pending:** Wait.\n* **Anchor.** Name it.\n';
  const item = md.slice(6, md.indexOf('\n* **Anchor'));
  const call = (id, a, b, from = item) => ({ ...CALL, id, file: 'me/widget:docs/x.md', edits: [{ from, to: from.replace(a, b) }] });
  const calls = [call('3-1', 'Wait.', 'Wait here.', '  - **Pending:** Wait.'), call('1-1', 'Use one:', 'Use just one:'), call('2-1', 'Go on.', 'Go on now.')];
  const saved = window.DocReleases.list;
  window.DocReleases.list = async () => calls;
  drawn.length = 0;
  try {
    const box = render(md), before = box.innerHTML;
    for (let k = 0; k < 2; k++) {   // drawn again, as the reader's switch does
      const r = await H.mark(box, md, { file: { repo: 'me/widget', ref: 'main', path: 'docs/x.md' }, always: true });
      assert.equal(r.count, 3);
      assert.deepEqual([...box.querySelectorAll('[data-held-edit]')].map((x) => x.dataset.heldEdit), ['1-1:0', '2-1:0', '3-1:0']);
      assert.equal(box.querySelectorAll('[data-held-edits-head] [data-held-call]').length, 3, 'and the head line counts each call');
    }
    assert.equal(drawn[1].b, calls[2].edits[0].to);
    H.unmark(box);
    assert.equal(box.innerHTML.replace(/\s+/g, ''), before.replace(/\s+/g, ''));
    box.remove();
  } finally { window.DocReleases.list = saved; }
});
