// kits/list-facets.js: one facet declaration a list draws both its filter
// pill rows and its grouping from (inquiry list-grouping-crz1pn, questions 1
// to 4 and 6, settled 2026-12-03 on the lead's recommendation). A view
// declares its facets once; filtering and grouping are two uses of the list.
//
// A facet: { key, label, value(row) -> string ('' reads as NONE),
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
//   ListFacets.toggle(keys, key)           -> keys without `key` if present; else with it
//                                             appended, the innermost level replaced once
//                                             DEPTH levels are in force
//   ListFacets.read(param, facets, dflt)   -> keys from an address value: absent reads as
//                                             the default, 'none' as flat
//   ListFacets.stamp(keys, dflt)           -> the address value, '' when keys are the default
//   ListFacets.drop(keys, d)               -> keys after a pill drop (kits/pill-drag.js's
//                                             { key, from, zone }): a filter row's label
//                                             ('row') or a Group row facet not in force
//                                             ('add') dropped on the list or the Group row
//                                             adds its facet; a level ('group') dropped
//                                             anywhere else takes it away; else keys
//   ListFacets.tag(keys, d, label)         -> kits/pill-drag.js's float tag for a pill over
//                                             a place: { text, away } for what a drop there
//                                             would do, or null for nothing; label(key) names
//                                             a facet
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
//   ListFacets.LABEL                       the attributes that make a filter row's label
//                                             a drag pill: add :data-pill-drag="<key>"
//
// The address form is `&group=program,lead`, outer level first, and
// `&group=none` for a flat list whose default groups.
(() => {
  const NONE = '-';
  const DEPTH = 2;
  const val = (f, r) => String(f.value(r) ?? '') || NONE;

  const passes = (r, f, picked) => !picked || val(f, r) === picked;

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
        const v = val(f, r);
        by.set(v, (by.get(v) || 0) + 1);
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
      const v = val(f, r);
      if (!by.has(v)) by.set(v, []);
      by.get(v).push(r);
    }
    return [...by.keys()].sort(cmp(f)).map((value) => {
      const rs = by.get(value);
      return { key, value, rows: rs, groups: rest.length ? group(rs, facets, rest) : null };
    });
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
    if (ADD.has(d.from) && IN.has(d.zone) && !keys.includes(d.key)) return toggle(keys, d.key);
    if (d.from === 'group' && !IN.has(d.zone) && keys.includes(d.key)) return keys.filter((k) => k !== d.key);
    return keys;
  }

  function tag(keys, d, label = (k) => k) {
    const next = drop(keys, d);
    if (next === keys) return null;
    const n = String(label(d.key)).toLowerCase();
    return next.length < keys.length ? { text: 'ungroup', away: true }
      : { text: keys.length >= DEPTH ? 'group by ' + n + ' in place of ' + String(label(keys.at(-1))).toLowerCase() : 'group by ' + n, away: false };
  }

  // A pill the kit drags: select-none and no callout, so a long press lifts
  // it rather than selecting its text or opening the browser's menu.
  const LABEL = 'data-pill-from="row" :data-pill-scope="dragScope"';
  const PILL = 'select-none [-webkit-touch-callout:none]';

  // THE GROUP ROW (inquiry list-grouping-crz1pn), one markup for every list:
  // the levels in force, outer first, each a removable label (tap, or drag it
  // out of the list), then the facets that can be added, each a plain label
  // that groups on a tap or when dragged into the list. The row is a drop
  // zone too, so a filter row's label dropped on it groups.
  const groupRow = (o = {}) => `
        <div class="flex min-w-0 flex-none items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap rounded data-[pill-armed]:outline-2 data-[pill-armed]:outline-dashed data-[pill-armed]:-outline-offset-1 data-[pill-armed]:outline-[color-mix(in_oklab,var(--color-primary)_55%,transparent)] data-[pill-over]:outline-solid data-[pill-over]:outline-[var(--color-primary)] data-[pill-over]:bg-primary/10"
             data-slot="frame:group" ${o.slot || ''} data-pill-zone="group" :data-pill-scope="dragScope">
          <span class="flex ${o.label || ''} shrink-0 items-center gap-1 text-sm text-base-content/60"><i class="ph ph-rows" aria-hidden="true"></i>Group</span>
          <template x-for="(k, i) in by" :key="'on-' + k">
            <span class="flex shrink-0 items-center gap-2"><i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <button type="button" class="badge badge-primary cursor-pointer gap-1 hover:opacity-75 ${PILL}" :data-group-on="k"
                      :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                      :data-title-tip="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap or drag out to ungroup'"
                      @click="toggleGroup(k)">
                <i x-show="facetIcon(k)" class="ph text-xs" :class="facetIcon(k)" aria-hidden="true"></i><span x-text="facetLabel(k)"></span><i class="ph ph-x text-xs" aria-hidden="true"></i></button></span>
          </template>
          <template x-for="k in groupable.filter((k) => !by.includes(k))" :key="'off-' + k">
            <button type="button" class="badge badge-ghost shrink-0 cursor-pointer text-base-content/60 hover:opacity-75 ${PILL}" :data-group-off="k"
                    :data-pill-drag="k" data-pill-from="add" :data-pill-scope="dragScope"
                    :data-title-tip="(by.length >= depth ? 'Group by ' + facetLabel(k).toLowerCase() + ' in place of ' + facetLabel(by.at(-1)).toLowerCase() : 'Group by ' + facetLabel(k).toLowerCase()) + ': tap, or drag into the list'"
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
             data-slot="frame:group" ${o.slot || ''} data-pill-zone="group" :data-pill-scope="dragScope">
          ${o.label ? `<span class="flex w-24 shrink-0 items-center gap-1 text-xs font-medium uppercase tracking-wide text-base-content/50" data-crumb-label>
            <i class="ph ph-rows-plus-bottom text-sm" aria-hidden="true"></i><span>${o.label}</span></span>`
          : '<i class="ph ph-rows-plus-bottom shrink-0" aria-hidden="true" data-title-tip="Grouping"></i>'}
          <span x-show="!by.length" class="px-1 text-base-content/40" data-crumb-none>${o.label ? 'None' : 'Not grouped'}</span>
          <template x-for="(k, i) in by" :key="'crumb-' + k">
            <span class="relative flex shrink-0 items-center gap-1" x-data="{ open: false }" @click.outside="open = false" @keydown.escape="open = false">
              <i x-show="i" class="ph ph-caret-right text-xs text-base-content/40" aria-hidden="true"></i>
              <button type="button" class="flex cursor-pointer items-center gap-1 rounded px-1 font-medium text-base-content hover:bg-base-200 ${PILL}" :data-crumb="k"
                      :data-pill-drag="k" data-pill-from="group" :data-pill-scope="dragScope"
                      :data-title-tip="'Grouped by ' + facetLabel(k).toLowerCase() + ': tap to change, or drag out to remove'"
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
                <i class="ph ph-hand-grabbing" aria-hidden="true"></i>or drag a row's label here</p></li>
            </ul>
          </span>
        </div>`;

  window.ListFacets = { NONE, DEPTH, passes, filter, counts, group, toggle, read, stamp, drop, tag, swap, groupRow, crumbs, LABEL, PILL };
})();
