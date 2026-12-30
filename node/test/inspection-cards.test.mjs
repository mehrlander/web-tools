// pages/inspection.html: a payload that declares `fields` is drawn as records, and
// a passage is quoted with what stands around it.
// Each function is the page's own, lifted out and run on a small payload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/inspection.html'), 'utf8');
const { adopt } = new Function('window', lift(PAGE, 'u16', 'svgSrc', 'isSvg', 'clean', 'pictureOf', 'adopt') + 'return { adopt };')({});
const blocks = (n) => Array.from({ length: n }, (_, i) => ({ id: 'b' + i, label: 'Turn ' + i, text: 'words ' + i }));
const run = (outputs, n = 4) => ({ id: 'r', title: 'R', source: { blocks: blocks(n) }, outputs });
const on = (...ids) => ids.map((block) => ({ block }));

test('an output fills the field it names, else its tag\'s, and a field no one declared stands last', () => {
  const p = adopt({ fields: [{ field: 'title', label: 'Title' }, { field: 'pref', label: 'Preferences' }], tags: [{ tag: 'open', label: 'Left open' }],
    runs: [run([{ id: 1, tag: 'title', text: 'a' }, { id: 2, tag: 'like', field: 'pref', text: 'b' }, { id: 3, tag: 'open', text: 'c' }])] });
  assert.deepEqual(p.runs[0].outputs.map((o) => o.in), ['title', 'pref', 'open']);
  assert.deepEqual(p.fields.map((f) => f.label), ['Title', 'Preferences', 'Left open']);
  assert.equal(p.versions, false, 'records need no anchors');
});

test('without fields a payload is peers where an output rests on a passage, else versions', () => {
  const at = adopt({ runs: [run([{ id: 1, text: 'a', anchor: { block: 'b1', start: 0, end: 5 } }])] });
  assert.deepEqual([at.fields, at.versions], [null, false]);
  assert.equal(adopt({ runs: [run([{ id: 1, text: 'a' }])] }).versions, true);
});

test('an output resting on most of the input points at no part of it', () => {
  const [all, some] = adopt({ runs: [run([{ id: 1, text: 'a', anchors: on('b0', 'b1', 'b2') }, { id: 2, text: 'b', anchors: on('b3') }])] }).runs[0].outputs;
  assert.deepEqual([all.blocks, some.blocks], [[], ['b3']]);
});

test('a passage is quoted exactly, with whole words to either side', () => {
  const { excerptHTML } = new Function('esc', 'hueOf', 'fillOf', lift(PAGE, 'AROUND', 'excerptHTML') + 'return { excerptHTML };')((s) => String(s), () => 'x', () => 'f');
  const text = 'start ' + 'aa bb '.repeat(60) + 'THE PASSAGE' + ' cc dd'.repeat(60) + ' end', at = text.indexOf('THE');
  const said = excerptHTML({ id: 'r' }, { id: 'o', spans: [{ block: 'b', at: [at, at + 11] }] }, { id: 'b', text }).replace(/<[^>]+>/g, '');
  const inside = said.replace(/^…\u00a0|\u00a0…$/g, '');
  assert.match(said, /^…\u00a0.*THE PASSAGE.*\u00a0…$/);
  assert.ok(text.includes(inside) && inside.length < 420);
  assert.match(inside, /^(aa|bb) .* (cc|dd)$/);
});

test('a record\'s shared source is the instruction, not its context, and resting on the input alone is no pointer', () => {
  const source = { ...run([]).source, input: 'b2' }, p = adopt({ fields: [{ field: 'x' }], source: { blocks: blocks(1) },
    runs: [{ ...run([]), source: undefined }, { ...run([{ id: 1, tag: 'x', text: 'a', anchor: { block: 'b2' } }, { id: 2, tag: 'x', text: 'b', anchor: { block: 'b3' } }]), source }] });
  assert.deepEqual(p.runs[0].source.blocks, []);
  assert.deepEqual(p.runs[1].outputs.map((o) => o.blocks), [[], ['b3']]);
});

test('an output of no variant stands over its field\'s variants and hides none of them', () => {
  const P = { fields: [{ field: 'x' }], variants: [{ variant: 'a' }, { variant: 'b' }] };
  const { recordHTML } = new Function('P', 'esc', 'entryHTML', lift(PAGE, 'VARIANTS', 'VHUE', 'recordHTML') + 'return { recordHTML };')(P, String, (r, o) => `[${o.text}]`);
  const drawn = (...outputs) => recordHTML({ outputs: outputs.map(([text, variant]) => ({ in: 'x', text, variant })) }, '').match(/\[\w+\]|\bnone(?=<)/g);
  assert.deepEqual(drawn(['both'], ['one', 'a'], ['two', 'b']), ['[both]', '[one]', '[two]']);
  assert.deepEqual(drawn(['both']), ['[both]']);
  assert.deepEqual(drawn(), ['none', 'none']);
});
