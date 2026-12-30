document.addEventListener('alpine:init', function () {
  // The strip's kit handle and the place the card list was left, outside
  // Alpine so neither is wrapped in a proxy.
  let stripKit = null, listPlace = null;
  // Ended before it is taken out, or its bindings would run on without its scope.
  const clear = (el) => { for (const c of el?.querySelectorAll('[x-data]') || []) Alpine.destroyTree(c); el?.replaceChildren(); };
  const scrollerOf = (el) => {
    for (let e = el?.parentElement; e && e !== document.body; e = e.parentElement) {
      const y = getComputedStyle(e).overflowY;
      if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight) return e;
    }
    return document.scrollingElement;
  };
  Alpine.data('stateView', function () {
    // The State view: what the estate keeps derived, in one list, with its age
    // and the thing that builds it; then the two caches this browser holds.
    //
    // CHECKED AND WRITTEN are two readings. `checked` is this browser's stamp
    // from the last time a crawl looked; `written` is the last commit touching
    // the file. A crawl that found nothing does not commit, so "checked just
    // now, written 3d ago" reads as current. The commit date stands in for the
    // file's own `generatedAt`, which costs reading the whole file.
    //
    // ARRIVING HERE RUNS THE CRAWLS (goState in the shell), each gated per unit
    // of work on whether its source moved. Branches, File names and Sessions
    // share one Refresh, since a session ending moves all three at once. The
    // entity index, the session titles and the scheduled tasks are built
    // elsewhere, so each has a row that says why it has no button.
    const WHERE = 'alpineComponents/state-view.js';

    // THE SOURCE STRIP: what the SOURCE did, not what the crawl did. One tick
    // per event, all of one height and colour in a rail, so time and density
    // are the only encoded variables. Only a row whose cache holds dated events
    // gets one: repo configs stores the crawl's own `at` alone, and a strip of
    // that would show when the cache was written as when the estate changed.
    // Drawn whether or not anything happened. Each repository keeps its newest
    // RepoActivityCache.COMMIT_CAP commits, so a busy one's list starts later
    // than a quiet one's: the part of a rail that some list does not reach is
    // hatched (`gap`, its width).
    //
    // Two spans at once: the week as the context, the day under it as the
    // detail. Each keeps its own linear axis; the calendar ties them.
    const SPANS = [168, 24];
    // 24 stays "24h", since a day is the unit people say for this window.
    const spanLabel = (h) => h >= 48 && h % 24 === 0 ? (h / 24) + 'd' : h + 'h';

    // A colour per stream, the same wherever the two appear together: branches
    // primary, sessions accent. Success means one verb on this view, and
    // secondary says "merged" on the Sessions view's branch tiles. Whole class
    // strings, since the bake compiler reads classes from the text.
    const STREAM_TONE = {
      commits:  { tick: 'bg-primary/60', mark: 'bg-primary' },
      sessions: { tick: 'bg-accent/60',  mark: 'bg-accent'  },
    };

    // ── The calendar under the rail ──────────────────────────────────────
    // The workday is a fill behind the ticks, the days are capsules in a lane
    // below, the clock is text below that: a vertical rule inside the rail
    // would read as one more event. The hours are an assumption and the time
    // zone is the reader's, so the title-tip says both (pulseTitle).
    const WORK_FROM = 8, WORK_TO = 17;
    const DAY_LETTERS = 'SMTWTFS';

    // Pure and parameterised by `now` so the arithmetic is testable without a
    // clock: every one of these is a percentage across a rail of `spanH` hours.
    const sinceMidnight = (now) =>
      now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const pctAt = (agoH, spanH) => (spanH - agoH) / spanH * 100;

    // One entry per calendar day the rail touches, left to right, including the
    // partial day at each end. `k` is days back, so today is 0 and the parity
    // that alternates the capsules is stable rather than depending on where the
    // window happens to start.
    function daySpansAt(now, spanH) {
      const out = [];
      const midnight = (k) => sinceMidnight(now) + 24 * k;
      let k = 0;
      for (; midnight(k) <= spanH; k++)
        out.push({ a: pctAt(midnight(k), spanH), b: k === 0 ? 100 : pctAt(midnight(k - 1), spanH), k });
      out.push({ a: 0, b: pctAt(midnight(k - 1), spanH), k });
      return out.map(d => {
        const when = new Date(now); when.setDate(when.getDate() - d.k);
        return { ...d, letter: DAY_LETTERS[when.getDay()] };
      });
    }

    // The working stretches inside a rail. Walked in quarter hours and grouped,
    // rather than computed per day, so the same function serves a rail of any
    // length and the partial band at the left edge falls out of it.
    function workSpansAt(now, spanH) {
      const out = [];
      let cur = null;
      for (let ago = spanH; ago >= 0; ago -= 0.25) {
        const at = new Date(now.getTime() - ago * 3600e3);
        const h = at.getHours() + at.getMinutes() / 60;
        const pct = pctAt(ago, spanH);
        if (h >= WORK_FROM && h < WORK_TO) { if (cur) cur.b = pct; else cur = { a: pct, b: pct }; }
        else if (cur) { out.push(cur); cur = null; }
      }
      if (cur) out.push(cur);
      return out;
    }

    // Where a given hour of the day falls, however many times it occurs.
    function hourPctsAt(now, H, spanH) {
      const out = [];
      for (let k = 0; k < spanH / 24 + 2; k++) {
        const ago = sinceMidnight(now) - H + 24 * k;
        if (ago >= 0 && ago <= spanH) out.push(pctAt(ago, spanH));
      }
      return out;
    }

    const HATCH = 'bg-[repeating-linear-gradient(135deg,transparent_0_3px,var(--color-base-300)_3px_5px)]';
    const TICKS = (r) => `
      <template x-if="${r}.stream && pulse[${r}.key]">
      <!-- A phone's strip leaves these to the card just tapped: its room is the file's. -->
      <div class="-my-0.5 flex flex-col gap-1" :class="detail && 'max-sm:hidden'" data-part="body">
        <template x-for="s in SPANS" :key="s">
        <!-- One root per span: an x-for draws its first element child alone. -->
        <div class="flex flex-col gap-0.5">
        <div class="flex items-center gap-2">
          <!-- In a fixed column, so the two rails start at the same x. -->
          <span class="shrink-0 w-6 text-right text-[10px] leading-none text-base-content/40 tabular-nums"
                :data-title-tip="pulseTitle(${r}, s)"
                x-text="spanLabel(s)"></span>
          <div class="relative h-3 flex-1 cursor-pointer"
               @pointerenter="peekAt(${r}, s, $event)"
               @pointermove="peekAt(${r}, s, $event)"
               @pointerleave="clearPeek()"
               @click="peekAt(${r}, s, $event)">
            <!-- The workday, first in the DOM so it sits behind every mark. -->
            <template x-for="(w, i) in workSpans(s)" :key="i">
              <div class="absolute inset-y-0 bg-base-200"
                   :style="'left:' + w.a + '%;width:' + (w.b - w.a) + '%'"></div>
            </template>
            <template x-if="pulse[${r}.key]?.[s]?.gap">
              <div data-at="rail-gap" class="absolute top-0 h-3 left-0 ${HATCH}"
                   :style="'width:' + (pulse[${r}.key]?.[s]?.gap || 0) + '%'"></div>
            </template>
            <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20"></div>
            <!-- Alpha on the mark, so a cluster darkens as its marks pile up. -->
            <template x-for="(t, i) in (pulse[${r}.key]?.[s]?.ticks || [])" :key="i">
              <div class="absolute top-1/2 w-px h-3 -translate-y-1/2" :class="tone(${r}).tick"
                   :style="'left:' + t + '%'"></div>
            </template>
            <!-- The mark the note describes, drawn full-strength. -->
            <template x-if="peek && peek.key === ${r}.key && peek.span === s">
              <div class="absolute top-1/2 w-0.5 h-4 -translate-y-1/2 -translate-x-px rounded-full"
                   :class="tone(${r}).mark" :style="'left:' + peek.left + '%'"></div>
            </template>
            <!-- This rail's cursor, parked at the hovered mark, which opens the
                 note above it. -->
            <span data-rail-cursor
                  class="absolute top-0 bottom-0 w-0 pointer-events-none"></span>
          </div>
        </div>
        <!-- One capsule a day, alternating, under the hours it covers. -->
        <div class="flex gap-2">
          <span class="w-6 shrink-0"></span>
          <div class="relative flex-1 h-1">
            <template x-for="d in daySpans(s)" :key="d.k">
              <div class="absolute inset-y-0 rounded-full"
                   :class="d.k % 2 ? 'bg-base-content/20' : 'bg-base-content/10'"
                   :style="'left:' + d.a + '%;width:calc(' + (d.b - d.a) + '% - 2px)'"></div>
            </template>
          </div>
        </div>
        <!-- A letter a day on the week, the workday's edges on the day. -->
        <div class="flex gap-2">
          <span class="w-6 shrink-0"></span>
          <div class="relative flex-1 h-2.5 text-[9px] leading-[10px] text-base-content/40">
            <template x-for="(l, i) in railLabels(s)" :key="i">
              <span class="absolute whitespace-nowrap"
                    :class="l.anchor === 'start' ? 'left-0' : l.anchor === 'end' ? 'right-0' : '-translate-x-1/2'"
                    :style="l.anchor === 'middle' ? 'left:' + l.pct + '%' : ''"
                    x-text="l.text"></span>
            </template>
          </div>
        </div>
        </div>
        </template>
        <div x-show="gapLine(${r})" class="flex items-center gap-2 pl-8 text-xs text-base-content/60" data-part="meta">
          <span class="inline-block w-6 h-3 shrink-0 ${HATCH}"></span><span x-text="gapLine(${r})"></span>
        </div>
      </div>
      </template>`;

    // THE BAR, while a crawl this row started is running: the shell's one
    // progress channel, which the Branches pane draws too.
    const PROGRESS = (r) => `
      <div x-show="busy(${r})" class="flex flex-col gap-1" data-part="body">
        <!-- Not <progress>, which sweeps where it has no value yet. -->
        <div class="h-1 w-full rounded-full bg-base-300 overflow-hidden" role="progressbar"
             :aria-valuenow="progPct(${r})" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full bg-primary rounded-full transition-[width] duration-300"
               :style="'width:' + progPct(${r}) + '%'"></div>
        </div>
        <div class="text-sm text-base-content/50 truncate">
          <span x-text="progLabel(${r})"></span>
          <span class="text-base-content/30" x-show="progActive(${r})"
                x-text="' · ' + progActive(${r})"></span>
        </div>
        <!-- THE WIRE: the request being made, method first, since a PUT here is
             the commit, and how many this crawl has made. -->
        <div class="flex items-baseline gap-2 font-mono text-xs text-base-content/40">
          <span class="truncate" :data-title-tip="wireFull(${r})" x-text="wireLine(${r})"></span>
          <span class="ml-auto shrink-0 tabular-nums" x-show="wireCount(${r})"
                x-text="wireCount(${r}) + ' calls'"></span>
        </div>
      </div>`;

    // The mark beside a file's name, which leaves for GitHub. It names an exact
    // file, so it carries `data-peek` (lib/kits/source-peek.js); the name itself
    // is a label, since the file opens here.
    const FILE_LINK = (r) => `
      <a :href="fileGh(${r}.file)" :data-peek="peekAddr(${r}.file)"
         target="_blank" rel="noopener"
         class="text-base-content/30 hover:text-primary transition-colors shrink-0 self-center"
         :data-title-tip="'Open state/' + ${r}.file + ' on GitHub'">
        <i class="ph ph-github-logo text-base relative -top-px"></i>
      </a>`;

    const FILE_CONTROLS = (r) => `
      <div class="flex items-center gap-0.5 justify-end" data-part="actions">
        <button x-show="!detail" @click="toggleOpen(${r})" :disabled="!authed()"
                class="btn btn-sm btn-ghost btn-square disabled:opacity-40"
                :class="open === ${r}.key ? 'text-primary' : 'text-base-content/50 hover:text-primary'"
                :data-title-tip="open === ${r}.key ? 'Collapse'
                        : 'Read state/' + ${r}.file + ' here (' + (${r}.size || 'unknown size') + '), and when it changed'">
          <i class="ph text-xl"
             :class="busyRow(${r}) ? 'ph-circle-notch animate-spin'
                     : (open === ${r}.key ? 'ph-caret-down' : 'ph-caret-right')"></i>
        </button>
      </div>`;

    // Contents is the file as committed, History is when it changed and by how
    // much, Calls is what its last crawl spent. The choice stays across rows; a
    // file no crawl of this app writes has no Calls (select).
    const TAB = 'cursor-pointer rounded-md px-2.5 py-1 text-sm font-medium transition-colors';
    const TABS = (r) => `
      <div role="tablist" class="flex w-fit items-center gap-0.5 self-start rounded-lg bg-base-200/60 p-0.5">
        <button role="tab" @click="showTab(${r}, 'contents')"
                class="${TAB}" :class="tab === 'contents' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'" :aria-selected="tab === 'contents'">Contents</button>
        <button role="tab" @click="showTab(${r}, 'history')"
                class="${TAB}" :class="tab === 'history' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'" :aria-selected="tab === 'history'">History</button>
        <button x-show="${r}.log" role="tab" @click="showTab(${r}, 'calls')"
                class="${TAB}" :class="tab === 'calls' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'" :aria-selected="tab === 'calls'">Calls</button>
      </div>`;

    // The bytes, as committed: verbatim, so nothing here reformats them.
    const CONTENTS_TAB = `
      <template x-if="tab === 'contents'">
        <div class="flex flex-col min-h-0">
          <div x-show="peekErr" class="text-sm text-error font-mono py-2" x-text="peekErr"></div>
          <template x-if="!peekErr">
            <div class="flex flex-col min-h-0">
              <div class="flex items-center gap-2 pb-1.5 text-sm text-base-content/40">
                <span class="font-mono" x-text="peekText && peekText.split('\\n').length.toLocaleString() + ' lines'"></span>
                <div class="grow"></div>
                <button @click="copyPeek()" class="btn btn-xs btn-ghost gap-1 px-1.5"
                        :class="peekCopied && 'text-success'" data-title-tip="Copy the whole file">
                  <i class="ph text-sm" :class="peekCopied ? 'ph-check' : 'ph-copy'"></i>
                  <span x-text="peekCopied ? 'Copied' : 'Copy'"></span>
                </button>
              </div>
              <!-- On a phone the card scrolls, so its text is not a second scroller in it,
                   but for a file so long that drawing it whole would tax the phone. -->
              <pre class="h-[60vh] min-h-[16rem] max-sm:h-auto max-sm:min-h-0 overflow-auto rounded-box bg-base-200/40 p-2.5
                          font-mono text-sm leading-snug whitespace-pre"
                   :class="peekText?.length > 60000 && 'max-sm:max-h-[70dvh]'"
                   x-text="peekText"></pre>
            </div>
          </template>
        </div>
      </template>`;

    // When this file changed, and by how much: its commits, from one call, and
    // for a tapped interval the two committed versions compared. A crawl that
    // found nothing does not commit, so this counts changes, not runs; and a row
    // is dated when a crawl noticed the change, which the gap's title-tip says.
    // A run's duration comes from the `runs` ring the crawls append
    // (lib/kits/crawl-runs.js); a row from before the ring shows none.
    const HISTORY_TAB = (r) => `
      <template x-if="tab === 'history'">
        <div class="flex flex-col min-h-0">
          <div x-show="histErr" class="text-sm text-error font-mono py-2" x-text="histErr"></div>
          <template x-if="!histErr">
            <div class="flex flex-col min-h-0 gap-2">
              <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap text-sm">
                <span class="text-base-content/70" x-text="histSummary()"></span>
                <span x-show="${r}.byHand" class="text-base-content/40">rebuilt by hand</span>
              </div>
              <div class="max-h-[55vh] overflow-auto -mx-1 px-1">
                <template x-for="(h, i) in histRows" :key="h.sha">
                  <div class="border-b border-base-200 last:border-0 py-1.5">
                    <div class="flex items-baseline gap-2 text-sm flex-wrap">
                      <span class="font-mono text-base-content/70 shrink-0"
                            :data-title-tip="h.date" x-text="h.stamp"></span>
                      <span class="text-base-content/40 shrink-0" x-text="ago(h.date)"></span>
                      <span class="text-base-content/30 font-mono shrink-0" x-text="h.gap"
                            :data-title-tip="h.gap ? 'Since the change before it. A crawl dates a change when it noticed it, not when it happened, so this bounds the interval rather than measuring it.' : ''"></span>
                      <span x-show="h.run" class="font-mono text-base-content/50 shrink-0"
                            :data-title-tip="h.runWhy" x-text="h.took"></span>
                      <div class="grow"></div>
                      <!-- On a tap: these files run to 818 KB. -->
                      <button x-show="i < histRows.length - 1" @click="diffAt(${r}, i)"
                              class="btn btn-xs btn-ghost gap-1 px-1.5 shrink-0"
                              :class="histDiff[i]?.line ? 'text-base-content/70' : 'text-base-content/40 hover:text-primary'"
                              :data-title-tip="histDiff[i]?.line ? 'Which ' + ${r}.grain + 's moved' : 'Read both versions and name what moved'">
                        <i class="ph text-sm transition-transform"
                           :class="histDiff[i]?.busy ? 'ph-circle-notch animate-spin'
                                   : (histDiff[i]?.line ? 'ph-caret-down' : 'ph-caret-right')"></i>
                        <span x-show="histDiff[i]?.line" x-text="histDiff[i]?.line"></span>
                      </button>
                      <span x-show="i === histRows.length - 1"
                            class="text-sm text-base-content/30 shrink-0">oldest in window</span>
                    </div>
                    <div x-show="histDiff[i]?.err" class="text-sm text-error font-mono pt-1" x-text="histDiff[i]?.err"></div>
                    <div x-show="histDiff[i]?.records?.length" class="flex flex-wrap gap-1 pt-1.5">
                      <template x-for="c in (histDiff[i]?.records || [])" :key="c.key">
                        <span class="badge badge-ghost badge-sm font-normal gap-1"
                              :class="c.kind === 'added' ? 'text-success' : c.kind === 'removed' ? 'text-error' : 'text-base-content/60'"
                              :data-title-tip="c.kind">
                          <i class="ph text-sm"
                             :class="c.kind === 'added' ? 'ph-plus' : c.kind === 'removed' ? 'ph-minus' : 'ph-dot-outline'"></i>
                          <span x-text="c.key"></span>
                        </span>
                      </template>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </template>
        </div>
      </template>`;

    // The last run's requests, from `state/calls.json`, which each crawl writes
    // as it closes, a run per key. By shape first, since a list of 214 calls
    // does not say that 167 were one tree read per branch.
    const CALLS_TAB = (r) => `
      <template x-if="tab === 'calls'">
        <div class="flex flex-col min-h-0 gap-2">
          <div x-show="callsErr" class="text-sm text-error font-mono py-2" x-text="callsErr"></div>
          <div x-show="!callsErr && callsBusy !== ${r}.key && !callsRun"
               class="text-base text-base-content/50 py-2">
            No run logged yet. The next Refresh writes one.
          </div>
          <template x-if="callsRun">
            <div class="flex flex-col min-h-0 gap-2">
              <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap text-base">
                <span class="text-base-content/70" x-text="callsRun.verb"></span>
                <span class="text-base-content/40" x-text="ago(callsRun.at)"></span>
                <span class="font-mono text-base-content/50" x-text="humanSecs(callsRun.ms)"></span>
                <span class="font-mono text-base-content/50" x-text="callsRun.calls + ' calls'"></span>
                <span class="font-mono text-base-content/50" x-show="callsBytes()" x-text="callsBytes()"></span>
              </div>
              <div x-show="callsRun.truncated" class="text-sm text-warning">
                The ledger trimmed this run, so the rows below are its tail rather than all of it.
              </div>

              <div class="text-sm font-mono uppercase tracking-widest text-base-content/40">By shape</div>
              <div class="flex flex-col gap-0.5">
                <template x-for="g in callShapes()" :key="g.shape">
                  <div class="flex items-baseline gap-2 text-sm">
                    <span class="font-mono tabular-nums text-base-content/70 w-10 shrink-0 text-right"
                          x-text="'×' + g.n"></span>
                    <span class="font-mono text-base-content/60 truncate" x-text="g.shape"></span>
                    <span class="ml-auto shrink-0 font-mono text-base-content/30"
                          x-text="humanSecs(g.ms)"></span>
                  </div>
                </template>
              </div>

              <div class="text-sm font-mono uppercase tracking-widest text-base-content/40 pt-1">Every call</div>
              <div class="max-h-[45vh] overflow-auto -mx-1 px-1">
                <template x-for="(c, i) in (callsRun.rows || [])" :key="i">
                  <div class="flex items-baseline gap-2 text-xs font-mono border-b border-base-200 last:border-0 py-1">
                    <span class="tabular-nums text-base-content/30 w-8 shrink-0 text-right" x-text="i + 1"></span>
                    <span class="shrink-0" :class="c.m === 'GET' ? 'text-base-content/40' : 'text-warning'"
                          x-text="c.m"></span>
                    <span class="truncate text-base-content/70" :data-title-tip="c.u" x-text="c.u"></span>
                    <span class="ml-auto shrink-0 tabular-nums"
                          :class="c.s >= 400 ? 'text-error' : 'text-base-content/30'"
                          x-text="c.s"></span>
                    <span class="shrink-0 tabular-nums text-base-content/30 w-12 text-right"
                          x-text="c.ms + 'ms'"></span>
                  </div>
                </template>
              </div>
            </div>
          </template>
        </div>
      </template>`;

    // What the file is, then its tabs. In the strip's detail only (`detail`,
    // set by STRIP's scope).
    const USED_BY = (r) => `
            <span x-show="routeErr || feedsOf(${r}.key).length || ${r}.pages" class="text-base-content/30">used by</span>
            <span x-show="routeErr" class="text-error" x-text="'not read: ' + routeErr"></span>
            <template x-for="v in feedsOf(${r}.key)" :key="v">
              <button @click="goView(v)" class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                      :data-title-tip="'Open ' + viewLabel(v)">
                <i class="ph text-sm" :class="viewIcon(v)"></i><span x-text="viewLabel(v)"></span>
              </button>
            </template>
            <template x-for="pg in ${r}.pages || []" :key="pg.path">
              <a :href="pageUrl(pg.path)" target="_blank" rel="noopener"
                 class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary" :data-title-tip="pg.path">
                <i class="ph ph-arrow-square-out text-sm"></i><span x-text="pg.label"></span>
              </a>
            </template>`;
    const PANEL = (r) => `
      <template x-if="open === ${r}.key && detail">
        <div class="flex flex-col min-h-0 gap-2 border-t border-base-300 pt-2 -mx-3 px-3" data-part="body">
          <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm pb-1">
            <span class="inline-flex items-baseline gap-1.5 min-w-0">
              <span class="font-mono text-base-content/50" x-text="'state/' + ${r}.file"></span>
              ${FILE_LINK(r)}
            </span>
            ${GRAIN(r)}
            ${USED_BY(r)}
          </div>
          ${TABS(r)}
          ${CONTENTS_TAB}
          ${HISTORY_TAB(r)}
          ${CALLS_TAB(r)}
        </div>
      </template>`;

    const REFRESH_BTN = (busy) =>
      `:class="${busy} ? 'btn-ghost text-success' : 'btn-success btn-soft'"`;

    // Every registry read below pins ref 'main': the state store is live shared
    // state written on main, so a preview selection must not move it.
    const REGISTRY = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
    const HUB = 'mehrlander/web-tools';
    // Commits listed per history: one page costs one call. The summary says
    // when the list is this window.
    const HIST_DEPTH = 20;

    // What one record in this store is.
    const GRAIN = (r) => `
      <span class="badge badge-ghost badge-sm font-normal gap-1 text-base-content/50"
            :data-title-tip="'One record per ' + ${r}.grain + ', over ' + ${r}.scope">
        <i class="ph ph-rows text-sm"></i><span x-text="'per ' + ${r}.grain"></span>
      </span>`;

    // Which views read a file comes from the `reads` column of the routes
    // manifest, read backwards (feedsOf); state-feeds.test.mjs holds that column
    // to what the views' code reads.
    const ROUTES_REPO = 'mehrlander/web-tools';
    const ROUTES_MANIFEST = 'docs/app-routes.csv';

    // The crawls' last runs, a run per key (the shell's saveCrawlCalls).
    const CALLS_PATH = 'state/calls.json';

    // How a view's chip is drawn: its label, copied from the manifest so that
    // the first paint has it, its icon, as estateNav draws it, and the shell
    // method a tap calls.
    const VIEWS = {
      branches: { label: 'Branches', icon: 'ph-git-branch',       go: 'goBranches' },
      activity: { label: 'Branches', icon: 'ph-git-branch',       go: 'goBranches' },
      sessions: { label: 'Sessions', icon: 'ph-terminal-window',  go: 'goSessions' },
      // The shell's row reads the file index for search: the sidebar finder
      // and the floor panel's Search page, which goSearch opens.
      shell:    { label: 'Shell',    icon: 'ph-magnifying-glass', go: 'goSearch' },
      map:      { label: 'Map',      icon: 'ph-compass',          go: 'goMap' },
      traffic:  { label: 'Traffic',  icon: 'ph-arrows-down-up',   go: 'goTraffic' },
      calls:    { label: 'Calls',    icon: 'ph-tray',             go: 'goWaiting' },
      props:    { label: 'Props',    icon: 'ph-target',           go: 'goProps' },
      docs:     { label: 'Context',  icon: 'ph-books',            go: 'goDocs' },
      inquiries: { label: 'Inquiries', icon: 'ph-seal-question', go: 'goInquiries' },
      research: { label: 'Research', icon: 'ph-flask',            go: 'goResearch' },
      rendered: { label: 'Rendered', icon: 'ph-monitor',          go: 'goRendered' },
    };

    // The registry caches the app crawls. `refresh` names a shell method, since
    // the shell is not up when this module registers. `records` names the field
    // that holds the file's records, which the history counts and compares
    // (recordsOf). `log` is the key its run is logged under in calls.json.
    const CACHES = [
      { key: 'configs', file: 'configs.json', label: 'Repo configs', icon: 'ph-sliders-horizontal',
        grain: 'repo', scope: 'every account repo', records: 'repos',
        cost: 'one config read per account repo',
        checkedKey: 'wt:configCacheCheckedAt', log: 'configs',
        refresh: 'refreshConfigs', busy: 'configRefreshing' },
      { key: 'activity', file: 'activity.json', label: 'Branches', icon: 'ph-git-branch',
        grain: 'repo', scope: 'estate members', records: 'repos', group: 'activity',
        stream: 'commits',
        cost: 'a quick pass in seconds, then a branch scan per repo that took a push',
        checkedKey: 'wt:activityCacheCheckedAt', log: 'activity',
        refresh: 'refreshActivity', busy: 'activityRefreshing' },
      // A leg of the activity crawl rather than a crawl of its own: it reads a
      // repo's file list only when the activity pass saw that repo's default
      // branch move, so it shares that row's press, throttle and busy flag.
      { key: 'files', file: 'files.json', label: 'File names', icon: 'ph-files',
        grain: 'repo', scope: 'estate members', records: 'repos', group: 'activity',
        cost: 'one tree read per repo whose default branch moved',
        checkedKey: 'wt:activityCacheCheckedAt', log: 'activity',
        refresh: 'refreshActivity', busy: 'activityRefreshing' },
      { key: 'sessions', file: 'sessions.json', label: 'Sessions', icon: 'ph-terminal-window',
        grain: 'session', scope: 'every captured record', records: 'rows', group: 'activity',
        stream: 'sessions',
        cost: 'one tree read plus a blob per new record',
        checkedKey: 'wt:sessionsCacheCheckedAt', log: 'sessions',
        refresh: 'refreshSessions', busy: 'sessionsRefreshing' },
    ];

    // Several caches under one press: `refresh` names the shell method that runs
    // them all.
    const GROUPS = {
      activity: { key: 'activity', label: 'Activity', icon: 'ph-pulse',
                  refresh: 'refreshActivityGroup' },
    };

    // Rebuilt by hand, about half an hour of model time. Its readers are pages,
    // which open at their own addresses, not views of the app.
    const OFFLINE = {
      key: 'entities', file: 'entities.json', label: 'Entity index', icon: 'ph-tag',
      grain: 'repo', scope: 'seven checkouts', records: 'repos',
      pages: [{ path: 'pages/entities.html', label: 'Entities' },
              { path: 'pages/citations.html', label: 'Citations' }],
      cost: '~30 min of model time over ~4,000 files in seven checkouts',
      builder: 'projects/text/instruments/concept-lab/build-entity-index.py',
      builderRepo: 'mehrlander/home', byHand: true,
    };

    // The sidebar titles of sessions, which only a signed-in browser can read. A
    // Dispatch session on the desktop exports them to a dated CSV and the
    // sessions crawl joins them onto its rows, so this is an input to the estate
    // and not a state/ file. The count is of the whole title column.
    const TITLES = {
      key: 'titles', label: 'Session titles', icon: 'ph-textbox',
      repo: 'mehrlander/chat-histories',
      // How it reaches a view, having no file of its own under state/.
      via: 'sessions',
      venue: 'a Dispatch capture on the desktop',
      why: 'The export is written by Dispatch, on the desktop where the browser login lives. '
         + 'It is attended, so a day the machine sleeps is a day with no export; nothing this '
         + 'page can press will produce one.',
    };
    // Where the newest titles came from session records instead of the export
    // (kits/repo-sessions-cache.js, "Titles seen in the records"), the row
    // describes that file, which is the registry's own.
    const TITLES_SEEN = {
      verb: 'last seen', venue: 'session records, read by the sessions crawl',
      why: 'The sessions crawl collects these from the session lists that sessions saved in their '
         + 'records. A session on no list keeps its name from the last sidebar export or its branch.',
    };

    // Written by the scheduled-tasks workflow when a task run inside it is due.
    // A workflow it dispatches keeps its last run in GitHub's own record.
    const SCHEDULED = {
      key: 'scheduled', file: 'scheduled-tasks.json', label: 'Scheduled tasks', icon: 'ph-clock-clockwise',
      grain: 'task', scope: 'the tasks run inside the scheduled-tasks workflow', records: 'tasks',
      writer: '.github/workflows/scheduled-tasks.yml',
    };


    // A row this view cannot refresh: `note` is the title-tip that says why, on
    // the row's name. `open` is its caret, where it has a file to read.
    const HAND_CARD = (r, note, meta, foot, open = '') => `
            <template x-if="${r}">
              <div :id="'state-' + ${r}.key"
                   class="rounded-box border border-dashed bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                   :class="item === ${r}.key ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
                <div class="flex items-start gap-2 min-w-0">
                  <div class="min-w-0 flex-1 flex items-baseline gap-2 flex-wrap">
                    <i class="ph text-lg text-base-content/50 self-center" :class="${r}.icon" data-part="meta"></i>
                    <span class="font-semibold" x-text="${r}.label" :data-title-tip="${note}" data-part="title"></span>
                  </div>${open}
                </div>
                <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base" data-part="meta">${meta}
                </div>${foot}
              </div>
            </template>`;
    // When it was written and by what.
    const WRITTEN = (r, verb, href, name) => `
                  <span class="flex items-center gap-1.5" :data-title-tip="${r}.builtAt || ${r}.unread || 'no commit found'">
                    <i class="ph ph-git-commit text-base-content/40"></i>
                    <span class="text-base-content/40">${verb}</span>
                    <span :class="${r}.stale ? 'text-warning font-medium' : 'text-base-content/70'" x-text="builtAgo(${r})"></span>
                  </span>
                  <span class="flex items-center gap-1.5 text-base-content/40">
                    <i class="ph ph-terminal"></i>
                    <a :href="${href}" target="_blank" rel="noopener"
                       class="font-mono text-sm hover:text-primary transition-colors" x-text="${name}"></a>
                  </span>`;
    const OFFLINE_CARD = HAND_CARD('offline', "'Rebuilding costs ' + offline.cost",
      WRITTEN('offline', 'built', 'hubGh(offline.builder, offline.builderRepo)', "offline.builderRepo.split('/')[1] + ': ' + offline.builder"),
      PANEL('offline'), FILE_CONTROLS('offline'));
    const SCHEDULED_CARD = HAND_CARD('scheduled', "'The scheduled-tasks workflow writes it from GitHub\\'s machines; a press here would be a second writer'",
      WRITTEN('scheduled', 'written', 'hubGh(scheduled.writer)', 'scheduled.writer'), `
                <template x-for="t in scheduled.tasks || []" :key="t.id">
                  <p class="text-sm text-base-content/70"><span class="font-mono" x-text="t.id"></span> <span x-text="t.line"></span></p>
                </template>
                <p x-show="scheduled.tasksErr" class="text-sm text-error" x-text="'The tasks could not be read: ' + scheduled.tasksErr"></p>
                <p x-show="scheduled.tasks && !scheduled.tasks.length" class="text-sm text-base-content/50">No task run inside the scheduled-tasks workflow has written yet.</p>`
      + PANEL('scheduled'), FILE_CONTROLS('scheduled'));
    const TITLES_CARD = HAND_CARD('titles', 'titles.why', `
                  <span class="flex items-center gap-1.5" :data-title-tip="titles.err || titles.at || 'no export read'">
                    <i class="ph ph-calendar-dot text-base-content/40"></i>
                    <span class="text-base-content/40" x-text="titles.verb || 'exported'"></span>
                    <span :class="titles.stale ? 'text-warning font-medium' : 'text-base-content/70'"
                          x-text="ago(titles.iso) || unreadOr(titles, 'unknown')"></span>
                  </span>
                  <span class="flex items-center gap-1.5" :data-title-tip="coverWhy()">
                    <i class="ph ph-textbox text-base-content/40"></i>
                    <span x-text="namedLine()" class="text-base-content/70 tabular-nums"></span>
                  </span>
                  <span class="flex items-center gap-1.5 text-base-content/40">
                    <i class="ph ph-arrow-u-down-left"></i>
                    <span x-text="titles.venue"></span>
                  </span>`, `
                <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm" data-part="links">
                  <span class="inline-flex items-baseline gap-1.5 min-w-0">
                    <span class="font-mono text-base-content/50 truncate"
                          x-text="titles.repo.split('/')[1] + '/' + (titles.from || 'no export')"></span>
                    <a x-show="titles.from" :href="titlesGh()" target="_blank" rel="noopener"
                       class="text-base-content/30 hover:text-primary transition-colors shrink-0"
                       :data-title-tip="'Open ' + titles.from + ' on GitHub'">
                      <i class="ph ph-github-logo"></i>
                    </a>
                  </span>
                  ${USED_BY('titles')}
                </div>`);

    // THE STRIP. Opening a file (its caret, or an address naming it) replaces
    // the card list with the files that have a panel, beside the picked one's
    // card and panel; All state, Escape and Back return to the cards.
    const STRIP = `
      <div x-show="stripOpen" x-cloak class="flex flex-col gap-2 min-w-0" data-at="state-strip"
           @keydown.escape.window="stripOpen && !$event.defaultPrevented && !window.swipeDeck?.top?.() && closeStrip()">
        <div class="flex items-center gap-2">
          <button type="button" @click="closeStrip()" class="btn btn-ghost btn-sm gap-1.5 text-base"
                  data-at="state-strip-close" data-title-tip="Back to all state (Esc)">
            <i class="ph ph-caret-left"></i><span>All state</span></button>
          <span class="font-mono text-sm text-base-content/50 tabular-nums"
                x-text="window.plural(stripIds.length, 'file')"></span>
        </div>
        <div x-ref="stStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem]" data-pattern="linked-swiper">
          <div x-ref="stStripList" role="listbox" aria-label="State files">
            <template x-for="k in stripIds" :key="k">
              <div :data-strow="k" role="option" tabindex="-1" aria-selected="false"
                   class="cursor-pointer border-l-4 border-base-300 bg-base-100 px-2.5 py-1.5 aria-selected:ring-2 aria-selected:ring-inset aria-selected:ring-primary">
                <div class="flex items-center gap-1.5 min-w-0">
                  <i class="ph text-base text-base-content/50 shrink-0" :class="stripRow(k).icon"></i>
                  <span class="text-sm font-semibold truncate" x-text="stripRow(k).label"></span>
                  <span class="ml-auto flex-none font-mono text-xs text-base-content/60 tabular-nums" x-text="stripRow(k).ago"></span>
                </div>
                <div class="font-mono text-xs text-base-content/50 truncate" x-text="'state/' + stripRow(k).file"></div>
              </div>
            </template>
          </div>
          <div x-ref="stStripCard"></div>
        </div>
      </div>`;

    const CARD = `
                <div :id="'state-' + r.key"
                     class="rounded-box border bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                     :class="item === r.key ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
                  <div class="flex items-start gap-2 min-w-0">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-baseline gap-2 flex-wrap">
                        <i class="ph text-lg text-base-content/50 self-center" :class="r.icon" data-part="meta"></i>
                        <span class="font-semibold" x-text="r.label" data-part="title"></span>
                        <!-- The rail and the age read the default branches alone. -->
                        <span x-show="r.stream === 'commits'" class="font-mono text-sm text-base-content/60" data-part="meta"
                              data-title-tip="Commits on each repository's default branch. A push to a working branch adds no mark.">main</span>
                      </div>
                    </div>
                    <!-- A grouped row's press is on its group's header. -->
                    <template x-if="!r.group">
                      <button @click="run(r)" :disabled="!authed() || busy(r)" data-part="actions"
                              class="btn btn-sm gap-1.5 shrink-0 min-w-[7rem] disabled:opacity-40 disabled:border-base-300"
                              ${REFRESH_BTN('busy(r)')}
                              :data-title-tip="refreshWhy(r)">
                        <i class="ph ph-arrows-clockwise text-base" :class="busy(r) && 'animate-spin'"></i>
                        <span x-text="busy(r) ? 'Running…' : 'Refresh'"></span>
                      </button>
                    </template>
                    ${FILE_CONTROLS('r')}
                  </div>

                  <div class="flex items-center gap-x-2 gap-y-1 flex-wrap text-base" data-part="meta">
                    <template x-if="checking(r)">
                      <span class="flex items-center gap-2 text-base-content/70">
                        <i class="ph ph-arrows-clockwise text-base-content/40 animate-spin"></i>
                        <span class="font-medium">checking…</span>
                      </span>
                    </template>
                    <template x-if="!checking(r)">
                      <span class="flex items-center gap-2">
                        <i class="ph ph-eye text-base-content/40"></i>
                        <span class="text-base-content/40">checked</span>
                        <span class="text-base-content/70 font-medium"
                              :data-title-tip="'This browser\\'s stamp (' + r.checkedKey + ')'"
                              x-text="checkedAgo(r.checkedKey) || 'not yet'"></span>
                      </span>
                    </template>
                    <span class="text-base-content/30">·</span>
                    <!-- "last change" is when the source last moved, "written" when
                         this file was last committed: never one for the other. -->
                    <span class="text-base-content/40"
                          x-text="r.stream ? 'last change' : 'written'"></span>
                    <span class="text-base-content/70" :data-title-tip="changeTitle(r)"
                          x-text="changeAgo(r)"></span>
                  </div>

                  ${TICKS('r')}

                  ${PROGRESS('r')}

                  ${PANEL('r')}
                </div>
`;

    // The group's own line. The ages stay on the rows that own them.
    const GROUP_HEAD = `
      <template x-if="g.group">
        <div class="flex items-center gap-2 px-1 pt-0.5" data-part="group">
          <i class="ph text-lg text-base-content/50" :class="g.group.icon" data-part="meta"></i>
          <span class="font-semibold" x-text="g.group.label"></span>
          <div class="grow"></div>
          <button @click="runGroup(g)" :disabled="!authed() || groupBusy(g)"
                  class="btn btn-sm gap-1.5 shrink-0 min-w-[7rem] disabled:opacity-40 disabled:border-base-300"
                  ${REFRESH_BTN('groupBusy(g)')}
                  :data-title-tip="groupWhy(g)">
            <i class="ph ph-arrows-clockwise text-base" :class="groupBusy(g) && 'animate-spin'"></i>
            <span x-text="groupBusy(g) ? 'Running…' : 'Refresh'"></span>
          </button>
        </div>
      </template>`;

    const AGES = 'Re-read the ages';
    return {
      description: 'State view: each file the estate derives and keeps in the private registry, and each cache this browser holds, with when it was last checked, when it last changed and what builds it.',

      rows: [],
      // key -> { ticks: [percent], n, newest, partial } : the 24h source strip
      pulse: {},
      pulseErr: {},      // key -> why its events could not be read
      _capped: {},       // key -> the moment from which its events are whole
      _events: {},       // key -> the events themselves, placed again each minute
      offline: null,     // the entity index row, resolved
      scheduled: null,   // the scheduled-tasks state row, resolved
      titles: null,      // the session-titles row, resolved
      loading: false,    // the ages are being read
      routeErr: '',      // why no row says which views use it
      // Every field this view writes is declared: one that is not is written on
      // the app's shell, where another view's of the same name shares it.
      // `_ends` holds what must stop with the view (destroy).
      _ends: new window.AbortController(), _fade: 0, _want: '', _vers: null,
      err: '',            // a read that failed
      note: '',           // a state that is not a failure (signed out)
      now: Date.now(),   // ticked so the ages move without a reload
      wireAt: 0,         // ticked by the traffic event, so the wire line redraws
      item: '',          // the row a link named (?item=), highlighted on arrival
      open: '',          // which row's panel is open; one at a time
      // THE STRIP (kits/linked-swiper.js): a pick opens the compact list of
      // the files with a panel beside the picked file's card and panel, as
      // the Sessions and Branches panes do. `stripOpen` shows it; `detail` is
      // true only inside the strip's cards, which is where a panel draws.
      stripOpen: false,
      detail: false,
      stripIds: [],
      tab: 'contents',   // which reading it shows; sticky across rows
      peekBusy: '',      // which row is fetching
      peekErr: '',
      peekText: '',      // the bytes, verbatim
      peekCopied: false,
      histBusy: '',
      histErr: '',
      histRows: [],      // [{sha, stamp, gap, gapMs}], newest first
      histDiff: {},      // interval index -> {busy, err, line, records[]}
      callsBusy: '',
      callsErr: '',
      callsRun: null,    // the logged last run for the open row
      graphQLRepo: 'all',
      graphQLLoading: false,
      graphQLErr: '',
      graphQLTab: 'response',
      graphQLCopied: false,

      template: `
        <div class="w-full">
          <div x-show="note" class="text-base text-base-content/50 mb-4 flex items-center gap-1.5">
            <i class="ph ph-info shrink-0"></i><span x-text="note"></span>
          </div>
          <div x-show="err" class="alert alert-error py-2 px-3 text-base mb-4" x-text="err"></div>

          ${STRIP}

          <!-- Responsive 2-column layout on desktop: derived caches on the left, activity discovery on the right -->
          <div x-show="!stripOpen" class="grid gap-6 @3xl:grid-cols-2 @3xl:items-start">
            <div class="min-w-0 flex flex-col" data-pattern="list" data-part="list">

              <!-- ── The registry's derived caches ────────────────────────────── -->
              <h3 class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-2 flex items-center gap-2" data-part="group">
            <span>Derived</span>
            <span class="font-sans normal-case tracking-normal text-base-content/30" x-text="registryShort() + '/state/'" data-part="meta"></span>
            <div class="grow"></div>
            <a :href="stateGh()" target="_blank" rel="noopener"
               class="flex items-center gap-1.5 text-base text-base-content/50 hover:text-primary px-2 py-1 rounded-lg hover:bg-base-200 transition-colors"
               data-title-tip="The registry's state/ folder on GitHub">
              <i class="ph ph-github-logo"></i><span class="hidden sm:inline">Registry</span>
            </a>
          </h3>
          <div class="flex flex-col gap-2 mb-8">
            <template x-for="g in rowGroups" :key="g.key">
              <div class="flex flex-col gap-2"
                   :class="g.group && 'rounded-box border border-base-300 bg-base-200/40 p-2'">
                ${GROUP_HEAD}
                <template x-for="r in g.rows" :key="r.key">
                  ${CARD}
                </template>
              </div>
            </template>

            <!-- Beside Sessions, whose cache the titles are joined onto. -->
            ${TITLES_CARD}
            ${OFFLINE_CARD}
            ${SCHEDULED_CARD}

          </div>

          <!-- ── This browser ────────────────────────────────────────────── -->
          <h3 class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-2" data-part="group"
              data-title-tip="Held in memory or by the browser, gone on reload. Not estate state, and neither control writes anything">This browser</h3>
          <div class="flex flex-col gap-2">
            <div id="state-search"
                 class="rounded-box border bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                 :class="item === 'search' ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
              <div class="flex items-start gap-2 min-w-0">
                <div class="min-w-0 flex-1">
                  <div class="flex items-baseline gap-2 flex-wrap">
                    <span class="font-semibold" data-part="title"><i class="ph ph-magnifying-glass text-lg text-base-content/50 align-middle mr-1.5"></i>Search caches</span>
                    <span class="badge badge-ghost badge-sm font-normal gap-1 text-base-content/50" data-part="meta"
                          data-title-tip="One record per repo tree, plus one per session record read">
                      <i class="ph ph-rows text-sm"></i><span>per tree</span>
                    </span>
                  </div>
                </div>
                <button @click="clearSearch()" class="btn btn-sm btn-outline gap-1.5 shrink-0" data-part="actions" data-title-tip="Forget them, so the next search reads fresh">
                  <i class="ph ph-eraser"></i><span>Clear</span>
                </button>
              </div>
              <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base">
                <span class="text-base-content/70 font-mono" x-text="searchLine()" data-part="meta"></span>
                <span class="flex items-center gap-1.5" data-part="meta">
                  <i class="ph ph-eraser text-base-content/40"></i>
                  <span class="text-base-content/40">cleared</span>
                  <span class="text-base-content/70" x-text="searchClearedAgo()"></span>
                </span>
                <div class="grow"></div>
                <button @click="goView('shell')" data-part="links" class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                        data-title-tip="Open Search">
                  <i class="ph ph-magnifying-glass text-sm"></i><span>Search</span>
                </button>
              </div>
            </div>

            <div id="state-page"
                 class="rounded-box border bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                 :class="item === 'page' ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
              <div class="flex items-start gap-2 min-w-0">
                <div class="min-w-0 flex-1">
                  <span class="font-semibold" data-part="title"><i class="ph ph-browser text-lg text-base-content/50 align-middle mr-1.5"></i>This page</span>
                </div>
                <button @click="hardRefresh()" class="btn btn-sm btn-outline gap-1.5 shrink-0" data-part="actions"
                        data-title-tip="Clear Cache Storage and reload bypassing the HTTP cache">
                  <i class="ph ph-arrows-clockwise"></i><span>Reload</span>
                </button>
              </div>
              <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base">
                <span class="flex items-center gap-1.5" data-part="meta">
                  <i class="ph ph-clock text-base-content/40"></i>
                  <span class="text-base-content/40">loaded</span>
                  <span class="text-base-content/70" x-text="loadedAgo()"></span>
                </span>
                <span class="text-base-content/40 font-mono text-sm" x-text="libRef()" data-part="meta"></span>
                <div class="grow"></div>
                <button @click="goView('traffic')" data-part="links" class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                        data-title-tip="What this page has fetched since it loaded, and which job fetched it">
                  <i class="ph ph-arrows-down-up text-sm"></i><span>Traffic</span>
                </button>
              </div>
            </div>
          </div>

            </div>

            <!-- ── Activity Discovery (GraphQL Inspector) ────────────────── -->
            <div class="min-w-0 flex flex-col">
              <h3 class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-2 flex items-center gap-2 min-h-8">
                <span>Discovery</span>
                <span class="badge badge-sm badge-ghost font-mono text-xs normal-case">GraphQL</span>
                <div class="grow"></div>
                <button x-show="currentGraphQL" @click="fetchActivityGraphQL(graphQLRepo, true)" :disabled="graphQLLoading"
                        class="btn btn-ghost btn-sm gap-1.5 text-primary" data-title-tip="Send live GraphQL query to GitHub">
                  <i class="ph" :class="graphQLLoading ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                  <span x-text="graphQLLoading ? 'Querying…' : (graphQLRepo === 'all' ? 'Fetch all live' : 'Fetch live')"></span>
                </button>
              </h3>

              <div class="rounded-box border border-base-300 bg-base-100 p-3 shadow-sm flex flex-col gap-3">
                <!-- Top bar: Operation name & Repo selector -->
                <div class="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-base-200">
                  <div class="flex items-center gap-2">
                    <i class="ph ph-brackets-curly text-primary text-lg"></i>
                    <span class="font-semibold text-base">BranchesDatedSessions</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <label class="text-xs text-base-content/60">Repo:</label>
                    <select x-model="graphQLRepo" @change="fetchActivityGraphQL(graphQLRepo, false)"
                            class="select select-bordered select-xs font-mono">
                      <template x-for="r in graphQLReposList" :key="r">
                        <option :value="r" x-text="r === 'all' ? 'All Repositories (' + (graphQLReposList.length - 1) + ')' : (r.split('/')[1] || r)"></option>
                      </template>
                    </select>
                  </div>
                </div>

                <!-- Error message if any -->
                <div x-show="graphQLErr" class="rounded-lg bg-error/10 border border-error/30 text-error p-2.5 text-xs font-mono whitespace-pre-line"
                     x-text="graphQLErr"></div>

                <!-- Metrics bar -->
                <div x-show="currentGraphQL" class="flex items-center flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/60 font-mono py-1 border-b border-base-200">
                  <span>Queried: <span class="text-base-content font-medium" x-text="currentGraphQL?.at ? (new Date(currentGraphQL.at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', second:'2-digit'})) : 'live'"></span></span>
                  <span x-show="currentGraphQL?.duration != null">Duration: <span class="text-base-content font-medium" x-text="(currentGraphQL?.duration ?? 0) + 'ms' + (currentGraphQL?.isAll ? ' (' + (currentGraphQL?.repoCount ?? 0) + ' repos)' : '')"></span></span>
                  <span>Branches: <span class="text-base-content font-semibold" x-text="currentGraphQL?.branches?.length ?? currentGraphQL?.branchesCount ?? 0"></span></span>
                  <span>Sessions linked: <span class="text-primary font-semibold" x-text="currentGraphQL?.sessions ? Object.keys(currentGraphQL.sessions).length : (currentGraphQL?.sessionsCount ?? 0)"></span></span>
                  <span x-show="currentGraphQL?.isAll">Scope: <span class="text-primary font-semibold" x-text="(currentGraphQL?.repoCount ?? 0) + ' repos'"></span></span>
                  <span>Order: <span class="text-success">TAG_COMMIT_DATE</span></span>
                </div>

                <!-- Sub-tabs header & Copy button -->
                <div class="flex items-center justify-between border-b border-base-200 pb-1">
                  <div class="flex items-center gap-1">
                    <button @click="graphQLTab = 'response'"
                            class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors"
                            :class="graphQLTab === 'response' ? 'bg-primary/10 text-primary font-semibold' : 'text-base-content/60 hover:text-base-content'">
                      Response JSON
                    </button>
                    <button @click="graphQLTab = 'extracted'"
                            class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors"
                            :class="graphQLTab === 'extracted' ? 'bg-primary/10 text-primary font-semibold' : 'text-base-content/60 hover:text-base-content'">
                      Extracted Data (<span x-text="currentGraphQL?.branches?.length ?? currentGraphQL?.branchesCount ?? 0"></span>)
                    </button>
                    <button @click="graphQLTab = 'query'"
                            class="px-2.5 py-1 text-xs font-medium rounded-md transition-colors"
                            :class="graphQLTab === 'query' ? 'bg-primary/10 text-primary font-semibold' : 'text-base-content/60 hover:text-base-content'">
                      Query & Variables
                    </button>
                  </div>
                  <button @click="copyGraphQLText(graphQLTab === 'query' ? currentGraphQL?.query : (graphQLTab === 'extracted' ? currentGraphQL?.branches : currentGraphQL?.raw))"
                          class="btn btn-ghost btn-xs gap-1 text-xs text-base-content/60 hover:text-base-content"
                          data-title-tip="Copy current tab contents">
                    <i class="ph" :class="graphQLCopied ? 'ph-check text-success' : 'ph-copy'"></i>
                    <span x-text="graphQLCopied ? 'Copied!' : 'Copy'"></span>
                  </button>
                </div>

                <!-- Sub-tab 1: Raw Response JSON -->
                <div x-show="graphQLTab === 'response'">
                  <div x-show="!currentGraphQL && !graphQLLoading" class="text-xs text-base-content/50 py-6 text-center">
                    <button @click="fetchActivityGraphQL(graphQLRepo, true)" class="btn btn-sm btn-primary btn-soft gap-1.5" data-at="graphql-fetch">
                      <i class="ph ph-arrows-clockwise text-base"></i><span x-text="graphQLRepo === 'all' ? 'Fetch all live' : 'Fetch live'"></span></button>
                  </div>
                  <div x-show="graphQLLoading" class="flex justify-center py-8">
                    <span class="loading loading-dots loading-sm opacity-40"></span>
                  </div>
                  <pre x-show="currentGraphQL && !graphQLLoading"
                       class="bg-base-200/80 rounded-lg p-3 text-xs font-mono max-h-[30rem] overflow-y-auto overflow-x-auto text-base-content/80 select-all leading-relaxed"
                       x-text="currentGraphQL?.raw ? JSON.stringify(currentGraphQL.raw, null, 2) : 'No raw response available'"></pre>
                </div>

                <!-- Sub-tab 2: Extracted Data Table -->
                <div x-show="graphQLTab === 'extracted'" class="overflow-x-auto max-h-[30rem] overflow-y-auto border border-base-200 rounded-lg">
                  <table class="table table-xs w-full">
                    <thead>
                      <tr class="text-base-content/60 bg-base-200/60 border-b border-base-200">
                        <th x-show="currentGraphQL?.isAll">Repo</th>
                        <th>Branch</th>
                        <th>Committed</th>
                        <th>Headline</th>
                        <th>Session Trailer</th>
                      </tr>
                    </thead>
                    <tbody>
                      <template x-for="b in (currentGraphQL?.branches || [])" :key="(b.repo || '') + '@' + b.name">
                        <tr class="border-b border-base-200/40 hover:bg-base-200/30 font-mono text-xs">
                          <td x-show="currentGraphQL?.isAll" class="text-base-content/60 font-sans font-medium" x-text="b.repo ? b.repo.split('/').pop() : ''"></td>
                          <td class="font-semibold text-primary" x-text="b.name"></td>
                          <td class="whitespace-nowrap text-base-content/60" x-text="b.ago || (stamp(b.committedDate) || b.date)"></td>
                          <td class="truncate max-w-xs text-base-content/80 font-sans" :data-title-tip="b.subject || b.headline" x-text="b.subject || b.headline"></td>
                          <td class="whitespace-nowrap">
                            <template x-if="b.sessionUrl">
                              <a :href="b.sessionUrl" target="_blank" rel="noopener"
                                 class="badge badge-xs badge-primary badge-outline gap-1 font-mono hover:badge-primary"
                                 :data-title-tip="b.sessionUrl">
                                <i class="ph ph-arrow-square-out text-[10px]"></i>
                                <span x-text="b.sessionUrl.split('/').pop().slice(0, 15) + '…'"></span>
                              </a>
                            </template>
                            <template x-if="!b.sessionUrl">
                              <span class="text-base-content/30 italic font-sans text-xs">none</span>
                            </template>
                          </td>
                        </tr>
                      </template>
                    </tbody>
                  </table>
                </div>

                <!-- Sub-tab 3: GraphQL Query & Variables -->
                <div x-show="graphQLTab === 'query'" class="space-y-2">
                  <div>
                    <div class="text-xs font-semibold text-base-content/70 mb-1">Query Document</div>
                    <pre class="bg-base-200/80 rounded-lg p-3 text-xs font-mono max-h-56 overflow-y-auto overflow-x-auto text-base-content/80 select-all leading-relaxed"
                         x-text="currentGraphQL?.query || (window.GH?.queries?.branchesDatedSessions || 'query BranchesDatedSessions...')"></pre>
                  </div>
                  <div>
                    <div class="text-xs font-semibold text-base-content/70 mb-1">Variables</div>
                    <pre class="bg-base-200/80 rounded-lg p-3 text-xs font-mono max-h-32 overflow-y-auto overflow-x-auto text-base-content/80 select-all"
                         x-text="currentGraphQL?.isAll ? JSON.stringify((currentGraphQL.repos || []).map(r => ({ owner: r.split('/')[0], name: r.split('/')[1] })), null, 2) : (currentGraphQL?.variables ? JSON.stringify(currentGraphQL.variables, null, 2) : '{}')"></pre>
                  </div>
                </div>

              </div>
            </div>

          </div>
        </div>
      `,

      init() {
        window.mountTemplate(this);
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('state', { model: /* view-model */ {
          shape: 'mixed', row: 'One derived record the estate keeps, such as a cache file; under This browser, the search caches and the page itself; in the Discovery table beside them, one branch from a live query.',
          key: 'the entry\'s key (configs, activity, files, sessions, entities, scheduled, titles; search and page under This browser); in Discovery, repository and branch name',
          sources: [
            { source: 'memory:the CACHES, OFFLINE, SCHEDULED and TITLES constants in state-view.js', kind: 'browser', role: 'base', note: 'the rows are written in the component, not read from a file' },
            { source: 'GET /repos/{owner}/{repo}/contents/state', kind: 'endpoint', role: 'joined', on: 'file name', note: 'the file\'s size' },
            { source: 'GET /repos/{owner}/{repo}/commits?path=state/{file}', kind: 'endpoint', role: 'joined', on: 'file name', note: 'when the file was last written; read again at 20 commits for an opened row\'s history' },
            { source: 'localStorage:wt:configCacheCheckedAt', kind: 'browser', role: 'joined', on: 'the entry\'s checkedKey', note: 'when this browser last checked the cache' },
            { source: 'localStorage:wt:activityCacheCheckedAt', kind: 'browser', role: 'joined', on: 'the entry\'s checkedKey', note: 'when this browser last checked; Branches and File names share it' },
            { source: 'localStorage:wt:sessionsCacheCheckedAt', kind: 'browser', role: 'joined', on: 'the entry\'s checkedKey', note: 'when this browser last checked the cache' },
            { source: 'mehrlander/web-tools-private:state/activity.json', kind: 'file', role: 'joined', on: 'entry key', note: 'the commit ticks on the Branches row' },
            { source: 'mehrlander/web-tools-private:state/sessions.json', kind: 'file', role: 'joined', on: 'entry key', note: 'the session ticks on the Sessions row, and the Session titles counts' },
            { source: 'mehrlander/web-tools-private:state/scheduled-tasks.json', kind: 'file', role: 'joined', on: 'entry key', note: 'each task\'s last run, as lines in the Scheduled tasks card' },
            { source: 'mehrlander/web-tools:docs/app-routes.csv', kind: 'file', role: 'joined', on: 'entry key, listed in the route\'s reads column', note: 'which views use the cache' },
            { source: 'POST /graphql (BranchesDatedSessions)', kind: 'endpoint', role: 'base', note: 'the Discovery table\'s branches, one query a repository, on Fetch live or from earlier queries this page made' },
            { source: 'mehrlander/web-tools-private:state/configs.json', kind: 'file', role: 'joined', on: 'repository name', note: 'which repositories Discovery queries; read from shell memory' },
            { source: 'memory:EstateSearch.stats()', kind: 'browser', role: 'joined', on: 'the Search caches entry', note: 'trees and records held, and when last cleared' },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('state', { refresh: [{
          label: AGES, kind: 're-read', default: true, run: () => this.load('tap') }] });
        this.load();
        window.GH.job('State: route reads', 'arrival', () => this.loadRouteReads());
        // The addressed row. The shell parked it on arrival and announces every
        // later aim, so a second age pill moves the highlight in a view that is
        // already up. Rows carry `id="state-<key>"`, which makes the anchor a
        // real element rather than a scroll offset computed here.
        this.aim(window.__app?.stateItem);
        const { signal } = this._ends, on = (name, fn) => document.addEventListener('web-tools:' + name, fn, { signal });
        on('state-item', (e) => this.aim(e.detail));
        // A minute is the resolution GH.ago reports below an hour.
        const tick = setInterval(() => { this.now = Date.now(); this.restrip(); }, 60_000);
        signal.addEventListener('abort', () => clearInterval(tick));
        // A crawl has finished. The Calls tab, when it is open, reads the run
        // that just ended.
        const done = () => {
          this.load('crawl');
          const r = this.rowOf(this.open);
          if (r && this.tab === 'calls') this.loadCalls(r);
        };
        for (const key of ['configs', 'activity', 'sessions']) on(key + '-refreshed', done);
        // A crawl this view's own arrival started (goState in the shell). One
        // look moves `checked`, a stamp in this browser; the settled pass reads
        // the ages again, since a crawl that committed moved `written` too.
        on('cache-checked', (e) => { if (e.detail?.settled) this.load('crawl'); else this.now = Date.now(); });
        // A deep link mounts this before the token is known.
        on('auth-state', (e) => { if (e.detail === 'auth') this.load(); });
        // Coalesced to one event per 250ms in gh-boot; the getters read the
        // ledger directly.
        window.addEventListener('traffic', () => { this.wireAt = Date.now(); }, { signal });
      },
      destroy() {
        // Before the card it holds goes: a kit left alive would take the next
        // visit's taps.
        this.dropStrip();
        this._ends.abort();
        clearTimeout(this._noteT);
        clearTimeout(this._fade);
        window.TitleTip?.close?.();
        window.ViewDeclarations?.forget?.('state', AGES);
      },

      // The addressed row (`&item=`): a file with a panel opens the strip on
      // it, no item closes the strip, and any other row is brought into view
      // and tinted for a few seconds.
      aim(key) {
        key = key || '';
        if (!key) { if (this.stripOpen) this.dropStrip(); }
        else if (this.rowOf(key)) { this.item = ''; return void this.openStrip(key); }
        else if (this.stripOpen) this.dropStrip();
        this.item = key || '';
        clearTimeout(this._fade);
        if (!this.item) return;
        // kits/land.js scrolls; the tint is the cards' own :class over `item`.
        this.$nextTick(async () => {
          const el = document.getElementById('state-' + this.item);
          if (!el) return;
          if (!window.Land && window.gh?.load) {
            try { await window.gh.load('kits/land.js'); } catch { /* fall through */ }
          }
          if (window.Land) window.Land.mark(el, { tint: false });
          else el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        });
        this._fade = setTimeout(() => { this.item = ''; }, 4000);
      },

      authed() { return !!window.__app?.hasToken?.(); },

      // ── Consumers ───────────────────────────────────────────────────────
      routeReads: {},          // view key -> [source key]
      async loadRouteReads() {
        if (Object.keys(this.routeReads).length) return;
        try {
          // No ref: read where the selection puts web-tools, as the app does.
          const gh = new window.GH({ token: window.TOKEN, repo: ROUTES_REPO });
          const rows = window.Csv.rows((await gh.get(ROUTES_MANIFEST)).text);
          const out = {};
          for (const r of rows) {
            const list = window.Csv.list(r.reads).filter(Boolean);
            if (list.length) out[r.key] = list;
          }
          this.routeReads = out;
        } catch (e) {
          this.routeErr = window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'The files do not say which views use them' });
        }
      },
      feedsOf(key) {
        return Object.keys(this.routeReads).filter(v => this.routeReads[v].includes(key));
      },
      viewLabel(v) { return VIEWS[v]?.label || v; },
      viewIcon(v) { return VIEWS[v]?.icon || 'ph-square'; },
      goView(v) { const go = VIEWS[v]?.go; if (go) window.__app?.[go]?.(); },
      pageUrl(path) { return 'https://mehrlander.github.io/web-tools/' + path; },

      // ── Opening a row ───────────────────────────────────────────────────
      // The caret opens the strip on its row (STRIP), pushing one history
      // entry; inside the strip a pick moves it (select). The tab stays, so a
      // reader working through the histories keeps getting histories.
      async toggleOpen(r) {
        if (!this.authed()) return;
        if (this.open === r.key) return this.closeStrip();
        if (stripKit) { stripKit.pick(r.key, 'list'); return; }
        return this.openStrip(r.key, { push: true });
      },
      // The row whose panel shows: its readings reset and its open tab read.
      async select(r) {
        if (!r || this.open === r.key) return;
        this.open = r.key;
        this.peekErr = ''; this.peekText = ''; this.peekCopied = false;
        this.histErr = ''; this.histRows = []; this.histDiff = {};
        this.callsErr = ''; this.callsRun = null;
        if (this.tab === 'calls' && !r.log) this.tab = 'contents';
        await this.load1(r);
      },
      // Switch reading. Each tab loads on its first showing for this row and
      // then holds, so flipping back and forth costs nothing.
      async showTab(r, t) {
        if (this.tab === t) return;
        this.tab = t;
        await this.load1(r);
      },
      // Whichever reading the open tab needs, if it is not already in hand.
      async load1(r) {
        if (this.tab === 'contents') { if (!this.peekText && !this.peekErr) await this.loadContents(r); }
        else if (this.tab === 'calls') { if (!this.callsRun && !this.callsErr) await this.loadCalls(r); }
        else if (!this.histRows.length && !this.histErr) await this.loadHistory(r);
      },
      // ── The strip ───────────────────────────────────────────────────────
      // The rows with a panel, in the order the cards show them.
      panelRows() {
        return [...this.rowGroups.flatMap(g => g.rows), this.offline, this.scheduled].filter(r => r && r.file);
      },
      rowOf(k) { return this.panelRows().find(r => r.key === k) || null; },
      stripRow(k) {
        const r = this.rowOf(k) || {};
        return { icon: r.icon || 'ph-file', label: r.label || k, file: r.file || '',
                 ago: this.checkedAgo(r.checkedKey) || this.ago(r.builtAt) || this.changeAgo(r) };
      },
      // The detail of one file: its card, then its panel, in a scope that
      // says so (`detail`) and names the row the card's markup reads (`r`).
      stripCard(k) {
        if (k === this.offline?.key) return `<div x-data="{ detail: true }" class="flex flex-col gap-2">${OFFLINE_CARD}</div>`;
        if (k === this.scheduled?.key) return `<div x-data="{ detail: true }" class="flex flex-col gap-2">${SCHEDULED_CARD}</div>`;
        return `<div x-data="{ detail: true, get r(){ return rowOf(${JSON.stringify(k).replace(/"/g, "'")}) } }" class="flex flex-col gap-2">`
          + `<template x-if="r">${CARD}</template></div>`;
      },
      // `push`: a pick from the cards takes one history entry, so Back closes
      // the strip as All state does. An address (an age pill, Back, a link)
      // opens it in place.
      async openStrip(key, { push = false } = {}) {
        const r = this.rowOf(key);
        if (!r) return;
        // A link lands before the token does: held, and opened by load().
        if (!this.authed()) { this._want = key; return; }
        if (stripKit) { stripKit.pick(key, 'api'); return; }
        // The reading starts at once; the strip mounts beside it, and without
        // its kit the panel's state is read all the same.
        const reading = this.select(r);
        window.__app?.setStateItem?.(key, { push });
        try {
          for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await window.gh.load(k);
        } catch (e) { console.warn('state strip:', e?.message || e); }
        if (!window.linkedSwiper || this.open !== key) return reading;
        const sc = scrollerOf(this.$root);
        listPlace = sc ? { s: sc, top: sc.scrollTop } : null;
        this.stripIds = this.panelRows().map(x => x.key);
        this.stripOpen = true;
        await this.$nextTick();
        const root = this.$refs.stStrip, list = this.$refs.stStripList, card = this.$refs.stStripCard;
        if (!root || !list || !card || !this.stripOpen) return reading;
        const ids = [...this.stripIds];
        const heads = ids.map(k => ({ ...this.stripRow(k) }));
        stripKit = window.linkedSwiper.attach({
          root, list, detail: card, key: 'strow', noun: 'file',
          dragSplitter: 'web-tools:state-strip', listMax: 'max-h-[36dvh]',
          ids: () => ids,
          sel: () => this.open,
          // The head Inquiries draws: the file's icon, then the kit's title
          // and arrows. Read at open, not here: head() runs inside a card's
          // effects, and reading rows there makes the effect depend on them.
          head: ({ i, n, tight }) => `<i class="ph ${heads[i]?.icon || 'ph-file'} mr-2 flex-none text-lg text-base-content/60" aria-hidden="true"></i>`
            + window.linkedSwiper.head({ title: heads[i]?.label || '' }, i, n, 'file', { tight }),
          // A frame the strip had waiting may come after it is closed.
          body: (id, el) => { if (!this.stripOpen) return; el.innerHTML = this.stripCard(id); Alpine.initTree(el.firstElementChild); },
          release: (i, el) => clear(el),
          onPick: (id) => { this.select(this.rowOf(id)); window.__app?.setStateItem?.(id); },
        });
        const box = root.closest('[data-at]');
        if (box && box.getBoundingClientRect().bottom > window.innerHeight) box.scrollIntoView({ block: 'start', behavior: 'instant' });
        return reading;
      },
      // Where the open pushed the entry it stands on, the close is Back, and
      // the restore Back runs closes the strip (aim); otherwise it closes in place.
      closeStrip() {
        if (window.history.state?.wtStrip === 'state') { window.history.back(); return; }
        this.dropStrip();
        window.__app?.setStateItem?.('');
      },
      dropStrip() {
        if (stripKit) { stripKit.destroy(); stripKit = null; }
        clear(this.$refs.stStripCard);
        this.stripOpen = false; this.open = ''; this.stripIds = [];
        const p = listPlace; listPlace = null;
        if (p) this.$nextTick(() => requestAnimationFrame(() => { p.s.scrollTop = p.top; }));
      },
      busyRow(r) { return [this.peekBusy, this.histBusy, this.callsBusy].includes(r.key); },

      // One reading of the open row: `kind` is peek, hist or calls. It is
      // undefined after a failure, and once another row is open, whose panel a
      // late answer or a late error must not reach.
      async reading(kind, r, read) {
        const here = () => this.open === r.key;
        this[kind + 'Err'] = ''; this[kind + 'Busy'] = r.key;
        try {
          const got = await window.GH.job('State: ' + { peek: 'contents', hist: 'history', calls: 'calls' }[kind] + ' of ' + r.file, 'tap', () => read(this.registry()));
          return here() ? got : undefined;
        } catch (e) { if (here()) this[kind + 'Err'] = window.GH.why(e); }
        finally { if (this[kind + 'Busy'] === r.key) this[kind + 'Busy'] = ''; }
      },
      registry(ref = 'main') { return new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref }); },
      // Read again at each opening: what is committed right now.
      async loadContents(r) {
        this.peekText = '';
        const file = await this.reading('peek', r, (reg) => reg.get('state/' + r.file));
        if (file) this.peekText = file.text;
      },
      copyPeek() { return this.copy(this.peekText, 'peekCopied'); },
      // Onto the clipboard, with a tick in `field` for a moment.
      async copy(text, field) {
        if (!await window.copy.text(text)) return Alpine.store('toast')?.('warning-circle', 'Copy failed', 'alert-warning', 3800);
        this[field] = true;
        setTimeout(() => { this[field] = false; }, 1600);
      },
      // ── The history ─────────────────────────────────────────────────────
      async loadHistory(r) {
        this.histRows = []; this.histDiff = {};
        const commits = await this.reading('hist', r, (reg) => reg.history('state/' + r.file, HIST_DEPTH));
        if (!commits) return;
        this.histRows = commits.map((c, i) => {
          const prev = commits[i + 1];            // the older neighbour
          const gapMs = prev ? +new Date(c.date) - +new Date(prev.date) : 0;
          return { sha: c.sha, date: c.date, stamp: this.stamp(c.date), gapMs, gap: gapMs ? '+' + this.humanMs(gapMs) : '' };
        });
        // The newest version carries the `runs` ring, over the same twenty, so
        // one read fills the duration column, and it is the version the first
        // interval would ask for.
        if (!commits[0]) return;
        try {
          const { runs } = await this.version(commits[0].sha, r.file);
          if (this.open === r.key) this.attachRuns(runs);
        } catch (e) { window.__note?.(e, { where: WHERE, why: 'The history of ' + r.file + ' shows no durations' }); }
      },

      // Hang each run record on the commit it produced, matched by interval
      // rather than by position: commits predate the ring, so the two lists do
      // not line up and a positional join would shift every duration by one the
      // first time it met an older commit.
      attachRuns(runs) {
        if (!Array.isArray(runs) || !runs.length) return;
        const matched = window.CrawlRuns.matchRuns(this.histRows, runs);
        this.histRows = this.histRows.map((h, i) => {
          const run = matched[i];
          if (!run) return h;
          const parts = ['checked ' + run.checked, run.read != null ? 'read ' + run.read : '',
                         run.changed != null ? run.changed + ' changed' : '',
                         run.deferred ? run.deferred + ' deferred' : '',
                         run.failed ? run.failed + ' failed' : '',
                         run.pass ? 'the ' + run.pass + ' pass' : ''].filter(Boolean);
          return { ...h, run, took: this.humanSecs(run.ms), runWhy: parts.join(' · ') };
        });
      },

      // How often this store changes, and what a run of it costs: medians, which
      // one long quiet stretch or one cold scan does not set.
      histSummary() {
        const n = this.histRows.length;
        if (!n) return 'no commits found';
        const mid = (xs) => { const s = xs.filter(Boolean).sort((a, b) => a - b);
                              return s.length ? s[Math.floor(s.length / 2)] : 0; };
        const med = mid(this.histRows.map(h => h.gapMs));
        const took = mid(this.histRows.map(h => h.run?.ms));
        const span = n > 1 ? +new Date(this.histRows[0].date) - +new Date(this.histRows[n - 1].date) : 0;
        return [
          window.plural(n, 'change') + (n === HIST_DEPTH ? ' (the window)' : ''),
          span ? 'over ' + this.humanMs(span) : '',
          med ? 'typically ' + this.humanMs(med) + ' apart' : '',
          took ? this.humanSecs(took) + ' a run' : '',
        ].filter(Boolean).join(' · ');
      },

      // What changed across one interval, read from the two committed versions.
      // A second tap closes it.
      async diffAt(r, i) {
        const cur = this.histDiff[i];
        if (cur?.busy) return;
        if (cur) { const { [i]: _drop, ...rest } = this.histDiff; this.histDiff = rest; return; }
        const rows = this.histRows, put = (d) => { if (this.histRows === rows) this.histDiff = { ...this.histDiff, [i]: d }; };
        put({ busy: true, line: 'reading ' + r.file + ' at both commits…' });
        try {
          const [next, prev] = await window.GH.job('State: a change to ' + r.file, 'tap', () => Promise.all([
            this.version(rows[i].sha, r.file), this.version(rows[i + 1].sha, r.file)]));
          const records = this.changedRecords(r, prev, next);
          const total = Object.keys(this.recordsOf(next, r)).length;
          const noun = r.grain + (total === 1 ? '' : 's');
          // No records at all is a version this cannot count, not "nothing changed".
          put({ records, line: !total ? 'no ' + noun + ' to count'
            : records.length ? records.length + ' of ' + total + ' ' + noun + ' changed · ' + Math.round(records.length / total * 100) + '%'
            : 'no ' + r.grain + ' changed' });
        } catch (e) { put({ err: window.GH.why(e), line: 'failed' }); }
      },

      // A committed version of the file, parsed and kept: a sha cannot move.
      async version(sha, file) {
        this._vers ||= new Map();
        const key = sha + ':' + file;
        if (!this._vers.has(key)) {
          this._vers.set(key, JSON.parse((await this.registry(sha).get('state/' + file)).text));
        }
        return this._vers.get(key);
      },

      // One cache document's records as a map. A list (the sessions rows)
      // keys by id; an older sessions file with no rows is read through the
      // `byPath` copy it carried instead.
      recordsOf(doc, r) {
        const v = doc?.[r.records];
        if (Array.isArray(v)) return Object.fromEntries(v.map(x => [x.id || x.path || x.sha, x]));
        return v || doc?.byPath || {};
      },
      // Which records differ between two versions, by each store's own
      // fingerprint, which is what its crawl commits on: `hash`, with the
      // alignment grade's `alignHash`, or the blob `sha`. The entity index keeps
      // none, so its records are compared whole.
      changedRecords(r, prev, next) {
        const pr = this.recordsOf(prev, r), nx = this.recordsOf(next, r);
        const fp = (e) => {
          if (e == null) return '\0null';
          if (e.hash != null) return String(e.hash) + (e.alignHash ? '·' + e.alignHash : '');
          if (e.sha) return String(e.sha);
          try { return JSON.stringify(e); } catch { return ''; }
        };
        const keys = [...new Set([...Object.keys(pr), ...Object.keys(nx)])].sort();
        const out = [];
        for (const k of keys) {
          const kind = !(k in pr) ? 'added' : !(k in nx) ? 'removed'
                     : fp(pr[k]) !== fp(nx[k]) ? 'changed' : '';
          if (kind) out.push({ key: this.shortKey(k), kind });
        }
        return out;
      },
      // Chips are read at a glance and the owner is the same on every row, so
      // the account prefix and the sessions store's path scaffolding are noise.
      shortKey(k) {
        return k.replace(/^mehrlander\//, '')
                .replace(/^sessions\/\d{4}\/\d{2}\//, '').replace(/\.json$/, '');
      },
      // Month, day and time, on the reader's own clock.
      stamp(iso) {
        const d = new Date(iso || NaN), two = (n) => String(n).padStart(2, '0');
        return isNaN(d) ? '' : two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
      },

      registryShort() { return REGISTRY().split('/')[1] || REGISTRY(); },
      stateGh() { return window.RepoAddress.github.tree(REGISTRY(), 'main', 'state'); },
      fileGh(f) { return window.RepoAddress.github.blob(REGISTRY(), 'main', 'state/' + f); },
      // The peek address for that same file: `owner/repo@ref:path`, the one
      // shape source-peek parses. Same ref the link points at, or the card and
      // the jump would show different bytes.
      peekAddr(f) { return REGISTRY() + '@main:state/' + f; },
      hubGh(p, repo) { return window.RepoAddress.github.blob(repo || HUB, 'main', p); },
      // Each task's last run, a line apiece, as the workflow recorded it.
      async scheduledTasks(reg) {
        try {
          const file = await window.GH.found(reg.get('state/' + SCHEDULED.file));
          return { tasks: Object.entries(file ? JSON.parse(file.text).tasks || {} : {}).map(([id, t]) => ({ id,
            line: t.outcome + ', ' + this.ago(t.last_run) + (t.failures ? '; failed ' + t.failures + ' in a row' : '')
              + (t.next_at ? '; next ' + new Date(t.next_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '') })) };
        } catch (e) {
          window.__note?.(e, { where: WHERE, why: 'The scheduled tasks show no last runs' });
          return { tasksErr: window.GH.why(e) };
        }
      },

      // ── GraphQL Activity Discovery Inspector ───────────────────────────
      get allGraphQL() {
        const byRepo = (typeof window !== 'undefined' && window.__graphQLByRepo) || {};
        const repos = Object.keys(byRepo);
        const totalBranches = [];
        const totalSessions = {};
        let totalDuration = 0;
        const rawAll = {};
        let newestAt = null;

        for (const r of repos) {
          const snap = byRepo[r];
          if (!snap) continue;
          if (snap.duration) totalDuration += snap.duration;
          if (snap.at && (!newestAt || snap.at > newestAt)) newestAt = snap.at;
          if (Array.isArray(snap.branches)) {
            for (const b of snap.branches) {
              totalBranches.push({
                ...b,
                repo: r,
                sessionUrl: snap.sessions?.[b.name] || b.sessionUrl,
              });
            }
          }
          if (snap.sessions) {
            for (const [k, v] of Object.entries(snap.sessions)) {
              totalSessions[`${r}@${k}`] = v;
            }
          }
          rawAll[r] = snap.raw || snap;
        }

        totalBranches.sort((a, b) => {
          const ta = Date.parse(a.committedDate || a.date || 0) || 0;
          const tb = Date.parse(b.committedDate || b.date || 0) || 0;
          return tb - ta;
        });

        return {
          isAll: true,
          repoCount: repos.length,
          repos,
          at: newestAt,
          duration: totalDuration,
          branches: totalBranches,
          branchesCount: totalBranches.length,
          sessions: totalSessions,
          sessionsCount: Object.keys(totalSessions).length,
          raw: rawAll,
          query: (typeof window !== 'undefined' && window.GH?.queries?.branchesDatedSessions) || 'query BranchesDatedSessions...',
        };
      },
      get currentGraphQL() {
        void this.graphQLLoading;   // the answers are on window, which Alpine does not watch: a fetch ending reads them again
        if (this.graphQLRepo === 'all' || !this.graphQLRepo) {
          const all = this.allGraphQL;
          return (all && all.repoCount > 0) ? all : null;
        }
        const r = this.graphQLRepo;
        if (typeof window !== 'undefined') {
          return window.__graphQLByRepo?.[r] || null;
        }
        return null;
      },
      get graphQLReposList() {
        const set = new Set();
        if (window.__app?.estateRepos) {
          for (const r of window.__app.estateRepos) {
            const name = r?.repo || (typeof r === 'string' ? r : '');
            if (name && name.includes('/')) set.add(name);
          }
        }
        if (window.__app?.estateConfigs) {
          for (const k of Object.keys(window.__app.estateConfigs)) {
            if (k && k.includes('/')) set.add(k);
          }
        }
        const reg = REGISTRY();
        if (reg && reg.includes('/')) set.add(reg);
        set.add('mehrlander/web-tools');
        if (typeof window !== 'undefined' && window.__graphQLByRepo) {
          for (const r of Object.keys(window.__graphQLByRepo)) {
            if (r && r.includes('/')) set.add(r);
          }
        }
        return ['all', ...set];
      },
      async fetchActivityGraphQL(repo, force = false) {
        const target = repo || this.graphQLRepo || 'all';
        this.graphQLRepo = target;
        this.graphQLErr = !this.authed() ? 'Signed out: Please set a GitHub token in the account control to query GraphQL.' : '';
        if (this.graphQLErr) return;
        const repos = (target === 'all' ? this.graphQLReposList.slice(1) : [target]).filter(r => force || !window.__graphQLByRepo?.[r]);
        this.graphQLLoading = true;
        const { unread } = await window.GH.job('State: discovery', 'tap', () => window.GH.readEach(repos,
          (repo) => new window.GH({ token: window.TOKEN, repo }).branchesDatedSessions(25, 25, 8), { where: WHERE, what: 'branches of' }));
        this.graphQLErr = window.GH.leftOut(unread, 'repo')?.tip || '';
        this.graphQLLoading = false;
      },
      copyGraphQLText(text) {
        if (text) return this.copy(typeof text === 'string' ? text : JSON.stringify(text, null, 2), 'graphQLCopied');
      },
      // ── The 24-hour source strip ────────────────────────────────────────
      // From the two caches that hold dated events.
      SPANS,
      spanLabel,
      tone(r) { return STREAM_TONE[r?.stream] || STREAM_TONE.commits; },

      // ── The calendar, per rail ───────────────────────────────────────────
      // Each reads `this.now`, so the bands and the letters walk with the minute.
      daySpans(spanH) { return daySpansAt(new Date(this.now), spanH); },
      workSpans(spanH) { return workSpansAt(new Date(this.now), spanH); },
      // The narrowest rail gets the workday's edges, every wider one a letter a
      // day, where the day takes at least this share of the rail.
      WIDTH_FOR_LETTER: 8,
      railLabels(spanH) {
        const now = new Date(this.now);
        const rows = spanH === SPANS[SPANS.length - 1]
          ? [[WORK_FROM, this.hourLabel(WORK_FROM)], [WORK_TO, this.hourLabel(WORK_TO)]]
              .flatMap(([H, text]) => hourPctsAt(now, H, spanH).map(pct => ({ pct, text })))
          : daySpansAt(now, spanH)
              .filter(d => d.b - d.a > this.WIDTH_FOR_LETTER)
              .map(d => ({ pct: (d.a + d.b) / 2, text: d.letter }));
        return rows.map(l => ({ ...l, anchor: this.anchorFor(l.pct) }));
      },
      // A label is centred on its mark, but one at an edge is kept inside.
      EDGE_PCT: 4,
      anchorFor(pct) {
        return pct < this.EDGE_PCT ? 'start'
             : pct > 100 - this.EDGE_PCT ? 'end' : 'middle';
      },
      hourLabel(H) { return H === 0 ? '12a' : H === 12 ? 'noon' : H > 12 ? (H - 12) + 'p' : H + 'a'; },
      // The marks placed again, as the minute tick moves the window under them.
      restrip() {
        const next = {};
        for (const [key, events] of Object.entries(this._events || {})) {
          next[key] = this.stripSpans(events, this._capped?.[key] ?? null);
        }
        this.pulse = next;
      },
      // One entry per span, keyed by its hours.
      stripSpans(events, capped) {
        const now = Date.now();
        const out = {};
        for (const h of SPANS) out[h] = this.strip(events, now - h * 3600 * 1000, capped, h);
        return out;
      },

      // ── The tick under the pointer ───────────────────────────────────────
      // One overlay per rail, answering with the event nearest the pointer, since
      // a tick is 1px wide. `span` says which rail the peek is on.
      _noteT: 0,
      noteSoon(el) {
        clearTimeout(this._noteT);
        window.TitleTip?.close?.();
        if (el) this._noteT = setTimeout(() => window.TitleTip?.open?.(el), 140);
      },
      tickNote(r, m) {
        const when = this.stamp(new Date(m.t).toISOString());
        const ago = this.ago(m.t);
        const timeLine = when ? (ago ? when + ' (' + ago + ')' : when) : ago;
        const name = m.name || '';
        const detail = m.detail || '';
        const title = name ? (detail ? name + ' \u00b7 ' + detail : name) : detail;
        const extra = m.branch || m.msg || m.title || '';
        const note = extra ? extra + '\n' + timeLine : timeLine;
        return { title, note };
      },
      peek: null,       // { key, span, left, name, detail, when, ago }
      peekAt(r, span, ev) {
        const p = this.pulse[r.key]?.[span];
        if (!p?.marks?.length) return;
        const box = ev.currentTarget?.getBoundingClientRect?.();
        if (!box?.width) return;
        const x = ((ev.clientX ?? 0) - box.left) / box.width * 100;
        let best = p.marks[0];
        for (const m of p.marks) if (Math.abs(m.left - x) < Math.abs(best.left - x)) best = m;
        this.peek = {
          key: r.key, span, left: best.left, name: best.name, detail: best.detail,
          branch: best.branch, title: best.title, msg: best.msg,
          when: this.stamp(new Date(best.t).toISOString()),
          ago: this.ago(best.t),
        };
        const cur = ev.currentTarget?.querySelector?.('[data-rail-cursor]');
        if (cur) {
          const { title, note } = this.tickNote(r, best);
          const changed = cur.getAttribute('data-title-tip') !== note || cur.style.left !== best.left + '%';
          if (changed) {
            cur.style.left = best.left + '%';
            if (title) cur.setAttribute('data-title-tip-lead', title);
            else cur.removeAttribute('data-title-tip-lead');
            cur.setAttribute('data-title-tip', note);
          }
          if (ev.type === 'click') {
            clearTimeout(this._noteT);
            window.TitleTip?.open?.(cur);
          } else if (changed) {
            this.noteSoon(cur);
          }
        }
      },
      clearPeek() {
        clearTimeout(this._noteT);
        window.TitleTip?.close?.();
        this.peek = null;
      },
      // From the page's copies (kits/state-files.js), as last read and then as
      // they are.
      async loadPulse() {
        if (!this.authed()) return;
        const reg = this.registry();
        await Promise.all(CACHES.filter(c => c.stream).map(async (c) => {
          let err = '';
          const draw = (doc) => {
            // The titles are counted off the sessions file, held here already.
            if (c.key === 'sessions') this.titles = this.titlesOf(doc);
            const { events, capped } = this.eventsOf(c, doc);
            this._events = { ...this._events, [c.key]: events };
            this._capped = { ...this._capped, [c.key]: capped };
            this.pulse = { ...this.pulse, [c.key]: this.stripSpans(events, capped) };
          };
          try {
            if (!window.StateFiles) await window.gh.load('kits/state-files.js');
            draw((await window.StateFiles.read(reg, 'state/' + c.file, { draw })).doc);
          } catch (e) {
            // What an earlier read drew stays.
            err = window.GH.why(e);
            window.__note?.(e, { where: WHERE, why: 'The ' + c.label + ' row does not say when its source last changed' });
            if (c.key === 'sessions') this.titles = { ...this.titles, err };
          }
          this.pulseErr = { ...this.pulseErr, [c.key]: err };
        }));
      },
      // The events themselves, per source, in the source's own terms.
      // `capped` is the moment from which every list is whole, null where none
      // was cut: when it is INSIDE the window, the stretch to its left lacks
      // the events a full list dropped. A list below its cap holds everything.
      eventsOf(c, doc) {
        if (c.key === 'activity') {
          // Every repo's stored commits, past recentStream's display limit.
          const all = window.RepoActivityCache?.recentStream?.(doc, Infinity) || [];
          const events = all.map(x => ({
            t: Date.parse(x.date),
            name: this.shortKey(x.repo || ''),
            detail: String(x.sha || '').slice(0, 7),
            msg: x.msg || '',
          })).filter(e => Number.isFinite(e.t));
          const cap = window.RepoActivityCache?.COMMIT_CAP || 30;
          const starts = Object.values(doc?.repos || {}).map(e => e?.recentCommits || []).filter(l => l.length >= cap)
            .map(l => Math.min(...l.map(x => Date.parse(x.date)).filter(Number.isFinite))).filter(Number.isFinite);
          return { events, capped: starts.length ? Math.max(...starts) : null };
        }
        // A session's event is when it was last active, `ended`, which a running
        // session moves forward every turn; `started` where it has no end yet.
        const rows = doc?.rows || [];
        const events = rows.map(x => {
          const repo = (x.repos && x.repos[0]?.name) || x.repo || '';
          const branch = (x.branches && x.branches[0]) || (x.repos && x.repos[0]?.branch) || '';
          return {
            t: Date.parse(x.ended || x.started),
            name: this.shortKey(repo) || 'session',
            branch: branch || '',
            title: x.title || '',
            detail: Number.isFinite(x.mins) ? this.humanMs(x.mins * 60000) : '',
          };
        }).filter(e => Number.isFinite(e.t));
        const cut = rows.length >= (window.RepoSessionsCache?.ROW_CAP || 400);
        return { events, capped: cut && events.length ? Math.min(...events.map(e => e.t)) : null };
      },
      // ── The session-titles export ────────────────────────────────────────
      // Off the sessions cache, whose `titlesAt` and `titlesFrom` are facts about
      // the whole title column.
      titlesOf(doc) {
        const rows = doc?.rows || [];
        const named = rows.filter(r => r.title).length;
        // A record from before schema 3 carries no session id, so no export can
        // title it.
        const unjoinable = rows.filter(r => !r.agent && !r.title).length;
        const at = doc?.titlesAt || '';
        // The export's own date, from its file name.
        const iso = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at + 'T00:00:00Z' : at;
        const seen = String(doc?.titlesFrom || '').startsWith('state/');
        return {
          ...TITLES, ...(seen ? { ...TITLES_SEEN, repo: REGISTRY() } : {}), at, from: doc?.titlesFrom || '',
          iso, named, total: rows.length, unjoinable,
          // The oldest row the file keeps, by when it was last active.
          since: rows.map(r => r.ended || r.started || '').filter(Boolean).sort()[0] || '',
          // The capture is meant to be daily.
          stale: iso ? (Date.now() - +new Date(iso)) > 7 * 86400 * 1000 : false,
        };
      },
      titlesGh() {
        return window.RepoAddress.github.blob(this.titles?.repo || TITLES.repo, 'main', this.titles?.from || '');
      },
      // The file keeps the newest sessions alone, so the count says from when.
      namedLine() {
        const t = this.titles;
        if (t?.total == null) return this.unreadOr(t, '');
        const rest = t.total - t.named;
        const since = t.since ? ' since ' + new Date(t.since).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
        return (rest ? rest + ' unnamed' : 'all named') + since;
      },
      // Why some rows are not named: each still shows the name derived from its
      // branch.
      coverWhy() {
        const t = this.titles;
        if (!t?.total) return t?.err || 'No sessions cache read yet.';
        const rest = t.total - t.named;
        if (!rest) return 'Every row in the cache carries its title.';
        const tail = t.unjoinable
          ? ' ' + t.unjoinable + ' of them carry no session id, so no export can ever name them; '
            + 'the other ' + (rest - t.unjoinable) + ' are not in this one.'
          : '';
        return rest + ' rows show the name derived from their branch instead, which is the floor '
             + 'the join sits on rather than a failure.' + tail;
      },

      // Times to tick positions, across a rail.
      strip(events, since, capped, spanH) {
        const span = spanH * 3600 * 1000;
        const inWindow = events.filter(e => e.t >= since).sort((a, b) => a.t - b.t);
        const at = (t) => Math.min(100, Math.max(0, (t - since) / span * 100));
        return {
          marks: inWindow.map(e => ({ ...e, left: at(e.t) })),
          ticks: inWindow.map(e => at(e.t)),
          n: inWindow.length,
          newest: events.length ? new Date(Math.max(...events.map(e => e.t))).toISOString() : '',
          // The list ran out inside the window: the left of the rail is a gap in
          // the record.
          partial: capped != null && capped > since,
          gap: capped != null && capped > since ? at(capped) : 0,
          from: capped,
        };
      },
      pulseTitle(r, span) {
        const p = this.pulse[r.key]?.[span];
        if (!p) return '';
        const commits = r.stream === 'commits';
        const noun = commits ? 'commit' : 'session';
        const verb = commits ? '' : ' active';
        const when = ' in the last ' + spanLabel(span);
        const head = p.n ? window.plural(p.n, noun) + verb + when
                         : 'No ' + noun + verb + when;
        const frame = ' Shaded ' + this.hourLabel(WORK_FROM) + ' to ' + this.hourLabel(WORK_TO)
                    + ', every day, in your timezone rather than the one the work ran in.';
        return head + (p.partial
          ? '. The hatched part lacks the ' + (commits ? 'commits of each repository whose stored list starts later' : 'sessions the file dropped')
            + ', so it is unknown rather than quiet.'
          : '.') + frame;
      },
      // The moment from which the rails are whole, beside a sample of the hatch.
      gapLine(r) {
        const p = this.pulse[r.key]?.[SPANS[0]];
        return p?.gap ? 'incomplete before ' + this.stamp(new Date(p.from).toISOString()) : '';
      },
      // The widest span, whose `newest` is the whole list's.
      widest(key) { return this.pulse[key]?.[SPANS[0]]; },
      // The source's newest event where the row has a stream, the cache's own
      // commit where it has none: never one for the other.
      changeAgo(r) {
        if (!r.stream) return this.builtAgo(r);
        const p = this.widest(r.key);
        return p?.newest ? this.ago(p.newest) : p ? 'none in ' + spanLabel(SPANS[0])
          : this.pulseErr[r.key] ? 'unread' : this.note ? 'unknown' : 'reading';
      },
      // An empty `builtAt` is a history read and found empty; none at all, one not read.
      builtAgo(r) { return this.ago(r.builtAt) || this.unreadOr(r, r.builtAt === '' ? 'not yet' : 'unknown'); },
      // What stands where a reading is missing: refused, still coming, or `none`.
      unreadOr(r, none) { return r.unread || r.err ? 'unread' : this.loading ? 'reading' : none; },
      changeTitle(r) {
        const p = this.widest(r.key);
        if (r.stream && p?.newest)
          return (r.stream === 'commits'
                   ? 'The newest commit this cache holds'
                   : 'The last moment any session was active')
               + ' (' + p.newest + '), which is when the source last moved.';
        if (r.stream) return this.pulseErr[r.key] || '';
        return r.builtAt ? 'When this cache file was last committed (' + r.builtAt + ').'
                         : r.unread || 'no commit found';
      },

      busy(r) { return !!window.__app?.[r.busy]; },
      // In flight from the arrival kick rather than from the button. Reading a
      // shell property is what subscribes to it: `window.__app` is the shell's
      // own Alpine data, so the row re-renders when the flag moves.
      checking(r) { return !!window.__app?.crawlChecking?.[r.key]; },
      run(r) { window.__app?.[r.refresh]?.(); },

      // ── Grouping ────────────────────────────────────────────────────────
      // The flat row list folded into what the template draws: a run of
      // grouped rows under one box and one press, an ungrouped row on its own.
      get rowGroups() {
        const out = [], byKey = new Map();
        for (const r of this.rows) {
          const g = r.group ? GROUPS[r.group] : null;
          const key = g ? 'group:' + g.key : r.key;
          let slot = byKey.get(key);
          if (!slot) { slot = { key, group: g, rows: [] }; byKey.set(key, slot); out.push(slot); }
          slot.rows.push(r);
        }
        return out;
      },
      runGroup(g) { window.__app?.[g.group.refresh]?.(); },
      // While any member runs, since the shell runs them in sequence.
      groupBusy(g) { return g.rows.some(r => this.busy(r)); },
      groupWhy(g) {
        return 'Force both crawls now, past the gate that arriving here already ran. '
             + g.rows.map(r => r.label + ': ' + r.cost).join('. ') + '.';
      },

      // ── Reading the crawl in flight ─────────────────────────────────────
      // The shell's progress channel, this row's slot: {verb, unit, done,
      // total, active}. Null whenever nothing this view started is running,
      // including during the throttled background passes, which publish
      // nothing on purpose.
      prog(r) { return window.__app?.crawlProgress?.[r.key] || null; },
      progPct(r) {
        const p = this.prog(r);
        return p?.total ? Math.round(p.done / p.total * 100) : 0;
      },
      // Before the denominator resolves there is no fraction to state, and the
      // verb alone beats "0 of 0".
      progLabel(r) {
        const p = this.prog(r);
        if (!p) return '';
        return p.verb + (p.total ? ' · ' + p.done + ' of ' + p.total + ' ' + p.unit : '');
      },
      // Everything in flight, since the pools run several at once.
      progActive(r) { return (this.prog(r)?.active || []).map(k => this.shortKey(k)).join(', '); },

      // ── The wire ────────────────────────────────────────────────────────
      // The newest call to GitHub's API in gh-boot's ledger of what the page
      // fetched, which is not reactive: `wireAt` moves when it changes.
      wireEntry() {
        void this.wireAt;
        const t = window.__traffic;
        if (!Array.isArray(t)) return null;
        for (let i = t.length - 1; i >= 0; i--)
          if (String(t[i].url || '').includes('api.github.com')) return t[i];
        return null;
      },
      wireFull(r) { return this.busy(r) ? (this.wireEntry()?.url || '') : ''; },
      // Verbatim past the host, with the status of a failure.
      wireLine(r) {
        if (!this.busy(r)) return '';
        const e = this.wireEntry();
        if (!e) return '';
        const path = String(e.url).replace(/^https?:\/\/api\.github\.com\//, '');
        const bad = e.status >= 400 ? ' ' + e.status : (e.error ? ' failed' : '');
        return e.method + ' ' + path + bad;
      },
      // This crawl's calls: the ledger's total since its slot opened.
      wireCount(r) {
        void this.wireAt;               // same subscription as wireEntry
        const p = this.prog(r);
        const now = window.__trafficTotals?.calls;
        return (p && typeof p.calls0 === 'number' && typeof now === 'number')
          ? Math.max(0, now - p.calls0) : 0;
      },

      // ── The last run's calls ────────────────────────────────────────────
      async loadCalls(r) {
        const run = await this.reading('calls', r, async (reg) => {
          const file = await window.GH.found(reg.get(CALLS_PATH));   // absent until a crawl has logged one
          return file && JSON.parse(file.text)?.runs?.[r.log];
        });
        if (this.open === r.key && !this.callsErr) this.callsRun = run || null;
      },
      // Over the calls that said their size, so a floor and not a total.
      callsBytes() {
        const n = (this.callsRun?.rows || []).reduce((a, c) => a + (c.b || 0), 0);
        return n ? this.humanBytes(n) : '';
      },
      // The endpoint's shape: the path without what varies between calls, which
      // is the owner and repo, shas, numbers and a query's values.
      callShape(u) {
        const [path, query] = String(u).split('?');
        const seg = path.split('/').map((x, i, a) =>
          a[0] === 'repos' && (i === 1 || i === 2) ? '…'
          : /^[0-9a-f]{7,40}$/i.test(x) ? '<sha>'
          : /^\d+$/.test(x) ? '<n>' : x);
        const q = query ? '?' + query.split('&').map(kv => kv.split('=')[0]).join('&') : '';
        return seg.join('/') + q;
      },
      callShapes() {
        const by = new Map();
        for (const c of this.callsRun?.rows || []) {
          const k = c.m + ' ' + this.callShape(c.u);
          const g = by.get(k) || { shape: k, n: 0, ms: 0 };
          g.n++; g.ms += c.ms || 0;
          by.set(k, g);
        }
        return [...by.values()].sort((a, b) => b.n - a.n || b.ms - a.ms);
      },

      // ── Reading the ages ────────────────────────────────────────────────
      // One directory listing for the sizes, then one commit read per file for
      // the write time. A file whose commit did not read says so on its row.
      load(cause = 'arrival') { return window.GH.job('State: ages', cause, () => this.readAges()); },
      async readAges() {
        // The rows first, with the ages an earlier read gave them.
        const was = new Map([...this.rows, this.offline, this.scheduled].filter(Boolean).map(r => [r.key, r]));
        this.rows = CACHES.map(c => ({ ...was.get(c.key), ...c }));
        this.offline = { ...was.get(OFFLINE.key), ...OFFLINE };
        this.scheduled = { ...was.get(SCHEDULED.key), ...SCHEDULED };
        this.titles ||= { ...TITLES };
        this.note = this.authed() ? '' : 'Signed out: the registry rows show no ages until a token is set.';
        if (this.note) return;
        if (this._want) { const k = this._want; this._want = ''; this.$nextTick(() => this.openStrip(k)); }
        this.loading = true; this.err = '';
        try {
          const reg = this.registry(), built = {}, all = [...CACHES, OFFLINE, SCHEDULED];
          const strips = window.GH.job('State: source strips', 'arrival', () => this.loadPulse());
          const [{ got: [listing] }, { unread }, tasks] = await Promise.all([
            window.GH.readEach(['state'], (dir) => reg.ls(dir), { where: WHERE, what: 'file sizes of' }),
            window.GH.readEach(all, async (c) => { built[c.key] = (await reg.history('state/' + c.file, 1))[0]?.date || ''; },
              { where: WHERE, what: 'last commit of', id: (c) => c.file }),
            this.scheduledTasks(reg)]);
          const stamp = (c) => ({ ...c, stale: false, builtAt: built[c.key] ?? was.get(c.key)?.builtAt ?? '', unread: unread.find(u => u.id === c.file)?.error || '',
            size: this.humanBytes((listing || []).find(x => x.name === c.file)?.size) });
          this.rows = CACHES.map(stamp);
          // Thirty days is the bar the entity index's own check uses. A row that
          // arriving here refreshes cannot be behind.
          this.offline = stamp(OFFLINE);
          this.offline.stale = !!this.offline.builtAt && Date.now() - +new Date(this.offline.builtAt) > 30 * 86400 * 1000;
          this.scheduled = { ...stamp(SCHEDULED), ...tasks };
          await strips;
        } catch (e) {
          this.err = window.GH.why(e);
        } finally { this.loading = false; }
      },

      // What pressing does that arriving did not: past the gate, every unit.
      refreshWhy(r) {
        return 'Read every ' + r.grain + ' now, including the ones nothing shows as moved. '
             + 'Costs ' + r.cost + '. Arriving here already ran the gated pass.';
      },

      // Read with `now`, so every age on the page moves with the minute.
      ago(at) { return window.GH.ago(at, this.now); },
      checkedAgo(key) {
        try {
          const t = +localStorage.getItem(key) || 0;
          return t ? this.ago(t) : '';
        } catch { return ''; }
      },
      // A crawl's duration, seconds to a couple of minutes.
      humanSecs(ms) {
        const s = Math.round((ms || 0) / 1000);
        return !ms ? '' : ms < 1000 ? '<1s' : s < 90 ? s + 's' : Math.floor(s / 60) + 'm' + String(s % 60).padStart(2, '0') + 's';
      },
      // The history's gaps, unspaced: they sit in a mono column.
      humanMs(ms) {
        const m = Math.round(ms / 60e3), h = Math.round(ms / 3600e3), d = Math.floor(h / 24);
        return m < 60 ? m + 'm' : h < 24 ? h + 'h' : d + 'd' + (h % 24 ? h % 24 + 'h' : '');
      },
      humanBytes(n) { return n ? window.Traffic.fmtBytes(n, '') : ''; },

      // ── The browser rows ────────────────────────────────────────────────
      searchStats() { void this.now; return window.EstateSearch?.stats() || { trees: 0, rows: 0, clearedAt: 0 }; },
      searchLine() {
        const s = this.searchStats();
        return window.plural(s.trees, 'tree') + ' · ' + window.plural(s.rows, 'record');
      },
      searchClearedAgo() {
        const t = this.searchStats().clearedAt;
        return t ? this.ago(t) : 'never';
      },
      clearSearch() { window.EstateSearch?.reset?.(); this.now = Date.now(); },

      loadedAgo() {
        const t = performance.timeOrigin || (Date.now() - performance.now());
        return this.ago(t);
      },
      // The ref the library booted at: a ?use=, a refs= entry or a renderer's.
      libRef() {
        const r = (window.gh && window.gh.ref) || new URLSearchParams(location.search).get('use');
        return r && r !== 'main' ? 'lib pinned at ' + r : 'lib at main';
      },
      // The fab's, which every page has.
      hardRefresh() { document.dispatchEvent(new CustomEvent('web-tools:hard-refresh')); },
    };
  });
});
