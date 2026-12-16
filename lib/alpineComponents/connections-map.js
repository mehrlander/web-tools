// connections-map.js: the Map's Connections tab, from one private snapshot.
// Keep the index outside Alpine. Only the displayed page needs observation.
document.addEventListener('alpine:init', () => {
  const path = 'state/connected-web/explore.json';
  const number = n => n.toLocaleString('en-US');
  const point = (i, count) => {
    // Reserve separate lanes for long labels at phone width.
    if (count >= 6) {
      const lanes = [[50,12],[81,20],[84,50],[81,80],[50,88],[19,80],[16,50],[19,20]];
      return lanes[Math.round(i*8/count)];
    }
    const angle = 2 * Math.PI * i / count - Math.PI / 2;
    return [50 + Math.cos(angle) * 34, 50 + Math.sin(angle) * 36];
  };
  // Two kinds share one undirected ribbon. Direction and multiplicity are
  // preserved on the selected item and in Links. A loop stays within a kind.
  function diagram(items, chords, local) {
    const pts = items.map((_, i) => point(i, items.length));
    const paths = chords.map(({from, to, count}) => {
      const [x,y] = pts[from], [u,v] = local ? [50,50] : pts[to];
      const d = local ? 'L' + u + ' ' + v : from === to
        ? 'c -12 -12 12 -12 0 0' : 'Q50 50 ' + u + ' ' + v;
      return '<path d="M' + x + ' ' + y + d + '" stroke="' + items[from].color +
        '" opacity=".46" stroke-width="' + (.23 + Math.log2(count+1)*.13) + '"><title>' +
        number(count) + ' references</title></path>';
    });
    return '<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" class="absolute inset-0 size-full">' +
      '<ellipse cx="50" cy="50" rx="34" ry="36" stroke="currentColor" stroke-opacity=".15" stroke-dasharray="1 1" stroke-width=".23"/>' + paths.join('') + '</svg>';
  }
  const tpl = `
    <p x-show="!signed" class="py-5 text-base-content/70">Sign in to explore connections in the private index.</p>
    <div x-show="busy" class="py-8 text-center" role="status"><span class="loading loading-spinner loading-sm"></span> Reading connections…</div>
    <div x-show="error" class="py-4" role="alert">
      <span x-text="error"></span> <button type="button" class="btn btn-sm" @click="load()">Retry</button>
    </div>
    <template x-if="ready">
      <div class="min-w-0 py-1" data-connections>
        <div class="flex gap-2 items-center mb-3 min-w-0" data-slot="frame:toolbar">
          <button type="button" class="btn btn-sm btn-ghost shrink-0" x-show="selected || groupName || query || filter" @click="resetAll()"><i class="ph ph-arrow-counter-clockwise"></i>All</button>
          <input type="search" data-find-input class="input input-sm input-bordered min-w-0 flex-1 max-w-xl" aria-label="Search connections"
                 :placeholder="hint" x-model.debounce.180ms="query" @keydown.escape="query=''">
          <select class="select select-sm select-bordered w-auto max-w-[36%]" x-show="mode !== 'connections'" x-model="filter" aria-label="Filter references">
            <template x-for="f in filters" :key="f[0]"><option :value="f[0]" x-text="f[1]"></option></template>
          </select>
        </div>
        <p x-show="absent" class="text-warning mb-3">The requested item is absent from the current index.</p>
        <div x-show="selected && mode !== 'coverage'" class="mb-3 flex gap-2 items-start min-w-0">
          <div class="grow min-w-0">
            <h2 class="font-semibold text-lg leading-tight break-words" x-text="selected?.name"></h2>
            <p class="text-xs text-base-content/60 break-all" x-text="selected?.key"></p>
          </div>
          <a x-show="address" :href="address" class="btn btn-sm btn-outline shrink-0">Open <i class="ph ph-arrow-up-right"></i></a>
        </div>
        <template x-if="mode==='connections'">
          <div class="grid gap-4 min-w-0 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]" data-at="connection-graph">
            <div class="min-w-0">
              <div class="relative rounded-xl border border-base-300 bg-base-200/30 w-full overflow-hidden h-[clamp(360px,52vh,590px)]" data-pattern="figure">
                <div x-html="svg"></div>
                <template x-for="p in dots" :key="p.id">
                  <button type="button" @click="choose(p)" :aria-label="p.name" :title="p.name" :aria-pressed="p.key ? null : String(groupName === p.name)"
                     class="absolute flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 hover:bg-base-200 focus-visible:outline-2 bg-base-100/90 shadow-sm"
                     :style="p.style" :class="groupName === p.name && 'ring-2 ring-[var(--color-primary)]'">
                    <span class="rounded-full" :style="'background:'+p.color+';width:'+p.size+'px;height:'+p.size+'px'"></span>
                    <span class="text-xs @lg:text-sm leading-tight font-semibold line-clamp-2 break-words w-full" x-text="p.short"></span>
                    <span class="text-xs tabular-nums text-base-content/70" x-text="p.caption"></span>
                  </button>
                </template>
                <div class="absolute text-center rounded-full bg-base-100 border border-base-300 flex flex-col items-center justify-center shadow-sm left-[36%] w-[28%] top-[38%] h-[24%]">
                  <strong class="text-lg @lg:text-2xl tabular-nums" x-text="hub"></strong>
                  <span class="text-xs text-base-content/65" x-text="unit"></span>
                </div>
              </div>
              <p class="mt-2 text-sm text-base-content/65" x-text="legend"></p>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 pb-2 border-b border-base-300">
                <strong class="grow text-sm" x-text="heading"></strong>
                <button x-show="selected" type="button" @click="openLinks()" class="btn btn-xs btn-ghost text-primary">View links <i class="ph ph-arrow-right"></i></button>
              </div>
              <p x-show="!neighbors.length" class="py-4 text-base-content/60">No matching items.</p>
              <template x-for="r in neighbors" :key="r.node.id">
                <button type="button" @click="pick(r.node.key)" class="w-full flex gap-2 items-start py-2.5 text-left border-b border-base-200 hover:bg-base-200" data-neighbor>
                  <span class="size-2.5 mt-1.5 rounded-full shrink-0" :style="'background:'+r.node.color"></span>
                  <span class="min-w-0 grow">
                    <span class="block font-medium text-sm leading-snug break-words line-clamp-2" x-text="r.node.name"></span>
                    <span class="block text-xs text-base-content/60 truncate" x-text="r.node.key" :title="r.node.key"></span>
                    <span class="block text-xs text-base-content/80 mt-1" x-show="r.first" x-text="direction(r)"></span>
                    <span class="block text-sm mt-1 break-words" x-show="r.first?.why" x-text="r.first?.why"></span>
                  </span>
                  <span class="font-mono text-xs text-base-content/60" x-text="number(r.node.count)" x-show="!r.first"></span>
                </button>
              </template>
            </div>
          </div>
        </template>
        <template x-if="mode==='coverage'">
          <section class="mb-4" data-at="connection-coverage">
            <div class="grid grid-cols-3 gap-2 border-y border-base-300 py-3">
              <template x-for="s in stats">
                <div><div class="text-xl font-semibold tabular-nums" x-text="s[0]"></div><div class="text-sm text-base-content/70" x-text="s[1]"></div></div>
              </template>
            </div>
            <div class="flex flex-wrap gap-x-5 gap-y-1 mt-3">
              <template x-for="ref in refs">
                <a class="text-sm hover:underline" :href="ref.url"><strong x-text="ref.repo"></strong> <span class="text-base-content/60" x-text="ref.date"></span> <code class="text-xs" x-text="ref.sha"></code></a>
              </template>
            </div>
            <p class="text-sm text-base-content/65 mt-2">Dates mark the indexed commits. Unlinked files include Markdown, scripts, CSV, HTML and JSON without a reference in this index. Generated files and bulk logs can appear here.</p>
            <p class="text-warning" x-show="skipped" x-text="skipped"></p>
          </section>
        </template>
        <template x-if="mode!=='connections'">
          <section class="min-w-0" data-at="connection-links">
            <h2 class="font-semibold text-sm mb-2" x-text="heading"></h2>
            <div x-show="!unlinked" class="hidden @2xl:grid grid-cols-[1fr_1fr_1.1fr] gap-3 text-xs font-semibold uppercase tracking-wide text-base-content/55 py-2">
              <span>Source</span><span>Target</span><span>Relationship</span>
            </div>
            <template x-for="r in rows" :key="r.i">
              <div class="grid gap-2 py-3 border-t border-base-300 text-sm min-w-0" :class="!unlinked && '@2xl:grid-cols-[1fr_1fr_1.1fr]'">
                <template x-for="end in ends(r)" :key="end.side">
                  <div class="min-w-0">
                    <span class="text-xs text-base-content/60 @2xl:hidden" x-text="end.side"></span>
                    <button @click="pick(end.node.key)" :data-end="end.side" :disabled="!!end.missing" type="button" class="w-full text-left break-words block font-medium hover:text-primary disabled:text-base-content/75" x-text="end.node.name"></button>
                    <div class="break-all text-xs text-base-content/60" x-text="end.node.key"></div>
                  </div>
                </template>
                <div x-show="!unlinked" class="min-w-0 break-words">
                  <span x-text="r.field"></span> <span class="badge badge-sm" :class="r.resolution==='missing' && 'badge-warning'" x-text="r.resolution"></span>
                  <div class="text-base-content/75 mt-1" x-show="r.why" x-text="r.why"></div>
                </div>
              </div>
            </template>
          </section>
        </template>
        <div class="flex gap-3 items-center justify-end pt-3" x-show="pages>1">
          <button type="button" class="btn btn-sm" @click="turn(-1)" :disabled="!page">Previous</button>
          <span class="text-sm tabular-nums" x-text="(page+1)+' / '+pages"></span>
          <button type="button" class="btn btn-sm" @click="turn(1)" :disabled="page+1>=pages">Next</button>
        </div>
      </div>
    </template>`;
  Alpine.data('connectionsMap', () => {
    let index;
    return {
      signed: !!window.__app?.hasToken?.(), ready:false, busy:false, error:'',
      query:'', filter:'', groupName:'', selected:null, address:'', absent:false,
      page:0, pages:0, svg:'', dots:[], neighbors:[], rows:[], heading:'', hub:'', unit:'', legend:'',
      stats:[], refs:[], skipped:'', number,
      get mode() { return window.__app.mapTab; },
      get focusKey() { return window.__app.mapCtx.focus || ''; },
      get unlinked() { return this.mode === 'coverage' && this.filter === 'unlinked'; },
      get hint() { return this.mode === 'connections' ? (this.selected ? 'Filter neighbors' : 'Find a record or file') : 'Search references, paths and reasons'; },
      get filters() {
        return this.mode === 'coverage' ? [['','Unresolved'],['unlinked','Unlinked files']] :
          [['','All links'],['1','Typed links'],['2','Written links'],['missing','Unresolved'],['moved','Moved'],['elsewhere','Other repo']];
      },
      init() {
        this.$el.innerHTML = tpl;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.$watch('mode', () => { this.filter = this.query = this.groupName = ''; this.refresh(); });
        for (const k of ['focusKey','query','filter','groupName']) this.$watch(k, () => this.refresh());
        if (this.signed) this.load();
      },
      async load() {
        this.busy = true; this.error = '';
        try {
          if (!window.ConnectionIndex) await window.gh.load('kits/connection-index.js');
          const repo = window.__app.REGISTRY_REPO || 'mehrlander/web-tools-private';
          const gh = new window.GH({ token: window.TOKEN, repo, ref: 'main' });
          index = window.ConnectionIndex.read(JSON.parse(await gh.rawText(path)));
          this.stats = [[number(index.edges.length),'References'],[number(index.missing.length),'Unresolved'],[number(index.isolated.length),'Unlinked files']];
          this.refs = Object.entries(index.refs).map(([repo,sha]) => ({ repo, sha,
            date:new Date(+index.dates[repo]*1000).toLocaleDateString(),
            url:window.RepoAddress.github.commit('mehrlander/' + repo, sha) }));
          this.skipped = index.skipped.length ? 'Missing repositories: '+index.skipped.join(', ') : '';
          this.ready = true; this.refresh();
        } catch { this.error = 'The private index could not be read. Check access to web-tools-private.'; }
        finally { this.busy = false; }
      },
      choose(p) {
        if (p.key) return this.pick(p.key);
        this.query = ''; this.groupName = this.groupName === p.name ? '' : p.name;
      },
      pick(key) {
        this.query = this.groupName = this.filter = '';
        if (this.mode !== 'connections') {
          window.__app.goMapTab('connections');
          window.__app.setMapCtx({focus:key});
        } else window.__app.setMapCtx({focus:key}, {push:true});
        this.$nextTick(() => this.$el.scrollIntoView({block:'nearest'}));
      },
      resetAll() {
        this.query = this.groupName = this.filter = '';
        if (this.focusKey) window.__app.setMapCtx({focus:''}, {push:true});
      },
      openLinks() { window.__app.goMapTab('links'); },
      turn(step) { this.refresh(this.page+step); this.$el.scrollIntoView({block:'nearest'}); },
      direction(r) {
        if (!r.first) return '';
        return [r.incoming && number(r.incoming)+' in',r.outgoing && number(r.outgoing)+' out',r.first.field.replace('## ', '')].filter(Boolean).join(' · ');
      },
      ends(r) {
        return [{side:this.unlinked ? 'File' : 'Source', node:r.a, missing:false}].concat(r.b ? [{side:'Target',node:r.b,missing:r.resolution==='missing'}] : []);
      },
      refresh(page=0) {
        if (!index) return;
        const q = this.query.trim().toLowerCase(), filter = this.filter;
        const focus = index.byKey.get(this.focusKey);
        this.absent = !!this.focusKey && !focus && this.mode !== 'coverage';
        this.selected = focus || null;
        this.address = focus ? window.ConnectionIndex.url(focus.key,focus.kind) : '';
        const take = (list,size,label) => {
          this.heading = number(list.length) + ' ' + label;
          this.pages = Math.ceil(list.length/size);
          this.page = Math.max(0, Math.min(page, this.pages-1));
          const slice = list.slice(this.page*size,(this.page+1)*size);
          if (this.mode === 'connections') this.neighbors = slice;
          else this.rows = slice;
          return slice;
        };
        if (this.mode === 'coverage' && this.unlinked) {
          take(index.isolated.filter(n => n.text.includes(q)).map(a => ({i:a.id,a})),25,'unlinked files');
          return;
        }
        if (this.mode !== 'connections') {
          const coverage = this.mode === 'coverage';
          const all = coverage ? index.missing : index.edges;
          const rows = all.filter(e => (coverage || (!focus || e.a===focus || e.b===focus) &&
            (!filter || String(e.tier)===filter || e.resolution===filter)) &&
            (!q || e.a.text.includes(q) || e.b.text.includes(q) || (e.field+' '+e.why).toLowerCase().includes(q)));
          take(rows,25,coverage ? 'unresolved references' : 'references');
          return;
        }
        let dots, chords;
        if (focus) {
          const neighbors = index.neighbors(focus).filter(r => r.node.text.includes(q));
          const part = take(neighbors,8,'neighbors');
          dots = part.map(r => ({...r.node, count:r.incoming+r.outgoing}));
          chords = dots.map((n,from) => ({from,count:n.count}));
          this.hub = number(neighbors.length); this.unit = 'neighbors';
          this.legend = 'Each dot is a neighbor. Counts include links in both directions. Select a neighbor to follow its connections.';
        } else {
          const group = this.groupName;
          const items = index.ranked.filter(n => (!group || index.kinds[n.g].name===group) && n.text.includes(q));
          take(items.map(node => ({node})),8,group || 'items by reference count');
          dots = index.kinds;
          const picked = dots.findIndex(d => d.name === group);
          chords = picked < 0 ? index.chords : index.chords.filter(c => c.from === picked || c.to === picked);
          this.hub = number(items.length); this.unit = 'items';
          this.legend = group ? 'Lines show references involving ' + group + '. Select an item in the list to see its neighbors.' :
            'Select a kind to narrow the list, then choose an item. Dot counts are items. Thicker lines mean more references. Loops stay within one kind.';
        }
        this.svg = diagram(dots,chords,!!focus);
        this.dots = dots.map((d,i) => {
          const [x,y] = point(i,dots.length);
          return { ...d, id:i, short:d.kind === 'inquiry' ? d.key.split('/').pop().replace(/-[a-z0-9]{6}\.md$/, '').replaceAll('-', ' ') :
              d.kind === 'session' ? 'Session ' + d.key.slice(-6) : d.name,
            caption:number(d.count), size:Math.round(8+Math.log2(1+d.count)*1.3),
            style:'left:'+x+'%;top:'+y+'%;width:28%;max-width:155px;transform:translate(-50%,-50%)' };
        });
      },
    };
  });
});
