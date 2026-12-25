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
  // Two banks leave room for full-sized, keyboard-accessible labels. Keep
  // positions stable while exploring. Place heavily linked subjects near
  // each other, preferring opposite banks, then append isolated subjects.
  function subjectLayout({subjects, pairs}) {
    const slots = new Map();
    for (const {a,b} of pairs) for (const t of [a,b]) {
      if (!slots.has(t.key)) slots.set(t.key,slots.size);
    }
    const cost = (i,j) => Math.abs((i>>1)-(j>>1)) + (i%2 === j%2 ? 3 : 0);
    const score = key => subjects.get(key).pairs.reduce((sum,p) =>
      sum + cost(slots.get(p.a.key),slots.get(p.b.key))*p.items.length,0);
    const keys = [...slots.keys()];
    if (keys.length < 100) for (let pass=0; pass<4; pass++) {
      for (const [i,a] of keys.entries()) for (const b of keys.slice(i+1)) {
        const x = slots.get(a), y = slots.get(b), before = score(a)+score(b);
        slots.set(a,y); slots.set(b,x);
        if (score(a)+score(b) >= before) { slots.set(a,x); slots.set(b,y); }
      }
    }
    for (const key of subjects.keys()) if (!slots.has(key)) slots.set(key,slots.size);
    const height = Math.max(1,Math.ceil(slots.size/2))*36;
    const pos = key => {
      const n = slots.get(key);
      return [n%2 ? 100 : 0, (n>>1)*36+18];
    };
    const nodes = Array.from(subjects.values(), s => {
      const [x,y] = pos(s.key);
      return {key:s.key,name:s.name,side:x?'right':'left',top:y-18,degree:s.pairs.length,count:s.items.length};
    }).sort((a,b) => slots.get(a.key)-slots.get(b.key));
    const curves = pairs.map(({a,b,items},i) => {
      const [x,y] = pos(a.key), [u,v] = pos(b.key);
      const reach = Math.min(48,10+Math.abs(y-v)/7);
      const c = x===u ? (x ? 100-reach : reach) : 50;
      const label = window.esc(a.name+' × '+b.name);
      return {i, label, d:'M'+x+' '+y+' C'+c+' '+y+' '+c+' '+v+' '+u+' '+v, count:items.length};
    });
    return {height,nodes,curves};
  }

  // Path coordinates are numeric. Escape both subject names for SVG titles.
  // Node labels use x-text. The ranked pair buttons offer the same action as the curves.
  function subjectLines(layout, visible) {
    const paths = layout.curves.slice().reverse().map(({i,label,d,count}) => {
      const on = visible.has(i);
      const width = 1.5+Math.log2(count)*1.65;
      const line = '<path vector-effect="non-scaling-stroke" d="'+d+'" ';
      const title = '<title>'+label+' · '+count+' shared '+(count===1?'item':'items')+'</title>';
      return line+'pointer-events="none" stroke="currentColor" stroke-width="'+width+'" opacity="'+(on ? .5+Math.min(count,8)*.055 : .045)+'"/>' +
        (on ? line+'data-pair-index="'+i+'" stroke="transparent" stroke-width="13" class="cursor-pointer hover:stroke-current" opacity=".55">'+title+'</path>' : '');
    });
    return '<svg viewBox="0 0 100 '+layout.height+'" preserveAspectRatio="none" class="size-full" fill="none">'+paths.join('')+'</svg>';
  }

  const tpl = `
    <p x-show="!signed" class="py-5 text-base-content/70">Sign in to explore connections in the private index.</p>
    <div x-show="busy" class="py-8 text-center" role="status"><span class="loading loading-spinner loading-sm"></span> Reading connections…</div>
    <div x-show="error" class="py-4" role="alert">
      <span x-text="error"></span> <button type="button" class="btn btn-sm" @click="load()">Retry</button>
    </div>
    <template x-if="ready">
      <div class="min-w-0 py-1" data-connections>
        <template x-if="mode==='coverage'">
          <div class="min-w-0 mb-4" data-diagram="map-coverage-repos" data-pattern="figure" data-at="diagram-map-coverage-repos" x-html="coverageHtml" @click="coverageTap($event)"></div>
        </template>
        <div x-show="mode==='connections' && !selected" class="flex flex-wrap items-center gap-2 mb-2">
          <label class="flex gap-2 items-center text-sm">
            <span>Group by</span>
            <select class="select select-sm select-bordered w-32" aria-label="Group by" :value="lens" @change="changeLens($event.target.value)">
              <option value="role">Role</option><option value="subject">Subject</option>
              <option value="type">Type</option><option value="project">Project</option><option value="repo">Repository</option>
            </select>
          </label>
          <select aria-label="Choose a subject" class="select select-sm select-bordered min-w-0 flex-1 max-w-sm" @change="lens==='subject' ? compare($event.target.value) : chooseSubject($event.target.value)">
            <option value="" :selected="!subjectKey && !term">All subjects</option>
            <template x-if="term"><option value="match" selected x-text="term"></option></template>
            <template x-for="t in subjects" :key="t.key"><option :value="t.key" :selected="subjectKey===t.key" x-text="t.name"></option></template>
          </select>
          <button type="button" class="btn btn-sm btn-soft btn-primary" x-show="lens!=='subject'" @click="compare(subjectKey)"><i aria-hidden="true" class="ph ph-intersect"></i>Shared items</button>
          <select x-show="lens!=='subject' && options.length>8 && !scopeName" aria-label="Choose a group" class="select select-sm select-bordered min-w-0 max-w-full w-48" @change="chooseGroup($event.target.value)">
            <option value="" :selected="!groupName">All groups</option>
            <template x-for="o in options" :key="o.name"><option :value="o.name" :selected="groupName===o.name" x-text="o.name+' ('+number(o.count)+')'"></option></template>
          </select>
        </div>
        <div class="mb-3 rounded-lg border border-base-300 p-3 text-sm" x-show="scopeName && !selected && mode!=='coverage' && lens!=='subject'" data-subject-card>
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
          <button type="button" class="btn btn-sm btn-ghost shrink-0" x-show="(groupName && !selected && !showOverlaps) || query || filter" @click="resetAll()"><i class="ph ph-arrow-counter-clockwise"></i>All</button>
          <input type="search" data-find-input class="input input-sm text-base input-bordered min-w-0 flex-1 max-w-xl" aria-label="Search connections"
                 :placeholder="hint" x-model="query" @keydown.escape="query=''">
          <button type="button" x-show="mode==='connections' && !selected && query.trim()" class="btn btn-sm btn-primary" @click="mapTerm()" data-title-tip="Group all matching names and addresses. Separate alternatives with |.">Map matches</button>
          <select class="select select-sm select-bordered w-auto max-w-[36%]" x-show="mode !== 'connections'" x-model="filter" aria-label="Filter references">
            <template x-for="f in filters" :key="f[0]"><option :value="f[0]" x-text="f[1]"></option></template>
          </select>
        </div>
        <p x-show="absent" class="text-warning mb-3">The requested item is absent from the current index.</p>
        <div x-show="selected && mode !== 'coverage'" class="mb-3 flex gap-2 items-start min-w-0">
          <div class="grow min-w-0">
            <h2 data-picked class="font-semibold text-lg leading-tight break-words" x-text="selected?.name"></h2>
            <p class="text-xs text-base-content/60 break-all" x-text="selected?.key"></p>
            <p class="text-sm mt-1" x-text="selected ? selected.type+' · '+selected.role : ''"></p>
            <template x-for="t in memberships" :key="t.key"><button type="button" class="btn btn-xs mt-1 mr-1" @click="chooseSubject(t.key)" x-text="t.name"></button></template>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" @click="navigate({focus:''})" x-show="mode==='connections'">Overview</button>
          <a x-show="address" :href="address" class="btn btn-sm btn-outline shrink-0">Open <i class="ph ph-arrow-up-right"></i></a>
        </div>
        <template x-if="showOverlaps">
          <section data-at="subject-overlap" class="grid gap-4 min-w-0 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]">
            <div class="min-w-0">
              <div class="flex items-baseline justify-between gap-2 flex-wrap mb-2">
                <h2 class="font-semibold text-base" x-text="networkTotals"></h2>
                <button x-show="subjectKey || groupName" type="button" class="btn btn-xs btn-ghost text-primary" @click="compare()">Show all</button>
              </div>
              <p class="text-sm text-base-content/70 mb-2">Thicker lines mean more shared items. Choose a subject to highlight its connections, or a line to see the shared items.</p>
              <button type="button" x-show="firstSubject && !secondSubject" class="btn btn-sm btn-soft btn-primary w-full mb-2 @4xl:hidden"
                      @click="$el.closest('section').querySelector('[data-overlap-results]').scrollIntoView({block:'center'})"
                      x-text="'See related subjects ('+pairCount+') and shared items ('+itemCount+')'"></button>
              <div class="relative rounded-xl bg-base-200/30 border border-base-300 px-1 text-sm" data-pattern="figure" data-diagram="map-subject-overlap">
                <div class="relative" :style="{height:networkHeight+'px'}">
                  <div class="absolute inset-y-0 left-[31%] right-[31%] text-primary" x-html="networkSvg" aria-hidden="true"
                       @click="followLine($event)"></div>
                  <template x-for="s in networkNodes" :key="s.key">
                    <button type="button" :data-subject-node="s.key" :aria-pressed="String(s.chosen)"
                            :aria-label="s.name" :title="s.name+' · '+s.count+' shared items'"
                            @click="selectNode(s.key)"
                            class="absolute w-[31%] h-9 flex gap-1.5 items-center rounded-lg hover:bg-base-200 focus-visible:outline-2 text-xs @xl:text-sm"
                            :class="[s.side==='left'?'left-0 justify-end text-right':'right-0 flex-row-reverse justify-end text-left',
                              s.chosen?'font-bold text-primary bg-primary/10':s.muted?'text-base-content/45':'text-base-content']"
                            :style="{top:s.top+'px'}">
                      <span class="leading-tight line-clamp-2 min-w-0 break-words" x-text="s.name"></span>
                      <span class="rounded-full shrink-0 relative" :class="[s.side==='left'?'translate-x-1/2':'-translate-x-1/2',s.chosen?'ring-2 ring-[var(--color-primary)] ring-offset-2':'',s.muted || !s.degree?'bg-base-300':'bg-primary']"
                            :style="{width:s.size+'px',height:s.size+'px'}"></span>
                    </button>
                  </template>
                </div>
              </div>
              <p class="mt-2 text-xs text-base-content/70">Each subject includes its thread page and the distinct items the thread links to. A shared item can connect several pairs. A gray dot with no lines has no overlap.</p>
            </div>
            <div class="min-w-0 scroll-mt-4" :class="secondSubject && 'order-first @4xl:order-last'" data-overlap-results>
              <div x-show="firstSubject" class="pb-2 mb-2 border-b border-base-300">
                <button type="button" class="btn btn-xs btn-ghost mb-1" @click="compare(secondSubject ? subjectKey : '')">
                  <i class="ph ph-arrow-left"></i><span x-text="secondSubject ? 'Related subjects' : 'All subjects'"></span>
                </button>
                <h3 class="text-lg font-semibold leading-tight break-words" x-text="pairTitle"></h3>
                <div class="flex flex-wrap gap-2 mt-2">
                  <button type="button" class="btn btn-xs" @click="chooseSubject(subjectKey)" x-text="secondSubject ? 'Explore first subject' : 'Explore subject'"></button>
                  <button type="button" class="btn btn-xs" x-show="secondSubject" @click="chooseSubject(groupName)">Explore second subject</button>
                  <button type="button" class="btn btn-xs" x-show="secondSubject" @click="openLinks()">View source links</button>
                </div>
              </div>
              <div x-show="!secondSubject" class="flex gap-1 mb-2">
                <button class="btn btn-sm" :class="!itemMode && 'btn-primary'" type="button" @click="compare(subjectKey)" :aria-pressed="String(!itemMode)" x-text="'Pairs · '+pairCount"></button>
                <button class="btn btn-sm" :class="itemMode && 'btn-primary'" type="button" @click="compare(subjectKey,'*')" :aria-pressed="String(itemMode)" x-text="'Shared items · '+itemCount"></button>
              </div>
              <p class="font-semibold text-sm py-1" x-text="heading"></p>
              <p class="text-sm py-2 text-base-content/70" x-show="!comparisons.length" x-text="emptyMessage"></p>
              <template x-for="r in comparisons" :key="r.id">
                <div class="border-t border-base-200 py-1">
                  <template x-if="r.pair">
                    <button type="button" data-overlap-pair @click="openPair(r.pair)" class="flex items-center gap-3 p-2 text-left w-full hover:bg-base-200 rounded-lg">
                      <span class="min-w-0 grow text-sm">
                        <span class="font-medium break-words block" x-text="r.title"></span>
                        <span x-show="r.other" class="text-base-content/75 block break-words" x-text="r.other"></span>
                        <span class="block rounded-full bg-primary/60 h-1 mt-1.5" :style="{width:r.percent+'%'}"></span>
                      </span>
                      <strong class="text-primary tabular-nums" x-text="r.count"></strong>
                      <i class="ph ph-caret-right text-base-content/60"></i>
                    </button>
                  </template>
                  <template x-if="r.node">
                    <div class="py-1">
                      <button type="button" data-shared-item class="text-left block w-full hover:text-primary" @click="pick(r.node.key)">
                        <span class="text-sm font-medium break-words" x-text="r.node.name"></span>
                        <span class="text-xs text-base-content/65 block truncate" :title="r.node.key" x-text="r.node.key"></span>
                      </button>
                      <div class="flex gap-1 flex-wrap mt-1">
                        <template x-for="t in r.parents" :key="t.key">
                          <button type="button" @click="compare(t.key)" class="btn btn-xs h-auto py-1 max-w-full whitespace-normal break-words"
                                  :class="t.key===subjectKey || t.key===groupName ? 'btn-soft btn-primary' : 'btn-ghost'"
                                  x-text="t.name+(r.node.key===t.key?' · thread page':'')"></button>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>
              </template>
            </div>
          </section>
        </template>
        <template x-if="mode==='connections' && !showOverlaps">
          <div class="grid gap-4 min-w-0 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]" data-at="connection-graph">
            <div class="min-w-0">
              <div class="relative rounded-xl border border-base-300 bg-base-200/30 w-full overflow-hidden h-[clamp(360px,52vh,590px)]" data-pattern="figure" data-diagram="map-connections">
                <div x-html="svg"></div>
                <template x-for="p in dots" :key="p.id">
                  <button type="button" @click="choose(p)" :aria-label="p.name" :title="p.name" :aria-pressed="p.key ? null : String(groupName === p.name)"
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
            <div class="min-w-0" :class="query.trim() && 'order-first @4xl:order-last'" data-results>
              <div class="flex items-center gap-2 pb-2 border-b border-base-300">
                <strong class="grow text-sm" x-text="heading"></strong>
                <button x-show="selected" type="button" @click="openLinks()" class="btn btn-xs btn-ghost text-primary">View links <i class="ph ph-arrow-right"></i></button>
              </div>
              <p x-show="!neighbors.length" class="py-4 text-base-content/60">No matching items.</p>
              <template x-for="r in neighbors" :key="r.node.id">
                <button type="button" @click="pick(r.node.key)" class="w-full flex gap-2 items-start py-2.5 text-left border-b border-base-200 hover:bg-base-200" data-neighbor>
                  <span class="size-2.5 mt-1.5 rounded-full shrink-0" :style="'background:'+(r.color || r.node.color)"></span>
                  <span class="min-w-0 grow">
                    <span class="block font-medium text-sm leading-snug break-words line-clamp-2" x-text="r.node.name"></span>
                    <span class="block text-xs text-base-content/60 truncate" x-text="r.node.key" :title="r.node.key"></span>
                    <span class="block text-xs mt-1 font-medium" x-text="r.node.type+' · '+r.node.role"></span>
                    <span class="block text-xs mt-1 break-words line-clamp-2" x-show="r.reason" x-text="r.reason"></span>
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
            <div class="flex items-center gap-2 mb-2 min-w-0"><h2 class="font-semibold text-sm" x-text="heading"></h2>
              <button type="button" class="btn btn-xs btn-ghost" x-show="mode==='coverage' && covPick" @click="covPick=''; refresh()"><i class="ph ph-x" aria-hidden="true"></i>All repositories</button></div>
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
  // Coverage's opening diagram: two bars per repository the index read. The
  // first is its files of the kinds the index checks for isolation, as long as
  // that count against the longest: the linked, then the unlinked by kind. The
  // second is its unresolved references, on a scale of its own. Read from the
  // index's nodes, isolated list and missing references. Phone behaviour:
  // unchanged, a block a repository.
  const KINDS = [['file:json','JSON','bg-amber-400'],['file:md','Markdown','bg-violet-400'],['file:script','Scripts','bg-teal-500'],
    ['file:html','HTML','bg-fuchsia-400'],['file:csv','CSV','bg-lime-500'],['','Other records','bg-base-content/35']];
  const kindOf = n => KINDS.some(k => k[0] === n.kind) ? n.kind : '';
  const repoOf = n => n.key.split(':')[0];
  function coverageRows(index) {
    const alone = new Set(index.isolated), checked = new Set(index.isolated.map(n => n.kind));
    const by = new Map(Object.keys(index.refs).map(repo => [repo,{repo,files:0,linked:0,kinds:{},missing:0}]));
    for (const n of index.nodes) {
      const r = by.get(repoOf(n));
      if (!r || !checked.has(n.kind)) continue;
      r.files++;
      if (alone.has(n)) r.kinds[kindOf(n)] = (r.kinds[kindOf(n)] || 0) + 1; else r.linked++;
    }
    let elsewhere = 0;
    for (const e of index.missing) { const r = by.get(repoOf(e.a)); if (r) r.missing++; else elsewhere++; }
    return {rows:[...by.values()].sort((a,b) => b.files-a.files),elsewhere};
  }
  function coverageMarkup({rows,elsewhere}, pick) {
    const esc = window.esc, files = Math.max(1,...rows.map(r => r.files)), missing = Math.max(1,elsewhere,...rows.map(r => r.missing)), sum = f => rows.reduce((n,r) => n+(f(r) || 0),0);
    const used = KINDS.filter(([k]) => rows.some(r => r.kinds[k]));
    const seg = (r,part,n,tone,name) => n ? '<button type="button" data-cov="'+esc(r.repo+'|'+part)+'" aria-pressed="'+(pick===r.repo+'|'+part)+'" aria-label="'+esc(r.repo+', '+name+', '+number(n))+'" class="h-full min-w-[3px] rounded-[1px] cursor-pointer hover:opacity-75 '+tone+(pick===r.repo+'|'+part ? ' ring-2 ring-[var(--color-primary)]' : '')+`" style="flex:${n} 1 0"></button>` : '';
    const bar = (share,h,body) => '<span class="flex h-6 items-center min-w-0"><span class="flex '+h+` gap-px min-w-0" style="width:${(share*100).toFixed(2)}%">`+body+'</span></span>';
    const key = (tone,name,n) => '<span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 rounded-sm '+tone+'"></span>'+name+' <span class="tabular-nums text-base-content/60">'+number(n)+'</span></span>';
    const gaps = (n,body) => '<div class="grid grid-cols-[minmax(0,1fr)_3rem] gap-2 items-center">'+bar(n/missing,'h-2',body)+'<span class="text-right text-sm tabular-nums text-base-content/70">'+number(n)+'</span></div>';
    return '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">'+key('bg-primary/70','Linked files',sum(r => r.linked))+'<span class="text-base-content/60">Unlinked:</span>'+used.map(k => key(k[2],k[1],sum(r => r.kinds[k[0]]))).join('')+key('bg-error/70','Unresolved references',sum(r => r.missing)+elsewhere)+'</div>' +
      '<div class="flex flex-col gap-2" role="group" aria-label="Linked and unlinked files, and unresolved references, by repository">'+rows.map(r =>
        '<div class="min-w-0"><div class="flex items-baseline justify-between gap-2 text-sm"><span class="font-medium truncate">'+esc(r.repo)+'</span><span class="tabular-nums text-base-content/70 whitespace-nowrap">'+number(r.linked)+' of '+number(r.files)+'</span></div>' +
        bar(r.files/files,'h-4',(r.linked ? `<span class="h-full min-w-[3px] rounded-[1px] bg-primary/70" style="flex:${r.linked} 1 0"></span>` : '')+used.map(k => seg(r,k[0]||'other',r.kinds[k[0]],k[2],'unlinked '+k[1])).join('')) +
        gaps(r.missing,seg(r,'missing',r.missing,'bg-error/70','unresolved references'))+'</div>').join('') +
      (elsewhere ? '<div class="min-w-0"><div class="text-sm font-medium">Outside these repositories</div>'+gaps(elsewhere,'<span class="h-full w-full rounded-[1px] bg-error/70"></span>')+'</div>' : '')+'</div>';
  }
  Alpine.data('connectionsMap', () => {
    let index, layout, scope, scopeId, lastScope, lastLens, partition;
    return {
      signed: !!window.__app?.hasToken?.(), ready:false, busy:false, error:'',
      query:'', filter:'', subjects:[], options:[], memberships:[], scopeName:'', scopeDetail:'', summary:'', threadUrl:'', selected:null, address:'', absent:false,
      page:0, pages:0, svg:'', dots:[], neighbors:[], rows:[], heading:'', hub:'', unit:'', legend:'',
      stats:[], refs:[], skipped:'', number,
      covData:null, covPick:'',
      get mode() { return window.__app.mapTab; },
      get focusKey() { return window.__app.mapCtx.focus || ''; },
      get coverageHtml() { return this.covData ? coverageMarkup(this.covData, this.covPick) : ''; },
      // A segment narrows the list below to its files, or to the references its
      // repository leaves unresolved; the same segment again lets it go.
      coverageTap(e) {
        const at = e.target.closest?.('[data-cov]')?.getAttribute('data-cov');
        if (!at) return;
        this.query = '';
        this.covPick = at === this.covPick ? '' : at;
        const filter = !this.covPick || at.endsWith('|missing') ? '' : 'unlinked';
        if (filter !== this.filter) this.filter = filter; else this.refresh();
        this.$nextTick(() => { if (this.covPick) this.$root.querySelector('[data-at="connection-links"]')?.scrollIntoView({block:'start',behavior:'smooth'}); });
      },
      covHolds(n, part) {
        const [repo, own] = this.covPick.split('|');
        return repoOf(n) === repo && (part === 'missing' ? own === part : (kindOf(n) || 'other') === own);
      },
      get covWords() {
        if (!this.covPick) return '';
        const [repo, part] = this.covPick.split('|');
        return ' in ' + repo + (part === 'missing' ? '' : ', ' + (KINDS.find(k => (k[0] || 'other') === part)?.[1] || part));
      },
      get unlinked() { return this.mode === 'coverage' && this.filter === 'unlinked'; },
      networkNodes:[], networkSvg:'', networkHeight:0, networkTotals:'', comparisons:[],
      pairCount:0, itemCount:0, pairTitle:'', emptyMessage:'', firstSubject:'', secondSubject:'',
      get showOverlaps() { return this.mode==='connections' && this.lens==='subject' && !this.selected; },
      get itemMode() { return this.groupName==='*' || !!this.secondSubject; },
      compare(first='',second='') {
        this.navigate({groupby:'subject',subjectkey:first,bucket:second,focus:'',matchwords:'',nearby:''});
      },
      selectNode(key) {
        if (this.firstSubject && !this.secondSubject && key !== this.subjectKey &&
            index.overlap.subjects.get(this.subjectKey)?.pairs.some(p => p.a.key===key || p.b.key===key)) {
          this.compare(this.subjectKey,key);
        } else this.compare(key===this.subjectKey && !this.secondSubject ? '' : key);
        this.showResults();
      },
      openPair(pair) {
        if (pair.b.key===this.subjectKey) this.compare(pair.b.key,pair.a.key);
        else this.compare(pair.a.key,pair.b.key);
        this.showResults();
      },
      followLine(event) {
        const id = event.target.getAttribute('data-pair-index');
        if (id !== null && index.overlap.pairs[id]) this.openPair(index.overlap.pairs[id]);
      },
      showResults() {
        this.$nextTick(() => {
          const panel = this.$el.querySelector('[data-overlap-results]');
          if (panel && (panel.getBoundingClientRect().top > window.innerHeight*.6 || panel.getBoundingClientRect().top < 0))
            panel.scrollIntoView({block:'center'});
        });
      },
      refreshOverlaps(q,page) {
        const {subjects, pairs, shared} = index.overlap;
        const a = subjects.get(this.subjectKey), b = subjects.get(this.groupName);
        const invalid = (this.subjectKey && !a) || (this.groupName && this.groupName!=='*' && (!a || !b || a===b));
        const pair = a && b && a.pairs.find(p => p.a.key===b.key || p.b.key===b.key);
        this.firstSubject = a?.name || '';
        this.secondSubject = b?.name || '';
        this.pairTitle = b ? this.firstSubject+' × '+b.name : this.firstSubject;
        this.networkTotals = number(subjects.size)+' subjects · '+number(pairs.length)+' pairs · '+number(shared.length)+' shared items';
        const match = p => !q || p.a.text.includes(q) || p.b.text.includes(q) || p.items.some(i => i.node.text.includes(q));
        const options = invalid ? [] : (a ? a.pairs : pairs).filter(match);
        const items = invalid ? [] : (b ? pair?.items || [] : a ? a.items : shared).filter(i => i.text.includes(q));
        this.pairCount = options.length;
        this.itemCount = items.length;
        const visible = new Set(), connected = new Set(), shown = new Set(options);
        for (const [i,p] of pairs.entries()) {
          if (!(b ? p===pair && items.length : shown.has(p))) continue;
          visible.add(i); connected.add(p.a.key); connected.add(p.b.key);
        }
        if (!layout) layout = subjectLayout(index.overlap);
        this.networkHeight = layout.height;
        this.networkSvg = subjectLines(layout,visible);
        this.networkNodes = layout.nodes.map(s => ({
          ...s, size:Math.round(7+Math.sqrt(s.count)*2),
          chosen:s.key===a?.key || s.key===b?.key,
          muted:!!(a || q) && !connected.has(s.key) && s.key!==a?.key && s.key!==b?.key,
        }));
        this.emptyMessage = invalid ? 'This selection is unavailable in the current index.' :
          q ? 'No matches. Clear the search to see all results.' : 'No shared items in the index for this selection.';
        const list = this.itemMode ? items : options;
        this.heading = this.itemMode ? number(items.length)+(items.length===1?' shared item':' shared items') : 'Most shared items first';
        this.pages = Math.ceil(list.length/8);
        this.page = Math.max(0,Math.min(page,this.pages-1));
        this.comparisons = list.slice(this.page*8,this.page*8+8).map(p => {
          if (p.node) return {id:p.node.key,node:p.node,parents:p.parents};
          const count = p.items.length;
          return {id:p.id,pair:p,count,percent:100*count/options[0].items.length,
            title:a && p.a.key===a.key ? p.b.name : p.a.name,other:a ? '' : p.b.name};
        });
      },
      get ctx() { return window.__app.mapCtx; },
      get lens() { return ['role','subject','type','project','repo'].includes(this.ctx.groupby) ? this.ctx.groupby : 'role'; },
      get groupName() { return this.ctx.bucket || ''; },
      get term() { return this.ctx.matchwords || ''; },
      get subjectKey() { return this.ctx.subjectkey || ''; },
      get expanded() { return this.ctx.nearby === '1'; },
      get hint() {
        if (this.mode !== 'connections') return 'Search references, paths and reasons';
        if (this.selected) return 'Filter neighbors';
        if (this.lens === 'subject') return 'Search subjects or shared items';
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
          this.covData = coverageRows(index);
          this.skipped = index.skipped.length ? 'Missing repositories: '+index.skipped.join(', ') : '';
          this.ready = true; this.refresh();
        } catch { this.error = 'The private index could not be read. Check access to web-tools-private.'; }
        finally { this.busy = false; }
      },
      choose(p) {
        if (p.key) return this.pick(p.key);
        this.chooseGroup(p.name);
      },
      pick(key) {
        // The reader may have tapped far down the list, so bring the item's name
        // into view. Look it up first: the redraw can remove the tapped row.
        const picked = this.$root.querySelector('[data-picked]');
        this.query = this.filter = '';
        if (this.mode !== 'connections') {
          window.__app.goMapTab('connections');
          window.__app.setMapCtx({focus:key});
        } else window.__app.setMapCtx({focus:key}, {push:true});
        this.$nextTick(() => picked?.scrollIntoView({block:'center'}));
      },
      resetAll() {
        this.query = this.filter = '';
        this.navigate({focus:'',bucket:'',subjectkey:'',matchwords:'',nearby:''});
      },
      openLinks() { window.__app.goMapTab('links'); },
      turn(step) { this.refresh(this.page+step); if (this.showOverlaps) return this.showResults(); this.$el.scrollIntoView({block:'nearest'}); },
      direction(r) {
        if (!r.first) return '';
        return [r.incoming && number(r.incoming)+' in',r.outgoing && number(r.outgoing)+' out',r.first.field.replace('## ', '')].filter(Boolean).join(' · ');
      },
      ends(r) {
        return [{side:this.unlinked ? 'File' : 'Source', node:r.a, missing:false}].concat(r.b ? [{side:this.unlinked ? 'Folder README' : 'Target',node:r.b,missing:r.resolution==='missing'}] : []);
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
        if (this.showOverlaps) return this.refreshOverlaps(q,page);
        const take = (list,size,label) => {
          this.heading = number(list.length) + ' ' + label;
          this.pages = Math.ceil(list.length/size);
          this.page = Math.max(0, Math.min(page, this.pages-1));
          const slice = list.slice(this.page*size,(this.page+1)*size);
          if (this.mode === 'connections') this.neighbors = slice;
          else this.rows = slice;
          return slice;
        };
        // A picked segment goes when the menu turns to the other half of the list.
        if (this.covPick && this.covPick.endsWith('|missing') === this.unlinked) this.covPick = '';
        const picked = this.mode === 'coverage' && !!this.covPick;
        if (this.mode === 'coverage' && this.unlinked) {
          take(index.isolated.filter(n => n.text.includes(q) && (!picked || this.covHolds(n))).map(a => ({i:a.id,a,b:a.folder})),25,'unlinked files'+(picked ? this.covWords : ''));
          return;
        }
        if (this.mode === 'links' && !focus && this.lens==='subject') {
          const pair = index.overlap.subjects.get(this.subjectKey)?.pairs.find(p =>
            p.a.key===this.groupName || p.b.key===this.groupName);
          const paths = new Set(pair?.items.map(i => i.node.key));
          if (pair) {
            const rows = index.edges.filter(e => e.field==='thread manifest link' && e.resolution!=='missing' &&
              (e.a.key===this.subjectKey || e.a.key===this.groupName) && paths.has(e.b.key) &&
              (!filter || String(e.tier)===filter || e.resolution===filter) &&
              (!q || e.a.text.includes(q) || e.b.text.includes(q) || e.field.toLowerCase().includes(q)));
            take(rows,25,'thread links for shared items, including repeated citations');
            return;
          }
        }
        if (this.mode !== 'connections') {
          const coverage = this.mode === 'coverage';
          const all = coverage ? index.missing : index.edges;
          const rows = all.filter(e => (!picked || this.covHolds(e.a,'missing')) && (coverage || (focus ? e.a===focus || e.b===focus :
            !scope.active || scope.members.has(e.a) || scope.members.has(e.b)) &&
            (!filter || String(e.tier)===filter || e.resolution===filter)) &&
            (!q || e.a.text.includes(q) || e.b.text.includes(q) || (e.field+' '+e.why).toLowerCase().includes(q)));
          take(rows,25,coverage ? 'unresolved references'+(picked ? this.covWords : '') : 'references');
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
        this.svg = diagram(dots,chords,!!focus || scope.active);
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