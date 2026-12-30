// records-map.js: the Map's Records tab, the session-record crosswalk. One row
// per field of the unified session record (session/1), read with a token from
// web-tools-private's sessions/unified/crosswalk.csv on main (the private repo
// stays the source; nothing is copied here), with the path each program,
// Claude Code, Codex and Antigravity, keeps the field under.
//
// The mark beside a name is the relation of the programs' meanings, drawn where
// there are two to compare; the row's note under it says what differs or why a
// program has a gap. The rows come from kits/crosswalk.js, which decides each mark; this file only
// draws them. A coverage strip per program puts every field in one line
// (filled: the same leaf name, ringed: renamed, blank: a gap); the table gives
// each program a column ('=' the session/1 path itself, muted the same leaf
// under a new parent, bold in the program's colour a rename, hatched a gap);
// the aside holds the picked field. &field= holds the pick, through the
// shell's setMapCtx, so a link names one field. The rows are kept per page
// load, so a return to the tab does not fetch again.
document.addEventListener('alpine:init', () => {
  const SOURCE = 'sessions/unified/crosswalk.csv';
  const registry = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
  const hasToken = () => !!window.__app?.hasToken?.();
  // Each program's colour, kept in every place it shows: [dot and strip fill,
  // renamed text, strip ring].
  const TONE = {
    claude_code: ['bg-amber-500', 'text-amber-700', 'ring-amber-500'],
    codex: ['bg-emerald-500', 'text-emerald-700', 'ring-emerald-500'],
    antigravity: ['bg-sky-500', 'text-sky-700', 'ring-sky-500'],
  };
  const REL = {
    same: { i: 'ph-check-circle', tint: 'text-base-content/40', badge: 'badge-ghost' },
    analog: { i: 'ph-approximate-equals', tint: 'text-secondary', badge: 'badge-secondary' },
    native: { i: 'ph-fingerprint', tint: 'text-base-content/60', badge: 'badge-neutral', tip: "A provider's own material" },
  };
  const pillRow = 'scroll-strip flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1 min-w-0';
  const rowLabel = 'text-xs text-base-content/50 w-14 @md:w-20 shrink-0';
  const hatch = 'bg-[repeating-linear-gradient(135deg,transparent_0_5px,var(--color-base-200)_5px_7px)]';
  // On a phone the field and all three programs share the width, and the head
  // row holds under the Map's strips, so a column of = keeps its program's name.
  const headCell = '@max-md:sticky @max-md:top-[var(--map-stack-h,0px)] @max-md:z-[1] @max-md:bg-base-100';
  // Loaded once per page: a remount on the tab's return reads these.
  let ROWS = null, LOADING = null;

  Alpine.data('recordsMap', () => ({
    rows: ROWS, err: '', authed: hasToken(), rel: '', cover: '', part: '', renamedOnly: false, hover: '',

    init() {
      const { mapChip: chip, mapChipOn: chipOn, mapChipOff: chipOff } = window.MapUi;
      window.mountTemplate(this, `
        <section class="min-w-0 py-1" data-records-map data-at="records">
          <p x-show="!authed" class="text-base text-base-content/60" x-text="'Records reads ' + registry + ', which only a token reads.'"></p>
          <div x-show="authed && !rows && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="rows">
            <div data-shown="content" class="flex flex-col gap-3 min-w-0">
              <div class="flex flex-col gap-1.5 min-w-0 text-sm" data-part="filters" data-slot="frame:filters" data-at="records-filters">
                <div class="${pillRow}" role="radiogroup" aria-label="Relation">
                  <span class="${rowLabel}">relation</span>
                  <template x-for="r in rels" :key="r">
                    <button type="button" role="radio" :aria-checked="String(rel === r)" @click="rel = rel === r ? '' : r" :data-rec-rel="r" :data-title-tip="relOf(r).tip"
                            class="${chip} cursor-pointer" :class="rel === r ? '${chipOn}' : '${chipOff}'">
                      <i class="ph text-base" :class="relOf(r).i" aria-hidden="true"></i><span x-text="r"></span>
                      <span class="tabular-nums opacity-70" x-text="count('rel', r)"></span></button>
                  </template>
                  <span x-show="uncompared" class="shrink-0 text-base-content/60 tabular-nums" data-at="records-uncompared" x-text="window.plural(uncompared, 'other') + ' in one program, not compared'"></span>
                </div>
                <div class="${pillRow}" role="radiogroup" aria-label="Kept by">
                  <span class="${rowLabel}">kept by</span>
                  <template x-for="c in covers" :key="c">
                    <button type="button" role="radio" :aria-checked="String(cover === c)" @click="cover = cover === c ? '' : c" :data-rec-cover="c"
                            class="${chip} cursor-pointer" :class="cover === c ? '${chipOn}' : '${chipOff}'">
                      <span class="flex gap-0.5" aria-hidden="true"><template x-for="p in programs" :key="p.k"><span class="inline-block size-2 rounded-full" :class="c.split('+').includes(p.k) ? tone(p.k)[0] : 'bg-base-300'"></span></template></span>
                      <span x-text="coverLabel(c)"></span><span class="tabular-nums opacity-70" x-text="count('cover', c)"></span></button>
                  </template>
                </div>
                <div class="${pillRow}" role="radiogroup" aria-label="Part">
                  <span class="${rowLabel}">part</span>
                  <template x-for="s in parts" :key="s">
                    <button type="button" role="radio" :aria-checked="String(part === s)" @click="part = part === s ? '' : s" :data-rec-part="s"
                            class="${chip} cursor-pointer" :class="part === s ? '${chipOn}' : '${chipOff}'">
                      <span x-text="s"></span><span class="tabular-nums opacity-70" x-text="count('part', s)"></span></button>
                  </template>
                  <span class="w-px h-5 bg-base-300 shrink-0" aria-hidden="true"></span>
                  <label class="shrink-0 flex items-center gap-1.5 cursor-pointer text-base-content/70">
                    <input type="checkbox" class="toggle toggle-xs" x-model="renamedOnly"><span class="inline-block size-2.5 rounded-[1px] ring-2 ring-inset ring-[color-mix(in_oklab,var(--color-base-content)_50%,transparent)]" aria-hidden="true"></span><span>renamed only</span>
                    <span class="tabular-nums opacity-70" x-text="rows.filter(r => r.renamed).length"></span></label>
                  <span class="ml-auto shrink-0 pl-2 text-base-content/60 tabular-nums" data-tally="field">
                    <span class="text-base font-medium text-base-content" x-text="shown.length"></span><span x-show="shown.length !== rows.length" x-text="' of ' + rows.length"></span> mapped fields</span>
                </div>
              </div>

              <div class="grid gap-0.5 min-w-0 max-sm:overflow-x-auto max-sm:pb-1" data-part="strips" data-at="records-strips" data-diagram="map-records-coverage">
                <template x-for="p in programs" :key="p.k">
                  <div class="flex items-center gap-2 min-w-0 max-sm:w-[72rem]">
                    <span class="${rowLabel} flex items-center gap-1 max-sm:sticky max-sm:left-0 max-sm:z-[1] max-sm:bg-base-100"><span class="inline-block size-2 rounded-full shrink-0" :class="tone(p.k)[0]"></span><span class="truncate" x-text="p.short"></span></span>
                    <div class="flex-1 flex h-3.5 max-sm:h-6 gap-px min-w-0">
                      <template x-for="r in rows" :key="r.unified">
                        <button type="button" class="flex-1 min-w-0 rounded-[1px] cursor-pointer" :aria-label="r.unified" :data-title-tip="r.unified + ' · ' + (r[p.k] || 'not kept')"
                                :class="[stripClass(r, p.k), pick === r.unified ? 'outline-2 outline-[var(--color-base-content)]' : (hover === r.unified ? 'outline-1 outline-[color-mix(in_oklab,var(--color-base-content)_60%,transparent)]' : ''), match(r) ? '' : 'opacity-25']"
                                @click="choose(r.unified)" @mouseenter="hover = r.unified" @mouseleave="hover = ''"></button>
                      </template>
                    </div>
                  </div>
                </template>
              </div>

              <div class="grid grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] gap-4 items-start min-w-0">
                <div class="min-w-0 @md:overflow-x-auto" data-part="list" data-at="records-table">
                  <table class="table table-sm [&_td]:px-2 [&_th]:px-2 @max-md:table-fixed @max-md:[&_td]:px-1 @max-md:[&_th]:px-1 @max-md:[&_td]:[overflow-wrap:anywhere]" aria-label="Fields">
                    <thead class="text-xs"><tr>
                      <th class="${headCell} @max-md:w-[31%]">session/1</th>
                      <template x-for="p in programs" :key="p.k"><th class="${headCell}"><span class="inline-flex items-center gap-1"><span class="inline-block size-2 rounded-full" :class="tone(p.k)[0]"></span><span x-text="p.short"></span></span></th></template>
                    </tr></thead>
                    <tbody>
                      <template x-for="r in shown" :key="r.unified">
                        <tr class="cursor-pointer @max-4xl:scroll-mb-[42dvh]" :data-rec-field="r.unified" :aria-selected="String(pick === r.unified)"
                            :class="pick === r.unified ? 'bg-primary/10' : (hover === r.unified ? 'bg-base-200' : 'hover:bg-base-200')"
                            @click="choose(pick === r.unified ? '' : r.unified)" @mouseenter="hover = r.unified" @mouseleave="hover = ''">
                          <td class="font-mono" :class="r.depth ? 'pl-7 @max-md:!pl-3 text-base-content/80' : ''">
                            <div class="flex items-baseline gap-1.5"><span x-html="brk(r.unified)"></span><i x-show="r.compared" class="ph shrink-0" :class="relOf(r.relation).i + ' ' + relOf(r.relation).tint" :data-title-tip="relOf(r.relation).tip || r.relation" :data-title-tip-lead="relOf(r.relation).tip ? r.relation : null" aria-hidden="true"></i></div>
                            <div class="font-sans text-xs text-base-content/50" x-text="r.concept"></div>
                            <div x-show="r.notes" class="font-sans text-xs text-base-content/80 @max-md:hidden" x-text="r.notes"></div>
                          </td>
                          <template x-for="p in programs" :key="p.k">
                            <td class="font-mono" :class="r[p.k] ? '' : '${hatch}'">
                              <span x-show="mark(r, p.k) === 'same'" class="text-base-content/40">=</span>
                              <span x-show="mark(r, p.k) === 'moved'" class="text-base-content/50" x-html="brk(r[p.k])"></span>
                              <span x-show="mark(r, p.k) === 'renamed'" class="font-semibold" :class="tone(p.k)[1]" x-html="brk(r[p.k])"></span>
                            </td>
                          </template>
                        </tr>
                      </template>
                    </tbody>
                  </table>
                  <p x-show="!shown.length" class="text-base-content/50 py-4">No field matches these filters.</p>
                </div>

                <aside class="min-w-0 sticky @max-4xl:bottom-0 @4xl:top-2 z-10 bg-base-100 @max-4xl:border-t @max-4xl:border-base-300 @max-4xl:max-h-[40dvh] @max-4xl:overflow-y-auto @max-4xl:py-2"
                       data-part="detail" data-at="records-detail">
                  <template x-if="!cur"><div class="flex items-center gap-2 text-base-content/60 py-2"><i class="ph ph-hand-tap text-lg"></i><span>Tap a field</span></div></template>
                  <template x-if="cur">
                    <div class="card card-border bg-base-100 card-sm">
                      <div class="card-body gap-3">
                        <div class="flex items-start gap-2">
                          <div class="min-w-0 flex-1">
                            <h3 class="font-mono font-semibold text-lg leading-tight break-all" x-text="cur.unified"></h3>
                            <div class="text-base-content/70" x-text="cur.concept"></div>
                          </div>
                          <button type="button" class="@4xl:hidden order-last btn btn-ghost btn-square btn-sm -my-1 -mr-2" aria-label="Close" data-rec-close @click="choose('')"><i class="ph ph-x text-lg" aria-hidden="true"></i></button>
                          <span x-show="cur.compared" class="badge badge-sm gap-1 shrink-0" :class="relOf(cur.relation).badge" :data-title-tip="relOf(cur.relation).tip"><i class="ph" :class="relOf(cur.relation).i"></i><span x-text="cur.relation"></span></span>
                        </div>
                        <div class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 items-baseline">
                          <template x-for="p in programs" :key="p.k">
                            <div class="contents">
                              <span class="flex items-center gap-1 text-xs"><span class="inline-block size-2 rounded-full" :class="tone(p.k)[0]"></span><span x-text="p.n"></span></span>
                              <span class="font-mono break-all" :class="!cur[p.k] ? 'text-base-content/40' : (mark(cur, p.k) === 'renamed' ? tone(p.k)[1] + ' font-semibold' : '')" x-text="cur[p.k] || 'not kept'"></span>
                            </div>
                          </template>
                        </div>
                        <div x-show="cur.notes" class="text-base-content/80" x-text="cur.notes"></div>
                        <a class="text-xs text-base-content/50 hover:text-primary cursor-pointer inline-flex items-center gap-1" :href="sourceHref" target="_blank" rel="noopener">
                          <i class="ph ph-file-csv"></i><span x-text="registry + ':' + source"></span></a>
                      </div>
                    </div>
                  </template>
                </aside>
              </div>
            </div>
          </template>
        </section>`);
      this.load();
    },

    async load() {
      if (ROWS) { this.rows = ROWS; return this.reveal(); }
      if (!this.authed) return;
      try {
        const read = async () => {
          if (!window.Crosswalk) await window.gh.load('kits/crosswalk.js');
          return window.Crosswalk.rows((await new window.GH({ token: window.TOKEN, repo: registry(), ref: 'main' }).get(SOURCE)).text);
        };
        ROWS = await (LOADING ||= window.GH.job('Map: records crosswalk', 'arrival', read));
        this.rows = ROWS;
        this.reveal();
      } catch (e) {
        LOADING = null;
        this.err = 'Records did not load (' + registry() + ':' + SOURCE + '): ' + window.GH.why(e);
        window.__note?.(e, { where: 'records-map.js', why: 'The Records tab is empty' });
      }
    },

    get registry() { return registry(); },
    get source() { return SOURCE; },
    get sourceHref() { return window.RepoAddress?.github.blob(registry(), 'main', SOURCE) || ''; },
    get programs() { return window.Crosswalk?.PROGRAMS || []; },
    get rels() { return window.Crosswalk?.RELATIONS || []; },
    get parts() { return (window.Crosswalk?.PARTS || []).filter(s => (this.rows || []).some(r => r.part === s)); },
    // The covers present, most fields first.
    get covers() {
      const n = new Map();
      for (const r of this.rows || []) if (r.cover) n.set(r.cover, (n.get(r.cover) || 0) + 1);
      return [...n.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    },
    // A path breaks only after a dot or an underscore, never inside a word.
    brk(s) { return window.esc(s || '').replace(/([._])/g, '$1<wbr>'); },
    tone(k) { return TONE[k] || ['bg-base-300', '', 'ring-[var(--color-base-300)]']; },
    relOf(r) { return REL[r] || { i: 'ph-circle', tint: '', badge: 'badge-ghost' }; },
    coverLabel(c) { return window.Crosswalk.coverLabel(c); },
    mark(r, k) { return window.Crosswalk.mark(r, k); },
    stripClass(r, k) {
      const m = this.mark(r, k), t = this.tone(k);
      return m === 'gap' ? 'bg-base-200' : m === 'renamed' ? 'ring-2 ring-inset bg-base-100 ' + t[2] : t[0];
    },
    // A row passes every filter but the one named in `skip`, so each pill
    // counts what picking it would show.
    match(r, skip) {
      return (skip === 'rel' || !this.rel || (r.compared && r.relation === this.rel))
        && (skip === 'cover' || !this.cover || r.cover === this.cover)
        && (skip === 'part' || !this.part || r.part === this.part)
        && (!this.renamedOnly || r.renamed);
    },
    count(dim, v) { return (this.rows || []).filter(r => this.match(r, dim) && (dim === 'rel' ? r.compared && r.relation : r[dim]) === v).length; },
    // The fields left that the relation pills do not count.
    get uncompared() { return (this.rows || []).filter(r => !r.compared && this.match(r, 'rel')).length; },
    get shown() { return (this.rows || []).filter(r => this.match(r)); },
    // The pick lives in the shell's address (&field=).
    get pick() { return String(window.__app?.mapCtx?.field || ''); },
    get cur() { return (this.rows || []).find(r => r.unified === this.pick) || null; },
    choose(id) {
      window.__app?.setMapCtx?.({ field: id });
      this.reveal();
    },
    // Keep the picked row in view with the rows around it (html-style rule 14).
    reveal() {
      this.$nextTick(() => {
        const id = this.pick; if (!id) return;
        const row = [...this.$root.querySelectorAll('[data-rec-field]')].find(el => el.dataset.recField === id);
        row?.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    },
  }));
});
