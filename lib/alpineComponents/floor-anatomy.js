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
// With no tab picked, a table: a row per source, grouped by kind with the
// shared ones first, a column per tab, and a mark where the tab reads the
// source. With a tab picked, its flow (kits/diagram.js): its template, its
// parts with their fields listed inside, and an edge from each part to each
// source its fields bind to. &floortab= holds the pick through the
// shell's setMapCtx, so a link names one tab. Under 48rem the flow draws as
// the kit's indented tree, and the field table below it carries the detail.
document.addEventListener('alpine:init', () => {
  const SOURCE = 'docs/floor-anatomy.csv';
  const hub = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
  const useRef = () => window.GH?.refFor?.(hub()) || 'main';   // where this page reads the hub
  // A binding's kind: the glyph its rows carry and the tone its source box takes.
  const KIND = {
    file: { i: 'ph-file', tone: 'primary', dot: 'bg-primary', label: 'file', many: 'Repository paths' },
    endpoint: { i: 'ph-plugs', tone: 'secondary', dot: 'bg-secondary', label: 'endpoint', many: 'GitHub endpoints' },
    browser: { i: 'ph-browser', tone: 'neutral', dot: 'bg-neutral', label: 'browser', many: 'Held in the browser' },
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
    rows: ROWS, err: '', local: '', narrow: false, width: 0,

    init() {
      window.mountTemplate(this, `
        <section class="@container min-w-0 py-1 flex flex-col gap-4" data-floor-anatomy data-at="anatomy">
          <div x-show="!rows && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="rows">
            <div class="flex flex-col gap-4 min-w-0">
              <div class="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1 min-w-0" role="radiogroup" aria-label="Floor tab" data-part="filters" data-at="anatomy-tabs">
                <button type="button" role="radio" :aria-checked="String(!pick)" @click="choose('')" data-anatomy-tab=""
                        class="${chip}" :class="!pick ? '${chipOn}' : '${chipOff}'"><i class="ph ph-table text-base"></i>All floor tabs</button>
                <template x-for="t in tabs" :key="t.tab">
                  <button type="button" role="radio" :aria-checked="String(pick === t.tab)" @click="choose(t.tab)" :data-anatomy-tab="t.tab"
                          class="${chip}" :class="pick === t.tab ? '${chipOn}' : '${chipOff}'">
                    <span x-text="t.label"></span><span class="tabular-nums opacity-70" x-text="t.sources"></span></button>
                </template>
              </div>
              <!-- Every tab's sources (floor-anatomy-sources): a source a row,
                   a tab a column, side by side by kind where the pane is wide. -->
              <div x-show="!cur" class="min-w-0" data-diagram="floor-anatomy-sources" data-pattern="figure" data-at="diagram-floor-anatomy-sources"
                   @click="tapSources($event)" x-html="sourcesFig"></div>
              <div x-show="cur" class="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0" data-at="anatomy-head">
                <span class="text-lg font-semibold" x-text="cur?.label"></span>
                <span class="text-sm text-base-content/60 tabular-nums" x-text="cur ? cur.fields + ' fields' : ''"></span>
                <span x-show="cur?.departs" class="text-sm text-base-content/70" x-text="'Departs from the ' + (cur?.pattern || '') + ' pattern: ' + (cur?.departs || '')" data-anatomy-departs></span>
              </div>
              <div x-show="cur" class="min-w-0 overflow-x-auto" x-html="anatomyFig" data-figure="floor-anatomy" data-diagram="floor-anatomy"></div>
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
              <a class="self-start inline-flex items-center gap-1.5 text-sm font-mono text-base-content/60 hover:text-primary" :href="sourceHref" target="_blank" rel="noopener"><i class="ph ph-github-logo" aria-hidden="true"></i>${SOURCE}</a>
            </div>
          </template>
        </section>`);
      // The width is measured whenever the tab has one: a hidden tab has none,
      // and says nothing. It is held only where the figure is drawn to it.
      const root = this.$el;
      const fit = () => {
        const w = root.clientWidth;
        if (!w) return;
        if (this.narrow !== w < 768) this.narrow = w < 768;
        if (this.narrow && this.width !== w) this.width = w;
      };
      fit();
      if (typeof ResizeObserver === 'function') (this._sized = new ResizeObserver(fit)).observe(root);
      this.load();
    },
    destroy() { this._sized?.disconnect(); },

    async load() {
      if (ROWS) { this.rows = ROWS; return; }
      try {
        const read = async () => {
          if (!window.Csv && window.gh?.load) await window.gh.load('kits/csv.js', { retry: true });
          if (!window.Diagram && window.gh?.load) await window.gh.load('kits/diagram.js', { retry: true });
          const gh = new window.GH({ token: window.TOKEN, repo: hub(), ref: useRef() });
          const rows = window.Csv.rows((await gh.get(SOURCE)).text);
          if (!rows.length) throw new Error('no rows');
          return rows;
        };
        LOADING ||= window.GH.job('Map: what the panel reads', 'arrival', read);
        ROWS = await LOADING;
        this.rows = ROWS;
      } catch (e) {
        LOADING = null;
        this.err = 'Anatomy did not load (' + hub() + ':' + SOURCE + '): ' + window.GH.why(e);
      }
    },

    get sourceHref() { return window.RepoAddress?.github.blob(hub(), useRef(), SOURCE) || ''; },
    kindOf(k) { return KIND[k] || KIND.file; },
    // The tabs in FLOOR_VIEWS order (the CSV keeps it), each with its counts of
    // fields and of the distinct sources they read.
    get tabs() {
      const out = new Map();
      for (const r of this.rows || []) {
        if (!out.has(r.tab)) out.set(r.tab, { tab: r.tab, label: r.label, template: r.template, pattern: r.pattern, departs: r.departs, fields: 0, sources: 0 });
        if (r.field) out.get(r.tab).fields++;
      }
      for (const n of this.sourceIndex.values()) for (const k of n.keys) out.get(k).sources++;
      return [...out.values()];
    },
    get pick() {
      const v = window.__app?.setMapCtx ? String(window.__app.mapCtx?.floortab || '') : this.local;
      return this.tabs.some(t => t.tab === v) ? v : '';
    },
    get cur() { return this.tabs.find(t => t.tab === this.pick) || null; },
    get curRows() { return (this.rows || []).filter(r => r.tab === this.pick && r.field); },
    choose(k) { if (window.__app?.setMapCtx) window.__app.setMapCtx({ floortab: k }); else this.local = k; },
    // Each source once, with the tabs that read it and the fields each binds
    // to it. Derived fields have no source and are not listed.
    get sourceIndex() {
      const by = new Map();
      for (const r of this.rows || []) {
        const k = r.field && srcKey(r);
        if (!k) continue;
        if (!by.has(k)) by.set(k, { ...srcNode(r), kind: r.kind, keys: [], fields: {}, branch: '', later: false });
        const n = by.get(k);
        n.branch ||= /\bon the ([\w.-]+) branch\b/.exec(r.key || '')?.[1] || '';
        n.later ||= /\babsent on main\b/.test(r.note || '');
        if (!n.keys.includes(r.tab)) n.keys.push(r.tab);
        (n.fields[r.tab] ||= []).push(r.field);
      }
      return by;
    },
    // A file with a fixed path in a named repository opens on GitHub, at the
    // branch its key names. One with a {placeholder} in it names no single
    // file, and one its note says main may lack has nothing sure to open.
    fileHref(n) {
      return n.kind === 'file' && !n.later && !/[{}]/.test(n.sub + n.title) ? window.RepoAddress?.github.blob(n.sub, n.branch || (n.sub === hub() ? useRef() : 'main'), n.title) || '' : '';
    },
    get sourcesFig() {
      if (!this.rows) return '';
      const esc = window.esc, tabs = this.tabs, all = [...this.sourceIndex.values()];
      const table = kind => {
        const rows = all.filter(n => n.kind === kind).sort((a, b) => b.keys.length - a.keys.length);
        if (!rows.length) return '';
        const k = KIND[kind];
        // Below lg the head row holds under the Map's own strips, opaque over
        // the rows that pass beneath it.
        const hold = 'max-lg:sticky max-lg:top-[var(--map-stack-h,0px)] max-lg:z-[1] ';
        const plain = 'max-lg:bg-base-100', striped = 'bg-base-200/50 max-lg:bg-[color-mix(in_oklab,var(--color-base-200)_50%,var(--color-base-100))]';
        const heads = tabs.map((t, i) => `<th scope="col" class="${hold}w-6 @xl:w-8 p-0 align-bottom ${i % 2 ? plain : striped}"><button type="button" data-anatomy-col="${esc(t.tab)}" class="w-full py-1.5 flex justify-center items-end cursor-pointer text-sm font-normal hover:text-primary focus-visible:text-primary"><span class="[writing-mode:vertical-rl] rotate-180 whitespace-nowrap">${esc(t.label)}</span></button></th>`).join('');
        const body = rows.map(n => {
          const href = this.fileHref(n), repo = n.kind === 'file' && n.sub !== hub() ? [n.sub.replace(/^mehrlander\//, ''), n.branch && n.branch + ' branch', n.later && 'after a first save'].filter(Boolean).join(' · ') : '';
          const name = `<span class="font-mono text-sm [overflow-wrap:anywhere]">${esc(n.title)}</span>`;
          return `<tr class="border-t border-base-200 hover:bg-primary/5" data-part="item"><th scope="row" class="py-1 pr-2 text-left font-normal min-w-0">`
            + (href ? `<a href="${esc(href)}" target="_blank" rel="noopener" class="hover:text-primary hover:underline underline-offset-4">${name}</a>` : name)
            + (repo ? `<span class="block text-sm text-base-content/50">${esc(repo)}</span>` : '') + '</th>'
            + tabs.map((t, i) => { const f = n.fields[t.tab];
              return `<td class="p-0 text-center align-middle ${i % 2 ? '' : 'bg-base-200/50'}">${f ? `<span class="inline-block size-3 rounded-full align-middle ${k.dot}" role="img" aria-label="Read by ${esc(t.label)}" data-title-tip="${esc(t.label + ': ' + f.join(', '))}"></span>` : ''}</td>`; }).join('') + '</tr>';
        }).join('');
        return `<table class="w-full table-fixed" data-anatomy-kind="${kind}"><thead><tr><th scope="col" class="${hold}${plain} py-1.5 text-left align-bottom"><span class="inline-flex items-center gap-1.5 font-semibold"><i class="ph ${k.i} text-base" aria-hidden="true"></i>${esc(k.many)}<span class="font-normal tabular-nums text-base-content/60">${rows.length}</span></span></th>${heads}</tr></thead><tbody>${body}</tbody></table>`;
      };
      return `<div class="grid gap-x-10 gap-y-6 @5xl:grid-cols-2 items-start"><div class="min-w-0">${table('file')}</div><div class="min-w-0 flex flex-col gap-6">${table('endpoint')}${table('browser')}</div></div>`;
    },
    tapSources(e) {
      const k = e.target.closest?.('[data-anatomy-col]')?.getAttribute('data-anatomy-col');
      if (k) this.choose(k);
    },

    // The picked tab's flow, as SVG markup for x-html.
    get anatomyFig() {
      const D = window.Diagram;
      if (!D || !this.rows || !this.cur) return '';
      const nodes = [], edges = [], seen = new Set();
      const addSrc = r => {
        const k = srcKey(r);
        if (!k || seen.has(k)) return k;
        seen.add(k); nodes.push(srcNode(r)); return k;
      };
      const t = this.cur;
      nodes.push({ key: 'tab', title: t.label, sub: t.template + ' · ' + t.pattern, tone: 'root' });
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
      const width = this.narrow ? Math.max(320, (this.width || 360) - 8) : 1100;
      const f = D.flow(nodes, edges, { width, columns: !this.narrow, still: true });
      return `<svg viewBox="0 0 ${f.w} ${f.h}" width="${f.w}" height="${f.h}" class="max-w-full h-auto" role="img" aria-label="${window.esc(this.cur.label)} tab: parts, fields and their sources">${f.svg}</svg>`;
    },
  }));
});
