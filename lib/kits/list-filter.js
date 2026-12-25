// kits/list-filter.js: a filter for any declared list that has no box of its own.
//
// Inquiry view-search-9l12tr settled (question 1, 2026-12-03) that a list,
// card grid or table owes a filter when it can run longer than one screen.
// Many views draw such a list and declare it in markup (data-pattern, with
// data-part="list" on the container and data-part="item" on each row; see
// data/ui-units/codebook.md, "Declaring a pattern in markup"), but carry no
// filter box. Rather than a box per view, the header's find pill (findPill in
// app/index.html) asks this kit for a stand-in box over the declared list on
// screen, and drives it exactly as it drives a view's own box: it writes the
// query and dispatches `input`.
//
//   ListFilter.boxFor(root) -> <input> | null
//       the stand-in box for the longest-standing declared list visible in
//       `root`, made on first ask and kept with the list. Null where root
//       shows no list long enough to owe one: LONG items or more, or taller
//       than most of a screen.
//   ListFilter.reset(box)   shows every item again and empties the box.
//
// The box is hidden and sits just before the list, so the pill's own reading
// of "the list after the box" finds it. It carries data-list-filter, not
// data-find-input: it is not a view's search, and the shell's key router and
// the membership test in node/test/app-typeahead.test.mjs read only that.
//
// Filtering sets `hidden` on each item whose text lacks any word of the
// query, and on a group holding no shown item. A view re-rendering its rows
// (Alpine's x-for) is followed by a MutationObserver on the list, so a row
// that arrives later is filtered too. The view's data and selection are
// untouched: a hidden row is still in the list, only not drawn.
(function () {
  const LONG = 8;
  const boxes = new WeakMap();          // list element -> its stand-in box
  const seen = (el) => !!el && el.getClientRects().length > 0;
  // A list's own items and groups: those whose nearest list is this one, so
  // a list nested in an item (a session's branch tiles) is left alone.
  const own = (list, part) => [...list.querySelectorAll('[data-part="' + part + '"]')]
    .filter(el => el.parentElement?.closest('[data-part="list"]') === list);
  const nounOf = (list) => {
    const p = list.closest('[data-pattern]')?.getAttribute('data-pattern') || '';
    return p === 'card-grid' ? 'card|cards' : 'row|rows';
  };

  const apply = (box) => {
    const list = box.__list;
    if (!list?.isConnected) return;
    const terms = String(box.value || '').toLowerCase().split(/\s+/).filter(Boolean);
    const items = own(list, 'item');
    let shown = 0;
    for (const it of items) {
      const hit = !terms.length || terms.every(t => it.textContent.toLowerCase().includes(t));
      if (it.hidden === hit) it.hidden = !hit;
      if (hit) shown++;
    }
    const groups = own(list, 'group'), after = (a, b) => !!(a.compareDocumentPosition(b) & 4);   // b follows a, or is in it
    groups.forEach((g, i) => {
      // A group is a section with its rows in it, or a heading: then its rows are
      // those of the nearest element that holds any, or, in a list that runs
      // heading, rows, heading, those up to the next heading.
      let at = g;
      while (at !== list && !items.some(it => at.contains(it))) at = at.parentElement;
      const next = groups[i + 1];
      const of = at === list ? (it) => after(g, it) && !(next && after(next, it)) : (it) => at.contains(it);
      const any = !terms.length || items.some(it => !it.hidden && of(it));
      if (g.hidden === any) g.hidden = !any;
    });
    box.dataset.findCount = String(shown);
    // A query that hides every row says so where the rows were, rather than
    // leaving the view blank under the pill's "0 rows".
    const none = terms.length > 0 && shown === 0;
    box.__empty.hidden = !none;
    if (none) box.__empty.textContent = 'No ' + box.dataset.findNoun.split('|')[1] + ' match "' + box.value.trim() + '".';
  };

  const make = (list) => {
    const box = window.document.createElement('input');
    box.type = 'search';
    box.className = 'hidden';
    box.setAttribute('data-list-filter', '');
    box.setAttribute('aria-hidden', 'true');
    box.tabIndex = -1;
    const noun = nounOf(list);
    box.placeholder = 'Filter these ' + noun.split('|')[1];
    box.dataset.findNoun = noun;
    box.__list = list;
    box.__empty = window.document.createElement('p');
    box.__empty.className = 'py-6 text-base text-base-content/60';
    box.__empty.setAttribute('data-list-filter-empty', '');
    box.__empty.hidden = true;
    box.addEventListener('input', () => apply(box));
    // Rows Alpine draws later, or redraws, are counted and filtered as they
    // land. Only child lists are watched: setting `hidden` is an attribute
    // change, so this observer never wakes itself.
    new MutationObserver(() => apply(box)).observe(list, { childList: true, subtree: true });
    list.before(box, box.__empty);
    apply(box);
    return box;
  };

  const boxFor = (root) => {
    if (!root) return null;
    const lists = [...root.querySelectorAll('[data-pattern] [data-part="list"]')].filter(seen)
      // The outermost: a list inside another list's item is that item's.
      .filter((l, _, all) => !all.some(o => o !== l && o.contains(l)));
    for (const list of lists) {
      const had = boxes.get(list);
      if (had?.isConnected) return had;
      const long = own(list, 'item').length >= LONG
        || list.getBoundingClientRect().height > window.innerHeight * 0.75;
      if (!long) continue;
      const box = make(list);
      boxes.set(list, box);
      return box;
    }
    return null;
  };

  const reset = (box) => {
    if (!box?.__list) return;
    box.value = '';
    apply(box);
  };

  window.ListFilter = { boxFor, reset, LONG };
})();
