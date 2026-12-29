// kits/program-measures.js: a program's measures (window.ProgramMeasures): the
// reading of a measure file into weeks, days or a snapshot, and the Measures tab
// that draws them. The Plots tab's tiles draw one as a sparkline, and the list of
// programs names them.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramMeasures = {
  seats() {
    const { mapChip: chip, mapChipOn: chipOn, mapChipOff: chipOff } = window.MapUi;
    // A program's measures, drawn (measureView), side by side where the pane
    // holds two, each with `p` in scope.
    const measures = `
                  <div x-show="p.measures.length" class="grid grid-cols-1 gap-x-10 gap-y-8 pt-1 pb-5" :class="p.measures.length > 1 && '@4xl:grid-cols-2'">
                    <template x-for="m in p.measures" :key="m">
                      <div class="min-w-0 flex flex-col" :class="measureFolder(m) && '@4xl:col-span-2'" :data-program-measure="measureName(m)">
                        <div class="mb-3">
                          <h3 class="text-base font-semibold leading-snug" data-measure-title x-text="measureTitle(p, m)"></h3>
                          <div class="flex items-center gap-2 flex-wrap mt-0.5 text-xs text-base-content/50">
                            <template x-if="!measureFolder(m)"><a x-blob="measurePeek(m)" class="font-mono hover:text-primary" data-measure-source x-text="measureName(m)"></a></template>
                            <template x-if="measureFolder(m)"><a :href="folderHref(m)" target="_blank" rel="noopener" class="font-mono hover:text-primary" data-measure-source x-text="measureName(m)"></a></template>
                            <span x-show="measureView(m)?.generated"
                                  x-text="(measureView(m)?.generatedVerb || 'written') + ' ' + window.GH.ago(measureView(m)?.generated || '')"></span>
                            <button type="button" x-show="measureView(m)?.caveats.length" data-chart-tip
                                    @click="toggleChartTip('notes:' + m, $el, measureNotes(m))"
                                    class="text-base-content/40 hover:text-primary" aria-label="How to read this measure">
                              <i class="ph ph-info"></i></button>
                          </div>
                          <p x-show="measureMeans(p, m)" class="flex items-start gap-1.5 mt-1.5 text-sm text-base-content/70" data-measure-means>
                            <i class="ph ph-target text-sm text-primary/70 shrink-0 mt-0.5" aria-hidden="true"></i>
                            <span x-html="measureMeans(p, m)"></span></p>
                        </div>
                        <p x-show="measureState(m) === 'loading'" class="text-base text-base-content/40">Loading…</p>
                        <p x-show="measureState(m) === 'locked'" class="text-base text-base-content/50">Sign in to read it.</p>
                        <p x-show="measureState(m) === 'missing'" class="text-base text-base-content/50">
                          Not written yet at <span class="font-mono text-sm" x-text="m"></span></p>
                        <p x-show="measureState(m) === 'error'" class="text-sm text-error font-mono break-all" x-text="measureData[m]?.err"></p>
                        <p x-show="measureState(m) === 'ok' && !measureView(m)" class="text-base text-base-content/50">Not a shape this view draws.</p>
                        <template x-if="measureView(m) && !['snapshot', 'filed'].includes(measureView(m).kind)">
                          <div>
                            <p x-show="measureSeriesLabel(m)" class="text-xs font-medium text-base-content/55 mb-1.5" data-measure-series-label x-text="measureSeriesLabel(m)"></p>
                            <!-- The figure's legend, with values, so it wraps rather
                                 than scrolling the marked category out of view; its
                                 chips mark a category and filter nothing. -->
                            <div x-show="measureView(m)?.weeks.length" class="flex flex-wrap items-center gap-1.5 mb-3" role="radiogroup" aria-label="Marked category">
                              <span x-show="measureWeek(m)" class="text-sm text-base-content/60 mr-1" data-measure-week x-text="'Week of ' + weekLabel(measureWeek(m)?.week || '')"></span>
                              <template x-for="c in measureCats(m)" :key="c.key">
                                <button type="button" role="radio" :aria-checked="String(measureMarkOf(m) === c.key)"
                                        @click="measureMark[m] = c.key" :data-title-tip="c.tip || null"
                                        class="${chip}" :class="measureMarkOf(m) === c.key ? '${chipOn}' : '${chipOff}'">
                                  <span x-text="c.glyph && measureMarkOf(m) !== c.key ? c.glyph : c.label"></span><span class="opacity-60 tabular-nums" x-text="c.last"></span></button>
                              </template>
                            </div>
                            <div x-show="measureView(m)?.weeks.length" class="overflow-x-auto" x-init="requestAnimationFrame(() => requestAnimationFrame(() => $el.scrollLeft = $el.scrollWidth))">
                              <div class="w-max min-w-full flex items-stretch gap-1 sm:gap-1.5">
                                <div class="shrink-0 sticky left-0 z-[1] bg-base-100 flex flex-col items-end gap-1 pr-1 text-xs text-base-content/75" aria-hidden="true">
                                  <span>&nbsp;</span><span class="h-36"></span><span class="leading-4">&nbsp;<br>week</span>
                                  <span x-text="(measureView(m)?.unit || '').split(' ').pop()"></span>
                                </div>
                                <template x-for="w in measureWeeks(m)" :key="w.week">
                                  <div class="flex-1 min-w-8 flex flex-col items-center gap-1">
                                    <span class="text-xs tabular-nums text-primary" x-text="w.share"></span>
                                    <button type="button" data-chart-tip
                                            @click="toggleChartTip('m:' + m + ':' + w.week, $el, measureTip(m, w))"
                                            @mouseenter="hoverChartTip('m:' + m + ':' + w.week, $el, measureTip(m, w))" @mouseleave="leaveChartTip()"
                                            :aria-label="'Week of ' + weekLabel(w.week) + ': ' + (w.share || 'none')"
                                            class="w-full h-36 flex flex-col-reverse rounded-sm overflow-hidden bg-base-200/50"
                                            :class="[w.partial ? 'opacity-50' : '', chartTipIs('m:' + m + ':' + w.week) ? 'ring-2 ring-[var(--color-primary)]/40' : '']">
                                      <template x-for="s in w.segs" :key="s.key">
                                        <span class="block w-full shrink-0" :class="s.cls" :style="'height:' + s.pct + '%'"></span>
                                      </template>
                                    </button>
                                    <span class="text-xs text-base-content/75 tabular-nums text-center leading-4"><span class="block" x-text="w.parts.mon || ' '"></span><span class="block" :class="measureWeek(m)?.week === w.week ? 'rounded bg-primary/10 text-primary font-semibold px-1' : ''" x-text="w.parts.day"></span></span>
                                    <span class="text-xs text-base-content/75 tabular-nums" x-text="w.n.toLocaleString()"></span>
                                  </div>
                                </template>
                              </div>
                            </div>
                            <!-- A figure the file gives each day, a bar a day; its
                                 chips pick which, with the last day's value. The
                                 Mondays are dated, as the weeks above are, so a
                                 label is always wider apart than it is wide. -->
                            <div x-show="measureView(m)?.vals.length" :class="measureView(m)?.weeks.length && 'mt-5'" data-measure-daily>
                              <p x-show="measureDailyLabel(m)" class="text-xs font-medium text-base-content/55 mb-1.5" data-measure-daily-label x-text="measureDailyLabel(m)"></p>
                              <div class="flex flex-wrap items-center gap-1.5 mb-3" role="radiogroup" aria-label="Daily figure">
                                <template x-for="c in measureView(m)?.vals || []" :key="c.key">
                                  <button type="button" role="radio" :aria-checked="String(measureValueOf(m) === c.key)"
                                          @click="measureValue[m] = c.key"
                                          class="${chip}" :class="measureValueOf(m) === c.key ? '${chipOn}' : '${chipOff}'">
                                    <span x-text="c.name"></span><span class="opacity-60 tabular-nums" x-text="measureDayLast(m, c.key)"></span></button>
                                </template>
                              </div>
                              <div class="overflow-x-auto" x-init="requestAnimationFrame(() => requestAnimationFrame(() => $el.scrollLeft = $el.scrollWidth))">
                                <div class="flex items-stretch gap-0.5">
                                  <template x-for="d in measureDays(m)" :key="d.day">
                                    <div class="flex-1 min-w-2 max-w-8 flex flex-col items-center gap-1">
                                      <div class="w-full h-24 flex flex-col-reverse rounded-sm overflow-hidden bg-base-200/50"
                                           :data-title-tip="d.day + ': ' + d.label" :aria-label="d.day + ': ' + d.label" role="img">
                                        <span class="block w-full shrink-0 bg-primary/70" :style="'height:' + d.pct + '%'"></span>
                                      </div>
                                      <span class="w-0 flex flex-col items-center text-xs text-base-content/75 tabular-nums leading-4" data-measure-date><span class="h-4" x-text="d.mon"></span><span class="h-4" x-text="d.date"></span></span>
                                    </div>
                                  </template>
                                </div>
                              </div>
                            </div>
                            <!-- One recorded run beside the series, as the file states it. -->
                            <template x-if="measureView(m)?.latest">
                              <div class="mt-5 flex flex-col gap-2" data-measure-latest>
                                <div class="flex items-baseline gap-2 flex-wrap text-sm">
                                  <a x-blob="measureLatestPeek(m)" class="font-medium hover:text-primary" x-text="measureView(m).latest.title"></a>
                                  <span x-show="measureView(m).latest.at" class="text-base-content/40" x-text="window.GH.ago(measureView(m).latest.at)"></span>
                                </div>
                                <dl class="flex gap-x-5 gap-y-1 flex-wrap text-sm">
                                  <template x-for="r in measureView(m).latest.rows" :key="r[0]">
                                    <div class="flex gap-2"><dt class="text-base-content/60" x-text="r[0]"></dt><dd class="tabular-nums" x-text="r[1]"></dd></div>
                                  </template>
                                </dl>
                              </div>
                            </template>
                          </div>
                        </template>
                        <!-- A folder of files filed by day (kits/filed-times.js). -->
                        <template x-if="measureView(m)?.kind === 'filed'">
                          <div class="@container min-w-0" data-measure-filed x-html="filedHtml(m)" @click="tapFiled(m, $event)"></div>
                        </template>
                        <!-- A point-in-time snapshot of items (such as vendored files):
                             proportional status strip, filter chips, and drifted/filtered list. -->
                        <template x-if="measureView(m)?.kind === 'snapshot'">
                          <div class="flex flex-col gap-3 min-w-0" data-measure-snapshot>
                            <div class="flex flex-col gap-1.5">
                              <div class="flex items-baseline gap-2 flex-wrap text-sm">
                                <span class="font-medium tabular-nums" x-text="measureView(m).snapshot.inSync + ' of ' + measureView(m).snapshot.total + ' in sync'"></span>
                                <span x-show="measureView(m).snapshot.drifted > 0" class="text-warning tabular-nums"
                                      x-text="'· ' + measureView(m).snapshot.drifted + ' out of sync'"></span>
                                <span x-show="measureView(m).snapshot.drifted === 0" class="text-primary">· All current</span>
                              </div>
                              <div class="h-2 w-full rounded-full overflow-hidden flex bg-base-200/80" data-snapshot-bar role="img"
                                   :aria-label="measureView(m).snapshot.inSync + ' of ' + measureView(m).snapshot.total + ' in sync'">
                                <template x-for="s in measureView(m).snapshot.segs" :key="s.key">
                                  <span class="block h-full shrink-0 transition-[width]" :class="s.cls" :style="'width:' + s.pct + '%'"
                                        :data-title-tip="s.label + ': ' + s.n + ' of ' + measureView(m).snapshot.total"></span>
                                </template>
                              </div>
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Filter files">
                              <template x-for="f in measureSnapshotFilters(m)" :key="f.key">
                                <button type="button" role="radio" :aria-checked="String(measureSnapshotFilterOf(m) === f.key)"
                                        @click="measureFilter[m] = f.key" :data-snapshot-filter="f.key"
                                        class="${chip}" :class="measureSnapshotFilterOf(m) === f.key ? '${chipOn}' : '${chipOff}'">
                                  <span x-text="f.label"></span><span class="opacity-60 tabular-nums" x-text="f.n"></span></button>
                              </template>
                            </div>
                            <ul class="divide-y divide-[var(--color-base-200)] border-y border-base-200" data-snapshot-files>
                              <template x-for="r in measureSnapshotRows(m)" :key="r.copy + '|' + r.source">
                                <li class="py-2 flex flex-col gap-0.5 min-w-0" data-snapshot-file :data-state="r.inSync ? 'ok' : 'drifted'">
                                  <div class="flex items-center gap-2 flex-wrap min-w-0">
                                    <a x-blob="r.copyPeek" class="font-mono text-xs font-medium truncate hover:text-primary"
                                       :data-title-tip="r.copy" x-text="r.copyLabel"></a>
                                    <span x-show="r.copyEdited" class="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[11px] font-medium whitespace-nowrap"
                                          x-text="'copy: ' + r.copyState"></span>
                                    <span x-show="r.sourceAhead" class="px-1.5 py-0.5 rounded bg-base-content/10 text-base-content/75 text-[11px] font-medium whitespace-nowrap"
                                          x-text="'source: ' + r.sourceState"></span>
                                    <span x-show="r.inSync" class="text-[11px] text-base-content/45 whitespace-nowrap">in sync</span>
                                  </div>
                                  <div class="flex items-center gap-1 min-w-0 text-xs text-base-content/50">
                                    <span class="shrink-0" aria-hidden="true">←</span>
                                    <a x-blob="r.sourcePeek" class="font-mono truncate hover:text-primary"
                                       :data-title-tip="r.source" x-text="r.sourceLabel"></a>
                                  </div>
                                </li>
                              </template>
                            </ul>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>`;
    return {
      measures: `
                <!-- Measures mount with their tab, so a chart scrolls to its
                     newest week at a width it can measure. -->
                <template x-if="tabOf(p) === 'measures'">
                  <div role="tabpanel" class="min-w-0 pb-8" x-effect="visible && loadMeasures(p)" data-pattern="figure" data-program-measures>${measures}</div>
                </template>`,
    };
  },
  members({ HUB, keep }) {
    const { weekOf, weekRange, weekParts, weekLabel } = window.MapUi;
    // A measure file's weekly view, by the parsed file it came from, so drawing a
    // measure never writes reactive state.
    const MEASURE_VIEWS = new WeakMap();
    // Default question titles and series labels for measures whose JSON files
    // have not yet added optional measure/1 metadata fields.
    const MEASURE_DEFAULTS = {
      'render-links.json': {
        title: 'Do page turns hand over a working render link?',
        seriesLabel: 'Weekly share of turns touching a web page',
      },
      'closings.json': {
        title: 'How do assistant turns close?',
        seriesLabel: 'Weekly share of recorded turn closings',
      },
      'daily.json': {
        title: "Do main's full test runs pass, and how fast are they?",
        workingMeans: 'Main full runs pass; suite wall time and accumulated process time stay lean',
        seriesLabel: 'Weekly pass share of full test runs on main',
        dailyLabel: 'Daily suite medians',
      },
      'landings.json': {
        title: 'How often does the owner have to ask whether work landed?',
        seriesLabel: 'Weekly share of sessions',
      },
      'vendored.json': {
        title: 'Are vendored copies in sync with their sources?',
      },
    };
    // The figures a file gives each day: it names them in `values` (key to
    // label) and gives each day its own, drawn a bar a day, every day from the
    // first to the last.
    const dailyOf = d => {
      const vt = d.values && typeof d.values === 'object' && !Array.isArray(d.values) ? d.values : {};
      const vals = Object.entries(vt).map(([key, name]) => ({ key, name: String(name) }));
      const at = new Map(d.days.filter(r => r?.day).map(r => [String(r.day).slice(0, 10), r.values || {}]));
      const daily = [], ends = [...at.keys()].sort();
      if (vals.length && ends.length)
        for (let t = new Date(ends[0] + 'T00:00:00Z'); t.toISOString().slice(0, 10) <= ends[ends.length - 1]; t.setUTCDate(t.getUTCDate() + 1)) {
          const day = t.toISOString().slice(0, 10), v = at.get(day) || {};
          daily.push({ day, values: Object.fromEntries(vals.map(c => [c.key, Number.isFinite(+v[c.key]) && v[c.key] !== null ? +v[c.key] : null])) });
        }
      return { vals, daily };
    };
    return {
      measureMark: {},
      measureValue: {},
      measureFilter: {},
      filedShown: {},   // by the measure's address: what a reader picked of its filed days

      // ── The measures, drawn ──────────────────────────────────────────────
      // A measure is declared as an owner/repo@ref:path address. Its weeks draw
      // one column each, the column the whole of that week's count, so a share
      // compares across weeks however busy each was. The marked category sits
      // on the baseline, where its height reads directly; it starts as the one
      // the file's own summary leads with, and the reader can mark another.
      // A file of any other shape keeps its name and nothing more.
      // Supported measure shapes:
      // 1. Categorical series (`states`/`outcomes` + `days[]` with `closings`/`turns`/`runs`),
      //    optionally with per-day `values` and one recorded `latest` run.
      // 2. Weekly rate series (`weeks[]` with a denominator such as `sessions`
      //    and one or more numerator keys such as `opens`/`asks`).
      // 3. Daily figures alone (`values` + `days[]` with `values`, such as held wording).
      // 4. Point-in-time health snapshot (`summary` + `files[]`, such as vendored copies).
      // 5. A folder, its address ending in a slash, of load times filed by day and browser
      //    (kits/traffic-log.js), which kits/filed-times.js reads and draws.
      measureName(m){ return window.Programs.measureName(m); },
      measureTitle(p, m){
        return this.measureView(m)?.title
          || MEASURE_DEFAULTS[this.measureName(m)]?.title
          || this.charterOf(p).measureRows?.[m]?.area
          || this.measureName(m);
      },
      measureMeans(p, m){
        const vm = this.measureView(m)?.workingMeans;
        if (vm) return window.esc ? window.esc(vm) : vm;
        const cm = this.charterOf(p).measureRows?.[m]?.means;
        if (cm) return cm;
        const dm = MEASURE_DEFAULTS[this.measureName(m)]?.workingMeans || '';
        return dm ? (window.esc ? window.esc(dm) : dm) : '';
      },
      measureSeriesLabel(m){ return this.measureView(m)?.seriesLabel || MEASURE_DEFAULTS[this.measureName(m)]?.seriesLabel || ''; },
      measureDailyLabel(m){ return this.measureView(m)?.dailyLabel || MEASURE_DEFAULTS[this.measureName(m)]?.dailyLabel || ''; },
      loadMeasures(p){
        for (const m of p.measures) {
          const at = window.RepoAddress.parse(m);
          if (!at) this.measureData[m] ||= { state: 'error', err: 'Not an owner/repo@ref:path address' };
          else if (!this.hasToken() && at.repo !== HUB) this.measureData[m] ||= { state: 'locked' };
          else if (this.measureFolder(m)) keep(this.measureData, m, 'measures', 'The measure ' + this.measureName(m), async () => {
            if (!window.FiledTimes) await window.gh.load('kits/filed-times.js');
            const [filed, names] = await Promise.all([window.FiledTimes.read(this.ghAt(at.repo, at.ref), at.path), this.viewNames()]);
            return { data: { filed, names } };
          }, { absent: 'missing' });
          else keep(this.measureData, m, 'measures', 'The measure ' + this.measureName(m),
            async () => ({ data: JSON.parse((await this.ghAt(at.repo, at.ref).get(at.path, window.GH.FRESH)).text) }), { absent: 'missing' });
        }
      },
      measureFolder(m){ return m.endsWith('/'); },
      folderHref(m){ const at = window.RepoAddress.parse(m); return at ? window.RepoAddress.github.tree(at.repo, at.ref || 'main', at.path.replace(/\/$/, '')) : ''; },
      // What is drawn of a folder's days: the way of opening and the time picked, the view
      // and day picked in a device's rows, and how many rows each list shows.
      filedModel(m){
        const s = this.filedShown[m] || {}, d = this.measureData[m]?.data?.filed;
        let own = '';
        try { own = localStorage.getItem('loadTiming:browser') || ''; } catch (e) { /* no device comes first */ }
        return window.FiledTimes.model(window.Alpine?.raw ? window.Alpine.raw(d) : d, { kind: s.kind, side: s.side, own });
      },
      // The name a reader knows each view by, which the shell may not have read yet.
      async viewNames(){
        try {
          const routes = window.__app?.routeManifest?.routes || window.Csv.rows((await this.ghAt(HUB, 'main').get('docs/app-routes.csv')).text);
          return Object.fromEntries(routes.map(r => [r.key, r.label]));
        } catch (e) { window.__note?.(e, { where: 'kits/program-measures.js', why: 'The views go by their keys' }); return {}; }
      },
      filedHtml(m){ return window.FiledTimes.html(this.filedModel(m), { ...this.filedShown[m], name: v => this.measureData[m].data.names[v] }); },
      filedTile(m){ return window.FiledTimes.tile(this.filedModel(m), { name: v => this.measureData[m].data.names[v] }); },
      tapFiled(m, e){
        const s = this.filedShown[m] || {}, at = k => e.target.closest('[data-times-' + k + ']')?.getAttribute('data-times-' + k);
        const set = x => { this.filedShown[m] = { ...s, ...x }; };
        if (at('side')) return set({ side: at('side'), pick: null });
        if (at('kind')) return set({ kind: at('kind'), pick: null });
        if (at('more')) { const k = at('more'); return set({ limits: { ...s.limits, [k]: k === 'failures' ? (s.limits?.failures || 8) + 20 : 200 } }); }
        const view = at('row'), id = at('device');
        if (!view) return;
        const day = at('day') || '', same = s.pick?.view === view && s.pick.id === id && s.pick.day === day;
        set({ pick: same ? null : { view, id, day } });
      },
      measureState(m){ return this.measureData[m]?.state || 'loading'; },
      measureView(m){
        const d = this.measureData[m]?.data;
        if (!d) return null;
        const raw = window.Alpine?.raw ? window.Alpine.raw(d) : d;
        if (MEASURE_VIEWS.has(raw)) return MEASURE_VIEWS.get(raw);
        const table = d.states || d.outcomes;
        let view = null;
        if (d.filed) view = { kind: 'filed', cats: [], weeks: [], vals: [], daily: [], latest: null, unit: '', lead: '', title: 'How long does each view take to open?', workingMeans: '', seriesLabel: '', dailyLabel: '',
          generated: d.filed.reduce((t, f) => (f.at > t ? f.at : t), ''), generatedVerb: 'last filed', caveats: [] };
        else if (table && typeof table === 'object' && Array.isArray(d.days)) {
          const ascii = k => /^[\x20-\x7e]+$/.test(k);
          const cats = Object.entries(table).map(([key, name]) => ({ key, name: String(name), glyph: ascii(key) ? '' : key, label: ascii(key) ? String(name) : key + ' ' + name }));
          const known = new Set(cats.map(c => c.key)), retired = d.retired || {}, byWeek = new Map();
          let firstDay = '', lastDay = '';
          for (const r of d.days) {
            if (!r?.day) continue;
            const wk = weekOf(r.day), w = byWeek.get(wk) || { week: wk, counts: {}, n: 0 };
            for (let [k, v] of Object.entries(r.closings || r.turns || r.runs || {})) {
              k = retired[k] || k;
              if (!known.has(k)) { known.add(k); cats.push({ key: k, name: k, glyph: '', label: k }); }
              w.counts[k] = (w.counts[k] || 0) + (+v || 0);
              w.n += +v || 0;
            }
            byWeek.set(wk, w);
            if (!firstDay || r.day < firstDay) firstDay = r.day;
            if (r.day > lastDay) lastDay = r.day;
          }
          if (byWeek.size) {
            const keys = [...byWeek.keys()].sort(), lastWeek = keys[keys.length - 1];
            const sunday = wk => { const s = new Date(wk + 'T00:00:00Z'); s.setUTCDate(s.getUTCDate() + 6); return s.toISOString().slice(0, 10); };
            const weeks = weekRange(keys[0], lastWeek).map(wk => ({
              ...(byWeek.get(wk) || { week: wk, counts: {}, n: 0 }),
              // A week the file covers only part of: the one it starts in and
              // the one still running.
              partial: (wk === keys[0] && firstDay > wk) || (wk === lastWeek && lastDay < sunday(wk)),
            }));
            const cols = Array.isArray(d.summary?.columns) ? d.summary.columns.map(String) : [];
            const lead = cols.slice(3).map(c => cats.find(x => c === x.name || (!ascii(x.key) && c.includes(x.key)))).find(Boolean);
            const { vals, daily } = dailyOf(d);
            // One recorded run beside the series: `latest`, label and value rows.
            const lt = d.latest && Array.isArray(d.latest.rows) ? d.latest : null;
            view = { kind: 'categorical', cats, weeks, unit: (cols[2] || 'turns').toLowerCase(), lead: (lead || cats[0])?.key || '',
                     vals, daily, latest: lt && { title: String(lt.title || 'Latest'), at: String(lt.at || ''), path: typeof lt.path === 'string' ? lt.path : '',
                       rows: lt.rows.filter(Array.isArray).map(r => [String(r[0] ?? ''), String(r[1] ?? '')]) },
                     title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                     seriesLabel: String(d.series_label || ''), dailyLabel: String(d.daily_label || ''),
                     generated: String(d.generated || ''), generatedVerb: 'written', caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
          }
        } else if (Array.isArray(d.days) && dailyOf(d).daily.length) {
          view = { kind: 'daily', cats: [], weeks: [], unit: '', lead: '', ...dailyOf(d), latest: null,
                   title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                   seriesLabel: '', dailyLabel: String(d.daily_label || ''),
                   generated: String(d.generated || ''), generatedVerb: 'written', caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
        } else if (Array.isArray(d.weeks) && d.weeks.some(r => r?.week && (r.sessions != null || r.total != null || r.n != null))) {
          const sample = d.weeks.find(r => r?.week) || {};
          const denomKey = ['sessions', 'total', 'n'].find(k => typeof sample[k] === 'number') || 'sessions';
          const skip = new Set(['week', denomKey, 'messages', 'partial']);
          const cols = Array.isArray(d.summary?.columns) ? d.summary.columns.map(String) : [];
          let cats = [];
          if (d.rates && typeof d.rates === 'object' && !Array.isArray(d.rates)) {
            cats = Object.entries(d.rates).map(([key, name]) => ({ key, name: String(name), glyph: '', label: String(name) }));
          } else {
            const knownNames = { opens: 'Open on landing', asks: 'Ask at any point' };
            const keys = Object.keys(sample).filter(k => !skip.has(k) && typeof sample[k] === 'number');
            cats = keys.map(key => {
              const name = knownNames[key] || cols.find(c => !/share/i.test(c) && c.toLowerCase().includes(key.replace(/s$/, ''))) || key;
              return { key, name, glyph: '', label: name };
            });
          }
          if (cats.length) {
            const byWeek = new Map();
            let lastWeek = '';
            const genWeek = d.generated ? weekOf(d.generated) : '';
            const hasPartialCaveat = Array.isArray(d.caveats) && d.caveats.some(c => /partial/i.test(String(c)));
            for (const r of d.weeks) {
              if (!r?.week) continue;
              const wk = String(r.week).slice(0, 10);
              const counts = Object.fromEntries(cats.map(c => [c.key, +r[c.key] || 0]));
              byWeek.set(wk, { week: wk, counts, n: +r[denomKey] || 0, partial: !!r.partial });
              if (!lastWeek || wk > lastWeek) lastWeek = wk;
            }
            if (byWeek.size) {
              const keys = [...byWeek.keys()].sort();
              const weeks = weekRange(keys[0], lastWeek).map(wk => {
                const entry = byWeek.get(wk) || { week: wk, counts: {}, n: 0, partial: false };
                return wk === lastWeek && !entry.partial && (hasPartialCaveat || (genWeek && wk === genWeek))
                  ? { ...entry, partial: true } : entry;
              });
              view = { kind: 'rate', cats, weeks, unit: denomKey === 'sessions' ? 'sessions' : denomKey,
                       lead: (typeof d.lead === 'string' && cats.some(c => c.key === d.lead)) ? d.lead : cats[0].key,
                       vals: [], daily: [], latest: null,
                       title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                       seriesLabel: String(d.series_label || ''), dailyLabel: String(d.daily_label || ''),
                       generated: String(d.generated || ''), generatedVerb: 'written', caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
            }
          }
        } else if (d.summary && typeof d.summary === 'object' && Array.isArray(d.files)) {
          const shortRef = addr => {
            const a = window.RepoAddress?.parse?.(addr);
            return a ? a.repo.split('/').pop() + ':' + a.path : String(addr || '');
          };
          const peekRef = addr => {
            const a = window.RepoAddress?.parse?.(addr);
            return a ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', a.path) || null) : null;
          };
          const files = d.files.map(f => {
            const copy = String(f?.copy || ''), source = String(f?.source || '');
            const copyState = String(f?.copy_state || 'ok'), sourceState = String(f?.source_state || 'ok');
            const copyEdited = copyState !== 'ok', sourceAhead = sourceState !== 'ok', drifted = copyEdited || sourceAhead;
            return { copy, source, copyLabel: shortRef(copy), sourceLabel: shortRef(source),
                     copyPeek: peekRef(copy), sourcePeek: peekRef(source),
                     copyState, sourceState, copyEdited, sourceAhead, drifted, inSync: !drifted };
          });
          const total = files.length;
          const inSync = files.filter(f => f.inSync).length;
          const copyEdited = files.filter(f => f.copyEdited).length;
          const sourceAhead = files.filter(f => f.sourceAhead).length;
          const drifted = files.filter(f => f.drifted).length;
          const both = files.filter(f => f.copyEdited && f.sourceAhead).length;
          const copyOnly = copyEdited - both;
          const sourceOnly = sourceAhead - both;
          const segs = [
            inSync && { key: 'in_sync', label: 'In sync', n: inSync, pct: 100 * inSync / total, cls: 'bg-primary' },
            copyOnly && { key: 'copy_only', label: 'Copy edited', n: copyOnly, pct: 100 * copyOnly / total, cls: 'bg-warning' },
            both && { key: 'both', label: 'Copy edited & source ahead', n: both, pct: 100 * both / total, cls: 'bg-error/75' },
            sourceOnly && { key: 'source_only', label: 'Source ahead', n: sourceOnly, pct: 100 * sourceOnly / total, cls: 'bg-base-content/35' },
          ].filter(Boolean);
          view = { kind: 'snapshot', cats: [], weeks: [], unit: 'files', lead: '', vals: [], daily: [], latest: null,
                   snapshot: { total, inSync, drifted, copyEdited, sourceAhead, segs, files, summary: d.summary },
                   title: String(d.question || d.title || ''), workingMeans: String(d.working_means || d.target || ''),
                   seriesLabel: '', dailyLabel: '',
                   generated: String(d.checked_at || d.generated || ''), generatedVerb: d.checked_at ? 'checked' : 'written',
                   caveats: Array.isArray(d.caveats) ? d.caveats.map(String) : [] };
        }
        MEASURE_VIEWS.set(raw, view);
        return view;
      },
      measureSnapshotFilterOf(m){
        if (this.measureFilter[m]) return this.measureFilter[m];
        return (this.measureView(m)?.snapshot?.drifted || 0) > 0 ? 'drifted' : 'all';
      },
      measureSnapshotFilters(m){
        const s = this.measureView(m)?.snapshot;
        if (!s) return [];
        return [
          s.drifted > 0 && { key: 'drifted', label: 'Out of sync', n: s.drifted },
          s.copyEdited > 0 && s.copyEdited !== s.drifted && { key: 'copy_edited', label: 'Copy edited', n: s.copyEdited },
          s.sourceAhead > 0 && s.sourceAhead !== s.drifted && { key: 'source_ahead', label: 'Source ahead', n: s.sourceAhead },
          s.drifted > 0 && { key: 'in_sync', label: 'In sync', n: s.inSync },
          { key: 'all', label: 'All', n: s.total },
        ].filter(Boolean);
      },
      measureSnapshotRows(m){
        const files = this.measureView(m)?.snapshot?.files || [], k = this.measureSnapshotFilterOf(m);
        const filtered = k === 'drifted' ? files.filter(f => f.drifted)
          : k === 'copy_edited' ? files.filter(f => f.copyEdited)
          : k === 'source_ahead' ? files.filter(f => f.sourceAhead)
          : k === 'in_sync' ? files.filter(f => f.inSync) : files;
        return [...filtered].sort((a, b) => Number(a.inSync) - Number(b.inSync));
      },
      measureMarkOf(m){ return this.measureMark[m] || this.measureView(m)?.lead || ''; },
      // The per-day figure shown, the file's first until the reader picks
      // another, each bar its share of the tallest day's.
      measureValueOf(m){ return this.measureValue[m] || this.measureView(m)?.vals[0]?.key || ''; },
      measureDays(m, k = this.measureValueOf(m)){
        const v = this.measureView(m);
        if (!v?.daily.length) return [];
        const top = Math.max(0, ...v.daily.map(d => d.values[k] ?? 0));
        // The dated bars: the Mondays, or the first day where there is none.
        const mondays = v.daily.filter(d => new Date(d.day + 'T00:00:00Z').getUTCDay() === 1).map(d => d.day);
        const dated = mondays.length ? mondays : [v.daily[0].day];
        return v.daily.map(d => {
          const n = d.values[k], at = dated.indexOf(d.day), prev = dated[at - 1];
          return { day: d.day, n, pct: n !== null && top ? 100 * n / top : 0,
                   label: n === null ? 'none' : n.toLocaleString(),
                   mon: at >= 0 && (!prev || prev.slice(5, 7) !== d.day.slice(5, 7)) ? new Date(d.day + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) : '',
                   date: at >= 0 ? String(+d.day.slice(8, 10)) : '' };
        });
      },
      measureDayLast(m, key){
        const v = this.measureView(m), d = [...(v?.daily || [])].reverse().find(x => x.values[key] !== null);
        return d ? d.values[key].toLocaleString() : '';
      },
      measureLatestPeek(m){
        const a = window.RepoAddress?.parse(m), p = this.measureView(m)?.latest?.path;
        return a && p ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', p) || null) : null;
      },
      // One column per week: for categorical series, the marked share on the
      // baseline then the rest in grey; for weekly rate series, the marked
      // rate alone on the 0-100% track. Every recorded week is drawn; the chart
      // scrolls and opens at the newest.
      measureWeeks(m){
        const v = this.measureView(m), mark = this.measureMarkOf(m);
        if (!v?.weeks?.length) return [];
        const weeks = v.weeks, tone = {};
        v.cats.filter(c => c.key !== mark).forEach((c, i) => { tone[c.key] = i % 2 ? 'bg-base-content/25' : 'bg-base-content/10'; });
        return weeks.map((w, i) => {
          const marked = w.counts[mark] || 0, segs = [];
          if (w.n) {
            if (marked) segs.push({ key: mark, pct: Math.min(100, 100 * marked / w.n), cls: 'bg-primary' });
            if (v.kind !== 'rate') {
              for (const c of v.cats) if (c.key !== mark && w.counts[c.key])
                segs.push({ key: c.key, pct: 100 * w.counts[c.key] / w.n, cls: tone[c.key] + ' border-t border-base-100' });
            }
          }
          return { ...w, segs, parts: weekParts(w.week, weeks[i - 1]?.week), share: w.n ? Math.round(100 * marked / w.n) + '%' : '' };
        });
      },
      // The categories or rate series the weeks use, each with its share of the
      // last column drawn, so the marked chip and the figure over that column agree.
      // The week the pills' shares are of: the last whole one with a count,
      // else the last with any.
      measureWeek(m){
        const back = [...(this.measureView(m)?.weeks || [])].reverse();
        return back.find(w => w.n && !w.partial) || back.find(w => w.n) || null;
      },
      measureCats(m){
        const v = this.measureView(m);
        if (!v?.cats?.length) return [];
        const weeks = v.weeks, end = this.measureWeek(m) || weeks[weeks.length - 1];
        const list = v.kind === 'rate' ? v.cats : v.cats.filter(c => weeks.some(w => w.counts[c.key]));
        return list.map(c => ({
          ...c, last: end?.n ? Math.round(100 * (end.counts[c.key] || 0) / end.n) + '%' : '',
          tip: (c.glyph ? c.name + ': ' : '') + (end?.n ? 'share of ' + v.unit + ' in the week of ' + weekLabel(end.week) : '') }));
      },
      measurePeek(m){
        const a = window.RepoAddress?.parse(m);
        return a ? (window.SourcePeek?.addr(a.repo, a.ref || 'main', a.path) || null) : null;
      },
      measureTip(m, w){
        const v = this.measureView(m), mark = this.measureMarkOf(m);
        const rows = v?.kind === 'rate'
          ? (v?.cats || []).map(c => ({
              label: c.label,
              n: (w.counts[c.key] || 0).toLocaleString(),
              share: w.n ? Math.round(100 * (w.counts[c.key] || 0) / w.n) + '%' : '0%',
              on: c.key === mark,
            }))
          : (v?.cats || []).filter(c => w.counts[c.key]).sort((a, b) => w.counts[b.key] - w.counts[a.key])
            .map(c => ({ label: c.label, n: w.counts[c.key].toLocaleString(), share: Math.round(100 * w.counts[c.key] / w.n) + '%', on: c.key === mark }));
        return {
          title: 'Week of ' + weekLabel(w.week) + (w.partial ? ', partly covered' : ''),
          sub: w.n.toLocaleString() + ' ' + (v?.unit || 'turns'),
          rows,
        };
      },
      measureNotes(m){
        const v = this.measureView(m);
        return { title: this.measureName(m), sub: v?.generated ? (v?.generatedVerb === 'checked' ? 'Checked ' : 'Written ') + window.GH.ago(v.generated) : '', notes: v?.caveats || [] };
      },
      weekLabel,
    };
  },
};
