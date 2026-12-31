// kits/program-plots.js: the Plots tab of a program (window.ProgramPlots): a tile
// for each plot of its charter, with its heat grid of commits, its files and the
// panels its declaration names, the brief that stands over the tiles or in their
// place, and the frame of the side panel (kits/program-rail.js).
// kits/programs.js groups a registry's rows and packs the tiles.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramPlots = {
  seats({ pc, wash, PART_SEAT }) {
    // A label a narrow tile may cut short: whole in a title-tip, and only
    // where it was cut, measured again when the columns change.
    const fitLabel = (text, extra = '') => `class="min-w-0 truncate${extra}"
                                                x-effect="areaCols; tabOf(p); fitTip($el, ${text})"`;
    // A panel's head, the one line every kind opens with: its kind's icon, its
    // source, what it is grouped by, and its count. What it is grouped by gives
    // way first, and on a tile too narrow for it (a phone's) it is left out:
    // the groups under it say it.
    const panelHead = (icon, src, by, count, byWhole) => `
                                  <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                    <i class="ph ${icon} shrink-0 text-sm"></i>${src}
                                    ${by ? byWhole ? `<span class="shrink-0 whitespace-nowrap" x-text="${by}"></span>` : `<span ${fitLabel(by, ' shrink-[10] hidden @min-[12rem]:block')} x-text="${by}"></span>` : ''}
                                    ${count ? `<span class="ml-auto shrink-0 tabular-nums whitespace-nowrap" x-text="${count}"></span>` : ''}
                                  </div>`;
    const regLink = (expr, repoExpr = 'pn.repo') => `<a x-blob="peek(${repoExpr} ? { repo: ${repoExpr} } : p, ${expr})" class="min-w-0 truncate font-medium rounded-sm transition-colors hover:text-primary"
                                 :class="fileHover === t.a.key + '|' + ${expr} && 'bg-primary/10 text-primary'" :data-panel-file="${expr}"
                                 @mouseenter="fileHover = t.a.key + '|' + ${expr}" @mouseleave="fileHover = ''" x-text="regName(${expr})"></a>`;
    // A read that has not landed, said once for every kind.
    const panelState = expr => `
                                  <p x-show="${expr} === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                                  <p x-show="${expr} === 'locked'" class="text-sm text-base-content/50">Sign in to read it.</p>
                                  <p x-show="${expr} === 'missing'" class="text-sm text-base-content/50">Not there at this revision.</p>
                                  <p x-show="${expr} === 'error'" class="text-sm text-error">Could not read it.</p>`;
    // What working means for a tile's measure, in the chart panel-tip.
    const meansButton = (cls, size) => `<button type="button" x-show="t.a.measure.means" data-chart-tip data-area-means
                                                @click="toggleChartTip('w:' + t.a.key, $el, meansTip(t.a))"
                                                @mouseenter="hoverChartTip('w:' + t.a.key, $el, meansTip(t.a))" @mouseleave="leaveChartTip()"
                                                class="shrink-0 rounded hover:text-primary ${cls}" aria-label="What working means"
                                                :class="chartTipIs('w:' + t.a.key) && 'text-primary'">
                                          <i class="ph ph-target ${size}"></i></button>`;
    // What a gallery leaves out, as the last item of its row.
    const galleryMore = `<span x-show="galleryShown(g, pn, t.span).more" class="shrink-0 px-1 text-xs tabular-nums text-base-content/50" data-gallery-more
                                            x-text="'+' + galleryShown(g, pn, t.span).more"></span>`;
    // The tiles, the program at a glance, with `p` in scope and the program's
    // colour as --program. A tile an area, every one at once and
    // each at word size, so a phone holds them side by side: a top line (the
    // area's icon in the program's colour, which opens its Covers sentence in a
    // panel-tip, its name, and its heat grid, the icon's height), the
    // files its Covers cell links that no panel's head names, then the panels
    // its declaration names (programs[].areas), each drawn in one shared style:
    // a measure as a sparkline of its weekly share (the full chart is the
    // Measures tab's), a breakdown a line a group, a gallery as chips, and
    // groups as one row of icon chips, each opening its rows in a panel-tip. On a
    // phone every tile is half the width; where the pane holds more columns a
    // tile is as wide as its panels ask (Programs.panelWeight), the rows in the
    // charter's order (Programs.tileSpans). Either way a tile spans pixel rows
    // by its height (watchTile), so a short one leaves no hole under it.
    const areasPanel = `
                  <div class="flex flex-col gap-2 min-w-0" data-pattern="card-grid">
                    <!-- Where not every linked path was read, how many were,
                         said once for every tile's grid. -->
                    <span x-show="activityOf(p).total && activityOf(p).read.length < activityOf(p).total"
                          class="self-end px-1 text-xs tabular-nums text-base-content/45" :data-title-tip="activityOf(p).left?.tip || 'Signed in, every linked path is read'" data-program-areas-read
                          x-text="'From ' + activityOf(p).read.length + ' of ' + activityOf(p).total + ' paths'"></span>
                    <!-- Tiles in the charter's order, each as tall as its
                         content, on rows a pixel tall that each tile spans by
                         its height (watchTile), so a short tile leaves no hole
                         under it and the next one rises into the space; the
                         grid places them in order and never back up. -->
                    <div class="grid gap-x-2 sm:gap-x-3 gap-y-2 sm:gap-y-3 items-start" :style="'grid-template-columns:repeat(' + areaCols + ',minmax(0,1fr))' + (packs() ? ';grid-auto-rows:1px;row-gap:0' : '')"
                         data-part="list" data-program-tiles :data-cols="areaCols" x-init="watchTiles($el)">
                      <!-- Beside the side panel a tap on a tile, off its
                           controls, picks its area, and a tile and its
                           commits mark each other under the pointer. -->
                      <template x-for="t in tilesOf(p)" :key="t.a.key">
                        <article class="@container flex flex-col gap-2 min-w-0 p-2 sm:p-3 rounded-xl border border-base-300 bg-base-100 shadow-sm transition-[box-shadow,border-color] @min-[60rem]:cursor-pointer @min-[60rem]:hover:border-[${wash(45)}]"
                                 :class="isPicked(t.a) ? 'ring-2 ring-[${pc}]' : tileHot(t.a) ? 'ring-2 ring-[${pc}]/40' : ''"
                                 x-effect="if (isPicked(t.a) && tabOf(p) === 'areas') $nextTick(() => $el.scrollIntoView?.({block:'nearest'}))"
                                 :style="{ gridColumn: 'span ' + t.span }" :data-span="t.span" :data-want="t.want" x-init="watchTile($el)"
                                 @click="tileClick(t.a, $event)" @mouseenter="hoverArea = t.a.key" @mouseleave="hoverArea = ''"
                                 :data-picked="isPicked(t.a) ? '' : null" :data-hot="tileHot(t.a) ? '' : null"
                                 data-part="item" data-program-area :data-area="t.a.key">
                          <header class="flex flex-col gap-1.5 min-w-0">
                            <!-- The icon, which opens what the area covers in
                                 the charter's words and wears the info mark as
                                 the program's mark wears its caret, so the name
                                 keeps the line's width; the name, cut short
                                 before the grid gives way; the heat grid. -->
                            <div class="flex items-start gap-1 sm:gap-1.5 min-w-0" data-part="title">
                              <button type="button" :disabled="!t.a.covers" data-chart-tip data-area-covers data-area-icon :data-icon="t.icon"
                                      @click="toggleChartTip('c:' + t.a.key, $el, coversTip(t.a))"
                                      @mouseenter="hoverChartTip('c:' + t.a.key, $el, coversTip(t.a))" @mouseleave="leaveChartTip()"
                                      class="relative shrink-0 size-7 rounded-lg grid place-items-center bg-[${wash(12)}] text-[${pc}] transition-shadow hover:ring-2 hover:ring-[${pc}]/30"
                                      :class="chartTipIs('c:' + t.a.key) && 'ring-2 ring-[${pc}]/40'" :aria-label="'What ' + t.a.label + ' covers'">
                                <i class="text-lg" :class="[t.icon.startsWith('ph-') ? 'ph-duotone' : '', t.icon]"></i>
                                <i x-show="t.a.covers" class="ph-bold ph-info absolute -bottom-1 -right-1 text-[10px] leading-none rounded-full bg-base-100 p-px text-base-content/50"></i></button>
                              <h3 class="min-w-0 truncate flex-1 py-1 text-sm font-bold leading-5 tracking-tight rounded-sm" x-html="t.a.area"
                                  :data-title-tip="areaTip(p, t.a).text" :data-title-tip-lead="areaTip(p, t.a).lead" :data-title-tip-lead-icon="areaTip(p, t.a).icon"
                                  :tabindex="railOn ? 0 : null" :role="railOn ? 'button' : null" :aria-pressed="railOn ? String(isPicked(t.a)) : null"
                                  @keydown="tileKey(t.a, $event)"></h3>
                              <!-- The heat grid, read as a calendar: a row a
                                   week, the newest at the bottom, a column a
                                   weekday from Monday, each day shaded by its
                                   commits to what the area links; as tall as
                                   the icon, so a little wider, and padded only
                                   to that height, the name's pixel kept. Its
                                   span in a title-tip; a day with commits
                                   opens them. -->
                              <template x-for="h in (t.a.docs.length ? [heatOf(p, t.a)] : [])" :key="t.a.key">
                                <div class="shrink-0 h-7 grid grid-cols-[repeat(7,6px)] grid-rows-[repeat(4,6px)] gap-px py-[0.5px] rounded-[3px] overflow-hidden"
                                     :class="h.state === 'unread' ? 'outline-1 outline-dashed -outline-offset-1 outline-[color-mix(in_oklab,var(--color-base-content)_25%,transparent)]' : h.state === 'loading' ? 'motion-safe:animate-pulse' : ''"
                                     role="group" :aria-label="h.tip"
                                     :data-title-tip="dayOpenIn(t.a) ? null : h.tip"
                                     data-area-heat :data-area-state="h.state" :data-count="h.count">
                                  <template x-for="d in h.days" :key="d.day">
                                    <button type="button" :disabled="d.n < 1" data-chart-tip :data-day="d.day" :data-n="d.n" :data-future="d.future ? '' : null"
                                            class="block rounded-[1px]" :class="(chartTipIs('d:' + t.a.key + ':' + d.day) || dayHot(t.a, d)) && 'outline-1 outline-[var(--color-base-content)]'"
                                            :data-hot="dayHot(t.a, d) ? '' : null"
                                            :style="'background:' + heatFill(d, h.state)"
                                            @click="d.n > 0 && openDay(t.a, d, $el)"
                                            :aria-label="d.n > 0 ? dayTip(d).title + ': ' + dayTip(d).sub : null"></button>
                                  </template>
                                </div>
                              </template>
                            </div>
                            <!-- The plot's line from the brief, what a viewer
                                 reads it for. -->
                            <p x-show="briefLine(p, t.a)" class="text-sm leading-5 text-base-content/70 break-words" data-area-line x-text="briefLine(p, t.a)"></p>
                            <!-- The files it links, less any a panel's head
                                 names, cut short where the tile is narrow. -->
                            <div x-show="t.chips.length" class="flex flex-wrap gap-1 min-w-0" data-part="links" data-area-docs>
                              <template x-for="d in t.chips" :key="d.path">
                                <a :href="d.dir ? treeHref(p, d.path) : peekHref(p, d.path)" target="_blank" rel="noopener" :data-peek="d.dir ? null : peek(p, d.path)"
                                   @click="if (!d.dir && !$event.metaKey && !$event.ctrlKey && !$event.shiftKey) { $event.preventDefault(); openFile(p, d.path); }"
                                   @mouseenter="fileHover = t.a.key + '|' + d.path" @mouseleave="fileHover = ''"
                                   class="inline-flex items-center gap-1 min-w-0 max-w-full rounded-md px-1.5 text-xs leading-5 font-medium transition-colors"
                                   :class="fileHover === t.a.key + '|' + d.path ? 'bg-primary/10 text-primary' : 'bg-base-200/70 text-base-content/70 hover:text-primary'"
                                   :data-area-doc="d.path">
                                  <i class="ph text-sm shrink-0" :class="d.icon"></i><span ${fitLabel('d.path')} x-text="d.name"></span></a>
                              </template>
                            </div>
                          </header>
                          <!-- The panels, unboxed, since the tile is their box:
                               each opens with its head line, and panels in a
                               line share its height. -->
                          <div x-show="t.panels.length" class="flex flex-wrap items-stretch content-start gap-x-4 gap-y-2 min-w-0" data-part="body">
                            <template x-for="(pn, j) in t.panels" :key="t.a.key + ':' + j">
                              <section class="min-w-0 flex flex-col gap-1.5"
                                       :class="pn.kind === 'measure' && !t.a.measure.addr && 'rounded-lg border border-dashed border-base-300 px-2 py-1.5'"
                                       :style="pn.w ? 'flex:' + pn.w + ' 1 12rem' : 'flex:1 1 100%'" :data-panel="pn.kind">
                                <!-- measure: the marked category and its share of
                                     the last week, with what working means
                                     behind the target beside it; under them a
                                     sparkline the panel's width, a bar a week,
                                     the share on the baseline in the program's
                                     colour. -->
                                <template x-if="pn.kind === 'measure' && t.a.measure.addr">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-measure :data-measure="measureName(t.a.measure.addr)">
                                    ${panelHead('ph-chart-bar', `<template x-if="!measureFolder(t.a.measure.addr)"><a x-blob="measurePeek(t.a.measure.addr)" class="min-w-0 truncate font-mono hover:text-primary" x-text="measureName(t.a.measure.addr).replace(/\\.json$/, '')"></a></template><template x-if="measureFolder(t.a.measure.addr)"><a :href="folderHref(t.a.measure.addr)" target="_blank" rel="noopener" class="min-w-0 truncate font-mono hover:text-primary" x-text="measureName(t.a.measure.addr)"></a></template>`, 'measureRange(t.a.measure.addr)', '', true)}
                                    ${panelState('measureState(t.a.measure.addr)')}
                                    <div x-show="measureView(t.a.measure.addr)?.weeks?.length" class="flex flex-col gap-1 min-w-0 text-sm" data-area-spark>
                                      <div class="flex items-center gap-1.5 min-w-0">
                                        <span ${fitLabel("measureMarked(t.a.measure.addr)?.label || ''", ' flex-1')} x-text="measureMarked(t.a.measure.addr)?.label"></span>
                                        <span class="shrink-0 font-semibold tabular-nums" x-text="measureMarked(t.a.measure.addr)?.last"></span>
                                        ${meansButton('inline-flex text-base-content/40 transition-colors', 'text-sm')}
                                      </div>
                                      <div class="relative h-6 pointer-coarse:h-8 flex items-stretch justify-end gap-[2px] min-w-0 overflow-hidden">
                                        <!-- A week's bar is too thin for a finger, so on a
                                             touch screen the strip opens the Measures tab. -->
                                        <button type="button" class="absolute inset-0 z-[1] hidden pointer-coarse:block cursor-pointer" data-spark-open aria-label="Open the Measures tab" @click="setTab('measures')"></button>
                                        <template x-for="w in tileWeeks(t.a.measure.addr)" :key="w.week">
                                          <button type="button" data-chart-tip :data-week="w.week"
                                                  @click="toggleChartTip('a:' + t.a.key + ':' + w.week, $el, measureTip(t.a.measure.addr, w))"
                                                  @mouseenter="hoverChartTip('a:' + t.a.key + ':' + w.week, $el, measureTip(t.a.measure.addr, w))" @mouseleave="leaveChartTip()"
                                                  :aria-label="'Week of ' + weekLabel(w.week) + ': ' + (w.share || 'none')"
                                                  class="flex-1 min-w-[3px] max-w-3 flex flex-col-reverse rounded-[2px] overflow-hidden bg-base-content/10"
                                                  :class="[w.partial ? 'opacity-50' : '', chartTipIs('a:' + t.a.key + ':' + w.week) ? 'ring-2 ring-[${pc}]/40' : '']">
                                            <span class="block w-full shrink-0 bg-[${pc}]" :style="'height:' + markedPct(t.a.measure.addr, w) + '%'"></span>
                                          </button>
                                        </template>
                                      </div>
                                    </div>
                                    <!-- A daily measure: its first figure, the
                                         last day's value, and a bar a day. -->
                                    <div x-show="measureView(t.a.measure.addr)?.kind === 'daily'" class="flex flex-col gap-1 min-w-0 text-sm" data-area-daily>
                                      <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="flex-1 truncate" x-text="measureView(t.a.measure.addr)?.vals[0]?.name"></span>
                                        <span class="shrink-0 font-semibold tabular-nums" x-text="measureDayLast(t.a.measure.addr, measureView(t.a.measure.addr)?.vals[0]?.key)"></span>
                                        ${meansButton('inline-flex text-base-content/40 transition-colors', 'text-sm')}
                                      </div>
                                      <div class="h-6 flex items-stretch justify-end gap-px min-w-0 overflow-hidden">
                                        <template x-for="d in tileDays(t.a.measure.addr)" :key="d.day">
                                          <span class="flex-1 min-w-0.5 max-w-3 flex flex-col-reverse rounded-xs overflow-hidden bg-base-content/10" :data-title-tip="d.day + ': ' + d.label">
                                            <span class="block w-full shrink-0 bg-[${pc}]" :style="'height:' + d.pct + '%'"></span>
                                          </span>
                                        </template>
                                      </div>
                                    </div>
                                    <!-- Load times filed by day: the slowest of each device, and the way to the rest. -->
                                    <template x-if="measureView(t.a.measure.addr)?.kind === 'filed'">
                                      <button type="button" class="grid gap-2 min-w-0 text-left cursor-pointer hover:text-primary" data-area-filed @click="setTab('measures')" x-html="filedTile(t.a.measure.addr)"></button>
                                    </template>
                                    <div x-show="measureView(t.a.measure.addr)?.kind === 'snapshot'" class="flex flex-col gap-1 min-w-0 text-sm" data-area-snapshot>
                                      <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="flex-1 truncate" x-text="(measureView(t.a.measure.addr)?.snapshot?.inSync ?? 0) + '/' + (measureView(t.a.measure.addr)?.snapshot?.total ?? 0) + ' in sync'"></span>
                                        ${meansButton('inline-flex text-base-content/40 transition-colors', 'text-sm')}
                                      </div>
                                      <div class="h-1.5 w-full rounded-full overflow-hidden flex bg-base-content/10">
                                        <span class="block h-full shrink-0 bg-[${pc}]"
                                              :style="'width:' + (measureView(t.a.measure.addr)?.snapshot?.total ? 100 * measureView(t.a.measure.addr).snapshot.inSync / measureView(t.a.measure.addr).snapshot.total : 0) + '%'"></span>
                                      </div>
                                    </div>
                                  </div>
                                </template>
                                <!-- A Measures row that names no measure yet: the
                                     charter's own words, muted. -->
                                <template x-if="pn.kind === 'measure' && !t.a.measure.addr">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-measure="none">
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph ph-chart-bar shrink-0 text-sm"></i><span class="min-w-0 truncate">No measure yet</span>
                                      ${meansButton('ml-auto', 'text-base')}
                                    </div>
                                    <p x-show="t.a.measure.cell" class="text-sm text-base-content/50 break-words" x-html="t.a.measure.cell"></p>
                                  </div>
                                </template>
                                <!-- breakdown: a registry grouped by one column, a
                                     line a group, a thin bar along its foot
                                     against the largest, inside the line's own
                                     box rather than a line of its own. -->
                                <template x-if="pn.kind === 'breakdown' && !pn.fold">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-breakdown :data-registry="pn.registry" :data-by="pn.by">
                                    ${panelHead('ph-file-csv', regLink('pn.registry'), "'by ' + pn.by", 'countOf(breakdownOf(p, pn))')}
                                    ${panelState('breakdownOf(p, pn).state')}
                                    <ul x-show="breakdownOf(p, pn).state === 'ok'" class="flex flex-col gap-0.5 min-w-0">
                                      <template x-for="g in breakdownOf(p, pn).groups" :key="g.key">
                                        <li class="flex items-start gap-x-1.5 min-w-0 text-sm leading-5" data-breakdown-group :data-group="g.key" :data-n="g.n">
                                          <i x-show="g.icon" class="ph shrink-0 w-4 text-base leading-5 text-base-content/55" :class="g.icon"></i>
                                          <div class="relative flex-1 flex items-center gap-1.5 min-w-0 pb-1">
                                            <span ${fitLabel('g.label', ' flex-1')} x-text="g.label"></span>
                                            <span class="shrink-0 tabular-nums font-medium" :class="g.n ? '' : 'text-base-content/40'" x-text="g.n.toLocaleString()"></span>
                                            <span class="absolute bottom-0 inset-x-0 h-[3px] rounded-full bg-base-content/10 overflow-hidden">
                                              <span class="block h-full rounded-full bg-base-content/40" data-bar :style="'width:' + g.pct + '%'"></span></span>
                                          </div>
                                        </li>
                                      </template>
                                    </ul>
                                    <p x-show="breakdownOf(p, pn).rest.groups" class="text-xs tabular-nums text-base-content/50"
                                       x-text="'and ' + breakdownOf(p, pn).rest.n.toLocaleString() + ' in ' + window.plural(breakdownOf(p, pn).rest.groups, 'more group')"></p>
                                  </div>
                                </template>
                                <!-- A breakdown declared fold: its head line
                                     alone, which opens every group, its icon,
                                     count and share, in the chart panel-tip, for
                                     a tile with no height to spare. -->
                                <template x-if="pn.kind === 'breakdown' && pn.fold">
                                  <div class="flex flex-col min-w-0" data-area-breakdown data-fold :data-registry="pn.registry" :data-by="pn.by">
                                    <button type="button" :disabled="breakdownOf(p, pn).state !== 'ok'" data-chart-tip data-panel-head
                                            aria-haspopup="dialog" :aria-expanded="String(chartTipIs('f:' + t.a.key + ':' + pn.registry))"
                                            @click="toggleChartTip('f:' + t.a.key + ':' + pn.registry, $el, foldTip(p, pn))"
                                            @mouseenter="hoverChartTip('f:' + t.a.key + ':' + pn.registry, $el, foldTip(p, pn))" @mouseleave="leaveChartTip()"
                                            class="-mx-1 px-1 h-6 flex items-center gap-1.5 min-w-0 rounded-md text-left text-xs leading-4 transition-colors"
                                            :class="chartTipIs('f:' + t.a.key + ':' + pn.registry) ? 'bg-primary/10 text-primary' : 'text-base-content/50 hover:text-primary'">
                                      <i class="ph ph-file-csv shrink-0 text-sm"></i>
                                      <span class="min-w-0 truncate font-medium" x-text="regName(pn.registry)"></span>
                                      <span ${fitLabel("'by ' + pn.by", ' shrink-[10] hidden @min-[12rem]:block')} x-text="'by ' + pn.by"></span>
                                      <span class="ml-auto shrink-0 tabular-nums" x-text="countOf(breakdownOf(p, pn))"></span>
                                      <i class="ph ph-caret-down shrink-0 text-xs text-base-content/40"></i></button>
                                    ${panelState('breakdownOf(p, pn).state')}
                                  </div>
                                </template>
                                <!-- groups: one row of chips for a run of groups
                                     panels, each registry named once in the head
                                     with its count; a chip a group, its icon and
                                     count, which opens the group's rows in the
                                     chart panel-tip, a name each opening its
                                     file. Four chips to a phone's half-width
                                     tile, so its row wraps once. -->
                                <template x-if="pn.kind === 'groups'">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-groups>
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph ph-file-csv shrink-0 text-sm"></i>
                                      <template x-for="(q, k) in pn.parts" :key="q.sig">
                                        <span class="contents">
                                          <template x-if="k"><span class="shrink-0" aria-hidden="true">·</span></template>
                                          ${regLink('q.registry', 'q.repo')}
                                          <span class="shrink-0 tabular-nums" x-text="groupsOf(p, q).state === 'ok' ? groupsOf(p, q).total.toLocaleString() : ''"></span>
                                        </span>
                                      </template>
                                    </div>
                                    ${panelState('groupsState(p, pn)')}
                                    <div x-show="groupsState(p, pn) === 'ok'" class="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1 min-w-0">
                                      <template x-for="c in chipsOf(p, pn, t.a.key)" :key="c.key">
                                        <button type="button" :disabled="!c.g.n" data-chart-tip data-groups-chip :data-group="c.g.key" :data-n="c.g.n" :data-registry="c.q.registry"
                                                aria-haspopup="dialog" :aria-expanded="String(chartTipIs(c.tip))" :aria-label="c.g.label + ': ' + c.g.n"
                                                @click="toggleChartTip(c.tip, $el, groupTip(p, c.q, c.g))"
                                                @mouseenter="hoverChartTip(c.tip, $el, groupTip(p, c.q, c.g))" @mouseleave="leaveChartTip()"
                                                class="h-6 min-w-0 inline-flex items-center justify-center gap-0.5 rounded-full px-1 text-xs tabular-nums transition-colors"
                                                :class="chartTipIs(c.tip) ? 'bg-primary/10 text-primary' : c.g.n ? 'bg-base-200/70 text-base-content/70 hover:text-primary' : 'bg-base-200/40 text-base-content/30'">
                                          <i class="ph-duotone shrink-0 text-sm" :class="c.g.icon || 'ph-circle'"></i><span x-text="c.g.n"></span></button>
                                      </template>
                                    </div>
                                  </div>
                                </template>
                                <!-- gallery: items as small thumbnails, chips with
                                     their marks, plain chips or dated rows, as
                                     their content asks (galleryOf). -->
                                <template x-for="g in (pn.kind === 'gallery' ? [galleryOf(p, pn)] : [])" :key="pn.sig">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-gallery :data-layout="g.layout">
                                    <div class="flex items-center gap-1.5 min-w-0 text-xs leading-4 text-base-content/50" data-panel-head>
                                      <i class="ph shrink-0 text-sm" :class="g.icon"></i>
                                      <template x-if="pn.registry">${regLink('pn.registry')}</template>
                                      <template x-if="pn.source === 'research'"><a x-blob="peek(pn.repo ? { repo: pn.repo } : p, '.web-tools.json')" class="min-w-0 truncate font-medium hover:text-primary">research</a></template>
                                      <template x-if="pn.source === 'repos'"><button type="button" @click="openRepos()" class="min-w-0 truncate font-medium hover:text-primary">Estate</button></template>
                                      <span class="ml-auto shrink-0 tabular-nums" x-text="countOf(g)"></span>
                                    </div>
                                    ${panelState('g.state')}
                                    <div x-show="g.layout === 'thumbs'" class="flex items-center gap-1.5 min-w-0">
                                      <div class="flex-1 grid gap-1.5 min-w-0" :style="'grid-template-columns:repeat(' + (galleryShown(g, pn, t.span).cols || 1) + ',minmax(0,1fr))'">
                                        <template x-for="it in (g.layout === 'thumbs' ? galleryShown(g, pn, t.span).items : [])" :key="it.key">
                                          <a :href="it.href || null" target="_blank" rel="noopener" class="group flex flex-col gap-0.5 min-w-0" data-gallery-item>
                                            <img :src="it.thumb" alt="" loading="lazy" class="block w-full aspect-[4/3] object-cover object-top rounded-md border border-base-300 bg-base-100 transition-colors group-hover:border-[${pc}]">
                                            <span class="truncate text-sm leading-5 text-base-content/70 group-hover:text-primary" x-text="it.label"></span></a>
                                        </template>
                                      </div>
                                      ${galleryMore}
                                    </div>
                                    <div x-show="g.layout === 'icons'" class="flex flex-wrap items-center gap-1 min-w-0">
                                      <template x-for="it in (g.layout === 'icons' ? galleryShown(g, pn, t.span).items : [])" :key="it.key">
                                        <div class="relative inline-flex items-center gap-1 min-w-0 max-w-full rounded-full bg-base-200/70 px-1.5 pointer-coarse:min-h-8 pointer-coarse:px-2 text-sm leading-5 transition-colors has-[button:hover]:text-primary" data-gallery-item>
                                          <button type="button" x-show="!!it.repo" @click="openRepoOf(it.repo)" :aria-label="'Open ' + it.repo" x-html="it.markHtml"
                                                  class="shrink-0 inline-flex text-sm leading-none text-base-content/70 after:absolute after:inset-0 after:rounded-full"></button>
                                          <span x-show="!it.repo" x-html="it.markHtml" class="shrink-0 inline-flex text-sm leading-none text-base-content/70"></span>
                                          <span ${fitLabel('it.label')} x-text="it.label"></span>
                                        </div>
                                      </template>
                                      ${galleryMore}
                                    </div>
                                    <div x-show="g.layout === 'chips'" class="flex flex-wrap items-center gap-1 min-w-0">
                                      <template x-for="it in (g.layout === 'chips' ? galleryShown(g, pn, t.span).items : [])" :key="it.key">
                                        <a x-blob="it.peek || ''" class="inline-flex min-w-0 max-w-full items-center rounded-full bg-base-200/70 px-1.5 pointer-coarse:min-h-8 pointer-coarse:px-2 text-sm leading-5 hover:text-primary" data-gallery-item
                                           ><span ${fitLabel('it.label')} x-text="it.label"></span></a>
                                      </template>
                                      ${galleryMore}
                                    </div>
                                    <ul x-show="g.layout === 'rows'" class="flex flex-col gap-0.5 min-w-0">
                                      <template x-for="it in (g.layout === 'rows' ? galleryShown(g, pn, t.span).items : [])" :key="it.key">
                                        <li class="flex items-baseline gap-2 min-w-0" data-gallery-item>
                                          <span x-show="g.items.some(x => x.day)" class="shrink-0 w-12 text-xs tabular-nums text-base-content/50" x-text="it.day"></span>
                                          <a x-blob="it.peek || ''" class="min-w-0 truncate text-sm leading-5 pointer-coarse:py-1.5 hover:text-primary" x-text="it.label"></a></li>
                                      </template>
                                      <li x-show="galleryShown(g, pn, t.span).more" class="text-xs tabular-nums text-base-content/50" data-gallery-more
                                          x-text="'+' + galleryShown(g, pn, t.span).more"></li>
                                    </ul>
                                  </div>
                                </template>
                                <!-- views: the area's app views, as the masthead's
                                     menu lists the program's. -->
                                <template x-if="pn.kind === 'views'">
                                  <div class="flex flex-col gap-1.5 min-w-0" data-area-views>
                                    ${panelHead('ph-app-window', '<span>Views</span>', '', '')}
                                    <div class="flex flex-wrap gap-x-3 gap-y-1">
                                      <template x-for="v in viewsOf(p, t.a, pn)" :key="v">
                                        <a :href="viewHref(v)" @click="LinkRoute.follow($event)"
                                           class="inline-flex items-center gap-1.5 text-sm leading-6 text-base-content/80 hover:text-primary" data-area-view>
                                          <i class="ph text-base text-base-content/50" :class="viewIcon(v)"></i><span x-text="viewLabel(v)"></span></a>
                                      </template>
                                    </div>
                                  </div>
                                </template>
                              </section>
                            </template>
                          </div>
                        </article>
                      </template>
                    </div>
                  </div>`;
    const railFrame = `
                <aside class="hidden @min-[60rem]:flex flex-col min-h-0 min-w-0 my-1 rounded-xl border border-base-300 bg-base-100 shadow-sm overflow-hidden"
                       aria-label="Changes and inquiries" data-program-rail>
                  ${PART_SEAT('rail', 'rail', "openPart('rail')")}
                </aside>`;
    return {
      areas: `
                <!-- Areas: the program at a glance (areasPanel), in the program's
                     own colour; without a Plots table, the charter's first
                     paragraph. Where the pane is wide (its container query,
                     60rem inside its padding) the tiles take two thirds and the
                     side panel (railFrame) the rest, each column the pane's
                     height and scrolling on its own, so the page stays still. -->
                <div x-show="tabOf(p) === 'areas'" role="tabpanel" x-init="watchRail($el)" x-effect="visible && tabOf(p) === 'areas' && loadPlots(p)" data-program-areas :style="{ '--program': programColor(p) }"
                     class="min-w-0 pb-8 @min-[60rem]:pb-3 @min-[60rem]:h-full @min-[60rem]:grid @min-[60rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @min-[60rem]:grid-rows-[minmax(0,1fr)] @min-[60rem]:gap-x-3">
                  <div class="min-w-0 @min-[60rem]:min-h-0 @min-[60rem]:overflow-y-auto @min-[60rem]:[scrollbar-gutter:stable] @min-[60rem]:-mx-1 @min-[60rem]:p-1" data-program-tiles-col>
                    <p x-show="charterOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                    <p x-show="charterOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="charterOf(p).err"></p>
                    <p x-show="briefOf(p).state === 'error'" class="mb-3 text-sm text-error" data-program-brief-error x-text="'The brief could not be read: ' + briefOf(p).err"></p>
                    <!-- With a brief: its mission over the tiles, and a switch
                         between the tiles and the brief in full, which copies
                         itself as Markdown. -->
                    <div x-show="briefOf(p).brief" class="flex flex-wrap items-start gap-x-4 gap-y-2 mb-3" data-program-brief-lead>
                      <p x-show="!briefShown(p) && briefOf(p).brief?.mission" class="grow basis-[18rem] min-w-0 text-lg leading-7 font-medium"
                         data-program-mission x-text="briefOf(p).brief?.mission"></p>
                      <div class="ml-auto shrink-0 flex items-center gap-1">
                        <button type="button" x-show="briefShown(p)" @click="copyBrief(p)" data-program-brief-copy
                                class="flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary px-2 py-1 rounded-lg hover:bg-base-200 transition-colors cursor-pointer">
                          <i class="ph text-base" :class="copied === 'brief' ? 'ph-check' : 'ph-copy'"></i><span x-text="copied === 'brief' ? 'Copied' : 'Copy as Markdown'"></span></button>
                        <div class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5" role="group" aria-label="Show" data-program-brief-switch>
                          <template x-for="m in [{ k: false, n: 'Tiles', i: 'ph-squares-four' }, { k: true, n: 'Brief', i: 'ph-article' }]" :key="m.n">
                            <button type="button" @click="briefOn = m.k" :aria-pressed="String(briefOn === m.k)" :data-brief-mode="m.n"
                                    class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                    :class="briefOn === m.k ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                              <i class="ph text-base" :class="m.i"></i><span x-text="m.n"></span></button>
                          </template>
                        </div>
                      </div>
                    </div>
                    <template x-if="briefShown(p)">
                      <div class="@container flex flex-col gap-10 pb-4" data-pattern="fields" data-program-brief>
                        <div x-show="briefOf(p).brief.mission" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Mission</div>
                          <p class="text-2xl leading-9 font-medium" x-text="briefOf(p).brief.mission"></p>
                        </div>
                        <div x-show="briefPlotsOf(p).length" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Plots</div>
                          <ol class="flex flex-col gap-5">
                            <template x-for="x in briefPlotsOf(p)" :key="x.name">
                              <li class="grid grid-cols-[2rem_1fr] items-baseline" data-brief-plot :data-plot="x.name">
                                <i class="text-xl text-[var(--program)]" :class="[x.icon.startsWith('ph-') ? 'ph-duotone' : '', x.icon]"></i>
                                <div class="text-xl leading-8">
                                  <span class="font-semibold" x-text="x.name + '.'"></span>
                                  <span x-text="' ' + x.line"></span>
                                </div>
                              </li>
                            </template>
                          </ol>
                        </div>
                        <div x-show="briefOf(p).brief.reading.length" class="grid gap-x-8 gap-y-3 @3xl:grid-cols-[7rem_1fr]">
                          <div class="text-sm uppercase tracking-widest text-base-content/40">Reading</div>
                          <div class="flex flex-col gap-3">
                            <template x-for="r in briefOf(p).brief.reading" :key="r.repo + ':' + r.path">
                              <div class="text-lg leading-7" data-brief-reading>
                                <a :href="briefUrl(p, r)" target="_blank" rel="noopener"
                                   class="font-mono text-sm underline underline-offset-4 decoration-[var(--color-base-300)] hover:text-primary"
                                   x-text="(r.repo ? r.repo.split('/')[1] + ' ' : '') + r.path"></a>
                                <span x-show="r.private" class="text-sm uppercase tracking-widest text-base-content/40"> private</span>
                                <span class="text-base-content/70" x-text="' ' + r.gloss"></span>
                              </div>
                            </template>
                          </div>
                        </div>
                      </div>
                    </template>
                    <div x-show="!briefShown(p)">
                      <template x-if="charterOf(p).areas.length">${areasPanel}</template>
                    </div>
                    <div x-show="charterOf(p).state === 'ok' && !charterOf(p).areas.length" class="flex flex-col items-start gap-2" data-program-lead>
                      <p x-show="charterOf(p).lead" class="text-base text-base-content/80 break-words" x-html="charterOf(p).lead"></p>
                      <button type="button" @click="openCharter(p)" class="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-primary">
                        <i class="ph ph-file-text"></i><span>Read the charter</span></button>
                    </div>
                    <!-- The messages on the charter (kits/program-talk.js). -->
                    ${PART_SEAT('talk', 'talk', "openPart('talk')")}
                  </div>${railFrame}
                </div>`,
    };
  },
  members({ HUB, PROGRAM_HEAT_WEEKS, RAIL_STEP, keep, memoPanel, dayWords, textOf }) {
    // The weeks a tile's sparkline draws at most, the newest; the Measures tab
    // draws them all.
    const TILE_WEEKS = 26;
    // A file's bytes on raw.githubusercontent, which is not rate-limited, and a
    // page on the repository's Pages site.
    const rawUrl = (p, path) => new window.GH({ repo: p.repo, ref: p.ref || 'main' }).rawUrl(path);
    const pagesUrl = (p, path) => { const [owner, name] = p.repo.split('/'); return 'https://' + owner + '.github.io/' + name + '/' + path; };
    // An area's heat grid, by the commits it was counted from, kept outside the
    // component so drawing a tile never writes reactive state.
    const HEATS = new WeakMap();
    // The tile grid's observer, which counts the columns the pane holds; kept
    // out of the component's reactive state, as a DOM object must be.
    let tilesRO = null, heightsRO = null, railRO = null, spanFrame = 0;
    const spanQueue = new Map();
    return {
      areaCols: 1,       // the columns the tile grid holds at the pane's width
      fileHover: '',     // area|path: a file a tile names, under the pointer
      // ── The brief ────────────────────────────────────────────────────────
      // brief.json in the program's folder: its mission, a line a plot and
      // its reading, written for display. The mission leads the Plots tab,
      // each line sits under its tile's name, and the whole shows in place of
      // the tiles as the Map's Purpose shows, copied as Markdown from the data.
      // A program without the file shows the tab as it was.
      briefOf(p){ return this.briefs[p.key] || { state: p.path ? 'loading' : 'none', brief: null }; },
      loadBrief(p){
        if (p.path) return keep(this.briefs, p.key, 'brief', 'The brief of ' + p.label, async () => ({ brief: window.Programs.brief(JSON.parse(
          (await this.ghAt(p.repo, p.ref || 'main').get(p.path + '/brief.json')).text)) }), { none: { brief: null }, absent: 'none' });
      },
      briefLine(p, a){ return this.briefOf(p).brief?.plots[a.label] || ''; },
      briefShown(p){ return !!(this.briefOn && this.briefOf(p).brief); },
      briefNames(p){ return this.charterOf(p).areas.map(a => a.label); },
      briefPlotsOf(p){
        return window.Programs.briefPlots(this.briefOf(p).brief, this.briefNames(p))
          .map(x => ({ ...x, icon: window.Programs.areaIcon(p, x.name, (p.areas || []).find(d => d.name === x.name)) }));
      },
      // A row naming no repository is the program's own, at its revision.
      briefUrl(p, r){ return window.RepoAddress.github.blob(r.repo || p.repo, r.repo && r.repo !== p.repo ? 'main' : p.ref || 'main', r.path); },
      briefMd(p){ return window.Programs.briefMd(p.label, this.briefOf(p).brief, this.briefNames(p), r => this.briefUrl(p, r)); },
      copyBrief(p){ this.copy(this.briefMd(p), 'brief'); },
      // Where an area's activity stands: 'none' where it links no file,
      // 'unread' where a file it links was not read (it failed, or signed out
      // is past the limit), so an unread area never reads as a quiet
      // one, else 'loading' or 'ok'.
      areaState(p, a){
        const act = this.activityOf(p);
        if (!a.docs.length) return 'none';
        if (act.state === 'loading') return 'loading';
        return act.state === 'ok' && a.docs.every(d => act.read.includes(d.path)) ? 'ok' : 'unread';
      },
      // Its heat grid's days, null unless they were read; kept by the commits
      // read and the day, so a render draws the grid without counting again.
      areaDays(p, a){
        if (this.areaState(p, a) !== 'ok') return null;
        const raw = window.Alpine?.raw ? window.Alpine.raw(this.activityOf(p).commits) : this.activityOf(p).commits;
        const now = Date.now(), key = a.key + '|' + new Date(now).toDateString();
        let at = HEATS.get(raw);
        if (!at) HEATS.set(raw, at = new Map());
        if (!at.has(key)) at.set(key, window.Programs.heatDays(raw, a.docs.map(d => d.path), now, PROGRAM_HEAT_WEEKS));
        return at.get(key);
      },
      // The grid as a tile draws it: its days, or as many blank ones while
      // they are read or where they were not, and its span and count as the
      // title-tip says them.
      heatOf(p, a){
        const state = this.areaState(p, a), g = this.areaDays(p, a);
        const t = new Date(), first = window.Programs.heatStart(t.getTime(), PROGRAM_HEAT_WEEKS);
        const span = dayWords(first) + ' → ' + (t.getMonth() === first.getMonth() ? t.getDate() : dayWords(t));
        const days = g ? g.days : Array.from({ length: 7 * PROGRAM_HEAT_WEEKS }, (_, i) => ({ day: 'x' + i, n: 0, commits: [] }));
        return { state, days, count: g ? g.count : null,
          tip: span + ' · ' + (g ? window.plural(g.count, 'commit') : state === 'loading' ? 'reading' : 'not read') };
      },
      // A day's shade: the program's colour in four steps by its commits, a
      // faint neutral for none, and nothing for a day still to come.
      heatFill(d, state){
        if (d.future) return 'transparent';
        const n = state === 'ok' ? d.n : 0;
        if (!n) return 'color-mix(in oklab, var(--color-base-content) 9%, var(--color-base-100))';
        const pct = n >= 8 ? 100 : n >= 4 ? 78 : n >= 2 ? 55 : 32;
        return 'color-mix(in oklab, var(--program) ' + pct + '%, var(--color-base-100))';
      },
      dayOpenIn(a){ return !!this.chartTip?.key?.startsWith('d:' + a.key + ':'); },
      openDay(a, d, el){
        window.TitleTip?.close?.();
        this.toggleChartTip('d:' + a.key + ':' + d.day, el, this.dayTip(d));
      },
      dayTip(d){
        return { title: this.dayLabel(d.day), sub: window.plural(d.n, 'commit'), rows: d.commits.map(c => ({ label: c.subject, n: c.short })) };
      },
      // An area's name is the charter's (its Plots table), else the
      // declaration's (programs[].areas). Its kind is docs/subjects.csv's
      // program-area row, read through kits/authored-tip.js.
      areaTip(p, a){
        const t = window.AuthoredTip.tip('program-area', { what: 'name', source: p?.charter || ((p?.repo ? p.repo + ' ' : '') + '.web-tools.json programs[].areas') });
        return { ...t, text: (a?.label || '') + ' · ' + t.text };
      },
      // A label a narrow tile cut short carries itself whole as a title-tip;
      // one that fits carries none. Measured after the frame that draws it.
      fitTip(el, text){
        requestAnimationFrame(() => {
          if (!el.isConnected) return;
          if (text && el.scrollWidth > el.clientWidth + 1) el.setAttribute('data-title-tip', text);
          else el.removeAttribute('data-title-tip');
        });
      },
      // The program's own colour, from its drawn mark, for the marks that
      // say which program this is; the theme's primary for a glyph.
      programColor(p){ return window.Programs.color(p) || 'var(--color-primary)'; },

      // ── The tiles ────────────────────────────────────────────────────────
      // A tile an area of the charter, in the charter's order: its
      // declaration's panels, or, for an area the manifest does not declare,
      // its measure where the charter names one. A measure panel needs a
      // Measures row, and a views panel a view. Its chips are the files the
      // area links less those a panel's head already names (a registry, or a
      // measure file of the program's repository); its commits still count
      // them all.
      tilesOf(p){
        const tiles = this.charterOf(p).areas.map(a => {
          const decl = (p.areas || []).find(d => d.name === a.label) || null;
          // Groups panels that follow one another share one row of chips,
          // drawn as one panel of parts.
          const runs = [];
          for (const pn of (decl ? decl.panels : [{ kind: 'measure', sig: 'measure' }])) {
            const last = runs[runs.length - 1];
            if (pn.kind === 'groups' && last?.kind === 'groups') last.parts.push(pn);
            else runs.push(pn.kind === 'groups' ? { ...pn, parts: [pn] } : pn);
          }
          const panels = runs
            .filter(pn => (pn.kind !== 'measure' || a.measure) && (pn.kind !== 'views' || this.viewsOf(p, a, pn).length))
            .map(pn => ({ ...pn, w: window.Programs.panelWeight(pn, a, pn.source === 'research' ? this.galleryOf(p, pn).total : 0) }));
          const at = a.measure?.addr ? window.RepoAddress?.parse(a.measure.addr) : null;
          const named = new Set(panels.flatMap(pn => pn.kind === 'measure' ? [at?.repo === p.repo ? at.path : ''] : pn.parts ? pn.parts.map(q => q.registry) : [pn.registry]).filter(Boolean));
          return { a, panels, icon: window.Programs.areaIcon(p, a.label, decl), want: window.Programs.tileWant(panels),
            chips: a.docs.filter(d => !named.has(d.path)),
            grows: panels.some(pn => pn.kind !== 'views') };
        });
        // Two columns or fewer, as on a phone, every tile takes one, so
        // they stand side by side however much they asked for.
        if (this.areaCols <= 2) return tiles.map(t => ({ ...t, span: 1 }));
        return window.Programs.tileSpans(tiles.map(t => t.want), this.areaCols, tiles.map(t => t.grows))
          .map(s => ({ ...tiles[s.i], span: s.span }));
      },
      // The columns follow the grid's own width, so a split pane packs as a
      // narrow one does; a hidden tab (width 0) keeps what it had.
      watchTiles(el){
        tilesRO?.disconnect();
        tilesRO = null;
        const fit = () => { const w = el.clientWidth, n = window.Programs.tileCols(w); if (w && n !== this.areaCols) this.areaCols = n; };
        fit();
        if (window.ResizeObserver) { tilesRO = new ResizeObserver(fit); tilesRO.observe(el); }
      },
      // Whether the tiles pack by height: wherever their heights can be
      // watched, so a page without ResizeObserver keeps plain rows.
      packs(){ return !!window.ResizeObserver; },
      // A tile spans as many pixel rows as it is tall, and one gap more, set
      // on the element rather than in state, so a render never writes it.
      watchTile(el){
        if (!window.ResizeObserver) return;
        // The span is written a frame later, not during delivery: it resizes
        // the grid and the Plots tab above it, both observed (watchTiles,
        // watchRail) and shallower than the tile, so a write here left their
        // notifications undelivered, which the browser reports as
        // `ResizeObserver loop completed with undelivered notifications`.
        // A span never changes the tile's own height (items-start), so the
        // deferral cannot ping-pong.
        heightsRO ||= new ResizeObserver(entries => {
          for (const e of entries) {
            const t = e.target;
            if (!t.isConnected) { heightsRO.unobserve(t); continue; }
            spanQueue.set(t, e.borderBoxSize?.[0]?.blockSize ?? t.getBoundingClientRect().height);
          }
          spanFrame ||= requestAnimationFrame(() => {
            spanFrame = 0;
            for (const [t, h] of spanQueue) {
              if (!t.isConnected) continue;
              const gap = parseFloat(getComputedStyle(t.parentElement).columnGap) || 0;
              const span = 'span ' + Math.max(1, Math.ceil(h + gap));
              if (t.style.gridRowEnd !== span) t.style.gridRowEnd = span;
            }
            spanQueue.clear();
          });
        });
        heightsRO.observe(el);
      },
      // A views panel's views: those it names, else the program's view of the
      // area's own name.
      viewsOf(p, a, pn){ return pn.views?.length ? pn.views : (p.views || []).filter(v => this.viewLabel(v) === a.label); },
      // A registry by its file's name, or its folder's where the name says
      // nothing alone, as skills/manifest.csv does.
      regName(path){
        const s = String(path || '').split('/'), base = s.pop().replace(/\.csv$/, '');
        return /^(manifest|index|readme)$/i.test(base) && s.length ? s.pop() : base;
      },
      // A panel's count: its rows, and the registry's where it counts some.
      countOf(x){ return x?.state === 'ok' ? x.total.toLocaleString() + (x.of > x.total ? ' of ' + x.of.toLocaleString() : '') : ''; },
      coversTip(a){ return { title: a.label, html: a.covers }; },
      meansTip(a){ return { title: a.measure?.addr ? 'Working means' : 'No measure yet', notes: [textOf(a.measure?.means || '')].filter(Boolean) }; },
      openRepos(){ window.__app?.goRepos?.(); },
      // An item holds the repository's name, not a function: Alpine calls a
      // function an expression returns, so x-show on one would open it.
      openRepoOf(repo){ if (repo) window.__app?.openPinned?.(repo); },

      // A panel's registry: a committed CSV of the program's repository at its
      // revision. Signed in through the API; signed out from raw.githubusercontent, which spends none of the 60 anonymous
      // calls an hour the commit reads need, and where a private file 404s.
      regTarget(p, path, repo = ''){
        const targetRepo = repo || p.repo;
        const ref = repo && repo !== p.repo ? 'main' : (p.ref || 'main');
        return { repo: targetRepo, ref, path };
      },
      regKey(p, path, repo = ''){ const t = this.regTarget(p, path, repo); return t.repo + '@' + t.ref + ':' + path; },
      regOf(p, path, repo = ''){ return this.registries[this.regKey(p, path, repo)] || { state: 'loading', rows: [] }; },
      // What the tiles draw, read once the tab is shown.
      loadPlots(p){
        this.loadBrief(p);
        this.loadMeasures(p);
        this.loadPanels(p);
      },
      loadPanels(p){
        const seen = new Set();
        for (const d of (p.areas || [])) for (const pn of d.panels) if (pn.registry) {
          const k = (pn.repo || '') + '|' + pn.registry;
          if (!seen.has(k)) { seen.add(k); this.readRegistry(p, pn.registry, pn.repo || ''); }
        }
      },
      readRegistry(p, path, repo = ''){
        const t = this.regTarget(p, path, repo), key = t.repo + '@' + t.ref + ':' + path;
        if (!this.hasToken() && t.repo !== HUB) { this.registries[key] ||= { state: 'locked', rows: [] }; return; }
        return keep(this.registries, key, 'registry ' + path.split('/').pop(), 'The registry ' + key, async () => {
          if (this.hasToken()) return { rows: window.Csv.rows((await this.ghAt(t.repo, t.ref).get(path)).text) };
          const res = await window.fetch(rawUrl(t, path));
          if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
          return { rows: window.Csv.rows(await res.text()) };
        }, { none: { rows: [] }, absent: 'missing' });
      },
      // The items a gallery shows in a tile `span` columns wide: thumbnails
      // one row of two a column, so the row is whole; the declaration's
      // limit, else a few, of anything else. A touch screen draws those a
      // finger tall, so it shows two thirds as many.
      galleryShown(g, pn, span){
        const cols = g.layout === 'thumbs' ? 2 * Math.max(1, span || 1) : 0;
        const some = pn.limit || cols || { icons: 12, rows: 4, chips: 16 }[g.layout] || 12;
        const limit = !cols && window.matchMedia?.('(pointer: coarse)').matches ? Math.ceil(some * 2 / 3) : some;
        return { cols, items: g.items.slice(0, limit), more: Math.max(0, g.items.length - limit) };
      },
      breakdownOf(p, pn){
        const r = this.regOf(p, pn.registry, pn.repo);
        if (r.state !== 'ok') return { state: r.state, total: 0, of: 0, groups: [], rest: { groups: 0, n: 0 } };
        return memoPanel(r.rows, pn.sig, rows => ({ state: 'ok', ...window.Programs.breakdown(rows, pn) }));
      },
      // A groups panel's part, one registry grouped (Programs.groups); the
      // run's state is its first part's that has not landed; and its chips, a
      // group each, keyed for the chart panel-tip by the area as well.
      groupsOf(p, q){
        const r = this.regOf(p, q.registry, q.repo);
        if (r.state !== 'ok') return { state: r.state, total: 0, of: 0, groups: [] };
        return memoPanel(r.rows, q.sig, rows => ({ state: 'ok', ...window.Programs.groups(rows, q) }));
      },
      groupsState(p, pn){ return pn.parts.map(q => this.groupsOf(p, q).state).find(s => s !== 'ok') || 'ok'; },
      chipsOf(p, pn, area){
        return pn.parts.flatMap(q => this.groupsOf(p, q).groups.map(g => ({ key: q.registry + '|' + g.key, tip: 'g:' + area + ':' + q.registry + '|' + g.key, q, g })));
      },
      // A group's rows in the chart panel-tip: the group, its count against
      // the registry's rows and the registry on GitHub, then a row each, its name
      // in bold (the part after a namespace's colon), which opens the file
      // the declaration's `file` names for it, and its text.
      groupTip(p, q, g){
        const all = this.groupsOf(p, q), t = this.regTarget(p, q.registry, q.repo);
        return { title: g.label.charAt(0).toUpperCase() + g.label.slice(1), program: t,
          sub: g.n.toLocaleString() + ' of ' + all.of.toLocaleString() + ' in ' + this.regName(q.registry),
          source: this.peek(t, q.registry), sourceTip: 'Open ' + q.registry,
          items: g.rows.map((r, i) => {
            const name = String(r[q.label] ?? '').split(':').pop(), mark = q.icon ? String(r[q.icon] ?? '') : '';
            return { key: i + ':' + r[q.label], name, text: q.text ? String(r[q.text] ?? '') : '',
              file: window.Programs.rowFile(q.file, r),
              // An icon column holds a glyph or a mark's repository path.
              img: /^[\w.-]+(\/[\w.-]+)*\.svg$/.test(mark) && !mark.split('/').includes('..') ? rawUrl(t, mark) : '',
              glyph: /^ph-[a-z0-9-]+$/.test(mark) ? mark : '' };
          }).filter(it => it.name) };
      },
      // A folded breakdown's groups in the chart panel-tip: every one, not
      // the six a tile draws, each with its icon, count and share.
      foldTip(p, pn){
        const t = this.regTarget(p, pn.registry, pn.repo), r = this.regOf(p, pn.registry, pn.repo);
        const all = r.state === 'ok' ? memoPanel(r.rows, pn.sig + '|all', rows => window.Programs.groups(rows, pn)) : { total: 0, of: 0, groups: [] };
        return { title: this.regName(pn.registry), sub: 'by ' + pn.by + ' · ' + this.countOf({ state: 'ok', ...all }),
          source: this.peek(t, pn.registry), sourceTip: 'Open ' + pn.registry,
          rows: all.groups.map(g => ({ label: g.label, icon: g.icon, n: g.n.toLocaleString(),
            share: all.total ? Math.round(100 * g.n / all.total) + '%' : '' })) };
      },
      // A gallery's items and how they are drawn: thumbnails where the panel
      // names an image column, icons where it names an icon or glyph column
      // (or the estate's marks), dated rows for research, chips otherwise.
      // A label that is a file path shows its file's name and peeks the file.
      galleryOf(p, pn){
        const icon = pn.source === 'research' ? 'ph-file-code' : pn.source === 'repos' ? 'ph-github-logo' : 'ph-file-csv';
        const shape = (layout, items, of) => ({ state: 'ok', icon, layout, items, total: items.length, of });
        const none = state => ({ state, icon, layout: '', items: [], total: 0, of: 0 });
        if (pn.source === 'repos') {
          const shell = window.__app;
          if (!this.hasToken()) return none('locked');
          const repos = shell?.estateRepos || [];
          return shape('icons', repos.map(r => ({ key: r.repo, label: r.repo.split('/').pop(),
            markHtml: shell.repoMarkHtml?.(r, { cls: 'text-base' }) || '<i class="ph-duotone ph-github-logo"></i>', repo: r.repo })), repos.length);
        }
        if (pn.source === 'research') {
          // The program's own declarations, or those of the repository the panel names.
          const repo = pn.repo || p.repo, src = this.sources.find(x => x.repo === repo);
          if (!src) return none(!this.hasToken() ? 'locked' : Object.keys(window.__app?.estateConfigs || {}).length ? 'missing' : 'loading');
          const at = { repo, ref: src.ref || 'main' }, all = (Array.isArray(src.config?.research) ? src.config.research : [])
            .filter(e => e && typeof e.path === 'string');
          const items = window.Programs.pick(all, pn.where).map(e => ({ key: e.path, label: e.label || e.path, peek: this.peek(at, e.path),
            date: (e.path.match(/\d{4}-\d{2}-\d{2}/) || [''])[0] })).sort((a, b) => b.date.localeCompare(a.date))
            .map(e => ({ ...e, day: e.date && dayWords(e.date) }));
          return shape('rows', items, all.length);
        }
        const t = this.regTarget(p, pn.registry, pn.repo), r = this.regOf(p, pn.registry, pn.repo);
        if (r.state !== 'ok') return none(r.state);
        return memoPanel(r.rows, pn.sig + '|' + this.regKey(p, '', pn.repo), rows => {
          const dir = pn.registry.includes('/') ? pn.registry.slice(0, pn.registry.lastIndexOf('/') + 1) : '';
          const glyphs = window.MapTabs?.glyphs || {};
          const mark = r2 => {
            const g = pn.glyph ? String(r2[pn.glyph] ?? '') : '', t2 = g in glyphs ? glyphs[g] : g, i = pn.icon ? String(r2[pn.icon] ?? '') : '';
            if (t2) return '<span>' + window.esc(t2) + '</span>';
            if (/^ph-[a-z0-9-]+$/.test(i)) return '<i class="ph-duotone ' + i + '"></i>';
            return '<i class="ph ph-minus text-base-content/30"></i>';
          };
          const items = window.Programs.pick(rows, pn.where).map((r2, i) => {
            const v = String(r2[pn.label] ?? ''), path = /\/[^/]+\.\w+$/.test(v) ? v : '';
            return { key: i + ':' + v, label: path ? path.split('/').pop().replace(/\.\w+$/, '') : v, peek: path ? this.peek(t, path) : '',
              markHtml: pn.icon || pn.glyph ? mark(r2) : '',
              thumb: pn.thumb && r2[pn.thumb] ? rawUrl(t, dir + r2[pn.thumb]) : '',
              href: pn.href && r2[pn.href] ? pagesUrl(t, dir + r2[pn.href]) : '' };
          }).filter(it => it.label);
          return shape(pn.thumb ? 'thumbs' : pn.icon || pn.glyph ? 'icons' : 'chips', items, rows.length);
        });
      },
      // A week's marked share, as a tile draws it: on the track that is the
      // week's whole, with the other categories left to the Measures tab.
      markedPct(m, w){ const k = this.measureMarkOf(m); return w.n ? 100 * (w.counts[k] || 0) / w.n : 0; },
      // The marked category of a measure, with its share of the last week
      // drawn, as a tile ends its sparkline.
      measureMarked(m){ return this.measureCats(m).find(c => c.key === this.measureMarkOf(m)) || null; },
      // A tile's sparkline: the newest weeks, and the months they run over,
      // said once in place of an axis.
      tileWeeks(m){ return this.measureWeeks(m).slice(-TILE_WEEKS); },
      // The same for a measure with figures by day: its first figure, whatever
      // the Measures tab has picked, over the last thirty days.
      tileDays(m){
        const v = this.measureView(m);
        return v?.kind === 'daily' ? this.measureDays(m, v.vals[0].key).slice(-30) : [];
      },
      measureRange(m){
        const filed = this.measureView(m)?.kind === 'filed' && this.filedModel(m).days;
        if (filed?.length) return dayWords(filed[0]) + ' → ' + dayWords(filed[filed.length - 1]);
        const w = this.tileWeeks(m);
        if (!w.length) return '';
        const mon = wk => new Date(wk + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        const a = mon(w[0].week), b = mon(w[w.length - 1].week);
        return a === b ? a : a + ' → ' + b;
      },

      // ── The side panel ───────────────────────────────────────────────────
      // Whether it shows is the container query's to say; read from the
      // panel's own box whenever the Areas tab's changes, so a tap on a tile
      // picks only where there is a panel to narrow.
      watchRail(el){
        railRO?.disconnect();
        railRO = null;
        const fit = () => { const on = (el.querySelector('[data-program-rail]')?.offsetWidth || 0) > 0; if (on !== this.railOn) this.railOn = on; };
        fit();
        requestAnimationFrame(fit);
        if (window.ResizeObserver) { railRO = new ResizeObserver(fit); railRO.observe(el); }
      },
      isPicked(a){ return !!a && !!window.__app?.programArea && window.__app.programArea === a.label; },
      pickArea(a){
        this.railLimit = RAIL_STEP;
        window.__app?.goProgramArea?.(a && !this.isPicked(a) ? a.label : '');
      },
      // The observers end with the view.
      tilesOff(){
        tilesRO?.disconnect(); tilesRO = null;
        heightsRO?.disconnect(); heightsRO = null;
        if (spanFrame) cancelAnimationFrame(spanFrame); spanFrame = 0; spanQueue.clear();
        railRO?.disconnect(); railRO = null;
      },
      // A tap on a tile picks it, unless it lands on one of the tile's own
      // controls; the name answers Enter and Space where it is a button.
      tileClick(a, e){
        if (!this.railOn || e.target.closest?.('a, button, input, select, textarea, [data-chart-tip]')) return;
        this.pickArea(a);
      },
      tileKey(a, e){
        if (!this.railOn || e.target !== e.currentTarget || !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        this.pickArea(a);
      },
      tileHot(a){ return !!this.hoverCommit?.areas?.includes(a.key); },
      dayHot(a, d){ const c = this.hoverCommit; return !!c && c.day === d.day && c.areas.includes(a.key); },
    };
  },
};
