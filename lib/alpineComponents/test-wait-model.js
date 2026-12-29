// test-wait-model.js: interactive decision model for how long synchronous
// testing should make the owner wait before a commit, push, or merge.
//
// Grounded in the December 17-28, 2026 audit of web-tools pull requests
// (inquiries/testing-time-limits-a2lgga.json): 422 merged PRs, 101 deduped
// change-caused failure episodes (44 gate-only, 23 static/convention, and
// 34 runtime behavior), and 827 test files totaling 2,074.4 s of CPU time.
//
// Exports pure math and SVG rendering on window.TestWaitModel and registers
// Alpine.data('testWaitModel', ...) for the Map view's Tests tab.
(() => {
  const EMPIRICAL_SNAPSHOT = Object.freeze({
    windowLabel: '2026-12-17 to 2026-12-28',
    mergedPrs: 422,
    changeEpisodes: 101,
    gateOnlyEpisodes: 44,
    staticOnlyEpisodes: 23,
    runtimeEpisodes: 34,
    suiteFiles: 827,
    suiteCpuSec: 2074.4,
    gateFiles: 61,
    gateCpuSec: 143.1,
    behaviorFiles: 766,
    behaviorCpuSec: 1931.3,
    formerGateSec: 270,
    currentGateSec: 148,
    quickCapSec: 30,
  });

  // Piecewise-linear empirical catch-rate curve anchored to Testing's replay:
  // 54/102 at 30 s, 63/102 at 60 s, 81/102 at 120 s, and 100% at the 148 s
  // 8-part full suite (with 34% modeled for the fastest 10 s safety core).
  const CATCH_CURVE = Object.freeze([
    Object.freeze([0, 0]),
    Object.freeze([10, 0.34]),
    Object.freeze([30, 0.54]),
    Object.freeze([60, 0.62]),
    Object.freeze([120, 0.79]),
    Object.freeze([148, 1.0]),
    Object.freeze([270, 1.0]),
  ]);

  const DEFAULT_PARAMS = Object.freeze({
    syncSec: 30,
    breakRate: 0.081,
    visitProb: 0.25,
    hitCostMin: 5,
    asyncMin: 2.5,
    mergesPerWeek: 250,
    humanWaitWeight: 1,
  });

  const PRESETS = Object.freeze([
    Object.freeze({ id: 'async', label: 'Async only (0 s)', patch: Object.freeze({ syncSec: 0, humanWaitWeight: 1 }) }),
    Object.freeze({ id: 'cap30', label: '30 s cap (30 s)', patch: Object.freeze({ syncSec: 30, humanWaitWeight: 1 }) }),
    Object.freeze({ id: 'ci148', label: 'Current 8-part CI (148 s)', patch: Object.freeze({ syncSec: 148, humanWaitWeight: 1 }) }),
    Object.freeze({ id: 'agent', label: 'Background agent', patch: Object.freeze({ syncSec: 148, humanWaitWeight: 0.1 }) }),
  ]);

  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

  function catchRateAt(waitSec, curve = CATCH_CURVE) {
    const x = Number(waitSec);
    if (!Number.isFinite(x) || x <= curve[0][0]) return curve[0][1];
    const last = curve[curve.length - 1];
    if (x >= last[0]) return last[1];
    for (let i = 1; i < curve.length; i++) {
      const [x1, y1] = curve[i];
      if (x <= x1) {
        const [x0, y0] = curve[i - 1];
        const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return last[1];
  }

  // Scales the chance the owner visits a broken change during the async CI
  // window relative to a 5-minute reference window: faster post-merge CI
  // shrinks the exposure window monotonically.
  function effectiveVisitProb(baseVisitProb, asyncMin, refAsyncMin = 5) {
    const p = clamp01(Number(baseVisitProb) || 0);
    const w = Number(asyncMin) || 0;
    const ref = Number(refAsyncMin) || 5;
    if (p <= 0 || w <= 0 || ref <= 0) return 0;
    if (p >= 1) return 1;
    return clamp01(1 - Math.pow(1 - p, w / ref));
  }

  function evaluate(rawParams = {}) {
    const syncSec = Math.max(0, Number(rawParams.syncSec ?? DEFAULT_PARAMS.syncSec));
    const breakRate = clamp01(Number(rawParams.breakRate ?? DEFAULT_PARAMS.breakRate));
    const visitProb = clamp01(Number(rawParams.visitProb ?? DEFAULT_PARAMS.visitProb));
    const hitCostMin = Math.max(0, Number(rawParams.hitCostMin ?? DEFAULT_PARAMS.hitCostMin));
    const asyncMin = Math.max(0, Number(rawParams.asyncMin ?? DEFAULT_PARAMS.asyncMin));
    const mergesPerWeek = Math.max(0, Number(rawParams.mergesPerWeek ?? DEFAULT_PARAMS.mergesPerWeek));
    const humanWaitWeight = Math.max(0, Number(rawParams.humanWaitWeight ?? DEFAULT_PARAMS.humanWaitWeight));

    const catchRate = catchRateAt(syncSec);
    const escapeRate = breakRate * (1 - catchRate);
    const effVisit = effectiveVisitProb(visitProb, asyncMin);
    const hitCostSec = hitCostMin * 60;
    const waitCostSec = syncSec * humanWaitWeight;
    const escapeCostSec = escapeRate * effVisit * hitCostSec;
    const totalCostSec = waitCostSec + escapeCostSec;
    const denom = effVisit * hitCostSec;
    const breakEvenCatchRate = denom > 0 ? waitCostSec / denom : (waitCostSec === 0 ? 0 : Infinity);
    const hitsPerWeek = mergesPerWeek * escapeRate * effVisit;
    const hoursPerWeek = (mergesPerWeek * totalCostSec) / 3600;

    return {
      syncSec,
      catchRate,
      escapeRate,
      effVisit,
      waitCostSec,
      escapeCostSec,
      totalCostSec,
      breakEvenCatchRate,
      hitsPerWeek,
      hoursPerWeek,
    };
  }

  function findOptimum(rawParams = {}, maxSec = 180) {
    const limit = Math.max(1, Math.round(maxSec));
    let best = null;
    for (let s = 0; s <= limit; s++) {
      const r = evaluate({ ...rawParams, syncSec: s });
      if (!best || r.totalCostSec < best.totalCostSec - 1e-9) best = r;
    }
    const atCurrent = evaluate({ ...rawParams, syncSec: EMPIRICAL_SNAPSHOT.currentGateSec });
    const atFormer = evaluate({ ...rawParams, syncSec: EMPIRICAL_SNAPSHOT.formerGateSec });
    const selected = evaluate(rawParams);
    const savedHoursPerWeekVsCurrent = atCurrent.hoursPerWeek - selected.hoursPerWeek;
    const savedHoursPerWeekAtOptVsCurrent = atCurrent.hoursPerWeek - best.hoursPerWeek;
    const selectedCatchSec = (selected.escapeCostSec === 0 && selected.syncSec === 0)
      ? 0
      : (evaluate({ ...rawParams, syncSec: 0 }).escapeCostSec - selected.escapeCostSec);
    const marginalRoiRatio = selected.waitCostSec > 0 ? selectedCatchSec / selected.waitCostSec : 0;

    return {
      optimum: best,
      atCurrent,
      atFormer,
      selected,
      savedHoursPerWeekVsCurrent,
      savedHoursPerWeekAtOptVsCurrent,
      marginalRoiRatio,
    };
  }

  function fmtSec(s) {
    const v = Math.round(Number(s) || 0);
    return v + ' s';
  }

  function fmtHours(h) {
    const v = Number(h) || 0;
    const abs = Math.abs(v);
    const sign = v > 0.005 ? '+' : v < -0.005 ? '-' : '';
    return sign + abs.toFixed(1) + ' h/wk';
  }

  function fmtBreakEven(rate) {
    if (!Number.isFinite(rate)) return 'Never';
    if (rate <= 0) return '0% (free)';
    if (rate > 1) return Math.round(rate * 100) + '% (>100%)';
    const oneIn = 1 / rate;
    return '1 in ' + (oneIn < 10 ? oneIn.toFixed(1) : Math.round(oneIn));
  }

  function buildChartSvg(params, currentResult, optResult) {
    const W = 640, H = 240, maxSec = 180;
    const padL = 52, padR = 20, padT = 22, padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const samples = [];
    let maxY = 10;
    for (let s = 0; s <= maxSec; s += 2) {
      const r = evaluate({ ...params, syncSec: s });
      samples.push(r);
      if (r.totalCostSec > maxY) maxY = r.totalCostSec;
    }
    const niceMax = Math.max(15, Math.ceil(maxY / 15) * 15);

    const sx = (s) => padL + (Math.min(Math.max(s, 0), maxSec) / maxSec) * plotW;
    const sy = (c) => padT + plotH - (Math.min(Math.max(c, 0), niceMax) / niceMax) * plotH;
    const linePath = (fn) => samples.map((r, i) => (i ? 'L' : 'M') + sx(r.syncSec).toFixed(1) + ',' + sy(fn(r)).toFixed(1)).join(' ');

    const waitPath = linePath((r) => r.waitCostSec);
    const escPath = linePath((r) => r.escapeCostSec);
    const totPath = linePath((r) => r.totalCostSec);

    const yTicks = [0, niceMax / 3, (niceMax * 2) / 3, niceMax].map((v) => {
      const y = sy(v).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="currentColor" stroke-opacity="0.12" stroke-width="1"/>`
        + `<text x="${padL - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.65">${Math.round(v)}s</text>`;
    }).join('');

    const xTicks = [0, 30, 60, 90, 120, 148, 180].map((s) => {
      const x = sx(s).toFixed(1);
      return `<line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 4}" stroke="currentColor" stroke-opacity="0.3" stroke-width="1"/>`
        + `<text x="${x}" y="${padT + plotH + 18}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.65">${s}s</text>`;
    }).join('');

    const optX = sx(optResult.syncSec).toFixed(1);
    const optY = sy(optResult.totalCostSec).toFixed(1);
    const curX = sx(currentResult.syncSec).toFixed(1);
    const curY = sy(currentResult.totalCostSec).toFixed(1);
    const ciX = sx(EMPIRICAL_SNAPSHOT.currentGateSec).toFixed(1);

    const aria = `Expected cost per merge from 0 to ${maxSec} seconds of synchronous wait. Optimal wait is ${optResult.syncSec} seconds at ${optResult.totalCostSec.toFixed(1)} seconds total expected cost. Selected wait is ${currentResult.syncSec} seconds at ${currentResult.totalCostSec.toFixed(1)} seconds total expected cost.`;

    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto block" role="img" aria-label="${aria}">
      ${yTicks}
      ${xTicks}
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.35" stroke-width="1"/>
      <line x1="${ciX}" y1="${padT}" x2="${ciX}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.28" stroke-dasharray="3 3" stroke-width="1"/>
      <text x="${(Number(ciX) - 4).toFixed(1)}" y="${padT + 11}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity="0.6">8-part CI (148s)</text>
      <path d="${waitPath}" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-dasharray="5 4" stroke-width="1.5"/>
      <path d="${escPath}" fill="none" stroke="var(--color-warning, #d97706)" stroke-width="2"/>
      <path d="${totPath}" fill="none" stroke="var(--color-primary, #2563eb)" stroke-width="2.5"/>
      <line x1="${optX}" y1="${padT}" x2="${optX}" y2="${padT + plotH}" stroke="var(--color-success, #16a34a)" stroke-opacity="0.65" stroke-dasharray="2 3" stroke-width="1.5"/>
      <circle cx="${optX}" cy="${optY}" r="5" fill="var(--color-success, #16a34a)" stroke="var(--color-base-100, #fff)" stroke-width="1.5"/>
      <circle cx="${curX}" cy="${curY}" r="5.5" fill="var(--color-primary, #2563eb)" stroke="var(--color-base-100, #fff)" stroke-width="1.5"/>
      <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">Synchronous wait budget per merge (seconds)</text>
      <text x="12" y="${(padT + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7" transform="rotate(-90 12 ${(padT + plotH / 2).toFixed(1)})">Cost / merge (s)</text>
    </svg>`;
  }

  function sliderHtml(field, label, min, max, step, readoutExpr, hint) {
    return `<label class="flex flex-col gap-1 min-w-0">
      <span class="flex items-baseline justify-between gap-2 text-sm">
        <span class="font-medium">${label}</span>
        <span class="font-mono tabular-nums text-base-content/75" x-text="${readoutExpr}"></span>
      </span>
      <input type="range" class="range range-sm range-primary w-full" min="${min}" max="${max}" step="${step}" x-model.number="${field}" data-wait-slider="${field}">
      <span class="text-sm text-base-content/60">${hint}</span>
    </label>`;
  }

  const TEMPLATE = `
    <div class="border border-base-300 rounded-xl bg-base-100 p-4 flex flex-col gap-4 min-w-0" data-at="tests-wait-model" data-test-wait-model>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-base font-semibold flex items-center gap-2">
            <i class="ph ph-gauge text-primary" aria-hidden="true"></i>
            <span>When is waiting for tests worth it?</span>
          </h3>
          <p class="text-sm text-base-content/75 mt-1">
            A synchronous wait only pays for itself when the live-break risk it stops exceeds the guaranteed delay:
            <span class="font-mono tabular-nums">wait &le; catch &times; visit &times; hit cost</span>.
          </p>
        </div>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Model presets">
          <template x-for="p in presets" :key="p.id">
            <button type="button" class="btn btn-sm"
                    :class="isPreset(p) ? 'btn-primary' : 'btn-ghost border border-base-300'"
                    @click="applyPreset(p)" :data-wait-preset="p.id" x-text="p.label"></button>
          </template>
        </div>
      </div>

      <div class="grid grid-cols-2 @3xl:grid-cols-4 gap-3">
        <div class="rounded-lg bg-base-200/60 p-3 min-w-0" data-wait-kpi="opt">
          <div class="text-sm text-base-content/70">Optimal sync wait</div>
          <div class="text-xl font-semibold tabular-nums mt-0.5" x-text="fmtSec(summary.optimum.syncSec)"></div>
          <div class="text-sm text-base-content/60 tabular-nums" x-text="summary.optimum.totalCostSec.toFixed(1) + ' s cost / merge'"></div>
        </div>
        <div class="rounded-lg bg-base-200/60 p-3 min-w-0" data-wait-kpi="breakeven">
          <div class="text-sm text-base-content/70">Break-even catch rate</div>
          <div class="text-xl font-semibold tabular-nums mt-0.5" x-text="fmtBreakEven(summary.selected.breakEvenCatchRate)"></div>
          <div class="text-sm text-base-content/60">needed to justify this wait</div>
        </div>
        <div class="rounded-lg bg-base-200/60 p-3 min-w-0" data-wait-kpi="saved">
          <div class="text-sm text-base-content/70">Net vs. 148 s gate</div>
          <div class="text-xl font-semibold tabular-nums mt-0.5"
               :class="summary.savedHoursPerWeekVsCurrent >= 0 ? 'text-success' : 'text-warning'"
               x-text="fmtHours(summary.savedHoursPerWeekVsCurrent)"></div>
          <div class="text-sm text-base-content/60 tabular-nums" x-text="mergesPerWeek + ' merges / week'"></div>
        </div>
        <div class="rounded-lg bg-base-200/60 p-3 min-w-0" data-wait-kpi="hits">
          <div class="text-sm text-base-content/70">Expected live hits</div>
          <div class="text-xl font-semibold tabular-nums mt-0.5" x-text="summary.selected.hitsPerWeek.toFixed(1) + ' / wk'"></div>
          <div class="text-sm text-base-content/60 tabular-nums" x-text="(summary.selected.effVisit * 100).toFixed(0) + '% visit in ' + asyncMin + ' min'"></div>
        </div>
      </div>

      <div class="rounded-lg border border-base-200 bg-base-100 p-3 min-w-0" data-wait-chart>
        <div x-html="chartSvg" data-diagram="test-wait-model"></div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/75 mt-2">
          <span class="inline-flex items-center gap-1.5"><span class="inline-block w-4 border-t-2 border-primary"></span>Total expected cost</span>
          <span class="inline-flex items-center gap-1.5"><span class="inline-block w-4 border-t-2 border-warning"></span>Live-escape risk cost</span>
          <span class="inline-flex items-center gap-1.5"><span class="inline-block w-4 border-t-2 border-dashed border-base-content/50"></span>Guaranteed wait cost</span>
          <span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 rounded-full bg-success"></span>Optimum</span>
          <span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 rounded-full bg-primary"></span>Selected</span>
        </div>
        <p class="text-sm mt-2" data-wait-verdict x-text="verdict"></p>
      </div>

      <div class="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
        ${sliderHtml('syncSec', 'Sync wait budget', 0, 180, 5, "syncSec + ' s'", 'Hard limit before commit, push, or merge.')}
        ${sliderHtml('hitCostMin', 'Cost of hitting a break', 1, 30, 1, "hitCostMin + ' min'", 'Time lost poking around and reporting it.')}
        ${sliderHtml('visitProb', 'Visit before async CI', 0, 100, 5, "visitProb + '%'", 'Chance you open the app in a 5-min window.')}
        ${sliderHtml('breakRatePct', 'Runtime break rate', 1, 25, 0.5, "breakRatePct.toFixed(1) + '%'", 'Dec 17-28 measured 8.1% (34 of 422 merges).')}
        ${sliderHtml('asyncMin', 'Post-merge async CI', 1, 15, 0.5, "asyncMin.toFixed(1) + ' min'", 'Sharding main shrinks this exposure window.')}
        ${sliderHtml('mergesPerWeek', 'Merges per week', 10, 350, 10, "mergesPerWeek + ' / wk'", 'Scales waiting time into weekly hours.')}
      </div>

      <details class="rounded-lg border border-base-200 bg-base-200/40 px-3 py-2 text-sm">
        <summary class="cursor-pointer font-medium select-none">Empirical baseline (Dec 17-28, 2026) and three-tier policy</summary>
        <div class="mt-3 grid grid-cols-1 @2xl:grid-cols-2 gap-4">
          <div class="space-y-1.5">
            <h4 class="font-semibold">What the last 101 failure episodes actually were</h4>
            <p class="text-base-content/75">Across 422 merged pull requests, 827 test files totaled 2,074.4 s of summed CPU time:</p>
            <ul class="list-disc pl-5 space-y-1 text-base-content/80 tabular-nums">
              <li><strong>44 gate-only (43.6%):</strong> registries, habits, and derived outputs (cannot break the live app).</li>
              <li><strong>23 static or convention (22.8%):</strong> style, comments, vocabulary, and link contracts.</li>
              <li><strong>34 runtime behavior (33.7%, 8.1% of merges):</strong> actual app or feature regressions.</li>
            </ul>
          </div>
          <div class="space-y-1.5">
            <h4 class="font-semibold">Three-tier placement by risk and wait</h4>
            <ul class="list-disc pl-5 space-y-1 text-base-content/80">
              <li><strong>Tier 1 (safety floor, up to 10 s):</strong> privacy, parse, auth, and fast freshness checks.</li>
              <li><strong>Tier 2 (interactive cap, up to 30 s):</strong> <span class="font-mono">npm run test:quick</span> ranked by changed files and failure history.</li>
              <li><strong>Tier 3 (async post-merge, 0 s wait):</strong> full behavior suite, convention gates, and slow browser checks sharded on <span class="font-mono">main</span> with owner alert to fix or revert.</li>
            </ul>
          </div>
        </div>
      </details>
    </div>
  `;

  window.TestWaitModel = {
    EMPIRICAL_SNAPSHOT,
    CATCH_CURVE,
    DEFAULT_PARAMS,
    PRESETS,
    catchRateAt,
    effectiveVisitProb,
    evaluate,
    findOptimum,
    buildChartSvg,
    fmtSec,
    fmtHours,
    fmtBreakEven,
  };

  document.addEventListener('alpine:init', () => {
    Alpine.data('testWaitModel', () => ({
      presets: PRESETS,
      syncSec: DEFAULT_PARAMS.syncSec,
      hitCostMin: DEFAULT_PARAMS.hitCostMin,
      visitProb: Math.round(DEFAULT_PARAMS.visitProb * 100),
      breakRatePct: Number((DEFAULT_PARAMS.breakRate * 100).toFixed(1)),
      asyncMin: DEFAULT_PARAMS.asyncMin,
      mergesPerWeek: DEFAULT_PARAMS.mergesPerWeek,
      humanWaitWeight: DEFAULT_PARAMS.humanWaitWeight,
      template: TEMPLATE,

      init() {
        window.mountTemplate(this);
      },

      get params() {
        return {
          syncSec: this.syncSec,
          hitCostMin: this.hitCostMin,
          visitProb: this.visitProb / 100,
          breakRate: this.breakRatePct / 100,
          asyncMin: this.asyncMin,
          mergesPerWeek: this.mergesPerWeek,
          humanWaitWeight: this.humanWaitWeight,
        };
      },

      get summary() {
        return findOptimum(this.params);
      },

      get chartSvg() {
        const s = this.summary;
        return buildChartSvg(this.params, s.selected, s.optimum);
      },

      get verdict() {
        const s = this.summary;
        const diff = s.selected.syncSec - s.optimum.syncSec;
        if (Math.abs(diff) <= 5) {
          return `Near optimal: ${s.selected.syncSec} s sits within 5 s of the ${s.optimum.syncSec} s minimum (${s.selected.totalCostSec.toFixed(1)} s expected cost per merge).`;
        }
        const deltaH = ((s.selected.hoursPerWeek - s.optimum.hoursPerWeek));
        if (diff > 0) {
          return `Over-waiting by ${diff} s per merge: cutting back to ${s.optimum.syncSec} s saves ${deltaH.toFixed(1)} h/wk at ${this.mergesPerWeek} merges/wk.`;
        }
        return `Under-testing by ${Math.abs(diff)} s per merge: raising the wait to ${s.optimum.syncSec} s saves ${deltaH.toFixed(1)} h/wk in expected live-break cost.`;
      },

      isPreset(p) {
        return this.syncSec === p.patch.syncSec && this.humanWaitWeight === p.patch.humanWaitWeight;
      },

      applyPreset(p) {
        this.syncSec = p.patch.syncSec;
        this.humanWaitWeight = p.patch.humanWaitWeight;
      },

      fmtSec,
      fmtHours,
      fmtBreakEven,
    }));
  });
})();
