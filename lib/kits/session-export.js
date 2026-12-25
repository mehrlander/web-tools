// session-export.js: a session as a list of exchanges, plus the pure function
// that turns any part of one into markdown.
//
//   sessionExport.model(record)               -> {cards, flat, cardOf, cardStart}
//   sessionExport.index(record, opts)         -> {el, measure, destroy}  the list
//   sessionExport.markdown(record, sel, opts) -> string     pure; sel = Set|array|null
//
// A row opens its line in a panel and its exchange in the deck; the list has no
// copy control. Nothing in the estate calls `markdown()`: whether a session
// excerpt should be carried anywhere is the owner's open question.
//
// Framework-free and DOM-rendering, loaded via gh.load after session-render.js,
// swipe-deck.js (whose `h` it borrows) and chat-render.js (its chip and roles).
//
// ── What the output says about itself ─────────────────────────────────────
// A record is a capture, not a transcript: older schemas cut prompts, prose and
// result bodies to a cap, and from schema 16 media bytes and the harness's
// repeated copies are left out. An excerpt pasted into another session carries
// none of that, so the header block names the record, states the bound, and with
// `caveats` carries the record's own capture gaps.
//
// Which turns to take is the selection's; the flags govern how much of each
// renders. Bodies default off, since they are most of the bytes, and arguments
// on, since a Bash turn with no command in it says nothing.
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

  // How much of a turn markdown() writes: a call's arguments and result body,
  // each turn's clock, the header block and the record's capture gaps. Which
  // turns are in is its `sel`; `asks` and `replies` are read by nothing.
  const DEFAULTS = { asks: true, replies: true, args: true,
                     bodies: false, stamps: true, head: true, caveats: true };

  // ── The list ───────────────────────────────────────────────────────────────
  // Indices are positions in `flat`, which is the cards flattened, so a turn index
  // and a card index talk about the same sequence.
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
    // A rule marks a gap, not a card boundary: the reader on the other end needs to
    // know where turns were dropped.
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
  // One row per card, titled by sessionRender's outline.
  //
  // A title derived from tool calls rather than from prose is a weaker claim, so
  // it is styled as one.

  // A title derived from tool calls rather than from prose is a weaker claim,
  // so it is styled as one. The reader can tell at a glance which rows the
  // session actually narrated and which are the renderer's best effort.
  const TITLE_CLS = {
    'lead-sentence': 'text-base-content',
    'tool-calls': 'text-base-content/50 italic',
    'lead-short': 'text-base-content/50 italic',
    none: 'text-base-content/40 italic',
  };

  // Role, as a word, coloured only on the word itself: Claude's in its own clay.
  // Nothing runs down the row's left edge.
  const ROLE_WORD = { user: 'You', assistant: 'Claude', tool: 'Tool', meta: 'Note' };

  const ROLE_CLS = {
    user: 'text-primary', assistant: '',
    tool: 'text-base-content/40', meta: 'text-warning',
  };

  // The row's gutter glyph, by chat-render's ROLES: primary for the ask, clay for
  // the reply, neutral for the rest.
  const roleOf = (role) => window.chatRender.ROLES[role] || window.chatRender.ROLES.meta;

  // `mt` is optical, not structural: the glyph hangs beside a line of text and
  // has to sit on its baseline, and the ask runs a size larger than the reply.
  function leadIcon(role, mt) {
    const { icon, tint } = roleOf(role);
    const el = h('i', { class: 'ph ' + icon + ' text-[11px] leading-none ' + mt + (tint ? ' opacity-80' : ' opacity-40') });
    if (tint) el.style.color = tint;
    return el;
  }

  // ── One line of markdown, reduced for a row and still emphasised ──────────
  // readAloud.speechText is the estate's one markdown-to-prose pass, and it takes
  // `**` off too. What an author set bold is the half a reader scans for, so the
  // runs are split on emphasis first and reduced one at a time. speechText trims,
  // so the whitespace at each boundary is carried across by hand.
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
      // Either side of the boundary, because emphasis puts the space on the outside:
      // `Yes. **A term**` splits into a run ending in a space and one that starts with
      // a letter.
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
    if (role === 'assistant') el.style.color = roleOf(role).tint;
    return el;
  }

  // ── Which stretch of the agenda each card belongs to ──────────────────────
  // The agenda (web-tools-private sessions/topics/) is the session as stretches of
  // user turns, each naming its topic (RepoSessionsCache.topicStretches). A card
  // opens on one user turn, so it belongs to the last stretch that began at or
  // before its ask: by `at` where the stretch has one, else by the stretch's turn
  // index looked up in the record's prompts, else by the card's own count of asks.
  // A card with no ask stays with the stretch before it. Pure; -1 for every card
  // when there is no agenda.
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

  /**
   * The overview, as an element the caller mounts wherever it likes.
   *   opts.onOpen(i)   tapping a card's title or its deck glyph; omit and
   *                    neither is a link
   *   opts.agenda      the session's topic stretches, drawn as section headers
   *   opts.notes       Gemini's turn summaries, { [ask.at]: {summary, headline} },
   *                    drawn as one more line on each row they name; a list
   *                    where turns share an instant, taken in row order
   * Returns { el, measure, destroy }. A caller that unmounts it calls
   * destroy(), which drops the one listener hung on the window.
   */
  function index(record, opts = {}) {
    const m = model(record);
    const line = SR().cardOutline(m.cards);
    const o = { ...DEFAULTS, ...opts };

    const el = h('div', { class: 'flex h-full flex-col min-h-0' });

    // ── The peek panel ────────────────────────────────────────────────────────
    // One panel, moved: appended into whichever card owns the open line, whose box
    // is the positioned ancestor, so it hangs under that line and scrolls with the
    // list. A panel and not a tip, since a reply's links need a tap: focusable
    // triggers, `aria-expanded`, Escape, and a close button.
    const peekBody = h('div', {});
    const peekTitle = h('span', { class: 'text-[11px] uppercase tracking-wide text-base-content/50' });
    const peekShut = h('button', {
      class: 'btn btn-ghost btn-xs btn-circle -mr-1 text-base-content/40',
      'aria-label': 'Close', 'data-title-tip': 'Close',
    }, h('i', { class: 'ph ph-x text-sm' }));
    const peek = h('div', {
      // A measure, not the card's width: 34rem is about 68 characters at this size.
      // `left` and `right` are both set, so a narrow screen keeps the full span.
      class: 'hidden absolute left-2 right-2 z-30 max-w-[34rem] max-h-[min(60vh,26rem)] overflow-y-auto '
        + 'overscroll-contain scrollbar-thin rounded-xl border border-base-300 bg-base-100 '
        + 'px-3 pb-3 pt-2 shadow-xl',
      role: 'group',
    },
      h('div', { class: 'mb-1 flex items-center justify-between gap-2' }, peekTitle, peekShut),
      peekBody);
    // ── Hover on a fine pointer, tap on a coarse one ──────────────────────────
    // A dwell before opening, so a pointer crossing the row does not flash a panel
    // at it, and a grace after leaving both the trigger and the panel, so the panel
    // can be entered. Gated on `(hover: hover)`, since a touch screen synthesises a
    // hover on tap and the panel would open and shut in one gesture.
    const HOVER_MS = 140, LEAVE_MS = 220;
    let hoverT = null, leaveT = null;
    const canHover = () => !window.matchMedia || window.matchMedia('(hover: hover)').matches;
    let peekAt = null;                      // { key, trigger }
    const shutPeek = () => {
      clearTimeout(hoverT);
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
      clearTimeout(hoverT);
      if (peekAt && peekAt.key === key) return shutPeek();
      shutPeek();
      peekTitle.textContent = label;
      peekAt = { key, trigger };
      // A body of its own, so a line that is still being drawn when the panel
      // moves on draws into nothing.
      const body = h('div', {});
      (async () => fill(body))().catch((e) => {
        window.__note?.(e, { where: 'the session outline', why: 'A line did not open' });
        body.textContent = 'This line did not open: ' + (e?.message || e);
      });
      peekBody.replaceChildren(body);
      host.append(peek);
      peek.style.top = (trigger.offsetTop + trigger.offsetHeight + 6) + 'px';
      peek.classList.remove('hidden');
      peek.scrollTop = 0;
      trigger.setAttribute('aria-expanded', 'true');
      const rule = host.querySelector(':scope > .pointer-events-none');
      if (rule) rule.style.opacity = '1';        // and it stays lit while open
    };
    peekShut.addEventListener('click', (e) => { e.stopPropagation(); shutPeek(); });
    const armLeave = () => { clearTimeout(leaveT); leaveT = setTimeout(shutPeek, LEAVE_MS); };
    // Gated like the trigger's pair below: lifting a finger fires pointerout with a
    // null relatedTarget, which would shut the panel after a tap inside it.
    peek.addEventListener('pointerover', () => { if (canHover()) clearTimeout(leaveT); });
    peek.addEventListener('pointerout', (e) => {
      if (!canHover()) return;
      if (!peek.contains(e.relatedTarget)) armLeave();
    });
    // Dismissal, hung on the component root rather than on `document`: this list is
    // mounted per swiper slide, so a document listener would outlive every copy.
    // Capture phase, since a trigger stops propagation. The open panel's own trigger
    // is left out, or this would shut the panel and the click after it reopen it.
    el.addEventListener('pointerdown', (e) => {
      if (peekAt && !peek.contains(e.target) && !peekAt.trigger.contains(e.target)) shutPeek();
    }, true);
    el.addEventListener('keydown', (e) => {
      // Taken, so a deck under the list does not close on the same key.
      if (e.key === 'Escape' && peekAt) { e.preventDefault(); shutPeek(); }
    });

    // `role` and a tabindex: the compaction line is a trigger too, and Safari sizes
    // a button from its unclipped content.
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
      // No open on focus: focus lands before click, so a tap would open on the focus
      // and shut on the click.
      return el;
    };

    // ── the card list ──
    const list = h('div', { class: 'flex flex-col' });
    // Every clamped line, with the chip that reports what its clamp hid. Filled
    // as the rows are built and walked once by measureChips below.
    const chips = [];

    // ── The chip, and what it reports ─────────────────────────────────────────
    // The row's lines are clamped by CSS, so what a clamp hid is measured off the
    // rendered line (measureChips below). The text is cut to what the clamp was
    // going to show, less room for the chip, and the chip follows it inline. The
    // original children are kept so a re-measure can put them back.
    const withChip = (el) => {
      const chip = window.chatRender.moreChip(0, false, 'Read the rest of this line');
      chip.hidden = true;
      chip.classList.add('not-prose');
      chips.push({ el, chip, orig: [...el.childNodes].map(n => n.cloneNode(true)) });
      return el;
    };
    // The row elements, in order, which is what the rail below reads to say
    // which card the reader is standing on and what it scrolls to on a tap.
    const boxes = [];

    // ── The agenda as sections, one per stretch, each under its own header ────
    // The header sticks inside its section, so it leaves with its own cards and the
    // next takes its place. It sticks under the host's chrome.
    const agenda = Array.isArray(o.agenda) ? o.agenda.filter(x => x && x.topic) : [];
    const stretchOf = cardStretches(agenda, m.cards, record);
    const STICK = 'var(--chrome-h,0px)';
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
        ...(tip ? { 'data-title-tip': tip } : {}),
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

      // The row is the ask's own words, clamped. A card with no ask (the capture note,
      // the closing summary) keeps the titler's line.
      const ask = turns.find(t => t.role === 'user');
      const lead = (ask?.md || '').trim() || card.title;

      const title = h('div', {
        // One treatment for every ask. A card with no ask keeps the heavier line, since
        // its sentence is the card's heading. No `block` beside `line-clamp-2`: both set
        // `display`, and the clamp would not apply. `w-fit max-w-full` lets a short
        // ask's fill hug it and a long one wrap.
        class: (ask ? 'w-fit max-w-full ' : 'w-full ') + 'text-left leading-snug line-clamp-2 '
          + (ask ? 'text-[13px] font-normal '
                 : 'text-[15px] font-medium sm:text-sm ')
          + (ask ? '' : (TITLE_CLS[card.source] || '')),
      }, lead);
      // Blue is what the owner said. The row is a preview and cannot call chat-render,
      // since markdown and a two-line clamp do not compose, so it carries that kit's
      // marks itself: the same color-mix off the theme's primary, radius and padding.
      // Inline rather than a class, so it tracks a theme change.
      if (ask) {
        title.style.background = 'color-mix(in oklch, var(--color-primary, currentColor) 11%, transparent)';
        title.style.padding = '3px 5px';
        title.style.borderRadius = '3px';
        title.style.color = 'color-mix(in oklch, var(--color-primary, currentColor) 78%, black)';
      }
      // A card with no ask takes its role's glyph.
      const leadMark = leadIcon(ask ? 'user' : card.role, ask ? 'mt-[7px]' : 'mt-[5px]');

      const replies = turns.filter(t => t.role === 'assistant');

      // One clamped line of the reply, the last one: a work exchange usually opens
      // with the sentence that introduces the work, and the last turn is the answer.
      const last = replies[replies.length - 1];
      const answer = last && (window.readAloud?.speechText?.(last.md) || last.md || '')
        .replace(/\s+/g, ' ').trim();
      const turnsWord = card.turns + (card.turns === 1 ? ' turn' : ' turns');

      // A count, set like the clock beside it: a readout, with nothing to tap.
      const expand = h('span', {
        class: 'inline-flex shrink-0 items-center font-mono text-xs text-base-content/50',
      }, turnsWord);

      // Two cells, not a nested row: the mark rides the row's own gutter beside the
      // ask's, so both texts start on one edge.
      const replyMark = answer ? h('i', { class: 'ph ph-sparkle mt-[9px] text-[11px] leading-none',
                                          style: 'color:' + roleOf('assistant').tint }) : null;
      const replyText = answer
        ? richLine(last.md, 'mt-1.5 line-clamp-1 text-[13px] leading-snug text-base-content/70')
        : null;

      // ── Where the exchange arrived, on the reply's own side ───────────────────
      // One line per closing state, under the reply it closes. Deduped by key, last
      // claim winning: two turns closing on one state are two versions of one offer,
      // and the later is the live one.
      const closings = [];
      for (const c of (card.states || [])) {
        const at = closings.findIndex(x => x.key === c.key);
        if (at === -1) closings.push(c); else closings[at] = c;
      }
      const CS = window.ClosingState;
      const stateEls = [];
      for (const c of closings) {
        // A disc in the state's colour, not the emoji, which competes with the
        // sparkle above it. `mt-[10px]` centres it between the line box and the ink.
        const mark = h('span', {
          class: 'mt-[10px] block size-[6px] shrink-0 justify-self-center rounded-full',
          'aria-hidden': 'true' });
        mark.style.background = CS?.HUE?.[c.key] || 'transparent';
        //
        // Indented one step under the reply, whose passage it is. The bold lead stays,
        // because the line has to survive without its colour.
        const line = richLine(c.text, 'mt-1 line-clamp-1 text-[13px] leading-snug text-base-content/70');
        stateEls.push(h('div', {
          class: 'col-start-2 grid min-w-0 gap-x-1.5',
          style: 'grid-template-columns:11px minmax(0,1fr)',
        }, mark, line));
      }

      // ── What Gemini made of the exchange ──────────────────────────────────────
      // Gemini summarises every turn (web-tools-private sessions/topics/, `turns`),
      // and the host hands those in as `notes`, keyed by the ask's own `at`. One more
      // clamped line, in grey and under Gemini's own mark, since it is a reading of
      // the exchange and not part of it. Turns that share an instant arrive as a list,
      // one per row in order.
      let note = ask && o.notes ? o.notes[ask.at] : null;
      if (Array.isArray(note)) note = note[(notesSeen[ask.at] = (notesSeen[ask.at] || 0) + 1) - 1] || null;
      const noteMark = note ? (window.assistantMark?.el?.('gemini', {
        cls: 'mt-[7px] block size-[11px] text-base-content/45', color: 'currentColor' })
        || h('i', { class: 'ph ph-sparkle mt-[7px] text-[11px] leading-none text-base-content/45' })) : null;
      const noteLine = note
        ? h('span', { class: 'mt-1 line-clamp-2 text-[13px] leading-snug text-base-content/60',
                      'data-turn-note': '1' }, note.summary)
        : null;

      // ── Where the context was compacted ───────────────────────────────────────
      // One quiet line per compaction inside this exchange. Its panel carries the
      // summary whole. It sits above the reply when it came before it, and under the
      // reply's closing lines otherwise.
      const comps = turns.filter(t => t.role === 'compaction').map((c) => ({
        c,
        mark: h('i', { class: 'ph ph-arrows-in-line-vertical mt-[7px] text-[11px] leading-none text-base-content/40' }),
        line: h('span', { class: 'mt-1 w-fit max-w-full truncate font-mono text-xs text-base-content/50',
                          'data-compaction': c.at || '' }, SR().compactionLabel(c)),
      }));
      const compEls = (before) => comps
        .filter(x => (!last || x.c.at < last.at) === before)
        .flatMap(x => [x.mark, x.line]);

      // A grid, so every glyph is in one gutter and every text on one edge. Not a
      // button: the row holds triggers of its own.
      const row = h('div', {
        // A stable hook, since the row stopped being the control that named
        // itself: `aria-label="Open card N"` went with the button.
        'data-card': String(ci + 1),
        class: 'grid min-w-0 grow gap-x-1.5 text-left',
        // 11px and gap-x-1.5 make 17, which is chat-render's LEAD_INDENT.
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
        // A role word only where the card has no ask, which is the one case the lead
        // does not name itself.
        h('div', { class: 'col-start-2 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5' },
          ask ? '' : roleTag(card.role),
          card.ts ? h('span', { class: 'font-mono text-xs text-base-content/50' }, [card.day, card.ts].filter(Boolean).join(' ')) : '',
          expand,
          card.ran ? h('span', { class: 'font-mono text-xs text-base-content/50 truncate' }, card.ran) : ''));


      const go = opts.onOpen ? h('button', {
        class: 'btn btn-ghost btn-sm btn-circle shrink-0 -mr-1 text-base-content/30 hover:text-primary',
        'data-title-tip': 'Read card ' + (ci + 1) + ' in the deck',
        'aria-label': 'Read card ' + (ci + 1) + ' in the deck',
      }, h('i', { class: 'ph ph-cards-three text-lg' })) : '';
      if (opts.onOpen) go.addEventListener('click', () => opts.onOpen(ci));

      const rail = h('div', { class: 'flex shrink-0 items-start' }, go);

      // No band behind the head: a tint washes the blue ask sitting on it.
      const head = h('div', {
        class: 'grid items-start gap-2.5',
        style: 'grid-template-columns:minmax(0,1fr) auto',
      }, row, rail);
      // A hairline between items, and a strip at the card's own edge that lights on
      // hover and stays lit while the panel is open. The step is /40: `/25` is not one
      // Tailwind generates.
      const scope = h('div', {
        class: 'pointer-events-none absolute inset-y-1 left-0 w-[3px] rounded-full '
          + 'bg-base-content/40 opacity-0 transition-opacity group-hover:opacity-100' });
      const box = h('div', {
        // scroll-mt is what the rail's jump lands against: the top of the scroller is
        // under the rail and, in document flow, under the host's chrome.
        class: 'group relative mb-0.5 border-b border-base-200 py-1 pl-3 pr-2.5 last:border-b-0 '
          + 'scroll-mt-[calc(var(--chrome-h,0px)+2rem)]',
      }, scope, head);
      // ── One panel per line, carrying that line whole ──────────────────────────
      // The deck reads the exchange whole; the panel un-clamps one line of it.
      //
      // The ask is restyled after it is drawn: chat-render's dense mode sets a prompt
      // at 11px in a `<pre>` with every double space shown. Here it takes the reading
      // size, and runs of spaces that do not start a line are squeezed.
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
      // The chip is the trigger, so the panel opens only on purpose, and only where
      // the clamp hid something. The turn's own clock labels it, not the card's.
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


      // Under a sticky header, a card the rail scrolls to must land below it.
      // Two lines of header is the most it draws, so that is the margin.
      if (k >= 0) box.style.scrollMarginTop = 'calc(var(--chrome-h,0px) + 3.25rem)';
      into.append(box);
      boxes.push(box);
    });

    // CONTAINED, for a page opened in a phone's sheet: a pull past the top of
    // the turns otherwise chains to the host and dismisses the sheet
    // (docs/ios-sheet-drags.md, path 2).
    const scroll = h('div', { class: 'min-h-0 grow overflow-y-auto overscroll-contain' }, list);

    // ── The session's own timeline ────────────────────────────────────────────
    // One tick a card, placed by when it happened across the session's span, so a
    // burst reads as a cluster and an hour away as a gap. It lives here and not in
    // the host because it needs the card boxes and the instants. It is a control:
    // tapping or dragging scrolls to the nearest card.
    const railTicks = h('div', { class: 'absolute inset-0' });
    // One element per card, kept so a row can light its own; see lightTick.
    const tickEls = [];
    const railHere = h('div', {
      // Full strength, wider and taller than a tick, so a cluster still says
      // which card the rail is naming.
      class: 'absolute top-1/2 hidden w-[3px] h-3 -translate-y-1/2 -translate-x-px rounded-full bg-primary',
    });
    const railStrip = h('div', {
      // touch-none, or the drag belongs to the scroller behind it.
      class: 'relative h-4 flex-1 cursor-pointer touch-none',
      'data-title-tip': 'The session, start to end. Tap or drag to move through it.',
    },
      h('div', { class: 'absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-base-content/20' }),
      railTicks, railHere);
    const railA = h('span', { class: 'shrink-0 font-mono text-[9px] tabular-nums text-base-content/30' });
    const railB = h('span', { class: 'shrink-0 font-mono text-[9px] tabular-nums text-base-content/30' });
    const rail = h('div', {
      // Sticky at the height of the host's own chrome, which sessionBrief publishes as
      // --chrome-h; a host with none gets 0.
      class: 'sticky top-[var(--chrome-h,0px)] z-20 hidden shrink-0 items-center gap-1.5 '
        + 'border-b border-base-200 bg-base-100 px-3 py-1.5',
    }, railA, railStrip, railB);

    // ── Placing the ticks ─────────────────────────────────────────────────────
    // The span is the record's, start to end. A card with no instant is placed by
    // its index: the renderer's closing summary is the one such card a record has,
    // and it is last. Where nothing is dated the rail spaces evenly and drops its
    // clock labels.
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

    // ── Where the reader is standing ──────────────────────────────────────────
    // The rail's bottom edge is the reference line, in viewport coordinates, since
    // which box scrolls differs by host. The card the line falls inside, not the
    // last one that started above it.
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
    // Capture on the window catches both layouts, since a scroll event does not
    // bubble. It outlives this element, so `destroy` releases it.
    window.addEventListener('scroll', onScroll, true);
    requestAnimationFrame(readHere);

    // ── What the line is not showing, counted exactly ─────────────────────────
    // Where the clamp cut is found by a binary search on a Range, whose last client
    // rect says whether an offset is still on a visible line. Every probe is a read
    // and the pass writes nothing until it is done, so it is one reflow. CHIP_ROOM
    // is the room the chip needs, in characters of the text it follows.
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
    // Cut to `m.keep` and hang the chip off the end. Safe to run again on a placed
    // mark: the chip and its lead-in come off first.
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
      // Restored first: a cut line asked whether it overflows answers no. Only the
      // lines a pass cut, so the first pass rewrites none.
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
        // Nothing would be left in front of the chip.
        if (m.to <= CHIP_ROOM) continue;              // nothing to cut, or no layout
        m.keep = wordCut(m.c.el.textContent, m.to - CHIP_ROOM);
        if (m.full - m.keep <= 0) continue;
        place(m);
        placed.push(m);
      }
      // CHIP_ROOM is an estimate, and a chip that wraps is hidden by the clamp, so any
      // line still overflowing is cut again, twice at most.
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
    requestAnimationFrame(remeasure);
    // Observed on the SCROLLER rather than on the window: this list is mounted
    // inside a swiper slide and a deck panel as well as on a page, so its column
    // changes width without the window doing anything.
    const sizeObs = typeof ResizeObserver === 'function'
      ? new ResizeObserver(remeasure) : null;
    sizeObs?.observe(scroll);

    // ── Hovering a row lights its tick ────────────────────────────────────────
    // Inline style, not a class: a utility first added by script may generate no
    // rule. Neutral, where the position marker is primary. enter and leave, not over
    // and out, which would fire on every crossing inside the row.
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


    el.append(rail, scroll);
    return {
      el,
      // Runs the chip pass by hand, for a web font landing after first paint or a
      // host that mounts the list detached.
      measure: measureChips,
      destroy: () => {
        window.removeEventListener('scroll', onScroll, true);
        sizeObs?.disconnect();
        if (measureFrame) cancelAnimationFrame(measureFrame);
      },
    };
  }


  window.sessionExport = { model, markdown, index, cardStretches, DEFAULTS };
})();
