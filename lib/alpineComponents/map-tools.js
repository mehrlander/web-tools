// map-tools.js: the Map's Tools tab (map.js, MAP_PARTS), in a file of its own.
// What each assistant harness gives the model: its tools, when each arrived, and
// the limits seen (docs/harness-tools.csv, docs/harness-limits.csv).
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapTools() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'tools',
        shape: 'collection',
        row: 'One tool a harness gives the model, or, when Environment limits is picked, one limit seen in a harness\'s environment.',
        key: 'harness + name, for a tool and for a limit',
        sources: [
          { source: 'mehrlander/web-tools:docs/harness-tools.csv', kind: 'file', role: 'base', note: 'the tools, in the list and in the chart of arrivals' },
          { source: 'mehrlander/web-tools:docs/harness-limits.csv', kind: 'file', role: 'base', note: 'the limits, listed when Environment limits is picked' },
          { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'family, and basis, in rows whose registry is harness-tools or harness-limits', note: 'the family\'s icon and label, the order of the family filter, and what a date\'s basis means' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapTools', function () {
    const {
      esc, tally, PROPS_VOCAB, treeOpener, mapToolbar, mapChip, mapChipOn, mapChipOff, mapPillStrip,
    } = window.MapUi;

    // The Tools tab: what each assistant harness lets the model call, and the
    // limits observed in its environment, each dated with how the date was
    // found. The harnesses in the order the tab lays them out; the families'
    // labels and icons are docs/vocabularies.csv's.
    const HARNESS_TOOLS = 'docs/harness-tools.csv';
    const HARNESS_LIMITS = 'docs/harness-limits.csv';
    const HARNESSES = [
      { k: 'claude-code', n: 'Claude Code', i: 'ph-cloud' },
      { k: 'codex', n: 'Codex', i: 'ph-code' },
      { k: 'gemini-cli', n: 'Gemini CLI', i: 'ph-terminal-window' },
      { k: 'antigravity', n: 'Antigravity', i: 'ph-planet' },
    ];
    // How far a date can be trusted, as a mark before it: ≤ an upper bound (a
    // later mention), ~ an inferred release. A date that is only our first call
    // wears the call's icon in the list and an outlined bar in the chart.
    const BASIS_MARK = { changelog: '', 'release-notes': '', 'changelog-mention': '≤', 'first-use': '', 'repo-history': '~', observed: '', documented: '' };

    return {
      tabReads() { return this.loadHarnessTools(); },

      tabSources({ add }) {
        add(HARNESS_TOOLS); add(HARNESS_LIMITS, 'Limits'); add(PROPS_VOCAB, 'Vocabulary'); add('docs/environment/README.md', 'Reference');
      },

      template: `
          <!-- ── Tools: what each harness lets the model call, and its limits ──
               One group per harness (docs/harness-tools.csv), newest arrival
               first, each date marked by how far it can be trusted and linked
               to its evidence; Limits swaps in docs/harness-limits.csv, a
               retired limit dimmed and kept. -->
          <section x-show="mapTab==='tools'">
            ${mapToolbar(`<label class="input input-sm text-base input-bordered flex items-center gap-2 grow max-w-md" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass opacity-40"></i>
                    <input type="search" class="grow min-w-0" :placeholder="htoolKind === 'limits' ? 'Limits by name or text' : 'Tools by name or text'"
                           data-find-input x-model="htoolQ" :data-find-noun="htoolKind === 'limits' ? 'limit' : 'tool'" :data-find-count="htoolShown">
                  </label>
                  <span x-show="htoolKind === 'tools'" class="contents">${tally('tool', 'htoolShown - htoolSets - htoolGone', '', true)}<span x-show="htoolSets" class="text-sm text-base-content/60 tabular-nums"><span class="text-base font-medium text-base-content" x-text="htoolSets"></span> <span x-text="htoolSets === 1 ? 'set' : 'sets'"></span></span><span x-show="htoolGone" class="text-sm text-base-content/60 tabular-nums"><span class="text-base font-medium text-base-content" x-text="htoolGone"></span> not offered</span></span>
                  <span x-show="htoolKind === 'limits'" class="contents">${tally('limit', 'htoolShown', 'htoolTotal')}</span>
                  <div class="${mapPillStrip} items-center gap-2 basis-full" data-slot="frame:filters"><div class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Kind">
                    <template x-for="k in htoolKinds" :key="k.k">
                      <button type="button" role="radio" :aria-checked="String(htoolKind === k.k)" @click="htoolKind = k.k; htoolFamily = ''" :data-htool-kind="k.k"
                              class="${mapChip}" :class="htoolKind === k.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="k.i" aria-hidden="true"></i><span x-text="k.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolKind === k.k ? 'text-primary/70' : 'text-base-content/60'" x-text="k.count"></span>
                      </button>
                    </template>
                  </div>
                  <span class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                  <div class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Harness">
                    <template x-for="h in htoolHarnesses" :key="h.k">
                      <button type="button" role="radio" :aria-checked="String(htoolHarness === h.k)" @click="htoolHarness = htoolHarness === h.k ? '' : h.k" :data-htool-harness="h.k"
                              class="${mapChip}" :class="htoolHarness === h.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="h.i" aria-hidden="true"></i><span x-text="h.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolHarness === h.k ? 'text-primary/70' : 'text-base-content/60'" x-text="h.count"></span>
                      </button>
                    </template>
                  </div>
                  <span x-show="htoolKind === 'tools'" class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                  <div x-show="htoolKind === 'tools'" class="flex items-center gap-1.5 shrink-0" role="radiogroup" aria-label="Family">
                    <template x-for="f in htoolFamilies" :key="f.k">
                      <button type="button" role="radio" :aria-checked="String(htoolFamily === f.k)" @click="htoolFamily = htoolFamily === f.k ? '' : f.k" :data-htool-family="f.k"
                              :data-title-tip="f.gloss || null"
                              class="${mapChip}" :class="htoolFamily === f.k ? '${mapChipOn}' : '${mapChipOff}'">
                        <i class="ph text-base" :class="f.i" aria-hidden="true"></i><span x-text="f.n"></span>
                        <span class="text-sm tabular-nums" :class="htoolFamily === f.k ? 'text-primary/70' : 'text-base-content/60'" x-text="f.count"></span>
                      </button>
                    </template>
                  </div></div>`)}

            <div data-at="diagram-map-tools-arrivals" x-show="htoolKind === 'tools'" x-init="figMeasure('tools', $el)">${treeOpener('map-tools-arrivals', 'toolsArrivalsSvg', 'toolsArrivalsTap')}</div>
            <div x-show="htoolsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="htoolsErr" class="text-base text-error font-mono" x-text="htoolsErr"></div>

            <div x-show="htools" class="columns-1 xl:columns-2 gap-10" data-pattern="list" data-part="list">
              <template x-for="g in htoolGroups" :key="g.k">
                <div class="break-inside-avoid mb-6" :data-htool-group="g.k">
                  <div class="flex items-baseline gap-2 px-2 pb-1 mb-1 border-b border-base-300/70" data-part="group">
                    <h3 class="text-base font-semibold flex items-center gap-1.5"><i class="ph" :class="g.i" aria-hidden="true"></i><span x-text="g.n"></span></h3>
                    <span class="font-mono text-xs text-base-content/40 tabular-nums" data-part="meta" x-text="htoolOffered(g.rows)"></span>
                    <span x-show="htoolOffered(g.rows) < g.rows.length" class="text-sm text-base-content/60 tabular-nums" x-text="g.rows.length - htoolOffered(g.rows) + ' not offered'"></span>
                  </div>
                  <template x-if="htoolKind === 'tools'">
                    <div>
                      <template x-for="r in g.rows" :key="r.name">
                        <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] max-sm:grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 px-2 py-1 border-b border-base-200/70 hover:bg-base-200/40" data-part="item" :data-htool="r.harness + '+' + r.name"
                             :aria-current="htoolPick === r.harness + '+' + r.name ? 'true' : null" :class="[r.not_offered && 'opacity-50', htoolPick === r.harness + '+' + r.name && 'ring-1 ring-primary rounded']">
                          <i class="ph text-base text-base-content/40 mt-1 shrink-0" :class="vocabOf('harness-tools', 'family', r.family, 'icon') || 'ph-circle'"
                             :data-title-tip="vocabOf('harness-tools', 'family', r.family, 'label')" aria-hidden="true"></i>
                          <p class="min-w-0 text-base break-words" data-part="title">
                            <button type="button" class="text-left hover:text-primary cursor-pointer" @click="openHtoolDeck(r)" :data-title-tip="'Read ' + r.name + ' here'" :data-htool-open="r.harness + '+' + r.name"><span class="text-base-content/45 whitespace-nowrap" x-text="htoolName(r)[0]"></span><wbr><span class="font-medium" x-text="htoolName(r)[1]"></span></button>
                            <span x-show="htoolBundle(r)" class="badge badge-sm badge-ghost whitespace-nowrap" x-text="htoolBundle(r)"></span>
                            <span class="text-base-content/60" x-text="htoolSummary(r)"></span>
                          </p>
                          <span class="flex items-center gap-2 font-mono text-xs tabular-nums mt-1 max-sm:col-start-2 max-sm:mt-0" data-part="meta">
                            <a x-show="htoolSession(r) && r.basis !== 'first-use'" :href="htoolSession(r)" target="_blank" rel="noopener" :aria-label="'First called ' + r.first_use"
                               :data-title-tip="'First called ' + r.first_use + ' in session ' + r.first_use_session"
                               class="cursor-pointer text-base-content/40 hover:text-primary"><i class="ph ph-phone-outgoing text-sm"></i></a>
                            <a x-show="r.arrived" :href="htoolHref(r.evidence)" target="_blank" rel="noopener" :data-title-tip="htoolBasisTip(r, 'harness-tools')"
                               class="sm:min-w-[5.75rem] sm:text-right cursor-pointer hover:text-primary" :class="htoolDate(r) !== r.arrived || r.basis === 'first-use' ? 'text-base-content/50' : 'text-base-content/80'"><i x-show="r.basis === 'first-use'" class="ph ph-phone-outgoing text-sm mr-1" role="img" aria-label="First called"></i><span x-text="htoolDate(r)"></span></a>
                            <span x-show="r.not_offered" class="order-first text-warning" data-title-tip="Not offered in a session of that day" x-text="'✕ ' + r.not_offered"></span>
                            <span x-show="!r.arrived" class="sm:w-[5.75rem] sm:text-right text-base-content/30" :data-title-tip="htoolBasisTip(r, 'harness-tools')">undated</span>
                          </span>
                        </div>
                      </template>
                    </div>
                  </template>
                  <template x-if="htoolKind === 'limits'">
                    <div>
                      <template x-for="r in g.rows" :key="r.name">
                        <div class="grid grid-cols-[auto_minmax(0,1fr)_auto] max-sm:grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 px-2 py-1.5 border-b border-base-200/70 hover:bg-base-200/40" data-part="item" :data-htool="r.harness + '+' + r.name"
                             :aria-current="htoolPick === r.harness + '+' + r.name ? 'true' : null"
                             :class="[r.retired && 'opacity-50', htoolPick === r.harness + '+' + r.name && 'ring-1 ring-primary rounded']">
                          <span class="badge badge-sm badge-ghost shrink-0 mt-0.5 font-mono" x-text="r.subject"></span>
                          <p class="min-w-0 text-base break-words" data-part="title">
                            <button type="button" class="text-left hover:text-primary cursor-pointer" @click="openHtoolDeck(r)" :data-title-tip="'Read ' + r.name + ' here'" :data-htool-open="r.harness + '+' + r.name" x-text="r.summary"></button>
                            <a x-show="r.prose" :href="htoolHref(r.prose)" target="_blank" rel="noopener" :aria-label="'Reasoning: ' + r.prose" :data-title-tip="r.prose"
                               class="cursor-pointer text-base-content/40 hover:text-primary"><i class="ph ph-file-text"></i></a>
                          </p>
                          <span class="flex flex-col items-end max-sm:flex-row max-sm:gap-2 max-sm:col-start-2 font-mono text-xs tabular-nums mt-1 max-sm:mt-0" data-part="meta">
                            <a x-show="r.arrived" :href="htoolHref(r.evidence)" target="_blank" rel="noopener" :data-title-tip="htoolBasisTip(r, 'harness-limits')"
                               class="cursor-pointer text-base-content/80 hover:text-primary" x-text="r.arrived"></a>
                            <span x-show="!r.arrived" class="text-base-content/30">undated</span>
                            <span x-show="r.checked && r.checked !== r.arrived && !r.retired" class="text-base-content/50" data-title-tip="Last checked" x-text="'✓ ' + r.checked"></span>
                            <span x-show="r.retired" class="text-warning" data-title-tip="No longer observed" x-text="'✕ ' + r.retired"></span>
                          </span>
                        </div>
                      </template>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            <p x-show="htools && !htoolShown" class="text-base text-base-content/50 py-4">Nothing in this tab matches.</p>
          </section>
      `,

      // ── Tools: each harness's own tools, and its limits ────────────────────
      htools: null,
      _htoolDeckList: '',   // the rows the open deck holds
      htoolsLoading: false,
      htoolsErr: '',
      htoolKind: 'tools',
      htoolHarness: '',
      htoolFamily: '',
      htoolQ: '',
      htoolPick: '',
      // Tools (map-tools-arrivals): a lane per harness over the months the
      // registry dates an arrival in; a bar is as tall as the tools that
      // arrived that month, against the fullest month of any lane shown, solid
      // for a release or a first mention and outlined for a tool dated only by our first call. It
      // draws the tools the list shows, over the whole registry's months, so a
      // filter moves no month. Undated tools are counted in the lane's label.
      toolsMonth(m){ const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleString([], { month: 'short', year: 'numeric' }); },
      get toolsArrivalsSvg(){
        const w = Math.round(this.figW.tools || 0), isDated = t => /^\d{4}-\d{2}/.test(t.arrived || '');
        const every = (this.htools?.tools || []).filter(isDated);
        if (!every.length || !w) return '';
        const esc = window.esc, ym = t => t.arrived.slice(0, 7), idx = m => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo - 1; };
        const lo = Math.min(...every.map(t => idx(ym(t)))), hi = Math.max(...every.map(t => idx(ym(t)))), n = hi - lo + 1;
        const lanes = this.htoolGroups.map(l => { const cells = Array.from({ length: n }, () => []);
          for (const t of l.rows) if (isDated(t)) cells[idx(ym(t)) - lo].push(t);
          return { ...l, cells, peak: Math.max(...cells.map(c => c.length)) }; });
        if (!lanes.length) return '';
        const max = Math.max(1, ...lanes.map(l => l.peak));
        const LH = 60, BH = 28, step = w / n, bw = Math.max(2, step - 2), H = lanes.length * LH + 16;
        let g = '';
        for (let j = 0; j < n; j++) { const i = lo + j; if (i % 12 === 0 || j === 0) {
          const x = (j * step).toFixed(1);
          g += `<line x1="${x}" y1="0" x2="${x}" y2="${H - 16}" stroke="currentColor" stroke-opacity=".12"/>`
            + `<text x="${(+x + 3).toFixed(1)}" y="${H - 3}" font-size="12" fill="currentColor" fill-opacity=".6">${i % 12 === 0 ? Math.floor(i / 12) : this.toolsMonth(Math.floor(i / 12) + '-' + (i % 12 + 1))}</text>`; } }
        lanes.forEach((l, k) => { const y = k * LH, base = y + LH - 2, undated = l.rows.filter(t => !isDated(t)).length;
          g += `<text x="${w}" y="${y + 13}" text-anchor="end" font-size="13" fill="currentColor"><tspan font-weight="600">${esc(l.n)}</tspan>${undated ? `<tspan fill-opacity=".6"> ${undated} undated</tspan>` : ''}</text>`
            + `<line x1="0" y1="${base}" x2="${w}" y2="${base}" stroke="currentColor" stroke-opacity=".12"/>`;
          let marked = false;
          l.cells.forEach((hit, j) => { if (!hit.length) return;
            const m = Math.floor((lo + j) / 12) + '-' + String((lo + j) % 12 + 1).padStart(2, '0'), x = j * step + 1;
            const called = hit.filter(t => t.basis === 'first-use').length, out = hit.length - called;
            const h1 = out ? Math.max(2, out / max * BH) : 0, h2 = called ? Math.max(2, called / max * BH) : 0;
            const said = [out && out + ' by release or first mention', called && called + ' by first call'].filter(Boolean).join(', ');
            g += `<g data-node="${esc(l.k + '|' + m)}" role="button" tabindex="0" class="cursor-pointer" aria-label="${esc(l.n + ', ' + this.toolsMonth(m) + ': ' + this.plural(hit.length, 'tool') + ', ' + said)}">`
              + `<rect x="${(j * step).toFixed(1)}" y="${base - BH}" width="${step.toFixed(1)}" height="${BH}" fill="transparent"/>`
              + (h1 ? `<rect x="${x.toFixed(1)}" y="${(base - h1).toFixed(1)}" width="${bw.toFixed(1)}" height="${h1.toFixed(1)}" fill="var(--color-primary)" fill-opacity=".75"/>` : '')
              + (h2 ? `<rect x="${(x + .5).toFixed(1)}" y="${(base - h1 - h2 + .5).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(1, h2 - 1).toFixed(1)}" fill="var(--color-base-100)" stroke="var(--color-primary)"/>` : '')
              + (!marked && hit.length === l.peak ? (marked = true, `<text x="${(x + bw / 2).toFixed(1)}" y="${(base - h1 - h2 - 3).toFixed(1)}" text-anchor="middle" font-size="12" fill="currentColor">${hit.length}</text>`) : '') + '</g>'; }); });
        const key = (tone, words) => `<span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 ${tone}"></span>${words}</span>`;
        return `<div class="flex flex-wrap gap-x-4 gap-y-1 mb-1 text-sm" data-part="legend"><span class="text-base-content/60">Tools a month</span>${key('bg-primary/75', 'Released, or first mentioned')}${key('border border-primary', 'No release date, first called')}</div>`
          + `<svg viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" class="block max-w-full" role="group" aria-label="Tools by the month each arrived, a lane for each harness">${g}</svg>`;
      },
      toolsArrivalsTap(e){
        const el = e.target.closest?.('[data-node]'), k = el?.getAttribute('data-node') || '';
        const [harness, m] = k.split('|'), g = this.htoolGroups.find(x => x.k === harness);
        if (!g || !m) return;
        // The list runs newest first, so the month's first row is its latest arrival.
        const hit = g.rows.filter(t => (t.arrived || '').startsWith(m)), first = hit[0] && harness + '+' + hit[0].name;
        this.showNodeTip(el, { key: k, title: g.n + ' · ' + this.toolsMonth(m), icon: g.i, go: 'Show in the list',
          run: () => { this.htoolPick = first; this.$nextTick(() => this.$root.querySelector('[data-htool="' + CSS.escape(first) + '"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })); },
          lines: [this.plural(hit.length, 'tool'), hit.map(t => t.name).join(', ')] });
      },
      loadHarnessTools(){
        return Promise.all([this.loadPropsReg(), this.readOnce('htools', 'htools', 'Harness tools', async gh => {
          const [tools, limits] = await Promise.all([HARNESS_TOOLS, HARNESS_LIMITS].map(async p => {
            const { text } = await gh.get(p);
            window.SourcePeek?.seed(this.peek(p), text);
            return window.Csv.rows(text);
          }));
          return { tools, limits };
        })]);
      },
      // The rows the kind, the search and the family pick, before the harness
      // pick, so the harness chips count what a pick would show.
      htoolBase(kind){
        const hit = window.hasWords(this.htoolQ);
        const rows = kind === 'limits' ? this.htools?.limits || [] : (this.htools?.tools || [])
          .filter(t => !this.htoolFamily || t.family === this.htoolFamily);
        return rows.filter(r => hit(r.name, r.summary, r.subject));
      },
      get htoolKinds(){
        return [{ k: 'tools', n: 'Tools', i: 'ph-hammer', count: this.htoolOffered(this.htoolBase('tools')) },
                { k: 'limits', n: 'Environment limits', i: 'ph-gauge', count: this.htoolBase('limits').length }];
      },
      get htoolHarnesses(){
        const base = this.htoolBase(this.htoolKind);
        return HARNESSES.map(h => ({ ...h, count: this.htoolOffered(base.filter(r => r.harness === h.k)) }))
          .filter(h => h.count || this.htoolHarness === h.k);
      },
      get htoolFamilies(){
        const tools = (this.htools?.tools || []).filter(t => !this.htoolHarness || t.harness === this.htoolHarness);
        const order = (this.propsReg?.vocab || []).filter(v => v.registry === 'harness-tools' && v.property === 'family').map(v => v.value);
        return (order.length ? order : [...new Set(tools.map(t => t.family))]).map(f => ({
          k: f, n: this.vocabOf('harness-tools', 'family', f, 'label'), i: this.vocabOf('harness-tools', 'family', f, 'icon') || 'ph-circle',
          gloss: this.vocabOf('harness-tools', 'family', f, 'gloss'), count: this.htoolOffered(tools.filter(t => t.family === f)),
        })).filter(f => f.count);
      },
      // One group per harness, newest arrival first and the undated last, so
      // a group reads as what came when.
      get htoolGroups(){
        const rows = this.htoolBase(this.htoolKind).filter(r => !this.htoolHarness || r.harness === this.htoolHarness);
        const by = (a, b) => (b.arrived || '').localeCompare(a.arrived || '') || a.name.localeCompare(b.name);
        return HARNESSES.map(h => ({ ...h, rows: rows.filter(r => r.harness === h.k).sort(by) })).filter(g => g.rows.length);
      },
      // Counts leave out what a checked session did not offer, which is counted beside them.
      htoolOffered(rows){ return rows.filter(r => !r.not_offered).length; },
      // A name ending in * stands for a whole server's tools.
      get htoolSets(){ return this.htoolGroups.reduce((n, g) => n + g.rows.filter(r => !r.not_offered && r.name?.endsWith('*')).length, 0); },
      get htoolGone(){ return this.htoolGroups.reduce((n, g) => n + g.rows.length - this.htoolOffered(g.rows), 0); },
      get htoolShown(){ return this.htoolGroups.reduce((n, g) => n + g.rows.length, 0); },
      get htoolTotal(){ return (this.htoolKind === 'limits' ? this.htools?.limits : this.htools?.tools)?.length || 0; },
      // A tool's name split at its server, `claude-code-remote:add_repo`.
      htoolName(r){ const i = r.name.lastIndexOf(':'); return i < 0 ? ['', r.name] : [r.name.slice(0, i + 1), r.name.slice(i + 1)]; },
      // A row named `server:*` stands for all of that server's tools; the count
      // its summary ends on moves beside the name, where the tool's would be.
      htoolCalled(r){ return /\*$/.test(r.name) ? r.summary.match(/[;,]\s*(\d+) of its tools called in the records/) : null; },
      htoolBundle(r){ const m = this.htoolCalled(r); return m ? this.plural(+m[1], 'tool') + ' called' : /\*$/.test(r.name) ? 'all its tools' : ''; },
      htoolSummary(r){ const m = this.htoolCalled(r); return m ? r.summary.replace(m[0], '') : r.summary; },
      htoolDate(r){ return r.arrived ? (BASIS_MARK[r.basis] || '') + r.arrived : ''; },
      htoolBasisTip(r, reg){
        if (!r.basis) return 'No source gives a date';
        const gloss = this.vocabOf(reg, 'basis', r.basis, 'gloss');
        return this.vocabOf(reg, 'basis', r.basis, 'label') + (r.version ? ' ' + r.version : '') + (gloss ? ': ' + gloss : '');
      },
      htoolHref(v){ return !v ? null : /^https?:/.test(v) ? v : this.hubUrl(v.split('#')[0]) + (v.includes('#') ? '#' + v.split('#')[1] : ''); },
      htoolSession(r){ return window.RepoAddress.session(r.first_use_session) || null; },
      // A pick opens the rows in view as a deck, one row per slide: its
      // fields, its date's basis and the evidence behind it, as Harness >
      // Automation opens its files. Docked, the list stays tappable, so a
      // second pick in the same kind re-aims the open deck rather than
      // stacking another.
      async openHtoolDeck(r){
        const kind = this.htoolKind, reg = kind === 'limits' ? 'harness-limits' : 'harness-tools';
        const list = this.htoolGroups.flatMap(g => g.rows);
        const key = r2 => r2.harness + '+' + r2.name;
        const start = Math.max(0, list.findIndex(x => key(x) === key(r))), held = kind + ' ' + list.map(key).join('|');
        if (this.deckAt('tools') && this._htoolDeckList === held) return this.deckAt('tools').deck.go(start);
        const esc = window.esc;
        const hn = h => HARNESSES.find(x => x.k === h)?.n || h;
        const title = x => kind === 'limits' ? x.name : this.htoolName(x)[1];
        const sub = x => [hn(x.harness), kind === 'limits' ? x.subject : this.htoolName(x)[0].replace(/:$/, '')].filter(Boolean).join(' · ');
        const src = kind === 'limits' ? HARNESS_LIMITS : HARNESS_TOOLS;
        const link = { href: this.htoolHref(src), icon: 'ph-github-logo', title: 'Open ' + src + ' on GitHub' };
        const a = (href, text) => href ? '<a class="link link-primary break-words" target="_blank" rel="noopener" href="' + esc(href) + '">' + esc(String(text).replace(/^https?:\/\//, '')) + '</a>' : esc(text);
        const row = (label, val) => val ? '<dt class="text-sm text-base-content/60 pt-0.5">' + esc(label) + '</dt><dd class="min-w-0 text-base break-words">' + val + '</dd>' : '';
        const basis = x => x.basis ? esc(this.vocabOf(reg, 'basis', x.basis, 'label'))
          + (this.vocabOf(reg, 'basis', x.basis, 'gloss') ? '<span class="block text-sm text-base-content/60">' + esc(this.vocabOf(reg, 'basis', x.basis, 'gloss')) + '</span>' : '') : '';
        const render = (i, slide) => {
          const x = list[i];
          const famIcon = this.vocabOf(reg, 'family', x.family, 'icon') || 'ph-circle';
          const famGloss = this.vocabOf(reg, 'family', x.family, 'gloss');
          const fields = kind === 'limits'
            ? row('Constrains', '<span class="badge badge-sm badge-ghost font-mono">' + esc(x.subject) + '</span>')
              + row('Recorded', esc(x.arrived || 'undated'))
              + row('Checked', esc(x.checked))
              + row('Not offered', x.not_offered ? '<span class="text-warning">in a session of ' + esc(x.not_offered) + '</span>' : '')
              + row('Retired', x.retired ? '<span class="text-warning">' + esc(x.retired) + ', no longer observed</span>' : '')
              + row('Basis', basis(x))
              + row('Evidence', x.evidence ? a(this.htoolHref(x.evidence), x.evidence) : '<span class="text-base-content/50">none recorded</span>')
              + row('Reasoning', x.prose ? a(this.htoolHref(x.prose), x.prose) : '')
            : row('Family', '<span class="inline-flex items-center gap-1.5"><i class="ph ' + esc(famIcon) + '" aria-hidden="true"></i>' + esc(this.vocabOf(reg, 'family', x.family, 'label')) + '</span>'
                + (famGloss ? '<span class="block text-sm text-base-content/60">' + esc(famGloss) + '</span>' : ''))
              + row('Arrived', x.arrived ? esc(this.htoolDate(x)) : '<span class="text-base-content/50">undated</span>')
              + row('Version', x.version ? '<span class="font-mono">' + esc(x.version) + '</span>' : '')
              + row('Basis', basis(x) || '<span class="text-base-content/50">No source gives a date</span>')
              + row('Evidence', x.evidence ? a(this.htoolHref(x.evidence), x.evidence) : '<span class="text-base-content/50">none recorded</span>')
              + row('First called', x.first_use ? (this.htoolSession(x) ? a(this.htoolSession(x), x.first_use + ' in session ' + x.first_use_session) : esc(x.first_use)) : '');
          slide.innerHTML = '<div class="flex flex-col gap-5 pb-8" data-htool-slide="' + esc(key(x)) + '">'
            + '<p class="text-lg">' + esc(x.summary || '') + '</p>'
            + '<dl class="grid grid-cols-[7.5rem_minmax(0,1fr)] max-sm:grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-3">' + fields + '</dl>'
            + '</div>';
        };
        // The handle is not back yet when the deck reports its first slide.
        let handle = null;
        handle = await this.openDeck('tools', {
          count: list.length, start,
          title: title(list[start]), subtitle: sub(list[start]),
          icon: kind === 'limits' ? 'ph-gauge' : 'ph-hammer', link,
          index: i => ({ title: title(list[i]), subtitle: list[i].summary || '' }),
          render,
          onSlide: i => { handle?.setTitle(title(list[i])); handle?.setSubtitle(sub(list[i])); this.htoolPick = key(list[i]); },
          onClose: () => { this.htoolPick = ''; },
        });
        if (handle) { this._htoolDeckList = held; this.htoolPick = key(r); }
        return handle;
      },
    };
  });
}
if (window.Alpine?.data) registerMapTools();
else document.addEventListener('alpine:init', registerMapTools);
(window.__mapParts = window.__mapParts || {}).tools = true;
