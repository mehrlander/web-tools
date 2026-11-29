// session-export.js — a session as a list of exchanges, plus the pure function
// that turns any part of one into markdown.
//
// ── The picker that was here, and the button that briefly replaced it ──────
//
// Until 2026-09-06 this file ran a selection MODE over the list: a "Pick all /
// Clear" bar pinned above the rows, a pick control on every row, and an export
// bar carrying seven render toggles, an Options panel, a Preview panel, a size
// readout, Download and Copy. It went through three designs in a week and the
// reported objection never moved: it was hard to make sense of and it cost the
// top of the screen for something nobody reached for.
//
// It was replaced by one copy button per row, and that lasted a single commit.
// The same objection arrived one size smaller: a control on every line of a
// 36-line list, offering an action whose payload is invisible until after the
// tap, for a thing a reader would not do from a list they came to read. Both
// removals are the same finding. The mode was too much machinery for the job;
// the button was too much presence for the job.
//
// So the list has no copy control at all. The two things a reader does from a
// row are open its panel and enter the deck, and those are its two controls.
//
// ── What is left, and what has no caller ──────────────────────────────────
//
// `markdown()` is the pure half and it survives both removals: give it a record
// and a set of turn indices and it returns the excerpt, header block and all.
// Nothing in the estate calls it. `index()` is the kit's only entry point that
// anything reaches, from alpineComponents/session-brief.js.
//
// That is stated rather than left to be discovered. Whether the estate should
// be able to carry a session excerpt anywhere is a live question and a separate
// one from whether this list is the place to offer it; the answer to the second
// is no, and the first has not been asked. Deleting the pure half would also
// make this file's NAME wrong, since what would remain is the outline.
//
// Framework-free and DOM-rendering, loaded via gh.load after session-render.js
// (which it reads) and swipe-deck.js (whose `h` and overlay idiom it borrows).
//
//   sessionExport.model(record)               -> {cards, flat, cardOf, cardStart}
//   sessionExport.markdown(record, sel, opts) -> string     pure; sel = Set|array|null
//
// ── What the output says about itself ─────────────────────────────────────
//
// A record is a bounded capture, not a transcript: prompts are stored to 400
// characters, prose to 8 KB a turn, result bodies to 1 or 2 KB, and receipts
// and Reads are dropped by policy. An excerpt pasted into another session
// carries none of that context, and a reader there has no way to tell a quiet
// turn from an elided one. So the header block is not decoration: it names the
// record, states the bound, and (with `caveats`, the default) carries the
// record's own capture gaps. Turning it off is available and is a choice the
// caller makes, not a default that quietly ships a partial record as a whole
// one.
//
// ── Why detail is separate from selection ──────────────────────────────────
//
// Which turns to take and how much of each are different questions, and the
// second is where the size actually is: on the session that built this, tool
// result bodies were 78% of the bytes. The first three flags say which roles a
// caller wants and the rest govern how much of each renders, which is why
// bodies default off and arguments default on: a Bash turn with no command in
// it says nothing at all. The split is not cosmetic, and it is the caller's to
// operate: emit() gives a tool turn a heading whatever the render flags say,
// falling back to "(call only)", so a card holding 34 Bash calls cannot be
// reduced to its ask by rendering alone. Something has to drop the turn, and
// that something is the SELECTION the caller passes.
(() => {
  const SR = () => {
    if (!window.sessionRender) throw new Error('session-export: load session-render.js first');
    return window.sessionRender;
  };
  const h = (...a) => {
    if (!window.swipeDeck) throw new Error('session-export: load swipe-deck.js first');
    return window.swipeDeck.h(...a);
  };

  const ROLE = {
    user: { label: 'You', cls: 'text-primary' },
    assistant: { label: 'Claude', cls: 'text-secondary' },
    tool: { label: 'Tool', cls: 'text-base-content/60' },
    meta: { label: 'Note', cls: 'text-warning' },
  };

  // `asks`, `replies` and `args` decide WHICH turns of an open card are in;
  // `bodies`, `stamps`, `head` and `caveats` decide how much of them renders.
  // The split is not cosmetic: emit() gives a tool turn a heading whatever the
  // render flags say, falling back to "(call only)", so a card holding 34 Bash
  // calls cannot be reduced to its ask by rendering alone. Something has to
  // drop the turn, and that is what the first three do.
  const DEFAULTS = { asks: true, replies: true, args: true,
                     bodies: false, stamps: true, head: true, caveats: true };

  // ── The list ───────────────────────────────────────────────────────────────
  // Indices are positions in `flat`, which is the cards flattened. Deriving the
  // flat list FROM the cards rather than from turns() directly is what keeps a
  // turn index and a card index talking about the same sequence: groups() folds
  // a leading meta note into the first card, so the two orders are equal today
  // and there is no reason to depend on that.
  function model(record) {
    if (record && Object.hasOwn(record, 'evidence_encoding'))
      throw new Error('Open the complete session record before exporting its detailed activity.');
    const sr = SR();
    const cards = sr.groups(sr.turns(record));
    const flat = [], cardOf = [], cardStart = [];
    cards.forEach((c, ci) => {
      cardStart.push(flat.length);
      c.forEach(t => { cardOf.push(ci); flat.push(t); });
    });
    return { cards, flat, cardOf, cardStart };
  }

  const asSet = sel => sel == null ? null : (sel instanceof Set ? sel : new Set(sel));

  // A turn's own heading. The tool label already carries the tool name and its
  // failure mark, so it wins over the role word; nothing else has one.
  const heading = t => t.label || ROLE[t.role]?.label || t.role;

  function emit(t, o) {
    const parts = ['**' + heading(t) + '**' + (o.stamps && t.ts ? '  ·  ' + t.ts : '')];
    if (t.role === 'tool') {
      if (o.args && t.parts?.arg) parts.push(t.parts.arg);
      if (o.bodies && t.parts?.body) parts.push(t.parts.body);
      if (!o.args && !o.bodies) parts.push('*(call only)*');
    } else if (t.md) {
      parts.push(t.md);
    }
    return parts.join('\n\n');
  }

  // The record's own capture gaps, as session-render states them. Read off the
  // rendered note rather than recomputed, so the exporter cannot drift into a
  // second, kinder account of what is missing.
  const gapsOf = m =>
    m.flat.find(t => t.role === 'meta' && (t.capture || /does not hold/i.test(t.label || '')))?.md || '';

  function headBlock(record, m, chosen, o) {
    const sr = SR();
    const d = sr.describe(record);
    const cards = new Set(chosen.map(i => m.cardOf[i]));
    const whole = chosen.length === m.flat.length;
    const local = /^local-conversation\/\d+$/.test(record.format || '');
    const lines = ['# ' + d.title];
    if (d.subtitle) lines.push('_' + d.subtitle + '_');

    const scope = whole
      ? `${local ? 'All rendered turns' : 'The whole record'}: ${m.flat.length} turns across ${m.cards.length} cards.`
      : `Excerpt: ${chosen.length} of ${m.flat.length} turns, from ${cards.size} of ${m.cards.length} cards`
        + (cards.size <= 6 ? ' (' + [...cards].sort((a, b) => a - b).map(i => i + 1).join(', ') + ').' : '.');
    // The omission line is claimed only when something was actually omitted: an
    // excerpt of nothing but prose has no bodies to leave out, and saying so
    // would describe a decision that did not apply to it.
    const hasCalls = chosen.some(i => m.flat[i].role === 'tool');
    const bound = (local
      ? 'This text export contains the rendered conversation and tool projections. See the record\'s capture coverage for source limitations.'
      : (record.schema || 1) >= 16
        ? 'This excerpt reads a captured session record. Media bytes and redundant harness copies are omitted from the record.'
        : 'This is a captured session record, not a full transcript: prompts, prose and '
          + 'result bodies are stored under caps, and some results are dropped by policy.')
      + (hasCalls && !o.bodies ? ' Tool result bodies are omitted from this excerpt.' : '');
    lines.push(scope + ' ' + bound);
    if (record.agent_session) lines.push('Session: ' + record.agent_session);

    if (o.caveats) {
      const g = gapsOf(m);
      if (g) lines.push((/^local-conversation\/\d+$/.test(record.format || '')
        ? '**Capture coverage**' : '**What this record does not hold**') + '\n\n' + g);
    }
    return lines.join('\n\n');
  }

  // Pure: the whole point of the picker, minus the picker. `sel` of null means
  // every turn, so a caller wanting the plain "copy the session" has one call.
  function markdown(record, sel, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    const m = opts.model || model(record);
    const set = asSet(sel);
    const chosen = m.flat.map((_, i) => i).filter(i => !set || set.has(i));
    if (!chosen.length) return '';

    const out = [];
    if (o.head) out.push(headBlock(record, m, chosen, o));
    // A rule marks a GAP, not a card boundary. The reader on the other end
    // needs to know where turns were dropped, so two consecutive turns run on
    // even across a card break, and a jump gets a rule even inside one card.
    // The earlier version ruled on every card change, which put a horizontal
    // line between every pair of turns in an asks-and-prose excerpt: each of
    // those turns starts its own card, so the mark that was supposed to mean
    // "something is missing here" appeared where nothing was.
    let prev = -1;
    for (const i of chosen) {
      if (prev !== -1 && i !== prev + 1) out.push('---');
      else if (prev === -1 && o.head) out.push('---');
      out.push(emit(m.flat[i], o));
      prev = i;
    }
    return out.join('\n\n') + '\n';
  }

  // ── The overview ───────────────────────────────────────────────────────────
  // One row per card, titled by sessionRender.outline, and the same rows are
  // where an exchange is carried out. That is one surface doing two jobs on
  // purpose: both are "read the shape of this session as a list," and running
  // them apart meant the reader chose turns from a list of previews with no
  // titles while the titles lived nowhere at all.
  //
  // Nothing is selected and nothing is copied, so there is no state to draw, no
  // bar to appear and nothing to clear. The list reads as an outline, which is
  // all it now is.

  // A title derived from tool calls rather than from prose is a weaker claim,
  // so it is styled as one. The reader can tell at a glance which rows the
  // session actually narrated and which are the renderer's best effort.
  const TITLE_CLS = {
    'lead-sentence': 'text-base-content',
    'tool-calls': 'text-base-content/50 italic',
    'lead-short': 'text-base-content/50 italic',
    none: 'text-base-content/40 italic',
  };

  // Role, said rather than colour-coded, and coloured only on the word itself.
  //
  // Three treatments were tried. A blue dot against a purple dot asked the
  // reader to learn a legend printed nowhere. An accent border plus a tint on
  // the user rows made the asks scannable and read as a stray outline down the
  // left of the list, which is worse than the problem it solved: a border is
  // chrome, and chrome has to earn its weight against a row it is not part of.
  //
  // What is left is the word, in Claude's own clay for Claude. That is the
  // same #d97757 as the estate's session logomark, so the colour already means
  // "Claude" everywhere else a reader has seen it and needs no key here. The
  // ask keeps the primary, and its title carries a little more weight, which
  // is enough to find the asks while scanning without drawing a single line.
  const CLAY = '#d97757';
  const ROLE_WORD = { user: 'You', assistant: 'Claude', tool: 'Tool', meta: 'Note' };

  // ── What the left edge marks, and what it stopped marking ────────────────
  //
  // A guideline down each card keyed on `kind` until 2026-09-02: blue down the
  // asks, clay down the replies, nothing beside the work. Three things made
  // that wrong, and the row is two of them. Every row now shows a blue ask and
  // a clay reply, so the rule marked a SUBSET of them in the same two colours
  // for a different distinction; and the fact it encoded was `calls === 0`,
  // which the row prints in words as the tool tally. The third is that its blue
  // was a lie, since `ask` does not mean "you asked", it means the record kept
  // a prompt with no reply beside it, which is a capture gap.
  //
  // Nothing runs down the edge now. The conventions' CLOSING STATE took its
  // place and then left it, since a state is the reply's claim and belongs on
  // the reply's line; it is a third row of the exchange, drawn in the card loop
  // below, and that block carries the argument and the two readings tried
  // before it.
  const ROLE_CLS = {
    user: 'text-primary', assistant: '',
    tool: 'text-base-content/40', meta: 'text-warning',
  };

  // The row's gutter glyph, and it is chat-render's ROLES table read down one
  // column: the same icon per role and the same two tints, primary for the ask
  // and clay for the reply. The other roles stay neutral, which that kit
  // measured rather than assumed: this theme's `warning` and `info` sit near
  // 88% lightness, fine as a 2px rail and unreadable as an 11px glyph on white.
  const ROLE_ICON = {
    user: 'ph-user', assistant: 'ph-sparkle', system: 'ph-gear',
    tool: 'ph-wrench', meta: 'ph-note',
  };
  const ROLE_TINT = { user: 'var(--color-primary, currentColor)', assistant: CLAY };

  // `mt` is optical, not structural: the glyph hangs beside a line of text and
  // has to sit on its baseline, and the ask runs a size larger than the reply.
  function leadIcon(role, mt) {
    const el = h('i', { class: 'ph ' + (ROLE_ICON[role] || ROLE_ICON.meta) + ' text-[11px] leading-none '
      + mt + (ROLE_TINT[role] ? ' opacity-80' : ' opacity-40') });
    if (ROLE_TINT[role]) el.style.color = ROLE_TINT[role];
    return el;
  }

  // ── One line of markdown, reduced for a row and still emphasised ──────────
  //
  // readAloud.speechText is the estate's one markdown-to-prose pass, and it
  // takes `**` off along with the fences, the link targets and the emoji. That
  // is right for a voice and wrong for a row: what an author set bold is the
  // half a reader scans for, and both of this row's reduced lines open on one
  // ("Ready to continue.", "A term that names an intention instead of a
  // form."). Reported from the phone on 2026-09-02, on the state line.
  //
  // So the runs are split on emphasis FIRST and reduced one at a time, which
  // keeps every bold span rather than only a leading one. speechText trims, so
  // the whitespace at each boundary is carried across by hand: without it
  // "Merged." and "It shipped." arrive as one word. A run that reduces to
  // nothing is dropped, so a line of pure emphasis cannot leave an empty span.
  function richLine(md, cls) {
    const el = h('span', { class: cls });
    const reduce = (t) => (window.readAloud?.speechText?.(t) || t || '').replace(/\s+/g, ' ').trim();
    const src = String(md || '');
    const runs = [];
    const re = /\*\*(.+?)\*\*/g;
    let last = 0, m;
    while ((m = re.exec(src))) {
      if (m.index > last) runs.push({ raw: src.slice(last, m.index), bold: false });
      runs.push({ raw: m[1], bold: true });
      last = m.index + m[0].length;
    }
    if (last < src.length) runs.push({ raw: src.slice(last), bold: false });
    let prev = '';
    for (const r of runs) {
      const t = reduce(r.raw);
      if (!t) continue;
      // EITHER SIDE OF THE BOUNDARY, because emphasis puts the space on the
      // outside: `Yes. **A term…**` splits into a run ending in a space and a
      // bold run whose raw text is the inner slice and starts with a letter.
      // Testing only the incoming run gave "Yes.A term that names".
      if (el.childNodes.length && (/^\s/.test(r.raw) || /\s$/.test(prev))) el.append(' ');
      el.append(r.bold ? h('span', { class: 'font-semibold text-base-content/80' }, t) : t);
      prev = r.raw;
    }
    return el;
  }

  // A role label. Clay is not a Tailwind token, so `assistant` takes it inline;
  // everything else rides a class.
  function roleTag(role, size = 'text-[13px]') {
    const el = h('span', { class: size + ' font-medium ' + (ROLE_CLS[role] ?? ROLE_CLS.tool) },
      ROLE_WORD[role] || ROLE_WORD.meta);
    if (role === 'assistant') el.style.color = CLAY;
    return el;
  }

  /**
   * The overview, as an element the caller mounts wherever it likes.
   *   opts.onOpen(i)   tapping a card's title or its deck glyph; omit and
   *                    neither is a link
   *   opts.agenda      the session's topic stretches, drawn as section headers
   *   opts.notes       Gemini's turn summaries, { [ask.at]: {summary, headline} },
   *                    drawn as one more line on each row they name; a list
   *                    where turns share an instant, taken in row order
   *   plus the DEFAULTS flags, which govern what a copied card renders
   * Returns { el }.
   *
   * `opts.startCard` was here and is gone with the selection it opened: there
   * is nothing left for a card to be opened INTO. A host that wants to land a
   * reader on one card sends them to the deck, which is what `onOpen` is.
   */
  // ── Which stretch of the agenda each card belongs to ──────────────────────
  // The agenda is the follow-up's (web-tools-private sessions/topics/): the
  // session as stretches of user turns, each naming the topic it worked on,
  // joined onto the host's row by RepoSessionsCache.topicStretches. A card is
  // one exchange and opens on one user turn, so a card belongs to the last
  // stretch that began at or before its ask.
  //
  // BY INSTANT FIRST, BY COUNT WHEN THERE IS NO INSTANT. A format 4 stretch
  // carries `at`, the time its first turn was sent, which is the same string
  // the record's prompt carries and so cannot drift from the card it names.
  // A format 3 stretch has only a turn index; it is looked up in the record's
  // prompts, and where even that is missing the card's own count of asks
  // stands in. A card with no ask (the closing summary) stays with the stretch
  // before it. Pure, and returns -1 for every card when there is no agenda.
  function cardStretches(agenda, cards, record) {
    if (!Array.isArray(agenda) || !agenda.length) return (cards || []).map(() => -1);
    const ms = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };
    const prompts = record?.prompts || [];
    const starts = agenda.map(s => ms(s.at) || ms(prompts[s.start]?.at));
    let k = 0, asks = 0;
    return cards.map(turns => {
      const ask = (turns || []).find(t => t.role === 'user');
      if (!ask) return k;
      const at = ms(ask.at), u = asks++;
      for (let i = k; i < agenda.length; i++) {
        const begun = starts[i] && at ? starts[i] <= at : agenda[i].start <= u;
        if (begun) k = i;
      }
      return k;
    });
  }

  function index(record, opts = {}) {
    const m = model(record);
    const line = SR().outline(record);
    const o = { ...DEFAULTS, ...opts };

    const el = h('div', { class: 'flex h-full flex-col min-h-0' });

    // ── The peek panel, which replaced the expansion ──────────────────────
    //
    // The row expanded in place until 2026-09-02, and the expansion rendered
    // every assistant turn whole. That is not what was asked for ("expand the
    // truncated part but not expand the whole thing") and the overshoot is what
    // the last two rounds were patching: a card opened to nine screens, so it
    // grew a height cap, and the cap needed a ring to say which card it was.
    //
    // A panel under the line instead, and one per HALF: the ask has its own and
    // the reply has its own, because they are separate things to want and the
    // row now says so. Asked for as a tooltip; it cannot be one. kits/title-tip.js
    // draws its panel `pointer-events:none` on purpose and its own contract
    // draws the line here: the moment a tip's content needs a tap, which a
    // reply's links and code spans do, it is a panel-tip. So this is a panel, with
    // the reach a panel owes: focusable triggers, `aria-expanded`, Escape, and
    // a close button.
    //
    // ONE PANEL, MOVED. It is appended into whichever card owns the open half,
    // which is what lets `offsetTop` position it: the box is the positioned
    // ancestor, so the panel hangs under the line that was tapped and scrolls
    // with the list rather than needing a scroll listener to chase it.
    const peekBody = h('div', {});
    const peekTitle = h('span', { class: 'text-[11px] uppercase tracking-wide text-base-content/50' });
    const peekShut = h('button', {
      class: 'btn btn-ghost btn-xs btn-circle -mr-1 text-base-content/40',
      'aria-label': 'Close', 'data-title-tip': 'Close',
    }, h('i', { class: 'ph ph-x text-sm' }));
    const peek = h('div', {
      // A MEASURE, not the card's width. It spanned the whole card, so at 1280
      // the panel ran 1,230px and its 13px prose crossed 150 characters a line,
      // which is not what a popover is. 34rem is about 68 characters at that
      // size. `left` and `right` are both still set, so a narrow screen keeps
      // the full span and the cap simply does not bite; with both set and no
      // auto margins the box is over-constrained and hugs the left, which is
      // the card's own edge.
      // 26rem. It went to 14rem when the panel first held one comment instead of
      // an exchange, and came back the same day the chip became its trigger:
      // the reason to keep it short was that a panel could open on a hover
      // anywhere along a line, so its height was a cost paid on every pass of
      // the pointer. A chip is aimed at, so the height is only ever paid for
      // deliberately, and the panel's job is to hold the rest of the comment.
      class: 'hidden absolute left-2 right-2 z-30 max-w-[34rem] max-h-[min(60vh,26rem)] overflow-y-auto '
        + 'overscroll-contain scrollbar-thin rounded-xl border border-base-300 bg-base-100 '
        + 'px-3 pb-3 pt-2 shadow-xl',
      role: 'group',
    },
      h('div', { class: 'mb-1 flex items-center justify-between gap-2' }, peekTitle, peekShut),
      peekBody);
    // ── Hover on a fine pointer, tap on a coarse one ──────────────────────
    // Asked for on 2026-09-02: a reader running a mouse down the list wants the
    // half under it, not a click per row. The timings and the shape are
    // kits/title-tip.js's, deliberately: a dwell before opening so a pointer
    // crossing the row does not flash a panel at it, and a grace after leaving
    // so a wobble does not.
    //
    // THE GRACE IS ALSO WHAT LETS THE PANEL BE ENTERED, which is the one place
    // this parts from that kit. Its panel is `pointer-events:none`, so leaving
    // the trigger is the whole rule; this one scrolls and carries a close
    // button, so the rule is the full one from mechanics.md: close after
    // leaving BOTH. The panel clears the timer on the way in and re-arms it on
    // the way out, and the 220ms covers the gap between the two.
    //
    // Gated on `(hover: hover)` rather than on the pointer type of the event,
    // because a touch screen synthesises a hover on tap: without the gate the
    // dwell and the tap would both fire and the panel would open and toggle
    // itself shut.
    const HOVER_MS = 140, LEAVE_MS = 220;
    let hoverT = null, leaveT = null;
    const canHover = () => !window.matchMedia || window.matchMedia('(hover: hover)').matches;
    let peekAt = null;                      // { key, trigger }
    const shutPeek = () => {
      peek.classList.add('hidden');
      if (peekAt) {
        peekAt.trigger.setAttribute('aria-expanded', 'false');
        const rule = peek.parentElement?.querySelector(':scope > .pointer-events-none');
        if (rule) rule.style.opacity = '';       // hand it back to :hover
      }
      peek.remove();
      peekAt = null;
    };
    // A second tap on the same half closes it, which is what makes the trigger
    // a toggle rather than a one-way door.
    const showPeek = (key, trigger, host, label, fill) => {
      clearTimeout(leaveT);
      if (peekAt && peekAt.key === key) return shutPeek();
      shutPeek();
      peekTitle.textContent = label;
      peekBody.replaceChildren();
      fill(peekBody);
      host.append(peek);
      peek.style.top = (trigger.offsetTop + trigger.offsetHeight + 6) + 'px';
      peek.classList.remove('hidden');
      peek.scrollTop = 0;
      trigger.setAttribute('aria-expanded', 'true');
      const rule = host.querySelector(':scope > .pointer-events-none');
      if (rule) rule.style.opacity = '1';        // and it stays lit while open
      peekAt = { key, trigger };
    };
    peekShut.addEventListener('click', (e) => { e.stopPropagation(); shutPeek(); });
    const armLeave = () => { clearTimeout(leaveT); leaveT = setTimeout(shutPeek, LEAVE_MS); };
    // ── GATED ON A POINTER THAT CAN HOVER, like the trigger's pair below ─────
    // These two were not, and that is the whole of a reported defect: on a
    // touch screen, tapping INSIDE the panel closed it. Lifting a finger fires
    // pointerout with a null relatedTarget, `peek.contains(null)` is false, and
    // the leave timer ran, so the panel vanished 220ms after being touched.
    // Measured 2026-09-07 at 430x932 with hasTouch: open, still open at 50ms,
    // gone by 500.
    //
    // The trigger's own hover handlers already carry this gate, for the
    // adjacent reason stated there: a touch screen synthesises a hover on tap,
    // so ungated they would open and toggle shut in one gesture. Same cause,
    // two symptoms, and this half was missed.
    //
    // Dismissal on a coarse pointer is unaffected and is the whole set it ever
    // had: the close button, Escape, an outside pointerdown, or a second tap on
    // the row. None of those is a hover.
    peek.addEventListener('pointerover', () => { if (canHover()) clearTimeout(leaveT); });
    peek.addEventListener('pointerout', (e) => {
      if (!canHover()) return;
      if (!peek.contains(e.relatedTarget)) armLeave();
    });
    // Dismissal, hung on the component root rather than on `document`: this
    // index is mounted per swiper slide, so a document listener would outlive
    // every copy of it. Capture phase, since a trigger stops propagation.
    //
    // ── AND IT MUST NOT REACH THE OPEN PANEL'S OWN TRIGGER ───────────────────
    // This ran BEFORE the click that toggles, so a second tap on the row that
    // opened the panel shut it here, cleared `peekAt`, and then `showPeek` saw
    // no open panel and opened it again. Shut and reopened inside one gesture
    // reads as nothing happening, which is not what the toggle above promises.
    // Measured 2026-09-07 with hasTouch: tapping row 7 correctly MOVED the
    // panel there, and tapping row 2 twice left it on row 2 both times.
    //
    // It bites a mouse identically and is invisible there, because the hover
    // that opened the panel is still holding it open.
    //
    // Excluding the owning trigger leaves every other route exactly as it was:
    // another row shuts this panel and opens its own, and anywhere else in the
    // list just shuts.
    el.addEventListener('pointerdown', (e) => {
      if (peekAt && !peek.contains(e.target) && !peekAt.trigger.contains(e.target)) shutPeek();
    }, true);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && peekAt) shutPeek(); });

    // `role` and a tabindex rather than a real `button`. The reason was the
    // trigger being a CLAMPED LINE: Safari sizes a button from its unclipped
    // content, so the row stood at its full height with the text clipped inside
    // it, which this branch shipped once (snags:
    // safari-button-sizes-from-unclipped-content). The trigger is the chip now,
    // which is not clamped, so that hazard no longer reaches it. The mechanism
    // stayed because a chip wants exactly the same reach and a button buys
    // nothing more here.
    const asTrigger = (el, key, host, label, fill) => {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-expanded', 'false');
      el.classList.add('cursor-pointer');
      const go = (e) => { e.stopPropagation(); showPeek(key, el, host, label, fill); };
      el.addEventListener('click', go);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); }
      });
      el.addEventListener('pointerover', () => {
        if (!canHover()) return;
        clearTimeout(leaveT);
        if (peekAt && peekAt.key === key) return;
        clearTimeout(hoverT);
        hoverT = setTimeout(() => showPeek(key, el, host, label, fill), HOVER_MS);
      });
      el.addEventListener('pointerout', (e) => {
        if (!canHover()) return;
        clearTimeout(hoverT);
        if (!el.contains(e.relatedTarget)) armLeave();
      });
      // NO OPEN-ON-FOCUS, which the title-tip kit does have. Focus lands before
      // click, so a mouse tap would open on focus and then toggle itself shut
      // on the click a moment later. Enter and Space above are what a keyboard
      // uses, and they run the same toggle a finger does.
      return el;
    };

    // chat-render's own chip, so the two surfaces cannot draw the same mark two
    // ways. Resolved per call rather than held, the same shape SR() takes: the
    // load order is the host's business, and a host that never loaded
    // chat-render gets a row with no chip rather than a thrown list.
    const CR_CHIP = (n, tappable, title) => (window.chatRender?.moreChip
      ? window.chatRender.moreChip(n, tappable, title)
      : h('span', { class: 'inline whitespace-nowrap rounded px-1 bg-base-content/10'
                         + ' font-mono text-[9.5px] text-base-content/50 not-prose', title },
          '+' + n.toLocaleString() + ' chars'));

    // ── the card list ──
    const list = h('div', { class: 'flex flex-col' });
    // Every clamped line, with the chip that reports what its clamp hid. Filled
    // as the rows are built and walked once by measureChips below.
    const chips = [];

    // ── The chip, and what it reports ────────────────────────────────────
    // The row's two lines are clamped by CSS, not cut in the data, so unlike
    // the transcript card there is no dropped count to print: it is measured
    // off the rendered line (see measureChips below). The chip is chat-render's
    // own, exported for this, since a reader meets both marks within two taps.
    //
    // INSIDE THE LINE, and the line is CUT to make room for it. The chip was
    // placed absolutely in a reserved padding-right, which made it a column at
    // the right margin and, worse, shortened EVERY line of a two-line ask to
    // hold room for a chip that belongs on the last one. Reported 2026-09-08:
    // "it should be in line. It shouldn't block and act like its own column."
    //
    // So the text is truncated to what the clamp was going to show anyway, less
    // a little for the chip, and the chip follows it as ordinary inline
    // content. That also retires the circularity the gutter existed to break:
    // the count is no longer "what the clamp hides", which moves when the chip
    // takes space, but "what this line is not showing", which is exact by
    // construction whatever the digits are.
    //
    // The original children are kept so a re-measure can put them back: a reply
    // line carries bold runs from richLine, so the cut has to preserve
    // structure rather than reset textContent.
    const withChip = (el) => {
      const chip = CR_CHIP(0, false, 'Read the rest of this line');
      chip.hidden = true;
      chip.classList.add('not-prose');
      chips.push({ el, chip, orig: [...el.childNodes].map(n => n.cloneNode(true)) });
      return el;
    };
    // The row elements, in order, which is what the rail below reads to say
    // which card the reader is standing on and what it scrolls to on a tap.
    const boxes = [];
    // NO REPAINT PASS. There was one, an array of per-row closures run by
    // sync(), because "Pick all" changed twenty rows at once and a row could
    // not read the shared selection on its own schedule. With the selection
    // gone every row owns everything it draws, and nothing on a row changes
    // after its first paint.

    // ── THE AGENDA AS SECTIONS, one per stretch, each under its own header ──
    // Asked for on 2026-10-02: "the topics are used to group the discussion
    // turns as they are displayed, a header where it changes", and the header
    // sticks while its stretch is on screen. Sticky inside a SECTION rather than
    // inside the list, so each header leaves with its own cards and the next
    // one takes its place instead of stacking under it.
    //
    // It sticks under the rail. Framed, the rail sits outside the scroller and
    // the host publishes no chrome, so both numbers are 0 and the header holds
    // the top of the scroller. In flow the page scrolls, the rail is stuck
    // under the host's chrome, and --rail-h (set below, flow only) puts the
    // header under both.
    const agenda = Array.isArray(o.agenda) ? o.agenda.filter(x => x && x.topic) : [];
    const stretchOf = cardStretches(agenda, m.cards, record);
    const STICK = 'calc(var(--chrome-h,0px) + var(--rail-h,0px))';
    const sections = [];
    let into = list;
    const seenTopics = new Set();
    const topicHead = (st) => {
      const again = seenTopics.has(st.topic.toLowerCase());
      seenTopics.add(st.topic.toLowerCase());
      const range = st.end > st.start ? 'turns ' + (st.start + 1) + '\u2013' + (st.end + 1) : 'turn ' + (st.start + 1);
      const tip = [st.kind && ({ new: 'New work', improve: 'Improving something that existed',
                                 fix: 'A fix', explore: 'A question or investigation' })[st.kind],
                   again && 'The session comes back to this topic here',
                   st.state && 'Ended on: ' + st.state.line].filter(Boolean).join('. ');
      return h('div', {
        class: 'sticky z-10 flex items-baseline gap-2 border-b border-base-300 bg-base-100 px-3 '
          + (st.minor ? 'py-1 text-[12px] text-base-content/50' : 'py-1.5 text-[13px] font-semibold text-base-content/85'),
        style: 'top:' + STICK,
        'data-topic-head': '1',
        ...(tip ? { title: tip } : {}),
      },
        again ? h('span', { class: 'shrink-0 font-normal text-base-content/45' }, '\u21a9') : null,
        h('span', { class: 'min-w-0 grow line-clamp-2' }, st.topic),
        h('span', { class: 'shrink-0 font-mono text-[10px] font-normal tabular-nums text-base-content/40' }, range),
        st.state ? h('span', { class: 'shrink-0 text-[11px] font-normal' }, st.state.glyph) : null);
    };

    const notesSeen = {};
    line.forEach((card, ci) => {
      const turns = m.cards[ci];
      const k = stretchOf[ci];
      if (k >= 0 && (!sections.length || sections[sections.length - 1].k !== k)) {
        into = h('section', { style: 'scroll-margin-top:' + STICK, 'data-stretch': String(k) },
          topicHead(agenda[k]));
        sections.push({ k, el: into, ci });
        list.append(into);
      }

      // THE ROW IS THE ASK, clamped. It was `card.title`, one truncated line of
      // a sentence the titler picked, and expanding replaced it with a whole
      // rendered card: nothing on the surface, then everything. Asked for on
      // 2026-09-01, "expand the truncated part but not expand the whole thing,
      // so you see a little bit more on the surface."
      //
      // So the row carries the ask's own words at two lines closed and all of
      // them open, and the replies arrive under it. A card with no ask (the
      // capture note, the closing summary) keeps the titler's line, which is
      // the only text it has.
      const ask = turns.find(t => t.role === 'user');
      const lead = (ask?.md || '').trim() || card.title;

      const title = h('div', {
        // ONE TREATMENT FOR EVERY ASK, and it branches on whether the card HAS
        // one rather than on `kind`. It read `kind === 'work'` until
        // 2026-09-02, quiet for an exchange that ran tools and `font-medium` a
        // notch larger for one that did not, which put two of the reader's own
        // prompts on one screen in two different weights for a reason that has
        // nothing to do with either of them. Reported from the phone as the ask
        // being bold "for some reason", which is exactly right: the reason was
        // `calls === 0`, and the row prints that in words as the tool tally.
        //
        // It was the last mark of a distinction this file already retired
        // once. The guideline down the edge encoded the same fact and went for
        // the same reason; this survived because type is quieter than a rule
        // and nobody looked at two rows side by side.
        //
        // A card with NO ask keeps the heavier line, and that is not the same
        // rule wearing a disguise: the capture note and the closing summary
        // have no prompt, so the titler's sentence IS the card's heading and
        // has no blue fill to mark it.
        // NO `block` HERE. It and `line-clamp-2` both set `display`, and `block`
        // won, so the clamp emitted its -webkit-line-clamp against a display it
        // does not apply to and every row rendered whole: measured 2026-09-01 at
        // 269px on the first row, with `display: block` and
        // `-webkit-line-clamp: 2` sitting side by side in the computed style.
        // The clamp utility supplies the display it needs.
        //
        // `w-fit max-w-full` is the fill's shape, and it is CSS doing what
        // chat-render measures for. That kit pins the tint to the longest
        // rendered line on the next frame, because a block-level fill under a
        // three-word ask is a bar of colour running the whole card: the shape
        // says panel where the content says sentence. Here the intrinsic width
        // answers it: max-content is the unwrapped ask, so a short one hugs and
        // a long one caps at the column and wraps. No measurement, no frame.
        class: (ask ? 'w-fit max-w-full ' : 'w-full ') + 'text-left leading-snug line-clamp-2 '
          + (ask ? 'text-[13px] font-normal '
                 : 'text-[15px] font-medium sm:text-sm ')
          + (ask ? '' : (TITLE_CLS[card.source] || '')),
      }, lead);
      // BLUE IS FOR WHAT I SAID, and this row is the last surface that did not
      // say so (asked for 2026-09-01). The deck's slide body and the Activity
      // popover both render a turn through chatRender.message in dense mode,
      // where the ask sits in a primary fill and the reply hangs under it in
      // clay. The row is a preview and cannot call that renderer, since
      // markdown and a two-line clamp do not compose, so it carries the two
      // marks itself: the same color-mix off the theme's primary, the same 3px
      // radius, the same tight padding.
      //
      // Inline rather than a `bg-primary/*` class, so it tracks a theme change
      // the way chat-render's does and so the tests' open-row count does not
      // find every ask. THE ROW'S OWN TINT IS NEUTRAL FOR THIS: it was
      // bg-primary/10 and the two blues stacked, which put a blue block inside
      // a blue row and made one colour carry two claims. Primary means one
      // thing on this list now, and it is what I said.
      if (ask) {
        title.style.background = 'color-mix(in oklch, var(--color-primary, currentColor) 11%, transparent)';
        title.style.padding = '3px 5px';
        title.style.borderRadius = '3px';
        // ── ONE COLOUR FOR THE ASK, AND IT IS BLUE ─────────────────────────
        // The row set it in `base-content/70`, a grey, while the panel showed
        // the same words in chat-render's ask colour, a primary darkened to
        // 78%: two readings of one prompt, one above the other. Asked for on
        // 2026-09-02 as consistency, and blue is the one that already means
        // "what I said" everywhere in this estate. Off the THEME's primary
        // rather than a literal, so the text tracks a theme change the way its
        // own fill does; kits/chat-render.js sets it the same way.
        //
        // AND DENSER WITH IT, 13px against the 14 it had. The ask was the
        // largest thing on the row while being its context, and the reply
        // preview under it runs 13; one size for both is what makes the pair
        // read as one exchange rather than a heading and a note.
        title.style.color = 'color-mix(in oklch, var(--color-primary, currentColor) 78%, black)';
      }
      // An ask is a user turn whatever the card's own kind says, and a card
      // with none takes its role's glyph: the capture note is a note and the
      // closing summary is Claude speaking, which is what the reader needs the
      // gutter to say where there is no blue block to say it.
      const leadMark = leadIcon(ask ? 'user' : card.role, ask ? 'mt-[7px]' : 'mt-[5px]');

      // WHAT OPENS IS THE REST OF THE CONVERSATION, not the card. The ask is
      // already above, unclamped; a run of tool calls is already summarised on
      // the row as "34× Bash"; and the record's capture note is a meta turn the
      // deck's first card carries and this list has no use for, said a third
      // time under every open row. What is left is the prose that answers, and
      // that is the thing a reader opened the row to see.
      const replies = turns.filter(t => t.role === 'assistant');

      // THE OTHER HALF, ON THE SURFACE. Every closed row said "You" and showed
      // one side of a conversation, so the list read as half a story and what
      // came back was a tap away (reported 2026-09-01). One clamped line of the
      // reply answers it without doubling the row.
      //
      // The LAST reply, not the first. A work exchange usually opens with the
      // sentence that introduces the work ("Let me check where it stands rather
      // than guess"), which says nothing about how it turned out; the last turn
      // is the answer. Same reading the brief's own closing-reply block takes
      // for a whole session.
      //
      // Reduced through readAloud.speechText, which is this estate's one
      // markdown-to-plain-prose pass: a preview line wants exactly what a spoken
      // line wants, the link's label and not its URL, no fences, no emoji. Where
      // the kit is not loaded the raw text still previews, markers and all,
      // which is worse to look at and never wrong.
      const last = replies[replies.length - 1];
      const answer = last && (window.readAloud?.speechText?.(last.md) || last.md || '')
        .replace(/\s+/g, ' ').trim();
      const turnsWord = card.turns + (card.turns === 1 ? ' turn' : ' turns');

      // A READOUT, not a control, AND IT HAS TO LOOK LIKE ONE. It was a bordered
      // pill with a caret, which is a dropdown everywhere else on this page, so
      // a reader tapped it for a list of turns and got the row's own expand
      // (reported 2026-09-01). The row IS the control and a second one inside
      // it would be the duplication this list has already been through twice.
      // So the box goes and the caret stays: a count and a state, set like the
      // clock beside it, with nothing left to read as tappable.
      // A COUNT, and nothing else now. It carried a caret while the row
      // expanded; with the expansion gone the caret pointed at nothing, and a
      // caret that opens nothing is the pill-that-looked-like-a-dropdown defect
      // this row already fixed once.
      const expand = h('span', {
        class: 'inline-flex shrink-0 items-center font-mono text-xs text-base-content/50',
      }, turnsWord);

      // AIR, BUT NO SECOND LINE. The mark was glued under the ask, which read as
      // a continuation of it, so `mt-2` opens the exchange and the ask now
      // closes on its own fill. It got a `Claude` header for one commit and
      // that was a line too many: on a list, a word repeated down every row is
      // a column of the same fact, and the clay glyph already says it in the
      // space the text was going to use. The deck's dense mode drops the word
      // for the same reason and this file follows it.
      //
      // TWO CELLS, NOT A NESTED ROW. The mark rides the row's own gutter beside
      // the ask's, so both texts start on one edge; see the grid below.
      const replyMark = answer ? h('i', { class: 'ph ph-sparkle mt-[9px] text-[11px] leading-none',
                                          style: 'color:' + CLAY }) : null;
      const replyText = answer
        ? richLine(last.md, 'mt-1.5 line-clamp-1 text-[13px] leading-snug text-base-content/70')
        : null;
      // SHOWN AND HIDDEN BY STYLE, not by `hidden`. That utility sets `display`
      // and so does `line-clamp-1`, which is the collision this file has now
      // shipped twice; an inline display beats both classes and restoring it to
      // '' hands the clamp back its own.

      // ── Where the exchange arrived, on the reply's own side ───────────────
      // One line per closing state, under the reply it closes: the mark in the
      // row's gutter and the closing block's own words beside it, clamped to
      // one line like the reply above.
      //
      // IT WAS A DOT BESIDE THE ASK until 2026-09-02, hung in the box's left
      // pad at the height of the first line, which put the ASSISTANT's claim
      // about where the work arrived on the row that carries what the READER
      // said. Reported the same day. Moving it under the reply also buys the
      // thing a bare mark could never carry: the 🟢 lead reads "Ready to
      // continue" on every row it appears, and the sentence after it names the
      // work that was on offer, which is the whole content of the state.
      //
      // Deduped by key, last claim winning, and that is not the tidiness the
      // old dot's dedupe was. Two assistant turns in one exchange each closing
      // 🟢 are two versions of one offer, and the later one is the live one; a
      // 🆚 followed by a 🟢 is two different claims and keeps both lines, in
      // the order they were made.
      const closings = [];
      for (const c of (card.states || [])) {
        const at = closings.findIndex(x => x.key === c.key);
        if (at === -1) closings.push(c); else closings[at] = c;
      }
      const CS = window.ClosingState;
      const stateEls = [];
      for (const c of closings) {
        // A DISC, NOT THE EMOJI, in the same gutter the role glyphs use. The
        // marker drawn at 11px is a filled circle with the weight of an icon,
        // so it competed with the sparkle directly above it; at 6px it reads
        // as a mark on that line rather than a second role.
        //
        // AND NO `data-title-tip`, which it carried while it was a bare dot beside
        // the ask. It is inside the row's button now, and the title-tip kit listens
        // on pointerdown in the capture phase without stopping propagation, so
        // one tap would open a panel AND expand the card: the two-doors defect
        // this file has already fixed twice. The gloss is not lost, because the
        // words are on the line beside it; the disc is the scan colour and
        // `aria-hidden` because the text says the same thing.
        //
        // `mt-[10px]` is the third reading of this one pixel, and the two it
        // sits between are both defensible. At 6px the disc was 3.5px high and
        // simply wrong. At 9px it was centred on the LINE BOX to within half a
        // pixel and still read high, because the ink of a lowercase line sits
        // in the x-band, which for 13px system text runs from 6.8px above the
        // baseline and centres 1.6px lower than the box. At 11px it sat on that
        // band and read low, since the line opens on a capital and the disc
        // then hangs under it. So it splits them: 0.5px under the box centre,
        // 0.6px over the band. Every number here was probed on the rendered
        // page with spans at `vertical-align: baseline` and `text-top`, not
        // taken from font tables.
        const mark = h('span', {
          class: 'mt-[10px] block size-[6px] shrink-0 justify-self-center rounded-full',
          'aria-hidden': 'true' });
        mark.style.background = CS?.HUE?.[c.key] || 'transparent';
        //
        // INDENTED UNDER THE REPLY, not sitting beside it. It rode the row's
        // own gutter until 2026-09-02, which put it in the column the user and
        // sparkle glyphs occupy and made it read as a third turn. It is not
        // one: a closing state is a passage INSIDE the reply above it, and
        // drawing it as that reply's sibling says the exchange had three
        // speakers. Reported as exactly that, a peer where the content is
        // nested.
        //
        // One step in, and the step is the row's own: a nested 11px track plus
        // the same gap makes 17px, which is chat-render's LEAD_INDENT and the
        // measure the open body already hangs on. So the state text starts
        // where a wrapped line of the reply would.
        // THE BOLD LEAD STAYS, and it is not decoration. Dropped, the line runs
        // "A alone, A plus the two proposed tasks, or hold everything", and the
        // only thing saying that was a decision put to the reader is a pink
        // dot; the row has to survive without its colour. It costs about a
        // third of the line for `ready`, which is the price of that.
        // And it is set bold, because it was bold where it was written; see
        // richLine, which the reply preview above goes through for the same
        // reason.
        const line = richLine(c.text, 'mt-1 line-clamp-1 text-[13px] leading-snug text-base-content/70');
        stateEls.push(h('div', {
          class: 'col-start-2 grid min-w-0 gap-x-1.5',
          style: 'grid-template-columns:11px minmax(0,1fr)',
        }, mark, line));
      }

      // ── What Gemini made of the exchange ──────────────────────────────────
      // The Lenovo daemon summarises every turn of a session (web-tools-private
      // sessions/topics/, `turns`), and the host hands those in as `notes`,
      // keyed by the instant the turn was sent, which is the ask's own `at`.
      // One more clamped line under the reply and its closing states, in the
      // row's own gutter and type, so the reader compares a summary with the
      // exchange it summarises without leaving the row (asked for 2026-10-22,
      // "get a sense of the summary as compared with the session detail").
      //
      // GREY, AND GEMINI'S OWN MARK. Blue is what the owner said and clay is
      // Claude; a third speaker's colour would make the gutter a legend. The
      // mark's shape names the author and the grey says it is a reading of the
      // exchange rather than part of it.
      // Turns that share an instant arrive as a list, one per row in order.
      let note = ask && o.notes ? o.notes[ask.at] : null;
      if (Array.isArray(note)) note = note[(notesSeen[ask.at] = (notesSeen[ask.at] || 0) + 1) - 1] || null;
      const noteMark = note ? (window.assistantMark?.el?.('gemini', {
        cls: 'mt-[7px] block size-[11px] text-base-content/45', color: 'currentColor' })
        || h('i', { class: 'ph ph-sparkle mt-[7px] text-[11px] leading-none text-base-content/45' })) : null;
      const noteLine = note
        ? h('span', { class: 'mt-1 line-clamp-2 text-[13px] leading-snug text-base-content/60',
                      'data-turn-note': '1' }, note.summary)
        : null;

      // ── Where the context was compacted ───────────────────────────────────
      // One quiet line per compaction inside this exchange, set like the clock
      // and the tally rather than like prose, since what it names at rest is an
      // event and a size. Its panel carries the summary whole; the deck shows
      // the same summary as a fold among the turns. It sits above the reply
      // preview when it came before that reply (164 of the 166 in the store on
      // 2026-10-30, and one more whose exchange has no reply), and under the
      // reply's closing lines otherwise, so the row keeps the exchange's order.
      const comps = turns.filter(t => t.role === 'compaction').map((c) => ({
        c,
        mark: h('i', { class: 'ph ph-arrows-in-line-vertical mt-[7px] text-[11px] leading-none text-base-content/40' }),
        line: h('span', { class: 'mt-1 w-fit max-w-full truncate font-mono text-xs text-base-content/50',
                          'data-compaction': c.at || '' }, SR().compactionLabel(c)),
      }));
      const compEls = (before) => comps
        .filter(x => (!last || x.c.at < last.at) === before)
        .flatMap(x => [x.mark, x.line]);

      // ONE CONTROL PER DESTINATION. Tapping the item opens it, which is the
      // cheap move and the common one; the glyph goes to the deck. It was the
      // other way round, with the title AND the glyph both entering the deck
      // and a pill doing the expanding, so the row offered two doors to one
      // place and hid the third behind a chip.
      //
      // A GRID, BECAUSE THE ALIGNMENT IS THE POINT. The row was a numbered
      // gutter and one text column, with the reply's mark INSIDE that column:
      // so the ask started at the column edge and the answer started a glyph
      // and a gap further in, and the two halves of one exchange did not line
      // up. Asked for on 2026-09-01, against the Activity popover, which is
      // chatRender's dense mode: every glyph in one gutter, every text on one
      // edge. A fixed first track is what makes that exact rather than close,
      // and it is why this is a grid and not two nested flex rows.
      //
      // AND THE NUMBER IS GONE, which the same ask proposed. It was a mono
      // column of digits the eye skipped to reach the sentence, and the gutter
      // it occupied is worth more as the role. The index survives where it was
      // doing work: `aria-label` here and the deck button's title, which is
      // what both name a card by.
      // NOT A BUTTON ANY MORE. It was one control for one destination while
      // the whole row expanded; the row now holds two triggers and a pick, and
      // a button cannot contain them. Its parts keep their own reach.
      const row = h('div', {
        // A stable hook, since the row stopped being the control that named
        // itself: `aria-label="Open card N"` went with the button.
        'data-card': String(ci + 1),
        class: 'grid min-w-0 grow gap-x-1.5 text-left',
        // 11px + gap-x-1.5 is 17, which is chat-render's LEAD_INDENT exactly,
        // and not by coincidence: 11px is that kit's icon box, ink inside about
        // 9 of it. Matching it is what lets the OPEN body line up under the
        // closed row, since those turns are rendered by that kit and hang on
        // that number. At 14px the two were 3px apart, which reads as a wobble
        // rather than as an indent.
        style: 'grid-template-columns:11px minmax(0,1fr)',
      },
        leadMark,
        withChip(title),
        ...compEls(true),
        replyMark || '',
        replyText ? withChip(replyText) : '',
        ...stateEls,
        ...compEls(false),
        // Last of the chipped lines, so its chip is the last one pushed; the
        // ask's and the reply's are found by counting back from it below.
        noteMark || '',
        noteLine ? withChip(noteLine) : '',
        // No "You" beside the clock any more. With both halves on the row the
        // ask is the lead and the clay mark names the answer, so a role word
        // labelled the obvious half and then sat between them. It survives
        // only where the card HAS no ask, a capture note or the closing
        // summary, which is the one case the lead does not name itself.
        h('div', { class: 'col-start-2 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5' },
          ask ? '' : roleTag(card.role),
          card.ts ? h('span', { class: 'font-mono text-xs text-base-content/50' }, card.ts) : '',
          expand,
          card.ran ? h('span', { class: 'font-mono text-xs text-base-content/50 truncate' }, card.ran) : ''));


      const go = opts.onOpen ? h('button', {
        class: 'btn btn-ghost btn-sm btn-circle shrink-0 -mr-1 text-base-content/30 hover:text-primary',
        'data-title-tip': 'Read card ' + (ci + 1) + ' in the deck',
        'aria-label': 'Read card ' + (ci + 1) + ' in the deck',
      }, h('i', { class: 'ph ph-cards-three text-lg' })) : '';
      if (opts.onOpen) go.addEventListener('click', () => opts.onOpen(ci));

      // ── NOTHING COPIES FROM THIS ROW ─────────────────────────────────────
      // A copy button sat in this rail for one commit, in the slot the pick
      // circle held, and it copied that one exchange as markdown. Removed on
      // the same day it landed, on the report that it read as a control per
      // item for something a reader would not do here: "I don't know what it
      // copies, and I don't think we would want to copy from this view."
      //
      // That is the picker's own objection arriving one size smaller. The mode
      // was too much machinery for the job; one button per row was still a
      // control on every line of a 36-line list, offering an action whose
      // payload is invisible until after the tap. A list of exchanges is for
      // reading, and the two things a reader does from it are open the panel
      // and enter the deck.
      const rail = h('div', { class: 'flex shrink-0 items-start' }, go);

      // No horizontal divider. The left rule already segments the conversation,
      // and an underline on every row drew a second grid that agreed with
      // nothing. `mb-1` is the gap between adjacent rules: without it a clay
      // row followed by a blue one draws a single unbroken line that changes
      // colour partway down, which reads as one rule rather than two.
      //
      // NO BAND. What is in used to be a tint behind the head, and it went
      // through primary, then a neutral, and neither was right: at primary it
      // put a blue wash behind a blue ask, and at neutral it still washed one
      // (this theme's greys are cool, so ANY step off the page reads faintly
      // blue under the fill). Reported twice, 2026-09-01.
      //
      // The band was answering a question the list stopped asking. Selection
      // used to be a checkbox and could differ from what was expanded; open IS
      // selected now, so the expansion is the mark, and an open row is already
      // taller with clay-marked replies under it. The band was a second copy of
      // that, and the copy is what collided with the accent.
      //
      // What is left carries the state where the tint cannot: `aria-expanded`
      // for a screen reader, the caret's flip, and the count's own weight,
      // which is the one signal a card with NO replies has (it opens to
      // nothing, and that is the case the band was genuinely covering).
      const head = h('div', {
        class: 'grid items-start gap-2.5',
        style: 'grid-template-columns:minmax(0,1fr) auto',
      }, row, rail);
      // ── The card as an ITEM ──────────────────────────────────────────────
      // The rows ran together, which is what "articulate each item" names: with
      // the guideline gone from the left edge there was nothing between one
      // exchange and the next but 2px of margin. A hairline under each is the
      // cheapest thing that reads as a list, and the objection this file used to
      // carry against one ("the left rule already segments the conversation")
      // went with the rule it named.
      //
      // AND A SCOPE RULE, which does the job a band cannot. A tint behind the
      // head washes the blue ask sitting on it, since this theme's greys are
      // cool, and it was reported twice and removed for it. A 2px strip at the
      // card's own edge is outside every text, so it can light on hover and
      // stay lit while the panel is open without touching a colour.
      // The step is `/20` and not `/25` because 25 is not one Tailwind
      // generates: the class renders fully transparent and looks like a colour
      // that did not arrive. `dead-opacity` is the gate for exactly that, and it
      // named both the line and the nearest step that works.
      // 3px at /40, up from 2px at /20 on 2026-09-08. It was drawn to be the
      // quiet answer to a fill and was quieter than that: at 2px and /20 it is
      // about a fifth of a hairline against a cool grey page, and a reader
      // asked for a hover effect on the row while this one was already there.
      // Still a strip at the card's own edge rather than a wash, which is the
      // part that must not change: a tint behind the head washes the blue ask
      // sitting on it, reported twice on 2026-09-01 and removed twice.
      const scope = h('div', {
        class: 'pointer-events-none absolute inset-y-1 left-0 w-[3px] rounded-full '
          + 'bg-base-content/40 opacity-0 transition-opacity group-hover:opacity-100' });
      const box = h('div', {
        // scroll-mt is what the rail's jump lands against: scrollIntoView puts
        // the box at the top of the scroller, and the top of the scroller is
        // under the rail and, in document flow, under the host's chrome too.
        // Without it a tapped card arrives hidden behind both.
        class: 'group relative mb-0.5 border-b border-base-200 py-1 pl-3 pr-2.5 last:border-b-0 '
          + 'scroll-mt-[calc(var(--chrome-h,0px)+2rem)]',
      }, scope, head);
      // ── One panel per LINE, carrying that line whole ─────────────────────
      // The row is two clamped lines, an ask and the reply that answered it,
      // and the panel un-clamps the one under the pointer. It carried the whole
      // exchange until 2026-09-08 and was reported awkward on a desktop, which
      // it was for a reason the argument for it missed: hovering either line
      // opened a panel holding BOTH, so a reader who wanted the rest of a
      // sentence was handed a second copy of the line above it and a scroll.
      //
      // What settles it is that the exchange has a better home. The deck reads
      // one card whole, with its tool calls, at reading size, and the glyph to
      // its right is one tap away on every row. So the panel does the small job
      // (this line, unclamped) and stops competing for the large one.
      //
      // THE LINE IS THE TRIGGER and the CARD is still the scope: the rule at
      // the box's left edge lights on the row, and the panel hangs under the
      // line that opened it, since `box` is the positioned ancestor and
      // showPeek reads offsetTop against it.
      //
      // THE ASK IS RESTYLED AFTER IT IS DRAWN, and both halves of that are
      // reported defects rather than taste. chat-render renders a prompt
      // through `rawPre`, verbatim in a `<pre>`, because a prompt is typed text
      // and not markdown; in DENSE mode it then drops it to 11px sans, so the
      // ask reads under the reply it is context for. Here they are in one panel
      // and the reply is 13px prose, so the shrink puts the ask two sizes down
      // from what the row shows. And the verbatim whitespace shows every double
      // space after a sentence, which the row directly above collapses: the
      // same words, twice, differently.
      //
      // So: the reading size, and a squeeze of runs of spaces that do not START
      // a line. Line-leading whitespace survives, which is the indentation of
      // anything pasted, and so does every newline. The deck stays verbatim.
      const fillTurn = (t) => async (node) => {
        // Awaited, because `card` resolves chat-render's ready() first: without
        // it the restyle runs against an empty node and finds no `<pre>`.
        await SR().card([t], node, { dense: true, collapse: 0 });
        for (const pre of node.querySelectorAll('pre')) {
          pre.style.fontSize = '13px';
          pre.style.lineHeight = '1.5';
          pre.textContent = pre.textContent.replace(/(\S)[ \t]{2,}/g, '$1 ');
        }
      };
      // ── THE CHIP IS THE TRIGGER, and the line is not ─────────────────────
      // The line was, from 2026-09-08 morning, and a whole line is a large
      // target for a panel: on a desktop the pointer crosses one on its way to
      // anywhere, so the panel opened on the way past. Reported the same day.
      // A chip is aimed at, so the panel only ever opens on purpose, and
      // hovering the prose is left to say the two quiet things it should: which
      // tick this row is, and that the row is under the pointer.
      //
      // It also gates itself on there being anything to show. A chip exists
      // only where the clamp actually hid something, so a line that fits has no
      // trigger at all, which is the honest shape: a panel repeating a line the
      // reader can already see whole is the copy this row does not need.
      //
      // The TURN'S own clock labels it, not the card's, which is the card's
      // first turn and so is wrong on the reply by however long the work took.
      const back = noteLine ? 1 : 0;
      const askChip = ask ? chips[chips.length - back - (answer ? 2 : 1)] : null;
      const repChip = answer ? chips[chips.length - back - 1] : null;
      const noteChip = noteLine ? chips[chips.length - 1] : null;
      if (askChip) asTrigger(askChip.chip, ci + ':a', box, ask.ts || card.ts || '', fillTurn(ask));
      if (repChip) asTrigger(repChip.chip, ci + ':r', box, last.ts || '', fillTurn(last));
      // The compaction's line is its own trigger, since it is short and set at
      // its own width: a pointer aims at it rather than crossing it.
      comps.forEach(({ c, line: trigger }, k) =>
        asTrigger(trigger, ci + ':c' + k, box, c.ts || '',
          (node) => node.append(SR().compactionBody(c.md, { dense: true }))));
      // The panel carries the summary whole, under the headline Gemini gave
      // the same turn, which is the one thing the row does not show.
      if (noteChip) asTrigger(noteChip.chip, ci + ':g', box, 'Gemini', (node) => {
        node.append(h('div', { class: 'flex flex-col gap-1 text-[13px] leading-snug' },
          note.headline ? h('div', { class: 'font-medium text-base-content/85' }, note.headline) : '',
          h('div', { class: 'text-base-content/70' }, note.summary)));
      });

      // ── NO PICKED STATE TO DRAW ──────────────────────────────────────────
      // A repaint closure sat here and marked the picked row: the turn count in
      // a heavier grey, the circle filled, and an INSET ring on the box, which
      // was itself the third answer to that question. A tint behind the head
      // came before it, through primary and then a neutral, and both washed the
      // blue ask sitting on them, since this theme's greys are cool and any
      // step off the page reads faintly blue under that fill. Reported twice on
      // 2026-09-01 and replaced by the ring; the ring is inset rather than a
      // border so it takes no layout and cannot move the grid the row's
      // alignment depends on.
      //
      // All three answered "which rows are in the excerpt", and nothing asks
      // now. Kept in the record because the FILL is the part that must not come
      // back: any future row state here is an edge, never a wash behind an ask.

      // Under a sticky header, a card the rail scrolls to must land below it.
      // Two lines of header is the most it draws, so that is the margin.
      if (k >= 0) box.style.scrollMarginTop = 'calc(' + STICK + ' + 3.25rem)';
      into.append(box);
      boxes.push(box);
    });

    // CONTAINED, for a page opened in a phone's sheet: a pull past the top of
    // the turns otherwise chains to the host and dismisses the sheet
    // (docs/ios-sheet-drags.md, path 2).
    const scroll = h('div', { class: 'min-h-0 grow overflow-y-auto overscroll-contain' }, list);

    // ── THE SESSION'S OWN TIMELINE ────────────────────────────────────────
    // One tick a card, placed by WHEN it happened across the session's span
    // rather than evenly, so the rail draws the shape of the conversation: a
    // burst reads as a cluster, an hour away as a gap, and a session that ran
    // overnight reads as one. The vocabulary is the transcript card's, in the
    // estate (estate.js, "THE SESSION'S OWN TIMELINE"), which is the surface
    // this was asked to match; both descend from the State view's pulse rail.
    //
    // IT LIVES HERE, NOT IN THE HOST, because it needs two things the host does
    // not have: the card boxes, to say which one the reader is standing on, and
    // the lead instants that place the ticks. A host that mounted its own would
    // be reading into this kit's DOM.
    //
    // AND IT IS A CONTROL. Tapping or dragging scrolls to the nearest card,
    // which is the one gesture that crosses forty of them; that is why the
    // whole strip carries the pointer and the height, rather than each 1px
    // tick.
    const railTicks = h('div', { class: 'absolute inset-0' });
    // One element per card, kept so a row can light its own; see lightTick.
    const tickEls = [];
    const railHere = h('div', {
      // Full strength, wider and taller than a tick, so a cluster still says
      // which card the rail is naming.
      class: 'absolute top-1/2 hidden w-[3px] h-3 -translate-y-1/2 -translate-x-px rounded-full bg-primary',
    });
    const railStrip = h('div', {
      // touch-none, or the drag belongs to the scroller behind it and the rail
      // gets one frame before the page takes over. h-4 rather than the rail's
      // own 12px, so the strip a finger has to find is the row and not the
      // hairline.
      class: 'relative h-4 flex-1 cursor-pointer touch-none',
      title: 'the session, start to end. Tap or drag to move through it.',
    },
      h('div', { class: 'absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20' }),
      railTicks, railHere);
    const railA = h('span', { class: 'shrink-0 font-mono text-[9px] tabular-nums text-base-content/30' });
    const railB = h('span', { class: 'shrink-0 font-mono text-[9px] tabular-nums text-base-content/30' });
    const rail = h('div', {
      // STICKY, and the offset is the host's to declare. Framed, this sits
      // above a scroller as a plain flex item and never moves, so top-0 is
      // inert; in document flow the whole pane scrolls and the rail has to
      // clear the host's own sticky chrome, whose height sessionBrief publishes
      // as --chrome-h. One class covers both, and a host that publishes nothing
      // gets 0, which is the correct answer for a host with no chrome.
      class: 'sticky top-[var(--chrome-h,0px)] z-20 hidden shrink-0 items-center gap-1.5 '
        + 'border-b border-base-200 bg-base-100 px-3 py-1.5',
    }, railA, railStrip, railB);

    // ── Placing the ticks ─────────────────────────────────────────────────
    // The span is the RECORD'S, start to end, not the first card to the last:
    // the last card's lead is said before the session's final write, and a rail
    // that ended there would draw the tail as if nothing happened in it.
    //
    // PLACEMENT IS PER TICK, AND THE MIXED CASE IS THE NORM. A card with no
    // instant falls back to its index, spaced evenly, while its dated
    // neighbours are placed by time. That reads as a rare schema-3 path and is
    // not one: every record in the store ends with the renderer's own summary
    // card ("What this session touched"), which carries a sort sentinel rather
    // than a time, so the fallback fires on all 345 of them (measured
    // 2026-09-08 over web-tools-private sessions/).
    //
    // It is correct because that card is LAST, where the fallback puts it at
    // 100%, which is the right end for a summary of the whole. session-render's
    // turns() appends it positionally, and groups() folds a leading meta note
    // into the first card rather than leaving it a card of its own, so an
    // undated card in the MIDDLE is the shape that does not occur. It is also
    // the shape this would get wrong: placed by index among neighbours placed
    // by time, it would land wherever the count fell rather than where it
    // happened. Held by node/test/session-export-open.test.mjs.
    //
    // Where NOTHING is dated the whole rail spaces evenly and drops its clock
    // labels: even spacing claims nothing about time, which is honest, where a
    // label over it would not be.
    const ms = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };
    const cardAt = line.map(c => ms(c.at));
    const spanA = ms(record?.started) || cardAt.find(Boolean) || 0;
    const spanB = ms(record?.ended) || [...cardAt].reverse().find(Boolean) || 0;
    const spanMs = spanB > spanA ? spanB - spanA : 0;
    const pctOf = (i) => (spanMs && cardAt[i]
      ? Math.max(0, Math.min(100, ((cardAt[i] - spanA) / spanMs) * 100))
      : (line.length > 1 ? (i / (line.length - 1)) * 100 : 0));
    const pcts = line.map((_, i) => pctOf(i));
    // The rail's ends: clock times for a session that kept to one day, and
    // dates for one that did not. Clock times alone read "4:55 PM ... 1:28 AM"
    // over a nine-day session (bb88ffa7), which hides the nine days.
    const oneDay = spanA && spanB && new Date(spanA).toDateString() === new Date(spanB).toDateString();
    const clock = (at) => oneDay
      ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' });

    if (line.length > 1) {
      rail.classList.remove('hidden');
      rail.classList.add('flex');
      tickEls.push(...pcts.map(pct => h('div', {
        class: 'absolute top-1/2 w-px h-2 -translate-y-1/2 bg-base-content/30',
        style: 'left:' + pct + '%',
      })));
      railTicks.append(...tickEls);
      if (spanMs) { railA.textContent = clock(spanA); railB.textContent = clock(spanB); }
      // Where the topic changes, the full height of the strip: the agenda's
      // shape drawn on the session's own clock, so a session that jumped about
      // reads as one before a header is read.
      railTicks.append(...sections.slice(1).map(sec => h('div', {
        class: 'absolute inset-y-0 w-px bg-base-content/45',
        style: 'left:' + pcts[sec.ci] + '%',
        'data-title-tip': agenda[sec.k].topic,
      })));
    }

    // ── Where the reader is standing ──────────────────────────────────────
    // The rail's own bottom edge is the reference line, and it is the right one
    // in BOTH layouts without either being detected: framed it is the top of
    // the scroller, and in flow the rail is stuck under the chrome, so it is the
    // top of what can be seen. Measured in viewport coordinates for the same
    // reason: `scrollTop` would need to know which box is doing the scrolling.
    //
    // The card the line falls INSIDE, not the last one that started above it.
    // Those differ exactly at a boundary, which is where a list scrolled to its
    // end sits.
    let hereFrame = 0;
    const readHere = () => {
      hereFrame = 0;
      if (!rail.isConnected || line.length < 2) return;
      const y = rail.getBoundingClientRect().bottom + 1;
      let cur = boxes.length - 1;
      for (let i = 0; i < boxes.length; i++) {
        if (boxes[i].getBoundingClientRect().bottom > y) { cur = i; break; }
      }
      railHere.classList.remove('hidden');
      railHere.style.left = pcts[cur] + '%';
    };
    // One read a frame. A scroll fires far faster than the layout it is asking
    // about can change, and every read here is a forced reflow.
    const onScroll = () => {
      if (hereFrame) return;
      hereFrame = requestAnimationFrame(readHere);
    };
    // CAPTURE ON THE WINDOW, which is the only listener that catches both
    // layouts: a scroll event does not bubble, so a listener on `el` sees the
    // inner scroller and never the page. It outlives this element, which is
    // exactly the leak the panel handlers above are hung on `el` to avoid, so
    // this one is handed back for the host to release.
    window.addEventListener('scroll', onScroll, true);
    requestAnimationFrame(readHere);

    // Tap the rail, land on that card. The one control here that can move a
    // reader a long way in one gesture. Held down it scrubs, and a tap is the
    // same gesture with no movement in it, so there is one code path and no
    // separate click handler: a click after a drag would jump a second time, to
    // wherever the finger was lifted.
    //
    // scrollIntoView rather than arithmetic on a scrollTop, because it is the
    // one call that finds the right scroller by itself. The cards carry
    // scroll-mt for the sticky rail above them.
    // ── What the line is not showing, counted exactly ───────────────────
    // The transcript card CARRIES its dropped count, because its text was cut
    // in the data at 240 characters. These lines are cut by CSS at one line and
    // two, which is responsive: the same reply hides 54 characters at 1280 and
    // 208 at 390. So the cut point is measured off the rendered line, the text
    // is truncated there, and the count is what the truncation left behind.
    //
    // BINARY SEARCH ON A RANGE, not a walk. The question is where the clamp cut,
    // and a Range's last client rect answers "is offset k still on a visible
    // line" directly; halving gets there in about eight probes rather than one
    // per character. Every probe is a READ and the pass writes nothing until it
    // is done, so the whole thing is one reflow: measured 2026-09-08 at 19ms
    // over 188 lines of a 47-card session, at both 1280 and 390.
    //
    // CHIP_ROOM is how much of the last line the chip needs, in characters of
    // the text it follows. The chip is 9.5px mono where the line is 13px sans,
    // so its widest form here is about a dozen of them; 16, with a snap back to
    // the last word boundary, keeps it on the line without a visible gap.
    const CHIP_ROOM = 16;
    const overflows = (el) => el.scrollHeight > el.clientHeight + 1;
    const textNodes = (el) => {
      const out = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n);
      return out;
    };
    // The offset the clamp cut at, or -1 where this browser cannot say.
    const visibleTo = (el) => {
      if (!el.getClientRects) return -1;
      const bottom = el.getBoundingClientRect().bottom;
      const nodes = textNodes(el);
      if (!nodes.length) return -1;
      const full = nodes.reduce((n, x) => n + x.length, 0);
      const at = (k) => {
        let left = k;
        for (const nd of nodes) { if (left <= nd.length) return [nd, left]; left -= nd.length; }
        const end = nodes[nodes.length - 1];
        return [end, end.length];
      };
      const r = document.createRange();
      let lo = 0, hi = full;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        const [nd, off] = at(mid);
        r.setStart(nodes[0], 0);
        r.setEnd(nd, off);
        // The LAST rect, since a Range over wrapped text reports one per line.
        // A half-pixel of slack, because a line box's bottom and the box's own
        // are equal to within rounding on the last visible line.
        const rects = r.getClientRects();
        const bot = rects.length ? rects[rects.length - 1].bottom : 0;
        if (bot <= bottom + 0.5) lo = mid; else hi = mid - 1;
      }
      return lo;
    };
    // Truncate to `keep` characters in place, so the bold runs on a reply line
    // survive the cut. Emptied nodes are REMOVED rather than left blank: an
    // empty span from richLine still takes the word-space around it.
    const cutTo = (el, keep) => {
      let left = keep;
      for (const n of textNodes(el)) {
        if (left >= n.length) { left -= n.length; continue; }
        n.data = n.data.slice(0, left);
        left = 0;
      }
      for (const n of textNodes(el)) if (!n.data) n.remove();
      for (const kid of [...el.querySelectorAll('*')]) if (!kid.textContent) kid.remove();
    };
    // Cut at `to`, snapped back to the last word boundary within reach, so a
    // line ends on a word rather than mid-syllable.
    const wordCut = (text, to) => {
      const at = Math.max(0, to);
      const space = text.lastIndexOf(' ', at);
      return space > at - 24 ? space + 1 : at;
    };
    // Truncate to `m.keep` and hang the chip off the end. Idempotent against an
    // already-placed mark, which is what lets the correction below re-cut: the
    // chip and its lead-in come off first, so the count is of the line's own
    // text either way.
    const place = (m) => {
      m.c.chip.remove();
      m.c.cut = true;
      cutTo(m.c.el, m.keep);
      m.c.chip.textContent = '+' + (m.full - m.keep).toLocaleString() + ' chars';
      m.c.chip.hidden = false;
      m.c.el.append(document.createTextNode('\u2026 '), m.c.chip);
    };
    const measureChips = () => {
      if (!el.isConnected || !chips.length) return;
      // Restored first, on every pass. A previous pass CUT these lines, so asking a
      // truncated line whether it overflows answers no on every resize after the
      // first and the chips would never move again.
      //
      // ONLY THE LINES A PASS CUT. Restoring every line on the first pass, when
      // none had been cut, rewrote all of them and made the read below lay the
      // whole outline out again: one full layout of a 193-card outline spent for
      // nothing (bb88ffa7, 2026-10-22).
      for (const c of chips) {
        if (!c.cut) continue;
        c.el.replaceChildren(...c.orig.map(n => n.cloneNode(true)));
        c.chip.hidden = true;
        c.cut = false;
      }
      const over = chips.filter(c => overflows(c.el));
      if (!over.length) return;
      // One read pass, then one write pass, so the reflow is not paid per line.
      const marks = over.map(c => ({ c, full: c.el.textContent.length, to: visibleTo(c.el) }));
      const placed = [];
      for (const m of marks) {
        // A line whose VISIBLE part is no longer than the room the chip needs
        // cannot be cut for one: there would be nothing left in front of it.
        // Unreachable on a genuinely overflowing line, which by definition fills
        // its clamp, and the guard is for the degenerate case rather than a
        // measurement this trusts.
        if (m.to <= CHIP_ROOM) continue;              // nothing to cut, or no layout
        m.keep = wordCut(m.c.el.textContent, m.to - CHIP_ROOM);
        if (m.full - m.keep <= 0) continue;
        place(m);
        placed.push(m);
      }
      // ── And a correction, because CHIP_ROOM is an estimate ───────────────
      // How much of a line a chip needs is a width in characters of whatever
      // font that line is set in, and the ask is a size larger than the reply.
      // Estimated too tight, the chip wraps to a line the clamp then hides, so
      // the row shows a truncated sentence and nothing saying it was truncated.
      // Rather than pad the estimate until nothing wraps, which costs every
      // line the width of the worst case, the pass ASKS: any line still
      // overflowing gets another bite, twice.
      for (let round = 0; round < 2 && placed.length; round++) {
        const still = placed.filter(m => overflows(m.c.el));
        if (!still.length) break;
        for (const m of still) {
          m.keep = wordCut(m.c.el.textContent, m.keep - CHIP_ROOM);
          place(m);
        }
      }
    };
    // After the first layout, and again whenever the column resizes. Debounced
    // to a frame, since a drag fires the observer far faster than a reflow the
    // pass is going to force anyway.
    let measureFrame = 0;
    const remeasure = () => {
      if (measureFrame) return;
      measureFrame = requestAnimationFrame(() => { measureFrame = 0; measureChips(); });
    };
    // The rail's height, for the topic headers to stick under. Flow only: framed,
    // the rail is not in the scroller and the headers hold its top.
    const railH = () => {
      if (o.flow && sections.length) el.style.setProperty('--rail-h', (rail.isConnected ? rail.offsetHeight : 0) + 'px');
    };
    requestAnimationFrame(() => { remeasure(); railH(); });
    // Observed on the SCROLLER rather than on the window: this list is mounted
    // inside a swiper slide and a deck panel as well as on a page, so its column
    // changes width without the window doing anything.
    const sizeObs = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { remeasure(); railH(); }) : null;
    sizeObs?.observe(scroll);

    // ── Hovering a row lights its tick ───────────────────────────────────
    // The join the list and the rail were missing: the rail said where the
    // reader was SCROLLED to, and nothing said where the row under the pointer
    // sat in the session. On a bursty rail that is the interesting question,
    // since the row two lines down can be four hours later.
    //
    // INLINE STYLE, NOT A CLASS. The Tailwind browser build compiles what it
    // finds in the document, so a utility first added by script may generate no
    // rule at all; this file already carries that scar as the dead-opacity
    // gate. The colours come off the theme's own custom properties, which is
    // the same route the closing-state disc takes.
    //
    // DISTINCT FROM THE POSITION MARKER, deliberately. That one is primary,
    // 3px and rounded, and it answers "where am I"; this is a full-strength
    // neutral at the tick's own width, and it answers "where is that row". Two
    // primaries would have made the rail say one thing twice.
    //
    // enter and leave, NOT over and out: those bubble from the row's own
    // children and would fire on every crossing inside it. And the panel is
    // appended INTO the box, so a pointer that moves off the line and into the
    // panel it opened has not left the row: the tick stays lit while the reader
    // reads, which is the behaviour a lit tick is promising.
    const lightTick = (i, on) => {
      const t = tickEls[i];
      if (!t) return;
      t.style.background = on ? 'var(--color-base-content, currentColor)' : '';
      t.style.height = on ? '12px' : '';
      t.style.width = on ? '2px' : '';
    };
    boxes.forEach((box, i) => {
      box.addEventListener('pointerenter', () => lightTick(i, true));
      box.addEventListener('pointerleave', () => lightTick(i, false));
      // Focus too, so a keyboard walking the list gets the same answer. It
      // rides focusin/focusout because the focus lands on a LINE inside the
      // box, not on the box itself.
      box.addEventListener('focusin', () => lightTick(i, true));
      box.addEventListener('focusout', () => lightTick(i, false));
    });

    const jump = (ev) => {
      const b = ev.currentTarget?.getBoundingClientRect();
      if (!b?.width || !boxes.length) return;
      const pct = ((ev.clientX - b.left) / b.width) * 100;
      let best = 0;
      pcts.forEach((p, i) => { if (Math.abs(p - pct) < Math.abs(pcts[best] - pct)) best = i; });
      boxes[best]?.scrollIntoView({ block: 'start', behavior: 'auto' });
    };
    let railHeld = false;
    railStrip.addEventListener('pointerdown', (ev) => {
      railHeld = true;
      railStrip.setPointerCapture?.(ev.pointerId);
      jump(ev);
    });
    railStrip.addEventListener('pointermove', (ev) => { if (railHeld) jump(ev); });
    const railRelease = (ev) => {
      railHeld = false;
      railStrip.releasePointerCapture?.(ev.pointerId);
    };
    railStrip.addEventListener('pointerup', railRelease);
    railStrip.addEventListener('pointercancel', railRelease);

    // ── THE EXPORT BAR, and what it took with it ──────────────────────────
    // A bar sat under the list, hidden until something was picked, carrying a
    // Preview pane, an Options pane of seven checkboxes (Asks, Replies, Tool
    // calls, Tool results, Times, Header, Capture gaps), a live size readout in
    // approximate tokens, Download and Copy. Removed 2026-09-06 with the
    // selection that fed it.
    //
    // The size readout was the one piece doing work no button could: it moved
    // as cards were picked, so a reader building an excerpt could see it
    // getting too big before pasting. It is worth naming because it is the only
    // part of the bar that answered a question the reader could not answer some
    // other way, and it only had that question to answer because the bar let
    // you build an arbitrary selection.
    //
    // The seven flags are not lost, only unexposed: they are DEFAULTS at the
    // top of this file and every one of them still governs what `markdown`
    // emits for a caller that passes a selection to it.

    el.append(rail, scroll);
    // `destroy` releases the one listener that is not hung on an element inside
    // `el`: see the rail's own note. Everything else here dies with the tree.
    // A host that never calls it leaks one scroll handler per mount, which on a
    // swiper of sessions is a handler per slide visited.
    return {
      el,
      // Re-run the chip pass by hand. The ResizeObserver above covers the
      // normal case, which is the column changing width; this is for the two it
      // cannot see, a web font landing after first paint and a host that mounts
      // the list detached and attaches it later. jsdom has no layout at all, so
      // it is also how the tests drive the pass.
      measure: measureChips,
      // Scroll to the first stretch of the agenda numbered `k`, which is what
      // the host's topic list does on a tap. False where there is no such
      // stretch, so a host can tell a dead tap from a scroll.
      jumpTo: (k) => {
        const sec = sections.find(x => x.k === k);
        if (!sec) return false;
        sec.el.scrollIntoView?.({ block: 'start', behavior: 'auto' });
        return true;
      },
      destroy: () => {
        window.removeEventListener('scroll', onScroll, true);
        sizeObs?.disconnect();
        if (measureFrame) cancelAnimationFrame(measureFrame);
      },
    };
  }

  // ── There is no takeover, and there was never a reason for one ────────────
  //
  // `open()` mounted this same list over everything, and exactly one thing in
  // the estate called it: the deck's own header button. So the route read
  // list -> deck -> a second copy of the list, and a reader who went forward
  // twice arrived back where they started, differently drawn. Reported three
  // times across 2026-09-01, and each time this file answered by making the two
  // copies look more alike, which only made the second one harder to explain.
  //
  // Its comment claimed a second caller, the app's Sessions pane. That was
  // false: the pane mounts alpineComponents/session-brief.js, which mounts
  // `index()` inline like every other host.
  //
  // The list has one mount per host and the deck no longer offers a route to
  // another. Dismissing the deck is the way back to the list it was entered
  // from. The deck keeps its own index sheet on the header mark, and that is
  // not a third copy: it is a dropdown that jumps between slides.

  window.sessionExport = { model, markdown, index, cardStretches, DEFAULTS };
})();
