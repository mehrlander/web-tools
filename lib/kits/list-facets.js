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

  const stamp = (keys, dflt = []) => (keys.join(',') === dflt.join(',') ? '' : keys.length ? keys.join(',') : 'none');

  window.ListFacets = { NONE, DEPTH, passes, filter, counts, group, toggle, read, stamp };
})();
