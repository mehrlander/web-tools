// kits/held-edits.js — a document's held edits, on the document as it reads
// (window.HeldEdits).
//
// A HELD EDIT is an edit to a document whose wording waits for the owner's
// sign-off: a doc hold or release (kits/doc-releases.js) names the document as
// `file` and carries its edits as { from, to } pairs.
//
// Each edit opens on arrival as a kits/md-diff.js container at its paragraph,
// with a chip holding the edit's number (which drops a panel-tip at the number
// with what the edit does, its hold's backstory and the reader's note), Confirm
// and Discard. A head line
// counts the held edits per record and says how many of them were not found in
// the text, links the record, records the answer once the reader has decided,
// and hides or shows them all; it is drawn in the host's header where the host
// gives it a place (paintHead), and at the head of the document otherwise.
//
// The decisions are drafts kept per browser ('map:call-answer:<id>') until they
// are recorded.
//
//   HeldEdits.mark(box, md, { file: { repo, ref, path }, token, call, head, onChange })
//                                   -> { count }: draws the edits on `box`, the
//                                      rendered markdown of `md`. `call` (an id)
//                                      draws that call's edits alone; `head:
//                                      false` leaves out the head line, for a
//                                      host that draws its own (the Docs view's
//                                      document card, alpineComponents/
//                                      held-doc.js); `onChange(call)` runs after
//                                      a chip changes a decision; `always`
//                                      draws them past the reader's switch;
//                                      `held` says `md` is the call's branch
//                                      copy (file.ref its branch), where each
//                                      edit's `to` is found and drawn against
//                                      its `from`; `front`, the YAML front
//                                      matter a host stripped from `md`, lets
//                                      an edit inside it be drawn at the head
//   HeldEdits.unmark(box)           -> box, as rendered
//   HeldEdits.on() / setOn(on)      -> the reader's switch, per browser
//   HeldEdits.draft(call)           -> { decisions, notes, note, comment }, the
//                                      chips' decisions as kept in this browser
//   HeldEdits.story(button, call, i, { into })  wires a button to a panel of edit
//                                      i's reason and backstory, without the note
//   HeldEdits.forget(call)          -> drops that draft, once its answer is recorded
//
// Recording goes through CallAnswer.releaseCall with the chips' decisions, so the
// document's Record, the Docs view's Approve and the call's form write one
// answer line the same way.
// With no token the reading is left as rendered. Records that could not be read
// are said on the head line, since the document would otherwise look settled.
// Depends on kits/user-calls.js,
// kits/md-diff.js and kits/call-answer.js, each loaded on demand.
(() => {
  if (window.HeldEdits) return;

  const KEY = 'wt:heldEdits';
  // A redraft of a proposition keeps its id, so its draft is in the key.
  const draftKey = (c) => 'map:call-answer:' + c.id + (c.proposition?.draft > 1 ? '@' + c.proposition.draft : '');
  const DEFAULT_NOTE = 'Apply the verdicts as given.';
  const TONE = 'border-orange-500/40 bg-orange-500/15 text-orange-700';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const esc = (s) => window.esc(s);
  const load = (p) => window.gh?.load?.(p);
  const tokenOf = (t) => t ?? window.GH.token();
  const toast = (...a) => window.Alpine?.store?.('toast')?.(...a);

  const on = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
  const setOn = (v) => {
    try { v ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, 'off'); } catch { /* private mode */ }
    for (const box of document.querySelectorAll('[data-held-reading]')) if (box.__held) mark(box, box.__held.md, box.__held.opts);
  };

  // The draft: { decisions, notes, note, comment }.
  function state(c) {
    const n = (c.edits || []).length;
    let held = null;
    try { held = JSON.parse(localStorage.getItem(draftKey(c)) || 'null'); } catch { /* none kept */ }
    const fit = (a, d) => (Array.isArray(a) && a.length === n ? a : Array(n).fill(d));
    return { decisions: fit(held?.decisions, 'open'), notes: fit(held?.notes, ''),
             note: held ? held.note || '' : DEFAULT_NOTE, comment: held?.comment ?? !!c.pr };
  }
  function save(c, s) {
    try { localStorage.setItem(draftKey(c), JSON.stringify({ decisions: s.decisions, notes: s.notes, note: s.note, comment: s.comment })); }
    catch { /* kept for this visit only */ }
  }
  const branchOf = (c) => { const m = /@([^:]+):/.exec(String(c.file || '')); return m ? m[1] : ''; };

  function unmark(box) {
    if (!box) return box;
    for (const h of box.querySelectorAll('[data-held-edit-box]')) {
      if (h.__el?.dataset?.heldFm != null) h.remove();
      else if (h.__el) h.replaceWith(h.__el, ...(h.__rest || []));
      else h.remove();
    }
    for (const ph of box.querySelectorAll('[data-held-fm]')) ph.remove();   // one a stopped mark left
    headOf(box)?.remove();
    return box;
  }

  // Where an edit sits on the reading: the rendered element(s) its text
  // became, and the two sides md-diff draws there. `held` says the reading
  // is the call's own branch, where the edit's `to` is the text; otherwise
  // it is main's, where its `from` is.
  //
  // First the block the edit names or lies inside: the first unused p, li,
  // blockquote or heading whose text is the block's, rendered. An edit
  // spanning more than one block (a paragraph and the rule under it, a
  // bullet with its sub-bullets, a fence inside an item) is no one block's
  // text and lies inside none, so every such edit went undrawn and the
  // reading showed the old text with no mark (CONVERSATION.md's opening and
  // Closing state, 2026-12-07). For those, the edit's own text is rendered
  // and matched to a run of sibling elements, as many as it renders to.
  function locate(box, D, md, e, used, held = false, front = '') {
    const want = held ? e.to : e.from, other = held ? e.from : e.to;
    if (!want) return null;
    // Parsed in a <template>, which is inert: its content loads no image and
    // runs no handler, and only its text and shape are read here.
    const inert = (h) => { const t = document.createElement('template'); t.innerHTML = h; return t.content; };
    const rendered = (s) => inert(window.markdownHtml(s));
    const shown = (s) => flat(rendered(s).textContent);
    const free = (x) => !used.has(x) && !x.closest('[data-held-edit-box]');
    // An edit inside the YAML front matter, which the reading does not
    // render (a skill's `description:`, 537f7a2a-doc-hold-skill and
    // -wt-tend-closed-calls, 2026-12-16), is drawn as YAML at the reading's
    // head, where the front matter stands in the file. The placeholder it
    // replaces is removed again by unmark. A host that strips the front
    // matter before rendering hands it over as opts.front.
    const fm = front || /^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/.exec(md)?.[0] || '';
    if (fm && fm.includes(want) && !(front ? md : md.slice(fm.length)).includes(want)) {
      const ph = document.createElement('div');
      ph.dataset.heldFm = '';
      box.prepend(ph);
      const yaml = (s) => '```yaml\n' + s + '\n```';
      return { el: ph, rest: [], oldMd: yaml(e.from), newMd: yaml(e.to) };
    }
    const blocks = [...D.blocks(md, { items: true }), ...D.blocks(md)];
    const els = [...box.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6')].filter(free);
    const whole = blocks.find((b) => flat(b.text) === flat(want));
    const b = whole || blocks.find((x) => x.text.includes(want));
    if (b) {
      const text = shown(b.text);
      const el = els.find((x) => flat(x.textContent) === text);
      if (el) {
        const swap = b.text.replace(want, () => other);
        return { el, rest: [], oldMd: whole ? e.from : held ? swap : b.text, newMd: whole ? e.to : held ? b.text : swap };
      }
    }
    if (!flat(md).includes(flat(want))) return null;
    // As marked renders it, and as kits/md-doc.js does where the host
    // rendered through it (a fence there carries its language as text).
    // An edit that is some items of a longer list renders as a list of its
    // own, which no element on the page is; its items are matched instead,
    // as a run of sibling items (CONVERSATION.md's Closing state with the
    // bullet after it, 2026-12-07).
    const r = rendered(want), k = Math.max(1, r.children.length);
    const one = r.children.length === 1 && /^(UL|OL)$/.test(r.children[0].tagName) ? r.children[0].children.length : 0;
    const texts = new Set([flat(r.textContent)]);
    if (window.mdDoc?.html) texts.add(flat(inert(window.mdDoc.html(want, { proseClass: '' })).textContent));
    texts.delete('');
    if (!texts.size) return null;
    const cands = [...box.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, table, ul, ol, hr, div')].filter(free);
    for (const el of cands) {
      for (const n of new Set([k, 1, ...(one && el.tagName === 'LI' ? [one] : [])])) {
        const run = [el];
        while (run.length < n && run[run.length - 1].nextElementSibling) run.push(run[run.length - 1].nextElementSibling);
        if (run.length !== n || !run.every(free)) continue;
        if (texts.has(flat(run.map((x) => x.textContent).join(' ')))) return { el, rest: run.slice(1), oldMd: e.from, newMd: e.to };
      }
    }
    // An edit that is the head of one list item (its lead and sub-list, not
    // the paragraphs after them in the same item) is no element's whole text,
    // so it went undrawn (CONVERSATION.md's Closing state, held 2026-12-15).
    // It is matched to the item's leading child elements and drawn inside the
    // item, each side's bullet marker taken off and its lines dedented, so the
    // drawing does not nest a second bullet.
    const lead = /^([*+-]|\d+[.)])[ \t]+/;
    const unbullet = (s) => { const m = lead.exec(s || ''); return m ? s.slice(m[0].length).replace(new RegExp('\\n {1,' + m[0].length + '}', 'g'), '\n') : null; };
    const inner = one === 1 ? unbullet(want) : null, innerOther = inner != null ? unbullet(other) : null;
    if (inner == null || innerOther == null) return null;
    const heads = new Set([flat(rendered(inner).textContent)]);
    heads.delete('');
    for (const li of cands.filter((x) => x.tagName === 'LI' && x.firstElementChild && !flat(x.firstChild.nodeType === 3 ? x.firstChild.textContent : ''))) {
      const kids = [...li.children];
      for (let j = 1; j < kids.length; j++) {
        if (!heads.has(flat(kids.slice(0, j).map((x) => x.textContent).join(' ')))) continue;
        if (!kids.slice(0, j).every(free)) break;
        return { el: kids[0], rest: kids.slice(1, j), oldMd: held ? innerOther : inner, newMd: held ? inner : innerOther };
      }
    }
    return null;
  }

  // What the number's tip says: the edit's own line (its `why`, else its first
  // note or its proposal). Without one it says so, since the hold's summary,
  // the same on every edit, would read as this edit's.
  function about(c, i) {
    const e = c.edits?.[i] || {}, n = (c.edits || []).length;
    const line = [e.why, ...(Array.isArray(e.notes) ? e.notes.map((x) => x?.text) : []), e.proposal].map((x) => String(x || '').trim()).find(Boolean);
    return line || (n > 1 ? 'Edit ' + (i + 1) + ' of ' + n + '. No line written about it.' : c.question || 'The one edit of this hold.');
  }

  // On a touch screen each part takes a finger, the cross stands off the tick,
  // and the chip rides higher, clear of the edit's first line.
  function paintChip(chip, c, i, s) {
    const d = s.decisions[i];
    const tone = d === 'confirmed' ? 'border-success/40 bg-success/15 text-success'
      : d === 'discarded' ? 'border-error/40 bg-error/15 text-error' : TONE;
    chip.className = 'absolute -top-2.5 pointer-coarse:-top-5 left-1 z-10 flex items-center overflow-hidden rounded-full border bg-base-100 '
      + 'text-xs leading-none select-none ' + tone.split(' ')[0];
    const seg = (act, inner, tip, cls = '') => '<button type="button" data-act="' + act + '" aria-label="' + esc(tip) + '"'
      + ' data-title-tip="' + esc(tip) + '" class="flex items-center justify-center gap-1 px-2 py-1 pointer-coarse:h-8 pointer-coarse:min-w-9 cursor-pointer ' + cls + '">' + inner + '</button>';
    chip.innerHTML =
      seg('call', '<i class="ph-bold ph-scales"></i><span class="tabular-nums">' + (i + 1) + '</span>',
          about(c, i), tone)
      + seg('confirmed', '<i class="ph-bold ph-check"></i>', d === 'confirmed' ? 'Confirmed' : 'Confirm',
            d === 'confirmed' ? 'text-success' : 'text-base-content/50 hover:text-success')
      + seg('discarded', '<i class="ph-bold ph-trash"></i>', d === 'discarded' ? 'Discarded' : 'Discard',
            'pointer-coarse:ml-2 ' + (d === 'discarded' ? 'text-error' : 'text-base-content/50 hover:text-error'));
  }

  // The head line: one pill holding a cluster of icons per call, then the
  // switch, inside the pill so it does not read as the viewer's own eye, the
  // reading mode. A cluster
  // is the count (a tap scrolls to the first edit), the decisions taken so
  // far, the way to the call's record and Record. It is drawn in the host's
  // header where the host gives it a place: an ancestor of `box` marked
  // data-held-edits-host holding an element marked data-held-edits-slot. Three
  // hosts do: the Docs view's Default tab (alpineComponents/default-bundle.js),
  // the viewer's own header (alpineComponents/viewer.js), which the standalone
  // page shows, and the Files view (alpineComponents/file-browser.js). The
  // Files view's one header serves several mounted slides, so each slide names
  // its own slot as `__heldSlot`. With no such place, as in a swipe deck or an
  // embedded card, it is one line at the head of the document.
  const slotOf = (box) => {
    const host = box.closest?.('[data-held-edits-host]');
    return host?.__heldSlot || host?.querySelector('[data-held-edits-slot]') || null;
  };
  const headOf = (box) => slotOf(box)?.querySelector('[data-held-edits-head]') || box.querySelector('[data-held-edits-head]');
  // `lost`, { text, tip }, says the records that could not be read.
  function paintHead(box, rows, lost = null) {
    const slot = slotOf(box);
    let head = headOf(box);
    if (!head) {
      head = document.createElement('div');
      head.dataset.heldEditsHead = '';
      (slot || box).prepend(head);
    }
    head.__box = box;
    head.className = 'not-prose flex w-fit items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/5 px-2 py-0.5 text-xs leading-none ' + (slot ? 'shrink-0' : 'mb-3 max-w-full flex-wrap');
    const showing = on();
    const icon = (act, ph, tip, cls = '') => '<button type="button" data-act="' + act + '" aria-label="' + esc(tip) + '" data-title-tip="' + esc(tip) + '"'
      + ' class="cursor-pointer text-base text-base-content/50 hover:text-primary ' + cls + '"><i class="ph ' + ph + '"></i></button>';
    head.innerHTML = rows.map((r, k) => {
      const s = state(r.call), n = r.call.edits.length, away = showing ? n - r.drawn : 0;
      const tally = (d) => s.decisions.filter((x) => x === d).length;
      const done = [['confirmed', 'ph-check', 'text-success'], ['discarded', 'ph-trash', 'text-error']].filter(([d]) => showing && tally(d));
      const where = branchOf(r.call), isRel = !!window.DocReleases?.isHold?.(r.call);
      const prop = r.call?.proposition;
      const isHold = isRel && (!!prop || /^doc-holds\//.test(r.call?._path || ''));
      const link = window.DocReleases?.href?.(r.call) || '';
      const count = window.plural(n, 'held edit') + (where ? ' on ' + where : prop ? ' in Proposition ' + prop.n + ', ' + prop.title : isRel ? ' in ' + (isHold ? 'doc-holds/' : 'doc-releases/') : '');
      // A hold or a release opens as its row in the Docs view's Documents list,
      // so its link wears that tab's icon; a call opens on a page of its own.
      const open = isHold ? 'Show this hold in Documents' : isRel ? 'Show this release in Documents' : 'Open the call';
      const go = showing && r.drawn, tag = go ? 'button type="button" data-act="first"' : 'span';
      const missed = window.plural(away, 'edit is', 'edits are') + ' not shown: the text to change was not found on this page';
      return '<span class="inline-flex items-center gap-1.5' + (k ? ' border-l border-orange-500/30 pl-1.5' : '') + '" data-held-call="' + esc(r.call.id) + '">'
        + '<' + tag + ' data-held-count aria-label="' + esc(count) + '" data-title-tip="' + esc(count + (go ? '; go to the first' : ''))
        + '" class="inline-flex items-center gap-1 font-medium tabular-nums text-orange-700' + (go ? ' cursor-pointer hover:opacity-75' : '') + '">'
        + '<i class="ph-bold ph-scales text-base"></i>' + n + '</' + tag.split(' ')[0] + '>'
        + (away ? '<span class="inline-flex items-center gap-0.5 tabular-nums text-base-content/60" role="img" aria-label="' + missed + '" data-title-tip="' + missed + '" data-held-missed><i class="ph-bold ph-magnifying-glass-minus"></i>' + away + '</span>' : '')
        + done.map(([d, ph, tone]) => '<span class="inline-flex items-center gap-0.5 tabular-nums ' + tone + '" aria-label="' + tally(d) + ' ' + d + '"'
          + ' data-title-tip="' + tally(d) + ' ' + d + '" data-held-tally="' + d + '"><i class="ph-bold ' + ph + '"></i>' + tally(d) + '</span>').join('')
        + '<a class="cursor-pointer text-base text-base-content/50 hover:text-primary" target="_blank" rel="noopener" href="' + esc(link) + '"'
        + ' aria-label="' + open + '" data-title-tip="' + open + '"><i class="ph ' + (isRel ? 'ph-files' : 'ph-arrow-square-out') + '"></i></a>'
        + (showing ? icon('record', 'ph-floppy-disk', 'Record these decisions beside the ' + (isHold ? 'hold' : isRel ? 'release' : 'call')) : '')
        + '</span>';
    }).join('') + (lost ? '<span class="inline-flex items-center gap-1 text-warning" data-held-unread data-title-tip="' + esc(lost.tip) + '"><i class="ph-bold ph-warning"></i>' + esc(lost.text) + '</span>' : '')
      + (!rows.length ? '' : icon('toggle', showing ? 'ph-eye' : 'ph-eye-slash', showing ? 'Hide the held edits' : 'Show the held edits'));
    head.onclick = (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const id = b.closest('[data-held-call]')?.dataset.heldCall;
      const r = rows.find((x) => x.call.id === id);
      if (b.dataset.act === 'toggle') setOn(!on());
      else if (b.dataset.act === 'first') box.querySelector('[data-held-edit-box^="' + CSS.escape(id) + ':"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      else if (b.dataset.act === 'record' && r) record(box, r, b);
    };
  }

  // The answer line, through the one answer path every documentation surface
  // shares: releaseCall with the chips' decisions, an undecided edit left
  // open (so no patch is written while one is), and the draft's notes.
  async function record(box, r, btn) {
    const c = r.call, token = tokenOf(r.token);
    if (!token) return toast?.('warning', 'Recording needs a token that can write to ' + c._repo, 'alert-error', 5000);
    btn.disabled = true;
    try {
      if (!window.CallAnswer) await load('kits/call-answer.js');
      const s = state(c);
      const entry = await window.CallAnswer.releaseCall(c, { token, from: 'the document reading',
        decisions: s.decisions, notes: s.notes, note: s.note, comment: s.comment });
      forget(c);
      window.UserCalls?.clear?.();
      toast?.('check', 'Answer recorded' + (entry?.patch ? ', with its patch for a session to apply' : ''), 'alert-success', 4000);
      if (box.__held) mark(box, box.__held.md, box.__held.opts);
    } catch (err) {
      btn.disabled = false;
      toast?.('warning', 'Answer not recorded: ' + (err?.message || err), 'alert-error', 8000);
    }
  }
  function forget(c) { try { localStorage.removeItem(draftKey(c)); } catch { /* nothing kept */ } }

  // The edit's panel, a drop-down at the number: what the edit does, the
  // backstory of the hold it belongs to, and the reader's note on it (kept in
  // the draft, where Record reads it). A hold of one edit writes its line on
  // the hold (`summary`), so that line speaks for the edit.
  const KINDS = { correct: ['ph-flag', 'text-orange-600', 'Correct'], clarify: ['ph-wrench', 'text-sky-700', 'Clarify'] };
  const said = (x) => String(x || '').trim();
  function reasons(c, i) {
    const e = c.edits?.[i] || {}, n = (c.edits || []).length;
    const ns = Array.isArray(e.notes) ? e.notes.filter((x) => said(x?.text)) : [];
    const lines = ns.length ? ns : said(e.why) ? [{ text: e.why }] : n === 1 && said(c.question) ? [{ text: c.question }] : [];
    if (!lines.length) return '<div class="text-base-content/50">No line written about edit ' + (i + 1) + ' of ' + n + '.</div>';
    return lines.map((x) => { const k = KINDS[x.kind];
      return '<div class="flex gap-2">' + (k ? '<i class="ph-bold ' + k[0] + ' ' + k[1] + ' mt-0.5 shrink-0"></i>' : '') + '<span class="min-w-0">'
        + (k ? '<b class="font-medium">' + k[2] + ':</b> ' : '') + esc(said(x.text)) + '</span></div>'; }).join('');
  }
  function backstory(c) {
    const P = c.proposition, many = (c.edits || []).length > 1;
    const lines = [...new Set([many ? said(c.question) : '', said(c.why)])].filter(Boolean);
    const page = (path) => (window.SITE_ROOT || 'https://mehrlander.github.io/web-tools/') + path;
    const link = (href, inner, tip) => '<a target="_blank" rel="noopener" class="inline-flex min-w-0 cursor-pointer items-center gap-1 !font-normal !text-inherit !no-underline hover:!text-primary" href="' + esc(href) + '" aria-label="' + esc(tip) + '">' + inner + '</a>';
    const at = c.created ? new Date(c.created) : null;
    const from = [
      P ? link(page('pages/matter.html#id=' + P.n), '<span class="shrink-0">' + esc((P.animal || 'Proposition') + ' ' + P.n) + '</span><span class="truncate">' + esc(P.title || '') + '</span>', 'Open proposition ' + P.n) : '',
      c.session ? link(window.RepoAddress?.session?.(c.session) || '#', '<i class="ph ph-chat-circle text-base"></i>' + (at && !isNaN(at) ? esc(at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : 'Session'), 'Open the session that wrote it') : '',
    ].filter(Boolean);
    if (!lines.length && !from.length) return '';
    return '<div class="flex flex-col gap-1 border-t border-base-200 pt-2" data-held-edit-backstory>'
      + '<div class="flex items-center gap-1 text-xs text-base-content/50"><i class="ph ph-clock-counter-clockwise text-sm"></i>Backstory</div>'
      + lines.map((t) => '<div class="text-base-content/80">' + esc(t) + '</div>').join('')
      + (from.length ? '<div class="flex items-center justify-between gap-3 text-xs text-base-content/60">' + from.join('') + '</div>' : '') + '</div>';
  }
  let shut = null;   // closes the panel that is open

  // The reasons and the backstory alone, from a button a host places on edit i
  // of `c`: open while a mouse is on it, or by a tap; a click closes it.
  function story(btn, c, i, { into = btn.parentElement } = {}) {
    let p = null, t = 0, off = () => {};
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    const close = () => { clearTimeout(t); off(); p?.remove(); p = null; btn.setAttribute('aria-expanded', 'false'); if (shut === close) shut = null; };
    const leave = (ev) => { if (ev.pointerType === 'mouse') { clearTimeout(t); t = setTimeout(close, 220); } };
    const show = async () => {
      clearTimeout(t);
      if (!window.PanelTip) await load('kits/panel-tip.js');
      if (p || !btn.isConnected) return;
      shut?.();
      p = document.createElement('div');
      p.dataset.editStory = String(i + 1);
      p.className = 'not-prose z-50 flex w-[22rem] max-w-[calc(100vw-1rem)] flex-col gap-2 overflow-y-auto overscroll-contain rounded-box border border-base-300 bg-base-100 p-3 font-sans text-sm font-normal whitespace-normal text-base-content shadow-lg';
      p.innerHTML = '<div class="flex flex-col gap-1 font-medium">' + reasons(c, i) + '</div>' + backstory(c);
      p.addEventListener('pointerenter', () => clearTimeout(t));
      p.addEventListener('pointerleave', leave);
      p.addEventListener('click', (ev) => { ev.stopPropagation(); if (!ev.target.closest('a')) close(); });
      into.append(p);
      btn.setAttribute('aria-expanded', 'true');
      const held = window.PanelTip.hold(p, btn), way = window.PanelTip.wire(p, { onClose: close, stale: false, label: 'edit story', except: ['[data-act=story]'] });
      held.place();
      off = () => { held.detach(); way.detach(); off = () => {}; };
      shut = close;
    };
    btn.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { clearTimeout(t); t = setTimeout(show, 120); } });
    btn.addEventListener('pointerleave', leave);
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); p ? close() : show(); });
  }

  function togglePanel(sec, chip, c, i) {
    const id = c.id + ':' + i, had = sec.querySelector('[data-held-edit-panel]');
    shut?.();
    if (had) return;
    const s = state(c), p = document.createElement('div');
    p.dataset.heldEditPanel = id;
    p.className = 'not-prose z-50 flex w-[22rem] max-w-[calc(100vw-1rem)] flex-col gap-2 overflow-y-auto overscroll-contain rounded-box border border-orange-500/30 bg-base-100 p-3 text-sm shadow-lg';
    p.innerHTML = '<div class="flex flex-col gap-1 font-medium">' + reasons(c, i) + '</div>' + backstory(c)
      + '<textarea rows="2" data-act-note class="textarea textarea-bordered textarea-sm w-full shrink-0 pointer-coarse:text-base" placeholder="Your note on edit '
      + (i + 1) + '"></textarea>';
    const ta = p.querySelector('textarea');
    ta.value = s.notes?.[i] || '';
    ta.addEventListener('input', () => { const t = state(c); (t.notes ||= [])[i] = ta.value; save(c, t); });
    sec.append(p);
    // Held at the pill through a scroll, since a phone's keyboard scrolls and
    // resizes the page under the note field.
    const held = window.PanelTip?.hold(p, () => chip.querySelector('[data-act="call"]'));
    held?.place();
    const way = window.PanelTip?.wire(p, { onClose: () => shut?.(), stale: false, label: 'held edit',
      except: ['[data-held-edit="' + id + '"] [data-act="call"]'] });
    const mine = shut = () => { held?.detach(); way?.detach(); p.remove(); if (shut === mine) shut = null; };
  }

  async function open(D, box, el, e, c, i, repaint) {
    const holder = document.createElement('div');
    holder.dataset.heldEditBox = c.id + ':' + i;
    holder.className = 'relative my-3 pt-2 not-prose';
    // Another call's edit can stand on this one's paragraph or list, or hold it
    // inside its own: this one is then drawn after that one, over no element.
    const over = el.isConnected ? null : [...box.querySelectorAll('[data-held-edit-box]')]
      .findLast((h) => h.__over ? h.__over.contains(el) : [h.__el, ...(h.__rest || [])].some((x) => x?.contains(el)));
    if (over) { holder.__over = el; over.after(holder); }
    else {
      holder.__el = el;
      holder.__rest = e.rest || [];
      el.replaceWith(holder);
      for (const x of holder.__rest) x.remove();
    }
    await D.render(holder, e.oldMd, e.newMd, { strip: false, group: true, size: 'drawer',
                                               note: () => null, sign: () => null, actions: () => [] });
    const sec = holder.querySelector('.md-diff-change') || holder;
    sec.querySelector('.md-diff-idx')?.classList.add('hidden');
    const chip = document.createElement('div');
    chip.dataset.heldEdit = c.id + ':' + i;
    chip.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      ev.stopPropagation();
      if (b.dataset.act === 'call') { togglePanel(sec, chip, c, i); return; }
      const s = state(c);
      s.decisions[i] = s.decisions[i] === b.dataset.act ? 'open' : b.dataset.act;
      save(c, s);
      paintChip(chip, c, i, s);
      repaint();
      box.__held?.opts?.onChange?.(c);
    });
    paintChip(chip, c, i, state(c));
    sec.append(chip);
  }

  async function mark(box, md, opts = {}) {
    if (!box) return { count: 0 };
    const gen = (box.__heldGen || 0) + 1;
    box.__heldGen = gen;
    box.__held = { md, opts };
    box.dataset.heldReading = '';
    unmark(box);
    const token = tokenOf(opts.token);
    const f = opts.file || {};
    if (!token || !f.repo || !f.path || typeof window.GH !== 'function' || !window.marked) return { count: 0 };
    const headed = opts.head !== false;
    let calls, lost = null;
    try {
      if (!window.UserCalls) await load('kits/user-calls.js');
      if (!window.DocReleases) await load('kits/doc-releases.js');
      if (!window.mdDiff) await load('kits/md-diff.js');
      if (!window.CallAnswer) await load('kits/call-answer.js');
      if (!window.PanelTip) await load('kits/panel-tip.js');
      if (!window.RepoAddress) await load('kits/repo-address.js');
      calls = opts.record ? [opts.record] : await window.DocReleases.list({ token });
      lost = window.GH.leftOut?.(calls.unread, 'held record') || null;
    } catch (e) {
      window.__note?.(e, { where: 'kits/held-edits.js', why: 'Whether edits to this document are held is not shown' });
      if (box.__heldGen === gen && box.isConnected && headed) paintHead(box, [], { text: 'Held edits could not be read', tip: window.GH.why?.(e) || String(e) });
      return { count: 0 };
    }
    const U = window.UserCalls, D = window.mdDiff;
    const key = f.repo + ':' + f.path;
    // The host's header may still show the head of the document it read before.
    { const stale = slotOf(box)?.querySelector('[data-held-edits-head]'); if (stale && stale.__box !== box) stale.remove(); }
    // Match held records on this file: branch-free doc-release/1 entries match
    // main readings (!opts.held && !b); branch-based entries match off their branch
    // unless opts.held asks for that branch specifically.
    const mine = (calls || []).filter((c) => c.open && c.kind === 'documentation' && c.file
      && (!opts.call || c.id === opts.call)
      && U.fileKey(c.file) === key
      && (opts.held ? branchOf(c) === f.ref : (!branchOf(c) || branchOf(c) !== f.ref))
      && Array.isArray(c.edits) && c.edits.length);
    if (box.__heldGen !== gen || !box.isConnected) return { count: 0 };
    const rows = mine.map((call) => ({ call, drawn: 0, token }));
    const repaint = () => { if (headed && (rows.length || lost)) paintHead(box, rows, lost); };
    if (!mine.length) { repaint(); return { count: 0 }; }
    // A host showing one call's edits as its subject (opts.always) draws them
    // whatever the reader's switch says, which is for readings.
    if (!on() && !opts.always) { repaint(); return { count: 0, off: true }; }
    // Every edit is placed on the reading as rendered, before any is drawn,
    // and an element another holds is drawn after it: two calls can each hold
    // an edit to one list, on different lines of it.
    const hits = [];
    for (const r of rows) {
      const used = new Set();
      for (const [i, e] of r.call.edits.entries()) {
        if (!e?.from || typeof e.to !== 'string') continue;
        const hit = locate(box, D, md, e, used, !!opts.held, opts.front || '');
        if (!hit) continue;
        used.add(hit.el);
        for (const x of hit.rest) used.add(x);
        let deep = 0;
        for (let x = hit.el; x && x !== box; x = x.parentElement) deep++;
        hits.push({ r, i, hit, deep });
      }
    }
    let count = 0;
    for (const { r, i, hit } of hits.sort((a, b) => a.deep - b.deep)) {
      await open(D, box, hit.el, hit, r.call, i, repaint);
      if (box.__heldGen !== gen) return { count };
      r.drawn++;
      count++;
    }
    repaint();
    return { count };
  }

  window.HeldEdits = { mark, unmark, on, setOn, draft: state, forget, story };
})();
