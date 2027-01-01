// closing-state.js — the conventions' CLOSING STATE, as one vocabulary.
//
// CONVERSATION.md closes a reply with exactly one state: a marker glyph at the
// start of a line, a bold lead, and the sentences that say what it means here.
// It is the session's own claim about where it arrived, and it is the one thing
// a reader can scan for without opening anything.
//
//   marks(md)        the keys a passage closes on, in order, dupes and all
//   closings(md)     the same, each carrying its own text and where its marker
//                    stands: {key, glyph, text, index}
//   MARK, GLYPH      glyph <-> key, both directions
//   GLOSS[key]       what the state claims, in the convention's own words
//   HUE[key]         the CSS colour a mark for this state is drawn in
//
// ── The pattern, and why it is this strict ─────────────────────────────────
// Line start and a bold lead, which is what keeps a session that EDITED the
// conventions from reading its own quotation as its state: the vocabulary is
// published as a bulleted list, and a list marker fails this pattern. The
// variation-selector pairs (⚪/⚪️, ✴️/✴, ❇️/❇, ⚖️/⚖) are two spellings of one state
// that only a table can settle, which is why the keys exist at all. The lead
// may be a markdown link, `[👁️‍🗨️ **Have a look:**](url)` or `[👁️‍🗨️](url) **…**`,
// since 👁️‍🗨️ carries its look link that way; the line-start rule still holds,
// so a linked glyph mid-sentence is no state.
//
// ── Action items ───────────────────────────────────────────────────────────
// Since 2027-01-01 a reply ends on a list headed **Action items:**, and its
// first item, the one that most needs the owner, is the reply's state. The
// header is what tells that list from the quoted vocabulary. A list with a
// line-start state after it is an idle recap from before, whose state is that
// line.
//
// Records are read by the present meanings with no remapping by date: a ⚪
// written before 2026-11-25 meant Clean exit and reads as Standing by.
(() => {
  // One row a state: its glyph, the other spellings a reply or a past record
  // may carry, and what the state claims. ✍️ and 🪧 are no longer closing
  // states, and past records close on them; 🆚 was ⚖️ and ✴️ was 🛵. A glyph
  // with U+FE0F after it is the same mark as the glyph without it.
  const STATES = {
    ready:     { glyph: '🟢', gloss: 'Ready to continue: work was named and available on "go"' },
    assess:    { glyph: '❇️', gloss: 'Ready to assess: a question was named, ready to investigate' },
    pending:   { glyph: '🟡', gloss: 'Pending: something was waiting on another action or an answer' },
    direction: { glyph: '🪧', gloss: 'Direction needed: next steps appeared to diverge, and the session offered to take direction or assess' },
    choice:    { glyph: '⚖️', also: ['🆚'], gloss: 'Choice needed: a call was put to the reader, after an assessment, with a recommendation' },
    needs:     { glyph: '🛵', also: ['✴️'], gloss: 'Needs you: something only you can supply blocked the next step' },
    look:      { glyph: '👁️‍🗨️', also: ['👁️‍🗨', '👁‍🗨️'], gloss: 'Have a look: something was shown for your judgment' },
    take:      { glyph: '⌨️', gloss: 'Take this: content was given for your use' },
    signoff:   { glyph: '✍️', gloss: 'Sign-off needed: documentation wording waited on your approval' },
    attention: { glyph: '🟠', gloss: 'Attention: a concrete problem to address before going further' },
    standby:   { glyph: '⚪', also: ['⚪️'], gloss: 'Standing by: no work had been requested or implied yet' },
    merged:    { glyph: '🟣', gloss: 'Merged: the branch this session was working merged' },
    closed:    { glyph: '🔴', gloss: 'Closed: the branch this session was working closed unmerged' },
    short:     { glyph: '🔵', gloss: 'Short answer: answered, with no work proposed' },
    clean:     { glyph: '⚫', gloss: 'Clean exit: the session\'s work was complete, with every workstream merged or closed' },
  };
  const each = (fn) => Object.fromEntries(Object.entries(STATES).map(([k, s]) => [k, fn(s)]));
  const GLYPH = each(s => s.glyph), GLOSS = each(s => s.gloss);
  const MARK = {};
  for (const [k, s] of Object.entries(STATES))
    for (const g of [s.glyph, ...(s.also || [])]) { MARK[g] = k; MARK[g.replaceAll('\uFE0F', '')] = k; }
  // Longest first, so a glyph is not read as its own shorter spelling.
  const anyMark = Object.keys(MARK).sort((a, b) => b.length - a.length).join('|');
  const RE = new RegExp('^[ \\t>]*\\[?(' + anyMark + ')\\]?(?:\\([^)\\s]*\\))?[ \\t]*\\*\\*', 'gm');

  const HEAD = /^\*\*Action items:?\*\*:?[ \t]*\n\s*[-*][ \t]+/gm;
  const ITEM = new RegExp('\\[?(' + anyMark + ')\\]?(?:\\([^)\\s]*\\))?[ \\t]*\\[?\\*\\*', 'y');
  // Each state a passage declares, as [key, where it starts, where its bold lead starts].
  function found(src) {
    const out = [...src.matchAll(RE)].map(m => [MARK[m[1]], m.index, m.index + m[0].length - 2]);
    const last = out.at(-1)?.[1] ?? -1;
    for (const h of src.matchAll(HEAD)) {
      const at = ITEM.lastIndex = h.index + h[0].length, m = at > last && ITEM.exec(src);
      if (m) out.push([MARK[m[1]], at, at + m[0].length - 2, true]);
    }
    return out.filter(([key]) => key);
  }

  // ── The hues ──────────────────────────────────────────────────────────────
  // Where the marker IS a coloured disc, the hue is the disc's, so a mark drawn
  // in it has for a legend the chat the reader has already read.
  //
  // The others are chosen, for 🪧, ⚖️, 🛵, 👁️‍🗨️, ⌨️, ✍️ and ❇️. They are mostly the
  // states that most want finding, and they take hues no disc uses: fuchsia is
  // not the purple of 🟣, teal is not the green of 🟢, the placard's brown is
  // not the orange of 🟠, and the eye's slate and the pen's ink are neither ⚪
  // nor ⚫.
  //
  // Literal values, not theme tokens, for the same reason kits/claude-mark.js
  // keeps clay literal: these are the emoji's own colours and they must not
  // move when the theme does. Only `standby` (⚪) and `clean` (⚫) read the
  // theme, because ⚪ is white on white and ⚫ black on black, and what each has
  // to be is one step off the page in either theme.
  const HUE = {
    ready:     '#3fb950',
    pending:   '#e3b341',
    attention: '#f0883e',
    merged:    '#a371f7',
    closed:    '#f85149',
    short:     '#4493f8',
    standby:   'var(--color-base-300, #d9dee3)',
    choice:    '#d2599f',
    direction: '#a5794b',
    needs:     '#2bb1a8',
    look:      '#768390',
    take:      '#8f8a2e',
    signoff:   '#3d4f7a',
    assess:    '#7ec46e',
    clean:     'var(--color-base-content, #1c1e21)',
  };

  // The keys a passage closes on, in the order they appear, duplicates kept: an
  // exchange that closed twice on the same state did close twice, and a caller
  // that wants the distinct set can take one.
  function marks(md) {
    return found(String(md || '')).map(([key]) => key);
  }

  // The same passages, carried whole: the bold lead and the sentences after it,
  // to the end of the markdown paragraph. `marks` says WHERE a reply arrived
  // and this says what it arrived AT, which is the half worth printing on a
  // row: every 🟢 lead reads "Ready to continue", and what differs is the work
  // named after it.
  //
  // The glyph is dropped and the `**` kept, because the consumer reduces this
  // through readAloud.speechText, which is the estate's one markdown-to-prose
  // pass and takes emphasis off along with the link targets and the fences.
  function closings(md) {
    const src = String(md || '');
    const out = [];
    for (const [key, index, lead, item] of found(src)) {
      const rest = src.slice(lead);
      const end = rest.search(item ? /\n[ \t]*(?:\n|[-*][ \t])/ : /\n[ \t]*\n/);
      // A lead that is a link ends in `](url)`; the text keeps the bold lead.
      const text = (end === -1 ? rest : rest.slice(0, end)).trim().replace(/^(\*\*[^*]+\*\*)\]\([^)\s]*\)/, '$1');
      out.push({ key, glyph: GLYPH[key], text, index });
    }
    return out;
  }

  window.ClosingState = { MARK, GLYPH, GLOSS, HUE, marks, closings };
})();
