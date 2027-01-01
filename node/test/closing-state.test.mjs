// kits/closing-state.js — the conventions' closing state, as one vocabulary.
//
// This kit exists to end a split, so most of what is worth pinning is that the
// split stays ended: every key the pattern can produce has a glyph, a gloss and
// a hue, and no consumer keeps a second table. A marker added to
// CONVERSATION.md lands in one file or it does not land.
//
// The parser itself is strict for one reason, and it is the reason a looser one
// would look correct for months: this repo's own sessions EDIT the conventions,
// so a reply can quote the whole vocabulary as a bulleted list. Line start plus
// a bold lead is what keeps a session from reading its own quotation as its
// state, and the two tests below are that case and its control.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { sources } from './one-home.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/closing-state.js'), 'utf8'))(win);
const CS = win.ClosingState;

test('a marker at the start of a line with a bold lead is a state', () => {
  assert.deepEqual(CS.marks('work happened\n\n🟢 **Ready to continue.** Named on go.'), ['ready']);
  assert.deepEqual(CS.marks('🟣 **Merged.** It shipped.'), ['merged']);
  // A blockquote still closes a reply; the harness quotes them back that way.
  assert.deepEqual(CS.marks('> ⚫ **Clean exit.** Done.'), ['clean']);
});

test('⚪ reads as standing by and ⚫ as clean exit, with no remapping by date', () => {
  // The two changed meaning on 2026-11-25: ⚪ was Clean exit and ⚫ was Done.
  // A record from before that day reads by the new meanings, so its ⚪ is
  // Standing by, and no key is left for the old Done.
  assert.deepEqual(CS.marks('⚪ **Standing by:** nothing asked yet.'), ['standby']);
  assert.deepEqual(CS.marks('⚪ **Clean exit:** an old record.'), ['standby']);
  assert.deepEqual(CS.marks('⚫ **Clean exit:** all merged.'), ['clean']);
  assert.deepEqual(CS.marks('⚫ **Done:** an old record.'), ['clean']);
  assert.equal(CS.GLYPH.standby, '⚪');
  assert.equal(CS.GLYPH.clean, '⚫');
  assert.match(CS.GLOSS.standby, /^Standing by:/);
  assert.match(CS.GLOSS.clean, /^Clean exit:/);
  assert.ok(!('done' in CS.GLYPH), 'the done key is retired');
});

test('the vocabulary quoted as a list is not a state', () => {
  // The exact shape a session editing CONVERSATION.md writes, which is why the
  // pattern demands a line start: a list marker fails it.
  const doc = [
    '  - 🟢 **Ready to continue:** work is ready to do now.',
    '  - 🟣 **Merged:** this branch merged.',
    '* ⚫ **Clean exit:** work here is done.',
  ].join('\n');
  assert.deepEqual(CS.marks(doc), []);
  // And a marker with no bold lead is prose about a state, not one.
  assert.deepEqual(CS.marks('🟢 is the marker we use for ready.'), []);
  // An ordered list is a list too: any list marker fails the line-start rule.
  const ordered = '1. 🟢 **Ready to continue:** x\n2. 🟣 **Merged:** y';
  assert.deepEqual(CS.marks(ordered), []);
  assert.deepEqual(CS.closings(ordered), []);
});

test('both spellings of the three variation-selector glyphs settle to one key', () => {
  // ⚪/⚪️, ✴️/✴ and ❇️/❇ are the same state written two ways, which is the whole
  // reason keys exist rather than glyphs being passed around.
  assert.deepEqual(CS.marks('⚪ **a**'), CS.marks('⚪️ **a**'));
  assert.deepEqual(CS.marks('✴️ **a**'), CS.marks('✴ **a**'));
  assert.deepEqual(CS.marks('❇️ **a**'), CS.marks('❇ **a**'));
});

test('needs reads as 🛵, and ✴️ still reads as needs', () => {
  // 🛵 replaced ✴️ for Needs you on 2026-10-21; past records carry ✴️, so it stays.
  assert.deepEqual(CS.marks('🛵 **Needs you:** tap the link.'), ['needs']);
  assert.deepEqual(CS.marks('✴️ **Needs you:** tap the link.'), ['needs']);
  assert.equal(CS.GLYPH.needs, '🛵');
});

test('have a look reads in all four spellings of its joined glyph', () => {
  // 👁️‍🗨️ is four code points joined; a client may drop either variation selector.
  for (const g of ['👁️‍🗨️', '👁‍🗨️', '👁️‍🗨', '👁‍🗨'])
    assert.deepEqual(CS.marks(g + ' **Have a look:** the page is up.'), ['look'], g);
  assert.deepEqual(CS.marks('See [👁️‍🗨️](https://x) **here**.'), [], 'the glyph mid-line is not a state');
});

test('a lead that is its own link still opens a state, and the link stays out of its text', () => {
  const url = 'https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=o/r@b:app/index.html?view=map%23intro=x';
  for (const md of ['Done.\n\n[👁️‍🗨️ **Have a look:**](' + url + ') the Set tab.',
                    'Done.\n\n[👁️‍🗨️](' + url + ') **Have a look:** the Set tab.']) {
    assert.deepEqual(CS.marks(md), ['look'], md);
    const [c] = CS.closings(md);
    assert.equal(c.text, '**Have a look:** the Set tab.', md);
  }
});

test('a past sign-off needed close still reads, in both spellings', () => {
  assert.deepEqual(CS.marks('✍️ **Sign-off needed:** the wording above.'), ['signoff']);
  assert.deepEqual(CS.marks('✍ **Sign-off needed:** the wording above.'), ['signoff']);
});

test('order and duplicates survive, because an exchange that closed twice did', () => {
  const md = '🆚 **Choice needed.** Pick.\n\n…\n\n🟢 **Ready.** Go.\n\n🟢 **Ready.** Again.';
  assert.deepEqual(CS.marks(md), ['choice', 'ready', 'ready']);
});

test('every key the pattern can produce is complete in all three tables', () => {
  // The split this kit ended was exactly a key present in one table and absent
  // from another, so completeness is the invariant rather than a tidiness.
  const keys = [...new Set(Object.values(CS.MARK))];
  for (const k of keys) {
    assert.ok(CS.GLYPH[k], 'no glyph for ' + k);
    assert.ok(CS.GLOSS[k], 'no gloss for ' + k);
    assert.ok(CS.HUE[k], 'no hue for ' + k);
    assert.equal(CS.MARK[CS.GLYPH[k]], k, 'glyph and key disagree for ' + k);
  }
  assert.equal(keys.length, 15);
  for (const [glyph, k] of Object.entries(CS.MARK)) assert.deepEqual(CS.marks(glyph + ' **a**'), [k], 'the pattern reads ' + glyph);
});

test('direction and choice read in both spellings, and 🆚 still reads as choice', () => {
  // ⚖️ replaced 🆚 for a call on 2026-10-20; past records carry 🆚, so it stays.
  assert.deepEqual(CS.marks('🪧 **Direction needed:** which way?'), ['direction']);
  assert.deepEqual(CS.marks('⚖️ **Choice needed:** merge?'), ['choice']);
  assert.deepEqual(CS.marks('⚖ **Choice needed:** merge?'), ['choice']);
  assert.deepEqual(CS.marks('🆚 **Choice needed:** merge?'), ['choice']);
  assert.equal(CS.GLYPH.choice, '⚖️');
});

test('nobody keeps a second copy of the pattern or the table', () => {
  // repo-sessions-cache.js owned the parser and estate.js the glyph-and-gloss
  // table, each correct about its own half and neither able to see the other.
  for (const f of sources(new Set(['lib/kits/closing-state.js']))) {
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    assert.doesNotMatch(src, /🟢\|❇/, f + ' rebuilt the pattern');
    assert.doesNotMatch(src, /'🟢':\s*'ready'/, f + ' rebuilt the glyph table');
    assert.doesNotMatch(src, /ready:\s*\['🟢'/, f + ' rebuilt the glyph and gloss table');
    for (const gloss of Object.values(CS.GLOSS)) {
      assert.ok(!src.includes(gloss), f + ' copied a gloss: ' + gloss);
    }
  }
});

// ── closings(): the same passages, carried whole ────────────────────────────
// `marks` says where a reply arrived; a row wants what it arrived AT, because
// every 🟢 lead reads "Ready to continue" and the sentence after it is the
// content of the state.

test('a closing carries its own block, to the end of the paragraph', () => {
  const md = 'Did it.\n\n🟢 **Ready to continue.** On "go" I will build it.\nAnd a second line.\n\nA later paragraph.';
  const [c] = CS.closings(md);
  assert.equal(c.key, 'ready');
  assert.equal(c.glyph, '🟢');
  assert.equal(c.text, '**Ready to continue.** On "go" I will build it.\nAnd a second line.');
});

test('the glyph is dropped and the emphasis kept, for the prose pass downstream', () => {
  // readAloud.speechText takes the emphasis off along with the link targets and
  // the fences, so handing it markdown is what keeps one reduction in one place.
  const [c] = CS.closings('🆚 **Choice needed.** A or B.');
  assert.match(c.text, /^\*\*Choice needed\.\*\*/);
  assert.doesNotMatch(c.text, /🆚/);
});

test('a passage that closes twice yields both, in order', () => {
  const md = '🆚 **Choice needed.** Pick.\n\n…\n\n🟢 **Ready.** Go.';
  assert.deepEqual(CS.closings(md).map(c => c.key), ['choice', 'ready']);
  assert.match(CS.closings(md)[1].text, /Go\./);
});

test('closings and marks agree on what counts as a state', () => {
  // Two readers of one pattern is exactly the split this kit ended, so the
  // quoted-vocabulary case has to fail both.
  const doc = '  - 🟢 **Ready to continue:** work is ready to do now.\n* ⚫ **Clean exit:** done.';
  assert.deepEqual(CS.closings(doc), []);
  for (const md of ['🟢 **a** b', '> ⚫ **c** d', 'no state here']) {
    assert.deepEqual(CS.closings(md).map(c => c.key), CS.marks(md));
  }
});

test('take this reads with and without its selector, and as a linked lead', () => {
  // ⌨️ Take this joined on 2026-11-24; its lead links the content handed over.
  for (const g of ['⌨️', '⌨']) assert.deepEqual(CS.marks(g + ' **Take this:** the script.'), ['take'], g);
  assert.deepEqual(CS.marks('Done.\n\n[⌨️ **Take this:**](https://example.com/#gz=x) the script.'), ['take']);
});

test('a reply that ends on action items is in the state of the first', () => {
  const list = (items) => 'The answer.\n\n`1/1 12:26pm` caption\n\n**Action items:**\n' + items.map((x) => '- ' + x).join('\n');
  const md = list(['🟢 **Opening rule:** do you approve it?', '🟡 **Standards tab:** Hand is drafting it.']);
  assert.deepEqual(CS.marks(md), ['ready']);
  assert.deepEqual(CS.closings(md).map(({ key, text }) => [key, text]), [['ready', '**Opening rule:** do you approve it?']]);
  assert.equal(md.slice(CS.closings(md)[0].index, CS.closings(md)[0].index + 2), '🟢');
  // The topic may be a link, with the glyph inside it or before it.
  for (const look of ['👁️‍🗨️ [**Rates tab:**](https://x/y) does it read right?', '[👁️‍🗨️ **Rates tab:**](https://x/y) does it read right?'])
    assert.deepEqual(CS.closings(list([look])).map(({ key, text }) => [key, text]), [['look', '**Rates tab:** does it read right?']]);
  // An idle recap from before kept its closing line, which stays its state.
  assert.deepEqual(CS.marks(md + '\n\n🟡 **Pending:** the checks.'), ['pending']);
  // A mock-up in a quote, or a list with no glyphs, declares nothing.
  assert.deepEqual(CS.marks(md.replace(/^(?=\*\*|- )/gm, '> ')), []);
  assert.deepEqual(CS.marks(list(['Call them.'])), []);
});
