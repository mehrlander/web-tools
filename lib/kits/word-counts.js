// kits/word-counts.js: words removed, added and net between two texts
// (window.WordCounts). A word is a run of non-space characters, and a
// replaced word counts once on each side. The matching is a port of Python
// difflib's SequenceMatcher with no junk and autojunk=False. The command
// skills/documentation/doc-hold.py stats counts words by the same rule. It
// prints a table for proposed documentation edits awaiting the owner's
// approval, the doc-release records in web-tools-private's doc-holds/ and doc-releases/.
// node/test/word-counts.test.mjs checks that the kit and difflib agree.
//
//   WordCounts.words(text)            -> the text's words
//   WordCounts.ops(from, to)          -> [{ op, a, b }]: op 'equal', 'delete',
//                                        'insert' or 'replace', a and b the
//                                        word runs on each side
//   WordCounts.count(from, to)        -> { removed, added, net }
//   WordCounts.edits(release)         -> one row per edit of a doc-release
//                                        record, { edit, from, to, removed,
//                                        added, net }; a new document's record
//                                        gives one row, its content all added
(() => {
  // One side of an edit as text. An edit to a list entry, such as a peeve,
  // holds { text, note } where a document's edit holds a string.
  const plain = (v) => (v && typeof v === 'object' ? [v.text, v.note].filter(Boolean).join('\n') : String(v ?? ''));
  const words = (s) => plain(s).split(/\s+/).filter(Boolean);

  // SequenceMatcher.get_matching_blocks with no junk: the longest common run,
  // then the same search either side of it.
  function blocks(a, b) {
    const b2j = new Map();
    b.forEach((w, j) => { if (!b2j.has(w)) b2j.set(w, []); b2j.get(w).push(j); });
    const longest = (alo, ahi, blo, bhi) => {
      let bi = alo, bj = blo, size = 0, j2len = new Map();
      for (let i = alo; i < ahi; i++) {
        const next = new Map();
        for (const j of b2j.get(a[i]) || []) {
          if (j < blo) continue;
          if (j >= bhi) break;
          const k = (j2len.get(j - 1) || 0) + 1;
          next.set(j, k);
          if (k > size) { bi = i - k + 1; bj = j - k + 1; size = k; }
        }
        j2len = next;
      }
      return [bi, bj, size];
    };
    const out = [], queue = [[0, a.length, 0, b.length]];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const [i, j, k] = longest(alo, ahi, blo, bhi);
      if (!k) continue;
      out.push([i, j, k]);
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
    return out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  }

  function ops(from, to) {
    const a = words(from), b = words(to), out = [];
    let i = 0, j = 0;
    for (const [bi, bj, k] of [...blocks(a, b), [a.length, b.length, 0]]) {
      const op = i < bi && j < bj ? 'replace' : i < bi ? 'delete' : j < bj ? 'insert' : '';
      if (op) out.push({ op, a: a.slice(i, bi), b: b.slice(j, bj) });
      if (k) out.push({ op: 'equal', a: a.slice(bi, bi + k), b: b.slice(bj, bj + k) });
      i = bi + k; j = bj + k;
    }
    return out;
  }

  // The two texts as one line of HTML: removed words struck, added ones marked.
  // `cut` shortens a long unchanged run to its ends.
  const esc = (s) => window.esc(String(s ?? ''));
  const html = (from, to, { cut = false } = {}) => ops(from, to).map((o) => {
    if (o.op === 'equal') return esc(cut && o.a.length > 20 ? [...o.a.slice(0, 8), '…', ...o.a.slice(-8)].join(' ') : o.a.join(' '));
    const del = o.a.length ? '<del class="rounded-sm bg-error/10 text-error">' + esc(o.a.join(' ')) + '</del>' : '';
    const ins = o.b.length ? '<ins class="rounded-sm bg-success/15 no-underline">' + esc(o.b.join(' ')) + '</ins>' : '';
    return [del, ins].filter(Boolean).join(' ');
  }).join(' ');

  function count(from, to) {
    let removed = 0, added = 0;
    for (const o of ops(from, to)) if (o.op !== 'equal') { removed += o.a.length; added += o.b.length; }
    return { removed, added, net: added - removed };
  }

  // The kind of work an edit to existing text is, by its size: a cut, a tweak
  // or a rebuild; null for a new document or mostly added text. As
  // skills/documentation/propositions.py tool() reads it.
  const CUT = 20, SMALL = 100, MOSTLY = 0.15;
  function tool({ removed = 0, added = 0, isNew = false } = {}) {
    const n = removed + added, said = window.plural ? window.plural(n, 'word') : n + ' words';
    if (!n) return null;
    if (removed - added >= CUT) return { key: 'cut', glyph: '🪓', tip: 'Cut: ' + (removed - added) + ' fewer words' };
    if (isNew || (added > SMALL && removed < added * MOSTLY)) return null;
    return n <= SMALL ? { key: 'tweak', glyph: '🪛', tip: 'Tweak: ' + said + ' changed' } : { key: 'rebuild', glyph: '⚒️', tip: 'Rebuild: ' + said + ' changed' };
  }

  function edits(r) {
    if (r?.new) return [{ edit: 1, from: '', to: String(r.content || ''), ...count('', r.content) }];
    return (r?.edits || []).map((e, k) => ({ edit: k + 1, from: plain(e.from), to: plain(e.to), ...count(e.from, e.to) }));
  }

  window.WordCounts = { tool, words, ops, html, count, edits };
})();
