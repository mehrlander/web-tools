// kits/list-facets.js: one facet declaration a list draws both its filter
// controls and its grouping from (inquiry list-grouping-crz1pn, questions 1
// to 4, 6 and 7). A view declares its facets once; filtering and grouping
// are two uses of the same declaration.
//
// A facet: { key, label, value(row) -> string or array of strings (empty reads as NONE),
//   filter: true   marks the facet as filterable,
//   group: true    may be a level of the list's grouping,
//   rank(value)    optional sort key for its groups (a number or a string);
//                  groups otherwise run by value, NONE last }.
//
// Filter pick string grammar (backward-compatible with single-value picks):
//   ''             all values included (unfiltered)
//   '!*'           no values included (all excluded)
//   '!v1,!v2'      every value except v1 and v2
//   'v1' or 'v1,v2' only v1 (or v1 and v2)
//   Tokens escape '%', ',', and '!' using percent encoding.
//
//   ListFacets.NONE                        '-', the value of a row without the field
//   ListFacets.DEPTH                       2, the most levels a list nests
//   ListFacets.parsePick(pick)             -> { mode: 'all'|'none'|'only'|'exclude', values: Set }
//   ListFacets.formatPick(mode, values)    -> canonical pick string
//   ListFacets.isFiltered(pick)            -> whether the pick narrows the list
//   ListFacets.isValueIncluded(pick, val)  -> whether a single value passes the pick
//   ListFacets.toggleValue(pick, val, all) -> next canonical pick string with val flipped
//   ListFacets.excludeValue(pick, val, all)-> next canonical pick string with val excluded
//   ListFacets.onlyValue(val)              -> canonical pick string keeping only val
//   ListFacets.filterSummary(pick, all)    -> { active, badge, tip, excluded, kept, total }
//   ListFacets.readPick(param, dflt)       -> pick string from URL ('all' clears a default)
//   ListFacets.stampPick(pick, dflt)       -> URL value ('' at default, 'all' when overriding default)
//   ListFacets.passes(row, facet, picked)  -> whether the row passes a pick ('' passes all)
//   ListFacets.filter(rows, facets, picks, hit)
//                                          -> the rows every active pick and hit(row) pass
//   ListFacets.counts(rows, facets, picks, hit)
//                                          -> { key: [[value, n]] } per filter facet, each
//                                             counting the rows the other picks leave, named
//                                             values kept at 0
//   ListFacets.facetCounts(rows, facets, key, picks, hit)
//                                          -> [[value, n]] for any facet key in group order,
//                                             counted against every other facet's pick + hit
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
//                                             [{ value?, html | text, n, checked? }],
//                                             filterable?, pick?, defaultPick?,
//                                             onToggle?(v), onOnly?(v), onAll?(), onNone?(), onReset?() }.
//                                             The panel (a panel-tip, kits/panel-tip.js) opens
//                                             on hover as a preview, and pins open on click of
//                                             [data-facet-filter], desktop right-click, or
//                                             touch hold released in place.
//   ListFacets.peek(scope, key, el, opts)  opens that panel under `el`; ListFacets.unpeek() closes it
//   ListFacets.groupRow(o)                 -> the Group row's markup, for a component that
//                                             holds by, groupable, depth, facetLabel(k),
//                                             facetIcon(k), toggleGroup(k) and dragScope;
//                                             optional facetFilterable(k), facetBadge(k),
//                                             facetFilterTip(k) add the integrated filter
//                                             badge/caret segment on each pill; o.slot names
//                                             its data attribute, o.label the label's width
//                                             class, o.at an optional data-at anchor
//   ListFacets.swap(keys, i, key)          -> keys with level i set to `key`; a key already
//                                             at the other level trades places with it
//   ListFacets.crumbs(o)                   -> the grouping as a breadcrumb that heads the
//                                             list: each level a menu (swap or remove) and a
//                                             drag pill (drag out to remove), optional filter
//                                             badge button on active crumbs and filtered
//                                             ungrouped facets (filteredUngrouped()), then
//                                             an add menu; o.slot names its data attribute;
//                                             o.label sets a header label; o.at an anchor
//   ListFacets.HEAD                        [outer, inner]: a group heading's classes, by
//                                             level, for a list drawn as HTML in a scroller:
//                                             a band that reads as a heading, not a row,
//                                             each level sticky under the one above it
//                                             (outer h-8 at top-0, inner h-7 at top-8)
//   ListFacets.LABEL                       the attributes that make a filter row's label
//                                             a drag pill: add :data-pill-drag="<key>"
//
// The address form for grouping is `&group=program,lead`, outer level first, and
// `&group=none` for a flat list whose default groups.
(() => {
  const NONE = '-';
  const DEPTH = 2;
  const encodeToken = (v) => String(v ?? '').replace(/%/g, '%25').replace(/,/g, '%2C').replace(/!/g, '%21');
  const decodeToken = (s) => String(s ?? '').replace(/%21/gi, '!').replace(/%2C/gi, ',').replace(/%25/gi, '%');
  const uniqueList = (arr) => [...new Set((arr || []).map((x) => String(x ?? '')).filter(Boolean))];

  function parsePick(pick) {
    const raw = String(pick ?? '').trim();
    if (!raw) return { mode: 'all', values: new Set() };
    if (raw === '!*') return { mode: 'none', values: new Set() };
    const parts = raw.split(',').filter(Boolean);
    if (!parts.length) return { mode: 'all', values: new Set() };
    if (parts.every((p) => p.startsWith('!'))) {
      const vals = parts.map((p) => decodeToken(p.slice(1))).filter(Boolean);
      return vals.length ? { mode: 'exclude', values: new Set(vals) } : { mode: 'all', values: new Set() };
    }
    const vals = parts.map((p) => decodeToken(p)).filter(Boolean);
    return vals.length ? { mode: 'only', values: new Set(vals) } : { mode: 'all', values: new Set() };
  }

  function formatPick(mode, values) {
    if (mode === 'all') return '';
    if (mode === 'none') return '!*';
    const arr = uniqueList([...values]).sort();
    if (mode === 'exclude') return arr.length ? arr.map((v) => '!' + encodeToken(v)).join(',') : '';
    return arr.length ? arr.map(encodeToken).join(',') : '!*';
  }

  const isFiltered = (pick) => parsePick(pick).mode !== 'all';

  function isValueIncluded(pick, value) {
    const p = parsePick(pick), v = String(value ?? '');
    if (p.mode === 'all') return true;
    if (p.mode === 'none') return false;
    return p.mode === 'only' ? p.values.has(v) : !p.values.has(v);
  }

  function toggleValue(pick, value, allValues = []) {
    const p = parsePick(pick), v = String(value ?? ''), all = uniqueList(allValues);
    if (p.mode === 'all') return formatPick('exclude', [v]);
    if (p.mode === 'none') return formatPick('only', [v]);
    const next = new Set(p.values);
    if (p.mode === 'exclude') {
      if (next.has(v)) {
        next.delete(v);
        return formatPick('exclude', next);
      }
      next.add(v);
      if (all.length && all.every((x) => next.has(x))) return '!*';
      return formatPick('exclude', next);
    }
    if (next.has(v)) {
      next.delete(v);
      return formatPick('only', next);
    }
    next.add(v);
    if (all.length && all.every((x) => next.has(x))) return '';
    return formatPick('only', next);
  }

  function excludeValue(pick, value, allValues = []) {
    if (!isValueIncluded(pick, value)) {
      const p = parsePick(pick);
      return formatPick(p.mode, p.values);
    }
    return toggleValue(pick, value, allValues);
  }

  const onlyValue = (value) => formatPick('only', [String(value ?? '')]);

  function filterSummary(pick, allValues = []) {
    const p = parsePick(pick);
    const all = p.mode === 'exclude' ? uniqueList([...(allValues || []), ...p.values]) : uniqueList(allValues);
    const total = all.length;
    if (p.mode === 'all') {
      return { active: false, badge: '', tip: '', excluded: 0, kept: total, total };
    }
    if (total > 0) {
      const kept = all.filter((v) => isValueIncluded(pick, v)).length;
      const excluded = total - kept;
      return {
        active: true,
        badge: kept + '/' + total,
        tip: kept === 0 ? 'None shown' : kept + ' of ' + total + ' shown',
        excluded,
        kept,
        total,
      };
    }
    if (p.mode === 'none') {
      return { active: true, badge: '0', tip: 'None shown', excluded: 0, kept: 0, total: 0 };
    }
    if (p.mode === 'exclude') {
      return { active: true, badge: '−' + p.values.size, tip: p.values.size + ' excluded', excluded: p.values.size, kept: 0, total: 0 };
    }
    return { active: true, badge: String(p.values.size), tip: p.values.size + ' kept', excluded: 0, kept: p.values.size, total: 0 };
  }

  function readPick(param, dflt = '') {
    if (param === 'all') return '';
    if (param == null || param === '') return dflt;
    return String(param);
  }

  function stampPick(pick, dflt = '') {
    const np = parsePick(pick), nd = parsePick(dflt);
    const norm = formatPick(np.mode, np.values), normDflt = formatPick(nd.mode, nd.values);
    if (norm === normDflt) return '';
    if (norm === '' && normDflt !== '') return 'all';
    return norm;
  }

  const vals = (f, r) => {
    const raw = f.value(r), values = [...new Set((Array.isArray(raw) ? raw : [raw])
      .map((v) => String(v ?? '')).filter(Boolean))];
    return values.length ? values : [NONE];
  };

  function passes(r, f, picked) {
    const p = parsePick(picked);
    if (p.mode === 'all') return true;
    if (p.mode === 'none') return false;
    const vs = vals(f, r);
    return p.mode === 'only' ? vs.some((v) => p.values.has(v)) : vs.some((v) => !p.values.has(v));
  }

  function filter(rows, facets, picks = {}, hit = () => true) {
    const fs = facets.filter((f) => f.filter || isFiltered(picks[f.key]));
    return rows.filter((r) => hit(r) && fs.every((f) => passes(r, f, picks[f.key])));
  }

  function counts(rows, facets, picks = {}, hit = () => true) {
    const fs = facets.filter((f) => f.filter), active = facets.filter((f) => f.filter || isFiltered(picks[f.key])), out = {};
    for (const f of fs) {
      const by = new Map();
      for (const r of rows) {
        if (!hit(r) || !active.every((o) => o === f || passes(r, o, picks[o.key]))) continue;
        for (const v of vals(f, r)) by.set(v, (by.get(v) || 0) + 1);
      }
      for (const v of parsePick(picks[f.key]).values) if (!by.has(v)) by.set(v, 0);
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

  function facetCounts(rows, facets, key, picks = {}, hit = () => true) {
    const f = facets.find((x) => x.key === key);
    if (!f) return [];
    const active = facets.filter((o) => o !== f && (o.filter || isFiltered(picks[o.key])));
    const by = new Map();
    for (const r of rows) {
      if (!hit(r) || !active.every((o) => passes(r, o, picks[o.key]))) continue;
      for (const v of vals(f, r)) by.set(v, (by.get(v) || 0) + 1);
    }
    for (const v of parsePick(picks[f.key]).values) if (!by.has(v)) by.set(v, 0);
    return [...by].sort((a, b) => cmp(f)(a[0], b[0]));
  }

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
  const ON_HINT = 'Tap to ungroup; drag to reorder or remove; right-click or tap caret to filter';
  const OFF_DRAG = 'drag between the levels to set its level; right-click or tap caret to filter';

  // Helper expressions guarded so components that do not define filter hooks still render cleanly.
  const FILTERABLE_EXPR = "(typeof facetFilterable === 'function' && facetFilterable(k))";
  const BADGE_EXPR = "(typeof facetBadge === 'function' ? facetBadge(k) : '')";
  const FILTER_TIP_EXPR = "(typeof facetFilterTip === 'function' && facetFilterTip(k) ? facetFilterTip(k) : 'Filter by ' + facetLabel(k).toLowerCase())";
  const UNGROUPED_EXPR = "(typeof filteredUngrouped === 'function' ? filteredUngrouped() : [])";

  // THE GROUP ROW (inquiry list-grouping-crz1pn), one markup for every list:
  // the levels in force, outer first, each a removable label (tap, or drag it
  // out of the list), then the facets that can be added, each a plain label
  // that groups on a tap or when dragged into the list. When a component
  // provides facetFilterable(k), each pill also carries an integrated filter
  // badge and caret button opening the pinned values card. The row is a drop
  // zone too, so a filter row's label dropped on it groups.
  const groupRow = (o = {}) => `
        <div class="flex min-w-0 flex-none items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10"
             data-slot="frame:group" ${o.slot || ''} ${o.at ? `data-at="${o.at}"` : ''} data-pill-zone="group" data-pill-slots :data-pill-scope="dragScope">
          <span class="flex ${o.label || ''} shrink-0 items-center gap-1 text-sm text-base-content/60"><i class="ph ph-rows" aria-hidden="true"></i>Group</span>
          <template x-for="(k, i) in by" :key="'on-' + k">
            <span class="inline-flex shrink-0 items-center gap-1" data-pill-slot><i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <span class="inline-flex items-stretch overflow-hidden rounded-full bg-primary text-primary-content">
                <button type="button" class="inline-flex cursor-pointer items-center gap-1 px-2.5 py-0.5 text-xs font-medium leading-5 hover:opacity-80 ${PILL}" :data-group-on="k"
                        :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                        :data-facet-peek="k" :data-facet-peek-hint="'${ON_HINT}'"
                        :aria-label="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap to ungroup'"
                        @click="toggleGroup(k)">
                  <i x-show="facetIcon(k)" class="ph text-xs" :class="facetIcon(k)" aria-hidden="true"></i><span x-text="facetLabel(k)"></span><i class="ph ph-x text-xs opacity-80" aria-hidden="true"></i></button>
                <button x-show="${FILTERABLE_EXPR}" type="button" :data-facet-filter="k" :data-pill-scope="dragScope"
                        class="inline-flex cursor-pointer items-center gap-0.5 border-l border-primary-content/25 px-1.5 text-[11px] leading-none hover:bg-primary-content/15"
                        :class="${BADGE_EXPR} ? 'bg-warning text-warning-content font-semibold' : 'text-primary-content/85'"
                        :data-title-tip="${FILTER_TIP_EXPR}"
                        :aria-label="'Filter ' + facetLabel(k).toLowerCase() + (${BADGE_EXPR} ? ' (' + ${BADGE_EXPR} + ')' : '')">
                  <i x-show="${BADGE_EXPR}" class="ph-fill ph-funnel text-[10px]" aria-hidden="true"></i>
                  <span x-show="${BADGE_EXPR}" class="font-mono tabular-nums" x-text="${BADGE_EXPR}"></span>
                  <i class="ph ph-caret-down text-[10px] opacity-80" aria-hidden="true"></i></button>
              </span></span>
          </template>
          <template x-for="k in groupable.filter((k) => !by.includes(k))" :key="'off-' + k">
            <span class="inline-flex shrink-0 items-stretch overflow-hidden rounded-full border border-base-300 bg-base-200/70 text-base-content/75">
              <button type="button" class="inline-flex shrink-0 cursor-pointer items-center gap-1 px-2.5 py-0.5 text-xs font-medium leading-5 hover:opacity-75 ${PILL}" :data-group-off="k"
                      :data-pill-drag="k" data-pill-from="add" :data-pill-scope="dragScope"
                      :data-facet-peek="k" :data-facet-peek-hint="by.length >= depth ? 'Tap to group by it in place of ' + facetLabel(by.at(-1)).toLowerCase() + '; ${OFF_DRAG}' : 'Tap to group by it; ${OFF_DRAG}'"
                      :aria-label="'Group by ' + facetLabel(k).toLowerCase()"
                      @click="toggleGroup(k)"><span x-text="facetLabel(k)"></span></button>
              <button x-show="${FILTERABLE_EXPR}" type="button" :data-facet-filter="k" :data-pill-scope="dragScope"
                      class="inline-flex cursor-pointer items-center gap-0.5 border-l border-base-300 px-1.5 text-[11px] leading-none hover:bg-base-300/60"
                      :class="${BADGE_EXPR} ? 'bg-warning/25 text-base-content font-semibold' : 'text-base-content/55'"
                      :data-title-tip="${FILTER_TIP_EXPR}"
                      :aria-label="'Filter ' + facetLabel(k).toLowerCase() + (${BADGE_EXPR} ? ' (' + ${BADGE_EXPR} + ')' : '')">
                <i x-show="${BADGE_EXPR}" class="ph-fill ph-funnel text-[10px] text-amber-600" aria-hidden="true"></i>
                <span x-show="${BADGE_EXPR}" class="font-mono tabular-nums" x-text="${BADGE_EXPR}"></span>
                <i class="ph ph-caret-down text-[10px] opacity-75" aria-hidden="true"></i></button>
            </span>
          </template>
        </div>`;

  // THE BREADCRUMB (owner, 2026-12-07): the grouping as one compact line at
  // the head of the list. Each level is a menu (swap or remove) and a drag
  // pill (drag out to remove); when facetFilterable(k) is true, active levels
  // carry a filter badge button, and filtered ungrouped facets stay visible
  // beside the crumbs as compact filter pills. The plus adds a level.
  const MENU = 'menu menu-sm absolute left-0 top-full z-30 mt-1 w-44 rounded-box border border-base-300 bg-base-100 p-1 shadow-lg';
  const crumbs = (o = {}) => `
        <div class="flex min-w-0 flex-none flex-wrap items-center gap-x-1 gap-y-0.5 rounded ${o.label ? '' : 'px-1'} text-sm text-base-content/60 data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10"
             data-slot="frame:group" ${o.slot || ''} ${o.at ? `data-at="${o.at}"` : ''} data-pill-zone="group" data-pill-slots :data-pill-scope="dragScope">
          ${o.label ? `<span class="flex w-24 shrink-0 items-center gap-1 text-xs font-medium uppercase tracking-wide text-base-content/50" data-crumb-label>
            <i class="ph ph-rows-plus-bottom text-sm" aria-hidden="true"></i><span>${o.label}</span></span>`
          : '<i class="ph ph-rows-plus-bottom shrink-0" aria-hidden="true" data-title-tip="Grouping"></i>'}
          <span x-show="!by.length" class="px-1 text-base-content/40" data-crumb-none>${o.label ? 'None' : 'Not grouped'}</span>
          <template x-for="(k, i) in by" :key="'crumb-' + k">
            <span class="relative flex shrink-0 items-center gap-1" data-pill-slot x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
              <i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <span class="inline-flex items-stretch overflow-hidden rounded hover:bg-base-200/70">
                <button type="button" class="flex cursor-pointer items-center gap-1 px-1.5 py-0.5 font-medium text-base-content hover:bg-base-200 ${PILL}" :data-crumb="k"
                        :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                        :data-facet-peek="k" data-facet-peek-hint="Tap to change; drag to reorder or remove; right-click to filter"
                        :aria-label="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap to change'"
                        @click="open = !open">
                  <i x-show="facetIcon(k)" class="ph text-xs" :class="facetIcon(k)" aria-hidden="true"></i><span x-text="facetLabel(k)"></span><i class="ph ph-caret-down text-xs text-base-content/40" aria-hidden="true"></i></button>
                <button x-show="${FILTERABLE_EXPR} && ${BADGE_EXPR}" type="button" :data-facet-filter="k" :data-pill-scope="dragScope"
                        class="inline-flex cursor-pointer items-center gap-0.5 rounded-r bg-warning/25 px-1.5 text-[11px] font-semibold text-base-content hover:bg-warning/40"
                        :data-title-tip="${FILTER_TIP_EXPR}"
                        :aria-label="'Filter ' + facetLabel(k).toLowerCase() + ' (' + ${BADGE_EXPR} + ')'">
                  <i class="ph-fill ph-funnel text-[10px] text-amber-600" aria-hidden="true"></i>
                  <span class="font-mono tabular-nums" x-text="${BADGE_EXPR}"></span></button>
              </span>
              <ul x-show="open" x-cloak class="${MENU}" :data-crumb-menu="k">
                <template x-for="o in groupable.filter((o) => o !== k)" :key="'swap-' + o">
                  <li><button type="button" :data-crumb-swap="o" @click="open = false; swapGroup(i, o)">
                    <i class="ph" :class="facetIcon(o) || 'ph-rows'" aria-hidden="true"></i><span x-text="facetLabel(o)"></span></button></li>
                </template>
                <li x-show="${FILTERABLE_EXPR}"><button type="button" :data-facet-filter="k" :data-pill-scope="dragScope" @click="open = false">
                  <i class="ph ph-funnel" aria-hidden="true"></i>Filter values…</button></li>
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
          <template x-for="fk in ${UNGROUPED_EXPR}" :key="'filt-' + fk">
            <button type="button" :data-facet-filter="fk" data-facet-filter-pill :data-pill-scope="dragScope"
                    :data-pill-drag="fk" data-pill-from="add" :data-facet-peek="fk"
                    class="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-amber-400/70 bg-warning/20 px-2 py-0.5 text-xs font-medium text-base-content hover:bg-warning/35 ${PILL}"
                    :aria-label="'Filtered by ' + facetLabel(fk).toLowerCase() + ' (' + (typeof facetBadge === 'function' ? facetBadge(fk) : '') + '): tap to edit'">
              <i class="ph-fill ph-funnel text-[10px] text-amber-600" aria-hidden="true"></i>
              <span x-text="facetLabel(fk)"></span>
              <span class="font-mono text-[11px] tabular-nums opacity-80" x-text="typeof facetBadge === 'function' ? facetBadge(fk) : ''"></span>
            </button>
          </template>
        </div>`;

  // THE VALUES PANEL (owner, 2026-12-08; interactive filtering 2026-12-22):
  // a pill's facet as its distinct values with counts. Hover opens a preview;
  // clicking the pill's filter badge/caret, right-clicking on desktop, or
  // holding in place on touch pins the panel open with checkboxes, All/None,
  // Reset (when a default pick exists), and an Only shortcut per value.
  const peekers = new Map();
  let pk = null, pkWire = null, pkTimer = 0, pkLeave = 0, pkFor = null, pkScope = '', pkKey = '', pkPinned = false;
  const escH = (t) => window.esc(String(t ?? ''));

  function peekOn(scope, fn) {
    peekers.set(scope, fn);
    return () => { if (peekers.get(scope) === fn) peekers.delete(scope); };
  }

  function unpeek() {
    clearTimeout(pkTimer);
    clearTimeout(pkLeave);
    pkFor = null; pkScope = ''; pkKey = ''; pkPinned = false;
    if (pk && !pk.hidden) pk.hidden = true;
  }

  function renderPeekContent(c, el, key) {
    const items = c.items || [], total = items.reduce((n, x) => n + (x.n || 0), 0);
    const filterable = !!c.filterable;
    const hasReset = filterable && c.defaultPick && c.pick !== c.defaultPick;
    const head = `<div class="flex flex-none items-center gap-1.5 px-3 pb-1 font-medium">`
      + (c.icon ? `<i class="ph ${escH(c.icon)} text-base-content/60" aria-hidden="true"></i>` : '')
      + `<span>${escH(c.title || key)}</span><span class="font-mono text-xs font-normal tabular-nums text-base-content/50">${items.length} ${items.length === 1 ? 'value' : 'values'} · ${total}</span>`
      + `</div>`;
    const actions = filterable
      ? `<div class="flex flex-none items-center gap-2.5 px-3 pb-1 text-xs">`
        + `<button type="button" data-facet-all class="link link-hover cursor-pointer text-base-content/70">All</button>`
        + `<button type="button" data-facet-none class="link link-hover cursor-pointer text-base-content/70">None</button>`
        + (hasReset ? `<button type="button" data-facet-reset class="link link-hover ml-auto cursor-pointer text-primary">Default</button>` : '')
        + `</div>`
      : '';
    const listHtml = `<ul class="min-h-0 flex-1 overflow-y-auto border-y border-base-200 py-0.5">` + items.map((x, idx) => {
      const checked = x.checked !== false;
      const body = x.html ?? escH(x.text);
      if (!filterable) {
        return `<li class="flex min-w-0 items-center gap-1.5 px-3 py-0.5" data-facet-value><span class="flex min-w-0 flex-1 items-center gap-1.5 truncate">${body}</span>`
          + `<span class="flex-none font-mono text-xs tabular-nums text-base-content/60">${x.n}</span></li>`;
      }
      const val = x.value ?? x.text ?? '';
      return `<li class="group flex min-w-0 items-center gap-1.5 px-2.5 py-0.5 hover:bg-base-200/60" data-facet-value="${escH(val)}">`
        + `<label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">`
        + `<input type="checkbox" class="checkbox checkbox-xs flex-none" data-facet-check="${idx}" ${checked ? 'checked' : ''}>`
        + `<span class="flex min-w-0 flex-1 items-center gap-1.5 truncate${checked ? '' : ' opacity-45 line-through'}">${body}</span>`
        + `</label>`
        + `<button type="button" data-facet-only="${idx}" class="hidden flex-none cursor-pointer rounded px-1 text-[11px] font-medium text-primary hover:bg-primary/10 group-hover:inline-flex focus:inline-flex">Only</button>`
        + `<span class="flex-none font-mono text-xs tabular-nums text-base-content/60">${x.n}</span></li>`;
    }).join('') + `</ul>`;
    const foot = el?.dataset?.facetPeekHint && !filterable
      ? `<p class="flex-none px-3 pt-1 text-xs leading-snug text-base-content/50">${escH(el.dataset.facetPeekHint)}</p>`
      : filterable ? `<p class="flex-none px-3 pt-1 text-xs leading-snug text-base-content/50">Untick to exclude; Only keeps one value</p>` : '';
    pk.setAttribute('aria-label', (c.title || key) + ' values');
    pk.dataset.facetPanel = key;
    const prevUl = pk.querySelector('ul'), scroll = prevUl ? prevUl.scrollTop : 0;
    pk.innerHTML = head + actions + listHtml + foot;
    const nextUl = pk.querySelector('ul');
    if (nextUl && scroll) nextUl.scrollTop = scroll;
    pk._facetCfg = c;
  }

  function refreshPeek() {
    if (!pk || pk.hidden || !pkScope || !pkKey) return;
    const fn = peekers.get(pkScope), c = fn && fn(pkKey);
    if (!c) return unpeek();
    renderPeekContent(c, pkFor, pkKey);
  }

  function ensurePk() {
    if (pk) return pk;
    pk = document.createElement('div');
    pk.setAttribute('role', 'dialog');
    pk.setAttribute('data-facet-panel', '');
    pk.className = 'fixed z-[2147482000] flex max-h-80 w-72 max-w-[calc(100vw-2rem)] flex-col rounded-box border border-base-300 bg-base-100 py-1.5 text-sm text-base-content shadow-lg';
    document.body.appendChild(pk);
    pkWire = window.PanelTip?.wire(pk, { onClose: unpeek, except: ['[data-facet-peek]', '[data-facet-filter]', '[data-facet-filter-pill]'], label: 'facet values' });
    pk.addEventListener('pointerenter', () => clearTimeout(pkLeave));
    pk.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse' || pkPinned) return;
      clearTimeout(pkLeave);
      pkLeave = setTimeout(() => { if (!pkPinned) unpeek(); }, 200);
    });
    pk.addEventListener('change', (e) => {
      const cb = e.target?.closest?.('[data-facet-check]');
      const c = pk._facetCfg;
      if (!cb || !c?.onToggle) return;
      const item = c.items?.[+cb.dataset.facetCheck];
      if (!item) return;
      pkPinned = true;
      c.onToggle(item.value ?? item.text ?? '');
      refreshPeek();
    });
    pk.addEventListener('click', (e) => {
      const c = pk._facetCfg;
      if (!c) return;
      const onlyBtn = e.target?.closest?.('[data-facet-only]');
      if (onlyBtn && c.onOnly) {
        const item = c.items?.[+onlyBtn.dataset.facetOnly];
        if (!item) return;
        pkPinned = true;
        c.onOnly(item.value ?? item.text ?? '');
        refreshPeek();
        return;
      }
      if (e.target?.closest?.('[data-facet-all]') && c.onAll) { pkPinned = true; c.onAll(); refreshPeek(); return; }
      if (e.target?.closest?.('[data-facet-none]') && c.onNone) { pkPinned = true; c.onNone(); refreshPeek(); return; }
      if (e.target?.closest?.('[data-facet-reset]') && c.onReset) { pkPinned = true; c.onReset(); refreshPeek(); }
    });
    return pk;
  }

  function peek(scope, key, el, opts = {}) {
    const fn = peekers.get(scope), c = fn && fn(key);
    if (!c || !el?.isConnected) return;
    clearTimeout(pkTimer);
    clearTimeout(pkLeave);
    ensurePk();
    pkScope = scope; pkKey = key; pkFor = el; pkPinned = !!opts.pinned;
    renderPeekContent(c, el, key);
    pk.hidden = false;
    if (window.PanelTip?.place) window.PanelTip.place(el, pk, { maxHeight: 320, gutter: 8, gap: 6, apply: true });
    else {
      const r = el.getBoundingClientRect();
      pk.style.left = Math.max(8, Math.min(window.innerWidth - pk.offsetWidth - 8, r.left)) + 'px';
      pk.style.top = r.bottom + 6 + 'px';
    }
  }

  if (typeof document !== 'undefined') {
    const mouse = (e) => e.pointerType === 'mouse';
    let pressed = false, lastPointerType = 'mouse';
    document.addEventListener('pointerdown', (e) => {
      pressed = true;
      lastPointerType = e.pointerType || 'mouse';
      if (e.target?.closest?.('[data-pill-drag]') && !e.target?.closest?.('[data-facet-filter]')) unpeek();
    }, true);
    window.addEventListener('pointerup', () => { pressed = false; }, true);
    window.addEventListener('pointercancel', () => { pressed = false; }, true);

    document.addEventListener('pointerover', (e) => {
      const el = mouse(e) && !e.buttons && e.target?.closest?.('[data-facet-peek]');
      if (!el || pkPinned || el === pkFor) return;
      clearTimeout(pkTimer);
      clearTimeout(pkLeave);
      pkTimer = setTimeout(() => {
        if (!pressed && !pkPinned && el.matches(':hover') && !document.querySelector('[data-pill-armed]')) {
          peek(el.dataset.pillScope || '', el.dataset.facetPeek, el, { pinned: false });
        }
      }, 140);
    });
    document.addEventListener('pointerout', (e) => {
      const el = mouse(e) && e.target?.closest?.('[data-facet-peek]');
      if (!el || el.contains(e.relatedTarget)) return;
      clearTimeout(pkTimer);
      if (!pkPinned && pk && !pk.hidden && !pk.contains(e.relatedTarget)) {
        clearTimeout(pkLeave);
        pkLeave = setTimeout(() => { if (!pkPinned) unpeek(); }, 200);
      }
    });
    // Click on a pill's filter badge/caret button toggles the pinned filter card.
    document.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-facet-filter]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const key = btn.dataset.facetFilter, scope = btn.dataset.pillScope || '';
      if (pk && !pk.hidden && pkPinned && pkScope === scope && pkKey === key) return unpeek();
      peek(scope, key, btn, { pinned: true });
    }, true);
    // Desktop right-click on any pill opens the pinned filter card.
    document.addEventListener('contextmenu', (e) => {
      if (lastPointerType === 'touch') return;
      const el = e.target?.closest?.('[data-facet-peek]');
      if (!el) return;
      e.preventDefault();
      peek(el.dataset.pillScope || '', el.dataset.facetPeek, el, { pinned: true });
    });
  }

  window.ListFacets = {
    NONE, DEPTH,
    parsePick, formatPick, isFiltered, isValueIncluded, toggleValue, excludeValue, onlyValue, filterSummary, readPick, stampPick,
    passes, filter, counts, facetCounts, values, place, group, toggle, read, stamp, drop, tag, swap,
    groupRow, crumbs, peekOn, peek, unpeek, HEAD, LABEL, PILL,
  };
})();
