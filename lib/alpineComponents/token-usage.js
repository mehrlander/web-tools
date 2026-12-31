// token-usage.js — the Token usage tab of the app's Activity row: where token spending
// goes across every recorded session, as one list of sessions with the picked
// session's detail beside it, and those tokens beside Claude's weekly limit.
//
// web-tools-private keeps one usage extract per session,
// sessions/usage/YYYY/MM/<record name>.json (schema usage/1, written at every
// Stop by sessions/tools/usage.py): tokens and times, no dollars. This view
// lists that folder (kits/dated-store.js), reads each file as a blob by its
// sha, and folds them with kits/usage-readings.js, which prices them from
// kits/session-usage.js's table. A read file is kept in this browser under its
// sha (UserCalls.shaStore, a database signing out deletes), so a later visit
// reads the listing and the files that changed.
//
// Mounted by estate.js as x-data="tokenUsage(cfg)":
//
//   cfg.label(short)          the session's title, from the sessions index, or ''
//   cfg.sessionHref(short)    the session's address in the app
//   cfg.compactionHref(name)  a compaction summary's address
//   cfg.openCompaction(name)  open that summary in the Compactions tab
//   cfg.shown()               whether this tab is the one on screen
//
// SESSIONS is a list and its cards (kits/linked-swiper.js). The first row and
// card are all the sessions together; the others are one session each, dearest
// first. Every card has the same parts in the same order, because each is
// UsageReadings.fold over all the extracts or over one:
//
//   the split     five parts of the spend, each with its figure
//   next message  what the next message costs now, and once the cache lapses
//   the chart     all: what each day used. One session: each prompt's cost
//                 behind its context, with its compactions (kits/usage-chart.js)
//   re-loads      by what ended the idle gap
//   calls         prompts binned by their model calls
//   compactions   all: a dot each over the break-even curve, which picks its
//                 session. One session: a row each, with the way to its summary
//
// THE STRIP OVER THE LIST IS THE LEGEND AND THE SORT. A part tapped there, or
// on a card's split, orders the list by that part, puts that part's figure on
// each row, and fades the other parts wherever they are drawn.
//
// THE UNIT is percent of a week's limit, or dollars at API list prices. The
// percent is an estimate: dollars over the rate fitted to the readings of the
// limit (LimitRates.fold's `per`). Without that file the view shows dollars.
//
// RATES, the second tab, is a list and its cards again (kits/limit-rates.js),
// from sessions/limit/stretches.json: what a full week buys, then a row a
// week. The mark beside a figure's name opens what the figure rests on. It is
// drawn before the tab opens, so a look link can point into it.
//
// A tap picks, sorts or marks where it stands. The ways out are the arrow in a
// session's card head, a compaction's arrow and its mark on the chart.
//
// A hue means one thing on every chart (UsageChart.HUES): blue is reading the
// context, orange an idle re-load, green the helpers a session started, and
// grey the rest. Calls per prompt is about none of them, so its two bars are
// the text colour, one filled and one outlined. "≈" leads an estimate, and "→"
// stands between a before and an after.
//
// The scatter's fill- and stroke- classes on theme colours compile because the
// app boots through lib/gh-boot.js, which registers the theme colours with
// Tailwind.
(() => {
  const ROOT = 'sessions/usage';
  const CACHE = 'web-tools-usage';
  // Blob reads in flight on a first open. Measured 2026-12-13 through a cloud
  // session's proxy, 100 extracts by sha: 4.1 and 3.9 s at 8, 2.2 and 2.2 s
  // at 16, none failed.
  const READS = 16;
  const esc = (s) => window.esc(String(s ?? ''));
  // The extracts in hand, by record name: { sha, data }. Outside Alpine: two
  // hundred objects nothing on the page reacts to.
  const EXTRACTS = new Map();

  const TABS = [
    { key: 'sessions', label: 'Sessions', icon: 'ph-list-bullets', tip: 'Sessions: what each one used, and on what' },
    { key: 'rates', label: 'Rates', icon: 'ph-percent', tip: 'Rates: what a full week buys, and how well that fits each week' },
  ];
  const LIMIT = 'sessions/limit/stretches.json';
  const SNAPSHOT = 'state/account-usage.json';
  const PRICING = 'https://platform.claude.com/docs/en/about-claude/pricing';
  const PERIODS = [{ days: 'now', label: 'Current' }, { days: 7, label: '7d', tip: 'The last 7 days' }, { days: 30, label: '30d', tip: 'The last 30 days' }, { days: 0, label: 'All' }];
  const UNITS = [
    { key: 'week', label: '%', tip: '≈ percent of one week\u2019s limit' },
    { key: 'usd', label: '$', tip: 'API list prices for these tokens, not what a subscription bills' },
  ];
  // A label is short, and its tip says the rest.
  const PARTS = [
    { key: 'read', label: 'Reads', tip: 'Context reads: each model call reads the whole context from the cache' },
    { key: 'reload', label: 'Re-loads', tip: 'Re-loads: a call that writes most of a large context to the cache again, usually after > 1 h idle' },
    { key: 'write', label: 'Writes', tip: 'Other cache writes: what each call adds to the cache + the first write after a compaction' },
    { key: 'output', label: 'Output', tip: 'What the model wrote' },
    { key: 'agents', label: 'Helpers', tip: 'Everything the subagents a session started used' },
  ];
  // The list's order: a part, all of them, or the next message.
  const SORTS = [...PARTS, { key: 'next', label: 'Next message', tip: 'What the next message to each session costs now' }, { key: 'cost', label: 'Total', tip: 'All five parts' }];
  // The row and card of all the sessions together.
  const ALL = '*';
  const ENDERS = {
    owner: ['Owner', 'A prompt the owner typed'],
    session: ['Session', 'A message from another Claude session, or its handback'],
    pr: ['PR', 'GitHub activity on a watched pull request'],
    task: ['Task', 'A background command or agent that finished'],
    schedule: ['Schedule', 'A scheduled trigger'],
    agent: ['Subagent', 'A subagent handing back'],
    restart: ['Restart', 'The session restarted or resumed'],
    other: ['Other', 'Anything else, or nothing recorded in the gap'],
    unlisted: ['Unlisted', 'Counted before re-loads were listed one by one'],
  };
  const TIPS = {
    earlier: 'A turn counts whole in each period it ran in: its calls have no dates of their own',
    prompts: 'Prompts the owner typed that the model answered',
    calls: 'Model calls: each request a session made of the model',
    gap: 'Median gap before the re-load',
    even: 'The calls after a compaction that pay for it, by reading a smaller context',
  };

  const GRID = 'grid min-w-0 items-center gap-x-2';
  const LINE = 'border-b border-base-200 py-1.5';
  // A table's head row: its columns named once, so a row carries figures alone.
  const HEAD = 'border-b border-base-300 py-1 text-xs text-base-content/60';
  // A session's row: the day, the name, its split, its figure.
  const ROW = GRID + ' cursor-pointer grid-cols-[3.25rem_minmax(0,1fr)_2rem_3.75rem] @md:grid-cols-[3.25rem_minmax(0,1fr)_6rem_4rem] border-b border-base-200 px-2.5 py-1.5 aria-selected:bg-primary/10 not-aria-selected:hover:bg-base-200/60';
  const ENDS = GRID + ' grid-cols-[minmax(0,1fr)_3.25rem_3.75rem_3rem_4rem]';
  const BINS = GRID + ' grid-cols-[3.5rem_minmax(0,1fr)_2.5rem_3.25rem_2.5rem_3.5rem]';
  const COMP = GRID + ' grid-cols-[3.25rem_minmax(0,1fr)_3.5rem_3.75rem_1.25rem] @xl:grid-cols-[3.25rem_minmax(0,1fr)_4rem_4.5rem_5rem_1.25rem]';
  const WHEN = 'whitespace-nowrap font-mono text-xs tabular-nums text-base-content/60';
  const BAR = 'flex h-2.5 min-w-0 overflow-hidden rounded-sm bg-base-200/70';
  const FIG = 'justify-self-end whitespace-nowrap text-right text-base tabular-nums';
  const DIM = FIG + ' text-base-content/60';
  const OUT = '-m-1.5 flex shrink-0 self-center rounded p-1.5 text-base leading-none text-base-content/50 hover:text-primary';
  const out = (href, tip, of) => `<a href="${esc(href)}" data-usage-out="${esc(of)}" aria-label="${tip}" data-title-tip="${tip}" class="${OUT}"><i class="ph ph-arrow-right"></i></a>`;
  const span = (cls, text, tip) => `<span class="${cls}"${tip ? ` data-title-tip="${esc(tip)}"` : ''}>${esc(text)}</span>`;
  // The scatter's plot is 170 tall under a 520px pane and 200 from there, with
  // 30 above it and 36 for the axis under it.
  const PLOT = { narrow: 170, wide: 200, at: 520 };
  // Calls per prompt takes no hue of the spend's: both bars are the text
  // colour, the calls filled and the prompts outlined.
  const INK = { prompts: 'border border-base-content/60', calls: 'bg-base-content/60' };
  // The share of a card's split that has room for its figure on a phone.
  const ONBAR = 0.13;
  const INKS = { read: 'text-white', reload: 'text-white', write: 'text-base-content', output: 'text-base-content', agents: 'text-base-content' };
  const CHIP = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1.5 max-sm:px-2 max-sm:py-0.5 text-sm font-medium transition-colors';
  const ONCHIP = 'bg-primary/10 text-primary', OFFCHIP = 'bg-base-200/60 text-base-content/60 hover:text-base-content';

  const count = (n) => Math.round(n).toLocaleString('en-US');
  // A day (YYYY-MM-DD) or a time as a short date, the day as written and the
  // time in the reader's zone.
  const dayOf = (iso) => {
    const bare = /^\d{4}-\d{2}-\d{2}$/.test(iso || '');
    const t = new Date(bare ? iso + 'T12:00:00Z' : iso);
    return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString([], { month: 'short', day: 'numeric', ...(bare ? { timeZone: 'UTC' } : {}) });
  };

  // The compactions as a scatter, a string like kits/usage-chart.js's chart
  // and for its reasons: the context before each across, the calls that
  // followed it up on a log scale that still has a zero, and the break-even
  // curve of the typical compaction dashed across, the ground under it tinted.
  // A dot is named by data-usage-dot (the summary's name) and gives its row's
  // figures in a title-tip, under the session's name (o.name, cut short: a
  // title-tip does not scroll).
  const brief = (s, n = 48) => { const cs = [...s]; return cs.length > n ? cs.slice(0, n - 1).join('').trimEnd() + '…' : s; };
  function scatter(c, W, o = {}) {
    const C = window.UsageChart, R = window.UsageReadings;
    const hue = C.HUES;
    const L = 40, RP = 10, T = 30, PH = o.ph || PLOT.narrow, FOOT = T + PH, H = FOOT + 36, FS = 12;
    const rows = c.rows.filter((x) => x.before != null && x.calls != null);
    const xMax = Math.max(250000, Math.ceil(Math.max(0, ...rows.map((x) => x.before)) / 250000) * 250000);
    const decades = Math.max(2, Math.ceil(Math.log10(1 + Math.max(0, ...rows.map((x) => x.calls)))));
    const pw = W - L - RP;
    const f = (v) => Math.round(v * 10) / 10;
    const X = (v) => L + (v / xMax) * pw;
    const Y = (v) => FOOT - (Math.log10(1 + v) / decades) * PH;
    const ink = 'fill="currentColor"';
    const S = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="block select-none" font-size="${FS}" role="img" aria-label="Each compaction: the context before it and the calls that followed">`];
    S.push(`<text x="0" y="12" ${ink} fill-opacity=".7">calls after</text>`);
    for (let d = 0; d <= decades; d++) {
      const v = 10 ** d, y = f(Y(v));
      S.push(`<line x1="${L}" x2="${W - RP}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".12"/>`
        + `<text x="${L - 6}" y="${f(y + 4)}" text-anchor="end" ${ink} fill-opacity=".55">${v.toLocaleString('en-US')}</text>`);
    }
    S.push(`<line x1="${L}" x2="${W - RP}" y1="${FOOT}" y2="${FOOT}" stroke="currentColor" stroke-opacity=".3"/>`);
    const step = pw / (xMax / 250000) >= 56 ? 250000 : 500000;
    for (let v = 0; v <= xMax; v += step) {
      S.push(`<text x="${f(X(v))}" y="${FOOT + 14}" text-anchor="${v ? (v >= xMax ? 'end' : 'middle') : 'start'}" ${ink} fill-opacity=".55">${C.tok(v)}</text>`);
    }
    S.push(`<text x="${W - RP}" y="${FOOT + 30}" text-anchor="end" ${ink} fill-opacity=".7">context before</text>`);
    // Break-even: under the curve a compaction has not yet paid for itself.
    const pts = [];
    for (let i = 0; i <= 80; i++) {
      const x = (xMax * i) / 80, y = R.breakEven(x, c.typical);
      if (y != null && y <= 10 ** decades) pts.push([f(X(x)), f(Y(y))]);
    }
    if (pts.length > 1) {
      const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
      S.push(`<path data-usage-even-ground d="${line} L${pts[pts.length - 1][0]},${FOOT} L${pts[0][0]},${FOOT} Z" fill="currentColor" fill-opacity=".06"/>`
        + `<path data-usage-even d="${line}" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="4 3"/>`);
      // Its name sits over its right-hand end, above the curve along the
      // whole of its own length: the curve falls to the right.
      const end = pts[pts.length - 1], NAME = '≈ break-even', span = NAME.length * FS * 0.54;
      const over = Math.min(...pts.filter((q) => q[0] >= end[0] - span).map((q) => q[1]));
      S.push(`<text data-usage-even-name x="${end[0]}" y="${f(over - 6)}" text-anchor="end" ${ink} fill-opacity=".7">${NAME}</text>`);
    }
    const dot = (x) => {
      const cx = f(X(x.before)), cy = f(Y(x.calls));
      const tip = [dayOf(x.at), C.tok(x.before) + ' → ' + (x.after != null ? C.tok(x.after) : '?'), window.plural(x.calls, 'call'),
                   x.cost != null ? 'cost ≈ ' + o.money(x.cost) : '', x.saved != null ? 'saved ' + o.money(x.saved) : ''].filter(Boolean).join(' · ');
      const who = brief(String((o.name ? o.name(x) : '') || x.ask || x.short || ''));
      return `<g data-usage-dot="${esc(x.name)}" data-title-tip="${esc(tip)}" data-title-tip-lead="${esc(who)}" class="cursor-pointer outline-none">`
        + `<circle cx="${cx}" cy="${cy}" r="9" fill="transparent"/>`
        + (x.paid
          ? `<circle cx="${cx}" cy="${cy}" r="3.5" fill="${hue.a}" fill-opacity=".5"/>`
          : `<circle cx="${cx}" cy="${cy}" r="3.5" class="fill-base-100" stroke="currentColor" stroke-opacity=".8" stroke-width="1.5"/>`)
        + '</g>';
    };
    // Filled where it paid for itself. The hollow ones, which have not, are
    // drawn last, on top.
    for (const x of rows.filter((x) => x.paid)) S.push(dot(x));
    for (const x of rows.filter((x) => !x.paid)) S.push(dot(x));
    S.push('</svg>');
    return S.join('');
  }

  // For the suite: the drawing and the vocabulary, without a page.
  window.TokenUsage = { scatter, day: dayOf, TABS, SORTS, EXTRACTS, PLOT };

  const note = (e, why) => window.__note?.(e, { where: 'alpineComponents/token-usage.js', why });
  document.addEventListener('alpine:init', () => Alpine.data('tokenUsage', (cfg = null) => {
  // Not on `this`: a name Alpine does not know lands on the app. `usd` is the
  // reading in dollars, `per` the rate, `sizes` the observer of drawn charts.
  let root = null, reader = null, clock = 0, sizes = null, swiper = null, weekly = null, weeks = null, source = null, usd = null, per = null, order = '', drawn = 0;
  return {
    description: 'Token usage: where token spending goes across every recorded session, read from the session store\'s usage extracts. One list of sessions, each with its split into context reads, idle re-loads, other cache writes, output and helper agents, beside a card for the picked session: its chart, its next message, its re-loads, its calls per prompt and its compactions. The figures are percent of a week\'s limit or API dollars. A second tab, Rates, shows what 1% of a week buys and works each week from tokens to API dollars to percent.',
    cfg,
    loading: true, error: '', done: 0, of: 0, missed: 0, old: 0,
    pane: 'sessions', sort: 'cost', unit: 'week', days: 'now', sel: ALL, r: null, readAt: 0,
    limit: null, live: null, limitError: '', limitSel: '', limitPlan: false,
    get store() { return window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private'; },
    get token() { return window.GH.token(); },

    template: `
      <div class="@container flex min-h-0 min-w-0 flex-1 flex-col gap-2" data-usage @pointerover="partOver($event)" @pointerleave="markPart('')">
        <div class="flex min-w-0 flex-none flex-wrap items-center gap-x-3 gap-y-1.5">
          <div class="flex flex-none gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="tablist" aria-label="Token usage" data-slot="frame:subtabs">
            ${TABS.map((p) => `
            <button type="button" role="tab" data-at="usage-tab-${p.key}" @click="show('${p.key}')" :aria-selected="pane === '${p.key}'"
                    aria-label="${p.label}" data-title-tip="${p.tip}"
                    class="flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 sm:px-3 text-base font-medium transition-colors"
                    :class="pane === '${p.key}' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
              <i class="ph ${p.icon} text-lg"></i><span>${p.label}</span></button>`).join('')}
          </div>
          <div x-show="pane === 'sessions'" class="flex shrink-0 items-center gap-1" data-slot="frame:period" role="group" aria-label="Period">
            ${PERIODS.map((p) => `
            <button type="button" data-at="usage-days-${p.days || 'all'}" @click="period('${p.days}')" :aria-pressed="chosen == '${p.days}'" class="${CHIP} whitespace-nowrap"
                    ${p.days === 'now' ? `x-show="reset" :data-title-tip="reset ? 'Since the weekly limit reset, ' + clock(reset) : ''"` : p.tip ? `data-title-tip="${p.tip}"` : ''}
                    :class="chosen == '${p.days}' ? '${ONCHIP}' : '${OFFCHIP}'">${p.label}</button>`).join('')}
          </div>
          <div x-show="pane === 'sessions' && limit" class="flex shrink-0 items-center gap-1" role="group" aria-label="Unit">
            ${UNITS.map((u) => `
            <button type="button" data-at="usage-unit-${u.key}" @click="units('${u.key}')" :aria-pressed="unit === '${u.key}'" data-title-tip="${esc(u.tip)}" aria-label="${esc(u.tip)}" class="${CHIP}"
                    :class="unit === '${u.key}' ? '${ONCHIP}' : '${OFFCHIP}'">${u.label}</button>`).join('')}
          </div>
          <div x-show="r || loading" class="ml-auto flex min-h-8 min-w-0 items-center gap-x-2 text-sm text-base-content/60" data-usage-line>
            <span class="flex min-w-0 items-center justify-end @2xl:min-w-60">
              <span x-show="loading && !r" class="flex min-w-0 items-center gap-2" role="status">
                <span class="loading loading-spinner loading-xs shrink-0"></span>
                <span class="truncate tabular-nums" x-text="progress"></span>
              </span>
              <a x-show="r" :href="sourceHref" target="_blank" rel="noopener" data-usage-source data-title-tip="The usage files on GitHub"
                 class="flex min-w-0 items-center gap-1 hover:text-primary">
                <i class="ph ph-github-logo shrink-0 text-base"></i><span class="hidden truncate tabular-nums @2xl:inline" x-text="span"></span></a>
            </span>
            <button type="button" class="btn btn-ghost btn-sm btn-square shrink-0" @click="refresh()" :disabled="loading"
                    :data-title-tip="readNote" aria-label="Read the usage files again">
              <i class="ph ph-arrows-clockwise text-lg" :class="loading && 'animate-spin'"></i></button>
          </div>
        </div>

        <p x-show="!loading && !token" class="text-base text-base-content/60">
          Token usage reads the private registry: add a token on Repos.</p>
        <div x-show="error" class="alert alert-error px-3 py-2">
          <i class="ph ph-warning-circle"></i><span x-text="error"></span>
        </div>
        <p x-show="missed || old" class="text-base" data-usage-unread><i class="ph ph-warning text-warning mr-1"></i><span x-text="unreadNote"></span></p>

        <section x-show="r && pane === 'sessions'" data-shown="content" data-at="usage-sessions" data-at-open="usage-tab-sessions" class="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
          <div class="scroll-strip flex flex-none items-center gap-0.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Sort by" data-at="usage-sort" data-slot="frame:sort">
            ${SORTS.map((p) => `
            <button type="button" data-usage-sort="${p.key}" @click="sortBy('${p.key}')" :aria-pressed="sort === '${p.key}'" data-title-tip="${esc(p.tip)}"
                    class="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm font-medium"
                    :class="sort === '${p.key}' ? 'bg-primary/10 text-primary' : 'text-base-content/70 hover:text-primary'">
              ${p.key === 'next' ? '<i class="ph ph-chat-circle-dots text-base"></i>' : p.key === 'cost' ? '<i class="ph ph-sigma text-base"></i>' : `<span class="h-3 w-3 shrink-0 rounded-sm" :class="r && tone.${p.key}" data-usage-part="${p.key}"></span>`}<span>${p.label}</span></button>`).join('')}
          </div>
          <div x-ref="root" class="max-sm:-mx-4" data-pattern="linked-swiper">
            <div x-ref="list" role="listbox" aria-label="Sessions by what they used" data-part="list" class="@container"></div>
            <div x-ref="card" data-part="detail" @click="cardTap($event)"></div>
          </div>
        </section>

        <section x-show="pane === 'rates'" data-shown="content" data-at="usage-rates" data-at-open="usage-tab-rates" class="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5" @click="limitTap($event)">
          <p x-show="limitError" class="text-base" data-limit-error><i class="ph ph-warning text-warning mr-1"></i><span x-text="limitError"></span></p>
          <p x-show="!limit && !limitError" class="text-base text-base-content/60" role="status">Reading the limit</p>
          <div x-show="limit" x-ref="limitRoot" class="max-sm:-mx-4" data-pattern="linked-swiper">
            <div x-ref="limitList" role="listbox" aria-label="Weeks of the limit" data-part="list" class="@container"></div>
            <div x-ref="limitCard" data-part="detail"></div>
          </div>
        </section>
      </div>`,

    init() {
      root = this.$el;
      window.mountTemplate(this);
      // What the next message costs moves with the clock.
      clock = setInterval(() => {
        if (root.isConnected && this.r && this.pane === 'sessions' && this.cfg?.shown?.() !== false && !root.contains(document.activeElement)) this.refold();
      }, 60000);
      // A reader coming back to the tab gets the store as it is now.
      if (this.cfg?.shown) this.$watch(() => this.cfg.shown(), (on) => {
        if (on && this.readAt && Date.now() - this.readAt > 60000) this.refresh('return');
      });
      // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
      // section and Ctrl or Cmd+R run it. Inquiry refresh-shortcut-k8qopw.
      // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
      // what the rows are built from, for the FAB sidebar's Data tab and
      // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
      window.ViewDeclarations?.declare?.('token-usage', { model: /* view-model */ {
        shape: 'mixed', row: 'One session and what its token use cost, or its next message would; the first row is every session together. Under Rates, one week of the limit; the first row is what a full week buys.',
        key: 'the session\'s day and short id, as its usage file is named; under Rates the week\'s, from its first reading',
        sources: [
          { source: 'GET /repos/mehrlander/web-tools-private/git/trees/main:sessions/usage?recursive=1', kind: 'endpoint', role: 'base', note: 'each file\'s name and blob sha' },
          { source: 'GET /repos/mehrlander/web-tools-private/git/blobs/{sha}', kind: 'endpoint', role: 'base', cache: 'indexedDB:web-tools-usage/blobs', note: 'each usage file, whose fields the row is computed from' },
          { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'short session id', note: 'the session\'s title, else its opening ask' },
          { source: 'mehrlander/web-tools-private:state/session-topics.json', kind: 'file', role: 'joined', on: 'session record id', cache: 'indexedDB:wt-session-topics-slim/blobs', note: 'read at the background branch: Gemini\'s title, where the session record has none' },
          { source: 'memory:SessionUsage.PRICES', kind: 'browser', role: 'joined', on: 'model', note: 'the API list prices the dollars are worked out from; a table in lib/kits/session-usage.js, not stored data' },
          { source: 'mehrlander/web-tools-private:sessions/limit/stretches.json', kind: 'file', role: 'base', note: 'readings of Claude\'s weekly limit and the tokens by model between them, which give the percent of a week' },
          { source: 'mehrlander/web-tools-private:state/account-usage.json', kind: 'file', role: 'joined', on: 'the week', note: 'read at the background branch: the limit now' },
        ],
      } /* /view-model */ });
      window.ViewDeclarations?.declare?.('token-usage', { refresh: [{
        label: 'Read the usage files again', kind: 're-read', run: () => this.refresh() }] });
      window.GH.job('Token usage: usage records', 'arrival', () => this.start());
    },
    destroy() {
      window.ViewDeclarations?.forget('token-usage', 'Read the usage files again');
      clearInterval(clock);
      sizes?.disconnect();
      swiper?.destroy();
      weekly?.destroy();
      this.closeSource();
      swiper = weekly = sizes = null;
    },

    async deps() {
      if (!window.TitleTip) await gh.load('kits/title-tip.js');
      if (!window.PanelTip) await gh.load('kits/panel-tip.js');
      if (!window.SessionUsage) await gh.load('kits/session-usage.js');
      if (!window.UsageChart) await gh.load('kits/usage-chart.js');
      if (!window.UsageReadings) await gh.load('kits/usage-readings.js');
      if (!window.LimitRates) await gh.load('kits/limit-rates.js');
      if (!window.DatedStore) await gh.load('kits/dated-store.js');
      if (!window.Traffic) await gh.load('kits/traffic.js');
      if (!window.UserCalls) await gh.load('kits/user-calls.js');
      if (!window.swipeDeck) await gh.load('kits/swipe-deck.js');
      if (!window.dragSplitter) await gh.load('kits/drag-splitter.js');
      if (!window.linkedSwiper) await gh.load('kits/linked-swiper.js');
    },

    async start() {
      try {
        await this.deps();
        if (!this.token) return;
        reader = new GH({ token: this.token, repo: this.store, ref: 'main' });
        // Both, then one drawing: the figures are in the limit's unit.
        await Promise.all([this.read(), this.readLimit()]);
        this.refold();
      } catch (e) {
        this.error = ROOT + ': ' + (e?.message || e);
        note(e, this.r ? 'the readings stay as they were last drawn' : 'there is nothing to draw');
      } finally {
        this.loading = false;
      }
    },
    async refresh(cause = 'tap') {
      if (this.loading) return;
      this.loading = true; this.error = '';
      await window.GH.job('Token usage: usage records', cause, () => this.start());
    },

    // A blob by its sha: an address whose content cannot change.
    async blob(sha) { return window.GH.decode((await reader.req('git/blobs/' + sha)).content); },

    async read() {
      const files = await window.DatedStore.files(reader, ROOT);
      const stale = files.filter((f) => EXTRACTS.get(f.name)?.sha !== f.sha), had = EXTRACTS.size;
      // A store that is blocked or slow is one that kept nothing, and every
      // file is then read from GitHub.
      const store = window.UserCalls.shaStore(CACHE);
      let kept = new Map();
      if (stale.length) {
        try { kept = await Promise.race([store.getMany(stale.map((f) => f.sha)), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); }
        catch (e) { note(e, 'this device keeps no usage file, so each visit reads them all again'); }
      }
      const want = [], fetched = [];
      for (const f of stale) {
        if (kept.has(f.sha)) EXTRACTS.set(f.name, { sha: f.sha, data: JSON.parse(kept.get(f.sha)) });
        else want.push(f);
      }
      this.of = want.length; this.done = this.missed = this.old = 0;
      let next = 0;
      const worker = async () => {
        while (next < want.length) {
          const f = want[next++];
          try {
            const text = await this.blob(f.sha);
            EXTRACTS.set(f.name, { sha: f.sha, data: JSON.parse(text) });
            fetched.push([f.sha, text]);
          } catch (e) {
            // A refused token fails the view; one failed file is left out, or
            // stays as it was last read.
            if (e?.status === 401 || e?.status === 403) throw e;
            note(e, 'the usage of ' + f.name + ' is not up to date');
            if (EXTRACTS.has(f.name)) this.old++; else this.missed++;
          }
          this.done++;
        }
      };
      await Promise.all(Array.from({ length: Math.min(READS, want.length) }, worker));
      // A file the store no longer lists is no longer a session's usage.
      const listed = new Set(files.map((f) => f.name));
      for (const name of [...EXTRACTS.keys()]) if (!listed.has(name)) EXTRACTS.delete(name);
      // Nobody waits on the device's store. The database of the copies kept
      // before this one stayed on the device after signing out.
      if (stale.length || EXTRACTS.size < had) store.putMany(fetched).then(() => store.keep(new Set(files.map((f) => f.sha))))
        .catch((e) => note(e, 'this device keeps no usage file, so each visit reads them all again'));
      try { indexedDB.deleteDatabase('usage'); } catch {}
      this.readAt = Date.now();
    },
    // The weekly limit's two files: the stretches, and the account's newest
    // reading, without which the stretches still draw.
    async readLimit() {
      this.limitError = '';
      try {
        const [file, snap] = await Promise.all([
          reader.get(LIMIT, window.GH.FRESH),
          new GH({ token: this.token, repo: this.store, ref: 'background' }).get(SNAPSHOT, window.GH.FRESH).catch((e) => { note(e, 'the weekly limit shows its last counted reading'); return null; }),
        ]);
        this.limit = Object.freeze(JSON.parse(file.text));
        const claude = snap && JSON.parse(snap.text).providers?.find((p) => p.provider === 'claude' && p.status === 'available');
        const w = claude?.windows?.find((x) => x.id === 'seven_day');
        this.live = w ? { percent: w.usedPercent, at: Date.parse(claude.observedAt), resets: Date.parse(w.resetsAt) } : null;
        this.drawLimit();
      } catch (e) {
        this.limitError = LIMIT + ': ' + (e?.message || e);
        note(e, this.limit ? 'the weekly limit stays as it was last drawn' : 'there is no weekly limit to draw');
      }
    },
    // RATES is a list and its cards too: what a full week buys, then a row a week.
    get limitLinks() {
      const at = (ref, path) => window.RepoAddress.github.blob(this.store, ref, path);
      return { records: window.RepoAddress.github.tree(this.store, 'main', 'sessions'), prices: PRICING, readings: at('main', LIMIT), live: at('background', SNAPSHOT) };
    },
    drawLimit() {
      const { limitRoot: box, limitList: list, limitCard: detail } = this.$refs, L = window.LimitRates;
      if (!box || !this.limit) return;
      this.closeSource();
      weeks = L.fold(this.limit);
      if (!weeks.weeks.length) { this.limitError = LIMIT + ': no readings'; return; }
      if (!L.ids(weeks).includes(this.limitSel)) this.limitSel = L.ids(weeks)[0];
      list.innerHTML = L.list(weeks);
      if (weekly) return weekly.mount();
      weekly = window.linkedSwiper.attach({
        root: box, list, detail, key: 'limit-row', noun: 'week', dragSplitter: 'token-usage-rates', slim: true,
        listMax: 'max-h-[min(34dvh,17rem)]', wide: 'grid-cols-[minmax(0,26rem)_minmax(0,1fr)]', slidePad: 'px-3.5 pt-2.5 pb-4',
        ids: () => L.ids(weeks), sel: () => this.limitSel,
        head: ({ i, n, id, tight }) => window.linkedSwiper.head({ title: id ? L.title(weeks, id) : '' }, i, n, 'week', { tight, slim: true }),
        body: (id) => L.card(weeks, id, { links: this.limitLinks, plan: this.limitPlan }),
        onPick: (id) => { this.limitSel = id; this.closeSource(); },
      });
    },
    // A tap on a stretch works it through in its week's card; on a source's
    // mark, it opens what the figure rests on, and again closes it.
    limitTap(e) {
      const t = e.target instanceof Element ? e.target : null;
      const mark = t?.closest('[data-limit-tip]'), stretch = t?.closest('[data-limit-stretch]'), basis = t?.closest('[data-limit-basis]');
      if (mark) return this.openSource(mark);
      const redraw = (el, id, pick) => { el.outerHTML = window.LimitRates.card(weeks, id, { pick, links: this.limitLinks, plan: this.limitPlan }); };
      // The dollars change on every card, each keeping its own stretch.
      if (basis) {
        this.closeSource();
        this.limitPlan = basis.getAttribute('data-limit-basis') === 'plan';
        for (const el of this.$refs.limitCard.querySelectorAll('[data-limit-card]')) redraw(el, el.getAttribute('data-limit-card'), el.querySelector('[data-limit-sheet]')?.getAttribute('data-limit-sheet') || '');
        return;
      }
      const card = stretch?.closest('[data-limit-card]');
      if (!card) return;
      this.closeSource();
      const id = card.getAttribute('data-limit-card'), was = card.querySelector('[data-limit-sheet]').getAttribute('data-limit-sheet'), to = stretch.getAttribute('data-limit-stretch');
      redraw(card, id, to === was ? '' : to);
    },
    openSource(mark) {
      const again = source?.mark === mark;
      this.closeSource();
      if (again) return;
      const el = document.createElement('div');
      el.className = 'fixed z-50 w-80 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-base-300 bg-base-100 p-3 shadow-lg';
      el.setAttribute('role', 'dialog');
      el.innerHTML = window.LimitRates.tip(weeks, mark.closest('[data-limit-head]') ? this.limitSel : mark.getAttribute('data-for'), mark.getAttribute('data-limit-tip'), this.limitLinks, { model: mark.getAttribute('data-model') || '', plan: this.limitPlan });
      document.body.append(el);
      const held = window.PanelTip.hold(el, mark, { align: 'end' });
      const wired = window.PanelTip.wire(el, { onClose: () => this.closeSource(), except: ['[data-limit-tip]'], stale: 'geometry', label: 'limit-source' });
      source = { mark, close() { held.detach(); wired?.detach?.(); el.remove(); } };
    },
    closeSource() { const s = source; source = null; s?.close(); },
    // The period narrows every figure: the turns that ran in it, with their
    // re-loads and compactions.
    // The current limit runs from its last reset: a week before the next one, or
    // later where a reading fell since. Without a known reset it is seven days.
    get reset() {
      const now = Date.now(), list = this.limit?.readings || [], next = this.live?.resets;
      const falls = list.filter((x, i) => i && x.percent < list[i - 1].percent).map((x) => Date.parse(x.at));
      const at = Math.max(Number.isFinite(next) ? (next > now ? next - 7 * 864e5 : next) : 0, falls.at(-1) || 0);
      return at > now - 7 * 864e5 && at <= now ? at : 0;
    },
    get chosen() { return this.days === 'now' && !this.reset ? 7 : this.days; },
    since(now = Date.now()) { return this.chosen === 'now' ? this.reset : this.chosen ? now - this.chosen * 864e5 : 0; },
    clock(t) { return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    period(days) { this.days = days === 'now' ? days : +days; if (this.r) this.refold(); },
    units(key) { this.unit = key; if (this.r) this.refold(); },
    sortBy(key) { this.sort = key === this.sort ? 'cost' : key; if (this.r) this.draw(); },
    opts(unit = this.unit) {
      const now = Date.now();
      return { now, since: this.since(now) || null, per: unit === 'week' ? per || undefined : undefined };
    },
    // Nothing on the page reacts inside a reading, so it is handed over
    // frozen: Alpine wraps the one property, not five hundred rows.
    refold() {
      per = this.limit && window.LimitRates.fold(this.limit).per;
      const all = [...EXTRACTS.values()].map((x) => x.data);
      this.r = Object.freeze(window.UsageReadings.fold(all, this.opts()));
      usd = this.shown === 'week' ? window.UsageReadings.fold(all, this.opts('usd')) : this.r;
      this.draw();
    },
    show(key) { this.pane = key; this.closeSource(); },

    // ── Words and figures ────────────────────────────────────────────────
    // The unit on screen: dollars wherever there is no rate.
    // How many weekly limits the period drew on: one, and one more for each fall
    // between two readings inside it. 0 where the readings begin after it does.
    limits() {
      const list = this.limit?.readings || [], from = this.since(this.r.now);
      if (!list.length || from < Date.parse(list[0].at)) return 0;
      const held = list.filter((x) => Date.parse(x.at) >= from);
      return 1 + held.filter((x, i) => i && x.percent < held[i - 1].percent).length;
    },
    get shown() { return this.unit === 'week' && this.limit ? 'week' : 'usd'; },
    money(v) { return window.UsageChart.money(v); },
    // Rounded for a glance: $15k, $5.5k, $941.
    dollars(v) { return v >= 99.5 ? '$' + window.Traffic.fmtCount(Math.round(v)) : this.money(v); },
    week(v) { return !v ? '0%' : v < 0.005 ? '<0.01%' : (v >= 9.95 ? Math.round(v) : v >= 0.995 ? v.toFixed(1) : v.toFixed(2)) + '%'; },
    fig(v) { return v == null ? 'no price' : this.shown === 'week' ? this.week(v) : this.dollars(v); },
    tok(v) { return v == null ? '?' : window.UsageChart.tok(v); },
    count,
    // A bin's count, short from a hundred thousand: its column is six characters.
    tally(n) { return n >= 1e5 ? Math.round(n / 1000) + 'k' : count(n); },
    day: dayOf,
    pct(v) { const x = v * 100; return (x >= 9.95 || x === 0 ? Math.round(x) : x.toFixed(1)) + '%'; },
    width(v, max) { return max > 0 ? Math.max(0, Math.min(100, (100 * v) / max)).toFixed(2) : 0; },
    bin(b) { return b.hi === b.lo ? String(b.lo) : Number.isFinite(b.hi) ? b.lo + '-' + b.hi : b.lo + '+'; },
    gap(ms) {
      const h = ms / 3600000;
      if (ms < 60000) return Math.round(ms / 1000) + ' s';
      return h < 1 ? Math.round(ms / 60000) + ' min' : h < 48 ? +h.toFixed(1) + ' h' : +(h / 24).toFixed(1) + ' d';
    },
    // A session by the title the sessions index gives it, else what it was
    // first asked, else its short id.
    name(s) { return (this.cfg?.label?.(s.short) || '').trim() || s.ask || s.short; },
    ender(e) { return ENDERS[e.ender] || ENDERS.other; },
    get tone() {
      const h = window.UsageChart?.HUES || {};
      return { read: 'bg-[' + h.a + ']', reload: 'bg-[' + h.b + ']', write: 'bg-base-content/40', output: 'bg-base-content/20', agents: 'bg-[' + h.c + ']' };
    },
    // The first read, in the slot the count of sessions then takes. The count
    // so far is padded to the width of the total, so the line holds still.
    get progress() {
      if (!this.of) return 'Listing sessions';
      return 'Reading ' + String(this.done).padStart(String(this.of).length, '\u2007') + ' / ' + this.of + ' sessions';
    },
    get span() {
      const s = this.r?.spend;
      if (!s) return '';
      return window.plural(s.sessions, 'session') + (s.from ? ' · ' + dayOf(s.from) + ' → ' + dayOf(s.to) : '');
    },
    // The view's jump-over: the folder it reads, on GitHub.
    get sourceHref() { return window.RepoAddress.github.tree(this.store, 'main', ROOT); },
    get readNote() {
      return this.readAt ? 'Read ' + new Date(this.readAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '. Read again' : 'Read again';
    },
    get unreadNote() {
      const files = (n) => window.plural(n, 'file') + ' unread, ';
      return [this.missed && files(this.missed) + 'left out', this.old && files(this.old) + 'shown as last read'].filter(Boolean).join('; ');
    },
    unpricedNote(r) {
      return 'No price: ' + r.spend.unpriced.map((u) => u.model + ' (' + window.plural(u.sessions, 'session') + ')').join(', ');
    },

    // ── The list ─────────────────────────────────────────────────────────
    // What a row's figure is: the part the list is sorted by, or the whole.
    amount(s) { return this.sort === 'next' ? s.continue?.cost : this.sort === 'cost' ? s.cost : s.parts[this.sort]; },
    get rows() {
      const rows = this.sort === 'next' ? this.r.continue.rows : this.r.spend.rows;
      return [...rows].sort((a, b) => (this.amount(b) ?? -1) - (this.amount(a) ?? -1) || a.id.localeCompare(b.id));
    },
    // The four or five parts of a spend, filling the bar.
    bar(parts, total) {
      return `<span class="${BAR}">${PARTS.map((p) => `<span class="h-full ${this.tone[p.key]}" data-usage-part="${p.key}" style="width:${this.width(parts[p.key], total)}%"></span>`).join('')}</span>`;
    },
    // A warm session is the exception, so it alone has a mark: its minutes left.
    warm(s) { return !!s.continue && s.continue.cost != null && !s.continue.lapsed; },
    left(s) { return Math.max(1, Math.round(s.continue.left / 60000)) + ' min'; },
    rowHtml(id, when, name, parts, total, value, more = '', tip = '') {
      return `<div role="option" tabindex="-1" data-tus="${esc(id)}" class="${ROW}">${span(WHEN, when)} `
        + `<span class="flex min-w-0 items-center gap-1.5">${span('min-w-0 truncate text-base' + (id === ALL ? ' font-medium' : ''), name)}${more}</span> `
        + `${this.bar(parts, total)} ${span(FIG + (id === ALL ? ' font-medium' : ''), value, tip)}</div>`;
    },
    get listHtml() {
      const { spend, continue: next } = this.r;
      const all = this.sort === 'next' ? next.rows.reduce((a, s) => a + (s.continue.cost || 0), 0) : this.sort === 'cost' ? spend.total : spend.parts[this.sort];
      return this.rowHtml(ALL, '', 'All sessions', spend.parts, spend.total, this.fig(all), '', this.shown === 'week' ? '≈, of one week\u2019s limit' : '')
        + this.rows.map((s) => this.rowHtml(s.id, dayOf(s.day), this.name(s), s.parts, s.cost, this.fig(this.amount(s)),
          this.warm(s) ? `<i class="ph ph-fire shrink-0 text-base text-base-content/60" data-usage-warm aria-label="Cache warm" data-title-tip="${esc('Cache warm for ' + this.left(s) + ': next message ' + this.fig(s.continue.cost) + ', then ' + this.fig(s.continue.cold))}"></i>` : '')).join(' ');
    },
    // The list and the open card, drawn again. The cards are dealt again only
    // when the rows or what they show changed.
    draw() {
      const { root: box, list, card } = this.$refs;
      if (!box || !this.r) return;
      const ids = [ALL, ...this.rows.map((s) => s.id)];
      if (!ids.includes(this.sel)) this.sel = ALL;
      list.innerHTML = this.listHtml;
      const was = order;
      order = JSON.stringify([ids, this.unit, this.days, this.readAt]);
      if (!swiper) {
        swiper = window.linkedSwiper.attach({
          root: box, list, detail: card, key: 'tus', noun: 'session', dragSplitter: 'token-usage-list', slim: true,
          listMax: 'max-h-[min(34dvh,17rem)]', wide: 'grid-cols-[minmax(0,26rem)_minmax(0,1fr)]', slidePad: 'px-3.5 pt-2.5 pb-4',
          ids: () => JSON.parse(order)[0], sel: () => this.sel,
          head: ({ i, n, id, tight }) => window.linkedSwiper.head({ title: id === ALL ? 'All sessions' : this.name(this.session(id)) }, i, n, 'session',
            { tight, slim: true, beside: id === ALL || !id ? '' : out(this.costHref(this.session(id)), "Open the session's Cost tab", id) }),
          body: (id, el) => { this.fill(id, el); },
          release: (i, el) => { this.unwatch(el); },
          onPick: (id) => { this.sel = id; },
        });
      } else if (order !== was) swiper.mount();
      else {
        swiper.show(this.sel);
        // Read again at a later time: what the built cards say of the next message.
        if (this.r.now !== drawn) for (const x of card.querySelectorAll('[data-usage-card]')) this.fill(x.getAttribute('data-usage-card'), x.parentElement);
      }
      drawn = this.r.now;
      this.markPart('');
    },
    extract(id) { return [...EXTRACTS.values()].find((x) => x.data.day + '-' + x.data.short === id)?.data; },
    session(id) { return this.r.sessions.find((s) => s.id === id) || { id, short: '', day: '' }; },

    // ── A card ───────────────────────────────────────────────────────────
    // One reading, of every session or of one, and the same in dollars.
    reading(id) {
      if (id === ALL) return { r: this.r, d: usd };
      const own = [this.extract(id)];
      const r = window.UsageReadings.fold(own, this.opts());
      return { r, d: this.shown === 'week' ? window.UsageReadings.fold(own, this.opts('usd')) : r };
    },
    fill(id, el) {
      this.unwatch(el);
      el.innerHTML = this.cardHtml(id);
      this.charts(el);
      this.markPart('', el);
    },
    unwatch(el) { for (const x of el.querySelectorAll('[data-usage-draw]')) sizes?.unobserve(x); },
    cardHtml(id) {
      const { r, d } = this.reading(id), all = id === ALL, c = r.calls;
      const has = r.reloads.rows.length || c.prompts;
      return `<div class="@container flex min-w-0 flex-col gap-4" data-usage-card="${esc(id)}">
        <div class="flex min-w-0 flex-col gap-1.5">${this.splitHtml(r)}
          <div class="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-base text-base-content/60" data-usage-facts>
            ${this.shown === 'week' ? `<span class="font-medium text-base-content" data-title-tip="Of one week\u2019s limit, at the rate fitted to its readings">≈ ${this.week(r.spend.total)}</span>` : ''}
            ${all && this.shown === 'week' && this.limits() > 1 ? `<span class="text-base-content" data-usage-limits data-title-tip="The limit reset ${window.plural(this.limits() - 1, 'time')} in this period, so the total can pass 100%">across ${this.limits()} weekly limits</span>` : ''}
            ${all && this.shown === 'week' && this.chosen === 'now' && this.live ? `<span class="text-base-content" data-usage-reported data-title-tip="Claude\u2019s own reading of the limit, ${esc(this.clock(this.live.at))}">Claude reports ${Math.round(this.live.percent)}%</span> ${this.live.resets > Date.now() ? `<span data-usage-resets>resets ${esc(this.clock(this.live.resets))}</span>` : ''}` : ''}
            ${span(this.shown === 'week' ? '' : 'font-medium text-base-content', this.money(d.spend.total), UNITS[1].tip)}
            ${span('', window.plural(c.prompts, 'prompt'), TIPS.prompts)}
            ${span('', window.plural(r.sessions.reduce((a, s) => a + s.calls, 0), 'call'), TIPS.calls)}
            ${r.spend.earlier > r.spend.total / 100 ? span('', this.fig(r.spend.earlier) + ' in turns begun before ' + dayOf(r.spend.from), TIPS.earlier) : ''}
          </div>
          ${this.nextHtml(r, all)}
          ${r.spend.unpriced.length ? `<p class="text-base text-base-content/60">${esc(this.unpricedNote(r))}</p>` : ''}</div>
        ${all || c.prompts ? `<div data-usage-draw="${all ? 'days' : 'session'}" data-for="${esc(id)}" class="${all ? 'h-[176px]' : 'h-[184px]'} w-full min-w-0"></div>` : ''}
        ${has ? `<div class="grid min-w-0 gap-x-8 gap-y-4 @2xl:grid-cols-2">${this.reloadsHtml(r.reloads)}${this.callsHtml(c)}</div>` : ''}
        ${this.compactionsHtml(r.compactions, id)}</div>`;
    },
    splitHtml(r) {
      const { parts, total } = r.spend;
      const on = (p) => total > 0 && parts[p.key] / total >= ONBAR;
      return `<div class="flex h-7 w-full overflow-hidden rounded-md" role="img" aria-label="${esc(PARTS.map((p) => p.label + ' ' + this.fig(parts[p.key])).join(', '))}" data-usage-split>${PARTS.map((p) => `<span class="flex h-full cursor-pointer items-center justify-center overflow-hidden whitespace-nowrap text-sm font-medium tabular-nums ${this.tone[p.key]} ${INKS[p.key]}" data-usage-part="${p.key}" data-title-tip="${esc(p.label + ' ' + this.fig(parts[p.key]) + ' · ' + this.pct(total ? parts[p.key] / total : 0))}" style="width:${this.width(parts[p.key], total)}%">${on(p) ? esc(this.fig(parts[p.key])) : ''}</span>`).join('')}</div>`;
    },
    nextHtml(r, all) {
      const n = r.continue, s = n.rows[0];
      if (!s) return '';
      const c = s.continue;
      const say = all ? `${window.plural(n.warm, 'warm session')} · ${count(n.lapsed)} lapsed`
        : c.cost == null ? 'no price'
        : c.lapsed ? `${this.fig(c.cost)} · idle ${window.GH.agoShort(c.t, r.now)}`
        : `${this.fig(c.cost)} · ${this.left(s)} → ${this.fig(c.cold)}`;
      return `<div class="flex min-w-0 items-baseline gap-1.5 text-base" data-usage-next><i class="ph ${!all && this.warm(s) ? 'ph-fire' : 'ph-chat-circle-dots'} self-center text-base-content/60"></i>`
        + `<span class="shrink-0 text-base-content/60" data-title-tip="${esc(all ? 'Warm: the last call was < 1 h ago, so the next message reads the cache' : SORTS[5].tip)}">Next message</span> <span class="min-w-0 truncate tabular-nums">${esc(say)}</span></div>`;
    },
    reloadsHtml(x) {
      return `<div class="flex min-w-0 flex-col" data-usage-reloads><div class="${ENDS} ${HEAD}"><span>re-loads ended by</span> <span></span> <span class="text-right" data-title-tip="${TIPS.gap}">gap</span> <span></span> <span></span></div>`
        + (x.rows.map((e) => `<div class="${ENDS} ${LINE}" data-usage-ender="${e.ender}">${span('min-w-0 truncate text-base', this.ender(e)[0], this.ender(e)[1])} ${span(FIG, count(e.n))} ${span(DIM, e.gap == null ? '' : this.gap(e.gap))} `
          + `<span class="${BAR}"><span class="h-full rounded-sm ${this.tone.reload}" style="width:${this.width(e.cost, x.max)}%"></span></span> ${span(FIG, this.fig(e.cost))}</div>`).join('') || '<p class="py-1.5 text-base text-base-content/60">None</p>') + '</div>';
    },
    callsHtml(c) {
      if (!c.prompts) return '';
      const key = (k, n, tip) => `<span class="col-span-2 flex items-center justify-end gap-1" data-title-tip="${tip}"><span class="h-2 w-2 shrink-0 rounded-sm ${INK[k]}"></span>${k}</span>`;
      return `<div class="flex min-w-0 flex-col" data-usage-calls><div class="${BINS} ${HEAD}"><span class="col-span-2">calls / prompt, median ${c.median}</span>${key('prompts', c.prompts, TIPS.prompts)}${key('calls', c.calls, TIPS.calls)}</div>`
        + c.bins.filter((b) => b.prompts).map((b) => `<div class="${BINS} ${LINE} text-base" data-usage-bin="${b.lo}">${span('whitespace-nowrap font-medium tabular-nums', this.bin(b))} `
          + `<span class="flex min-w-0 flex-col gap-0.5"><span class="block h-1.5 rounded-sm ${INK.prompts}" style="width:${this.width(b.promptShare, c.max)}%"></span> <span class="block h-1.5 rounded-sm ${INK.calls}" style="width:${this.width(b.callShare, c.max)}%"></span></span>`
          + `${span(FIG, this.pct(b.promptShare))} ${span(DIM, this.tally(b.prompts))} ${span(FIG, this.pct(b.callShare))} ${span(DIM, this.tally(b.calls))}</div>`).join('') + '</div>';
    },
    compactionsHtml(c, id) {
      if (!c.n) return '';
      const sum = `<div class="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-base"><span>${window.plural(c.n, 'compaction')} ≈ ${this.fig(c.cost)}</span> <span>saved ${this.fig(c.saved)}</span>`
        + (c.even != null ? `<span class="text-base-content/60" data-title-tip="${TIPS.even}">${c.paid} / ${c.judged} paid back · break-even ≈ ${window.plural(Math.round(c.even), 'call')}</span>` : '') + '</div>';
      if (id === ALL) return `<div class="flex min-w-0 flex-col gap-1.5" data-usage-compactions>${sum}<div data-usage-draw="scatter" data-for="${ALL}" data-diagram="usage-compactions-scatter" class="h-[236px] @min-[520px]:h-[266px] w-full min-w-0 text-base-content"></div></div>`;
      const row = (x) => `<div class="${COMP} ${LINE}" data-usage-compaction="${esc(x.name)}">${span(WHEN, dayOf(x.t))} ${span('min-w-0 truncate text-base tabular-nums', this.tok(x.before) + ' → ' + this.tok(x.after))} `
        + `${span(DIM + ' hidden @xl:block', x.calls == null ? '' : count(x.calls))} ${span(DIM, this.fig(x.cost), x.even == null ? '' : 'Paid back after ≈ ' + window.plural(Math.ceil(x.even), 'call') + (x.calls == null ? '' : ', of ' + count(x.calls)))} ${span(FIG, x.saved == null ? '' : this.fig(x.saved))} ${out(this.compactionHref(x), 'Open the summary', x.name)}</div>`;
      return `<div class="flex min-w-0 flex-col" data-usage-compactions>${sum}<div class="${COMP} ${HEAD}"><span></span> <span>context</span> <span class="hidden text-right @xl:block">calls after</span> <span class="text-right">≈ cost</span> <span class="text-right">saved</span> <span></span></div>${c.rows.map(row).join('')}</div>`;
    },

    // ── A card's charts ──────────────────────────────────────────────────
    // Each is drawn at its host's own width, and again when that changes. The
    // host has the chart's height before it is drawn.
    charts(el) {
      if (!sizes && window.ResizeObserver) sizes = new ResizeObserver((es) => { for (const e of es) this.chart(e.target); });
      for (const host of el.querySelectorAll('[data-usage-draw]')) { sizes?.observe(host); this.chart(host); }
    },
    chart(host) {
      const w = Math.floor(host.clientWidth || 0), id = host.getAttribute('data-for'), kind = host.getAttribute('data-usage-draw');
      if (!w || w === host._w || !this.r) return;
      host._w = w;
      const C = window.UsageChart, money = (v) => this.fig(v);
      if (kind === 'scatter') host.innerHTML = scatter(this.r.compactions, w, { ph: w < PLOT.at ? PLOT.narrow : PLOT.wide, name: (c) => this.name(c), money });
      else if (kind === 'days') host.innerHTML = C.dayChart(this.daily(), w, { money, tones: [['read', C.HUES.a, 1], ['reload', C.HUES.b, 1], ['write', 'currentColor', 0.4], ['output', 'currentColor', 0.2], ['agents', C.HUES.c, 1]] });
      else {
        const e = this.extract(id), o = this.opts();
        const cut = o.since == null ? e : window.UsageReadings.since(e, o.since);
        host.innerHTML = C.svg(window.SessionUsage.fromExtract(cut, { per: o.per }), w, { ph: 150, combined: true, money, href: (c) => this.compactionHref(c) });
      }
      this.markPart('', host);
    },
    // Each local day's five parts, by when each prompt was sent, a day with
    // nothing included. A turn begun before the period stands on its first day.
    daily() {
      const from = this.since(), by = new Map();
      const key = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime(); };
      for (const x of this.r.sessions.flatMap((s) => s.spent)) {
        if (x.t == null) continue;
        const k = key(Math.max(x.t, from)), d = by.get(k) || by.set(k, { read: 0, reload: 0, write: 0, output: 0, agents: 0 }).get(k);
        for (const p of Object.keys(d)) d[p] += x.parts[p];
      }
      if (!by.size) return [];
      const out = [], last = Math.max(...by.keys());
      for (let k = Math.min(...by.keys()); k <= last; k = key(k + 864e5)) {
        const at = new Date(k).toISOString();
        out.push({ day: at.slice(0, 10), label: dayOf(at), parts: by.get(k) || { read: 0, reload: 0, write: 0, output: 0, agents: 0 } });
      }
      return out;
    },

    // ── A part and what is drawn in its tone ─────────────────────────────
    // Pointing at a part fades the others wherever they are drawn; the part
    // the list is sorted by stays marked.
    partOf(e) { return e.target instanceof Element ? e.target.closest('[data-usage-part]')?.getAttribute('data-usage-part') || '' : ''; },
    markPart(key, within = root) {
      const on = key || (PARTS.some((p) => p.key === this.sort) ? this.sort : '');
      for (const x of within.querySelectorAll('[data-usage-part]')) x.classList.toggle('opacity-25', !!on && x.getAttribute('data-usage-part') !== on);
    },
    partOver(e) { this.markPart(this.partOf(e)); },

    // ── A tap on a card ──────────────────────────────────────────────────
    cardTap(e) {
      const t = e.target instanceof Element ? e.target : null;
      const way = t?.closest('[data-usage-out], [data-cost-compaction]');
      if (way) {
        const of = way.getAttribute('data-usage-out') || decodeURIComponent(/[&?]item=([^&]*)/.exec(way.getAttribute('href'))?.[1] || '');
        const s = this.r.sessions.find((x) => x.id === of);
        return s ? this.openSession(s, e, 'cost') : this.openCompaction(of, e);
      }
      const dot = t?.closest('[data-usage-dot]')?.getAttribute('data-usage-dot');
      if (dot) return swiper.pick(this.r.compactions.rows.find((c) => c.name === dot).session);
      if (t?.closest('[data-usage-split]') && this.partOf(e)) this.sortBy(this.partOf(e));
    },

    // ── The ways out ─────────────────────────────────────────────────────
    sessionHref(s) { return this.cfg?.sessionHref?.(s.short) || '?view=sessions&item=' + encodeURIComponent(s.short); },
    costHref(s) { return this.sessionHref(s) + '&itemtab=cost'; },
    compactionHref(c) { return this.cfg?.compactionHref?.(c.name) || '?view=sessions&tab=compactions&item=' + encodeURIComponent(c.name); },
    // The app opens the session's card, as its own session links do.
    openSession(s, e, pane) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      document.dispatchEvent(new CustomEvent('web-tools:open-session', { detail: { id: s.short, day: s.day, ...(pane ? { pane } : {}) } }));
    },
    openCompaction(name, e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || !this.cfg?.openCompaction) return;
      e.preventDefault();
      this.cfg.openCompaction(name);
    },

  };
  }));
})();
