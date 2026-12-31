// kits/limit-rates.js — Claude's weekly limit beside the tokens that used it:
// tokens to API dollars to percent of the week, for the Token usage view's
// percent unit and its Weekly limit tab.
//
//   LimitRates.fold(file, { since }) -> { periods, weeks, rows, per }, where
//                                       per(model, t) is the dollars of that model
//                                       that used 1% of a week at time t
//   LimitRates.priced(model, tokens)         one model's tokens and dollars
//   LimitRates.html(r, { pick, live, links })   the pane, a string
//
// The file is web-tools-private's sessions/limit/stretches.json (schema
// limit/1, sessions/tools/limit_stretches.py): readings of the limit, and the
// tokens by model between each two. It holds no dollars and no rates.
//
//   dollars   those tokens at kits/session-usage.js's API list prices
//   rate      dollars per point, a point being 1% of the week. Anthropic
//             publishes none, so each period's two rates (Fable's, and every
//             other model's) are the least-squares fit of points on dollars
//             over its closed stretches. A stretch marked `apart` is left out.
//             A period with too little Fable to fit takes the ratio between
//             the two from the period that has most, and says so.
//   estimate  a stretch's dollars over its period's rates, to hold against
//             the points the limit moved
//
// Pure: no network, no DOM.
(function () {
  const KINDS = ['read', 'fresh', 'output'];
  const GROUPS = ['fable', 'other'];
  // Dollars of Fable a period needs before a rate is fitted to them.
  const ENOUGH = 200;
  const num = (v) => (Number.isFinite(v) ? v : 0);
  const time = (iso) => { const t = Date.parse(iso || ''); return Number.isNaN(t) ? null : t; };
  const family = (model) => (/^claude-([a-z]+)/.exec(model) || [, model])[1];

  // One model's tokens and dollars in the three kinds the worksheet shows:
  // read from the cache, fresh (written to the cache, or sent outside it),
  // and output. Null where the price table lacks the model.
  function priced(model, t) {
    const U = window.SessionUsage, p = U.PRICES[model];
    if (!p) return null;
    const n = { read: num(t.read), fresh: num(t.input) + num(t.w1) + num(t.w5), output: num(t.output) };
    const d = { read: n.read * p.cacheRead / 1e6, output: n.output * p.output / 1e6,
                fresh: (num(t.input) + num(t.w1) * U.WRITE_1H + num(t.w5) * U.WRITE_5M) * p.input / 1e6 };
    return { n, d };
  }

  // The models of some token tables, as one line per family, dearest first.
  function lines(tables) {
    const by = new Map(), unpriced = new Set();
    for (const [model, t] of tables.flatMap((x) => Object.entries(x || {}))) {
      const p = priced(model, t);
      if (!p) { unpriced.add(model); continue; }
      const key = family(model);
      const l = by.get(key) || by.set(key, { key, group: key === 'fable' ? 'fable' : 'other', models: new Set(), n: { read: 0, fresh: 0, output: 0 }, d: { read: 0, fresh: 0, output: 0 }, cost: 0 }).get(key);
      l.models.add(model);
      for (const k of KINDS) { l.n[k] += p.n[k]; l.d[k] += p.d[k]; l.cost += p.d[k]; }
    }
    return { lines: [...by.values()].map((l) => ({ ...l, models: [...l.models].sort() })).sort((a, b) => b.cost - a.cost), unpriced: [...unpriced] };
  }

  const byGroup = (ls) => Object.fromEntries(GROUPS.map((g) => [g, ls.filter((l) => l.group === g).reduce((a, l) => a + l.cost, 0)]));

  // Points on two dollar columns through zero, or null where they do not
  // separate into two positive rates.
  function fit2(rows) {
    const s = (f) => rows.reduce((a, r) => a + f(r), 0);
    const oo = s((r) => r.cost.other ** 2), ff = s((r) => r.cost.fable ** 2), of = s((r) => r.cost.other * r.cost.fable);
    const op = s((r) => r.cost.other * r.points), fp = s((r) => r.cost.fable * r.points), det = oo * ff - of * of;
    const u = (op * ff - fp * of) / det, v = (fp * oo - op * of) / det;
    return rows.length > 2 && det > 0 && u > 0 && v > 0 ? { other: 1 / u, fable: 1 / v } : null;
  }

  function fold(file, opts = {}) {
    const rows = (file.stretches || []).map((s) => {
      const { lines: ls, unpriced } = lines([s.tokens]);
      const at = time(s.from);
      const period = (file.periods || []).findLast((p) => time(p.from) <= at) || null;
      return { id: s.from, from: at, to: time(s.to), start: s.start, end: s.end, points: s.end - s.start, lines: ls, unpriced,
               cost: byGroup(ls), period: period?.key || '', apart: s.apart || '', url: s.url || '', open: !!s.open };
    });
    const fits = (file.periods || []).map((p) => {
      const used = rows.filter((r) => r.period === p.key && !r.apart && !r.open && r.points > 0);
      const fable = used.reduce((a, r) => a + r.cost.fable, 0);
      return { ...p, n: used.length, used, fable, rate: fable >= ENOUGH ? fit2(used) : null, assumed: false };
    }).filter((p) => p.n);
    const best = fits.filter((p) => p.rate).sort((a, b) => b.fable - a.fable)[0];
    const ratio = best ? best.rate.other / best.rate.fable : 1;
    for (const p of fits) {
      if (p.rate) continue;
      // One rate, with a Fable dollar counted `ratio` times.
      const x = (r) => r.cost.other + ratio * r.cost.fable;
      const other = p.used.reduce((a, r) => a + x(r) ** 2, 0) / p.used.reduce((a, r) => a + x(r) * r.points, 0);
      p.rate = { other, fable: other / ratio };
      p.assumed = true;
    }
    const rateOf = (key) => (fits.find((p) => p.key === key) || fits.at(-1))?.rate;
    for (const r of rows) {
      const rate = rateOf(r.period);
      for (const l of r.lines) { l.rate = rate[l.group]; l.points = l.cost / l.rate; }
      r.est = Object.fromEntries(GROUPS.map((g) => [g, r.cost[g] / rate[g]]));
      r.sum = r.est.fable + r.est.other;
    }
    for (const p of fits) { p.miss = Math.max(...p.used.map((r) => Math.abs(r.sum - r.points))); delete p.used; }
    // A week runs from one reset to the next. A gap in the readings leaves
    // part of a week uncounted, so its rows say from where.
    const resets = new Set((file.readings || []).filter((x) => x.reset).map((x) => time(x.at)));
    const weeks = [];
    for (const r of rows) {
      if (!weeks.length || resets.has(r.from)) weeks.push({ rows: [] });
      weeks.at(-1).rows.push(r);
    }
    const since = num(opts.since);
    return {
      ratio, periods: fits, built: time(file.built),
      per: (model, t) => (fits.findLast((p) => time(p.from) <= t) || fits[0])?.rate[family(model) === 'fable' ? 'fable' : 'other'],
      rows: rows.filter((r) => r.to >= since),
      weeks: weeks.map(({ rows: rs }) => total(rs)).filter((w) => w.to >= since).reverse()
        .map((w) => ({ ...w, rows: w.rows.filter((r) => r.to >= since).reverse() })),
    };
  }

  // Several stretches of one week as one, its points at each stretch's own rate.
  function total(rs) {
    const by = new Map();
    for (const l of rs.flatMap((r) => r.lines)) {
      const t = by.get(l.key) || by.set(l.key, { key: l.key, group: l.group, models: new Set(), n: { read: 0, fresh: 0, output: 0 }, d: { read: 0, fresh: 0, output: 0 }, cost: 0, points: 0 }).get(l.key);
      l.models.forEach((m) => t.models.add(m));
      for (const k of KINDS) { t.n[k] += l.n[k]; t.d[k] += l.d[k]; }
      t.cost += l.cost; t.points += l.points;
    }
    const ls = [...by.values()].map((l) => ({ ...l, models: [...l.models].sort(), rate: l.cost / l.points })).sort((a, b) => b.cost - a.cost);
    const est = Object.fromEntries(GROUPS.map((g) => [g, rs.reduce((a, r) => a + r.est[g], 0)]));
    return { id: 'week:' + rs[0].id, week: true, from: rs[0].from, to: rs.at(-1).to, start: rs[0].start, end: rs.at(-1).end,
             points: rs.at(-1).end - rs[0].start, lines: ls, unpriced: [...new Set(rs.flatMap((r) => r.unpriced))], cost: byGroup(ls), est, sum: est.fable + est.other,
             apart: rs.map((r) => r.apart).filter(Boolean).join('. '), url: rs.find((r) => r.url)?.url || '', open: rs.at(-1).open, rows: rs };
  }

  // ── The pane, as a string ───────────────────────────────────────────────
  const esc = (s) => window.esc(String(s ?? ''));
  const pc = (v) => (v >= 9.95 || v < 0.05 ? String(Math.round(v)) : v.toFixed(1)) + '%';
  const usd = (v) => (v >= 99.5 ? '$' + Math.round(v).toLocaleString('en-US') : v >= 9.95 ? '$' + Math.round(v) : '$' + v.toFixed(v < 0.995 ? 2 : 1).replace(/\.0$/, ''));
  // Three figures at most: the column has room for no more on a phone.
  const tok = (v) => { const [d, u] = v >= 1e9 ? [1e9, 'B'] : v >= 1e6 ? [1e6, 'M'] : v >= 1e3 ? [1e3, 'k'] : [1, '']; return +(v / d).toPrecision(3) + u; };
  const clock = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const day = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const span = (r) => (r.to - r.from < 864e5 && day(r.from) === day(r.to)
    ? clock(r.from) + ' → ' + new Date(r.to).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : r.week ? day(r.from) + ' → ' + day(r.to) : clock(r.from) + ' → ' + clock(r.to));
  const NAMES = { fable: 'Fable', other: 'Other models' };
  // Violet is Fable's here; the spend's blue and orange keep their meaning.
  const TONE = { fable: 'bg-violet-500', other: 'bg-base-content/40' };
  const FIG = 'text-right text-base tabular-nums whitespace-nowrap';
  const UNDER = 'block text-right font-mono text-xs tabular-nums whitespace-nowrap text-base-content/60';
  const dot = (g) => `<span class="inline-block h-3 w-3 shrink-0 rounded-sm ${TONE[g]}"></span>`;
  const src = (href, label, tip) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener" data-title-tip="${esc(tip)}" class="whitespace-nowrap hover:text-primary">${esc(label)} <i class="ph ph-arrow-square-out"></i></a>`
    : `<span data-title-tip="${esc(tip)}">${esc(label)}</span>`);
  // The estimate's two parts over a hairline at the reading, on one scale.
  const bars = (r, max) => `<span class="relative flex h-2.5 min-w-0 overflow-hidden rounded-sm bg-base-200/70">${GROUPS.map((g) => `<span class="h-full ${TONE[g]}" data-limit-part="${g}" style="width:${(100 * r.est[g] / max).toFixed(2)}%"></span>`).join('')}`
    + `<span class="absolute inset-y-0 w-0.5 bg-base-content" data-limit-read style="left:calc(${(100 * Math.min(1, r.points / max)).toFixed(2)}% - 2px)"></span></span>`;

  // One stretch or week worked through: each cell over what it is multiplied
  // or divided by.
  const SHEET = 'grid grid-cols-[minmax(0,1fr)_repeat(5,auto)] items-start gap-x-2.5 @2xl:gap-x-5';
  function sheet(r, links) {
    const cell = (n, d) => (n ? `<span class="${FIG}">${tok(n)}<span class="${UNDER}">×${esc(usd(d / n * 1e6))}</span></span>` : '<span></span>');
    const row = (l) => `<div class="col-span-full grid grid-cols-subgrid border-b border-base-200 py-1.5" data-limit-model="${esc(l.key)}">
      <span class="flex items-center gap-1.5 text-base" data-title-tip="${esc(l.models.join(', '))}">${dot(l.group)}<span>${esc(l.key[0].toUpperCase() + l.key.slice(1))}</span></span>
      ${KINDS.map((k) => cell(l.n[k], l.d[k])).join('')}
      <span class="${FIG}">${usd(l.cost)}<span class="${UNDER}">÷${usd(l.rate)}</span></span>
      <span class="${FIG} font-medium">${pc(l.points)}</span></div>`;
    const off = r.points - r.sum;
    return `<div class="${SHEET} z-10 bg-base-100 pb-2 @max-4xl:sticky @max-4xl:top-0" data-at="limit-sheet" data-at-open="usage-tab-limit" data-limit-sheet="${esc(r.id)}">
      <div class="col-span-full flex flex-wrap items-baseline justify-between gap-x-3 pb-1"><span class="text-base font-medium">${esc(span(r))}</span></div>
      <div class="col-span-full grid grid-cols-subgrid border-b border-base-300 py-1 text-xs text-base-content/60 [&>*]:text-right">
        <span></span><span>${src(links.records, 'read', 'Tokens read from the cache, from the session records. Under each, the price per million')}</span>
        <span data-title-tip="Tokens written to the cache or sent outside it, at their average price">new</span><span data-title-tip="Tokens the model wrote">output</span>
        <span>${src(links.prices, 'API $', 'Tokens × Anthropic’s list prices. Under each, the dollars that use 1% of the week')}</span>
        <span data-title-tip="Dollars ÷ the rate fitted to the readings">week</span></div>
      ${r.lines.map(row).join('')}
      <div class="col-span-full grid grid-cols-subgrid pt-1.5 text-base"><span class="col-span-5">Estimated</span><span class="${FIG} font-medium">${pc(r.sum)}</span></div>
      <div class="col-span-full grid grid-cols-subgrid text-base"><span class="col-span-4">${src(links.readings, 'Limit moved', 'Read from the account')}</span><span class="${FIG} text-base-content/60">${r.start}→${r.end}</span><span class="${FIG} font-medium">${pc(r.points)}</span></div>
      ${Math.abs(off) >= 3 ? `<div class="col-span-full grid grid-cols-subgrid text-base text-warning" data-limit-off><span class="col-span-5">${off > 0 ? 'Not explained by the records' : 'Over-estimated'}</span><span class="${FIG} font-medium">${pc(Math.abs(off))}</span></div>` : ''}
      ${r.apart ? `<div class="col-span-full pt-1 text-base">${r.url ? src(r.url, r.apart, 'The report').replace('whitespace-nowrap ', '') : esc(r.apart)}</div>` : ''}
      ${r.unpriced.length ? `<div class="col-span-full text-base text-base-content/60">No price: ${esc(r.unpriced.join(', '))}</div>` : ''}</div>`;
  }

  // What 1% of the week buys, a period a row.
  function rates(r) {
    const max = Math.max(...r.periods.map((p) => p.rate.other));
    const bar = (p, g) => `<span class="grid grid-cols-[minmax(0,1fr)_4rem] items-center gap-2"><span class="h-2.5 rounded-sm bg-base-200/70"><span class="block h-full rounded-sm ${TONE[g]}${g === 'fable' && p.assumed ? ' opacity-40' : ''}" style="width:${(100 * p.rate[g] / max).toFixed(2)}%"></span></span>`
      + `<span class="${FIG}"${g === 'fable' && p.assumed ? ' data-title-tip="Too little Fable to fit: the other rate ÷ ' + r.ratio.toFixed(1) + '"' : ''}>${g === 'fable' && p.assumed ? '≈ ' : ''}${usd(p.rate[g])}</span></span>`;
    return `<div class="flex min-w-0 flex-col @max-4xl:order-last" data-limit-rates data-at="limit-rates" data-at-open="usage-tab-limit"><div class="border-b border-base-300 py-1 text-xs text-base-content/60">1% of the week buys</div>
      ${r.periods.map((p) => `<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-x-3 border-b border-base-200 py-1.5" data-limit-period="${esc(p.key)}">
        <span class="min-w-0 text-base">${p.url ? src(p.url, p.label, 'Anthropic’s notice') : esc(p.label)}<span class="block font-mono text-xs text-base-content/60">${window.plural(p.n, 'stretch', 'stretches')} · ±${p.miss.toFixed(1)}%</span></span>
        <span class="flex flex-col gap-0.5">${GROUPS.map((g) => bar(p, g)).join('')}</span></div>`).join('')}</div>`;
  }

  const LIST = 'grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_4rem_3rem_3rem] @2xl:grid-cols-[minmax(0,1fr)_8rem_3rem_3rem] items-center gap-x-2 border-b border-base-200 py-1.5 text-left';
  function list(r, pick) {
    const row = (x, max) => `<button type="button" data-limit-row="${esc(x.id)}" aria-pressed="${x.id === pick}" class="${LIST} ${x.id === pick ? 'bg-primary/10' : 'hover:bg-base-200/60'}">
      <span class="min-w-0 truncate text-base${x.week ? ' font-medium' : ' pl-3 text-base-content/70'}">${x.apart ? '<i class="ph ph-warning text-warning"></i> ' : ''}${x.week ? esc(span(x)) : `<span class="@2xl:hidden">${esc(clock(x.from))}</span><span class="hidden @2xl:inline">${esc(span(x))}</span>`}</span>
      ${bars(x, max)}<span class="${FIG}">${pc(x.sum)}</span><span class="${FIG} text-base-content/60">${pc(x.points)}</span></button>`;
    const max = Math.max(1, ...r.weeks.flatMap((w) => w.rows.flatMap((x) => [x.sum, x.points])));
    return `<div class="flex min-w-0 flex-col" data-limit-list data-at="limit-list" data-at-open="usage-tab-limit">
      <div class="${LIST} !cursor-default !border-base-300 !py-1 text-xs text-base-content/60"><span></span><span></span><span class="text-right">est.</span><span class="text-right">actual</span></div>
      ${r.weeks.map((w) => row(w, 100) + (w.rows.length > 1 ? w.rows.map((x) => row(x, max)).join('') : '')).join('')}</div>`;
  }

  // This week so far, on a bar the whole week wide: the account's own figure,
  // and what the records say it went on up to the last stretch counted.
  function week(r, live, links) {
    const w = r.weeks[0];
    const pct = live ? live.percent : w.end, at = live ? live.at : w.to;
    const known = !live || Math.abs(live.resets - 7 * 864e5 - w.from) < 36e5;
    const est = known ? w.est : { fable: 0, other: 0 };
    return `<div class="flex min-w-0 flex-col gap-2" data-limit-week data-at="limit-week" data-at-open="usage-tab-limit">
      <div class="relative flex h-7 w-full overflow-hidden rounded-md bg-base-200/70">${GROUPS.map((g) => `<span class="h-full ${TONE[g]}" style="width:${est[g].toFixed(2)}%"></span>`).join('')}<span class="absolute inset-y-0 w-0.5 bg-base-content" style="left:calc(${Math.min(100, pct)}% - 2px)"></span></div>
      <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-base @2xl:gap-x-6">
        <span><span class="font-medium tabular-nums">${pc(pct)}</span> of the week used</span>
        ${known ? GROUPS.map((g) => `<span class="flex items-baseline gap-1.5"><span class="self-center flex">${dot(g)}</span>${NAMES[g]} <span class="font-medium tabular-nums">≈ ${pc(est[g])}</span></span>`).join('') : ''}
        <span class="text-base-content/60">${src(links.live, 'read ' + clock(at), 'The account snapshot the Lenovo writes')}${live ? ' · resets ' + esc(clock(live.resets)) : ''}${known && live && live.at - w.to > 36e5 ? ' · split counted to ' + esc(clock(w.to)) : ''}</span>
      </div></div>`;
  }

  function html(r, o = {}) {
    if (!r.weeks.length) return '<p class="text-base text-base-content/60">No readings.</p>';
    const all = r.weeks.flatMap((w) => [w, ...w.rows]);
    const chosen = all.find((x) => x.id === o.pick) || r.weeks[0];
    const links = o.links || {};
    return `<div class="flex min-w-0 flex-col gap-4">${week(r, o.live || null, links)}
      <div class="grid min-w-0 gap-x-10 gap-y-5 @4xl:grid-cols-2">
        <div class="@max-4xl:contents flex min-w-0 flex-col gap-5 self-start">${sheet(chosen, links)}${rates(r)}</div>${list(r, chosen.id)}</div></div>`;
  }

  window.LimitRates = { fold, html, priced };
})();
