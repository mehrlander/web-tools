// floor-anatomy.js: the Map's Anatomy tab, the floor panel's tabs drawn as
// wireframes of their data (inquiry ui-anatomy-25hs9f). Each FAB floor tab is
// a unit in the UI codebook's sense (data/ui-units/codebook.md); its template
// takes a Body pattern and is made of parts (List, Item, Title, Meta and so
// on). This tab adds two terms beneath the part: a *field* is one value the
// reader sees in a part, and a *binding* is where that field's value comes
// from: a file path with a JSON key path within it, a GitHub endpoint, the
// browser (the page in view, its store or its storage), or another field
// (derived).
//
// The rows are docs/floor-anatomy.csv, which the commit hook derives from
// FLOOR_ANATOMY in the file that draws each tab, and which
// node/test/floor-anatomy.test.mjs holds to the code. Nothing here is
// authored: an edit to a tab edits its declaration beside it.
//
// Two figures, both through the shared kit (kits/diagram.js flow): with no tab
// picked, every tab beside every source it reads, each source drawn once so
// tabs reading the same file meet at one box; with a tab picked, its
// template, its parts with their fields listed inside, and an edge from each
// part to each source its fields bind to. &floortab= holds the pick through the
// shell's setMapCtx, so a link names one tab. Under 48rem the figure draws as
// the kit's indented tree, and the field table below it carries the detail.
document.addEventListener('alpine:init', () => {
  const SOURCE = 'docs/floor-anatomy.csv';
  const hub = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
  const useRef = () => {
    try { return window.GH?.refFor?.(hub()) || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  // A binding's kind: the glyph its rows carry and the tone its source box takes.
  const KIND = {
    file: { i: 'ph-file', tone: 'info', label: 'file' },
    endpoint: { i: 'ph-plugs', tone: 'secondary', label: 'endpoint' },
    browser: { i: 'ph-browser', tone: 'neutral', label: 'browser' },
    derived: { i: 'ph-function', tone: 'ghost', label: 'derived' },
  };
  const chip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors cursor-pointer';
  const chipOn = 'bg-primary/10 text-primary', chipOff = 'bg-base-200/60 text-base-content/60 hover:text-base-content';
  // Loaded once per page: a remount on the tab's return reads these.
  let ROWS = null, LOADING = null;

  // The source a row binds to, as one node key: shared across tabs, so a
  // file read by three tabs is one box.
  const srcKey = r => r.kind === 'derived' ? '' : 's:' + r.kind + ':' + r.from;
  const srcNode = r => {
    const k = KIND[r.kind] || KIND.file;
    if (r.kind === 'browser') return { key: srcKey(r), title: r.from, sub: 'held in the browser', tone: k.tone };
    if (r.kind === 'endpoint') return { key: srcKey(r), title: r.from, sub: 'GitHub API', tone: k.tone };
    const [repo, ...p] = String(r.from).split(':');
    return p.length ? { key: srcKey(r), title: p.join(':'), sub: repo, tone: k.tone } : { key: srcKey(r), title: r.from, tone: k.tone };
  };

  Alpine.data('floorAnatomy', () => ({
    rows: ROWS, err: '', local: '', narrow: false, src: '',

    init() {
      this.$el.innerHTML = `
        <section class="@container min-w-0 py-1 flex flex-col gap-4" data-floor-anatomy data-at="anatomy">
          <div x-show="!rows && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="rows">
            <div class="flex flex-col gap-4 min-w-0">
              <div class="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1 min-w-0" role="radiogroup" aria-label="Floor tab" data-part="filters" data-at="anatomy-tabs">
                <button type="button" role="radio" :aria-checked="String(!pick)" @click="choose('')" data-anatomy-tab=""
                        class="${chip}" :class="!pick ? '${chipOn}' : '${chipOff}'"><i class="ph ph-graph text-base"></i>All tabs</button>
                <template x-for="t in tabs" :key="t.tab">
                  <button type="button" role="radio" :aria-checked="String(pick === t.tab)" @click="choose(t.tab)" :data-anatomy-tab="t.tab"
                          class="${chip}" :class="pick === t.tab ? '${chipOn}' : '${chipOff}'">
                    <span x-text="t.label"></span><span class="tabular-nums opacity-70" x-text="t.fields"></span></button>
                </template>
              </div>
              <!-- The compact form (floor-anatomy-sources): a row per tab, a
                   square per source it reads. Capped so the kit's tiles stay
                   in their compact form at every width.
                   reading-column-ok: the cap holds a figure, not copy. -->
              <div class="max-w-3xl min-w-0" data-diagram="floor-anatomy-sources" data-pattern="figure" data-at="diagram-floor-anatomy-sources"
                   @click="tapSources($event)" @keydown.enter="tapSources($event)">
                <div x-html="sourcesFig"></div>
                <p class="mt-1.5 text-sm leading-5 min-h-10 text-base-content/70" data-part="caption" aria-live="polite">
                  <template x-if="srcInfo"><span><span class="font-mono break-all text-base-content" x-text="srcInfo.title"></span><span x-text="' · ' + srcInfo.sub + ' · read by ' + srcInfo.tabs.join(', ')"></span></span></template>
                  <span x-show="!srcInfo">Tap a square for its source and the tabs that read it.</span>
                </p>
              </div>
              <div x-show="cur" class="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0" data-at="anatomy-head">
                <span class="text-lg font-semibold" x-text="cur?.label"></span>
                <span class="font-mono text-sm text-base-content/70" x-text="cur?.template"></span>
                <span class="badge badge-sm badge-primary badge-soft" x-text="cur?.pattern" :data-title-tip="'Body pattern in the UI codebook: ' + (cur?.pattern || '')"></span>
                <span x-show="cur?.departs" class="text-sm text-warning-content/80 bg-warning/15 rounded px-1.5" x-text="'Departs: ' + (cur?.departs || '')" data-anatomy-departs></span>
              </div>
              <p x-show="!cur" class="text-base text-base-content/70">
                Every floor tab, with an edge to each source its fields read. A source two tabs read is one box, so its edges show who shares it. Pick a tab for its parts and fields.
              </p>
              <div class="min-w-0 overflow-x-auto" x-html="anatomyFig" data-figure="floor-anatomy" data-diagram="floor-anatomy" @click="tap($event)" @keydown.enter.prevent="tap($event)"></div>
              <div x-show="cur" class="overflow-x-auto" data-part="list" data-at="anatomy-fields">
                <table class="table table-sm">
                  <thead><tr><th>Part</th><th>Field</th><th>Binding</th></tr></thead>
                  <tbody>
                    <template x-for="(r, i) in curRows" :key="i">
                      <tr data-part="item" :data-anatomy-field="r.part + '.' + r.field">
                        <td class="whitespace-nowrap text-base-content/70" x-text="r.part"></td>
                        <td class="font-medium" x-text="r.field"></td>
                        <td class="min-w-0">
                          <div class="flex items-start gap-1.5 min-w-0">
                            <i class="ph text-base shrink-0 text-base-content/50" :class="kindOf(r.kind).i" :data-title-tip="kindOf(r.kind).label"></i>
                            <span class="min-w-0 break-all font-mono text-sm" x-text="r.from"></span>
                          </div>
                          <div x-show="r.key" class="pl-6 font-mono text-xs text-base-content/60 break-all" x-text="r.key"></div>
                        </td>
                      </tr>
                    </template>
                  </tbody>
                </table>
              </div>
              <p class="text-sm text-base-content/60">
                From <a class="link link-hover font-mono" :href="sourceHref" target="_blank" rel="noopener">${SOURCE}</a>, derived at commit from FLOOR_ANATOMY in the file that draws each tab.
              </p>
            </div>
          </template>
        </section>`;
      const fit = () => { this.narrow = (this.$el.clientWidth || 1200) < 768; };
      fit();
      this._fit = fit;
      window.addEventListener('resize', fit);
      this.$nextTick(() => { if (this.$el.isConnected) { Alpine.initTree(this.$el); fit(); } });
      this.load();
    },
    destroy() { window.removeEventListener('resize', this._fit); },

    async load() {
      if (ROWS) { this.rows = ROWS; return; }
      try {
        if (!LOADING) LOADING = (async () => {
          if (!window.Csv && window.gh?.load) await window.gh.load('kits/csv.js');
          if (!window.Diagram && window.gh?.load) await window.gh.load('kits/diagram.js');
          const gh = new window.GH({ token: window.TOKEN, repo: hub(), ref: useRef() });
          const rows = window.Csv.rows((await gh.get(SOURCE)).text);
          if (!rows.length) throw new Error('no rows');
          return rows;
        })();
        ROWS = await LOADING;
        this.rows = ROWS;
      } catch (e) {
        LOADING = null;
        this.err = 'Anatomy did not load (' + hub() + ':' + SOURCE + '): ' + (e?.message || e);
      }
    },

    get sourceHref() { return window.RepoAddress?.github.blob(hub(), useRef(), SOURCE) || ''; },
    kindOf(k) { return KIND[k] || KIND.file; },
    // The tabs in FLOOR_VIEWS order (the CSV keeps it), each with its field count.
    get tabs() {
      const out = new Map();
      for (const r of this.rows || []) {
        if (!out.has(r.tab)) out.set(r.tab, { tab: r.tab, label: r.label, template: r.template, pattern: r.pattern, departs: r.departs, fields: 0 });
        if (r.field) out.get(r.tab).fields++;
      }
      return [...out.values()];
    },
    get pick() {
      const v = window.__app?.setMapCtx ? String(window.__app.mapCtx?.floortab || '') : this.local;
      return this.tabs.some(t => t.tab === v) ? v : '';
    },
    get cur() { return this.tabs.find(t => t.tab === this.pick) || null; },
    get curRows() { return (this.rows || []).filter(r => r.tab === this.pick && r.field); },
    choose(k) { if (window.__app?.setMapCtx) window.__app.setMapCtx({ floortab: k }); else this.local = k; },
    tap(e) {
      const k = window.Diagram?.keyAt(e);
      if (k && k.startsWith('t:')) this.choose(k.slice(2));
    },

    // The compact form: every tab as a row and every source it reads as a
    // square, toned by the binding's kind. A file's mark says whose
    // repository holds it, the part of `from` before the colon; a source two
    // or more tabs read carries that number as its mark, and picking it rings
    // each of its squares. Derived fields have no source and are not drawn.
    get sourceIndex() {
      const by = new Map();
      for (const r of this.rows || []) {
        const k = r.field && srcKey(r);
        if (!k) continue;
        if (!by.has(k)) by.set(k, { ...srcNode(r), kind: r.kind, tabs: [] });
        if (!by.get(k).tabs.includes(r.label)) by.get(k).tabs.push(r.label);
      }
      return by;
    },
    get srcInfo() {
      const n = this.sourceIndex.get(this.src);
      return n ? { title: n.title, sub: n.sub || KIND[n.kind].label, tabs: n.tabs } : null;
    },
    get sourcesFig() {
      const D = window.Diagram;
      if (!D || !this.rows) return '';
      const by = this.sourceIndex, esc = window.esc;
      const TONE = { file: 'primary', endpoint: 'secondary', browser: 'neutral' };
      const NUM = { 2: 'ph-number-circle-two', 3: 'ph-number-circle-three', 4: 'ph-number-circle-four', 5: 'ph-number-circle-five' };
      const fileIcon = n => n.sub === 'mehrlander/web-tools-private' ? 'ph-file-lock' : n.sub === hub() ? 'ph-file' : 'ph-file-dashed';
      const icon = n => n.tabs.length > 1 ? (NUM[n.tabs.length] || 'ph-number-circle-nine') : n.kind === 'file' ? fileIcon(n) : KIND[n.kind].i;
      const order = ['file', 'endpoint', 'browser'];
      const groups = this.tabs.map(t => ({ key: 't:' + t.tab, title: t.label,
        children: [...by.entries()].filter(([, n]) => n.tabs.includes(t.label))
          .sort(([, a], [, b]) => b.tabs.length - a.tabs.length || order.indexOf(a.kind) - order.indexOf(b.kind))
          .map(([k, n]) => ({ key: k, title: n.title + ' (' + KIND[n.kind].label + ')', icon: icon(n), tone: TONE[n.kind] })) }));
      const all = [...by.values()];
      const legend = `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">` + order.filter(k => all.some(n => n.kind === k)).map(k =>
        `<span class="inline-flex items-center gap-1.5">${D.tile({ title: '', tone: TONE[k] }, {}, '!size-4 !px-0 shrink-0')}<span>${esc(KIND[k].label)}</span><span class="tabular-nums text-base-content/60">${all.filter(n => n.kind === k).length}</span></span>`).join('')
        + `<span class="inline-flex items-center gap-1.5"><i class="ph ph-number-circle-two" aria-hidden="true"></i><span>read by that many tabs</span><span class="tabular-nums text-base-content/60">${all.filter(n => n.tabs.length > 1).length}</span></span></div>`;
      return legend + D.tiles({ title: 'Floor tabs', children: groups }, { compact: true, headWidth: 'w-18', sel: this.src || (this.pick ? 't:' + this.pick : ''), label: 'Each floor tab over the sources its fields read' });
    },
    tapSources(e) {
      const k = e.target.closest?.('[data-node]')?.getAttribute('data-node') || '';
      if (k.startsWith('t:')) { this.src = ''; this.choose(this.pick === k.slice(2) ? '' : k.slice(2)); }
      else if (k) this.src = this.src === k ? '' : k;
    },

    // The figure, as SVG markup for x-html.
    get anatomyFig() {
      const D = window.Diagram;
      if (!D || !this.rows) return '';
      const nodes = [], edges = [], seen = new Set();
      const addSrc = r => {
        const k = srcKey(r);
        if (!k || seen.has(k)) return k;
        seen.add(k); nodes.push(srcNode(r)); return k;
      };
      if (!this.cur) {
        for (const t of this.tabs) {
          nodes.push({ key: 't:' + t.tab, title: t.label, sub: t.template + ' · ' + t.pattern, tone: t.pattern === 'list' ? 'primary' : 'secondary', tip: 'Open ' + t.label + "'s anatomy" });
          const mine = new Set();
          for (const r of this.rows.filter(r => r.tab === t.tab && r.field)) {
            const k = addSrc(r);
            if (k && !mine.has(k)) { mine.add(k); edges.push({ from: 't:' + t.tab, to: k }); }
          }
        }
      } else {
        const t = this.cur;
        nodes.push({ key: 'tab', title: t.label, sub: t.template, lines: ['Body pattern: ' + t.pattern], tone: 'root' });
        const parts = new Map();
        for (const r of this.curRows) {
          if (!parts.has(r.part)) parts.set(r.part, []);
          parts.get(r.part).push(r);
        }
        for (const [part, rs] of parts) {
          const pk = 'p:' + part;
          nodes.push({ key: pk, title: part, lines: rs.map(r => r.field + (r.kind === 'derived' ? ' (from ' + r.from + ')' : '')), tone: 'plain' });
          edges.push({ from: 'tab', to: pk });
          const mine = new Map();
          for (const r of rs) {
            const k = addSrc(r);
            if (!k) continue;
            if (!mine.has(k)) mine.set(k, []);
            mine.get(k).push(r.field + (r.key ? ' ← ' + r.key : ''));
          }
          for (const [k, fs] of mine) edges.push({ from: pk, to: k, tip: fs.join('; ') });
        }
      }
      const width = this.narrow ? Math.max(320, (this.$el.clientWidth || 360) - 8) : 1100;
      const f = D.flow(nodes, edges, { width, columns: !this.narrow });
      return `<svg viewBox="0 0 ${f.w} ${f.h}" width="${f.w}" height="${f.h}" class="max-w-full h-auto" role="img" aria-label="${this.cur ? window.esc(this.cur.label) + ' tab: parts, fields and their sources' : 'Floor tabs and the sources they read'}">${f.svg}</svg>`;
    },
  }));
});
