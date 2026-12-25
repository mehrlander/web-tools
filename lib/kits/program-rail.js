// kits/program-rail.js: the side panel beside a program's tiles, where the pane is
// wide enough to hold it (window.ProgramRail).
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramRail = {
  seats({ pc, wash, RAIL_STEP }) {
    // The Areas tab's side panel where the pane is wide (the rail): what the
    // Changes, Tasks and Talk tabs hold, compactly, in one column beside the
    // tiles, each section scrolling on its own. The commits are those the
    // Changes tab and the tiles' heat grids read, over the grids' four weeks
    // (Programs.commitDays): a day a heading, each commit under it marked with
    // the icons of the areas whose links it touched. A picked tile narrows them
    // to its area, as its heat grid counts them, under a chip that clears it;
    // the inquiries and notes name no file, so they stay whole. Shown by the pane's
    // container query alone, with `p` in scope. A section's name opens its tab.
    const railHead = (icon, label, tab, count, rest = '', countTip = '') => `
                    <div class="shrink-0 flex items-center gap-1.5 min-w-0 h-9 px-3 text-xs leading-4 text-base-content/50" data-rail-head>
                      <button type="button" @click="setTab('${tab}')" class="shrink-0 inline-flex items-center gap-1 font-medium rounded-sm transition-colors hover:text-primary"
                              aria-label="Open the ${label} tab" data-rail-tab="${tab}">
                        <i class="ph ${icon} text-sm"></i><span>${label}</span><i class="ph-bold ph-caret-right text-[10px] text-base-content/30"></i></button>
                      ${rest}
                      <span class="ml-auto shrink-0 tabular-nums" ${countTip ? `:data-title-tip="${countTip}"` : ''} x-text="${count}"></span>
                    </div>`;
    const railChip = `
                      <template x-if="pickedArea(p)">
                        <span class="min-w-0 inline-flex items-center gap-1 h-6 rounded-full pl-1.5 pr-0.5 bg-[${wash(14)}] text-[${pc}] text-sm font-medium" data-rail-chip :data-area="pickedArea(p).key">
                          <i class="shrink-0 text-base" :class="duotone(areaIconOf(p, pickedArea(p)))"></i>
                          <span class="min-w-0 truncate" x-text="pickedArea(p).label"></span>
                          <button type="button" @click="pickArea(null)" class="shrink-0 size-5 grid place-items-center rounded-full transition-colors hover:bg-[${wash(30)}]"
                                  aria-label="Every area" data-rail-clear><i class="ph-bold ph-x text-xs"></i></button>
                        </span>
                      </template>`;
    return {
      rail: `
                  <section class="flex-1 min-h-0 flex flex-col" data-rail-changes>
                    ${railHead('ph-git-commit', 'Changes', 'changes', 'railCount(p)', railChip, 'railTip(p)')}
                    <div class="flex-1 min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1 pb-2" data-pattern="list" data-part="list" data-rail-commits>
                      <p x-show="railState(p) === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                      <p x-show="railState(p) === 'error'" class="text-sm text-error">Could not read them.</p>
                      <p x-show="railState(p) === 'ok' && !railOf(p).count" class="text-sm text-base-content/50" data-rail-none>None in four weeks.</p>
                      <template x-for="d in railShown(p).days" :key="d.day">
                        <section data-rail-day :data-day="d.day">
                          <h4 class="sticky top-0 z-[1] flex items-center gap-2 pt-2 pb-1 bg-base-100 text-xs leading-4 text-base-content/50">
                            <span x-text="dayLabel(d.day)"></span><span class="ml-auto tabular-nums" x-text="d.commits.length"></span></h4>
                          <ul class="flex flex-col gap-0.5">
                            <template x-for="c in d.commits" :key="c.sha">
                              <!-- The area marks in a gutter of their own, so the
                                   subjects line up; a mark picks its area. -->
                              <li class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2 -mx-1 px-1 py-1 rounded-md transition-colors"
                                  :class="railHot(c) ? 'bg-[${wash(12)}]' : 'hover:bg-base-200/60'" @mouseenter="hoverCommit = c" @mouseleave="hoverCommit = null"
                                  data-rail-commit :data-sha="c.sha" :data-areas="c.areas.join('|')" :data-hot="railHot(c) ? '' : null">
                                <span class="flex flex-col items-center gap-0.5" data-rail-marks>
                                  <template x-for="m in c.marks" :key="m.key">
                                    <button type="button" @click="pickArea(m.a)" :aria-label="'Only ' + m.label" :data-title-tip="m.label"
                                            class="size-5 grid place-items-center rounded-md bg-[${wash(12)}] text-[${pc}] transition-shadow hover:ring-2 hover:ring-[${pc}]/30"
                                            data-rail-mark :data-area="m.key"><i class="text-sm" :class="duotone(m.icon)"></i></button>
                                  </template>
                                </span>
                                <div class="min-w-0">
                                  <p class="text-sm leading-5 break-words" x-text="c.subject"></p>
                                  <div class="flex items-center gap-2 min-w-0 text-xs leading-4 text-base-content/50">
                                    <a :href="c.url" target="_blank" rel="noopener" class="shrink-0 font-mono hover:text-primary" x-text="c.short"></a>
                                    <a :href="commitHref(p, c, c.paths[0])" :data-peek="commitPeek(p, c, c.paths[0])" target="_blank" rel="noopener" class="min-w-0 truncate font-mono hover:text-primary" :data-title-tip="c.paths[0]"
                                       data-rail-file x-text="pathName(c.paths[0])"></a>
                                    <span x-show="c.paths.length > 1" class="shrink-0 tabular-nums" x-text="'+' + (c.paths.length - 1)"></span>
                                  </div>
                                </div>
                              </li>
                            </template>
                          </ul>
                        </section>
                      </template>
                      <button type="button" x-show="railShown(p).more" @click="railLimit += ${RAIL_STEP}" data-rail-more
                              class="mt-1 text-xs tabular-nums text-base-content/50 hover:text-primary" x-text="'+' + railShown(p).more + ' older'"></button>
                    </div>
                  </section>
                  <section x-show="inquiries().state !== 'loading'" class="shrink-0 max-h-[32%] min-h-0 flex flex-col border-t border-base-200" data-rail-tasks>
                    ${railHead('ph-compass', 'Inquiries', 'tasks', "tasksOf(p) || ''")}
                    <div class="min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1 pb-2">
                      <p x-show="inquiries().state === 'error'" class="text-sm text-error">Could not read them.</p>
                      <p x-show="tasksOf(p) === 0" class="text-sm text-base-content/50">None open.</p>
                      <ul class="flex flex-col gap-1">
                        <template x-for="t in taskRows(p)" :key="t.id">
                          <li class="flex items-start gap-2 min-w-0" data-rail-task :data-status="t.status">
                            <i x-show="t.status !== 'open'" class="ph shrink-0 text-sm leading-5" :class="taskMark(t).cls" :data-title-tip="taskMark(t).label"></i>
                            <a x-blob="peek(t.repo ? { repo: t.repo, ref: t.ref } : p, t.path)" class="min-w-0 text-sm leading-5 break-words hover:text-primary" x-text="t.title"></a>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </section>
                  <section x-show="hasToken() && p.charter" class="shrink-0 max-h-[32%] min-h-0 flex flex-col border-t border-base-200" data-rail-talk>
                    ${railHead('ph-chats-circle', 'Talk', 'talk', "notesOf(p).state === 'ok' ? notesOf(p).rows.length || '' : ''")}
                    <div class="min-h-0 overflow-y-auto [scrollbar-gutter:stable] pl-3 pr-1 pb-2">
                      <p x-show="notesOf(p).state === 'loading'" class="text-sm text-base-content/40">Loading…</p>
                      <p x-show="notesOf(p).state === 'error'" class="text-sm text-error">Could not read them.</p>
                      <p x-show="notesOf(p).state === 'ok' && !notesOf(p).rows.length" class="text-sm text-base-content/50">None yet.</p>
                      <ul class="flex flex-col gap-2">
                        <template x-for="n in notesOf(p).rows" :key="n.id">
                          <li class="min-w-0" data-rail-thread>
                            <p class="text-sm leading-5 whitespace-pre-line break-words line-clamp-2" x-text="n.text"></p>
                            <div class="flex flex-wrap items-center gap-x-2 text-xs leading-4 text-base-content/50">
                              <span x-show="sectionOf(p, n)" x-text="'§ ' + sectionOf(p, n)"></span>
                              <span x-text="n.author"></span><span class="tabular-nums" x-text="n.day"></span>
                              <span x-show="n.count" class="tabular-nums" x-text="window.plural(n.count, 'reply', 'replies')"></span>
                            </div>
                          </li>
                        </template>
                      </ul>
                    </div>
                  </section>`,
    };
  },
  members() {
    return {
      // Whole days, until RAIL_STEP commits or more are drawn, and how many
      // are left.
      railShown(p){ return this.daysShown(this.railOf(p), this.railLimit); },
      railCount(p){ return this.railState(p) === 'ok' ? this.railOf(p).count.toLocaleString() : ''; },
      // A commit and its areas' tiles, under the pointer: the commit marks
      // its tiles and its day in each one's heat grid, and a tile its commits.
      railHot(c){ return !!this.hoverArea && c.areas.includes(this.hoverArea); },
    };
  },
};
