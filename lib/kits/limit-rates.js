// kits/limit-rates.js — Claude's weekly limit beside the tokens that used it:
// tokens to API dollars to percent of the week, for the Token usage view's
// percent unit and its Rates tab.
//
//   LimitRates.fold(file) -> { periods, weeks, rows, per }, where
//                                       per(model, t) is the dollars of that model
//                                       that used 1% of a week at time t
//   LimitRates.priced(model, tokens)         one model's tokens and dollars
//   LimitRates.ids(r), title(r, id), list(r)   the rates' row, then a row a week
//   LimitRates.card(r, id, { pick, links, plan })  the picked row's card, with the
//                                       stretch `pick` worked through in it
//   LimitRates.tip(r, id, kind, links, { model, plan })
//                                       what a figure rests on: a key of SOURCES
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
  // The most of a week's limit that Fable may use on the Max and Ultra plans.
  const FABLE_CAP = 50, CAP = 'https://support.claude.com/en/articles/15424964';
  // A week of the Ultra plan, in dollars: $200 a month, from https://claude.com/pricing.
  const PLAN = 200, PLAN_WEEK = PLAN * 12 / 52;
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

  function fold(file) {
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
    return {
      ratio, periods: fits, built: time(file.built),
      per: (model, t) => (fits.findLast((p) => time(p.from) <= t) || fits[0])?.rate[family(model) === 'fable' ? 'fable' : 'other'],
      rows,
      weeks: weeks.map(({ rows: rs }) => total(rs)).reverse().map((w) => ({ ...w, rows: [...w.rows].reverse() })),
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
  // A price per million, in cents where dollars would round it away.
  const price = (v) => (v < 0.095 ? +(100 * v).toPrecision(2) + '¢' : usd(v));
  // The dollars that use a whole week, to the three figures the fit supports.
  const full = (rate) => usd(+(100 * rate).toPrecision(3));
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

  // The key of the colours, with the mark for what Claude reported.
  const key = (read) => `<span class="flex flex-wrap items-center gap-x-4 text-base text-base-content/70">${GROUPS.map((g) => `<span class="flex items-center gap-1.5">${dot(g)}${NAMES[g]}</span>`).join('')}${read ? '<span class="flex items-center gap-1.5"><span class="h-0.5 w-4 bg-base-content"></span>Reported</span>' : ''}</span>`;
  // What a figure rests on opens from the mark beside its name.
  const SOURCES = { calc: ['Calculated', 'ph-calculator'], read: ['Reported', 'ph-gauge'], fable: ['Fable limit', 'ph-chart-pie-slice'], gap: ['Gap', 'ph-warning'], times: ['Against Opus', 'ph-scales'] };
  const source = (kind, id, head) => `<button type="button" data-limit-tip="${kind}" data-for="${esc(id)}" aria-haspopup="dialog" aria-label="${SOURCES[kind][0]}: where it comes from" class="${head ? '-mr-1 ' : ''}-my-1 inline-flex cursor-pointer items-center gap-0.5 rounded px-1 py-1 text-base text-base-content/60 hover:text-primary"><i class="ph ${SOURCES[kind][1]}"></i><i class="ph ph-caret-down text-xs${head ? ' hidden @min-[380px]:inline' : ''}"></i></button>`;

  // How many times what Opus costs: each kind of token at the two models' list
  // prices, and `all`, Opus's own tokens here priced as the other model. On the
  // plan's basis, how fast each model uses the week counts too. New tokens
  // compare at the input price, since each model marks up a cache write alike.
  function times(r, l, plan) {
    const o = r.lines.find((x) => x.key === 'opus'), P = window.SessionUsage.PRICES;
    if (!o || !l) return null;
    const a = P[o.models.at(-1)], b = P[l.models.at(-1)], f = plan ? o.rate / l.rate : 1;
    const t = { read: f * b.cacheRead / a.cacheRead, fresh: f * b.input / a.input, output: f * b.output / a.output };
    return { ...t, all: KINDS.reduce((x, k) => x + o.d[k] * t[k], 0) / o.cost };
  }
  const name = (key) => esc(key[0].toUpperCase() + key.slice(1));
  const by = (v) => (v >= 9.95 ? Math.round(v) : +v.toPrecision(2)) + '×';

  // ── The list: the rates, then a row a week ──────────────────────────────
  const RATES = 'rates';
  const ids = (r) => [RATES, ...r.weeks.map((w) => w.id)];
  const find = (r, id) => r.weeks.flatMap((w) => [w, ...w.rows]).find((x) => x.id === id);
  const title = (r, id) => (id === RATES ? 'A full week buys' : span(find(r, id)));
  // A week as a row names it: the month once where it does not change.
  const short = (w) => (new Date(w.from).getMonth() === new Date(w.to).getMonth() ? day(w.from) + ' → ' + new Date(w.to).getDate() : span(w));
  const COLS = 'grid grid-cols-[minmax(0,1fr)_2rem_5rem_4.5rem] @min-[380px]:grid-cols-[minmax(0,1fr)_2rem_5.75rem_5.25rem] @md:grid-cols-[minmax(0,1fr)_6rem_5.75rem_5.25rem] items-center gap-x-1.5 px-2.5';
  const ROW = COLS + ' cursor-pointer border-b border-base-200 py-1.5 aria-selected:bg-primary/10 not-aria-selected:hover:bg-base-200/60';
  function list(r) {
    const now = r.periods.at(-1).rate;
    const head = (kind) => `<span class="flex items-center justify-end">${SOURCES[kind][0].toLowerCase()}${source(kind, r.weeks[0].id, true)}</span>`;
    return `<div role="presentation" class="${COLS} sticky top-0 z-10 border-b border-base-300 bg-base-100 py-1 text-xs text-base-content/60" data-limit-head><span></span><span></span>${head('calc')}${head('read')}</div>
      <div role="option" tabindex="-1" data-limit-row="${RATES}" class="${ROW}"><span class="col-span-full flex items-center justify-between gap-3 text-base"><span class="truncate font-medium">${title(r, RATES)}</span>
        <span class="flex justify-end gap-3 text-base tabular-nums">${GROUPS.map((g) => `<span class="flex items-center gap-1.5" data-title-tip="${NAMES[g]}">${dot(g)}${full(now[g])}</span>`).join('')}</span></span></div>
      ${r.weeks.map((w) => `<div role="option" tabindex="-1" data-limit-row="${esc(w.id)}" class="${ROW}"><span class="truncate text-base">${esc(short(w))}</span> ${bars(w, 100)} <span class="${FIG}">${w.apart ? '<i class="ph ph-warning text-warning"></i> ' : ''}${pc(w.sum)}</span> <span class="${FIG} text-base-content/60">${pc(w.points)}</span></div>`).join('')}`;
  }

  // ── A card ──────────────────────────────────────────────────────────────
  function card(r, id, { pick = '', links = {}, plan = false } = {}) {
    const w = find(r, id);
    if (!w) return `<div class="@container flex min-w-0 flex-col gap-3" data-limit-card="${RATES}">${rates(r)}</div>`;
    const x = w.rows.find((y) => y.id === pick) || w;
    return `<div class="@container flex min-w-0 flex-col gap-3" data-limit-card="${esc(id)}">${w.rows.length > 1 ? chart(w, x) : ''}${sheet(x, w, plan)}</div>`;
  }

  // The week's stretches between readings, oldest first: the bar is calculated,
  // the line across it reported. A tap works one through below.
  function chart(w, x) {
    const rows = [...w.rows].reverse(), max = Math.max(1, ...rows.flatMap((s) => [s.sum, s.points]));
    const h = (v) => (100 * v / max).toFixed(2) + '%';
    const date = (s, i) => (!i ? day(s.from) : day(s.from) !== day(rows[i - 1].from) ? String(new Date(s.from).getDate()) : '');
    return `<div class="flex min-w-0 flex-col gap-1.5" data-limit-chart>${key(true)}
      <div class="flex min-w-0 gap-1">${rows.map((s, i) => { const say = `${span(s)}: calculated ${pc(s.sum)}, reported ${pc(s.points)}`; return `<button type="button" data-limit-stretch="${esc(s.id)}" aria-pressed="${s === x}" aria-label="${esc(say)}" data-title-tip="${esc(say)}" class="flex min-w-0 flex-1 cursor-pointer flex-col rounded-sm ${s === x ? 'bg-primary/15' : 'hover:bg-base-200/60'}">
        <span class="relative mx-auto flex h-24 w-full max-w-10 flex-col-reverse border-b border-base-300">${GROUPS.map((g) => `<span class="w-full ${TONE[g]}" style="height:${h(s.est[g])}"></span>`).join('')}<span class="absolute inset-x-0 h-0.5 bg-base-content" style="bottom:min(${h(s.points)}, calc(100% - 2px))"></span></span>
        <span class="mx-auto h-4 w-full max-w-10 whitespace-nowrap text-left font-mono text-xs text-base-content/60">${s.apart ? '<i class="ph ph-warning text-warning"></i>' : esc(date(s, i))}</span></button>`; }).join('')}</div></div>`;
  }

  // One week or stretch worked through: each token count over its price, each
  // dollar figure over the dollars of a full week. On the plan's basis a full
  // week is what a week of the plan costs, whatever the model, and each price
  // is scaled to it.
  const SHEET = 'grid grid-cols-[minmax(0,1fr)_repeat(5,auto)] items-start gap-x-2 @2xl:gap-x-5';
  function sheet(r, w, plan) {
    const scale = (l) => (plan ? PLAN_WEEK / (100 * l.rate) : 1);
    const cell = (n, d) => (n ? `<span class="${FIG}">${tok(n)}<span class="${UNDER}">×${price(d / n * 1e6)}</span></span>` : '<span></span>');
    const basis = (on, label, tip) => `<button type="button" data-limit-basis="${on ? 'plan' : 'api'}" aria-pressed="${on === plan}" data-title-tip="${tip}" class="cursor-pointer rounded px-2 py-0.5 ${on === plan ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-primary'}">${label}</button>`;
    const badge = (l) => { const t = times(r, l, plan); return !t ? '' : l.key === 'opus' ? '<span class="px-1 font-mono text-xs text-base-content/60">1×</span>' : `<button type="button" data-limit-tip="times" data-model="${esc(l.key)}" data-for="${esc(r.id)}" aria-haspopup="dialog" aria-label="${by(t.all)} the cost of Opus" class="-my-0.5 inline-flex w-fit cursor-pointer items-center gap-0.5 rounded bg-base-200 px-1 font-mono text-xs text-base-content/70 hover:text-primary">${by(t.all)}<i class="ph ph-caret-down"></i></button>`; };
    const row = (l) => `<div class="col-span-full grid grid-cols-subgrid border-b border-base-200 py-1.5" data-limit-model="${esc(l.key)}">
      <span class="flex items-baseline gap-1 text-base">${dot(l.group)}<span class="flex flex-col"><span data-title-tip="${esc(l.models.join(', '))}">${name(l.key)}</span>${badge(l)}</span></span>
      ${KINDS.map((k) => cell(l.n[k], l.d[k] * scale(l))).join('')}
      <span class="${FIG}">${usd(l.cost * scale(l))}<span class="${UNDER}">of ${plan ? usd(PLAN_WEEK) : full(l.rate)}</span></span>
      <span class="${FIG} font-medium">${pc(l.points)}</span></div>`;
    const off = r.points - r.sum;
    const fact = (kind, fig, tone = 'text-base-content/60') => `<button type="button" data-limit-tip="${kind}" data-for="${esc(r.id)}" aria-haspopup="dialog" class="flex cursor-pointer flex-col items-start hover:text-primary"><span class="text-xs text-base-content/60">${SOURCES[kind][0]}</span><span class="flex items-center gap-1 text-base font-medium tabular-nums"><i class="ph ${SOURCES[kind][1]} ${tone}"></i>${fig}<i class="ph ph-caret-down text-xs text-base-content/60"></i></span></button>`;
    return `<div class="${SHEET}" data-at="limit-sheet" data-at-open="usage-tab-rates" data-limit-sheet="${esc(r.id)}">
      <div class="col-span-full flex min-h-9 items-center justify-between gap-x-2 text-base"><span class="min-w-0 font-medium">${r === w ? 'Whole week' : `${esc(span(r))} <button type="button" data-limit-stretch="" aria-label="Back to the whole week" class="cursor-pointer px-1 text-base-content/60 hover:text-primary"><i class="ph ph-x"></i></button>`}</span>
        <span class="flex shrink-0 rounded-md bg-base-200 p-0.5" role="group" aria-label="Dollars">${basis(false, 'API $', 'Anthropic’s API list prices')}${basis(true, 'Plan $', `A full week is a week of Ultra, at $${PLAN} a month`)}</span></div>
      <div class="col-span-full grid grid-cols-subgrid border-b border-base-300 py-1 text-xs text-base-content/60 [&>*]:text-right">
        <span class="!text-left">tokens × $/M</span><span data-title-tip="Tokens read from the cache">read</span>
        <span data-title-tip="Tokens written to the cache or sent outside it. Their prices differ, so the one under each is the average">new</span><span data-title-tip="Tokens the model wrote">output</span>
        <span data-title-tip="Tokens × prices. Under each, the dollars that use a full week">${plan ? 'plan $' : 'API $'}</span>
        <span data-title-tip="Dollars as a share of a full week">week</span></div>
      ${r.lines.map(row).join('')}
      <div class="col-span-full flex flex-wrap gap-x-5 gap-y-1 pt-2" data-limit-sums>${[
        fact('calc', pc(r.sum)), fact('read', pc(r.points)),
        r.week && r.est.fable ? fact('fable', pc(100 * r.est.fable / FABLE_CAP)) : '',
        Math.abs(off) >= 3 || r.apart ? fact('gap', pc(Math.abs(off)), 'text-warning') : ''].join('')}</div>
      ${r.unpriced.length ? `<div class="col-span-full text-base text-base-content/60">No price: ${esc(r.unpriced.join(', '))}</div>` : ''}</div>`;
  }

  // What a full week buys, a period a row.
  function rates(r) {
    const max = Math.max(...r.periods.map((p) => p.rate.other));
    const bar = (p, g) => `<span class="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2"><span class="h-2.5 rounded-sm bg-base-200/70"><span class="block h-full rounded-sm ${TONE[g]}${g === 'fable' && p.assumed ? ' opacity-40' : ''}" style="width:${(100 * p.rate[g] / max).toFixed(2)}%"></span></span>`
      + `<span class="${FIG}"${g === 'fable' && p.assumed ? ' data-title-tip="Too little Fable to fit: the other rate ÷ ' + r.ratio.toFixed(1) + '"' : ''}>${g === 'fable' && p.assumed ? '≈ ' : ''}${full(p.rate[g])}</span></span>`;
    return `<div class="flex min-w-0 flex-col" data-limit-rates data-at="limit-rates" data-at-open="usage-tab-rates">
      <div class="flex flex-wrap items-center gap-x-4 border-b border-base-300 pb-1.5 text-base"><span>API $ that use the full all-models week ${source('calc', RATES)}</span>${key()}</div>
      ${r.periods.map((p) => `<div class="grid grid-cols-[10.75rem_minmax(0,1fr)] @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-x-3 border-b border-base-200 py-1.5" data-limit-period="${esc(p.key)}">
        <span class="min-w-0 text-base">${p.url ? src(p.url, p.label, 'Anthropic’s notice') : esc(p.label)}<span class="block font-mono text-xs text-base-content/60">${window.plural(p.n, 'stretch', 'stretches')} · ±${p.miss.toFixed(1)}%</span></span>
        <span class="flex flex-col gap-0.5">${GROUPS.map((g) => bar(p, g)).join('')}</span></div>`).join('')}</div>`;
  }

  // ── What a figure rests on ──────────────────────────────────────────────
  // One step a row, its own source at the end, the figure it gives beside it.
  function tip(r, id, kind, links = {}, { model = '', plan = false } = {}) {
    const x = find(r, id), step = (head, more, fig = '') => `<div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-b border-base-200 py-1.5 last:border-0"><span class="text-base">${head}</span><span class="${FIG} font-medium">${fig}</span><span class="col-span-2 text-sm text-base-content/70">${more}</span></div>`;
    const open = (href, label) => (href ? src(href, label, 'Open on its own page') : esc(label));
    const box = (body) => `<div data-limit-source="${kind}"><div class="border-b border-base-300 pb-1.5 text-base font-medium">${model ? name(model) + ' against Opus' : SOURCES[kind][0]}${x ? ` <span class="font-normal text-base-content/60">${esc(span(x))}</span>` : ''}</div>${body}</div>`;
    if (kind === 'read') return box(step(open(links.live, 'Claude’s own figure'), 'The all-models weekly limit, in whole percents, as the account gives it', x ? pc(x.points) : '')
      + (x ? step(`${x.start}% → ${x.end}%`, `Read ${esc(clock(x.from))} and ${esc(clock(x.to))}`) : '') + step(open(links.readings, 'Every reading kept'), 'From sessions’ own notices, then from the Lenovo'));
    if (kind === 'fable') return box(step('Fable’s part of the week', 'Calculated: the account gives no figure for Fable alone', pc(x.est.fable)) + step(open(CAP, '÷ the most Fable may use'), 'Anthropic’s limit for Max and Ultra', FABLE_CAP + '%') + step('Fable limit used', 'If Fable stays under it, only the all-models limit counts', pc(100 * x.est.fable / FABLE_CAP)));
    if (kind === 'gap') return box(step('Reported − calculated', x.points >= x.sum ? 'Use Claude counted that the session records do not show' : 'The records show more use than Claude counted', `${pc(x.points)} − ${pc(x.sum)}`) + (x.apart ? step(open(x.url, 'Why'), esc(x.apart)) : ''));
    if (kind === 'times') {
      const l = x.lines.find((y) => y.key === model), t = times(x, l, plan);
      return box([['read', 'Read'], ['fresh', 'New'], ['output', 'Output']].map(([k, n]) => `<div class="flex justify-between border-b border-base-200 py-1 text-base"><span>${n}</span><span class="tabular-nums">${by(t[k])}</span></div>`).join('')
        + step('Same work', `Opus’s own tokens here, priced as ${name(model)}${plan ? ', by the share of the week they would use' : ', at API prices'}`, by(t.all)));
    }
    const p = r.periods.find((q) => q.key === (x ? (x.rows?.[0] || x).period : '')) || r.periods.at(-1);
    const all = x ? x.lines.reduce((a, l) => a + KINDS.reduce((b, k) => b + l.n[k], 0), 0) : 0;
    return box(step(open(links.records, 'Tokens'), 'Every model call in the session records, helper agents included', x ? tok(all) : '')
      + step(open(links.prices, '× API list prices'), 'Anthropic’s price for each model and kind of token', x ? usd(x.cost.fable + x.cost.other) : '')
      + step('÷ dollars in a full week', `${GROUPS.map((g) => NAMES[g] + ' ' + full(p.rate[g])).join(', ')} (${esc(p.label)})`, x ? pc(x.sum) : '')
      + step(open(links.readings, 'Where those dollars come from'), `Anthropic publishes none. They are the best fit to ${window.plural(p.n, 'stretch', 'stretches')} of reported readings, and miss a stretch by ${p.miss.toFixed(1)}% at most.${p.assumed ? ` Fable’s is the other rate ÷ ${r.ratio.toFixed(1)}, for want of enough Fable use.` : ''} So a period’s total agrees partly by design; the single stretches are the test.`));
  }

  window.LimitRates = { fold, priced, ids, title, list, card, tip };
})();
