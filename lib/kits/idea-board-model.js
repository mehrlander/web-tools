// idea-board-model.js — what an idea board (docs/idea-board.md) holds and what a
// reader's stars and notes on it become, apart from any page that draws it. Two
// draw one: alpineComponents/idea-board.js, the form's own page, and
// pages/inspection.html. A star or a note made on either is on the other, since
// both keep them here under one key, and both answer a pick call in one shape.
//
//   IdeaBoardModel.load()         the kits this one draws on, those not yet loaded
//   .read(board)                  the board, its numbers checked and each idea given
//                                 `src` (an SVG sketch, as an image) or `html` (an
//                                 HTML one, cleaned)
//   .readAt(address)              that board's JSON, through the viewer's token
//   .openCall(address)            { call, at, board, answers, sent, err } for a pick
//                                 call: `board` the address it names, `sent` the
//                                 latest answer, `err` why the answers did not read
//   .idea(B, n), .role(B, n)      an idea by number; 'base', the graft's text, or ''
//   .commentary(d), .prose(t)     an idea's commentary; a text as cleaned HTML
//   .sketchHTML, .chipHTML, .briefHTML, .proposedHTML, .noteBox   markup
//   .key(addr, B), .kept, .keep   the browser's copy, by the address without its ref
//   .start(B, sent, kept)         the { picks, notes } a reader starts from
//   .toggled(picks, n)            the picks with n in or out
//   .text(B, addr, a), .copyLabel(a, copied)   the Copy button's text and label
//   .answer(B, a), .has(a)        a pick call's answer from { picks, notes }
//   .sendState(c, B, a, sending)  { closed, sent, can, label, tip } for Send
//   .send(c, B, a)                posts it, and returns the line as filed
//   .noteKeeper({ get, set })     the note boxes, a slide's and its twin's, and
//                                 their microphone: bind(el, k), dictate(k), stop()
//
// A note is keyed by its idea's number, or by 'selection'. Attaches to
// window.IdeaBoardModel, loaded via gh.load('kits/idea-board-model.js').
(() => {
  if (window.IdeaBoardModel) return;

  const esc = s => window.esc(s);
  const token = () => window.GH.token();
  async function load() {
    const g = window.gh;
    if (!window.GuideRender) await g.load('kits/guide-render.js');
    await window.GuideRender.needMarked();   // DOMPurify, for an HTML sketch
    if (!window.UserCalls) await g.load('kits/user-calls.js');
    if (!window.CallMarks) await g.load('kits/call-marks.js');   // book, bulb, speech bubble, stamp
    if (!window.Dictate) await g.load('kits/dictate.js');        // the note box's microphone
    if (!window.CallAnswer) await g.load('kits/call-answer.js');   // postAnswer and prOf, for a pick call
  }

  // ── the board ───────────────────────────────────────────────────────────
  const img = s => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(/xmlns=/.test(s) ? s : String(s).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
  // An HTML sketch is drawn inline, so it can use the page's Tailwind and
  // Phosphor; whatever could run, or send what is typed elsewhere, goes first.
  const clean = html => window.DOMPurify.sanitize(html, { FORBID_TAGS: ['form', 'style'] });
  // An idea's number goes into markup and selectors, so a board whose numbers
  // are not numbers is not drawn.
  function read(B) {
    const num = n => { if (!Number.isInteger(+n) || n === '') throw new Error('An idea of this board is numbered ' + JSON.stringify(n)); return +n; };
    const drawn = d => /^\s*<svg/i.test(d.sketch) ? { src: img(d.sketch), html: '' } : { src: '', html: clean(d.sketch) };
    return { ...B, ideas: B.ideas.map(d => ({ ...d, n: num(d.n), ...drawn(d) })),
      selection: { ...B.selection, pick: B.selection.pick.map(num), grafts: B.selection.grafts.map(([n, w]) => [num(n), w]) } };
  }
  async function readAt(spec) {
    const a = window.RepoAddress.parse(spec);
    if (!a) throw new Error('#src= reads owner/repo[@ref]:path, and this is not one: ' + spec);
    try { return JSON.parse((await new GH({ token: token(), repo: a.repo, ...(a.ref ? { ref: a.ref } : {}) }).get(a.path)).text); }
    catch (e) { throw new Error(`Could not read ${spec}${token() ? '' : ' without a stored GitHub token'}: ${window.GH.why(e)}`); }
  }
  async function openCall(spec) {
    const c = window.RepoAddress.parse(spec);
    if (!c) throw new Error('#user-call= reads owner/repo[@ref]:path, and this is not one: ' + spec);
    const g = new GH({ token: token(), repo: c.repo, ...(c.ref ? { ref: c.ref } : {}) });
    // A closed call has moved to user-calls/closed/, and its board still opens.
    let call, path = c.path;
    try { const f = await window.UserCalls.readAt(g, c.path, GH.FRESH); call = JSON.parse(f.text); path = f.path; }
    catch (e) { throw new Error(`Could not read the call ${spec}${token() ? '' : ' without a stored GitHub token'}: ${window.GH.why(e)}`); }
    const board = call.board?.ideas;
    if (!board) throw new Error('The call ' + spec + ' names no idea board (board.ideas)');
    const out = { call, board, at: { ...c, path, answers: window.CallAnswer.logPath(call, path) }, answers: [], sent: null, err: '' };
    try { out.answers = await window.UserCalls.answersAt(g, path, GH.FRESH); out.sent = out.answers.at(-1) || null; }
    catch (e) { out.err = 'Could not read the answers: ' + window.GH.why(e); }
    return out;
  }
  const idea = (B, n) => B.ideas.find(d => d.n === n);
  // What the board's own selection made of idea n: 'base', the graft's text, or ''.
  const role = (B, n) => B.selection.pick.includes(n) ? 'base' : (B.selection.grafts.find(([g]) => g === n) || [])[1] || '';

  // ── its words ───────────────────────────────────────────────────────────
  // A commentary's formatting: paragraphs at blank lines, line breaks kept,
  // the marks markdownHtml.line reads, everything else escaped.
  const prose = t => String(t || '').trim().split(/\n\s*\n/).map(p => '<p>' + window.markdownHtml.line(p, { code: 'rounded bg-base-200 px-1 font-mono text-[0.9em]' })
    .replace(/\n/g, '<br>') + '</p>').join('');
  // A board whose ideas have encounter and helps in place of commentary
  // (docs/prototypes/md-edit-ideas.json, a write-once record) is read with
  // the two joined as its commentary.
  const commentary = d => d.commentary != null ? d.commentary : [d.encounter, d.helps].filter(Boolean).join('\n\n');
  // [label, text] pairs: the brief's Background and Methodology. A brief of
  // result and musts[] (docs/prototypes/md-edit-ideas.json again) is one
  // unlabelled paragraph: the result, then what a concept must show.
  function briefParts(B) {
    const b = B.brief || {};
    if (b.background || b.methodology) return [['Background', b.background], ['Methodology', b.methodology]].filter(([, t]) => t);
    const musts = (b.musts || []).map(m => /^.[a-z]/.test(m) ? m.charAt(0).toLowerCase() + m.slice(1) : m);
    return [[null, [b.result, musts.length ? 'A concept must show ' + musts.join('; ') + '.' : ''].filter(Boolean).join(' ')]];
  }
  // Each of the four principal differences the design-sprint skill names keeps one color, on an idea's
  // number wherever the number shows (html-style rule 9); any other kind stays neutral. Green is kept for
  // the board's own selection and amber for the reader's stars, so no kind takes either.
  const KIND_TONE = {
    'information structure': ['bg-sky-100', 'text-sky-800'],
    'explanatory mechanism': ['bg-violet-100', 'text-violet-800'],
    'metaphor': ['bg-rose-100', 'text-rose-800'],
    'borrowed form': ['bg-orange-100', 'text-orange-800'],
  };
  const tone = kind => KIND_TONE[String(kind || '').toLowerCase()] || ['bg-base-200', 'text-base-content'];

  // ── its markup ──────────────────────────────────────────────────────────
  const sketchHTML = (d, cls) => d.src ? `<img src="${d.src}" alt="Sketch ${d.n}: ${esc(d.title)}" class="block mx-auto w-auto max-w-full max-h-[55dvh] bg-white ${cls}">` : `<div class="${cls}">${d.html}</div>`;
  // An idea's number on its kind's color; `small` for a row of them.
  const chipHTML = (B, n, { small = false, cls = '' } = {}) => `<span class="inline-grid place-items-center ${small ? 'min-w-5 h-5' : 'min-w-6 h-6'} px-1 rounded-md text-xs font-semibold tabular-nums ${tone(idea(B, n)?.kind).join(' ')}${cls && ' ' + cls}">${n}</span>`;
  // The brief is its Background and its Methodology, a paragraph each under
  // its label, with the board's date beneath.
  const briefHTML = B => `${briefParts(B).map(([label, text]) => `<section class="grid gap-1">${label ? `<h3 class="text-sm font-semibold text-sky-700">${label}</h3>` : ''}<div class="grid gap-3">${prose(text)}</div></section>`).join('')}
        <p class="text-sm flex items-center gap-1"><i class="ph ph-calendar-blank"></i>${esc(B.made)}</p>`;
  // The selection carries no labels (html-style rule 17): each concept it
  // uses is its sketch and its name, the base marked base and a graft
  // followed by what it lends; then the rationale as prose, and the open
  // questions it rests on, a question mark leading each. [data-go] on each
  // concept names its idea, for the host to open.
  function proposedHTML(B) {
    const S = B.selection;
    const item = (n, icon, lends) => `<button data-go="${n}" class="group grid grid-cols-[7rem_minmax(0,1fr)] @lg:grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-2 content-start text-left">
          ${sketchHTML(idea(B, n), 'border border-base-300 rounded-box p-1 overflow-hidden max-h-48')}
          <span class="grid gap-1 content-start">
            <span class="font-semibold group-hover:underline flex items-center gap-2"><i class="ph ${icon} text-emerald-600"></i>${chipHTML(B, n)}<span>${esc(idea(B, n).title)}</span></span>
            ${lends ? `<span>${esc(lends)}</span>` : ''}
          </span>
        </button>`;
    return `<div class="grid gap-4 @lg:grid-cols-3">${S.pick.map(n => item(n, 'ph-anchor-simple')).join('')}${S.grafts.map(([n, w]) => item(n, 'ph-plus', w)).join('')}</div>
        <div class="grid gap-3">${prose(S.rationale)}</div>
        <ul class="grid gap-2">${S.assumptions.map(a => `<li class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2"><i class="ph ph-question text-sky-700 mt-1"></i><span>${esc(a)}</span></li>`).join('')}</ul>`;
  }

  // ── the reader's stars and notes ────────────────────────────────────────
  // Keyed by the board, not the call, so picks made on the board's own link
  // are still there when it is opened on a call.
  const key = (addr, B) => 'idea-board:' + (addr.replace(/@[^:]*/, '') || B.title);
  const kept = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  // '' once kept, else what to tell the reader.
  function keep(k, { picks, notes }) {
    try { localStorage.setItem(k, JSON.stringify({ picks, notes, at: new Date().toISOString() })); return ''; }
    catch (e) { return 'Your picks and notes are not kept in this browser: copy or send them before you leave.'; }
  }
  // The reader starts from the latest answer sent to the call, or from what
  // this browser kept where that is newer: picks changed and not sent.
  function start(B, sent, was) {
    const a = sent && !(was?.at > sent.at)
      ? { picks: (sent.picks || []).map(x => x.n), notes: Object.fromEntries((sent.notes || []).map(x => [x.n ?? 'selection', x.note])) }
      : { picks: was?.picks || [], notes: was?.notes || {} };
    return { ...a, picks: a.picks.filter(n => idea(B, n)) };
  }
  const toggled = (picks, n) => picks.includes(n) ? picks.filter(x => x !== n) : [...picks, n].sort((a, b) => a - b);
  const said = (a, k) => (a.notes[k] || '').trim();
  const has = a => a.picks.length > 0 || Object.values(a.notes).some(v => (v || '').trim());
  function text(B, addr, a) {
    const L = ['Idea board: ' + B.title, 'Board: ' + (addr || 'the sample (pages/demos/idea-board.json)')];
    L.push('Picked: ' + (a.picks.length ? a.picks.map(n => n + ' ' + idea(B, n).title).join(', ') : 'none'));
    for (const d of B.ideas) if (said(a, d.n)) L.push(d.n + ' ' + d.title + ': ' + said(a, d.n));
    if (said(a, 'selection')) L.push('Proposed: ' + said(a, 'selection'));
    return L.join('\n');
  }
  const copyLabel = (a, copied) => copied ? 'Copied' : a.picks.length ? 'Copy ' + a.picks.length + ' picked' : has(a) ? 'Copy notes' : 'Copy';

  // ── sending to a pick call ──────────────────────────────────────────────
  // A pick's id names the card the way user-call.py's `answers` prints it;
  // `n` brings the picks back as the starting state when the call reopens.
  function answer(B, a) {
    const id = n => 'idea ' + n + ' ' + idea(B, n).title;
    const notes = B.ideas.filter(d => said(a, d.n)).map(d => ({ on: id(d.n), n: d.n, note: said(a, d.n) }));
    if (said(a, 'selection')) notes.push({ on: 'selection', note: said(a, 'selection') });
    return { answer: 'Picked', picks: a.picks.map(n => ({ id: id(n), href: '', n })), ...(notes.length ? { notes } : {}) };
  }
  // `c` is openCall's, or null for a board opened on no call.
  function sendState(c, B, a, sending) {
    const now = answer(B, a), same = (x, y) => JSON.stringify(x || []) === JSON.stringify(y || []);
    const sent = !!c?.sent && same(c.sent.picks?.map(x => x.n), now.picks.map(x => x.n)) && same(c.sent.notes?.map(x => x.note), now.notes?.map(x => x.note));
    const closed = !!c && (c.call.status === 'closed' || !!c.call.closed), pr = window.CallAnswer.prOf(c?.call.pr);
    return { closed, sent, can: !!c && !!token() && !sending && !sent && !closed && !!(now.picks.length || now.notes),
      label: closed ? 'Closed' : sending ? 'Sending' : sent ? 'Sent' : !token() ? 'No token' : c?.sent ? 'Send again' : 'Send',
      tip: closed ? 'This call is closed' : !token() ? 'Sending needs a stored GitHub token' : 'Send to the call' + (pr ? ' and ' + pr.label : '') };
  }
  async function send(c, B, a) {
    const { call, at } = c;
    const entry = { ...answer(B, a), board: call.board.ideas, at: new Date().toISOString() };
    const pr = window.CallAnswer.prOf(call.pr);
    const id = call.id || at.path.split('/').pop().replace(/\.json$/, '');
    const comment = pr ? `**User call: ${call.question}**\n\nAnswer: **Picked**, ${entry.picks.length}\n\n`
      + entry.picks.map(x => '- ' + x.id).join('\n')
      + (entry.notes ? '\n\n' + entry.notes.map(x => '> **' + (x.n ? 'Idea ' + x.n : 'Proposed') + ':** ' + x.note).join('\n>\n') : '')
      + `\n\n_${id}, sent from the idea board._` : '';
    return window.CallAnswer.postAnswer({ repo: at.repo, ref: at.ref || 'main',
      path: at.answers, entry, seen: c.answers.length, pr, comment, token: token() });
  }

  // ── the note boxes ──────────────────────────────────────────────────────
  // A note box: a plain textarea with a microphone at its right, as a
  // dictation control sits at the end of the field it fills, and `lead` (an
  // idea card's star) at its left. The microphone always shows, crossed out
  // where the browser has no speech recognizer, so its absence is never
  // mistaken for a page that has not updated. noteKeeper wires both.
  const NO_SR = 'This browser has no speech recognizer. On a phone, the keyboard\'s microphone dictates into the box.';
  const noteBox = (ph, lead = '', { rows = 3, cls = '' } = {}) => `<div class="grid ${lead ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'} gap-x-2 items-start">
      ${lead ? `<div class="flex flex-col">${lead}</div>` : ''}
      <textarea data-note class="textarea w-full text-base${cls && ' ' + cls}" rows="${rows}" placeholder="${ph}"></textarea>
      <button type="button" data-mic class="btn btn-ghost btn-square text-xl"></button>
      <p data-heard class="hidden ${lead ? 'col-start-2' : 'col-start-1'} mt-1 text-sm text-sky-700 italic" aria-live="polite"></p>
    </div>`;
  // `get(k)` reads a note and `set(k, v)` keeps it. The strip and the deck each
  // draw a box for one note, so every write goes to both.
  function noteKeeper({ get, set }) {
    let dict = null;   // { k, h, base } while the microphone is on
    function put(k, v, from) {
      set(k, v);
      document.querySelectorAll(`[data-note="${k}"]`).forEach(b => { if (b !== from) { b.value = v; b.scrollTop = b.scrollHeight; } });
    }
    function bind(el, k) {
      const box = el.querySelector('[data-note]'), mic = el.querySelector('[data-mic]');
      box.value = get(k) || '';
      box.dataset.note = k;
      box.oninput = () => put(k, box.value, box);
      mic.dataset.mic = k;
      el.querySelector('[data-heard]').dataset.heard = k;
      mic.onclick = () => dictate(k);
      paint(k);
    }
    // The browser's own recognizer through kits/dictate.js, which keeps the
    // microphone open across pauses and ends a sentence where the speaker
    // pauses. One note at a time. What is heard is added after the note's
    // text; the words still being heard show under the box, and the box is
    // read-only until the microphone stops, so typing and speech never write
    // the note at once. Stopping keeps the words still being heard. The kit
    // leaves capitals to the engine, which not every engine gives, so a
    // sentence the note or the kit's pause period has just closed is armed
    // for one.
    function dictate(k) {
      if (!window.Dictate?.available()) return paint(k, '', NO_SR);
      const was = dict;
      if (was) { put(was.k, was.base + was.h.flush()); was.h.stop(); dict = null; paint(was.k); }
      if (was?.k === k) return;
      const base = (get(k) || '').replace(/\s*$/, s => (get(k) || '').trim() ? ' ' : '');
      const h = window.Dictate.create({
        onText: t => { put(k, base + t); if (/[.!?]$/.test(t)) h.armCapital(true); },
        onInterim: t => paint(k, t),
        onState: () => { if (!h.listening && dict?.h === h) dict = null; paint(k); },
        onError: m => paint(k, '', 'Dictation stopped: ' + m),
      });
      dict = { k, h, base };
      if (!base.trim() || /[.!?]\s*$/.test(base)) h.armCapital(true);
      h.start();
      paint(k);
    }
    function paint(k, heard = '', err = '') {
      const on = dict?.k === k, can = !!window.Dictate?.available();
      document.querySelectorAll(`[data-mic="${k}"]`).forEach(b => {
        b.innerHTML = `<i class="ph ${on ? 'ph-fill ph-microphone text-error animate-pulse' : can ? 'ph-microphone' : 'ph-microphone-slash text-base-content/40'}"></i>`;
        b.setAttribute('aria-pressed', on);
        b.setAttribute('aria-label', on ? 'Stop dictating' : can ? 'Dictate' : NO_SR);
        b.dataset.titleTip = on ? 'Stop dictating' : can ? 'Dictate' : 'No dictation in this browser';
      });
      document.querySelectorAll(`[data-note="${k}"]`).forEach(b => { b.readOnly = on; });
      document.querySelectorAll(`[data-heard="${k}"]`).forEach(p => {
        p.textContent = err || heard || (on ? 'Listening…' : '');
        p.classList.toggle('hidden', !p.textContent);
        p.classList.toggle('text-error', !!err);
      });
    }
    return { bind, dictate, stop: () => dict?.h.stop() };
  }

  window.IdeaBoardModel = { load, read, readAt, openCall, idea, role, commentary, prose, tone, sketchHTML, chipHTML, briefHTML, proposedHTML, noteBox,
    key, kept, keep, start, toggled, has, text, copyLabel, answer, sendState, send, noteKeeper };
})();
