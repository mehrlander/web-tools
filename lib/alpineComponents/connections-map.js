// connections-map.js: the Map's Connections tab, from one private snapshot.
// Keep the index outside Alpine. Only the displayed page needs observation.
document.addEventListener('alpine:init', () => {
  const path = 'state/connected-web/explore.json';
  const number = n => n.toLocaleString('en-US');
  const { mapChip, mapChipOn, mapChipOff, mapPillStrip } = window.MapUi;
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
      <div class="min-w-0 py-1" data-connections :class="mode==='coverage' && 'grid gap-x-8 gap-y-4 grid-cols-1 @4xl:grid-cols-[minmax(20rem,2fr)_minmax(0,3fr)]'">
        <template x-if="mode==='coverage'">
          <div class="min-w-0 self-start @4xl:sticky @4xl:top-2" data-diagram="map-coverage-repos" data-pattern="figure" data-at="diagram-map-coverage-repos" x-html="coverageHtml" @click="coverageTap($event)"></div>
        </template>
        <div class="min-w-0">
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
        <div class="flex flex-wrap gap-2 items-center mb-3 min-w-0" data-slot="frame:toolbar">
          <input type="search" data-find-input class="input input-sm text-base input-bordered min-w-0 flex-1 max-w-xl" aria-label="Search connections"
                 :placeholder="hint" x-model="query" @keydown.escape="query=''">
          <button type="button" x-show="mode==='connections' && !selected && query.trim()" class="btn btn-sm btn-primary" @click="mapTerm()" data-title-tip="Group all matching names and addresses. Separate alternatives with |.">Map matches</button>
          <select class="select select-sm select-bordered w-auto max-w-[45%]" x-show="mode==='links'" x-model="filter" aria-label="Filter references">
            <template x-for="f in filters" :key="f[0]"><option :value="f[0]" x-text="f[1]"></option></template>
          </select>
          <button type="button" class="btn btn-sm btn-ghost shrink-0" x-show="mode!=='coverage' && ((groupName && !selected && !showOverlaps) || query || filter || record)" @click="resetAll()"><i class="ph ph-arrow-counter-clockwise"></i>All</button>
          <div x-show="mode==='coverage'" class="flex flex-wrap gap-1.5 max-sm:order-first max-sm:w-full" data-slot="toolbar:filter">
            <template x-for="f in covFilters" :key="f.k">
              <button type="button" :data-cov-filter="f.k || 'missing'" class="${mapChip}" :class="filter===f.k ? '${mapChipOn}' : '${mapChipOff}'" :aria-pressed="String(filter===f.k)" @click="filter=f.k">
                <span x-text="f.name"></span><span class="tabular-nums" x-text="number(f.n)"></span></button>
            </template>
          </div>
        </div>
        <div x-show="mode==='links' && records.length>1" class="${mapPillStrip} gap-1.5 mb-3" data-slot="toolbar:filter" aria-label="Where the link is recorded">
          <template x-for="r in records" :key="r.k">
            <button type="button" :data-record="r.k" class="${mapChip}" :class="record===r.k ? '${mapChipOn}' : '${mapChipOff}'" :aria-pressed="String(record===r.k)" @click="record=record===r.k?'':r.k; refresh()">
              <span x-text="r.name"></span><span class="tabular-nums" x-text="number(r.n)"></span></button>
          </template>
        </div>
        <p class="text-warning mb-3" x-show="mode==='coverage' && skipped" x-text="skipped"></p>
        <p x-show="absent" class="text-warning mb-3">The requested item is absent from the current index.</p>
        <div x-show="selected && mode !== 'coverage'" class="mb-3 flex gap-2 items-start min-w-0">
          <div class="grow min-w-0">
            <h2 data-picked class="font-semibold text-lg leading-tight break-words" x-text="selected?.name"></h2>
            <p class="text-xs text-base-content/60 break-all" x-text="selected?.key"></p>
            <p class="text-sm mt-1" x-text="selected ? selected.type+' · '+selected.role : ''"></p>
            <template x-for="t in memberships" :key="t.key"><button type="button" class="btn btn-xs mt-1 mr-1" @click="chooseSubject(t.key)" x-text="t.name"></button></template>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" @click="navigate({focus:''})" x-text="mode==='links' ? 'All links' : 'Overview'"></button>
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
                    <span class="block text-sm mt-1 break-words" x-show="r.first?.why" x-text="whyWords(r.first?.why)"></span>
                  </span>
                  <span class="font-mono text-xs text-base-content/60" x-text="number(r.node.count)" x-show="!r.first"></span>
                </button>
              </template>
            </div>
          </div>
        </template>
        <template x-if="mode!=='connections'">
          <section class="min-w-0" data-at="connection-links">
            <div class="flex items-center gap-2 mb-2 min-w-0"><h2 class="font-semibold text-sm" x-text="heading"></h2>
              <button type="button" class="btn btn-xs btn-ghost" x-show="mode==='coverage' && covPick" @click="covPick=''; refresh()"><i class="ph ph-x" aria-hidden="true"></i>All repositories</button></div>
            <template x-if="mode==='coverage' && !unlinked">
              <div>
                <template x-for="t in targets" :key="t.node.id">
                  <div class="py-3 border-t border-base-300 text-sm min-w-0" data-target>
                    <div class="flex items-baseline gap-2 min-w-0">
                      <span class="min-w-0 grow"><span class="font-medium break-words" x-text="t.node.name"></span>
                        <span class="break-all text-xs text-base-content/60 block" x-text="t.node.key"></span></span>
                      <span class="shrink-0 tabular-nums text-base-content/70" x-text="number(t.refs.length)+(t.refs.length===1 ? ' reference' : ' references')"></span>
                    </div>
                    <template x-for="e in (openTarget===t.node.id ? sources(t) : sources(t).slice(0,3))" :key="e.i">
                      <button type="button" data-end="Source" class="w-full mt-1.5 pl-3 border-l-2 border-base-300 flex items-start gap-2 text-left cursor-pointer hover:text-primary" @click="pick(e.a.key)">
                        <span class="min-w-0 grow break-words"><span x-text="e.a.name"></span> <span class="text-base-content/60 tabular-nums" x-show="e.n>1" x-text="'×'+number(e.n)"></span>
                          <span class="block text-xs text-base-content/60 break-words" x-text="fieldWords(e.field)+(e.why ? ' · '+whyWords(e.why) : '')"></span></span>
                        <i class="ph ph-graph text-base mt-0.5 shrink-0" aria-hidden="true"></i><span class="sr-only">Show in Graph</span>
                      </button>
                    </template>
                    <button type="button" class="btn btn-xs btn-ghost mt-1" x-show="sources(t).length>3" @click="openTarget=openTarget===t.node.id ? null : t.node.id"
                            x-text="openTarget===t.node.id ? 'Show 3' : 'Show all '+sources(t).length"></button>
                  </div>
                </template>
              </div>
            </template>
            <template x-if="mode!=='coverage' || unlinked">
              <div>
                <div class="hidden gap-3 text-xs font-semibold uppercase tracking-wide text-base-content/55 py-2" :class="gridClass && '@2xl:grid '+gridClass">
                  <template x-for="h in heads" :key="h"><span x-text="h"></span></template>
                </div>
                <template x-for="r in rows" :key="r.i">
                  <div class="grid gap-2 py-3 border-t border-base-300 text-sm min-w-0" :class="gridClass">
                    <template x-for="end in ends(r)" :key="end.side">
                      <div class="min-w-0">
                        <span class="text-xs text-base-content/60" :class="!(focused || unlinked) && '@2xl:hidden'" x-show="!unlinked || r.b" x-text="end.side"></span>
                        <button @click="pick(end.node.key)" :data-end="end.side" :disabled="!!end.missing" type="button" class="w-full text-left flex items-start gap-2 font-medium cursor-pointer hover:text-primary disabled:text-base-content/75 disabled:cursor-default">
                          <span class="min-w-0 break-words" x-text="end.node.name"></span><i x-show="!end.missing" class="ph ph-graph text-base mt-0.5 shrink-0 font-normal" aria-hidden="true"></i><span x-show="!end.missing" class="sr-only">Show in Graph</span></button>
                        <div class="break-all text-xs text-base-content/60" x-text="end.node.key"></div>
                      </div>
                    </template>
                    <div x-show="!unlinked" class="min-w-0 break-words">
                      <span x-text="fieldWords(r.field)"></span> <span class="badge badge-sm" x-show="stateWords[r.resolution]" :class="r.resolution==='missing' && 'badge-warning'" x-text="stateWords[r.resolution]"></span>
                      <div class="text-base-content/75 mt-1" x-show="r.why" x-text="whyWords(r.why)"></div>
                    </div>
                  </div>
                </template>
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
      </div>
    </template>`;
  // Coverage's opening diagram: a bar per repository the index read, as long
  // as its files of the kinds the index checks for isolation against the
  // longest: the linked, then the unlinked by kind, JSON last and pale since
  // most of it is written by scripts. Its unresolved references are a count on
  // the name's line, since they are references and the bar is files.
  const KINDS = [['file:md','Markdown','bg-violet-400'],['file:script','Scripts','bg-teal-500'],
    ['file:html','HTML','bg-fuchsia-400'],['file:csv','CSV','bg-lime-500'],['','Other records','bg-base-content/35'],['file:json','JSON','bg-base-300']];
  const kindOf = n => KINDS.some(k => k[0] === n.kind) ? n.kind : '';
  // The sources that are no repository's file, such as notes and finds.
  const APART = '*';
  const homeOf = (n,refs) => { const repo = n.key.split(':')[0]; return repo in refs ? repo : APART; };
  function coverageRows(index) {
    const alone = new Set(index.isolated), checked = new Set(index.isolated.map(n => n.kind));
    const by = new Map(Object.keys(index.refs).map(repo => [repo,{repo,files:0,linked:0,kinds:{},missing:0}]));
    for (const n of index.nodes) {
      const r = by.get(homeOf(n,index.refs));
      if (!r || !checked.has(n.kind)) continue;
      // An address only an unresolved reference names is no file.
      if (!alone.has(n) && !n.count) continue;
      r.files++;
      if (alone.has(n)) r.kinds[kindOf(n)] = (r.kinds[kindOf(n)] || 0) + 1; else r.linked++;
    }
    const apart = {repo:APART,missing:0,types:new Set()};
    for (const e of index.missing) { const r = by.get(homeOf(e.a,index.refs)) || apart; r.missing++; r.types?.add(e.a.type); }
    apart.name = [...apart.types].sort().join(' and ');
    return {rows:[...by.values()].sort((a,b) => b.files-a.files),apart};
  }
  function coverageMarkup({rows,apart}, pick, refs) {
    const esc = window.esc, files = Math.max(1,...rows.map(r => r.files)), sum = f => rows.reduce((n,r) => n+(f(r) || 0),0);
    const used = KINDS.filter(([k]) => rows.some(r => r.kinds[k])), on = at => pick===at ? ' ring-2 ring-[var(--color-primary)]' : '';
    const seg = (r,part,n,tone,name) => n ? '<button type="button" data-cov="'+esc(r.repo+'|'+part)+'" aria-pressed="'+(pick===r.repo+'|'+part)+'" aria-label="'+esc(r.repo+', '+name+', '+number(n))+'" class="h-full min-w-[3px] rounded-[1px] cursor-pointer hover:opacity-75 '+tone+on(r.repo+'|'+part)+`" style="flex:${n} 1 0"></button>` : '';
    const key = (tone,name,n) => '<span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 rounded-sm '+tone+'"></span>'+name+' <span class="tabular-nums text-base-content/60">'+number(n)+'</span></span>';
    const gaps = r => r.missing ? '<button type="button" data-cov="'+esc(r.repo+'|missing')+'" aria-pressed="'+(pick===r.repo+'|missing')+'" class="ml-auto rounded px-1 whitespace-nowrap tabular-nums text-error underline underline-offset-2 cursor-pointer hover:bg-error/10'+on(r.repo+'|missing')+'">'+number(r.missing)+' unresolved</button>' : '';
    const when = repo => { const at = refs.find(x => x.repo===repo); return at ? '<a class="link link-hover text-base-content/60 whitespace-nowrap" href="'+esc(at.url)+'" aria-label="'+esc(repo+' as indexed at '+at.sha)+'">'+esc(at.date)+'</a>' : ''; };
    return '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-sm" data-part="legend">'+key('bg-primary/70','Linked files',sum(r => r.linked))+'<span class="text-base-content/60">Unlinked:</span>'+used.map(k => key(k[2],k[1],sum(r => r.kinds[k[0]]))).join('')+'</div>' +
      '<div class="flex flex-col gap-3" role="group" aria-label="Linked and unlinked files, and unresolved references, by repository">'+rows.map(r =>
        '<div class="min-w-0"><div class="flex flex-wrap items-baseline gap-x-2 text-sm"><span class="font-medium">'+esc(r.repo)+'</span>'+when(r.repo)+gaps(r)+'</div>' +
        `<div class="flex h-5 mt-1 min-w-0"><span class="flex h-full gap-px min-w-0" style="width:${(r.files/files*100).toFixed(2)}%">`+(r.linked ? `<span class="h-full min-w-[3px] rounded-[1px] bg-primary/70" style="flex:${r.linked} 1 0"></span>` : '')+used.map(k => seg(r,k[0]||'other',r.kinds[k[0]],k[2],'unlinked '+k[1])).join('')+'</span></div>' +
        '<div class="text-sm tabular-nums text-base-content/70">'+number(r.linked)+' linked, '+number(r.files-r.linked)+' unlinked</div></div>').join('') +
      (apart.missing ? '<div class="flex items-baseline gap-2 text-sm"><span class="font-medium">'+esc(apart.name)+'</span>'+gaps(apart)+'</div>' : '')+'</div>';
  }
  // The builder names a link by the record that states it and the place in it:
  // "registry harness.callers", "code-map loads", "inquiry ## Related". The
  // first word sorts the links; the rest is read out in words.
  const recordOf = field => field.split(' ')[0];
  const words = t => t.replace('## ','').replace(/[-_.]/g,' ').trim();
  const capital = t => t.charAt(0).toUpperCase() + t.slice(1);
  // A user call names an inquiry's clause by its number alone.
  const whyWords = w => /^\d+$/.test(w || '') ? 'Clause ' + w : w || '';
  const fieldWords = field => { const [head,...rest] = field.split(' ');
    return head === 'Markdown' ? field : capital(words(head))+': '+words(rest.join(' ')); };
  const STATES = { missing:'Unresolved', moved:'Moved', elsewhere:'Found in another repo' };
  Alpine.data('connectionsMap', () => {
    let index, layout, scope, scopeId, lastScope, lastLens, partition;
    return {
      signed: !!window.__app?.hasToken?.(), ready:false, busy:false, error:'',
      query:'', filter:'', record:'', records:[], targets:[], openTarget:null, covFilters:[], stateWords:STATES, fieldWords, whyWords,
      // A target's references, one line for each source that says the same thing, with how many times.
      sources(t){ const by=new Map(); for (const e of t.refs) { const k=[e.a.key,e.field,e.why].join('|'); by.has(k) ? by.get(k).n++ : by.set(k,{...e,n:1}); } return [...by.values()]; },
      subjects:[], options:[], memberships:[], scopeName:'', scopeDetail:'', summary:'', threadUrl:'', selected:null, address:'', absent:false,
      page:0, pages:0, svg:'', dots:[], neighbors:[], rows:[], heading:'', hub:'', unit:'', legend:'',
      refs:[], skipped:'', number,
      covData:null, covPick:'',
      get mode() { return window.__app.mapTab; },
      get focusKey() { return window.__app.mapCtx.focus || ''; },
      get coverageHtml() { return this.covData ? coverageMarkup(this.covData, this.covPick, this.refs) : ''; },
      // A segment narrows the list below to its files, or to the references its
      // repository leaves unresolved; the same segment again lets it go.
      coverageTap(e) {
        const at = e.target.closest?.('[data-cov]')?.getAttribute('data-cov');
        if (!at) return;
        this.query = '';
        this.covPick = at === this.covPick ? '' : at;
        const filter = !this.covPick || at.endsWith('|missing') ? '' : 'unlinked';
        if (filter !== this.filter) this.filter = filter; else this.refresh();
      },
      covHolds(n, part) {
        const [repo, own] = this.covPick.split('|');
        return homeOf(n,index.refs) === repo && (part === 'missing' ? own === part : (kindOf(n) || 'other') === own);
      },
      get covWords() {
        if (!this.covPick) return '';
        const [repo, part] = this.covPick.split('|');
        return ' in ' + (repo === APART ? this.covData.apart.name : repo) + (part === 'missing' ? '' : ', ' + (KINDS.find(k => (k[0] || 'other') === part)?.[1] || part));
      },
      get focused() { return this.mode === 'links' && !!this.selected; },
      get heads() { return this.unlinked ? [] : this.focused ? ['Linked item','Recorded as'] : ['From','To','Recorded as']; },
      get gridClass() { return this.unlinked ? '' : this.focused ? '@2xl:grid-cols-[1.4fr_1fr]' : '@2xl:grid-cols-[1fr_1fr_1.1fr]'; },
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
        this.query = this.filter = this.record = '';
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
        return [['','All links'],['2','Links in text'],['1','Links in data fields'],...Object.entries(STATES)];
      },
      init() {
        this.$el.innerHTML = tpl;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.$watch('context', () => { this.filter = this.query = this.record = ''; this.refresh(); });
        for (const k of ['query','filter']) this.$watch(k, () => this.refresh());
        if (this.signed) this.load();
      },
      async load() {
        this.busy = true; this.error = '';
        let step = 'read';
        try {
          if (!window.ConnectionIndex) await window.gh.load('kits/connection-index.js');
          const repo = window.__app.REGISTRY_REPO || 'mehrlander/web-tools-private';
          const gh = new window.GH({ token: window.TOKEN, repo, ref: 'main' });
          const text = await gh.rawText(path);
          step = 'parse';
          index = window.ConnectionIndex.read(JSON.parse(text));
          step = 'draw';
          this.subjects = index.threads.map(({key,name}) => ({key,name})).sort((a,b) => a.name.localeCompare(b.name));
          this.refs = Object.entries(index.refs).map(([repo,sha]) => ({ repo, sha,
            date:new Date(+index.dates[repo]*1000).toLocaleDateString(),
            url:window.RepoAddress.github.commit('mehrlander/' + repo, sha) }));
          this.covData = coverageRows(index);
          this.skipped = index.skipped.length ? 'Not indexed: '+index.skipped.join(', ') : '';
          this.ready = true; this.refresh();
        } catch (e) {
          console.error(e);
          const why = [401,403,404].includes(e?.status) ? 'GitHub refused the saved token ('+e.status+'). Check its access to web-tools-private.' : e?.message || String(e);
          this.error = { read:'The connections index could not be read. ', parse:'The connections index was read, and it could not be understood. ', draw:'The connections index was read, and the view could not draw it. ' }[step] + why;
        }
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
        if (this.unlinked) return [{side:'File',node:r.a}].concat(r.b ? [{side:'Folder README',node:r.b}] : []);
        const both = [{side:this.focused ? 'Linked from' : 'From',node:r.a},{side:this.focused ? 'Links to' : 'To',node:r.b,missing:r.resolution==='missing'}];
        return this.focused ? [both[r.a===index.byKey.get(this.focusKey) ? 1 : 0]] : both;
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
        if (this.mode === 'coverage') {
          // Each choice counts its own whole list, so neither hides the other's size.
          this.covFilters = [{k:'',name:'Unresolved references',n:index.missing.length},{k:'unlinked',name:'Unlinked files',n:index.isolated.length}];
        }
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
          const says = e => !q || e.a.text.includes(q) || e.b.text.includes(q) || (e.field+' '+fieldWords(e.field)+' '+e.why).toLowerCase().includes(q);
          if (this.mode === 'coverage') {
            // One entry a missing target, the most cited first, its sources under it.
            const by = new Map();
            for (const e of index.missing) if ((!picked || this.covHolds(e.a,'missing')) && says(e)) by.get(e.b)?.push(e) || by.set(e.b,[e]);
            const list = [...by].map(([node,refs]) => ({node,refs})).sort((a,b) => b.refs.length-a.refs.length || a.node.key.localeCompare(b.node.key));
            this.targets = take(list,25,list.length===1 ? 'missing target' : 'missing targets');
            this.heading += ', '+number(list.reduce((n,t) => n+t.refs.length,0))+' references'+(picked ? this.covWords : '');
            return;
          }
          const held = index.edges.filter(e => (focus ? e.a===focus || e.b===focus : !scope.active || scope.members.has(e.a) || scope.members.has(e.b)) &&
            (!filter || String(e.tier)===filter || e.resolution===filter) && says(e));
          const count = new Map();
          for (const e of held) count.set(recordOf(e.field),(count.get(recordOf(e.field)) || 0)+1);
          if (this.record && !count.has(this.record)) count.set(this.record,0);
          this.records = [...count].map(([k,n]) => ({k,n,name:capital(words(k))})).sort((a,b) => b.n-a.n || a.k.localeCompare(b.k));
          const list = this.record ? held.filter(e => recordOf(e.field)===this.record) : held;
          take(list,25,list.length===1 ? 'link' : 'links');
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