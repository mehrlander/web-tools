document.addEventListener('alpine:init', function () {
  // The strip's kit handle and the place the card list was left, outside
  // Alpine so neither is wrapped in a proxy.
  let stripKit = null, listPlace = null;
  const scrollerOf = (el) => {
    for (let e = el?.parentElement; e && e !== document.body; e = e.parentElement) {
      const y = getComputedStyle(e).overflowY;
      if ((y === 'auto' || y === 'scroll') && e.scrollHeight > e.clientHeight) return e;
    }
    return document.scrollingElement;
  };
  Alpine.data('stateView', function () {
    // The State view: everything the estate keeps derived, in one list, with
    // its age and the thing that builds it.
    //
    // It exists because "refresh" was one icon over two unrelated verbs. Three
    // caches in the private registry are crawled, committed, and can be hours
    // stale; the search caches and the page itself are recomputed locally and
    // have no age worth reporting. Both wore the same button, in six places,
    // and the reading that tells you whether to press (the as-of) was the part
    // hidden below `sm`. So the chrome kept the control and dropped the fact.
    //
    // Named for what it shows rather than the gesture. The registry's own
    // README splits its contents three ways (authored, derived, captured);
    // this is the derived layer rendered honestly, plus the two local caches
    // that answer the same question and live nowhere. Calling it Freshness
    // would name it after a button the view is meant to retire.
    //
    // FOUR FILES, TWO BUTTONS. state/entities.json is derived like the other
    // three and cannot be refreshed from here: it needs spaCy over ~4,000 files
    // across seven checkouts, about half an hour, which is not a page load. It
    // gets a row anyway, saying so. A freshness surface that lists only what it
    // can fix is the same omission the chrome was already making.
    //
    // Two of the remaining three merged into one press. Branches and Sessions
    // stay two rows over two files, because they are two crawls over two
    // sources with two gates and two histories, and every reading below is
    // per file. They share one Refresh because THE SPLIT IS NOT THE READER'S:
    // a session ending moves both at once, its record landing in the registry
    // and its commits landing on a branch, so a press that got one and left the
    // other was asking about an internal boundary. Grouping keeps both facts,
    // where merging the files would have bought the one button by giving up the
    // per-file account this view exists for.
    //
    // CHECKED VS WRITTEN, and the split is the point. `checked` is this
    // browser's stamp from the last time a crawl looked; `written` is the last
    // commit touching the file. A crawl that ran and found nothing does not
    // commit, so "checked just now, written 3d ago" reads as current rather
    // than stale, which is exactly what a lone as-of could never say. It is
    // also why `checked` leads: it is the reading the other one cannot stand
    // in for, and it was buried fourth on its line behind two facts nobody
    // needed. The commit date is used rather than the file's own `generatedAt`
    // because reading four generatedAt fields costs 1.5 MB of JSON for four
    // timestamps; for a file only the crawl writes, the commit IS the write.
    //
    // ARRIVING HERE REFRESHES ALL THREE, which is what makes `checked` worth
    // leading with: it is a reading about this visit rather than about whenever
    // some other pane was last opened. The shell's goState does the kicking and
    // carries the argument; what it costs is one call per crawl on a quiet
    // estate, because each crawl gates itself per unit of work.
    //
    // Cost of the view's OWN reading: one `ls state` plus one commit read per
    // file, plus the route manifest the consumer chips are composed from, so
    // six calls, no matter how many repos the estate holds. The local rows need
    // no network.

    // THE PROBE IS GONE, AND SO IS THE CLOCK IT ARGUED WITH.
    //
    // This view used to run a two-call probe and print what it found beside
    // each row: "3 pushed", meaning three repos had been pushed since the
    // cache was built. It was an honest reading and it answered the right
    // question, which is not "how old is this" but "is there anything to
    // fetch". Its flaw was what it did with the answer. Knowing three repos
    // had moved, it lit a button and waited to be pressed.
    //
    // So the reading moved to where it could act. Each crawl now gates itself
    // per unit of work on the same evidence this probe was reading, and the
    // view kicks all three on arrival (goState in the shell). Finding motion
    // and fixing it are one gesture, and the reading a row leads with is what
    // that gesture found rather than what someone might want to do about it.
    //
    // Two things went with it. The staleness verdict, because a row cannot be
    // stale in a view that just refreshed it; and "auto every 30m", which named
    // an interval that never was a schedule (nothing here has ever run on a
    // timer) and is now a sixty-second debounce nobody needs to read.
    //
    // THE SOURCE STRIP: what the SOURCE did, not what the crawl did.
    //
    // A quiet rule from the start of a span to now, one identical tick per
    // event. Time and density are the only encoded variables: within a rail
    // every tick is the same height and the same colour, so a cluster reads as
    // a cluster because the marks overlap and their alpha compounds, never
    // because anything was scaled. A variable-height or heat-mapped version of
    // this would be claiming a magnitude per event that no event here has.
    //
    // ONLY A ROW WITH A TRUTHFUL STREAM GETS ONE. Branches draws commits and
    // Sessions draws sessions at their last active moment, both already dated
    // in their own caches.
    // Repo configs draws nothing: the only timestamps it stores are the crawl's
    // own `at`, so a strip there would be a picture of when the cache was
    // written wearing the label of when the estate changed. That is the one
    // substitution this whole reading exists to refuse, and an empty rail would
    // have been the most convincing way to make it.
    //
    // The rail is drawn whether or not anything happened, since "nothing in the
    // last day" is a reading and a missing rail is not. `partial` marks the case
    // where the underlying list is capped (RepoActivityCache.COMMIT_CAP is 30 a
    // repo) and its oldest event is younger than the window, so the empty
    // stretch on the left is unknown rather than quiet. It is said in the
    // tooltip rather than drawn, because drawing it would need a second visual
    // variable.
    //
    // TWO SPANS AT ONCE, stacked, rather than one span behind a toggle. The
    // rail shipped with a tap that cycled 24h and 7d, on the argument that the
    // label had to state the span anyway so the tap was free. The tap was free;
    // the exclusivity was not. Two questions get asked of this rail, "what
    // happened while I was away this morning" and "has this been quiet all
    // week", and a toggle makes answering either one hide the other, with
    // nothing on screen saying the other exists. They are one reading, so they
    // are drawn together: 7d on top as the context, 24h beneath as the detail.
    //
    // WHAT TIES THE TWO RAILS IS THE CALENDAR, NOT A BAND. The pair shipped
    // with a shaded stretch on the right of the 7d rail marking the slice the
    // 24h rail expands, on the argument that two rows of marks over two spans
    // would otherwise read as unrelated strips. That was true of the rails as
    // they were then, and the day capsules and letters have since taken the
    // job: the last capsule on the week and the day rail below it cover visibly
    // the same ground, and both rails carry the same alternating tone.
    //
    // Removed 2026-08-28, and the reason it had to go rather than merely being
    // redundant: it was drawn in the stream's own colour, which put a magenta
    // block on the Sessions card and nothing legible on Branches, where the
    // same tint sits on blue marks. One element that shouts on one card and
    // vanishes on the other teaches nothing on either. It also put a second
    // fill in the channel the workday band now owns, and two overlapping fills
    // in one channel is how a reader stops being able to name either.
    //
    // Each rail keeps its own linear axis. The alternative was one rail with a
    // break in its scale, a week compressed into the left and a day expanded on
    // the right, which fits in the height of one strip and lies about density
    // at the seam: two marks the same distance apart would mean six hours on
    // one side and forty minutes on the other. Vertical space is the cheaper
    // thing to spend on this card.
    const SPANS = [168, 24];
    // Hours to the shortest true label. 24 stays "24h" rather than becoming
    // "1d", since a day is the unit people say for this window and "1d" reads
    // as a rounding of something; 168 is "7d" to a reader and 168h to nobody.
    const spanLabel = (h) => h >= 48 && h % 24 === 0 ? (h / 24) + 'd' : h + 'h';

    // A COLOUR PER STREAM, and the pairing is locked wherever the two appear
    // together (the house style, "in a comparison, lock each side's treatment across
    // every view"). Branches keep PRIMARY, which is what this rail has always
    // drawn and what the app's accent already means; Sessions take SECONDARY.
    //
    // The comparison is not hypothetical and it is made on this screen. On
    // 2026-08-23 the two rails caught a bug in each other: Branches showed
    // commits 17 minutes old while Sessions claimed two hours of silence, and
    // every one of those commits came from a session Sessions was drawing at
    // its start. That reading is a comparison between two strips, and it was
    // being made in one colour, so which strip a mark belonged to was carried
    // by vertical position alone. Two spans per row doubles the strips and
    // doubles what that ambiguity costs.
    //
    // NOT SUCCESS, AND NOT SECONDARY. Green means one verb on this view (bring
    // this up to date) and is on the Refresh controls and nowhere else, so
    // spending it on a reading would spend the one colour here that still means
    // something.
    //
    // Secondary is taken, and not on this view: `branchTileAccent` fills a
    // MERGED branch tile with it and `BRANCH_STATE_MARK` gives the merge glyph
    // `text-secondary/70`, so secondary already says "merged" on every branch
    // row and every tile nested under a session card. A pair meant to travel
    // cannot start on a colour the destination has already spent, and the
    // destination here is the Sessions pane, where those tiles live. Caught
    // after this shipped in secondary; the check below is so the next one is
    // caught before.
    //
    // Accent is free. It is unused across every component and appears four
    // times in the whole repo, all on standalone pages, and in `winter` it is
    // magenta (oklch hue 335) against primary's blue (258) and success's teal
    // (198), so it is the one token that is both distinct and unclaimed.
    //
    // WHOLE CLASS STRINGS, never assembled from fragments. `'bg-' + tone +
    // '/60'` is invisible to a text scan, which is what the bake-page compiler
    // reads (task toggle-only-tailwind-classes-gxi5tq: toggling a class onto a
    // live element is safe, building its name is not).
    const STREAM_TONE = {
      commits:  { tick: 'bg-primary/60', mark: 'bg-primary' },
      sessions: { tick: 'bg-accent/60',  mark: 'bg-accent'  },
    };

    // ── The calendar under the rail ──────────────────────────────────────
    // A rail drawn from timestamps alone answers "how much" and never "when".
    // Twenty-six marks over a day is a density; the same twenty-six with the
    // working hours drawn behind them is a working day, or an evening, or a
    // weekend, and those are different facts about the same estate.
    //
    // THREE THINGS ARE DRAWN, in three channels, so none of them can be
    // mistaken for a mark. The workday is a FILL behind the ticks; the days are
    // CAPSULES in a lane below; the clock is TEXT below that. A midnight rule
    // or an hour graduation would be a vertical line inside the rail, which is
    // exactly what a tick is, and every attempt at one read as more events.
    //
    // 08:00 to 17:00, and no weekend exception. The hours are a stated
    // assumption rather than a measurement, so the tooltip says them out loud.
    // Weekends keep their band because dropping it would make the fill assert
    // which DAYS count as work, a claim about the reader, where the band as
    // drawn claims only which HOURS were chosen; this estate has plenty of
    // Saturday commits either way.
    //
    // LOCAL TIME, unavoidably. A session recorded in another timezone lands by
    // the reader's clock, not the clock it ran under. The record carries no
    // offset to do better with, so the tooltip states the frame rather than
    // implying there is none.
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

    const TICKS = (r) => `
      <!-- The rails sit mostly INSIDE the gap the row already had, rather than
           adding a band of their own: measured 2026-08-22, one rail's own
           padding plus a flex gap cost 22px a row, which on a 175px card is not
           "fits inside the existing card". The negative margin gives back most
           of what the layout was already spending. The second rail costs its
           own 12px and the 4px gap between them, which is what showing both
           spans is worth. -->
      <template x-if="${r}.stream && pulse[${r}.key]">
      <div class="-my-0.5 flex flex-col gap-1" data-part="body">
        <template x-for="s in SPANS" :key="s">
        <!-- ONE ROOT PER SPAN, and it has to be: an x-for template renders its
             first element child and drops the rest, so the rail, the day lane
             and the labels ship as one block or the lanes silently vanish. -->
        <div class="flex flex-col gap-0.5">
        <div class="flex items-center gap-2">
          <!-- THE SPAN, SAID RATHER THAN ASSUMED. Without it a rail is a row of
               marks over an unstated extent, and a reader has no way to tell 24
               hours from a week: the one thing a timeline must never leave to
               inference is its own extent. Left, because that is where the span
               starts and where the eye enters the rail, and in a fixed column
               so the two rails start at the same x and stay comparable. "Now"
               is not labelled on the right, since both rails end at the moment
               you are reading them and a second label would be furniture.
               No longer a button: with both spans on screen there is nothing
               left for a tap to switch to. -->
          <span class="shrink-0 w-6 text-right text-[10px] leading-none text-base-content/40 tabular-nums"
                :data-title-tip="pulseTitle(${r}, s)"
                x-text="spanLabel(s)"></span>
          <div class="relative h-3 flex-1 cursor-pointer"
               @pointerenter="peekAt(${r}, s, $event)"
               @pointermove="peekAt(${r}, s, $event)"
               @pointerleave="clearPeek()"
               @click="peekAt(${r}, s, $event)">
            <!-- THE WORKDAY, first in the DOM so it sits behind every mark.
                 A fill, never a rule: a vertical line inside this box is what a
                 tick is, and each attempt at drawing an hour that way read as
                 more events. -->
            <template x-for="(w, i) in workSpans(s)" :key="i">
              <div class="absolute inset-y-0 bg-base-200"
                   :style="'left:' + w.a + '%;width:' + (w.b - w.a) + '%'"></div>
            </template>
            <!-- The rule sits at the vertical middle and the ticks straddle it,
                 so each strip reads as one object rather than as a row of marks
                 with a line under them. -->
            <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20"></div>
            <!-- Alpha stays on the mark so overlap compounds: a cluster reads
                 as a cluster because the marks pile up, never because anything
                 was scaled. Every tick in a rail is the same height and the
                 same colour; the colour varies only BETWEEN streams, which is
                 the one comparison this card is read for. -->
            <template x-for="(t, i) in (pulse[${r}.key]?.[s]?.ticks || [])" :key="i">
              <div class="absolute top-1/2 w-px h-3 -translate-y-1/2" :class="tone(${r}).tick"
                   :style="'left:' + t + '%'"></div>
            </template>
            <!-- The resolved mark, drawn full-strength so the reader can see
                 WHICH tick the card is describing. Without it a dense cluster
                 leaves the card pointing at any of five marks. -->
            <template x-if="peek && peek.key === ${r}.key && peek.span === s">
              <div class="absolute top-1/2 w-0.5 h-4 -translate-y-1/2 -translate-x-px rounded-full"
                   :class="tone(${r}).mark" :style="'left:' + peek.left + '%'"></div>
            </template>
            <!-- THIS RAIL'S CURSOR: zero-width span parked at the hovered
                 mark, opening the standard Note tooltip centered above it. -->
            <span data-rail-cursor
                  class="absolute top-0 bottom-0 w-0 pointer-events-none"></span>
          </div>
        </div>
        <!-- THE DAY LANE. One capsule a day, alternating so the boundary is a
             change of tone rather than a mark, indented to the same column the
             rail starts at so a capsule sits under the hours it covers. -->
        <div class="flex">
          <span class="w-6 shrink-0"></span>
          <div class="relative flex-1 h-1">
            <template x-for="d in daySpans(s)" :key="d.k">
              <div class="absolute inset-y-0 rounded-full"
                   :class="d.k % 2 ? 'bg-base-content/20' : 'bg-base-content/10'"
                   :style="'left:' + d.a + '%;width:calc(' + (d.b - d.a) + '% - 2px)'"></div>
            </template>
          </div>
        </div>
        <!-- THE LABEL LANE, and it says a different thing per rail. On the week
             it is one letter a day, which is all that fits and all that is
             wanted. On the day it is the workday's own edges, so the two clock
             labels mark the band above them rather than an arbitrary hour; an
             hour on the week rail would be 0.6% of the width, which is false
             precision. A day too narrow to hold its letter is left unlabelled
             rather than crowded. -->
        <div class="flex">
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
      </div>
      </template>`;

    // THE CARD for the tick under the pointer was retired: hovering a tick
    // now opens a standard Note via data-rail-cursor at the hovered mark rather
    // than an inline note card under the rail.
    const PEEK = () => '';

    // THE BAR, while a crawl this row started is running.
    //
    // This view took the Refresh controls off the panes and gave them a reading
    // to press against, and then dropped the one reading the crawl itself was
    // already producing: the Branches pane has had a determinate per-repo bar
    // since the split refresh, and a Refresh pressed HERE ran the same crawl for
    // the same tens of seconds behind a spinner that said only "Running…". A
    // control moved without its progress is a control made worse, so the bar
    // moves with it. Both draw the shell's one progress channel, so neither is a
    // copy of the other, and pressing here still lights the pane's bar too.
    //
    // It reads whatever the crawl publishes and knows nothing about which crawl
    // it is watching: the verb, the unit and the names in flight all ride in the
    const PROGRESS = (r) => `
      <div x-show="busy(${r})" class="flex flex-col gap-1" data-part="body">
        <!-- A styled div, not <progress>: an unvalued progress element falls
             back to the indeterminate sweep, which is the churn this replaces,
             and it does it at 0 of N, the moment the reading matters most. -->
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
        <!-- THE WIRE. The bar says how far along; this says what it is doing
             right now, as the request itself. This view's whole subject is the
             refresh, so the one thing it was still hiding was the traffic the
             refresh IS: a reader could see 4 of 11 repos and still not know
             whether that is one call per repo or thirty.
             Verbatim past the host, since a prettified path is no longer the
             thing being reported; the host is dropped only because it is the
             same on every line. The METHOD leads, because a PUT here is the
             commit, the one request in the run that changes anything, and it
             read as an ordinary row without it. The count is this crawl's, not
             the page's, off the slot's own baseline. -->
        <div class="flex items-baseline gap-2 font-mono text-xs text-base-content/40">
          <span class="truncate" :data-title-tip="wireFull(${r})" x-text="wireLine(${r})"></span>
          <span class="ml-auto shrink-0 tabular-nums" x-show="wireCount(${r})"
                x-text="wireCount(${r}) + ' calls'"></span>
        </div>
      </div>`;

    // GREEN MEANS ONE VERB: bring this up to date from its source. It is on the
    // four Refresh controls and nowhere else, so Clear (which forgets) and
    // Reload (which re-fetches the page, not the estate) stay neutral and the
    // colour keeps meaning something. Ages, at the top, re-reads the timestamps
    // without running anything, so it is ghost.
    //
    // ONE WEIGHT NOW. This carried two: soft inside the throttle, solid once a
    // row went stale, so the emphasis was a reading rather than decoration.
    // That reading had exactly one basis, the staleness verdict, and gating the
    // crawls on motion removed it: a row on this screen was refreshed on
    // arrival, so there is no "press this one" left to say. A button that
    // escalated on nothing would be the decoration the two weights were
    // introduced to avoid. Ghost while running, for the same reason as before:
    // mid-flight there is nothing to decide.
    //
    // NO OUTLINE. The card is already a bordered box, so an outlined button
    // inside it draws a second rectangle a few pixels in and the eye reads the
    // pair as one fussy frame rather than as a control. Soft carries the colour
    // without the second edge.
    // THE THREE FILE CONTROLS, on every registry row. Expand opens the JSON in
    // the app, History opens the file's change log; the github mark is the way
    // out. Tapping a path used to go straight to GitHub, which is the wrong
    // default for a page whose whole subject is data the app already has a
    // token for and a viewer for.
    //
    // They are captioned carets, not a `{}` glyph. The glyph said "JSON" to
    // someone who already knew, and said nothing to anyone else; expanding a
    // row to see its detail is the gesture people arrive with, so the control
    // should be the one they expect rather than a symbol for the payload.
    //
    // ONE EXPAND, TWO TABS INSIDE IT. This shipped as two carets side by side,
    // Expand and History, on the argument that the bytes and the file's past are
    // different subjects rather than two readings of one thing. Overruled
    // 2026-08-10, and the reason is worth keeping: at the control strip nobody
    // is reading an argument about subjects, they are reading two adjacent
    // disclosure triangles on one row and wondering what the second one does.
    // The distinction was real and belonged one level in, where a tab strip
    // states it in two words and the panel is already open.
    // NO CAPTION ON THE DISCLOSURE. This carried "Expand" closed and "Collapse"
    // open, then "Expand" alone; it carries neither now. A caret at the end of a
    // row is the most established control on the web, the panel it opens is
    // directly beneath it, and every other affordance on this row is already a
    // word, so the caption was the third label competing for a line that has
    // Refresh and a chip strip on it. Size carries it instead.
    //
    // THE GITHUB MARK RIDES THE FILENAME, which is the shell's own convention
    // for a jump-over that names an exact file: the mark sits beside the name it
    // opens (the estate's surface rows, the Map's item rows, the repo dialog's
    // title), tight against it and faint, rather than in a control strip at the
    // far end of the card. It sat with Expand here because the two were read as
    // one group of file controls; they are not, since Expand acts on the panel
    // and this leaves the page.
    //
    // The path itself stays a LABEL. It was an anchor once and that was the one
    // destination a tap on this row should not have, since the whole point of
    // the view is data the app can render itself. The mark beside it is the
    // deliberate, small way out, which is the same split every other call site
    // in the shell draws.
    //
    // AND IT CARRIES A PEEK, which it should have from the start and did not.
    // lib/kits/source-peek.js states the narrow rule: a GitHub icon that names
    // an EXACT FILE carries `data-peek`, one that opens a repo, a branch or a
    // menu does not, and that is what lets a reader tell the four meanings
    // apart. This is the exact-file case. One attribute, no wiring.
    const FILE_LINK = (r) => `
      <a :href="fileGh(${r}.file)" :data-peek="peekAddr(${r}.file)"
         target="_blank" rel="noopener"
         class="text-base-content/30 hover:text-primary transition-colors shrink-0 self-center"
         :data-title-tip="'Open state/' + ${r}.file + ' on GitHub'">
        <!-- SIZE IS THE HOUSE SIZE, not this row's own. The mark shipped at
             text-sm, which is 2 of ~25 instances across the codebase; the norm
             is 16px, explicit or inherited, and this very view's header mark is
             16px, so one screen carried two github marks at two sizes. At 14px
             the glyph's interior detail also muddies, and it is a small target
             on a phone.
             THE NUDGE IS MEASURED, not judged. Centring the glyph box beside
             text aligns two boxes, and a box is not what the eye compares: the
             mono face puts its baseline 3px above its ink bottom, so the
             centred mark hung below the baseline of the name it sits against,
             which reads as sagging. Raising it 1px lands its mass 0.35px off
             the text's x-height centre, and that holds at both sizes. Measured
             off the rendered pixels, glyph forced opaque since a 30%-opacity
             mark defeats an ink threshold; -0.5 and -1.5 render identically to
             0 and -1, so the choice is integers only. -->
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

    // The tab strip, at the head of the open panel. Two words and no icons: the
    // words are exact and a glyph beside an exact word is decoration, which is
    // the same charge that took the `{}` off the Expand control one level up.
    // Contents is the file as committed, History is when it changed and by how
    // much. The choice STICKS across rows for the life of the panel, so a reader
    // comparing histories does not re-pick it on every row; the strip is in view
    // throughout, so nothing is ambiguous about what is on screen.
    const TABS = (r) => `
      <div role="tablist" class="tabs tabs-sm tabs-bordered self-start">
        <button role="tab" @click="showTab(${r}, 'contents')"
                class="tab" :class="tab === 'contents' && 'tab-active'">Contents</button>
        <button role="tab" @click="showTab(${r}, 'history')"
                class="tab" :class="tab === 'history' && 'tab-active'">History</button>
        <!-- THE THIRD READING, and the one the other two cannot give. Contents
             is what the crawl produced, History is when it produced it, Calls is
             what it SPENT: the last run's requests, one row each. -->
        <button role="tab" @click="showTab(${r}, 'calls')"
                class="tab" :class="tab === 'calls' && 'tab-active'">Calls</button>
      </div>`;

    // The panel: THE BYTES, as committed. It ran through the shared multi-mode
    // viewer at first, which brought a mode switcher, a filter, a sort, a
    // search, an undo pair, a copy, a tree toggle, an open-out, and a
    // GitHub/Raw/CDN menu, all stacked above the data on a phone. That is an
    // editor's chrome, and nothing here is being edited: the crawl owns these
    // files, so every control except copy was answering a question the row does
    // not raise. The estate keeps the full multi-mode reading one tap away at
    // the github mark and at the data route (`toss-render.html#data=`).
    //
    // That line said "which is where a reader who wants to pivot a table should
    // go" until 2026-08-21, and it was wrong in a way nothing could catch: the
    // data route is a VIEWER, five ways of reading bytes, with no grouping and
    // no aggregation anywhere in it. Pivoting lives in the transform workbench
    // (`pages/transform.html`, its Pivot view), which is a different page for a
    // different verb. Naming the two apart is the fix; sending a reader to a
    // page that cannot do the thing was the bug.
    //
    // Rendered verbatim rather than re-serialized: the crawls already write with
    // a 2-space indent, and the row's promise is that this is what is committed,
    // which a reformat would quietly break.
    //
    // ONE BOX, not three. It used to sit in its own bordered, tinted, padded
    // box, indented under the icon, inside the card, around a viewer that draws
    // its own frame. Now a hairline separates it and the negative margin lets it
    // use the card's full width.
    const CONTENTS_TAB = `
      <template x-if="tab === 'contents'">
        <div class="flex flex-col min-h-0">
          <div x-show="peekErr" class="text-sm text-error font-mono py-2" x-text="peekErr"></div>
          <template x-if="!peekErr">
            <div class="flex flex-col min-h-0">
              <div class="flex items-center gap-2 pb-1.5 text-sm text-base-content/40">
                <span class="font-mono" x-text="peekLines"></span>
                <div class="grow"></div>
                <button @click="copyPeek()" class="btn btn-xs btn-ghost gap-1 px-1.5"
                        :class="peekCopied && 'text-success'" data-title-tip="Copy the whole file">
                  <i class="ph text-sm" :class="peekCopied ? 'ph-check' : 'ph-copy'"></i>
                  <span x-text="peekCopied ? 'Copied' : 'Copy'"></span>
                </button>
              </div>
              <pre class="h-[60vh] min-h-[16rem] overflow-auto rounded-box bg-base-200/40 p-2.5
                          font-mono text-sm leading-snug whitespace-pre"
                   x-text="peekText"></pre>
            </div>
          </template>
        </div>
      </template>`;

    // THE HISTORY PANEL: when this file actually changed, and by how much.
    //
    // It is built entirely from what the registry already commits, which is why
    // it exists at this size. The commit list is ONE call per file (the same
    // `history` the row already makes for `built`, asked for twenty rows rather
    // than one), and the magnitude of any one change is two blob reads done
    // only when that row is tapped. Nothing new is written, no schema moves,
    // and the estate gains no artifact to keep in step. The conventions' rule
    // is not to commit what a live read already answers, and the date and the
    // record set are exactly what a live read answers.
    //
    // WHAT IT CANNOT SAY, and where each limit is carried. This shipped as a
    // 40-word paragraph above the rows, stating all of it on every open, and
    // that was the wrong instrument: not over-claiming is a property of the
    // LABELS, while standing prose is insurance against a misreading the labels
    // already prevent. Four of ten visible lines on a phone, read once, noise
    // after. The rule the removal leaves behind: prose in the interface is the
    // expensive fallback for a label that cannot be made honest, and it should
    // be rare.
    //
    //   A run that found nothing leaves no trace, so this counts CHANGES, not
    //   runs. Carried by the summary's own first word, `10 changes`, which is
    //   the whole caveat in one word in the place the eye lands first.
    //
    //   A row is dated when a crawl NOTICED the change, not when it happened,
    //   so a gap bounds the interval rather than measuring it, and the cadence
    //   is partly a fact about the estate and partly about how often the page
    //   was open. This one no label can carry, so it hangs on the gap figure's
    //   own hover, where someone puzzling over a long gap will look.
    //
    // Both are limits of READING rather than writing, and the fix for either is
    // to have the crawl record something. A third limit WAS lifted that way,
    // and it is the exception that shows the rule: duration was nowhere,
    // because the only party that knows it is the browser that ran the crawl
    // and it reported it to a four-second toast, so the crawls now append a
    // `runs` record to the commit they were making anyway
    // (lib/kits/crawl-runs.js). That column needs no note either: a duration
    // shows or it does not, and a row from before the ring shipped carries no
    // figure rather than a zero.
    //
    // THE HEADER IS THE ANSWER MOST OF THE TIME. How often a store really
    // changes, and what a run of it costs, off the list already fetched. It
    // used to print the checking interval beside that, as the reading that said
    // whether the interval was set anywhere near right. There is no interval to
    // judge now: the crawls run when a view that reads them is opened and gate
    // themselves on motion, so how often the store changes IS how often the
    // crawl commits, and the two columns had become one fact.
    const HISTORY_TAB = (r) => `
      <template x-if="tab === 'history'">
        <div class="flex flex-col min-h-0">
          <div x-show="histErr" class="text-sm text-error font-mono py-2" x-text="histErr"></div>
          <template x-if="!histErr">
            <div class="flex flex-col min-h-0 gap-2">
              <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap text-sm">
                <span class="text-base-content/70" x-text="histSummary()"></span>
                <span x-show="!${r}.refresh" class="text-base-content/40">rebuilt by hand</span>
              </div>
              <div class="max-h-[55vh] overflow-auto -mx-1 px-1">
                <template x-for="(h, i) in histRows" :key="h.sha">
                  <div class="border-b border-base-200 last:border-0 py-1.5">
                    <!-- Wraps rather than clips: the row carries five readings
                         and a 430px phone cannot always hold them, so the
                         magnitude control drops to its own line instead of
                         sliding off the edge. -->
                    <div class="flex items-baseline gap-2 text-sm flex-wrap">
                      <span class="font-mono text-base-content/70 shrink-0"
                            :data-title-tip="h.date" x-text="h.stamp"></span>
                      <span class="text-base-content/40 shrink-0" x-text="h.ago"></span>
                      <!-- The gap carries the one caveat the labels cannot: it
                           measures noticing, not happening. On the hover of the
                           figure it qualifies, where someone puzzling over a
                           long gap will look, rather than as standing prose
                           every reader passes on every open. -->
                      <span class="text-base-content/30 font-mono shrink-0" x-text="h.gap"
                            :data-title-tip="h.gap ? 'Since the change before it. A crawl dates a change when it noticed it, not when it happened, so this bounds the interval rather than measuring it.' : ''"></span>
                      <!-- What the run cost, where the crawl recorded one. The
                           rest of the record is in the title: a duration is the
                           part worth a column, and "checked 19, read 4" is the
                           part worth a tap. -->
                      <span x-show="h.run" class="font-mono text-base-content/50 shrink-0"
                            :data-title-tip="h.runWhy" x-text="h.took"></span>
                      <div class="grow"></div>
                      <!-- THE MAGNITUDE IS LAZY, so this control exists before
                           its own answer does, and it carried the words "what
                           changed" twenty times down the column to say so. A
                           caret says the same thing in the idiom the panel
                           already uses, and the reading takes its place on the
                           tap, so the column is quiet until it has something to
                           report. The reason it is not eager: these files run
                           68 KB to 818 KB, and diffing twenty intervals up
                           front would read a megabyte and a half to fill a
                           column nobody asked for. Adjacent intervals share a
                           version, so the second tap costs one read, not two. -->
                      <button x-show="i < histRows.length - 1" @click="diffAt(${r}, i)"
                              class="btn btn-xs btn-ghost gap-1 px-1.5 shrink-0"
                              :class="histDiff[i]?.line ? 'text-base-content/70' : 'text-base-content/40 hover:text-primary'"
                              :data-title-tip="histDiff[i]?.line ? 'Which ' + ${r}.grain + 's moved' : 'Read both versions and name what moved'">
                        <i class="ph text-sm transition-transform"
                           :class="histDiff[i]?.busy ? 'ph-circle-notch animate-spin'
                                   : (histDiff[i]?.line ? 'ph-caret-down' : 'ph-caret-right')"></i>
                        <span x-show="histDiff[i]?.line" x-text="histDiff[i]?.line"></span>
                      </button>
                      <!-- The oldest row in the window has no predecessor here,
                           which is a limit of the window and not a claim that
                           nothing preceded it. -->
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

    // ── Calls: the last run, as the requests it made ──────────────────────
    //
    // The bar and the wire are live and gone; this is the same traffic kept. The
    // crawl writes `state/calls.json` when a run closes, last run per key,
    // overwritten, so opening this tab reads one small file rather than asking
    // anyone to have been watching.
    //
    // THE SHAPES TABLE IS THE POINT. A list of 214 rows is a record, not a
    // reading: what makes a crawl's cost legible is that 167 of them were one
    // tree read per branch, which only shows once the repo names and the shas
    // are collapsed out of the path. The full list stays underneath, since a
    // shape can hide the one call that failed.
    const CALLS_TAB = (r) => `
      <template x-if="tab === 'calls'">
        <div class="flex flex-col min-h-0 gap-2">
          <div x-show="callsErr" class="text-sm text-error font-mono py-2" x-text="callsErr"></div>
          <div x-show="!callsErr && !callsBusy && !callsRun"
               class="text-base text-base-content/50 py-2">
            No run logged yet. The next Refresh writes one.
          </div>
          <template x-if="callsRun">
            <div class="flex flex-col min-h-0 gap-2">
              <!-- The run, in one line: when, how long, how many, how much. -->
              <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap text-base">
                <span class="text-base-content/70" x-text="callsRun.verb"></span>
                <span class="text-base-content/40" x-text="ago(callsRun.at)"></span>
                <span class="font-mono text-base-content/50" x-text="humanSecs(callsRun.ms)"></span>
                <span class="font-mono text-base-content/50" x-text="callsRun.calls + ' calls'"></span>
                <span class="font-mono text-base-content/50" x-show="callsBytes()" x-text="callsBytes()"></span>
                <!-- A run logged while the refresh still ran in two passes says
                     so; nothing writes the field now. -->
                <span x-show="callsRun.passes > 1" class="text-base-content/40"
                      x-text="callsRun.passes + ' passes'"></span>
              </div>
              <!-- A truncated list must say so where the list is, not in a note
                   somewhere else: the ledger it came from trims at 400. -->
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

    // One panel, opened by one control, with the two readings as tabs.
    // In the strip's detail only (`detail`, set by STRIP's scope): the card
    // list no longer opens a panel in place.
    const PANEL = (r) => `
      <template x-if="open === ${r}.key && detail">
        <div class="flex flex-col min-h-0 gap-2 border-t border-base-300 pt-2 -mx-3 px-3" data-part="body">
          <!-- WHAT THIS ROW IS, above what it has been doing. The store path,
               the grain and the consumers used to sit on the collapsed row and
               were true there and in the way: a reader scanning four rows for
               the one that is behind is not reading a consumer list. They are
               facts about the file, so they open with the file. -->
          <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm pb-1">
            <span class="inline-flex items-baseline gap-1.5 min-w-0">
              <span class="font-mono text-base-content/50" x-text="'state/' + ${r}.file"></span>
              ${FILE_LINK(r)}
            </span>
            ${GRAIN(r)}
            <span class="text-base-content/30">used by</span>
            <template x-for="v in feedsOf(${r}.key)" :key="v">
              <button @click="goView(v)" class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                      :data-title-tip="'Open ' + viewLabel(v)">
                <i class="ph text-sm" :class="viewIcon(v)"></i><span x-text="viewLabel(v)"></span>
              </button>
            </template>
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
    // Commits listed per history open. One page of the commits API, so twenty
    // costs exactly what one costs; the ceiling is how much a reader will scan,
    // not what the call is worth. The summary says when the list IS the window,
    // so a store that changes hourly cannot pass its twenty most recent changes
    // off as its whole history.
    const HIST_DEPTH = 20;

    // THE GRAIN: what one record in this store is. It is the only structured
    // thing worth keeping from the sentence that used to sit under each label,
    // and it is the axis that actually differs between these files: configs and
    // activity key by repo, sessions keys by session, the entity index keys by
    // repo again but over seven checkouts rather than the estate. Everything
    // else that sentence carried was a paragraph nobody finished reading, three
    // wrapped lines tall on a phone, restating what the label and the consumer
    // chips already say.
    const GRAIN = (r) => `
      <span class="badge badge-ghost badge-sm font-normal gap-1 text-base-content/50"
            :data-title-tip="'One record per ' + ${r}.grain + ', over ' + ${r}.scope">
        <i class="ph ph-rows text-sm"></i><span x-text="'per ' + ${r}.grain"></span>
      </span>`;

    // WHO CONSUMES THIS, as view keys rather than prose. Each entry names a
    // view the shell routes, so the chip navigates there and you can go look at
    // the data being used instead of reading a sentence about it.
    //
    // IT IS NO LONGER AUTHORED HERE, and that is the point. A row used to carry
    // its own `feeds` array while nothing said what a view depends on, so the
    // relation had one hand-kept side and answered in one direction. The
    // authored side is now `reads` on docs/app-routes.csv, one column on the
    // registry that already owns a routed view; the chips are its inverse,
    // composed at read time and never stored, so the two cannot part.
    // node/build/cache-readers.mjs bounds what may be claimed there, and
    // state-feeds.test.mjs is where the two meet.
    //
    // The list is still deliberately only the CLEAN answers. The prose it
    // replaced also named the sidebar, quick links, and things below view
    // granularity ("the Repos cards' rollups", "the Search view's session
    // lane", now the floor panel's Sessions group). Those are real, and none of them is a view, so inventing keys for
    // them would be the over-normalization that makes a registry stop meaning
    // anything, so they get no chip.
    const ROUTES_REPO = 'mehrlander/web-tools';
    const ROUTES_MANIFEST = 'docs/app-routes.csv';

    // Where the crawls log their last run. One file for all three, a run per
    // key, overwritten each time: see the shell's saveCrawlCalls for why the
    // log is separate from the caches and why only the last run is kept.
    const CALLS_PATH = 'state/calls.json';

    // How a chip is DRAWN, which the manifest does not say: the icon and the
    // shell method a tap calls. The label is a copy of the manifest's, kept
    // because a chip that has to wait for a fetch to know its own name would
    // render as a raw key for the first paint. Which views appear is no longer
    // decided here; it is decided by `reads`, so a key missing from this table
    // draws its own name and a plain square rather than disappearing.
    //
    // The label is gated against the manifest and the ICON IS NOT, there being
    // no icon column to hold it to. Match estateNav when adding a row.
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

    // The three registry caches the app itself crawls. `refresh` names a shell
    // method rather than closing over it, since the shell is not up when this
    // module registers.
    // `records` names the top-level map whose keys ARE this store's records, so
    // the history panel can count and diff every file through one reading
    // rather than four bespoke ones. It is the machine-readable half of `grain`,
    // which says the same thing to a person: configs and activity key by repo
    // under `repos`, sessions carries its rows as a list under `rows` (keyed
    // by id in recordsOf; a file from before 2026-09-02 also carried the same
    // rows a second time under `byPath`, and is read through that when it has
    // no rows), the entity index keys by short repo name under `repos`.
    const CACHES = [
      { key: 'configs', file: 'configs.json', label: 'Repo configs', icon: 'ph-sliders-horizontal',
        grain: 'repo', scope: 'every account repo', records: 'repos',
        cost: 'one config read per account repo',
        checkedKey: 'wt:configCacheCheckedAt',
        refresh: 'refreshConfigs', busy: 'configRefreshing' },
      // Renamed from 'Branch activity' when the group arrived. The old label
      // was the confusion in three words: 'Activity' is the nav stop over five
      // views, Sessions among them, so a row wearing it read as THE activity
      // cache and made the Sessions row look like a half that had been
      // separated off. Under the group heading the row is Branches, which is
      // what its own `used by` chip has said all along.
      { key: 'activity', file: 'activity.json', label: 'Branches', icon: 'ph-git-branch',
        grain: 'repo', scope: 'estate members', records: 'repos', group: 'activity',
        // The event this row's strip draws, and the noun it is counted in.
        // `recentCommits` is already dated, already committed, and already the
        // thing the Activity pane reads: no new read, no new artifact.
        stream: 'commits',
        cost: 'a quick pass in seconds, then a branch scan per repo that took a push',
        checkedKey: 'wt:activityCacheCheckedAt',
        refresh: 'refreshActivity', busy: 'activityRefreshing' },
      // A leg of the activity crawl rather than a crawl of its own: it reads a
      // repo's file list only when the activity pass saw that repo's default
      // branch move, so it shares that row's press, throttle and busy flag.
      { key: 'files', file: 'files.json', label: 'File names', icon: 'ph-files',
        grain: 'repo', scope: 'estate members', records: 'repos', group: 'activity',
        cost: 'one tree read per repo whose default branch moved',
        checkedKey: 'wt:activityCacheCheckedAt',
        refresh: 'refreshActivity', busy: 'activityRefreshing' },
      { key: 'sessions', file: 'sessions.json', label: 'Sessions', icon: 'ph-terminal-window',
        grain: 'session', scope: 'every captured record', records: 'rows', group: 'activity',
        stream: 'sessions',
        cost: 'one tree read plus a blob per new record',
        checkedKey: 'wt:sessionsCacheCheckedAt',
        refresh: 'refreshSessions', busy: 'sessionsRefreshing' },
    ];

    // A GROUP is several caches under one press. `refresh` names the shell
    // method that runs every member, in the order the shell picks, and reports
    // once. Each member keeps its own `refresh` too: unused by this view now,
    // still what the panes' own buttons and the arrival paths call.
    //
    // Only one group exists and the shape is general anyway, because the
    // alternative was hardcoding 'the activity two' into the template and
    // teaching the next reader that grouping is a special case rather than a
    // property a cache declares.
    const GROUPS = {
      // ph-pulse is the estate nav's Activity icon. This heading and the stop
      // it names should not be two different pictures of one thing.
      activity: { key: 'activity', label: 'Activity', icon: 'ph-pulse',
                  note: 'two crawls, one press', refresh: 'refreshActivityGroup' },
    };

    // The fourth file, and the one no press here can rebuild. Its own account
    // of who owns its freshness is in the registry's README; this row is the
    // short form. It is no longer the only row without a button (the titles
    // export above has none either) and it is still the only state/ FILE
    // without one, which is what this row is about: the other one is an input
    // from another repo.
    // Its consumers are PAGES rather than views, which is why they are a
    // separate field: a page opens at its own URL, a view is a stop inside this
    // shell, and collapsing the two would make the chip lie about where a tap
    // goes.
    const OFFLINE = {
      key: 'entities', file: 'entities.json', label: 'Entity index', icon: 'ph-tag',
      grain: 'repo', scope: 'seven checkouts', records: 'repos',
      pages: [{ path: 'pages/entities.html', label: 'Entities' },
              { path: 'pages/citations.html', label: 'Citations' }],
      cost: '~30 min of model time over ~4,000 files in seven checkouts',
      builder: 'projects/text/instruments/concept-lab/build-entity-index.py',
      builderRepo: 'mehrlander/home',
    };

    // THE SECOND ROW WITH NO BUTTON, and the reason is a different one, which
    // is why it gets a row rather than a line on the Sessions card.
    //
    // A session's real title, the string in the claude.ai sidebar, cannot be
    // captured from inside a sandbox session: it is generated server-side and
    // the container's credentials are scoped away from the endpoint that would
    // return it (measured across eight routes on 2026-08-10). What closed the
    // gap was a different venue. A Dispatch session, running on the desktop
    // where the browser login lives, exports the titles to a dated CSV in
    // chat-histories, and the sessions crawl joins them onto the rows it
    // already builds.
    //
    // So this row reports an AGE THE PAGE CANNOT FIX, like the entity index
    // above it, but not for the entity index's reason. That one has no button
    // because rebuilding costs half an hour of model time; this one has no
    // button because the builder is on another machine and is attended, so a
    // day the desktop sleeps is a day with no export. Same absence, two
    // reasons, and the reader is owed the difference.
    //
    // WHY IT IS HERE AND NOT ON THE SESSIONS PANE. It shipped there, as an
    // inline "Titles as of DATE · N of M named" line, and was removed on
    // 2026-08-27 (PR #532): the pane defaults to a Day scope, every session in
    // it postdates the export, and the line read "0 of N named", which looks
    // like a broken join rather than an export that is simply older than the
    // rows on screen. The count is a fact about the title COLUMN, not about
    // whichever rows a scope happens to show, and this is the view that reports
    // ages of things the estate derives. The follow-up named in that PR's
    // message, landed here.
    //
    // NOT A `state/` FILE, and the row says so by naming its own path. It is an
    // input to the estate rather than an artifact of it; what it produces, the
    // `title` on every sessions row, is derived and lives in the file the
    // Sessions card above already reports.
    const TITLES = {
      key: 'titles', label: 'Session titles', icon: 'ph-textbox',
      repo: 'mehrlander/chat-histories',
      // It has no file of its own under state/, so no scan can find who reads
      // it. `via` says how it arrives instead: the sessions crawl joins the
      // export onto the rows it already builds, so a view sees a title only by
      // reading sessions.json. That makes the claim checkable rather than
      // exempt, and the gate holds a view reading titles to reading sessions.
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

    // THE THIRD ROW WITH NO BUTTON, for a third reason. The entity index has
    // none because a rebuild costs half an hour of model time, the titles
    // export because its builder is on another machine; this file has none
    // because it already has a writer, and a press here would be a second one.
    // The scheduled-tasks workflow (.github/workflows/scheduled-tasks.yml)
    // writes it from GitHub's machines when a task run inside that workflow is
    // due, and only then: a workflow it dispatches keeps its last run in GitHub's own
    // record, not here. Its records are the tasks; the Map's Scheduled tab draws
    // them with their schedules and stages.
    const SCHEDULED = {
      key: 'scheduled', file: 'scheduled-tasks.json', label: 'Scheduled tasks', icon: 'ph-clock-clockwise',
      grain: 'task', scope: 'the tasks run inside the scheduled-tasks workflow', records: 'tasks',
      writer: '.github/workflows/scheduled-tasks.yml',
    };


    // ONE CARD, rendered for every cache row whether it stands alone or sits in
    // a group. Lifted out of the render block when the Activity group arrived,
    // rather than copied into each branch of the group test: two copies of a
    // hundred-line card is the shape where a fix lands in one of them and
    // nobody notices for weeks.
    // The two hand-built rows, the entity index and the scheduled tasks,
    // drawn in the card list and again as the strip's detail (STRIP below).
    const OFFLINE_CARD = `
            <template x-if="offline">
              <div :id="'state-' + offline.key"
                   class="rounded-box border border-dashed bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                   :class="item === offline.key ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
                <div class="flex items-start gap-2 min-w-0">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-baseline gap-2 flex-wrap">
                      <i class="ph text-lg text-base-content/50 self-center" :class="offline.icon" data-part="meta"></i>
                      <!-- Trimmed with the other three: this row is built by
                           hand rather than from CARD, so the same pass has to
                           be made twice or the one row that cannot be refreshed
                           becomes the one row still carrying its file's
                           paperwork on the collapsed card. -->
                      <span class="font-semibold" x-text="offline.label" data-part="title"></span>
                    </div>
                  </div>
                  <span class="text-sm text-base-content/40 italic shrink-0 pt-1.5"
                        :data-title-tip="'Rebuilding costs ' + offline.cost" data-part="meta">no refresh here</span>
                </div>
                <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base" data-part="meta">
                  <span class="flex items-center gap-1.5" :data-title-tip="offline.builtAt || 'no commit found'">
                    <i class="ph ph-git-commit text-base-content/40"></i>
                    <span class="text-base-content/40">built</span>
                    <span :class="offline.stale ? 'text-warning font-medium' : 'text-base-content/70'"
                          x-text="offline.builtAgo || 'unknown'"></span>
                  </span>
                  <span class="flex items-center gap-1.5 text-base-content/40">
                    <i class="ph ph-terminal"></i>
                    <a :href="hubGh(offline.builder, offline.builderRepo)" target="_blank" rel="noopener"
                       class="font-mono text-sm hover:text-primary transition-colors"
                       x-text="(offline.builderRepo ? offline.builderRepo.split('/')[1] + ': ' : '') + offline.builder"></a>
                  </span>
                </div>
                <div class="flex items-start gap-2">
                  <div class="grow"></div>
                  ${FILE_CONTROLS('offline')}
                </div>

                <template x-if="open === offline.key && detail">
                  <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm border-t border-base-300 pt-2 -mx-3 px-3" data-part="body">
                    <span class="inline-flex items-baseline gap-1.5 min-w-0">
                      <span class="font-mono text-base-content/50" x-text="'state/' + offline.file"></span>
                      ${FILE_LINK('offline')}
                    </span>
                    ${GRAIN('offline')}
                    <span class="text-base-content/30">used by</span>
                    <template x-for="pg in offline.pages" :key="pg.path">
                      <a :href="pageUrl(pg.path)" target="_blank" rel="noopener"
                         class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                         :data-title-tip="pg.path">
                        <i class="ph ph-arrow-square-out text-sm"></i><span x-text="pg.label"></span>
                      </a>
                    </template>
                  </div>
                </template>

                ${PANEL('offline')}
              </div>
            </template>`;
    const SCHEDULED_CARD = `
            <template x-if="scheduled">
              <div :id="'state-' + scheduled.key"
                   class="rounded-box border border-dashed bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                   :class="item === scheduled.key ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
                <div class="flex items-start gap-2 min-w-0">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-baseline gap-2 flex-wrap">
                      <i class="ph text-lg text-base-content/50 self-center" :class="scheduled.icon" data-part="meta"></i>
                      <span class="font-semibold" x-text="scheduled.label" data-part="title"></span>
                    </div>
                  </div>
                  <span class="text-sm text-base-content/40 italic shrink-0 pt-1.5"
                        data-title-tip="The scheduled-tasks workflow writes it from GitHub's machines; a press here would be a second writer"
                        data-part="meta">no refresh here</span>
                </div>
                <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base" data-part="meta">
                  <span class="flex items-center gap-1.5" :data-title-tip="scheduled.builtAt || 'no commit found'">
                    <i class="ph ph-git-commit text-base-content/40"></i>
                    <span class="text-base-content/40">written</span>
                    <span class="text-base-content/70" x-text="scheduled.builtAgo || (scheduled.loaded ? 'not yet' : 'unknown')"></span>
                  </span>
                  <span class="flex items-center gap-1.5 text-base-content/40">
                    <i class="ph ph-terminal"></i>
                    <a :href="hubGh(scheduled.writer)" target="_blank" rel="noopener"
                       class="font-mono text-sm hover:text-primary transition-colors" x-text="scheduled.writer"></a>
                  </span>
                </div>
                <template x-for="t in scheduled.tasks || []" :key="t.id">
                  <p class="text-sm text-base-content/70"><span class="font-mono" x-text="t.id"></span> <span x-text="t.line"></span></p>
                </template>
                <p x-show="scheduled.loaded && !(scheduled.tasks || []).length" class="text-sm text-base-content/50">No task run inside the scheduled-tasks workflow has written yet.</p>
                <div class="flex items-start gap-2">
                  <div class="grow"></div>
                  ${FILE_CONTROLS('scheduled')}
                </div>
                ${PANEL('scheduled')}
              </div>
            </template>`;

    // THE STRIP. Opening a file (its caret, or an address naming it) replaces
    // the card list with the files that have a panel, beside the picked one's
    // card and panel; All state, Escape and Back return to the cards. History:
    // the panel opened inside its card until 2026-12-18.
    const STRIP = `
      <div x-show="stripOpen" x-cloak class="flex flex-col gap-2 min-w-0" data-at="state-strip"
           @keydown.escape.window="stripOpen && !window.swipeDeck?.top?.() && closeStrip()">
        <div class="flex items-center gap-2">
          <button type="button" @click="closeStrip()" class="btn btn-ghost btn-sm gap-1.5 text-base"
                  data-at="state-strip-close" data-title-tip="Back to all state (Esc)">
            <i class="ph ph-caret-left"></i><span>All state</span></button>
          <span class="font-mono text-sm text-base-content/50 tabular-nums"
                x-text="stripIds.length + (stripIds.length === 1 ? ' file' : ' files')"></span>
        </div>
        <div x-ref="stStrip" class="h-[calc(100dvh-13rem)] min-h-[28rem] max-sm:-mx-4" data-pattern="linked-swiper">
          <div x-ref="stStripList" role="listbox" aria-label="State files" class="max-sm:px-4">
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
                  <!-- The icon rides the TITLE LINE rather than a gutter of its
                       own. Hanging it to the left indented every line under it,
                       which cost about 28px of width on every row, narrowed the
                       description into three wrapped lines on a phone, and left the
                       meta lines choosing between a matching indent and a ragged
                       edge. Flush left, the card reads as one column. -->
                  <div class="flex items-start gap-2 min-w-0">
                    <div class="min-w-0 flex-1">
                      <!-- The path is a LABEL, not a link. It used to be an
                           anchor to GitHub, which is the one place a tap here
                           should not go: this is the app, the file is data, and
                           the app can render it. Expand reads it in place; the
                           github mark is the deliberate way out. -->
                      <!-- THE NAME, AND NOTHING ELSE. The store path, the grain
                           chip and the consumer chips moved into the panel on
                           2026-08-23. Each was true and none was the question a
                           reader opens this view with: three of the four things
                           on a collapsed row described the file rather than its
                           state, and the reading that answers "is this current"
                           was competing with them for a phone's width.
                           They are one tap away, on the panel that exists to
                           hold what a row is rather than how it is doing. -->
                      <div class="flex items-baseline gap-2 flex-wrap">
                        <i class="ph text-lg text-base-content/50 self-center" :class="r.icon" data-part="meta"></i>
                        <span class="font-semibold" x-text="r.label" data-part="title"></span>
                      </div>
                    </div>
                    <!-- The control sits with the row it acts on, which is the
                         whole move: one button, next to the age that says
                         whether to press it. -->
                    <!-- THE CONTROL COLUMN. Refresh acts on the crawl, Expand
                         acts on the file, and both act on this row, so they
                         stack in one place rather than putting Refresh here and
                         leaving Expand orphaned at the end of the chip line. -->
                    <!-- A GROUPED row has no button of its own: its press is on
                         the group header, because the rows under it are one
                         gesture. The row keeps its own progress bar and its own
                         wire line below, so a shared press still reads per file. -->
                    <template x-if="!r.group">
                      <button @click="run(r)" :disabled="!authed() || busy(r)" data-part="actions"
                              class="btn btn-sm gap-1.5 shrink-0 min-w-[7rem] disabled:opacity-40 disabled:border-base-300"
                              ${REFRESH_BTN('busy(r)')}
                              :data-title-tip="refreshWhy(r)">
                        <i class="ph ph-arrows-clockwise text-base" :class="busy(r) && 'animate-spin'"></i>
                        <span x-text="busy(r) ? 'Running…' : 'Refresh'"></span>
                      </button>
                    </template>
                  </div>

                  <!-- CHECKED LEADS, and it is the only reading at full
                       weight. It is the question people open this view with,
                       and it was the fourth of four things on this line. The
                       update age follows in the same breath, because the pair
                       is what neither half says alone: a crawl that ran and
                       found nothing does not commit, so "checked just now,
                       written 3d ago" reads as current where a lone age reads
                       as neglect. The word is "written" (since 2026-10-05; it
                       was "built", then "updated"). These files are written
                       only when something in them actually moved, so the date
                       still means what a reader wants it to, and "written"
                       names the act exactly: checking READS the store, the
                       crawl WRITES this file, and the source changing is a
                       third thing ("last change", below). "Updated" overlapped
                       both neighbours, since a check is colloquially an update
                       and so is a change at the source. -->
                  <div class="flex items-center gap-x-2 gap-y-1 flex-wrap text-base" data-part="meta">
                    <!-- THE ONE MOMENT THERE IS SOMETHING LIVE TO SAY. The row
                         used to go from "1d ago" straight to "22m ago" with
                         nothing in between, so the seconds when the answer was
                         actually being fetched were the seconds the row was
                         quietest. The clause it replaces is the right place for
                         it: this is the same reading, in its other state. -->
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
                              x-text="r.checkedAgo || 'not yet'"></span>
                      </span>
                    </template>
                    <span class="text-base-content/30">·</span>
                    <!-- LAST CHANGE vs WRITTEN, and the two words are not
                         interchangeable. "last change" is when the SOURCE last
                         moved: the newest commit across the estate, the newest
                         session started. "written" is when this cache file was
                         last committed, which is a fact about the crawl. A row
                         with a real event stream says the first; a row without
                         one says the second and does not pretend otherwise.
                         Substituting the cache-write time under the word
                         "change" would be the exact misreading this pass
                         exists to remove. -->
                    <span class="text-base-content/40"
                          x-text="r.stream ? 'last change' : 'written'"></span>
                    <span class="text-base-content/70" :data-title-tip="changeTitle(r)"
                          x-text="changeAgo(r)"></span>
                  </div>

                  ${TICKS('r')}

                  <!-- Directly under the ages, which is the line it supersedes
                       while the crawl runs: the ages say whether to press, the bar
                       says how far the press has got. -->
                  ${PROGRESS('r')}

                  <!-- WHO USES IT, as chips that go there. The prose this
                       replaced could not be tapped, could not be checked, and
                       said more than anyone reads on a phone. The two file
                       controls ride the same line, right-aligned: read it here,
                       or leave for GitHub. -->
                  <!-- The row's last line is now the controls alone. The
                       consumer chips moved into the panel with the path and
                       the grain: a
                       consumer list is a fact about what the cache FEEDS, which
                       nobody is reading while scanning four rows for the one
                       that is behind. -->
                  <div class="flex items-start gap-2">
                    <div class="grow"></div>
                    ${FILE_CONTROLS('r')}
                  </div>

                  ${PANEL('r')}
                </div>
`;

    // The group's own line: name, what it is in one phrase, and the press.
    // It carries no ages, deliberately. Two files have two `built` dates and
    // two `checked` stamps, and a heading that averaged them or picked one
    // would be the first authored claim in a view built entirely from read
    // facts. The ages stay on the rows that own them.
    const GROUP_HEAD = `
      <template x-if="g.group">
        <div class="flex items-center gap-2 px-1 pt-0.5" data-part="group">
          <i class="ph text-lg text-base-content/50" :class="g.group.icon" data-part="meta"></i>
          <span class="font-semibold" x-text="g.group.label"></span>
          <!-- The note, and now nothing takes turns with it. A live probe
               reading used to displace it here; the rows below carry the two
               ages that replaced that reading, and each is per file, which the
               heading never could be. Wide screens only: the note is a
               first-sight convenience, and at 390px it competes with a button
               that does the actual work. -->
          <span class="text-sm text-base-content/30 hidden sm:inline" x-text="g.group.note" data-part="summary"></span>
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

    // The view's reads on arrival and on a tap run as jobs (gh-boot.js, the job
    // ledger), so the Traffic page can say which calls they made and why.
    const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();
    return {
      description: 'State view: the estate’s derived state in one list: the five caches in the private registry (configs, branches, file names, sessions, entities) with when each was last built and last checked, plus the two local caches (search, the page itself). Each row carries its store, its builder, what it costs, and two ages: when this browser last checked it, and when it last actually changed. Nothing advertises a schedule, because there is none: arriving here runs all three crawls, and each gates itself per unit of work on whether its source moved. Branches, File names and Sessions sit in one Activity group under a single Refresh, since one push or one session ending moves them together; repo configs keeps its own button, and the entity index says plainly that it has none.',

      rows: [],
      // key -> { ticks: [percent], n, newest, partial } : the 24h source strip
      pulse: {},
      _events: {},       // key -> the events themselves, so a window change re-derives          // the three registry caches, resolved
      offline: null,     // the entity index row, resolved
      scheduled: null,   // the scheduled-tasks state row, resolved
      titles: null,      // the session-titles export row, resolved
      loading: false,
      err: '',            // a read that failed
      note: '',           // a state that is not a failure (signed out)
      now: Date.now(),   // ticked so the ages move without a reload
      wireAt: 0,         // ticked by the traffic event, so the wire line redraws
      item: '',          // the row a link named (?item=), highlighted on arrival
      open: '',          // which row's panel is open; one at a time
      // THE STRIP (kits/linked-swiper.js): a pick opens the compact list of
      // the files with a panel beside the picked file's card and panel, as
      // the Sessions and Branches panes do. `stripOpen` shows it; `detail` is true only inside the
      // strip's cards (STRIP_CARD's scope), which is where a panel draws.
      stripOpen: false,
      detail: false,
      stripIds: [],
      tab: 'contents',   // which reading it shows; sticky across rows
      peekBusy: '',      // which row is fetching
      peekErr: '',
      peekText: '',      // the bytes, verbatim
      peekLines: '',
      peekCopied: false,
      histBusy: '',
      histErr: '',
      histRows: [],      // [{sha, stamp, ago, gap, gapMs}], newest first
      histDiff: {},      // interval index -> {busy, err, line, records[]}
      callsBusy: false,
      callsErr: '',
      callsRun: null,    // the logged last run for the open row
      graphQLRepo: '',
      graphQLLoading: false,
      graphQLErr: '',
      graphQLTab: 'response',
      graphQLCopied: false,

      template: `
        <div class="w-full">
          <!-- NO TITLE HERE. This pane sits directly under a pill that says
               State, so a heading saying it again is the view restating its own
               name, and it cost a fifth of the screen on a phone before the
               first row. It was right while State was a nav stop with nothing
               above it naming the pane; the pill row took that job on
               2026-08-23 and the heading did not notice.
               Its two controls survive, right-aligned on the line the DERIVED
               label already occupies: neither is a title, and neither belongs
               to any one row. -->
          <div x-show="note" class="text-base text-base-content/50 mb-4 flex items-center gap-1.5">
            <i class="ph ph-info shrink-0"></i><span x-text="note"></span>
          </div>
          <div x-show="err" class="alert alert-error py-2 px-3 text-base mb-4" x-text="err"></div>

          ${STRIP}

          <!-- Responsive 2-column layout on desktop: derived caches on the left, activity discovery on the right -->
          <div x-show="!stripOpen" class="grid gap-6 @3xl:grid-cols-2 @3xl:items-start">
            <!-- data-pattern and data-part declare this column a List and name
                 its parts (data/ui-units/codebook.md, "Declaring a pattern in
                 markup"); nothing at runtime reads them. One list of caches,
                 divided by the Derived and This browser headings; Discovery
                 beside it is not part of it. -->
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

            <!-- THE TITLES EXPORT SITS WITH SESSIONS, not with the other row
                 that has no button. It shipped beside the entity index on the
                 reading that the two are a pair, both being things this page
                 reports and cannot fix. They are, and that is a property each
                 row states on itself ("no refresh here", and a tooltip saying
                 why); it is not what a reader arrives looking for.
                 What they arrive with is the Sessions pane's age pill, which
                 aims at the sessions row and scrolls that card to the middle of
                 the screen. The export IS an input to that cache, joined onto
                 its rows, so landing on Sessions and finding the titles reading
                 in the same screen is the whole route: the pane gave up its own
                 copy of this date on 2026-08-28 and sends the question here.
                 One row further down, past a cache about something else, and
                 the hand-off needs a scroll nobody was told to make.
                 Shorter than the entity index card below because it has less
                 paperwork: not a state/ file, so no history to open and no
                 bytes to expand. -->
            <template x-if="titles">
              <div :id="'state-' + titles.key"
                   class="rounded-box border border-dashed bg-base-100 p-3 flex flex-col gap-2 transition-colors duration-500"
                   :class="item === titles.key ? 'border-primary bg-primary/10' : 'border-base-300'" data-part="item">
                <div class="flex items-start gap-2 min-w-0">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-baseline gap-2 flex-wrap">
                      <i class="ph text-lg text-base-content/50 self-center" :class="titles.icon" data-part="meta"></i>
                      <span class="font-semibold" x-text="titles.label" data-part="title"></span>
                    </div>
                  </div>
                  <span class="text-sm text-base-content/40 italic shrink-0 pt-1.5"
                        :data-title-tip="titles.why" data-part="meta">no refresh here</span>
                </div>
                <div class="flex items-center gap-x-4 gap-y-1 flex-wrap text-base" data-part="meta">
                  <!-- The export's own date, which is the whole reason this row
                       exists: a dated snapshot behind a live view is exactly the
                       case that reads as current. -->
                  <span class="flex items-center gap-1.5" :data-title-tip="titles.at || 'no export read'">
                    <i class="ph ph-calendar-dot text-base-content/40"></i>
                    <!-- "exported", not "as of": this is the date of an input
                         the page cannot rebuild, and "as of" is the phrase the
                         age pills dropped because it read as a cache's age. -->
                    <span class="text-base-content/40" x-text="titles.verb || 'exported'"></span>
                    <span :class="titles.stale ? 'text-warning font-medium' : 'text-base-content/70'"
                          x-text="titles.ago || 'unknown'"></span>
                  </span>
                  <!-- COVERAGE, WITH THE FLOOR IN THE TOOLTIP. A bare "149 of
                       212" invites the reading that 63 rows are broken. They
                       are not: every row without an exported title shows the
                       name derived from its branch, which is the floor the join
                       was built on top of and never replaces. -->
                  <span class="flex items-center gap-1.5" :data-title-tip="coverWhy()">
                    <i class="ph ph-textbox text-base-content/40"></i>
                    <span x-text="titles.named + ' of ' + titles.total"
                          class="text-base-content/70 tabular-nums"></span>
                    <span class="text-base-content/40">named</span>
                  </span>
                  <span class="flex items-center gap-1.5 text-base-content/40">
                    <i class="ph ph-arrow-u-down-left"></i>
                    <span x-text="titles.venue"></span>
                  </span>
                </div>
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
                  <span class="text-base-content/30">used by</span>
                  <template x-for="v in feedsOf(titles.key)" :key="v">
                    <button @click="goView(v)" class="btn btn-xs btn-ghost gap-1 px-1.5 text-base-content/60 hover:text-primary"
                            :data-title-tip="'Open ' + viewLabel(v)">
                      <i class="ph text-sm" :class="viewIcon(v)"></i><span x-text="viewLabel(v)"></span>
                    </button>
                  </template>
                </div>
              </div>
            </template>

            <!-- The row with no button. Same card, so it reads as a peer of the
                 other three rather than a footnote, and says in the open why
                 the control is missing. -->
            ${OFFLINE_CARD}

            <!-- The scheduled-tasks row: the offline card's shape, with its own reason
                 for having no button and each task's last run in place of a
                 builder. -->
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
              <h3 class="text-base font-mono uppercase tracking-widest text-base-content/40 mb-2 flex items-center gap-2">
                <span>Discovery</span>
                <span class="badge badge-sm badge-ghost font-mono text-xs normal-case">GraphQL</span>
                <div class="grow"></div>
                <button @click="fetchActivityGraphQL(graphQLRepo, true)" :disabled="graphQLLoading"
                        class="btn btn-ghost btn-sm gap-1.5 text-primary" data-title-tip="Send live GraphQL query to GitHub">
                  <i class="ph" :class="graphQLLoading ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                  <span class="hidden sm:inline" x-text="graphQLLoading ? 'Querying…' : (graphQLRepo === 'all' ? 'Fetch all live' : 'Fetch live')"></span>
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

                <!-- Transparent explanation -->
                <div class="text-xs text-base-content/70 bg-base-200/50 rounded-lg p-2.5 flex items-start gap-2 leading-relaxed">
                  <i class="ph ph-lightbulb text-warning text-base shrink-0 mt-0.5"></i>
                  <span>
                    GitHub's GraphQL schema scopes queries to a single repository (<code>repository(owner, name)</code>). To discover activity across the entire estate without N+1 REST calls, the crawler executes <code>BranchesDatedSessions</code> for each active repo in parallel. Each query inspects commit dates (<code>TAG_COMMIT_DATE</code>) and recent history (<code>depth: 8</code>) for <code>Claude-Session: &lt;url&gt;</code> git trailers.
                  </span>
                </div>

                <!-- Error message if any -->
                <div x-show="graphQLErr" class="rounded-lg bg-error/10 border border-error/30 text-error p-2.5 text-xs font-mono"
                     x-text="graphQLErr"></div>

                <!-- Metrics bar -->
                <div x-show="currentGraphQL" class="flex items-center flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/60 font-mono py-1 border-b border-base-200">
                  <span>Queried: <span class="text-base-content font-medium" x-text="currentGraphQL?.at ? (new Date(currentGraphQL.at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', second:'2-digit'})) : 'live'"></span></span>
                  <span x-show="currentGraphQL?.duration != null">Duration: <span class="text-base-content font-medium" x-text="(currentGraphQL?.duration ?? 0) + 'ms' + (currentGraphQL?.isAll ? ' (' + (currentGraphQL?.repoCount ?? 0) + ' repos)' : '')"></span></span>
                  <span>Branches: <span class="text-base-content font-semibold" x-text="currentGraphQL?.branches?.length ?? currentGraphQL?.branchesCount ?? 0"></span></span>
                  <span>Sessions linked: <span class="text-primary font-semibold" x-text="currentGraphQL?.sessions ? Object.keys(currentGraphQL.sessions).length : (currentGraphQL?.sessionsCount ?? 0)"></span></span>
                  <span x-show="currentGraphQL?.isAll">Scope: <span class="text-primary font-semibold" x-text="(currentGraphQL?.repoCount ?? 0) + ' repos'"></span></span>
                  <span>Order: <span :class="currentGraphQL?.ordered ? 'text-success' : 'text-warning'" x-text="currentGraphQL?.ordered ? 'TAG_COMMIT_DATE' : 'fallback'"></span></span>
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
                    <span x-text="graphQLRepo === 'all' ? 'No GraphQL response recorded yet. Click &quot;Fetch all live&quot; above to run the query across the estate.' : 'No GraphQL response recorded yet for this repo. Click &quot;Fetch live&quot; above to query GitHub.'"></span>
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
                  <div x-show="currentGraphQL?.isAll" class="text-xs text-base-content/60 italic">
                    GitHub's GraphQL schema requires querying a single repository at a time. The query below is dispatched per repository:
                  </div>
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
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        if (!this.graphQLRepo) {
          this.graphQLRepo = 'all';
        }
        // The title-tip kit, for the legends on this view's chips and counts. Fire
        // and forget: the kit is delegated and watches for elements written
        // later, so arriving after the panels are drawn costs nothing.
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        // The Ages re-read, declared beside the shell's cache re-read
        // (kits/view-declarations.js). It runs no crawl. The ages are what
        // this view shows, so it is the default Ctrl or Cmd+R runs, and the
        // FAB's Refresh section is its visible form: the Derived heading's
        // Ages button is retired (inquiry refresh-shortcut-k8qopw).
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
          label: 'Re-read the ages', kind: 're-read', default: true, run: () => asJob('State: ages', 'tap', () => this.load()) }] });
        asJob('State: ages', 'arrival', () => this.load());
        // Not awaited: the chips are detail inside a panel nobody has opened
        // yet, and holding the ages behind a manifest fetch would delay the
        // reading the view exists for.
        asJob('State: route reads', 'arrival', () => this.loadRouteReads());
        // The addressed row. The shell parked it on arrival and announces every
        // later aim, so a second age pill moves the highlight in a view that is
        // already up. Rows carry `id="state-<key>"`, which makes the anchor a
        // real element rather than a scroll offset computed here.
        this.aim(window.__app?.stateItem);
        this._aim = (e) => this.aim(e.detail);
        document.addEventListener('web-tools:state-item', this._aim);
        // The ages are the content, so they cannot sit still. A minute is the
        // resolution GH.ago reports below an hour, so anything faster redraws
        // without changing a character.
        // The span preference that used to be restored here is gone with the
        // toggle: it remembered which of the two rails to show, and both are
        // drawn now. The key it wrote (`wt:statePulseWindow`) is left unread
        // rather than cleared, since removing a value on load would be a write
        // performed to tidy up after a feature nobody asked about.
        this._tick = setInterval(() => { this.now = Date.now(); }, 60_000);
        // A crawl started from a row lands asynchronously; the shell announces
        // each one, and re-reading the ages is one cheap call per file.
        // A finished crawl re-reads the ages, and the Calls tab too when it is
        // the open one: its whole subject is the run that just ended, so holding
        // the previous read there would show the wrong run at the one moment the
        // right one exists.
        this._done = (e) => {
          // Activity and Sessions hand the document they just built along with
          // the event. Keep that exact copy for the source strip: an immediate
          // GET of the moving `main` URL can still return the browser's cached
          // pre-write response. Events without a document keep the ordinary
          // committed-file fallback below.
          const key = e?.type === 'web-tools:activity-refreshed' ? 'activity'
                    : e?.type === 'web-tools:sessions-refreshed' ? 'sessions' : '';
          const seed = key && e?.detail?.cache ? { [key]: e.detail.cache } : {};
          this.load(seed);
          const r = this.rows.find(x => x.key === this.open);
          if (r && this.tab === 'calls') { this.callsRun = null; this.callsErr = ''; this.loadCalls(r); }
        };
        for (const ev of ['configs-refreshed', 'activity-refreshed', 'sessions-refreshed'])
          document.addEventListener('web-tools:' + ev, this._done);
        // A deep link mounts this view during boot, before auth resolves, so the
        // first read finds no token. Without this the view would hold its
        // signed-out state for the life of the page.
        // A crawl this view's own arrival kicked (goState in the shell) lands
        // here. The `*-refreshed` events above are the manual buttons' and fire
        // nowhere near this path, which is how the arrival crawls came to run
        // correctly and change nothing on screen.
        //
        // The cheap pass costs no network: `checked` is a localStorage stamp
        // per row. The settled pass re-reads everything once, because a crawl
        // that committed moved `written` too, and that is a commit read a file.
        this._checked = (e) => {
          // load() re-reads the ages and calls loadPulse itself, so a settled
          // pass picks up whatever the crawl just committed.
          if (e.detail?.settled) { this.load(); return; }
          this.rows = this.rows.map(r => ({ ...r, checkedAgo: this.checkedAgo(r.checkedKey) }));
        };
        document.addEventListener('web-tools:cache-checked', this._checked);
        this._auth = (e) => { if (e.detail === 'auth') asJob('State: ages', 'arrival', () => this.load()); };
        document.addEventListener('web-tools:auth-state', this._auth);
        // The wire tail. `traffic` is already coalesced to one event per 250ms
        // in gh-boot, which is what makes a live per-request readout affordable
        // on a crawl that fires hundreds; this only has to nudge Alpine, since
        // the getters read the ledger directly.
        this._wire = () => { this.wireAt = Date.now(); };
        window.addEventListener('traffic', this._wire);
      },
      destroy() {
        clearInterval(this._tick);
        clearTimeout(this._noteT);
        window.TitleTip?.close?.();
        for (const ev of ['configs-refreshed', 'activity-refreshed', 'sessions-refreshed'])
          document.removeEventListener('web-tools:' + ev, this._done);
        document.removeEventListener('web-tools:cache-checked', this._checked);
        document.removeEventListener('web-tools:state-item', this._aim);
        document.removeEventListener('web-tools:auth-state', this._auth);
        window.removeEventListener('traffic', this._wire);
        clearTimeout(this._fade);
      },

      // Aim at one row: tint it, and bring it into view when it is not already
      // there. The tint fades after a few seconds rather than latching, since
      // it answers "which one did I come here for" and stops meaning anything
      // once that is read; the `?item=` in the address is what persists, so the
      // link stays shareable and a reload lands the same way.
      // The addressed row (`&item=`): a file with a panel opens the strip on
      // it, no item closes the strip, and any other row (This browser's) is
      // highlighted in the cards as before.
      aim(key) {
        key = key || '';
        if (!key) { if (this.stripOpen) this.dropStrip(); }
        else if (this.rowOf(key)) { this.item = ''; return void this.openStrip(key); }
        else if (this.stripOpen) this.dropStrip();
        this.item = key || '';
        clearTimeout(this._fade);
        if (!this.item) return;
        // The SCROLL is kits/land.js's; the TINT stays Alpine's. Two owners for
        // one mark is the trap here: `item` already drives a reactive :class on
        // every card, so a kit adding a class of its own would paint the sum of
        // the two and leave one of them behind on the next render. `tint: false`
        // is the option for exactly that split.
        //
        // What the kit brings is the height (a quarter down rather than
        // centred, so what a card is under stays visible above it) and the
        // reduced-motion gate this view did not have. What it deliberately does
        // NOT bring is the colour: a landing in a list of selectable things
        // reads as selection, which is primary here, while a landing in a
        // document reads as a find, which is the kit's warning.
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
      // The composition. `reads` on docs/app-routes.csv is the authored side,
      // one entry per view naming what it consumes; a row's chips are that
      // relation read backwards. Nothing stores the inverse, so it cannot be
      // stale, and a view renamed in the manifest takes its chips with it.
      //
      // Empty until the manifest lands, which is the honest first paint: the
      // alternative is a hardcoded list rendering instantly and disagreeing
      // with the file a second later. One small CSV, once per mount, through
      // the same cached reader every other hub fetch here uses.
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
        } catch { /* no manifest, no chips: the row still reports its ages */ }
      },
      feedsOf(key) {
        return Object.keys(this.routeReads).filter(v => this.routeReads[v].includes(key));
      },
      viewLabel(v) { return VIEWS[v]?.label || v; },
      viewIcon(v) { return VIEWS[v]?.icon || 'ph-square'; },
      // Routed through the shell's own go* method rather than a URL, so the
      // chip behaves like every other in-app navigation (lazy mount, URL
      // stamp, drawer handling) instead of reloading the page.
      goView(v) { const go = VIEWS[v]?.go; if (go) window.__app?.[go]?.(); },
      pageUrl(path) { return 'https://mehrlander.github.io/web-tools/' + path; },

      // ── Opening a row ───────────────────────────────────────────────────
      // One row open at a time: these files run 68 KB to 818 KB, so mounting
      // four is a cost with no reader. The tab persists, so a reader working
      // through the histories keeps getting histories; only the row changes.
      // The caret opens the strip on its row (STRIP), pushing one history
      // entry; inside the strip a pick moves it (select).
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
                 ago: r.checkedAgo || r.builtAgo || this.changeAgo?.(r) || '' };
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
          body: (id, el) => { el.innerHTML = this.stripCard(id); window.Alpine.initTree(el.firstElementChild); },
          release: (i, el) => { el.replaceChildren(); },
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
        this.$refs.stStripCard?.replaceChildren();
        this.stripOpen = false; this.open = ''; this.stripIds = [];
        const p = listPlace; listPlace = null;
        if (p) this.$nextTick(() => requestAnimationFrame(() => { p.s.scrollTop = p.top; }));
      },
      busyRow(r) { return this.peekBusy === r.key || this.histBusy === r.key || (this.callsBusy && this.open === r.key); },

      // THE BYTES, as committed. Not cached, since the tab's whole promise is
      // that what you are looking at is what is committed right now.
      async loadContents(r) {
        this.peekErr = ''; this.peekText = '';
        this.peekBusy = r.key;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' });
          const text = (await reg.get('state/' + r.file)).text;
          if (this.open !== r.key) return;   // closed while it was in flight
          this.peekText = text;
          this.peekLines = text.split('\n').length.toLocaleString() + ' lines';
        } catch (e) {
          this.peekErr = String(e?.message || e);
        } finally { this.peekBusy = ''; }
      },
      async copyPeek() {
        try {
          await navigator.clipboard.writeText(this.peekText);
          this.peekCopied = true;
          setTimeout(() => { this.peekCopied = false; }, 1600);
        } catch {}
      },
      // ── The history ─────────────────────────────────────────────────────
      // One commits call per open, listing the commits that touched this file.
      // Every one of them is a crawl that found a material change, since that
      // is the only condition under which any of these files is written, so the
      // list needs no filtering to mean what the panel says it means.
      async loadHistory(r) {
        this.histErr = ''; this.histRows = []; this.histDiff = {};
        this.histBusy = r.key;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' });
          const commits = await reg.history('state/' + r.file, HIST_DEPTH);
          if (this.open !== r.key) return;          // closed while it was in flight
          this.histRows = commits.map((c, i) => {
            const prev = commits[i + 1];            // the older neighbour
            const gapMs = prev ? +new Date(c.date) - +new Date(prev.date) : 0;
            return { sha: c.sha, date: c.date, stamp: this.stamp(c.date), ago: this.ago(c.date),
                     gapMs, gap: gapMs ? '+' + this.humanMs(gapMs) : '' };
          });
          // THE ONE EAGER READ, and it buys two things at once. The newest
          // committed version carries the `runs` ring, whose window is the same
          // twenty, so one read fills the duration column for every row; and it
          // is the same version the first interval would fetch, so expanding
          // that interval afterwards costs one read rather than two. Failure is
          // silent by design: the durations are an extra column on a panel that
          // is complete without them, and a ring that predates this feature is
          // simply absent rather than an error.
          if (commits[0]) {
            try {
              const runs = (await this.version(commits[0].sha, r.file))?.runs;
              if (this.open !== r.key) return;
              this.attachRuns(runs);
            } catch {}
          }
        } catch (e) {
          this.histErr = String(e?.message || e);
        } finally { this.histBusy = ''; }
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

      // The reading the list is for: how often this store REALLY changes, next
      // to the interval at which it is checked, and what a run of it costs. A
      // median rather than a mean on both, since one long quiet stretch (a
      // fortnight nobody opened the page) or one cold scan otherwise sets the
      // whole figure.
      histSummary() {
        const n = this.histRows.length;
        if (!n) return 'no commits found';
        const mid = (xs) => { const s = xs.filter(Boolean).sort((a, b) => a - b);
                              return s.length ? s[Math.floor(s.length / 2)] : 0; };
        const med = mid(this.histRows.map(h => h.gapMs));
        const took = mid(this.histRows.map(h => h.run?.ms));
        const span = n > 1 ? +new Date(this.histRows[0].date) - +new Date(this.histRows[n - 1].date) : 0;
        return [
          n + ' change' + (n === 1 ? '' : 's') + (n === HIST_DEPTH ? ' (the window)' : ''),
          span ? 'over ' + this.humanMs(span) : '',
          med ? 'typically ' + this.humanMs(med) + ' apart' : '',
          took ? this.humanSecs(took) + ' a run' : '',
        ].filter(Boolean).join(' · ');
      },

      // What changed across ONE interval, read from the two versions
      // themselves. Toggles closed on a second tap, and never re-reads: a
      // committed version is immutable, so the parse is cached for the life of
      // the panel and an adjacent interval costs one read rather than two.
      async diffAt(r, i) {
        const cur = this.histDiff[i];
        if (cur?.busy) return;
        if (cur) { const { [i]: _drop, ...rest } = this.histDiff; this.histDiff = rest; return; }
        // Naming the file answers the question the bare word raised: this reads
        // the two COMMITTED VERSIONS of the cache itself, at the two commits the
        // row names, and diffs their records. Nothing here reads a log.
        this.histDiff = { ...this.histDiff, [i]: { busy: true, line: 'reading ' + r.file + ' at both commits…' } };
        try {
          const [next, prev] = await Promise.all([
            this.version(this.histRows[i].sha, r.file),
            this.version(this.histRows[i + 1].sha, r.file),
          ]);
          const records = this.changedRecords(r, prev, next);
          const total = Object.keys(this.recordsOf(next, r)).length;
          const pct = total ? Math.round(records.length / total * 100) : 0;
          const noun = r.grain + (total === 1 ? '' : 's');
          this.histDiff = { ...this.histDiff, [i]: {
            // A zero denominator is not "nothing changed", it is a version this
            // reading cannot count, and the two must not print the same.
            // "6 of 11 repos" left the reader to supply the verb, and the two
            // candidates (updated, of the eleven) are not the same claim. The
            // chips below split added from removed from moved; the line says
            // the superset, which is what a count of changed records is.
            line: !total ? 'no ' + noun + ' to count'
                : records.length ? records.length + ' of ' + total + ' ' + noun + ' changed · ' + pct + '%'
                : 'no ' + r.grain + ' changed',
            records,
          } };
        } catch (e) {
          this.histDiff = { ...this.histDiff, [i]: { err: String(e?.message || e), line: 'failed' } };
        }
      },

      // A committed version of the file, parsed and kept. The peek panel
      // deliberately does not cache, because its promise is that you are seeing
      // what is committed NOW; a version addressed by sha cannot move, so the
      // opposite rule applies here.
      async version(sha, file) {
        this._vers ||= new Map();
        const key = sha + ':' + file;
        if (!this._vers.has(key)) {
          const gh = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: sha });
          this._vers.set(key, JSON.parse((await gh.get('state/' + file)).text));
        }
        return this._vers.get(key);
      },

      // Which records differ between two versions, read through each store's
      // own change detector rather than a deep compare. Every one of these
      // files stores a per-record fingerprint precisely so a crawl can skip a
      // no-op commit (`hash` in the config and activity caches, the record's
      // blob `sha` in the sessions cache), which means the panel's answer and
      // the crawl's own commit gate are the same reading. The entity index
      // keeps no fingerprint, so it falls back to comparing the serialized
      // record, which is honest for a file that changes a few times a year.
      //
      // `alignHash` rides the config comparison because the config crawl treats
      // a moved alignment grade as a changed cache; leaving it out would show a
      // commit with nothing changed in it.
      // One cache document's records as a map. A list (the sessions rows)
      // keys by id; an older sessions file with no rows is read through the
      // `byPath` copy it carried instead.
      recordsOf(doc, r) {
        const v = doc?.[r.records];
        if (Array.isArray(v)) return Object.fromEntries(v.map(x => [x.id || x.path || x.sha, x]));
        return v || doc?.byPath || {};
      },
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
      // Month, day, and time, on the reader's own clock. The year is in the title, since twenty commits
      // of a file that changes hourly never span one and the five characters
      // are what push the row off a phone.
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
      // Each task's last run as the scheduled-tasks workflow recorded it, a line apiece; a file
      // not written yet is no tasks, not an error.
      async scheduledTasks(reg) {
        try {
          const doc = JSON.parse((await reg.get('state/' + SCHEDULED.file)).text);
          const when = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
          return Object.entries(doc.tasks || {}).map(([id, t]) => ({ id,
            line: t.outcome + ', ' + (this.ago(t.last_run) || when(t.last_run))
              + (t.failures ? '; failed ' + t.failures + ' in a row' : '') + (t.next_at ? '; next ' + when(t.next_at) : '') }));
        } catch { return []; }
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
          ordered: true,
          raw: rawAll,
          query: (typeof window !== 'undefined' && window.GH?.queries?.branchesDatedSessions) || 'query BranchesDatedSessions...',
        };
      },
      get currentGraphQL() {
        if (this.graphQLRepo === 'all' || !this.graphQLRepo) {
          const all = this.allGraphQL;
          return (all && all.repoCount > 0) ? all : null;
        }
        const r = this.graphQLRepo;
        if (typeof window !== 'undefined') {
          return window.__graphQLByRepo?.[r] ||
            (window.__lastActivityGraphQL?.repo === r ? window.__lastActivityGraphQL : null) ||
            null;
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
        this.graphQLErr = '';
        this.graphQLLoading = true;
        try {
          const GH = window.GH || Object;
          const token = (typeof window !== 'undefined' && (
            (window.TOKEN && !window.TOKEN.includes('🎟')) ? window.TOKEN :
            (window.ghAuth?.resolve() || window.__app?.gh?.token || '')
          )) || '';

          if (!token) {
            throw new Error('Signed out: Please set a GitHub token in the account control to query GraphQL.');
          }

          if (target === 'all') {
            const repos = this.graphQLReposList.filter(r => r !== 'all' && typeof r === 'string' && r.includes('/'));
            if (!repos.length) throw new Error('No estate repositories found to query');
            const results = await Promise.allSettled(repos.map(async (r) => {
              const gh = new GH({ token, repo: r });
              if (typeof gh.branchesDatedSessions === 'function') {
                return await gh.branchesDatedSessions(25, 25, 8);
              }
              throw new Error(`GraphQL branchesDatedSessions not available on GH client for ${r}`);
            }));

            const failures = results.filter(res => res.status === 'rejected');
            if (failures.length === repos.length) {
              const firstErr = failures[0].reason?.message || String(failures[0].reason);
              throw new Error(`All ${repos.length} queries failed: ${firstErr}`);
            } else if (failures.length > 0) {
              const firstErr = failures[0].reason?.message || String(failures[0].reason);
              this.graphQLErr = `Warning: ${failures.length}/${repos.length} repos failed: ${firstErr}`;
            }
          } else {
            if (!force && window.__graphQLByRepo?.[target]) return;
            const gh = new GH({ token, repo: target });
            if (typeof gh.branchesDatedSessions === 'function') {
              await gh.branchesDatedSessions(25, 25, 8);
            } else {
              throw new Error('GraphQL branchesDatedSessions not available on GH client');
            }
          }
        } catch (e) {
          this.graphQLErr = e?.message || String(e);
        } finally {
          this.graphQLLoading = false;
        }
      },
      copyGraphQLText(text) {
        if (!text) return;
        const str = typeof text === 'string' ? text : JSON.stringify(text, null, 2);
        try {
          navigator.clipboard?.writeText(str).then(() => {
            this.graphQLCopied = true;
            setTimeout(() => { this.graphQLCopied = false; }, 2000);
          });
        } catch {}
      },
      // ── The 24-hour source strip ────────────────────────────────────────
      // WHY THIS READS TWO CACHE FILES, when the rest of this view deliberately
      // reads none. The header above says a `generatedAt` is not worth 1.5 MB
      // of JSON, and that still holds: it was refusing to buy FOUR TIMESTAMPS
      // at that price. This buys the event history itself, which is the only
      // truthful source of what the estate did, and it is the same read the
      // Activity and Sessions panes each already make on arrival (estate.js,
      // loadActivity and loadSessions). So the cost is one the app already pays
      // wherever these facts are shown, and it adds no artifact, no second
      // commit and no new writer to keep honest.
      //
      // A quiet arrival still reads the committed file: a gated pass may skip
      // before it has a document, and silence must not make the strip vanish.
      // A completed manual crawl is different. Its refresh event carries the
      // exact document it just wrote, so use that copy rather than immediately
      // asking GitHub for the same moving URL, which can return the browser's
      // cached pre-write response. `seed` is per stream; every missing stream
      // retains the committed-file fallback.
      // ── The spans ────────────────────────────────────────────────────────
      // Both are drawn, always; the argument for showing them together rather
      // than cycling one is at SPANS, beside the template that lays them out.
      // Exposed on the component because the template loops over them.
      SPANS,
      spanLabel,
      // The row's pair of class strings, by stream. A row with no stream draws
      // no rail at all, so the fallback is only ever reached by a caller asking
      // about one that does not exist.
      tone(r) { return STREAM_TONE[r?.stream] || STREAM_TONE.commits; },

      // ── The calendar, per rail ───────────────────────────────────────────
      // Each reads `this.now`, which is the field the minute tick already
      // writes, so the bands and the letters walk forward with the ages rather
      // than freezing at whatever moment the view mounted. That matters most at
      // the boundary: at 17:00 the band has to stop, and a rail that recomputed
      // only on load would keep drawing the workday into the evening.
      daySpans(spanH) { return daySpansAt(new Date(this.now), spanH); },
      workSpans(spanH) { return workSpansAt(new Date(this.now), spanH); },
      // The narrowest rail gets the workday's edges; every wider one gets a
      // letter a day. `WIDTH_FOR_LETTER` is the share of the rail a day needs
      // before its letter is drawn: below it the partial days at the ends
      // collide with their neighbours, and a letter half over the wrong capsule
      // is worse than no letter.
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
      // A label is centred on its mark, which puts half of it outside the lane
      // when the mark lands on an edge. That happens on the hour, literally: at
      // 08:00 the window opens on yesterday's 8am and closes on today's, so the
      // rail carries the same label at 0% and at 100%. Anchoring the two edge
      // cases keeps both inside without moving the ones in the middle, which is
      // where every label sits the rest of the time.
      EDGE_PCT: 4,
      anchorFor(pct) {
        return pct < this.EDGE_PCT ? 'start'
             : pct > 100 - this.EDGE_PCT ? 'end' : 'middle';
      },
      // 8a and 5p rather than 08:00 and 17:00: two characters where the lane
      // has room for two, and the form people say the hours in.
      hourLabel(H) { return H === 0 ? '12a' : H === 12 ? 'noon' : H > 12 ? (H - 12) + 'p' : H + 'a'; },
      restrip() {
        const next = {};
        for (const [key, events] of Object.entries(this._events || {})) {
          const capped = events.length ? Math.min(...events.map(e => e.t)) : null;
          next[key] = this.stripSpans(events, capped);
        }
        this.pulse = next;
      },
      // One entry per span, keyed by the span's own hour count, so a template
      // reads `pulse[key][s]` with the same `s` it drew the label from and the
      // two can never disagree about which rail is which.
      stripSpans(events, capped) {
        const now = Date.now();
        const out = {};
        for (const h of SPANS) out[h] = this.strip(events, now - h * 3600 * 1000, capped, h);
        return out;
      },

      // ── The tick under the pointer ───────────────────────────────────────
      // ONE OVERLAY, NEAREST EVENT, rather than a hit target per tick. A tick is
      // 1px wide, which is not a target on any device and is unreachable on a
      // touch screen; widening each one would make dense clusters overlap into a
      // pile where the topmost element wins and the mark you aimed at is the one
      // you cannot get. Resolving the nearest event to the pointer's x instead
      // is one element, behaves the same under a mouse and a thumb, and gets
      // better rather than worse as the rail gets busy.
      //
      // Tap to open on a touch screen, hover to open with a pointer, and either
      // way tapping again or moving off closes it. No hover-only affordance:
      // this rail is read on a phone more than anywhere else.
      // `span` rides the peek because a row now has two rails and the marks on
      // them are different sets: without it the resolved mark draws on both,
      // pointing the card at an event the wider rail does not hold.
      _noteT: 0,
      noteSoon(el) {
        clearTimeout(this._noteT);
        window.TitleTip?.close?.();
        if (el) this._noteT = setTimeout(() => window.TitleTip?.open?.(el), 140);
      },
      tickNote(r, m) {
        const when = this.stamp(new Date(m.t).toISOString());
        const ago = this.ago(new Date(m.t).toISOString());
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
          ago: this.ago(new Date(best.t).toISOString()),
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
      async loadPulse(seed = {}) {
        if (!this.authed()) return;
        const reg = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' });
        // Per row, so one unreadable cache costs its own strip and not the
        // other's. Both are unawaited by the caller for the same reason the
        // ages are: a strip is an addition to a row that already reads.
        const read = async (path) => JSON.parse((await reg.get(path)).text);
        const jobs = CACHES.filter(c => c.stream).map(async (c) => {
          try {
            const doc = seed[c.key] || await read('state/' + c.file);
            // The titles reading rides this read rather than making its own:
            // the file it would fetch is the file the sessions strip is already
            // holding, and a second GET for four numbers is the trade this view
            // refuses everywhere else.
            if (c.key === 'sessions') this.titles = this.titlesOf(doc);
            const { events, capped } = this.eventsOf(c, doc);
            this._events = { ...this._events, [c.key]: events };
            this.pulse = { ...this.pulse, [c.key]: this.stripSpans(events, capped) };
          } catch { /* no strip for a cache this browser cannot read */ }
        });
        await Promise.all(jobs);
      },
      // The events themselves, per source, in the source's own terms.
      // `capped` is the oldest event the underlying list holds: when that is
      // INSIDE the window, the quiet stretch to its left is unknown rather than
      // empty, because the list ran out rather than the estate going quiet.
      eventsOf(c, doc) {
        if (c.key === 'activity') {
          // Every repo's stored commits, which is what the estate actually did.
          // Uncapped here: recentStream's own default cap is a display limit
          // for a list, and this is a count over a window.
          const all = window.RepoActivityCache?.recentStream?.(doc, Infinity) || [];
          const events = all.map(x => ({
            t: Date.parse(x.date),
            name: this.shortKey(x.repo || ''),
            detail: String(x.sha || '').slice(0, 7),
            msg: x.msg || '',
          })).filter(e => Number.isFinite(e.t));
          return { events, capped: all.length ? Date.parse(all[all.length - 1].date) : null };
        }
        // A session's event is when it was LAST ACTIVE, which is `ended`, not
        // when it started. Getting this wrong is not a shade of meaning: the
        // recorder is a Stop hook and fires on EVERY TURN, so a live session
        // rewrites its record every few minutes and `ended` walks forward with
        // it while `started` stays pinned to hours ago. Drawing `started` put a
        // single tick at the top of a session and nothing for the hours it was
        // actually working, so a session running right now read as silence.
        //
        // Caught 2026-08-23 by the two rails disagreeing on this very screen:
        // Branches showed commits 17 minutes old, Sessions claimed nothing had
        // happened in two hours, and every one of those commits was made by a
        // session that Sessions was drawing at its start. Two rails over one
        // estate cannot contradict each other and both be right, which is the
        // check that a single rail could never have run on itself.
        //
        // `started` remains the fallback for a record with no end yet, and one
        // tick per record either way: with only a start and a last-active stamp
        // in the cache there is no per-turn history to draw, and a span would
        // encode duration, which is the second variable this rail refuses.
        const rows = doc?.rows || [];
        const events = rows.map(x => {
          const repo = (x.repos && x.repos[0]?.name) || x.repo || '';
          const branch = (x.branches && x.branches[0]) || (x.repos && x.repos[0]?.branch) || '';
          return {
            t: Date.parse(x.ended || x.started),
            name: this.shortKey(repo) || 'session',
            branch: branch || '',
            title: x.title || '',
            // A session's own extent, which the record already carries. It reads
            // as a fact about the one tick under the pointer rather than as a
            // second variable on the rail: nothing is drawn from it.
            detail: Number.isFinite(x.mins) ? this.humanMs(x.mins * 60000) : '',
          };
        }).filter(e => Number.isFinite(e.t));
        return { events, capped: events.length ? Math.min(...events.map(e => e.t)) : null };
      },
      // ── The session-titles export ────────────────────────────────────────
      // Four numbers off the sessions cache, which the strip above has already
      // read. `titlesAt` and `titlesFrom` are top-level on that file precisely
      // because they are facts about the whole title column rather than about
      // any row (repo-sessions-cache, buildCache).
      titlesOf(doc) {
        const rows = doc?.rows || [];
        const named = rows.filter(r => r.title).length;
        // A row with no `agent` carries no session id, so no export however
        // fresh can ever title it: the record predates schema 3. Counting these
        // separately is what keeps the gap from reading as a stale export. Of
        // 63 unnamed rows measured 2026-08-26, 44 were this and 19 were simply
        // absent from the export.
        const unjoinable = rows.filter(r => !r.agent && !r.title).length;
        const at = doc?.titlesAt || '';
        // The filename's date, which is what the export carries and what the
        // sessions crawl reads. It has been wrong in the safe direction before
        // (2026-08-04-sessions.csv held sessions through 08-09), so this row
        // states the claim the file makes rather than inferring a better one.
        const iso = /^\d{4}-\d{2}-\d{2}$/.test(at) ? at + 'T00:00:00Z' : at;
        const seen = String(doc?.titlesFrom || '').startsWith('state/');
        return {
          ...TITLES, ...(seen ? { ...TITLES_SEEN, repo: REGISTRY() } : {}), at, from: doc?.titlesFrom || '',
          ago: iso ? this.ago(iso) : '',
          named, total: rows.length, unjoinable,
          // A week, because the capture is meant to be daily and a run of
          // missed days is the failure worth seeing. The entity index uses 30
          // days for the same reading at its own cadence.
          stale: iso ? (Date.now() - +new Date(iso)) > 7 * 86400 * 1000 : false,
        };
      },
      titlesGh() {
        return window.RepoAddress.github.blob(this.titles?.repo || TITLES.repo, 'main', this.titles?.from || '');
      },
      // The sentence the count needs beside it. Without the floor, "149 of 212"
      // reads as 63 broken rows; with it, the reading is that every row has a
      // name and 63 of them are the derived one.
      coverWhy() {
        const t = this.titles;
        if (!t || !t.total) return 'No sessions cache read yet.';
        const rest = t.total - t.named;
        if (!rest) return 'Every row in the cache carries its title.';
        const tail = t.unjoinable
          ? ' ' + t.unjoinable + ' of them carry no session id, so no export can ever name them; '
            + 'the other ' + (rest - t.unjoinable) + ' are not in this one.'
          : '';
        return rest + ' rows show the name derived from their branch instead, which is the floor '
             + 'the join sits on rather than a failure.' + tail;
      },

      // Times to tick positions. Kept in the component rather than the template
      // so the template holds no arithmetic and the percentages can be tested.
      strip(events, since, capped, spanH) {
        const span = spanH * 3600 * 1000;
        const inWindow = events.filter(e => e.t >= since).sort((a, b) => a.t - b.t);
        const at = (t) => Math.min(100, Math.max(0, (t - since) / span * 100));
        return {
          // Position and identity travel together, so the overlay can name the
          // event nearest a pointer without a second lookup into the cache.
          marks: inWindow.map(e => ({ ...e, left: at(e.t) })),
          ticks: inWindow.map(e => at(e.t)),
          n: inWindow.length,
          newest: events.length ? new Date(Math.max(...events.map(e => e.t))).toISOString() : '',
          // The list ran out inside the window, so the left of the rail is a
          // gap in the record rather than a quiet estate.
          partial: capped != null && capped > since,
        };
      },
      pulseTitle(r, span) {
        const p = this.pulse[r.key]?.[span];
        if (!p) return '';
        // The noun says what a tick IS, and for sessions that is a session
        // that was active rather than one that began.
        const commits = r.stream === 'commits';
        const noun = commits ? 'commit' : 'session';
        const verb = commits ? '' : ' active';
        const when = ' in the last ' + spanLabel(span);
        const head = p.n ? p.n + ' ' + noun + (p.n === 1 ? '' : 's') + verb + when
                         : 'No ' + noun + verb + when;
        // Both assumptions, said where the rail is read. The hours are a choice
        // and the timezone is the reader's, and a shaded band that states
        // neither invites being read as a fact about the record.
        const frame = ' Shaded ' + this.hourLabel(WORK_FROM) + ' to ' + this.hourLabel(WORK_TO)
                    + ', every day, in your timezone rather than the one the work ran in.';
        // Never silent about the cap: a short rail and a quiet estate look the
        // same, and only one of them is a fact.
        return head + (p.partial
          ? '. The stored list runs out inside the window, so the rail left of the '
            + 'first tick is unknown rather than quiet.'
          : '.') + frame;
      },
      // The row's change reading: the SOURCE's newest event where there is a
      // stream, the cache's own commit where there is not.
      // `newest` is a fact about the whole event list rather than about one
      // rail, so it is read off the widest span, which is the one that holds
      // every event the others do.
      widest(key) { return this.pulse[key]?.[SPANS[0]]; },
      changeAgo(r) {
        const p = this.widest(r.key);
        if (r.stream && p?.newest) return this.ago(p.newest);
        if (r.stream && p) return 'none in ' + spanLabel(SPANS[0]);
        return r.builtAgo || 'unknown';
      },
      changeTitle(r) {
        const p = this.widest(r.key);
        if (r.stream && p?.newest)
          return (r.stream === 'commits'
                   ? 'The newest commit this cache holds'
                   : 'The last moment any session was active')
               + ' (' + p.newest + '), which is when the source last moved.';
        return r.builtAt ? 'When this cache file was last committed (' + r.builtAt + ').'
                         : 'no commit found';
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
      // Order follows CACHES and a group takes the position of its first
      // member, so declaring a group never reorders the list.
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
      // Busy while ANY member runs, because the shell runs them in sequence. A
      // button that re-enabled between the two halves would offer a second
      // press mid-gesture, and that press would restart the cheap crawl while
      // the expensive one was still going.
      groupBusy(g) { return g.rows.some(r => this.busy(r)); },
      // Worth pressing if ANY member's source has moved. Or-ing is right here
      // and would not be if the press were per file: one press covers both, so
      // one row with something to fetch is reason enough, and the other row's
      // no-op crawl is the four calls it costs to be sure.
      // Both halves, each with its own cost, since that is exactly what a
      // shared button stops the rows from saying for themselves.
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
      // Nothing is estimated between two ticks. Per-item cost varies by an
      // order of magnitude (a repo with 30 scanable branches against one with
      // two), so a smoothed bar would be a guess dressed as a reading.
      // Items finished over items total, and nothing else. It spanned two passes
      // for a day, because the activity refresh ran quick-then-scan and a bar
      // that filled and started over said the run had finished when it had not.
      // One pass now, so the plain reading is the honest one again.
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
      // Everything in flight, short-named, never the newest one alone: the
      // pools run several at once and naming one would misdescribe the crawl.
      // Empty for a crawl that fans out unpooled, where "every repo" is not a
      // reading, and the line simply ends after the count.
      progActive(r) { return (this.prog(r)?.active || []).map(k => this.shortKey(k)).join(', '); },

      // ── The wire ────────────────────────────────────────────────────────
      // gh-boot wraps window.fetch into `window.__traffic`, a capped ring of
      // every request the page makes, and fires a coalesced `traffic` event as
      // they settle. That ledger is already the FAB's Traffic tab; here it is
      // read as a live tail, so the row shows the call in flight beside the
      // count of what this crawl has spent.
      //
      // Newest first, and only GitHub's API: the crawl is what this row is
      // about, and a Phosphor font or a jsDelivr module arriving mid-crawl
      // would be a true row and a misleading one.
      wireEntry() {
        // Reading the tick registers this expression's dependency on it, which
        // is the whole subscription: `window.__traffic` is a plain array on the
        // window, invisible to Alpine, so nothing here would redraw without a
        // reactive value in the same read.
        void this.wireAt;
        const t = window.__traffic;
        if (!Array.isArray(t)) return null;
        for (let i = t.length - 1; i >= 0; i--)
          if (String(t[i].url || '').includes('api.github.com')) return t[i];
        return null;
      },
      wireFull(r) { return this.busy(r) ? (this.wireEntry()?.url || '') : ''; },
      // Verbatim past the host. A status is shown only when it is a failure,
      // since 200 on every line is furniture and a 409 is the whole story.
      wireLine(r) {
        if (!this.busy(r)) return '';
        const e = this.wireEntry();
        if (!e) return '';
        const path = String(e.url).replace(/^https?:\/\/api\.github\.com\//, '');
        const bad = e.status >= 400 ? ' ' + e.status : (e.error ? ' failed' : '');
        return e.method + ' ' + path + bad;
      },
      // This crawl's calls, not the page's: the slot stamps the ledger's total
      // when it opens, and the difference is what the crawl has spent since.
      // The ledger trims its rows at 400 and keeps its totals apart from them,
      // so this stays honest on a long run.
      wireCount(r) {
        void this.wireAt;               // same subscription as wireEntry
        const p = this.prog(r);
        const now = window.__trafficTotals?.calls;
        return (p && typeof p.calls0 === 'number' && typeof now === 'number')
          ? Math.max(0, now - p.calls0) : 0;
      },

      // ── The last run's calls ────────────────────────────────────────────
      // One small file for the whole view (`state/calls.json`), a run per cache
      // key, written by the crawl as it closes. Read on the tab's first showing
      // and then held, like the other two readings; a fresh run lands the next
      // time the panel opens, which is the same contract History has.
      async loadCalls(r) {
        this.callsErr = ''; this.callsRun = null;
        this.callsBusy = true;
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' });
          const doc = JSON.parse((await reg.get(CALLS_PATH)).text);
          if (this.open !== r.key) return;          // closed while it was in flight
          this.callsRun = doc?.runs?.[r.key] || null;
        } catch (e) {
          // A 404 is the honest empty case (no crawl has logged a run yet), not
          // a failure, and the tab already has a line for it.
          if (e?.status !== 404) this.callsErr = String(e?.message || e);
        } finally { this.callsBusy = false; }
      },
      // The wire figure, summed over the rows that disclosed one. GitHub sends
      // no content-length on a chunked response, so this is a floor rather than
      // a total, which is why it is a lone figure and not a per-row column.
      callsBytes() {
        const n = (this.callsRun?.rows || []).reduce((a, c) => a + (c.b || 0), 0);
        return n ? this.humanBytes(n) : '';
      },
      // The endpoint SHAPE: the path with the parts that vary between calls
      // taken out, which is what turns a list into a reading. Owner and repo go
      // (the crawl walks the estate, so they vary by construction), shas and
      // numbers go, and a query keeps its keys and drops its values, since
      // `per_page=100` and `per_page=24` are the same call made twice.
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
      // the write time. Failure is per-row: an unreadable commit leaves that
      // row's age blank rather than blanking the view.
      async load(seed = {}) {
        // Render the shape immediately, so a slow read shows rows with pending
        // ages rather than a spinner over nothing.
        this.rows = CACHES.map(c => ({ ...c, checkedAgo: this.checkedAgo(c.checkedKey) }));
        this.offline = { ...OFFLINE };
        this.scheduled = { ...SCHEDULED };
        this.titles = { ...TITLES, named: 0, total: 0, unjoined: 0, at: '', ago: '', from: '' };
        if (!this.authed()) { this.note = 'Signed out: the registry rows show no ages until a token is set.'; return; }
        this.note = '';
        if (this._want) { const k = this._want; this._want = ''; this.$nextTick(() => this.openStrip(k)); }
        this.loading = true; this.err = '';
        try {
          const reg = new window.GH({ token: window.TOKEN, repo: REGISTRY(), ref: 'main' });
          const sizes = {};
          try {
            for (const f of await reg.ls('state')) sizes[f.name] = f.size;
          } catch {}
          const all = [...CACHES, OFFLINE, SCHEDULED];
          const dates = await Promise.all(all.map(c =>
            reg.history('state/' + c.file, 1).then(h => h[0]?.date || '').catch(() => '')));
          const stamp = (c, i) => ({
            size: this.humanBytes(sizes[c.file]),
            builtAt: dates[i],
            builtAgo: dates[i] ? this.ago(dates[i]) : '',
            // Staleness survives for the ENTITY INDEX ALONE, and only because
            // that row is the one thing here nothing refreshes: a rebuild is
            // half an hour of spaCy over seven checkouts, so its age really is
            // the reading, and 30 days is the bar its own repo check uses. The
            // crawled rows claim no staleness at all now, because arriving at
            // this view refreshes them and a row cannot be behind and on screen
            // at once.
            stale: c.refresh ? false
              : dates[i] ? (Date.now() - +new Date(dates[i])) > 30 * 86400 * 1000 : false,
          });
          this.rows = CACHES.map((c, i) => ({ ...c, ...stamp(c, i), checkedAgo: this.checkedAgo(c.checkedKey) }));
          this.offline = { ...OFFLINE, ...stamp(OFFLINE, CACHES.length) };
          this.scheduled = { ...SCHEDULED, ...stamp(SCHEDULED, CACHES.length + 1), stale: false, loaded: true,
                         tasks: await this.scheduledTasks(reg) };
          // Second pass, unawaited: the ages are on screen by now, and a strip
          // only ever adds a rail to a row that already reads.
          this.loadPulse(seed);
        } catch (e) {
          this.err = String(e?.message || e);
        } finally { this.loading = false; }
      },

      // The button's own sentence. It no longer argues about staleness, because
      // the row above it was refreshed on arrival and there is no staleness
      // left to argue about. What it says is what pressing does that arriving
      // did not: go past the gate and read every unit of work, moved or not.
      refreshWhy(r) {
        return 'Read every ' + r.grain + ' now, including the ones nothing shows as moved. '
             + 'Costs ' + r.cost + '. Arriving here already ran the gated pass.';
      },

      ago(iso) { return window.GH?.ago?.(iso) || ''; },
      checkedAgo(key) {
        try {
          const t = +localStorage.getItem(key) || 0;
          return t ? this.ago(new Date(t).toISOString()) : '';
        } catch { return ''; }
      },
      // A crawl's own duration, which lives a scale below everything else here:
      // seconds to a couple of minutes, where humanMs would round the whole
      // range to "0m".
      humanSecs(ms) {
        if (!ms) return '';
        const s = ms / 1000;
        return s < 1 ? '<1s' : s < 90 ? Math.round(s) + 's'
             : Math.floor(s / 60) + 'm' + String(Math.round(s % 60)).padStart(2, '0') + 's';
      },
      // Throttles are all under a day, so the day branch serves the history
      // panel's gaps alone, where a lone rounded "1d" would hide the difference
      // between 25 hours and 47.
      humanMs(ms) {
        if (ms >= 86400e3) {
          let d = Math.floor(ms / 86400e3), h = Math.round((ms % 86400e3) / 3600e3);
          if (h === 24) { d += 1; h = 0; }
          return h ? d + 'd' + h + 'h' : d + 'd';   // unspaced: it sits in a mono column
        }
        return ms >= 3600e3 ? Math.round(ms / 3600e3) + 'h' : Math.round(ms / 60e3) + 'm';
      },
      humanBytes(n) { return n ? window.Traffic.fmtBytes(n, '') : ''; },

      // ── The live row ────────────────────────────────────────────────────
      // The stamp is session state in the estate component, mirrored
      // onto the shell as it lands, so this reads one place rather than
      // reaching across.

      // ── The browser rows ────────────────────────────────────────────────
      searchStats() { return window.EstateSearch?.stats?.() || { trees: 0, records: 0 }; },
      searchLine() {
        const s = this.searchStats();
        return s.trees + ' tree' + (s.trees === 1 ? '' : 's') + ' · ' +
               s.records + ' record' + (s.records === 1 ? '' : 's');
      },
      searchClearedAgo() {
        const t = this.searchStats().clearedAt;
        return t ? this.ago(new Date(t).toISOString()) : '';
      },
      clearSearch() { window.EstateSearch?.reset?.(); this.now = Date.now(); },

      loadedAgo() {
        const t = performance.timeOrigin || (Date.now() - performance.now());
        return this.ago(new Date(t).toISOString());
      },
      // What the library actually booted at, which is the fact a reload would
      // change: the booted client's own ref, which a ?use=, a refs= entry or a
      // renderer's choice put there.
      libRef() {
        const r = (window.gh && window.gh.ref) || new URLSearchParams(location.search).get('use');
        return r && r !== 'main' ? 'lib pinned at ' + r : 'lib at main';
      },
      // The fab owns the one implementation (it is the page-level component,
      // and it works on pages that never load this view), so this asks rather
      // than keeping a second copy of the cache-bust dance.
      hardRefresh() { document.dispatchEvent(new CustomEvent('web-tools:hard-refresh')); },
    };
  });
});
