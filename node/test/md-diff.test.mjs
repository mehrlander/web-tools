// lib/kits/md-diff.js — the pure half of the rendered-difference kit:
// segmentation, block alignment, word runs, and the standoff marking that lays
// those runs over rendered HTML.
//
// Marking is the part worth a test rather than a look. It resolves every offset
// against the text nodes BEFORE mutating any of them and applies the edits back
// to front, which is exactly the kind of bookkeeping that works on the example
// in front of you and fails on the second change in the same paragraph. So the
// assertions below are mostly about a change that is not the first one, a
// change that crosses an element boundary, and a deletion that has no place in
// the new text to sit in.
//
// Run against the REAL marked and the REAL jsdiff, since what is being pinned
// is the join between their two answers: jsdiff measures the rendered text and
// the walker has to land on the same characters. A stub renderer would agree
// with itself and prove nothing.
//
// What is not here is layout. The swipe track, the container chrome and the
// jump strip are browser measurements; node/render/scenarios cover those.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit, makeWindow, until } from './bootstrap.mjs';
import { marked } from 'marked';
import * as Diff from 'diff';
import createDOMPurify from 'dompurify';

const { window } = makeWindow();
// guide-render runs every marked result through DOMPurify, as the page does.
window.DOMPurify = createDOMPurify(window);
window.marked = marked;
window.Diff = Diff;
global.DOMParser = window.DOMParser;
// md-doc for the section split a heading's copy button reads, and
// swipe-deck too, because the render-level cases below build a real container
// and a container is a deck. The kit is framework-free and does not mind jsdom;
// what it cannot do there is lay anything out, which is why the assertions ask
// which readings a block offers rather than where they sit.
for (const kit of ['guide-render', 'md-doc', 'swipe-deck', 'md-diff']) loadKit(kit, { window });
const mdDiff = window.mdDiff;
const mountHost = () => window.document.body.appendChild(window.document.createElement('div'));

// Render the way the kit's inline view does, so the text the diff measures and
// the text the walker walks come from one tree.
const renderBox = (md) => {
  const box = window.document.createElement('div');
  box.innerHTML = window.GuideRender.render(md, {}).html;
  return box;
};
// Both sides RENDERED, which is the kit's contract: the diff is over what a
// reader sees. Handing it raw markdown on one side and rendered text on the
// other measures the markup too, and the first thing it finds is the newline
// marked puts after every block.
const markPair = (oldMd, newMd) => {
  const box = renderBox(newMd);
  mdDiff.mark(box, mdDiff.runs(renderBox(oldMd).textContent, box.textContent));
  return box;
};

// ── Segmentation ────────────────────────────────────────────────────────────

test('blocks split on blank lines and keep a fence whole', () => {
  const md = [
    'First paragraph.',
    '',
    '```js',
    'const a = 1;',
    '',
    'const b = 2;',
    '```',
    '',
    'Last paragraph.',
  ].join('\n');
  const out = mdDiff.blocks(md).map((b) => b.text);
  assert.equal(out.length, 3);
  assert.equal(out[0], 'First paragraph.');
  assert.match(out[1], /^```js\nconst a = 1;\n\nconst b = 2;\n```$/);
  assert.equal(out[2], 'Last paragraph.');
});

test('blocks ignore leading and trailing blank lines', () => {
  assert.deepEqual(mdDiff.blocks('\n\n  \nOne.\n\n\n').map((b) => b.text), ['One.']);
  assert.deepEqual(mdDiff.blocks(''), []);
});

// A CSV has no blank line, so without `rows` it is one block and one changed
// cell is a change to the whole file.
test('rows makes each line of a CSV a block, and a changed cell one change', () => {
  const csv = 'path,subject\ndocs/a.md,"the first, quoted"\ndocs/b.md,the second\n';
  assert.equal(mdDiff.blocks(csv).length, 1, 'by blank lines the file is one block');
  const rows = mdDiff.blocks(csv, { rows: true });
  assert.deepEqual(rows.map((b) => b.text), ['path,subject', 'docs/a.md,"the first, quoted"', 'docs/b.md,the second']);
  for (const b of rows) assert.equal(csv.slice(b.start, b.start + b.text.length), b.text, 'offsets index the file');
  const next = csv.replace('the second', 'the other');
  const changed = mdDiff.align(csv, next, { rows: true }).filter((s) => s.kind !== 'same');
  assert.equal(changed.length, 1);
  assert.equal(changed[0].old, 'docs/b.md,the second');
  assert.equal(changed[0].new, 'docs/b.md,the other');
});

// ── Frontmatter ─────────────────────────────────────────────────────────────
// Leading frontmatter is a block per property, so a change to one field is a
// change to that field alone, and the title under the closing fence is a
// block of its own though no blank line parts them. skills/user-calls/
// user-call.py splits the same way (node/test/user-call-script.test.mjs
// holds the two to each other).

const FRONT = '---\ntitle: "The pool"\nstatus: current\nsummary: "Account 447 took in $94.1M, and DRS spent it."\n---\n# The pool\n\nBody text.\n';

test('frontmatter is a block per fence and per property, and the heading under it is its own block', () => {
  const bs = mdDiff.blocks(FRONT);
  assert.deepEqual(bs.map((b) => b.text),
    ['---', 'title: "The pool"', 'status: current', 'summary: "Account 447 took in $94.1M, and DRS spent it."', '---', '# The pool', 'Body text.']);
  assert.deepEqual(bs.map((b) => !!b.front), [true, true, true, true, true, false, false]);
  for (const b of bs) assert.equal(FRONT.slice(b.start, b.start + b.text.length), b.text, 'offsets index the file');
  const nested = mdDiff.blocks('---\ntags:\n  - a\n  - b\nname: x\n---\n\n# H\n').map((b) => b.text);
  assert.deepEqual(nested, ['---', 'tags:\n  - a\n  - b', 'name: x', '---', '# H'], 'a property keeps its indented lines');
});

test('a document without frontmatter splits as before', () => {
  for (const [md, want] of [
    ['---\n\nA rule opens this one.\n\n---\n# H\n', ['---', 'A rule opens this one.', '---\n# H']],
    ['---\nNo key here.\n---\n# H\n', ['---\nNo key here.\n---\n# H']],
    ['---\ntitle: never closed\n# H\n', ['---\ntitle: never closed\n# H']],
    ['# H\n\ntitle: "T"\n---\n', ['# H', 'title: "T"\n---']],
  ]) {
    const bs = mdDiff.blocks(md);
    assert.deepEqual(bs.map((b) => b.text), want, JSON.stringify(md));
    assert.ok(bs.every((b) => !('front' in b)), 'no block is frontmatter');
  }
});

test('a summary-only change is one change, the summary property alone, both sides frontmatter', () => {
  const next = FRONT.replace('$94.1M, and DRS spent it.', '$94.1M. DRS spent it all.');
  const chg = mdDiff.changes(FRONT, next);
  assert.equal(chg.length, 1);
  assert.equal(chg[0].old, 'summary: "Account 447 took in $94.1M, and DRS spent it."');
  assert.equal(chg[0].new, 'summary: "Account 447 took in $94.1M. DRS spent it all."');
  assert.deepEqual(chg[0].front, { old: true, new: true });
  assert.equal(mdDiff.revert(FRONT, next, chg[0]), FRONT, 'taking it back restores the file');
});

test('adding or removing a property reverts exactly, with or without `items`', () => {
  const added = FRONT.replace('status: current\n', 'status: current\nowner: DRS\n');
  const removed = FRONT.replace('status: current\n', '');
  const bare = FRONT.replace(/^---[\s\S]*?\n---\n/, '');
  for (const opts of [{}, { items: true }]) {
    for (const next of [added, removed, bare]) {
      const runs = mdDiff.groups(FRONT, next, opts).filter(Array.isArray);
      let back = next;
      for (let i = runs.length - 1; i >= 0; i--) back = mdDiff.revert(FRONT, back, runs[i]);
      assert.equal(back, FRONT, `${JSON.stringify(opts)} ${JSON.stringify(next.slice(0, 60))}`);
    }
  }
});

test('frontmatter renders as one band of fields, each key beside its value without quotes, and the word diff marks the value', async () => {
  const host = mountHost();
  const next = FRONT.replace('$94.1M, and DRS spent it.', '$94.1M. DRS spent it all.');
  await mdDiff.render(host, FRONT, next, { group: true });
  assert.equal(host.querySelector('hr'), null, 'no fence renders as a rule');
  assert.equal(host.querySelector('h2'), null, 'no field becomes a setext heading');
  const bands = host.querySelectorAll(':scope > [data-md-front-band]');
  assert.equal(bands.length, 1, 'the fields, changed or not, share one band');
  const band = bands[0];
  assert.ok(band.classList.contains('bg-base-200') && band.classList.contains('rounded-lg'), 'a gray band with rounded ends');
  assert.equal(host.querySelector(':scope > [data-md-front]'), null, 'no field stands outside it');
  assert.equal(band.nextElementSibling.querySelector('h1').firstChild.textContent, 'The pool', 'the title follows the band');
  const fields = [...band.querySelectorAll(':scope > [data-md-front]:not(.hidden)')];
  assert.deepEqual(fields.map((f) => f.firstChild.firstChild.textContent), ['title', 'status'], 'the unchanged fields, labelled');
  assert.equal(fields[0].firstChild.lastChild.textContent, 'The pool', 'the value without its quotes');
  assert.match(fields[0].firstChild.className, /\bgrid\b.*grid-cols-\[6rem_minmax\(0,1fr\)\]/, 'the key and its value are one row');
  assert.equal(band.querySelectorAll(':scope > [data-md-front].hidden').length, 2, 'the fences draw nothing');
  const boxes = host.querySelectorAll('.md-diff-change');
  assert.equal(boxes.length, 1, 'one container, for the summary');
  const box = boxes[0];
  assert.equal(box.parentElement, band, 'the edit sits on the band');
  const inline = [...box.querySelectorAll('[data-md-front]')].find((f) => f.querySelector('.md-diff-ins'));
  assert.ok(inline, 'the inline reading is drawn as a field');
  const [label, value] = inline.firstChild.children;
  assert.equal(label.textContent, 'summary');
  assert.equal(label.querySelector('ins, del'), null, 'the key carries no mark');
  assert.match(value.textContent, /^Account 447 took in \$94\.1M/);
  assert.ok(!value.textContent.includes('"'), 'no quote is drawn');
  assert.deepEqual([...value.querySelectorAll('.md-diff-del')].map((d) => d.textContent.trim()), [', and']);
  assert.ok([...value.querySelectorAll('.md-diff-ins')].some((d) => /all/.test(d.textContent)));
  host.remove();
});

test('a document without frontmatter draws no band', async () => {
  const host = mountHost();
  await mdDiff.render(host, '# H\n\ntitle: "T"\n\nBody.\n', '# H\n\ntitle: "U"\n\nBody.\n');
  assert.equal(host.querySelector('[data-md-front-band], [data-md-front]'), null);
  host.remove();
});

// A heading in the diff says its rank and copies its section, so a reader
// can tell it from a paragraph that opens on a bold lead.
test('a heading carries its rank and copies its own section; a bold lead does not', async () => {
  const host = mountHost();
  const before = '# Doc\n\n## Part\n\n**Lead.** Old words.\n\n### Sub\n\nTail.\n';
  const after = '# Doc\n\n## Part\n\n**Lead.** New words.\n\n### Sub\n\nTail.\n';
  await mdDiff.render(host, before, after);
  const h2 = host.querySelector('h2');
  assert.equal(h2.dataset.mdRank, '2');
  assert.equal(h2.firstChild.textContent, 'Part', 'the title text is untouched');
  const tag = h2.querySelector('.md-head-rank');
  assert.equal(tag.textContent, 'H2');
  assert.equal(tag.dataset.titleTip, 'Second-level heading (##)');
  assert.ok(h2.querySelector('.md-head-copy'), 'an unchanged heading copies its section');
  assert.ok(h2.querySelector('[data-annotate-ui]'), 'the tools stay out of annotated text');
  assert.equal(host.querySelector('h3 .md-head-rank').textContent, 'H3');
  assert.equal(host.querySelectorAll('strong .md-head-rank, p .md-head-rank').length, 0, 'a bold lead gets no tag');
  host.remove();
});

test('a change copies out as a self-contained diff with its address, lines and heading', async () => {
  const host = mountHost();
  const before = '# Doc\n\n## Part\n\nThe words stand here.\n\nTail.\n';
  const after = '# Doc\n\n## Part\n\nThe words stand here,\non two lines.\n\nAdded.\n\nTail.\n';
  await mdDiff.render(host, before, after, { addr: { repo: 'o/r', ref: 'b', base: 'main', path: 'd.md' } });
  const [first, second] = host.querySelectorAll('.md-diff-change');
  const held = [window.rowMenu, window.gh, window.copy];
  let got = '';
  window.rowMenu = undefined; window.gh = undefined;
  window.copy = { text: async (t) => { got = t; return true; } };
  try {
    first.querySelector('.md-diff-more').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(got, [
      'o/r@b:d.md, change 1 of 2, against main', '', '```diff',
      '--- a/d.md\tmain', '+++ b/d.md\tb', '@@ -5 +5,2 @@ ## Part',
      '-The words stand here.', '+The words stand here,', '+on two lines.', '```', '',
      'To propose another version, send this block back with its + lines rewritten.',
    ].join('\n'));
    second.querySelector('.md-diff-more').click();
    await new Promise((r) => setTimeout(r, 0));
    assert.match(got, /^@@ -5,0 \+8 @@ ## Part\n\+Added\.$/m, 'an added block names the line it follows in the old text');
  } finally { [window.rowMenu, window.gh, window.copy] = held; host.remove(); }
});

// ── Alignment ───────────────────────────────────────────────────────────────

const DOC =['# Title', '', 'Alpha stands first.', '', 'Beta follows.', '', 'Gamma last.'].join('\n');

test('an unchanged document has no changes', () => {
  const seq = mdDiff.align(DOC, DOC);
  assert.equal(seq.length, 4);
  assert.ok(seq.every((s) => s.kind === 'same'));
  assert.equal(mdDiff.changes(DOC, DOC).length, 0);
});

test('a rewrap that changes no words is not a change', () => {
  const rewrapped = DOC.replace('Alpha stands first.', 'Alpha stands\nfirst.');
  assert.equal(mdDiff.changes(DOC, rewrapped).length, 0);
});

test('a reworded block is one changed entry carrying both sides', () => {
  const after = DOC.replace('Beta follows.', 'Beta follows Alpha closely.');
  const chg = mdDiff.changes(DOC, after);
  assert.equal(chg.length, 1);
  assert.equal(chg[0].kind, 'changed');
  assert.equal(chg[0].old, 'Beta follows.');
  assert.equal(chg[0].new, 'Beta follows Alpha closely.');
});

test('blocks that share no words are not paired', () => {
  const ks = mdDiff.changes('Alpha opens here.\n\nBeta follows it.\n', 'Nothing in common.\n');
  assert.deepEqual(ks.map((c) => c.kind).sort(), ['added', 'removed', 'removed']);
});

test('an inserted block is an addition, a dropped one a removal', () => {
  const added = DOC.replace('Gamma last.', 'Delta arrives.\n\nGamma last.');
  const [a] = mdDiff.changes(DOC, added);
  assert.equal(a.kind, 'added');
  assert.equal(a.new, 'Delta arrives.');
  assert.equal(a.old, '');

  const [r] = mdDiff.changes(DOC, DOC.replace('Beta follows.\n\n', ''));
  assert.equal(r.kind, 'removed');
  assert.equal(r.old, 'Beta follows.');
});

test('the sequence is the new document in order, so unchanged blocks still render', () => {
  const after = DOC.replace('Beta follows.', 'Beta trails.');
  const seq = mdDiff.align(DOC, after);
  assert.deepEqual(seq.map((s) => s.kind), ['same', 'same', 'changed', 'same']);
  assert.deepEqual(seq.filter((s) => s.kind === 'same').map((s) => s.new),
    ['# Title', 'Alpha stands first.', 'Gamma last.']);
});

// ── Word runs ───────────────────────────────────────────────────────────────

test('a short equal run between two changes is absorbed', () => {
  // "one" sits between two edits and is four characters with its space, so the
  // three runs fuse rather than reading as two separate marks.
  const r = mdDiff.runs('alpha one beta', 'gamma one delta');
  const changed = r.filter((x) => x.type === 'change');
  assert.equal(changed.length, 1);
  assert.match(changed[0].o, /alpha.*one.*beta/s);
  assert.match(changed[0].n, /gamma.*one.*delta/s);
});

test('a long equal run between two changes is kept, so far-apart edits stay apart', () => {
  const r = mdDiff.runs('alpha the quick brown fox beta', 'gamma the quick brown fox delta');
  assert.equal(r.filter((x) => x.type === 'change').length, 2);
});

// ── Standoff marking ────────────────────────────────────────────────────────

test('an inserted word is wrapped where it reads, and the text is unchanged by marking', () => {
  const oldMd = 'The fund is reported as one number.';
  const newMd = 'The fund is reported as one large number.';
  const box = renderBox(newMd);
  const before = box.textContent;
  mdDiff.mark(box, mdDiff.runs(renderBox(oldMd).textContent, before));
  assert.equal(box.querySelectorAll('ins').length, 1);
  assert.match(box.querySelector('ins').textContent, /large/);
  assert.equal(box.textContent, before, 'an insertion-only change adds no text');
});

test('a deletion is placed in the new text, which is the one node this invents', () => {
  const oldMd = 'The fund is reported as one large number.';
  const newMd = 'The fund is reported as one number.';
  const box = markPair(oldMd, newMd);
  const del = box.querySelector('del');
  assert.ok(del, 'the removed run is shown');
  assert.match(del.textContent, /large/);
  assert.match(box.textContent, /one\s*large\s*number/);
});

test('the second change in a block lands on its own words, not on shifted ones', () => {
  // The bug this exists for: mark the first run, and every offset after it has
  // moved. Two insertions, far enough apart that the coalescing pass leaves
  // them separate.
  const oldMd = 'Alpha holds the line and omega closes the argument here.';
  const newMd = 'Alpha firmly holds the line and omega quietly closes the argument here.';
  const box = markPair(oldMd, newMd);
  const marks = [...box.querySelectorAll('ins')].map((n) => n.textContent.trim());
  assert.equal(marks.length, 2);
  assert.match(marks[0], /firmly/);
  assert.match(marks[1], /quietly/);
});

test('a change inside emphasis stays inside it, so the markup survives', () => {
  const oldMd = 'The **appropriated lane** carries recordkeeping.';
  const newMd = 'The **appropriated operating lane** carries recordkeeping.';
  const box = markPair(oldMd, newMd);
  const ins = box.querySelector('ins');
  assert.ok(ins, 'the added word is marked');
  assert.equal(ins.closest('strong')?.tagName, 'STRONG',
    'the mark sits inside the strong rather than around it');
  assert.equal(box.querySelectorAll('strong').length, 1);
});

test('a run crossing an element boundary is marked once per text node', () => {
  // The added run "street bears" starts inside the strong and ends outside it,
  // so it is two wraps rather than one range lifted out of the markup.
  const oldMd = 'The **appropriated lane** carries recordkeeping.';
  const newMd = 'The **appropriated street** bears recordkeeping.';
  const box = markPair(oldMd, newMd);
  assert.equal(box.querySelectorAll('strong').length, 1, 'the strong is still one element');
  const ins = [...box.querySelectorAll('ins')];
  assert.equal(ins.length, 2);
  assert.equal(ins[0].closest('strong')?.tagName, 'STRONG');
  assert.equal(ins[1].closest('strong'), null);
  assert.equal(ins.map((n) => n.textContent).join(''), 'street bears');
});

test('taking the removals back out returns the new document exactly', () => {
  // The invariant behind every case above, and the one that says the marking
  // is standoff rather than a rewrite: <ins> wraps text that is already there,
  // and <del> is the only node carrying text the document does not have. So
  // dropping the <del>s has to leave the render's own text untouched, whatever
  // the change did to the markup around it.
  const pairs = [
    ['One plain sentence.', 'One plainer sentence.'],
    ['The **appropriated lane** carries it.', 'The **appropriated street** bears it.'],
    ['- alpha\n- beta\n- gamma', '- alpha\n- beta changed\n- gamma'],
    ['| a | b |\n| --- | --- |\n| 1 | 2 |', '| a | b |\n| --- | --- |\n| 1 | 3 |'],
    ['Text with `code inline` in it.', 'Text with `code inlined` in it.'],
  ];
  for (const [oldMd, newMd] of pairs) {
    const want = renderBox(newMd).textContent;
    const box = markPair(oldMd, newMd);
    for (const d of box.querySelectorAll('del')) d.remove();
    assert.equal(box.textContent, want, newMd);
  }
});

// ── The side-by-side halves ─────────────────────────────────────────────────
// One run list, two coordinate systems. The old column indexes the OLD text
// and the new column the new, so a mode that reads the wrong one lands its
// marks on whatever happens to sit at those offsets, which is the failure a
// screenshot would show as "close enough".

test('the old column marks what left, in the old text', () => {
  const oldMd = 'The fund is reported as one large number.';
  const newMd = 'The fund is reported as one number.';
  const box = renderBox(oldMd);
  mdDiff.mark(box, mdDiff.runs(box.textContent, renderBox(newMd).textContent), 'old');
  const del = [...box.querySelectorAll('del')];
  assert.equal(del.length, 1);
  assert.equal(del[0].textContent.trim(), 'large');
  assert.equal(box.querySelectorAll('ins').length, 0, 'nothing arrived in the old text');
  assert.equal(box.textContent, renderBox(oldMd).textContent,
    'marking the old column adds no text to it');
});

test('the new column marks what arrived, and leaves the removals out', () => {
  // The difference from the inline reading: inline PUTS the removed words back
  // so the reader sees the swap in place, and the new column must not, because
  // the old column is already showing them.
  const oldMd = 'The fund is reported as one large number.';
  const newMd = 'The fund is reported as one small number.';
  const box = markPair(oldMd, newMd);
  assert.ok(box.querySelector('del'), 'the inline reading carries the removal');

  const side = renderBox(newMd);
  mdDiff.mark(side, mdDiff.runs(renderBox(oldMd).textContent, side.textContent), 'new');
  assert.equal(side.querySelectorAll('del').length, 0, 'the new column does not');
  assert.equal(side.querySelector('ins').textContent.trim(), 'small');
});

test('marking a block with no change leaves the tree alone', () => {
  const md = 'Nothing moved here at all.';
  const box = renderBox(md);
  const html = box.innerHTML;
  mdDiff.mark(box, mdDiff.runs(box.textContent, box.textContent));
  assert.equal(box.innerHTML, html);
});

test('a wholly new block has one reading, as a wholly removed one does', () => {
  // With no old text, `inline` and `new` are the same words twice: the marked
  // reading is the paragraph washed green and the other is the paragraph. A
  // reader met three such blocks and asked what the second stop was for, which
  // is the question a control earns when it changes nothing.
  const host = mountHost();
  const stops = (kind) => [...host.querySelectorAll('.md-diff-change')]
    .map((b) => [...b.querySelectorAll('button')].map((x) => x.textContent.trim())
      .filter((t) => /^(old|inline|new|added|removed)$/.test(t)));

  return mdDiff.render(host,
    'Keep this paragraph.\n\nAnd keep this one too.\n',
    'Keep this paragraph.\n\nA paragraph that is wholly new.\n\nAnd keep this one too.\n',
  ).then(() => {
    assert.deepEqual(stops(), [['added']], 'an added block offers one reading, named');
    assert.ok(host.querySelector('.md-diff-stops').classList.contains('hidden'),
      'the added stop stays hidden behind the New marker on initial swipe');
    assert.equal(host.querySelector('[data-md-diff-new]').textContent, 'New');
    host.remove();
  });
});

test('a wholly removed block still has its one reading', () => {
  const host = mountHost();
  return mdDiff.render(host,
    'Keep this paragraph.\n\nA paragraph that goes away.\n\nAnd keep this one too.\n',
    'Keep this paragraph.\n\nAnd keep this one too.\n',
  ).then((h) => {
    const stops = [...host.querySelectorAll('.md-diff-change')]
      .map((b) => [...b.querySelectorAll('button')].map((x) => x.textContent.trim())
        .filter((t) => /^(old|inline|new|added|removed)$/.test(t)));
    assert.deepEqual(stops, [['removed']]);
    h.setLayout('side');
    h.setLayout('swipe');
    assert.equal(host.querySelector('.md-diff-stops').classList.contains('hidden'), false,
      'the removed label returns when switching back to swipe');
    host.remove();
  });
});

test('with `group`, a stretch of new paragraphs is one container, and reverting its entries takes it all back', () => {
  const base = 'One.\n\nTwo.\n';
  const next = 'One.\n\nNew first.\n\nNew second.\n\nNew third.\n\nTwo, reworded here.\n';
  const gs = mdDiff.groups(base, next).filter(Array.isArray);
  assert.deepEqual(gs.map((g) => g.map((e) => e.kind)), [['added', 'added', 'added'], ['changed']],
    'the three added paragraphs are one group, the reworded one its own');
  assert.equal(mdDiff.revert(base, next, gs[0]), 'One.\n\nTwo, reworded here.\n');
  assert.deepEqual(mdDiff.changes('Budget totals moved twice.\n\nOld closing words.\n', 'Totals arrive every other Monday morning.\n\nFresh ending.\n').map((e) => e.kind).sort(),
    ['added', 'added', 'removed', 'removed'], 'one shared word does not pair two paragraphs');
  const host = mountHost();
  return mdDiff.render(host, base, next, { group: true }).then((h) => {
    assert.equal(host.querySelectorAll('.md-diff-change').length, 2);
    const box = host.querySelector('.md-diff-change');
    assert.match(box.textContent, /New first[\s\S]*New third/);
    assert.equal(box.querySelectorAll('ins').length, 0, 'wholly new text carries no marks');
    assert.ok(box.querySelector('[data-md-diff-new]'), 'its container says New instead');
    assert.ok(box.classList.contains('ring-2'));
    h.setLayout('side');
    h.setLayout('swipe');
    assert.ok(box.querySelector('.md-diff-stops').classList.contains('hidden'),
      'switching back to swipe keeps the grouped added stop hidden');
    assert.ok(box.querySelector('[data-md-diff-new]:not(.hidden)'),
      'the grouped New marker remains visible');
    const changed = host.querySelectorAll('.md-diff-change')[1];
    assert.equal(changed.querySelector('.md-diff-stops').classList.contains('hidden'), false,
      'a changed block restores its stops when switching back to swipe');
    return mdDiff.render(host, base, next);
  }).then(() => {
    assert.equal(host.querySelectorAll('.md-diff-change').length, 4, 'without it, one container per block');
    host.remove();
  });
});

test('a change carries a note and actions that show only while it is selected', () => {
  // The host's explanation of a change (a proposal's reason, a call's why) and
  // what can be done about it, shown with the selection the way Dictate's
  // cards show theirs, so an unselected document stays a document.
  const host = mountHost();
  const ran = [];
  return mdDiff.render(host,
    'Keep this.\n\nThe old wording of a sentence.\n',
    'Keep this.\n\nThe new wording of a sentence.\n',
    {
      note: (chg) => 'why: ' + (chg.kind || ''),
      actions: (chg, i) => [{ label: 'Apply', run: (c, n) => ran.push([n, c.old]) }],
    },
  ).then(() => {
    const box = host.querySelector('.md-diff-change');
    const note = box.querySelector('.md-diff-note');
    const bar = box.querySelector('.md-diff-actions');
    assert.ok(note && bar, 'the note and the action pill are built');
    assert.match(note.textContent, /^why: /);
    assert.ok(!note.classList.contains('!block') && bar.classList.contains('invisible'), 'hidden until selected');
    box.dispatchEvent(new window.CustomEvent('md-diff:here', { bubbles: true, detail: { at: 0 } }));
    assert.ok(note.classList.contains('!block') && bar.classList.contains('!visible'), 'shown once selected');
    bar.querySelector('button').click();
    assert.deepEqual(ran, [[0, 'The old wording of a sentence.']], 'an action receives its change and index');
    host.remove();
  });
});

test('a signature takes the right-hand corner, moves the actions left, and shows with the selection', () => {
  const host = mountHost();
  return mdDiff.render(host, 'One.\n\nOld text here.\n', 'One.\n\nNew text here.\n', {
    actions: () => [{ label: 'Apply', run() {} }, { label: 'Close', icon: 'ph-x', run() {} }],
    sign: () => Object.assign(window.document.createElement('button'), { textContent: 'Sep 27' }),
  }).then(() => {
    const box = host.querySelector('.md-diff-change');
    const bar = box.querySelector('.md-diff-actions');
    const sign = box.querySelector('.md-diff-sign');
    assert.equal(sign.textContent, 'Sep 27');
    assert.ok(sign.classList.contains('right-3') && bar.classList.contains('left-3'), 'the two pills take opposite sides');
    const close = bar.querySelectorAll('button')[1];
    assert.equal(close.getAttribute('aria-label'), 'Close', 'an icon action keeps its name for a screen reader');
    assert.ok(close.querySelector('i.ph-x'));
    assert.ok(sign.classList.contains('invisible') && !sign.classList.contains('!visible'));
    box.dispatchEvent(new window.CustomEvent('md-diff:here', { bubbles: true, detail: { at: 0 } }));
    assert.ok(sign.classList.contains('!visible'), 'shown once selected');
    host.remove();
  });
});

test('without a note or actions a container adds neither', () => {
  const host = mountHost();
  return mdDiff.render(host, 'One.\n\nOld text here.\n', 'One.\n\nNew text here.\n').then(() => {
    const box = host.querySelector('.md-diff-change');
    assert.equal(box.querySelector('.md-diff-note, .md-diff-actions, .md-diff-sign'), null);
    host.remove();
  });
});

test('one draws a single change as its container, three stops, and installs nothing on the page', async () => {
  window.HTMLElement.prototype.scrollTo ??= function () {};
  const added = [];
  const real = window.document.addEventListener;
  window.document.addEventListener = function (type, ...rest) { added.push(type); return real.call(this, type, ...rest); };
  let box;
  try {
    box = await mdDiff.one('The lanes answer to different authorities.', 'The two lanes answer to different authorities.');
  } finally { window.document.addEventListener = real; }
  assert.ok(box.classList.contains('md-diff-change'));
  assert.deepEqual([...box.querySelectorAll('[data-mode], button')].map((b) => b.textContent.trim()).filter((t) => /^(old|inline|new)$/.test(t)),
    ['old', 'inline', 'new']);
  assert.ok(box.querySelector('.md-diff-idx').classList.contains('hidden'), 'the index is the host\'s to name');
  assert.deepEqual(added, [], 'no keydown or pointerdown on the document, unlike render()');
  window.document.body.append(box);
  await until(() => box.querySelector('.guide-body'), 'the deck draws its slides');
  box.remove();
});

// What a click on a change's own menu puts on the clipboard. Without a row
// menu on the page the button copies the diff itself.
async function copiedDiff(box, answer = true) {
  const held = [window.rowMenu, window.gh, window.copy];
  let got = '';
  window.rowMenu = undefined; window.gh = undefined;
  window.copy = { text: async (t) => { got = t; return answer; } };
  try {
    box.querySelector('.md-diff-more').click();
    await until(() => got, 'the change is copied');
  } finally { [window.rowMenu, window.gh, window.copy] = held; }
  return got;
}

test('a group copies with its own lines, spaced as the file has them', async () => {
  const host = mountHost();
  await mdDiff.render(host, '# Doc\n\nAlpha one two three. Beta four five six.\n\nTail.\n',
    '# Doc\n\nAlpha one two three.\n\nBeta four five six.\n\nTail.\n', { group: true });
  assert.match(await copiedDiff(host.querySelector('.md-diff-change')),
    /^@@ -3 \+3,3 @@ # Doc\n-Alpha one two three\. Beta four five six\.\n\+Alpha one two three\.\n\+\n\+Beta four five six\.$/m);
  await mdDiff.render(host, 'a,b\n1,2\n', 'a,b\n1,2\n7,8\n9,10\n', { group: true, rows: true });
  assert.match(await copiedDiff(host.querySelector('.md-diff-change')), /\n\+7,8\n\+9,10\n```/, 'rows of a CSV have no blank line between them');
  host.remove();
});

test('two comparisons on a page each copy their own file, and one drawn alone leaves them be', async () => {
  const one = mountHost(), two = mountHost();
  await mdDiff.render(one, '# One\n\nOld words here.\n', '# One\n\nNew words here.\n', { addr: { path: 'first.md' }, size: 'drawer' });
  await mdDiff.render(two, '# Two\n\nOld other words.\n', '# Two\n\nNew other words.\n', { addr: { path: 'second.md' } });
  await mdDiff.inline('a', 'b');
  const got = await copiedDiff(one.querySelector('.md-diff-change'));
  assert.match(got, /^first\.md\n/);
  assert.match(got, /@@ # One$/m);
  one.querySelector('[data-layout="side"]').click();
  assert.equal(one.querySelectorAll('.md-diff-change .guide-body').length, one.querySelectorAll('.md-diff-change .guide-body-sm').length,
    'the layout toggle redraws it at its own size');
  one.remove(); two.remove();
});

test('a host drawn again listens once', async () => {
  const host = mountHost();
  for (let k = 0; k < 3; k++) await mdDiff.render(host, 'One.\n\nOld text here.\n', 'One.\n\nNew text here.\n');
  await mdDiff.render(host, 'One.\n', 'One.\n');
  host.getBoundingClientRect = () => ({ width: 100, left: 0, right: 100 });
  const e = new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
  window.document.body.dispatchEvent(e);
  assert.equal(e.defaultPrevented, false, 'no earlier drawing takes the arrow keys of a document with no change');
  host.remove();
});

test('a refused copy says so, in the menu and by the heading', async () => {
  const host = mountHost();
  await mdDiff.render(host, '# Doc\n\nOld text here.\n', '# Doc\n\nNew text here.\n');
  const box = host.querySelector('.md-diff-change');
  await copiedDiff(box, false);
  assert.ok(await until(() => box.querySelector('.md-diff-more i.ph-warning'), 'the button shows the refusal'));
  const held = [window.rowMenu, window.copy];
  let items;
  window.rowMenu = { open: (o) => { items = o.items; } };
  window.copy = { text: async () => false };
  try {
    box.querySelector('.md-diff-more').click();
    await until(() => items, 'the menu opens');
    assert.equal(await items[0].run(), 'Copy failed');
    host.querySelector('h1 .md-head-copy').click();
    await until(() => host.querySelector('h1 .md-head-copy i.ph-warning'), 'the heading shows the refusal');
  } finally { [window.rowMenu, window.copy] = held; host.remove(); }
});

test('a comparison is drawn without md-doc.js, and any other kit that does not load is named', async () => {
  const held = { mdDoc: window.mdDoc, swipeDeck: window.swipeDeck, gh: window.gh, __note: window.__note }, host = mountHost(), notes = [];
  window.gh = { load: async (n) => { throw new Error('Failed to load script lib/' + n); } };
  window.__note = (e, about) => notes.push(e.message + ': ' + about.why);
  try {
    delete window.mdDoc;
    await mdDiff.render(host, 'Old text here.\n', 'New text here.\n');
    assert.equal(host.querySelectorAll('.md-diff-change').length, 1);
    assert.deepEqual(notes, ['Failed to load script lib/kits/md-doc.js: A comparison is drawn without its copy buttons']);
    delete window.swipeDeck;
    await assert.rejects(mdDiff.render(host, 'a\n', 'b\n'), /swipe-deck\.js/);
  } finally { Object.assign(window, held); host.remove(); }
});

test('jsdiff that did not load is named, and asked for again', async () => {
  const held = window.Diff, asked = [];
  const append = window.document.head.appendChild;
  window.Diff = undefined;
  window.document.head.appendChild = (sc) => { asked.push(sc); };
  try {
    const first = mdDiff.inline('a', 'b');
    asked[0].onerror();
    await assert.rejects(first, /diff\.min\.js did not load/);
    const second = mdDiff.needDiff();
    assert.equal(asked.length, 2);
    window.Diff = held;
    asked[1].onload();
    assert.equal(await second, held);
  } finally { window.Diff = held; window.document.head.appendChild = append; }
});
