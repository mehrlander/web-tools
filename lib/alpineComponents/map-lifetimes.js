// map-lifetimes.js: the Map's Lifetimes tab (map.js, MAP_PARTS), in a file of its own.
// docs/environment/lifetimes.json: the events in a session's life and what
// each does to its layers, with a worked week.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapLifetimes() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'lifetimes',
        shape: 'mixed',
        row: 'One event in a session\'s life; one layer a session runs on; one part of a session the events do not track, drawn as a box among the layers; one item a layer holds; one lever, a goal and the act that reaches it; one passage the picked event cites; or one bar, mark or link in the worked week.',
        key: 'id for an event, a layer or an item; goal for a lever; the box name for an untracked part; the name under sources for a cited passage; a week\'s bar, mark or link has no key and is placed by its lane or lanes and its day',
        sources: [
          { source: 'mehrlander/web-tools:docs/environment/lifetimes.json', kind: 'file', role: 'base', note: 'every kind comes from this one file; an event carries its effect on each layer, by layer id; an item names its layer and carries its effect under each event, by event id' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapLifetimes', function () {
    const { LT_DATA } = window.MapUi;

    const LT_STATE = {
      kept:      { icon: 'ph-check-circle', band: 'border-success bg-success/10', ink: 'text-success', dot: 'bg-success', word: 'kept', badge: 'border-success/50 bg-success/20' },
      partial:   { icon: 'ph-circle-half',  band: 'border-warning bg-warning/10', ink: 'text-warning', dot: 'bg-warning', word: 'kept, partly', badge: 'border-warning/50 bg-warning/20' },
      lost:      { icon: 'ph-x-circle',     band: 'border-error bg-error/10',     ink: 'text-error',   dot: 'bg-error',   word: 'lost', badge: 'border-error/50 bg-error/20' },
      new:       { icon: 'ph-plus-circle',  band: 'border-info bg-info/10',       ink: 'text-info',    dot: 'bg-info',    word: 'new or replaced', badge: 'border-info/50 bg-info/20' },
      used:      { icon: 'ph-eye',          band: 'border-base-content/40',        ink: 'text-base-content', dot: 'bg-base-content/50', word: 'read' },
      untouched: { icon: 'ph-minus-circle', band: 'border-base-300 opacity-50',    ink: 'text-base-content/40', dot: 'bg-base-300', word: 'untouched' },
      unknown:   { icon: 'ph-question', band: 'border-dashed border-base-content/40', ink: 'text-base-content/60', dot: 'bg-base-100 border border-dashed border-base-content/60', word: 'not measured' },
    };
    // The lifetime ruler: a log scale from 15 minutes to a month across 80% of
    // the track, with "lasting" pinned at the right end.
    const ltPos = h => h === 'lasting' ? 100
      : Math.max(0, Math.log(h / 0.25) / Math.log(720 / 0.25) * 80);
    // The ruler is 9 or 10rem wide and its labels sit once, in the head row,
    // so they are short: the lasting end is a glyph, and a month is a
    // gridline without a label, since any label there writes over its
    // neighbours.
    const LT_AXIS = [
      { at: 1, label: '1 h' }, { at: 24, label: '1 d' }, { at: 168, label: '1 wk' },
      { at: 720, label: '' }, { at: 'lasting', label: '∞' },
    ];

    // One box of the nest: a layer, or a part of the session the events do not
    // track (`boxes` entries without a `layer`), which keeps a neutral edge. On a
    // narrow pane it is one line, name and `short` lifetime, so the picture
    // fits one phone screen; what it holds is in the detail below.
    const LT_BOX = `
      <div class="rounded-lg border-2 px-3 py-0.5 @3xl:py-2 min-w-0 flex flex-col gap-0.5 transition-colors bg-base-100" :class="b.id ? ltBand(ltEff(b.id)) : 'border-base-300'" data-part="item">
        <div class="flex items-center gap-2 min-w-0">
          <i class="ph text-lg shrink-0" :class="b.icon"></i>
          <span class="font-semibold grow min-w-0" x-text="b.name"></span>
          <span class="@3xl:hidden text-sm" x-text="b.short"></span>
          <i x-show="b.id" class="ph text-lg shrink-0" :class="ltIcon(ltEff(b.id))" :data-title-tip="ltEff(b.id)?.label"></i>
        </div>
        <div class="hidden @3xl:block text-sm" x-text="b.lifetime"></div>
        <div class="hidden @3xl:block text-sm text-base-content/60" x-text="b.holds.join(' · ')"></div>
      </div>`;

    return {
      tabReads() { return this.loadLifetimes(); },

      tabSources({ add }) {
        add(LT_DATA); add('docs/environment/container.md', 'Reference');
      },

      template: `
          <!-- ── Lifetimes ──────────────────────────────────────────────────
               The layers a web session runs on and what each event does to
               them, from docs/environment/lifetimes.json. A List and detail:
               the events are the list, each row a dot per layer coloured by
               its effect, so the list reads as the whole effect table; a pick
               redraws the detail. The week below is shared by every event and
               lights the marks the picked one owns. Colour is the effect and
               nothing else. -->
          <section x-show="mapTab==='lifetimes'" class="@container">
            <div x-show="ltLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="ltErr" class="text-base text-error font-mono" x-text="ltErr"></div>
            <template x-if="ltReg">
              <div class="flex flex-col gap-5">

                <!-- What sits inside what: a box per layer, inside the box of
                     what holds it, each with its lifetime and its items. The
                     edge takes the picked event's effect, as every mark on the
                     tab does. -->
                <div class="grid gap-2 @3xl:gap-3 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)] items-stretch" data-diagram="map-lifetimes-nest">
                  <template x-for="g in ltNest" :key="g.name">
                    <div class="rounded-xl border border-base-300 bg-base-200/50 p-2 @3xl:p-3 flex flex-col gap-1 @3xl:gap-2 min-w-0">
                      <h4 class="text-xs font-semibold uppercase tracking-wide text-base-content/60" x-text="g.name"></h4>
                      <div class="grid gap-1 @3xl:gap-2" :class="g.inner && '@3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'">
                        <div class="flex flex-col gap-1 @3xl:gap-2 min-w-0">
                          <template x-for="b in g.boxes" :key="b.name">${LT_BOX}</template>
                        </div>
                        <template x-if="g.inner">
                          <div class="rounded-xl border border-base-300 bg-base-200 p-2 @3xl:p-3 flex flex-col gap-1 @3xl:gap-2 min-w-0">
                            <h4 class="text-xs font-semibold uppercase tracking-wide text-base-content/60" x-text="g.inner.name"></h4>
                            <div class="text-sm" x-text="g.inner.gloss"></div>
                            <template x-for="b in g.inner.boxes" :key="b.name">${LT_BOX}</template>
                          </div>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>

                <div class="grid gap-5 @4xl:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] @4xl:grid-rows-[auto_1fr] items-start" data-pattern="list-detail">
                  <!-- The events, one line each. The dot columns are the
                       layers, in the order the detail lists them; the head
                       row names them. The trigger is the name's tip here and
                       a line in the detail. A
                       matrix of events by layers, unchanged on a phone. -->
                  <div class="min-w-0" data-part="list" data-diagram="map-lifetimes-effects">
                    <div class="flex items-end gap-2 px-3 pb-1.5">
                      <span class="grow text-xs font-semibold uppercase tracking-wide text-base-content/50">Event</span>
                      <span class="flex gap-1">
                        <template x-for="L in ltReg.layers" :key="L.id">
                          <i class="ph text-sm w-3.5 text-center text-base-content/50" :class="L.icon" :data-title-tip="L.name"></i>
                        </template>
                      </span>
                    </div>
                    <div class="flex flex-col gap-1">
                      <template x-for="e in ltReg.events" :key="e.id">
                        <button type="button" @click="ltPick(e.id)" data-part="item"
                                :aria-current="ltEvent === e.id ? 'true' : 'false'"
                                class="w-full rounded-lg border px-3 py-1.5 text-left transition-colors flex items-center gap-2"
                                :class="ltEvent === e.id ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-100 hover:bg-base-200'">
                          <i class="ph text-lg shrink-0" :class="e.icon + (ltEvent === e.id ? ' text-primary' : ' text-base-content/60')" data-part="meta"></i>
                          <span class="grow min-w-0 font-medium" :data-title-tip="e.trigger" x-text="e.name" data-part="title"></span>
                          <span class="flex gap-1 shrink-0" data-part="summary">
                            <template x-for="L in ltReg.layers" :key="L.id">
                              <span class="w-3.5 h-3.5 rounded" :class="ltDot(e.effects[L.id].state)"
                                    :data-title-tip="L.name + ': ' + e.effects[L.id].label"></span>
                            </template>
                          </span>
                        </button>
                      </template>
                    </div>
                    <div class="flex flex-wrap gap-x-3 gap-y-1 px-3 pt-2.5 text-xs text-base-content/60">
                      <template x-for="st in ltLegend" :key="st.k">
                        <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded" :class="st.dot"></span><span x-text="st.word"></span></span>
                      </template>
                    </div>
                    <div class="flex flex-wrap gap-x-3 gap-y-1 px-3 pt-1.5 text-xs text-base-content/60">
                      <template x-for="o in ltArrivalLegend" :key="o.k">
                        <span class="flex items-center gap-1.5" :data-title-tip="o.gloss"><i class="ph text-sm" :class="o.icon"></i><span x-text="o.word"></span></span>
                      </template>
                      <template x-for="m in ltMarkLegend" :key="m.k">
                        <span class="flex items-center gap-1.5"><i class="ph text-sm" :class="m.icon"></i><span x-text="m.word"></span></span>
                      </template>
                    </div>
                    <div class="flex flex-wrap gap-x-3 gap-y-1 px-3 pt-1.5 text-xs text-base-content/60">
                      <template x-for="k in Object.keys(ltReg.evidence)" :key="k">
                        <span class="flex items-center gap-1.5"><span class="font-mono text-sm" x-text="ltReg.evidence[k].glyph"></span><span x-text="ltReg.evidence[k].label"></span></span>
                      </template>

                      <span class="flex items-center gap-1.5"><span class="w-5 h-0 border-t-2 border-dashed border-base-content/60"></span>may last</span>
                    </div>
                  </div>

                  <!-- The picked event: the worked week first, since its
                       height never changes, then the event's trigger and
                       sources and one row per layer, whose wrapping varies
                       from event to event. -->
                  <div class="min-w-0 @container flex flex-col gap-3 scroll-mt-4 @4xl:row-span-2" x-ref="ltDetail" data-part="detail">
                    <!-- Below the list's own width the list scrolls away under
                         a pick, so the event stays named here with a step to
                         the ones beside it. -->
                    <div class="@4xl:hidden sticky top-0 z-10 bg-base-100 border-b border-base-300 py-1 flex items-center gap-1" data-lifetimes-step>
                      <i class="ph text-lg text-primary shrink-0" :class="ltEv?.icon"></i>
                      <span class="font-semibold truncate flex-1 min-w-0" x-text="ltEv?.name"></span>
                      <button type="button" class="btn btn-ghost btn-square min-h-11 cursor-pointer hover:text-primary" @click="ltStep(-1)" aria-label="Previous event"><i class="ph ph-caret-left text-lg"></i></button>
                      <button type="button" class="btn btn-ghost btn-square min-h-11 cursor-pointer hover:text-primary" @click="ltStep(1)" aria-label="Next event"><i class="ph ph-caret-right text-lg"></i></button>
                    </div>
                    <!-- The worked week: one environment, three sessions,
                         level with the list, so a pick reads in both. -->
                    <div class="flex flex-col gap-1.5">
                      <h4 class="px-3 text-xs font-semibold uppercase tracking-wide text-base-content/50" x-text="ltWeekTitle"></h4>
                      <div class="rounded-xl border border-base-300 bg-base-100 p-2 overflow-x-auto" x-ref="ltWeek">
                        <div class="relative min-w-[900px]">
                          <div data-diagram="map-lifetimes-week" x-html="ltWeekSvg"></div>
                          <!-- The lanes' names again, held at the left while the week
                               scrolls under them; a pane with room for it needs none. -->
                          <div class="@min-[920px]:hidden pointer-events-none absolute inset-0" aria-hidden="true">
                            <div class="sticky left-0 h-full w-[4.75rem] border-r border-base-200 bg-base-100 before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-base-100" data-week-names>
                              <template x-for="l in ltReg?.week?.lanes || []" :key="l.id"><span class="absolute left-1 -translate-y-1/2 whitespace-nowrap text-xs font-semibold" :style="'top:' + LT_ROWS[l.id] / 2.48 + '%'" x-text="l.name"></span></template>
                            </div></div>
                        </div>
                      </div>
                    </div>

                    <div class="flex flex-col gap-0.5 pt-1">
                      <h3 class="flex flex-wrap items-center gap-x-4 gap-y-0.5">
                        <span class="flex items-center gap-2 text-lg font-semibold"><i class="ph text-primary" :class="ltEv?.icon"></i><span x-text="ltEv?.name"></span></span>
                        <span class="flex items-baseline gap-2"><span class="text-xs uppercase tracking-wide text-base-content/50">trigger</span><span x-text="ltEv?.trigger"></span></span>
                      </h3>
                      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                        <span class="text-xs uppercase tracking-wide text-base-content/50">sources</span>
                        <template x-for="src in ltSources" :key="src.id">
                          <a :href="src.href" target="_blank" rel="noopener" class="link link-hover" x-text="src.title + ' ↗'"></a>
                        </template>
                      </div>
                    </div>

                    <!-- One row per layer: its name, its lifetime on a ruler
                         that shares the head row's axis, then the event's
                         effect and the items the layer holds in one wrapping
                         line. An item the event imposes on is a pill ending in
                         a badge that names what happens, with the full account
                         as the badge's tip; the items it leaves as they were
                         follow, dimmed. -->
                    <div class="flex flex-col gap-1">
                      <div class="grid grid-cols-[minmax(0,1fr)_9rem] @3xl:grid-cols-[11rem_10rem_minmax(0,1fr)] gap-x-4 px-3 text-xs uppercase tracking-wide text-base-content/50 items-end">
                        <span data-title-tip="the layer; its lifetime in words is the tip on its name">layer</span>
                        <span>lasts<span class="relative block h-4" data-title-tip="how long the layer lasts, on a log scale from minutes to ∞ for lasting; a tick is a measured or documented point, named in the ruler's tip">
                          <template x-for="a in LT_AXIS" :key="a.at">
                            <span x-show="a.label" class="absolute top-0 normal-case tracking-normal -translate-x-1/2" :class="a.at === 'lasting' && '-translate-x-full'" :style="'left:' + ltPos(a.at) + '%'" x-text="a.label"></span>
                          </template>
                        </span></span>
                      </div>
                      <template x-for="L in ltReg.layers" :key="L.id">
                        <div class="border-l-4 px-3 py-1 grid grid-cols-[minmax(0,1fr)_9rem] @3xl:grid-cols-[11rem_10rem_minmax(0,1fr)] gap-x-4 items-start transition-colors" :class="ltBand(ltEff(L.id))">
                          <div class="h-7 flex items-center gap-2 min-w-0">
                            <i class="ph text-lg shrink-0" :class="L.icon"></i>
                            <span class="font-semibold truncate" :data-title-tip="L.lifetime" x-text="L.name"></span>
                          </div>
                          <div class="relative h-7" :data-title-tip="ltRulerTip(L)" :aria-label="L.name + ' lasts: ' + L.lifetime">
                            <div class="absolute inset-x-0 top-3 h-1.5 rounded-full bg-base-200"></div>
                            <template x-for="a in LT_AXIS" :key="a.at">
                              <div class="absolute top-2 h-3.5 border-l border-base-content/10" :style="'left:' + ltPos(a.at) + '%'"></div>
                            </template>
                            <template x-for="(sp, si) in L.span" :key="si">
                              <div class="absolute" :class="ltSpanClass(sp)" :style="ltSpanStyle(sp)"></div>
                            </template>
                            <template x-for="t in L.ticks" :key="t.label">
                              <div class="absolute top-1.5 h-4 border-l-2 border-base-content/70" :style="'left:' + ltPos(t.at) + '%'"></div>
                            </template>
                          </div>
                          <div class="col-span-2 @3xl:col-span-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 py-0.5">
                            <span class="inline-flex items-center gap-1.5 mr-1">
                              <i class="ph text-lg shrink-0" :class="ltIcon(ltEff(L.id))"></i>
                              <span class="font-medium" x-text="ltEff(L.id)?.label"></span>
                              <span x-show="ltEff(L.id)?.evidence" class="font-mono text-sm text-base-content/50" :data-title-tip="ltTip(ltEff(L.id))" x-text="ltGlyph(ltEff(L.id))"></span>
                            </span>
                            <template x-for="it in ltAffected(L.id)" :key="it.id">
                              <span class="inline-flex items-stretch rounded-md border text-sm overflow-hidden" :class="ltBadge(ltItemEff(it))">
                                <span class="inline-flex items-center gap-1 bg-base-100 px-1.5">
                                  <i x-show="ltArrivalVaries(L.id)" class="ph shrink-0 text-base-content/60" :class="ltArrival(it.arrives).icon" :data-title-tip="ltArrivalTip(it)"></i>
                                  <span :data-title-tip="ltItemTip(it)" x-text="it.name"></span>
                                  <i x-show="it.reverts" class="ph shrink-0 text-base-content/50" :class="ltMark('reverts').icon" :data-title-tip="ltMark('reverts').word + ': ' + it.reverts"></i>
                                  <span x-show="it.place" class="text-base-content/60" :data-title-tip="it.saved" x-text="'→ ' + it.place"></span>
                                </span>
                                <span class="flex items-center px-1.5 font-medium" :data-title-tip="ltItemEff(it)?.label" x-text="ltBadgeWords(it)"></span>
                              </span>
                            </template>
                            <template x-for="it in ltUnaffected(L.id)" :key="it.id">
                              <span class="inline-flex items-center gap-1 text-sm text-base-content/50" :data-title-tip="it.name + ': ' + (ltItemEff(it)?.label || '')">
                                <i x-show="ltArrivalVaries(L.id)" class="ph" :class="ltArrival(it.arrives).icon"></i><span x-text="it.name"></span>
                                <i x-show="it.reverts" class="ph shrink-0" :class="ltMark('reverts').icon" :data-title-tip="ltMark('reverts').word + ': ' + it.reverts"></i>
                                <span x-show="it.place" :data-title-tip="it.saved" x-text="'→ ' + it.place"></span></span>
                            </template>
                          </div>
                        </div>
                      </template>
                    </div>

                  </div>

                  <!-- What a reader can move, and where it lands. Last in
                       reading order, so a phone reaches it after the detail;
                       on a wide pane it fills the list's column under the
                       legend. -->
                  <div class="min-w-0 flex flex-col gap-1.5 @4xl:col-start-1 @4xl:row-start-2">
                    <h4 class="px-3 text-xs font-semibold uppercase tracking-wide text-base-content/50">Levers</h4>
                    <div class="grid gap-1.5 @2xl:grid-cols-3 @4xl:grid-cols-1">
                      <template x-for="v in ltReg.levers" :key="v.goal">
                        <div class="px-3 py-1 flex items-start gap-3">
                          <i class="ph text-xl shrink-0" :class="ltLayer(v.layer).icon"></i>
                          <div class="min-w-0">
                            <div class="text-sm text-base-content/60" x-text="v.goal"></div>
                            <div class="font-semibold" x-text="v.act"></div>
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </div>

              </div>
            </template>
          </section>
      `,

      LT_AXIS,
      ltReg: null,
      ltLoading: false,
      ltErr: '',
      ltEvent: 'start',
      // ── Lifetimes ────────────────────────────────────────────────────
      loadLifetimes(){
        return this.readOnce('ltReg', 'lt', 'Lifetimes', async () => {
          const d = JSON.parse((await this.hubTexts([LT_DATA]))[0]);
          if (!d.events?.length) throw new Error('no events');
          if (!d.events.some(e => e.id === this.ltEvent)) this.ltEvent = d.events[0].id;
          return d;
        });
      },
      get ltEv(){ return this.ltReg?.events.find(e => e.id === this.ltEvent) || null; },
      // A pick redraws the detail. Where the list sits above the detail (a
      // narrow pane) and the detail starts below the fold, it is brought up.
      ltPick(id){
        this.ltEvent = id;
        this.$nextTick(() => {
          this.ltWeekShow();
          const el = this.$refs.ltDetail;
          if (el && el.getBoundingClientRect().top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      },
      ltStep(dir){
        const all = this.ltReg.events, i = all.findIndex(e => e.id === this.ltEvent);
        this.ltEvent = all[(i + dir + all.length) % all.length].id;
        this.$nextTick(() => this.ltWeekShow());
      },
      // Where the week is wider than its box, the picked event's first mark is
      // brought in from the right; a lane's bar counts only when no mark or
      // arrow is lit, since it can run the whole week.
      ltWeekShow(){
        const box = this.$refs.ltWeek, w = this.ltReg?.week;
        if (!box || !w || box.scrollWidth <= box.clientWidth) return;
        const lit = list => list.filter(x => x.ev?.[this.ltEvent]).map(x => x.at ?? x.from);
        const at = [...lit(w.marks), ...lit(w.links)], first = Math.min(...(at.length ? at : lit(w.bars)));
        if (isFinite(first)) box.scrollTo({ left: (120 + first * 120 - 150) / 1100 * box.scrollWidth, behavior: 'smooth' });
      },
      // The nest's boxes, each layer's filled in from its own row and items.
      get ltNest(){
        const box = b => b.layer ? { ...this.ltLayer(b.layer), short: b.short, holds: this.ltItems(b.layer).map(it => it.name) } : b;
        const fill = g => ({ ...g, boxes: g.boxes.map(box), inner: g.inner && fill(g.inner) });
        return (this.ltReg?.nest || []).map(fill);
      },
      ltEff(layerId){ return this.ltEv?.effects[layerId] || null; },
      ltBand(e){ return e ? LT_STATE[e.state].band : 'border-base-300'; },
      ltIcon(e){ return e ? LT_STATE[e.state].icon + ' ' + LT_STATE[e.state].ink : ''; },
      ltDot(state){ return LT_STATE[state]?.dot || 'bg-base-300'; },
      get ltLegend(){ return Object.entries(LT_STATE).map(([k, v]) => ({ k, word: v.word, dot: v.dot })); },
      ltLayer(id){ return this.ltReg?.layers.find(l => l.id === id) || {}; },
      // The items a layer holds. Each carries one arrival, the icon before its
      // name in a layer whose items arrive in different ways: copied in, script
      // output, or made in the session. Two marks appear only where they apply:
      // edits that do not stick, and the place an item is also saved in where
      // its own layer does not say it (place).
      ltItems(layerId){ return (this.ltReg?.items || []).filter(it => it.layer === layerId); },
      ltItemEff(it){ return it.effects?.[this.ltEvent] || null; },
      // An effect with a badge is an imposition on the item; one without
      // (untouched, kept, read) leaves it as it was. A row shows the first
      // kind as pills and the second as dimmed names after them.
      ltAffected(layerId){ return this.ltItems(layerId).filter(it => this.ltItemEff(it)?.badge); },
      ltUnaffected(layerId){ return this.ltItems(layerId).filter(it => !this.ltItemEff(it)?.badge); },
      // A loss with a condition says it on the badge.
      ltBadgeWords(it){ const e = this.ltItemEff(it); return /^lost unless/.test(e?.label || '') ? e.label : e?.badge; },
      ltBadge(e){ return LT_STATE[e?.state]?.badge || 'border-base-300 bg-base-100'; },
      ltArrival(a){ return this.ltReg?.arrivals?.[a] || {}; },
      ltArrivalTip(it){
        const a = this.ltArrival(it.arrives);
        return a.word + (it.from ? ': ' + (it.arrives === 'copy' ? 'copy of ' : 'from ') + it.from : ': ' + a.gloss);
      },
      ltItemTip(it){ return (it.path ? it.path + ': ' : '') + it.gloss; },
      ltMark(k){ return this.ltReg?.marks?.[k] || {}; },
      ltArrivalVaries(layerId){ return new Set(this.ltItems(layerId).map(it => it.arrives)).size > 1; },
      get ltArrivalLegend(){
        const drawn = new Set((this.ltReg?.items || []).filter(it => this.ltArrivalVaries(it.layer)).map(it => it.arrives));
        return Object.entries(this.ltReg?.arrivals || {}).filter(([k]) => drawn.has(k)).map(([k, v]) => ({ k, ...v }));
      },
      get ltWeekTitle(){
        const n = this.ltReg?.week?.days.length || 0;
        return (['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] || n) + (n === 1 ? ' day' : ' days') + ' in one environment';
      },
      get ltMarkLegend(){ return Object.entries(this.ltReg?.marks || {}).map(([k, v]) => ({ k, ...v })); },
      ltGlyph(e){ return e?.evidence ? this.ltReg.evidence[e.evidence].glyph : ''; },
      ltTip(e){
        if (!e?.evidence) return '';
        return this.ltReg.evidence[e.evidence].label + ' · ' + this.ltReg.sources[e.source].title;
      },
      ltHref(id){
        const s = this.ltReg.sources[id];
        return this.hubUrl(s.path) + (s.anchor ? '#' + s.anchor : '');
      },
      get ltSources(){
        if (!this.ltEv) return [];
        const ids = [...new Set(Object.values(this.ltEv.effects).map(e => e.source).filter(Boolean))];
        return ids.map(id => ({ id, title: this.ltReg.sources[id].title, href: this.ltHref(id) }));
      },
      ltPos(h){ return ltPos(h); },
      ltSpanStyle(sp){ const a = ltPos(sp.from), b = ltPos(sp.to); return 'left:' + a + '%;width:' + (b - a) + '%'; },
      ltSpanClass(sp){
        return {
          solid: 'top-3 h-1.5 rounded-full bg-base-content/50',
          dashed: 'top-3.5 h-0 border-t-2 border-dashed border-base-content/40',
        }[sp.style];
      },
      // The ruler is too narrow to label its ticks, so its tip carries the
      // lifetime in words and each tick's reading with its evidence.
      ltRulerTip(L){
        const ticks = L.ticks.map(t => t.label + (t.evidence ? ' (' + this.ltReg.evidence[t.evidence].label + ')' : ''));
        return [L.lifetime, ...ticks].join(' · ');
      },
      // Each lane's height in the worked week, of the drawing's 248.
      LT_ROWS: { github: 28, settings: 66, snapshot: 104, a: 146, b: 188, c: 230 },
      // The worked week as one SVG string, set through x-html because an
      // x-for inside <svg> draws nothing. Lanes are rows and days columns;
      // every bar, mark and link carries `ev`, a map from event id to the
      // state it shows under that event. Under the picked event an element in
      // the map takes its state's tone and the rest dim. Colours ride on
      // currentColor under daisyUI text classes, the one family that compiles
      // on a theme colour.
      get ltWeekSvg(){
        const w = this.ltReg?.week;
        if (!w) return '';
        const esc = v => window.esc(v);
        // Lanes sit as close as their labels allow: a label between two lanes
        // needs about 16 units over the 20 a bar takes.
        const X0 = 120, DAY = 120, W = X0 + DAY * 8 + 20, H = 248, HALF = 10;
        const Y = this.LT_ROWS;
        const x = d => X0 + d * DAY;
        const m = this.ltEvent;
        const lit = el => el.ev && el.ev[m];
        const tone = el => lit(el) ? LT_STATE[el.ev[m]].ink : 'text-base-content/60';
        const dim = el => lit(el) ? '' : 'opacity-70';
        const out = ['<svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full block" font-family="inherit" role="img" aria-label="' + esc(this.ltWeekTitle) + '">'];
        w.days.forEach((d, i) => {
          out.push('<line x1="' + x(i) + '" y1="22" x2="' + x(i) + '" y2="' + (H - 6) + '" stroke="currentColor" class="text-base-content/10"/>');
          out.push('<text x="' + (x(i) + 6) + '" y="14" font-size="12" fill="currentColor" class="text-base-content/50">' + esc(d) + '</text>');
        });
        w.lanes.forEach(l => out.push('<text x="8" y="' + (Y[l.id] + 5) + '" font-size="14" font-weight="600" fill="currentColor" class="text-base-content">' + esc(l.name) + '</text>'));
        out.push('<line x1="' + x(0) + '" y1="' + Y.settings + '" x2="' + x(8) + '" y2="' + Y.settings + '" stroke="currentColor" stroke-width="2" class="text-base-content/30"/>');
        // Seed links pass under the bars; push, fetch and never go over them.
        const link = l => {
          const down = Y[l.to] > Y[l.from];
          const y1 = Y[l.from] + (down ? HALF : -HALF);
          const y2 = Y[l.to] + (down ? -HALF - 1 : HALF + 1);
          const xx = x(l.at);
          const dash = l.kind === 'seed' ? '' : ' stroke-dasharray="5 4"';
          const head = down
            ? 'M' + (xx - 5) + ',' + (y2 - 8) + ' L' + xx + ',' + y2 + ' L' + (xx + 5) + ',' + (y2 - 8) + ' z'
            : 'M' + (xx - 5) + ',' + (y2 + 8) + ' L' + xx + ',' + y2 + ' L' + (xx + 5) + ',' + (y2 + 8) + ' z';
          out.push('<g class="' + tone(l) + ' ' + dim(l) + '">');
          out.push('<line x1="' + xx + '" y1="' + y1 + '" x2="' + xx + '" y2="' + (down ? y2 - 6 : y2 + 6) + '" stroke="currentColor" stroke-width="1.6"' + dash + '/>');
          out.push('<path d="' + head + '" fill="currentColor"/>');
          if (l.kind === 'never') {
            const ym = (y1 + y2) / 2;
            out.push('<path d="M' + (xx - 7) + ',' + (ym - 7) + ' L' + (xx + 7) + ',' + (ym + 7) + ' M' + (xx + 7) + ',' + (ym - 7) + ' L' + (xx - 7) + ',' + (ym + 7) + '" stroke="currentColor" stroke-width="2.4"/>');
          }
          if (l.label) {
            const ly = l.kind === 'never' ? Y.c - 28 : Y.settings + 24;
            const push = l.kind === 'push';
            out.push('<text x="' + (push ? xx - 7 : xx + 7) + '" y="' + ly + '" font-size="13" text-anchor="' + (push ? 'end' : 'start') + '" fill="currentColor">' + esc(l.label) + '</text>');
          }
          out.push('</g>');
        };
        w.links.filter(l => l.kind === 'seed').forEach(link);
        w.bars.forEach(b => {
          const x1 = x(b.from), x2 = x(b.to), y = Y[b.lane] - HALF, idle = b.kind === 'idle';
          const box = 'x="' + x1 + '" y="' + y + '" width="' + (x2 - x1) + '" height="' + (HALF * 2) + '" rx="' + (idle ? 0 : 5) + '"';
          out.push('<g class="' + dim(b) + '">');
          out.push('<rect ' + box + ' fill="currentColor" class="text-base-100"/>');
          out.push('<g class="' + tone(b) + '"><rect ' + box + ' fill="currentColor" fill-opacity="' + (idle ? 0.05 : 0.14) + '" stroke="currentColor" stroke-opacity="0.7"' + (idle ? ' stroke-dasharray="4 3"' : '') + '/></g>');
          out.push('<text x="' + (x1 + 9) + '" y="' + (y + 14) + '" font-size="13" fill="currentColor" class="text-base-content">' + esc(b.label) + '</text>');
          out.push('</g>');
        });
        w.links.filter(l => l.kind !== 'seed').forEach(link);
        w.marks.forEach(k => {
          const xx = x(k.at), y = Y[k.lane];
          out.push('<g class="' + tone(k) + ' ' + dim(k) + '">');
          if (k.kind === 'edit') {
            out.push('<path d="M' + xx + ',' + (y - 10) + ' L' + (xx + 10) + ',' + y + ' L' + xx + ',' + (y + 10) + ' L' + (xx - 10) + ',' + y + ' z" fill="currentColor"/>');
            out.push('<text x="' + (xx + 16) + '" y="' + (y - 12) + '" font-size="13" fill="currentColor">' + esc(k.label) + '</text>');
          } else if (k.kind === 'restart') {
            out.push('<path d="M' + (xx + 4) + ',' + (y - 20) + ' L' + (xx - 4) + ',' + (y - 4) + ' L' + (xx + 6) + ',' + (y + 2) + ' L' + (xx - 2) + ',' + (y + 20) + '" fill="none" stroke="currentColor" stroke-width="3"/>');
            out.push('<text x="' + (xx + 10) + '" y="' + (y + 28) + '" font-size="13" fill="currentColor">' + esc(k.label) + '</text>');
          } else if (k.kind === 'reclaim') {
            out.push('<path d="M' + (xx - 8) + ',' + (y - 14) + ' L' + (xx + 8) + ',' + (y + 14) + ' M' + (xx + 8) + ',' + (y - 14) + ' L' + (xx - 8) + ',' + (y + 14) + '" stroke="currentColor" stroke-width="3"/>');
            out.push('<text x="' + (xx + 14) + '" y="' + (y + 5) + '" font-size="13" fill="currentColor">' + esc(k.label) + '</text>');
          } else if (k.kind === 'cliff') {
            // An hour is a twenty-fourth of a day column, too narrow for a
            // bar: a ledge and a drop mark where it runs out. The label sits
            // above the lane, clear of the restart's and the reclaim's.
            out.push('<path d="M' + (xx - 9) + ',' + (y - 14) + ' L' + xx + ',' + (y - 14) + ' L' + xx + ',' + (y + 14) + '" fill="none" stroke="currentColor" stroke-width="3"/>');
            out.push('<text x="' + (xx + 6) + '" y="' + (y - 16) + '" font-size="13" fill="currentColor">' + esc(k.label) + '</text>');
          }
          out.push('</g>');
        });
        out.push('</svg>');
        return out.join('');
      },
    };
  });
}
if (window.Alpine?.data) registerMapLifetimes();
else document.addEventListener('alpine:init', registerMapLifetimes);
(window.__mapParts = window.__mapParts || {}).lifetimes = true;
