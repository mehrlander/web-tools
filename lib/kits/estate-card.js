// kits/estate-card.js: the card a row's counts open (window.EstateCard), on hover or a tap:
// a branch's files or commits, a session's turns, tools, tokens or closing state, or one
// of its topics.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateCard = {
  members({ WHERE, clockAt, otherDay, viewJob }) {
    // Which reply card the transcript host currently holds. Deliberately outside
    // the Alpine component: see mountReplyCard.
    let replyMounted = null;
    // ── The transcript card's own scratch, all of it outside Alpine ──────────
    // Same reason as replyMounted, and the same trap: mountReplyCard runs inside
    // an x-effect, so anything it writes that Alpine tracks re-triggers the
    // effect that wrote it. These three are written from there.
    //   turnMarks — one entry per mounted turn: the element, the exchange number
    //               it belongs to, its clock, and the ask it answers. The scroll
    //               handler reads offsetTop off these to say where the reader is.
    //   cardRow   — the session row the open card was built from, which is what
    //               a tap needs to reach the record. Off the descriptor
    //               deliberately: rowCard is reactive and a row carries the whole
    //               summary.
    let turnMarks = [], cardRow = null, hereFrame = 0;
    // Which mount owns the host: see mountReplyCard's own note.
    let mountSeq = 0;
    // Whether the header's rail is being dragged. Outside Alpine with the rest:
    // it changes on every pointermove and nothing renders from it.
    let railHeld = false;
    // Which open-and-settle run owns the scroll position: see settlePin.
    let settleSeq = 0;
    // Whether a session deck is up over the card: see rowCardOutside.
    let deckOpen = false;
    // Gemini's companion per session, read for a topic card: see readTopicCompanion.
    const COMPANIONS = new Map();
    // The record reads under way for a row's prose, by session: see ensureProse.
    const PROSE_READS = new Map();
    return {
      topicStatusLine(st){
        if (st?.status === 'done') return 'Done';
        return window.RepoSessionsCache?.statusNote?.(st) || '';
      },
      // A row's topics as its list draws them, which is the session page
      // head's list (session-brief.js gist): each once, in the order reached,
      // with minor asides consolidated into an 'Other' item placed in order of its
      // first appearance, with the state its last stretch ended on. A row with
      // names and no agenda (format 3) lists the names with no state.
      sessionTopicItems(row){
        const raw = window.RepoSessionsCache?.topicList?.(row.topicAgenda || [], row.topicStatus) || [];
        if (!raw.length) {
          return (row.topics || []).map(topic => ({ topic, state: null }));
        }
        const major = raw.filter(t => !t.minor);
        const minor = raw.filter(t => t.minor);
        if (!minor.length) return major;

        const rawSpans = minor.flatMap(m => m.spans || []).sort((a, b) => a[0] - b[0]);
        const mergedSpans = [];
        for (const [s, e] of rawSpans) {
          if (mergedSpans.length && mergedSpans[mergedSpans.length - 1][1] + 1 >= s) {
            mergedSpans[mergedSpans.length - 1][1] = Math.max(mergedSpans[mergedSpans.length - 1][1], e);
          } else {
            mergedSpans.push([s, e]);
          }
        }
        const otherTurns = minor.reduce((acc, m) => acc + (m.turns || 0), 0);
        const firstIndex = Math.min(...minor.map(m => m.first ?? 999));
        const otherItem = {
          topic: 'Other',
          kind: 'explore',
          area: null,
          minor: true,
          first: firstIndex,
          spans: mergedSpans,
          turns: otherTurns,
          state: null,
          asideTopics: minor.map(m => ({ topic: m.topic, turns: m.turns, spans: m.spans }))
        };

        return [...major, otherItem].sort((a, b) => (a.first ?? 0) - (b.first ?? 0));
      },
      // ── The reply card, as a transcript ────────────────────────────────
      // The card renders through chatRender.message, the deck's own turn
      // renderer, so the two surfaces cannot drift in appearance the way the
      // hand-built version already had. What it is handed is three things in
      // one list: the opening ask, the scroll back the cache kept, and the
      // closing reply, each a {role, md, ts} the renderer already understands.
      //
      // `collapse: 0` turns off chat-render's 460px height clamp. The opening
      // ask and the scroll back are already bounded by the cache (ASK_CHARS,
      // TURN_HEAD), so clamping them would cut a short turn again and offer to
      // expand what is not there. The closing reply is unbounded here and
      // deliberately unclamped: it is the one thing the card is opened for, and
      // the card's own max-h scrolls.
      // ── The states card's turns ──────────────────────────────────────────
      // Every state this session closed a stretch of work in, chronological,
      // so the card opens on the newest and reads back the way the reply card
      // does. Rendered as assistant turns through the deck's own renderer: the
      // passage already opens with its glyph and bold lead, so no label is
      // added, which would name the state twice on every entry.
      //
      // It is NOT a transcript. What sits between two of these is the work,
      // and that is the reply card one control to the right; this is the
      // session's own account of where it kept arriving.
      stateTurns(row){
        const all = (row?.states || []);
        return all.map(([, t, ts, gap, dropped], i) => ({
          role: 'assistant', md: String(t || ''), ts: ts || '', dropped: dropped || 0,
          // What separates this state from the one above it. Absent on the
          // first, which has nothing above it to be separated from.
          gap: i ? (gap || 0) : null,
          // Where this sits in what the card holds, which for states is the
          // whole of the numbering: the header counts the states it was given,
          // so 3 of 12 is exact rather than a claim about the session.
          n: i + 1, nTotal: all.length, at: ['state', i],
        }));
      },
      // ── When each turn happened, and where that puts it on the rail ───────
      // The row carries `ts`, the UTC clock with no date on it, which cannot
      // become a local time and cannot be placed on a span. The RECORD carries
      // the instant, and the card always has the record: every row in the store
      // is lean, so opening a card reads it. Where it is somehow absent the
      // turns keep their clock string and the rail spaces them evenly, which is
      // honest about the one thing it then does not know.
      //
      // INDEXED against the same window a tap uses, so a tick and the turn it
      // scrolls to cannot come apart.
      timeTurns(turns, row, rec){
        const S = window.RepoSessionsCache;
        const kept = rec && S ? S.fullTurns(rec) : null;
        const ms = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };
        for (const t of turns) {
          const [kind, i] = t.at || [];
          t.atMs = kind === 'ask' ? ms(rec?.prompts?.[0]?.at || row?.started)
                 : kind === 'reply' ? ms(S?.closingAt(rec) || row?.ended)
                 : kind === 'turn' ? ms(kept?.[i]?.at)
                 // A STATE is matched back to the reply it was parsed out of by
                 // its clock, since closingStates emits the clock and not the
                 // instant, and its tuple is read positionally in three places.
                 // Two replies landing in the same second and both closing with
                 // a state would put the tick a few pixels out, which is the
                 // whole cost of not widening that tuple.
                 : kind === 'state'
                   ? ms((rec?.replies || []).find(x => String(x.at || '').slice(11, 19) === t.ts)?.at)
                 : 0;
        }
        // The SPAN is the session's, not the card's, so the empty stretch after
        // the opening ask is where a cut front was: the rail says the card is
        // missing the middle rather than quietly closing the gap.
        const a = ms(row?.started) || turns[0]?.atMs || 0;
        const b = ms(row?.ended) || turns[turns.length - 1]?.atMs || 0;
        const span = b > a ? b - a : 0;
        turns.forEach((t, i) => {
          t.pct = span && t.atMs
            ? Math.max(0, Math.min(100, ((t.atMs - a) / span) * 100))
            : (turns.length > 1 ? (i / (turns.length - 1)) * 100 : 0);
        });
        return { turns, span: { a, b, ms: span } };
      },
      // One tick per EXCHANGE, which is what the number beside it counts. A
      // tick per turn would draw the assistant's half twice as many marks for a
      // position the header states once, and the mark that says where you are
      // rides on the turn's own time, so it moves between ticks as you read
      // through an answer.
      cardTicks(turns){
        return turns.filter(t => t.role === 'user' || t.gap !== undefined)
          .map(t => ({ pct: t.pct, n: t.n, key: (t.at || []).join(':'), ts: t.atMs }));
      },
      // Mounts them. Guards on the card key so the effect that drives it does
      // not rebuild the same transcript on every unrelated reactive read, which
      // would throw away the reader's scroll position mid-scroll.
      //
      // The guard is a MODULE-SCOPE cell, not a field on this component, and
      // that is not a style choice. x-effect re-runs whenever any reactive
      // property it touched changes; a field on the data object is reactive, so
      // writing the guard from inside the effect re-triggers the effect that
      // wrote it, and the test suite hung. Off the object it is invisible to
      // the tracker and the guard does its job.
      async mountReplyCard(card){
        const host = this.$refs.replyBody;
        if (!host || !card) return;
        if (replyMounted === card.key) return;
        replyMounted = card.key;
        // ── Which mount is allowed to draw ──────────────────────────────
        // The key cannot answer that, and it is where a lean row was losing
        // its transcript. A card opens holding the ask alone, the record
        // lands, and fillProse republishes the SAME key carrying the whole
        // conversation: two mounts in flight under one name. They do not
        // finish in order. The first waits on kits/chat-render.js; the second
        // finds it loaded, resumes a microtask later, draws all seventeen
        // turns, and is then overwritten by the first, which draws one. On
        // screen that is a card holding the opening ask and nothing else,
        // which is what a thinned row rendered on a cold page.
        //
        // A sequence number rather than object identity: it holds whatever
        // Alpine does about handing back the same proxy on a re-read, and it
        // says the thing that is true, which is that a newer mount has taken
        // over.
        const seq = ++mountSeq;
        try {
          if (!window.chatRender) await window.gh?.load('kits/chat-render.js');
          await window.chatRender.ready();
        } catch (e) {
          replyMounted = null;
          window.__note?.(e, { where: WHERE, why: 'A session card draws no transcript' });
          if (seq === mountSeq && host.isConnected) host.replaceChildren(this._replyFoot('The transcript could not be drawn: ' + (e?.message || e)));
          return;
        }
        // The card may have been closed or swapped while marked was loading.
        if (seq !== mountSeq || this.rowCard?.key !== card.key || !host.isConnected) return;
        host.replaceChildren();
        // Both notes are said BEFORE the first turn, because that is where the
        // reader who scrolled to the top is asking about them.
        //
        // Whether the text on screen is an older summarizer's. See staleProse:
        // this is a question about the PROSE, not about the row's version, and
        // reading `row.v` alone put the warning on all 345 rows on file.
        if (card.staleV) host.append(this._replyFoot(
          'this row was summarised by an older pass (version ' + card.staleV + ' of '
          + window.RepoSessionsCache.ROW_V + '), so its turns are cut shorter than they are now.'
          + ' Tap “checked” on Sessions to read it again.'));
        // Whether the front was dropped: is this the beginning of the session,
        // or the beginning of what fits? The TRANSCRIPT answers "the beginning"
        // and says nothing, since its scroll back is uncapped
        // (repo-sessions-cache.js, priorTurns); the STATES card still caps at
        // STATES_KEPT and supplies its own `priorNote`, which is the only
        // reason this line survives. No fallback text, so a card that sets
        // priorCut without a note is a bug rather than a card quietly
        // borrowing wording written about turns.
        if (card.priorCut && card.priorNote) host.append(this._replyFoot(card.priorNote));
        if (card.cutNote) host.append(this._replyFoot(card.cutNote));
        // The cut note sits under the TURN it is about, not at the foot of the
        // card. At the foot it read as a claim about the whole session, which
        // is the same confusion the header's old "closing reply, trimmed"
        // label caused: a fact about one turn, placed where it titles all of
        // them. And it says HOW MUCH, since an ellipsis alone is the
        // difference between a summary and a teaser.
        // THE RHYTHM IS THE CARD'S, the turn's insides are the renderer's.
        // A uniform gap makes eleven turns read as eleven items; an ask and
        // the reply under it are ONE exchange, and spacing them as one is
        // what lets a reader find the questions by scanning rather than by
        // reading. So a reply sits close under its ask and the next ask opens
        // a gap. `dropped` rides on the turn now: the renderer puts it on the
        // last line of the text, where it is a fact about that sentence,
        // rather than under the turn where it read as a footnote.
        let prev = '';
        turnMarks = [];
        for (const t of card.turns) {
          // The states card separates its turns by what happened between them
          // rather than by a uniform gap; see _stateRule. A zero gap draws no
          // rule, so the pair sits at the card's tightest spacing and reads as
          // one breath. Everything else keeps the exchange rhythm below.
          const isState = t.gap !== null && t.gap !== undefined;
          const rule = isState ? this._stateRule(t.gap) : null;
          if (rule) host.append(rule);
          const msg = this.drawCardTurn(t);
          if (prev && !rule)
            msg.className += (isState || t.role !== 'user') ? ' mt-1.5' : ' mt-3.5';
          prev = t.role;
          turnMarks.push({ el: msg, turn: t });
          host.append(msg);
        }
        // ── Pinned BEFORE the frame paints, then held while it settles ──────
        // The card opens on the closing reply, and this is the line that puts
        // it there.
        settleSeq += 1;
        this.pinRowCard(true);
        this.settlePin(6, settleSeq);
      },
      // Each frame for the next six, put it back on the bottom against the
      // height it has NOW, and stop the moment the reader touches it.
      //
      // Two cheaper versions were measured and both fail. The soft pin
      // (pinRowCard with no force) holds only while the reader is already
      // within 4px of the bottom, and the growth this chases is larger than
      // that, so it read the gap it was meant to close as the reader having
      // scrolled away: the card settled 158px short. Comparing each frame
      // against the value we last WROTE fails for a subtler reason: the header
      // gains its rail one frame after the transcript lands, and the browser's
      // scroll anchoring shifts scrollTop by exactly that height to keep the
      // view still, which is indistinguishable from an 18px flick.
      //
      // So the cancel is a real gesture, not a number: wheel, touch, pointer
      // or key on the panel bumps the sequence and this stops.
      settlePin(frames, mine){
        if (frames <= 0 || mine !== settleSeq) return;
        requestAnimationFrame(() => {
          const el = this.$refs.rowCardBox;
          if (!el || mine !== settleSeq) return;
          el.scrollTop = el.scrollHeight;
          this.readRowCardHere();
          this.settlePin(frames - 1, mine);
        });
      },
      stopSettle(){ settleSeq += 1; },
      // ── One turn on the card, always dense ───────────────────────────────
      // The card holds one size, and the tap goes somewhere else (openTurnDeck)
      // rather than growing this turn in place. A turn that grew was tried and
      // withdrawn on 2026-09-06: it pushed the rest of the card off screen to
      // deliver bigger type, and it made the card two surfaces at once, a scan
      // with a reading view folded into it.
      // The renderer puts `ts` in the icon's tip, so it is the header's clock.
      drawCardTurn(t){
        return window.chatRender.message({ ...t, ts: this.localClock(t.atMs, t.ts) },
          { collapse: 0, dense: true, tap: () => this.openTurnDeck(t) });
      },
      turnKey(t){ return (t.at || []).join(':'); },
      // ── Tap a turn, and the session opens on it ──────────────────────────
      // The card is a SCAN: every turn on it is a 240-character head, and
      // reading one whole is a different act that wants the whole viewport.
      // So the tap hands over to the session's own swipe deck rather than
      // growing a turn in place. What that buys over an expansion is the
      // reason to prefer it: the deck is a reading surface with the exchange
      // laid out as cards, its tool calls in place, an index, read-aloud, and
      // a swipe to the next exchange; an expanded turn had bigger type and
      // nothing else, and pushed the rest of the card off screen to get it.
      //
      // OPENED AT THE TAPPED EXCHANGE, which is the whole point: the deck
      // already takes `start` because the session outline hands over which row
      // was tapped, and this is the same handover from a different surface.
      async openTurnDeck(t){
        if (!cardRow || this.sessionDetailLoading) return;   // a second tap while the first opens
        // THE CARD STAYS OPEN UNDERNEATH, and the flag is what keeps it there.
        // A takeover is appended to the body, so every click inside it is
        // outside the card, and the click that closes the deck dismissed the
        // card with it: the reader came back to the session list rather than
        // to the sentence they left. The card is their place in the
        // transcript; the deck is a detour from it.
        deckOpen = true;
        const handle = await this.openSession(cardRow, {
          at: t?.atMs || 0,
          // A TICK LATE, deliberately. The deck's own close listener runs
          // before the document's, so clearing this synchronously would let
          // the very click that closed the deck fall through as an outside
          // click and take the card with it.
          onClose: () => setTimeout(() => { deckOpen = false; }, 0),
        });
        if (!handle) deckOpen = false;      // it never opened; nothing to guard
      },
      // The card's incidental dismissals, both suppressed while a deck is up.
      // Its deliberate one (tapping the trigger again) is untouched.
      rowCardOutside(){ if (!deckOpen) this.closeRowCard(); },
      // The rail's own move: scroll the card to an exchange without leaving
      // it. Distinct from the tap above on purpose, since the rail is for
      // getting about inside the card and a turn is for reading one whole.
      scrollCardTurn(key){
        const box = this.$refs.rowCardBox;
        const mark = turnMarks.find(m => this.turnKey(m.turn) === key);
        if (!box || !mark?.el?.isConnected) return;
        box.scrollTop = Math.max(0, mark.el.offsetTop - this.rowCardHeadH() - 6);
        this.readRowCardHere();
      },
      // ── Where the reader is, read off the scroll ─────────────────────────
      // The header's open right-hand side, which until now held a lines figure
      // no session card ever sets. What it answers is the question a scrolling
      // transcript asks and nothing on screen could: which exchange am I in,
      // when did it happen, and what was asked.
      //
      // The turns themselves stay unnumbered. A number on every turn is 26
      // numbers to read past on a card whose whole argument is density; one in
      // the header is the same fact, told once, and only while it is moving.
      //
      // THE CLOCK COMES BACK HERE. Dense mode dropped it from the turn on the
      // argument that a column of digits opening every exchange is something
      // the eye has to skip; it survives on the icon's title, which is to say
      // it does not survive on a phone. The header is where it costs nothing.
      rowCardHeadH(){
        return this.$refs.rowCardBox?.querySelector('[data-card-head]')?.offsetHeight || 0;
      },
      readRowCardHere(){
        const box = this.$refs.rowCardBox;
        // The panel is shared with the branch cards, which mount no turns; the
        // marks outlive a card only until the next one opens, so the kind is
        // what says whether they describe what is on screen.
        if (!box || !turnMarks.length || this.rowCard?.kind !== 'prose') {
          this.rowCardHere = null; return;
        }
        // Just under the sticky header, which is the first line the reader can
        // actually see. Measured rather than assumed: the bar wraps to two
        // lines on a narrow card.
        const y = box.scrollTop + this.rowCardHeadH() + 6;
        // The turn the line falls INSIDE, not the last one that started above
        // it. Those differ exactly at a boundary, which is where a card opened
        // at the bottom sits: the closing ask begins a pixel below the line and
        // the header named the answer above it, so the count read one short of
        // the total on a card scrolled all the way down.
        let cur = turnMarks[turnMarks.length - 1];
        for (const m of turnMarks) {
          if (!m.el.isConnected) continue;
          if (m.el.offsetTop + m.el.offsetHeight > y) { cur = m; break; }
        }
        const t = cur.turn;
        this.rowCardHere = { n: t.n || 0, total: t.nTotal || 0, ts: t.ts || '',
                             asked: t.asked || '', atMs: t.atMs || 0,
                             pct: typeof t.pct === 'number' ? t.pct : 0,
                             clock: this.localClock(t.atMs, t.ts) };
      },
      // ── A time a person reads, in the time zone they are standing in ──────
      // The row's own string is a UTC clock, which is the machine's answer and
      // is wrong by seven or eight hours where this is read. With the instant
      // (timeTurns) the browser does the conversion and the zone is the
      // reader's, whatever it is. Without one the string is shown as UTC.
      //
      // THE DATE JOINS IT WHEN THE SESSION CROSSED ONE. Sessions here run long:
      // one on file spans 27 hours, and a bare "9:01 AM" on its last turn reads
      // as the same morning as its first. Named only where it changes, so the
      // ordinary session keeps a clean clock.
      localClock(atMs, fallback){
        if (!atMs) return fallback ? fallback + ' UTC' : '';
        const a = this.rowCard?.span?.a;
        return clockAt(atMs, a && otherDay(a, atMs));
      },
      // The rail's own extent, said rather than left to inference: a row of
      // marks over an unstated span tells a reader nothing about whether they
      // are reading twenty minutes or two days.
      spanLabel(which){
        const sp = this.rowCard?.span;
        if (!sp?.ms) return '';
        // The day on both ends once they fall on different ones.
        return clockAt(which === 'a' ? sp.a : sp.b, otherDay(sp.a, sp.b));
      },
      // Tap the rail, land on that exchange. The rail is the one control on the
      // card that can move the reader a long way in one gesture: scrolling back
      // through sixty turns to reach the third is the thing it replaces.
      jumpToTick(ev){
        const ticks = this.rowCard?.ticks || [];
        const box = ev.currentTarget?.getBoundingClientRect();
        if (!ticks.length || !box?.width) return;
        const pct = ((ev.clientX - box.left) / box.width) * 100;
        let best = ticks[0];
        for (const t of ticks) if (Math.abs(t.pct - pct) < Math.abs(best.pct - pct)) best = t;
        this.scrollCardTurn(best.key);
      },
      // Held down, it scrubs. A tap is the same gesture with no movement in it,
      // so there is one code path and no separate click handler: a click after
      // a drag would jump a second time, to wherever the finger was lifted.
      railDown(ev){
        railHeld = true;
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
        this.jumpToTick(ev);
      },
      railMove(ev){ if (railHeld) this.jumpToTick(ev); },
      railUp(ev){
        railHeld = false;
        ev.currentTarget.releasePointerCapture?.(ev.pointerId);
      },
      // One read a frame. A scroll fires far faster than the layout it is
      // asking about can change, and every read here is a forced reflow.
      onRowCardScroll(){
        if (hereFrame) return;
        hereFrame = requestAnimationFrame(() => { hereFrame = 0; this.readRowCardHere(); });
      },
      // The two notes that are about the CACHE rather than the conversation, in
      // the one voice: what was cut and where the whole of it lives. Built here
      // rather than templated because they sit inside a host this code owns.
      // Both are CARD notes, standing above the first turn and flush with the
      // ask text below, which since the rails came off is the card's left edge.
      // A note about one TURN is no longer one of these: `dropped` rides on the
      // turn and chat-render puts it on the last line of that turn's own text.
      //
      // /60, not /40. At /40 it read as something being hidden rather than
      // something being told, which is the wrong voice for the one line that
      // says what is missing. Multiples of ten only: /45 and /55 compute to
      // transparent against this app's stylesheet, so an off-step renders at
      // FULL strength. npm run opacity-scan is the gate.
      // ── What happened between two states ─────────────────────────────────
      // A labelled hairline carrying the number of user prompts in the
      // interval, which is the one fact that tells two identical pairs of
      // glyphs apart: a session that closed twice inside one turn and a
      // session that closed, was answered, and closed again read the same
      // otherwise.
      //
      // SEPARATION RUNS THE SAME DIRECTION AS THE COUNT, and getting that
      // backwards is what the first version did. It labelled 0 ("same turn")
      // and 2+ and left 1 as a bare rule, on the argument that 73% of the
      // store's 2,411 consecutive pairs sit one prompt apart and a label on
      // three dividers in four says nothing. True about the label and wrong
      // about the reading: an unlabelled rule reads as NOTHING between, when
      // it meant one, and the labelled divider beside it meant zero. The
      // emptier-looking divider was the fuller one, which is the first thing a
      // reader asked about it.
      //
      // So zero draws NO RULE at all, since nothing came between and the two
      // entries were one breath; and every rule that is drawn carries its
      // count, so a rule means the user spoke and the number says how often.
      // Nothing is left to infer from an absence of text.
      _stateRule(n){
        if (!n) return null;                 // one breath: the entries butt together
        const el = document.createElement('div');
        el.className = 'flex items-center gap-2 my-2';
        const line = () => {
          const h = document.createElement('div');
          h.className = 'h-px bg-base-300 grow';
          return h;
        };
        const lab = document.createElement('span');
        lab.className = 'shrink-0 font-mono text-[9.5px] uppercase tracking-widest text-base-content/50';
        lab.textContent = window.plural(n, 'prompt');
        lab.dataset.titleTip = n === 1 ? 'One user turn between these two.'
                            : n + ' user turns between these two.';
        el.append(line(), lab, line());
        return el;
      },
      _replyFoot(text){
        const el = document.createElement('p');
        el.className = 'text-[10px] text-base-content/60 leading-snug mb-2';
        el.textContent = '… ' + text;
        return el;
      },
      // ── The prose, read on demand ──────────────────────────────────────
      // A cache row carried the scroll back, the closing states and the
      // closing reply until 2026-09-02; the writer strips them now (see
      // repo-sessions-cache.js, PROSE_KEYS), since they were 2.4 MB of a file
      // every Sessions or Branches mount read whole and only a card opened on
      // one row ever drew them. A lean row has none of the keys at all; a row
      // from summarize() or from an older file has them (empty or not), and
      // is complete as it stands.
      needsProse(row){
        return !!row && !('turns' in row) && !('reply' in row) && !('states' in row);
      },
      // One read for every card that asks while it is under way. A read that
      // fails leaves the row as it was, so opening a card again asks again.
      ensureProse(row){
        if (!this.needsProse(row)) return Promise.resolve();
        if (!PROSE_READS.has(row.id)) PROSE_READS.set(row.id, (async () => {
          const S = window.RepoSessionsCache;
          const full = S.summarize(await this.readRecord(row), row.sha);
          for (const k of S.PROSE_KEYS) row[k] = full[k];
          row._prose = true;
        })().finally(() => PROSE_READS.delete(row.id)));
        return PROSE_READS.get(row.id);
      },
      // A prose card opened on a lean row draws the ask at once, reads the
      // record, then rebuilds its own fields in place; the key guard means a
      // card closed or swapped meanwhile is left alone.
      async fillProse(row, cls){
        if (!this.needsProse(row)) return;
        const key = 'session:' + row.id + ':' + cls;
        let err = '';
        try { await this.ensureProse(row); }
        catch (e) {
          err = 'The session record could not be read: ' + window.GH.why(e);
          window.__note?.(e, { where: WHERE, why: 'A card on session ' + row.id + ' holds its opening ask alone' });
        }
        if (this.rowCard?.key !== key) return;
        // Cleared before the card is published: x-effect runs the moment the
        // card is written, and with the old key still held mountReplyCard
        // would find nothing to do and leave the opening ask on screen.
        replyMounted = null;
        this.rowCard = { ...this.rowCard, ...this.proseCardFields(row, cls, err) };
      },
      // Whether the PROSE this card draws is an older pass's, which is not the
      // same question as whether the ROW is. A row's own version can be
      // several bumps behind while its turns, states and reply are current,
      // and since 2026-09-02 that is every row in the store: leanRow strips
      // the prose on the way into the cache, so a card opens on a lean row,
      // reads the record and re-summarises it with the code running now
      // (ensureProse). Only `v` stays behind, because ensureProse copies
      // PROSE_KEYS and nothing else.
      //
      // Read `row.v` alone, the warning fired on all 345 rows on file and told
      // each reader their turns were "cut shorter than they are now" over
      // turns cut by this build. So the test is whether the row CARRIES prose
      // of its own: a lean row has none, and what it draws was made here.
      // Taken at open, before ensureProse writes the keys that would flip
      // needsProse the other way.
      staleProse(row){
        const S = window.RepoSessionsCache;
        if (this.needsProse(row) || row._prose) return 0;
        return row.v && S && row.v !== S.ROW_V ? row.v : 0;
      },
      // The fields of a prose card that depend on the prose: built at open,
      // and again when the prose lands. `pendingNote` says which of three
      // absences the reader is looking at.
      proseCardFields(row, cls, err = ''){
        const stale = this.staleProse(row);
        const reading = err || (this.needsProse(row) ? 'Reading the session record…' : '');
        // The record, where the pane has already read it. It is what turns a
        // UTC clock string into an instant, so the header can print a local
        // time and the rail can place a tick; absent, both fall back (timeTurns).
        const rec = this._records[row.id] || null;
        if (cls === 'ask') {
          // The record's opening ask where the record has been read, with its
          // attachments lifted off as the row's were; the row's capped ask
          // otherwise.
          const S = window.RepoSessionsCache;
          const whole = rec && S?.askParts ? String(S.askParts(rec.opening_ask).ask || '').trim() : '';
          const ask = whole || String(row.ask || '').trim();
          const one = ask ? [{ role: 'user', md: ask, ts: row.askAt || '', at: ['ask', 0] }] : [];
          const { turns, span } = this.timeTurns(this.numberTurns(one, row.exchanges), row, rec);
          return { turns, span, ticks: [], pending: !ask,
                   pendingNote: 'This record kept no opening ask.' };
        }
        if (cls === 'state') {
          const { turns, span } = this.timeTurns(this.stateTurns(row), row, rec);
          return {
            turns, span, ticks: this.cardTicks(turns),
            priorCut: row.statesCut === 'cut',
            pending: !turns.length,
            pendingNote: reading || (stale
              ? 'This row was summarised before the states were read. Tap “checked” on Sessions to read them.'
              : 'This session ended no reply with a closing state.'),
          };
        }
        const reply = String(row.reply || '').trim();
        const { turns, span } = this.timeTurns(this.replyTurns(row), row, rec);
        return {
          label: reply ? this.replyLabel(row) : 'opening ask',
          turns, span, ticks: this.cardTicks(turns),
          // No priorCut: the scroll back is the whole conversation now
          // (repo-sessions-cache.js, priorTurns), so there is no front to
          // report as dropped. The states card above still has one.
          pending: !reply,
          pendingNote: reading,
        };
      },
      // ── The file card ────────────────────────────────────────────────────
      //
      // A styled panel over one of the row's two file pairs, one for new files
      // and one for changed. It replaces the `title` attribute those two carried,
      // and the reason is what a title cannot be: one string, in the browser's
      // own type, at the browser's own delay, with no links in it. What a reader
      // wants from a file count is the FILES, openable.
      //
      // It opens on what the crawl already stored, which is a SHAPE rather than a
      // list: how many of each extension and each top-level folder, complete as
      // counts and costing nothing. The file NAMES need the compare, so that is
      // fetched when the card opens and swapped in underneath. Paint, then
      // enrich, the order the Files pane already uses.
      //
      // The compare is the expensive read on this estate (most of a megabyte on
      // the hub, 88% of it one generated file's patch), so this leans on
      // BranchBrief's own 60-second memo rather than keeping a cache of its own:
      // hovering one row twice is a single call, and opening the branch detail
      // afterwards is none, since the takeover reads through the same memo. That
      // is also why the card does not store paths in the crawl cache. A path list
      // per branch across the estate is hundreds of kilobytes read on every
      // Activity load, to save a call on the rows a reader actually hovers.
      ROW_CARD_W: 384,
      rowCard: null,        // the open card, by kind: files, commits, renders, list, prose or headlines
      rowCardAt: null,      // { x, y } from the shell's shared anchor geometry
      rowCardRead: null,    // { key, loading, error, noBase, files }
      rowCardHere: null,    // { n, total, ts, asked } — the turn under the header
      rowCardKey(repo, name, base){ return repo + '@' + name + '...' + (base || ''); },
      // ── How tall a row card is allowed to be, stated ONCE ────────────────
      // Read by the panel's style and by the anchor alike.
      //
      // Half the viewport, and never more than 480px. The fraction keeps it a
      // CARD on a phone rather than a takeover; the pixel ceiling is what stops
      // a tall desktop monitor turning 60vh into an 840px wall of prose. What
      // does not fit scrolls, and the deck is a tap away for the whole thing.
      CARD_MAX_VH: 0.5,
      CARD_MAX_PX: 480,
      rowCardMaxH(){
        return Math.min(Math.round(window.innerHeight * this.CARD_MAX_VH), this.CARD_MAX_PX);
      },
      // Position, height and now WIDTH, all inline, all off the constants the
      // anchor is given. `min()` against the viewport keeps the phone clamp the
      // class used to carry; fit-content is what lets a two-line card be a
      // two-line card instead of an empty 35rem box.
      get rowCardStyle(){
        const at = window.__app?.menuStyle?.(this.rowCardAt) || 'left:-9999px;top:-9999px';
        const fit = this.rowCard?.kind === 'prose' || this.rowCard?.kind === 'headlines';
        const w = fit ? this.REPLY_CARD_W : this.ROW_CARD_W;
        return at + ';max-height:' + this.rowCardMaxH() + 'px'
          + ';max-width:min(' + w + 'px, calc(100vw - 1rem))'
          // A floor for the list cards, whose rows are label-then-count and
          // read as a ragged pair without one. Prose has no floor: a short
          // state is meant to make a short card. Nor do headlines: a topic
          // of short ones makes a narrow card.
          + (fit ? '' : ';width:' + w + 'px');
      },
      // The branch row's cards answer to one identity, the repo in it: two repos
      // on one branch name are the ordinary shape here.
      branchCardKey(row, cls){ return 'branch:' + row.repo + '/' + row.name + ':' + cls; },
      // A SNAPSHOT, not the row: allBranchRows rebuilds on every refresh, so a
      // held row would go stale under an open card. Everything the head and the
      // shape need is copied in; the list arrives from the read below.
      openRowCard(row, cls, ev){
        if (this.rowCardToggled(this.branchCardKey(row, cls))) return;
        // A branch card mounts no transcript, and it shares the panel with the
        // one that does, so it drops the marks a session card left behind.
        this.resetCardTurns();
        if (cls === 'renders') return this.openRenderCard(row, ev);
        return cls === 'ahead' || cls === 'behind'
          ? this.openCommitCard(row, cls, ev) : this.openFileCard(row, cls, ev);
      },
      // Draws a card in the panel under what was tapped, the other menus put
      // away. `shape` is there for every kind: x-show hides that band, and its
      // x-for still runs. `height` is for a card that fills the panel.
      showRowCard(card, ev, { rows = 9, width = this.ROW_CARD_W, height } = {}){
        window.__app?.closeRepoMenu?.();
        this.branchMenuAt = null;
        this.rowCardOpen = '';
        this.rowCard = { shape: { exts: [], dirs: [] }, ...card };
        this.rowCardAt = window.__app?.anchorMenu?.(ev, rows, { width, align: 'left', ...(height ? { height } : {}) }) || null;
      },
      openRenderCard(row, ev){
        const pages = this.branchPages(row);
        this.showRowCard({
          kind: 'renders', key: this.branchCardKey(row, 'renders'),
          repo: row.repo, name: row.name, base: row.def || '',
          pages, count: pages.length,
        }, ev, { rows: Math.min(pages.length + 2, 9) });
      },
      openFileCard(row, cls, ev){
        const f = this.fileStats(row) || {};
        // `missing` is the scan's class, not the compare's, so it comes from a
        // different place and arrives complete: the crawl already stored the
        // paths themselves, which is why this card needs no fetch to list its
        // files and only waits on the diff to show what changed inside them.
        const missing = cls === 'missing';
        const paths = missing ? (row.missingPaths || []) : null;
        this.showRowCard({
          kind: 'files', key: this.branchCardKey(row, cls),
          repo: row.repo, name: row.name, base: row.def || '', cls, paths,
          count: missing ? (row.nMissing || 0)
               : cls === 'added' ? (f.added || 0) : (f.changed || 0),
          shape: missing ? window.BranchStatus.shapeOf(paths) : (f.shape?.[cls] || { exts: [], dirs: [] }),
          split: f.split !== false,
        }, ev);
        this.loadRowCard(row);
      },
      // The arrows, opened. Both sides are free, and that is the finding: the
      // crawl already fetches the default branch's newest commits once per repo
      // (for its own moved-or-not gate) and STORES them, so main's side was
      // sitting in the cache unread the whole time. The branch's own side is the
      // compare's `commits`, which the file cards already fetch.
      //
      // So the card opens with an answer either way and only sharpens when the
      // compare lands: `behind` reads the newest `behind_by` of main's cached
      // commits immediately, which is exact while main is linear, and switches
      // to everything newer than the compare's own `merge_base_commit` once
      // that is in hand, which is exact regardless.
      openCommitCard(row, dir, ev){
        this.showRowCard({
          kind: 'commits', key: this.branchCardKey(row, dir),
          repo: row.repo, name: row.name, base: row.def || '', cls: dir,
          count: (dir === 'ahead' ? row.ahead : row.behind) ?? null,
        }, ev);
        this.loadRowCard(row);
      },
      // Main's commits as the crawl stored them, newest first.
      mainCommits(repo){ return this.activity?.[repo]?.recentCommits || []; },
      get rowCardCommits(){
        const c = this.rowCard;
        if (!c || c.kind !== 'commits') return [];
        const r = this.rowCardMine;
        if (c.cls === 'ahead') {
          // The compare lists exactly the commits the branch has and the default
          // does not, oldest first, so this is the whole answer reversed. Before
          // it lands there is nothing honest to show but the count.
          return (r?.commits || []).slice().reverse();
        }
        const main = this.mainCommits(c.repo);
        const base = r?.mergeBase;
        if (base) {
          const i = main.findIndex(x => x.sha === base);
          // Not in the window is not zero: the branch forked before the newest
          // commits the crawl keeps, and the card says so rather than showing an
          // empty list under a count of forty.
          return i < 0 ? null : main.slice(0, i);
        }
        return main.slice(0, c.count || 0);
      },
      // How many the card is not showing: the count less what its list could
      // reach, the crawl's kept commits behind and the compare's 250 ahead.
      // Ahead waits for the compare, since it has no list before it.
      get rowCardCommitGap(){
        const c = this.rowCard, list = this.rowCardCommits;
        if (!c || c.kind !== 'commits' || list === null || (c.cls === 'ahead' && this.rowCardMine?.aheadBy == null)) return 0;
        return Math.max(0, (this.rowCardSummary?.count || 0) - list.length);
      },
      commitUrl(repo, sha){ return window.RepoAddress.github.commit(repo, sha); },
      // ── The SESSION row's cards ──────────────────────────────────────
      // The same panel, the same anchor, the same hover rule, and a third kind
      // of body. This row is the branch row's twin and had the branch row's old
      // defect: four glyph-and-number pairs whose UNIT lived in a title, with
      // the breakdown behind each number (which tools, which files, the token
      // split, the assistant half of the turn count) having no other route at
      // all. A title never appears on a phone, so on a phone the row was four
      // bare digits.
      //
      // These cost nothing. Where the branch row's cards fetch a compare, every
      // number here is already in the session record the pane is rendering, so
      // the card is complete in its first frame and no kind of read can make it
      // better.
      SESSION_CARD: {
        // THE TRANSCRIPT, and it is the odd one here for the same reason
        // `state` is: prose rather than a count. It hung off the ask line for
        // a while and the count is the better trigger, since what opens is
        // every turn of the conversation and the ask is only the first of
        // them. The list this used to open (user turns, assistant messages)
        // was two numbers one of which was already on the row; the assistant
        // half rides the header now.
        turns:  { icon: 'ph-chats-circle', label: 'user turns' },
        tools:  { icon: 'ph-wrench',       label: 'tool calls' },
        files:  { icon: 'ph-files',        label: 'files opened' },
        tokens: { icon: 'ph-coins',        label: 'output tokens' },
        // The odd one: prose rather than a count, so it renders through the
        // `prose` body below and its header shows no number.
        // The other prose card, and the same machinery: the glyph on the row
        // is the last frame of a sequence, so opening it opens the sequence.
        state:  { icon: 'ph-flag-pennant', label: 'closing states' },
        topic:  { icon: 'ph-chat-circle-text', label: 'topic' },
        // The opening ask, whole, off the one-line ask on the row. A prose
        // card holding one turn.
        ask:    { icon: 'ph-chat-text', label: 'opening ask' },
      },
      // ── A topic's card ─────────────────────────────────────────────────
      // Gemini's headline for each turn in the topic, and how the topic ended.
      // It was the whole transcript with the topic's turns tinted until
      // 2026-10-28: the card the row's turn count already opens, at 560px,
      // for each topic line, which the owner called overkill. A headline is
      // one line per turn that the follow-up already wrote (web-tools-private
      // sessions/topics/, format 5 on), so the card is a list of short rows,
      // one line each (see REPLY_CARD_W for the width).
      //
      // The headlines are in the session's own companion, not in the rollup
      // this pane reads, so the card opens on what the rollup gives and fills
      // when that one file lands. A companion older than format 5 has no
      // turns, and the card says so rather than reaching for the transcript.
      TOPIC_KIND: { new: 'New work', improve: 'Improvement', fix: 'A fix', explore: 'Investigation' },
      openSessionTopicCard(row, topicOrItem, ev){
        const topicName = typeof topicOrItem === 'string' ? topicOrItem : topicOrItem?.topic;
        if (!topicName) return;
        const item = typeof topicOrItem === 'object' && topicOrItem?.spans
          ? topicOrItem
          : (this.sessionTopicItems(row).find(t => t.topic.toLowerCase() === topicName.toLowerCase())
             || { topic: topicName, turns: 0, spans: [], state: null });

        const key = 'session:' + row.id + ':topic:' + item.topic;
        if (this.rowCardToggled(key)) return;
        this.resetCardTurns();
        cardRow = row;

        // "New work · App shell": Gemini's kind and area for the topic, the
        // two the title-tip used to carry. Not "in": one area is named Other.
        // The Other line gathers asides of every kind.
        const kind = item.minor ? 'Asides' : this.TOPIC_KIND[item.kind] || '';
        const meta = [kind, item.area, this.topicStatusLine(item.status)].filter(Boolean).join(' · ');
        this.showRowCard({
          kind: 'headlines', key, cls: 'topic', icon: this.SESSION_CARD.topic.icon,
          topic: item.topic, topicGlyph: item.state?.glyph || '',
          topicTip: this.topicTip(row.id, item.minor ? '' : item.topic),
          count: item.turns || 0, label: item.turns === 1 ? 'turn' : 'turns',
          // The closing line as the record wrote it, bold markers dropped:
          // the card prints text, not markdown.
          state: String(item.state?.line || '').replace(/\*\*/g, ''),
          meta,
          // Other is not a topic the session page can find; its first aside is.
          openTopic: item.minor ? (item.asideTopics?.[0]?.topic || '') : item.topic,
          rows: [], note: '', loading: true,
        }, ev, { width: this.REPLY_CARD_W });
        return this.fillTopicHeadlines(row, item, key);
      },
      async fillTopicHeadlines(row, item, key){
        const entry = this.sessionTopicsDoc?.sessions?.[row.id];
        let turns = null, note = '';
        try {
          const doc = entry?.path ? await this.readTopicCompanion(entry) : null;
          if (Array.isArray(doc?.turns)) turns = doc.turns;
          else note = 'Gemini read this session before it wrote a headline for each turn.';
        } catch (e) {
          note = "Gemini's headlines for this session could not be read: " + window.GH.why(e);
        }
        if (this.rowCard?.key !== key) return;
        // Turns are numbered from 0 in the file and the agenda, and from 1 on
        // screen, as the session page numbers them.
        const by = new Map((turns || []).filter(Boolean).map(t => [t.turn, t]));
        const rows = !turns ? [] : (item.spans || []).flatMap(([a, b], s) =>
          Array.from({ length: b - a + 1 }, (_, k) => {
            const t = by.get(a + k);
            return { n: a + k + 1, text: t?.headline || t?.summary || '', gap: s > 0 && k === 0 };
          }));
        this.rowCard = { ...this.rowCard, rows, note, loading: false };
      },
      // One read per companion, kept for the page's life. Keyed by the
      // rollup's analysis time as well as the path, so a Refresh that brings
      // a newer rollup reads the newer file; a failed read is dropped so the
      // next open tries again.
      readTopicCompanion(entry){
        const k = entry.path + '@' + (entry.analyzed_at || '');
        return window.GH.once(COMPANIONS, k, async () =>
          JSON.parse((await this.regGH(window.RepoSessionsCache?.TOPICS_REF || 'background').get(entry.path)).text));
      },
      // The card's route onward: the session, opened at this topic in its
      // outline, where each turn carries Gemini's full summary.
      openCardTopic(){
        const row = cardRow, topic = this.rowCard?.openTopic;
        this.closeRowCard();
        if (row) this.openSessionAtTopic(row, topic || '');
      },
      openSessionCard(row, cls, ev){
        const spec = this.SESSION_CARD[cls];
        if (!spec) return;
        if (this.rowCardToggled('session:' + row.id + ':' + cls)) return;
        // A card opened over another one leaves no scratch behind: the reader
        // moving from one row's turns to another's never goes through
        // closeRowCard, so this is the second place the reset has to happen.
        this.resetCardTurns();
        cardRow = row;
        let count = 0, rows = [], note = '', lines = '', aside = '', asideCls = '', asideTitle = '';
        if (cls === 'tools') {
          count = row.calls || 0;
          rows = (row.tools || []).map(([n, c]) => ({ label: n, n: c }));
          if (row.failures) {
            aside = row.failures + ' failed';
            asideCls = 'text-warning';
            asideTitle = row.failures + ' tool calls failed in this session';
          }
          // Two of the row's pairs open THIS card, each a subset of these calls
          // rather than an axis of its own, so each states its count here.
          // Failures always do, having no line in the list. Agents do only when
          // the top-six cut hid theirs: above the cut the line is already on
          // screen, and a note restating it is the page prose rule 2 forbids.
          // Below it the figure would otherwise open a card that never mentions
          // agents, which is 7 of the 30 records that have any, every one of
          // them a single dispatch.
          //
          // `agentCalls`, not `agents`: this sentence is about the call list,
          // and the row's figure prefers schema 8's count of what actually RAN,
          // which is smaller than the attempts by the refusals.
          const named = rows.some(x => x.label === 'Agent' || x.label === 'Task');
          note = [rows.length ? '' : 'This record kept no per-tool breakdown.',
                  row.failures ? row.failures + ' of these calls failed.' : '',
                  row.agentCalls && !named
                    ? row.agentCalls + ' of these calls dispatched an agent.' : ''
                 ].filter(Boolean).join(' ');
        } else if (cls === 'files') {
          count = row.filesTotal || 0;
          rows = (row.files || []).map(([path, n]) => ({ label: path, n, mono: true }));
          note = rows.length ? 'The busiest files. Opens counted, not edits.'
                             : 'This record kept no per-file breakdown.';
        } else if (cls === 'state') {
          const S = window.RepoSessionsCache;
          replyMounted = null;         // before the write; see fillProse
          this.showRowCard({
            kind: 'prose', key: 'session:' + row.id + ':state',
            cls, icon: spec.icon, unit: ['state', 'states'],
            label: spec.label,
            // Dropped off the FRONT, same claim and same note as the reply
            // card's: a reader who scrolled to the top is asking whether that
            // is the first state or the first one kept.
            priorNote: 'earlier states not kept. The card holds the last '
                     + (S?.STATES_KEPT || 12) + '; the whole sequence is in the session.',
            staleV: this.staleProse(row),
            // The empty case is a claim, not a blank: this session did not
            // close a single stretch of work in the convention's shape, or the
            // row predates the field, or (on a lean row) the record is still
            // being read. The row's slot says the same thing by being empty,
            // and a reader who taps it is asking which.
            ...this.proseCardFields(row, cls),
          }, ev, { width: this.REPLY_CARD_W, height: this.rowCardMaxH() });
          this.$nextTick(() => this.pinRowCard(true));
          this.fillProse(row, cls);
          return;
        } else if (cls === 'ask') {
          // The row's ask is capped at ASK_CHARS, so a cut one is traded for
          // the record's whole opening ask once the record is read. An ask
          // under the cap is already whole, and no read is made for it.
          const key = 'session:' + row.id + ':ask';
          // Placed by its MEASURED height. The transcript passes rowCardMaxH,
          // which is right for a panel that fills it; for a few lines it
          // flipped the card above the row and left it 60vh away from the line
          // that opened it. The panel draws off screen until placed, and is
          // placed again once the markdown and any whole ask have landed.
          const trigger = ev?.nodeType === 1 ? ev : (ev?.currentTarget || ev?.target);
          const place = () => {
            if (this.rowCard?.key !== key) return;
            const box = this.$refs.rowCardBox;
            this.rowCardAt = window.__app?.anchorMenu?.(trigger, 9, {
              width: this.REPLY_CARD_W, align: 'left',
              height: box?.offsetHeight ? box.offsetHeight + 2 : this.rowCardMaxH(),
            }) || null;
          };
          const settle = () => this.$nextTick(() => { place(); setTimeout(place, 80); });
          replyMounted = null;
          this.showRowCard({
            kind: 'prose', key, cls, icon: spec.icon, label: spec.label,
            count: row.exchanges || 0, unit: ['user turn', 'user turns'],
            ...this.proseCardFields(row, cls),
          }, ev);
          this.rowCardAt = null;
          this.$nextTick(() => { const box = this.$refs.rowCardBox; if (box) box.scrollTop = 0; });
          settle();
          if (!this._records[row.id] && String(row.ask || '').length >= window.RepoSessionsCache.ASK_CHARS) {
            const landed = (more) => {
              if (this.rowCard?.key !== key) return;
              replyMounted = null;   // before the write, for the reason fillProse gives
              this.rowCard = { ...this.rowCard, ...this.proseCardFields(row, cls), ...more };
              settle();
            };
            this.readRecord(row).then(() => landed(), (e) => {
              landed({ cutNote: 'The ask is cut here. The session record could not be read: ' + window.GH.why(e) });
              window.__note?.(e, { where: WHERE, why: 'The ask of session ' + row.id + ' stays cut' });
            });
          }
          return;
        } else if (cls === 'turns') {
          // THE CONVERSATION, off the count that names it. The card holds the
          // ask, the scroll back and the closing reply, so it answers the
          // question the turn count asks and not a narrower one; the two-row
          // list it replaced answered nothing the row did not already show.
          // OPENS ON EVERY ROW, not only where a reply exists, and that is the
          // fix for the way this first shipped. Gated on `row.reply` it did
          // nothing at all on a row whose cache predates the field, which is
          // most of the store until the crawl has run twice: the reader taps
          // and gets silence, with no way to tell a missing feature from a
          // missing field. Now every row opens, the full ask is the floor (the
          // line above truncates it), and the absence of a reply is stated
          // rather than performed.
          replyMounted = null;   // a new card, so the effect must rebuild; and
                                 // before the write, for the reason fillProse gives
          this.showRowCard({
            kind: 'prose', key: 'session:' + row.id + ':turns',
            cls, icon: spec.icon,
            // The glyph's own number and unit, so the header answers the tap.
            count: row.exchanges || 0, unit: ['user turn', 'user turns'],
            // The assistant half of the pair, which was the one fact the list
            // card carried that the row does not: the count beside the glyph
            // is the USER turns. Stated as a number the header renders beside
            // its own, rather than as a row in a list nobody opened twice.
            aside: (row.messages || 0) + ' assistant',
            asideTitle: 'assistant messages across the whole session',
            // The whole card, as turns the deck's renderer understands: the
            // ask, the scroll back, the closing reply (replyTurns), with the
            // label, the cut and the pending flag beside them; on a lean row
            // the record is read and these are rebuilt (fillProse).
            ...this.proseCardFields(row, cls),
            // Whether the text on this card is an older summarizer's, which
            // the card is uniquely placed to state and until now did not. Prose
            // built by an older pass reads differently: shorter turns, a
            // capped reply, a different parse. On screen it is indistinguishable
            // from a current one, so a reader looking at a reply the old cap
            // cut at 600 characters reads it as the whole answer. Three
            // separate reports have come back to this. The crawl heals 120
            // records a pass, so a store this size spends real time half
            // healed and the card should say which half a row is in.
            // staleProse, NOT `row.v`: see its own note. A lean row re-reads
            // its record and is current whatever version stamped the row.
            staleV: this.staleProse(row),
          // Its own height, not a row count: the panel is a scrolling
          // transcript, and rowCardMaxH is what its max-height is set from.
          }, ev, { width: this.REPLY_CARD_W, height: this.rowCardMaxH() });
          this.fillProse(row, cls);
          // Opens at the BOTTOM. The closing reply is what the header names
          // and what the card is opened for, and it sits under the whole
          // conversation. A chat opens on the last message for the same
          // reason; reading back is the deliberate move.
          this.$nextTick(() => this.pinRowCard(true));
          return;
        } else {
          const tk = row.tokens || {};
          count = tk.output || 0;
          rows = [{ label: 'output', n: tk.output || 0 }, { label: 'input', n: tk.input || 0 },
                  { label: 'cache read', n: tk.cache_read || 0 },
                  { label: 'cache write', n: tk.cache_write || 0 }];
          // Output leads because cache reads run two orders of magnitude
          // larger and say nothing about what the session produced.
          note = 'Output leads: cache reads dwarf it and measure the harness, not the work.';
        }
        this.showRowCard({ kind: 'list', key: 'session:' + row.id + ':' + cls, cls,
                           icon: spec.icon, label: spec.label, count, lines, rows, note,
                           aside, asideCls, asideTitle }, ev);
      },
      hoverSessionCard(row, cls, ev){
        const el = ev?.currentTarget;
        this.hoverCard('session:' + row.id + ':' + cls, () => this.openSessionCard(row, cls, el));
      },
      // Stick to the bottom while the reader is already there, and stop the
      // moment they scroll up. The card grows after it opens, since each turn's
      // markdown lands on its own microtask, so a one-shot scroll would be
      // undone by the next render; and a card that yanked itself back down
      // while someone was reading history would be worse than never pinning.
      pinRowCard(force){
        const el = this.$refs.rowCardBox;
        if (!el) return;
        if (!force && el.scrollHeight - el.scrollTop - el.clientHeight > 4) return;
        el.scrollTop = el.scrollHeight;
      },
      closeRowCard(){
        this.rowCard = null; this.rowCardAt = null; this.cancelRowCardClose();
        this.resetCardTurns();
      },
      // The transcript scratch, dropped whenever the card it describes goes.
      // Every one of these is keyed by a position in ONE card's turn list, so
      // carrying any of it across would open the wrong turn on the next card.
      resetCardTurns(){
        turnMarks = []; cardRow = null; this.rowCardHere = null;
      },
      // ── Tap the trigger again and the card goes ──────────────────────────
      // It arrives on a tap, so it should leave on one. Until now the only
      // ways out were tapping somewhere neutral (click.outside) or, on a fine
      // pointer, moving away; on a phone that means a panel with no visible
      // dismiss, opened from a control still under your finger, and the
      // obvious gesture did nothing. click.outside stays and is now the second
      // way rather than the only one.
      //
      // SAFE AGAINST THE MOBILE DOUBLE-FIRE, and that is the whole reason this
      // can be a plain toggle. A tap on a touch screen also synthesises a
      // mouseenter, which would open the card and let the click close it again
      // in one gesture; the hover openers already bail on a coarse pointer
      // ("touch has a tap, and it opens this"), so on touch the click is the
      // only event and the toggle is unambiguous. On a fine pointer the hover
      // opens and the click closes, and mouseenter cannot fire again without
      // the pointer leaving first, so it stays closed until you come back.
      //
      // KEYED, so the toggle is per card rather than per panel: moving from
      // one row's tool count to another's opens the second rather than closing
      // the first, because they are different cards in the same panel.
      //
      // AND IT CANCELS THE PENDING HOVER, which is the half jsdom cannot see
      // and a browser found on the first try. A click on a fine pointer is
      // preceded by a mouseenter, so the sequence is: hover SCHEDULES an open,
      // the click opens immediately, then the stale timeout fires into a
      // toggle and shuts it again. Measured 2026-08-28 headless: tap 1 left
      // the card closed, tap 2 opened it. The hover guard ran at schedule time
      // and had nothing to compare against yet, so clearing the timer here is
      // what makes the first tap the one that works.
      rowCardToggled(key){
        clearTimeout(this._fcOpenT);
        if (!key || this.rowCard?.key !== key) return false;
        this.closeRowCard();
        return true;
      },
      _fcOpenT: null, _fcCloseT: null,
      hoverRowCard(row, cls, ev){
        const el = ev?.currentTarget;
        this.hoverCard(this.branchCardKey(row, cls), () => this.openRowCard(row, cls, el));
      },
      // Touch has a tap, which opens the same card. The key is asked for again
      // when the wait is over: a click in between may have opened this card,
      // and the opener would toggle it shut.
      hoverCard(key, open){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        this.cancelRowCardClose();
        if (this.rowCard?.key === key) return;
        this._fcOpenT = setTimeout(() => { if (this.rowCard?.key !== key) open(); }, shell.HOVER_OPEN_MS);
      },
      hoverLeaveRowCard(){
        const shell = window.__app;
        if (!shell?.finePointer || deckOpen) return;   // the pointer left for the deck
        this.cancelRowCardClose();
        this._fcCloseT = setTimeout(() => this.closeRowCard(), shell.HOVER_CLOSE_MS);
      },
      cancelRowCardClose(){ clearTimeout(this._fcOpenT); clearTimeout(this._fcCloseT); },
      // The branch's compare, for the card on it and for a deck of its files.
      // BranchBrief.readCompare shares one read a minute, the branch view's
      // included. A branch with no merge base has no compare at all, which is
      // an answer rather than a failure, so it is flagged rather than thrown.
      async readRowCompare(row){
        if (!window.BranchBrief) await window.gh.load('kits/branch-brief.js');
        const gh = new window.GH({ token: window.TOKEN, repo: row.repo, ref: row.name });
        const { compare, noBase } = await window.BranchBrief.readCompare(gh,
          { repo: row.repo, branch: row.name, base: row.def || '' });
        this.absorbCompare(row, compare);
        return {
          noBase: !!noBase,
          files: (compare?.files || []).map(f => ({
            path: f.filename, prev: f.previous_filename || '',
            cls: window.BranchStatus.fileClass(f),
            additions: f.additions || 0, deletions: f.deletions || 0,
            // The compare embeds the unified diff with the file list, so
            // opening one on the card costs no read.
            patch: f.patch || '',
          })).sort((a, b) => a.path.localeCompare(b.path)),
          // For the commits card: the branch's own commits, the fork point that
          // says which of main's are behind, and the two live counts, which are
          // newer than the crawl's. GitHub lists 250 commits at most, so the
          // count is its own and never the list's length.
          commits: (compare?.commits || []).map(x => ({
            sha: x.sha, msg: (x.commit?.message || '').split('\n')[0].slice(0, 100),
            date: x.commit?.committer?.date || '', author: x.commit?.author?.name || '',
          })),
          mergeBase: compare?.merge_base_commit?.sha || '',
          aheadBy: compare?.ahead_by ?? null, behindBy: compare?.behind_by ?? null,
        };
      },
      async loadRowCard(row){
        const key = this.rowCardKey(row.repo, row.name, row.def);
        const land = (read) => { if (this.rowCardRead?.key === key) this.rowCardRead = { key, loading: false, error: '', noBase: false, files: [], ...read }; };
        if (this.rowCardRead?.key !== key || this.rowCardRead.error)
          this.rowCardRead = { key, loading: true, error: '', noBase: false, files: [] };
        try { land(await viewJob(undefined, 'compare of ' + row.name, 'tap', () => this.readRowCompare(row))); }
        catch (e) { land({ error: 'Could not read the compare: ' + window.GH.why(e) }); }
      },
      // What a live read is worth beyond the card that asked for it.
      //
      // The card fetches a compare that is seconds old against a crawl that may
      // be hours old, so its numbers are simply better: a branch has usually
      // gained files and commits since. Writing them back is what stops the list
      // saying 62 changed while the card opened over it says 71. The reader
      // noticed the gap before this existed, which is the whole argument: two
      // readings of one branch, a tap apart, disagreeing.
      //
      // IN MEMORY ONLY, and that is the boundary. The crawl owns
      // state/activity.json, and writing the private registry from a hover would
      // put a commit-shaped cost on a gesture meant to be cheap. This lasts the
      // visit; the next crawl makes it durable.
      //
      // The VERDICT is not touched. landed / differs / missing is a function of
      // two trees, which a compare cannot supply, so refreshing the counts around
      // it and leaving it alone is the honest half-update rather than a stale
      // verdict quietly restamped as fresh.
      absorbCompare(row, compare){
        if (!compare || !window.BranchStatus) return;
        const e = this.activity?.[row.repo];
        if (!e) return;
        const patch = {
          stats: window.BranchStatus.fileStats(compare.files),
          aheadBy: compare.ahead_by ?? null,
          behindBy: compare.behind_by ?? null,
        };
        // Both lists. Which one a row reads from depends on whether it has an
        // open PR, and that precedence is allBranchRows-s business rather than
        // this function-s; writing both means the update lands either way. In a
        // copy, since the document is the whole page's (kits/state-files.js).
        let hit = false;
        const over = (list, key) => list?.map(x => x[key] === row.name ? (hit = true, { ...x, ...patch }) : x);
        const next = { ...e, openPRs: over(e.openPRs, 'head'), scan: e.scan && { ...e.scan, branches: over(e.scan.branches, 'name') } };
        // Named, not just counted: the list's own "as of" stamp claims one age
        // for every row, and a row read since is fresher than the stamp says.
        // Benign as directions go, but the stamp should still say it.
        if (hit) {
          this.freshRows = { ...this.freshRows, [row.repo + '@' + row.name]: true };
          this.activity = { ...this.activity, [row.repo]: next };
        }
      },
      // The read belongs to THIS card only when it is the same branch, so a card
      // opened on a second row never shows the first row's files while its own
      // read is in flight.
      get rowCardMine(){
        const c = this.rowCard, r = this.rowCardRead;
        return (c && r && r.key === this.rowCardKey(c.repo, c.name, c.base)) ? r : null;
      },
      // The card's files. Two sources, because `missing` is a verdict about
      // paths and the other two are statuses in a diff: the scan's own list
      // answers immediately and takes its line counts from the diff once that
      // lands, while added and changed come from the diff or wait for it.
      get rowCardList(){
        const c = this.rowCard;
        if (!c) return [];
        const r = this.rowCardMine;
        if (c.cls !== 'missing') return r ? r.files.filter(f => f.cls === c.cls) : [];
        const by = new Map((r?.files || []).map(f => [f.path, f]));
        return (c.paths || []).map(path => by.get(path)
          || { path, prev: '', cls: 'missing', additions: 0, deletions: 0, patch: '' });
      },
      get rowCardShape(){
        const c = this.rowCard;
        if (!c || (c.kind && c.kind !== 'files')) return { exts: [], dirs: [] };
        const r = this.rowCardMine;
        if (r && !r.loading && r.files?.length && c.cls !== 'missing') {
          const paths = r.files.filter(f => f.cls === c.cls).map(f => f.path);
          return window.BranchStatus.shapeOf(paths);
        }
        return c.shape || { exts: [], dirs: [] };
      },
      // The head, and it describes THIS CLASS rather than the branch. The crawl
      // answers first, with the count it stored; once the diff lands, both
      // numbers come off the listed files instead, so a card about new files
      // cannot show the branch's deletions in its corner. The first draft did,
      // reporting +431 -88 over a card holding two added files.
      get rowCardSummary(){
        const c = this.rowCard;
        if (!c) return null;
        // A LIST card carries its own answer. It is built from the session
        // record the pane already holds, so there is no read to wait for and
        // nothing that can sharpen later. A PROSE card is the same: it counts
        // the turns it was handed, which is what its header names.
        if (c.kind === 'list' || c.kind === 'headlines') return { count: c.count, lines: c.lines || '' };
        // A prose card counts the turns it was handed, UNLESS it was opened
        // off a number, in which case that number is what the reader tapped and
        // the header has to agree with it. The turn card is the case: its
        // trigger counts user turns and its transcript holds both roles, so
        // deriving here would answer a glyph reading 7 with a header reading
        // 23. Uncapping the scroll back did not change this; the two counts
        // were never the same question.
        if (c.kind === 'prose') return { count: c.count ?? (c.turns || []).length, lines: '' };
        const r = this.rowCardMine, list = this.rowCardList;
        if (c.kind === 'commits') {
          // The compare's own counts once it lands, the crawl's until then and
          // where it gave none. Never the length of a list that is capped: what
          // a list could not reach is the gap line below it.
          return { count: (c.cls === 'ahead' ? r?.aheadBy : r?.behindBy) ?? c.count, lines: '' };
        }
        if (!r || r.loading || !r.files.length) return { count: c.count, lines: '' };
        const add = list.reduce((n, f) => n + f.additions, 0);
        const del = list.reduce((n, f) => n + f.deletions, 0);
        // Only the half that happened: a card of new files reporting "-0" is a
        // zero nobody asked about, sitting where a real number goes.
        return { count: list.length,
                 lines: [add ? '+' + add : '', del ? '-' + del : ''].filter(Boolean).join(' ') };
      },
      // Which file in the card is open, and its patch, split for rendering. The
      // classes match the ones the file-review card uses for the same job, so a
      // diff reads the same in both places.
      //
      // Capped, because one file in this estate carries a quarter-megabyte
      // hunk: the pre-build's own diff is three lines of a size that would
      // freeze the panel rendering them. Past the cap the card says how much it
      // is not showing and the GitHub link beside the row is the way to the
      // rest.
      PATCH_CAP: 400,
      rowCardOpen: '',
      toggleRowCardPatch(path){ this.rowCardOpen = this.rowCardOpen === path ? '' : path; },
      patchLines(patch){
        const all = String(patch || '').split('\n');
        return all.slice(0, this.PATCH_CAP).map(t => ({
          t,
          cls: t.startsWith('+') ? 'bg-success/10 text-success-content'
             : t.startsWith('-') ? 'bg-error/10 text-error-content'
             : t.startsWith('@@') ? 'bg-info/10' : '',
        }));
      },
      patchOverflow(patch){
        const n = String(patch || '').split('\n').length;
        return n > this.PATCH_CAP ? n - this.PATCH_CAP : 0;
      },
      // Split for rendering, so the folder can be muted and the filename cannot
      // be the half that a truncation eats.
      rowCardDir(path){ const i = path.lastIndexOf('/'); return i < 0 ? '' : path.slice(0, i + 1); },
      rowCardName(path){ const i = path.lastIndexOf('/'); return i < 0 ? path : path.slice(i + 1); },
      fileBlobUrl(repo, branch, path){
        return window.RepoAddress.github.blob(repo, branch, path);
      },
      // The card's own exit into the branch detail. Looks the row back up rather
      // than holding one, for the reason the snapshot exists.
      openFileCardBranch(){
        const c = this.rowCard;
        if (!c) return;
        const row = this.branchRowFor(c.repo, c.name);
        this.closeRowCard();
        if (row) this.openBranchFiles(row, '');
      },
      // Open the swipe deck directly from the card for this specific file class.
      async openCardFileDeck(){
        const c = this.rowCard;
        if (!c) return;
        const row = this.branchRowFor(c.repo, c.name);
        this.closeRowCard();
        if (row) await this.openBranchFileDeck(row, c.cls);
      },
      // ── Straight into a branch's files, from the card or row ─────────────
      // The last tap wins: a read overtaken by another branch's opens nothing.
      async openBranchFileDeck(row, cls){
        const toast = window.Alpine.store('toast');
        const asked = this._fileDeckFor = this.branchCardKey(row, cls);
        const noun = { added: 'new files', changed: 'changed files', missing: 'missing files' }[cls] || '';
        try {
          const read = await this.readRowCompare(row);
          if (this._fileDeckFor !== asked) return;
          const missing = new Set(row.missingPaths || []);
          const files = !cls ? read.files : read.files.filter(f => cls === 'missing' ? missing.has(f.path) : f.cls === cls);
          if (!files.length) {
            const base = row.def || 'the default branch';
            return toast?.('files', read.noBase ? 'No merge base with ' + base + ', so there is no diff to open'
              : 'No ' + (noun || 'files') + ' against ' + base, 'alert-info', 3000);
          }
          // The same chain branch-brief names, and for the same reasons: the
          // deck needs the track and the subject channel, and the cards inside
          // it are fileReview, which reads cm6-merge. All four ride the
          // pre-build, so this costs no network trip; naming them is what makes
          // the dependency readable in one place.
          for (const k of ['kits/swipe-deck.js', 'kits/subject-channel.js',
                           'kits/file-deck.js', 'kits/cm6-merge.js']) {
            await gh.load(k);
          }
          if (!window.fileDeck) throw new Error('the file deck kit did not load');
          const base = row.def || this.defOf(row.repo);
          // A deck already open becomes the parent, so this drills rather than
          // stacking and Back returns where the reader was. Opened from the
          // list there is none, and the branch's name has to ride the subtitle
          // because no header above it is carrying one.
          const parent = window.swipeDeck?.top?.() || null;
          const sub = noun || (parent ? '' : row.name);
          window.fileDeck.open({
            repo: row.repo, ref: row.name, base, baseName: base,
            files, start: 0, subtitle: sub, parent,
          });
        } catch (e) {
          toast?.('warning-circle', 'Could not read ' + row.name + ': ' + window.GH.why(e),
                  'alert-error', 5000);
        }
      },
      // The chip's tap. The detail takeover is already the branch's files; all
      // this adds is landing on the right pane with the right filter, so the
      // count a reader tapped and the list they arrive at are the same set.
      openBranchFiles(row, state){
        this._openFiles = { pane: 'files', fileState: state || '' };
        this.openBranchDetail(row);
      },
    };
  },
  seats() {
    return {
      rowCard: `
          <!-- ── The file card ────────────────────────────────────────────
               One of the row's two file pairs, opened. Three bands: what it is
               and how many lines, the SHAPE (extensions and top folders, from
               the crawl, so it paints with no call), and the LIST (from the
               compare, fetched on open and shared with the branch takeover
               through the same memo). Each filename opens on GitHub, and the
               footer opens the branch view's Files pane, which is the same
               material with diffs under it.

               Same geometry, hover timings and dismissal as the branch menu
               above, so the two anchored panels in this view behave alike; one
               z-index higher, since opening a card puts the menu away rather
               than the other way round. -->
          <!-- The width is STAMPED, not classed, and it is fit-content rather
               than fixed. Two things wrong with the class it replaces. A prose
               card held a short passage in a box always 35rem wide, so the
               panel was visibly wider than the thing in it; and the number
               lived twice, as a Tailwind arbitrary value here and as
               REPLY_CARD_W in the anchor that places the panel, which is the
               drift the shell's own MENU_W comment was written about after it
               had already happened once.
               Now rowCardStyle stamps both bounds off the one constant, so
               there is nothing to keep in step and nothing that depends on an
               arbitrary class being generated at runtime. -->
          <div x-show="rowCard" x-cloak x-ref="rowCardBox" @click.outside="rowCardOutside()"
               @mouseenter="cancelRowCardClose()" @mouseleave="hoverLeaveRowCard()"
               @scroll.passive="onRowCardScroll()"
               @wheel.passive="stopSettle()" @touchstart.passive="stopSettle()"
               @pointerdown="stopSettle()" @keydown="stopSettle()"
               class="fixed z-[56] w-fit overflow-y-auto
                      rounded-lg border border-base-300 bg-base-100 shadow-lg"
               :style="rowCard ? rowCardStyle : ''">
            <template x-if="rowCard">
              <div class="flex flex-col">
                <!-- z-10 because the transcript below is a stack of positioned
                     turns: chat-render gives every message body a
                     position:relative host, so without a z-index the turns
                     paint over this bar in DOM order. Only visible once the
                     card was long enough to scroll, which it never was before.
                     (No backticks in this comment: it lives inside a template
                     literal, and a code span here is a syntax error.) -->
                <!-- TWO LINES NOW, one sticky block. data-card-head moves to
                     the wrapper because readRowCardHere measures it to find the
                     first line the reader can see, and that is the bottom of
                     the rail, not of the counts. -->
                <div data-card-head
                     class="border-b border-base-200 sticky top-0 z-10 bg-base-100">
                  <div class="flex items-baseline gap-2 px-3 pt-2.5 pb-2">
                  <span x-show="rowCard.kind === 'renders'" class="text-base select-none leading-none shrink-0 self-center">🥏</span>
                  <span x-show="rowCard.cls === 'topic' && rowCard.topicGlyph" class="text-base select-none leading-none shrink-0 self-center" x-text="rowCard.topicGlyph"></span>
                  <i x-show="rowCard.kind !== 'renders' && (rowCard.cls !== 'topic' || !rowCard.topicGlyph)" class="ph text-base self-center"
                     :class="['list', 'prose', 'headlines'].includes(rowCard.kind)
                             ? rowCard.icon + ' text-base-content/50'
                           : rowCard.cls === 'added' ? 'ph-file-plus text-success'
                           : rowCard.cls === 'missing' ? 'ph-warning-circle text-warning'
                           : rowCard.cls === 'ahead' ? 'ph-arrow-up text-success'
                           : rowCard.cls === 'behind' ? 'ph-arrow-down text-base-content/50'
                           : 'ph-files text-base-content/50'"></i>
                  <!-- The prose card counts too, now that it is a transcript
                       rather than one paragraph. It read "closing reply,
                       trimmed", which described the card when the card WAS the
                       closing reply; over a conversation that label named the
                       last turn and appeared to title the whole. The fidelity
                       claim stays where it belongs, on that turn's own header,
                       and this says what every other card here says: a number
                       and what was counted. -->
                  <!-- ── THE BIG NUMBER IS WHERE YOU ARE ────────────────────
                       On a card that scrolls it was the total, which does not
                       change and so did not need the loudest type on the bar;
                       the number that moves was set small and grey on the far
                       right, where it was too quiet to read as the answer to
                       "which one am I on". They swap. The total is still here,
                       one size down and right behind it, because a position
                       without its denominator is not a position.
                       Every other card keeps the count it always showed. -->
                  <span class="shrink-0 font-mono font-semibold tabular-nums"
                        x-text="rowCardHere ? rowCardHere.n : (rowCardSummary?.count ?? rowCard.count ?? '–')"></span>
                  <span x-show="rowCardHere" x-cloak
                        class="shrink-0 font-mono text-sm tabular-nums text-base-content/40 -ml-1"
                        x-text="'/' + (rowCardHere?.total ?? '')"></span>
                  <!-- shrink-0 on the counted half, all the way across: the
                       moving half below is a truncating span, and without a
                       floor here flexbox takes the width out of BOTH, so
                       "10 user turns" wrapped to two lines to make room for a
                       clause that was going to be clipped anyway. Only the
                       ask gives. -->
                  <span class="shrink-0 whitespace-nowrap text-sm text-base-content/70"
                        x-text="rowCard.kind === 'renders'
                                  ? (rowCard.count === 1 ? 'renderable page' : 'renderable pages')
                                : rowCard.kind === 'prose'
                                  ? (rowCard.unit || ['turn', 'turns'])[rowCardSummary?.count === 1 ? 0 : 1]
                                : rowCard.kind === 'list' || rowCard.kind === 'headlines' ? rowCard.label
                                  : rowCard.kind === 'commits'
                                  ? (rowCardSummary?.count === 1 ? 'commit' : 'commits')
                                  : rowCard.cls === 'added' ? 'new'
                                  : rowCard.cls === 'missing' ? 'missing' : 'changed'"></span>
                  <span x-show="rowCard.kind === 'commits'" class="text-sm text-base-content/40"
                        x-text="(rowCard.cls === 'ahead' ? 'ahead of ' : 'behind ') + rowCard.base"></span>
                  <span x-show="rowCard.kind === 'renders'" class="text-sm text-base-content/40">rendered via toss</span>
                  <!-- The topic card's name, given the width the bar has left.
                       Its tip says what it is and who wrote it (topicTip). -->
                  <span x-show="rowCard.topic" class="min-w-0 truncate font-medium text-sm text-base-content/90"
                        x-text="rowCard.topic"
                        :data-title-tip="rowCard.topicTip?.text" :data-title-tip-lead="rowCard.topicTip?.lead" :data-title-tip-lead-icon="rowCard.topicTip?.icon"></span>
                  <!-- The count's OTHER half, where a card has one. The turn
                       card is opened off a number that counts what the user
                       said, and the assistant's share of the same conversation
                       has no other route now that the two-row list is gone. It
                       is set at build time rather than derived here, because
                       what it counts is the session's whole record and not the
                       turns this card was handed. -->
                  <span x-show="rowCard.aside" class="shrink-0 whitespace-nowrap text-sm"
                        :class="rowCard.asideCls || 'text-base-content/40'"
                        x-text="rowCard.aside"
                        :data-title-tip="rowCard.asideTitle || ''"></span>
                  <span class="grow min-w-0"></span>
                  <!-- ── WHERE THE READER IS, on a card that scrolls ────────
                       The static half of this bar counts the whole session;
                       this half moves, and between them the header answers
                       "how much is there" and "where am I" in one line. Read
                       off the scroll rather than from a click, so it is right
                       whether the reader dragged, flicked or opened a turn.

                       THE ASK IS WIDE-ONLY, and that is a real limit rather
                       than a preference: at 560px there is room for a clause,
                       and on a phone the card is the viewport less a margin,
                       where the same clause would push the counts off the end.
                       min-w-0 with truncate, so it gives way first. -->
                  <span x-show="rowCardHere?.asked && rowCard.cls !== 'ask'" x-cloak
                        class="hidden sm:inline truncate max-w-[15rem] shrink text-[11px] text-base-content/40"
                        x-text="rowCardHere?.asked"
                        data-title-tip="the ask this stretch of the transcript answers"></span>
                  <!-- WHEN, in the reader's own zone and their own notation.
                       The row's string is a UTC clock and the card printed it
                       raw, so a turn said at eight in the morning read 15:02.
                       localClock does the conversion off the instant the record
                       carries, and names the date only where the session ran
                       across one. -->
                  <span x-show="rowCardHere?.clock" x-cloak
                        class="shrink-0 font-mono text-[11px] tabular-nums text-base-content/50"
                        x-text="rowCardHere?.clock"
                        :data-title-tip="'when the turn under this bar was said' + (rowCardHere?.atMs ? ', in your time zone' : '')"></span>
                  <span x-show="rowCardSummary?.lines" class="font-mono text-xs text-base-content/40"
                        x-text="rowCardSummary?.lines"
                        data-title-tip="lines added and removed across these files"></span>
                  <button x-show="rowCard.kind === 'files' && rowCardList.length"
                          @click.stop="openCardFileDeck()"
                          class="shrink-0 p-0.5 -my-1 text-primary/70 hover:text-primary transition-colors cursor-pointer"
                          :data-title-tip="'Read ' + (rowCard.cls === 'added' ? 'new' : rowCard.cls === 'missing' ? 'missing' : 'changed') + ' files in swipe deck'">
                    <i class="ph ph-cards-three text-sm"></i>
                  </button>
                  </div>

                  <!-- ── THE SESSION'S OWN TIMELINE ────────────────────────
                       One tick an exchange, placed by WHEN it happened across
                       the session's span rather than evenly, so the rail draws
                       the shape of the conversation: a burst reads as a
                       cluster, an hour away as a gap, and the long tail of a
                       session that ran overnight reads as one.

                       The vocabulary is the State view's pulse rail, down to
                       the rule sitting at the vertical middle with the ticks
                       straddling it and the resolved mark drawn full strength.
                       Same problem, so the same answer: a dense row of marks
                       needs one of them saying which is being described.

                       A CUT FRONT DRAWS ITSELF. The span is the session's, so
                       the opening ask sits at 0 and the kept turns start
                       wherever they start; the empty stretch between them is
                       the middle the card does not hold, which the note above
                       the first turn states in words.

                       AND IT IS A CONTROL. Tapping the rail scrolls to the
                       nearest exchange, which is the one gesture that crosses
                       sixty turns; that is why the whole strip carries the
                       pointer and the padding, rather than each 1px tick. -->
                  <div x-show="rowCard.kind === 'prose' && (rowCard.ticks || []).length > 1" x-cloak
                       class="flex items-center gap-1.5 px-3 pb-1.5 -mt-1">
                    <span class="shrink-0 font-mono text-[9px] tabular-nums text-base-content/30"
                          x-text="spanLabel('a')"></span>
                    <!-- touch-none, or the drag belongs to the scroller behind
                         it and the rail gets one frame before the page takes
                         over. h-4 rather than the rail's own 12px, so the strip
                         a finger has to find is the row and not the hairline. -->
                    <div class="relative h-4 flex-1 cursor-pointer touch-none"
                         @pointerdown="railDown($event)" @pointermove="railMove($event)"
                         @pointerup="railUp($event)" @pointercancel="railUp($event)"
                         data-title-tip="the session, start to end. Tap or drag to move through it.">
                      <div class="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20"></div>
                      <template x-for="(t, i) in (rowCard.ticks || [])" :key="i">
                        <div class="absolute top-1/2 -translate-y-1/2 w-px h-2 bg-base-content/30"
                             :style="'left:' + t.pct + '%'"></div>
                      </template>
                      <!-- Full strength, wider and taller than a tick, so a
                           cluster still says which mark the header is naming. -->
                      <div x-show="rowCardHere" class="absolute top-1/2 w-[3px] h-3 -translate-y-1/2 -translate-x-px rounded-full bg-primary"
                           :style="'left:' + (rowCardHere?.pct || 0) + '%'"></div>
                    </div>
                    <span class="shrink-0 font-mono text-[9px] tabular-nums text-base-content/30"
                          x-text="spanLabel('b')"></span>
                  </div>
                </div>

                <!-- ── The prose body ────────────────────────────────────
                     The session's opening ask, then what it concluded. The row
                     shows the first and truncates it; this shows both whole,
                     which is the pairing the row was making with a title
                     attribute and could not render: a native tooltip has no
                     type, no scroll, and no way onto a phone.

                     The ask is quiet and the reply is not, because the reply is
                     what the reader opened this for; the ask is context for it
                     and is already on the row above. whitespace-pre-line so a
                     reply written in paragraphs arrives as paragraphs, which is
                     most of what makes this readable rather than a wall. -->
                <template x-if="rowCard.kind === 'prose'">
                  <!-- ── The transcript ─────────────────────────────────────
                       Built by chatRender.message, which is the function the
                       swipe deck renders every turn with. Not a lookalike: the
                       same role chrome (icon, mono label, clock), the same
                       coloured left edge per role, the same markdown with
                       fenced blocks promoted to artifacts, and a user turn in
                       monospace because that is how it was typed.

                       This replaced a hand-built body that approximated the
                       deck and got it awkwardly wrong: a truncated ask on a
                       rule, prose through the guide renderer, and no times at
                       all. The lesson is the one the estate keeps relearning:
                       when a reading surface already exists, mount IT.

                       Imperative rather than templated, because the renderer
                       returns elements. x-effect re-runs it whenever the card
                       changes, which is what an Alpine binding would have done
                       for markup. -->
                  <div class="px-3 py-2.5">
                    <div x-ref="replyBody" class="flex flex-col"
                         x-effect="rowCard.kind === 'prose' && mountReplyCard(rowCard)"></div>
                    <!-- The empty case, and the two prose cards are empty for
                         different reasons, so the card carries its own line
                         and this keeps the reply card's as the default. -->
                    <p x-show="rowCard.pending" class="text-[10px] text-base-content/40 leading-snug mt-2"
                       x-text="rowCard.pendingNote || 'This record holds no reply.'"></p>
                  </div>
                </template>

                <!-- ── The list body ──────────────────────────
                     Label and count, biggest first, exactly as the record
                     stored them. No fetch and no loading state: what a title
                     was hiding was never remote, only small. -->
                <template x-if="rowCard.kind === 'list'">
                  <div class="flex flex-col py-1">
                    <template x-for="(r, i) in rowCard.rows" :key="i">
                      <div class="flex items-baseline gap-2 px-3 py-1">
                        <span class="min-w-0 flex-1 truncate text-xs text-base-content/80"
                              :class="r.mono ? 'font-mono' : ''" x-text="r.label" :data-title-tip="r.label"></span>
                        <span class="shrink-0 font-mono tabular-nums text-xs text-base-content/50"
                              x-text="r.n.toLocaleString()"></span>
                      </div>
                    </template>
                    <p x-show="rowCard.note" class="px-3 pt-1.5 pb-1 text-[10px] text-base-content/40"
                       x-text="rowCard.note"></p>
                  </div>
                </template>

                <!-- ── The headlines body: a topic's card ──────────────────
                     Gemini's headline for each turn in the topic, numbered by
                     turn as the session page's Gemini panel numbers them. ONE
                     LINE A TURN, truncating rather than wrapping, at 13px
                     with tight rows: the owner asked for a compact list
                     (2026-10-28), and the width (REPLY_CARD_W) is what keeps
                     the truncation rare. No title-tip on a cut row; the full
                     summaries are one tap away, on the route below. A return
                     to the topic after other work opens with a rule. Below
                     them, how the topic ended and that route: the session at
                     this topic, where the summaries sit beside the turns. -->
                <template x-if="rowCard.kind === 'headlines'">
                  <div class="flex flex-col">
                    <div x-show="rowCard.loading" class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                      <span class="loading loading-spinner loading-xs"></span>reading Gemini's headlines…</div>
                    <ol x-show="(rowCard.rows || []).length" class="flex flex-col py-1.5">
                      <template x-for="t in (rowCard.rows || [])" :key="t.n">
                        <li class="flex items-baseline gap-2 px-3 py-0.5 text-[13px] leading-5"
                            :class="t.gap && 'border-t border-base-200 mt-1 pt-1'">
                          <span class="w-5 shrink-0 text-right font-mono text-xs tabular-nums text-base-content/40" x-text="t.n"></span>
                          <span class="min-w-0 flex-1 truncate"
                                :class="t.text ? 'text-base-content/85' : 'italic text-base-content/50'"
                                x-text="t.text || 'not summarized'"></span>
                        </li>
                      </template>
                    </ol>
                    <p x-show="rowCard.note" class="px-3 py-2 text-xs text-base-content/50" x-text="rowCard.note"></p>
                    <div class="flex flex-col gap-1 px-3 py-2 border-t border-base-200 text-xs">
                      <p x-show="rowCard.state" class="line-clamp-2 leading-snug text-base-content/70" x-text="rowCard.state"></p>
                      <div class="flex items-baseline gap-2">
                        <span class="min-w-0 flex-1 truncate text-base-content/50" x-text="rowCard.meta"></span>
                        <button type="button" @click.stop="openCardTopic()"
                                class="shrink-0 link link-hover text-primary">Open at this topic</button>
                      </div>
                    </div>
                  </div>
                </template>

                <!-- ── The commits body ────────────────────────────────────
                     A list, not a diff: sha, subject, when, who. Every entry
                     opens its commit on GitHub.

                     Neither side costs a call. The branch's own commits are the
                     compare's, which the file cards already fetch; the default
                     branch's are the newest the crawl stores per repo, which it
                     has always fetched for its own moved-or-not gate and never
                     read for anything else. That is the whole reason both arrows
                     could become cards at once rather than one now and one when
                     someone paid for it. -->
                <template x-if="rowCard.kind === 'commits'">
                  <div class="flex flex-col py-1">
                    <div x-show="rowCardMine?.loading && rowCard.cls === 'ahead'"
                         class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                      <span class="loading loading-spinner loading-xs"></span>reading the compare…</div>
                    <div x-show="rowCardCommits === null" class="px-3 py-2 text-xs text-warning">
                      This branch forked before the
                      <span x-text="mainCommits(rowCard.repo).length"></span> newest commits the crawl keeps,
                      so the list is not here. The count is right.
                    </div>
                    <template x-for="c in (rowCardCommits || [])" :key="c.sha">
                      <a :href="commitUrl(rowCard.repo, c.sha)" target="_blank" rel="noopener"
                         class="flex flex-col gap-0.5 px-3 py-1 hover:bg-base-200 transition-colors">
                        <span class="flex items-baseline gap-2">
                          <span class="min-w-0 flex-1 truncate text-xs text-base-content/80"
                                x-text="c.msg" :data-title-tip="c.msg"></span>
                          <span class="shrink-0 font-mono text-[10px] text-base-content/30"
                                x-text="c.sha.slice(0, 7)"></span>
                        </span>
                        <span class="flex items-baseline gap-2 text-[10px] text-base-content/40">
                          <span x-text="window.GH.agoShort(c.date)"></span>
                          <span x-show="c.author" class="truncate" x-text="c.author"></span>
                        </span>
                      </a>
                    </template>
                    <p x-show="rowCardCommitGap" class="px-3 py-1 text-[10px] text-base-content/40">
                      <span x-text="rowCardCommitGap"></span> more, past what <span x-text="rowCard.cls === 'ahead' ? 'GitHub lists' : 'the crawl keeps'"></span>.
                    </p>
                  </div>
                </template>

                <div x-show="(rowCard.kind === 'files' || rowCard.kind === 'commits') && rowCardMine?.noBase"
                     class="px-3 py-2 text-xs text-warning">
                  No merge base with <span class="font-mono" x-text="rowCard.base"></span>,
                  so there is no diff to list here.</div>
                <div x-show="(rowCard.kind === 'files' || rowCard.kind === 'commits') && rowCardMine?.error"
                     class="px-3 py-2 text-xs text-warning" x-text="rowCardMine?.error"></div>

                <!-- What the missing class means, said once where it is read. The other
                     two name themselves; this one is a verdict, and a card
                     listing files under a bare word nobody defined is the
                     tooltip problem again in a nicer box. -->
                <p x-show="rowCard.kind === 'files' && rowCard.cls === 'missing'"
                   class="px-3 py-2 border-b border-base-200 text-xs text-base-content/60">
                  On this branch and not on <span class="font-mono" x-text="rowCard.base"></span>,
                  at this path or as these bytes. Deleting the branch loses them.
                </p>

                <!-- The shape, and the one band that needs no network. Absent
                     rather than empty on a cache written before the digest
                     existed, since a row of nothing reads as a failure. -->
                <div x-show="rowCard.kind === 'files' && (rowCardShape.exts.length || rowCardShape.dirs.length)"
                     class="px-3 py-2 flex flex-col gap-1.5 border-b border-base-200 text-xs">
                  <div class="flex flex-wrap gap-x-3 gap-y-1">
                    <template x-for="pair in rowCardShape.exts" :key="'e' + pair[0]">
                      <span class="flex items-baseline gap-1">
                        <span class="font-mono text-base-content/70" x-text="pair[0]"></span>
                        <span class="font-mono tabular-nums text-base-content/30" x-text="pair[1]"></span></span>
                    </template>
                  </div>
                  <div class="flex flex-wrap gap-x-3 gap-y-1">
                    <template x-for="pair in rowCardShape.dirs" :key="'d' + pair[0]">
                      <span class="flex items-center gap-1">
                        <i class="ph ph-folder-simple text-sm text-base-content/20"></i>
                        <span class="text-base-content/70" x-text="pair[0]"></span>
                        <span class="font-mono tabular-nums text-base-content/30" x-text="pair[1]"></span></span>
                    </template>
                  </div>
                </div>

                <div x-show="rowCard.kind === 'files'" class="flex flex-col py-1">
                  <div x-show="rowCardMine?.loading"
                       class="flex items-center gap-2 px-3 py-3 text-xs text-base-content/50">
                    <span class="loading loading-spinner loading-xs"></span>reading the diff…</div>
                  <!-- A row OPENS, rather than only linking out. The compare
                       embeds the unified diff beside the file list, so the card
                       is already holding every patch it can show and expanding
                       one asks nobody for anything. That is the whole reason
                       this can encroach on the branch detail at all: the detail
                       fetches per file, and this fetched them all at once
                       without meaning to.

                       The GitHub link keeps its own small target at the row's
                       end, so opening a diff in place did not cost the route
                       out to the file. -->
                  <template x-for="f in rowCardList" :key="f.path">
                    <div class="flex flex-col">
                      <div class="flex items-baseline gap-2 px-3 py-1 hover:bg-base-200 transition-colors"
                           :class="rowCardOpen === f.path && 'bg-base-200'">
                        <button @click="toggleRowCardPatch(f.path)" :disabled="!f.patch"
                                :data-title-tip="f.patch ? f.path + (f.prev ? ' (was ' + f.prev + ')' : '')
                                                : f.path + ' (no diff in this response)'"
                                class="min-w-0 flex-1 flex items-baseline gap-1 text-left truncate text-xs
                                       disabled:cursor-default">
                          <i class="ph text-xs shrink-0 self-center text-base-content/30"
                             :class="!f.patch ? 'ph-dot' : rowCardOpen === f.path ? 'ph-caret-down' : 'ph-caret-right'"></i>
                          <span class="min-w-0 truncate">
                            <span class="font-mono text-base-content/40" x-text="rowCardDir(f.path)"></span><span
                              class="font-mono text-base-content/80" x-text="rowCardName(f.path)"></span></span>
                        </button>
                        <span x-show="f.additions" class="shrink-0 font-mono text-[11px] tabular-nums text-success"
                              x-text="'+' + f.additions"></span>
                        <span x-show="f.deletions" class="shrink-0 font-mono text-[11px] tabular-nums text-error"
                              x-text="'-' + f.deletions"></span>
                        <a :href="fileBlobUrl(rowCard.repo, rowCard.name, f.path)" target="_blank" rel="noopener"
                           :data-title-tip="'Open ' + f.path + ' on GitHub'"
                           class="shrink-0 self-center text-base-content/20 hover:text-primary transition-colors">
                          <i class="ph ph-arrow-square-out text-xs"></i></a>
                      </div>
                      <template x-if="rowCardOpen === f.path && f.patch">
                        <div class="border-y border-base-200 bg-base-200/40">
                          <pre class="text-[10px] leading-[1.35] font-mono m-0 px-2 py-1 overflow-x-auto
                                      whitespace-pre"><template x-for="(l, i) in patchLines(f.patch)" :key="i"><span
                            class="block px-1 rounded-sm" :class="l.cls" x-text="l.t"></span></template></pre>
                          <p x-show="patchOverflow(f.patch)" class="px-3 py-1 text-[10px] text-base-content/40">
                            <span x-text="patchOverflow(f.patch)"></span> more lines, not shown. Open the file on GitHub for the rest.
                          </p>
                        </div>
                      </template>
                    </div>
                  </template>
                </div>

                <!-- ── The renderable pages ──────────────────────────────── -->
                <div x-show="rowCard.kind === 'renders'" class="flex flex-col py-1">
                  <template x-for="p in (rowCard.pages || [])" :key="p.addr">
                    <a :href="p.url" target="_blank" rel="noopener"
                       :data-title-tip="p.title"
                       class="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-base-200 transition-colors group">
                      <span class="min-w-0 truncate text-xs font-mono">
                        <span x-show="!p.view && rowCardDir(p.path)" class="text-base-content/40" x-text="rowCardDir(p.path)"></span>
                        <span class="text-base-content/80 group-hover:text-primary font-medium" x-text="p.view || rowCardName(p.path) || p.label"></span>
                        <span x-show="p.view" class="text-[11px] text-base-content/40" x-text="' in ' + rowCardName(p.path)"></span>
                      </span>
                      <i class="ph ph-arrow-square-out text-xs text-base-content/30 group-hover:text-primary shrink-0"></i>
                    </a>
                  </template>
                </div>

                <button x-show="rowCard.kind === 'renders'" @click="openFileCardBranch()"
                        class="flex items-center gap-1.5 px-3 py-2 border-t border-base-200 text-xs
                               text-base-content/60 hover:bg-base-200 hover:text-primary transition-colors sticky bottom-0 bg-base-100">
                  <i class="ph ph-cards-three text-sm"></i>Open the branch detail
                </button>

                <div x-show="rowCard.kind === 'files'"
                     class="flex items-center justify-between border-t border-base-200 px-3 py-2 text-xs sticky bottom-0 bg-base-100">
                  <button @click="openCardFileDeck()"
                          class="flex items-center gap-1.5 text-primary hover:underline underline-offset-2 transition-colors cursor-pointer">
                    <i class="ph ph-cards-three text-sm"></i>
                    <span x-text="'Read ' + (rowCard.cls === 'added' ? 'new' : rowCard.cls === 'missing' ? 'missing' : 'changed') + ' files in deck'"></span>
                  </button>
                  <button @click="openFileCardBranch()"
                          :data-title-tip="'Open full branch detail for ' + rowCard.name"
                          class="flex items-center gap-1 text-base-content/40 hover:text-base-content/80 transition-colors cursor-pointer">
                    <span>branch detail</span>
                    <i class="ph ph-arrow-square-out text-xs"></i>
                  </button>
                </div>
                <a x-show="rowCard.kind === 'commits'" target="_blank" rel="noopener"
                   :href="commitsUrl(rowCard.repo, rowCard.cls === 'ahead' ? rowCard.name : rowCard.base)"
                   class="flex items-center gap-1.5 px-3 py-2 border-t border-base-200 text-xs
                          text-base-content/60 hover:bg-base-200 hover:text-primary transition-colors sticky bottom-0 bg-base-100">
                  <i class="ph ph-git-commit text-sm shrink-0"></i><span class="shrink-0">All commits on</span>
                  <span class="min-w-0 truncate font-mono"
                        x-text="rowCard.cls === 'ahead' ? rowCard.name : rowCard.base"></span>
                  <i class="ph ph-arrow-square-out text-xs opacity-40 shrink-0"></i>
                </a>
              </div>
            </template>
          </div>`,
    };
  },
};
