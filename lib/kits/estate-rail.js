// kits/estate-rail.js: the timeline over the Sessions list (window.EstateRail): the
// days, every session's turns on one strip, and each card's own turns under it, on one
// span. A mark is hovered, scrubbed or tapped to reach the session it belongs to.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateRail = {
  members({ clockAt }) {
    // The Activity list's shared rail span, memoised off the reactive object.
    // Every visible row reads it several times a paint, and on the scopes with no
    // designated window it is a scan of the whole visible list, so recomputing it
    // per read is O(rows squared) on a 389-row All. Kept module-level rather than
    // on the component because Alpine's reactivity would treat a cache write as a
    // state change and re-render the list that asked for it.
    let railSpan = null;
    // How many columns the lane's summed strip is divided into: see
    // sessionRailAll for why it is binned at all and what the bin costs.
    //
    // A column is about a pixel on a 1,200px lane, so two marks sharing one
    // already overlap and lighting together says something true.
    const RAIL_BINS = 1000;
    // The strip's marks, memoised off the reactive object for the reason railSpan
    // gives above: a getter recomputes on EVERY read, Alpine getters are not
    // cached, and the pointer handlers read this on every pointermove. Measured
    // unmemoised at 44ms a read on a 300-session Month, which is three frames
    // spent per mouse movement before anything is drawn.
    let railAll = null;
    // The timer that clears the flash a lane tap leaves on the row it scrolled
    // to. Module-level with the rest: it is a handle, not state anything renders.
    let flashT = 0;
    // ── THE NOTE OPENS ON A REST, NEVER ON A MOVE ───────────────────────────
    //
    // Opening a note writes text into the panel, and a DOM mutation anywhere in
    // this document forces a FULL layout rather than the incremental one a style
    // change gets. Measured on the Sessions pane at 300 rows: 1,523ms for a
    // mutation plus a rect read, against 0.11ms for a style change plus the same
    // read. Stripping every tick out of the page took it to 1,003ms, so the marks
    // are about a third of it and the 300 session cards are the rest. The pane is
    // simply expensive to lay out, and the strip did not make it so.
    //
    // What follows from that is not a faster tip, it is fewer of them: a hover
    // here is a scrub, and a tip re-rendered at every column the pointer crosses
    // is a full layout per pixel of travel for text nobody has stopped to read.
    // So the highlight tracks the pointer (a style change, 1.2ms) and the tip
    // waits for the pointer to settle.
    //
    // The dwell matches title-tip.js's own OPEN_MS, so a mark and every other title-tip in
    // the app come up on the same beat rather than one feeling deliberate beside
    // the other.
    const NOTE_REST = 140;
    // How much of a turn's opening a mark's tip carries. title-tip.js caps a tip at
    // six lines and warns when one overflows; at its 34ch width that is about 200
    // characters, and the lead line and the out-of-range line each want one. The
    // cache heads a user turn at PROMPT_HEAD (240), which is a card's budget
    // rather than a note's, so this cuts it again through the cache's own head(),
    // which ends on a sentence.
    const RAIL_HEAD = 150;
    let noteT = 0;
    // Close first, then schedule. A note that stayed up while the pointer moved
    // on would be describing a mark the reader is no longer pointing at, and
    // closing is a style change, which is the cheap kind.
    function railNoteSoon(el) {
      clearTimeout(noteT);
      window.TitleTip?.close?.();
      if (el) noteT = setTimeout(() => window.TitleTip?.open?.(el), NOTE_REST);
    }
    // ── THE HOT COLUMN: one fixed rule, and an attribute on the few marks ────
    //
    // Hovering either lane lights that column in BOTH: the mark on the strip and
    // every row tick under it. That is the claim the two lanes make about each
    // other, drawn rather than asserted, and it is worth having because the strip
    // is a fold and a fold is exactly the kind of thing a reader has to take on
    // trust until they watch it line up.
    //
    // The mark is an attribute toggled on the few elements that match, under one
    // rule written once: a :class binding per tick would be nine thousand effects
    // a column crossed, and rewriting the rule's selector re-matches the whole
    // document (1,608ms a hover over 9,200 ticks, against 2.53ms).
    //
    // TWO SELECTORS in it, so it outranks the utility class it overrides without
    // !important: [data-hot] alone ties with .bg-primary/70 and would then turn on
    // which stylesheet the browser saw last, which is not a thing to leave to load
    // order.
    //
    // One consequence to know: a tick Alpine renders AFTER a hover settles does
    // not carry the attribute, so a re-render mid-hover can leave a new tick in
    // the hot column unlit until the pointer moves again. It costs a frame of
    // accuracy on a hover that is already moving, which is cheaper than making
    // every render consult the hover.
    let hotEls = [];
    function railHot(k) {
      if (!document.getElementById('wt-rail-hot')) {
        const st = document.createElement('style');
        st.id = 'wt-rail-hot';
        // Colour AND size, because at two pixels wide colour alone is a change a
        // reader has to look for, and the point of the link is to be caught out
        // of the corner of the eye while the pointer is somewhere else.
        st.textContent = '[data-tick][data-hot]{background-color:var(--color-primary);'
                       + 'transform:scale(1.5,1.35)}';
        document.head.appendChild(st);
      }
      for (const e of hotEls) e.removeAttribute('data-hot');
      hotEls = (k === null || k === undefined) ? []
        : [...document.querySelectorAll('[data-tick="' + k + '"]')];
      for (const e of hotEls) e.setAttribute('data-hot', '');
    }
    return {
      // ── THE LIST'S RAIL: one tick a turn, on a span the whole list shares ──
      // The same reading as the session card's rail with one variable changed. A
      // card rail stretches every session to the full width, so two of them never
      // share a scale and cannot be compared; these are drawn against one span,
      // so a burst at nine last night sits under the same x on every row and a
      // quiet week reads as a quiet week.
      //
      // THE SPAN IS THE SCOPE'S, ending now. Day is the last 24 hours and Week
      // the last 7 days, which is exactly what the scope group above
      // the list already says, so the rail needs no control of its own and the
      // reader never has two extents to keep straight. All and a list
      // have no designated window, so their span runs from the oldest listed
      // session's start to now: the extent of what is listed, which is the same
      // rule stated for a filter that is not about time.
      //
      // WHAT THAT COSTS, said out loud. A session's last active moment is what
      // puts it in scope, so a long one can have started before the window. Those
      // rows draw as a segment running off the left edge with their early turns
      // dropped, and the note on the rail counts how many. The alternative, a
      // span running back to the oldest listed START, never clips and quietly
      // turns Day into a three-day rail, which is worse: it breaks the one
      // promise the chip makes.
      //
      // THREE CHANNELS, none of them a second variable on the marks. The window
      // is a full-width hairline. The SESSION is a segment on that hairline,
      // which is the row's own duration, already stated in text beside it and
      // here only so the reader can see where the ticks belong and when a
      // session runs off the edge. The TURNS are the marks, every one the same
      // width, the same height and the same tone, exactly as the card rail and
      // the State view's pulse draw them: a cluster reads as a cluster because
      // the marks overlap, never because anything was scaled.
      //
      // NOW IS READ AT THE MOMENTS THE READER ACTS, NOT ON A TIMER. The rail
      // ends at now, so a pane left open drifts; a minute-interval tick is the
      // obvious fix and the wrong one here. This pane already shows ages that
      // do not tick (every row's "9h → 1h" is as old as the last read), so a
      // ticking rail beside a frozen age would make the card disagree with
      // itself.
      //
      // So the clock is read at mount, when the sessions crawl lands, and when
      // a scope chip is tapped, which is every moment the reader has just asked
      // for this list. Drift between those is uniform across the rails, so the
      // comparison the shared span exists for survives it; what drifts is the
      // rails' offset against the day lane, and the lane's own left label is
      // read from the same anchor, so the two never disagree with each other.
      get sessionRailSpan(){
        const b = this.railNow || Date.now();
        const s = this.activeSessionScope;
        const days = this.SCOPE_DAYS[s] || 0;
        const nodes = days ? null : Alpine.raw(this.sessionNodes);
        if (railSpan && railSpan.b === b && railSpan.days === days && railSpan.nodes === nodes) return railSpan.v;
        let a = b - (days || 1) * 864e5;
        if (!days) {
          let oldest = 0;
          for (const n of nodes) {
            const t = Date.parse(n.row?.started || '');
            if (Number.isFinite(t) && (!oldest || t < oldest)) oldest = t;
          }
          if (oldest && oldest < b) a = oldest;
        }
        const v = { a, b, ms: Math.max(b - a, 1), days };
        railSpan = { b, days, nodes, v };
        return v;
      },
      // What the span is, in words, for the note on every rail. The chips say
      // it too; a tooltip that made the reader look back up at them would be
      // half a sentence.
      get sessionRailWord(){
        const s = this.activeSessionScope;
        return s === 'day' ? 'the last 24 hours'
             : s === 'three' ? 'the last 3 days'
             : s === 'week' ? 'the last 7 days'
             : s === 'month' ? 'the last 30 days'
             : 'the listed range';
      },
      // ── The day lane, drawn ONCE above the list ──────────────────────────
      // A rail built from timestamps answers "how much" and never "when": forty
      // marks over a week is a density, and the same forty with the days drawn
      // under them is a Tuesday. It is the State view's day lane, hoisted from
      // beside one rail to above a list of them, which is what makes one copy
      // serve every row: the rails share a span AND a left edge, so a capsule
      // sits under the same hours on all of them.
      //
      // CAPSULES IN THEIR OWN LANE, never a rule inside a rail. A vertical line
      // in one of these boxes is what a tick is, and every attempt at drawing a
      // boundary that way has read as more events.
      get sessionRailDays(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return [];
        const out = [];
        const start = new Date(sp.a); start.setHours(0, 0, 0, 0);
        let t = start.getTime();
        // The bound is a guard, not a policy: All over a year would draw 365
        // hairlines, and a lane that dense is a solid bar saying nothing.
        for (let k = 0; t < sp.b && k < 200; k++) {
          const next = new Date(t); next.setDate(next.getDate() + 1);
          const lo = Math.max(t, sp.a), hi = Math.min(next.getTime(), sp.b);
          if (hi > lo) out.push({ k, a: ((lo - sp.a) / sp.ms) * 100,
                                     b: ((hi - sp.a) / sp.ms) * 100 });
          t = next.getTime();
        }
        return out;
      },
      // The lane's left label. The right end is always now and is labelled as
      // such, since "now" is the one end a reader should never have to date.
      get sessionRailFrom(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return '';
        const d = new Date(sp.a);
        return sp.days === 1 ? d.toLocaleTimeString([], { hour: 'numeric' })
                             : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      },
      // ── One row's marks ──────────────────────────────────────────────────
      // A beat is minutes off the row's own `started` (repo-sessions-cache,
      // beatsOf), so the placement is one multiply and the row carries no
      // timestamps of its own.
      //
      // OUT OF WINDOW IS DROPPED, NOT CLAMPED. Clamping would stack a long
      // session's whole first day on the left edge and draw a burst that never
      // happened, which is the one thing a density rail must not invent.
      // The drawn turns, each carrying WHERE it goes, WHEN it was, and WHICH
      // turn of the session it is. That last field is the one that costs
      // nothing here and cannot be recovered downstream: the rail drops turns
      // that fall before the window, so the third mark on screen is not the
      // third turn of the session, and a note built from the mark's position
      // in the drawn list would number them wrong on exactly the rows where
      // the numbering matters.
      railTurns(row){
        const sp = this.sessionRailSpan;
        const t0 = Date.parse(row?.started || '');
        if (!sp.ms || !Number.isFinite(t0) || !Array.isArray(row?.beats)) return [];
        const out = [];
        row.beats.forEach((m, i) => {
          const at = t0 + m * 60000;
          const p = ((at - sp.a) / sp.ms) * 100;
          if (p >= 0 && p <= 100) out.push({ p, at, i });
        });
        return out;
      },
      // Just the positions, for the markup. One definition of which turns are
      // drawn, so the marks and the notes over them cannot disagree.
      sessionRailTicks(row){ return this.railTurns(row).map(t => t.p); },
      // The session's own extent on the shared hairline, as an inline style.
      // A floor of 0.2% so a twenty-minute session on a thirty-day span is
      // still a visible object rather than a rounding error: the width is
      // there to say WHERE, and a mark too small to see says nothing at all.
      //
      // DASHED WHERE THE ROW IS BEHIND. A row summarised before version 22 has
      // no beats, so its rail would be an empty segment sitting among full
      // ones, which reads as "this session said nothing". The dash says the
      // detail is missing rather than absent, and the note names the fix.
      sessionRailSeg(row){
        const sp = this.sessionRailSpan;
        const a = Date.parse(row?.started || '');
        if (!sp.ms || !Number.isFinite(a)) return '';
        const last = Date.parse(this.sessionLastAt(row) || '');
        const b = Number.isFinite(last) && last > a ? last : a;
        const l = Math.max(0, ((a - sp.a) / sp.ms) * 100);
        const r = Math.min(100, ((b - sp.a) / sp.ms) * 100);
        if (r <= 0 || l >= 100) return '';
        const dash = Array.isArray(row?.beats) ? ''
          : ';background-color:transparent;background-image:'
            + 'repeating-linear-gradient(90deg,currentColor 0 2px,transparent 2px 5px)';
        return 'left:' + l + '%;width:' + Math.max(r - l, 0.2) + '%' + dash;
      },
      // ── WHAT A ROW'S RAIL SAYS ──────────────────────────────────────────
      //
      // A reader hovering a mark is asking about the mark, so each turn has its
      // own note, below. The rail itself carries one only where there are no
      // turns to ask about.
      railStaleNote(row){
        return Array.isArray(row?.beats) ? ''
          : 'This row was summarised before turn times were carried (row version 22), '
          + 'so its rail shows when the session ran and not when it spoke. '
          + 'Tap “checked” above the list to fill it in.';
      },
      // ONE TURN, and what it SAID. A note that gave the turn's number and then
      // reported that the rest were not shown told a reader nothing they came
      // for: the question a mark raises is what happened here, and an ordinal
      // plus a disclaimer answers neither half of it.
      //
      // So the ordinal and the clock move to the lead line, where they orient
      // without taking the body, the body carries the turn's own opening, and
      // the clipping is one parenthetical instead of a sentence. The number is
      // still the turn's index in the SESSION rather than in what the rail
      // drew, so a clipped row's first mark reads "Turn 34 of 68".
      railTurnNote(row, t){
        const beats = Array.isArray(row?.beats) ? row.beats : [];
        const sp = this.sessionRailSpan;
        const t0 = Date.parse(row?.started || '');
        const clipped = beats.some(m => t0 + m * 60000 < sp.a);
        const said = this.railTurnHead(row, t);
        return {
          when: 'Turn ' + (t.i + 1) + ' of ' + beats.length + ' \u00b7 ' + this.railWhen(t.at),
          note: (said || 'No text for this turn in the row.')
              + (clipped ? '\n(earlier turns out of range)' : ''),
        };
      },
      // The turn's own opening, off what the row already carries: the ask for
      // the first turn, and for a later one its entry in the row's transcript,
      // where a card has read the record. The two are joined on the clock and
      // not on position, since a run of attachments is several beats and one
      // entry. Both sides carry the minute, a beat rounded to it, so an exact
      // minute wins and a neighbour counts only when it is the only one. A
      // clock names a turn only within one day, so a longer session's later
      // marks say they have no text rather than another turn's.
      railTurnHead(row, t){
        const said = this.replyTurns(row).filter(x => x.role === 'user');
        const own = (x) => x.at?.[0] === 'ask';
        let hit = null;
        if (t.i === 0) hit = said.find(own);
        else if (row.beats[row.beats.length - 1] < 1440 - 1) {
          const d = new Date(t.at), want = d.getUTCHours() * 60 + d.getUTCMinutes();
          const off = (x) => {
            const m = /^(\d\d):(\d\d)/.exec(String(x.ts || ''));
            const gap = m ? Math.abs((+m[1] * 60 + +m[2]) - want) : Infinity;
            return Math.min(gap, 1440 - gap);
          };
          const later = said.filter(x => !own(x)), exact = later.filter(x => off(x) === 0);
          const near = exact.length ? exact : later.filter(x => off(x) <= 1);
          if (near.length === 1) hit = near[0];
        }
        // Flattened before it is headed, so the sentence splitter sees prose.
        // The cache heads the RAW markdown, which is right for a card that
        // renders it and wrong for a note that cannot: unflattened, the opening
        // ask on one row here reads as an asterisk, a bracketed title and a URL.
        const md = this.flattenMd(hit?.md).trim();
        if (!md) return '';
        return window.RepoSessionsCache?.head?.(md, RAIL_HEAD)?.text || md.slice(0, RAIL_HEAD);
      },
      // ── THE LANE'S OWN MARKS: every listed session's turns, summed ────────
      //
      // A row's rail answers "when did THIS session speak". Stacked, the rails
      // already answer "when did anything speak", but only to a reader willing
      // to run an eye down 298 rows and add them up, and the rows below the
      // fold are not on screen to be added. This is that sum drawn once, in the
      // lane the rails are already aligned to, so the top of the pane says
      // where the work fell before a single row is read.
      //
      // THE SPAN AND THE DROP RULE ARE THE ROWS', unchanged. Same window, same
      // left edge, same refusal to clamp a turn that fell before it, so a mark
      // here sits directly above the row marks it is made of. A reader can draw
      // a vertical line down the pane and it means one instant the whole way.
      //
      // BINNED, and the bin is the honest part of it. One div a turn is six to
      // eighteen thousand nodes on Month, and at the lane's own resolution most
      // of them land on a pixel another one already covers: two marks a pixel
      // apart ARE one mark. So the strip is cut into RAIL_BINS columns and an
      // occupied column draws one mark, which is what the overlap would have
      // drawn anyway. What a bin cannot show is how many turns it holds, and
      // nothing here scales a mark to say so, on the rule the row rails keep:
      // the count is in the note, and the exact reading is the row's own rail
      // an inch below.
      //
      // A MARK KNOWS WHOSE TURNS IT IS. That is the whole reason to draw it
      // rather than a histogram: a burst at the far left of Month is visible
      // from the top of the list and eleven flicks away from the row that made
      // it, and the mark carries both the names and the tap that goes there.
      get sessionRailAll(){
        const sp = this.sessionRailSpan;
        if (!sp.ms) return [];
        // sessionNodes is memoised on everything that can change it, so the
        // array itself is the key, beside the two ends of the span.
        const nodes = Alpine.raw(this.sessionNodes);
        if (railAll && railAll.nodes === nodes && railAll.a === sp.a && railAll.b === sp.b) return railAll.v;
        const bins = new Map();
        for (const n of nodes){
          const r = n.kind === 'record' ? n.row : null;
          const t0 = Date.parse(r?.started || '');
          // A stub has no record and a row summarised before version 22 has no
          // beats. Neither is drawn and neither is invented; the lane's own
          // note counts the second kind, since a reader comparing the strip to
          // the rows below would otherwise find marks missing with no reason.
          if (!Number.isFinite(t0) || !Array.isArray(r?.beats)) continue;
          for (const m of r.beats){
            const at = t0 + m * 60000;
            const p = ((at - sp.a) / sp.ms) * 100;
            if (p < 0 || p > 100) continue;
            const k = this.railBin(p);
            let b = bins.get(k);
            if (!b){ b = { k, n: 0, at, by: new Map() }; bins.set(k, b); }
            b.n++;
            if (at < b.at) b.at = at;
            b.by.set(n.key, (b.by.get(n.key) || 0) + 1);
          }
        }
        const name = new Map(nodes.map(n =>
          [n.key, (n.row ? this.sessionLabel(n.row) : '') || n.id]));
        const v = [...bins.values()].sort((a, b) => a.k - b.k).map(b => {
          // Loudest session first, so the tap goes where most of the mark came
          // from rather than wherever the iteration happened to start.
          const by = [...b.by.entries()].sort((x, y) => y[1] - x[1]);
          const shown = by.slice(0, 3)
            .map(([k, n]) => (name.get(k) || k) + (n > 1 ? ' ×' + n : ''));
          const rest = by.length - shown.length;
          return {
            k: b.k,
            // The bin's centre, not its left edge: the mark is two pixels
            // wide and pulled one pixel left, so centring it on the column
            // keeps a lone turn under the minute it happened at.
            p: ((b.k + 0.5) / RAIL_BINS) * 100,
            n: b.n,
            key: by[0][0],
            when: this.railWhen(b.at, sp),
            note: window.plural(b.n, 'user turn') + ' here, from '
                + shown.join(', ') + (rest ? ' and ' + rest + ' more' : '')
                + '. Tap to scroll to ' + (name.get(by[0][0]) || by[0][0]) + '.',
          };
        });
        railAll = { nodes, a: sp.a, b: sp.b, v, by: new Map(v.map(m => [m.k, m])) };
        return v;
      },
      // The strip's own note, carried by the label row under it: what the marks
      // are a sum of, and what could not be summed. Kept inside the title-tip kit's
      // six-line box: a note that has to scroll is a card.
      get sessionRailAllNote(){
        const rows = this.sessionNodes.filter(n => n.kind === 'record' && n.row);
        const behind = rows.filter(n => !Array.isArray(n.row.beats)).length;
        const n = this.sessionRailAll.reduce((a, m) => a + m.n, 0);
        return window.plural(n, 'user turn') + ' from ' + window.plural(rows.length, 'session') + ', across '
             + this.sessionRailWord + '. Tap a mark to reach its session.'
             + (behind ? ' ' + window.plural(behind, 'row predates turn times and adds', 'rows predate turn times and add')
                       + ' nothing here.' : '');
      },
      // One instant, at the precision the span earns. Day is a clock time,
      // because every mark on it is today and the date would be furniture;
      // anything wider needs the day as well or "3:40 PM" names thirty of them.
      //
      // THE SPAN IS A PARAMETER for the fold's sake. Under All or a set the
      // span has no window, so reading it rescans the whole node list to find
      // the oldest, and the fold calls this once a mark, about 700 times on
      // All (6.9s of main thread on 889 sessions). A caller holding the span
      // passes it.
      railWhen(at, sp = this.sessionRailSpan){
        return clockAt(at, sp.days !== 1);
      },
      // WHICH COLUMN A PERCENT IS IN, and the only definition of it. Both lanes
      // call this: the strip to fold turns into marks, and every row tick to
      // stamp the column it belongs to. That is what makes the linked highlight
      // true rather than approximately true, and it is the reason this is a
      // method on the component and not a line inside the fold, where the rows
      // could not have reached it and would have grown a second copy.
      railBin(p){
        return Math.min(RAIL_BINS - 1, Math.max(0, Math.floor((p / 100) * RAIL_BINS)));
      },
      // Which mark the pointer is resolved to, or null. Reactive, because two
      // things read it: the cursor the tip anchors to, and what a tap or an
      // Enter jumps to. The marks themselves do not: the highlight is the
      // stylesheet rule above, for the reason given there.
      railHover: null,
      // Pointer to mark. A linear scan over at most RAIL_BINS entries, which is
      // cheaper than the layout read above it, so there is nothing to memoise.
      //
      // The tip is opened by hand rather than left to title-tip.js's delegation,
      // which fires on pointerover and would see one element for the whole
      // strip and open once. Reopened only when the mark CHANGES: open() rebuilds
      // and repositions the panel, and doing that on every pointermove is a
      // layout thrash for a tip that has not changed a character.
      railTrack(ev){
        if (!ev){ this.railHover = null; railHot(null); railNoteSoon(null); return; }
        const marks = this.sessionRailAll;
        const pct = this.railPct(ev);
        if (!marks.length || pct === null) return;
        let best = marks[0];
        for (const m of marks) if (Math.abs(m.p - pct) < Math.abs(best.p - pct)) best = m;
        if (this.railHover?.k === best.k) return;
        this.railAt(best);
      },
      // THE SAME GESTURE ON A ROW'S OWN RAIL, and it lights the strip. Every
      // tick a row draws has a column on the strip by construction: the strip
      // sums THESE rows, under the same window and the same drop rule, so a
      // turn the row placed is a turn the strip counted. Hovering one therefore
      // always has something to light up there, which is the whole point of
      // pointing it out.
      //
      // NO TIP OPENS FROM HERE, deliberately. The pointer is down in a row and
      // the tip it would open is anchored to the strip at the top of the pane,
      // which is a panel appearing somewhere the reader is not looking. The
      // row's rail keeps its own summary tip, which title-tip.js opens from the
      // container as it always has; the identification of ONE turn is the
      // strip's job, where the pointer is next to the answer.
      rowRailTrack(ev, row){
        const turns = this.railTurns(row);
        const pct = this.railPct(ev);
        if (!turns.length || pct === null) return;
        let best = turns[0];
        for (const t of turns) if (Math.abs(t.p - pct) < Math.abs(best.p - pct)) best = t;
        // THE NOTE IS ANCHORED IN THIS ROW, at the mark it describes. The first
        // draft reused the strip's cursor and therefore opened nothing from
        // here, on the argument that a panel at the top of the pane is a panel
        // where the reader is not looking. That argument was right and the
        // conclusion was not: the answer is a cursor per rail, not no note.
        //
        // Set imperatively rather than through a binding, because every row in
        // an x-for would otherwise need its own reactive hover state and the
        // handler already holds the element the pointer is over. x-ref cannot
        // do it either: refs inside x-for collide.
        const cur = ev.currentTarget.querySelector('[data-rail-cursor]');
        if (cur) {
          const { when, note } = this.railTurnNote(row, best);
          if (cur.getAttribute('data-title-tip') !== note || cur.style.left !== best.p + '%') {
            cur.style.left = best.p + '%';
            cur.setAttribute('data-title-tip-lead', when);
            cur.setAttribute('data-title-tip', note);
            railNoteSoon(cur);
          }
        }
        const k = this.railBin(best.p);
        if (this.railHover?.k === k) return;
        const m = this.railMarkAt(k);
        if (m) this.railAt(m, false);
      },
      // The strip's mark for one column. Off the memo's own index rather than a
      // scan, since this runs per pointermove and the strip can hold a thousand
      // marks.
      railMarkAt(k){
        const marks = this.sessionRailAll;
        return railAll?.by?.get(k) || marks.find(m => m.k === k);
      },
      // Pointer x as a percent of whatever it is over. The two lanes share a
      // span and a left edge, so one reading serves both and neither can drift
      // on how a pointer becomes a position.
      railPct(ev){
        const box = ev?.currentTarget?.getBoundingClientRect();
        if (!box?.width) return null;
        return ((ev.clientX - box.left) / box.width) * 100;
      },
      // The same strip by keyboard, which the pointer path cannot serve: the
      // marks are not focusable and must not be, since a tab stop per mark on one
      // strip is worse than none. Arrow keys step, Enter jumps, and the note
      // opens the same way, so a keyboard reader gets the identification a
      // hover gets rather than only the jump.
      railStep(d){
        const marks = this.sessionRailAll;
        if (!marks.length) return;
        const i = this.railHover ? marks.findIndex(m => m.k === this.railHover.k) : -1;
        this.railAt(marks[Math.max(0, Math.min(marks.length - 1, i + d))] || marks[0]);
      },
      // Settle on one mark: light its column in both lanes, and open the note
      // over it unless the caller came from a row (see rowRailTrack).
      railAt(m, note = true){
        this.railHover = m;
        railHot(m?.k);
        if (!note) return;
        // The cursor has to take the new text BEFORE the panel opens, or the
        // panel is positioned for the new mark and reads the old one's note.
        // The rest above covers that on its own, since a tick is long settled
        // by 140ms; the nextTick is kept so the ordering does not depend on the
        // dwell being longer than a frame.
        this.$nextTick(() => {
          if (this.railHover?.k === m.k) railNoteSoon(this.$refs.railCursor);
        });
      },
      // Which row a lane tap just landed on, for the flash below. Cleared on a
      // timer rather than on the next tap, so two taps in a row both show.
      sessionFlash: '',
      // Tap a mark, land on the session it is mostly made of. The lane is the
      // one control in this pane that can move a reader two hundred rows in a
      // single gesture, which is what it is for.
      jumpToSession(key){
        // `document`, not `this.$el`, and the difference is the whole bug this
        // line was. Inside an event handler Alpine resolves $el to the element
        // the handler sits on, which here is the strip: the row being looked
        // for is nowhere inside it, so the lookup missed, the guard below took
        // the early return, and a tap did nothing at all with no error to say
        // why. One estate mounts per page, so the document is the right scope.
        // A mark can name a session past the drawn page; draw down to it
        // first, then come back once the row exists.
        if (this.revealSessionNode(key)) return this.$nextTick(() => this.jumpToSession(key));
        const el = document.querySelector('[data-session-node="' + key + '"]');
        const pane = el && el.closest('[data-pane="estate"]');
        if (!pane) return;
        // UNDER the sticky lane, not behind it. scrollIntoView puts the row's
        // top at the container's top, which is exactly where the lane is
        // pinned, so the row the tap asked for would be the one thing the tap
        // hid. The lane's own height is read rather than assumed, since it
        // grows a line whenever the day capsules wrap.
        const lane = pane.querySelector('[data-session-lane]');
        const pad = (lane?.getBoundingClientRect().height || 0) + 8;
        const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top - pad;
        pane.scrollBy({ top, behavior: 'smooth' });
        // A flash, because the scroll lands among a page of near-identical
        // cards and "which one did I ask for" is the question it leaves.
        this.sessionFlash = key;
        clearTimeout(flashT);
        flashT = setTimeout(() => { this.sessionFlash = ''; }, 1800);
      },
    };
  },
  row: () => `
                  <!-- ── WHEN THIS SESSION SPOKE ────────────────────────────
                       One tick a user turn, on the span the whole list shares,
                       under the day lane above it. See sessionRailSpan for what
                       the span is, what it clips, and why the marks carry no
                       second variable.

                       LAST ON THE CARD, below the counts rather than beside
                       them. The counts say how big the session was and this
                       says how it was distributed, which is a reading OF them:
                       put above, it separated the ask from the numbers that
                       describe it. Full width, because the rail's whole value
                       is that its x means the same thing on every row, and an
                       inset one would have to be inset identically forever.

                       data-title-tip, not title: the styled tip the rest of this
                       card uses, and a native tooltip here would race the
                       panel-tip that the counts a few pixels above it open. -->
                  <div x-show="sessionRailSpan.ms && row.started" class="mt-2 -mb-0.5 ml-(--scope-gutter)" data-part="body">
                    <!-- THE RAIL ITSELF CARRIES A NOTE IN ONE CASE ONLY: a row
                         with no turn times, which has no marks to ask about and
                         would otherwise draw a dashed segment with nothing to
                         explain it. Every other row answers per mark, through
                         the cursor at the bottom of this block. An empty
                         data-title-tip is inert: title-tip.js resolves a trigger
                         with closest() and then reads the text, so an empty one
                         matches and opens nothing, and the underline rule
                         excludes it too. -->
                    <div class="relative h-3" :data-title-tip="railStaleNote(row)"
                         @pointermove="rowRailTrack($event, row)" @pointerleave="railTrack(null)">
                      <!-- The window. Faint, because it is the backdrop the
                           other two are read against, not a thing to look at. -->
                      <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/10"></div>
                      <!-- This session's own extent, clipped to the window. It
                           runs off an edge exactly when the session did. -->
                      <div x-show="sessionRailSeg(row)"
                           class="absolute top-1/2 h-px -translate-y-1/2 bg-base-content/30"
                           :style="sessionRailSeg(row)"></div>
                      <!-- The turns. Same width, same height, same tone, every
                           one of them, so density is the only thing they
                           encode and a cluster is marks overlapping.

                           IN THE ACCENT COLOUR, which is the one thing about
                           them that is not neutral, and the exception earns
                           itself: at base-content/40 a mark is the same tone as
                           the window it sits on and the counts a few pixels
                           above it, so the reader has to look for the rail
                           before reading it. Blue separates the marks from
                           their own backdrop, and it is the colour the lane's
                           summed strip uses for the same marks, which is what
                           says the two are one reading at two scales. It is
                           still ONE tone across every mark: nothing here
                           encodes a second variable in the hue.

                           TWO PIXELS, the strip's width: the two are one
                           reading, and a reader tracing a column down the pane
                           should not have to notice that the thing at the bottom
                           is thinner than the thing at the top. Denser clusters
                           are the cost and they are the right cost: overlap is
                           how these marks say "a lot happened here".

                           INSET RATHER THAN CENTRED BY TRANSFORM, which is not
                           cosmetic. The hot-column rule scales a lit mark, and
                           -translate-y-1/2 is itself a transform, so the two
                           would fight and the tick would jump out of the rail
                           the moment it lit up. inset-y puts the same 8px in
                           the middle of a 12px rail with the transform left
                           free for the highlight to use. -->
                      <template x-for="(p, i) in sessionRailTicks(row)" :key="i">
                        <div class="absolute inset-y-[2px] w-[2px] -ml-px bg-primary/70"
                             :data-tick="railBin(p)" :style="'left:' + p + '%'"></div>
                      </template>
                      <!-- THIS ROW'S CURSOR: a zero-width span parked at the
                           hovered mark, so the tip opens over the mark rather
                           than over the middle of the rail. The strip has one
                           for the same reason; this one is per row and written
                           imperatively, since a binding would need hover state
                           on every row in the list and x-ref collides inside an
                           x-for. See rowRailTrack. -->
                      <span data-rail-cursor
                            class="absolute inset-y-0 w-0 pointer-events-none"></span>
                    </div>
                  </div>`,
  seats() {
    return {
      lane: `
              <div class="relative h-1">
                <template x-for="d in sessionRailDays" :key="d.k">
                  <div class="absolute inset-y-0 rounded-full"
                       :class="d.k % 2 ? 'bg-base-content/20' : 'bg-base-content/10'"
                       :style="'left:' + d.a + '%;width:calc(' + (d.b - d.a) + '% - 2px)'"></div>
                </template>
              </div>
              <!-- ── EVERY ROW'S TURNS, ON ONE STRIP ──────────────────────
                   The sum of the rails below, drawn where the day capsules
                   already date it. See sessionRailAll for the binning and
                   what it does and does not claim.

                   BETWEEN THE CAPSULES AND THE LABELS, because both are the
                   same object: the capsules say which day a column is and the
                   strip says whether anything happened in it, and a label row
                   between them would separate a reading from its legend.

                   ONE HIT SURFACE, NEAREST MARK TO THE POINTER, as the exchange
                   card's rail is and for the same reason. A mark cannot have a hit
                   area of its own: the target has to be a thumb wide and the marks
                   are three pixels apart, so the boxes would overlap and the
                   neighbour win AT THE MARK'S OWN CENTRE. The marks stay as fine
                   as the strip is wide, and the pointer is resolved to the nearest
                   one however coarse it is.

                   THE NOTE ANCHORS TO A CURSOR, not to the strip, because
                   Note.place centres the panel on its trigger and a trigger the
                   width of the pane would put every note in the middle. The
                   cursor is a zero-width span parked at the hovered mark, so
                   the panel opens over the mark it describes.

                   A TAP JUMPS, and does not first open a note. On a screen with
                   no hover the scroll IS the answer to which session this is,
                   and title-tip.js gates its own hover path on the same fact.

                   AND THE STRIP ITSELF CARRIES NO data-title-tip, which is not an
                   oversight (and no backticks in this comment: the markup
                   around it is a JS template literal). title-tip.js resolves a
                   trigger with closest(), so a note anywhere up this subtree
                   makes the strip one: its own delegated pointerover would then
                   open the summary a beat after the cursor opened the mark, and
                   the note a reader ends up reading is whichever timer fired
                   last. The summary hangs on the label row below instead, which
                   is the strip's legend and never under the pointer that is
                   reading a mark. The keyboard reaches the same facts through
                   aria-label and the arrow keys. -->
              <div class="relative h-3 mt-1" tabindex="0" role="group"
                   :aria-label="sessionRailAllNote"
                   @pointermove="railTrack($event)" @pointerleave="railTrack(null)"
                   @click="railTrack($event); railHover && jumpToSession(railHover.key)"
                   @keydown.arrow-right.prevent="railStep(1)"
                   @keydown.arrow-left.prevent="railStep(-1)"
                   @keydown.enter.prevent="railHover && jumpToSession(railHover.key)">
                <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/10"></div>
                <!-- data-tick is the COLUMN, and it is the only thing that
                     links this mark to the row ticks below it: the hot-column
                     rule matches on it in both lanes at once. The marks are two
                     pixels here and two pixels in the rows, so the strip reads
                     as the same object at a different scale rather than as a
                     heavier relative of it.

                     AND NO TRANSITION ON THE HIGHLIGHT. A hover here is a
                     SCRUB: the pointer crosses columns several times a second,
                     so any fade leaves the last two or three marks part-lit
                     behind the pointer and the reader sees a smear rather than
                     a mark. Snapping is what makes it read as one mark at a
                     time. The 150ms default was in for one commit and it is the
                     second half of what a reader reported as a laggy highlight,
                     the first half being a 1.6s style recalc (see railHot). -->
                <template x-for="m in sessionRailAll" :key="m.k">
                  <div class="absolute inset-y-0 w-[2px] -ml-px rounded-[1px] bg-primary/70
                              pointer-events-none"
                       :data-tick="m.k" :style="'left:' + m.p + '%'"></div>
                </template>
                <span x-ref="railCursor" class="absolute inset-y-0 w-0 pointer-events-none"
                      :data-title-tip="railHover?.note || ''"
                      :data-title-tip-lead="railHover?.when || ''"
                      :style="'left:' + (railHover?.p || 0) + '%'"></span>
              </div>
              <!-- The label row, which also carries the STRIP'S OWN note: what
                   the marks above it are a sum of, and what could not be summed.
                   Here rather than on the strip for the reason given there. -->
              <div class="flex justify-between mt-1 font-mono text-[9px] leading-none text-base-content/30 tabular-nums"
                   :data-title-tip="sessionRailAllNote">
                <span x-text="sessionRailFrom"></span>
                <span>now</span>
              </div>`,
    };
  },
};
