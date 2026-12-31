// record-deck.js: a table's records, read one at a time.
//
// A grid is for SCANNING. Thirty columns wide and four hundred rows deep, it
// answers "which row" superbly and "what does this row say" not at all: on a
// phone the answer is off the right edge, and on a desktop it is a horizontal
// scroll with the identifying column long gone. This is the other half, and it
// is the same split kits/file-deck.js makes between the Files pane and the file
// deck. One record per slide, every field on screen, in the house swipe deck
// (kits/swipe-deck.js).
//
//   recordDeck.open({ rows, columns, start, title, … })  -> the deck handle
//   recordDeck.fromGrid(tabulatorTable, { … })           -> the deck handle
//
// GENERIC BY CONSTRUCTION, because the collections it has to serve have nothing
// in common but their shape. The budget-drs data explorer alone holds 100
// tables whose widths run 1, median 6, to 90 columns, so a format tuned for a
// six-column table is wrong for a third of them and a format tuned for ninety
// is absurd for the rest. What survives that range is a field list that gets
// out of the way: no fixed column count, no truncation, and the one dimension
// that actually varies (how many fields are empty) handled explicitly rather
// than by hoping.
//
// open() options:
//   rows       [{}], the records. Plain objects; nothing else is assumed.
//   columns    [{ field, title?, num? }], optional. Derived from the rows when
//              absent (see deriveColumns), which is what makes a bare CSV or a
//              JSON array work with no configuration at all.
//   start      index to open on, so "read from here" lands on the right record
//   titleField which field is the card's headline. Defaults to the first
//              non-numeric column, since that is nearly always the name of the
//              thing: `vendor`, `agency`, `path`, `title`.
//   titleFields the fields that can name a record, best first: each slide is
//              headed by the first one it fills. `titleField` alone is a list of one.
//   describe   (field) => string | null, an optional per-column note rendered
//              under its label. The hook exists because SOME hosts know what
//              their columns mean (budget-drs carries a column dictionary at
//              data/design/lineage/columns.csv) and most do not, and a kit that
//              REQUIRED the knowledge would be unusable everywhere else.
//   title, subtitle, icon, parent, onClose, announceEmpty
//              as swipe-deck's, with `parent` drilling one level down.
//
// WHAT IS NOT HERE, deliberately: any way of getting in. The affordance is
// swipeDeck.entry() and it belongs to the host, because only the host knows
// where its own chrome has room and whether the reader has anything to read
// yet. A surface may also add a gesture of its own (a row tap), and that stays
// the surface's call rather than a convention this kit imposes.
//
// Requires kits/swipe-deck.js. No Alpine, no gh, no Tabulator: fromGrid reads a
// Tabulator table when handed one, and the kit works identically with none.
(() => {
  const need = () => {
    if (!window.swipeDeck) throw new Error('record-deck: load kits/swipe-deck.js first');
    return window.swipeDeck;
  };
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k) el.append(k);
    return el;
  };

  // Empty is four things and they all render as nothing, so they are one thing
  // here. Zero is NOT among them: `0` in an amount column is a fact, and a
  // format that hides it would be lying about the record on exactly the rows
  // where the reader is looking for it.
  const isEmpty = (v) => v == null || (typeof v === 'string' && v.trim() === '');

  // A value as text, and the rule is that the record shows what it holds.
  // No thousands separators, no date parsing, no unit guessing: `2023` in an
  // id column must not come back as `2,023`, and a kit with no idea what a
  // column MEANS cannot tell that column from an amount. Formatting is the
  // host's job, through the columns it passes.
  const asText = (v) => {
    if (v == null) return '';
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch { return String(v); } }
    return String(v);
  };

  // Columns from the rows themselves, when the caller has none to give.
  //
  // The union of keys rather than the first row's, in first-seen order: a JSON
  // array of records is routinely ragged, and reading only row 0 silently drops
  // every field that happens to be absent from it. Sampled rather than
  // exhaustive because a 200k-row payload should not cost a full scan to open a
  // deck, and a field that appears in none of the first 500 rows is not the one
  // the reader opened this for.
  const SAMPLE = 500;
  const deriveColumns = (rows) => {
    const seen = new Map();
    for (const row of rows.slice(0, SAMPLE)) {
      if (!row || typeof row !== 'object') continue;
      for (const k of Object.keys(row)) if (!seen.has(k)) seen.set(k, { field: k, title: k, num: true });
    }
    // `num` starts true and is disproved, so a column with no non-empty value
    // in the sample stays right-aligned rather than being called text on no
    // evidence. One non-numeric value settles it.
    for (const row of rows.slice(0, SAMPLE)) {
      if (!row || typeof row !== 'object') continue;
      for (const [k, col] of seen) {
        if (!col.num) continue;
        const v = row[k];
        if (isEmpty(v)) continue;
        if (typeof v === 'number') continue;
        if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) continue;
        col.num = false;
      }
    }
    return [...seen.values()];
  };

  // The headline: which field names the thing.
  //
  // The obvious rule, "the first non-numeric column", is wrong on real tables
  // and was measured wrong on the first one it met. budget-drs's master budget
  // lines opens `biennium, stage, session_year, section, item_number,
  // item_title, …`, so every one of 100 records was headlined "2015-17" and the
  // deck's header, which follows the reader, said the same thing on every
  // swipe. The identifying column was six along.
  //
  // What separates them is not position, it is CARDINALITY: a column that says
  // the same thing on every record cannot be the record's name, and the one
  // that names the thing is the one that varies. So the pick is the non-numeric
  // column with the most distinct values in the sample, ties going leftmost,
  // which keeps the obvious answer where the obvious answer is right (a vendor
  // ledger leads with `vendor`) and skips the constant prefixes where it is not.
  //
  // Numeric columns stay out of the running whatever their cardinality, since a
  // perfectly distinct id is the one thing a reader cannot recognise a record
  // by. `titleField` overrides all of it for a host that simply knows.
  const pickTitleField = (columns, rows) => {
    const text = columns.filter(c => !c.num);
    if (!text.length) return (columns[0] || {}).field;
    let best = text[0], bestN = -1;
    for (const c of text) {
      const seen = new Set();
      for (const row of rows.slice(0, SAMPLE)) {
        const v = row?.[c.field];
        if (!isEmpty(v)) seen.add(asText(v));
      }
      if (seen.size > bestN) { best = c; bestN = seen.size; }
    }
    return best.field;
  };

  const headField = (row, fields) => fields.find(f => !isEmpty(row?.[f]));
  const headlineOf = (row, fields, i) => {
    const f = headField(row, fields);
    return f ? asText(row[f]) : `Record ${i + 1}`;
  };

  const wireCopy = (el, text) => {
    if (!text) return;
    el.classList.add('cursor-pointer');
    el.setAttribute('data-title-tip', 'Tap to copy this value');
    el.addEventListener('click', async () => {
      const ok = await window.copy.text(text);
      const flag = h('span', { class: 'ml-2 align-middle text-xs ' + (ok ? 'text-success' : 'text-error'), text: ok ? 'copied' : 'not copied' });
      el.append(flag);
      setTimeout(() => flag.remove(), 1200);
    });
  };

  // One field. Label above value on a phone, beside it from sm up.
  //
  // `break-words` and `min-w-0` on both halves are the load-bearing part, and
  // the reason is in swipe-deck's own note: a slide must be exactly one track
  // width or every index past it is wrong. A 400-character note or an unbroken
  // URL in one cell is all it takes, so nothing here may set its own width.
  const fieldRow = (col, value, describe) => {
    const text = asText(value);
    const note = describe ? describe(col.field) : null;
    const dt = h('dt', { class: 'min-w-0 break-words text-[11px] uppercase tracking-wider text-base-content/40' },
      h('span', { text: col.title ?? col.field }),
      note ? h('span', { class: 'mt-0.5 block normal-case tracking-normal text-base-content/70', text: note }) : null);
    // A web address opens, as it does in the grid; every other value copies on a tap.
    const link = /^https?:\/\/\S+$/.test(text)
      ? h('a', { class: 'link link-primary', href: text, target: '_blank', rel: 'noopener', text: text.replace(/^https?:\/\//, '') }) : null;
    const dd = h('dd', {
      // Mono and tabular for a number, but NOT right-aligned. Right alignment
      // earns its keep in a table, where a column of numbers stacks and the
      // decimal points line up; a card shows one value per field, so aligning
      // it to the far edge only pushes it away from the label it belongs to.
      // Measured at 1100px, where the gutter is around 480px wide and `606.88`
      // sat at the opposite end of the card from AMOUNT.
      class: 'min-w-0 break-words text-[15px] leading-snug '
        + (col.num ? 'font-mono tabular-nums' : ''),
      text: link ? null : text || '—',
    }, link);
    if (text && !link) wireCopy(dd, text);
    return h('div', { class: 'grid grid-cols-1 gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]' },
      dt, dd);
  };

  // The shape of a card, read once from the table's columns, so a field keeps
  // its place on every card:
  //   name    the field that names the record; `code`, a short unique one beside it
  //   path    short repeated categories, each inside the one before it
  //   tags    the other short repeated categories
  //   facts   the short values, with the width their values usually need
  //   prose   what runs to sentences, each on its own line
  const NAMELY = /(^|[_\s])(title|name|label|subject|heading)$/i, CODELY = /(^|[_\s])(id|key|code|number|no|slug|ref)$/i;
  function shape(rows, columns, titleField) {
    const some = rows.length > SAMPLE ? rows.filter((_, i) => i % Math.ceil(rows.length / SAMPLE) === 0) : rows;
    const n = some.length || 1;
    const cols = columns.map((c) => {
      const all = some.map((r) => asText(r?.[c.field]).trim()), vals = all.filter(Boolean);
      const lens = vals.map((v) => v.length).sort((a, b) => a - b), at = (q) => lens[Math.min(lens.length - 1, Math.floor(q * lens.length))] || 0;
      return { ...c, num: vals.length > 0 && vals.every((v) => /^[-+$(]*[\d,]*\.?\d+[%)]?$/.test(v)), all, many: vals.some((v) => /;/.test(v)) && vals.every((v) => v.split(/;\s*/).every((x) => x.length <= 70)), fill: vals.length / n, distinct: new Set(vals).size, vals: vals.length, mid: at(.5), wide: at(.85) };
    });
    const unique = (c) => c.vals > 1 && c.distinct >= c.vals * .95;
    const fold = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const named = cols.find((c) => c.field === titleField)
      || cols.filter((c) => !c.num && c.fill > .8 && c.mid && c.mid <= 80 && c.distinct > n / 3)
        .sort((a, b) => NAMELY.test(b.field) - NAMELY.test(a.field) || CODELY.test(a.field) - CODELY.test(b.field) || b.distinct - a.distinct)[0];
    const code = cols.find((c) => c !== named && CODELY.test(c.field) && unique(c) && c.wide <= 24 && c.fill > .8);
    const rest = cols.filter((c) => c !== named && c !== code && c.vals);
    const lists = rest.filter((c) => c.many), prose = rest.filter((c) => !c.num && !c.many && c.wide > 60);
    const cats = rest.filter((c) => !prose.includes(c) && !c.many && !c.num && c.wide <= 28 && c.distinct <= 24 && c.vals > c.distinct * 1.5 && !/^-?[\d.,$%]+$/.test(c.all.find(Boolean)));
    // a holds b: every value of b sits under one value of a, and a is the coarser.
    const holds = (a, b) => {
      if (a.distinct < 2 || a.distinct >= b.distinct || b.vals < b.distinct * 1.5) return false;
      const up = new Map(); return b.all.every((v, i) => { if (!v) return true; if (!up.has(v)) up.set(v, a.all[i]); return up.get(v) === a.all[i] && !!a.all[i]; });
    };
    let path = [];
    for (const top of cats) {
      const line = [top];
      for (;;) { const next = cats.filter((c) => !line.includes(c) && holds(line.at(-1), c)).sort((x, y) => x.distinct - y.distinct)[0]; if (!next) break; line.push(next); }
      if (line.length > path.length) path = line;
    }
    if (path.length < 2) path = [];
    const tags = cats.filter((c) => !path.includes(c)), facts = rest.filter((c) => !prose.includes(c) && !c.many && !cats.includes(c));
    return { name: named?.field, code: code?.field, path, tags, facts, prose, lists, cols };
  }

  // SKETCHES, for the owner to compare: `layout` picks one.
  const say = (t) => String(t).replace(/_+/g, ' ').trim();
  const MONEY = /amount|cost|value|dollar|total|price|balance|spend|paid|budget|revenue/i;
  const figure = (c, v) => { const t = asText(v), x = Number(t.replace(/[$,]/g, '')); return c.num && t && Number.isFinite(x) && MONEY.test(c.field) && !CODELY.test(c.field) ? x.toLocaleString(undefined, { maximumFractionDigits: 2 }) : t; };
  // Neighbors whose names share their first or last word: a family.
  const words = (c) => c.field.toLowerCase().split(/[_\s-]+/).filter(Boolean);
  function families(list) {
    const out = [];
    for (let i = 0; i < list.length;) {
      let best = null;
      for (const end of [0, -1]) {
        const stem = words(list[i]).at(end); let j = i + 1;
        while (j < list.length && words(list[j]).at(end) === stem) j++;
        if (j - i > 1 && stem.length > 2 && (!best || j - i > best.n)) best = { stem, end, n: j - i };
      }
      const n = best ? best.n : 1, set = list.slice(i, i + n);
      out.push(best ? { stem: best.stem, cols: set, sub: (c) => { const w = words(c); return (best.end ? w.slice(0, -1) : w.slice(1)).join(' '); } } : { cols: set });
      i += n;
    }
    return out;
  }
  const LAB = 'text-[13px] leading-5 font-medium text-base-content/75', VAL = 'text-base leading-6 text-base-content break-words min-w-0';
  const valueOf = (c, v, cls = '') => {
    const text = figure(c, v);
    if (/^https?:\/\/\S+$/.test(text)) return h('a', { class: `link link-primary ${VAL} ${cls}`, href: text, target: '_blank', rel: 'noopener', text: text.replace(/^https?:\/\//, '') });
    const el = h('dd', { class: `${VAL} ${c.num ? 'tabular-nums' : ''} ${cls}`, text: text || '–' }); wireCopy(el, text); return el;
  };
  const YES = /^(yes|true|y)$/i, NO = /^(no|false|n)$/i;
  function sketch(slide, row, i, o, kind) {
    const S = o.shape, v = (c) => row?.[c.field], has = (c) => !isEmpty(v(c));
    const cols = o.columns.map((c) => S.cols.find((x) => x.field === c.field)).filter(Boolean);
    const col = (f) => cols.find((c) => c.field === f);
    const rem = (n) => 2.5 * n + .75 * (n - 1);
    const span = (c) => [1, 2, 3, 4, 5, 6].find((n) => rem(n) >= Math.max(c.wide * .54, say(c.title).length * .43)) || 6;
    const cell = (c) => h('div', { class: 'min-w-0', style: `grid-column: span ${span(c)}` }, h('dt', { class: LAB + ' truncate', text: say(c.title) }), valueOf(c, v(c), 'line-clamp-2'));
    const items = (c) => h('div', { class: 'min-w-0' }, h('dt', { class: LAB, text: say(c.title) }), h('dd', { class: 'min-w-0' }, h('ul', { class: 'grid gap-x-4 grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))]' },
      ...asText(v(c)).split(/;\s*/).filter(Boolean).map((x) => { const cutAt = x.lastIndexOf('/') + 1; return h('li', { class: 'text-base leading-6 break-words min-w-0' }, cutAt ? h('span', { class: 'text-base-content/60', text: x.slice(0, cutAt) }) : null, h('span', { text: x.slice(cutAt) })); }))));
    const block = (c) => S.lists.includes(c) ? items(c) : h('div', { class: 'min-w-0' }, h('dt', { class: LAB, text: say(c.title) }), valueOf(c, v(c)));
    const grid = (list) => list.length ? h('dl', { class: 'grid gap-x-3 gap-y-3 grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))]' }, ...list.map(cell)) : null;
    const proseGrid = (list) => list.length ? h('dl', { class: 'grid gap-x-8 gap-y-4 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]' }, ...list.map(block)) : null;
    const none = (list) => { const e = list.filter((c) => !has(c)); return e.length ? h('p', { class: 'text-sm text-base-content/70 break-words' }, h('span', { class: 'font-medium', text: 'Blank ' }), e.map((c) => say(c.title)).join(', ')) : null; };
    const keep = (c) => has(c) || c.fill >= .5;
    let parts;
    if (kind === 'A') parts = [h('dl', { class: 'flex flex-col divide-y divide-base-200 -my-1.5' }, ...cols.filter(has).map((c) => h('div', { class: 'grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 py-1.5' }, h('dt', { class: 'text-sm leading-6 font-semibold text-base-content/80 break-words', text: say(c.title) }), valueOf(c, v(c))))), none(cols)];
    else if (kind === 'B') { const long = cols.filter((c) => S.prose.includes(c) || S.lists.includes(c)), short = cols.filter((c) => !long.includes(c)); parts = [grid(short.filter(keep)), proseGrid(long.filter(has)), none([...short.filter((c) => !keep(c)), ...long])]; }
    else {
      const name = col(S.name), code = S.code && col(S.code), fold = (x) => asText(x).toLowerCase().replace(/[^a-z0-9]+/g, '');
      const repeats = (c) => name && has(c) && fold(v(c)) === fold(v(name));
      const path = kind === 'D' ? S.path : [], tags = [...S.path.filter((c) => !path.includes(c)), ...S.tags];
      const flag = (c) => { const x = asText(v(c)).trim(); return YES.test(x) ? 1 : NO.test(x) ? -1 : 0; };
      const chip = (c) => { const f = flag(c); return f ? h('span', { class: `inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm ${f > 0 ? 'border-primary/50 bg-primary/15 font-medium' : 'border-base-300 text-base-content/70'}` }, h('i', { class: `ph ${f > 0 ? 'ph-check' : 'ph-x'}` }), say(c.title))
        : h('span', { class: 'inline-flex items-baseline gap-1.5 rounded-full border border-base-300 bg-base-200/70 px-2.5 py-0.5 text-sm min-w-0' }, kind === 'D' ? null : h('span', { class: 'text-base-content/75', text: say(c.title) }), h('span', { class: 'font-semibold truncate', text: asText(v(c)) })); };
      const kin = families(cols.filter((c) => !S.prose.includes(c) && !S.lists.includes(c) && c !== name)).filter((g) => g.stem);
      const inKin = new Set(kin.flatMap((g) => g.cols));
      const line = h('div', { class: 'flex flex-wrap items-center gap-1.5' },
        path.some(has) ? h('span', { class: 'flex flex-wrap items-center gap-1 text-base font-semibold mr-1' }, ...path.filter(has).flatMap((c, k) => [k ? h('i', { class: 'ph ph-caret-right text-sm opacity-60' }) : null, h('span', { text: asText(v(c)) })])) : null,
        code && has(code) && !repeats(code) ? h('span', { class: 'font-mono text-sm rounded bg-base-200 px-1.5 py-0.5', text: asText(v(code)) }) : null,
        ...tags.filter(has).filter((c) => !repeats(c) && !inKin.has(c)).map(chip));
      const family = (g) => { const live = g.cols.filter(has).sort((a, b) => !g.sub(b) - !g.sub(a)); if (!live.length) return null;
        const nums = live.every((c) => c.num && MONEY.test(c.field));
        return h('div', { class: 'min-w-0' }, h('dt', { class: LAB, text: g.stem }), nums
          ? h('dd', { class: 'flex flex-wrap gap-x-5 gap-y-1' }, ...live.map((c) => { const z = !Number(asText(v(c))); return h('span', { class: `inline-flex items-baseline gap-1.5 text-base leading-6 tabular-nums ${z ? 'text-base-content/60' : 'font-semibold'}` }, h('span', { class: 'text-[13px] font-normal text-base-content/75', text: g.sub(c) }), h('span', { text: figure(c, v(c)) })); }))
          : h('dd', { class: 'flex flex-wrap items-baseline gap-x-4' }, ...live.map((c) => h('span', { class: 'inline-flex items-baseline gap-1.5 min-w-0 text-base leading-6' }, g.sub(c) ? h('span', { class: 'text-[13px] text-base-content/75 shrink-0', text: g.sub(c) }) : null, h('span', { class: `min-w-0 break-words ${g.sub(c) ? '' : 'font-semibold'}`, text: asText(v(c)) }))))); };
      const facts = S.facts.filter((c) => !repeats(c) && !inKin.has(c)), lead = [...S.prose, ...S.lists].filter(has);
      const long = name && asText(v(name)).length > 34;
      parts = [long ? h('h3', { class: 'text-lg leading-6 font-semibold break-words @min-[40rem]:hidden', text: asText(v(name)) }) : null, line.childNodes.length ? line : null, kin.length ? h('dl', { class: 'grid gap-x-8 gap-y-3 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))]' }, ...kin.map(family)) : null, grid(facts.filter(keep)), proseGrid(lead), none(cols.filter((c) => inKin.has(c) || !(facts.includes(c) && keep(c))))];
    }
    slide.replaceChildren(h('div', { class: '@container' }, h('div', { class: 'flex flex-col gap-4' }, ...parts.filter(Boolean))));
  }

  // A whole record.
  //
  // THE EMPTY FIELDS ARE THE WIDE CASE'S WHOLE PROBLEM. A 90-column fact table
  // is mostly blank on any given row, and printing every blank turns the one
  // format that was supposed to make a wide record readable into ninety lines
  // of nothing. Hiding them silently is the other failure: the reader cannot
  // tell a field that is empty from a field the format dropped. So their names
  // close the slide in one run of text.
  // `headline: false` is for a host whose own head row names the record: the
  // naming field is then a row among the others, since that head may cut it short.
  const renderRecord = (slide, row, i, o, { headline = true } = {}) => {
    if (o.shape) return sketch(slide, row, i, o, o.layout);
    const columns = o.columns;
    const filled = [], empty = [], named = headline ? headField(row, o.titleFields) : null;
    // The field in the headline is not said again: its name and note stand by it.
    for (const c of columns) {
      if (c.field === named) continue;
      (isEmpty(row?.[c.field]) ? empty : filled).push(c);
    }

    const note = named && o.describe ? o.describe(named) : null;
    const list = h('dl', { class: '' },
      ...filled.map(c => fieldRow(c, row?.[c.field], o.describe)));

    const head = !headline ? null : h('div', { class: 'pb-3' },
      named
        ? h('p', { class: 'text-[11px] uppercase tracking-wider text-base-content/60', text: columns.find(c => c.field === named)?.title }) : null,
      h('h2', { class: 'break-words text-lg font-semibold leading-snug',
                text: headlineOf(row, o.titleFields, i) }),
      note ? h('p', { class: 'mt-0.5 text-[11px] text-base-content/70', text: note }) : null);

    slide.replaceChildren(...[head, list].filter(Boolean));

    if (!empty.length) return;
    slide.append(h('p', { class: 'mt-3 break-words text-sm text-base-content/70',
      text: 'Empty: ' + empty.map(c => c.title || c.field).join(', ') }));
  };

  // What every card of one table shares: its columns, the fields that name a
  // record, and name(row, i), the name itself.
  function plan(rows, given, o = {}) {
    const columns = (given && given.length ? given : deriveColumns(rows))
      .map(c => ({ field: c.field, title: c.title ?? c.field, num: !!c.num }));
    const titleFields = o.titleFields?.length ? o.titleFields : [o.titleField || pickTitleField(columns, rows)];
    const S = o.layout ? shape(rows, columns, o.titleField) : null;
    if (S?.name && /[CD]/.test(o.layout)) titleFields.splice(0, titleFields.length, S.name);
    return { shape: S, layout: o.layout, columns, titleFields, describe: o.describe, name: (row, i) => headlineOf(row, titleFields, i) };
  }

  function open(o = {}) {
    const sd = need();
    const rows = Array.isArray(o.rows) ? o.rows : [];
    if (!rows.length) return null;
    const opts = plan(rows, o.columns, o), columns = opts.columns;
    const start = Math.max(0, Math.min(o.start || 0, rows.length - 1));
    const sub = (i) => headlineOf(rows[i], opts.titleFields, i);

    // Copy the record the reader is ON, which is the one thing the deck's own
    // chrome knows and no caller can. swipe-deck hands an action the core
    // handle for exactly this.
    const actions = [{
      icon: 'ph-copy', title: 'Copy this record for a spreadsheet',
      onClick: async (deck, btn) => {
        const row = rows[deck.active()], icon = btn.firstElementChild;
        if (!row) return;
        const ok = await window.copy.text([columns.map(c => c.title), columns.map(c => asText(row[c.field]))]
          .map(line => line.map(v => String(v).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n'));
        icon.className = `ph ${ok ? 'ph-check text-success' : 'ph-warning-circle text-error'} text-base`;
        setTimeout(() => { icon.className = 'ph ph-copy text-base'; }, 1200);
      },
    }];

    const shared = {
      count: rows.length, start,
      title: o.title || 'Records',
      subtitle: o.subtitle != null ? o.subtitle : sub(start),
      icon: o.icon || 'ph-rows',
      // The contents, which for a record deck is the headline column read down
      // the whole set at once, where the header shows it one record at a time.
      // A grid opened at three hundred rows is past the size where the footer's
      // pager says anything, and the labels cost nothing: `sub` is already
      // computed for the header on every slide.
      index: (i) => ({ title: sub(i) }),
      actions,
      render: (i, slide) => renderRecord(slide, rows[i], i, opts),
      onClose: o.onClose,
    };
    const handle = o.parent ? sd.drill(o.parent, shared) : sd.open(shared);
    // The header follows the reader, the way the file deck's does: it names the
    // record you are on, not the one you came in at.
    handle.deck.onSlide(i => handle.setSubtitle(o.subtitle != null ? o.subtitle : sub(i)));
    return handle;
  }

  // The Tabulator adapter, and the one thing it gets right that a caller
  // passing `table.getData()` would not: it reads the ACTIVE rows, which is the
  // set after the reader's header filters and in their sort order. A grid
  // filtered to three search hits should open a deck of three records, not of
  // the four hundred behind them. `getRows('active')` is that set.
  //
  // On close it scrolls the grid to the record the reader left on, so the deck
  // is a place they went and came back from rather than a detour that loses
  // their place.
  function gridRecords(table) {
    const comps = table.getRows('active');
    const rows = comps.map(r => r.getData());
    const columns = table.getColumns()
      .filter(c => c.getField && c.getField() && (!c.isVisible || c.isVisible()))
      .map(c => {
        const def = c.getDefinition() || {};
        // Tabulator renders its title as HTML; the deck renders plain text.
        // Read the title already on screen instead of decoding a definition
        // again. An explicitly blank title stays blank, even though Tabulator
        // draws a non-breaking-space placeholder inside its header.
        const label = c.getElement?.()?.querySelector('.tabulator-col-title');
        const title = def.title === '' ? ''
          : label?.querySelector('.tabulator-title-editor')?.value
            ?? label?.textContent ?? def.title ?? c.getField();
        return { field: c.getField(), title,
                 num: def.sorter === 'number' || def.hozAlign === 'right' };
      });
    return { comps, rows, columns };
  }

  function fromGrid(table, o = {}) {
    if (!table || typeof table.getRows !== 'function') return null;
    const { comps, rows, columns } = gridRecords(table);
    if (!rows.length) return null;
    let start = o.start || 0;
    if (o.startRow != null) {
      const i = rows.indexOf(o.startRow);
      if (i >= 0) start = i;
    }
    const handle = open({
      ...o, rows, columns: columns.length ? columns : undefined, start,
      onClose: () => {
        let i = start;
        try {
          i = handle.deck.active();   // where the reader is as the deck closes
          if (comps[i]) table.scrollToRow(comps[i], 'center', false).catch(() => {});
        } catch { /* a grid destroyed while the deck was open */ }
        o.onClose?.(i);
      },
    });
    return handle;
  }

  // plan, gridRecords and card(el, row, i, plan, { headline }) draw one record
  // outside the deck: kits/grid-detail.js does.
  window.recordDeck = { open, fromGrid, deriveColumns, plan, gridRecords, card: renderRecord };
})();
