// kits/csv-edits.js — the held edits of a CSV file, read as the cells they
// change (window.CsvEdits). pages/matter.html and the full-screen document in
// Props both draw a CSV with it.
//
//   CsvEdits.rows(text, edits) -> [{ edit, key, kind, cells, rest }]: each row
//                                 an edit changes, as kits/csv.js's changes()
//                                 gives it, with the edit's index. `text` is a
//                                 copy of the file, read for its headings
//   CsvEdits.words(text, edit) -> { add, del }, counted over those cells
//   CsvEdits.draw(el, rows, { reason, story })
//                                 draws them. `reason(i)` is a line printed
//                                 under the first row of edit i; `story(button,
//                                 i)` wires the backstory button beside it
//
// Depends on kits/csv.js and kits/word-counts.js, which the host loads.
(() => {
  if (window.CsvEdits) return;
  const esc = (s) => window.esc(String(s ?? ''));
  const first = (t) => String(t || '').split(/\r?\n/, 1)[0];

  // An edit holds rows without their headings, unless it reaches the file's
  // first line, where each side brings its own.
  function rows(text, edits) {
    const head = first(text);
    return (edits || []).flatMap((e, edit) => {
      const own = first(e.from) === head, side = (t) => (own ? String(t || '') : head + '\n' + String(t || ''));
      return window.Csv.changes(side(e.from), side(e.to)).map((r) => ({ ...r, edit }));
    });
  }

  function words(text, e) {
    const n = { add: 0, del: 0 };
    for (const r of rows(text, [e])) {
      const key = { was: r.kind === 'added' ? '' : r.key, now: r.kind === 'removed' ? '' : r.key };
      for (const c of [key, ...r.cells]) { const w = window.WordCounts.count(c.was, c.now); n.add += w.added; n.del += w.removed; }
    }
    return n;
  }

  // A cell is drawn as plain words, since it can hold a placeholder such as
  // <report.md> that Markdown would take for a tag.
  function draw(el, list, { reason = () => '', story = null } = {}) {
    const marked = (a, b) => window.WordCounts.html(a, b);
    const cell = (part, col, html) => '<div data-part="' + part + '" class="mt-2"><div class="font-mono text-xs text-base-content/60">' + esc(col) + '</div>'
      + '<div class="text-base leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">' + html + '</div></div>';
    const button = (act, icon, tip) => '<button type="button" data-act="' + act + '" aria-expanded="false" aria-label="' + tip + '"' + (act === 'rest' ? ' data-title-tip="' + tip + '"' : '')
      + ' class="btn btn-ghost btn-sm btn-square cursor-pointer text-base-content/60 hover:text-primary aria-expanded:text-primary"><i class="ph ' + icon + ' text-lg"></i></button>';
    el.innerHTML = list.map((r, k) => {
      const opens = !k || list[k - 1].edit !== r.edit, why = opens ? String(reason(r.edit) || '').trim() : '';
      return '<section data-part="row" data-kind="' + r.kind + '" data-edit="' + (r.edit + 1) + '" class="py-4 first:pt-1">'
        + '<div class="flex min-h-8 items-start gap-2"><h3 class="min-w-0 flex-1 py-1 font-mono text-sm font-semibold break-all">' + marked(r.kind === 'added' ? '' : r.key, r.kind === 'removed' ? '' : r.key) + '</h3>'
        + (r.rest?.length ? button('rest', 'ph-table', 'The rest of this row') : '')
        + (opens && story ? button('story', 'ph-clock-counter-clockwise', 'Backstory') : '') + '</div>'
        + (why ? '<p data-part="reason" class="border-l-2 border-base-300 pl-3 text-base leading-6 text-base-content/75">' + esc(why) + '</p>' : '')
        + r.cells.map((c) => cell('cell', c.col, marked(c.was, c.now))).join('')
        + (r.rest?.length ? '<div data-part="rest" hidden class="text-base-content/60">' + r.rest.map((c) => cell('same', c.col, esc(c.text))).join('') + '</div>' : '') + '</section>';
    }).join('');
    for (const b of el.querySelectorAll('[data-act=rest]')) b.addEventListener('click', () => {
      const rest = b.closest('section').querySelector('[data-part=rest]');
      rest.hidden = !rest.hidden;
      b.setAttribute('aria-expanded', String(!rest.hidden));
    });
    for (const b of el.querySelectorAll('[data-act=story]')) story(b, Number(b.closest('section').dataset.edit) - 1);
    return el;
  }

  window.CsvEdits = { rows, words, draw };
})();
