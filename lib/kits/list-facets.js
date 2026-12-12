// kits/list-facets.js: one facet declaration a list draws both its filter
// pill rows and its grouping from (inquiry list-grouping-crz1pn, questions 1
// to 4 and 6, settled 2026-12-03 on the lead's recommendation). A view
// declares its facets once; filtering and grouping are two uses of the list.
//
// A facet: { key, label, value(row) -> string or array of strings (empty reads as NONE),
//   filter: true   draws a pill row and narrows by the value picked,
//   group: true    may be a level of the list's grouping,
//   rank(value)    optional sort key for its groups (a number or a string);
//                  groups otherwise run by value, NONE last }.
//
//   ListFacets.NONE                        '-', the value of a row without the field
//   ListFacets.DEPTH                       2, the most levels a list nests
//   ListFacets.passes(row, facet, picked)  -> whether the row passes a pick ('' passes all)
//   ListFacets.filter(rows, facets, picks, hit)
//                                          -> the rows every filter facet's pick and hit(row) pass
//   ListFacets.counts(rows, facets, picks, hit)
//                                          -> { key: [[value, n]] } per filter facet, each
//                                             counting the rows the other picks leave, the
//                                             pick in force kept at 0
//   ListFacets.group(rows, facets, keys)   -> [{ key, value, rows, groups }], one level a key,
//                                             rows kept in the order given; `groups` is the
//                                             next level, or null at the last
//   ListFacets.values(rows, facet)         -> [[value, n]], the facet's distinct values and
//                                             their counts, in its groups' order
//   ListFacets.place(keys, key, at)        -> keys with `key` moved or added to level `at`
//                                             (0 the outer), the innermost other level
//                                             dropped once more than DEPTH are in force
//   ListFacets.toggle(keys, key)           -> keys without `key` if present; else with it
//                                             appended, the innermost level replaced once
//                                             DEPTH levels are in force
//   ListFacets.read(param, facets, dflt)   -> keys from an address value: absent reads as
//                                             the default, 'none' as flat
//   ListFacets.stamp(keys, dflt)           -> the address value, '' when keys are the default
//   ListFacets.drop(keys, d)               -> keys after a pill drop (kits/pill-drag.js's
//                                             { key, from, zone, at }): any pill dropped on
//                                             the Group row between its levels (`at`, the
//                                             slot the pointer was before) goes to that
//                                             level (place); a filter row's label ('row')
//                                             or a Group row facet not in force ('add')
//                                             dropped on the list adds its facet as the
//                                             innermost level; a level ('group') dropped
//                                             outside the list and the Group row takes it
//                                             away; else keys
//   ListFacets.tag(keys, d, label)         -> kits/pill-drag.js's float tag for a pill over
//                                             a place: { text, away } for what a drop there
//                                             would do ("ungroup", or the grouping it would
//                                             leave, "group by status › lead"), or null for
//                                             nothing; label(key) names a facet
//   ListFacets.peekOn(scope, fn)           -> off(); fn(key) returns the values panel's
//                                             content for a pill marked data-facet-peek="<key>"
//                                             in that scope: { title, icon, hint, items:
//                                             [{ html | text, n }] }. The panel (a panel-tip,
//                                             kits/panel-tip.js) opens on a mouse's hover and,
//                                             through kits/pill-drag.js's `still`, on a long
//                                             press released in place
//   ListFacets.peek(scope, key, el)        opens that panel under `el`; ListFacets.unpeek() closes it
//   ListFacets.groupRow(o)                 -> the Group row's markup, for a component that
//                                             holds by, groupable, depth, facetLabel(k),
//                                             facetIcon(k), toggleGroup(k) and dragScope;
//                                             o.slot names its data attribute, o.label the
//                                             label's width class
//   ListFacets.swap(keys, i, key)          -> keys with level i set to `key`; a key already
//                                             at the other level trades places with it
//   ListFacets.crumbs(o)                   -> the grouping as a breadcrumb that heads the
//                                             list: each level a menu (swap or remove) and a
//                                             drag pill (drag out to remove), then an add
//                                             menu; for a component that holds what
//                                             groupRow asks plus swapGroup(i, key); o.slot names
//                                             its data attribute; o.label, a header label
//                                             set like a filter row's, so the line reads
//                                             as one more row of the controls
//   ListFacets.HEAD                        [outer, inner]: a group heading's classes, by
//                                             level, for a list drawn as HTML in a scroller:
//                                             a band that reads as a heading, not a row,
//                                             each level sticky under the one above it
//                                             (outer h-8 at top-0, inner h-7 at top-8)
//   ListFacets.LABEL                       the attributes that make a filter row's label
//                                             a drag pill: add :data-pill-drag="<key>"
//
// The address form is `&group=program,lead`, outer level first, and
// `&group=none` for a flat list whose default groups.
(() => {
  const NONE = '-';
  const DEPTH = 2;
  const vals = (f, r) => {
    const raw = f.value(r), values = [...new Set((Array.isArray(raw) ? raw : [raw])
      .map((v) => String(v ?? '')).filter(Boolean))];
    return values.length ? values : [NONE];
  };

  const passes = (r, f, picked) => !picked || vals(f, r).includes(picked);

  function filter(rows, facets, picks = {}, hit = () => true) {
    const fs = facets.filter((f) => f.filter);
    return rows.filter((r) => hit(r) && fs.every((f) => passes(r, f, picks[f.key])));
  }

  function counts(rows, facets, picks = {}, hit = () => true) {
    const fs = facets.filter((f) => f.filter), out = {};
    for (const f of fs) {
      const by = new Map();
      for (const r of rows) {
        if (!hit(r) || !fs.every((o) => o === f || passes(r, o, picks[o.key]))) continue;
        for (const v of vals(f, r)) by.set(v, (by.get(v) || 0) + 1);
      }
      if (picks[f.key] && !by.has(picks[f.key])) by.set(picks[f.key], 0);
      out[f.key] = [...by];
    }
    return out;
  }

  const cmp = (f) => (a, b) => {
    if ((a === NONE) !== (b === NONE)) return a === NONE ? 1 : -1;
    if (f.rank) {
      const x = f.rank(a), y = f.rank(b);
      if (x !== y) return typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    }
    return a.localeCompare(b);
  };

  function group(rows, facets, keys) {
    const [key, ...rest] = keys;
    const f = facets.find((x) => x.key === key);
    if (!f) return null;
    const by = new Map();
    for (const r of rows) {
      for (const v of vals(f, r)) {
        if (!by.has(v)) by.set(v, []);
        by.get(v).push(r);
      }
    }
    return [...by.keys()].sort(cmp(f)).map((value) => {
      const rs = by.get(value);
      return { key, value, rows: rs, groups: rest.length ? group(rs, facets, rest) : null };
    });
  }

  // A facet's distinct values with their counts, in its groups' order.
  function values(rows, f) {
    const by = new Map();
    for (const r of rows) for (const v of vals(f, r)) by.set(v, (by.get(v) || 0) + 1);
    return [...by].sort((a, b) => cmp(f)(a[0], b[0]));
  }

  // `key` at level `at`, outer first: moved there when already in force,
  // else added there. Past DEPTH, the innermost other level gives way.
  function place(keys, key, at) {
    const i0 = keys.indexOf(key), rest = keys.filter((k) => k !== key);
    const i = Math.max(0, Math.min(at - (i0 >= 0 && i0 < at ? 1 : 0), rest.length));
    const next = [...rest];
    next.splice(i, 0, key);
    while (next.length > DEPTH) next.splice(next.findLastIndex((k) => k !== key), 1);
    return next;
  }

  function toggle(keys, key) {
    if (keys.includes(key)) return keys.filter((k) => k !== key);
    return keys.length < DEPTH ? [...keys, key] : [...keys.slice(0, DEPTH - 1), key];
  }

  function read(param, facets, dflt = []) {
    if (param == null || param === '') return [...dflt];
    if (param === 'none') return [];
    const ok = new Set(facets.filter((f) => f.group).map((f) => f.key));
    return [...new Set(String(param).split(','))].filter((k) => ok.has(k)).slice(0, DEPTH);
  }

  function swap(keys, i, key) {
    const j = keys.indexOf(key);
    if (j === i) return keys;
    const next = [...keys];
    if (j >= 0) next[j] = keys[i];
    next[i] = key;
    return next;
  }

  const stamp = (keys, dflt = []) => (keys.join(',') === dflt.join(',') ? '' : keys.length ? keys.join(',') : 'none');

  const IN = new Set(['list', 'group']);
  // A pill that adds a level: a filter row's label ('row') or a Group row
  // facet not yet in force ('add').
  const ADD = new Set(['row', 'add']);
  function drop(keys, d) {
    if (!d?.key) return keys;
    if (d.zone === 'group' && Number.isInteger(d.at) && (ADD.has(d.from) || d.from === 'group')) {
      const next = place(keys, d.key, d.at);
      return next.join() === keys.join() ? keys : next;
    }
    if (ADD.has(d.from) && IN.has(d.zone) && !keys.includes(d.key)) return toggle(keys, d.key);
    if (d.from === 'group' && !IN.has(d.zone) && keys.includes(d.key)) return keys.filter((k) => k !== d.key);
    return keys;
  }

  function tag(keys, d, label = (k) => k) {
    const next = drop(keys, d);
    if (next === keys) return null;
    if (next.length < keys.length) return { text: 'ungroup', away: true };
    const name = (k) => String(label(k)).toLowerCase();
    const gone = keys.filter((k) => !next.includes(k));
    return { text: 'group by ' + next.map(name).join(' › ') + (gone.length ? ' in place of ' + gone.map(name).join(', ') : ''), away: false };
  }

  // A pill the kit drags: select-none and no callout, so a long press lifts
  // it rather than selecting its text or opening the browser's menu.
  const LABEL = 'data-pill-from="row" :data-pill-scope="dragScope"';
  const PILL = 'select-none [-webkit-touch-callout:none]';

  // A group heading's band, by level. Each is opaque, since it sticks over
  // the rows, and of a fixed height, so the inner one sticks just under the
  // outer. The outer band is the base-200 ground tinted with the primary,
  // the inner plain base-200, both a step darker than the rows' base-100 in
  // a light theme and lighter in a dark one, since they mix the theme's own
  // colours; a primary edge on the left, full at the outer level and fainter
  // at the inner, marks each as a heading. The edge takes 4px of the row's 12px
  // gutter, so a heading's text lines up with the rows'.
  const HEAD = [
    'sticky top-0 z-[2] flex h-8 items-center gap-1.5 border-b border-l-4 border-base-300 border-l-primary bg-[color-mix(in_oklab,var(--color-primary)_16%,var(--color-base-200))] pl-2 pr-3 text-sm font-semibold text-base-content',
    'sticky top-8 z-[1] flex h-7 items-center gap-1.5 border-b border-l-4 border-base-300 border-l-[color-mix(in_oklab,var(--color-primary)_45%,transparent)] bg-base-200 pl-6 pr-3 text-sm font-medium text-base-content/80',
  ];

  // What a Group row pill does, said in its values panel's foot.
  const ON_HINT = 'Tap to ungroup; drag to move it to another level, or out of the list to remove it';
  const OFF_DRAG = 'drag between the levels to set its level';

  // THE GROUP ROW (inquiry list-grouping-crz1pn), one markup for every list:
  // the levels in force, outer first, each a removable label (tap, or drag it
  // out of the list), then the facets that can be added, each a plain label
  // that groups on a tap or when dragged into the list. The row is a drop
  // zone too, so a filter row's label dropped on it groups.
  const groupRow = (o = {}) => `
        <div class="flex min-w-0 flex-none items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10"
             data-slot="frame:group" ${o.slot || ''} data-pill-zone="group" data-pill-slots :data-pill-scope="dragScope">
          <span class="flex ${o.label || ''} shrink-0 items-center gap-1 text-sm text-base-content/60"><i class="ph ph-rows" aria-hidden="true"></i>Group</span>
          <template x-for="(k, i) in by" :key="'on-' + k">
            <span class="flex shrink-0 items-center gap-2" data-pill-slot><i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <button type="button" class="badge badge-primary cursor-pointer gap-1 hover:opacity-75 ${PILL}" :data-group-on="k"
                      :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                      :data-facet-peek="k" :data-facet-peek-hint="'${ON_HINT}'"
                      :aria-label="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap to ungroup'"
                      @click="toggleGroup(k)">
                <i x-show="facetIcon(k)" class="ph text-xs" :class="facetIcon(k)" aria-hidden="true"></i><span x-text="facetLabel(k)"></span><i class="ph ph-x text-xs" aria-hidden="true"></i></button></span>
          </template>
          <template x-for="k in groupable.filter((k) => !by.includes(k))" :key="'off-' + k">
            <button type="button" class="badge badge-ghost shrink-0 cursor-pointer text-base-content/60 hover:opacity-75 ${PILL}" :data-group-off="k"
                    :data-pill-drag="k" data-pill-from="add" :data-pill-scope="dragScope"
                    :data-facet-peek="k" :data-facet-peek-hint="by.length >= depth ? 'Tap to group by it in place of ' + facetLabel(by.at(-1)).toLowerCase() + '; ${OFF_DRAG}' : 'Tap to group by it; ${OFF_DRAG}'"
                    :aria-label="'Group by ' + facetLabel(k).toLowerCase()"
                    @click="toggleGroup(k)"><span x-text="facetLabel(k)"></span></button>
          </template>
        </div>`;

  // THE BREADCRUMB (owner, 2026-12-07): the grouping as one compact line at
  // the head of the list, in place of the Group row's every option. Each
  // level is a menu, to swap it for another facet or remove it, and a drag
  // pill, dragged out to remove; the plus adds a level. The line is a drop
  // zone, so a filter row's label dropped on it adds its facet.
  const MENU = 'menu menu-sm absolute left-0 top-full z-30 mt-1 w-44 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg';
  const crumbs = (o = {}) => `
        <div class="flex min-w-0 flex-none flex-wrap items-center gap-x-1 gap-y-0.5 rounded ${o.label ? '' : 'px-1'} text-sm text-base-content/60 data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10"
             data-slot="frame:group" ${o.slot || ''} data-pill-zone="group" data-pill-slots :data-pill-scope="dragScope">
          ${o.label ? `<span class="flex w-24 shrink-0 items-center gap-1 text-xs font-medium uppercase tracking-wide text-base-content/50" data-crumb-label>
            <i class="ph ph-rows-plus-bottom text-sm" aria-hidden="true"></i><span>${o.label}</span></span>`
          : '<i class="ph ph-rows-plus-bottom shrink-0" aria-hidden="true" data-title-tip="Grouping"></i>'}
          <span x-show="!by.length" class="px-1 text-base-content/40" data-crumb-none>${o.label ? 'None' : 'Not grouped'}</span>
          <template x-for="(k, i) in by" :key="'crumb-' + k">
            <span class="relative flex shrink-0 items-center gap-1" data-pill-slot x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
              <i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <button type="button" class="flex cursor-pointer items-center gap-1 rounded px-1 font-medium text-base-content hover:bg-base-200 ${PILL}" :data-crumb="k"
                      :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                      :data-facet-peek="k" data-facet-peek-hint="Tap to change; drag to move it to another level, or out of the list to remove it"
                      :aria-label="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap to change'"
                      @click="open = !open">
                <i x-show="facetIcon(k)" class="ph text-xs" :class="facetIcon(k)" aria-hidden="true"></i><span x-text="facetLabel(k)"></span><i class="ph ph-caret-down text-xs text-base-content/40" aria-hidden="true"></i></button>
              <ul x-show="open" x-cloak class="${MENU}" :data-crumb-menu="k">
                <template x-for="o in groupable.filter((o) => o !== k)" :key="'swap-' + o">
                  <li><button type="button" :data-crumb-swap="o" @click="open = false; swapGroup(i, o)">
                    <i class="ph" :class="facetIcon(o) || 'ph-rows'" aria-hidden="true"></i><span x-text="facetLabel(o)"></span></button></li>
                </template>
                <li><button type="button" class="text-base-content/60" data-crumb-remove @click="open = false; toggleGroup(k)">
                  <i class="ph ph-x" aria-hidden="true"></i>Remove</button></li>
              </ul>
            </span>
          </template>
          <span x-show="groupable.some((k) => !by.includes(k))" class="relative flex shrink-0 items-center" x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
            <button type="button" class="btn btn-ghost btn-xs btn-circle" data-crumb-add aria-label="Add a grouping level"
                    :data-title-tip="by.length >= depth ? 'Change the inner grouping' : 'Add a grouping level'" @click="open = !open">
              <i class="ph ph-plus" aria-hidden="true"></i></button>
            <ul x-show="open" x-cloak class="${MENU}">
              <template x-for="o in groupable.filter((o) => !by.includes(o))" :key="'add-' + o">
                <li><button type="button" :data-crumb-add-key="o" @click="open = false; toggleGroup(o)">
                  <i class="ph" :class="facetIcon(o) || 'ph-rows'" aria-hidden="true"></i><span x-text="facetLabel(o)"></span>
                  <span x-show="by.length >= depth" class="text-xs text-base-content/40" x-text="'in place of ' + facetLabel(by.at(-1)).toLowerCase()"></span></button></li>
              </template>
              <li data-crumb-hint><p class="pointer-events-none flex items-center gap-1.5 whitespace-nowrap px-3 pt-1 text-xs text-base-content/40">
                <i class="ph ph-hand-grabbing" aria-hidden="true"></i>or drag a row label here</p></li>
            </ul>
          </span>
        </div>`;


  // THE VALUES PANEL (owner, 2026-12-08): a Group row pill's facet as its
  // distinct values, each with its count, so a reader sees what a grouping
  // would make before making it. A panel-tip (html-style mechanics.md,
  // "Title-tips and panel-tips"), since a facet's values can run past a
  // title-tip's six lines: kits/panel-tip.js owns the ways out, this the
  // opening and the place. A mouse opens it by hovering a pill; a finger by
  // holding one and letting go without moving it (kits/pill-drag.js `still`).
  const peekers = new Map();
  let pk = null, pkWire = null, pkTimer = 0, pkFor = null;
  const escH = (t) => window.esc(String(t ?? ''));
  function peekOn(scope, fn) {
    peekers.set(scope, fn);
    return () => { if (peekers.get(scope) === fn) peekers.delete(scope); };
  }
  function unpeek() {
    clearTimeout(pkTimer); pkFor = null;
    if (pk && !pk.hidden) pk.hidden = true;
  }
  function peek(scope, key, el) {
    const fn = peekers.get(scope), c = fn && fn(key);
    if (!c || !el?.isConnected) return;
    if (!pk) {
      pk = document.createElement('div');
      pk.setAttribute('role', 'dialog');
      pk.setAttribute('data-facet-panel', '');
      pk.className = 'fixed z-[2147482000] flex max-h-80 w-64 max-w-[calc(100vw-2rem)] flex-col rounded-box border border-base-300 bg-base-100 py-1.5 text-sm text-base-content shadow-lg';
      document.body.appendChild(pk);
      pkWire = window.PanelTip?.wire(pk, { onClose: unpeek, except: ['[data-facet-peek]'], label: 'facet values' });
    }
    const items = c.items || [], total = items.reduce((n, x) => n + (x.n || 0), 0);
    pk.setAttribute('aria-label', (c.title || key) + ' values');
    pk.dataset.facetPanel = key;
    pk.innerHTML = `<div class="flex flex-none items-center gap-1.5 px-3 pb-1 font-medium">`
      + (c.icon ? `<i class="ph ${escH(c.icon)} text-base-content/60" aria-hidden="true"></i>` : '')
      + `<span>${escH(c.title || key)}</span><span class="font-mono text-xs font-normal tabular-nums text-base-content/50">${items.length} ${items.length === 1 ? 'value' : 'values'} · ${total}</span>`
      + `<span class="grow"></span>${window.PanelTip?.closeHTML(false) || ''}</div>`
      + `<ul class="min-h-0 flex-1 overflow-y-auto border-y border-base-200 py-0.5">` + items.map((x) =>
        `<li class="flex min-w-0 items-center gap-1.5 px-3 py-0.5" data-facet-value><span class="flex min-w-0 flex-1 items-center gap-1.5 truncate">${x.html ?? escH(x.text)}</span>`
        + `<span class="flex-none font-mono text-xs tabular-nums text-base-content/60">${x.n}</span></li>`).join('') + `</ul>`
      + (el.dataset.facetPeekHint ? `<p class="flex-none px-3 pt-1 text-xs leading-snug text-base-content/50">${escH(el.dataset.facetPeekHint)}</p>` : '');
    pk.hidden = false;
    // Placed by the PanelTip kit where the page has loaded it (PanelTip.place):
    // under the pill, or over it where there is more room, inside the window.
    // Without the kit, under the pill.
    if (window.PanelTip?.place) window.PanelTip.place(el, pk, { maxHeight: 320, gutter: 8, gap: 6, apply: true });
    else {
      const r = el.getBoundingClientRect();
      pk.style.left = Math.max(8, Math.min(window.innerWidth - pk.offsetWidth - 8, r.left)) + 'px';
      pk.style.top = r.bottom + 6 + 'px';
    }
    pkFor = el;
  }
  // A mouse resting on a pill opens its panel; a press on any pill, or a
  // drag under way, closes it.
  if (typeof document !== 'undefined') {
    const mouse = (e) => e.pointerType === 'mouse';
    document.addEventListener('pointerover', (e) => {
      const el = mouse(e) && !e.buttons && e.target?.closest?.('[data-facet-peek]');
      if (!el || el === pkFor) return;
      clearTimeout(pkTimer);
      pkTimer = setTimeout(() => {
        if (!pressed && el.matches(':hover') && !document.querySelector('[data-pill-armed]')) peek(el.dataset.pillScope || '', el.dataset.facetPeek, el);
      }, 140);
    });
    document.addEventListener('pointerout', (e) => {
      const el = mouse(e) && e.target?.closest?.('[data-facet-peek]');
      if (el && !el.contains(e.relatedTarget)) clearTimeout(pkTimer);
    });
    let pressed = false;
    document.addEventListener('pointerdown', (e) => { pressed = true; if (e.target?.closest?.('[data-pill-drag]')) unpeek(); }, true);
    window.addEventListener('pointerup', () => { pressed = false; }, true);
    window.addEventListener('pointercancel', () => { pressed = false; }, true);
  }

  window.ListFacets = { NONE, DEPTH, passes, filter, counts, values, place, group, toggle, read, stamp, drop, tag, swap, groupRow, crumbs, peekOn, peek, unpeek, HEAD, LABEL, PILL };
})();
