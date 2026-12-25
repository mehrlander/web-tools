// Range notes: a note in the notes store (kits/notes.js) about a range of
// cells in a file, read and written by the workbook viewer.
//
// The subject is the file's locator with the range as its fragment:
//
//   owner/repo:path/to/book.xlsx#Sheet1!A1:C4
//
// The sheet name is percent-encoded (encodeURIComponent), since a locator
// holds no whitespace and a sheet name often does, and its `!` as %21, since
// `!` ends it; "Sheet1" stays as it is.
// In the path only whitespace, `#` and `%` are encoded, so a path without them
// reads as it is.
// The fragment's grammar is the workbook's for now, and a viewer of another
// kind may give the fragment its own (a page, a line span) under the same
// rule: the file, then `#`, then a place in it.
//
// The note's `anchor.exact` is the range's shown values as tab-separated
// text, a line per row, as they were when the note was written. A reader
// compares it with the cells now to say whether they have changed since.
//
// Pure functions only; the viewer owns the store and the drawing.
// Attaches window.RangeNotes, loaded via gh.load('kits/range-notes.js').
(() => {
  const colOf = (letters) => [...letters].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
  const colLetter = (c) => {
    let s = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const CELL = /^([A-Z]{1,3})(\d+)$/;

  // The prefix every range note on one file starts with.
  const fileKey = (repo, path) => `${repo}:${String(path).replace(/[\s#%]/g, encodeURIComponent)}#`;

  // The subject for a range on a sheet: `address` is `A1` or `A1:C4`.
  function subject({ repo, path, sheet, address }) {
    if (!repo || !path || !sheet || !address) throw new Error('a range note needs a repo, a path, a sheet and an address');
    return fileKey(repo, path) + encodeURIComponent(sheet).replace(/!/g, '%21') + '!' + address;
  }

  // A subject read back: { repo, path, sheet, address, r1, c1, r2, c2 } with
  // rows from 1 and columns from 0, as xlsxKit counts them; null for any
  // subject that is not a range on a sheet.
  function parse(about) {
    const s = String(about == null ? '' : about);
    const m = /^([\w.-]+\/[\w.-]+):([^#\s]+)#([^!\s]+)!([A-Z]{1,3}\d+(?::[A-Z]{1,3}\d+)?)$/.exec(s);
    if (!m) return null;
    let path, sheet;
    try { path = decodeURIComponent(m[2]); sheet = decodeURIComponent(m[3]); } catch { return null; }
    const [a, b = a] = m[4].split(':');
    const p = CELL.exec(a), q = CELL.exec(b);
    const r1 = +p[2], r2 = +q[2], c1 = colOf(p[1]), c2 = colOf(q[1]);
    return { repo: m[1], path, sheet, address: m[4],
      r1: Math.min(r1, r2), r2: Math.max(r1, r2), c1: Math.min(c1, c2), c2: Math.max(c1, c2) };
  }

  // The anchor quoting a range: `rows` is an array of rows, each an array of
  // the cells' shown text. Trailing blank lines are kept, since a range that
  // had blank rows and now has values has changed. null for a range with no
  // text at all, which Notes.make takes as no anchor.
  function quote(rows) {
    const exact = (rows || []).map(r => (r || []).map(v => String(v == null ? '' : v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
    return exact.replace(/[\t\n]/g, '') ? { exact } : null;
  }

  // Whether a note's quoted cells differ from `rows` now. false when the
  // note quoted nothing.
  function changed(note, rows) {
    const then = note?.anchor?.exact;
    if (then == null) return false;
    return (quote(rows)?.exact ?? '') !== then;
  }

  // The notes in `notes` about ranges on this file, oldest first, each with
  // its parsed place as `range`. Replies are not range notes.
  function onFile(notes, repo, path) {
    const key = fileKey(repo, path);
    return (notes || []).filter(n => typeof n.about === 'string' && n.about.startsWith(key))
      .map(n => ({ ...n, range: parse(n.about) })).filter(n => n.range)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }

  // Whether a parsed range covers the cell at row r, column c of `sheet`.
  const covers = (range, sheet, r, c) => range.sheet === sheet && r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2;
  // Whether two ranges on a sheet share a cell.
  const meets = (range, sheet, q) => range.sheet === sheet && range.r1 <= q.r2 && range.r2 >= q.r1 && range.c1 <= q.c2 && range.c2 >= q.c1;

  // Range notes as a block of text a reader pastes into a prompt: the file,
  // then each note with its place, author, date and text, and the cells it
  // was written about. `now(range)` may return the range's rows as they are
  // now, to say when they changed.
  function block(notes, { repo, path, now } = {}) {
    if (!notes.length) return '';
    const lines = [`Notes on ${repo}:${path}`, ''];
    for (const n of notes) {
      const where = `${n.range.sheet}!${n.range.address}`;
      lines.push(`- ${where} (${n.author}, ${String(n.at).slice(0, 10)}): ${n.text.replace(/\n+/g, ' ')}`);
      if (n.anchor?.exact) {
        const rows = now ? now(n.range) : null;
        const tag = rows && changed(n, rows) ? ' (changed since)' : '';
        lines.push(`  Cells when written${tag}:`);
        for (const l of n.anchor.exact.split('\n')) lines.push('    ' + l);
      }
    }
    return lines.join('\n');
  }

  window.RangeNotes = { fileKey, subject, parse, quote, changed, onFile, covers, meets, block, colOf, colLetter };
})();
