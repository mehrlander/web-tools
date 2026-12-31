// kits/session-usage.js — a session record as what each prompt cost and how
// much context it left behind.
//
//   SessionUsage.read(record) -> { prompts, compactions, totals }
//   SessionUsage.fromExtract(extract, { per })  the same, from a usage extract;
//                              `per(model, t)` is what to divide dollars by, for
//                              costs in another unit
//   SessionUsage.PRICES        the price table, USD per million tokens
//   SessionUsage.isOwnerPrompt(row)  a prompt the owner typed
//   SessionUsage.stepCost(step)      { context, input, read, output, written, cost,
//                              writeCost, readPrice } for one step
//   SessionUsage.sumsCost(model, sums)  { cost, read, write, output, reloadWrite,
//                              reload } for one model's token sums in an extract
//   SessionUsage.compactionName(record, at)  the compactions store's file name
//
// Pure: no network and no DOM, so the session view's Cost tab and a test read
// the same arithmetic. The record format is web-tools-private's
// sessions/README.md.
//
// A STEP is one row of `record.responses` (schema 16 on) that carries `usage`:
// one model call in the main conversation. Its context is everything the call
// read in: fresh input, cache reads and cache writes.
//
// A PROMPT is a row of `record.prompts` with no `origin`: the owner typed it.
// Rows with an origin came from another session or the harness (session-render
// keeps the same distinction for search). Each step belongs to the latest
// prompt at or before it, and a step before the first prompt to the first.
//
// THE HELPERS are the subagents the session started, whose calls are in
// `record.agents[].responses`. Each prompt's `agents` is what they cost while it
// was the latest, and `totals.agents` their whole cost. No other figure counts
// them; the harness's own `cost.totalCostUSD` does.
//
// A COMPACTION HAPPENS AT ITS BOUNDARY, the compact_boundary row of
// `record.events`. The harness can write a summary ahead of need: the context
// then drops at the boundary, minutes or hours after the summary's own time,
// which its name keeps. sessions/tools/usage.py states the rule in full.
//
// AN IDLE RE-LOAD: the prompt cache lasts an hour, so a step after a longer gap
// writes the whole context again. Read off the step itself rather than the
// clock: more than half its context written, on a context over 150,000 tokens,
// and neither the session's first step nor the first after a compaction, which
// write a fresh context for other reasons. What it costs over a warm step is
// the written tokens at the write price less the read price.
//
// A USAGE EXTRACT is web-tools-private's sessions/usage/YYYY/MM/<record
// name>.json (schema usage/1, sessions/tools/usage.py): the same rules applied
// there, in Python, kept as tokens per prompt and per model, so a view can draw
// a session without its record. It carries no dollars; fromExtract prices it
// with the table below, and node/test/session-usage-extract.test.mjs holds it
// to read() of the record it came from.
(function () {
  // Anthropic's API list prices as of 2026-12-25, USD per million tokens. A
  // cache write is priced off `input`: twice it for the one-hour cache, 1.25
  // times for the five-minute one. A model missing here gets no price.
  const PRICES = {
    'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.20 },
    'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.20 },
    'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.20 },
    'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.10 },
    'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.10 },
    'claude-haiku-5-5': { input: 1, output: 5, cacheRead: 0.10 },
  };
  const WRITE_1H = 2;
  const WRITE_5M = 1.25;
  const IDLE_CONTEXT = 150000;

  const num = (v) => (Number.isFinite(v) ? v : 0);
  const time = (iso) => { const t = Date.parse(iso || ''); return Number.isNaN(t) ? null : t; };

  const isOwnerPrompt = (p) => !!p && typeof p === 'object' && !p.origin;

  // The written tokens split by cache lifetime. An unsplit count is one-hour,
  // which is what the harness writes for the main conversation.
  function writes(u) {
    const total = num(u.cache_creation_input_tokens);
    const s = u.cache_creation;
    if (!s || typeof s !== 'object') return { total, h1: total, m5: 0 };
    const m5 = num(s.ephemeral_5m_input_tokens);
    const h1 = num(s.ephemeral_1h_input_tokens);
    // A split that does not cover the count leaves the rest as one-hour.
    return { total, h1: h1 + Math.max(0, total - h1 - m5), m5 };
  }

  // One step's tokens and, where its model is priced, its cost in dollars.
  function stepCost(step) {
    const u = (step && step.usage) || {};
    const w = writes(u);
    const input = num(u.input_tokens), read = num(u.cache_read_input_tokens), output = num(u.output_tokens);
    const context = input + read + w.total;
    const p = PRICES[step && step.model];
    if (!p) return { context, input, read, output, written: w.total, cost: null, writeCost: null, readPrice: null };
    const writeCost = (w.h1 * p.input * WRITE_1H + w.m5 * p.input * WRITE_5M) / 1e6;
    const cost = (input * p.input + read * p.cacheRead + output * p.output) / 1e6 + writeCost;
    return { context, input, read, output, written: w.total, cost, writeCost, readPrice: p.cacheRead };
  }

  // The compactions store names a summary `<day>-<short>-<UTC time>.md`, the
  // time to the second: 2026-11-03-b2cdc8ac-20261105T032503Z.
  function compactionName(record, at) {
    const r = record || {};
    const stamp = String(at || '').replace(/[-:]/g, '').slice(0, 15);
    return r.day && r.short && stamp.length === 15 ? r.day + '-' + r.short + '-' + stamp + 'Z' : '';
  }

  // The prompt a time belongs to: the latest at or before it, else the first.
  function owner(prompts, t) {
    let j = 0;
    for (let k = 0; k < prompts.length; k++) if (prompts[k].t != null && prompts[k].t <= t) j = k;
    return prompts[j] || null;
  }
  // The time each compaction took effect: its own, or its boundary's where the
  // summary was written ahead.
  function swap(comps, events) {
    const bounds = (Array.isArray(events) ? events : [])
      .filter((e) => e && e.data && e.data.subtype === 'compact_boundary' && time(e.at) != null)
      .map((e) => ({ t: time(e.at), ahead: !!e.data.compactMetadata && e.data.compactMetadata.precomputed === true }))
      .sort((a, b) => a.t - b.t);
    const written = comps.map((c) => c.t);
    comps.forEach((c, i) => {
      if (bounds.some((b) => Math.abs(b.t - written[i]) <= 60000)) return;
      const late = bounds.find((b) => b.ahead && b.t > written[i] && b.t < (written[i + 1] ?? Infinity));
      if (late) c.t = late.t;
    });
  }
  function markCompactions(prompts, comps) {
    for (const c of comps) {
      const row = owner(prompts, c.t);
      if (row) { row.compaction = true; c.prompt = row.n; }
    }
  }

  function read(record) {
    const r = record || {};
    const measured = Array.isArray(r.responses) && r.responses.length > 0;
    const harness = r.cost && Number.isFinite(r.cost.totalCostUSD) ? r.cost.totalCostUSD : null;

    const prompts = [];
    (Array.isArray(r.prompts) ? r.prompts : []).forEach((p, i) => {
      if (!isOwnerPrompt(p)) return;
      prompts.push({ n: prompts.length + 1, prompt: i, at: p.at || '', t: time(p.at),
                     steps: 0, context: null, cost: 0, rest: 0, reload: 0, reloads: 0, agents: 0,
                     compaction: false, unpriced: false });
    });

    const comps = (Array.isArray(r.injected) ? r.injected : [])
      .filter((x) => x && x.kind === 'compaction' && time(x.at) != null)
      .map((x) => ({ at: x.at, t: time(x.at), name: compactionName(r, x.at),
                     chars: Number.isFinite(x.chars) ? x.chars : String(x.body || x.head || '').length,
                     before: null, after: null, prompt: null }))
      .sort((a, b) => a.t - b.t);
    swap(comps, r.events);

    const stepsOf = (rows) => {
      const steps = [];
      for (const x of Array.isArray(rows) ? rows : []) {
        if (!x || !x.usage) continue;
        const t = time(x.at);
        if (t == null) continue;
        const c = stepCost(x);
        if (!c.context) continue;
        steps.push({ t, model: x.model || '', ...c });
      }
      return steps.sort((a, b) => a.t - b.t);
    };
    const steps = stepsOf(measured ? r.responses : []);

    const unpriced = new Set();
    let modelled = 0, reloadTotal = 0, reloadCount = 0, ci = 0, fresh = true;
    for (const s of steps) {
      // A compaction between the previous step and this one: this step opens
      // the new context, so it cannot be an idle re-load.
      while (ci < comps.length && comps[ci].t < s.t) { fresh = true; ci++; }
      const row = owner(prompts, s.t);
      const idle = !fresh && s.context > IDLE_CONTEXT && s.written > s.context / 2;
      fresh = false;
      if (s.cost == null) unpriced.add(s.model || '(no model)');
      const reload = idle && s.cost != null ? s.writeCost - s.written * s.readPrice / 1e6 : 0;
      if (s.cost != null) modelled += s.cost;
      if (idle) { reloadTotal += reload; reloadCount++; }
      if (!row) continue;
      row.steps++;
      row.context = s.context;
      if (s.cost == null) row.unpriced = true;
      else row.cost += s.cost;
      if (idle) { row.reload += reload; row.reloads++; }
    }
    for (const p of prompts) p.rest = p.cost - p.reload;
    let agents = 0;
    for (const s of measured && Array.isArray(r.agents) ? r.agents.flatMap((a) => stepsOf(a && a.responses)) : []) {
      if (s.cost == null) { unpriced.add(s.model || '(no model)'); continue; }
      agents += s.cost;
      const row = owner(prompts, s.t);
      if (row) row.agents += s.cost;
    }

    // Each compaction's context either side.
    for (const c of comps) {
      for (const s of steps) {
        if (s.t <= c.t) c.before = s.context;
        else { c.after = s.context; break; }
      }
    }
    markCompactions(prompts, comps);

    return {
      prompts: prompts.map(({ t, ...p }) => p),
      compactions: comps.map(({ t, ...c }) => c),
      totals: {
        measured,
        modelled: measured ? modelled : null,
        agents,
        harness,
        reload: reloadTotal,
        reloads: reloadCount,
        steps: steps.length,
        prompts: prompts.length,
        compactions: comps.length,
        unpriced: [...unpriced].sort(),
      },
    };
  }

  // An extract's token sums for one model, priced, or null where it has no
  // price: `cost` and its parts `read` (cached and new input), `write` (every
  // cache write) and `output`. The idle re-loads in `write` are priced twice:
  // `reloadWrite` is what they wrote, at the full write price, and `reload` is
  // what they cost over the warm reads they took the place of.
  function sumsCost(model, m) {
    const p = PRICES[model];
    if (!p) return null;
    const v = (k) => num(m && m[k]);
    const wrote = (h1, m5) => (v(h1) * p.input * WRITE_1H + v(m5) * p.input * WRITE_5M) / 1e6;
    const read = (v('input') * p.input + v('cache_read') * p.cacheRead) / 1e6, output = v('output') * p.output / 1e6;
    const write = wrote('cache_write_1h', 'cache_write_5m'), reloadWrite = wrote('reload_write_1h', 'reload_write_5m');
    return { cost: read + write + output, read, write, output, reloadWrite, reload: reloadWrite - v('reload_written') * p.cacheRead / 1e6 };
  }

  function fromExtract(extract, opts = {}) {
    const e = extract || {};
    const per = opts.per || (() => 1);
    const unpriced = new Set();
    let modelled = 0, reloadTotal = 0, reloadCount = 0, stepCount = 0, agents = 0;
    // One bucket's models priced into a row, or into the totals alone.
    const price = (b, row) => {
      const t = row ? row.t : time(e.last_step_at);
      for (const [model, m] of Object.entries((b && b.agents && b.agents.models) || {})) {
        const c = sumsCost(model, m);
        if (!c) { unpriced.add(model || '(no model)'); continue; }
        agents += c.cost / per(model, t);
        if (row) row.agents += c.cost / per(model, t);
      }
      for (const [model, m] of Object.entries((b && b.models) || {})) {
        const c = sumsCost(model, m);
        if (!c) {
          unpriced.add(model || '(no model)');
          if (row) row.unpriced = true;
          continue;
        }
        const by = per(model, t);
        modelled += c.cost / by;
        reloadTotal += c.reload / by;
        if (row) { row.cost += c.cost / by; row.reload += c.reload / by; }
      }
      reloadCount += num(b && b.reloads);
      stepCount += num(b && b.steps);
    };

    const prompts = (Array.isArray(e.prompts) ? e.prompts : []).map((p, k) => {
      const row = { n: k + 1, prompt: num(p.index), at: p.at || '', t: time(p.at),
                    steps: num(p.steps), context: Number.isFinite(p.context) ? p.context : null,
                    cost: 0, rest: 0, reload: 0, reloads: num(p.reloads), agents: 0, compaction: false, unpriced: false };
      price(p, row);
      row.rest = row.cost - row.reload;
      return row;
    });
    if (e.unowned) price(e.unowned, null);

    const comps = (Array.isArray(e.compactions) ? e.compactions : [])
      .filter((x) => x && time(x.at) != null)
      .map((x) => ({ at: x.at, t: time(x.swapped_at) ?? time(x.at), name: compactionName(e, x.at), chars: num(x.chars),
                     before: Number.isFinite(x.context_before) ? x.context_before : null,
                     after: Number.isFinite(x.context_after) ? x.context_after : null, prompt: null }))
      .sort((a, b) => a.t - b.t);
    markCompactions(prompts, comps);

    return {
      prompts: prompts.map(({ t, ...p }) => p),
      compactions: comps.map(({ t, ...c }) => c),
      totals: {
        measured: true,
        modelled,
        agents,
        harness: Number.isFinite(e.harness_cost) ? e.harness_cost : null,
        reload: reloadTotal,
        reloads: reloadCount,
        steps: stepCount,
        prompts: prompts.length,
        compactions: comps.length,
        unpriced: [...unpriced].sort(),
      },
    };
  }

  window.SessionUsage = { PRICES, WRITE_1H, WRITE_5M, IDLE_CONTEXT, isOwnerPrompt, stepCost, sumsCost, compactionName, read, fromExtract };
})();
