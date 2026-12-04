// alpineComponents/search-view.js — the central file surface.
//
// It began as a search results list and is now the place files are READ, which
// is the same move made twice. The sidebar finder and this view split one job:
// the finder is for JUMPING (few keystrokes, one destination, no controls),
// this view is for INVESTIGATING (parameters, room for many results,
// iteration). The finder's "File contents" gate routes here with the query
// carried over; the header nav's Search entry opens it empty.
//
// WHY THE FILE OPENS HERE. Every repo carried its own Files view (the
// explorer's breadcrumb walk plus the shared viewer), so reading a file meant
// first choosing a repository and then walking a tree, and a hit found here
// bounced into that per-repo surface to be read. But a file is rarely wanted
// as a position in a tree; it is wanted by name, by folder, or by what is
// inside it, none of which a tree navigator answers and all three of which
// this view already does. So the search IS the browse: a query, a repo, a ref,
// and a folder scope are four filters over one list, and the list opens its
// own file. `?view=files` stays exactly as it was for the tree walk that
// wants it.
//
// Three modes, each a mode pill, all served by lib/kits/estate-search.js (one
// implementation, one cache, shared with the finder):
//
//   Names        the repo trees, at any REF (which is what the trees API
//                gives and the code index does not, so this is the lane that
//                reaches branches) and under any folder. It is TWO READINGS
//                of one corpus, and the query box is the switch between them:
//
//                  a query   recursive and flat, every matching path
//                  no query  ONE LEVEL, folders and files, walkable
//
//                The second is the file browser. It has folders in it, which
//                a recursive match structurally cannot, and it is why an
//                empty query here is an answer rather than a miss.
//   Contents     the estate's MARKDOWN, by word, from the content index the
//                crawl writes (lib/kits/content-index.js), not GitHub's
//                code-search API, which a page cannot read. Every word must
//                be in the file, in any order; default branches, refreshed
//                with the crawl. Each shown hit reads its file once for the
//                line it quotes. A folder scope filters the hits, and the
//                KIND pills facet them: what each file is by its path
//                (DocGrowth.kind, the Map's Kind facet), one pill per kind the
//                answer holds, with its count.
//   Sessions     what was SAID, answered from the monthly search index rather
//                than by opening every record, unioned with what each session
//                row says about itself; hits share an inline and expanded
//                reader with captured excerpts and a route into the source.
//   Chats        the chat archive's catalog layers (what a chat was ABOUT, as
//                a hand or machine summary describes it), across every month
//                the frontier names; a hit opens the chat on its provider's
//                own site. It is the sessions lane's opposite number and the
//                pair is worth reading together: sessions quotes what was said
//                and costs the whole record store, chats matches what a
//                summary says and costs about 10 MB of shards. Neither reaches
//                the chat snapshots' full text; that is CLI-only, in
//                chat-histories tools/search_chats.py.
//
// Every run re-executes the search; the caches underneath make re-matching
// cheap, and "Refresh caches" (EstateSearch.reset) is the explicit way to
// force fresh fetches, which is the view-level answer to "the results seem
// cached". Deep-linkable: the shell stamps
// ?view=search&sq=&smode=&srepo=&sref=&spath=&sfile= through searchSeed, so a
// search AND the file open in it are an address like any other view state.
//
// Mounts by the crumb-bar idiom (template injected in init, then initTree);
// lazy (template x-if="searchSeen" in the shell), like Map and Tools. The
// reader is the shared viewer (viewer.js) embedded with bindStore:false, the
// same way the stage previews a staged file: this view holds cross-repo hits,
// so binding it to the browsed repo's activeFile would be the wrong subject.

document.addEventListener('alpine:init', function () {
  Alpine.data('searchView', function () {
    const short = (repo) => String(repo || '').split('/')[1] || repo;
    // The explorer's tab expansion, so a file reads the same here as there.
    const fmt = (t) => String(t == null ? '' : t).replace(/ {4}/g, '  ');
    const dirOf = (p) => String(p || '').split('/').slice(0, -1).join('/');
    // DOM handles stay outside Alpine's reactive proxy. The result list, inline
    // track and expanded reader share one selected id; records mount lazily.
    let sessionTrack = null, sessionDeck = null, sessionMount = 0, sessionSeq = 0;
    const sessionSources = new Set();
    let restoredSelection = '';
    let searchRun = 0, seedListener = null, resizeListener = null;
    // A file's weight, from the tree read that already listed it, by the
    // estate's one rule for bytes (Traffic.fmtBytes).
    const fmtSize = (n) => typeof n === 'number' ? window.Traffic.fmtBytes(n, '') : '';
    // A chip row led by its name: the Map's pattern (map.js, mapPillStrip and
    // mapChip), copied as the Activity view's pills are. One line that scrolls
    // sideways rather than wrapping, so the rows above the results keep their
    // height on a phone however many repos or kinds there are.
    const strip = 'relative flex flex-nowrap items-center gap-1.5 min-w-0 max-w-full overflow-x-auto py-0.5 whitespace-nowrap [scrollbar-width:thin] [&>button]:shrink-0 [&>button]:whitespace-nowrap';
    // The name stays put while its chips scroll under it: sticky at the row's
    // left edge, on the page's own background so a chip passes behind it, and
    // a soft edge of that background so a half-hidden chip fades, not clips.
    const rowHead = 'sticky left-0 z-10 shrink-0 w-11 bg-base-100 [box-shadow:0.5rem_0_0.5rem_var(--color-base-100)] text-sm text-base-content/60';
    const chip = 'shrink-0 flex items-center gap-1.5 rounded-full px-2.5 py-1 max-sm:px-2 max-sm:py-0.5 text-sm whitespace-nowrap transition-colors';
    const chipOn = 'bg-primary/10 text-primary', chipOff = 'bg-base-200/60 text-base-content/60 hover:text-base-content';

    // ── Finds ────────────────────────────────────────────────────────────
    //
    // The owner's finds log (web-tools-private lists/finds.json, written by
    // skills/find-session/finds.py), READ FOR RECOGNITION: he arrives with a
    // fragment, usually a word, and runs his eye down the whole list for the
    // find he half-remembers. So a row is the find's cue, a short phrase with
    // its key word in bold ("A meaning for **show**"), and nothing else in
    // words. After it sit small marks,
    // one per kind of hit with a count past one, and where the answer stands,
    // coloured only when it asks something of him (Lists.FOUND). A quiet
    // month label heads each month, for the rough time. A wide pane sets the
    // list in two columns so all of it is on screen at once, a month that runs
    // over into the right column labelled again at its top (findCols); the
    // list's foot clears the floating button.
    //
    // There is no detail pane. A mark opens the find's panel-tip on hover
    // (pinned by a tap, the only way on a phone), with that kind's hits
    // marked; a tap on the cue pins the same panel with none marked. The
    // panel holds what the row leaves out: where the answer stands, the day,
    // the session it was asked in, every hit as a link out, and the ask in
    // full. Lists.hitOf draws each hit, the vocabulary finds.py prints in chat.

    // ── Finds, three richer item treatments (concept lineup) ─────────────
    //
    // CONCEPTS, NOT THE SHIPPED ROW. Each draws one find with what the
    // recognition row leaves to its panel: the kind of thing found named
    // with its own title, the owner's ask quoted, the asking seat, the day
    // and how long ago, where the answer stands, and how many hits. The
    // lineup pills above the list switch between them and the shipped row.
    //
    // A, the Story: the find reads as a short paragraph. A kind tile leads,
    // the cue and an age sit on the first line, the ask follows as a quote,
    // then what turned up flows inline as named links, then a quiet foot
    // with the seat, the day and the state in words.
    //
    // B, the Thread: the Activity view's session row, loosened. A day and a
    // state glyph lead the cue as a session row's day and closing mark do,
    // the ask runs one line under it, and each hit hangs below as its own
    // line, a branch rail joining them as a session's topics are joined.
    //
    // C, the Found: the thing found leads. A card per find, headed by the
    // kind in words and the found thing's own title, the cue under it as
    // the owner's phrase, and a foot of marks: seat, age, hit kinds, state.
    const hitLink = (h, extra = '', inner = 'break-words') => `
                <a :href="${h}.url" target="_blank" rel="noopener" data-part="hit" :data-kind="${h}.kind"
                   class="inline-flex items-baseline gap-1.5 min-w-0 cursor-pointer hover:text-primary transition-colors ${extra}">
                  <i class="ph self-center shrink-0" :class="${h}.icon + ' ' + ${h}.tone"></i>
                  <span class="min-w-0 ${inner}"><span :class="${h}.code ? 'font-mono text-sm' : 'font-medium'" x-text="${h}.name"></span><span x-show="${h}.desc" class="text-base-content/60" x-text="' ' + ${h}.desc"></span></span>
                </a>`;
    const cueBtn = (cls = '') => `
                <button type="button" data-find-cue @click="toggleFindTip(f.id, '', $el)" :aria-label="f.cuePlain"
                        class="min-w-0 text-left cursor-pointer break-words text-base-content/80 hover:text-primary transition-colors [&_strong]:font-semibold [&_strong]:text-base-content ${cls}"
                        x-html="f.cueHtml" data-part="cue"></button>`;
    const monthHead = `<div x-show="f.monthHead" class="pt-4 pb-1 px-1 font-mono text-xs uppercase tracking-wide text-base-content/40" x-text="f.month" data-part="month"></div>`;

    const FINDS_A = `
            <div x-show="finds.length && findStyle === 'a'" role="list" aria-label="Finds" data-concept="a" class="min-w-0 grid gap-x-10 pb-24 lg:grid-cols-2">
              <template x-for="(col, ci) in findCols" :key="ci">
              <div class="min-w-0">
              <template x-for="f in col.rows" :key="f.id">
                <div role="listitem" :data-find="f.id">
                  ${monthHead}
                  <div class="flex gap-3 px-1 py-3 border-b border-base-200">
                    <span class="shrink-0 size-10 rounded-xl grid place-items-center text-xl" :class="f.lead.bg + ' ' + f.lead.tone"
                          role="img" :aria-label="f.lead.label"><i class="ph" :class="f.lead.icon"></i></span>
                    <div class="min-w-0 flex-1 flex flex-col gap-1.5">
                      <div class="flex items-baseline gap-2">
                        <span class="shrink-0 font-mono text-xs uppercase tracking-wide" :class="f.lead.tone" x-text="f.lead.label"></span>
                        ${cueBtn('flex-1 text-base')}
                        <span class="shrink-0 font-mono text-xs text-base-content/40 tabular-nums" x-text="f.ago"></span>
                      </div>
                      <p x-show="f.askLine" class="text-base text-base-content/60 line-clamp-2 break-words pl-2.5 border-l-2 border-base-300" x-text="f.askLine" data-part="ask"></p>
                      <div x-show="f.allHits.length" class="flex items-baseline gap-2 text-base" data-part="hits">
                        <i class="ph ph-arrow-bend-down-right shrink-0 text-base-content/30"></i>
                        <div class="min-w-0 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          <template x-for="(h, i) in f.allHits.slice(0, 3)" :key="i">${hitLink('h')}</template>
                          <span x-show="f.allHits.length > 3" class="text-sm text-base-content/50" x-text="'+' + (f.allHits.length - 3)"></span>
                        </div>
                      </div>
                      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/50" data-part="foot">
                        <span x-show="f.seat" class="flex items-center gap-1 min-w-0"><i class="ph" :class="f.seat?.icon"></i><span class="truncate" x-text="f.seat?.name"></span></span>
                        <span class="font-mono text-xs tabular-nums" x-text="f.when"></span>
                        <span class="flex items-center gap-1" :class="f.found.tone"><i class="ph" :class="f.found.icon"></i><span x-text="f.found.label"></span></span>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
              </div>
              </template>
            </div>`;

    const FINDS_B = `
            <div x-show="finds.length && findStyle === 'b'" role="list" aria-label="Finds" data-concept="b" class="min-w-0 grid gap-x-10 pb-24 lg:grid-cols-2">
              <template x-for="(col, ci) in findCols" :key="ci">
              <div class="min-w-0">
              <template x-for="f in col.rows" :key="f.id">
                <div role="listitem" :data-find="f.id">
                  ${monthHead}
                  <div class="px-1 py-2.5 border-b border-base-200">
                    <div class="flex items-baseline gap-2 min-w-0">
                      <span class="shrink-0 font-mono text-base text-base-content/50 tabular-nums w-16 whitespace-nowrap max-sm:hidden" x-text="f.when"></span>
                      <i class="ph shrink-0 text-base self-center" :class="f.found.icon + ' ' + f.found.tone" role="img" :aria-label="f.found.label"></i>
                      ${cueBtn('flex-1 text-base sm:truncate')}
                      <span x-show="f.seat" class="shrink-0 flex items-center gap-1 text-sm text-base-content/50"><i class="ph" :class="f.seat?.icon"></i><span :class="!f.seat?.standing && 'font-mono text-xs'" x-text="f.seat?.standing || f.seat?.short"></span></span>
                      <span class="shrink-0 flex items-center gap-1 text-base text-base-content/40 tabular-nums">
                        <span x-text="f.ago"></span>
                      </span>
                    </div>
                    <p x-show="f.askLine" class="mt-0.5 pl-[4.5rem] max-sm:pl-6 truncate text-base text-base-content/60" x-text="f.askLine" data-part="ask"></p>
                    <ul x-show="f.allHits.length" class="mt-1 pl-[4.5rem] max-sm:pl-6 flex flex-col text-base" data-part="hits">
                      <template x-for="(h, i) in f.allHits" :key="i">
                        <li class="relative flex items-baseline gap-1.5 min-w-0 leading-7">
                          <span class="shrink-0 w-4 font-mono text-base-content/25 select-none" x-text="i === f.allHits.length - 1 ? '└' : '├'"></span>
                          <span class="shrink-0 w-16 font-mono text-xs uppercase tracking-wide max-sm:hidden" :class="h.tone" x-text="h.label"></span>
                          ${hitLink('h', 'flex-1 overflow-hidden', 'truncate')}
                        </li>
                      </template>
                    </ul>
                    <p x-show="!f.allHits.length" class="mt-1 pl-[4.5rem] max-sm:pl-6 text-sm text-base-content/40 flex items-center gap-1.5"><i class="ph ph-dots-three"></i><span>no hits logged</span></p>
                  </div>
                </div>
              </template>
              </div>
              </template>
            </div>`;

    const FINDS_C = `
            <div x-show="finds.length && findStyle === 'c'" role="list" aria-label="Finds" data-concept="c" class="min-w-0 flex flex-col pb-24">
              <template x-for="m in findMonths" :key="m.month">
                <section class="min-w-0">
                  <div class="pt-4 pb-2 px-1 font-mono text-xs uppercase tracking-wide text-base-content/40" x-text="m.month"></div>
                  <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <template x-for="f in m.rows" :key="f.id">
                      <article role="listitem" :data-find="f.id" class="min-w-0 flex flex-col gap-2 rounded-xl border border-base-200 bg-base-100 p-3 hover:border-base-300 transition-colors">
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="shrink-0 size-8 rounded-lg grid place-items-center text-lg" :class="f.lead.bg + ' ' + f.lead.tone"><i class="ph" :class="f.lead.icon"></i></span>
                          <span class="min-w-0 truncate font-mono text-xs" :class="f.lead.tone"><span class="uppercase tracking-wide" x-text="f.lead.label"></span><span x-show="f.lead.hit?.lead && f.lead.hit.kind !== 'file'" x-text="' · ' + f.lead.hit?.lead"></span></span>
                          <span class="ml-auto shrink-0 font-mono text-xs text-base-content/40 tabular-nums" x-text="f.ago"></span>
                        </div>
                        <a x-show="f.lead.hit" :href="f.lead.hit?.url" target="_blank" rel="noopener" data-part="found-title"
                           class="text-base font-semibold break-words line-clamp-2 cursor-pointer hover:text-primary transition-colors"
                           :class="f.lead.hit?.kind === 'file' && 'font-mono text-sm'" x-text="f.lead.hit?.headline"></a>
                        <div class="flex items-baseline gap-1.5 text-base text-base-content/60 min-w-0">
                          <i class="ph ph-binoculars self-center shrink-0 text-base-content/30"></i>
                          ${cueBtn('text-base')}
                        </div>
                        <p x-show="f.askLine" class="flex items-baseline gap-1.5 text-base text-base-content/50 min-w-0" data-part="ask">
                          <i class="ph ph-quotes shrink-0 text-base-content/30"></i><span class="min-w-0 line-clamp-2 break-words" x-text="f.askLine"></span></p>
                        <div class="mt-auto pt-2 border-t border-base-200 flex items-center gap-x-3 gap-y-1 flex-wrap text-sm text-base-content/50">
                          <span x-show="f.seat" class="flex items-center gap-1 min-w-0 max-w-[45%]"><i class="ph shrink-0" :class="f.seat?.icon"></i><span class="truncate" x-text="f.seat?.name"></span></span>
                          <span class="flex items-center gap-0.5">
                            <template x-for="k in f.kinds" :key="k.kind">
                              <button type="button" data-find-mark :data-flair="k.kind" :aria-label="k.count + ' ' + k.label"
                                      @click="toggleFindTip(f.id, k.kind, $el)" @mouseenter="hoverFindTip(f.id, k.kind, $el)" @mouseleave="leaveFindTip()"
                                      class="flex items-center gap-0.5 rounded px-1 py-0.5 cursor-pointer hover:text-primary">
                                <i class="ph text-base" :class="k.icon"></i><span x-show="k.count > 1" class="text-xs tabular-nums" x-text="k.count"></span></button>
                            </template>
                          </span>
                          <span class="ml-auto flex items-center gap-1" :class="f.found.tone"><i class="ph text-base" :class="f.found.icon"></i><span x-text="f.found.label"></span></span>
                        </div>
                      </article>
                    </template>
                  </div>
                </section>
              </template>
            </div>`;

    const FINDS_TEMPLATE = `
          <div x-show="tab === 'finds'" x-cloak class="min-w-0" data-pattern="list" data-finds>
            <div x-show="findsError" class="alert alert-warning items-start text-base">
              <i class="ph ph-warning text-lg shrink-0 mt-0.5"></i>
              <span class="min-w-0 break-words" x-text="findsError"></span>
            </div>
            <div x-show="findsBusy && !finds.length" class="flex justify-center py-16">
              <span class="loading loading-spinner loading-lg text-primary"></span>
            </div>
            <div x-show="finds.length" class="flex items-center gap-2 pb-1" data-part="lineup">
              <span class="font-mono text-xs uppercase tracking-wide text-base-content/40">Item</span>
              <template x-for="v in [['', 'Row'], ['a', 'A Story'], ['b', 'B Thread'], ['c', 'C Found']]" :key="v[0]">
                <button type="button" @click="findStyle = v[0]" :class="findStyle === v[0] ? '${chip} ${chipOn}' : '${chip} ${chipOff}'" x-text="v[1]"></button>
              </template>
            </div>
            ${FINDS_A}
            ${FINDS_B}
            ${FINDS_C}
            <div x-show="finds.length && !findStyle" role="list" aria-label="Finds" data-part="list" x-ref="findList" class="min-w-0 grid gap-x-10 pb-24 lg:grid-cols-2">
              <template x-for="(col, ci) in findCols" :key="ci">
              <div class="min-w-0" data-part="column">
              <div x-show="col.cont" class="hidden lg:block pt-3 pb-1 px-1 font-mono text-xs uppercase tracking-wide text-base-content/40"
                   x-text="col.cont + ', continued'" data-part="month-cont"></div>
              <template x-for="f in col.rows" :key="f.id">
                <div role="listitem" :data-find="f.id" data-part="item">
                  <div x-show="f.monthHead" class="pt-3 pb-1 px-1 font-mono text-xs uppercase tracking-wide text-base-content/40"
                       x-text="f.month" data-part="month"></div>
                  <div class="flex items-center gap-1 border-b border-base-200 rounded-md transition-colors" data-part="row"
                       :class="findTip && findTip.id === f.id ? 'bg-primary/10' : (findId === f.id ? 'bg-base-200/70' : 'hover:bg-base-200/50')">
                    <button type="button" data-find-cue @click="toggleFindTip(f.id, '', $el)" :aria-label="f.cuePlain"
                            class="min-w-0 flex-1 flex items-baseline gap-2 px-1 py-2 text-left cursor-pointer">
                      <span class="min-w-0 break-words text-base text-base-content/80 [&_strong]:font-semibold [&_strong]:text-base-content"
                            x-html="f.cueHtml" data-part="cue"></span>
                    </button>
                    <span class="shrink-0 flex items-center gap-0.5 pr-1 text-base-content/50" data-part="marks">
                      <template x-for="k in f.kinds" :key="k.kind">
                        <button type="button" data-find-mark :data-flair="k.kind" :aria-label="k.count + ' ' + k.label + (k.count > 1 ? 's' : '')"
                                @click="toggleFindTip(f.id, k.kind, $el)" @mouseenter="hoverFindTip(f.id, k.kind, $el)" @mouseleave="leaveFindTip()"
                                class="flex items-center gap-0.5 rounded px-1 py-1 cursor-pointer hover:text-primary transition-colors"
                                :class="findTip && findTip.id === f.id && findTip.kind === k.kind && 'text-primary'">
                          <i class="ph text-base" :class="k.icon"></i><span x-show="k.count > 1" class="text-xs tabular-nums" x-text="k.count"></span></button>
                      </template>
                      <i class="ph text-base ml-1 pl-1.5 border-l border-base-300 w-7 text-center" :class="f.found.icon + ' ' + f.found.tone" role="img" :aria-label="f.found.label"
                         :data-title-tip="f.found.tip" data-part="found"></i>
                    </span>
                  </div>
                </div>
              </template>
              </div>
              </template>
            </div>

            <div x-ref="findTip" x-show="findTip" role="dialog" data-find-tip :aria-label="tipFind?.cuePlain || 'Find'"
                 @mouseenter="clearTimeout(_findTimer)" @mouseleave="leaveFindTip()"
                 class="fixed z-[1000] rounded-xl border border-base-300 bg-base-100 shadow-lg overflow-y-auto"
                 :style="findTip ? 'left:' + findTip.x + 'px;top:' + findTip.y + 'px;width:' + findTip.w + 'px;max-height:' + findTip.mh + 'px' : ''">
              <div x-html="findTipClose"></div>
              <div class="flex flex-col gap-2 p-3" :class="findTipClose && 'pr-9'">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/60" data-part="meta">
                  <span class="flex items-center gap-1" data-part="found"><i class="ph text-base" :class="tipFind?.found.icon + ' ' + tipFind?.found.tone"></i><span x-text="tipFind?.found.label"></span></span>
                  <span class="font-mono text-xs tabular-nums" x-text="tipFind?.when" data-part="when"></span>
                  <a x-show="tipFind?.asked" :href="tipFind?.asked?.href" target="_blank" rel="noopener" data-part="asked-in"
                     class="flex items-center gap-1 min-w-0 hover:text-primary cursor-pointer">
                    <i class="ph text-base shrink-0" :class="tipFind?.asked?.icon"></i><span class="min-w-0 break-words" x-text="tipFind?.asked?.standing || ('Session ' + tipFind?.asked?.short)"></span></a>
                </div>
                <div x-show="tipFind?.hits.length" class="flex flex-col -mx-1" data-part="hits">
                  <template x-for="(h, i) in (tipFind?.hits || [])" :key="i + h.url">
                    <a :href="h.url" target="_blank" rel="noopener" :data-hit="i + 1" :data-kind="h.kind"
                       class="flex items-baseline gap-2 rounded-md px-1 py-1 cursor-pointer hover:text-primary"
                       :class="findTip?.kind === h.kind && 'bg-primary/10'">
                      <span class="shrink-0 w-5 text-center" aria-hidden="true"><span x-show="h.glyph" x-text="h.glyph"></span><i x-show="!h.glyph" class="ph text-base-content/50" :class="h.icon"></i></span>
                      <span class="min-w-0 break-words">
                        <span x-show="h.kind === 'inquiry' || h.kind === 'task'" class="text-base-content/50" x-text="h.label + ':'"></span>
                        <span x-show="h.lead" :class="h.code ? 'font-mono text-sm' : 'font-medium'" x-text="h.lead" data-part="lead"></span>
                        <span x-show="h.title && !(h.kind === 'file' && h.lead)" :class="h.lead && 'text-base-content/70'" x-text="h.title" data-part="title"></span>
                      </span>
                    </a>
                  </template>
                </div>
                <div x-show="tipFind && !tipFind.hits.length && tipFind.note" class="text-base leading-snug break-words" x-html="noteHtml(tipFind?.note)" data-part="note"></div>
                <p x-show="tipFind?.ask" class="pt-2 border-t border-base-200 text-sm text-base-content/60 whitespace-pre-line break-words" x-text="tipFind?.ask" data-part="ask"></p>
              </div>
            </div>
          </div>`;

    return {
      description: 'The owner\u2019s finds, each a cue to recognize it by with what it turned up a hover or tap away, and the central file surface: file names (any ref, any folder), Markdown contents (a crawled word index), and session records over one shared search core, with the shared viewer reading a hit in place',

      template: `
        <div class="flex flex-col gap-3">
          <!-- TWO TABS, FINDS FIRST. Finds is what earlier searches turned up,
               logged by skills/find-session/finds.py; Search is the four
               modes that search now. A bare arrival lands on Finds, and any
               address carrying a search lands on Search. -->
          <div class="flex items-center gap-2">
            <div class="flex flex-none items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit" role="tablist" data-slot="frame:tabs" data-search-tabs>
              <template x-for="t in TABS" :key="t.key">
                <button role="tab" @click="setTab(t.key)" :aria-selected="tab === t.key" :data-tab="t.key"
                        class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                        :class="tab === t.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-lg" :class="t.icon"></i><span x-text="t.label"></span>
                  <span x-show="t.key === 'finds' && finds.length" class="font-mono text-sm opacity-60 tabular-nums" x-text="finds.length"></span>
                </button>
              </template>
            </div>
            <div class="grow"></div>
            <button x-show="tab === 'search'" @click="refreshCaches()" data-title-tip="Forget fetched trees, session records and chat shards, so the next run reads fresh"
                    class="btn btn-ghost btn-sm gap-1.5 text-base-content/60">
              <i class="ph ph-arrows-clockwise text-base"></i><span class="max-sm:hidden">Refresh caches</span></button>
            <button x-show="tab === 'finds'" @click="loadFinds(true)" :disabled="findsBusy" data-title-tip="Read the finds again"
                    aria-label="Read the finds again" class="btn btn-ghost btn-sm btn-square text-base-content/60">
              <i class="ph ph-arrows-clockwise text-base" :class="findsBusy && 'animate-spin'"></i></button>
          </div>

          ${FINDS_TEMPLATE}

          <div x-show="tab === 'search'" class="flex flex-col gap-3" data-search-tab>
          <form @submit.prevent="run()" class="flex gap-2">
            <label class="input input-bordered flex items-center gap-2 grow" data-slot="frame:search">
              <i class="ph ph-magnifying-glass opacity-50"></i>
              <!-- data-find-input: this view's own search, so the shell's
                   typeahead router sends a bare keystroke here rather than to
                   the sidebar finder. Typing while looking at Files means
                   "search here". -->
              <input x-model="q" type="text" :placeholder="queryPlaceholder" data-find-input
                     autocomplete="off" autocapitalize="off" spellcheck="false"
                     class="grow font-mono text-lg sm:text-base">
              <button type="button" x-show="q" @click="q = ''" class="opacity-40 hover:opacity-100 shrink-0" data-title-tip="Clear">
                <i class="ph ph-x-circle"></i></button>
            </label>
            <button type="submit" class="btn btn-primary shrink-0" :disabled="!!(!canRun || busy)">
              <span x-show="!busy" x-text="!q.trim() && canRun ? 'List' : 'Search'"></span>
              <i x-show="busy" class="ph ph-circle-notch animate-spin text-lg"></i>
            </button>
          </form>

          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit flex-wrap" role="tablist" data-slot="frame:subtabs">
              <template x-for="m in MODES" :key="m.key">
                <button role="tab" @click="setMode(m.key)"
                        class="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1.5 rounded-md text-sm sm:text-base font-medium transition-colors"
                        :class="mode === m.key ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                  <i class="ph text-base sm:text-lg" :class="m.icon"></i><span x-text="m.label"></span>
                </button>
              </template>
            </div>
          </div>

          <!-- REPOS AS A RAIL, not a dropdown. The set is small, fixed, and the
               thing you switch most, which is the case a select serves worst:
               it hides every option behind a tap and reports the current one in
               a slot that reads as a form field rather than as a place you are
               standing. Single-select with "tap it again for all", drawn as
               the Map's chip rows are: led by its name, one line, scrolling
               sideways once the estate outgrows a phone's width. -->
          <div x-show="!overCorpus" class="${strip}" data-slot="frame:rail-filter">
            <span class="${rowHead}">Repo</span>
            <button @click="pickRepo('')" class="${chip}" :class="!repo ? '${chipOn}' : '${chipOff}'">All</button>
            <template x-for="r in repoOptions" :key="r.repo">
              <button @click="pickRepo(r.repo)" class="${chip} font-mono" x-effect="repo === r.repo && keepInView($el)"
                      :class="repo === r.repo ? '${chipOn}' : '${chipOff}'" x-text="shortName(r.repo)"></button>
            </template>
          </div>

          <!-- The two scopes that are places rather than words, so both are
               pickers rather than boxes: a ref is chosen from what the repo
               has, a folder from what the tree holds. Each still takes a pasted
               value, inside the panel, where it is the fallback rather than the
               way in. The ref control needs a repo to list, so it stands down
               under All, where each repo answers at its own default branch. -->
          <div x-show="(mode === 'names' || mode === 'contents') && repo" class="flex flex-wrap items-start gap-2">
            <!-- The ref is Names' alone: the content index reads default
                 branches only, so a branch picker there would scope nothing. -->
            <div x-show="mode === 'names'" class="w-52 shrink-0" x-data="refPicker(pickerCfg.ref)" data-slot="frame:selector"></div>

            <!-- The x-ref sits on the WRAPPER, not on the picker's own element:
                 x-ref registers against the closest component root, so an
                 element carrying both would register the ref with itself and
                 this host would never find it. The fab's mount says the same. -->
            <div class="w-64 shrink-0" x-ref="dirPicker" @path-pick="scopeTo($event.detail.dir)" data-slot="frame:rail-filter">
              <button type="button" @click="openDirPicker()"
                      class="input input-bordered input-sm flex items-center gap-1.5 w-full min-w-0 font-mono"
                      :data-title-tip="scope ? 'Folder scope: ' + scope : 'Scope to a folder'">
                <i class="ph ph-folder shrink-0 opacity-60"></i>
                <span class="min-w-0 flex-1 truncate text-left" :class="!scope && 'opacity-50'"
                      x-text="scope || 'whole repo'"></span>
                <i class="ph ph-caret-down shrink-0 text-base opacity-40"></i>
              </button>
              <div x-data="pathPicker(pickerCfg.dir)"></div>
            </div>
          </div>

          <!-- The scope, as a walkable trail. A folder is reached by tapping one
               on a result row as often as by the picker, so the way back out has
               to be as cheap as either way in. -->
          <div x-show="!overCorpus && scope" class="flex items-center gap-1 flex-wrap font-mono text-sm">
            <span class="text-base-content/40">under</span>
            <button @click="scopeTo('')" class="text-base-content/60 hover:text-primary">all</button>
            <template x-for="c in scopeCrumbs" :key="c.path">
              <span class="flex items-center gap-1">
                <span class="text-base-content/20">/</span>
                <button @click="scopeTo(c.path)" class="hover:text-primary"
                        :class="c.path === scope ? 'text-primary font-semibold' : 'text-base-content/60'"
                        x-text="c.name"></button>
              </span>
            </template>
            <button @click="scopeTo('')" class="ml-1 text-base-content/30 hover:text-error" data-title-tip="Clear the folder scope">
              <i class="ph ph-x-circle"></i></button>
          </div>

          <!-- Only scope limits or a needed next action belong below the controls. -->
          <p x-show="caveat" class="text-sm text-base-content/50"
             :class="open && 'hidden lg:block'" x-text="caveat"></p>

          <!-- KINDS AS FACETS OF THE ANSWER, not a fixed filter: one chip per
               kind the results hold, with its count, so no chip leads to an
               empty list. The same row shape and the same "tap it again for
               all" as the repo row above. Shown once an answer has more than
               one kind, or while a kind is chosen, so it can be cleared. -->
          <div x-show="mode === 'contents' && (kindCounts.length > 1 || kind)" class="${strip}" data-slot="frame:count-chips">
            <span class="${rowHead}">Kind</span>
            <button @click="pickKind('')" class="${chip}" :class="!kind ? '${chipOn}' : '${chipOff}'">All</button>
            <template x-for="c in kindCounts" :key="c.k">
              <button @click="pickKind(c.k)" class="${chip}" x-effect="kind === c.k && keepInView($el)"
                      :class="kind === c.k ? '${chipOn}' : '${chipOff}'">
                <span x-text="c.n"></span><span class="tabular-nums opacity-60" x-text="c.count"></span></button>
            </template>
          </div>

          <div x-show="error" class="alert alert-warning items-start text-base">
            <i class="ph ph-warning text-lg shrink-0 mt-0.5"></i>
            <span class="min-w-0 break-words" x-text="error"></span>
          </div>

          <div x-show="mode === 'sessions' && (ran || busy)" class="flex items-center gap-2 text-sm text-base-content/60">
            <span x-text="busy ? (progressLine || 'Searching…') : sessionTally" role="status" class="tabular-nums"></span>
            <button x-show="sessionIds !== null" @click="clearSessionScope()" data-session-scope-chip class="badge badge-ghost gap-1" data-title-tip="Search all sessions">
              <span x-text="sessionScopeLabel"></span><i class="ph ph-x"></i>
            </button>
            <button x-show="ran" @click="clear()" class="btn btn-ghost btn-xs ml-auto">Clear</button>
          </div>
          <div x-show="mode === 'sessions' && ran && !busy && !hits.length" class="text-base-content/50 py-4">No sessions found.</div>

          <!-- THE ANSWER'S TWO FACETS, each a row of count chips in the Kind
               row's shape: where the word matched, and the repo worked in. A
               chip counts what it would leave with the other row applied, and
               a second tap on it clears it.

               THE IN ROW IS ALSO WHAT WAS SEARCHED. It lists every kind of
               field the query ran over, a zero included and disabled, so the
               reader who asks "what does this search" reads the answer off
               the controls (html-style rule 2) rather than off a sentence.

               THE REACH FOLLOWS THE CONVERSATION CHIP. Rows and summaries are
               matched for every session the store has summarized;
               conversations are read from the cached rows' months unless the
               row's last chip is lit, which reads every indexed month. Its
               label is the oldest month the conversations were read from, so
               the limit is on screen before the reader has to suspect it. -->
          <div x-show="mode === 'sessions' && hits.length" class="flex flex-col gap-1" data-session-facets>
            <div class="${strip}" data-slot="frame:count-chips" data-session-facet="in">
              <span class="${rowHead}">In</span>
              <button @click="pickFacet('in', '')" class="${chip}" :class="!sessionIn ? '${chipOn}' : '${chipOff}'">All</button>
              <template x-for="c in inCounts" :key="c.k">
                <button @click="pickFacet('in', c.k)" :disabled="!c.count && sessionIn !== c.k" :data-facet="c.k"
                        class="${chip} disabled:opacity-40" :class="sessionIn === c.k ? '${chipOn}' : '${chipOff}'">
                  <i class="ph" :class="c.icon"></i><span x-text="c.n"></span><span class="tabular-nums opacity-60" x-text="c.count"></span></button>
              </template>
              <button x-show="sessionReach?.from && (sessionOlder || sessionReach.fromAll < sessionReach.from)" @click="toggleOlder()"
                      :disabled="busy" data-session-reach
                      :data-title-tip="sessionOlder ? 'Conversations read from every indexed month. Tap to read only the recent months.' : 'Conversations read from this month on. Tap to read every indexed month.'"
                      class="${chip} font-mono" :class="sessionOlder ? '${chipOn}' : '${chipOff}'">
                <i class="ph ph-clock-counter-clockwise"></i><span x-text="sessionReach?.from + ' →'"></span></button>
            </div>
            <div x-show="sessionRepoCounts.length > 1 || sessionRepo" class="${strip}" data-slot="frame:count-chips" data-session-facet="repo">
              <span class="${rowHead}">Repo</span>
              <button @click="pickFacet('repo', '')" class="${chip}" :class="!sessionRepo ? '${chipOn}' : '${chipOff}'">All</button>
              <template x-for="c in sessionRepoCounts" :key="c.k">
                <button @click="pickFacet('repo', c.k)" :data-facet="c.k" class="${chip} font-mono" :class="sessionRepo === c.k ? '${chipOn}' : '${chipOff}'">
                  <span x-text="c.k"></span><span class="tabular-nums opacity-60" x-text="c.count"></span></button>
              </template>
            </div>
          </div>
          <div x-show="mode === 'sessions' && hits.length && !sessionHits.length" class="text-base-content/50 py-4">No sessions in this selection.</div>
          <div x-show="mode === 'sessions' && sessionHits.length" x-ref="sessionLayout"
               class="grid grid-cols-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)] lg:grid-rows-1 min-h-0 min-w-0 overflow-hidden border border-base-300 rounded-lg"
               :style="'height:' + sessionHeight + 'px'">
            <div data-session-results :data-total="sessionHits.length" role="listbox" aria-label="Session results"
                 class="min-h-0 min-w-0 overflow-y-auto overscroll-contain border-b lg:border-b-0 lg:border-r border-base-300" x-ref="sessionList">
              <template x-for="h in sessionHitsShown" :key="h.key">
                <button :data-session-result="h.id" role="option" :aria-selected="sessionId === h.id" @click="selectSession(h.id)"
                        class="w-full text-left px-3 py-2 border-b border-base-200 hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                        :class="sessionId === h.id ? 'bg-primary/10 text-primary' : ''">
                  <span class="block truncate font-medium" data-match-label x-html="markedHtml(h.label)"></span>
                  <span class="block text-xs text-base-content/50" x-text="sessionRowNote(h)"></span>
                  <!-- Where the row's details matched: one line per kind of
                       field, led by that kind's icon from the In row, quoting
                       the fragment with the term marked. A fragment that only
                       repeats the row's name is left out, since the name
                       above it is marked already. -->
                  <template x-for="w in h.where.filter(w => w.text && w.text !== h.label)" :key="w.in">
                    <span class="flex items-baseline gap-1.5 min-w-0 text-base-content/70" :data-match-in="w.in">
                      <i class="ph shrink-0 text-base-content/40 translate-y-0.5" :class="inIcon(w.in)"></i>
                      <span class="min-w-0 line-clamp-2 break-words" x-html="markedHtml(w.text)"></span>
                    </span>
                  </template>
                </button>
              </template>
              <!-- A page at a time, as the Activity list draws its rows: a
                   broad query ("the") returned 895 sessions and took 2.6s to
                   draw them all (measured 2026-11-16). The reader, the
                   counter and the expanded deck still run over every hit. -->
              <button x-show="sessionHits.length > sessionHitsShown.length" @click="sessionShowN += SESSION_PAGE"
                      data-session-more class="w-full px-3 py-2.5 text-left text-sm text-primary hover:bg-base-200"
                      x-text="'Show ' + Math.min(SESSION_PAGE, sessionHits.length - sessionHitsShown.length) + ' more of ' + (sessionHits.length - sessionHitsShown.length)"></button>
            </div>
            <div :data-session-reader="sessionId" class="flex flex-col min-h-0 min-w-0 overflow-hidden">
              <div class="flex items-center gap-1 px-2 py-1 border-b border-base-200">
                <button @click="stepSession(-1)" :disabled="sessionIndex <= 0" class="btn btn-ghost btn-sm btn-square" aria-label="Previous session result"><i class="ph ph-caret-left"></i></button>
                <span class="shrink-0 whitespace-nowrap text-xs tabular-nums text-base-content/60" x-text="(sessionIndex + 1) + ' / ' + sessionHits.length"></span>
                <button @click="stepSession(1)" :disabled="sessionIndex >= sessionHits.length - 1" class="btn btn-ghost btn-sm btn-square" aria-label="Next session result"><i class="ph ph-caret-right"></i></button>
                <span class="truncate text-sm ml-1 min-w-0" x-text="sessionHits[sessionIndex]?.label || ''"></span>
                <button @click="expandSessions()" class="btn btn-ghost btn-sm btn-square ml-auto shrink-0" aria-label="Expand session results"><i class="ph ph-arrows-out"></i></button>
              </div>
              <div x-ref="sessionTrack" class="grow min-h-0 min-w-0 overflow-hidden"></div>
            </div>
          </div>

          <!-- Results and reader, side by side where there is room. Below lg
               they are one column and the open file takes it, with a labelled
               way back to the list: a phone showing a 40-row list above a file
               is showing neither. -->
          <!-- data-pattern and data-part declare a List and detail and name its
               parts (data/ui-units/codebook.md, "Declaring a pattern in
               markup"); nothing at runtime reads them. aria-current marks the
               open hit in a standard attribute beside its class. -->
          <div x-show="mode !== 'sessions'" class="grid gap-4 lg:items-start" :class="open && 'lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]'" data-pattern="list-detail">
            <div class="flex flex-col min-w-0 gap-2">
              <!-- THE COUNT AND ITS TWO ACTIONS BELONG TO THE LIST, so they ride
                   the list's column rather than a band across the top of the
                   view. Above the grid they were the width of the whole surface
                   while describing one narrow column of it, which put the deck
                   button over the reader it has nothing to do with.

                   The row stays OUTSIDE the scroller and OUTSIDE the phone's
                   hide, which is what lets it move at all: below lg the list is
                   hidden while a file is open, and a deck button that went with
                   it would vanish exactly where swiping is worth most. So the
                   column hides its rows, not its header.

                   A folder listing is not a count of hits: nothing was searched
                   for, so nothing "hit". It says what is here, in the two kinds
                   it holds. -->
              <!-- WHILE A MULTI-SHARD READ RUNS, what it has read. It sits
                   in the count's own slot and under the same column, so the
                   line the reader watches for the answer is the line that says
                   how far off the answer is. Only the chats lane fills it. -->
              <div x-show="busy && progressLine" class="flex items-center gap-2 text-base text-base-content/50">
                <span class="loading loading-dots loading-xs opacity-50"></span>
                <span x-text="progressLine"></span>
              </div>
              <div x-show="ran && !busy && !error" class="flex items-center gap-2 text-base text-base-content/60">
                <span x-text="tally"></span>
                <span x-show="truncated" class="text-warning" data-title-tip="A repo tree was too large to list in full">(partial)</span>
                <div class="grow"></div>
                <!-- Read the results one at a time, opening where the reader is
                     standing (openIndex, else the top of the list), so the
                     reader's position counter and the deck are two speeds on
                     one position rather than two positions.

                     THE CLASSES AND THE WORDING ARE swipeDeck.entry()'s, and the
                     literal here is a COPY held to it by test
                     (node/test/deck-entry-parity.test.mjs) rather than a call:
                     the kit loads on demand, so it is not on the page when this
                     template first renders, and a host that waited for it would
                     show no button at all on the first paint. Unlike the other
                     two copies this one has no uncounted state, because it only
                     ever renders over a list already in hand. -->
                <button x-show="fileHits.length" @click="openDeck()" :disabled="deckOpening"
                        class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost text-primary"
                        :data-title-tip="'Read ' + plural(fileHits.length, 'file') + ' one at a time'">
                  <span x-show="deckOpening" class="loading loading-spinner loading-xs"></span>
                  <i x-show="!deckOpening" class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>
                <button x-show="hits.length || ran" @click="clear()" class="btn btn-ghost btn-xs gap-1 text-base-content/50">
                  <i class="ph ph-x text-sm"></i>Clear</button>
              </div>
              <div class="flex flex-col min-w-0" data-part="list"
                   :class="open && 'hidden lg:flex lg:max-h-[calc(100vh-19rem)] lg:overflow-y-auto'">
              <template x-for="(h, i) in hits" :key="h.key">
                <div class="group flex items-stretch rounded-lg transition-colors" data-part="item"
                     :class="isOpen(h) ? 'bg-primary/10' : 'hover:bg-base-200'" :aria-current="isOpen(h) ? 'true' : 'false'">
                  <button type="button" @click="openHit(h)"
                          class="min-w-0 flex-1 flex flex-col justify-center px-3 py-2 text-left text-base">
                    <span class="flex items-center gap-2.5 w-full">
                      <i class="ph shrink-0 text-lg" :class="[h.icon, isOpen(h) ? 'text-primary' : (h.tint || 'text-base-content/50')]" data-part="meta"></i>
                      <span class="min-w-0 flex-1 truncate"
                            :class="[h.mono && 'font-mono', h.tail && '[direction:rtl] text-left', isOpen(h) && 'text-primary font-semibold']"
                            x-text="h.label" data-part="title"></span>
                      <span x-show="h.sub" class="shrink-0 max-w-[45%] truncate text-sm text-base-content/40" x-text="h.sub" data-part="meta"></span>
                      <!-- The file's weight, off the same tree read that
                           listed it, so it costs no fetch. It is the one thing
                           the retired per-repo explorer showed that the cached
                           walk did not. Right-aligned and tabular so a column
                           of sizes reads as a column. -->
                      <span x-show="h.size" class="shrink-0 text-sm text-base-content/30 tabular-nums" x-text="h.size" data-part="meta"></span>
                    </span>
                    <span x-show="h.note" class="w-full truncate pl-[1.9rem] text-sm text-base-content/40" x-text="h.note" data-part="summary"></span>
                  </button>
                  <!-- Scoping down is one tap from the row that revealed the
                       folder, which is where the reader is already looking. It
                       is shown at rest rather than on hover: a phone has no
                       hover, and this is an action, not a decoration. It
                       appears only where it would go somewhere, so a row sitting
                       directly in the current scope carries none. -->
                  <button type="button" x-show="h.dir" @click.stop="scopeTo(h.dir)" data-part="links"
                          class="px-2 shrink-0 text-base-content/20 hover:text-primary transition-colors"
                          :data-title-tip="'Scope to ' + h.dir">
                    <i class="ph ph-folder-open"></i></button>
                </div>
              </template>
                <p x-show="ran && !busy && !error && !hits.length" class="text-base text-base-content/40 italic px-2 py-6">
                  Nothing matched.
                </p>
                <button x-show="canShowMore" @click="more()" :disabled="busy"
                        class="btn btn-ghost btn-sm self-start mt-1 gap-1 text-base-content/60">
                  <i class="ph ph-caret-down"></i>
                  <span x-text="'Show more (' + (total - hits.length) + ' left)'"></span>
                </button>
              </div>
            </div>

            <!-- The reader. The shared viewer carries the file's own chrome
                 (name, size, mode switch, GitHub / Raw / CDN / toss links), so
                 this bar holds only what the viewer cannot know: where in the
                 result set this file is, and the routes out. -->
            <div x-show="open" x-cloak class="min-w-0 flex flex-col gap-2" data-part="detail">
              <div class="flex items-center gap-1 flex-wrap text-base">
                <button @click="closeFile()" class="btn btn-ghost btn-sm gap-1 lg:hidden">
                  <i class="ph ph-arrow-left"></i>
                  <span x-text="hits.length + ' results'"></span>
                </button>
                <span class="font-mono text-sm text-base-content/50 truncate" x-text="openSub"></span>
                <div class="grow"></div>
                <template x-if="fileHits.length > 1">
                  <span class="flex items-center gap-0.5">
                    <button @click="step(-1)" :disabled="openIndex <= 0"
                            class="btn btn-ghost btn-square btn-sm opacity-60 hover:opacity-100 disabled:opacity-20" data-title-tip="Previous result">
                      <i class="ph ph-caret-left text-lg"></i></button>
                    <span class="font-mono text-sm opacity-50 tabular-nums"
                          x-text="(openIndex + 1) + ' / ' + fileHits.length"></span>
                    <button @click="step(1)" :disabled="openIndex >= fileHits.length - 1"
                            class="btn btn-ghost btn-square btn-sm opacity-60 hover:opacity-100 disabled:opacity-20" data-title-tip="Next result">
                      <i class="ph ph-caret-right text-lg"></i></button>
                  </span>
                </template>
                <button @click="openInFiles()" class="btn btn-ghost btn-square btn-sm opacity-60 hover:opacity-100"
                        data-title-tip="Open this file in its repo's Files view, to walk the tree around it">
                  <i class="ph ph-folders text-lg"></i></button>
                <button x-show="window.FileCorrespondence?.applies(open)" @click="toggleCompare()"
                        class="btn btn-ghost btn-sm gap-1" data-title-tip="Compare submitted text with this repository file">
                  <i class="ph ph-git-diff text-lg"></i><span>Compare copy</span></button>
                <button @click="closeFile()" class="btn btn-ghost btn-square btn-sm opacity-60 hover:opacity-100 hidden lg:inline-flex" data-title-tip="Close">
                  <i class="ph ph-x text-lg"></i></button>
              </div>
              <div x-show="compareOpen && window.FileCorrespondence?.applies(open)" x-cloak
                   class="border border-base-300 rounded-lg p-3 flex flex-col gap-2"
                   @dragover.prevent @drop.prevent.stop="compareDrop($event)">
                <textarea x-model="compareDraft" class="textarea textarea-bordered w-full min-h-36 font-mono text-sm"
                          placeholder="Paste the copy to compare; paste here keeps the field's text"></textarea>
                <div class="flex flex-wrap items-center gap-2">
                  <button @click="submitCompare()" :disabled="!!(!compareDraft || compareBusy)"
                          class="btn btn-primary btn-sm">Compare text</button>
                  <label class="btn btn-outline btn-sm cursor-pointer">Choose file
                    <input type="file" accept=".ps1,.psm1,.psd1,.ps1xml,.xaml,.txt" class="hidden"
                           @change="comparePicked($event)"></label>
                  <select x-model="compareEncoding" class="select select-bordered select-sm" aria-label="Comparison file encoding">
                    <option value="auto">Auto encoding</option>
                    <option value="utf-16le">UTF-16 LE</option>
                    <option value="utf-16be">UTF-16 BE</option>
                    <option value="windows-1252">Windows-1252</option>
                  </select>
                  <span class="text-sm text-base-content/50">or drop a file here</span>
                </div>
                <p x-show="compareError" class="text-sm text-error" x-text="compareError"></p>
                <div x-show="comparePending.length" class="border-t border-base-200 pt-2 flex flex-col gap-2">
                  <span class="text-sm font-medium text-base-content/60">Unfinished submissions in this browser</span>
                  <template x-for="submission in comparePending" :key="submission.id">
                    <div class="rounded border border-warning/30 px-2 py-1 text-sm min-w-0">
                      <div class="font-mono text-xs break-all" x-text="submission.path"></div>
                      <div class="text-xs text-base-content/60"
                           x-text="new Date(submission.submittedAt).toLocaleString() + ' · ' + submission.incomingName"></div>
                      <div x-show="submission.lastError" class="text-xs text-warning break-words" x-text="submission.lastError"></div>
                      <div class="flex flex-wrap gap-1 mt-1">
                        <button @click="retryPending(submission)" class="btn btn-outline btn-xs">Retry address</button>
                        <button x-show="submission.path !== open.path" @click="retryPending(submission, open)"
                                class="btn btn-outline btn-xs">Compare with open file</button>
                      </div>
                    </div>
                  </template>
                </div>
                <div x-show="compareHistory.length" class="border-t border-base-200 pt-2 flex flex-col gap-1">
                  <div class="flex items-center gap-2 text-sm font-medium text-base-content/60">
                    <span>Checks in this browser</span><div class="grow"></div>
                    <button @click="downloadChecks()" class="btn btn-ghost btn-xs">Export JSON</button>
                  </div>
                  <template x-for="check in compareHistory" :key="check.id">
                    <button @click="reopenCheck(check)" class="text-left rounded px-2 py-1 hover:bg-base-200 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-sm min-w-0">
                      <span class="text-xs tabular-nums whitespace-nowrap" x-text="new Date(check.checkedAt).toLocaleString()"></span>
                      <span class="text-xs" :class="check.exact ? 'text-success' : 'text-warning'"
                            x-text="check.exact ? 'submitted text matched revision' : check.lineEndingsOnly ? 'line endings only' : 'submitted text differed'"></span>
                      <span class="font-mono text-xs text-base-content/50 sm:ml-auto" x-text="(check.branch || 'default') + ' · ' + check.revision.slice(0, 10)"></span>
                    </button>
                  </template>
                </div>
              </div>
              <div x-show="openBusy" class="flex justify-center py-20">
                <span class="loading loading-spinner loading-lg text-primary"></span>
              </div>
              <div x-show="openNote" class="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <i class="ph ph-file-dashed text-4xl opacity-25"></i>
                <p class="text-base text-base-content/60" x-text="openNote"></p>
              </div>
              <div x-show="!openBusy && !openNote" id="search-file-viewer" x-data="viewer({ bindStore: false, defaultMode: READ_MODE })"></div>
            </div>
          </div>
          </div>
        </div>`,

      // The view is Files; these say by WHAT. "Names" and "Contents" are the
      // two halves of looking for a file and read as a pair; a mode pill
      // labelled Files under a heading labelled Files said the same word twice
      // and neither time said which half you were on.
      // The view's two tabs. Finds first: it is what the owner opens the view
      // for most, and a bare ?view=search lands there.
      TABS: [
        { key: 'finds',  label: 'Finds',  icon: 'ph-binoculars' },
        { key: 'search', label: 'Search', icon: 'ph-magnifying-glass' },
      ],
      tab: 'finds',
      FINDS_PATH: 'lists/finds.json',
      // The finds as rows (findRowsOf), newest first; the one last opened,
      // which the address names; and the panel-tip open on one of them,
      // { id, kind, pinned, x, y, w, mh }, kind '' when the cue opened it.
      finds: [],
      findStyle: (new URLSearchParams(location.search).get('findstyle') || '').toLowerCase().replace(/[^abc]/g, ''),
      findsBusy: false,
      findsError: '',
      findsLoaded: false,
      findId: '',
      findTip: null, findTipClose: '', _findTimer: null, _findWired: false,
      MODES: [
        { key: 'names',    label: 'Names',     icon: 'ph-file' },
        { key: 'contents', label: 'Contents',  icon: 'ph-file-magnifying-glass' },
        { key: 'sessions', label: 'Sessions',  icon: 'ph-chat-circle-text' },
        { key: 'chats',    label: 'Chats',     icon: 'ph-chats-circle' },
      ],
      // The two lanes that search a CORPUS rather than the repos, so neither
      // takes a repo, a ref, or a folder: each one's subject is a single store
      // and picking web-tools out of it would mean nothing. Named once here
      // because three controls hide on it and a fourth mode would otherwise
      // have to be added to each of them by hand.
      CORPUS_MODES: ['sessions', 'chats'],
      // Which mode the reader opens a file in. Defined here until 2026-08-15,
      // when the stage's preview turned out to want the same policy; it now
      // lives on ViewRegistry, which owns it and carries the reasoning. This
      // stays as the name the template mounts with.
      READ_MODE: (f) => window.ViewRegistry.READ_MODE(f),
      CAP_STEP: 50,
      q: '',
      mode: 'names',
      repo: '',      // '' = every estate repo
      ref: '',       // names mode only; '' = default branch
      path: '',      // folder scope; '' = the whole repo
      cap: 50,       // how many hits the list holds; `more()` raises it
      busy: false,
      error: '',
      ran: false,    // a search has executed (distinguishes "no hits" from "not run")
      hits: [],
      total: 0,
      executedQuery: '',
      sessionId: '',
      sessionIds: null,
      sessionExtraIds: [],
      sessionExtraQuery: '',
      sessionScope: null,
      sessionCounts: {},
      sessionHeight: 560,
      // The two facets over a sessions answer, each '' for all: where the
      // word matched and the repo worked in. They narrow the list in hand and
      // never re-run the search. `sessionOlder` does re-run it, over every
      // indexed month rather than the cached rows' months, and `sessionReach`
      // is what the last answer says it read. There is no time facet: the
      // answer is every session, newest first (the owner, 2026-11-16).
      sessionIn: '', sessionRepo: '',
      sessionOlder: false,
      sessionReach: null,
      sessionFacetQuery: '',
      kind: '',          // contents only: a DocGrowth kind key, '' = every kind
      kindCounts: [],    // the last contents answer's kinds: [{ k, n, count }]
      truncated: false,
      // The file being read: { repo, ref, path } or null. Held apart from the
      // hit list because it outlives it: a re-run that drops the file from the
      // results should not yank it off the screen mid-read.
      open: null,
      openBusy: false,
      openNote: '',
      compareOpen: false,
      compareEncoding: 'auto',
      comparePending: [],
      compareDraft: '',
      compareHistory: [],
      compareBusy: false,
      compareError: '',
      // The deck over the hits: its handle, the list it was opened against, and
      // whether a tap is still resolving. The list is a SNAPSHOT rather than the
      // live getter, because a deck is a fixed set of slides and `fileHits`
      // moves under a re-run: a `count` taken at open and a `render` reading the
      // current results would disagree the moment either changed.
      deckOpening: false,
      _deck: null,
      _deckFiles: null,
      // Whether every file in the deck sits in one place. The rule the hit rows
      // already follow one level up: a location repeated on every line says
      // nothing that tells the lines apart, and spends the width that the
      // filename wanted. So a deck of one folder's files lists bare filenames,
      // and a cross-repo answer keeps the location on every row.
      _deckOnePlace: false,

      // Each mounted picker's config, built HERE and not in its own x-data, and
      // that placement is load-bearing rather than tidy.
      //
      // Alpine evaluates an `x-data` expression with every registered component
      // NAME injected into the scope, so the estate's own component names are
      // live identifiers there. One of them is `repo` (alpineComponents/repo.js).
      // So the natural spelling, `refPicker({ repo: () => repo })` or a factory
      // method reading `this.repo`, resolves `repo` to that component's factory
      // function rather than to this view's scoped repository: the panel
      // rendered "[object Object]" where the repo goes and lost the default
      // branch, with nothing in either file looking wrong and both components
      // testing green in isolation. `defaultRef`, which is nobody's component,
      // came back undefined by the same route and looked like a separate bug.
      //
      // init() runs in the ordinary component scope, where the injection is
      // gone, so `self` captured here is this view and the closures below can
      // read its fields by their real names. Any mount whose config closes over
      // host state belongs here for the same reason.
      pickerCfg: null,

      init() {
        this.$el.innerHTML = this.template;
        const self = this;
        this.pickerCfg = {
          ref: {
            repo: () => self.repo,
            ref: () => self.ref.trim(),
            defaultRef: () => self.scopeDefaultRef(),
            onPick: (r) => self.pickRef(r),
          },
          dir: {
            mode: 'dir', trigger: false,
            roots: () => self.pickerRoots(),
            gh: () => self.scopeGh(),
          },
        };
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        // The seed: goSearch(opts) parked what the caller wanted (the finder's
        // gate, the explorer's hand-off, or a deep link's ?sq= family). Consume
        // once; run when there is something to run, since a seeded search is a
        // search someone already asked for. A seeded FILE opens after the run,
        // so a shared address lands on the file, not merely near it.
        const apply = (seed) => {
          if (!seed) return;
          // An address naming no tab names one by what it carries: anything
          // a search reads lands on Search, and nothing at all on Finds.
          const searched = ['q', 'mode', 'repo', 'ref', 'path', 'file', 'sessionId', 'kind']
            .some(k => seed[k]) || Array.isArray(seed.sessionIds) || seed.sessionExtraIds?.length;
          const tab = this.TABS.some(t => t.key === seed.tab) ? seed.tab : searched ? 'search' : 'finds';
          if (tab === 'finds') {
            this.tab = 'finds';
            this.findId = String(seed.find || '');
            if (this.findsLoaded) this.pickFind(this.findId, { replace: true });
            else this.loadFinds();
            return;
          }
          this.tab = 'search';
          if (!searched) { this.enterSearch(); return; }
          const mode = ['names', 'contents', 'sessions', 'chats'].includes(seed.mode) ? seed.mode : 'names';
          const ids = Array.isArray(seed.sessionIds) ? [...seed.sessionIds] : null;
          const extras = Array.isArray(seed.sessionExtraIds) ? [...seed.sessionExtraIds] : [];
          // Back out of a source deck replays the Search address underneath
          // it. Keep the existing readers for that same result set; re-reading
          // it would dismiss the parent deck and lose its position.
          const sameSessions = mode === 'sessions' && this.mode === mode && this.ran && !this.busy && this.executedQuery
            && String(seed.q || '').trim() === this.executedQuery
            && JSON.stringify(ids) === JSON.stringify(this.sessionIds)
            && JSON.stringify(extras) === JSON.stringify(this.sessionExtraIds);
          const selected = sameSessions && restoredSelection || seed.sessionId || '';
          restoredSelection = '';
          this.q = seed.q || '';
          this.mode = mode;
          this.repo = seed.repo || '';
          this.ref = seed.ref || '';
          this.path = seed.path || '';
          this.sessionIds = ids;
          this.sessionExtraIds = extras;
          this.sessionExtraQuery = String(seed.q || '').trim();
          this.sessionScope = seed.sessionScope || null;
          this.kind = mode === 'contents' ? seed.kind || '' : '';
          this.cap = this.CAP_STEP;
          if (sameSessions) {
            if (selected) this.selectSession(selected);
            return;
          }
          this.sessionId = selected;
          const file = seed.file ? window.RepoAddress?.parse?.(seed.file) : null;
          if (!this.canRun) { this.resetResults(); return; }
          const done = this.run(true);
          if (file) done.then(() => this.showFile(file));
        };
        // NOTHING SEEDED lands on Finds, whose list is read now.
        if (window.__app?.searchSeed) apply(window.__app.searchSeed);
        else this.loadFinds();
        // The component mounts once and persists behind x-show, so a LATER
        // routing (the finder's gate, with the view already open behind the
        // scenes) re-seeds through this event rather than through init.
        seedListener = (e) => apply(e.detail);
        document.addEventListener('web-tools:search-seed', seedListener);
        resizeListener = () => this.sizeSessionReader();
        window.addEventListener('resize', resizeListener);
        this.$watch(() => window.__app?.view, (view) => {
          if (view === 'search') this.$nextTick(() => this.sizeSessionReader());
        });
      },

      destroy() {
        ++searchRun;
        this.dropSessionReader();
        this.closeFindTip();
        document.removeEventListener('web-tools:search-seed', seedListener);
        window.removeEventListener('resize', resizeListener);
      },

      // The list, the reader and the expanded deck all read this one filtered
      // set, so a facet change is a new result set for all three at once.
      get sessionHits() { return this.facetSessions(); },
      // The rows the list draws: a page, widened to reach the selected
      // result, so stepping or a deep link past the page still shows its row.
      SESSION_PAGE: 100,
      sessionShowN: 100,
      get sessionHitsShown() {
        const all = this.sessionHits;
        const i = all.findIndex(h => h.id === this.sessionId);
        return all.slice(0, Math.max(this.sessionShowN, i + 1));
      },
      // The registry's hidden list reaches this answer as it reaches the
      // Activity view's Sessions pane (estate.js, shownSessionRows): a session
      // that worked in a hidden repo stays out of the list, the counts and
      // the reader. "Worked in" is the hit's `repos`, by short name, as the
      // pane reads its rows. A session the cache has dropped is listed from the rollup, which
      // carries no repos, so it cannot be held back here.
      hiddenRepoNames() {
        const names = new Set((window.__app?.estateHidden || []).map(short));
        return window.RepoSessionsCache?.unhide ? window.RepoSessionsCache.unhide(names) : names;
      },
      get hiddenSessionHits() {
        const hidden = this.hiddenRepoNames();
        return hidden.size ? this.hits.filter(h => h.kind === 'session' && h.repos.some(r => hidden.has(r))) : [];
      },
      get shownSessionTotal() {
        return this.hits.filter(h => h.kind === 'session').length - this.hiddenSessionHits.length;
      },
      facetSessions(skip = '') {
        const out = new Set(this.hiddenSessionHits);
        return this.hits.filter(h => h.kind === 'session' && !out.has(h)
          && (skip === 'in' || !this.sessionIn || h.where.some(w => w.in === this.sessionIn))
          && (skip === 'repo' || !this.sessionRepo || h.repos.includes(this.sessionRepo)));
      },
      // Each row of chips counts what its options would leave, with the other
      // row applied. The In row lists every kind of field a query is run
      // over, a zero included, so the row is also the statement of what was
      // searched; 'other' (id, day, skill, tool) shows only when it answered.
      IN_KINDS: [
        { k: 'title', n: 'Title', icon: 'ph-text-t' },
        { k: 'summary', n: 'Summary', icon: 'ph-text-align-left' },
        { k: 'ask', n: 'Ask', icon: 'ph-chat-teardrop-text' },
        { k: 'files', n: 'Files', icon: 'ph-file' },
        { k: 'branch', n: 'Branch', icon: 'ph-git-branch' },
        { k: 'said', n: 'Conversation', icon: 'ph-chats' },
        { k: 'other', n: 'Other', icon: 'ph-hash' },
      ],
      inIcon(k) { return this.IN_KINDS.find(x => x.k === k)?.icon || 'ph-hash'; },
      get inCounts() {
        const rows = this.facetSessions('in');
        return this.IN_KINDS.map(x => ({ ...x, count: rows.filter(h => h.where.some(w => w.in === x.k)).length }))
          .filter(x => x.k !== 'other' || x.count || this.sessionIn === 'other');
      },
      get sessionRepoCounts() {
        const by = new Map();
        for (const h of this.facetSessions('repo')) for (const r of h.repos) by.set(r, (by.get(r) || 0) + 1);
        if (this.sessionRepo && !by.has(this.sessionRepo)) by.set(this.sessionRepo, 0);
        return [...by.entries()].map(([k, count]) => ({ k, count })).sort((a, b) => (b.count - a.count) || a.k.localeCompare(b.k));
      },
      get sessionTally() {
        const n = this.sessionHits.length, total = this.shownSessionTotal;
        return (n === total ? n : n + ' of ' + total) + (total === 1 ? ' session' : ' sessions');
      },
      // A fragment as runs of text, the matched terms flagged, so the list can
      // mark them without setting captured text as HTML.
      marked(text) {
        const terms = this.executedQuery.toLowerCase().split(/\s+/).filter(Boolean);
        const low = String(text || '').toLowerCase(), out = [];
        let i = 0;
        while (i < low.length) {
          let at = -1, len = 0;
          for (const t of terms) { const k = low.indexOf(t, i); if (k >= 0 && (at < 0 || k < at)) { at = k; len = t.length; } }
          if (at < 0) break;
          if (at > i) out.push({ t: text.slice(i, at), hit: false });
          out.push({ t: text.slice(at, at + len), hit: true });
          i = at + len;
        }
        if (i < text.length) out.push({ t: text.slice(i), hit: false });
        return out;
      },
      // The same runs as one escaped HTML string, so a row costs one binding
      // rather than a nested template per run: drawn that way, 100 rows of a
      // broad query took over a second to render (measured 2026-11-18).
      markedHtml(text) {
        const esc = window.esc;
        return this.marked(text).map(p => p.hit
          ? '<span class="bg-warning/30 text-base-content rounded-sm">' + esc(p.t) + '</span>'
          : esc(p.t)).join('');
      },
      async pickFacet(key, value) {
        const field = { in: 'sessionIn', repo: 'sessionRepo' }[key];
        this[field] = this[field] === value ? '' : value;
        this.sessionShowN = this.SESSION_PAGE;
        if (!this.sessionHits.some(h => h.id === this.sessionId)) this.sessionId = this.sessionHits[0]?.id || '';
        this.stamp(true);
        await this.mountSessionReader();
      },
      toggleOlder() {
        this.sessionOlder = !this.sessionOlder;
        return this.run(true);
      },
      get sessionIndex() { return this.sessionHits.findIndex(h => h.id === this.sessionId); },
      get sessionScopeLabel() {
        const scope = this.sessionScope?.scope;
        return 'Activity' + (scope && scope !== 'all' ? ' · ' + ({ three: '3 days' }[scope] || scope[0].toUpperCase() + scope.slice(1)) : '');
      },
      // The row's fragments say where its details matched, so the note names
      // a details match in words only for a row with no fragment to show.
      sessionRowNote(h) {
        const counts = this.sessionCounts[h.id];
        const quoted = h.where.some(w => w.text);  // the name counts: it is marked in place
        const details = h.onActivity ? 'Activity details match' : quoted ? '' : 'Session details match';
        return [h.day, counts
          ? counts.occurrences ? counts.occurrences + (counts.occurrences === 1 ? ' occurrence' : ' occurrences')
            + ' · ' + counts.exchanges + (counts.exchanges === 1 ? ' exchange' : ' exchanges')
            : h.onActivity || h.onRow ? details : 'No matching discussion'
          : h.onActivity || (h.onRow && !h.onDiscussion) ? details : 'Discussion'].filter(Boolean).join(' · ');
      },
      // The chip Enter on the Sessions pane sets. Clearing it widens the
      // answer to every session and keeps the pane's own branch-name matches
      // (`sessionExtraIds`), which were gathered across every scope.
      clearSessionScope() {
        this.sessionIds = null; this.sessionScope = null;
        return this.run();
      },
      sizeSessionReader() {
        const el = this.$refs.sessionLayout;
        if (!el || this.mode !== 'sessions' || !el.getBoundingClientRect().width) return;
        this.sessionHeight = Math.max(320, window.innerHeight - el.getBoundingClientRect().top - 16);
        const i = this.sessionIndex;
        if (i >= 0 && sessionTrack) sessionTrack.go(i, 'instant');
      },
      scrollSessionRow() {
        const list = this.$refs.sessionList;
        const row = list && [...list.querySelectorAll('[data-session-result]')].find(el => el.dataset.sessionResult === this.sessionId);
        if (!row) return;
        // Scroll only the list, so selecting a card never drags the whole page.
        const r = row.getBoundingClientRect(), l = list.getBoundingClientRect();
        if (r.top < l.top) list.scrollTop += r.top - l.top;
        else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
      },
      selectSession(id, source = '') {
        const i = this.sessionHits.findIndex(h => h.id === id);
        if (i < 0) return;
        this.sessionId = id;
        if (source !== 'inline' && sessionTrack) sessionTrack.go(i, 'instant');
        if (source !== 'expanded' && sessionDeck) sessionDeck.deck.go(i, 'instant');
        if (sessionDeck) sessionDeck.setTitle(this.sessionHits[i].label);
        this.stamp(true);
        this.$nextTick(() => this.scrollSessionRow());
      },
      stepSession(delta) {
        const row = this.sessionHits[this.sessionIndex + delta];
        if (row) this.selectSession(row.id);
      },
      dropSessionReader() {
        ++sessionMount;
        restoredSelection = '';
        // These readers belong to this result set. Invalidating it is a state
        // change already in progress, not another request to navigate Back.
        // Drop descendants first, including a source deck's own export view.
        const owned = new Set([...sessionSources, ...(sessionDeck ? [sessionDeck] : [])]);
        const stack = window.swipeDeck?.stack || [];
        const first = stack.findIndex(handle => owned.has(handle));
        if (first >= 0) {
          for (const handle of stack.slice(first).reverse()) handle.drop();
        } else {
          for (const handle of owned) handle.drop?.();
        }
        sessionDeck = null; sessionSources.clear();
        if (sessionTrack) {
          for (let i = 0; i < sessionTrack.count; i++) sessionTrack.drop(i);
          sessionTrack.track.remove(); sessionTrack = null;
        }
      },
      sessionSlides(rows, mount) {
        const keys = [];
        const query = this.executedQuery;
        return {
          count: rows.length, start: Math.max(0, this.sessionIndex),
          slideScroll: false, innerClass: 'h-full w-full min-w-0', behavior: 'instant',
          render: (i, slide) => {
            if (mount !== sessionMount) return;
            const h = rows[i];
            const key = keys[i] = '__searchSession_' + (++sessionSeq);
            window[key] = {
              id: h.id, day: h.day, repo: window.__app?.REGISTRY_REPO,
              compact: true, framed: true, fixedFind: true, find: query,
              matchNote: h.onRow || h.onActivity ? h.matchNote || h.note || 'Session details match' : '',
              onMatches: (counts) => {
                if (mount !== sessionMount) return;
                this.sessionCounts = { ...this.sessionCounts, [h.id]: counts };
              },
              onOpen: (handle) => {
                if (!handle) return;
                if (mount !== sessionMount) { handle.drop?.(); return; }
                for (const prior of sessionSources) if (!prior.el?.isConnected) sessionSources.delete(prior);
                sessionSources.add(handle);
              },
            };
            const el = document.createElement('div');
            el.className = 'h-full min-h-0 overflow-y-auto';
            el.setAttribute('x-data', `sessionBrief(window.${key})`);
            slide.append(el);
            window.Alpine.initTree(el);
          },
          release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
        };
      },
      async mountSessionReader() {
        this.dropSessionReader();
        const mount = sessionMount;
        const rows = this.sessionHits.slice();
        if (!rows.length) return;
        // An Activity handoff often hits an already warm index, before this
        // first mount's queued initTree has registered the reader refs.
        await this.$nextTick();
        if (mount !== sessionMount || !this.$refs.sessionTrack) return;
        try {
          for (const kit of ['swipe-deck', 'proof', 'chat-render', 'session-render', 'session-export']) {
            await window.gh.load('kits/' + kit + '.js');
          }
          if (mount !== sessionMount || this.mode !== 'sessions' || !window.swipeDeck) return;
          await this.$nextTick();
          if (mount !== sessionMount) return;
          this.sizeSessionReader();
          const opts = this.sessionSlides(rows, mount);
          sessionTrack = window.swipeDeck.core(rows.length, opts.render, opts);
          this.$refs.sessionTrack.replaceChildren(sessionTrack.track);
          sessionTrack.go(Math.max(0, this.sessionIndex), 'instant');
          sessionTrack.onSlide(i => {
            if (mount === sessionMount && rows[i] && rows[i].id !== this.sessionId) this.selectSession(rows[i].id, 'inline');
          });
          this.$nextTick(() => this.scrollSessionRow());
        } catch (e) { if (mount === sessionMount) this.error = 'Could not open results: ' + (e?.message || e); }
      },
      expandSessions() {
        if (!sessionTrack || sessionDeck || !this.sessionHits.length) return;
        const rows = this.sessionHits.slice(), mount = sessionMount;
        const opts = this.sessionSlides(rows, mount);
        sessionDeck = window.swipeDeck.open({
          ...opts, title: rows[this.sessionIndex]?.label || 'Session results',
          subtitle: this.executedQuery, icon: 'ph-chat-circle-text',
          index: i => ({ title: rows[i].label, subtitle: rows[i].day }),
          onClose: () => {
            sessionDeck = null;
            if (mount === sessionMount && window.__app?.view === 'search') {
              // The parent history entry may predate a swipe. The shell reads
              // that URL before this callback, then applies it asynchronously;
              // carry the chosen id through that one same-search restoration.
              restoredSelection = this.sessionId;
              this.stamp(true);
            }
            this.$nextTick(() => this.sizeSessionReader());
          },
        });
        sessionDeck.deck.onSlide(i => {
          if (mount === sessionMount && rows[i] && rows[i].id !== this.sessionId) this.selectSession(rows[i].id, 'expanded');
        });
      },

      // What the shell is browsing, in this view's own terms. The ref is
      // carried only when it is off the default, since '' here means "the
      // default branch" and is the honest thing to hold: the explorer's rule.
      browsed() {
        const s = (typeof Alpine !== 'undefined' && Alpine.store?.('browser')) || {};
        return {
          repo: s.repo || '',
          ref: s.ref && s.defaultRef && s.ref !== s.defaultRef ? s.ref : '',
        };
      },

      repos() { return window.__app?.estateRepos || []; },
      // The select's options: the estate's repos, plus whatever is actually
      // scoped when that is not one of them. A repo can be browsed, handed over
      // by the explorer, or named in a ?srepo= link without being on the
      // estate, and a select holding a value it has no option for renders
      // blank, which reads as no scope at all while the list underneath is
      // scoped.
      get repoOptions() {
        const rows = this.repos();
        if (this.repo && !rows.some(r => r.repo === this.repo)) return [{ repo: this.repo }, ...rows];
        return rows;
      },
      shortName: short,

      // A run needs a query, EXCEPT in files mode, where a repo or a folder is
      // enough: that is the listing, and it is the browse half of this view.
      // Nothing narrows an all-repos listing of everything, so that one case
      // still asks for a query rather than reading every tree the token can see.
      get canRun() {
        if (this.q.trim()) return true;
        return this.mode === 'names' && !!(this.repo || this.scope);
      },
      // A corpus lane searches one store and takes no repo, ref or folder, so
      // the three controls that name those stand down together.
      get overCorpus() { return this.CORPUS_MODES.includes(this.mode); },
      // How far a multi-shard read has got, or null. Only the chats lane sets
      // it: forty shard reads is tens of seconds, and a spinner that cannot say
      // whether it is at month 2 or month 38 is the thing the estate's crawl
      // bars exist to avoid.
      progress: null,
      get progressLine() {
        const p = this.progress;
        return p && p.total ? p.done + ' of ' + p.total + ' months read' : '';
      },
      // BROWSING vs SEARCHING, the one rule that decides what the list is.
      // A query is recursive and flat (which paths match); no query is one
      // level with its folders in it (what is in here). One repo, since a
      // level of "every repo at once" is not a place. The box is the switch,
      // which is why neither reading needs a control of its own.
      get browsing() {
        return this.mode === 'names' && !this.q.trim() && !!this.repo;
      },
      get queryPlaceholder() {
        if (this.mode === 'chats') return 'Search chat summaries…';
        if (this.mode === 'sessions') return 'Search sessions…';
        if (this.mode === 'contents') return 'Search Markdown contents…';
        // Said as what typing DOES, since typing leaves the folder listing for
        // a recursive match and that is the surprise worth naming up front.
        if (this.browsing) return this.scope ? 'Search under ' + this.scope + '…' : 'Search this repo…';
        return this.repo || this.scope ? 'Filter these files…' : 'Search file names…';
      },
      // The folder scope, normalized once. The box is forgiving about slashes
      // because a pasted path routinely carries them; everything downstream
      // (the crumbs, the run, the address) reads this rather than the raw box.
      get scope() { return this.path.replace(/^\/+|\/+$/g, ''); },
      get scopeCrumbs() {
        const segs = this.scope.split('/').filter(Boolean);
        return segs.map((name, i) => ({ name, path: segs.slice(0, i + 1).join('/') }));
      },
      // Whether raising the cap can actually yield more. The names lane holds
      // the whole match set in memory, so it always can. Sessions returns
      // everything, so total never exceeds the list.
      get canShowMore() {
        return !this.busy && this.total > this.hits.length;
      },
      // The line each Contents hit quotes, read from its file after the list
      // is drawn: the index holds words, not text. Four reads at a time, and
      // only for the rows on screen, so a broad query does not read the
      // estate; a row whose read fails simply quotes nothing.
      async quoteHits(q, current) {
        const rows = this.hits.filter(h => h.kind === 'file' && !h.note);
        let next = 0;
        const worker = async () => {
          while (next < rows.length && current()) {
            const h = rows[next++];
            try {
              const line = await window.EstateSearch.snippet({ repo: h.repo, path: h.path, q, token: window.TOKEN });
              if (current()) h.note = line;
            } catch {}
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, rows.length) }, worker));
      },
      // Only file hits are readable here, so the position and the arrows count
      // those; a folder row and a sessions run leave the reader alone.
      get fileHits() { return this.hits.filter(h => h.kind === 'file'); },
      get tally() {
        const n = (k, one, many) => k + ' ' + (k === 1 ? one : many);
        if (this.browsing) {
          const dirs = this.hits.filter(h => h.kind === 'dir' && h.key !== 'up').length;
          const files = this.fileHits.length;
          const shown = [dirs ? n(dirs, 'folder', 'folders') : '', files ? n(files, 'file', 'files') : '']
            .filter(Boolean).join(' · ');
          return shown || 'empty';
        }
        const shown = n(this.hits.length, 'hit', 'hits');
        return this.total > this.hits.length ? shown + ' of ' + this.total : shown;
      },
      get openIndex() {
        if (!this.open) return -1;
        return this.fileHits.findIndex(h => this.sameFile(h, this.open));
      },
      // The bar over the reader names the file and where it came from. The
      // viewer's own header carries the full path, but it is the first thing to
      // lose its width on a phone, which is exactly where the list is hidden
      // and this bar is the only label left.
      get openSub() {
        if (!this.open) return '';
        return this.open.path.split('/').pop() + ' · ' + short(this.open.repo)
             + (this.open.ref ? '@' + this.open.ref : '');
      },

      // The row palette is the estate's, not this view's: `ph-folder
      // text-warning` and `ph-file text-info`, the pair the explorer, the
      // navigator, mention and path-picker all use. The rows here were built
      // generically and came out uniformly grey, which read as a results list
      // rather than as a file tree; the manila folder is what says at a glance
      // which rows you can walk into. The `..` row keeps the muted treatment on
      // purpose: it is a way out, not a folder in the listing.
      //
      // One file hit's row, from either lane. Two things are dropped as
      // redundant, because a scoped listing otherwise repeats its own scope on
      // every line and truncates the only part that differs: the label is
      // RELATIVE to the folder scope, and the repo badge is dropped when a
      // single repo is the scope, since the control above already names it.
      // The full path stays on the hit for opening it and for the folder chip.
      fileRow(h, extra) {
        const under = this.scope;
        const rel = under && h.path.startsWith(under + '/') ? h.path.slice(under.length + 1) : h.path;
        const dir = dirOf(h.path);
        return {
          key: (extra?.key || '') + h.repo + '@' + (h.ref || '') + ':' + h.path,
          icon: extra?.icon || 'ph-file', tint: 'text-info', mono: true, tail: true,
          label: rel, note: extra?.note || '',
          sub: [extra?.tag || '', (this.repo ? '' : short(h.repo)) + (h.ref ? '@' + h.ref : '')].filter(Boolean).join(' · '),
          dir: dir && dir !== under ? dir : '',
          size: fmtSize(h.size),
          kind: 'file', repo: h.repo, ref: h.ref || '', path: h.path,
        };
      },

      // The placeholder names the corpus; only an otherwise invisible limit needs a note.
      get caveat() {
        if (this.mode === 'chats') return 'Chat summaries only.';
        // Contents carries no line: the placeholder says Markdown, and a repo
        // the index leaves out says so in the notice when it is chosen. A
        // standing line here cost a phone a row it could not read (owner,
        // 2026-11-09).
        if (this.mode === 'names' && !this.canRun) {
          return 'Pick a repo or type to search.';
        }
        return '';
      },

      // ── The scope controls ───────────────────────────────────────────────
      // Known only for the repo the shell scanned. Elsewhere '' is the honest
      // answer, and the picker renders it as "default branch" rather than
      // guessing a name.
      scopeDefaultRef() {
        const s = (typeof Alpine !== 'undefined' && Alpine.store?.('browser')) || {};
        return s.repo === this.repo ? (s.defaultRef || '') : '';
      },
      // A GH pointed at the SCOPED repo, for the folder picker's tree reads.
      // Without it the picker would walk the browsed repo while the list beside
      // it was scoped to another.
      scopeGh() {
        const base = (typeof Alpine !== 'undefined' && Alpine.store?.('browser')?.gh) || null;
        if (!base || !this.repo) return base;
        const inst = new base.constructor({ token: base.token, repo: this.repo });
        inst.ref = this.ref.trim();
        return inst;
      },
      // One root, the scoped repo at the scoped ref: the folder picker answers
      // "where in THIS repo", not "which repo", which the rail above owns.
      pickerRoots() {
        return this.repo ? [{ repo: this.repo, ref: this.ref.trim(), label: short(this.repo) }] : [];
      },
      // The picker caches its roots at first open and would otherwise keep
      // showing the repo and ref you opened it on. Reset it whenever the scope
      // it was built for has moved, then open INSIDE the single root: a
      // one-row "pick a repo" level, in a control that exists to pick a folder
      // of the repo already named two controls to its left, is a tap that
      // asks a question with one answer.
      openDirPicker() {
        const pp = this.$refs.dirPicker?.querySelector('[x-data]')?.__pathPicker;
        if (!pp) return;
        const key = this.repo + '@' + this.ref.trim();
        if (pp.__scopeKey !== key) {
          pp.__scopeKey = key;
          pp._loaded = false; pp.tree = []; pp.scope = []; pp.error = '';
        }
        pp.toggle();
        if (!pp.open) return;
        Promise.resolve(pp.ensureTree()).then(() => {
          if (pp.open && !pp.scope.length && pp.tree.length === 1) pp.choose(pp.tree[0]);
        });
      },
      // Switching repos drops the ref and the folder with it: both name places
      // inside the repo you just left, and carrying them forward would scope a
      // listing to a branch and a folder the new repo very likely does not have.
      pickRepo(repo) {
        const next = repo === this.repo ? '' : repo;
        if (next === this.repo) return;
        this.repo = next; this.ref = ''; this.path = '';
        this.rerun();
      },
      pickRef(ref) {
        if ((ref || '') === this.ref) return;
        this.ref = ref || '';
        this.rerun();
      },

      sameFile(a, b) {
        return !!a && !!b && a.repo === b.repo && (a.ref || '') === (b.ref || '') && a.path === b.path;
      },
      isOpen(h) { return h.kind === 'file' && this.sameFile(h, this.open); },

      // A chosen chip scrolled out of its one-line row would hide which one
      // is on, so the row scrolls to it. Sideways only: scrollIntoView would
      // also move the page. The row is `relative`, so offsetLeft is measured
      // from it.
      keepInView(el) {
        this.$nextTick(() => {
          const row = el.parentElement;
          if (!row) return;
          const left = el.offsetLeft, right = left + el.offsetWidth;
          if (left < row.scrollLeft || right > row.scrollLeft + row.clientWidth)
            row.scrollLeft = Math.max(0, left - (row.clientWidth - el.offsetWidth) / 2);
        });
      },
      // A kind is a facet of the answer already in hand, but the list, the
      // cap and the quoted lines all rebuild from a run, so a tap re-runs:
      // the shards are cached and the search itself is milliseconds.
      pickKind(k) {
        this.kind = this.kind === k ? '' : k;
        this.rerun();
      },
      setMode(m) {
        if (this.mode === m) return;
        this.kind = '';
        const ran = this.ran;
        this.resetResults();
        this.mode = m;
        if (ran && this.canRun) this.run();
        else if (ran) this.stamp();
      },
      // A scope change is a new question, so the cap resets with it: carrying a
      // raised cap into a narrower scope would show a fuller list than the one
      // that was asked for and read as the scope not having taken.
      scopeTo(p) {
        const next = String(p || '').replace(/^\/+|\/+$/g, '');
        if (next === this.scope) return;
        this.path = next;
        this.rerun();
      },
      // Re-run only once something has been run: a control touched before the
      // first search is being set up, not re-asked.
      rerun() {
        this.cap = this.CAP_STEP;
        if (this.ran && this.canRun) this.run();
      },
      more() {
        this.cap += this.CAP_STEP;
        if (this.canRun) this.run();
      },

      async run(replace = false) {
        const q = this.q.trim();
        const S = window.__app;
        const ES = window.EstateSearch;
        if (!this.canRun || !ES || !S?.hasToken?.()) return;
        const run = ++searchRun, mode = this.mode;
        const current = () => run === searchRun && mode === this.mode;
        const under = this.scope;
        this.dropSessionReader();
        this.sessionCounts = {};
        this.executedQuery = '';
        this.busy = true; this.error = ''; this.hits = []; this.total = 0; this.truncated = false;
        try {
          if (this.mode === 'names' && this.browsing) {
            // ONE LEVEL, folders and all. An empty query is not a search with
            // nothing typed in it, it is the question "what is in here", and
            // that question has folders in its answer. Flattening a repo into
            // its blobs was a listing you could read and not one you could
            // walk, which is what a file browser is for; typing turns it back
            // into the recursive match below, so the box is the switch between
            // the two readings and needs no control of its own.
            const res = await ES.level({
              repo: this.repo, ref: this.ref.trim(), under, token: window.TOKEN,
            });
            if (!current()) return;
            this.truncated = res.truncated;
            const dirs = res.dirs.map(d => ({
              key: 'd:' + d.path, icon: 'ph-folder', tint: 'text-warning', mono: true, label: d.name,
              sub: d.n + (d.n === 1 ? ' file' : ' files'),
              kind: 'dir', path: d.path,
            }));
            const files = res.files.slice(0, this.cap).map(f =>
              this.fileRow({ repo: this.repo, ref: this.ref.trim(), path: f.path, size: f.size },
                           { key: 'n:' }));
            // The way back out, at the top of the list where a file browser
            // has always put it. The crumb trail above says the same thing and
            // is the better target on a pointer; this is the one a thumb
            // reaches without leaving the list.
            const up = under ? [{
              key: 'up', icon: 'ph-arrow-bend-left-up', mono: true, label: '..',
              kind: 'dir', path: under.split('/').slice(0, -1).join('/'),
            }] : [];
            this.hits = [...up, ...dirs, ...files];
            this.total = up.length + dirs.length + res.files.length;
          } else if (this.mode === 'names') {
            const repos = (this.repo ? [{ repo: this.repo }] : this.repos().map(r => ({ repo: r.repo })))
              .map(r => ({ ...r, ref: this.ref.trim() }));
            // Every repo at its default branch is the question the registry's
            // file index (state/files.json) answers in one read; a repo, a ref
            // or a folder scope is a live tree read, as before. A registry with
            // no index yet falls through to the live reads too.
            const estateWide = !this.repo && !this.ref.trim() && !under;
            const res = (estateWide && await ES.indexNames({
                q, registry: S.REGISTRY_REPO, token: window.TOKEN,
                repos: repos.map(r => r.repo), cap: this.cap,
              })) || await ES.names({ q, repos, token: window.TOKEN, cap: this.cap, under });
            if (!current()) return;
            this.truncated = res.truncated;
            if (res.errors.length) this.error = 'Some trees could not be read: ' + res.errors.join('; ');
            this.hits = res.hits.map(h => this.fileRow(h, { key: 'n:' }));
            this.total = res.total;
          } else if (this.mode === 'contents') {
            // Both kits load on the first Contents run, as the sessions lane's
            // index kit does: a reader who never searches contents pays nothing.
            if (!window.SessionIndex) await window.gh.load('kits/session-index.js');
            if (!window.ContentIndex) await window.gh.load('kits/content-index.js');
            if (!window.DocGrowth) await window.gh.load('kits/doc-growth.js');
            if (!current()) return;
            const repos = this.repo ? [this.repo] : this.repos().map(r => r.repo);
            const res = await ES.contents({ q, repos, registry: S.REGISTRY_REPO, token: window.TOKEN, under });
            if (!current()) return;
            // What the index could not cover is said, not left for an empty
            // list to imply.
            const skipped = repos.filter(r => window.ContentIndex.SKIP[r]);
            const unbuilt = res.missing.filter(r => !window.ContentIndex.SKIP[r]);
            if (!res.indexed) this.error = 'No contents index yet. The hourly crawl builds it.';
            else if (unbuilt.length) this.error = 'Not indexed yet: ' + unbuilt.map(short).join(', ') + '.';
            else if (res.pending) this.error = 'Index still filling: ' + res.pending.toLocaleString() + ' files to read.';
            else if (this.repo && skipped.length) this.error = short(this.repo) + ' is left out of the contents index.';
            // Every hit's kind, counted over the whole answer so the pills
            // say what a tap would show; the list then holds the chosen kind.
            // A plain Doc carries no tag: two thirds of the corpus would wear it.
            const K = window.DocGrowth;
            const kinds = res.hits.map(h => K.kind(h.path));
            const counts = new Map();
            for (const k of kinds) counts.set(k, (counts.get(k) || 0) + 1);
            this.kindCounts = K.KINDS.filter(x => counts.has(x.k)).map(x => ({ k: x.k, n: x.n, count: counts.get(x.k) }));
            const name = new Map(K.KINDS.map(x => [x.k, x.n]));
            const shown = res.hits.map((h, i) => ({ h, k: kinds[i] })).filter(x => !this.kind || x.k === this.kind);
            this.hits = shown.slice(0, this.cap).map(({ h, k }) =>
              this.fileRow(h, { key: 'c:', icon: 'ph-file-magnifying-glass', tag: k === 'doc' ? '' : name.get(k) }));
            this.total = shown.length;
            this.quoteHits(q, current);
          } else if (this.mode === 'sessions') {
            if (q !== this.sessionExtraQuery) this.sessionExtraIds = [];
            // A new term is a new answer, so the facets and the reach start
            // over; a re-run of the same term (a refresh, the reach chip)
            // keeps what the reader had narrowed to.
            if (q !== this.sessionFacetQuery) {
              this.sessionIn = this.sessionRepo = '';
              this.sessionOlder = false;
              this.sessionFacetQuery = q;
            }
            // The kit is loaded here rather than at boot, the way the chats
            // lane loads its own: this is the only consumer outside the
            // sessions crawl, and a reader who never searches should not pay
            // for it.
            if (!window.SessionIndex) await window.gh.load('kits/session-index.js');
            if (!current()) return;
            const res = await ES.sessions({
              q, registry: S.REGISTRY_REPO, token: window.TOKEN,
              includeIds: this.sessionExtraIds, older: this.sessionOlder,
              onProgress: (p) => { if (current()) this.progress = p; },
            });
            if (!current()) return;
            this.progress = null;
            this.sessionReach = { searched: res.searched, from: res.from, fromAll: res.fromAll };
            // A registry whose crawl has not written a shard yet can only
            // answer on rows, which is a narrower search than the one that was
            // asked for. Saying so beats reporting it as a complete result.
            if (!res.indexed) {
              this.error = 'No search index. Session rows only; refresh Sessions to index discussion.';
            } else if (res.missing?.length) {
              this.error = 'Discussion index incomplete: ' + res.missing.join(', ') + '.';
            }
            const allowed = this.sessionIds === null ? null : new Map(this.sessionIds.map((id, i) => [id, i]));
            this.hits = res.hits.filter(h => !allowed || allowed.has(h.id)).map(h => ({
              key: 's:' + h.id, icon: 'ph-chat-circle-text',
              label: h.title || (h.ask ? String(h.ask).replace(/\s+/g, ' ').slice(0, 100) : h.id),
              sub: h.day, note: h.frag,
              kind: 'session', id: h.id, day: h.day, find: q,
              onRow: h.onRow, onDiscussion: h.onDiscussion, onActivity: h.onActivity, matchNote: h.matchNote,
              where: h.where || [], repos: h.repos || [],
            }));
            // Activity's order (including an explicitly curated set) travels
            // with its membership; opening the inspector must not reshuffle it.
            if (allowed) this.hits.sort((a, b) => allowed.get(a.id) - allowed.get(b.id));
            this.total = this.hits.length;
            if (!this.sessionHits.some(h => h.id === this.sessionId)) this.sessionId = this.sessionHits[0]?.id || '';
            this.sessionShowN = this.SESSION_PAGE;
          } else {
            // The kit is loaded here rather than at boot: this is the only
            // consumer outside the Chats pane, and a reader who never opens
            // either should not pay for it.
            if (!window.chatArchive) await window.gh.load('kits/chat-archive.js');
            if (!current()) return;
            const res = await ES.chats({
              q, repo: S.CHATS_REPO, token: window.TOKEN,
              onProgress: (p) => { if (current()) this.progress = p; },
            });
            if (!current()) return;
            this.progress = null;
            // A month the frontier names with no shard in EITHER layer is a
            // hole in the archive, not a failed search, so it is reported
            // beside the hits rather than thrown over them.
            if (res.missing.length) {
              this.error = 'No catalog shard for ' + res.missing.sort().reverse().join(', ')
                         + '; those months were not searched.';
            }
            this.hits = res.hits.map(h => ({
              key: 'h:' + h.url,
              icon: h.hand ? 'ph-hand-pointing' : 'ph-chats-circle',
              tint: h.hand ? 'text-primary' : '',
              label: h.title || h.url,
              // Provider beside the date, because the archive is three corpora
              // and which one answered changes what the hit even is: a Gemini
              // row is a 30-minute-gap thread rather than a conversation, and
              // it has no address to open.
              sub: [h.date, h.provider].filter(Boolean).join(' · '),
              note: h.frag,
              kind: 'chat', url: h.url, open: h.open,
            }));
            this.total = res.total;
          }
          this.ran = true;
          this.executedQuery = q;
          // A routed query already owns its destination entry. Selecting its
          // first result completes that address; only a new submitted query
          // adds another entry for Back to walk.
          this.stamp(replace);
          if (mode === 'sessions') await this.mountSessionReader();
        } catch (e) { if (current()) { this.error = String(e?.message || e); this.ran = true; } }
        // The progress line is cleared HERE and not only on the happy path: a
        // read that throws at month 30 would otherwise leave "30 of 41" under
        // the error, reading as a partial answer rather than as no answer.
        finally { if (current()) { this.busy = false; this.progress = null; } }
      },

      // The address follows the search AND the open file, so this screen can be
      // shared as what is on it rather than as the query behind it.
      stamp(replace = false) {
        const S = window.__app;
        if (!S) return;
        S.searchSeed = {
          tab: this.tab, find: this.tab === 'finds' ? this.findId : '', hit: 0,
          q: this.mode === 'sessions' ? this.executedQuery : this.q.trim(), mode: this.mode, repo: this.repo, ref: this.ref.trim(),
          path: this.scope,
          file: this.open ? window.RepoAddress?.fmt?.(this.open) || '' : '',
          sessionId: this.sessionId, sessionIds: this.sessionIds, sessionScope: this.sessionScope,
          sessionExtraIds: this.sessionExtraIds,
          kind: this.mode === 'contents' ? this.kind : '',
        };
        const restoring = S._restoring;
        if (replace) S._restoring = true;
        try { S.syncUrl?.(); } finally { S._restoring = restoring; }
      },

      resetResults() {
        ++searchRun;
        this.busy = false;
        this.dropSessionReader();
        this.sessionId = ''; this.sessionCounts = {}; this.executedQuery = '';
        this.hits = []; this.total = 0; this.error = ''; this.ran = false; this.truncated = false;
        this.progress = null; this.kindCounts = [];
        this.cap = this.CAP_STEP;
        this.open = null; this.openNote = '';
      },
      clear() {
        this.resetResults();
        this.kind = '';
        const S = window.__app;
        if (S) { S.searchSeed = null; S.syncUrl?.(); }
      },
      refreshCaches() {
        window.EstateSearch?.reset?.();
        if (this.ran && this.canRun) this.run();
      },

      // ── The two tabs ───────────────────────────────────────────────────
      setTab(t) {
        if (!this.TABS.some(x => x.key === t)) return;
        this.tab = t;
        if (t === 'finds') {
          if (this.findsLoaded) this.stamp();
          else this.loadFinds();
          return;
        }
        this.enterSearch();
        this.stamp();
        this.$nextTick(() => this.sizeSessionReader());
      },
      // NOTHING SEARCHED YET IS STILL A REQUEST, and the request is "show me
      // files". A file surface whose front door is an empty box over an
      // empty list, with its own button greyed out, is a dead end that
      // reports nothing about why; the browsed repo is right there and is
      // what anyone opening this cold means. So the first look at Search
      // scopes to it and lists it, at the ref being browsed when that is off
      // the default. Only then: a seed carrying a query meant that query,
      // over whatever scope it named, including every repo.
      enterSearch() {
        if (this.mode === 'names' && !this.ran && !this.busy && !this.q && !this.repo && !this.scope) {
          const s = this.browsed();
          if (s.repo) { this.repo = s.repo; this.ref = s.ref; this.run(true); }
        }
      },

      // ── Finds ──────────────────────────────────────────────────────────
      async loadFinds(force = false) {
        if (this.findsBusy || (this.findsLoaded && !force)) return;
        this.findsBusy = true; this.findsError = '';
        try {
          if (!window.Lists && window.gh?.load) await window.gh.load('kits/lists.js');
          const reg = new window.GH({ token: window.TOKEN, repo: window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private', ref: 'main' });
          const { items } = await window.Lists.read(reg, this.FINDS_PATH);
          this.closeFindTip();
          this.finds = this.findRowsOf(items);
          this.findsLoaded = true;
          if (this.tab === 'finds') this.pickFind(this.findId, { replace: true });
        } catch (e) {
          this.findsError = 'Could not read the finds: ' + (e?.message || e);
        } finally { this.findsBusy = false; }
      },
      // Each item as its row and its panel read it, computed once per read.
      // The cue is the find's own (`cue`, its key word in **bold**), else its
      // text, unbolded; `monthHead` marks the first find of each month.
      findRowsOf(items) {
        const L = window.Lists, esc = window.esc || ((t) => String(t));
        const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const year = new Date().getFullYear();
        const rows = (Array.isArray(items) ? items : [])
          .filter(it => it && it.id && String(it.text || '').trim())
          .map(it => {
            const at = new Date(it.created_at || '');
            const cue = String(it.cue || '').trim() || String(it.text).trim();
            return {
              id: String(it.id), text: String(it.text).trim(), ask: String(it.ask || '').trim(),
              cueHtml: esc(cue).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'), cuePlain: cue.replace(/\*\*/g, ''),
              note: String(it.note || ''), at: isNaN(at) ? 0 : at.getTime(),
              month: isNaN(at) ? '' : MONTHS[at.getMonth()] + (at.getFullYear() === year ? '' : ' ' + at.getFullYear()),
              when: isNaN(at) ? '' : at.toLocaleString('en-US', { month: 'short', day: 'numeric' }),
              found: L.found(it), asked: L.askedIn(it), hits: L.hitsOf(it), kinds: L.hitKinds(it),
              ...this.findRich(it, at),
            };
          })
          .sort((a, b) => b.at - a.at);
        rows.forEach((r, i) => { r.monthHead = !!r.month && (i === 0 || rows[i - 1].month !== r.month); });
        return rows;
      },
      // CONCEPT FIELDS for the three richer treatments: every hit with a
      // display name, the lead hit (the kind of thing found), the asking seat,
      // the ask as one line, and the age. A find logged with only a note has
      // its hits read back out of the note's links.
      findRich(it, at) {
        const L = window.Lists;
        const TONE = {
          session: ['text-sky-700', 'bg-sky-100'], chat: ['text-amber-700', 'bg-amber-100'],
          inquiry: ['text-rose-700', 'bg-rose-100'], task: ['text-orange-700', 'bg-orange-100'],
          branch: ['text-green-700', 'bg-green-100'], pr: ['text-violet-700', 'bg-violet-100'],
          commit: ['text-slate-700', 'bg-slate-200'], file: ['text-emerald-700', 'bg-emerald-100'],
          page: ['text-blue-700', 'bg-blue-100'],
        };
        const NAME = { session: 'Session', chat: 'Chat', inquiry: 'Inquiry', task: 'Task', branch: 'Branch', pr: 'PR', commit: 'Commit', file: 'File', page: 'Page' };
        let raw = Array.isArray(it.hits) ? it.hits : [];
        if (!raw.length && it.note) {
          raw = [...String(it.note).matchAll(/\[([^\]]+)\]\((https:[^)\s]+)\)/g)].map(([, t, url]) => {
            const kind = /pages\/(session|turn)\.html/.test(url) ? 'session' : /\/pull\/\d+/.test(url) ? 'pr'
              : /\/commit\//.test(url) ? 'commit' : /\/blob\//.test(url) ? (/inquiries\//.test(url) ? 'inquiry' : 'file')
              : /branch\.html/.test(url) ? 'branch' : 'page';
            return { kind, url, title: t.replace(/`/g, '') };
          });
        }
        const all = raw.map(L.hitOf).filter(Boolean).map(h => {
          const [tone, bg] = TONE[h.kind] || ['text-base-content/60', 'bg-base-200'];
          const base = h.file ? h.file.path.split('/').pop() : '';
          const name = h.kind === 'file' ? base || h.title : (h.lead || h.title);
          const desc = h.kind === 'file' || !h.lead || h.title === h.lead ? '' : h.title;
          const headline = h.kind === 'file' ? (h.file ? h.file.path : h.title) : (h.title || h.lead);
          return { ...h, tone, bg, label: NAME[h.kind] || h.label, name, desc, headline };
        });
        // The lead: what the find is OF. An answer that lived in a reply is
        // the session; otherwise the most concrete artifact wins.
        const ORDER = it.found === 'chat' ? ['session', 'chat', 'inquiry', 'page', 'pr', 'commit', 'file', 'branch', 'task']
                                          : ['inquiry', 'page', 'pr', 'commit', 'file', 'branch', 'task', 'session', 'chat'];
        const hit = ORDER.map(k => all.find(h => h.kind === k)).find(Boolean) || null;
        const lead = hit ? { hit, icon: hit.icon, label: hit.label, tone: hit.tone, bg: hit.bg }
                         : { hit: null, icon: 'ph-question', label: 'Unlogged', tone: 'text-base-content/50', bg: 'bg-base-200' };
        const ordered = hit ? [hit, ...all.filter(h => h !== hit)] : all;
        const a = (it.asked && typeof it.asked === 'object') ? it.asked : {};
        const seat = it.session ? { standing: String(a.standing || ''), icon: a.standing ? 'ph-armchair' : 'ph-user-circle',
                                    name: a.standing ? a.standing : (a.title || 'Session ' + it.session), short: String(it.session).slice(0, 8) } : null;
        const ms = Date.now() - (isNaN(at) ? Date.now() : at.getTime());
        const h = ms / 36e5, ago = h < 1 ? Math.max(1, Math.round(ms / 6e4)) + 'm' : h < 24 ? Math.round(h) + 'h' : h < 24 * 14 ? Math.round(h / 24) + 'd' : Math.round(h / 168) + 'w';
        return { allHits: ordered, lead, seat, ago: isNaN(at) ? '' : ago, askLine: String(it.ask || '').replace(/\s+/g, ' ').trim() };
      },
      // Concept C's grouping: the finds by month, in order.
      get findMonths() {
        const out = [];
        for (const r of this.finds) {
          if (!out.length || out[out.length - 1].month !== r.month) out.push({ month: r.month || 'Undated', rows: [] });
          out[out.length - 1].rows.push(r);
        }
        return out;
      },
      // The wide pane's two columns, split explicitly so a month that runs
      // over into the right column is labelled again at its top. The split
      // balances the columns' weight, a month label counting most of a row.
      get findCols() {
        const rows = this.finds, w = (r) => 1 + (r.monthHead ? 0.7 : 0);
        const half = rows.reduce((n, r) => n + w(r), 0) / 2;
        let k = 0, acc = 0;
        while (k < rows.length && acc < half) acc += w(rows[k++]);
        const right = rows.slice(k);
        const cols = [{ rows: rows.slice(0, k), cont: '' }];
        if (right.length) cols.push({ rows: right, cont: right[0].monthHead ? '' : right[0].month });
        return cols;
      },
      get find() { return this.finds.find(f => f.id === this.findId) || null; },
      get tipFind() { return this.findTip ? this.finds.find(f => f.id === this.findTip.id) || null : null; },
      // A find the address names: its row is marked and scrolled into view,
      // and its panel opens pinned under the cue. With no find named, none
      // opens.
      pickFind(id, { replace = false } = {}) {
        const f = this.finds.find(x => x.id === id);
        this.findId = f ? f.id : '';
        this.stamp(replace);
        if (!f) return;
        // The view may still be coming on screen, so the row is waited for;
        // the scroll settles before the panel opens, since a scroll closes it.
        let tries = 0;
        const open = () => {
          if (this.findId !== f.id || this.tab !== 'finds') return;
          const row = this.findRow(f.id), cue = row?.querySelector('[data-find-cue]');
          if (!cue || !cue.getClientRects().length) { if (++tries < 15) setTimeout(open, 150); return; }
          row.scrollIntoView?.({ block: 'nearest' });
          setTimeout(() => { if (this.findId === f.id) this.toggleFindTip(f.id, '', cue, { stamp: false }); }, 160);
        };
        this.$nextTick(open);
      },
      findRow(id) {
        return [...(this.$refs.findList?.querySelectorAll('[data-find]') || [])].find(el => el.dataset.find === id) || null;
      },

      // ── The find's panel-tip ───────────────────────────────────────────
      // The house contract, as session-brief's facts panel keeps it: hover
      // opens it where the pointer is fine, a tap pins it everywhere, and
      // PanelTip.wire closes it on the ✕, Escape and a press outside. A
      // scroll or a resize closes it too, since it is fixed where its anchor
      // was.
      async wireFindTip() {
        if (this._findWired) return;
        this._findWired = true;
        await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        // A resize's target is the window, which is no Node, so only a
        // Node target is asked whether it sits inside the panel.
        const gone = (e) => {
          const t = e?.target;
          if (this.findTip && !(t instanceof window.Node && this.$refs.findTip?.contains(t))) this.closeFindTip();
        };
        window.addEventListener('scroll', gone, { passive: true, capture: true });
        window.addEventListener('resize', gone);
        if (!window.PanelTip || !this.$refs.findTip) return;
        window.PanelTip.wire(this.$refs.findTip, { onClose: () => this.closeFindTip(),
                                                   except: ['[data-find-mark]', '[data-find-cue]'], stale: false });
      },
      // Under the whole row where it fits, else on the roomier side, so a
      // mark's panel clears the cue's second line as the cue's does; it
      // starts at the anchor's left, and on a phone takes the width inside
      // the page's 16px gutter.
      showFindTip(id, kind, el, pinned) {
        const a = el.getBoundingClientRect(), r = (el.closest('[data-part="row"]') || el).getBoundingClientRect();
        const g = 16, w = Math.min(440, innerWidth - 2 * g);
        const below = innerHeight - r.bottom - 14, above = r.top - 14;
        this.findTipClose = window.PanelTip ? window.PanelTip.closeHTML(pinned) : '';
        this.findTip = { id, kind, pinned, w, x: Math.max(g, Math.min(a.left - 8, innerWidth - w - g)), y: r.bottom + 4, mh: Math.max(below, above) };
        this.$nextTick(() => {
          const t = this.$refs.findTip;
          if (!t || !this.findTip) return;
          const h = t.offsetHeight;
          if (h > below && above > below) this.findTip.y = Math.max(8, r.top - 4 - h);
        });
      },
      async toggleFindTip(id, kind, el, { stamp = true } = {}) {
        clearTimeout(this._findTimer);
        await this.wireFindTip();
        const t = this.findTip;
        if (t && t.id === id && t.kind === kind && t.pinned) return this.closeFindTip();
        this.findId = id;
        this.showFindTip(id, kind, el, true);
        if (stamp) this.stamp();
      },
      hoverFindTip(id, kind, el) {
        if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (this.findTip?.pinned) return;
        clearTimeout(this._findTimer);
        this._findTimer = setTimeout(async () => { await this.wireFindTip(); this.showFindTip(id, kind, el, false); }, 140);
      },
      leaveFindTip() {
        clearTimeout(this._findTimer);
        if (!this.findTip || this.findTip.pinned) return;
        this._findTimer = setTimeout(() => this.closeFindTip(), 220);
      },
      closeFindTip() {
        clearTimeout(this._findTimer);
        if (this.findTip) this.findTip = null;
      },
      // A find with no hits keeps its old note, read as plain Markdown:
      // links, code and bold, nothing set in italics.
      noteHtml(note) {
        if (!note) return '';
        const esc = window.esc, code = [];
        return esc(String(note || '').replace(/`([^`]+)`/g, (_, c) => '\u0000' + (code.push(c) - 1) + '\u0000'))
          .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener" class="link link-hover text-primary">$1</a>')
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\u0000(\d+)\u0000/g, (_, i) => '<code class="font-mono text-sm">' + esc(code[i]) + '</code>');
      },

      openHit(h) {
        if (h.kind === 'dir') return this.scopeTo(h.path);
        if (h.kind === 'file') return this.showFile(h);
        if (h.kind === 'session') {
          this.selectSession(h.id);
          return;
        }
        // A chat is READ where it lives. The archive holds a summary of it,
        // never the conversation in a form this app renders, so the honest
        // destination is the provider's own page. A Gemini row has no address
        // at all (Takeout keeps no per-conversation URL), so the row reports
        // that instead of opening a window on nothing.
        if (h.kind === 'chat') {
          if (h.open) window.open(h.open, '_blank', 'noopener');
          else this.error = 'That is a Gemini session, which has no per-chat address to open. '
                          + 'Its rendered thread is in the archive at '
                          + '2026-06-01-gemini-export/conversations/.';
        }
      },

      // Read a file in place. `ref` '' rides through to the repo's default
      // branch (RepoAddress's rule: parse honestly, resolve late), which is
      // what a name hit at the default branch carries. Every outcome shows something: a
      // failed fetch renders its reason where the file would be, so the
      // position counter never points at a blank pane.
      async toggleCompare() {
        this.compareOpen = !this.compareOpen;
        if (!this.compareOpen || !this.open) return;
        try {
          [this.compareHistory, this.comparePending] = await Promise.all([
            window.FileCorrespondence.history(this.open),
            window.FileCorrespondence.pending(this.open.repo),
          ]);
        } catch (e) { this.compareError = 'Could not read checks or unfinished submissions: ' + (e?.message || e); }
      },
      async submitCompare() {
        if (!this.compareDraft || this.compareBusy) return;
        this.compareBusy = true; this.compareError = '';
        try { await window.__app.takeCorrespondence(this.compareDraft, { source: 'field' }); }
        catch (e) { this.compareError = e?.message || String(e); }
        finally { this.compareBusy = false; }
      },
      async comparePicked(e) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) {
          await window.__app.takeCorrespondenceFile(file, 'file picker', this.compareEncoding);
          this.compareError = window.__app.correspondenceFileError || '';
        }
      },
      async compareDrop(e) {
        const files = Array.from(e.dataTransfer?.files || []);
        if (files.length === 1) {
          await window.__app.takeCorrespondenceFile(files[0], 'drop', this.compareEncoding);
          this.compareError = window.__app.correspondenceFileError || '';
        }
        else if (!files.length) await window.__app.takeCorrespondence(e.dataTransfer?.getData('text') || '', { source: 'drop' });
      },
      async retryPending(submission, target = null) {
        await window.__app.retryCorrespondence(submission, target);
        this.comparePending = await window.FileCorrespondence.pending(this.open.repo);
        this.compareHistory = await window.FileCorrespondence.history(this.open);
      },
      async reopenCheck(check) {
        try { await window.FileCorrespondence.reopen(check); window.__app.goStage(); }
        catch (e) { this.compareError = 'Could not reopen check: ' + (e?.message || e); }
      },
      downloadChecks() {
        window.io?.saveJson?.(this.compareHistory, 'wps-checks-' + this.open.path.split('/').pop() + '.json');
      },
      async showFile(f) {
        if (!f?.repo || !f?.path) return;
        this.compareOpen = false; this.compareDraft = ''; this.compareHistory = []; this.comparePending = []; this.compareError = '';
        this.open = { repo: f.repo, ref: f.ref || '', path: f.path };
        if (window.__app) window.__app.searchOpenFile = this.open;
        this.openNote = ''; this.openBusy = true;
        this.stamp();
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: f.repo });
          // A hit with no ref reads at the selection's ref; '' is the default branch.
          gh.ref = f.ref || window.GH.refFor?.(f.repo, f.path) || '';
          const res = await gh.get(f.path);
          this.openBusy = false;
          this.$nextTick(() => document.getElementById('search-file-viewer')?.__viewer
            ?.show(f.path, fmt(res.text), { repo: f.repo, ref: f.ref || '' }));
        } catch (e) {
          this.openBusy = false;
          this.openNote = 'Could not load it: ' + (e?.message || e);
        }
      },
      step(dir) {
        const i = this.openIndex + dir;
        const next = this.fileHits[i];
        if (next) this.showFile(next);
      },
      closeFile() {
        this.open = null; this.openNote = ''; this.openBusy = false;
        if (window.__app) window.__app.searchOpenFile = false;
        this.stamp();
      },
      // ── The deck ─────────────────────────────────────────────────────────
      //
      // The results, read one at a time. The pane beside the list is for
      // INVESTIGATING one hit (controls, a stepper, room to compare it against
      // the list); the deck is for GOING THROUGH them, which is what a fifty-row
      // answer to "where does this appear" is usually for and what a phone can
      // do at all. Same split the view's own header note draws between the
      // finder and this view, one level down.
      //
      // THE DECK AND THE PANE ARE ONE POSITION, not two. It opens on the file
      // the pane has open, every slide change writes that file back to `open`,
      // and `open` is what the list highlights and what `stamp()` puts in the
      // URL. So dismissing the deck leaves the reader on the file they stopped
      // at, with the list scrolled to it, and a `?sfile=` link minted mid-deck
      // reopens on the same file. A deck holding a position of its own would
      // have made the stepper and the swipe disagree about "where am I".
      //
      // Folders and session rows are not in it: `fileHits` is the readable
      // subset, which is also what the stepper counts, so a browse listing decks
      // its files and keeps its folders in the list where they are walked.
      plural(n, noun) { return n + ' ' + noun + (n === 1 ? '' : 's'); },

      async openDeck(start) {
        if (this.deckOpening || this._deck) return;
        const files = this.fileHits;
        if (!files.length) return;
        const at = Math.max(0, Math.min(files.length - 1,
          typeof start === 'number' ? start : Math.max(0, this.openIndex)));
        this.deckOpening = true;
        try {
          if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
          if (!window.swipeDeck) throw new Error('the swipe deck kit did not load');
          this._deckFiles = files;
          this._deckOnePlace = new Set(files.map(f =>
            f.repo + '@' + (f.ref || '') + '/' + dirOf(f.path))).size < 2;
          // A deck already open becomes the parent, so this drills rather than
          // stacking: reached from a surface that is itself a deck, Back returns
          // there. Opened from the view there is none and it is the root.
          const parent = window.swipeDeck.top?.() || null;
          const opts = {
            count: files.length,
            start: at,
            ...this._deckChrome(at),
            // The contents list, which this set needs more than most: fifty
            // hits is far past the footer's countable dots, and the rows are
            // the same two lines the header carries, so the reader recognizes
            // them from the list they tapped in from.
            index: (i) => {
              const c = this._deckChrome(i);
              return { title: c.title, subtitle: this._deckOnePlace ? '' : c.subtitle, icon: c.icon };
            },
            render: (i, slide) => this._deckRender(i, slide),
            release: (i, slide) => { slide.replaceChildren(); },
            // The slide is a file being read: the viewer owns the vertical axis
            // and a wide code view scrolls inside its own box rather than
            // widening the track.
            slideScroll: false,
            innerClass: 'h-full w-full min-w-0',
            // A reading surface, so the chrome steps aside on the way down a
            // file and comes back on the way up or on the next file.
            immersive: true,
            onSlide: (i) => {
              const f = this._deckFiles?.[i];
              const h = this._deck;
              if (h) { const c = this._deckChrome(i); h.setTitle(c.title); h.setSubtitle(c.subtitle); h.setIcon(c.icon); h.setLink(c.link); }
              if (!f) return;
              this.open = { repo: f.repo, ref: f.ref || '', path: f.path };
              this.openNote = ''; this.openBusy = false;
              this.stamp();
            },
            onClose: () => { this._deck = null; this._deckFiles = null; },
          };
          this._deck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
          // The starting slide fires no onSlide, so the pane is put on the same
          // file here rather than only from the second swipe onward.
          const f0 = files[at];
          if (f0) { this.open = { repo: f0.repo, ref: f0.ref || '', path: f0.path }; this.openNote = ''; this.stamp(); }
        } catch (e) {
          this.error = 'Could not open the deck: ' + (e?.message || e);
        } finally { this.deckOpening = false; }
      },

      // The header for slide i: what the file is called, where it lives, and
      // the one door out. The filename is the title and the directory rides the
      // subtitle beside the repo, the split kits/file-deck.js settled: a header
      // truncated from the right otherwise spends its width on the path and
      // drops the one word the reader is looking for.
      _deckChrome(i) {
        const f = this._deckFiles?.[i] || {};
        const path = f.path || '';
        const j = path.lastIndexOf('/');
        const where = short(f.repo) + (f.ref ? '@' + f.ref : '');
        return {
          title: j < 0 ? path : path.slice(j + 1),
          subtitle: [where, j < 0 ? '' : path.slice(0, j)].filter(Boolean).join(' · '),
          icon: f.icon || 'ph-file',
          // `HEAD` where the hit named no ref, as a default-branch name hit:
          // GitHub resolves it to the repo's default branch, which is exactly
          // what an unspecified ref means here (RepoAddress's rule: parse
          // honestly, resolve late). Guessing `main` would 404 on a repo that
          // calls it something else.
          link: f.repo && path ? {
            href: window.RepoAddress.github.blob(f.repo, f.ref || 'HEAD', path),
            icon: 'ph-github-logo', title: 'Open ' + path + ' on GitHub',
          } : null,
        };
      },

      // A slide is the shared viewer, driven the way showFile() drives the
      // pane's: one contents call, then show().
      //
      // `identify: false` because THIS DECK'S HEADER IS THE FILE HEADER, set per
      // slide above; a viewer naming itself underneath would print the name
      // twice, elided two different ways, which is the call the stage reader and
      // kits/file-deck.js both made. What that drops with it is the viewer's own
      // control row: the mode switch and the Raw / CDN / toss links. Deliberate
      // and not carried up, because this is the READING pass and the pane is one
      // dismiss away holding all of it, on the same file the deck stopped at.
      _deckRender(i, slide) {
        const f = this._deckFiles?.[i];
        if (!f) return;
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden p-3';
        el.setAttribute('x-data', 'viewer({ bindStore: false, fill: true, identify: false, '
          + 'defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })');
        slide.append(el);
        window.Alpine.initTree(el);
        this._deckDrive(f, el, slide);
      },
      // Every outcome shows something, the same promise the pane makes: a failed
      // fetch renders its reason where the file would be, so a swipe never lands
      // on a blank slide and the counter stays truthful.
      async _deckDrive(f, el, slide) {
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: f.repo });
          // A hit with no ref reads at the selection's ref; '' is the default branch.
          gh.ref = f.ref || window.GH.refFor?.(f.repo, f.path) || '';
          const res = await gh.get(f.path);
          // The reader may be two slides past this one by now, and swipe-deck
          // empties what it has left; showing into a popped tree throws.
          if (!el.isConnected) return;
          await el.__viewer?.show(f.path, fmt(res.text), { repo: f.repo, ref: f.ref || '' });
        } catch (e) {
          if (!el.isConnected) return;
          el.remove();
          const note = document.createElement('div');
          note.className = 'flex flex-col items-center justify-center gap-2 h-full text-center px-6';
          note.innerHTML = '<i class="ph ph-file-dashed text-4xl opacity-25"></i>'
            + '<p class="text-base text-base-content/60"></p>';
          note.querySelector('p').textContent = 'Could not load it: ' + (e?.message || e);
          slide.append(note);
        }
      },

      // The one route back to the per-repo tree walk, for when the question is
      // where a file SITS rather than what it says.
      openInFiles() {
        const f = this.open;
        const S = window.__app;
        if (!f || !S) return;
        (async () => {
          await S.ensureBrowser?.(f.repo, f.ref || undefined);
          S.openFile?.(f.path);
        })();
      },
    };
  });
});
