// connections-map.js: the Map's Connections tab, from one private snapshot.
// Keep the index outside Alpine. Only the displayed page needs observation.
document.addEventListener('alpine:init', () => {
  const path = 'state/connected-web/explore.json';
  const number = n => n.toLocaleString('en-US');
  const { mapChip, mapChipOn, mapChipOff, mapPillStrip } = window.MapUi;
  const LENSES = ['program','items','subject','type','project','repo','role'];
  const DONE = ['closed','dropped'];
  // The Most linked table's columns: the ten types that hold the most linked ends.
  const COLUMNS = ['Markdown','Scripts','Inquiries','Tables','Notes','Registry rows','Pull requests','Web links','HTML','Sessions'];
  // A cell's shade: its share of the fullest cell, on a square root so that a
  // small count still shows. The count itself is printed in the cell.
  const shade = share => share ? 'background:color-mix(in oklab,var(--color-primary) '+Math.round(8+Math.sqrt(share)*47)+'%,transparent)' : '';
  // How an item is called in a list: its own name, with its folder where
  // another row of the same list has the same one.
  function called(nodes) {
    const plain = n => n.kind === 'session' ? 'Session '+n.key.slice(-6) :
      /:programs\/[\w-]+\/README\.md$/.test(n.key) ? n.name+' charter' : n.name;
    const seen = {};
    for (const n of nodes) seen[plain(n)] = (seen[plain(n)] || 0) + 1;
    return n => {
      const folder = seen[plain(n)] > 1 && n.key.match(/([^/:]+)\/[^/]+$/)?.[1];
      return folder ? folder+'/'+plain(n) : plain(n);
    };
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
      <span x-text="error"></span>
      <button type="button" x-show="denied" class="btn btn-sm btn-primary" @click="window.__app.goHere()">Change the token</button>
      <button type="button" class="btn btn-sm" @click="load()">Retry</button>
    </div>
    <template x-if="ready">
      <div class="min-w-0 py-1" data-connections :class="mode==='coverage' && 'grid gap-x-8 gap-y-4 grid-cols-1 @4xl:grid-cols-[minmax(20rem,2fr)_minmax(0,3fr)]'">
        <template x-if="mode==='coverage'">
          <div class="min-w-0 self-start @4xl:sticky @4xl:top-2" data-diagram="map-coverage-repos" data-pattern="figure" data-at="diagram-map-coverage-repos" x-html="coverageHtml" @click="coverageTap($event)"></div>
        </template>
        <div class="min-w-0">
        <div x-show="mode==='connections' && !selected" class="flex flex-wrap items-center gap-2 mb-2">
          <label class="flex gap-2 items-center text-sm">
            <span>View by</span>
            <select class="select select-sm select-bordered w-36" aria-label="View by" :value="lens" @change="changeLens($event.target.value)">
              <option value="program">Program</option><option value="items">Most linked</option><option value="subject">Home threads</option>
              <option value="type">Type</option><option value="project">Project</option><option value="repo">Repository</option>
              <template x-if="lens==='role'"><option value="role" selected>Role (legacy)</option></template>
            </select>
          </label>
          <select aria-label="Choose a Home thread" class="select select-sm select-bordered min-w-0 flex-1 max-w-sm" @change="lens==='subject' ? compare($event.target.value) : chooseSubject($event.target.value)">
            <option value="" :selected="!subjectKey && !term" x-text="lens==='subject' ? 'All Home threads' : 'Any Home thread'"></option>
            <template x-if="term"><option value="match" selected x-text="term"></option></template>
            <template x-for="t in subjects" :key="t.key"><option :value="t.key" :selected="subjectKey===t.key" x-text="t.name"></option></template>
          </select>
          <select x-show="grouped && options.length>10 && !scopeName" aria-label="Choose a group" class="select select-sm select-bordered min-w-0 max-w-full w-48" @change="chooseGroup($event.target.value)">
            <option value="" :selected="!groupName">All groups</option>
            <template x-for="o in options" :key="o.name"><option :value="o.name" :selected="groupName===o.name" x-text="o.name+' ('+number(o.count)+')'"></option></template>
          </select>
        </div>
        <div class="mb-3 rounded-lg border border-base-300 p-3 text-sm" x-show="scopeName && !selected && mode!=='coverage' && lens!=='subject'" data-subject-card>
          <div class="flex flex-wrap gap-2 items-center">
            <strong class="text-base break-words min-w-0" x-text="scopeName"></strong>
            <a class="link link-primary" x-show="threadUrl" :href="threadUrl">Open thread</a>
            <button class="btn btn-ghost btn-xs ml-auto" type="button" @click="chooseSubject('')" x-text="term ? 'Clear search' : 'Clear thread'"></button>
          </div>
          <p class="mt-1 break-words" x-show="summary" x-text="summary"></p>
          <div class="flex flex-wrap gap-x-4 gap-y-1 items-center mt-1">
            <span class="text-base-content/70" x-text="scopeDetail"></span>
            <label class="inline-flex items-center gap-2 cursor-pointer"><input type="checkbox" class="checkbox checkbox-xs" :checked="expanded" @change="navigate({nearby:expanded?'':'1',bucket:''})">Include one step away</label>
          </div>
          <div x-show="mode==='connections' && grouped" class="scroll-strip flex items-center gap-1 mt-2 overflow-x-auto pb-1">
            <template x-for="o in options" :key="o.name">
              <button type="button" @click="chooseGroup(o.name)" :aria-pressed="groupName===o.name"
                class="btn btn-xs shrink-0" :class="groupName===o.name ? 'btn-primary' : 'btn-soft'">
                <span class="size-2 rounded-full" :style="'background:'+o.color"></span>
                <span x-text="o.name"></span><span x-text="number(o.count)"></span>
              </button>
            </template>
            <p x-show="!options.length" class="text-base-content/70" x-text="lens==='project' ? 'No matching project paths. Try grouping by repository.' : 'No items in this grouping.'"></p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2 items-center mb-3 min-w-0" data-slot="frame:toolbar">
          <input type="search" data-find-input class="input input-sm text-base input-bordered min-w-0 flex-1 max-w-xl" aria-label="Search connections"
                 :placeholder="hint" x-model="query" @keydown.escape="query=''">
          <button type="button" x-show="mode==='connections' && !selected && query.trim()" class="btn btn-sm btn-primary" @click="mapTerm()" data-title-tip="Group all matching names and addresses. Separate alternatives with |.">Map matches</button>
          <select class="select select-sm select-bordered w-auto max-w-[45%]" x-show="mode==='links'" x-model="filter" aria-label="Filter references">
            <template x-for="f in filters" :key="f[0]"><option :value="f[0]" x-text="f[1]"></option></template>
          </select>
          <button type="button" class="btn btn-sm btn-ghost shrink-0" x-show="mode!=='coverage' && ((groupName && !selected && !showOverlaps && !showWall) || query || filter || record)" @click="resetAll()"><i class="ph ph-arrow-counter-clockwise"></i>All</button>
          <div x-show="mode==='coverage'" class="flex flex-wrap gap-1.5 max-sm:order-first max-sm:w-full" data-slot="toolbar:filter">
            <template x-for="f in covFilters" :key="f.k">
              <button type="button" :data-cov-filter="f.k || 'missing'" class="${mapChip}" :class="filter===f.k ? '${mapChipOn}' : '${mapChipOff}'" :aria-pressed="String(filter===f.k)" @click="filter=f.k">
                <span x-text="f.name"></span><span class="tabular-nums" x-text="number(f.n)"></span></button>
            </template>
          </div>
        </div>
        <div x-show="mode==='links' && records.length>1" class="${mapPillStrip} items-center gap-1.5 mb-3" data-slot="toolbar:filter" aria-label="Where the link is recorded">
          <span class="shrink-0 pr-1 text-sm text-base-content/60">Recorded as</span>
          <template x-for="r in records" :key="r.k">
            <button type="button" :data-record="r.k" class="${mapChip}" :class="record===r.k ? '${mapChipOn}' : '${mapChipOff}'" :aria-pressed="String(record===r.k)" @click="record=record===r.k?'':r.k; refresh()">
              <span x-text="r.name"></span><span class="tabular-nums" x-text="number(r.n)"></span></button>
          </template>
        </div>
        <p class="text-warning mb-3" x-show="mode==='coverage' && skipped" x-text="skipped"></p>
        <p x-show="absent" class="text-warning mb-3">The requested item is absent from the current index.</p>
        <div x-show="selected && mode === 'links'" class="mb-3 flex gap-2 items-start min-w-0">
          <div class="grow min-w-0">
            <h2 class="font-semibold text-lg leading-tight break-words" x-text="selected?.name"></h2>
            <p class="text-xs text-base-content/60 break-all" x-text="selected?.key"></p>
            <p class="text-sm mt-1" x-text="selected?.type"></p>
            <template x-for="t in memberships" :key="t.key"><button type="button" class="btn btn-xs mt-1 mr-1" @click="chooseSubject(t.key)" x-text="t.name"></button></template>
          </div>
          <a x-show="address" :href="address" rel="noreferrer" class="btn btn-sm btn-outline shrink-0">Open <i aria-hidden="true" class="ph ph-arrow-up-right"></i></a>
        </div>
        <template x-if="showOverlaps">
          <section data-shown="content" data-at="subject-overlap" class="grid gap-4 min-w-0 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)]">
            <div class="min-w-0">
              <div class="flex items-baseline justify-between gap-2 flex-wrap mb-2">
                <h2 class="font-semibold text-base" x-text="networkTotals"></h2>
                <button x-show="subjectKey || groupName" type="button" class="btn btn-xs btn-ghost text-primary" @click="compare()">Show all</button>
              </div>
              <p class="text-sm text-base-content/70 mb-2">Each dot is a reading list in Home. Choose a thread to see its connections or a line to see what two threads share.</p>
              <button type="button" x-show="firstSubject && !secondSubject" class="btn btn-sm btn-soft btn-primary w-full mb-2 @4xl:hidden"
                      @click="$el.closest('section').querySelector('[data-overlap-results]').scrollIntoView({block:'center'})"
                      x-text="'See related threads ('+pairCount+') and shared items ('+itemCount+')'"></button>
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
              <p class="mt-2 text-xs text-base-content/70">Thicker lines mean more shared items. Each list includes its own thread page and counts each linked item once.</p>
            </div>
            <div class="min-w-0 scroll-mt-4" :class="secondSubject && 'order-first @4xl:order-last'" data-overlap-results>
              <div x-show="firstSubject" class="pb-2 mb-2 border-b border-base-300">
                <button type="button" class="btn btn-xs btn-ghost mb-1" @click="compare(secondSubject ? subjectKey : '')">
                  <i aria-hidden="true" class="ph ph-arrow-left"></i><span x-text="secondSubject ? 'Related threads' : 'All Home threads'"></span>
                </button>
                <h3 class="text-lg font-semibold leading-tight break-words" x-text="pairTitle"></h3>
                <div class="flex flex-wrap gap-2 mt-2">
                  <button type="button" class="btn btn-xs" @click="chooseSubject(subjectKey)" x-text="secondSubject ? 'Explore first thread' : 'Explore thread'"></button>
                  <button type="button" class="btn btn-xs" x-show="secondSubject" @click="chooseSubject(groupName)">Explore second thread</button>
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
                      <i aria-hidden="true" class="ph ph-caret-right text-base-content/60"></i>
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
        <template x-if="mode==='connections' && selected">
          <section data-shown="content" class="grid gap-x-6 gap-y-4 min-w-0 items-start @5xl:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)_minmax(0,1fr)]" data-at="connection-item">
            <div class="min-w-0 @5xl:order-2 rounded-xl border-2 border-base-300 bg-base-200/40 p-3">
              <button type="button" class="btn btn-xs btn-ghost -ml-1 mb-1" @click="navigate({focus:''})"><i aria-hidden="true" class="ph ph-arrow-left"></i>Back</button>
              <h2 data-picked class="font-semibold text-lg leading-tight break-words"><i class="ph mr-1.5 align-[-0.1em] text-base-content/60" :class="icon(selected.type)" :aria-label="selected.type" :data-title-tip="selected.type"></i><span x-text="selected.name"></span></h2>
              <p class="text-xs text-base-content/60 break-all mt-1" x-text="selected.key"></p>
              <div class="flex flex-wrap gap-1 mt-2" x-show="program || memberships.length">
                <button type="button" x-show="program" class="btn btn-xs" @click="navigate({focus:'',groupby:'',bucket:program?.name,subjectkey:'',matchwords:'',nearby:''})"><img x-show="program?.img" :src="program?.img" alt="" class="size-3.5"><span x-text="program?.label"></span></button>
                <template x-for="t in memberships" :key="t.key"><button type="button" class="btn btn-xs h-auto py-1" @click="chooseSubject(t.key)"><i aria-hidden="true" class="ph" :class="icon('Threads')"></i><span x-text="t.name"></span></button></template>
              </div>
              <div class="flex flex-wrap gap-2 mt-3">
                <a x-show="address" :href="address" rel="noreferrer" class="btn btn-sm btn-primary">Open <i aria-hidden="true" class="ph ph-arrow-square-out"></i></a>
                <button type="button" @click="openLinks()" class="btn btn-sm" x-text="'All '+number(selected.count)+' references'"></button>
              </div>
              <p class="flex flex-wrap items-center gap-x-3 text-sm mt-3 pt-3 border-t border-base-300"><strong class="font-semibold" x-text="number(selected.linked)+(selected.linked===1 ? ' linked item' : ' linked items')"></strong>
                <span x-show="bothWays" class="inline-flex items-center gap-1"><i aria-hidden="true" class="ph ph-arrows-left-right"></i><span x-text="number(bothWays)+' both ways'"></span></span></p>
              <div class="flex flex-wrap gap-1 mt-2">
                <template x-for="t in itemTypes" :key="t.name">
                  <button type="button" class="btn btn-xs" :class="itemType===t.name ? 'btn-primary' : 'btn-soft'" :aria-pressed="String(itemType===t.name)" @click="itemType = itemType===t.name ? '' : t.name; refresh()">
                    <i aria-hidden="true" class="ph" :class="icon(t.name)"></i><span x-text="t.name"></span><span class="tabular-nums" x-text="number(t.count)"></span></button>
                </template>
              </div>
            </div>
            <template x-for="side in sides" :key="side.id">
              <div class="min-w-0" :class="side.id==='in' ? '@5xl:order-1' : '@5xl:order-3'" :data-side="side.id">
                <h3 class="flex items-center gap-2 pb-2 border-b border-base-300 font-semibold text-sm">
                  <i aria-hidden="true" class="ph" :class="side.id==='in' ? 'ph-sign-in' : 'ph-sign-out'"></i><span class="grow" x-text="side.label"></span><span class="tabular-nums" x-text="number(side.total)"></span></h3>
                <p x-show="!side.total" class="py-3 text-base-content/60">None</p>
                <template x-for="r in side.rows" :key="r.node.id">
                  <button type="button" data-neighbor @click="pick(r.node.key)" @mouseenter="lit={[r.node.key]:true}" @mouseleave="lit={}" class="w-full flex gap-2 items-start py-2 px-1 text-left border-b border-base-200 hover:bg-base-200 cursor-pointer" :class="lit[r.node.key] && 'bg-primary/15'">
                    <i aria-hidden="true" class="ph text-base mt-0.5 shrink-0 text-base-content/60" :class="icon(r.node.type)"></i>
                    <span class="min-w-0 grow">
                      <span class="block text-sm font-medium leading-snug break-words" x-text="r.title"></span>
                      <span class="block text-sm text-base-content/75 break-words line-clamp-2" x-show="r.why" x-text="r.why"></span>
                      <span class="block text-xs text-base-content/60 truncate" x-text="r.node.key"></span>
                    </span>
                    <i x-show="r.both" class="ph ph-arrows-left-right mt-0.5 shrink-0 text-base-content/60" aria-label="Links both ways" data-title-tip="Links both ways"></i>
                    <img x-show="r.program?.img" :src="r.program?.img" :alt="r.program?.label" :data-title-tip="r.program?.label" class="size-4 mt-0.5 shrink-0">
                  </button>
                </template>
                <button type="button" x-show="side.rows.length < side.total" class="btn btn-sm btn-ghost mt-1" @click="more = {...more,[side.id]:true}; refresh()"><i aria-hidden="true" class="ph ph-caret-down"></i><span x-text="'All '+number(side.total)"></span></button>
              </div>
            </template>
          </section>
        </template>
        <template x-if="mode==='connections' && !selected && !showOverlaps">
          <div data-shown="content" class="grid gap-x-8 gap-y-5 min-w-0 items-start" :class="(showWall || grouped) && '@4xl:grid-cols-[minmax(22rem,33rem)_minmax(0,1fr)]'" data-at="connection-groups">
            <div class="min-w-0" x-show="showWall || grouped" data-pattern="figure" data-diagram="map-connections">
              <table class="w-full table-fixed text-sm border-separate border-spacing-0.5">
                <colgroup><col class="w-[7.25rem] @lg:w-40"><col class="w-9 @lg:w-16"><template x-for="c in grid.cols" :key="c.key"><col></template></colgroup>
                <thead><tr><td colspan="2"></td><th :colspan="grid.cols.length" scope="colgroup" class="font-normal text-xs @lg:text-sm text-base-content/70 text-center pb-0.5" x-text="grid.of"></th></tr>
                <tr class="align-bottom text-left">
                  <th scope="col" class="font-semibold pb-1" x-text="grid.what"></th>
                  <th scope="col" class="font-normal text-right pr-1 pb-1 text-base-content/70"><span class="flex justify-end whitespace-nowrap text-xs @lg:text-sm" x-text="grid.unit"></span></th>
                  <template x-for="c in grid.cols" :key="c.key"><th scope="col" class="font-normal pb-1" :aria-label="c.label" :data-title-tip="c.label">
                    <img x-show="c.img" :src="c.img" alt="" class="size-4 mx-auto">
                    <i aria-hidden="true" x-show="!c.img && c.icon" class="ph text-base block text-center" :class="c.icon"></i>
                    <span x-show="!c.img && !c.icon" class="block mx-auto text-xs max-h-28 overflow-hidden [writing-mode:vertical-rl] rotate-180" x-text="c.label"></span></th></template>
                </tr></thead>
                <tbody><template x-for="r in grid.rows" :key="r.key"><tr>
                  <th scope="row" class="font-normal text-left p-0">
                    <button type="button" :data-group="r.key" :disabled="!r.key" :aria-pressed="String(r.on)" @click="chooseGroup(r.key)" class="flex items-center gap-1.5 w-full min-h-8 text-left rounded px-1 enabled:cursor-pointer enabled:hover:text-primary" :class="r.on && 'bg-primary/10 text-primary font-semibold'">
                      <img x-show="r.img" :src="r.img" alt="" class="size-4 shrink-0"><i aria-hidden="true" x-show="!r.img && r.icon" class="ph shrink-0" :class="r.icon"></i>
                      <span class="truncate" x-text="r.label"></span></button>
                    <span x-show="r.holds.length" class="flex gap-1 px-1 text-base-content/55"><template x-for="t in r.holds" :key="t"><i class="ph" :class="icon(t)" :data-title-tip="t" :aria-label="t"></i></template></span></th>
                  <td class="text-right tabular-nums pr-1 text-base-content/70" x-text="number(r.count)"></td>
                  <template x-for="c in r.cells" :key="c.key"><td class="p-0 h-8">
                    <button type="button" :disabled="!c.count" :data-cell="c.pair" :aria-pressed="String(c.on)" :aria-label="c.say" @click="tapCell(c, r)" :style="c.style"
                      class="w-full h-8 rounded text-xs @lg:text-sm tabular-nums enabled:cursor-pointer enabled:hover:ring-1 enabled:hover:ring-[var(--color-primary)]" :class="[(c.on || cellAt?.pair===c.pair) && 'ring-2 ring-[var(--color-primary)]', !c.count && 'bg-base-200/40']" x-text="c.count ? c.short : ''"></button></td></template>
                </tr></template></tbody>
              </table>
              <!-- A cell marked by a first touch, named before it opens. -->
              <p x-show="grid.pairs && cellAt" class="mt-2 flex items-center gap-3" data-cell-at><button type="button" class="btn btn-primary btn-soft shrink-0" @click="tapCell(cellAt)">Open</button>
                <span class="min-w-0 text-base" x-text="cellAt?.say"></span></p>
              <p class="mt-2 text-sm text-base-content/70" x-show="grid.foot" x-text="grid.foot"></p>
            </div>
            <template x-if="showWall">
              <div class="min-w-0 scroll-mt-4" data-results>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 min-h-8">
                  <template x-for="p in wall.picked" :key="p.name"><span class="flex items-center gap-1.5 font-semibold text-base"><img x-show="p.img" :src="p.img" alt="" class="size-4"><span x-text="p.label"></span></span></template>
                  <strong class="text-sm" x-text="heading"></strong>
                  <button type="button" x-show="groupName" class="btn btn-xs btn-ghost" @click="chooseGroup('')"><i aria-hidden="true" class="ph ph-x"></i>All programs</button>
                  <a x-show="wall.page" :href="wall.page" class="btn btn-xs">Program page <i aria-hidden="true" class="ph ph-arrow-right"></i></a>
                  <label class="ml-auto inline-flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" class="toggle toggle-xs" :checked="closed" @change="closed=$event.target.checked; refresh()">Closed too</label>
                </div>
                <div class="min-w-0 gap-6" :class="groupName ? '' : '@7xl:columns-3 @5xl:columns-2'" @mouseleave="lit={}">
                  <template x-for="b in wall.blocks" :key="b.name">
                    <section class="mb-4 break-inside-avoid-column" :data-block="b.name">
                      <h3 class="flex items-center gap-1.5 border-b border-base-300 pb-1 text-sm">
                        <img x-show="b.img" :src="b.img" alt="" class="size-4"><button type="button" x-show="!groupName" class="font-semibold cursor-pointer hover:text-primary" @click="chooseGroup(b.name)" x-text="b.label"></button>
                        <span x-show="groupName" class="font-semibold">Inquiries</span>
                        <span class="tabular-nums text-base-content/60" x-text="b.rows.length"></span>
                        <button type="button" x-show="b.charter" @click="pick(b.charter?.key)" class="btn btn-xs btn-ghost"><i aria-hidden="true" class="ph" :class="icon('Programs')"></i>Charter</button>
                        <span class="ml-auto pr-1 text-xs text-base-content/70">Related in</span>
                      </h3>
                      <template x-for="r in b.rows" :key="r.key">
                        <a :href="r.href" :data-inquiry="r.key" @click="if (r.known) { $event.preventDefault(); pick(r.key); }" @mouseenter="lit=r.lit"
                          class="flex items-center gap-2 py-1 px-1 rounded text-sm leading-snug hover:bg-base-200" :class="lit[r.key] && 'bg-primary/15'">
                          <span class="grow min-w-0 break-words" :class="r.done && 'text-base-content/60'" x-text="r.title"></span>
                          <span x-show="r.status!=='open'" class="text-xs text-base-content/60" x-text="r.status"></span>
                          <span class="flex shrink-0 gap-0.5"><template x-for="m in r.marks" :key="m.name"><img :src="m.img" :alt="m.label" :data-title-tip="m.label" class="size-4"></template></span>
                        </a>
                      </template>
                    </section>
                  </template>
                </div>
                <section x-show="wall.pairs.length" class="min-w-0" data-pairs>
                  <h3 x-show="wall.blocks.length" class="border-b border-base-300 pb-1 text-sm font-semibold">Related in other programs <span class="tabular-nums font-normal text-base-content/60" x-text="wall.pairs.length"></span></h3>
                  <template x-for="p in wall.pairs" :key="p.id">
                    <div class="grid gap-x-6 gap-y-1 @2xl:grid-cols-2 py-2 border-b border-base-200" data-pair>
                      <template x-for="e in p.ends" :key="e.key">
                        <button type="button" @click="pick(e.key)" class="min-w-0 text-left flex gap-2 items-start cursor-pointer hover:text-primary">
                          <img x-show="e.img" :src="e.img" :alt="e.label" class="size-4 mt-0.5 shrink-0">
                          <span class="min-w-0"><span class="block text-sm font-medium leading-snug break-words" x-text="e.title"></span>
                          <span x-show="e.why" class="flex gap-1.5 items-start text-sm text-base-content/75"><i aria-hidden="true" class="ph ph-arrow-bend-down-right mt-0.5 shrink-0"></i><img x-show="e.to.img" :src="e.to.img" :alt="'On the '+e.to.label+' inquiry'" :data-title-tip="'On the '+e.to.label+' inquiry'" class="size-4 mt-0.5 shrink-0"><span class="min-w-0 break-words" x-text="'“'+e.why+'”'"></span></span></span></button>
                      </template>
                    </div>
                  </template>
                </section>
              </div>
            </template>
            <template x-if="!showWall">
              <div class="@container min-w-0" data-results>
                <div class="scroll-strip flex gap-1 overflow-x-auto pb-2" x-show="lens==='items' && !scopeName" role="group" aria-label="Type of item">
                  <template x-for="o in options" :key="o.name"><button type="button" class="btn btn-xs shrink-0" :class="groupName===o.name ? 'btn-primary' : 'btn-soft'" :aria-pressed="String(groupName===o.name)" @click="chooseGroup(o.name)">
                    <i aria-hidden="true" class="ph" :class="icon(o.name)"></i><span x-text="o.name"></span><span class="tabular-nums" x-text="number(o.count)"></span></button></template>
                </div>
                <div class="border-b border-base-300 pb-1 grid items-end gap-2 grid-cols-[minmax(0,1fr)_auto] @6xl:grid-cols-[minmax(0,1fr)_4rem_repeat(11,3.9rem)] @6xl:gap-0.5">
                  <strong class="text-sm" x-text="heading"></strong>
                  <span class="text-right text-sm pr-1 leading-tight">Linked with</span>
                  <template x-for="c in columns" :key="c"><span class="hidden @6xl:block text-center text-xs leading-tight text-base-content/70"><i aria-hidden="true" class="ph text-base block" :class="c==='Other' ? 'ph-dots-three' : icon(c)"></i><span x-text="c"></span></span></template>
                </div>
                <p x-show="!neighbors.length" class="py-4 text-base-content/60">No matching items.</p>
                <template x-for="r in neighbors" :key="r.node.id">
                  <div data-neighbor class="border-b border-base-200 py-1.5 grid items-center gap-x-2 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @6xl:grid-cols-[minmax(0,1fr)_4rem_repeat(11,3.9rem)] @6xl:gap-0.5">
                    <button type="button" @click="pick(r.node.key)" class="min-w-0 flex gap-2 items-start text-left cursor-pointer hover:text-primary">
                      <i aria-hidden="true" class="ph text-base mt-0.5 shrink-0 text-base-content/60" :class="icon(r.node.type)" :data-title-tip="r.node.type"></i>
                      <span class="min-w-0"><span class="block font-medium text-sm leading-snug break-words line-clamp-2" x-text="r.title"></span>
                      <span class="block text-xs text-base-content/60 truncate" x-text="r.node.key"></span>
                      <span class="block text-xs truncate" x-show="r.reason" x-text="r.reason"></span></span></button>
                    <span class="text-right text-sm font-semibold tabular-nums pr-1" x-text="number(r.node.linked)"></span>
                    <div class="flex flex-wrap gap-1 col-span-2 pl-6 @6xl:contents">
                      <template x-for="c in r.cells" :key="c.type"><button type="button" :disabled="!c.count" @click="pick(r.node.key,c.type)" :style="c.style" :aria-label="c.count+' '+c.type"
                        class="@6xl:h-8 px-1.5 rounded text-xs @6xl:text-sm tabular-nums enabled:cursor-pointer enabled:hover:ring-1 enabled:hover:ring-[var(--color-primary)] items-center justify-center gap-1" :class="c.count ? 'inline-flex' : 'hidden @6xl:block bg-base-200/40'">
                        <i aria-hidden="true" class="ph @6xl:hidden" :class="c.type==='Other' ? 'ph-dots-three' : icon(c.type)"></i><span x-text="c.count || ''"></span></button></template>
                    </div>
                  </div>
                </template>
              </div>
            </template>
          </div>
        </template>
        <template x-if="mode!=='connections'">
          <section class="min-w-0" data-at="connection-links">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 min-w-0"><h2 class="font-semibold text-sm" x-text="heading"></h2>
              <template x-for="r in mode==='links' ? refs : []" :key="r.repo"><span class="text-sm whitespace-nowrap" data-index-ref><span x-text="r.repo"></span>
                <a class="link link-hover text-base-content/60" :href="r.url" :aria-label="r.repo+' as indexed at '+r.sha" x-text="r.date"></a></span></template>
              <button type="button" class="btn btn-xs btn-ghost" x-show="mode==='coverage' && covPick" @click="covPick=''; refresh()"><i class="ph ph-x" aria-hidden="true"></i>All repositories</button></div>
            <template x-if="mode==='coverage' && !unlinked">
              <div data-shown="content">
                <template x-for="t in targets" :key="t.node.id">
                  <div class="py-3 border-t border-base-300 text-sm min-w-0" data-target>
                    <div class="flex items-baseline gap-2 min-w-0">
                      <span class="min-w-0 grow break-all"><span class="font-medium break-words" x-show="!pathOf(t.node)" x-text="t.node.name"></span>
                        <span class="text-base-content/60" :class="!pathOf(t.node) && 'block text-xs'" x-text="pathOf(t.node) ? pathOf(t.node)[0] : t.node.key"></span><span class="font-semibold" x-show="pathOf(t.node)" x-text="pathOf(t.node)?.[1]"></span></span>
                      <template x-if="sources(t).length>3">
                        <button type="button" class="shrink-0 inline-flex items-center gap-1 tabular-nums text-base-content/70 cursor-pointer hover:text-primary" :aria-expanded="String(openTarget===t.node.id)" data-target-all @click="openTarget=openTarget===t.node.id ? null : t.node.id">
                          <span x-text="number(t.refs.length)+' references'"></span><i class="ph" :class="openTarget===t.node.id ? 'ph-caret-up' : 'ph-caret-down'" aria-hidden="true"></i></button></template>
                      <span x-show="sources(t).length<=3" class="shrink-0 tabular-nums text-base-content/70" x-text="number(t.refs.length)+(t.refs.length===1 ? ' reference' : ' references')"></span>
                    </div>
                    <template x-for="e in (openTarget===t.node.id ? sources(t) : sources(t).slice(0,3))" :key="e.i">
                      <button type="button" data-end="Source" class="w-full mt-1.5 pl-3 border-l-2 border-base-300 flex items-start gap-2 text-left cursor-pointer hover:text-primary" @click="pick(e.a.key)">
                        <span class="min-w-0 grow break-words"><span x-text="e.a.name"></span> <span class="text-base-content/60 tabular-nums" x-show="e.n>1" x-text="'×'+number(e.n)"></span>
                          <template x-for="s in e.said" :key="s"><span class="block text-xs text-base-content/60 break-words" x-text="s"></span></template></span>
                        <i class="ph ph-graph text-base mt-0.5 shrink-0" aria-hidden="true"></i><span class="sr-only">Show in Graph</span>
                      </button>
                    </template>
                  </div>
                </template>
              </div>
            </template>
            <template x-if="mode!=='coverage' || unlinked">
              <div data-shown="content">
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
                      <span x-text="r.field && [r.field, r.also].filter(Boolean).map(fieldWords).join(' · ')"></span> <span class="badge badge-sm" x-show="stateWords[r.resolution]" :class="r.resolution==='missing' && 'badge-warning'" x-text="stateWords[r.resolution]"></span>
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
  // longest: the linked, those something links to before those that only hold
  // links, then the unlinked by kind, JSON last and pale since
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
    const by = new Map(Object.keys(index.refs).map(repo => [repo,{repo,files:0,linked:0,to:0,kinds:{},missing:0}]));
    const reached = new Set(index.edges.filter(e => e.resolution!=='missing' && e.a!==e.b).map(e => e.b));
    for (const n of index.nodes) {
      const r = by.get(homeOf(n,index.refs));
      if (!r || !checked.has(n.kind)) continue;
      // An address only an unresolved reference names is no file.
      if (!alone.has(n) && !n.count) continue;
      r.files++;
      if (alone.has(n)) r.kinds[kindOf(n)] = (r.kinds[kindOf(n)] || 0) + 1; else { r.linked++; if (reached.has(n)) r.to++; }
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
    const key = (tone,name,n) => !n ? '' : '<span class="inline-flex items-center gap-1.5"><span class="inline-block size-2.5 rounded-sm '+tone+'"></span>'+name+' <span class="tabular-nums text-base-content/60">'+number(n)+'</span></span>';
    const gaps = r => r.missing ? '<button type="button" data-cov="'+esc(r.repo+'|missing')+'" aria-pressed="'+(pick===r.repo+'|missing')+'" class="ml-auto rounded px-1 whitespace-nowrap tabular-nums text-error underline underline-offset-2 cursor-pointer hover:bg-error/10'+on(r.repo+'|missing')+'">'+number(r.missing)+' unresolved</button>' : '';
    // The index reads each repository at a commit, whose date stands once in
    // the key and again only on a repository whose date differs.
    const dates = refs.map(r => r.date), day = [...new Set(dates)].sort((a,b) => dates.filter(d => d===b).length-dates.filter(d => d===a).length)[0];
    const name = repo => { const at = refs.find(x => x.repo===repo); return at ? '<a class="font-medium link link-hover" target="_blank" rel="noopener" href="'+esc(at.url)+'" aria-label="'+esc(repo+' as indexed at '+at.sha)+'">'+esc(repo)+'</a>'+(at.date!==day ? '<span class="text-base-content/60 whitespace-nowrap">as of '+esc(at.date)+'</span>' : '') : '<span class="font-medium">'+esc(repo)+'</span>'; };
    const TO = 'bg-primary/80', OUT = 'bg-primary/35', head = t => '<span class="text-base-content/60">'+t+'</span>';
    return '<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-sm" data-part="legend">'+head('Linked:')+key(TO,'Something links to it',sum(r => r.to))+key(OUT,'Only links out',sum(r => r.linked-r.to))+head('Unlinked:')+used.map(k => key(k[2],k[1],sum(r => r.kinds[k[0]]))).join('')+(day ? '<span class="ml-auto text-base-content/60 whitespace-nowrap" data-indexed>As of '+esc(day)+'</span>' : '')+'</div>' +
      '<div class="flex flex-col gap-3" role="group" aria-label="Linked and unlinked files, and unresolved references, by repository">'+rows.map(r =>
        '<div class="min-w-0"><div class="flex flex-wrap items-baseline gap-x-2 text-sm">'+name(r.repo)+'<span class="tabular-nums text-base-content/70">'+number(r.linked)+' of '+number(r.files)+' <span class="max-sm:hidden">files </span>linked</span>'+gaps(r)+'</div>' +
        `<div class="flex h-5 mt-1 min-w-0"><span class="flex h-full gap-px min-w-0" style="width:${(r.files/files*100).toFixed(2)}%">`+[[TO,r.to],[OUT,r.linked-r.to]].map(([tone,n]) => n ? `<span class="h-full min-w-[3px] rounded-[1px] ${tone}" style="flex:${n} 1 0"></span>` : '').join('')+used.map(k => seg(r,k[0]||'other',r.kinds[k[0]],k[2],'unlinked '+k[1])).join('')+'</span></div></div>').join('') +
      (apart.missing ? '<div class="flex items-baseline gap-2 text-sm"><span class="font-medium">'+esc(apart.name)+'</span>'+gaps(apart)+'</div>' : '')+'</div>';
  }
  // The builder names a link by the record that states it and the place in it:
  // "registry harness.callers", "code-map loads", "inquiry ## Related". The
  // first word sorts the links; the rest is read out in words.
  const recordOf = field => field.split(' ')[0];
  // Every place that records a reference: a row the code map and a registry
  // both report counts under each.
  const recordsOf = e => [...new Set([e.field,e.also].filter(Boolean).map(recordOf))];
  const words = t => t.replace('## ','').replace(/[-_.]/g,' ').trim();
  const capital = t => t.charAt(0).toUpperCase() + t.slice(1);
  // A user call names an inquiry's clause by its number alone.
  const whyWords = w => /^\d+$/.test(w || '') ? 'Clause ' + w : w || '';
  const fieldWords = field => { const [head,...rest] = field.split(' ');
    return head === 'Markdown' ? field : capital(words(head))+': '+words(rest.join(' ')); };
  const STATES = { missing:'Unresolved', moved:'Moved', elsewhere:'Found in another repo' };
  Alpine.data('connectionsMap', () => {
    let index, layout, scope, scopeId, lastScope, lastLens, partition, records = null, left = null;
    const scroller = el => { while (el && el.scrollHeight <= el.clientHeight+1 || el && getComputedStyle(el).overflowY === 'visible') el = el.parentElement; return el || document.scrollingElement; };
    return {
      signed: !!window.__app?.hasToken?.(), ready:false, busy:false, error:'',
      query:'', filter:'', record:'', records:[], targets:[], openTarget:null, covFilters:[], stateWords:STATES, fieldWords, whyWords,
      // A target's references by the record that makes them, with how many each
      // makes: a line for each place in the record, its short link texts
      // together on it and each longer text on its own.
      sources(t) {
        const by = new Map();
        for (const e of t.refs) {
          if (!by.has(e.a.key)) by.set(e.a.key,{i:e.i,a:e.a,n:0,fields:new Map()});
          const s = by.get(e.a.key), f = s.fields.get(e.field) || new Set();
          s.n++; s.fields.set(e.field,f); f.add(whyWords(e.why));
        }
        return [...by.values()].map(({fields,...s}) => ({...s,said:[...fields].flatMap(([field,texts]) => {
          const all = [...texts].filter(Boolean), long = all.filter(w => w.length>40), short = all.filter(w => w.length<=40), at = fieldWords(field);
          return [...short.length || !long.length ? [[at,short.join(', ')].filter(Boolean).join(' · ')] : [], ...long.map(w => at+' · '+w)];
        })}));
      },
      // A target named by its path alone, as folder and file name.
      pathOf(n) { return n.key.endsWith(n.name) && n.key !== n.name ? [n.key.slice(0,-n.name.length),n.name] : null; },
      subjects:[], options:[], memberships:[], scopeName:'', scopeDetail:'', summary:'', threadUrl:'', selected:null, address:'', absent:false,
      page:0, pages:0, neighbors:[], rows:[], heading:'', denied:false, columns:[...COLUMNS,'Other'],
      grid:{what:'',of:'',unit:'',cols:[],rows:[],pairs:false,foot:''}, wall:{picked:[],blocks:[],pairs:[],page:''},
      closed:false, lit:{}, program:null, sides:[], bothWays:0, itemTypes:[], itemType:'', more:{},
      stats:[], refs:[], skipped:'', number,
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
        // On one column the list is under the bars, so a pick goes to it.
        const root = this.$root;
        this.$nextTick(() => {
          // The pane alone is moved: a short list would carry the app's own frame.
          const list = root.querySelector('[data-at="connection-links"]'), pane = root.closest('[data-pane="map"]'), top = list?.getBoundingClientRect().top;
          if (this.covPick && pane && top > window.innerHeight*.6) pane.scrollTop += top - pane.getBoundingClientRect().top - (parseFloat(pane.style.scrollPaddingTop) || 8);
        });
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
        const root = this.$root;   // read now: the control tapped may be gone by then, and with it the way to the root
        this.$nextTick(() => {
          const panel = root.querySelector('[data-overlap-results]');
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
        this.networkTotals = number(subjects.size)+' threads · '+number(pairs.length)+' pairs · '+number(shared.length)+' shared items';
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
      // A role's name with no groupby is an address from before Program came first.
      get lens() {
        const {groupby,bucket} = this.ctx;
        if (LENSES.includes(groupby)) return groupby;
        return this.ready && window.ConnectionIndex.roles.includes(bucket) && !(window.__app.sidebarPrograms || []).some(p => p.name === bucket) ? 'role' : 'program';
      },
      // Program and Most linked are lists of records. The others split the linked items into groups.
      get grouped() { return ['type','project','repo','role'].includes(this.lens); },
      // Programs answer for the inquiries alone, so a search or a subject,
      // which reach every item, show the table instead.
      get showWall() { return this.mode === 'connections' && this.lens === 'program' && !this.selected && !this.scopeName && !this.query.trim() && this.hasRecords; },
      hasRecords:false,
      icon(type) { return window.ConnectionIndex.icon(type); },
      get declared() { return (window.__app.sidebarPrograms || []).map(p => p.name+(window.__app.programIconSrc(p) ? '+' : '')).join(); },
      programOf(name) {
        const p = (window.__app.sidebarPrograms || []).find(x => x.name === name);
        return {name, label:p?.label || name || 'No program', img:p ? window.__app.programIconSrc(p) : '', icon:name ? 'ph-flag-banner' : 'ph-empty'};
      },
      get groupName() { return this.ctx.bucket || ''; },
      get term() { return this.ctx.matchwords || ''; },
      get subjectKey() { return this.ctx.subjectkey || ''; },
      get expanded() { return this.ctx.nearby === '1'; },
      get hint() {
        if (this.mode !== 'connections') return 'Search references, paths and reasons';
        if (this.selected) return 'Filter linked items and descriptions';
        if (this.lens === 'subject') return 'Search threads or shared items';
        return 'Find a record or file';
      },
      get place() { return JSON.stringify([this.mode,this.lens,this.subjectKey,this.term,this.expanded,this.groupName]); },
      get context() { return this.place+this.focusKey; },
      navigate(params) {
        this.cellAt = null;   // a marked cell belongs to the grid it was marked in
        this.query = this.filter = this.record = '';
        window.__app.setMapCtx(params, {push:true});
      },
      changeLens(value) {
        this.navigate({groupby:value==='program'?'':value,bucket:'',focus:'',
          ...(value === 'subject' ? {subjectkey:'',matchwords:'',nearby:''} : {})});
      },
      chooseSubject(key, term='') {
        if (key==='match') return;
        this.navigate({subjectkey:key,matchwords:term,focus:'',nearby:'',bucket:'',
          groupby:this.lens==='subject' ? '' : this.ctx.groupby});
      },
      // A pair's cell is narrower than a fingertip and the column heads are
      // marks alone, so a first touch marks the cell and names its pair, and the
      // button under the grid or a second touch opens it. A pointer opens at once.
      cellAt: null,
      tapCell(c, r) {
        const touch = window.matchMedia?.('(hover: none)').matches;
        if (this.grid.pairs && touch && !c.on && this.cellAt?.pair !== c.pair) { this.cellAt = c; return; }
        this.chooseGroup(this.grid.pairs ? c.pair : r.key);
      },
      chooseGroup(name) {
        const root = this.$root;   // looked up first: the redraw can remove the tapped control
        this.navigate({groupby:this.lens==='program' ? '' : this.lens,bucket:name===this.groupName ? '' : name});
        this.$nextTick(() => {
          const panel = root.querySelector('[data-results]');
          if (this.groupName && panel && panel.getBoundingClientRect().top > window.innerHeight*.6) panel.scrollIntoView({block:'start'});
        });
      },
      mapTerm() {
        const term = this.query.trim();
        if (term) this.chooseSubject('',term);
      },
      get filters() {
        return [['','All references'],['2','References in text'],['1','References in data fields'],...Object.entries(STATES)];
      },
      init() {
        window.mountTemplate(this, tpl);
        this.$watch('context', () => {
          this.filter = this.query = this.record = ''; this.lit = {}; this.refresh();
          if (!this.focusKey) this.goBack();
        });
        this.$watch('declared', () => this.refresh());
        for (const k of ['query','filter']) this.$watch(k, () => this.refresh());
        if (this.signed) this.load();
      },
      // Leaving an item returns the reader to the search, page and scroll they left.
      goBack() {
        const was = left; left = null;
        if (was?.place !== this.place) return;
        this.query = was.query;
        this.$nextTick(() => { this.refresh(was.page); this.$nextTick(() => { scroller(this.$el).scrollTop = was.top; }); });
      },
      load() { return window.GH.job('Map: connections index', 'arrival', () => this.readIndex()); },
      async readIndex() {
        this.busy = true; this.error = ''; this.denied = false;
        let step = 'read';
        try {
          if (!window.ConnectionIndex) await window.gh.load('kits/connection-index.js');
          const repo = window.__app.REGISTRY_REPO || 'mehrlander/web-tools-private';
          const gh = new window.GH({ token: window.TOKEN, repo, ref: 'main' });
          const [text] = await Promise.all([gh.rawText(path), this.loadRecords(gh)]);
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
          this.denied = [401,403,404].includes(e?.status);
          this.error = this.denied ? 'This token cannot read web-tools-private.' : { read:'The connections index could not be read. ', parse:'The connections index was read, and it could not be understood. ', draw:'The connections index was read, and the view could not draw it. ' }[step] + window.GH.why(e);
        }
        finally { this.busy = false; }
      },
      // Each inquiry's program, status and title, from the records themselves,
      // which the Inquiries view already keeps in this browser by blob sha.
      async loadRecords(gh) {
        try {
          if (!window.InquiryRecords) await window.gh.load('kits/inquiry-records.js');
          if (!window.UserCalls) await window.gh.load('kits/user-calls.js').catch(() => {});
          const R = window.InquiryRecords, {dir, records:files} = await R.readAll(gh);
          const rows = R.byAction(files.map(f => R.parse(f.name,f.text,dir)).filter(Boolean));
          records = new Map(rows.map(r => ['web-tools-private:'+r.file,{...r,title:r.title.replace(/^"(.*)"$/,'$1')}]));
          this.hasRecords = true;
        } catch (e) { this.noteOf?.(e, 'Connections opens without programs'); }
      },
      pick(key, type='') {
        // The reader may have tapped far down the list, so bring the item's name
        // into view. Look the root up first: the redraw can remove the tapped row.
        if (!this.focusKey) left = {place:this.place,query:this.query,page:this.page,top:scroller(this.$root).scrollTop};
        this.query = this.filter = ''; this.itemType = type; this.more = {};
        const root = this.$root;
        if (this.mode !== 'connections') {
          window.__app.goMapTab('connections');
          window.__app.setMapCtx({focus:key});
        } else window.__app.setMapCtx({focus:key}, {push:true});
        this.$nextTick(() => {
          const name = root.querySelector('[data-picked]'), top = name?.getBoundingClientRect().top;
          if (top < 0 || top > window.innerHeight*.6) name.scrollIntoView({block:'center'});
        });
      },
      resetAll() {
        this.query = this.filter = '';
        this.navigate({focus:'',bucket:'',subjectkey:'',matchwords:'',nearby:''});
      },
      openLinks() { window.__app.goMapTab('links'); },
      // A turned page opens at its heading. The list is taller than the window, so asking for
      // the list by its nearest edge moves nothing, and by its centre hides the heading.
      turn(step) {
        const root = this.$root;   // looked up first: the redraw can remove the tapped control
        this.refresh(this.page+step);
        this.$nextTick(() => root.querySelector('[data-overlap-results] > p, [data-results] strong, [data-at="connection-links"] h2')?.scrollIntoView({block:'nearest'}));
      },
      ends(r) {
        if (!('field' in r)) return [{side:'File',node:r.a}].concat(r.b ? [{side:'Folder README',node:r.b}] : []);
        const both = [{side:this.focused ? 'Linked from' : 'From',node:r.a},{side:this.focused ? 'Links to' : 'To',node:r.b,missing:r.resolution==='missing'}];
        return this.focused ? [both[r.a.key===this.focusKey ? 1 : 0]] : both;
      },
      refresh(page=0) {
        if (!index) return;
        const q = this.query.trim().toLowerCase(), filter = this.filter;
        const focus = index.byKey.get(this.focusKey);
        const id = JSON.stringify([this.subjectKey,this.term,this.expanded]);
        if (id !== scopeId) {
          scope = index.scope(this.subjectKey,this.term,this.expanded);
          scopeId = id;
          this.scopeName = scope.missing ? 'Home thread unavailable' : scope.thread?.name || this.term;
          this.summary = scope.thread?.summary || '';
          this.threadUrl = scope.thread ? window.ConnectionIndex.url(scope.thread.key,scope.thread.kind) : '';
          this.scopeDetail = number(scope.direct) + (scope.thread ? ' items including the thread' : ' name or address matches') +
            (this.expanded ? ' · '+number(scope.items.length-scope.direct)+' one step away' : '');
        }
        this.memberships = (index.membership.get(focus) || []).map(({name,key}) => ({name,key}));
        this.absent = !!this.focusKey && !focus && this.mode !== 'coverage';
        this.selected = focus || null;
        this.program = focus && records?.get(focus.key)?.program ? this.programOf(records.get(focus.key).program) : null;
        this.address = focus ? window.ConnectionIndex.url(focus.key,focus.kind) : '';
        if (this.showOverlaps) return this.refreshOverlaps(q,page);
        const take = (list,size,label) => {
          this.heading = number(list.length) + ' ' + label;
          this.pages = Math.ceil(list.length/size);
          this.page = Math.max(0, Math.min(page, this.pages-1));
          const slice = list.slice(this.page*size,(this.page+1)*size);
          if (this.mode === 'connections') this.neighbors = slice;
          else if (this.mode !== 'coverage' || this.unlinked) this.rows = slice;   // missing targets have a list of their own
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
          const says = e => !q || e.a.text.includes(q) || e.b.text.includes(q) || (e.field+' '+fieldWords(e.field)+' '+(e.also ? e.also+' '+fieldWords(e.also)+' ' : '')+e.why).toLowerCase().includes(q);
          if (this.mode === 'coverage') {
            // One entry a missing target, the most cited first, its sources under it.
            const by = new Map();
            for (const e of index.missing) if ((!picked || this.covHolds(e.a,'missing')) && says(e)) by.get(e.b)?.push(e) || by.set(e.b,[e]);
            const list = [...by].map(([node,refs]) => ({node,refs})).sort((a,b) => b.refs.length-a.refs.length || a.node.key.localeCompare(b.node.key));
            this.targets = take(list,25,list.length===1 ? 'missing target' : 'missing targets');
            // Narrowed, the list no longer holds what its pill counts.
            if (q || picked) this.heading += ', '+number(list.reduce((n,t) => n+t.refs.length,0))+' references'+(picked ? this.covWords : '');
            return;
          }
          const held = index.edges.filter(e => (focus ? e.a===focus || e.b===focus : !scope.active || scope.members.has(e.a) || scope.members.has(e.b)) &&
            (!filter || String(e.tier)===filter || e.resolution===filter) && says(e));
          const count = new Map();
          for (const e of held) for (const k of recordsOf(e)) count.set(k,(count.get(k) || 0)+1);
          if (this.record && !count.has(this.record)) count.set(this.record,0);
          this.records = [...count].map(([k,n]) => ({k,n,name:k==='Markdown' ? 'Other Markdown' : capital(words(k))})).sort((a,b) => b.n-a.n || a.k.localeCompare(b.k));
          const list = this.record ? held.filter(e => recordsOf(e).includes(this.record)) : held;
          take(list,25,list.length===1 ? 'reference' : 'references');
          return;
        }
        if (focus) return this.refreshItem(focus,q);
        if (this.showWall) return this.refreshWall();
        const by = this.grouped ? this.lens : 'type';
        if (lastScope !== scope || lastLens !== by) {
          partition = index.partition(scope.items,by);
          lastScope = scope; lastLens = by;
          this.options = partition.groups.filter(g => g.count).map(({name,count}) => ({name,count,color:partition.colors.get(name)}));
        }
        const group = this.lens==='program' ? '' : this.groupName;
        if (this.grouped) this.refreshGrid(group);
        const pool = group ? partition.buckets.get(group) || [] : this.grouped ? partition.covered : scope.items;
        const list = pool.filter(n => n.text.includes(q)).sort((a,b) => b.linked-a.linked || a.key.localeCompare(b.key));
        const part = take(list,this.grouped ? 12 : 20,group ? 'in '+group : 'items with a link');
        const name = called(part);
        this.neighbors = part.map(node => {
          const rest = node.linked - COLUMNS.reduce((n,t) => n+(node.kinds[t] || 0),0);
          return {node,title:name(node),reason:scope.members.get(node) || '',
            cells:this.columns.map(type => { const count = type==='Other' ? rest : node.kinds[type] || 0;
              return {type,count,style:shade(count/node.linked)}; })};
        });
      },
      // The picked item between what links to it and what it links to. An item
      // linked both ways is on both sides.
      refreshItem(focus, q) {
        const near = index.neighbors(focus);
        const types = {};
        for (const r of near) types[r.node.type] = (types[r.node.type] || 0) + 1;
        this.bothWays = near.filter(r => r.incoming && r.outgoing).length;
        this.itemTypes = Object.entries(types).map(([name,count]) => ({name,count})).sort((a,b) => b.count-a.count);
        // Other, the table's last column, stands for every type without one of its own.
        const other = this.itemType === 'Other';
        const kept = near.filter(r => !this.itemType || (other ? !COLUMNS.includes(r.node.type) : r.node.type===this.itemType));
        this.pages = this.page = 0;
        const side = (id,label,direction) => {
          const reason = r => {
            const labels = r.reasons?.[direction] || [];
            // A document can cite the same item more than once. Show the citation the reader searched for.
            return this.plain((q && labels.find(s => this.plain(s).toLowerCase().includes(q))) || labels[0] || '');
          };
          const rows = kept.filter(r => r[direction] && (r.node.text.includes(q) || reason(r).toLowerCase().includes(q)));
          const shown = this.more[id] ? rows : rows.slice(0,12), name = called(shown.map(r => r.node));
          return {id,label,total:rows.length,rows:shown.map(r => {
            // The reason this side's own link gives. An item's words about the picked one are quoted.
            const why = reason(r), title = name(r.node);
            const program = records?.get(r.node.key)?.program;
            return {node:r.node,title,both:r.incoming && r.outgoing,program:program ? this.programOf(program) : null,
              why:!why || why===title || why===r.node.key ? '' : id==='in' ? '“'+why+'”' : why};
          })};
        };
        this.sides = [side('in','Links here','incoming'),side('out','It links to','outgoing')];
      },
      plain(text) { return window.InquiryRecords?.plain ? window.InquiryRecords.plain(text) : text; },
      // Groups against groups: the references between two, printed and shaded.
      refreshGrid(picked) {
        const {groups,buckets,pairs,covered} = partition, size = 10;
        const start = Math.max(0,Math.floor(groups.findIndex(g => g.name===picked)/size)*size);
        const shown = groups.filter(g => g.count).slice(start,start+size);
        const count = new Map(pairs.map(p => [[p.from,p.to].sort().join('+'),p.count]));
        const most = Math.max(1,...shown.flatMap(a => shown.map(b => count.get([a.name,b.name].sort().join('+')) || 0)));
        const mark = name => this.lens==='type' ? this.icon(name) : '';
        const holds = g => {
          const t = {};
          for (const n of buckets.get(g.name) || []) t[n.type] = (t[n.type] || 0) + 1;
          return Object.keys(t).sort((a,b) => t[b]-t[a]).slice(0,5);
        };
        this.grid = {what:{type:'Type',project:'Project',repo:'Repository',role:'Role'}[this.lens],of:'References between them',unit:'Items',pairs:false,
          foot:[groups.length>size && (start+1)+' to '+(start+shown.length)+' of '+groups.length+' groups',
            covered.length<scope.items.length && number(covered.length)+' of '+number(scope.items.length)+' linked items are in one'].filter(Boolean).join(' · '),
          cols:shown.map(g => ({key:g.name,label:g.name,icon:mark(g.name),img:''})),
          rows:shown.map(g => ({key:g.name,label:g.name,icon:mark(g.name),img:'',count:g.count,on:g.name===picked,holds:this.lens==='role' ? holds(g) : [],
            cells:shown.map(o => { const n = count.get([g.name,o.name].sort().join('+')) || 0;
              return {key:o.name,pair:'',count:n,short:window.Traffic.fmtCount(n),on:false,style:shade(n/most),say:number(n)+' references between '+g.name+' and '+o.name}; })}))};
      },
      // The inquiries by the program each names, and the pairs their Related
      // sections make. The bucket holds a program, or two joined by +.
      refreshWall() {
        const live = r => this.closed || !DONE.includes(r.status);
        const shown = new Map([...records].filter(([,r]) => live(r)));
        const pairs = index.related(shown).map(p => ({...p,of:[records.get(p.a.key).program,records.get(p.b.key).program]}));
        const declared = (window.__app.sidebarPrograms || []).map(p => p.name), named = [...new Set([...shown.values()].map(r => r.program))];
        const names = [...declared,...named.filter(n => n && !declared.includes(n)).sort()];
        const about = new Map([...names,''].map(n => [n,this.programOf(n)])), bare = [...shown.values()].filter(r => !r.program);
        // A seed is an idea logged before it is an inquiry, and may name no program.
        if (bare.length && bare.every(r => r.status==='seed')) about.get('').label = 'Seeds';
        const of = n => about.get(n) || this.programOf(n);
        // An inquiry that names no program keeps its pairs in a last row and column.
        const axis = named.includes('') ? [...names,''] : names;
        const count = new Map(), key = (a,b) => [a,b].sort().join('+');
        for (const p of pairs) count.set(key(...p.of),(count.get(key(...p.of)) || 0)+1);
        const most = Math.max(1,...count.values());
        const [one,two] = this.groupName.split('+'), rowsOf = name => [...shown].filter(([,r]) => r.program===name);
        this.grid = {what:'Program',of:'Related pairs between them',unit:'Inquiries',pairs:true,foot:'',cols:axis.map(n => ({key:n,...about.get(n)})),
          rows:axis.map(n => ({key:n,...about.get(n),count:rowsOf(n).length,on:!!n && n===this.groupName,holds:[],
            cells:axis.map(o => { const c = count.get(key(n,o)) || 0;
              return {key:o,pair:key(n,o),count:c,short:String(c),on:key(n,o)===this.groupName,style:shade(c/most),
                say:c+' related pairs'+(n===o ? ' within '+about.get(n).label : ' between '+about.get(n).label+' and '+about.get(o).label)}; })}))};
        const near = new Map();
        for (const p of pairs) for (const [x,y] of [[p.a,p.b],[p.b,p.a]]) {
          if (!near.has(x.key)) near.set(x.key,[]);
          near.get(x.key).push(y.key);
        }
        const block = name => ({...about.get(name),charter:index.byKey.get('web-tools-private:programs/'+name+'/README.md') || null,
          rows:rowsOf(name).map(([k,r]) => {
            const met = near.get(k) || [], others = new Set(met.map(x => records.get(x).program));
            return {key:k,title:r.title,status:r.status,done:DONE.includes(r.status),known:index.byKey.has(k),href:window.ConnectionIndex.url(k,'inquiry'),
              lit:Object.fromEntries(met.map(x => [x,true])),marks:names.filter(n => others.has(n) && about.get(n).img).map(n => about.get(n))};
          })});
        const own = two === undefined ? pairs.filter(p => one && p.of[0]!==p.of[1] && p.of.includes(one)) : pairs.filter(p => key(...p.of)===this.groupName);
        this.wall = {picked:[one,two].filter((n,i,all) => n!==undefined && (n || two!==undefined) && all.indexOf(n)===i).map(of),
          page:one && two===undefined ? '?view=program&program='+encodeURIComponent(one) : '',
          blocks:two !== undefined ? [] : one ? [block(one)] : [...names,''].map(block).filter(b => b.rows.length),
          pairs:own.map(p => {
            // The picked program's side stays on the left. Each side holds its own
            // record's words about the other.
            const ends = p.of[0]===one ? [p.a,p.b] : [p.b,p.a];
            return {id:p.id,ends:ends.map((n,i) => ({key:n.key,title:records.get(n.key).title,why:this.plain(p.why[n.key] || ''),to:of(records.get(ends[1-i].key).program),...of(records.get(n.key).program),name:undefined}))};
          })};
        this.pages = this.page = 0;
        const seeds = [...shown.values()].filter(r => r.status==='seed').length;
        const loose = bare.filter(r => r.status!=='seed').length;
        this.heading = two !== undefined ? own.length+' related pairs' : one ? '' : number(shown.size-seeds)+' inquiries'+(loose ? ', '+loose+' without a program' : '')+(seeds ? ' · '+seeds+(seeds===1 ? ' seed' : ' seeds') : '')+' · '+pairs.length+' related pairs';
      },
    };
  });
});