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
        <div x-show="mode==='connections' && !selected" class="flex flex-wrap items-center gap-2 mb-2">
          <label class="flex gap-2 items-center text-sm">
            <span>Group by</span>
            <select class="select select-sm select-bordered w-32" aria-label="Group by" :value="lens" @change="changeLens($event.target.value)">
              <option value="role">Role</option><option value="subject">Subject</option>
              <option value="type">Type</option><option value="project">Project</option><option value="repo">Repository</option>
            </select>
          </label>
          <select aria-label="Choose a subject" class="select select-sm select-bordered min-w-0 flex-1 max-w-sm" @change="chooseSubject($event.target.value)">
            <option value="" :selected="!subjectKey && !term">All subjects</option>
            <template x-if="term"><option value="match" selected x-text="term"></option></template>
            <template x-for="t in subjects" :key="t.key"><option :value="t.key" :selected="subjectKey===t.key" x-text="t.name"></option></template>
          </select>
          <select x-show="lens!=='subject' && options.length>8 && !scopeName" aria-label="Choose a group" class="select select-sm select-bordered min-w-0 max-w-full w-48" @change="chooseGroup($event.target.value)">
            <option value="" :selected="!groupName">All groups</option>
            <template x-for="o in options" :key="o.name"><option :value="o.name" :selected="groupName===o.name" x-text="o.name+' ('+number(o.count)+')'"></option></template>
          </select>
        </div>
        <div class="mb-3 rounded-lg border border-base-300 p-3 text-sm" x-show="scopeName && !selected && mode!=='coverage'" data-subject-card>
          <div class="flex flex-wrap gap-2 items-center">
            <strong class="text-base break-words min-w-0" x-text="scopeName"></strong>
            <a class="link link-primary" x-show="threadUrl" :href="threadUrl">Open thread</a>
            <button class="btn btn-ghost btn-xs ml-auto" type="button" @click="chooseSubject('')">Clear subject</button>
          </div>
          <p class="mt-1 break-words" x-show="summary" x-text="summary"></p>
          <div class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-1">
            <span class="text-base-content/70" x-text="scopeDetail"></span>
            <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" class="checkbox checkbox-xs" :checked="expanded" @change="navigate({nearby:expanded?'':'1',bucket:''})">Include one step away</label>
          </div>
          <div x-show="mode==='connections'" class="flex items-center gap-1 mt-2 overflow-x-auto pb-1">
            <template x-for="o in options" :key="o.name">
              <button type="button" @click="chooseGroup(o.name)" :aria-pressed="groupName===o.name"
                class="btn btn-xs shrink-0" :class="groupName===o.name ? 'btn-primary' : 'btn-soft'">
                <span class="size-2 rounded-full" :style="'background:'+o.color"></span>
                <span x-text="o.name"></span><span x-text="number(o.count)"></span>
              </button>
            </template>
            <p x-show="!options.length" class="text-base-content/70" x-text="lens==='project' ? 'No matching project paths. Try grouping by role.' : 'No items in this grouping.'"></p>
          </div>
        </div>
        <div class="flex gap-2 items-center mb-3 min-w-0" data-slot="frame:toolbar">
          <button type="button" class="btn btn-sm btn-ghost shrink-0" x-show="(groupName && !selected) || query || filter" @click="resetAll()"><i class="ph ph-arrow-counter-clockwise"></i>All</button>
          <input type="search" data-find-input class="input input-sm input-bordered min-w-0 flex-1 max-w-xl" aria-label="Search connections"
                 :placeholder="hint" x-model="query" @keydown.escape="query=''">
          <button type="button" x-show="mode==='connections' && !selected && query.trim()" class="btn btn-sm btn-primary" @click="mapTerm()" data-title-tip="Group all matching names and addresses. Separate alternatives with |.">Map matches</button>
          <select class="select select-sm select-bordered w-auto max-w-[36%]" x-show="mode !== 'connections'" x-model="filter" aria-label="Filter references">
            <template x-for="f in filters" :key="f[0]"><option :value="f[0]" x-text="f[1]"></option></template>
          </select>
        </div>
        <p x-show="absent" class="text-warning mb-3">The requested item is absent from the current index.</p>
        <div x-show="selected && mode !== 'coverage'" class="mb-3 flex gap-2 items-start min-w-0">
          <div class="grow min-w-0">
            <h2 class="font-semibold text-lg leading-tight break-words" x-text="selected?.name"></h2>
            <p class="text-xs text-base-content/60 break-all" x-text="selected?.key"></p>
            <p class="text-sm mt-1" x-text="selected ? selected.type+' · '+selected.role : ''"></p>
            <template x-for="t in memberships" :key="t.key"><button type="button" class="btn btn-xs mt-1 mr-1" @click="chooseSubject(t.key)" x-text="t.name"></button></template>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" @click="navigate({focus:''})" x-show="mode==='connections'">Overview</button>
          <a x-show="address" :href="address" class="btn btn-sm btn-outline shrink-0">Open <i class="ph ph-arrow-up-right"></i></a>
        </div>
        <template x-if="mode==='connections'">
          <div class="grid gap-4 min-w-0 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]" data-at="connection-graph">
            <div class="min-w-0">
              <div class="relative rounded-xl border border-base-300 bg-base-200/30 w-full overflow-hidden h-[clamp(360px,52vh,590px)]" data-pattern="figure">
                <div x-html="svg"></div>
                <template x-for="p in dots" :key="p.id">
                  <button type="button" @click="choose(p)" :aria-label="p.name" :title="p.name" :aria-pressed="p.key || p.subject ? null : String(groupName === p.name)"
                     class="absolute flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 hover:bg-base-200 focus-visible:outline-2 bg-base-100/90 shadow-sm"
                     :style="p.style" :class="groupName === p.name && 'ring-2 ring-[var(--color-primary)]'">
                    <span class="rounded-full" :style="'background:'+p.color+';width:'+p.size+'px;height:'+p.size+'px'"></span>
                    <span class="text-xs @lg:text-sm leading-tight font-semibold line-clamp-2 break-words w-full" x-text="p.short"></span>
                    <span class="block max-w-full truncate text-xs tabular-nums text-base-content/70" x-text="p.caption"></span>
                  </button>
                </template>
                <div class="absolute text-center rounded-full bg-base-100 border border-base-300 flex flex-col items-center justify-center shadow-sm left-[36%] w-[28%] top-[38%] h-[24%]">
                  <strong class="px-1 text-center leading-tight line-clamp-3 break-words" :class="scopeName && !selected ? 'text-xs @lg:text-sm' : 'text-lg @lg:text-2xl tabular-nums'" x-text="hub"></strong>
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
                <button type="button" @click="lens==='subject' && !selected ? chooseSubject(r.node.key) : pick(r.node.key)" class="w-full flex gap-2 items-start py-2.5 text-left border-b border-base-200 hover:bg-base-200" data-neighbor>
                  <span class="size-2.5 mt-1.5 rounded-full shrink-0" :style="'background:'+(r.color || r.node.color)"></span>
                  <span class="min-w-0 grow">
                    <span class="block font-medium text-sm leading-snug break-words line-clamp-2" x-text="r.node.name"></span>
                    <span class="block text-xs text-base-content/60 truncate" x-text="r.node.key" :title="r.node.key"></span>
                    <span class="block text-xs mt-1 font-medium" x-text="r.node.type+' · '+r.node.role"></span>
                    <span class="block text-xs mt-1 break-words line-clamp-2" x-show="r.reason" x-text="r.reason"></span>
                    <span class="block text-xs text-base-content/80 mt-1" x-show="r.first" x-text="direction(r)"></span>
                    <span class="block text-sm mt-1 break-words" x-show="r.first?.why" x-text="r.first?.why"></span>
                  </span>
                  <span class="font-mono text-xs text-base-content/60" x-text="number(r.node.count)" x-show="!r.first && lens!=='subject'"></span>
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
    let index, scope, scopeId, lastScope, lastLens, partition;
    return {
      signed: !!window.__app?.hasToken?.(), ready:false, busy:false, error:'',
      query:'', filter:'', subjects:[], options:[], memberships:[], scopeName:'', scopeDetail:'', summary:'', threadUrl:'', selected:null, address:'', absent:false,
      page:0, pages:0, svg:'', dots:[], neighbors:[], rows:[], heading:'', hub:'', unit:'', legend:'',
      stats:[], refs:[], skipped:'', number,
      get mode() { return window.__app.mapTab; },
      get focusKey() { return window.__app.mapCtx.focus || ''; },
      get unlinked() { return this.mode === 'coverage' && this.filter === 'unlinked'; },
      get ctx() { return window.__app.mapCtx; },
      get lens() { return ['role','subject','type','project','repo'].includes(this.ctx.groupby) ? this.ctx.groupby : 'role'; },
      get groupName() { return this.ctx.bucket || ''; },
      get term() { return this.ctx.matchwords || ''; },
      get subjectKey() { return this.ctx.subjectkey || ''; },
      get expanded() { return this.ctx.nearby === '1'; },
      get hint() {
        if (this.mode !== 'connections') return 'Search references, paths and reasons';
        if (this.selected) return 'Filter neighbors';
        if (this.lens === 'subject') return 'Find a subject or map a term';
        return 'Find a record or file';
      },
      get context() { return JSON.stringify([this.mode,this.lens,this.focusKey,this.subjectKey,this.term,this.expanded,this.groupName]); },
      navigate(params) {
        this.query = this.filter = '';
        window.__app.setMapCtx(params, {push:true});
      },
      changeLens(value) {
        this.navigate({groupby:value==='role'?'':value,bucket:'',focus:'',
          ...(value === 'subject' ? {subjectkey:'',matchwords:'',nearby:''} : {})});
      },
      chooseSubject(key, term='') {
        if (key==='match') return;
        this.navigate({subjectkey:key,matchwords:term,focus:'',nearby:'',bucket:'',
          groupby:this.lens==='subject' ? '' : this.ctx.groupby});
      },
      chooseGroup(name) { this.navigate({bucket:name===this.groupName ? '' : name}); },
      mapTerm() {
        const term = this.query.trim();
        if (term) this.chooseSubject('',term);
      },
      get filters() {
        return this.mode === 'coverage' ? [['','Unresolved'],['unlinked','Unlinked files']] :
          [['','All links'],['1','Typed links'],['2','Written links'],['missing','Unresolved'],['moved','Moved'],['elsewhere','Other repo']];
      },
      init() {
        this.$el.innerHTML = tpl;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.$watch('context', () => { this.filter = this.query = ''; this.refresh(); });
        for (const k of ['query','filter']) this.$watch(k, () => this.refresh());
        if (this.signed) this.load();
      },
      async load() {
        this.busy = true; this.error = '';
        try {
          if (!window.ConnectionIndex) await window.gh.load('kits/connection-index.js');
          const repo = window.__app.REGISTRY_REPO || 'mehrlander/web-tools-private';
          const gh = new window.GH({ token: window.TOKEN, repo, ref: 'main' });
          index = window.ConnectionIndex.read(JSON.parse(await gh.rawText(path)));
          this.subjects = index.threads.map(({key,name}) => ({key,name})).sort((a,b) => a.name.localeCompare(b.name));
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
        if (p.subject) return this.chooseSubject(p.subject);
        this.chooseGroup(p.name);
      },
      pick(key) {
        this.query = this.filter = '';
        if (this.mode !== 'connections') {
          window.__app.goMapTab('connections');
          window.__app.setMapCtx({focus:key});
        } else window.__app.setMapCtx({focus:key}, {push:true});
        this.$nextTick(() => this.$el.scrollIntoView({block:'nearest'}));
      },
      resetAll() {
        this.query = this.filter = '';
        this.navigate({focus:'',bucket:'',subjectkey:'',matchwords:'',nearby:''});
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
        const id = JSON.stringify([this.subjectKey,this.term,this.expanded]);
        if (id !== scopeId) {
          scope = index.scope(this.subjectKey,this.term,this.expanded);
          scopeId = id;
          this.scopeName = scope.missing ? 'Subject unavailable' : scope.thread?.name || this.term;
          this.summary = scope.thread?.summary || '';
          this.threadUrl = scope.thread ? window.ConnectionIndex.url(scope.thread.key,scope.thread.kind) : '';
          this.scopeDetail = number(scope.direct) + (scope.thread ? ' items including the thread' : ' name or address matches') +
            (this.expanded ? ' · '+number(scope.items.length-scope.direct)+' one step away' : '');
        }
        this.memberships = (index.membership.get(focus) || []).map(({name,key}) => ({name,key}));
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
          const rows = all.filter(e => (coverage || (focus ? e.a===focus || e.b===focus :
            !scope.active || scope.members.has(e.a) || scope.members.has(e.b)) &&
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
          if (this.lens === 'subject') {
            const subjects = index.threads.filter(n => n.text.includes(q));
            const part = take(subjects.map(node => ({node, reason:node.summary})),8,'subjects');
            dots = part.map(({node}) => ({name:node.name,subject:node.key,count:index.scope(node.key).direct-1,color:node.color}));
            chords = dots.map((n,from) => ({from,count:n.count}));
            this.hub = number(subjects.length); this.unit = 'subjects';
            this.legend = 'Each subject comes from a thread. Counts show distinct linked items. Select a subject to explore its members by role.';
          } else {
            if (lastScope !== scope || lastLens !== this.lens) {
              partition = index.partition(scope.items,this.lens);
              lastScope = scope; lastLens = this.lens;
              this.options = partition.groups.filter(g => g.count).map(({name,count}) => ({name,count,color:partition.colors.get(name)}));
            }
            const {groups,buckets,covered,colors,pairs} = partition;
            const picked = this.groupName;
            const start = Math.max(0,Math.floor(groups.findIndex(g => g.name===picked)/8)*8);
            dots = groups.slice(start,start+8).map(({name,count}) => ({name,count,color:colors.get(name)}));
            const at = new Map(dots.map((d,i) => [d.name,i]));
            chords = pairs.filter(c => at.has(c.from) && at.has(c.to) && (!picked || c.from===picked || c.to===picked))
              .map(c => ({from:at.get(c.from),to:at.get(c.to),count:c.count}));
            const choices = picked ? (buckets.get(picked) || []) : covered;
            const items = choices.filter(n => n.text.includes(q));
            const descriptions = {
              role:'Roles are estimates based on item type. Select a role to see what belongs there.',
              type:'Types come from the index. Registry rows share one type.',
              project:'Projects come from paths under projects/. Only items in a project folder appear.',
              repo:'Only addresses that identify one of the indexed repositories appear.',
            };
            const current = groups.find(g => g.name===picked);
            const note = current?.description || descriptions[this.lens];
            const range = groups.length>8 ? ' Showing groups '+(start+1)+' to '+(start+dots.length)+' of '+groups.length+'. Use the group menu for more.' : '';
            const caption = (this.lens==='project'||this.lens==='repo') ? ' '+number(covered.length)+' of '+number(scope.items.length)+' items have a matching address.' : '';
            this.legend = note + caption + range + ' Thicker lines mean more references between the groups shown.';
            const part = take(items,8,picked || 'items by reference count');
            this.neighbors = part.map(node => ({node,reason:scope.members.get(node),color:colors.get(node[this.lens])}));
            this.hub = number(items.length); this.unit = q ? 'matches' : 'items';
            if (scope.active) {
              dots = this.neighbors.map(({node,color}) => ({...node,color,label:node[this.lens]}));
              chords = dots.map((n,from) => ({from,count:1}));
              this.hub = this.scopeName;
              this.unit = number(items.length)+' items';
              this.legend = 'Spokes show membership on this page. Select an item to see its actual links. ' + note + caption;
            }
          }
        }
        this.svg = diagram(dots,chords,!!focus || scope.active || this.lens==='subject');
        this.dots = dots.map((d,i) => {
          const [x,y] = point(i,dots.length);
          return { ...d, id:i, short:d.kind === 'inquiry' ? d.key.split('/').pop().replace(/-[a-z0-9]{6}\.md$/, '').replaceAll('-', ' ') :
              d.kind === 'session' ? 'Session ' + d.key.slice(-6) : d.name,
            caption:d.label || number(d.count), size:Math.round(8+Math.log2(1+d.count)*1.3),
            style:'left:'+x+'%;top:'+y+'%;width:28%;max-width:155px;transform:translate(-50%,-50%)' };
        });
      },
    };
  });
});
