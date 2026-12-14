// kits/md-diff.js — a markdown change read as the DOCUMENT rather than as its
// source.
//
// The problem this answers. A diff is over source lines, and a rendered
// document has thrown its lines away, so reviewing a documentation edit meant
// reading `+` and `-` against markup: the reader judged the patch and then had
// to imagine the page. That is the wrong way round for prose, where the
// question is what the document now SAYS.
//
// The assumption the whole shape follows from, and it is worth stating because
// it is the one that can be wrong: a documentation edit is usually a change
// here and a change there, not a rewrite. So the unit is a BLOCK, each changed
// block gets a container of its own, and everything unchanged renders as
// ordinary prose. A file rewritten end to end degrades into one container per
// block, which is honest rather than broken, and the jump strip says so by its
// count.
//
//   mdDiff.blocks(md, { items, rows, front }) -> [{ text, start, end, front? }]; `rows` makes each line a
//                                           block, and leading frontmatter is a block per property (`front`)
//                                           unless `front: false`
//   mdDiff.align(old, new, { items })    -> [{ kind, old, new }]   full sequence
//   mdDiff.restoreUnchanged(old, new, { items }) -> new, with the blocks align calls the same set back to old's exact text
//   mdDiff.changes(old, new)             -> the changed entries only
//   mdDiff.groups(old, new, { items })   -> align's sequence, each run of changes split
//                                           into groups, an array per group
//   mdDiff.revert(old, new, entry)       -> new, with that change (or an array of them) taken back
//   mdDiff.runs(oldText, newText)        -> [{ type: 'equal'|'change', … }]
//   mdDiff.mark(root, runs)              -> root, with <ins>/<del> laid over it
//   mdDiff.render(host, old, new, opts)  -> { count, goto, next, prev }
//   mdDiff.inline(old, new, { size })    -> one change's inline reading, an element
//   mdDiff.one(old, new, { size })       -> one change's container, its three stops and
//                                           swipe, with no listeners on the page; its
//                                           handle (step, select) is el.__mdDiff
//   mdDiff.redline(host, old, new, opts) -> the whole document with its changes marked in
//                                           place and no containers (see "The redline")
//     opts.menu(entry, i) -> rowMenu items, opened from a change's index
//     opts.note(entry, i) -> string | Element | null, said under the change
//                            while its container is selected (or hovered)
//     opts.actions(entry, i) -> [{ label, icon?, title?, run(entry, i, button) }], a
//                            pill on the container's bottom edge, shown the same way;
//                            with `icon` (a Phosphor class) the button is that icon
//     opts.group      true draws each group as one container (see groups)
//     opts.rows       true splits both texts a line at a time (blocks' `rows`), for
//                            a CSV, whose rows no blank line separates
//     opts.sign(entry, i) -> Element | null, a second pill at the bottom-right
//                            corner, shown the same way; the actions then sit left
//
// The host's half of the contract, all optional:
//
//   opts.controls   an element to mount the controls in, for a host with a
//                   header of its own. Without it the kit draws a sticky strip,
//                   and `--md-diff-top` says how far down the host's top is.
//   opts.layout     which layout the document opens on, 'swipe' or 'side'.
//   opts.strip      false suppresses the kit's strip entirely.
//
// The returned handle carries `controls` (the same element, to move later),
// `setLayout`, and `next`/`prev`/`goto`, which is what a host wires its own
// jump button to.
//
// ── Two layouts, and the document picks ─────────────────────────────────────
//
// `swipe` reads, `side` compares, and which one you want is a property of the
// document rather than of one change: nobody compares paragraph four in two
// columns and paragraph nine by swiping. So one toggle in the strip moves every
// change, and no block carries a control for it.
//
// ── Three readings on one axis, inside `swipe` ─────────────────────────────
//
// Every version of old, new and combined is right for SOME change, which is why
// picking one globally has never worked. The reader picks, by swiping:
//
//   old      the block as it stood
//   both     one column, the change marked in place   <- where a change opens
//   new      the block as it now reads
//
// One axis with three stops, so the swipe IS the interface and the line beneath
// a change is a label that happens to be tappable. See the note above
// `container` for what that replaced and why.
//
// The track is a swipeDeck, so the gesture is the house one with the house snap
// behaviour rather than a pointer threshold invented here.
//
// ── How the inline view is built, since this is the load-bearing part ───────
//
// NOT by diffing markdown source and rendering the result: a word diff cuts
// through `**` and `](` and the render collapses. Instead the NEW block is
// rendered normally and the change is laid over the rendered text as standoff
// marks, which is the move kits/annotate.js makes for a note. The diff runs
// over the two blocks' PLAIN TEXT, so what is marked is what a reader sees, and
// the markup underneath is never touched.
//
// Deletions have no place in the new text, so each removed run is inserted as a
// <del> at the boundary where it used to be. That is the one place this view
// adds a node rather than marking one.
//
// Two details keep that honest. Every offset is resolved against the text nodes
// BEFORE anything is mutated, and the edits are applied back to front within
// each node, so no operation invalidates the next one's coordinates. And a run
// crossing an element boundary is wrapped once per text node rather than once
// per run, so a change spanning `<strong>` stays inside the strong instead of
// re-nesting the markup around it.
//
// The coalescing rule is pages/shorter.html's, and it is a finding rather than
// a nicety: a tiny equal run wedged between two changes is absorbed, so a
// flipped word does not shatter a sentence into a dozen marks.
//
// Marking runs before mdDoc.contain(), deliberately. contain() inserts a
// language label above each fence, and that label is text the walker would
// count, which would put every offset after the first fence off by its length.
//
// And it is contained with `wrap`, so a fence's long line wraps rather than
// scrolling sideways. A horizontal scroller inside a horizontal swipe is two
// claims on one drag, and the swipe is what the container exists for; a line
// running off the edge also defeats the point of showing two versions, which
// is to see both of them.
//
// Depends on window.Diff (jsdiff, as pages/shorter.html loads it),
// window.GuideRender for the rendering, and kits/swipe-deck.js for the track.
// All three are loaded on demand.
(() => {
  if (window.mdDiff) return;

  const DIFF_JS = 'https://cdn.jsdelivr.net/npm/diff@5.2.0/dist/diff.min.js';
  const ABSORB = 4;        // an equal run this short between two changes is noise

  let diffAsked = null;
  function needDiff() {
    if (window.Diff) return Promise.resolve(window.Diff);
    if (diffAsked) return diffAsked;
    diffAsked = new Promise((done) => {
      const sc = document.createElement('script');
      sc.src = DIFF_JS;
      sc.onload = () => done(window.Diff);
      sc.onerror = () => done(null);
      document.head.append(sc);
    });
    return diffAsked;
  }

  // ── Segmentation ──────────────────────────────────────────────────────────
  // Top-level blocks, split on blank lines, with a fenced run kept whole: a
  // fence contains blank lines of its own, and splitting inside one produces
  // two halves that are each invalid markdown.
  // `items: true` also starts a block at each list item, so one bullet edited
  // is one block rather than its whole list (pages/dictate.html, 2026-10-01).
  // An item takes its continuation lines, indented or lazy, and a nested item
  // is a block of its own. A bullet or a "1." interrupts a paragraph, as in
  // CommonMark; any other number does so only after another item, since
  // "2. " opening a line mid-paragraph is text. A thematic break is no item.
  const ITEM = /^ {0,12}([-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
  const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const isItem = (line) => ITEM.test(line) && !RULE.test(line);
  // LEADING FRONTMATTER IS A BLOCK PER PROPERTY. As one block it rendered as
  // a rule and then a setext heading of every field run together, and an edit
  // to one field took the whole header and the title under it (a user call's
  // summary-only edit, 2026-11-20). So each fence is a block, each top-level
  // `key:` line starts one, and the line after the closing fence starts one
  // with or without a blank line. Only a first line `---` with a `key:` line
  // under it and a closing `---` count, kits/md-doc.js's rule, so a document
  // opening with a real rule is untouched. Those blocks carry `front`, which
  // render() draws as fields (`fieldsInto`), and a document without
  // frontmatter splits exactly as before. skills/user-calls/user-call.py's
  // line_blocks() splits the same way, so a call's edits are these blocks.
  // `front: false` keeps the old single block, for a host that draws each
  // block through kits/md-doc.js, which fences a whole frontmatter block as
  // YAML (kits/md-surface.js's cards).
  const FENCE_LINE = /^---[ \t]*\r?$/;
  const FRONT_KEY = /^[A-Za-z0-9_.-]+:/;
  const frontEnd = (lines) => {
    if (lines.length < 3 || !FENCE_LINE.test(lines[0]) || !FRONT_KEY.test(lines[1])) return 0;
    for (let n = 2; n < lines.length; n++) if (FENCE_LINE.test(lines[n])) return n;
    return 0;
  };
  // Offsets index the caller's own string, so line endings are left as they
  // came. A Windows file's "\r" is whitespace to every rule below. Until
  // 2026-10-01 this normalised "\r\n" to "\n" first, and every range then
  // ran one character short per line before it in the file the page edits.
  function blocks(md, opts = {}) {
    const src = String(md == null ? '' : md);
    const lines = src.split('\n');
    const out = [];
    const close = opts.front === false ? 0 : frontEnd(lines);
    let buf = [], start = 0, pos = 0, fence = null, n = -1, head = 0;
    const flush = (end) => {
      const text = buf.join('\n').replace(/\s+$/, '');
      if (text.trim()) out.push(close && head <= close ? { text, start, end, front: true } : { text, start, end });
      buf = [];
    };
    for (const line of lines) {
      n++;
      const fm = close > 0 && n <= close;
      const f = !fm && /^\s*(`{3,}|~{3,})/.exec(line);
      if (f && !fence) fence = f[1][0].repeat(3);
      else if (f && fence && line.trim().startsWith(fence)) fence = null;
      if (close && buf.length && n <= close + 1 && (n >= close || FRONT_KEY.test(line))) flush(pos);
      if (opts.items && !fm && !fence && buf.length && isItem(line)
          && (isItem(buf[0]) || /^\s*([-*+]|1[.)])/.test(line))) flush(pos);
      // `rows: true` makes every line a block: a CSV has no blank line, so
      // by the rules above the whole file is one block and one changed cell
      // marks all of it (the call form on a registry, 2026-11-12). A row is
      // the unit a reader of a table decides on.
      if (opts.rows && !fence && buf.length) flush(pos);
      if (!fence && !line.trim()) {
        // A blank line outside a fence ends a block and belongs to no block,
        // which is two rules rather than one: an unterminated `if (buf.length)`
        // here pushes a run of leading blanks INTO the next block, and the
        // block's text then starts with whitespace that nothing downstream
        // strips.
        if (buf.length) flush(pos);
        start = pos + line.length + 1;
      } else {
        if (!buf.length) { start = pos; head = n; }
        buf.push(line);
      }
      pos += line.length + 1;
    }
    if (buf.length) flush(src.length);
    // `lists: true` keeps a list one block: a block joins the list above it
    // when it is indented or opens with an item of that list's kind, as
    // CommonMark continues a list across a blank line. redline() asks for it.
    if (opts.lists && !opts.items) {
      const kind = (line) => {
        const m = isItem(line) ? /^ {0,3}(?:([-*+])|\d{1,9}([.)]))/.exec(line) : null;
        return m ? (m[1] || m[2]) : '';
      };
      const joined = [];
      for (const b of out) {
        const first = b.text.split('\n', 1)[0], head = joined[joined.length - 1];
        if (head && head.list && !b.front && (kind(first) === head.list || /^(?: {2,}|\t)\S/.test(first))) {
          head.end = b.end;
          head.text = src.slice(head.start, b.end).replace(/\s+$/, '');
        } else joined.push({ ...b, list: kind(first) });
      }
      return joined.map(({ list, ...b }) => b);
    }
    return out;
  }

  // ── Alignment ─────────────────────────────────────────────────────────────
  // Blocks compare on their text with whitespace flattened, so a rewrap that
  // changes no words is not a change. What comes back is the NEW document's
  // sequence, each entry either an unchanged block or a change carrying both
  // sides.
  //
  // Which old block became which new one, and what is left over.
  //
  // The measure is shared words, as a Dice coefficient over the two token
  // lists: twice the overlap, over the two lengths together. It is deliberately
  // crude, and crude is enough, because what it has to get right is not which
  // rewording is closest but that prose never pairs with a table and a
  // paragraph never pairs with a code fence. Those score near zero whatever
  // the threshold.
  //
  // Greedy, best score first. A stable-marriage pairing would be better in
  // principle and there is nothing here for it to fix: the runs are a handful
  // of blocks, and the case where greedy loses needs three blocks each of which
  // is the best match for the same partner.
  //
  // Two rules cover what shared words cannot see, both reported from an edit
  // to a one-word heading ("Surfacing" to "Suacing"), which shares no word
  // with its old self and so came back as a removal and an addition. Blocks of
  // the same KIND (heading, list, quote, table, fence, paragraph) are also
  // scored on shared letter pairs, which a typo barely moves, at a higher
  // floor, since two unrelated paragraphs share plenty of letter pairs. And a
  // run of exactly one old block and one new block of the same kind is one
  // block edited, whatever the scores: nothing else is there for either to be.
  const TOKENS = (t) => String(t || '').toLowerCase().match(/[\w']+/g) || [];
  const PAIR_FLOOR = 0.34;   // below this the two are different blocks, not one edited
  const BIGRAM_FLOOR = 0.5;  // the same, measured on letter pairs, same kind only
  const kindOf = (t) => {
    const s = String(t || '').replace(/^\s+/, '');
    return /^#{1,6}\s/.test(s) ? 'h' : /^([-*+]|\d+[.)])\s/.test(s) ? 'li' : s[0] === '>' ? 'q'
      : s[0] === '|' ? 't' : /^(`{3,}|~{3,})/.test(s) ? 'f' : 'p';
  };
  const bigrams = (t) => {
    const s = String(t || '').toLowerCase().replace(/[^\w]+/g, ' ').trim(), out = [];
    for (let k = 0; k + 1 < s.length; k++) if (s[k] !== ' ' && s[k + 1] !== ' ') out.push(s.slice(k, k + 2));
    return out;
  };
  const dice = (a, b) => {
    if (!a.length || !b.length) return 0;
    const have = new Map();
    for (const w of a) have.set(w, (have.get(w) || 0) + 1);
    let hit = 0;
    for (const w of b) { const n = have.get(w); if (n) { hit++; have.set(w, n - 1); } }
    return (2 * hit) / (a.length + b.length);
  };

  function pairUp(olds, news) {
    if (!olds.length) return news.map((t, j) => ({ kind: 'added', old: '', new: t, ni: j, at: j }));
    if (!news.length) return olds.map((t, i) => ({ kind: 'removed', old: t, new: '', oi: i, at: 0 }));

    const ok = olds.map(kindOf), nk = news.map(kindOf);
    if (olds.length === 1 && news.length === 1 && ok[0] === nk[0])
      return [{ kind: 'changed', old: olds[0], new: news[0], oi: 0, ni: 0, at: 0 }];
    const ot = olds.map(TOKENS), nt = news.map(TOKENS);
    const ob = olds.map(bigrams), nb = news.map(bigrams);
    const cand = [];
    for (let i = 0; i < olds.length; i++) {
      const have = new Set(ot[i]);
      for (let j = 0; j < news.length; j++) {
        let score = 0;
        if (ot[i].length && nt[j].length) {
          let hit = 0;
          for (const w of nt[j]) if (have.has(w)) hit++;
          score = (2 * hit) / (ot[i].length + nt[j].length);
        }
        if (score >= PAIR_FLOOR) { cand.push({ i, j, score }); continue; }
        // A letter-pair match ranks below any word match: scaled under the floor.
        const b = ok[i] === nk[j] ? dice(ob[i], nb[j]) : 0;
        if (b >= BIGRAM_FLOOR) cand.push({ i, j, score: PAIR_FLOOR * b });
      }
    }
    cand.sort((x, y) => y.score - x.score);
    const forOld = new Array(olds.length).fill(-1);
    const forNew = new Array(news.length).fill(-1);
    for (const c of cand) {
      if (forOld[c.i] >= 0 || forNew[c.j] >= 0) continue;
      forOld[c.i] = c.j; forNew[c.j] = c.i;
    }

    // Ordered by the NEW document, since that is the document being read. A
    // removed block has no place in it, so it is emitted just before whatever
    // now stands where it used to: the next old block that did survive.
    // `oi` and `ni` index the run's own olds and news, so align() can say where
    // in each text a change sits; `at` is the new block a removal stands before.
    const events = [];
    for (let j = 0; j < news.length; j++) {
      events.push(forNew[j] >= 0
        ? { at: j, rank: 1, kind: 'changed', old: olds[forNew[j]], new: news[j], oi: forNew[j], ni: j }
        : { at: j, rank: 1, kind: 'added', old: '', new: news[j], ni: j });
    }
    for (let i = 0; i < olds.length; i++) {
      if (forOld[i] >= 0) continue;
      let at = news.length;
      for (let k = i + 1; k < olds.length; k++) if (forOld[k] >= 0) { at = forOld[k]; break; }
      events.push({ at, rank: 0, kind: 'removed', old: olds[i], new: '', oi: i });
    }
    events.sort((x, y) => x.at - y.at || x.rank - y.rank);
    return events.map(({ kind, old, new: nw, oi, ni, at }) => ({ kind, old, new: nw, oi, ni, at }));
  }

  // HOW A REMOVED RUN MEETS AN ADDED ONE, which is the whole of the alignment
  // and the thing worth getting right. diffArrays hands back a removed run and
  // an added run side by side; how those pair decides what each container
  // holds. Two wrong answers were tried first, and each was visible in the
  // demo page's own shot:
  //
  //   fuse the whole run into one change   The reader loses the count, and the
  //     inline view's word diff then spans block boundaries, so a deletion
  //     belonging to a paragraph lands inside the code fence above it.
  //   pair by position when the counts match   A paragraph taken out shifts
  //     everything below it by one, so a paragraph pairs with a code fence and
  //     the container compares two unrelated things.
  //
  // What is actually being asked is which old block BECAME which new one, and
  // position cannot answer it. So the blocks are paired on how much text they
  // share, best match first, and anything left over is an addition or a
  // removal in its own right. See `pairUp`.
  // Each entry also says WHERE it is, for a host that acts on one (a reject):
  // `oldRange` and `newRange` are { start, end, until } in each text, `until`
  // running to the next block so a block taken out takes its blank line with
  // it; a removal has no new range and carries `insertAt`, where its old text
  // would go back.
  // With `items`, a block can sit on the line after its neighbour with no
  // blank line between, and two ranges change to keep a revert exact. The
  // last item of a tight list reaches only to the end of its own line, so
  // taking it out leaves the blank line that parts the list from what
  // follows (taken with it, the next paragraph became the item before's
  // lazy continuation). And an item removed from the end of a tight list
  // goes back on the line after the block before it, not ahead of the
  // paragraph after the blank line. Frontmatter's blocks are tight too, and
  // neither rule is theirs: they reach to the next block, as without
  // `items`, or a revert under Dictate's cards dropped the blank line after
  // the closing fence.
  function align(a, b, opts = {}) {
    // A block's `end` is the start of the line after it, so the gap to the
    // next block is its blank lines, and a tight pair has none.
    const tight = (whole, x, y) => !whole.slice(x.end, y.start).includes('\n');
    const reach = (list, whole) => list.map((x, k) => {
      const next = list[k + 1], prev = list[k - 1];
      const before = !!prev && tight(whole, prev, x);
      const own = opts.items && !x.front && before && next && !tight(whole, x, next);
      return { ...x, before, until: own ? x.end : next ? next.start : whole.length,
               from: prev ? prev.end : 0, to: next ? next.start : whole.length };
    });
    const A = reach(blocks(a, opts), a), B = reach(blocks(b, opts), b);
    const norm = (x) => x.text.replace(/\s+/g, ' ').trim();
    const parts = window.Diff.diffArrays(A.map(norm), B.map(norm));
    const seq = [];
    let ai = 0, bi = 0, pending = null;
    const flush = () => {
      if (!pending) return;
      const OB = A.slice(pending.a0, ai), NB = B.slice(pending.b0, bi);
      const after = bi < B.length ? B[bi].start : b.length;
      for (const e of pairUp(pending.old, pending.new)) {
        const o = e.oi != null ? OB[e.oi] : null, n = e.ni != null ? NB[e.ni] : null;
        const out = { kind: e.kind, old: e.old, new: e.new };
        if ((o && o.front) || (n && n.front)) out.front = { old: !!(o && o.front), new: !!(n && n.front) };
        // `from` only on the run's first block in each text, where the block
        // before is unchanged: after another block of the run, the gap is
        // that block's (see `swap`).
        if (o) out.oldRange = { start: o.start, end: o.end, until: o.until, from: e.oi ? null : o.from, to: o.to };
        if (n) out.newRange = { start: n.start, end: n.end, until: n.until, from: e.ni ? null : n.from, to: n.to };
        if (!n) {
          const prev = e.at > 0 ? NB[e.at - 1] : B[pending.b0 - 1];
          out.insertAt = opts.items && !o.front && o.before && prev ? prev.end
            : e.at < NB.length ? NB[e.at].start : after;
        }
        seq.push(out);
      }
      pending = null;
    };
    for (const part of parts) {
      const n = part.value.length;
      if (part.added) {
        (pending ||= { old: [], new: [], a0: ai, b0: bi }).new.push(...B.slice(bi, bi + n).map((x) => x.text));
        bi += n;
      } else if (part.removed) {
        (pending ||= { old: [], new: [], a0: ai, b0: bi }).old.push(...A.slice(ai, ai + n).map((x) => x.text));
        ai += n;
      } else {
        flush();
        for (let k = 0; k < n; k++) {
          const x = B[bi + k], y = A[ai + k];
          seq.push({ kind: 'same', new: x.text, newRange: { start: x.start, end: x.end, until: x.until },
                     oldRange: { start: y.start, end: y.end, until: y.until },
                     ...(x.front || y.front ? { front: { old: !!y.front, new: !!x.front } } : {}) });
        }
        ai += n; bi += n;
      }
    }
    flush();
    return seq;
  }

  const changes = (a, b, opts) => align(a, b, opts).filter((s) => s.kind !== 'same');

  // `b` with what align cannot see put back to `a`: every block it counts the
  // same is given a's exact text, and so is the gap after it when the next
  // block is the same too, or when it is the last, and the text before the
  // first block when that one is the same. Blocks compare with their
  // whitespace flattened, so a re-wrap, a doubled space or an extra blank
  // line between two unchanged paragraphs is no change and makes no card;
  // pages/dictate.html's Apply reverts the cards left unconfirmed, and
  // without this those edits went into the commit unconfirmed and unseen.
  // A gap beside a changed block is that change's, and is left alone.
  function restoreUnchanged(a, b, opts = {}) {
    const seq = align(a, b, opts);
    let out = b;
    for (let k = seq.length - 1; k >= 0; k--) {
      const e = seq[k];
      if (e.kind !== 'same') continue;
      const tail = k + 1 === seq.length || seq[k + 1].kind === 'same';
      const o = e.oldRange, n = e.newRange;
      const oe = tail ? o.until : o.end, ne = tail ? n.until : n.end;
      if (a.slice(o.start, oe) !== out.slice(n.start, ne)) out = out.slice(0, n.start) + a.slice(o.start, oe) + out.slice(ne);
    }
    // And what comes before the first block, when that block is the same:
    // blank lines added at the top of the file belong to no change.
    const f = seq[0];
    if (f && f.kind === 'same' && a.slice(0, f.oldRange.start) !== out.slice(0, f.newRange.start))
      out = a.slice(0, f.oldRange.start) + out.slice(f.newRange.start);
    return out;
  }

  // The new text with one change taken back, from an entry align() returned
  // for these same two texts: a changed block gets its old text again, an
  // added one goes with its blank line, and a removed one returns where it
  // stood. Positions are the entry's, so a caller re-aligns after each revert.
  //
  // An array is one RUN, the entries align() returned between two unchanged
  // blocks, and it goes back as a span: the run is contiguous in both texts,
  // so its stretch of the new text is swapped for its stretch of the old.
  // Reverting its entries one by one would not do, since pairing is by shared
  // words and can cross ("Gone para." pairs with "Added para." below a block
  // that moved), which puts every block back but not in its old order.
  // AT THE END OF THE FILE a block's `until` is the end of the text, so its
  // span carries the file's last newline and not the blank line before it,
  // which belongs to the block above. Taking such a block out therefore takes
  // the blank line before it instead and keeps the file's ending, and putting
  // one back at the end brings the blank line that stood before it in the old
  // text. Measured by node/test/md-tracked-matrix.test.mjs: a paragraph
  // carried to the end of a file, or away from it, reverted one blank line
  // long or one short ("## Section\nDelta one." glued to a heading).
  const wsBefore = (s, i) => { while (i > 0 && /\s/.test(s[i - 1])) i--; return i; };
  const tailOf = (s) => /\s*$/.exec(s)[0];
  const putBack = (a, b, at, os, ou) => at >= b.length && os > 0
    ? b.slice(0, wsBefore(b, b.length)) + a.slice(wsBefore(a, os), ou)
    : b.slice(0, at) + a.slice(os, ou) + b.slice(at);
  // A block tight above a list item keeps a blank line above it and none
  // below, and when the item is taken out first (the cards reverted from the
  // last up) the item's blank line is left below it as well: a paragraph and
  // the item under it, carried down as one, came back one blank line long.
  // A cut with a blank line (or the file's start) above and a blank line
  // below takes the one below. Never so in the text align() measured, where
  // `until` reaches the next block's first line, or ends an item's own line
  // under the block tight above it.
  // An item tight under an item, with a blank line and then another item
  // below it, takes the blank line too: the item below came back from a later
  // card whose gap before it was this one's, and the list it rejoins was tight
  // (a list item's text carried onto the heading after the list came back
  // with a blank line inside the list).
  // A cut tight under the block above, with no blank line between, stops at
  // the end of its last block's own line, and the blank lines below stay to
  // part the block above from the block below. A run of added blocks whose
  // first sits tight under a list item and whose last has a blank line below
  // otherwise took that blank line: alone it glued the heading below onto the
  // list, and after a later card had put a removed item back on the line
  // after the run's last block, inside that gap, the cut ate the item's
  // first character (a list item's words carried below a heading, and a
  // sentence carried into the stub they left; doc-craft, 2026-11-20).
  const takeOut = (b, ns, nu, ne = nu) => {
    if (nu >= b.length && ns > 0) return b.slice(0, wsBefore(b, ns)) + tailOf(b);
    const w = wsBefore(b, ns);
    const blankAbove = !w || /\n[^\S\n]*\n/.test(b.slice(w, ns));
    const rest = b.slice(blankAbove ? nu : Math.min(nu, ne));
    const tightItems = !blankAbove && isItem(b.slice(b.lastIndexOf('\n', w - 1) + 1, w))
      && isItem(rest.replace(/^(?:[^\S\n]*\n)+/, '').split('\n')[0]);
    return b.slice(0, ns) + ((blankAbove || tightItems) && /^[^\S\n]*\n/.test(rest)
      ? rest.replace(/^(?:[^\S\n]*\n)+/, '') : rest);
  };
  // A changed stretch put back, and the blank lines either side of it with it
  // when they differ. A gap belongs to no block, so a list item carried out
  // into a paragraph turned the tight gap above it into a blank line that no
  // card owned, and taking the card back left it there. Where both gaps are
  // as they were, this is the plain swap it always was.
  // The gap BEFORE is taken only when both sides carry `from`, which align()
  // gives only a run's first block: after another change the gap is that
  // change's, in its `until` or its `to`, and two cards taking one gap took
  // it twice when reverted from the last up (a paragraph added at the top of
  // a file and a split below it came back as "lpha" for "Alpha"). A range
  // without `to` (a hand-built entry) swaps as before.
  // `to` was measured before any later card was taken back. One that took out
  // the block after this one leaves that block's blank lines where this gap
  // was, so the gap runs on over them; otherwise the old gap came back on top
  // of them (a list item's last line cut to a stray "   *" came back with an
  // extra blank line).
  const swap = (a, b, o, n) => {
    const nto = n.to == null ? n.to : n.to + /^(?:[^\S\n]*\n)*/.exec(b.slice(n.to))[0].length;
    const pre = o.from != null && n.from != null && a.slice(o.from, o.start) !== b.slice(n.from, n.start);
    const post = a.slice(o.end, o.to) !== b.slice(n.end, nto);
    return b.slice(0, pre ? n.from : n.start) + a.slice(pre ? o.from : o.start, post ? o.to : o.end) + b.slice(post ? nto : n.end);
  };
  const revert = (a, b, e) => {
    if (Array.isArray(e)) {
      const o = e.filter((x) => x.oldRange), n = e.filter((x) => x.newRange);
      if (!o.length) return revert(a, b, n.length === 1 ? n[0] : { kind: 'added', newRange:
        { start: Math.min(...n.map((x) => x.newRange.start)), end: Math.max(...n.map((x) => x.newRange.end)),
          until: Math.max(...n.map((x) => x.newRange.until)) } });
      const os = Math.min(...o.map((x) => x.oldRange.start)), ou = Math.max(...o.map((x) => x.oldRange.until));
      if (!n.length) return putBack(a, b, e[0].insertAt, os, ou);
      const ns = Math.min(...n.map((x) => x.newRange.start)), nu = Math.max(...n.map((x) => x.newRange.until));
      if (o.some((x) => x.oldRange.to == null) || n.some((x) => x.newRange.to == null)) return b.slice(0, ns) + a.slice(os, ou) + b.slice(nu);
      // The run's first block on each side gives the gap before it, its last
      // the gap after.
      const ol = o.find((x) => x.oldRange.start === os).oldRange, oh = o.find((x) => x.oldRange.until === ou).oldRange;
      const nl = n.find((x) => x.newRange.start === ns).newRange, nh = n.find((x) => x.newRange.until === nu).newRange;
      return swap(a, b, { start: os, from: ol.from, end: oh.end, to: oh.to }, { start: ns, from: nl.from, end: nh.end, to: nh.to });
    }
    if (e.kind === 'changed') return e.oldRange.to == null || e.newRange.to == null
      ? b.slice(0, e.newRange.start) + a.slice(e.oldRange.start, e.oldRange.end) + b.slice(e.newRange.end)
      : swap(a, b, e.oldRange, e.newRange);
    if (e.kind === 'added') return takeOut(b, e.newRange.start, e.newRange.until, e.newRange.end ?? e.newRange.until);
    if (e.kind === 'removed') return putBack(a, b, e.insertAt, e.oldRange.start, e.oldRange.until);
    return b;
  };

  // ── Word runs ─────────────────────────────────────────────────────────────
  // Coarse runs first, then absorb the noise, as shorter.html does.
  function runs(oldText, newText) {
    const parts = window.Diff.diffWordsWithSpace(oldText || '', newText || '');
    const coarse = [];
    let cur = null;
    const flush = () => {
      if (cur) { coarse.push({ type: 'change', o: cur.o, n: cur.n }); cur = null; }
    };
    for (const p of parts) {
      if (p.added) (cur ||= { o: '', n: '' }).n += p.value;
      else if (p.removed) (cur ||= { o: '', n: '' }).o += p.value;
      else { flush(); coarse.push({ type: 'equal', text: p.value }); }
    }
    flush();
    for (let again = true; again;) {
      again = false;
      for (let i = 1; i < coarse.length - 1; i++) {
        const e = coarse[i];
        if (e.type === 'equal' && e.text.trim().length <= ABSORB
            && coarse[i - 1].type === 'change' && coarse[i + 1].type === 'change') {
          const x = coarse[i - 1], y = coarse[i + 1];
          coarse.splice(i - 1, 3, { type: 'change', o: x.o + e.text + y.o, n: x.n + e.text + y.n });
          again = true;
          break;
        }
      }
    }
    return coarse;
  }

  // ── Standoff marking ──────────────────────────────────────────────────────
  // `coarse` is measured against the concatenated text of `root`, which is why
  // the caller must diff the text of the SAME tree it passes here.
  // Contrast, and the deletion is the one that needed it. It was a 20% wash
  // under `opacity-60` text, so the words a reader most needs to read were the
  // faintest thing on the page. The tint carries the signal now and the text
  // stays at full strength; the strike is currentColor, so it reads at the same
  // weight as the words it crosses.
  // The edge and marker of a wholly new block: the theme's success hue, which
  // is pale, deepened toward a saturated green so it reads at a glance.
  const NEW_EDGE = 'color-mix(in oklab, var(--color-success) 40%, oklch(0.58 0.16 150))';
  // A CONTAINER'S VOCABULARY, exported (mdDiff.PILL, mdDiff.hueMix) so a page
  // drawing a container of its own reads as this one does rather than as a
  // copy that drifts: the pill the index and the stops sit in, and the mix
  // every outline and lit stop takes its colour from. container() below
  // says why each is as it is. pages/text-lab.html draws its focus passages
  // with them.
  const PILL = 'absolute -top-2 z-10 flex items-center rounded-full border '
             + 'border-base-300 bg-base-100/90 backdrop-blur text-[10px] '
             + 'leading-none select-none';
  const hueMix = (hue, pct) => `color-mix(in_oklab,var(${hue})_${pct}%,transparent)`;
  const INS_CLASS = 'md-diff-ins bg-success/20 rounded-[2px] px-[1px] no-underline';
  const DEL_CLASS = 'md-diff-del bg-error/40 rounded-[2px] px-[1px] line-through';

  // `side` says which text `root` holds and therefore which coordinates the
  // runs are in, because a run list is measured against a PAIR and each half
  // indexes it differently:
  //
  //   inline  the new text, additions wrapped and removals inserted (default)
  //   new     the new text, additions wrapped and removals left out
  //   old     the OLD text, removals wrapped, additions not present at all
  //
  // The last two are the side-by-side halves. Marking each column rather than
  // rendering it plain is what makes the pair a comparison instead of two
  // paragraphs: the reader sees what left on the left and what arrived on the
  // right, in the same colours the inline reading uses.
  function mark(root, coarse, side = 'inline') {
    // The numeric filter and ownerDocument are kits/standoff.js's form, for the
    // same two reasons: NodeFilter is a bare global the suite's realm does not
    // have, and a tree built off-document belongs to its own document.
    const doc = root.ownerDocument || document;
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    let total = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n, start: total, len: n.data.length });
      total += n.data.length;
    }

    // Absolute coordinates first, over the whole run list, before any edit.
    //
    // A run that is only whitespace is passed over rather than marked. Marking
    // one adds a node that shows nothing, and the renderer's own newline
    // between two blocks is exactly that run, so the alternative is a stray
    // mark at the end of most changes.
    //
    // An added run is also trimmed at both ends before it is marked. The
    // whitespace at the end of a run is the newline between two rendered
    // blocks, which belongs to neither, and a highlight over it wraps to the
    // next line as a coloured sliver under the paragraph. Visible on the demo
    // page's added block, where the whole paragraph is one run.
    const ops = [];
    let pos = 0;
    const real = (t) => t && t.trim();
    // A wrap over [at, to), trimmed at both ends, in whichever tag the side
    // calls for.
    const wrap = (text, tag, cls) => {
      const lead = text.length - text.replace(/^\s+/, '').length;
      const trail = text.length - text.replace(/\s+$/, '').length;
      ops.push({ kind: 'ins', at: pos + lead, to: pos + text.length - trail, tag, cls });
    };
    for (const r of coarse) {
      if (r.type === 'equal') { pos += r.text.length; continue; }
      if (side === 'old') {
        // The old column indexes the OLD text, so only `o` advances the cursor
        // and `n` is not in this document at all.
        if (real(r.o)) wrap(r.o, 'del', DEL_CLASS);
        pos += (r.o || '').length;
        continue;
      }
      if (side === 'inline' && real(r.o)) ops.push({ kind: 'del', at: pos, text: r.o });
      if (r.n) {
        if (real(r.n)) wrap(r.n, 'ins', INS_CLASS);
        pos += r.n.length;
      }
    }

    // Then per node, since a run crossing an element boundary is two wraps.
    const perNode = new Map();
    const push = (rec, op) => {
      if (!perNode.has(rec)) perNode.set(rec, []);
      perNode.get(rec).push(op);
    };
    // A deletion at the very end belongs to the last node with words in it.
    // The last node outright is often the newline marked leaves after a
    // closing `</p>`, and a <del> there stood on a line of its own, below the
    // paragraph it was cut from.
    const last = [...nodes].reverse().find((r) => real(r.node.data)) || nodes[nodes.length - 1];
    for (const op of ops) {
      if (op.kind === 'ins') {
        for (const rec of nodes) {
          const s = Math.max(op.at, rec.start), e = Math.min(op.to, rec.start + rec.len);
          // A run over several blocks also covers the whitespace nodes between
          // them, and a wrap there is a sliver of colour between paragraphs.
          if (e > s && real(rec.node.data.slice(s - rec.start, e - rec.start)))
            push(rec, { kind: 'ins', from: s - rec.start, to: e - rec.start, tag: op.tag, cls: op.cls });
        }
      } else {
        let rec = nodes.find((r) => op.at >= r.start && op.at < r.start + r.len);
        // At the start of a whitespace node is at the end of the words before
        // it, which is where the cut words read.
        if (rec && !real(rec.node.data) && op.at === rec.start) {
          rec = nodes.find((r) => r.start + r.len === op.at && real(r.node.data)) || rec;
        }
        rec = rec || last;
        if (!rec) { root.append(el('del', DEL_CLASS, op.text)); continue; }
        push(rec, { kind: 'del', from: Math.min(op.at - rec.start, rec.len), text: op.text });
      }
    }

    // Back to front within a node: splitText leaves the head intact, so every
    // offset still smaller than the one just used stays correct.
    //
    // At the SAME offset the wrap goes first and the deletion second, which is
    // the opposite of how they read. A deletion is a zero-width point and its
    // split leaves the head node exactly that long, so running it first hands
    // the wrap an empty tail: the <ins> comes out containing nothing and the
    // added words are left unmarked. Running the wrap first puts the <del>
    // immediately before it, which is also where a reader expects the removed
    // words to sit.
    const rank = (o) => (o.kind === 'ins' ? 0 : 1);
    for (const [rec, list] of perNode) {
      list.sort((x, y) => y.from - x.from || rank(x) - rank(y));
      for (const op of list) {
        const tail = rec.node.splitText(op.from);
        if (op.kind === 'del') {
          tail.parentNode.insertBefore(el('del', DEL_CLASS, op.text), tail);
        } else {
          if (op.to - op.from < tail.data.length) tail.splitText(op.to - op.from);
          const ins = el(op.tag || 'ins', op.cls || INS_CLASS);
          tail.replaceWith(ins);
          ins.append(tail);
        }
      }
    }
    return root;
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  // `contain: false` is the inline view's, because the language label contain()
  // inserts would shift every offset after the first fence. The caller contains
  // it after marking instead.
  //
  // `size` is the guide body's, set once by render() rather than threaded
  // through every call: a host in a drawer wants the small body for the whole
  // diff, never for one view of one change.
  let bodySize = null;
  let menuFor = null;          // render()'s opts.menu, read by each container's index
  let noteFor = null;          // render()'s opts.note, read by each container
  let actionsFor = null;       // render()'s opts.actions, read by each container
  let signFor = null;          // render()'s opts.sign, read by each container
  // `front` draws a frontmatter block (blocks(), above) as fields rather
  // than as Markdown.
  function renderMd(md, o = {}) {
    // bodyClass rather than the literal: it installs the stylesheet, and
    // `guide-body` styles nothing until it has.
    const box = el('div', window.GuideRender.bodyClass(o.size || bodySize) + ' min-w-0');
    if (o.front) return fieldsInto(box, md);
    box.innerHTML = window.GuideRender.render(String(md || ''), {}).html;
    // A box rendered with `contain: false` is about to be marked, and the
    // marker diffs its text, so the heading tools wait until it has (dress()).
    if (o.contain !== false) {
      if (window.mdDoc && window.mdDoc.contain) window.mdDoc.contain(box, { wrap: true });
      dress(box, o.which);
    }
    return box;
  }

  // ── Headings, told apart from bold leads ──────────────────────────────────
  //
  // guide-body draws `##` and `###` at the body's own size, which is right for
  // a PR guide and wrong for reviewing a document: a heading and a paragraph
  // opening on a bold lead read alike, and the reader cannot see the outline
  // the change sits in (owner, 2026-11-27). So a heading here gets a size by
  // rank, in em so it scales with the small body and the wide one, and three
  // marks after its text, as kits/md-doc.js gives the render link's headings:
  // a light level tag (H2) whose tip names the rank, and a copy button for the
  // section's source. No pencil: a diff shows two versions, and neither is
  // the file a reader would be editing.
  //
  // The section is found by rank and title in the version the box shows,
  // `headsFor`, which render() sets once per document. A heading whose words
  // changed carries its marks in its text and matches neither version, so it
  // keeps its tag and loses the copy rather than copying the wrong section.
  let headsFor = null;         // { new: [...], old: [...], addr }, from mdDoc.split
  const RANK_SIZE = { 1: '!text-[1.35em]', 2: '!text-[1.2em]', 3: '!text-[1.08em]', 4: '!text-[1em]', 5: '!text-[1em]', 6: '!text-[1em]' };
  const RANK_WORD = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
  const loose = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  function sectionFor(depth, title, which) {
    if (!headsFor) return null;
    const want = loose(title);
    return (headsFor[which === 'old' ? 'old' : 'new'] || []).find((s) => s.depth === depth && loose(s.title) === want) || null;
  }
  function dress(box, which = 'new') {
    for (const h of box.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      if (h.hasAttribute('data-md-rank')) continue;
      const depth = Number(h.tagName[1]);
      h.dataset.mdRank = String(depth);
      h.classList.add(RANK_SIZE[depth]);
      const sec = sectionFor(depth, h.textContent, which);
      // data-annotate-ui keeps the tools out of the text a note anchors on,
      // the same stamp md-doc's controls carry.
      const tools = el('span', 'md-head-tools not-prose inline-flex items-center gap-0.5 ml-1.5 align-middle font-normal');
      tools.setAttribute('data-annotate-ui', '');
      const tag = el('button', 'md-head-rank cursor-help rounded-field px-1 font-mono text-[10px] leading-4 text-base-content/35 hover:text-base-content/70', 'H' + depth);
      tag.type = 'button';
      const tip = RANK_WORD[depth] + '-level heading (' + '#'.repeat(depth) + ')';
      tag.dataset.titleTip = tip;
      tag.setAttribute('aria-label', tip);
      tools.append(tag);
      if (sec && window.mdDoc && window.mdDoc.payload) {
        const b = el('button', 'md-head-copy inline-flex items-center justify-center size-6 pointer-coarse:size-7 rounded-field '
                             + 'text-base-content/35 hover:text-base-content/80 hover:bg-base-200 cursor-pointer transition-colors');
        b.type = 'button';
        b.dataset.titleTip = 'Copy this section (' + (which === 'old' ? 'before' : 'after') + ')';
        b.setAttribute('aria-label', b.dataset.titleTip);
        b.innerHTML = '<i class="ph ph-copy text-sm"></i>';
        b.addEventListener('click', async (e) => {
          e.preventDefault(); e.stopPropagation();
          const text = window.mdDoc.payload(sec, headsFor.addr || {});
          const glyph = b.firstElementChild;
          try {
            if (window.io && window.io.copy) await window.io.copy(text);
            else await navigator.clipboard.writeText(text);
            glyph.className = 'ph ph-check text-sm text-success';
          } catch { glyph.className = 'ph ph-warning text-sm text-warning'; }
          setTimeout(() => { glyph.className = 'ph ph-copy text-sm'; }, 1400);
        });
        tools.append(b);
      }
      h.append(tools);
    }
    return box;
  }

  // ── A change as an envelope ──────────────────────────────────────────────
  //
  // A change copied out of the review, to ask another session about that
  // change alone. It is a unified diff of the WHOLE container, every line of
  // both readings, because the reader of the copy has neither text: a patch
  // that assumes the file is open beside it says nothing to a chat. The
  // address line and the hunk header carry where it is (`owner/repo@ref:path`,
  // the lines in each text, the nearest heading in git's function-context
  // slot), and the last line says what an answer looks like, so a reply comes
  // back in the same shape and can be read against this one.
  //
  // `docFor` is render()'s: both texts and the address, set once per document,
  // null for a lone change (one(), inline()), which then copies without lines.
  let docFor = null;
  const lineOf = (text, off) => String(text || '').slice(0, off).split('\n').length;
  function hunkHead(chg) {
    const d = docFor || {};
    const span = (side) => {
      const body = chg[side] || '', r = chg[side + 'Range'];
      const n = body ? body.split('\n').length : 0;
      if (!d[side]) return { at: n ? 1 : 0, n };
      if (r && body) return { at: lineOf(d[side], r.start), n };
      const after = chg.at ? chg.at[side] : 0;
      return { at: after ? lineOf(d[side], d[side].slice(0, after).trimEnd().length) : 0, n: 0 };
    };
    const o = span('old'), w = span('new');
    const near = docFor ? headingAt(w.n ? w.at : o.at, w.n ? 'new' : 'old') : '';
    const num = (x) => x.n === 1 ? String(x.at) : x.at + ',' + x.n;
    return '@@ -' + num(o) + ' +' + num(w) + ' @@' + (near ? ' ' + near : '');
  }
  function headingAt(line, which) {
    const secs = (headsFor && headsFor[which]) || [];
    let best = null;
    for (const sec of secs) if (sec.startLine && sec.startLine <= line) best = sec;
    return best ? '#'.repeat(best.depth) + ' ' + best.title : '';
  }
  function envelope(chg, i, total) {
    const a = (docFor && docFor.addr) || {};
    const path = a.path || 'document.md';
    const where = a.repo ? a.repo + (a.ref ? '@' + a.ref : '') + ':' + path : path;
    const of = total > 1 ? `, change ${i + 1} of ${total}` : '';
    const base = a.base ? `, against ${a.base}` : '';
    const lines = (t, mark) => (t ? t.split('\n').map((l) => mark + l) : []);
    return [
      where + of + base,
      '',
      '```diff',
      `--- a/${path}${a.base ? '\t' + a.base : ''}`,
      `+++ b/${path}${a.ref ? '\t' + a.ref : ''}`,
      hunkHead(chg),
      ...lines(chg.old || '', '-'),
      ...lines(chg.new || '', '+'),
      '```',
      '',
      'To propose another version, send this block back with its + lines rewritten.',
    ].join('\n');
  }
  async function copyText(text, glyph, idle) {
    try {
      if (window.io && window.io.copy) await window.io.copy(text);
      else await navigator.clipboard.writeText(text);
      if (glyph) glyph.className = 'ph ph-check text-success';
    } catch { if (glyph) glyph.className = 'ph ph-warning text-warning'; }
    if (glyph) setTimeout(() => { glyph.className = idle; }, 1400);
  }

  // A wholly new block is not marked: every word would be, and a paragraph
  // washed green is harder to read than the paragraph. Its container says it
  // is new instead (`NEW_EDGE`, below).
  // A change may carry its own `size` (one(), below): its slides render when
  // the deck reaches them, after the call that set bodySize has returned.
  const inlineView = (chg) => {
    const box = renderMd(chg.new, { contain: false, size: chg.size, front: isFront(chg, 'new') });
    if (chg.kind !== 'added') try { mark(box, runs(textOf(chg.old, isFront(chg, 'old')), box.textContent)); }
    catch { /* a shape the walker cannot mark still reads as the new text */ }
    if (window.mdDoc && window.mdDoc.contain) window.mdDoc.contain(box, { wrap: true });
    return dress(box, 'new');
  };

  // The plain text a reader sees, for diffing the document rather than the
  // source. Rendered WITHOUT contain(), to match the tree inlineView marks.
  function textOf(md, front = false) {
    if (!md) return '';
    const box = el('div');
    if (front) return fieldsInto(box, md).textContent;
    box.innerHTML = window.GuideRender.render(String(md), {}).html;
    return box.textContent;
  }

  // ── Frontmatter, drawn as fields ──────────────────────────────────────────
  // A property is one row, its key a small muted label in a narrow column
  // (6rem, 4.5rem on a phone, where a wider one squeezes the value) and
  // its value beside it, wrapping under itself, as body text with its quotes
  // taken off (owner, 2026-11-20: one field to a line, the section on a gray
  // band, rather than a label over each value): YAML, not Markdown, so it
  // never reaches the Markdown renderer. A value over several lines (a block
  // scalar, or a list under its key) keeps its lines; any other is one line,
  // as YAML folds it. A fence alone draws nothing. Between a label and its
  // value, and between two fields, a newline text node keeps the words apart
  // in the textContent the word diff measures, so a change to a value's first
  // word marks that word and not the key. `isFront`
  // reads an entry's `front` (align()), whose sides say which of its texts
  // are frontmatter.
  const isFront = (c, side) => !!(c && c.front && c.front[side]);
  const unquote = (v) => {
    const m = /^(["'])([\s\S]*)\1$/.exec(v);
    if (!m) return v;
    return m[1] === '"' ? m[2].replace(/\\(["\\])/g, '$1') : m[2].replace(/''/g, "'");
  };
  function fieldsOf(md) {
    const out = [];
    for (const line of String(md || '').split('\n')) {
      if (FENCE_LINE.test(line) || !line.trim()) continue;
      const k = /^([A-Za-z0-9_.-]+):[ \t]*(.*?)\s*$/.exec(line);
      if (k) out.push({ key: k[1], first: k[2], rest: [] });
      else (out[out.length - 1] || (out[out.length] = { key: '', first: '', rest: [] })).rest.push(line.trim());
    }
    return out.map(({ key, first, rest }) => {
      const block = /^[|>][-+]?$/.test(first);
      const value = block ? rest.join(first[0] === '|' ? '\n' : ' ')
        : first ? [first, ...rest].join(' ') : rest.join('\n');
      return { key, value: block ? value : unquote(value) };
    });
  }
  function fieldsInto(box, md) {
    const fields = fieldsOf(md);
    box.dataset.mdFront = '';
    if (!fields.length) box.classList.add('hidden');
    fields.forEach((f, k) => {
      const row = el('div', 'grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 py-0.5');
      row.append(el('div', 'min-w-0 break-all font-mono text-xs opacity-60', f.key), '\n',
                 el('div', 'min-w-0' + (f.value.includes('\n') ? ' whitespace-pre-line' : ''), f.value));
      box.append(...(k ? ['\n', row] : [row]));
    });
    return box;
  }
  // The band render() lays a run of frontmatter blocks in, so the fields read
  // as one section of the document though each is a block of its own.
  const FRONT_BAND = 'grid grid-cols-[minmax(0,1fr)] rounded-lg bg-base-200 px-3 py-1.5';
  // Which side of an entry is drawn: the old text only for a removal.
  const frontDrawn = (s) => isFront(s, s.kind === 'removed' ? 'old' : 'new');

  // A block that was taken out has no new text to lay marks over, so it is
  // shown as itself over a red wash. Strikethrough over a whole paragraph is
  // the obvious alternative and is much harder to read than the paragraph.
  const goneView = (c) => {
    const box = renderMd(c.old, { size: c.size, front: isFront(c, 'old'), which: 'old' });
    box.classList.add('bg-error/20', 'rounded-[3px]');
    return box;
  };

  // HOW FAST A READING SWAPS, and it is not one answer. A drag on a touch
  // screen is the reader's own motion, and animating the settle matches it. A
  // click or an arrow key is not a gesture, and Chrome scales a smooth
  // scroll's duration with the distance, so on a wide screen the same swap
  // takes proportionally longer: a reader on a desktop reported it as slow
  // while the same code felt right on a phone.
  //
  // So the input decides, not the width. `prefers-reduced-motion` is folded in
  // here because it is the same question asked by someone with a stronger
  // claim on the answer.
  const quick = () => {
    try {
      return matchMedia('(prefers-reduced-motion: reduce)').matches
          || matchMedia('(pointer: fine)').matches;
    } catch { return false; }
  };

  const VIEWS = {
    inline: inlineView,
    gone: goneView,
    new: (c) => renderMd(c.new, { size: c.size, front: isFront(c, 'new') }),
    old: (c) => renderMd(c.old, { size: c.size, front: isFront(c, 'old'), which: 'old' }),
  };

  // WHAT A CHANGE LOOKS LIKE IN THE DOCUMENT, and the answer is: like the
  // document, with a little delineation. A bordered box per change turns a page
  // of prose into a stack of panels and the reader then reads the panels rather
  // than the text; a change with no edge at all is hard to aim at. So the block
  // keeps the left edge and the rhythm of the paragraphs around it, and carries
  // a faint tint that says where it begins and ends.
  //
  // THREE READINGS ON ONE AXIS, which is what removed the controls. The first
  // version asked two questions (difference on or off, then which of that
  // pair), which needed two controls and a mode the reader had to hold. Old,
  // inline and new is one axis with three stops, so a swipe is the whole
  // interface and the stops are a label that happens to be tappable.
  // Two-column side by side went with it: at a phone's width it stacked into
  // old-above-new, which is what swiping to `old` and back already gives.
  //
  // The reader lands on inline, the middle stop, so a swipe either way reaches
  // a whole version of the block.
  //
  // The stops float at the top right rather than sitting under the block. Under
  // it they read as a caption belonging to the paragraph, which is the one
  // thing they are not, and they were easy to miss; over it they read as chrome
  // for the block they sit on. The backdrop is what keeps them legible where a
  // line of text runs under them.
  //
  // SELECTION IS ONE IDEA WITH THREE WAYS IN. Tapping a stop, swiping, and
  // jumping from the strip all say the same thing: this block, this reading.
  // So the current block stays marked until another is chosen, rather than
  // flashing and going out, which left the strip's arrows saying nothing about
  // where they had put you.
  function container(chg, i, total) {
    const box = el('section', 'md-diff-change relative grid grid-cols-[minmax(0,1fr)] '
                            + 'rounded-[4px] px-2 -mx-2 py-1 transition-colors duration-200');
    box.dataset.mdDiffChange = String(i);
    // A frontmatter field's key sits at the top left, where the index pill
    // (or a host's mark in its place) floats, so the box opens lower, and
    // stands off the field above it on the band.
    const front = frontDrawn(chg);
    if (front) box.classList.add('mt-2');

    // A WHOLLY NEW BLOCK HAS ONE READING, as a wholly removed one does. It used
    // to offer `inline` and `new`, and with no old text those are the same
    // words twice: the marked reading is the paragraph washed green, the other
    // is the paragraph. A reader met three such blocks and asked what the
    // second stop was for, which is the question a control earns when it
    // changes nothing. So `added` collapses to the marked reading and says what
    // it is, the way `removed` already did.
    const modes = chg.kind === 'added' ? ['inline']
                : chg.kind === 'removed' ? ['gone']
                : ['old', 'inline', 'new'];
    const start = Math.max(0, modes.indexOf('inline'));
    const LABEL = { gone: 'removed', inline: 'inline', old: 'old', new: 'new' };
    if (chg.kind === 'added') LABEL.inline = 'added';

    // THE BLOCK'S OUTLINE SAYS WHICH VERSION IS ON SCREEN. Without it, a block
    // sitting on `new` is prose with a faint wash, which is indistinguishable
    // from prose at a glance: the reader has scrolled past the marks and
    // nothing is left saying what they are looking at. Red for the old text,
    // green for the new, neutral for the marked reading, which needs no colour
    // of its own because the marks are the colour.
    //
    // An outline rather than a fill, because a fill is a second background
    // behind text that already carries coloured marks, and the two washes
    // muddy each other; an outline is at the block's edge, where the prose is
    // not. It also leaves the background free to carry selection, which is the
    // one fact that has to be readable ON TOP of the version.
    // ONE HUE PER READING, and everything that says which reading is on screen
    // takes its colour from this table: the block's outline, the stop that is
    // lit, and the stops that are not. A reader should be able to learn the
    // vocabulary from the pill without tapping it, which is why an unlit `old`
    // is already faintly red and an unlit `new` faintly green.
    const HUE = { old: '--color-error', gone: '--color-error',
                  new: '--color-success', inline: '--color-base-content' };
    // The marked reading is neutral because its marks carry the colour, which
    // holds while a block has both kinds in it. A wholly new block has only
    // one, so the edge says green and matches what is inside it, the way a
    // wholly removed block says red.
    if (chg.kind === 'added') HUE.inline = '--color-success';
    const mix = (m, pct) => hueMix(HUE[m] || HUE.inline, pct);
    // The neutral reading is base-content, which at 80% would be nearly the
    // prose itself, so it alone is held down to an edge.
    const RING = {};
    for (const m of Object.keys(HUE)) RING[m] = `ring-[${mix(m, m === 'inline' ? 22 : 80)}]`;
    // A WHOLLY NEW BLOCK says so with its edge and a New marker rather than
    // with marks (see inlineView). The theme's success hue is pale, so the
    // edge mixes in a deeper green to be seen at a glance, and on hover it
    // comes up to full strength over a faint wash of the same green.
    const added = chg.kind === 'added';
    if (added) {
      RING.inline = 'ring-[color-mix(in_oklab,var(--md-diff-new)_70%,transparent)]';
      box.style.setProperty('--md-diff-new', NEW_EDGE);
      box.classList.add('transition-[box-shadow,background-color]',
        'hover:ring-[var(--md-diff-new)]', 'hover:bg-[color-mix(in_oklab,var(--md-diff-new)_6%,transparent)]');
    }
    const RINGS = [...new Set(Object.values(RING))];
    const tint = (m) => {
      box.classList.remove(...RINGS);
      box.classList.add(added ? 'ring-2' : 'ring-1', RING[m] || RING.inline);
    };

    // `-mx-2 px-2` puts the tint's edge outside the text and leaves the text
    // itself on the document's own left edge, so the block is delineated
    // without being indented.
    //
    // The index, top left, in the same pill the stops use. It is what joins a
    // block to the strip's `2 / 3`: without it the readout names a position
    // the document does not show anywhere. Tapping it claims the block, which
    // is a fourth way into the same selection and the one a thumb reaches for
    // when the stops are not what it wants.
    //
    // It stays in both layouts, since it identifies the change rather than the
    // reading, and it FILLS when selected: with the background down at 4% the
    // badge is the strongest thing saying which block is claimed.
    // The index carries no version colour, since it names the change rather
    // than the reading. What it carries is weight: at 55% opacity it read as
    // an artefact of the layout rather than as a number worth reading, and it
    // is the one thing joining a block to the controls' `2 / 3`.
    // `md-diff-idx` is a hook, as `md-diff-note` is: a host that marks a change
    // its own way (the Map view's Docs tab, for a user call's edit) puts its
    // mark in this place.
    const idx = el('button', 'md-diff-idx ' + PILL + ' left-1 cursor-pointer px-1.5 py-0.5 tabular-nums '
                           + 'font-medium transition-colors', String(i + 1));

    // The stops, floating. `-top-2` lifts the group into the gap above the
    // block so it clears the first line in the common case, and the backdrop
    // covers the case where a line runs under it.
    const stops = el('div', 'md-diff-stops ' + PILL + ' right-9 gap-0.5 px-0.5 py-0.5');
    const tabs = modes.map((m) => {
      const b = el('button', 'cursor-pointer rounded-full px-1.5 py-0.5 transition-colors '
                           + `text-[${mix(m, 85)}]`, LABEL[m] || m);
      b.dataset.on = `bg-[${mix(m, 20)}]`;
      stops.append(b);
      return b;
    });
    // NO HEIGHT TRANSITION, because there is no longer a height change to
    // ease. The box is sized once to the tallest reading and stays there; see
    // `swipe()` below for what that bought and what it cost. The transition
    // was written for a box that resized on every swap, and animating the
    // scroller's own box under a moving finger is what broke the gesture.
    const host = el('div', 'flex min-h-0');
    box.append(idx, stops, host);
    if (added) {
      stops.classList.add('hidden');
      const tag = el('span', PILL + ' right-9 px-2 py-0.5 font-medium !border-transparent text-white', 'New');
      tag.dataset.mdDiffNew = '';
      tag.style.background = 'var(--md-diff-new)';
      box.append(tag);
    }

    // COPY THE CHANGE (see "A change as an envelope"), from a menu in a pill
    // of its own at the top right. Its own pill rather than a fourth stop,
    // because the stops hide in the side layout and on a block with one
    // reading, and the copy is wanted in both; and a menu rather than the
    // action pill, because that pill is where a host puts its decisions
    // (Keep, Discard), and a copy beside them is one slip from a discard.
    const more = el('button', 'md-diff-more ' + PILL + ' right-1 cursor-pointer px-1.5 py-0.5 text-[12px] '
                            + 'text-base-content/60 hover:text-base-content');
    more.type = 'button';
    more.setAttribute('aria-label', 'Copy this change');
    more.dataset.titleTip = 'Copy this change';
    more.innerHTML = '<i class="ph ph-dots-three"></i>';
    more.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const items = [
        { icon: 'ph-git-diff', label: 'Copy change as diff', run: () => { copyText(envelope(chg, i, total)); return 'Copied'; } },
        ...(chg.new ? [{ icon: 'ph-copy', label: 'Copy new text', run: () => { copyText(chg.new); return 'Copied'; } }] : []),
      ];
      if (!window.rowMenu && window.gh) await window.gh.load('kits/row-menu.js').catch(() => {});
      const r = more.getBoundingClientRect();
      if (window.rowMenu) window.rowMenu.open({ x: Math.max(8, r.right - 220), y: r.bottom + 4, items });
      else copyText(envelope(chg, i, total));
    });
    box.append(more);

    // A NOTE AND ACTIONS, SHOWN WITH THE SELECTION. Dictate's change cards
    // (kits/md-surface.js) show their actions only on the card the reader has
    // selected, as a pill on its bottom edge, and keep the card's note one tap
    // away; a read-only container had neither, so a host could explain a change
    // only with a line that stood under every block at once. Both appear when
    // the container is selected, and on hover where there is a pointer, so a
    // document with twenty changes reads as twenty paragraphs until one is
    // picked. `group/chg` scopes the hover to this container.
    const said = noteFor ? noteFor(chg, i) : null;
    const acts = actionsFor ? (actionsFor(chg, i) || []) : [];
    const signed = signFor ? signFor(chg, i) : null;
    let note = null, bar = null, sign = null;
    if (said || acts.length || signed) box.classList.add('group/chg');
    if (said) {
      note = el('div', 'md-diff-note hidden group-hover/chg:block mt-1.5 mb-0.5 text-[13px] leading-snug opacity-75');
      if (typeof said === 'string') note.textContent = said; else note.append(said);
      box.append(note);
    }
    if (acts.length) {
      // The pill straddles the bottom edge: `!pb-4` keeps it off the note's
      // last line (the `!` outranks the `py-1` the layout sets), and `mb-4`
      // off the text of whatever follows the container.
      // Centred alone; beside a signature it sits left, so the two never
      // meet on a phone.
      box.classList.add('mb-4', '!pb-4');
      bar = el('div', 'md-diff-actions absolute ' + (signed ? 'left-3' : 'left-1/2 -translate-x-1/2')
                     + ' -bottom-[13px] z-10 flex items-center '
                     + 'gap-0.5 rounded-full border border-base-300 bg-base-100 px-0.5 py-0.5 text-[12px] leading-none '
                     + 'select-none shadow-sm transition-opacity invisible opacity-0 '
                     + 'group-hover/chg:visible group-hover/chg:opacity-100');
      for (const a of acts) {
        const b = el('button', 'cursor-pointer rounded-full px-2 py-1 hover:bg-base-200', a.icon ? '' : a.label);
        if (a.icon) { b.setAttribute('aria-label', a.label); b.append(el('i', 'ph ' + a.icon)); }
        if (a.title) b.dataset.titleTip = a.title;
        b.addEventListener('click', (ev) => { ev.stopPropagation(); a.run && a.run(chg, i, b); });
        bar.append(b);
      }
      box.append(bar);
    }
    // A SIGNATURE: who or what produced the change, in the same pill shape at
    // the right-hand corner. The host draws its content and owns its taps.
    if (signed) {
      box.classList.add('mb-4', '!pb-4');
      sign = el('div', 'md-diff-sign absolute right-3 -bottom-[13px] z-10 flex items-center rounded-full border '
                      + 'border-base-300 bg-base-100 text-[12px] leading-none select-none shadow-sm transition-opacity '
                      + 'invisible opacity-0 group-hover/chg:visible group-hover/chg:opacity-100');
      sign.append(signed);
      box.append(sign);
    }

    // The reading on screen is FILLED, in its own hue, not merely less
    // transparent. A stop that differs from its neighbours only by opacity
    // reads as slightly clearer text rather than as a selection, and a stop
    // filled grey says which one is lit without saying what it is.
    const paint = (a) => {
      tabs.forEach((b, n) => {
        b.classList.toggle(b.dataset.on, n === a);
        b.classList.toggle('font-medium', n === a);
        b.classList.toggle('opacity-100', n === a);
        b.classList.toggle('opacity-55', n !== a);
      });
      // The pill's own edge follows the reading too, so the group reads as
      // belonging to a block showing `old` rather than as chrome parked on it.
      stops.style.borderColor = `color-mix(in oklab,var(${HUE[modes[a]] || HUE.inline}) 40%,transparent)`;
      tint(modes[a]);
    };

    // Only a reader's move counts as choosing this block. The initial
    // `go(start)` scrolls the track, and the deck reports that as a slide
    // change like any other, so without a guard every container announces
    // itself on mount and the strip opens saying the reader is somewhere they
    // have not been.
    //
    // The guard is the GESTURE, not a timer. A timer was tried first and is a
    // guess at how long a smooth scroll takes: 400ms held on the demo page and
    // not in the app, where a heavier layout stretched the same scroll past it
    // and the card opened on change 2 of 3. A pointer on the track cannot
    // arrive early.
    let live = false;
    const mine = () => live && box.dispatchEvent(
      new CustomEvent('md-diff:here', { bubbles: true, detail: { at: i } }));
    // AND IT OPENS WHAT A HOST OFFERS FOR THE CHANGE (`opts.menu`, a function of
    // the entry and its index returning rowMenu items), since the number is the
    // change's own handle: a reject belongs to the change, not to the document.
    idx.onclick = (ev) => {
      live = true; mine();
      const items = menuFor ? menuFor(chg, i) : null;
      if (items && items.length && window.rowMenu) {
        ev.stopPropagation();
        const r = idx.getBoundingClientRect();
        window.rowMenu.open({ x: r.left, y: r.bottom + 4, items });
      }
    };
    // TAPPING THE BLOCK CLAIMS IT. Selection used to need a stop, the badge or
    // a swipe, so a reader who tapped the text of a change to look at it was
    // told, by the strip and by the badge, that they were somewhere else.
    // Reading a block is the plainest way of saying which one you are on.
    box.addEventListener('pointerdown', () => { live = true; mine(); });
    // SELECTION IS YELLOW, and the badge is where it is loud. A highlighter is
    // what a reader already reads as "this is the one I am on", and yellow is
    // the one hue the version vocabulary does not use, so it cannot be misread
    // as a reading. It is warning rather than a fixed yellow because every
    // other colour here follows the theme and this should too.
    //
    // The badge carries it at nearly full strength while the block's own fill
    // stays at 4%. That division is the point: the fill would sit behind prose
    // that already carries coloured marks, and the badge sits on nothing.
    // An inline style rather than a class, because the pill already carries
    // `bg-base-100/90` and two background classes on one element are settled
    // by stylesheet order rather than by the order they are written in the
    // attribute. The first attempt added the fill as a class and it came out
    // pale, losing to the backdrop it was meant to cover.
    const SEL_FILL = 'color-mix(in oklab,var(--color-warning) 75%,transparent)';
    const select = (on) => {
      idx.classList.toggle('opacity-100', on);
      idx.classList.toggle('opacity-80', !on);
      idx.style.background = on ? SEL_FILL : '';
      idx.style.borderColor = on ? 'var(--color-warning)' : '';
      if (note) note.classList.toggle('!block', on);
      if (bar) { bar.classList.toggle('!visible', on); bar.classList.toggle('!opacity-100', on); }
      if (sign) { sign.classList.toggle('!visible', on); sign.classList.toggle('!opacity-100', on); }
    };
    select(false);

    let deck = null, ro = null;

    // ── SWIPE: three stops on one axis ────────────────────────────────────
    function swipe() {
      // slideScroll: false hands the vertical axis to the content, and takes
      // the slide's padding with it. Both matter here: the padding is what
      // would set a changed block in from the prose around it, and a scroller
      // inside the document is a second place to drag.
      deck = window.swipeDeck.core(modes.length, (n, slide) => {
        slide.append(VIEWS[modes[n]](chg));
      }, { slideScroll: false, innerClass: 'w-full', slideClass: '',
           // One stop per flick. Three readings on one axis puts the marked one
           // in the middle, which is where a reader is usually going, and
           // momentum carried straight past it to `new`. The property alone
           // never stopped that on iOS; the equal heights below are what did.
           // It stays because it costs nothing and it is correct where an
           // engine honours it.
           snapStop: true,
           behavior: quick() ? 'instant' : 'smooth' });
      host.append(deck.track);

      // ONE HEIGHT FOR ALL THREE READINGS, and it is the whole fix for the
      // gesture. The box used to follow the reading on screen: `fit(a)` from
      // inside the scroll handler, a fresh `scrollHeight` every animation
      // frame, and a 200ms height transition that therefore began at the
      // midpoint of every flick. On iOS that scroller then crossed the middle
      // stop and landed on the far side, or came to rest BETWEEN two stops,
      // which `scroll-snap-type: mandatory` is supposed to forbid.
      //
      // pages/probe-snap.html measured it by hand on the device, five tracks
      // differing in one thing each. Deferring the write until the scroll went
      // quiet did not fix it. Writing it once before the drag did not fix it.
      // Removing swipe-deck's overshoot guard did not fix it. Giving every
      // slide the same height fixed it, and was the only lane that snapped.
      // So a scroller here is sized once and never resized, and the guard is
      // gone from the kit.
      //
      // The cost is honest and small: a one-line `old` sits in a box built for
      // a three-line `inline`, so short readings carry whitespace below them.
      // That is the price of a gesture that lands where it is aimed, and the
      // readings of one paragraph are usually within a line or two of each
      // other anyway. `added` and `removed` have one reading, so they pay
      // nothing.
      //
      // Every slide is built up front rather than lazily. Three is not a
      // number worth deferring, and a max across slides the deck has not built
      // yet is a max over nothing. `keep` is 2, so nothing is pruned back out.
      for (let n = 0; n < modes.length; n++) deck.build(n);

      // The slide's own box is `h-full` under slideScroll:false, so measuring
      // it answers with the height already set. The content inside it is the
      // only box whose height is the content's.
      const fit = () => {
        let tall = 0;
        for (const sec of deck.track.children) {
          const inner = sec.firstElementChild;
          const content = inner && inner.firstElementChild;
          // The content can sit below its slide's top edge (a first block's
          // margin, measured 8px on a list), and `scrollHeight` does not count
          // that offset, so a box sized to it alone cut the reading's last
          // line by as much.
          if (content) tall = Math.max(tall, Math.ceil(content.getBoundingClientRect().top - sec.getBoundingClientRect().top) + content.scrollHeight);
        }
        // Guarded, because the ResizeObserver below fires on every reflow and
        // an unchanged write is still a write on a box the engine is watching.
        if (tall && host.style.height !== tall + 'px') host.style.height = tall + 'px';
      };
      deck.onSlide((a) => { paint(a); mine(); });
      deck.track.addEventListener('pointerdown', () => { live = true; });
      tabs.forEach((b, n) => { b.onclick = () => { live = true; deck.go(n); mine(); }; });

      // The first placement is INSTANT. It is not a move the reader made, so
      // there is nothing for an animation to follow, and a smooth scroll is a
      // request the engine may still be running when the next thing happens.
      // A track with no width yet (built hidden, or before it is attached)
      // cannot take the position at all; swipeDeck.core holds it and lands it
      // once the track is laid out. And the pill says what is on screen: if
      // the track has width and is somewhere other than `start`, the lit stop
      // follows the track rather than the intention.
      paint(start);
      requestAnimationFrame(() => {
        fit();
        if (start) deck.go(start, 'instant');
        if (deck.track.clientWidth && deck.active() !== start) paint(deck.active());
      });
      // Highlighting and web fonts arrive after the first measurement, and a
      // table that reflows changes it again, so the height follows the content
      // rather than being read once. This is the one write left after mount,
      // and it happens when content settles rather than when a finger moves.
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(() => fit());
        for (const sec of deck.track.children) {
          const content = sec.firstElementChild && sec.firstElementChild.firstElementChild;
          if (content) ro.observe(content);
        }
      }
    }

    // ── SIDE: both versions at once ───────────────────────────────────────
    // A reader who wants to compare rather than to read wants both halves in
    // view, and that is a property of the whole document rather than of one
    // block: nobody compares paragraph four side by side and paragraph nine by
    // swiping. So the layout is the document's and the stops stand down, which
    // is what keeps this from being a second control per change.
    //
    // Each column carries the version tint the swipe layout puts on the block,
    // so red and green mean the same thing in both layouts.
    function side() {
      // TWO COLUMNS AT EVERY WIDTH. Stacking them on a phone made `side`
      // old-above-new, which is what swiping to `old` and back already gives,
      // so the layout stopped meaning anything at the width it is most often
      // read at. Narrow columns are the cost of comparing on a phone, and the
      // reader who does not want to pay it has `swipe`.
      //
      // THE COLUMNS ARE THE CONTAINER. In `swipe` the block carries the
      // outline and the reading sits inside it; here the two columns carry
      // their own, and a third outline around them would be a box inside a box
      // spending width on nothing. So `build` strips the block's own edge and
      // padding for this layout and the columns take the full measure.
      //
      // AND EACH COLUMN IS MARKED, which is the difference between a
      // comparison and two paragraphs side by side: what left is struck on the
      // left, what arrived is highlighted on the right, in the colours the
      // inline reading already uses.
      const grid = el('div', 'w-full grid gap-1.5 grid-cols-[minmax(0,1fr)_minmax(0,1fr)]');
      const cols = chg.kind === 'added' ? [['new', chg.new]]
                 : chg.kind === 'removed' ? [['old', chg.old]]
                 : [['old', chg.old], ['new', chg.new]];
      const pair = cols.length === 2 ? runs(textOf(chg.old, isFront(chg, 'old')), textOf(chg.new, isFront(chg, 'new'))) : null;
      for (const [which, md] of cols) {
        const col = el('div', 'min-w-0 rounded-[3px] px-1.5 py-1 ring-1 '
                            + (which === 'old' ? RING.old : RING.new));
        const body = renderMd(md, { contain: false, size: chg.size, front: isFront(chg, which) });
        // Marked before contain(), for the reason the inline view is: the
        // language label contain() inserts is text the walker would count.
        if (pair) { try { mark(body, pair, which); } catch { /* unmarked still reads */ } }
        if (window.mdDoc && window.mdDoc.contain) window.mdDoc.contain(body, { wrap: true });
        dress(body, which);
        // Right-aligned, because the index badge floats at the block's top
        // LEFT and a left-aligned label on the first column sits underneath it.
        col.append(el('div', 'text-[10px] leading-none opacity-40 pb-1 text-right', which), body);
        grid.append(col);
      }
      host.style.height = '';
      host.append(grid);
    }

    function build(layout) {
      if (ro) { ro.disconnect(); ro = null; }
      deck = null;
      host.textContent = '';
      const paired = layout === 'side';
      stops.classList.toggle('hidden', paired || added);
      // In `side` the columns are the container: the block gives up its own
      // edge and padding so the pair takes the full width, rather than sitting
      // in a box inside a box.
      box.classList.remove(...RINGS);
      box.classList.toggle('ring-1', !paired);
      box.classList.toggle('px-2', !paired);
      box.classList.toggle('py-1', !paired);
      box.classList.toggle('!pt-3', !paired && front);
      if (paired) side();
      else swipe();
    }

    // No initial build: render() calls setLayout once for the whole document,
    // which is the one place the layout is decided.
    return {
      el: box, build, select,
      // One stop along, for the arrow keys. Clamped rather than wrapped: a
      // reader holding a key down should stop at `new` rather than cycling
      // back to `old` and looking like it lost its place.
      step: (d) => {
        if (!deck) return;
        live = true;
        deck.go(Math.max(0, Math.min(modes.length - 1, deck.active() + d)));
        mine();
      },
      get stops() { return modes.length; },
    };
  }


  async function render(host, oldMd, newMd, opts = {}) {
    if (!window.Diff) await needDiff();
    const load = (n) => (window.gh ? window.gh.load(n).catch(() => {}) : Promise.resolve());
    if (!window.GuideRender) await load('kits/guide-render.js');
    if (!window.swipeDeck) await load('kits/swipe-deck.js');
    if (!window.mdDoc) await load('kits/md-doc.js');
    if (window.GuideRender && window.GuideRender.needMarked) await window.GuideRender.needMarked();

    bodySize = opts.size || null;
    menuFor = typeof opts.menu === 'function' ? opts.menu : null;
    noteFor = typeof opts.note === 'function' ? opts.note : null;
    actionsFor = typeof opts.actions === 'function' ? opts.actions : null;
    signFor = typeof opts.sign === 'function' ? opts.sign : null;
    headsFor = window.mdDoc && window.mdDoc.split && !opts.rows
      ? { new: window.mdDoc.split(String(newMd || '')), old: window.mdDoc.split(String(oldMd || '')), addr: opts.addr || {} }
      : null;
    // `group` draws each group (groups(), above) as one container rather than
    // each changed block: a new section is one change, not one per paragraph.
    const split = opts.rows ? { rows: true } : {};
    const seq = opts.group ? groups(oldMd, newMd, split).map((s) => (Array.isArray(s) ? merged(s) : s)) : align(oldMd, newMd, split);
    const changed = seq.filter((s) => s.kind !== 'same');
    docFor = { old: String(oldMd || ''), new: String(newMd || ''), addr: opts.addr || {} };
    // Where each change sits when one side is empty: the end of the block
    // before it in each text, which is the line a hunk header names.
    { let o = 0, w = 0;
      for (const s of seq) {
        if (s.kind !== 'same') s.at = { old: o, new: w };
        o = s.oldRange ? s.oldRange.end : o; w = s.newRange ? s.newRange.end : w;
      } }
    host.textContent = '';
    // gap-2 is .5rem, which is exactly the margin guide-body puts between two
    // paragraphs. Each block renders as its own guide-body, and that rule zeroes
    // the first and last child's margins, so the gap here is the ONLY thing
    // setting the document's rhythm. Anything larger and the changes read as
    // cards with air around them rather than as paragraphs.
    // `md-diff-doc` is the one stable name on the rendered document, and it is
    // there so chrome OUTSIDE this kit can find the document it belongs to.
    // The handle's `next`/`prev` only reach a host holding the handle, and a
    // page that draws its jump button in a deck header two components away
    // does not: pages/approve.html renders the comparison inside a
    // file-review card inside a deck slide. A class plus an event is the
    // shortest path that does not thread a handle through both.
    // `px-1` IS THE ROOM THE CONTAINERS BLEED INTO. A changed block carries
    // `-mx-2 px-2`, which puts its tinted edge OUTSIDE the text so the block is
    // delineated without being indented. With a host at zero that edge lands
    // exactly on whatever bounds the document, so on a phone the coloured ring
    // ran off both sides of the screen and a reader could not see the box they
    // were swiping. Four pixels is the whole fix: the ring sits 4px inside the
    // host and the text is unmoved, since 4 of padding less 8 of bleed plus 8
    // of the block's own padding puts a changed line exactly where an
    // unchanged one already sits.
    //
    // The kit reserves it rather than each consumer, because the bleed is the
    // kit's decision. pages/approve.html and kits/file-deck.js both mount this
    // and would otherwise each have to know the number.
    host.classList.add('md-diff-doc', 'grid', 'grid-cols-[minmax(0,1fr)]', 'gap-2', 'px-1');

    // ── The controls, as ONE element the host may place ───────────────────
    //
    // A position and a layout toggle, and nothing else. They used to sit in a
    // sticky strip of the kit's own with a pair of jump arrows beside them,
    // which put two jump mechanisms on a page whose header already had one,
    // and put the layout toggle somewhere that scrolled away. `next` and
    // `prev` stay on the returned handle, so a host that wants a jump button
    // wires its own.
    //
    // Handing the host an element rather than drawing chrome it cannot move is
    // the same arrangement alpineComponents/file-review.js makes with its
    // `viewModes`: the controls exist in one place and are placed in another,
    // rather than being built twice and drifting.
    const controls = el('div', 'flex items-center gap-2 text-[11px] leading-none select-none');
    // The readout is what a host WITHOUT its own chrome needs, and a duplicate
    // for a host that draws the position itself. `readout: false` drops it and
    // `onMove` feeds whatever the host draws instead.
    // IT NEVER CHANGES WIDTH, because it sits in a floating pill and the pill
    // is anchored on its right edge: anything that resizes the readout slides
    // the whole control under the reader's thumb. Measured 2026-09-18 at 1200:
    // 191px saying "10 changes", 162 at "1 / 10", 168 at "10 / 10", so it
    // shifted twice, once on the first tap and again crossing into two digits.
    //
    // One shape for both states is what fixes the first shift: `– / 10` before
    // a change is claimed says the same thing "10 changes" said, in the form it
    // will take once the reader moves. `tabular-nums` and a `ch` floor fix the
    // second, since with equal-width digits the widest string this document can
    // show is exactly twice its digit count plus ' / '.
    const where = el('span', 'opacity-40 tabular-nums text-right shrink-0');
    // THE LAYOUT IS THE DOCUMENT'S, not each change's. Comparing and reading
    // are two ways of going through a document, and a reader doing one is
    // doing it to all of it: nobody compares paragraph four in two columns and
    // paragraph nine by swiping. One toggle, and every change follows it,
    // which is what keeps a second control off every block.
    const lay = el('div', 'flex items-center gap-0.5 rounded-full border border-base-300 '
                        + 'px-0.5 py-0.5');
    const layBtns = ['swipe', 'side'].map((k) => {
      const b = el('button', 'cursor-pointer rounded-full px-1.5 py-0.5 transition-colors', k);
      b.dataset.layout = k;
      lay.append(b);
      return b;
    });
    // THE STEP BELONGS WITH THE COUNT. It sat in pages/approve.html's deck
    // header, which is where a reader looks for controls about the FILE: its
    // github links, which reading to show. Stepping change to change is about
    // the COMPARISON, which is what this strip is, and the readout beside it
    // already says which change of how many. Putting them together also gave
    // the header back its title, which at 390px had been squeezed to 38px by
    // ten buttons.
    //
    // It wraps where a container's three stops clamp, since this is the walk
    // through the whole set and the tenth of ten should return to the first.
    const step = el('button', 'btn btn-ghost btn-xs btn-circle shrink-0 -ml-1');
    step.innerHTML = '<i class="ph ph-arrow-down text-sm"></i>';
    step.dataset.titleTip = 'Next change';
    step.setAttribute('aria-label', 'Next change');
    step.addEventListener('click', () => goto(ci + 1));
    if (changed.length) controls.append(step);
    if (changed.length) where.style.minWidth = (String(changed.length).length * 2 + 3) + 'ch';
    if (opts.readout !== false) controls.append(where);
    // SHOW ME ALL OF THEM. The document reads as prose by design: an unchanged
    // paragraph is plain and a changed one carries a thin ring, which is right
    // for reading and wrong for the first ten seconds, when the question is
    // where the changes ARE. This lifts every block to the wash the claimed one
    // wears, so the shape of the change is visible at a glance, and drops it
    // again. A toggle rather than a mode: it is a way of looking, not a state
    // the document is in.
    //
    // THE SAME WASH THE CLAIM WEARS, not a fainter one. Half strength was the
    // first try and it was barely there: the point is to answer "where are the
    // changes" across a screen, and a tint you have to look for does not. The
    // claim stays legible because the wash was never its loudest channel: the
    // numbered badge is nearly solid yellow while the wash sits at 8%, so with
    // every block lit the badge is still the only one of them that is.
    let lit = false;
    const spot = el('button', 'btn btn-ghost btn-xs btn-circle shrink-0');
    spot.innerHTML = '<i class="ph ph-highlighter text-sm"></i>';
    spot.dataset.titleTip = 'Highlight every change';
    spot.setAttribute('aria-label', 'Highlight every change');
    spot.setAttribute('aria-pressed', 'false');
    const relight = () => {
      for (const b of boxes) b.el.classList.toggle(SEL, lit || boxes.indexOf(b) === ci);
      spot.classList.toggle('btn-active', lit);
      spot.setAttribute('aria-pressed', String(lit));
    };
    spot.addEventListener('click', () => { lit = !lit; relight(); });
    if (changed.length) controls.append(spot);
    controls.append(lay);

    // Where the reader is, for a host drawing its own. Called on every change
    // of selection and once at mount, so a host has a value to render before
    // anything has been tapped.
    const movers = [];
    const onMove = (cb) => { movers.push(cb); cb(position()); return () => {}; };

    // Where they go. `opts.controls` is a host saying "I have a header, put
    // them in it"; without one the kit keeps its own sticky strip, which is
    // what a host with no chrome of its own (the review card) needs.
    //
    // `--md-diff-top` is the strip's one host contract: how far down the
    // host's top is. A page with a sticky header would otherwise have the
    // strip slide underneath it and disappear.
    if (changed.length && opts.controls) {
      opts.controls.append(controls);
    } else if (changed.length && opts.strip !== false) {
      // IT FLOATS, rather than taking a row across the top. A full-width bar
      // was right when this kit drew the only chrome a card had; it is wrong
      // beside a deck header that already carries the file's controls, where
      // it reads as a second header and pushes the document down by its own
      // height. Reported 2026-09-18.
      //
      // `sticky` and not `absolute`, because the reader wants the layout
      // toggle wherever they have scrolled to, and a `-mb-` equal to its own
      // height takes back the grid row it would otherwise occupy, so the
      // document begins where it would have begun with no strip at all. The
      // backdrop is what keeps the line behind it readable, since the prose
      // now runs underneath.
      //
      // `--md-diff-top` is the strip's one host contract: how far down the
      // host's top is. A page with a sticky header would otherwise have the
      // strip slide underneath it and disappear.
      const strip = el('div', 'md-diff-nav sticky z-20 -mb-7 ml-auto w-fit flex items-center gap-2 '
                            + 'rounded-full border border-base-300 bg-base-100/90 '
                            + 'px-2 py-1 shadow-sm backdrop-blur');
      strip.style.top = 'var(--md-diff-top, 0.25rem)';
      strip.append(controls);
      host.append(strip);
    }

    const boxes = [];
    // A run of frontmatter entries, unchanged blocks and containers alike,
    // shares one band (FRONT_BAND), whose corners round at its two ends.
    let band = null;
    const put = (node, front) => {
      if (!front) { band = null; host.append(node); return; }
      if (!band) { band = el('div', FRONT_BAND); band.dataset.mdFrontBand = ''; host.append(band); }
      band.append(node);
    };
    for (const s of seq) {
      if (s.kind === 'same') { put(renderMd(s.new, { front: isFront(s, 'new') }), isFront(s, 'new')); continue; }
      const c = container(s, boxes.length, changed.length);
      boxes.push(c);
      put(c.el, frontDrawn(s));
    }

    let layout = opts.layout === 'side' ? 'side' : 'swipe';
    const setLayout = (k) => {
      layout = k;
      layBtns.forEach((b) => {
        const on = b.dataset.layout === k;
        b.classList.toggle('bg-base-300', on);
        b.classList.toggle('font-medium', on);
        b.classList.toggle('opacity-100', on);
        b.classList.toggle('opacity-45', !on);
      });
      boxes.forEach((b) => b.build(k));
    };
    layBtns.forEach((b) => { b.onclick = () => setLayout(b.dataset.layout); });

    // `at` is -1 before the reader has claimed anything, which is a different
    // state from being on the first change and a host's badge should be able
    // to tell them apart.
    function position() { return { at: ci, count: changed.length }; }

    // ONE SELECTION, THREE WAYS IN. A container says `md-diff:here` when the
    // reader taps a stop or swipes it; the arrows set the same thing. So the
    // strip always names the block the reader is working in, whether they got
    // there by scrolling and swiping or by tapping an arrow.
    //
    // Selection is the BACKGROUND, because the outline now carries the version.
    // The two facts need two channels: a reader working in a block still has
    // to be able to see which version that block is showing, so selection
    // cannot take the edge the version is using.
    //
    // The same yellow as the badge, so selection is one colour rather than a
    // yellow badge on a blue block. A color-mix rather than `bg-warning/4`,
    // for two reasons: daisyUI ships its opacity ramp in tens, so 4 would be
    // composed by Tailwind and is dead on any page that has not registered
    // the theme names as colours (python/dead-opacity.py), and a kit has no
    // say in which pages load it. The arbitrary value resolves everywhere.
    const SEL = 'bg-[color-mix(in_oklab,var(--color-warning)_8%,transparent)]';
    let ci = -1;
    const mark = () => {
      boxes.forEach((b, n) => {
        b.el.classList.toggle(SEL, lit || n === ci);
        // The same fact as an attribute, because the wash and the yellow badge
        // are the only OTHER places it is said and both are paint. A host
        // styling the current block, and a check asserting which one it is,
        // would otherwise be matching on a color-mix class string.
        b.el.toggleAttribute('data-md-diff-here', n === ci);
        b.select(n === ci);
      });
      where.textContent = !changed.length ? 'no changes'
        : `${ci < 0 ? '–' : ci + 1} / ${changed.length}`;
      for (const cb of movers) { try { cb(position()); } catch { /* a host's own */ } }
    };
    host.addEventListener('md-diff:here', (e) => {
      const at = e.detail && e.detail.at;
      if (typeof at === 'number' && at !== ci) { ci = at; mark(); }
    });
    const goto = (i) => {
      if (!boxes.length) return;
      ci = (i + boxes.length) % boxes.length;
      mark();
      boxes[ci].el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    // THE SAME JUMP, FOR CHROME THAT CANNOT HOLD THE HANDLE. `next` and `prev`
    // are for a host that called render() and kept what it returned. A page
    // whose jump button lives in a deck header, with a component boundary in
    // between, has the element and not the handle, so it dispatches here:
    //
    //     doc.dispatchEvent(new CustomEvent('md-diff:jump', { detail: { d: 1 } }))
    //
    // Wrapping rather than clamping, because this is the jump the reader uses
    // to walk the whole set and the tenth of ten should return to the first
    // rather than stop dead. That is the opposite of a container's stops,
    // which clamp; the two are different journeys.
    host.addEventListener('md-diff:jump', (e) => {
      const d = (e.detail && e.detail.d) || 1;
      goto(ci + (d < 0 ? -1 : 1));
    });
    // CLICKING AWAY IS LETTING GO. Selection is a reader's claim on one block;
    // a claim nothing can release accumulates, and the strip keeps naming a
    // block the reader left some paragraphs ago. Listening on the document is
    // the only way to hear a tap that lands on nothing, and the listener
    // removes itself once the host is off the page, since a kit that renders
    // into a component has no teardown hook to hang it on.
    const away = (e) => {
      if (!host.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
      if (ci < 0) return;
      // INSIDE THE DOCUMENT, OUTSIDE A CHANGE. Scoping it to `host` is what
      // makes the rule safe to state: anything the host draws around the
      // document is its own business, including the jump button it wires to
      // `next`.
      //
      // Clearing on any tap anywhere was the first version and it broke the
      // jump outright. The tap's pointerdown cleared the selection, and the
      // click that followed it computed `next` from nothing, so every press of
      // the arrow went to change 1 and the second press appeared to do
      // nothing at all.
      //
      // It survived its own test because that test called `element.click()`,
      // which dispatches a click and no pointer events, so it never met the
      // listener it was meant to exercise. A probe driving this has to tap
      // the way a reader does (`page.click`), not the way a script finds
      // convenient.
      if (!host.contains(e.target)) return;
      if (e.target.closest('.md-diff-change') || controls.contains(e.target)) return;
      ci = -1;
      mark();
    };
    document.addEventListener('pointerdown', away, true);

    // THE ARROW KEYS, DELIBERATELY. They already appeared to work, and only by
    // accident: with focus inside a snap track, the browser's own horizontal
    // scroll nudges it and `snap-mandatory` settles on the next slide. That is
    // a whole reading changed by a side effect of where focus happens to be,
    // it moves by a scroll increment rather than by a stop, and it stops
    // working the moment focus leaves.
    //
    // Keyed to the CLAIM instead, which is the thing the reader can see: the
    // yellow badge says which block the keys will move. Left and right walk
    // that block's stops.
    //
    // ON SCREEN IS THE GATE FOR UP AND DOWN, not the claim. The claim was the
    // gate for both until 2026-09-18, and it meant a reader who had clicked the
    // document and pressed Down got a scroll: the keys only started working
    // once they had tapped a block, which is the move the keys were supposed to
    // save them. Down with nothing claimed now lands on the first change.
    //
    // A deck mounts three of these at once, so "is this the one" has to be
    // answered by geometry rather than by the claim: every slide is in the tree
    // and laid out, and only the active one overlaps the viewport.
    const onScreen = () => {
      const r = host.getBoundingClientRect();
      return r.width > 0 && r.left < window.innerWidth && r.right > 0;
    };
    // IN THE CAPTURE PHASE, and it stops what it handles. kits/swipe-deck.js
    // binds Left and Right on `window` to step the DECK, and both listeners
    // hear the same event: `preventDefault` does not stop a sibling listener,
    // and the deck's was registered first (it opened before this document
    // rendered), so it ran first and swiped the whole deck out from under a
    // reader who was walking one block's readings. Capture runs before any
    // bubble listener whatever the registration order, so this one decides.
    const keys = (e) => {
      if (!host.isConnected) { document.removeEventListener('keydown', keys, true); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Not while someone is typing, which includes a field a host put on the
      // page around this document.
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
      // UP AND DOWN WALK THE CHANGES, left and right walk one change's stops.
      // That is the same split the screen has: the readings of a block sit on
      // the horizontal axis and the blocks sit on the vertical one, so the keys
      // read as the directions they move in rather than as a mapping to learn.
      const v = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (v) {
        if (!changed.length || !onScreen()) return;
        e.preventDefault();
        e.stopPropagation();
        // From nothing, Down opens on the first change and Up on the last,
        // which is what each key means before there is a position to move from.
        goto(ci < 0 ? (v > 0 ? 0 : changed.length - 1) : ci + v);
        return;
      }
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      // Left and right stay keyed to the claim, because with none there is no
      // block whose readings they would walk, and the deck's own use of them is
      // then the right one.
      if (!d || ci < 0 || !onScreen()) return;
      e.preventDefault();
      e.stopPropagation();
      boxes[ci].step(d);
    };
    document.addEventListener('keydown', keys, true);

    setLayout(layout);
    mark();

    return { count: changed.length, goto, next: () => goto(ci + 1), prev: () => goto(ci - 1),
             controls, onMove, get position() { return position(); },
             setLayout, get layout() { return layout; } };
  }

  // ONE CHANGE'S INLINE READING, on its own: the new text rendered, the words
  // that left struck in red and the words that arrived tinted green, as a
  // container's `both` stop draws them. For a host listing changes without a
  // document around them (the app's Waiting view), so a reader sees what each
  // one does before opening anything. Loads what render() loads.
  async function inline(oldMd, newMd, o = {}) {
    if (!window.Diff) await needDiff();
    const load = (n) => (window.gh ? window.gh.load(n).catch(() => {}) : Promise.resolve());
    if (!window.GuideRender) await load('kits/guide-render.js');
    if (!window.mdDoc) await load('kits/md-doc.js');
    if (window.GuideRender && window.GuideRender.needMarked) await window.GuideRender.needMarked();
    const before = bodySize, heads = headsFor, doc = docFor;
    docFor = null;
    bodySize = o.size || null;
    // No document here, so no section to copy: a heading keeps only its tag.
    headsFor = null;
    try { return inlineView({ old: String(oldMd || ''), new: String(newMd || '') }); }
    finally { bodySize = before; headsFor = heads; docFor = doc; }
  }

  // ONE CHANGE AS ITS OWN CONTAINER, outside any document: the old, inline
  // and new stops and the swipe between them, with nothing installed on the
  // page. render() takes the arrow keys and the outside tap for a whole
  // document under review; a host that opens a single block in place of a
  // paragraph (kits/md-variants.js, a variant opened from its margin mark)
  // must leave the page's keys alone. The returned element is the
  // `.md-diff-change` section, built in the swipe layout, its index pill
  // hidden for the host to name it.
  async function one(oldMd, newMd, o = {}) {
    if (!window.Diff) await needDiff();
    const load = (n) => (window.gh ? window.gh.load(n).catch(() => {}) : Promise.resolve());
    if (!window.GuideRender) await load('kits/guide-render.js');
    if (!window.swipeDeck) await load('kits/swipe-deck.js');
    if (!window.mdDoc) await load('kits/md-doc.js');
    if (window.GuideRender && window.GuideRender.needMarked) await window.GuideRender.needMarked();
    const held = [menuFor, noteFor, actionsFor, signFor, docFor];
    docFor = null;
    // A lone change has no document to copy a section from, and its slides
    // render later, so a stale document's sections would copy the wrong text.
    // Losing the copy button is the safe failure.
    headsFor = null;
    menuFor = noteFor = actionsFor = signFor = null;
    try {
      const c = container({ kind: 'changed', old: String(oldMd || ''), new: String(newMd || ''),
                            size: o.size || null }, 0, 1);
      c.build('swipe');
      c.el.querySelector('.md-diff-idx')?.classList.add('hidden');
      // The container's handle rides on its element (`__mdDiff`), so a host
      // can step or settle the readings without reading the track itself.
      c.el.__mdDiff = c;
      return c.el;
    } finally { [menuFor, noteFor, actionsFor, signFor, docFor] = held; }
  }

  // ── The redline: the whole document, its changes marked in place ─────────
  //
  // A redline is a document shown with its changes marked in it. This one is
  // the new text in the host's own typography: words that left are struck,
  // words that arrived are tinted, and a bar in the margin stands beside each
  // block that changed. The viewer's Changes mode draws it.
  //
  //   mdDiff.redline(host, old, new, opts)
  //       -> { count, counts: { changed, added, removed }, marks, at, set, goto, next, prev }
  //     opts.html(md)   one block's HTML, already sanitized, in the host's own
  //                     rendering. Default: kits/guide-render.js's.
  //     opts.rewrite    the share of a block's text that may change before the
  //                     block is drawn as two (default 0.6)
  //
  // `host` keeps its own classes, and an unchanged block's elements are its
  // direct children, as when the document is rendered whole. Four rules:
  //
  //   1. A block changed past `rewrite` is drawn as the old block and then
  //      the new one. Word marks over such a block alternate struck and
  //      tinted runs for its whole length.
  //   2. In a stretch of added and removed blocks the removals come first,
  //      as a diff hunk orders them.
  //   3. A list is one block (`lists`, in blocks()) and is marked item by
  //      item; a table is marked row by row.
  //   4. A stretch of blocks all added, or all removed, is one change, and so
  //      are consecutive list items of one kind.
  //
  // What a change looks like:
  //
  //   edited   word marks, and a 6px bar on the host's left edge
  //   added    a band across the host: a light wash, a line above and below,
  //            and the bar as its left edge
  //   removed  the same band in red, its text struck at its own colour
  //
  // At rest a bar and a band's lines are at half strength and a wash is 4%.
  // For the current change the lines are at full strength, the wash is 10%,
  // and the left line is mixed 15% toward the text colour: darker on a light
  // theme, lighter on a dark one. Bars and bands reach the host's edges
  // across its side padding (10px or more). They are `::after` boxes, which
  // leaves an element's first and last child as the host's stylesheet
  // expects them.
  const REWRITE = 0.6;
  const RL_EDGE = 14;        // the reach to the host's edge until its padding is read
  const RL_HUE = { changed: 'warning', added: 'success', removed: 'error' };
  const rlMix = (hue, share) => `color-mix(in_oklab,var(--color-${hue})_${share},transparent)`;
  const rlDeep = (hue) => `color-mix(in_oklab,var(--color-${hue})_85%,var(--color-base-content))`;
  const RL_BOX = ['relative', 'after:pointer-events-none', 'after:absolute', "after:content-['']", 'after:left-[var(--rl-l)]'];
  const RL_SHAPE = {
    bar: [...RL_BOX, 'after:top-0.5', 'after:bottom-0.5', 'after:w-[6px]', 'after:rounded-r-[2px]'],
    band: [...RL_BOX, 'isolate', 'after:-z-10', 'after:top-0', 'after:bottom-[var(--rl-b,0px)]', 'after:right-[var(--rl-r)]',
           'after:border-y', 'after:border-l-[6px]'],
  };
  const RL_REST = { bar: (h) => [`after:bg-[${rlMix(h, '50%')}]`], band: (h) => [`after:border-[color:${rlMix(h, '50%')}]`] };
  // --rl-wash is inherited, so a current table's washed rows take it too.
  const RL_FULL = '[--rl-wash:10%]';
  const RL_HERE = {
    bar: (h) => [`after:bg-[${rlDeep(h)}]`, RL_FULL],
    band: (h) => [`after:border-[color:var(--color-${h})]`, `after:border-l-[color:${rlDeep(h)}]`, RL_FULL],
  };
  const RL_WASH = (h) => `bg-[${rlMix(h, 'var(--rl-wash,4%)')}]`;
  // A band around blocks: room inside its lines, and a margin of its own in
  // place of the first and last block's.
  const RL_BLOCK = ['my-4', 'py-2', '[&>:first-child]:mt-0!', '[&>:last-child]:mb-0!'];
  const RL_GONE = ['line-through', `decoration-[${rlMix('error', '70%')}]`];
  const flatText = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  // Removals first, within each stretch of entries `loose` accepts. In place.
  const removalsFirst = (list, loose) => {
    for (let a = 0; a < list.length;) {
      let b = a;
      while (b < list.length && loose(list[b])) b++;
      if (b === a) { a++; continue; }
      const part = list.slice(a, b);
      list.splice(a, b - a, ...part.filter((d) => d.kind === 'removed'), ...part.filter((d) => d.kind !== 'removed'));
      a = b;
    }
  };
  // The share of two texts' characters that a run list calls changed.
  const changedShare = (rs, a, b) => {
    let n = 0;
    for (const r of rs) if (r.type === 'change') n += (r.o || '').length + (r.n || '').length;
    return a.length + b.length ? n / (a.length + b.length) : 0;
  };

  async function redline(host, oldMd, newMd, opts = {}) {
    if (!window.Diff) await needDiff();
    let html = typeof opts.html === 'function' ? opts.html : null;
    if (!html) {
      const load = (n) => (window.gh ? window.gh.load(n).catch(() => {}) : Promise.resolve());
      if (!window.GuideRender) await load('kits/guide-render.js');
      if (window.GuideRender && window.GuideRender.needMarked) await window.GuideRender.needMarked();
      html = (md) => window.GuideRender.render(md, {}).html;
    }
    const doc = host.ownerDocument || document;
    const view = doc.defaultView || window;
    // Each block is rendered alone, with its document's link definitions
    // after it: `[text][ref]` reads its address from a `[ref]: url` line that
    // may sit in another block. A definition renders as nothing.
    const defs = (whole) => {
      const d = String(whole || '').match(/^ {0,3}\[[^\]\n]+\]:[ \t]*\S.*$/gm) || [];
      return d.length ? '\n\n' + d.join('\n') + '\n' : '';
    };
    const tail = { old: defs(oldMd), new: defs(newMd) };
    const parse = (md, side = 'new') => {
      const d = doc.createElement('div');
      d.innerHTML = html(String(md || '') + tail[side]);
      return d;
    };
    const limit = typeof opts.rewrite === 'number' ? opts.rewrite : REWRITE;

    // A list's items or a table's rows, when both sides are that one element.
    const unitsOf = (was, now) => {
      const a = was.children.length === 1 ? was.children[0] : null;
      const b = now.children.length === 1 ? now.children[0] : null;
      if (!a || !b || a.tagName !== b.tagName) return null;
      const items = (l) => [...l.children].filter((c) => c.tagName === 'LI');
      if (a.tagName === 'UL' || a.tagName === 'OL') return { list: b, olds: items(a), news: items(b) };
      if (a.tagName === 'TABLE') return { table: b, olds: [...a.querySelectorAll('tr')], news: [...b.querySelectorAll('tr')] };
      return null;
    };
    // Which old unit became which new one: align()'s two steps over elements,
    // equal text first and pairUp over what is left. `before` is the new unit
    // a removed one stands ahead of, null for the end.
    const pairUnits = (olds, news) => {
      const ot = olds.map((e) => flatText(e.textContent)), nt = news.map((e) => flatText(e.textContent));
      const out = [];
      let i = 0, j = 0, pend = null;
      const flush = () => {
        if (!pend) return;
        const evs = pairUp(pend.o.map((x) => ot[x]), pend.n.map((x) => nt[x])).map((e) => (
          { kind: e.kind, o: e.oi != null ? olds[pend.o[e.oi]] : null, n: e.ni != null ? news[pend.n[e.ni]] : null }));
        removalsFirst(evs, (e) => e.kind !== 'changed');
        // A removed unit goes in ahead of the next unit the new text holds.
        evs.forEach((e, k) => {
          const next = evs.slice(k + 1).find((x) => x.n);
          e.before = next ? next.n : (news[j] || null);
        });
        out.push(...evs);
        pend = null;
      };
      for (const part of window.Diff.diffArrays(ot, nt)) {
        const len = part.count ?? part.value.length;
        if (part.added) { pend ||= { o: [], n: [] }; for (let k = 0; k < len; k++) pend.n.push(j++); }
        else if (part.removed) { pend ||= { o: [], n: [] }; for (let k = 0; k < len; k++) pend.o.push(i++); }
        else {
          flush();
          // The same words in other markup, such as a link re-aimed, is a
          // change to that unit with no word to mark.
          for (let k = 0; k < len; k++, i++, j++) {
            if (shape(olds[i]) !== shape(news[j])) out.push({ kind: 'changed', o: olds[i], n: news[j], before: null });
          }
        }
      }
      flush();
      return out;
    };
    // A unit's markup, less what a list gaining or losing blank lines between
    // its items changes in every one of them.
    const shape = (e) => flatText(e.innerHTML.replace(/<\/?p>/g, ''));

    // ── What to draw, in order ──────────────────────────────────────────────
    const plan = [];
    for (const s of align(String(oldMd || ''), String(newMd || ''), { lists: true })) {
      if (s.kind !== 'changed') { plan.push({ kind: s.kind, md: s.kind === 'removed' ? s.old : s.new }); continue; }
      const was = parse(s.old, 'old'), now = parse(s.new);
      const units = unitsOf(was, now);
      if (units) { plan.push({ kind: 'changed', box: now, units }); continue; }
      const rs = runs(was.textContent, now.textContent);
      if (changedShare(rs, was.textContent, now.textContent) > limit) plan.push({ kind: 'removed', box: was }, { kind: 'added', box: now });
      else plan.push({ kind: 'changed', box: now, runs: rs });
    }
    removalsFirst(plan, (d) => d.kind === 'added' || d.kind === 'removed');

    // ── Draw ────────────────────────────────────────────────────────────────
    host.textContent = '';
    host.classList.add('md-redline');
    const marks = [];
    const counts = { changed: 0, added: 0, removed: 0 };
    const struck = (el, kind) => { if (kind === 'removed') el.classList.add(...RL_GONE); };
    // One change: `shape` is 'bar' for an edit and 'band' for a stretch added
    // or removed.
    const flag = (el, kind, shape) => {
      const hue = RL_HUE[kind];
      el.dataset.mdRedline = kind;
      el.dataset.mdRedlineMark = shape;
      el.classList.add(...RL_SHAPE[shape], ...RL_REST[shape](hue));
      if (shape === 'band') el.classList.add(`after:${RL_WASH(hue)}`);
      // A block's box reaches the host's edges across the host's padding. A
      // list item's reach is measured (place, below).
      if (el.tagName !== 'LI') {
        el.style.setProperty('--rl-l', `calc(-1 * var(--md-redline-edge, ${RL_EDGE}px))`);
        el.style.setProperty('--rl-r', `calc(-1 * var(--md-redline-edge-r, ${RL_EDGE}px))`);
      }
      counts[kind]++;
      marks.push(el);
    };
    const lay = (el, rs) => { try { mark(el, rs); } catch { /* unmarked, it still reads as the new text */ } };
    // One changed unit of a list or a table, by the rules a block follows.
    const unit = (r, tell) => {
      if (r.kind === 'added') return tell(r.n, 'added');
      if (r.kind === 'removed') {
        const into = r.before ? r.before.parentNode : tell.end;
        into.insertBefore(r.o, r.before);
        return tell(r.o, 'removed');
      }
      const a = r.o.textContent, b = r.n.textContent, rs = runs(a, b);
      if (changedShare(rs, a, b) > limit) {
        r.n.parentNode.insertBefore(r.o, r.n);
        tell(r.o, 'removed');
        return tell(r.n, 'added');
      }
      lay(r.n, rs);
      tell(r.n, 'changed');
    };
    let band = null;          // the block collecting a stretch of one kind
    for (const d of plan) {
      const box = d.box || parse(d.md, d.kind === 'removed' ? 'old' : 'new');
      if (d.kind === 'same') { band = null; host.append(...box.childNodes); continue; }
      if (d.units && d.units.list) {
        band = null;
        const list = d.units.list;
        const tell = (li, kind) => { li.dataset.mdRedline = kind; struck(li, kind); };
        tell.end = list;
        // Every item's number is set outright: a removed item keeps the one
        // it had, and the rest take the new list's.
        const was = new Map();
        if (list.tagName === 'OL') {
          const n0 = parseInt(d.units.olds[0]?.parentNode.getAttribute('start'), 10) || 1;
          d.units.olds.forEach((li, k) => was.set(li, n0 + k));
        }
        for (const r of pairUnits(d.units.olds, d.units.news)) unit(r, tell);
        if (list.tagName === 'OL') {
          let n = parseInt(list.getAttribute('start'), 10) || 1;
          for (const li of list.children) {
            li.setAttribute('value', String(li.dataset.mdRedline === 'removed' && was.has(li) ? was.get(li) : n++));
          }
        }
        // In document order: an edited item is a change, and so is each run
        // of items added or removed, whose first item carries the band.
        let run = '';
        for (const li of list.children) {
          const kind = li.dataset.mdRedline || '';
          if (kind && kind !== 'changed' && kind === run) { li.setAttribute('data-md-redline-run', ''); continue; }
          run = kind === 'changed' ? '' : kind;
          if (kind) flag(li, kind, kind === 'changed' ? 'bar' : 'band');
        }
        host.append(...box.childNodes);
        continue;
      }
      if (d.kind === 'changed') {
        band = null;
        if (d.units) {
          // The table takes the bar. Its rows are struck, washed or
          // word-marked.
          const rows = d.units.news, last = rows[rows.length - 1];
          const tell = (tr, kind) => {
            tr.dataset.mdRedlineRow = kind;
            for (const c of tr.children) { struck(c, kind); if (kind !== 'changed') c.classList.add(RL_WASH(RL_HUE[kind])); }
          };
          tell.end = last ? last.parentNode : d.units.table;
          for (const r of pairUnits(d.units.olds, rows)) unit(r, tell);
        } else if (d.runs) lay(box, d.runs);
        flag(box, 'changed', 'bar');
        host.append(box);
        continue;
      }
      if (!band || band.dataset.mdRedline !== d.kind) {
        band = doc.createElement('div');
        band.classList.add(...RL_BLOCK);
        struck(band, d.kind);
        flag(band, d.kind, 'band');
        host.append(band);
      }
      band.append(...box.childNodes);
    }
    // A marked block is wrapped, which hides its first element from the
    // host's rule for a first child's top margin.
    const first = host.firstElementChild;
    if (first && first.dataset.mdRedline && first.tagName === 'DIV') first.classList.add('[&>:first-child]:mt-0!');
    if (window.mdDoc && window.mdDoc.contain) window.mdDoc.contain(host);

    // The host's side padding, as the distances a block's box is moved out.
    // A marked list item sits further in, so its reach is measured, and a
    // band's foot is the last item of its run.
    const place = () => {
      const cs = view.getComputedStyle(host);
      for (const [name, v] of [['--md-redline-edge', cs.paddingLeft], ['--md-redline-edge-r', cs.paddingRight]]) {
        if (parseFloat(v) >= 0) host.style.setProperty(name, parseFloat(v) + 'px');
      }
      const hr = host.getBoundingClientRect();
      if (!hr.width) return;
      for (const li of host.querySelectorAll('li[data-md-redline-mark]')) {
        const r = li.getBoundingClientRect();
        let foot = li;
        while (foot.nextElementSibling && foot.nextElementSibling.hasAttribute('data-md-redline-run')) foot = foot.nextElementSibling;
        li.style.setProperty('--rl-l', (hr.left - r.left) + 'px');
        li.style.setProperty('--rl-r', (r.right - hr.right) + 'px');
        li.style.setProperty('--rl-b', (r.bottom - foot.getBoundingClientRect().bottom) + 'px');
      }
    };
    place();
    // Run again whenever the host's box changes. One observer per host, since
    // a host drawn again (kits/md-track.js draws one per keystroke) would
    // otherwise gather one per draw.
    if (view.ResizeObserver) {
      if (host.__rlResize) host.__rlResize.disconnect();
      host.__rlResize = new view.ResizeObserver(place);
      host.__rlResize.observe(host);
    }

    // The current change: `set` marks it, `goto` also scrolls to it. -1 is
    // none.
    let at = -1;
    const set = (i) => {
      const to = i >= 0 && i < marks.length ? i : -1;
      if (to === at) return;
      at = to;
      marks.forEach((m, n) => {
        const shape = m.dataset.mdRedlineMark, hue = RL_HUE[m.dataset.mdRedline];
        m.toggleAttribute('data-md-redline-here', n === at);
        for (const c of RL_REST[shape](hue)) m.classList.toggle(c, n !== at);
        for (const c of RL_HERE[shape](hue)) m.classList.toggle(c, n === at);
      });
    };
    const goto = (i) => {
      if (!marks.length) return;
      set(((i % marks.length) + marks.length) % marks.length);
      if (marks[at].scrollIntoView) marks[at].scrollIntoView({ block: 'center', behavior: quick() ? 'auto' : 'smooth' });
    };
    return { count: marks.length, counts, marks, get at() { return at; },
             set, goto, next: () => goto(at + 1), prev: () => goto(at < 0 ? -1 : at - 1) };
  }

  // needDiff is exported so a card counting changed lines loads jsdiff through
  // the one loader, and the counts come from the engine the rendered diff uses.

  // ── Groups: which changed blocks read as one change ────────────────────
  const words = (s) => s.split(/\s+/).filter(Boolean);
  // A split inside a link's text breaks the link, and the halves render its
  // markup: `[official` and `folder](https://…).` where the base reads
  // `official` and `folder.`. The second half shared no word with its old
  // paragraph, so it was a card of its own and the split showed no break.
  // Words are compared without that markup.
  const bare = (w) => w.replace(/^!?\[/, '').replace(/\]\([^)\s]*\)/, '');
  // The texts' words laid end to end, each remembered as [block, word], and
  // which old word survived as which new one.
  const wordMatch = (oldTexts, newTexts) => {
    if (!window.Diff || !window.Diff.diffArrays) return null;
    const flat = (texts) => {
      const w = [], starts = new Set(), at = [], size = [];
      texts.forEach((t, k) => {
        const ws = words(t);
        if (w.length && ws.length) starts.add(w.length);
        ws.forEach((_, n) => at.push([k, n]));
        size.push(ws.length);
        w.push(...ws);
      });
      return { w, starts, at, size };
    };
    const O = flat(oldTexts), N = flat(newTexts);
    const o2n = new Map(), n2o = new Map();
    let i = 0, j = 0;
    for (const part of window.Diff.diffArrays(O.w.map(bare), N.w.map(bare))) {
      const len = part.count ?? part.value.length;
      if (part.added) j += len;
      else if (part.removed) i += len;
      else for (let k = 0; k < len; k++) { o2n.set(i, j); n2o.set(j, i); i++; j++; }
    }
    return { O, N, o2n, n2o };
  };
  // ONE CARD PER PARAGRAPH, UNLESS A JOIN, A SPLIT OR A STRETCH OF NEW TEXT
  // TIES SEVERAL TOGETHER (kits/md-surface.js's cards and render's `group`).
  // align pairs blocks one to one, so a join comes back as a changed
  // pair and a removal, and a split as a changed pair and an addition. What
  // ties them is shared words: an original paragraph whose words went into a
  // new one is linked to it, and a card is one set of linked paragraphs. A
  // link needs a fifth of the smaller paragraph's words, since a lone "the"
  // matches across two long paragraphs rewritten side by side.
  // A card must also be a contiguous stretch of both texts, which is what
  // reverting it swaps back, and cards must stand in the same order in both,
  // or each goes back in place and the pair stays swapped. So groups that
  // interleave or cross are merged.
  const groupsOf = (run) => {
    if (run.length < 2) return [run];
        const olds = run.map((e, x) => (e.oldRange ? x : -1)).filter((x) => x >= 0)
      .sort((x, y) => run[x].oldRange.start - run[y].oldRange.start);
    const news = run.map((e, x) => (e.newRange ? x : -1)).filter((x) => x >= 0);
    const up = run.map((_, x) => x);
    const find = (x) => (up[x] === x ? x : (up[x] = find(up[x])));
    const tie = (x, y) => { up[find(x)] = find(y); };
    let M = null;
    try { M = wordMatch(olds.map((x) => textOf(run[x].old, isFront(run[x], 'old'))), news.map((x) => textOf(run[x].new, isFront(run[x], 'new')))); } catch {}
    if (M) {
      const count = new Map();
      for (const [i, j] of M.o2n) {
        const key = M.O.at[i][0] + ':' + M.N.at[j][0];
        count.set(key, (count.get(key) || 0) + 1);
      }
      for (const [key, c] of count) {
        const [a, b] = key.split(':').map(Number);
        const small = Math.min(M.O.size[a], M.N.size[b]);
        if (c >= Math.ceil(small / 5)) tie(olds[a], news[b]);
      }
    }
    // A STRETCH OF NEW CONTENT IS ONE CARD. Paragraphs that are all added
    // share no words with anything old, so nothing above ties them, and a
    // new section came out as a card per paragraph. Neighbours that are both
    // additions, or both removals, are one stretch of one text and nothing of
    // the other, so taking them back together stays exact.
    for (let x = 0; x + 1 < run.length; x++) {
      const p = run[x], q = run[x + 1];
      if ((!p.oldRange && !q.oldRange) || (!p.newRange && !q.newRange)) tie(x, x + 1);
    }
    const rank = new Map(olds.map((x, r) => [x, r]));
    for (let merged = true; merged;) {
      merged = false;
      const span = new Map();
      run.forEach((_, x) => {
        const g = find(x), s = span.get(g) || { lo: x, hi: x, olo: Infinity, ohi: -Infinity };
        s.lo = Math.min(s.lo, x); s.hi = Math.max(s.hi, x);
        if (rank.has(x)) { s.olo = Math.min(s.olo, rank.get(x)); s.ohi = Math.max(s.ohi, rank.get(x)); }
        span.set(g, s);
      });
      const gs = [...span.entries()];
      for (let p = 0; p < gs.length && !merged; p++) for (let q = p + 1; q < gs.length && !merged; q++) {
        const [g, a] = gs[p], [h, b] = gs[q];
        const meet = (a.lo <= b.hi && b.lo <= a.hi) || (a.olo <= b.ohi && b.olo <= a.ohi);
        const cross = a.ohi >= 0 && b.ohi >= 0 && (a.hi < b.lo) !== (a.ohi < b.olo);
        if (meet || cross) { tie(g, h); merged = true; }
      }
    }
    const out = [];
    let cur = null, last = null;
    run.forEach((e, x) => {
      const g = find(x);
      if (g !== last) out.push(cur = []);
      cur.push(e);
      last = g;
    });
    return out;
  };
  // The sequence align() returns, each run of changes between two unchanged
  // blocks split into its groups: an unchanged entry, or an array of entries.
  const groups = (a, b, opts = {}) => {
    const out = [];
    let run = null;
    for (const e of align(a, b, opts)) {
      if (e.kind === 'same') { run = null; out.push(e); continue; }
      if (!run) out.push(run = []);
      run.push(e);
    }
    for (let x = out.length - 1; x >= 0; x--) if (Array.isArray(out[x])) out.splice(x, 1, ...groupsOf(out[x]));
    return out;
  };
  // One entry standing for a group, for a container: its old and new text are
  // the group's blocks in order, and `entries` are the group's own, which
  // revert() takes as one run.
  const merged = (g) => {
    if (g.length === 1) return g[0];
    const olds = g.filter((e) => e.oldRange).sort((x, y) => x.oldRange.start - y.oldRange.start);
    const news = g.filter((e) => e.newRange);
    // Frontmatter when every block of that side is, which draws the group
    // as its fields; a group across the closing fence reads as Markdown.
    const front = { old: !!olds.length && olds.every((e) => isFront(e, 'old')),
                    new: !!news.length && news.every((e) => isFront(e, 'new')) };
    return { kind: !olds.length ? 'added' : !news.length ? 'removed' : 'changed',
             old: olds.map((e) => e.old).join('\n\n'), new: news.map((e) => e.new).join('\n\n'), entries: g,
             ...(front.old || front.new ? { front } : {}) };
  };

  window.mdDiff = { blocks, align, changes, revert, restoreUnchanged, runs, mark, render, inline, one, redline, needDiff, groups, PILL, hueMix, _textOf: textOf, _wordMatch: wordMatch, _groupsOf: groupsOf };
})();
