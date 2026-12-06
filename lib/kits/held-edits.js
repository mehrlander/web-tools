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
// a chip holding the edit's number (which opens the call's page), Confirm and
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
//                                      draws them past the reader's switch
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
    for (const h of box.querySelectorAll('[data-held-edit-box]')) { if (h.__el) h.replaceWith(h.__el); else h.remove(); }
    box.querySelector('[data-held-edits-head]')?.remove();
    return box;
  }

  // The rendered element a block of `md` became: the first unused p, li,
  // blockquote or heading whose text is the block's, rendered.
  function locate(box, D, md, e, used) {
    const shown = (s) => { const d = document.createElement('div'); d.innerHTML = window.marked.parse(s); return flat(d.textContent); };
    const blocks = [...D.blocks(md, { items: true }), ...D.blocks(md)];
    const els = [...box.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6')].filter((x) => !x.closest('[data-held-edit-box]'));
    const whole = blocks.find((b) => flat(b.text) === flat(e.from));
    const b = whole || blocks.find((x) => x.text.includes(e.from));
    if (!b) return null;
    const want = shown(b.text);
    const el = els.find((x) => !used.has(x) && flat(x.textContent) === want);
    if (!el) return null;
    return { el, oldMd: b.text, newMd: whole ? e.to : b.text.replace(e.from, e.to) };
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
          (c.question || 'Edit ' + (i + 1)) + ' Opens the call.', tone)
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
      const where = branchOf(r.call);
      return '<div class="flex flex-wrap items-center gap-x-2 gap-y-1" data-held-call="' + esc(r.call.id) + '">'
        + '<i class="ph-bold ph-scales text-orange-700"></i>'
        + (showing && n ? '<button type="button" data-act="first" class="link link-hover font-medium">' : '<span class="font-medium">')
        + n + ' held edit' + (n === 1 ? '' : 's') + (showing && n ? '</button>' : '</span>')
        + (where ? '<span class="text-base-content/60">on <code class="text-[12px]">' + esc(where) + '</code></span>' : '')
        + (showing && tally ? '<span class="text-base-content/60 tabular-nums">' + esc(tally) + '</span>' : '')
        + '<a class="link link-hover" target="_blank" rel="noopener" href="' + esc(window.UserCalls?.href?.(r.call) || '') + '">Open call</a>'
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

  async function open(D, box, el, e, c, i, rows) {
    const holder = document.createElement('div');
    holder.dataset.heldEditBox = c.id + ':' + i;
    holder.className = 'relative my-3 pt-2 not-prose';
    holder.__el = el;
    el.replaceWith(holder);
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
      if (b.dataset.act === 'call') { window.open(window.UserCalls?.href?.(c) || '', '_blank', 'noopener'); return; }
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
      if (!window.mdDiff) await load('kits/md-diff.js');
      if (!window.CallAnswer) await load('kits/call-answer.js');
    } catch { return { count: 0 }; }
    const U = window.UserCalls, D = window.mdDiff;
    if (!U || !D) return { count: 0 };
    let calls;
    try { calls = await U.list({ token }); } catch { return { count: 0 }; }
    const key = f.repo + ':' + f.path;
    // An open documentation call on this file, held on a branch other than the
    // one on screen: on its own branch the edits are already the text.
    const mine = (calls || []).filter((c) => c.open && c.kind === 'documentation' && c.file
      && (!opts.call || c.id === opts.call)
      && U.fileKey(c.file) === key && branchOf(c) !== f.ref && Array.isArray(c.edits) && c.edits.length);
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
        const hit = locate(box, D, md, e, used);
        if (!hit) continue;
        used.add(hit.el);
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
