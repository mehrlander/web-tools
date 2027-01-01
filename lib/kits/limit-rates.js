// kits/limit-rates.js — Claude's weekly limit beside the tokens that used it:
// tokens to API dollars to percent of the week, for the Token usage view's
// percent unit and its Rates tab.
//
//   LimitRates.hours(extracts) -> [{ t, tokens }]  the usage extracts' tokens
//                                       by model, summed by the hour they ran in
//   LimitRates.fold(file, { hours, live }) -> { periods, weeks, days, rows, per },
//                                       where per(model, t) is the dollars of that
//                                       model that used 1% of a week at time t.
//                                       live is the account's newest reading,
//                                       { percent, at, resets }. Without hours, a
//                                       stretch counts whole at its start
//   LimitRates.priced(model, tokens)         one model's tokens and dollars
//   LimitRates.ids(r), title(r, id)     the weeks, oldest first
//   LimitRates.graph(r)                 the weeks on one time line: the limit
//                                       filling over the days that filled it
//   LimitRates.card(r, id, { pick, links, plan })  a week's card, with the day or
//                                       the stretch `pick` worked through in it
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
//   estimate  dollars over the rates of the hour they were spent in, to hold
//             against the points the limit moved
//   week      from one reset to the next. Where no reading was taken at the
//             reset, `guess` marks a start worked back from the first reading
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

  const HOUR = 36e5, DAY = 864e5;
  function hours(extracts) {
    const by = new Map();
    const add = (t, models) => {
      if (t == null) return;
      const at = Math.floor(t / HOUR) * HOUR, tokens = by.get(at) || by.set(at, {}).get(at);
      for (const [model, m] of Object.entries(models || {})) {
        const x = tokens[model] ||= { input: 0, output: 0, read: 0, w1: 0, w5: 0 };
        x.input += num(m.input); x.output += num(m.output); x.read += num(m.cache_read); x.w1 += num(m.cache_write_1h); x.w5 += num(m.cache_write_5m);
      }
    };
    for (const e of extracts || []) for (const b of [...(e?.prompts || []), ...(e?.unowned ? [e.unowned] : [])]) {
      const runs = b.hours ? Object.entries(b.hours).map(([h, x]) => [time(h + ':00:00Z'), x]) : [[time(b.at) ?? time(e.last_step_at), b]];
      for (const [t, x] of runs) { add(t, x.models); add(t, x.agents?.models); }
    }
    return [...by].map(([t, tokens]) => ({ t, tokens })).sort((a, b) => a.t - b.t);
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

  function fold(file, { hours: ran = [], live = null } = {}) {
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
    const rateAt = (t) => (fits.findLast((p) => time(p.from) <= t) || fits[0])?.rate;
    const per = (model, t) => rateAt(t)?.[family(model) === 'fable' ? 'fable' : 'other'];
    // Each hour's points, at that hour's rates.
    const steps = (ran.length ? ran : (file.stretches || []).map((x) => ({ t: time(x.from), tokens: x.tokens }))).map((x) => {
      const { lines: ls, unpriced } = lines([x.tokens]), rate = rateAt(x.t);
      for (const l of ls) l.points = rate ? l.cost / rate[l.group] : 0;
      return { t: x.t, lines: ls, unpriced, sum: ls.reduce((a, l) => a + l.points, 0) };
    });
    const within = (a, z) => steps.filter((x) => x.t >= a && x.t < z);
    for (const r of rows) {
      const rate = fits.find((p) => p.key === r.period)?.rate || fits.at(-1)?.rate;
      // A stretch that ran into another period takes the mix of its hours.
      const mixed = ran.length && rateAt(r.to) !== rate ? total(within(Math.floor(r.from / HOUR) * HOUR, r.to)) : null;
      for (const l of r.lines) { l.rate = mixed?.lines.find((x) => x.group === l.group)?.rate || rate[l.group]; l.points = l.cost / l.rate; }
      r.est = pointsOf(r.lines);
      r.sum = r.est.fable + r.est.other;
      // Its dollars as if none were Fable's: the fit's one measure of work.
      r.work = r.cost.other + r.cost.fable * rate.other / rate.fable;
    }
    for (const p of fits) { p.miss = Math.max(...p.used.map((r) => Math.abs(r.sum - r.points))); delete p.used; }

    const reads = (file.readings || []).map((x) => ({ at: time(x.at), percent: x.percent, reset: !!x.reset }));
    if (live && Number.isFinite(live.at) && live.at > (reads.at(-1)?.at ?? 0)) reads.push({ at: live.at, percent: live.percent, reset: live.percent < (reads.at(-1)?.percent ?? 0) });
    const firsts = reads.filter((x, i) => !i || x.reset);
    const starts = firsts.map((x, i) => {
      if (!x.percent) return { at: x.at };
      const before = reads[reads.indexOf(x) - 1]?.at ?? -Infinity;
      // A week before the next known reset, unless a reading rules that out.
      const next = firsts[i + 1], whole = next && !next.percent ? next.at - 7 * DAY : null;
      if (whole != null && whole > before && whole <= x.at) return { at: whole };
      let left = x.percent, at = x.at;
      for (const y of steps.filter((y) => y.t < x.at && y.t > before).reverse()) { if (left <= 0) break; left -= y.sum; at = y.t; }
      return { at, guess: true };
    });
    const weeks = starts.map(({ at, guess }, i) => {
      const last = i === starts.length - 1, to = last ? (live?.resets > at ? live.resets : at + 7 * DAY) : starts[i + 1].at;
      const mine = reads.filter((x) => x.at >= firsts[i].at && (last || x.at < firsts[i + 1].at)), seen = mine.at(-1);
      const own = rows.filter((r) => r.from >= firsts[i].at && (last || r.from < firsts[i + 1].at)), from = Math.floor(at / HOUR) * HOUR;
      const apart = own.map((r) => r.apart).filter(Boolean).join('. ');
      return { ...total(within(from, to)), id: 'week:' + new Date(firsts[i].at).toISOString().slice(0, 16), week: true, from: at, to, guess: !!guess, now: last, steps: within(from, to), reads: mine, seen,
               points: seen.percent, by: total(within(from, seen.at)).sum, apart, url: own.find((r) => r.url)?.url || '', rows: own };
    });
    const days = new Map();
    for (const x of steps) if (weeks.length && x.t >= Math.floor(weeks[0].from / HOUR) * HOUR) {
      const at = new Date(x.t).setHours(0, 0, 0, 0);
      (days.get(at) || days.set(at, []).get(at)).push(x);
    }
    return {
      ratio, periods: fits, built: time(file.built), per, rows, weeks,
      days: [...days].map(([from, xs]) => {
        const to = new Date(from).setDate(new Date(from).getDate() + 1);
        // A day with a reset in it goes with the week it gave more to.
        const share = (w) => xs.filter((x) => x.t >= w.from - HOUR && x.t < w.to).reduce((a, x) => a + x.sum, 0);
        return { ...total(xs), id: 'day:' + new Date(from - new Date(from).getTimezoneOffset() * 6e4).toISOString().slice(0, 10), day: true, from, to, of: weeks.reduce((a, w) => (share(w) > share(a) ? w : a)).id };
      }),
    };
  }
  const pointsOf = (ls) => Object.fromEntries(GROUPS.map((g) => [g, ls.filter((l) => l.group === g).reduce((a, l) => a + l.points, 0)]));

  // Several hours as one, each model's rate the mix of theirs.
  function total(xs) {
    const by = new Map();
    for (const l of xs.flatMap((x) => x.lines)) {
      const t = by.get(l.key) || by.set(l.key, { key: l.key, group: l.group, models: new Set(), n: { read: 0, fresh: 0, output: 0 }, d: { read: 0, fresh: 0, output: 0 }, cost: 0, points: 0 }).get(l.key);
      l.models.forEach((m) => t.models.add(m));
      for (const k of KINDS) { t.n[k] += l.n[k]; t.d[k] += l.d[k]; }
      t.cost += l.cost; t.points += l.points;
    }
    const ls = [...by.values()].map((l) => ({ ...l, models: [...l.models].sort(), rate: l.cost / l.points })).sort((a, b) => b.cost - a.cost), est = pointsOf(ls);
    return { lines: ls, unpriced: [...new Set(xs.flatMap((x) => x.unpriced))], cost: byGroup(ls), est, sum: est.fable + est.other };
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
  const NAMES = { fable: 'Fable', other: 'Other' };
  // Violet is Fable's here; the spend's blue and orange keep their meaning.
  const TONE = { fable: 'bg-violet-500', other: 'bg-base-content/40' };
  const FIG = 'text-right text-base tabular-nums whitespace-nowrap';
  const UNDER = 'block text-right font-mono text-xs tabular-nums whitespace-nowrap text-base-content/60';
  const dot = (g) => `<span class="inline-block h-3 w-3 shrink-0 rounded-sm ${TONE[g]}"></span>`;
  const src = (href, label, tip) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener" data-title-tip="${esc(tip)}" class="whitespace-nowrap hover:text-primary">${esc(label)} <i class="ph ph-arrow-square-out"></i></a>`
    : `<span data-title-tip="${esc(tip)}">${esc(label)}</span>`);
  // The key of the colours, with the marks the graph adds.
  const key = () => `<span class="flex flex-wrap items-center gap-x-3 text-sm text-base-content/70 sm:gap-x-4 sm:text-base">${GROUPS.map((g) => `<span class="flex items-center gap-1.5">${dot(g)}${NAMES[g]}</span>`).join('')}<span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-base-content"></span>Reported</span><span class="flex items-center gap-1.5"><span class="w-4 border-t-2 border-dashed border-base-content/50"></span>Even pace</span></span>`;
  // What a figure rests on opens from the mark beside its name.
  const SOURCES = { calc: ['Calculated', 'ph-calculator'], read: ['Reported', 'ph-gauge'], fable: ['Fable limit', 'ph-chart-pie-slice'], gap: ['Gap', 'ph-warning'], times: ['Against Opus', 'ph-scales'] };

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

  // ── The graph: every week on one time line ──────────────────────────────
  const ids = (r) => r.weeks.map((w) => w.id);
  const find = (r, id) => [...r.weeks, ...r.days, ...r.rows].find((x) => x.id === id);
  const label = (x) => (x.day ? new Date(x.from).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : span(x));
  const title = (r, id) => label(find(r, id));
  // Marks over a plot are HTML placed by percent, so they keep their shape
  // while the drawing under them stretches with the pane.
  const at = (v) => v.toFixed(2) + '%';
  const plot = (body) => `<svg viewBox="0 0 100 100" preserveAspectRatio="none" class="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">${body}</svg>`;
  const rule = (v) => `<span class="pointer-events-none absolute inset-x-0 border-t border-base-300/70" style="bottom:${at(v)}"></span>`;
  const scale = (marks, max) => `<span class="relative block h-full w-full">${marks.map((v) => `<span class="absolute right-0 translate-y-1/2 font-mono text-xs tabular-nums text-base-content/60" style="bottom:${at(100 * v / max)}">${v}%</span>`).join('')}</span>`;
  // The least round number of quarters, halves or tens that holds v.
  const roof = (v) => [10, 20, 40, 50, 80, 100].find((x) => x >= v) || Math.ceil(v / 50) * 50;

  function graph(r) {
    const A = r.weeks[0].from, Z = r.weeks.at(-1).to, X = (t) => 100 * (Math.min(Z, Math.max(A, t)) - A) / (Z - A), wide = (a, z) => `left:${at(X(a))};width:${at(X(z) - X(a))}`;
    const top = roof(Math.max(1, ...r.days.map((d) => d.sum))), tall = Math.max(100, ...r.weeks.map((w) => w.sum)), Y = (v) => 100 * v / tall;
    const area = (w, of) => {
      let v = 0, d = `M${X(w.from).toFixed(2)},100`;
      for (const x of w.steps) { d += `L${X(x.t).toFixed(2)},${(100 - Y(v)).toFixed(2)}`; v += of(x); d += `L${X(x.t + HOUR).toFixed(2)},${(100 - Y(v)).toFixed(2)}`; }
      const end = w.now ? X(Math.min(w.to, (w.steps.at(-1)?.t ?? w.from) + HOUR)) : X(w.to);
      return d + `L${end.toFixed(2)},${(100 - Y(v)).toFixed(2)}V100Z`;
    };
    const fable = (x) => x.lines.reduce((a, l) => a + (l.group === 'fable' ? l.points : 0), 0);
    const now = r.weeks.at(-1), count = Math.round((Z - A) / DAY), first = new Date(A).setHours(0, 0, 0, 0);
    const dates = Array.from({ length: count + 1 }, (_, i) => new Date(first).setDate(new Date(first).getDate() + i)).filter((t, i) => i % 3 === 1 && t >= A && t + DAY <= Z);
    const say = (w) => `${span(w)}: calculated ${pc(w.sum)}, reported ${pc(w.points)}`;
    return `<div role="presentation" class="flex min-w-0 flex-col gap-2 p-2.5 sm:p-3" data-limit-graph>${key()}
      <div class="flex min-w-0 gap-1.5">
        <div class="flex w-8 shrink-0 flex-col pt-6"><div class="h-40 @2xl:h-88">${scale([0, 50, 100], tall)}</div><div class="mt-4 h-20 @2xl:h-28">${scale([0, top / 2, top], top)}</div></div>
        <div class="min-w-0 flex-1 overflow-x-auto pt-px" data-limit-scroll><div class="relative" style="min-width:${(count * 0.8).toFixed(1)}rem">
          ${r.weeks.map((w) => `<div role="option" tabindex="-1" data-limit-row="${esc(w.id)}" aria-label="${esc(say(w))}" class="absolute bottom-0 top-6 cursor-pointer rounded-sm aria-selected:bg-primary/10 not-aria-selected:hover:bg-base-200/60" style="${wide(w.from, w.to)}"></div>`).join('')}
          <div class="relative h-6 text-xs">${r.periods.map((p, i) => { const a = Math.max(A, time(p.from)), z = i + 1 < r.periods.length ? time(r.periods[i + 1].from) : Z; return z > a ? `<span class="absolute top-0 truncate border-l border-base-300 pl-1 text-base-content/60" style="${wide(a, z)}" data-title-tip="${esc(`${p.label}: a full week is ${full(p.rate.other)} at API prices, or ${full(p.rate.fable)} of Fable`)}">${esc(p.label.split(',')[0])} <span class="font-medium text-base-content">${full(p.rate.other)}</span></span>` : ''; }).join('')}</div>
          <div class="pointer-events-none relative h-40 @2xl:h-88" data-limit-climb>${[0, 50, 100].map((v) => rule(Y(v))).join('')}
            ${plot(r.weeks.map((w) => `<path d="${area(w, (x) => x.sum)}" class="fill-base-content/40"/><path d="${area(w, fable)}" class="fill-violet-500"/>`).join('')
              + `<line x1="${X(now.from).toFixed(2)}" y1="100" x2="100" y2="${(100 - Y(100)).toFixed(2)}" class="stroke-base-content/50" stroke-width="2" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`)}
            ${r.weeks.slice(1).map((w) => `<span class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-base-100" style="left:${at(X(w.from))}"></span>`).join('')}
            ${r.weeks.flatMap((w) => w.reads.map((x) => `<span class="pointer-events-auto absolute h-2 w-2 -translate-x-1/2 translate-y-1/2 rounded-full border border-base-100 bg-base-content" style="left:${at(X(x.at))};bottom:${at(Y(x.percent))}" data-title-tip="${esc(`${clock(x.at)}: Claude reported ${x.percent}%`)}"></span>`)).join('')}
            ${r.weeks.filter((w) => w.apart).map((w) => `<button type="button" data-limit-tip="gap" data-for="${esc(w.id)}" aria-haspopup="dialog" aria-label="Gap: use the records lack" class="pointer-events-auto absolute top-0 -translate-x-1/2 cursor-pointer rounded p-1 text-lg text-amber-600 hover:opacity-75" style="left:${at((X(w.from) + X(w.to)) / 2)}"><i class="ph ph-warning"></i></button>`).join('')}</div>
          <div class="pointer-events-none relative mt-4 h-20 @2xl:h-28" data-limit-days>${[0, 50, 100].map(rule).join('')}
            ${r.days.map((d) => { const tip = `${label(d)}: ${pc(d.sum)} of a week`; return `<button type="button" data-limit-day="${esc(d.id)}" aria-pressed="false" aria-label="${esc(tip)}" data-title-tip="${esc(tip)}" class="group pointer-events-auto absolute -bottom-4 top-0 cursor-pointer rounded-sm pb-4 hover:bg-primary/10 aria-pressed:bg-primary/20" style="${wide(d.from, d.to)}"><span class="flex h-full flex-col-reverse px-px">${GROUPS.map((g) => `<span class="w-full ${TONE[g]}" style="height:${at(100 * d.est[g] / top)}"></span>`).join('')}</span></button>`; }).join('')}</div>
          <div class="pointer-events-none relative h-4 font-mono text-xs tabular-nums text-base-content/60">${dates.map((t, i) => `<span class="absolute -translate-x-1/2 whitespace-nowrap" style="left:${at(X(t + DAY / 2))}">${!i ? day(t) : new Date(t).getDate() === 1 || new Date(t).getMonth() !== new Date(dates[i - 1]).getMonth() ? day(t) : new Date(t).getDate()}</span>`).join('')}</div>
        </div></div></div></div>`;
  }

  // ── A card ──────────────────────────────────────────────────────────────
  function card(r, id, { pick = '', plan = false } = {}) {
    const w = find(r, id), x = [...r.days.filter((d) => d.of === id), ...w.rows].find((y) => y.id === pick) || w;
    return `<div class="@container flex min-w-0 flex-col gap-5" data-limit-card="${esc(id)}">${sheet(x, w, plan)}${fit(r, w, x)}</div>`;
  }

  // Where a full week's dollars come from: each stretch between two readings
  // by the work done in it and how far the limit moved. The slope through a
  // period's dots is its rate, so a steeper line is a smaller week.
  function fit(r, w, x) {
    const dots = r.rows.filter((s) => !s.open && (s.points > 0 || s.work > 0));
    if (dots.length < 3) return '';
    const XM = Math.max(...dots.map((s) => s.work)) * 1.04, YM = roof(Math.max(...dots.map((s) => s.points)));
    const step = [50, 100, 200, 250, 500, 1000, 2000, 5000].find((v) => XM / v <= 5) || 10000;
    const ends = r.periods.map((p) => { const v = Math.min(XM, YM * p.rate.other); return { p, x: 100 * v / XM, y: 100 * v / p.rate.other / YM }; });
    const mine = (s) => w.rows.includes(s), order = [...dots].sort((a, b) => (a === x) - (b === x) || mine(a) - mine(b));
    return `<div class="flex min-w-0 flex-col gap-1.5" data-limit-fit><div class="flex min-w-0 items-baseline justify-between gap-x-3 text-base"><span class="font-medium">Work against the limit</span><span class="truncate text-xs text-base-content/60">a dot: between two readings</span></div>
      <div class="flex min-w-0 gap-1.5"><div class="h-40 w-8 shrink-0 @2xl:h-52">${scale([0, YM / 2, YM], YM)}</div>
        <div class="relative h-40 min-w-0 flex-1 @2xl:h-52">${[0, 50, 100].map(rule).join('')}
          ${plot(ends.map((e) => `<line x1="0" y1="100" x2="${e.x.toFixed(2)}" y2="${(100 - e.y).toFixed(2)}" class="${w.rows.some((s) => s.period === e.p.key) ? 'stroke-base-content' : 'stroke-base-content/40'}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`).join(''))}
          ${ends.map((e) => `<span class="pointer-events-none absolute whitespace-nowrap text-xs text-base-content/70 ${e.x > 70 ? '-translate-x-full pr-1' : 'pl-3'}" style="left:${at(e.x > 70 ? 100 : e.x)};top:${at(e.x > 70 ? 104 - 0.66 * e.y : 101 - e.y)}">${esc(e.p.label.split(',')[0])} <span class="font-medium text-base-content">${full(e.p.rate.other)}</span></span>`).join('')}
          ${order.map((s) => { const say = `${span(s)}: ${usd(s.work)} of work, limit moved ${pc(s.points)}`; return `<button type="button" data-limit-stretch="${esc(s.id)}" aria-pressed="${s === x}" aria-label="${esc(say)}" data-title-tip="${esc(say)}" class="absolute h-3 w-3 -translate-x-1/2 translate-y-1/2 cursor-pointer rounded-full border border-base-100 before:absolute before:-inset-1.5 hover:opacity-75 aria-pressed:ring-2 aria-pressed:ring-primary ${s.apart ? 'bg-amber-600' : mine(s) ? 'bg-base-content' : 'bg-base-content/30'}" style="left:${at(100 * s.work / XM)};bottom:${at(100 * s.points / YM)}"></button>`; }).join('')}</div></div>
      <div class="relative ml-9.5 h-4 font-mono text-xs tabular-nums text-base-content/60">${Array.from({ length: Math.floor(XM / step) + 1 }, (_, i) => `<span class="absolute ${i ? '-translate-x-1/2' : ''}" style="left:${at(100 * i * step / XM)}">${i ? usd(i * step) : '$0'}</span>`).join('')}</div>
      <div class="ml-9.5 text-xs text-base-content/60" data-title-tip="API prices, with each Fable dollar counted as many times as it uses the week faster">API $ across, Fable’s counted ×${r.ratio.toFixed(1)}; limit moved upward</div></div>`;
  }

  // One week, day or stretch worked through: each token count over its price, each
  // dollar figure over the dollars of a full week. On the plan's basis a full
  // week is what a week of the plan costs, whatever the model, and each price
  // is scaled to it.
  const SHEET = 'grid grid-cols-[minmax(0,1fr)_repeat(5,auto)] items-start gap-x-2 @2xl:gap-x-5';
  function sheet(r, w, plan) {
    const worth = (l) => (plan ? PLAN_WEEK / (100 * l.rate) : 1);
    const cell = (n, d) => (n ? `<span class="${FIG}">${tok(n)}<span class="${UNDER}">×${price(d / n * 1e6)}</span></span>` : '<span></span>');
    const basis = (on, label, tip) => `<button type="button" data-limit-basis="${on ? 'plan' : 'api'}" aria-pressed="${on === plan}" data-title-tip="${tip}" class="cursor-pointer rounded px-2 py-0.5 ${on === plan ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-primary'}">${label}</button>`;
    const badge = (l) => { const t = times(r, l, plan); return !t ? '' : l.key === 'opus' ? '<span class="px-1 font-mono text-xs text-base-content/60">1×</span>' : `<button type="button" data-limit-tip="times" data-model="${esc(l.key)}" data-for="${esc(r.id)}" aria-haspopup="dialog" aria-label="${by(t.all)} the cost of Opus" class="-my-0.5 inline-flex w-fit cursor-pointer items-center gap-0.5 rounded bg-base-200 px-1 font-mono text-xs text-base-content/70 hover:text-primary">${by(t.all)}<i class="ph ph-caret-down"></i></button>`; };
    const row = (l) => `<div class="col-span-full grid grid-cols-subgrid border-b border-base-200 py-1.5" data-limit-model="${esc(l.key)}">
      <span class="flex items-baseline gap-1 text-base">${dot(l.group)}<span class="flex flex-col"><span data-title-tip="${esc(l.models.join(', '))}">${name(l.key)}</span>${badge(l)}</span></span>
      ${KINDS.map((k) => cell(l.n[k], l.d[k] * worth(l))).join('')}
      <span class="${FIG}">${usd(l.cost * worth(l))}<span class="${UNDER}">of ${plan ? usd(PLAN_WEEK) : full(l.rate)}</span></span>
      <span class="${FIG} font-medium">${pc(l.points)}</span></div>`;
    // A week's reading is held against what was calculated by that reading.
    const off = r.day ? 0 : r.points - (r.by ?? r.sum);
    const fact = (kind, fig, tone = 'text-base-content/60') => `<button type="button" data-limit-tip="${kind}" data-for="${esc(r.id)}" aria-haspopup="dialog" class="flex cursor-pointer flex-col items-start hover:text-primary"><span class="text-xs text-base-content/60">${SOURCES[kind][0]}</span><span class="flex items-center gap-1 text-base font-medium tabular-nums"><i class="ph ${SOURCES[kind][1]} ${tone}"></i>${fig}<i class="ph ph-caret-down text-xs text-base-content/60"></i></span></button>`;
    return `<div class="${SHEET}" data-at="limit-sheet" data-at-open="usage-tab-rates" data-limit-sheet="${esc(r.id)}">
      <div class="col-span-full flex min-h-9 items-center justify-between gap-x-2 text-base"><span class="min-w-0 font-medium">${r === w ? 'Whole week' : `${esc(label(r))} <button type="button" data-limit-stretch="" aria-label="Back to the whole week" class="cursor-pointer px-1 text-base-content/60 hover:text-primary"><i class="ph ph-x"></i></button>`}</span>
        <span class="flex shrink-0 rounded-md bg-base-200 p-0.5" role="group" aria-label="Dollars">${basis(false, 'API $', 'Anthropic’s API list prices')}${basis(true, 'Plan $', `A full week is a week of Ultra, at $${PLAN} a month`)}</span></div>
      <div class="col-span-full grid grid-cols-subgrid border-b border-base-300 py-1 text-xs text-base-content/60 [&>*]:text-right">
        <span class="!text-left whitespace-nowrap">tokens<span class="max-sm:hidden"> × $/M</span></span><span data-title-tip="Tokens read from the cache">read</span>
        <span data-title-tip="Tokens written to the cache or sent outside it. Their prices differ, so the one under each is the average">new</span><span data-title-tip="Tokens the model wrote">output</span>
        <span data-title-tip="Tokens × prices. Under each, the dollars that use a full week">${plan ? 'plan $' : 'API $'}</span>
        <span data-title-tip="Dollars as a share of a full week">week</span></div>
      ${r.lines.map(row).join('')}
      <div class="col-span-full flex flex-wrap gap-x-5 gap-y-1 pt-2" data-limit-sums>${[
        fact('calc', pc(r.sum)), r.day ? '' : fact('read', pc(r.points)),
        r.week && r.est.fable ? fact('fable', pc(100 * r.est.fable / FABLE_CAP)) : '',
        Math.abs(off) >= 3 || r.apart ? fact('gap', pc(Math.abs(off)), 'text-amber-600') : ''].join('')}</div>
      ${r.unpriced.length ? `<div class="col-span-full text-base text-base-content/60">No price: ${esc(r.unpriced.join(', '))}</div>` : ''}</div>`;
  }

  // ── What a figure rests on ──────────────────────────────────────────────
  // The working as a table, then what it was worked from.
  function tip(r, id, kind, links = {}, { model = '', plan = false } = {}) {
    const x = find(r, id), WORK = 'grid items-center gap-x-3 border-b border-base-200 py-1 text-base tabular-nums [&>*:not(:first-child)]:text-right';
    const line = (cols, cells, cls = '') => `<div class="${WORK} ${cols} ${cls}">${cells.map((c) => `<span class="min-w-0">${c}</span>`).join('')}</div>`;
    const two = (label, fig, cls) => line('grid-cols-[minmax(0,1fr)_auto]', [label, fig], cls);
    const HEADS = 'text-xs text-base-content/60 !border-base-300', SUM = 'font-medium !border-0';
    const open = (href, label, say) => (href ? src(href, label, say) : esc(label));
    const from = (...a) => `<div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 border-t border-base-300 pt-2 text-base text-base-content/70">${a.join('')}</div>`;
    const box = (body) => `<div data-limit-source="${kind}"><div class="border-b border-base-300 pb-1.5 text-base font-medium">${model ? name(model) + ' against Opus' : SOURCES[kind][0]} <span class="font-normal text-base-content/60">${esc(label(x))}</span></div>${body}</div>`;
    if (kind === 'read') return box((x.week ? two(`Reset ${x.guess ? '≈ ' : ''}${esc(clock(x.from))}`, '0%') + two(esc(clock(x.seen.at)), pc(x.points), SUM)
      : two(esc(clock(x.from)), x.start + '%') + two(esc(clock(x.to)), x.end + '%') + two('Used between', pc(x.points), SUM))
      + from(open(links.live, 'Claude’s figure now', 'The account’s newest reading of the all-models limit'), open(links.readings, 'Every reading', 'From sessions’ own notices, then from the Lenovo')));
    if (kind === 'fable') return box(two('Fable’s part of the week', '≈ ' + pc(x.est.fable)) + two('÷ the most it may use', FABLE_CAP + '%') + two('Fable limit used', '≈ ' + pc(100 * x.est.fable / FABLE_CAP), SUM)
      + from(open(CAP, 'Anthropic’s Fable limit', 'Up to half of the week on Max and Ultra')));
    const then = x.by ?? x.sum;
    if (kind === 'gap') return box(two(x.week ? `Reported ${esc(clock(x.seen.at))}` : 'Reported', pc(x.points)) + two('− calculated by then', pc(then)) + two(x.points >= then ? 'Not in the session records' : 'Counted only in the records', pc(Math.abs(x.points - then)), SUM)
      + (x.apart ? `<div class="mt-1 border-t border-base-300 pt-2 text-base">${x.url ? src(x.url, x.apart, 'The report').replace('whitespace-nowrap ', '') : esc(x.apart)}</div>` : ''));
    if (kind === 'times') {
      const t = times(x, x.lines.find((y) => y.key === model), plan);
      return box([['read', 'Read'], ['fresh', 'New'], ['output', 'Output']].map(([k, n]) => two(n, by(t[k]))).join('') + two(`Opus’s tokens as ${name(model)}`, by(t.all), SUM)
        + from(plan ? 'By share of the week' : open(links.prices, 'API prices', 'Anthropic’s list prices')));
    }
    const all = x.lines.reduce((a, l) => a + KINDS.reduce((b, k) => b + l.n[k], 0), 0);
    const now = r.periods.findLast((q) => time(q.from) < x.to) || r.periods[0];
    const mark = (g) => `<span class="inline-flex items-center gap-1.5">${dot(g)}${NAMES[g]}</span>`;
    const W4 = 'grid-cols-[minmax(0,1fr)_4rem_4.25rem_3.25rem] !gap-x-2';
    const weeks = `<div class="mt-2" data-limit-full>${line(W4, ['A full week', mark('fable'), mark('other'), 'fit'], HEADS)}${r.periods.map((p) => line(W4, [p.url ? src(p.url, p.label.split(',')[0], 'Anthropic’s notice') : esc(p.label), (p.assumed ? '<span data-title-tip="Too little Fable to fit: its ratio to the others is the holiday’s">≈</span>' : '') + full(p.rate.fable), full(p.rate.other), `<span data-title-tip="The most it missed a reading by, over ${window.plural(p.n, 'stretch', 'stretches')}">±${p.miss.toFixed(1)}%</span>`], p === now ? 'font-medium' : 'text-base-content/60')).join('')}</div>`;
    const why = '<div class="pt-2 text-sm text-base-content/70">Anthropic does not publish a full week’s dollars. These fit Claude’s own readings best, so totals agree partly by design.</div>';
    const s = (icon, label, href, fig) => line('grid-cols-[1rem_minmax(0,1fr)_auto]', [`<i class="ph ${icon} text-base-content/60"></i>`, `<span class="block text-left">${open(href, label, 'Open')}</span>`, fig]);
    return box(s('ph-stack', 'Tokens used', links.records, tok(all)) + s('ph-tag', 'at API prices', links.prices, usd(x.cost.fable + x.cost.other)) + s('ph-gauge', 'of a full week', links.readings, pc(x.sum)) + weeks + why);
  }

  window.LimitRates = { hours, fold, priced, ids, title, graph, card, tip };
})();
