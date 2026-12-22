// kits/held-edits.js — a document's held edits, on the document as it reads
// (window.HeldEdits).
//
// A HELD EDIT is an edit to a document that sits on a branch, normally a
// docs/<folder> staging branch, while an open documentation user call
// asks the owner to approve its wording (skills/doc-craft/SKILL.md, Review).
// The calls are the source, as for skills/hooks/held-edits.py and the Calls
// view's Docs list (alpineComponents/docs-held.js): each names the document on
// its branch as `file` and carries its edits as { from, to } pairs.
//
// The question this answers (inquiry held-edits-on-doc-zlv2yt, questions 3 to
// 5). A reader with a document open in the viewer could not tell that edits to
// it were waiting on the owner; the Map view's Docs tab could, and answered
// them in place. This kit puts the same thing on the viewer's reading: each
// edit opens on arrival as a kits/md-diff.js container at its paragraph, with
// a chip holding the edit's number (which drops a panel under the edit with
// its reasons, the reader's note and the way to the call), Confirm and
// Discard. A line at the head of the document counts the held edits per call,
// scrolls to the first, records the answer once the reader has decided, and
// hides or shows them all.
//
// The decisions are drafts kept per browser under the key the Map Docs tab
// uses ('map:call-answer:<id>', same shape), so a decision taken on either
// surface is there on the other. Recording builds the same answer line
// (kits/call-answer.js) and appends it beside the call.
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
//   HeldEdits.forget(call)          -> drops that draft, once its answer is recorded
//
// Recording goes through UserCallForm.releaseCall
// (alpineComponents/user-call-form.js) with the chips' decisions, so the
// document's Record, the Docs view's Approve and the call's form write one
// answer line the same way.
// Best effort and silent: no token, no access or no matching paragraph leaves
// the reading exactly as rendered. Depends on kits/user-calls.js,
// kits/md-diff.js and kits/call-answer.js, each loaded on demand.
(() => {
  if (window.HeldEdits) return;

  const KEY = 'wt:heldEdits';
  const draftKey = (c) => 'map:call-answer:' + c.id;
  const DEFAULT_NOTE = 'Apply the verdicts as given.';
  const TONE = 'border-orange-500/40 bg-orange-500/15 text-orange-700';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const esc = (s) => window.esc(s);
  const load = (p) => window.gh?.load?.(p);
  const tokenOf = (t) => { const v = t ?? window.TOKEN; return v && !String(v).includes('🎟') ? v : ''; };
  const toast = (...a) => window.Alpine?.store?.('toast')?.(...a);

  const on = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
  const setOn = (v) => {
    try { v ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, 'off'); } catch { /* private mode */ }
    for (const box of boxes) if (box.isConnected && box.__held) mark(box, box.__held.md, box.__held.opts);
  };
  const boxes = new Set();

  // The draft, shared with the Map Docs tab: { decisions, notes, note, comment }.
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
    box.querySelector('[data-held-edits-head]')?.remove();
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
    const rendered = (s) => { const d = document.createElement('div'); d.innerHTML = window.marked.parse(s); return d; };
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
    if (window.mdDoc?.html) { const d = document.createElement('div'); d.innerHTML = window.mdDoc.html(want, { proseClass: '' }); texts.add(flat(d.textContent)); }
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

  function paintChip(chip, c, i, s) {
    const d = s.decisions[i];
    const tone = d === 'confirmed' ? 'border-success/40 bg-success/15 text-success'
      : d === 'discarded' ? 'border-error/40 bg-error/15 text-error' : TONE;
    chip.className = 'absolute -top-2.5 left-1 z-10 flex items-center overflow-hidden rounded-full border bg-base-100 '
      + 'text-xs leading-none select-none ' + tone.split(' ')[0];
    const seg = (act, inner, tip, cls = '') => '<button type="button" data-act="' + act + '" aria-label="' + esc(tip) + '"'
      + ' data-title-tip="' + esc(tip) + '" class="flex items-center gap-1 px-2 py-1 cursor-pointer ' + cls + '">' + inner + '</button>';
    chip.innerHTML =
      seg('call', '<i class="ph-bold ph-scales"></i><span class="tabular-nums">' + (i + 1) + '</span>',
          about(c, i), tone)
      + seg('confirmed', '<i class="ph-bold ph-check"></i>', d === 'confirmed' ? 'Confirmed' : 'Confirm',
            d === 'confirmed' ? 'text-success' : 'text-base-content/50 hover:text-success')
      + seg('discarded', '<i class="ph-bold ph-x"></i>', d === 'discarded' ? 'Discarded' : 'Discard',
            d === 'discarded' ? 'text-error' : 'text-base-content/50 hover:text-error');
  }

  // One line per call at the head of the document: the count, where the edits
  // are held, the decisions so far, Record, and the switch on the first line.
  function paintHead(box, rows) {
    let head = box.querySelector('[data-held-edits-head]');
    if (!head) {
      head = document.createElement('div');
      head.dataset.heldEditsHead = '';
      head.className = 'not-prose mb-4 flex flex-col gap-1 rounded-box border border-orange-500/30 bg-orange-500/5 px-3 py-2 text-[13px]';
      box.prepend(head);
    }
    const showing = on();
    head.innerHTML = rows.map((r, k) => {
      const s = state(r.call), n = r.drawn;
      const tally = window.CallAnswer?.summary ? window.CallAnswer.summary(s.decisions) : '';
      const where = branchOf(r.call), isRel = r.call?._source === 'doc-release' || /^doc-(release|hold)\/1$/.test(r.call?.schema);
      const link = window.DocReleases?.href?.(r.call) || '';
      return '<div class="flex flex-wrap items-center gap-x-2 gap-y-1" data-held-call="' + esc(r.call.id) + '">'
        + '<i class="ph-bold ph-scales text-orange-700"></i>'
        + (showing && n ? '<button type="button" data-act="first" class="link link-hover font-medium">' : '<span class="font-medium">')
        + n + ' held edit' + (n === 1 ? '' : 's') + (showing && n ? '</button>' : '</span>')
        + (where ? '<span class="text-base-content/60">on <code class="text-[12px]">' + esc(where) + '</code></span>'
          : isRel ? '<span class="text-base-content/60">in <code class="text-[12px]">' + esc(/^doc-holds\//.test(r.call?._path || '') ? 'doc-holds/' : 'doc-releases/') + '</code></span>' : '')
        + (showing && tally ? '<span class="text-base-content/60 tabular-nums">' + esc(tally) + '</span>' : '')
        + '<a class="link link-hover" target="_blank" rel="noopener" href="' + esc(link) + '">' + (isRel ? 'Open release' : 'Open call') + '</a>'
        + (showing ? '<button type="button" data-act="record" class="btn btn-xs btn-outline border-orange-500/50"'
          + ' data-title-tip="Record this answer beside the call">Record</button>' : '')
        + (k === 0 ? '<button type="button" data-act="toggle" class="btn btn-xs btn-ghost ml-auto">' + (showing ? 'Hide' : 'Show') + '</button>' : '')
        + '</div>';
    }).join('');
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
      if (!window.UserCallForm) await load('alpineComponents/user-call-form.js');
      const s = state(c);
      const entry = await window.UserCallForm.releaseCall(c, { token, from: 'the document reading',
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

  // The edit's panel, dropped under its container by the number: the reasons
  // the call gives for this edit, the reader's note on it (kept in the draft,
  // where Record reads it), and the way to the call's full form and its page.
  const KINDS = { correct: ['ph-flag', 'text-orange-600', 'Correct'], clarify: ['ph-wrench', 'text-sky-700', 'Clarify'] };
  function reasons(e) {
    const ns = Array.isArray(e?.notes) ? e.notes.filter((n) => String(n?.text || '').trim())
      : String(e?.why || '').trim() ? [{ text: e.why }] : [];
    return ns.map((n) => { const k = KINDS[n.kind] || ['ph-dot-outline', 'text-base-content/50', ''];
      return '<div class="flex gap-2"><i class="ph-bold ' + k[0] + ' ' + k[1] + ' mt-0.5 shrink-0"></i><span>'
        + (k[2] ? '<b class="font-medium">' + k[2] + ':</b> ' : '') + esc(String(n.text).trim()) + '</span></div>'; }).join('');
  }
  function togglePanel(box, sec, c, i) {
    const had = sec.querySelector('[data-held-edit-panel]');
    if (had) { had.remove(); return; }
    const s = state(c), why = reasons(c.edits?.[i]);
    const p = document.createElement('div');
    p.dataset.heldEditPanel = c.id + ':' + i;
    p.className = 'not-prose mx-2 mb-2 mt-1 flex flex-col gap-2 rounded-box border border-orange-500/30 bg-base-100 p-3 text-sm shadow-sm';
    p.innerHTML = (c.question ? '<div class="font-medium">' + esc(c.question) + '</div>' : '')
      + (why ? '<div class="flex flex-col gap-1 text-base-content/80">' + why + '</div>'
        : '<div class="text-base-content/50">The call gives no reason for this edit.</div>')
      + '<textarea rows="2" data-act-note class="textarea textarea-bordered textarea-sm w-full" placeholder="Your note on edit '
      + (i + 1) + '"></textarea>'
      + '<div class="flex items-center justify-end">'
      + '<button type="button" data-act-close class="btn btn-xs btn-ghost btn-square" aria-label="Close"><i class="ph ph-x"></i></button></div>';
    const ta = p.querySelector('textarea');
    ta.value = s.notes?.[i] || '';
    ta.addEventListener('input', () => { const t = state(c); (t.notes ||= [])[i] = ta.value; save(c, t); });
    p.addEventListener('click', (ev) => { if (ev.target.closest('[data-act-close]')) p.remove(); });
    sec.append(p);
  }

  async function open(D, box, el, e, c, i, rows) {
    const holder = document.createElement('div');
    holder.dataset.heldEditBox = c.id + ':' + i;
    holder.className = 'relative my-3 pt-2 not-prose';
    holder.__el = el;
    holder.__rest = e.rest || [];
    el.replaceWith(holder);
    for (const x of holder.__rest) x.remove();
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
      if (b.dataset.act === 'call') { togglePanel(box, sec, c, i); return; }
      const s = state(c);
      s.decisions[i] = s.decisions[i] === b.dataset.act ? 'open' : b.dataset.act;
      save(c, s);
      paintChip(chip, c, i, s);
      if (box.__held?.opts?.head !== false) paintHead(box, rows);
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
    boxes.add(box);
    unmark(box);
    const token = tokenOf(opts.token);
    const f = opts.file || {};
    if (!token || !f.repo || !f.path || typeof window.GH !== 'function' || !window.marked) return { count: 0 };
    try {
      if (!window.UserCalls) await load('kits/user-calls.js');
      if (!window.DocReleases) await load('kits/doc-releases.js').catch(() => {});
      if (!window.mdDiff) await load('kits/md-diff.js');
      if (!window.CallAnswer) await load('kits/call-answer.js');
    } catch { return { count: 0 }; }
    const U = window.UserCalls, R = window.DocReleases, D = window.mdDiff;
    if (!U || !D) return { count: 0 };
    let calls;
    if (opts.record) calls = [opts.record];
    else try { calls = R ? await R.list({ token }) : []; } catch { return { count: 0 }; }
    const key = f.repo + ':' + f.path;
    // Match held records on this file: branch-free doc-release/1 entries match
    // main readings (!opts.held && !b); branch-based entries match off their branch
    // unless opts.held asks for that branch specifically.
    const mine = (calls || []).filter((c) => c.open && c.kind === 'documentation' && c.file
      && (!opts.call || c.id === opts.call)
      && U.fileKey(c.file) === key
      && (opts.held ? branchOf(c) === f.ref : (!branchOf(c) || branchOf(c) !== f.ref))
      && Array.isArray(c.edits) && c.edits.length);
    if (box.__heldGen !== gen || !box.isConnected || !mine.length) return { count: 0 };
    const rows = mine.map((call) => ({ call, drawn: 0, token }));
    const headed = opts.head !== false;
    // A host showing one call's edits as its subject (opts.always) draws them
    // whatever the reader's switch says, which is for readings.
    if (!on() && !opts.always) { if (headed) paintHead(box, rows.map((r) => ({ ...r, drawn: r.call.edits.length }))); return { count: 0, off: true }; }
    const used = new Set();
    let count = 0;
    for (const r of rows) {
      for (const [i, e] of r.call.edits.entries()) {
        if (!e?.from || typeof e.to !== 'string') continue;
        const hit = locate(box, D, md, e, used, !!opts.held, opts.front || '');
        if (!hit) continue;
        used.add(hit.el);
        for (const x of hit.rest) used.add(x);
        await open(D, box, hit.el, hit, r.call, i, rows);
        if (box.__heldGen !== gen) return { count };
        r.drawn++;
        count++;
      }
    }
    const shown = rows.filter((r) => r.drawn);
    if (shown.length && headed) paintHead(box, shown);
    return { count };
  }

  window.HeldEdits = { mark, unmark, on, setOn, draft: state, forget };
})();
