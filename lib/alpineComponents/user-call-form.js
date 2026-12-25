// alpineComponents/user-call-form.js — one user call as a form.
//
// A user call is one decision a session needs from the owner (user-call/1,
// written by the user-calls skill's user-call.py, one file per call at
// user-calls/<session>-<slug>.json
// in the private store). This is its form, and it is shaped like the branch
// page for the same reason the session page is: a head that says what this is,
// over a pane of files to move through.
//
//   Top      what an executive would be shown: the question, one line of
//            what is at stake, live facts for a linked PR, and two answers:
//            Take, the session's recommendation, or Adjust it. Taking sends
//            from the card; an adjustment is written on its own slide below
//            (the note, and whether the session goes ahead or comes back
//            with a new call), so the card has no note row. A call filed
//            before Take and Adjust keeps its options as buttons and its
//            note row. A merge is approved, and a documentation call
//            recorded, from the verdict circle instead.
//            A call that names a decision tree (`tree`) shows where it sits
//            in place of its question and brief: the goal at the root and the
//            decisions under it, each under the decision it serves, open or
//            closed, with its inquiry and instrument as attribute lines, and
//            the call's own decision ringed (see loadTree). A second tab, a
//            swipe away, says the question plainly: the call's question and
//            brief as text. A tree that cannot be read gives the question and
//            brief back. A call that names a glossary (`glossary`:
//            owner/repo@ref:file.json, entities written by a reader other than
//            the call's author) marks each entity's first mention in the
//            question, the brief and the tree with a small raised dot.
//            Everything the card points to is in the deck below, and the card
//            is how a reader gets there: a marked term brings up the Notes
//            slide with its note marked, Take brings up what it approves and
//            Adjust its form, and a block a material is filed against carries
//            a link to it. The top is the decision; the bottom is what
//            supports it.
//   Bottom   one slide at a time in a snap swiper, as branch-brief's Files
//            pane swipes. The Notes, where the call has a tree or a
//            glossary: for each entity the question a reader has at its mark
//            and the answer, with a ↗ where
//            the word's meaning lives elsewhere. One place for every note, so a
//            term met twice shows the same note, and nothing floats over the
//            text it explains. Then a slide per answer that names one (a
//            material's `answer`), then the rest of the materials: a page
//            rendered, a document as prose, anything else a button out. In a
//            Take or Adjust call, what taking approves leads, before the
//            Notes, and the Adjust form ends the deck while the call is open.
//            n/m, arrows, and a contents list off the mark, because a swipe
//            that starts on a framed page goes to the page.
//
// A DOCUMENTATION CALL IS ANSWERED HERE TOO (owner, 2026-10-29: "It should
// just be the call, and that's the form", not Dictate's machinery). The form
// reads the call's document where kits/call-answer.js's source() finds its
// edits to stage (at the call's base once they are committed, as doc-craft
// asks), and draws each one as md-diff's inline reading with its reason, Keep,
// Discard and a note. Recording writes the same answer line the Map's Docs tab
// writes, with the patch a session applies (answerPatch).
//
// A documentation call with a `review` (the peeves critic's runs on its
// document, which user-call.py's `review` records) adds a Critic view to the
// document's switch, with two faces. By edit, the default, lists the call's
// edits, each card a thread: the trips on that edit in run order, each
// followed by the change that answered it, ending on the last run's verdict,
// with a last thread for the trips outside every edit (criticPlace,
// criticThreadCard). By run lists the runs, each card naming the trips by
// their peeve, the words each quotes and how the session answered it, the
// text the session changed before the next run, and the report as it came
// back (criticCard).
//
// Mounted three ways: as a slide in the session page's deck of calls, as a
// documentation call's card in that page's Calls tab, and on its own at
// pages/user-call.html. A host passes:
//   call      the envelope, already read (the deck has it)
//   src       owner/repo[@ref]:user-calls/<id>.json, read here when `call` is absent
//   repo, ref, path   where the call lives, for the answers file beside it
//   onAnswer  (entry) => void, told when an answer is sent
//
// Answers go to <id>.answers.jsonl beside the call, one JSON line each,
// appended through the owner's token and never edited; the latest line wins.
// Where the call names a PR and the box is ticked, the answer is first
// commented there, which wakes a session subscribed to it.
//
// window.UserCallForm carries the helpers the session page shares: linkOf (a typed
// link to what the renderer draws), prFacts, postAnswer, prOf.
(function () {
  const STORE = 'mehrlander/web-tools-private';
  const PR_TONE = { draft: 'bg-warning/20 border-warning/60', open: 'bg-success/20 border-success/60',
                    merged: 'bg-secondary/20 border-secondary/60', closed: 'bg-error/20 border-error/60' };
  // An edit's word counts by its texts (docWords), kept out of the
  // component's reactive data.
  const WORDS = new Map();
  // The edit list's height in pixels, as the drag-splitter under it last left it in
  // this browser; 160 until it has been dragged.
  const LIST_KEY = 'wt-user-call-list-h', LIST_H = 160;
  const listH = () => { try { const n = +localStorage.getItem(LIST_KEY); return n > 0 ? n : LIST_H; } catch { return LIST_H; } };
  // A proof's pill in the colour of what it opens: a view of the app, a
  // page, a document, or source. The same tints as PR_TONE.
  const KIND_TONE = { view: 'bg-info/20 border-info/60', html: 'bg-primary/20 border-primary/60',
                      md: 'bg-secondary/10 border-secondary/40', code: 'bg-base-200 border-base-300' };
  // The kind of a shipped change, after Keep a Changelog's verbs plus one
  // for work that records rather than alters. The glyph leads the line; its
  // name is the hover title. A line with no kind keeps the plain check.
  const CHANGE_KIND = {
    // A tinted disc with dark ink: this theme's success and warning are pale
    // enough that a bare glyph in them all but disappears.
    added: { icon: 'ph-plus', tone: 'bg-success/30 text-success-content', label: 'Added' },
    changed: { icon: 'ph-swap', tone: 'bg-primary/10 text-primary', label: 'Changed' },
    fixed: { icon: 'ph-wrench', tone: 'bg-warning/40 text-warning-content', label: 'Fixed' },
    removed: { icon: 'ph-minus', tone: 'bg-error/20 text-error', label: 'Removed' },
    recorded: { icon: 'ph-bookmark-simple', tone: 'bg-secondary/10 text-secondary', label: 'Recorded' },
  };
  const PEEKS = new Map();
  // The peeves list a critic run's trips name, read once from the hub at the
  // version the page runs at, and the address each peeve's name links to: its
  // entry on the Map's Peeves tab.
  const HUB = 'mehrlander/web-tools', PEEVES_CSV = 'skills/peeves/peeves.csv';
  const peeveHref = (id) => 'https://mehrlander.github.io/web-tools/app/?view=map&tab=peeves&peeve=' + encodeURIComponent(id);
  const PEEVES = { p: null };
  // A run's verdict as a mark: a pass in the success hue, a run with no
  // verdict in the warning hue, and a failed run, the loop's ordinary step,
  // left grey.
  const VERDICT = {
    pass: { icon: 'ph-seal-check', tone: 'text-success', word: 'Pass' },
    fail: { icon: 'ph-x-circle', tone: 'text-base-content/40', word: '' },
    unknown: { icon: 'ph-question', tone: 'text-warning', word: 'No verdict' },
  };
  const KEPT_TONE = 'border-0 bg-warning/30 text-warning-content';

  // ── Where each of the critic's trips falls among the call's edits ───────
  // A trip the critic tagged (E1, E-) is placed by its tag, through the spans
  // its run was given (user-call.py maps each onto the call's edits), and the
  // change that answered it is the one the session linked (a change's
  // `answers`). A record made before the critic tagged its trips is placed by
  // inference, the method of the measurement over the pilot (session
  // b2664d00, 2026-11-20): the quote is found in the first change at or after
  // its run whose old text holds it, followed through each later change that
  // rewrites the same words, and the paragraph it ends in is looked up among
  // the edits' new text; a quote no change touched is looked up there as it
  // stands. That change is then the one taken to answer it. Text is compared
  // as user-call.py's norm_q compares it.
  const qNorm = (s) => String(s || '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`/g, '').replace(/\*\*/g, '').replace(/[[\]]/g, '')
    .replace(/\s+/g, ' ').trim();
  // A quote's quoted strings, a quote mark inside a code span not counted.
  const qParts = (q) => {
    const qq = String(q || '').replace(/[“”]/g, '"'), bare = qq.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length));
    const parts = [...bare.matchAll(/"([^"]+)"/g)].map((m) => qq.slice(m.index + 1, m.index + 1 + m[1].length));
    return parts.length && qq.trim().startsWith('"') ? parts : [String(q || '')];
  };
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const qRe = (s) => {
    const frags = qNorm(String(s || '').replace(/\(…\)/g, '')).split(/…|\.\.\./)
      .map((f) => f.replace(/^[ :;,]+|[ :;,]+$/g, '')).filter(Boolean);
    return frags.length ? new RegExp(frags.map((f) => f.split(' / ').map(reEsc).join('\\s?/?\\s?')).join('.{0,2000}?')) : null;
  };
  const paras = (s) => String(s || '').split(/\n[ \t]*\n/).filter((p) => p.trim());
  // How much two paragraphs share: the 20-character stretches of a found in b.
  const shared = (a, b) => {
    if (!a || !b) return 0;
    const w = Math.min(20, a.length);
    let n = 0;
    for (let x = 0; x + w <= a.length; x += 5) if (b.includes(a.slice(x, x + w))) n++;
    return n;
  };
  function criticPlace(c) {
    const runs = c?.review?.runs || [], edits = c?.edits || [];
    const final = edits.map((e) => paras(e.to).map(qNorm));
    const changes = [];
    runs.forEach((r, i) => (r.changes || []).forEach((ch, k) => changes.push({ i, k,
      from: qNorm(ch.from), fp: paras(ch.from).map(qNorm), tp: paras(ch.to).map(qNorm) })));
    // A change's new paragraphs that carry its old paragraphs ks: the same one
    // where the counts match, else the one sharing most with each, else all.
    const carry = (ch, ks) => [...new Set(ks.flatMap((k) => {
      if (ch.fp.length === ch.tp.length) return [ch.tp[k]];
      const best = ch.tp.map((t) => shared(ch.fp[k], t)), top = Math.max(0, ...best);
      return top ? [ch.tp[best.indexOf(top)]] : ch.tp;
    }))].filter(Boolean);
    const find = (focus) => {
      let at = null, top = 0;
      final.forEach((ps, m) => ps.forEach((p, n) => {
        for (const f of focus) {
          const s = f === p ? Infinity : shared(f, p);
          if (s > top) { top = s; at = { m: m + 1, p: n }; }
        }
      }));
      return at;
    };
    const place = (q, i) => {
      for (const s of qParts(q)) {
        const re = qRe(s);
        if (!re) continue;
        const hit = changes.find((ch) => ch.i >= i && re.test(ch.from));
        if (hit) {
          let cur = hit, focus = carry(hit, [Math.max(0, hit.fp.findIndex((p) => re.test(p)))]);
          for (;;) {
            let next = null, most = 0;
            for (const ch of changes) {
              if (ch.i <= cur.i) continue;
              const ov = focus.reduce((a, f) => a + shared(f, ch.from), 0);
              if (ov && (!next || ch.i < next.i || (ch.i === next.i && ov > most))) { next = ch; most = ov; }
            }
            if (!next) break;
            const ks = next.fp.map((p, k) => (focus.some((f) => shared(f, p)) ? k : -1)).filter((k) => k >= 0);
            focus = carry(next, ks.length ? ks : next.fp.map((_, k) => k));
            cur = next;
          }
          const at = focus.length ? find(focus) : null;
          if (at) return { ...at, hit };
          continue;
        }
        for (let m = 0; m < final.length; m++) {
          const n = final[m].findIndex((p) => re.test(p));
          if (n >= 0) return { m: m + 1, p: n, hit: null };
        }
      }
      return null;
    };
    // Each trip as a place in a thread: m is the call's edit (0 outside every
    // edit, null where it could not be placed), p the paragraph of that edit's
    // new text, inferred when the tag was missing; ans are the changes taken
    // to answer it, by the session's link or by inference.
    const items = [];
    runs.forEach((r, i) => {
      (r.trips || []).forEach((t, j) => {
        const it = { i, j, t, m: null, p: -1, inferred: false, ans: [], ansInferred: false };
        let guess;
        if (t.edit === 0) it.m = 0;
        else if (Number.isInteger(t.edit)) {
          const span = (r.edits || [])[t.edit - 1];
          it.m = r.edits ? (span?.edit ?? null) : (t.edit <= edits.length ? t.edit : null);
          if (it.m === null) it.dropped = true;
        } else {
          guess = place(t.quote, i);
          it.inferred = true;
          if (guess) { it.m = guess.m; it.p = guess.p; } else it.unplaced = true;
        }
        const linked = (r.changes || []).map((ch, k) => ((ch.answers || []).includes(j + 1) ? { i, k } : null)).filter(Boolean);
        if (linked.length) it.ans = linked;
        else if (t.answer === 'changed') {
          const hit = guess !== undefined ? guess?.hit : place(t.quote, i)?.hit;
          if (hit) { it.ans = [{ i: hit.i, k: hit.k }]; it.ansInferred = true; }
        }
        items.push(it);
      });
      (r.preexisting || []).forEach((x, j) => items.push({ i, j: -1 - j, pre: x, m: 0, p: -1, ans: [] }));
    });
    return items;
  }

  const prOf = (ref) => {
    const m = String(ref || '').match(/^([^/]+\/[^#]+)#(\d+)$/);
    return m ? { slug: m[1], n: m[2], label: m[1].split('/').pop() + ' #' + m[2] } : null;
  };

  // A page or a document, in the shape a peek or a slide draws; a document's
  // prose is fetched once, on first use, and kept.
  // `kind` is md, html, or text: source shown as wrapped text, since a file
  // named as proof may be a script.
  function peekOf(slug, ref, path, kind, url) {
    const key = slug + '@' + ref + ':' + path;
    if (PEEKS.has(key)) return PEEKS.get(key);
    const v = window.Alpine.reactive({ key, repo: slug, ref, kind, path, url, html: '', _asked: false });
    PEEKS.set(key, v);
    return v;
  }
  async function fillPeek(v) {
    if (!v || v.kind === 'html' || v._asked || v.html) return;
    v._asked = true;
    try {
      const text = (await new window.GH({ token: window.TOKEN, repo: v.repo, ref: v.ref }).get(v.path)).text;
      if (v.kind === 'text') { v.html = '<pre>' + window.esc(text) + '</pre>'; return; }
      if (window.gh?.load && !window.chatRender) await window.gh.load('kits/chat-render.js').catch(() => {});
      await window.chatRender?.ready?.().catch(() => {});
      // A leading YAML block is not prose: marked reads its closing fence as a
      // heading's underline and draws the fields as one large heading.
      v.html = window.marked ? window.marked.parse(text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')) : '';
    } catch { v.html = ''; }
  }

  const BRANCH_PAGE = 'https://mehrlander.github.io/web-tools/pages/branch.html';

  // One typed link ({kind, ref, label?}) to where it goes, its mark, and for a
  // page or a document, the peek.
  function linkOf(l, prState) {
    const ref = String(l?.ref || '');
    const out = { href: ref, label: l?.label || ref, icon: 'ph-link', tone: 'border-base-300', peek: null, card: 0, kind: l?.kind || '' };
    // A PR or a branch opens as the branch page, its guide and files, framed
    // in the materials pane; GitHub is the mark beside the name. Without a
    // peek the slide held only a button out to GitHub (owner, 2026-11-03).
    if (l?.kind === 'pr') {
      const p = prOf(ref);
      if (p) {
        out.gh = window.RepoAddress.github.pull(p.slug, p.n);
        out.href = BRANCH_PAGE + '#gh=' + p.slug + '&pr=' + p.n;
        out.label = l.label ? l.label + ' · #' + p.n : p.label;
        out.icon = 'ph-git-pull-request';
        out.tone = PR_TONE[prState?.(p)] || out.tone;
        out.peek = peekOf(p.slug, 'pr-' + p.n, '', 'html', out.href);
      }
    } else if (l?.kind === 'branch') {
      const { repo: slug, ref: br } = window.RepoAddress.parseRepo(ref) || { repo: ref, ref: '' };
      out.gh = window.RepoAddress.github.tree(slug, br || '');
      out.href = BRANCH_PAGE + '#gh=' + slug + '@' + encodeURIComponent(br || '');
      out.label = l.label || slug.split('/').pop() + ' @ ' + window.AssistantMark.shortBranch(br);
      out.icon = 'ph-git-branch';
      out.peek = peekOf(slug, br || '', '', 'html', out.href);
    } else if (l?.kind === 'file') {
      const a = window.RepoAddress.parse(ref);
      if (a && a.ref) {
        const { repo: slug, ref: r, path } = a;
        const md = /\.(md|markdown)$/i.test(path), page = /\.html?$/i.test(path);
        const t = page ? (window.GuideRender?.pageTargets?.(slug, r, [path], null) || [])[0] : null;
        out.gh = window.RepoAddress.github.blob(slug, r, path);
        out.href = t ? t.url : out.gh;
        out.label = l.label || path.split('/').pop();
        out.icon = md ? 'ph-file-text' : page ? 'ph-browser' : 'ph-file-code';
        // A page is its render, a document its prose, anything else its
        // source as wrapped text.
        out.peek = peekOf(slug, r, path, md ? 'md' : page ? 'html' : 'text', out.href);
        out.kind = md ? 'md' : page ? 'html' : 'code';
        // An inquiry record opens its inquiry page (pages/inquiry.html), the
        // record read as where it stands; GitHub stays the mark beside it.
        const inq = /^(?:tracker\/)?inquiries\/([\w-]+-[0-9a-z]{6})\.md$/.exec(path);
        if (inq) { out.href = 'https://mehrlander.github.io/web-tools/pages/inquiry.html#id=' + inq[1]; out.icon = 'ph-compass'; }
      }
    } else if (l?.kind === 'task') {
      // A tracker task the call decides, owner/repo[@ref]:<path>/tracker/tasks/<id>.md.
      // Named by its id, the way the Tending view names a task subject; the
      // task names the call back with `awaiting: user-call <id>`.
      const a = window.RepoAddress.parse(ref);
      if (a) {
        const { repo: slug, path } = a, r = a.ref || 'main';
        out.gh = window.RepoAddress.github.blob(slug, r, path);
        out.href = out.gh;
        out.label = l.label || path.split('/').pop().replace(/\.md$/, '');
        out.icon = 'ph-list-checks';
        out.peek = peekOf(slug, r, path, 'md', out.href);
        out.kind = 'task';
      }
    } else if (l?.kind === 'view') {
      // A view of the Web Tools app, framed live: ref is the app's own query
      // (view=map&tab=context). The frame runs the app at this page's ?use=,
      // chrome off, so the proof is the display the claim is about.
      const q = new URLSearchParams(ref.replace(/^\?/, ''));
      const use = new URLSearchParams(location.search).get('use');
      if (use && !q.has('use')) q.set('use', use);
      if (!q.has('shell')) q.set('shell', 'none');
      out.href = 'https://mehrlander.github.io/web-tools/app/?' + q.toString();
      out.label = l.label || [q.get('view'), q.get('tab')].filter(Boolean).join(' · ');
      out.icon = 'ph-app-window';
      out.peek = peekOf('app', use || 'main', q.toString(), 'html', out.href);
    } else if (l?.kind === 'card') {
      out.card = parseInt(ref, 10) || 0;
      out.href = '#card=' + out.card;
      out.label = l.label || 'Exchange ' + out.card;
      out.icon = 'ph-chat-circle-text';
    }
    return out;
  }

  // ANSWERING A DOCUMENTATION CALL: its decisions made an answer line and
  // recorded beside the call. The form's Record and Release send through it,
  // and so does releaseCall below, so a release from the Docs list writes
  // exactly what one from the form would.
  //   call   the call, a list call already read as text (CallAnswer.listCall)
  //   where  { repo, ref, path } of the call file
  //   doc    { base, raw, at, dec, notes, amend }, as the form's loadDoc fills it
  async function answerDoc({ call, where, doc, note = '', token, comment = false, from, docFor = null }) {
    const entry = entryFor({ call, where, doc, note });
    // A write that lost a race re-reads the log, and docFor(logText) gives
    // the doc again from what it now holds, so the retry carries verdicts
    // that landed in between (releaseCall's priorFrom).
    const remake = docFor ? (text) => entryFor({ call, where, doc: docFor(text), note }) : null;
    const written = await window.CallAnswer.record({ where, call, entry, token, comment, from, ...(remake ? { remake } : {}) });
    return written && !Array.isArray(written) ? written : entry;
  }
  // A proposition's documents share one log (kits/propositions.js), so a line
  // names its document and the draft it was decided on, each verdict too, and
  // only the lines on this one count here.
  const placeOf = (c) => (c?.proposition ? { document: c.proposition.document, draft: c.proposition.draft } : null);
  const ownLines = (rows, c) => { const at = placeOf(c); return at ? rows.filter((r) => r?.document === at.document && r.draft === at.draft) : rows; };
  // The answer line for a doc's decisions, unrecorded.
  function entryFor({ call, where, doc, note = '' }) {
    const A = window.CallAnswer, f = A.fileOf(call), ds = doc.dec;
    const decisions = ds.map((d, i) => { const n = String(doc.notes?.[i] || '').trim(), to = d === 'amended' ? doc.amend?.[i] : null;
      return { edit: i + 1, decision: d, ...(to != null ? { to } : {}), ...(n ? { note: n } : {}) }; });
    // NO PATCH WHILE AN EDIT IS OPEN. answerPatch keeps only the
    // confirmed edits, so with one undecided it would take that edit
    // out of the branch as though it had been discarded.
    const open = ds.filter((d) => d === 'open').length;
    // A new document holds no edits array (it is decided whole).
    const patch = open ? '' : A.answerPatch({ path: f.path, base: doc.base, raw: doc.raw, edits: call.edits || [], decisions: ds, committed: doc.at, amend: doc.amend || [] });
    const entry = A.entry({ decisions, note, call: where.repo + (where.ref && where.ref !== 'main' ? '@' + where.ref : '') + ':' + where.path,
                            file: f.repo + ':' + f.path, ...(doc.at ? { base: doc.at } : {}), ...(patch ? { patch, apply: 'session' } : {}) });
    // A NEW DOCUMENT has no edits to decide (user-call.py's `new`): Record
    // approves it whole, so the answer says so rather than nothing.
    if (call?.new) entry.answer = 'approved';
    const at = placeOf(call);
    if (at) Object.assign(entry, at, { decisions: entry.decisions.map((d) => ({ document: at.document, ...d })) });
    return entry;
  }
  // RELEASE WITHOUT A FORM (the Docs list's "Release all" on a branch, the
  // Docs view's Approve, a document reading's Record): the open call's
  // document read as loadDoc reads it, every staged edit kept as releaseDoc
  // keeps it (an edit standing any other way keeps its standing), and the
  // answer sent through answerDoc, posting on the call's pull request as the
  // form does by default. Resolves to the answer line.
  //   decisions  one per edit ('confirmed', 'discarded', 'open'), in place of
  //              confirming every staged edit: the chips' decisions on a
  //              document's reading. An edit it leaves out stays open.
  //   notes      one note per edit; note, the answer's own note; comment,
  //              whether to post on the pull request (default: when there is one).
  // A release some edits of which an earlier line already decided (another
  // matter's approval) is accepted while any edit is undecided; the earlier
  // verdicts are carried into the new line (priorVerdicts).
  // The verdicts the release's decision log last recorded, by edit number:
  // only those that settle an edit (DocReleases.DECIDED), read fresh.
  async function priorVerdicts(where, token, c) {
    const log = String(where.path || '').replace(/\.json$/, '.decisions.jsonl');
    let text = '';
    try { text = (await new window.GH({ token, repo: where.repo, ref: where.ref || 'main' }).get(log, window.GH.FRESH))?.text || ''; }
    catch (e) { if (e?.status !== 404) throw e; }
    return priorFrom(text, c);
  }
  // The same, from a log's text.
  function priorFrom(text, c) {
    const DECIDED = window.DocReleases?.DECIDED || new Set(['confirmed', 'discarded', 'amended']);
    const rows = ownLines(String(text || '').split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean), c);
    const out = new Map();
    for (const d of rows.at(-1)?.decisions || []) if (d && Number.isInteger(d.edit) && DECIDED.has(d.decision)) out.set(d.edit, d);
    out.lines = rows.length;
    return out;
  }
  // THE WORDING DECIDED IS THE WORDING SHOWN. A view may hold a hold as this
  // device last read it, or as an open page read it an hour ago, and a line
  // decides an edit by its number, so a hold redrafted since is not decided:
  // its record is read again here, and one with other wording is refused.
  async function sameWording(where, token, c) {
    const now = JSON.parse((await new window.GH({ token, repo: where.repo, ref: where.ref || 'main' }).get(where.path, window.GH.FRESH)).text);
    const doc = c.proposition ? now.documents?.[c.proposition.document - 1] : now;
    const wording = (r) => JSON.stringify([(r?.edits || []).map((e) => [e.item, e.from, e.to]), r?.content || '']);
    if (wording(doc) !== wording(c) || (c.proposition && doc.draft !== c.proposition.draft)) throw new Error('its wording has changed since this page read it. Read the held documents again');
  }
  async function releaseCall(c, { token = window.TOKEN, from = 'the Docs list', decisions = null, notes = null, note = '', comment = null } = {}) {
    if (c?.kind !== 'documentation') throw new Error('not a documentation call');
    if ((!c.open && !(c.undecided && c.undecided.length)) || c.closed) throw new Error('the call is already answered');
    if (!window.CallAnswer) await window.gh.load('kits/call-answer.js');
    const A = window.CallAnswer;
    await A.ready();
    const f = A.fileOf(c);
    if (!f) throw new Error('the call names no file');
    let call = A.listOf(c) ? A.listCall(c) : c;
    const isRel = c?._source === 'doc-release' || /^doc-(release|hold)\/1$/.test(c?.schema) || /^doc-(releases|holds)\//.test(String(c?._path || ''));
    const pr = prOf(call.pr), prBase = pr ? async () => (await prFacts(call.pr))?.base : null;
    let base = '', status = [], at = '', raw = '';
    if (c.new && typeof c.content === 'string') {
      base = c.content;
    } else {
      const read = (ref) => new window.GH({ token, repo: f.repo, ref }).get(f.path, window.GH.FRESH).then((r) => r.text);
      const src = await A.source(call, read, prBase);
      base = src.base; status = src.status; at = src.committed; raw = src.raw || '';
      if (src.call) call = src.call;
    }
    const dir = isRel ? 'doc-holds/' : 'user-calls/';
    const where = { repo: c._repo || STORE, ref: c._ref || 'main', path: c._path || dir + c.id + '.json' };
    // A RELEASE TWO MATTERS SHARE is decided one matter at a time, and
    // doc-hold.py apply reads only the last line, so each line carries every
    // verdict an earlier line gave: an edit already confirmed, discarded or
    // amended keeps that verdict, its amended text and its note, and the
    // caller's decisions fill only the edits still undecided. The log is read
    // here, just before the write, so a decision made elsewhere since this
    // page read the list is carried rather than overwritten.
    // A write that loses a race is retried, and each retry merges again from
    // the log as it then stands (answerDoc's docFor), so an approval that
    // landed in between is carried too.
    const docFrom = (prior) => {
      // A new document is decided whole: any line answers it.
      if (c.new && prior.lines) throw new Error('the call is already answered');
      if (prior.size && status.length && status.every((_, i) => prior.has(i + 1))) throw new Error('the call is already answered');
      const dec = status.map((x, i) => (prior.has(i + 1) ? prior.get(i + 1).decision
        : x !== 'staged' ? x : decisions ? decisions[i] || 'open' : 'confirmed'));
      const amend = dec.map((d, i) => (d === 'amended' ? prior.get(i + 1)?.to ?? null : null));
      const kept = dec.map((_, i) => String(notes?.[i] || '').trim() || prior.get(i + 1)?.note || '');
      return { base, raw, at, dec, notes: kept, amend };
    };
    const [prior] = isRel ? await Promise.all([priorVerdicts(where, token, c), sameWording(where, token, c)]) : [new Map()];
    const doc = docFrom(prior);
    return answerDoc({ call, where, doc, note, token, comment: comment ?? !!pr, from,
                       ...(isRel ? { docFor: (text) => docFrom(priorFrom(text, c)) } : {}) });
  }

  // The PR's state, CI on its head, mergeability and size. Read when a form
  // opens and never written, so never stale.
  async function prFacts(ref) {
    const p = prOf(ref);
    if (!p || !window.GH) return null;
    const g = new window.GH({ token: window.TOKEN, repo: p.slug });
    const pr = await g.req('pulls/' + p.n);
    let ci = '';
    try {
      const runs = (await g.req('commits/' + pr.head.sha + '/check-runs'))?.check_runs || [];
      const bad = runs.filter((r) => ['failure', 'timed_out', 'cancelled'].includes(r.conclusion)).length;
      const going = runs.filter((r) => r.status !== 'completed').length;
      ci = !runs.length ? 'no checks' : bad ? bad + ' failing' : going ? 'running' : 'passing';
    } catch { ci = ''; }
    return { state: pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open',
             ci, mergeable: pr.mergeable_state || '', files: pr.changed_files, add: pr.additions,
             del: pr.deletions, title: pr.title, url: pr.html_url,
             commits: pr.commits, updated: pr.updated_at, branch: pr.head?.ref || '', base: pr.base?.ref || '', slug: p.slug, n: p.n };
  }

  // Append one answer line; comment it on a PR first when asked, so the
  // comment's address rides in the line. Read fresh, PUT with the sha, and on
  // a lost race read again, as kits/notes.js appends.
  // `token` is for a host that keeps its token somewhere other than
  // window.TOKEN (Dictate reads the stored one); otherwise that global is used.
  // `entries` in place of `entry` appends several lines in one commit, for a
  // form that saves a batch (pages/inspection.html), and resolves to them.
  // `remake(logText)`, where given, builds the line again from the log as
  // each try reads it, so a retry after a lost race carries what landed in
  // between (releaseCall); without it the first line is sent again.
  async function postAnswer({ repo, ref, path, entry, entries, pr, comment, token, remake = null }) {
    if (!window.GH.toBase64 && window.gh?.load) await window.gh.load('gh-store.js');
    if (!window.LastWrite && window.gh?.load) await window.gh.load('kits/last-write.js').catch(() => {});
    const tk = token || window.TOKEN;
    const g = new window.GH({ token: tk, repo, ref });
    let lines = entries || [entry];
    entry = lines[0];
    const by = entry.by || (await g.req('/user').catch(() => ({})))?.login || '';
    for (const e of lines) e.by = e.by || by;
    if (pr && comment) {
      const c = await new window.GH({ token: tk, repo: pr.slug })
        .req('issues/' + pr.n + '/comments', { method: 'POST', body: JSON.stringify({ body: comment }) });
      entry.comment = c?.html_url || '';
    }
    for (let tries = 1; ; tries++) {
      let cur = { text: '', sha: null };
      try { const f = await g.get(path, window.GH.FRESH); cur = { text: f.text, sha: f.sha }; }
      catch (e) { if (e?.status !== 404) throw e; }
      // A log that lags behind this page's last line on it (kits/last-write.js).
      const mine = window.LastWrite?.ours(repo, path, cur.sha, ref);
      if (mine?.text != null) cur = mine;
      if (remake && !entries) {
        const again = remake(cur.text);
        again.by = again.by || by; again.comment = again.comment || entry.comment;
        lines = [again]; entry = again;
      }
      const text = (cur.text && !cur.text.endsWith('\n') ? cur.text + '\n' : cur.text) + lines.map((e) => JSON.stringify(e) + '\n').join('');
      const put = { message: 'answer: ' + path.split('/').pop() + ' = ' + (entries ? lines.length + (lines.length === 1 ? ' line' : ' lines') : entry.answer),
                    content: window.GH.toBase64(text), branch: ref };
      if (cur.sha) put.sha = cur.sha;
      try {
        const res = await g.req('contents/' + path, { method: 'PUT', body: JSON.stringify(put) });
        if (res?.content?.sha) window.LastWrite?.wrote(repo, path, { was: cur.sha, sha: res.content.sha, text }, ref);
        return entries || entry;
      }
      catch (e) { if ((e?.status !== 409 && e?.status !== 422) || tries >= 3) throw e; }
    }
  }

  // Branches as branch-brief slides in a deck over whatever is showing: the
  // session page's branch chips and a call's PR panel both open this. Each
  // item: { slug, branch, pr?, prState?, icon?, repoShort?, short?, url? }.
  const BRANCH_KITS = ['kits/review-target.js', 'kits/branch-status.js', 'kits/guide-render.js', 'kits/csv.js',
                       'kits/content-registry.js', 'kits/route-activity.js', 'kits/branch-brief.js',
                       'kits/cm6-merge.js', 'alpineComponents/file-review.js', 'alpineComponents/branch-brief.js'];
  const branchUrl = (b) => 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=' + b.slug + '@'
    + encodeURIComponent(b.branch) + (b.pr ? '&pr=' + b.pr : '');
  // `opts.pane` opens every slide on that pane of the branch form ('files'
  // or 'guide'), for a caller that came for the files rather than the brief.
  async function openBranchDeck(items, start = 0, opts = {}) {
    const list = (items || []).map((b) => ({ repoShort: b.slug.split('/').pop(), icon: 'ph-git-branch',
      short: window.AssistantMark.shortBranch(b.branch), url: branchUrl(b), ...b }));
    if (!list.length || !window.swipeDeck) return;
    for (const k of BRANCH_KITS) if (window.gh?.load) await window.gh.load(k).catch(() => {});
    const keys = [];
    let h = null;
    h = window.swipeDeck.open({
      count: list.length, start,
      slideScroll: false,
      innerClass: 'h-full w-full min-w-0',
      icon: list[start].icon,
      title: list[start].repoShort,
      subtitle: list[start].branch,
      link: { href: list[start].url, title: 'Open the branch page' },
      index: (i) => ({ title: list[i].repoShort, subtitle: list[i].pr ? '#' + list[i].pr + ' ' + (list[i].prState || '') : 'no PR',
                       icon: list[i].icon, group: list[i].branch, section: list[i].short }),
      render: (i, slide, ctx) => {
        const b = list[i];
        const key = '__deckBranch' + i + '_' + Date.now().toString(36);
        keys[i] = key;
        window[key] = { repo: b.slug, branch: b.branch, base: 'main', pr: b.pr ? String(b.pr) : '', framed: true,
                        chrome: ctx?.setChrome, ...(opts.pane ? { pane: opts.pane } : {}) };
        const el = document.createElement('div');
        el.className = 'h-full';
        el.setAttribute('x-data', 'branchBrief(window.' + key + ')');
        slide.append(el);
        window.Alpine.initTree(el);
      },
      release: (i) => { if (keys[i]) { delete window[keys[i]]; keys[i] = null; } },
      onSlide: (i) => {
        const b = list[i];
        if (!h) return;
        h.setTitle?.(b.repoShort); h.setSubtitle?.(b.branch); h.setIcon?.(b.icon);
        h.setLink?.({ href: b.url, title: 'Open the branch page' });
      },
    });
  }

  // A document's prose, the same in the pane and in the full-screen deck.
  const PROSE = '[overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap px-4 py-3 text-base leading-7'

  // ── Step art ─────────────────────────────────────────────────────────
  // The tree's steps by their kind, drawn here rather than as icon-font
  // glyphs: each two-tone in its kind's colour (--k reaches them as
  // currentColor), with one red detail each, and the goal a filled badge with
  // a dart in its red bull, so it reads first. The red is the owner's ask: a
  // little more exciting, not gaudy. Each draws its kind and nothing of one
  // call's content: the first designs drew the instrument as a key because
  // that call's was an answer key, which the owner caught.
  const RED = '#e5484d', INK = '#1f2937';
  const SVG = (size, body) => '<svg viewBox="0 0 24 24" class="' + size + ' shrink-0 overflow-visible" aria-hidden="true">' + body + '</svg>';
  const STEP_ART = {
    goal: SVG('size-[1.85em]', '<circle cx="12" cy="12" r="11.5" fill="currentColor"/><circle cx="12" cy="12" r="6.8" fill="none" stroke="#fff" stroke-width="1.8"/>'
      + '<circle cx="12" cy="12" r="3" fill="' + RED + '"/><path d="M12.3 11.7 20.6 3.4" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round"/>'
      + '<path d="M18.9 5.1 18.3 1.6 20.2 1.5 21.4 2.6zM18.9 5.1 22.4 5.7 22.5 3.8 21.4 2.6z" fill="' + RED + '" stroke="#fff" stroke-width=".5" stroke-linejoin="round"/>'),
    // the fork, its junction lit: where the choice is made, not which way
    decide: SVG('size-[1.45em]', '<path d="M12 21.5V14L6.4 8.4M12 14l5.6-5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle cx="5" cy="6.5" r="2.7" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="6.5" r="2.7" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.6"/>'
      + '<circle cx="12" cy="14" r="2.6" fill="' + RED + '"/>'),
    // a closed fork: the path taken solid, the other faded, nothing red
    decided: SVG('size-[1.45em]', '<path d="M12 21.5V14L6.4 8.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M12 14l5.6-5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="1.6 2.6" opacity=".45"/>'
      + '<circle cx="5" cy="6.5" r="2.7" fill="currentColor"/><circle cx="19" cy="6.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".45"/>'),
    know: SVG('size-[1.45em]', '<circle cx="10" cy="10" r="6.6" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2"/>'
      + '<path d="m15.4 15.4 5.2 5.2" stroke="' + RED + '" stroke-width="3" stroke-linecap="round"/><path d="M7.2 8.6a3.2 3.2 0 0 1 2.9-2.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>'),
    // how we tell: a gauge, its needle red
    tool: SVG('size-[1.45em]', '<path d="M2.8 17.5a9.2 9.2 0 0 1 18.4 0z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
      + '<path d="M6 12.6l1.2.9M12 8.3v1.5M18 12.6l-1.2.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'
      + '<path d="M12 17.5 16.4 11.2" stroke="' + RED + '" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.5" r="1.7" fill="currentColor"/>'),
  };
  // What an adjustment sets off: the session goes ahead, or drafts the change
  // and puts it back to the owner as a new call (user-call.py, `then`).
  const THEN = [
    { k: 'go', label: 'Adjust and go', icon: 'ph-arrow-right', hint: 'The session makes the change and carries on.' },
    { k: 'return', label: 'Come back first', icon: 'ph-arrow-u-up-left', hint: 'The session drafts the change and files a new call to show you before it acts.' },
  ];
  // The two who talk the question down: Pip, round and curious, and Pap, square
  // and unimpressed. Drawn in the theme's info and warning colours, paled.
  const SPRITES = {
    pip: '<svg viewBox="0 0 40 40" class="size-9 shrink-0 text-[color-mix(in_oklab,var(--color-info)_55%,white)]" aria-hidden="true">'
      + '<path d="M20 7.5c0-3 1.6-4.6 4.4-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'
      + '<circle cx="20" cy="22.5" r="15" fill="currentColor"/>'
      + '<ellipse cx="14.5" cy="20.5" rx="3.6" ry="4.3" fill="#fff"/><ellipse cx="25.5" cy="20.5" rx="3.6" ry="4.3" fill="#fff"/>'
      + '<circle cx="15.3" cy="21.6" r="1.9" fill="' + INK + '"/><circle cx="26.3" cy="21.6" r="1.9" fill="' + INK + '"/>'
      + '<path d="M16.2 29q3.8 3 7.6 0" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round"/></svg>',
    pap: '<svg viewBox="0 0 40 40" class="size-9 shrink-0 text-[color-mix(in_oklab,var(--color-warning)_70%,white)]" aria-hidden="true">'
      + '<rect x="4.5" y="6.5" width="31" height="30" rx="9" fill="currentColor"/>'
      + '<path d="M10.4 20a3.6 3.6 0 0 0 7.2 0z" fill="#fff"/><path d="M22.4 20a3.6 3.6 0 0 0 7.2 0z" fill="#fff"/>'
      + '<circle cx="14" cy="21.4" r="1.7" fill="' + INK + '"/><circle cx="26" cy="21.4" r="1.7" fill="' + INK + '"/>'
      + '<path d="M10 20h8M22 20h8" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round"/>'
      + '<path d="M22.5 15.2l7-2.2" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round"/>'
      + '<path d="M15.5 29.5h9" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round"/></svg>',
  };
    + ' [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-4 [&_p]:my-2'
    + ' [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:link [&_code]:font-mono'
    + ' [&_code]:text-sm [&_table]:text-sm [&_pre]:font-mono [&_pre]:text-sm [&_pre]:leading-6';

  // A tip's text, as an edit's background and a call's brief are written:
  // **bold** and `code` drawn, and a date kept on one line.
  const tipText = (text) => window.esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold">$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="rounded bg-base-200 px-1 font-mono text-[12px]">$1</code>')
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, '<span class="whitespace-nowrap">$1</span>');
  // On its own page a call is read, not answered (owner, 2026-11-28), so a
  // remark goes in a FAB note about the call, which user-call.py answers
  // reports. The icon is the add-note row of docs/action-icons.csv, in the
  // call's first row: beside the question, a merge's verdict or a tree's tabs.
  const NOTE_BUTTON = `<button type="button" x-show="standalone" @click="noteOnCall()" data-note-on-call aria-label="Add a note on this call" data-title-tip="Add a note on this call"
                class="btn btn-sm btn-ghost btn-square shrink-0 text-base-content/50 hover:text-primary"><i class="ph ph-note-pencil text-lg"></i></button>`;

  const TEMPLATE = `
    <div class="h-full flex flex-col min-h-0 bg-base-100">
      <div x-show="err" class="m-3 alert alert-warning" x-text="err"></div>
      <div x-show="!c && !err" class="flex-1 flex items-center justify-center">
        <span class="loading loading-spinner text-primary"></span></div>
      <!-- Two cards on the page's own ground, as branch-brief lays out its
           guide and its Files pane: the framing above, the materials below. -->
      <template x-if="c">
        <!-- A DOCUMENTATION CALL IS ONE DOCUMENT, so it takes the slide whole
             (owner, 2026-11-07): no ground, no card border, no gap. The two
             cards are for the kinds that hold materials beside the question. -->
        <div class="flex-1 min-h-0 flex flex-col" :class="c.kind === 'documentation' ? '' : 'gap-2 p-3 bg-base-200/40'" data-call-ground>
          <div class="bg-base-100 px-4 gap-2 [&_[data-lit]]:rounded-[3px] [&_[data-lit]]:bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)]" :class="[c.kind === 'documentation' ? 'flex-1 min-h-0 flex flex-col overflow-hidden pt-2.5' : 'shrink-0 rounded-xl border border-base-300 py-2.5 grid grid-cols-[minmax(0,1fr)] overflow-y-auto', c.tree ? 'max-h-[62%]' : c.kind === 'documentation' ? '' : 'max-h-[40%]']"
               @pointerenter="inCard = true" @pointerover="entOver($event)" @pointerleave="inCard = false; entLeave($event)" @click="entClick($event)" @focusin="entFocus($event)" data-call-card>
            <!-- AN EXECUTIVE'S GLANCE: the question, one line of what is at
                 stake, and answers that are only answers. Depth is in the
                 materials below, never in the answers. -->
            <!-- In the deck a documentation call's header already names its
                 document, so the question is not repeated (owner, 2026-11-07);
                 on its own page the question is the only title it has. -->
            <div x-show="c.kind !== 'merge' && !chained && !(hosted && c.kind === 'documentation')" class="flex items-start gap-2" data-call-question>
              <div class="grow text-lg sm:text-xl font-semibold leading-snug" x-html="ann(c.question)"></div>
              <a x-show="repo === 'mehrlander/web-tools-private' && path && path.startsWith('user-calls/')"
                 :href="'https://mehrlander.github.io/web-tools/app/?view=map&tab=connections&focus=' + encodeURIComponent('web-tools-private:' + path)"
                 class="btn btn-sm btn-ghost btn-square" aria-label="Explore connections in Map" data-title-tip="Explore connections in Map"><i class="ph ph-graph text-lg"></i></a>
              ${NOTE_BUTTON}
              <span x-show="!hosted && c.kind === 'documentation'" class="shrink-0" x-effect="if (!hosted && !chained && c.kind === 'documentation') $el.replaceChildren(verdictEl())"></span>
            </div>
            <!-- A MERGE CALL is a standard confirm panel, not a question: its
                 kind and PR, one status line, the verdict circle top right,
                 then what shipped. Inside the session page's deck the kind,
                 the PR pill and the circle ride in the deck's header (onHead),
                 so the card starts at the status; on its own page they lead. -->
            <template x-if="c.kind === 'merge'">
              <div class="grid gap-1">
                <div class="flex items-center gap-2 min-w-0">
                  <template x-if="!hosted">
                    <div class="flex items-center gap-1.5 min-w-0 text-sm">
                      <i class="ph ph-git-merge shrink-0 opacity-60"></i><span class="font-semibold shrink-0">Confirm merge</span>
                      <button type="button" data-pr-chip @click="togglePr($el)"
                         class="inline-flex items-center gap-1 rounded-full border px-2 leading-6 hover:bg-base-200 min-w-0"
                         :class="tone(facts?.state)" :aria-expanded="prOpen ? 'true' : 'false'" :data-title-tip="pr?.label">
                        <i class="ph ph-git-pull-request shrink-0"></i><span x-text="'#' + (pr?.n || '')"></span></button>
                    </div>
                  </template>
                  <!-- One status line: loose ends and readiness together. -->
                  <div x-show="hosted" class="min-w-0 text-sm">
                    <div x-show="facts?.state === 'merged'" class="opacity-70">Already merged.</div>
                    <div x-show="!(c.loose || []).length && facts?.state !== 'merged'" class="flex items-center gap-1.5 opacity-70 min-w-0">
                      <i class="ph ph-check-circle shrink-0 text-success"></i><span class="truncate" x-text="'No loose ends' + (facts && !blocker ? ' · nothing blocks it' : '')"></span></div>
                    <div x-show="(c.loose || []).length" class="flex items-center gap-1.5 text-warning">
                      <i class="ph ph-circle-dashed shrink-0"></i><span x-text="(c.loose || []).length + ' loose ' + ((c.loose || []).length === 1 ? 'end' : 'ends')"></span></div>
                  </div>
                  <!-- The verdict circle: in the deck's header when hosted,
                       here, top right, on the call's own page. -->
                  <span x-show="!hosted" class="ml-auto flex shrink-0 items-center gap-1">${NOTE_BUTTON}
                    <span x-init="hosted || $el.replaceChildren(verdictEl())"></span></span>
                </div>
                <div class="grid gap-0.5 text-sm">
                  <template x-for="x in (c.loose || [])" :key="x">
                    <div class="flex gap-1.5 leading-snug text-warning"><i class="ph ph-circle-dashed mt-0.5 shrink-0"></i><span x-text="x"></span></div>
                  </template>
                  <div x-show="!hosted && facts?.state === 'merged'" class="opacity-70">Already merged.</div>
                  <div x-show="!hosted && !(c.loose || []).length && facts?.state !== 'merged'" class="flex items-center gap-1.5 opacity-70">
                    <i class="ph ph-check-circle text-success"></i><span x-text="'No loose ends' + (facts && !blocker ? ' · nothing blocks it' : '')"></span></div>
                </div>
              </div>
            </template>
            <!-- The PR as one compact chip in its state's colour, as the
                 session page draws a branch; its facts speak only when they
                 are a reason not to answer yet. A documentation call's brief
                 waits behind the icon in its document's head only on a card in
                 the session page's list of calls (owner, 2026-11-21: there the
                 owner judges such a call by its edits); the deck and the call's
                 own page show it here, as a line. -->
            <a x-show="c.consultation && !c.closed" class="link link-primary text-sm"
               :href="'../app/?view=calls&tab=comment&item=' + encodeURIComponent(c.id)">Review the request and comment in Calls</a>
            <p x-show="!chained && (c.kind === 'documentation' ? (pr && !hosted) || (c.brief && !listed) : c.brief)" class="text-sm sm:text-base leading-snug">
              <span x-show="c.kind !== 'documentation' || !listed" class="text-base-content/80" x-html="ann(c.brief)"></span>
              <button type="button" x-show="pr && !(hosted && c.kind === 'documentation')" data-pr-chip @click="togglePr($el)"
                 class="ml-1 inline-flex items-center gap-1 rounded-full border px-2 text-sm leading-6 align-middle hover:bg-base-200"
                 :class="tone(facts?.state)" :aria-expanded="prOpen ? 'true' : 'false'">
                <i class="ph ph-git-pull-request"></i><span x-text="'#' + (pr?.n || '')"></span></button>
            </p>
            <!-- WHERE IT SITS: the decision in the structure it serves, a design
                 from the template route with this call's block open and ringed,
                 so the question is understood before its materials. -->
            <!-- The scroll sits one level in: a grid item that scrolls has an
                 automatic minimum height of zero, so a card at its max height
                 squeezed it and clipped the open block. A plain item keeps its
                 content's height, and the card scrolls instead. -->
            <!-- TWO WAYS INTO THE QUESTION, a tab each and a swipe between them:
                 the diagram, and the question said plainly (the call's question and
                 brief, as text at the card's full width). Each view is one track
                 wide, and the strip is as tall as the taller, so switching never
                 moves what is below; it scrolls sideways and the tabs follow it. -->
            <div x-show="c.tree" :class="!chained && 'border-t border-base-200 pt-2'">
              <!-- The tabs scroll sideways when they outrun a phone. The views
                   keep one fixed height, each scrolling inside it, so a long
                   view never pushes the answers down. -->
              <div x-show="chained" class="-mt-1 mb-1 flex items-start gap-1">
              <div role="tablist" aria-label="The question"
                   class="tabs tabs-border tabs-sm min-w-0 grow flex-nowrap overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <template x-for="(t, i) in views" :key="t.k">
                  <button type="button" role="tab" class="tab shrink-0" :class="view === i && 'tab-active'" :aria-selected="String(view === i)" @click="showView(i)" x-text="t.label"></button>
                </template>
              </div>
              ${NOTE_BUTTON}</div>
              <div x-ref="views" @scroll.passive="onViews()" :class="chained && 'h-[min(20rem,44vh)] sm:h-[15rem]'"
                   class="flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div class="w-full min-w-full shrink-0 snap-start h-full overflow-y-auto overscroll-y-contain" role="tabpanel">
                  <div x-show="!chainHTML" class="text-sm opacity-50" x-text="chainErr || 'Reading where this sits…'"></div>
                  <div class="overflow-x-auto pb-2 pl-1.5" x-html="chainHTML"></div>
                </div>
                <div x-show="chained" class="w-full min-w-full shrink-0 snap-start h-full overflow-y-auto overscroll-y-contain grid grid-cols-[minmax(0,1fr)] content-start gap-2 pb-2 pl-1.5" role="tabpanel">
                  <div class="text-lg font-semibold leading-snug" x-html="ann(c.question)"></div>
                  <p x-show="c.brief" class="leading-snug text-base-content/80" x-html="ann(c.brief)"></p>
                  <p x-show="ta" class="leading-snug"><span class="font-semibold" x-text="'Recommended: ' + c.recommend"></span><span x-show="c.why" class="text-base-content/70" x-text="', since ' + c.why"></span></p>
                </div>
                <!-- Questions anyone would ask, each answered short. -->
                <div x-show="chained && vw?.questions?.length" class="w-full min-w-full shrink-0 snap-start h-full overflow-y-auto overscroll-y-contain grid grid-cols-[minmax(0,1fr)] content-start gap-3 pb-2 pl-1.5 pr-1" role="tabpanel">
                  <template x-for="(x, i) in (vw?.questions || [])" :key="i">
                    <div class="leading-snug">
                      <div class="font-semibold" x-text="x.q"></div>
                      <div class="text-base-content/80"><span x-text="x.a"></span>
                        <button x-show="seeLabel(x.see)" type="button" @click.stop="goSee(x.see)" data-see
                          class="ml-1 inline-flex max-w-full items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--color-primary)_35%,var(--color-base-100))] bg-primary/5 px-2 align-[0.1em] text-xs leading-5 text-primary hover:bg-primary/10">
                          <i class="ph ph-arrow-down shrink-0"></i><span class="truncate" x-text="seeLabel(x.see)"></span></button></div>
                    </div>
                  </template>
                </div>
                <!-- A radio opener: the question as a host would sell it. -->
                <div x-show="chained && vw?.radio?.lines?.length" class="w-full min-w-full shrink-0 snap-start h-full overflow-y-auto overscroll-y-contain grid grid-cols-[minmax(0,1fr)] content-start gap-2 pb-2 pl-1.5 pr-1" role="tabpanel">
                  <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-error/80">
                    <span class="inline-block size-2 rounded-full bg-error/80"></span><span x-text="vw?.radio?.title || 'On air'"></span></div>
                  <template x-for="(l, i) in (vw?.radio?.lines || [])" :key="i">
                    <p class="leading-relaxed" :class="l.startsWith('[') ? 'text-sm italic text-base-content/55' : ''" x-text="l"></p>
                  </template>
                </div>
                <!-- Pip and Pap, talking the question down to size. -->
                <div x-show="chained && vw?.dialog?.length" class="w-full min-w-full shrink-0 snap-start h-full overflow-y-auto overscroll-y-contain grid grid-cols-[minmax(0,1fr)] content-start gap-2 pb-2 pl-1.5 pr-1" role="tabpanel">
                  <template x-for="(d, i) in (vw?.dialog || [])" :key="i">
                    <div class="flex items-end gap-2" :class="d.who === 'pap' && 'flex-row-reverse'">
                      <span class="inline-flex" x-html="sprite(d.who)" :aria-label="castName(d.who)"></span>
                      <div class="min-w-0 max-w-[82%] rounded-2xl px-3 py-1.5 leading-snug"
                           :class="d.who === 'pap' ? 'rounded-br-sm bg-[color-mix(in_oklab,var(--color-warning)_16%,var(--color-base-100))]' : 'rounded-bl-sm bg-[color-mix(in_oklab,var(--color-info)_12%,var(--color-base-100))]'">
                        <span x-text="d.line"></span>
                        <button x-show="seeLabel(d.see)" type="button" @click.stop="goSee(d.see)" data-see
                          class="ml-1 inline-flex max-w-full items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--color-primary)_35%,var(--color-base-100))] bg-primary/5 px-2 align-[0.1em] text-xs leading-5 text-primary hover:bg-primary/10">
                          <i class="ph ph-arrow-down shrink-0"></i><span class="truncate" x-text="seeLabel(d.see)"></span></button></div>
                    </div>
                  </template>
                </div>
              </div>
            </div>
            <!-- A documentation call shows no PR readiness (owner, 2026-11-07):
                 the call asks about wording, and the PR's state is the
                 session's to settle before it merges. -->
            <p x-show="blocker && c.kind !== 'documentation'" class="text-sm text-warning flex items-center gap-1" data-call-blocker>
              <i class="ph ph-warning-circle"></i><span x-text="blocker"></span></p>
            <!-- A documentation call's summary is each edit's background and
                 proposal; it shows no recommendation (owner, 2026-11-07). -->
            <p x-show="c.recommend && !(ta && chained) && c.kind !== 'documentation'" class="text-sm opacity-70" data-call-recommend>
              <i class="ph ph-star-four text-primary"></i>
              <span x-text="'I recommend ' + c.recommend + (c.why ? ': ' + c.why : '.')"></span>
              <button type="button" x-show="answerable && !answering && !standalone" @click="answering = true" data-answer-here
                      class="ml-1 cursor-pointer whitespace-nowrap text-xs text-base-content/50 underline decoration-dotted underline-offset-2 hover:text-primary">Answer here</button></p>
            <button type="button" x-show="answerable && !answering && ta && chained && !standalone" @click="answering = true" data-answer-here
                    class="justify-self-start cursor-pointer text-xs text-base-content/50 underline decoration-dotted underline-offset-2 hover:text-primary">Answer here</button>
            <!-- A DOCUMENTATION CALL is answered here, on the document itself:
                 md-diff draws the file with each edit as a container that
                 swipes between the old text, both, and the new, and Keep,
                 Discard and Note sit on the container. The question, the
                 brief and the head above the document stay in view, and only
                 the document scrolls (owner, 2026-11-03): the head names the
                 file, counts the decisions and links the file's diff on the
                 call's PR. Record sends one line for the whole call once
                 every edit is decided, from a row held under the document. -->
            <template x-if="c.kind === 'documentation'">
              <div class="flex-1 min-h-0 flex flex-col gap-2" data-doc-edits>
                <!-- In a host's strip (o.strip) this row is the card's one header:
                     the strip shows Changes alone, so it carries the host's
                     position, md-diff's step and count, the words, the brief, a
                     Critic badge, and the host's session mark and takeover, and
                     no view tabs. The host hides its own header over the card. -->
                <div :class="viewsHosted ? 'shrink-0 -mx-4 flex min-h-9 items-center gap-0.5 overflow-x-auto no-scrollbar border-b border-base-300 bg-base-200/60 px-1 text-sm [&>*]:shrink-0 [&_:has(>[data-layout])]:hidden [&_[data-doc-words-total]>span:first-child]:hidden' : 'shrink-0 -mx-4 flex flex-wrap items-center gap-x-3 gap-y-1 overflow-hidden [scrollbar-gutter:stable] border-b border-base-300 bg-base-100 px-4 py-2 text-sm'" data-doc-head>
                  <template x-if="viewsHosted">
                    <span class="order-first flex items-center">
                      <button type="button" class="btn btn-xs btn-ghost btn-square max-2xl:hidden" @click="stripGo(-1)" data-title-tip="Previous" aria-label="Previous"><i class="ph ph-caret-left"></i></button>
                      <span class="font-mono text-xs opacity-60 tabular-nums px-1" x-text="stripPos()" data-strip-pos></span>
                      <button type="button" class="btn btn-xs btn-ghost btn-square max-2xl:hidden" @click="stripGo(1)" data-title-tip="Next" aria-label="Next"><i class="ph ph-caret-right"></i></button>
                    </span>
                  </template>
                  <template x-if="viewsHosted">
                    <span class="order-last flex items-center">
                      <a x-show="!!stripAgent()" :href="stripAgent()" target="_blank" rel="noopener" class="btn btn-sm btn-square btn-ghost" aria-label="Open this session in Claude Code"
                         data-title-tip="Open the session that filed this call, in Claude Code" x-html="window.claudeMark?.svg?.({ cls: 'w-4 h-4 shrink-0' }) || ''"></a>
                      <button type="button" class="btn btn-sm btn-ghost btn-square" @click="stripDeck()" data-title-tip="Swipe through these, full screen" aria-label="Swipe through these, full screen">
                        <i class="ph ph-cards-three text-lg"></i></button>
                    </span>
                  </template>
                  <!-- In the deck the header names the file and the list counts the
                       edits (owner, 2026-11-07), so the line keeps only what neither
                       says: where the file was read, on its own page, and that a
                       new document is new. -->
                  <span x-show="!hosted" class="flex min-w-0 items-center gap-1.5"><i class="ph ph-file-text shrink-0"></i><span class="break-all font-mono" x-text="docPath"></span></span>
                  <span x-show="c.new" class="badge badge-success badge-sm" x-text="docCount"></span>
                  <span x-show="doc.filed" class="opacity-70" data-doc-filed>As filed</span>
                  <!-- A NEW DOCUMENT CAN BE COPIED WHOLE (owner, 2026-11-11): its text
                       as the branch holds it, from an icon at the right end of this row
                       (owner, 2026-11-11: "Copy button need not say copy. Can be icon."). An
                       edited document has no single text to copy until its edits
                       are decided, so the button is the new document's alone. -->
                  <button x-show="c.new && doc.ready" type="button" class="btn btn-ghost btn-xs btn-square" :class="viewsHosted ? 'order-4' : 'ml-auto'" @click="docCopy()"
                          aria-label="Copy the document" data-title-tip="Copy the document" data-doc-copy>
                    <i class="ph text-base" :class="docCopied ? 'ph-check' : 'ph-copy'"></i></button>
                  <div x-show="doc.ready && !c.new && !viewsHosted" class="join [&>template:first-child+*]:[--join-ss:var(--radius-field)] [&>template:first-child+*]:[--join-es:var(--radius-field)] [&>template:first-child+*]:[--join-ml:0]" role="radiogroup" aria-label="Show the document" data-doc-views>
                    <!-- CRITIC is the peeves critic's runs on the document
                         (the call's review), a view beside the four of the
                         document itself: the edit stays what the call opens
                         on, and the review is one tap away. Its count is the
                         runs; the mark after it shows only for what differs:
                         a finding kept, a run with no verdict, or a last run
                         that did not pass (criticFlag). -->
                    <template x-for="v in docViews" :key="v">
                      <button type="button" role="radio" class="join-item btn btn-xs" :class="[docView === v ? 'btn-primary' : 'btn-ghost border-base-300', v === 'critic' ? 'gap-1' : '']"
                              :aria-checked="String(docView === v)" @click="docShow(v)" :data-doc-view="v">
                        <span x-text="{ old: 'Old', changes: 'Changes', new: 'New', diff: 'Diff', critic: 'Critic' }[v]"></span>
                        <span x-show="v === 'critic'" class="font-mono tabular-nums opacity-70" x-text="criticRuns().length" data-critic-count></span>
                        <i x-show="v === 'critic' && criticFlag()" class="ph ph-warning-circle" :class="docView === v ? '' : 'text-warning'" data-critic-flag
                           :data-title-tip="criticFlag()" :aria-label="criticFlag()"></i>
                      </button>
                    </template>
                  </div>
                  <!-- THE CRITIC'S TWO FACES: By edit, each of the call's edits
                       with the trips on it and the change that answered each,
                       and By run, the runs as the critic returned them. -->
                  <div x-show="docView === 'critic' && criticRuns().length && !viewsHosted" class="join" role="radiogroup" aria-label="Group the critic's findings" data-critic-by>
                    <template x-for="v in ['edit', 'run']" :key="v">
                      <button type="button" role="radio" class="join-item btn btn-xs" :class="criticBy === v ? 'btn-primary' : 'btn-ghost border-base-300'"
                              :aria-checked="String(criticBy === v)" @click="criticShowBy(v)" :data-critic-show="v" x-text="v === 'edit' ? 'By edit' : 'By run'"></button>
                    </template>
                  </div>
                  <!-- The brief the session filed, behind an icon at the
                       head's end on a card in the list of calls: a panel-tip
                       (briefToggle). It takes the row's end unless the copy
                       button already holds it. -->
                  <button type="button" x-show="c.brief && listed" class="inline-flex shrink-0 items-center text-base-content/50 hover:text-primary" :class="viewsHosted ? 'order-3 btn btn-ghost btn-sm btn-square' : (c.new && doc.ready ? '' : 'ml-auto')"
                          @click.stop="briefToggle($el)" @mouseenter="briefHover($el)" @mouseleave="briefLeave()"
                          aria-label="The session's brief" aria-haspopup="dialog" :aria-expanded="briefAt ? 'true' : 'false'" data-doc-brief>
                    <i class="ph ph-info text-lg"></i></button>
                  <!-- In the strip the row's tools sit at its right end, not its
                       middle (owner, 2026-12-01): a spacer after md-diff's
                       controls, then the brief, the copy and Talk. -->
                  <span x-show="viewsHosted" class="order-2 flex-1" aria-hidden="true"></span>
                  <!-- TALK (owner, 2026-12-01): the call's talk page, toggled in
                       place of the document. It holds the critic's runs and the
                       notes on the call, with a box to add one; its count is the
                       runs and the notes. -->
                  <button type="button" x-show="viewsHosted" @click.stop="talkToggle()" :aria-pressed="String(docView === 'critic')"
                          class="order-5 btn btn-ghost btn-sm gap-1 px-1.5" :class="docView === 'critic' && 'btn-active text-primary'"
                          aria-label="Talk" :data-title-tip="talkTip()" data-doc-talk>
                    <i class="ph ph-chats-circle text-base"></i><span x-show="talkCount()" class="tabular-nums text-xs" x-text="talkCount()"></span>
                    <i x-show="criticFlag()" class="ph ph-warning-circle text-warning"></i></button>
                  <!-- THE CALL'S SIZE IN WORDS (owner, 2026-11-14): the edits' counts
                       added up, in the list's green and red, and the one place the
                       unit is named, so the rows' counts below need no label. It
                       shares the line of md-diff's controls, the last line of the
                       head at every width, and ends it, its label to the left, so
                       its pills stand over the rows' pills: the head and the list
                       share their padding, and both reserve a scrollbar's gutter,
                       so a screen that draws one moves both alike. The controls
                       keep an element of their own, since docShow empties it. -->
                  <div x-show="doc.ready && !c.new && (c.edits || []).length && docView !== 'critic'" class="flex items-center" :class="viewsHosted ? 'order-1 shrink-0 gap-2' : 'basis-full gap-3'" data-doc-controls-row>
                    <div :class="viewsHosted ? 'shrink-0' : 'min-w-0 flex-1'" data-doc-controls></div>
                    <span class="shrink-0 flex items-center gap-2" data-doc-words-total
                          :data-title-tip="docTotalTip()" :aria-label="docTotalTip()">
                      <span class="text-xs text-base-content/60">words</span>
                      <span class="flex flex-col overflow-hidden rounded-md text-right text-[11px] font-semibold leading-[14px] tabular-nums" :class="docPillW()">
                        <span class="px-1" :class="docHalf(docTotal().add, 'add')" x-text="docSigned(docTotal().add, 'add')"></span>
                        <span class="px-1 border-t border-base-100" :class="docHalf(docTotal().del, 'del')" x-text="docSigned(docTotal().del, 'del')"></span>
                      </span>
                    </span>
                  </div>
                </div>
                <!-- THE EDITS, LISTED (owner, 2026-11-07): one row per edit with its
                     short summary, its proposal or else its why; a tap scrolls the
                     document to that edit. A row is marked by its background alone
                     (owner, 2026-11-14), with no bar at its edge and no outline on
                     its number: a primary wash on the selected edit, grey on the
                     edit in view (docRowTone). At the row's end, the words the edit
                     adds in green and removes in red (docWords), unlabelled: the
                     call's total above names the unit. A new document has none. -->
                <!-- Only Changes draws the edits, so only Changes lists them.
                     In a short host, such as a card in the session page's
                     Calls tab, the list gives way to the document, down to
                     one row, and the document keeps 120px (min-h-30). -->
                <div x-show="doc.ready && !c.new && docView === 'changes' && (c.edits || []).length" class="shrink min-h-11 -mx-4 overflow-y-auto [scrollbar-gutter:stable] border-base-300" :class="docSplitterOn() ? '' : 'border-b'" :style="'max-height:' + docListH + 'px'" data-doc-list>
                  <template x-for="(e, i) in (c.edits || [])" :key="i">
                    <button type="button" class="w-full flex items-center gap-3 px-4 py-1 text-left transition-colors" :class="docRowTone(i)"
                            @click="docJump(i)" :data-doc-row="i + 1" data-title-tip-tap="none">
                      <!-- WHAT THE EDIT IS FOR, then its number, then its summary, in
                           one run of text (owner, 2026-11-08): a flag for a
                           correction, a wrench for a clarification, from its notes'
                           kinds (user-call.py), corrections first; then the number,
                           bold, green once kept and red once discarded. The icon's
                           name is a title-tip a mouse gets on hover; on a phone a tap
                           on the row only jumps (data-title-tip-tap). -->
                      <span class="min-w-0 flex-1 text-sm leading-snug line-clamp-2">
                        <template x-for="k in docKinds(e)" :key="k">
                          <i class="ph mr-1 align-[-0.14em]" :class="k === 'correct' ? 'ph-flag text-orange-600' : 'ph-wrench text-sky-700'"
                             :data-title-tip="k === 'correct' ? 'Correction' : 'Clarification'"
                             :aria-label="k === 'correct' ? 'Correction' : 'Clarification'" :data-doc-kind="k"></i>
                        </template>
                        <span class="mr-1 inline-grid h-5 min-w-5 place-items-center rounded-full px-1 align-[0.05em] text-xs font-semibold tabular-nums" :class="docChip(i)" x-text="i + 1" data-doc-row-n></span>
                        <span :class="docActive === i || docSel === i ? '' : 'text-base-content/70'" x-text="docSummary(e)"></span>
                      </span>
                      <!-- The edit's size in words, one capsule in one column
                           (owner, 2026-11-14): what it adds in green over what it
                           removes in red, a half that is none in grey reading 0.
                           The capsules share a width, so the column's edges are
                           straight, and the call's total above is one of them.
                           The width is the total's, the call's widest figure, so
                           the column takes no more than its figures need (owner,
                           2026-11-14; docPillW). -->
                      <span class="shrink-0 flex flex-col overflow-hidden rounded-md text-right text-[11px] font-semibold leading-[14px] tabular-nums" :class="docPillW()" data-doc-words
                            :data-title-tip="docWordsTip(e)" :aria-label="docWordsTip(e)">
                        <span class="px-1" :class="docHalf(docWords(e).add, 'add')" x-text="docSigned(docWords(e).add, 'add')" data-doc-words-add></span>
                        <span class="px-1 border-t border-base-100" :class="docHalf(docWords(e).del, 'del')" x-text="docSigned(docWords(e).del, 'del')" data-doc-words-del></span>
                      </span>
                    </button>
                  </template>
                </div>
                <!-- THE DRAG-SPLITTER UNDER THE LIST (owner, 2026-11-14):
                     kits/drag-splitter.js, at every width, phones
                     included. Dragging it sets the list's height (docSplitterAt); it
                     draws the rule the list otherwise draws itself, and takes back
                     the column's gap above it so the list keeps its place. -->
                <div x-show="docSplitterOn()" class="shrink-0 -mx-4 -mt-2 h-3" x-init="docSplitterAt($el)" data-doc-drag-splitter></div>
                <!-- THE GAP ABOVE THE DOCUMENT IS INSIDE THE SCROLL AREA (owner,
                     2026-11-12): an edit's label and md-diff's reading tabs sit on
                     their container's top edge, half above it, and a container that
                     opens the document had that half clipped by the scroll area. The
                     area takes back the column's gap (-mt-2) and pads its own top by
                     the same 8px, which is the overhang of both, so the document
                     stays where it was. -->
                <!-- THE CRITIC'S RUNS, a list with a detail (html-style rule 11,
                     kits/linked-swiper.js): a row per run, its verdict and the
                     peeves it tripped, over (or beside, when wide) a card per
                     run: each trip with its peeve's name, the words it quotes
                     and how the session answered it, then what changed before
                     the next run. The report as it came
                     back is the card's other face (criticCard). -->
                <!-- BY EDIT, the same list with a detail: a row per edit of the
                     call, with the peeves tripped on it, and a card per edit
                     holding its thread (criticThreadCard); a last row for the
                     trips outside every edit. -->
                <div x-show="docView === 'critic'" class="flex-1 min-h-0 -mx-4 -mt-2 flex flex-col bg-base-200/40 p-2" data-doc-review>
                  <div x-show="criticBy === 'run' && criticRuns().length && !viewsHosted" class="flex-1 min-h-0" data-review-root>
                    <div role="listbox" aria-label="The critic's runs" data-review-list></div>
                    <div data-review-card></div>
                  </div>
                  <div x-show="criticBy === 'edit' && criticRuns().length && !viewsHosted" class="flex-1 min-h-0" data-thread-root>
                    <div role="listbox" aria-label="The call's edits" data-thread-list></div>
                    <div data-thread-card-host></div>
                  </div>
                  <!-- THE TALK PAGE, in the strip (owner, 2026-12-01): one page
                       read top to bottom, as a wiki's talk page reads. The
                       critic's runs come first, flattened from the run record
                       into four structures, nothing folded (talkMount).
                       Then the comments on the call (the notes store,
                       addressed to the call's file), oldest
                       first, and a box to add one, which the session that
                       filed the call reads with user-call.py's answers. Each
                       heading's reply button starts a comment addressed to it.
                       The host reads and writes the comments (o.strip.notes,
                       o.strip.note). The takeover keeps By edit and By run. -->
                  <div x-show="viewsHosted" class="flex-1 min-h-0 flex flex-col gap-2" data-talk>
                    <div class="min-h-0 flex-1 overflow-y-auto overscroll-y-contain flex flex-col gap-2.5 px-1" data-talk-notes>
                      <div data-talk-page class="flex flex-col gap-2"></div>
                      <h3 x-show="criticRuns().length" class="mt-2 border-b border-base-300 pb-1 text-base font-semibold">Comments</h3>
                      <p x-show="!talkNotes().length" class="text-sm text-base-content/50" x-text="criticRuns().length ? 'No comments yet.' : 'No critic runs or comments yet.'"></p>
                      <template x-for="x in talkNotes()" :key="x.n.id">
                        <div class="flex gap-2" :class="x.d && 'ml-6'" data-talk-note>
                          <i class="ph mt-1 shrink-0 text-base-content/50" :class="x.n.finding ? 'ph-magnifying-glass' : x.d ? 'ph-arrow-bend-down-right' : 'ph-note'"></i>
                          <div class="min-w-0 flex flex-col gap-0.5">
                            <span class="text-sm text-base-content/50" x-text="x.who"></span>
                            <p class="text-base whitespace-pre-wrap break-words" x-text="x.n.text"></p>
                          </div>
                        </div>
                      </template>
                    </div>
                    <div class="shrink-0 flex items-end gap-2 max-sm:pr-20" data-talk-compose>
                      <textarea rows="2" x-ref="talkDraft" class="textarea textarea-sm text-base min-w-0 flex-1 resize-none leading-snug" placeholder="Comment on this call" aria-label="Comment on this call"
                                x-model="talkDraft" @keydown.enter="($event.metaKey || $event.ctrlKey) && ($event.preventDefault(), talkSend())" data-talk-draft></textarea>
                      <button type="button" class="btn btn-sm btn-ghost border-base-300 shrink-0 gap-1.5" :disabled="!!(!talkDraft.trim() || talkBusy)" @click="talkSend()"
                              data-title-tip="Add this comment to the call's talk; the session reads it with the call's answers" data-talk-send>
                        <span x-show="talkBusy" class="loading loading-spinner loading-xs"></span><i x-show="!talkBusy" class="ph ph-paper-plane-tilt"></i><span>Comment</span></button>
                    </div>
                    <p x-show="talkErr" class="text-sm text-error" x-text="talkErr"></p>
                  </div>
                </div>
                <div x-show="docView !== 'critic'" class="flex-1 min-h-30 -mx-4 -mt-2 px-4 pt-2 flex flex-col gap-2 overflow-y-auto overscroll-y-contain" @scroll.passive="docSpy($event.target)" data-doc-scroll>
                  <p x-show="doc.err" class="text-sm text-error" x-text="doc.err"></p>
                  <span x-show="!doc.ready && !doc.err" class="loading loading-dots loading-sm"></span>
                  <!-- SELECTION IS AN OUTLINE, AND THE REST STEPS BACK (owner,
                       2026-11-10): md-diff marks the selected container
                       (data-md-diff-here) with a wash; here the wash is off,
                       since a background over md-diff's own marks hurt
                       legibility, and the container gets a primary outline, a
                       lighter one under the mouse, while the rest dims. -->
                  <div class="min-w-0 [&>*]:transition-opacity [&>*]:duration-200 [&:has(>[data-md-diff-here])>*:not([data-md-diff-here])]:opacity-60 [&_.md-diff-change]:transition-[box-shadow,background-color] [&_.md-diff-change:not([data-md-diff-here]):hover]:ring-2 [&_.md-diff-change:not([data-md-diff-here]):hover]:ring-[color-mix(in_oklab,var(--color-primary)_30%,transparent)] [&_[data-md-diff-here]]:ring-2 [&_[data-md-diff-here]]:ring-[color-mix(in_oklab,var(--color-primary)_70%,transparent)] [&_[data-md-diff-here]]:bg-transparent" x-init="docAt($el)" data-doc-host></div>
                  <template x-for="i in docUnplaced" :key="i">
                    <p class="text-sm opacity-70" :data-doc-unplaced="i + 1" x-text="'Edit ' + (i + 1) + ': ' + docStanding(i) + '.'"></p>
                  </template>
                </div>
                <button type="button" x-show="doc.ready && !done && !answering && !docBegun && !standalone && !viewsHosted" @click="answering = true" data-answer-here
                        class="shrink-0 self-start cursor-pointer text-xs text-base-content/50 underline decoration-dotted underline-offset-2 hover:text-primary">Answer here</button>
                <!-- In the Calls view (viewsHosted) the row stands open with
                     Release alone, so a held edit is approved where it is read;
                     a comment goes in Talk (owner, 2026-12-01). Send notes stays for notes on
                     edits sent while edits are still open. -->
                <div x-show="doc.ready && !done && (answering || docBegun || viewsHosted)" class="shrink-0 flex flex-nowrap items-center gap-2" :class="viewsHosted && 'pt-1 pb-2.5'" data-doc-answer-row>
                  <button type="button" x-show="viewsHosted" class="btn btn-sm btn-primary shrink-0 gap-1.5" :disabled="busy" @click="releaseDoc()"
                          data-doc-release :data-title-tip="releaseTip" aria-label="Release">
                    <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                    <i x-show="!busy" class="ph ph-check"></i><span>Release</span></button>
                  <input x-show="!viewsHosted" type="text" class="input input-sm min-w-0 flex-1" placeholder="Note on the whole call" x-model="doc.note">
                  <button type="button" x-show="!viewsHosted || (docOpen > 0 && docHasNotes)" class="btn btn-sm btn-ghost border-base-300 shrink-0 gap-1.5" :disabled="busy || (docOpen > 0 && (!docHasNotes || docNotesSent))" @click="sendDoc()" data-doc-send>
                    <i class="ph" :class="docOpen && docNotesSent ? 'ph-check' : 'ph-paper-plane-tilt'"></i><span x-text="!docOpen ? 'Record' : docNotesSent ? 'Notes sent' : docHasNotes ? 'Send notes' : docOpen + ' to decide'"></span></button>
                </div>
                <p x-show="sendErr" class="text-sm text-error" x-text="sendErr"></p>
                <span x-show="doc.sent && !done" class="text-sm opacity-70" x-text="doc.sent" data-doc-sent></span>
                <!-- A closed call's answer is its close, which the line under
                     the card already states. -->
                <span x-show="done && !c.closed" class="text-sm opacity-70" x-text="'Answered: ' + done"></span>
              </div>
            </template>
            <!-- A PICK CALL is answered on its image board, and its picks
                 come back beside the call. -->
            <template x-if="c.kind === 'pick'">
              <div class="flex flex-wrap items-center gap-2" data-pick>
                <a :href="board" x-show="board" class="btn btn-sm btn-ghost shrink-0 gap-1 border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15"><i class="ph ph-images"></i><span>Open board</span></a>
                <span class="text-sm opacity-70" x-text="pickAnswer() ? (pickAnswer().picks || []).length + ' picked' : (c.board?.q || []).join(' · ')"></span>
              </div>
            </template>
            <!-- THE ANSWERS, in plain view, for a decision: a tap picks one and
                 a second tap lets it go. Take carries the recommendation and
                 sends from here; Adjust brings up its form below, which sends
                 from there. Once answered, the answer that stands stays lit
                 and the other steps back. An older call's options keep their
                 star and send from the note row. A merge is approved from its
                 circle and a documentation call from its edits, so
                 neither has this row. -->
            <div x-show="isDecision && answerOpts.length && (answering || done)" class="flex items-center gap-1.5" :class="ta ? 'flex-nowrap max-sm:flex-wrap' : 'flex-wrap'" role="radiogroup" :aria-label="c.question" data-answers>
              <template x-for="o in answerOpts" :key="o">
                <button type="button" role="radio" :aria-checked="String(pick === o || done === o)" :data-title-tip="optTitle(o)"
                        @click="pickOpt(o)" class="btn btn-sm gap-1.5" :class="[optClass(o), ta && o === 'Take' ? 'min-w-0 shrink flex-nowrap' : 'shrink-0']" :data-option="o">
                  <i x-show="done === o" class="ph ph-check-circle"></i>
                  <i x-show="ta && done !== o" class="ph" :class="o === 'Take' ? 'ph-check' : 'ph-pencil-simple'"></i>
                  <i x-show="!ta && o === c.recommend && done !== o" class="ph ph-star-four"></i>
                  <span class="shrink-0" x-text="ta && o === 'Take' ? 'Take:' : o"></span>
                  <span x-show="ta && o === 'Take'" class="truncate font-normal" x-text="c.recommend"></span></button>
              </template>
              <button type="button" x-show="ta && pick === 'Take'" data-send @click="send()" :disabled="busy"
                      class="btn btn-sm btn-ghost shrink-0 gap-1 border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15"
                      :data-title-tip="'Send Take' + (comment && pr ? ', and post it on #' + pr.n : '')" aria-label="Send">
                <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                <i x-show="!busy" class="ph ph-paper-plane-tilt"></i><span class="max-sm:hidden">Send</span></button>
              <!-- On a phone the chip is its glyph alone and gives way to Send,
                   so the answers keep one line; it wraps below them before the
                   recommendation is cut. -->
              <button type="button" x-show="ta && chained && !hosted && pr" data-pr-chip @click="togglePr($el)"
                 class="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full border px-2 text-sm leading-6 hover:bg-base-200"
                 :class="[tone(facts?.state), pick === 'Take' ? 'max-sm:hidden' : '']" :aria-expanded="prOpen ? 'true' : 'false'" :data-title-tip="pr?.label" :aria-label="pr?.label">
                <i class="ph ph-git-pull-request"></i><span class="max-sm:hidden" x-text="'#' + (pr?.n || '')"></span></button>
            </div>
            <!-- What is typed here rides with the picked answer. The input
                 leads at a width it keeps from sm up, so "Post on", the PR chip
                 and Send sit beside it rather than at the far edge. Where the
                 tree stands in for the question, the chip names the PR the
                 answer posts on, and it stays once the call is answered. One
                 line at a phone's width: the input gives up room, and "Post on"
                 drops its words below 22rem. -->
            <div x-show="!ta && answering && (canNote || (chained && !hosted && pr))" class="flex items-center gap-2" data-note-row>
              <input x-show="canNote" type="text" x-ref="noteIn" class="input input-sm input-bordered grow min-w-0 basis-0 sm:max-w-sm" x-model="note"
                     @keydown.enter="pick && send()" :placeholder="chained && !hosted ? 'Say more' : 'Say more with your answer (optional)'">
              <label x-show="canNote && pr" class="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm opacity-80" :data-title-tip="'Comments the answer on ' + (pr?.label || '') + ', which wakes a subscribed session'">
                <input type="checkbox" class="checkbox checkbox-xs" x-model="comment"><span class="max-[22rem]:hidden" x-text="chained && !hosted ? 'Post on' : 'Post on #' + (pr?.n || '')"></span></label>
              <button type="button" x-show="chained && !hosted && pr" data-pr-chip @click="togglePr($el)"
                 class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 text-sm leading-6 hover:bg-base-200"
                 :class="tone(facts?.state)" :aria-expanded="prOpen ? 'true' : 'false'" :data-title-tip="pr?.label">
                <i class="ph ph-git-pull-request"></i><span x-text="'#' + (pr?.n || '')"></span></button>
              <button type="button" x-show="canNote" data-send @click="send()" :disabled="!!(!pick || busy)"
                      class="btn btn-sm btn-ghost shrink-0 gap-1 border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15" :data-title-tip="pick ? 'Send ' + pick : 'Pick an answer first'">
                <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                <i x-show="!busy" class="ph ph-paper-plane-tilt"></i><span>Send</span></button>
            </div>
            <div x-show="sendErr && c.kind !== 'merge'" class="text-sm text-error" x-text="sendErr"></div>
            <!-- The merge's detail, after the answer rather than before it:
                 what shipped, and what changes once it is on main. -->
            <template x-if="c.kind === 'merge'">
              <div class="grid gap-1.5 border-t border-base-200 pt-2">
                <!-- Each shipped line with its proof: the chip swipes the pane
                     below to the file or page that shows it, named in a pill. -->
                <template x-for="x in (c.shipped || [])" :key="shipText(x)">
                  <!-- A head row, the topic in bold and its proof beside it,
                       then the detail: scanned by the heads, read below. The
                       leading glyph is the kind of change (CHANGE_KIND), and the
                       kind decides the detail's shape: Old and New for a change
                       or a fix, New alone for an addition or a record, Old
                       alone for a removal. -->
                  <div class="flex gap-2.5 leading-snug">
                    <span class="mt-0.5 size-5 shrink-0 rounded-full inline-flex items-center justify-center text-xs" :class="kindOf(x).tone" :data-title-tip="kindOf(x).label">
                      <i class="ph-bold" :class="kindOf(x).icon"></i></span>
                    <div class="grid gap-0.5 min-w-0">
                      <div class="flex items-center gap-2 min-w-0">
                        <span x-show="x?.head" class="font-semibold shrink-0" x-text="x?.head"></span>
                        <button type="button" x-show="shipProof(x)" @click="showProof(x)"
                                class="inline-flex items-center gap-1 rounded-full border px-2 text-sm leading-6 hover:brightness-95 max-w-full min-w-0"
                                :class="KIND_TONE[proofMark(x).kind] || 'bg-base-200 border-base-300'"
                                :data-title-tip="'Show ' + (proofMark(x).label || 'the proof') + ' below'">
                          <i class="ph shrink-0" :class="proofMark(x).icon"></i><span class="truncate" x-text="proofMark(x).label"></span></button>
                      </div>
                      <!-- Old and New as small badges, one width so the text
                           behind them lines up. -->
                      <div x-show="x?.old || x?.new" class="grid gap-0.5 text-sm">
                        <div x-show="x?.old" class="flex items-baseline gap-1.5">
                          <span class="w-7 shrink-0 rounded text-center text-[10px] font-semibold uppercase tracking-wide leading-4 bg-base-200 text-base-content/50">old</span>
                          <span class="opacity-60" x-text="x?.old"></span></div>
                        <div x-show="x?.new" class="flex items-baseline gap-1.5">
                          <span class="w-7 shrink-0 rounded text-center text-[10px] font-semibold uppercase tracking-wide leading-4 bg-primary/10 text-primary">new</span>
                          <span x-text="x?.new"></span></div>
                      </div>
                      <span x-show="typeof x === 'string' || x?.text" :class="x?.head && 'text-sm opacity-75'" x-text="typeof x === 'string' ? x : x?.text"></span>
                    </div>
                  </div>
                </template>
                <div x-show="c.effect" class="leading-snug opacity-80">
                  <span class="text-xs uppercase tracking-wide opacity-60 mr-1">On main</span><span x-text="c.effect"></span></div>
                <!-- Not merging is not a button: it is a message. Whatever is
                     typed here goes to the session, posted on the PR, and the
                     PR stays open. -->
                <div x-show="!done && !c.closed" class="flex items-center gap-2 border-t border-base-200 pt-2 mt-1">
                  <input type="text" x-ref="msgIn" class="input input-sm input-bordered grow min-w-0" placeholder="Or message the session instead of merging"
                         x-model="note" @keydown.enter="note.trim() && sendNow('Message')">
                  <button type="button" class="btn btn-sm btn-ghost btn-square shrink-0" data-title-tip="Send the message; don't merge"
                          @click="sendNow('Message')" :disabled="!!busy || !note.trim()">
                    <span x-show="busy && pick === 'Message'" class="loading loading-spinner loading-xs"></span>
                    <i x-show="!(busy && pick === 'Message')" class="ph ph-paper-plane-tilt text-lg"></i></button>
                </div>
                <div x-show="sendErr" class="text-sm text-error" x-text="sendErr"></div>
                <div x-show="done" class="text-sm flex items-center gap-1.5"
                     :class="done === 'Merge' ? 'text-success' : 'opacity-70'">
                  <i class="ph" :class="done === 'Merge' ? 'ph-check-circle' : 'ph-chat-circle-text'"></i>
                  <span x-text="done === 'Merge' ? 'Confirmed: the session merges it.' : 'Message sent; not merging.'"></span></div>
              </div>
            </template>
            <p x-show="answersErr" class="text-sm text-error break-words" x-text="answersErr"></p>
            <div x-show="answers.length || c.closed" class="text-sm opacity-70 grid gap-0.5">
              <template x-for="a in answers" :key="a.at">
                <div class="flex flex-wrap items-center gap-x-1.5">
                  <i class="ph ph-check-circle text-success"></i>
                  <span x-text="'Answered ' + a.answer + (a.then ? ', then ' + (a.then === 'go' ? 'go' : 'come back') : '') + ' · ' + ago(a.at)"></span>
                  <span x-show="a.note" class="italic" x-text="'“' + a.note + '”'"></span>
                  <a x-show="a.comment" :href="a.comment" target="_blank" rel="noopener" class="link">comment ↗</a>
                </div>
              </template>
              <div x-show="c.closed" x-text="'Closed: ' + (c.closed?.answer || '')"></div>
            </div>
          </div>

          <!-- The verdict menu, dropped from the circle: the call's answers
               as rows, the recommended one marked. Picking one sends it. -->
          <div x-show="vOpen" role="menu" aria-label="Answer"
               @click.outside="if (!$event.target.closest('[data-verdict]')) vOpen = false" @keydown.escape.window="vOpen = false"
               class="fixed z-[1000] w-64 rounded-xl border border-base-300 bg-base-100 shadow-lg py-1"
               :style="vAt ? 'left:' + vAt.x + 'px;top:' + vAt.y + 'px' : ''">
            <template x-for="v in verdicts" :key="v.o">
              <button type="button" role="menuitem" @click="choose(v)"
                      class="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-base-200">
                <i class="ph text-lg mt-0.5 shrink-0" :class="[v.icon, v.tone]"></i>
                <span class="grid min-w-0"><span class="font-medium" x-text="v.label"></span>
                  <span x-show="v.hint" class="text-xs opacity-60" x-text="v.hint"></span></span>
              </button>
            </template>
          </div>

          <!-- The PR's panel, the one the session page drops from a branch
               chip: repo and PR, its title, one facts line, and the two ways
               into the branch. kits/panel-tip.js owns the way out. -->
          <div x-ref="prTip" x-show="prOpen" role="dialog" aria-label="Pull request"
               class="fixed z-[1000] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6"
               :style="prAt ? 'left:' + prAt.x + 'px;top:' + prAt.y + 'px;width:' + prAt.w + 'px' : ''">
            <div x-html="prClose"></div>
            <div class="grid gap-1.5">
              <div class="flex items-center gap-2 min-w-0 -my-1">
                <i class="ph ph-git-branch text-lg shrink-0"></i>
                <span class="font-medium text-base truncate" x-text="(pr?.slug || '').split('/').pop()"></span>
                <span class="shrink-0 rounded-full border px-2 font-mono text-xs leading-5" :class="tone(facts?.state)"
                      x-text="'#' + (pr?.n || '') + (facts?.state ? ' ' + facts.state : '')"></span>
                <span class="grow"></span>
                <button type="button" class="btn btn-ghost btn-sm btn-square text-primary shrink-0" @click="openBranch()"
                        data-title-tip="Open the branch here"><i class="ph ph-cards-three text-lg"></i></button>
                <a :href="branchHref()" target="_blank" rel="noopener" class="btn btn-ghost btn-sm btn-square shrink-0"
                   data-title-tip="Open the branch page"><i class="ph ph-arrow-square-out text-lg"></i></a>
              </div>
              <div x-show="facts?.title" class="leading-snug" x-text="facts?.title"></div>
              <div class="flex items-baseline gap-1.5 min-w-0 font-mono text-xs opacity-60">
                <span class="truncate min-w-0" x-text="shortBranch()"></span>
                <span class="shrink-0 whitespace-nowrap"
                      x-text="[facts?.commits != null ? '· ' + facts.commits + ' commits' : '', facts?.files != null ? '· ' + facts.files + ' files' : '',
                               facts?.updated ? '· ' + ago(facts.updated) : ''].filter(Boolean).join(' ')"></span>
              </div>
              <div x-show="blocker" class="text-warning flex items-center gap-1"><i class="ph ph-warning-circle"></i><span x-text="blocker"></span></div>
            </div>
          </div>

          <!-- THE SESSION'S BRIEF, from the icon at the end of a
               documentation call's head: the house panel-tip (html-style
               rule 10), since a reader asks what it rests on, and its ↗ is
               the call's file, where the session wrote it. Hover opens it
               where the pointer can hover, a tap pins it, and
               kits/panel-tip.js owns the way out. -->
          <div x-ref="briefTip" x-show="briefAt" role="dialog" aria-label="The session's brief" data-doc-brief-panel
               @mouseenter="clearTimeout(_briefT)" @mouseleave="briefLeave()"
               class="fixed z-[1000] overflow-y-auto rounded-xl border border-base-300 bg-base-100 px-3 py-2.5 text-sm leading-snug shadow-lg"
               :style="briefAt ? 'left:' + briefAt.x + 'px;top:' + briefAt.y + 'px;width:' + briefAt.w + 'px;max-height:' + briefAt.mh + 'px' : ''">
            <div x-html="briefClose"></div>
            <div class="flex flex-col gap-1">
              <div class="flex items-baseline gap-1.5">
                <span class="font-semibold">The session’s brief</span>
                <a x-show="callFileHref()" :href="callFileHref()" target="_blank" rel="noopener" class="text-base-content/50 hover:text-primary"
                   aria-label="The call's file on GitHub" data-doc-brief-source>↗</a>
              </div>
              <p x-html="briefHtml()"></p>
            </div>
          </div>

          <!-- The materials: branch-brief's Files pane, as a swiper. The head
               row keeps one height on every slide, its full-screen button held
               in place (invisible where a slide has nothing to open) and sized
               to the row: a row that grew 12px on a document slide and shrank
               on the Notes resized the strip mid-swipe, and iOS stops snapping
               a track whose box changes while it scrolls (swipe-deck's note by
               go(), from pages/probe-snap.html). -->
          <div x-show="mats.length" data-swipe-section
               @pointerenter="hovered = true" @pointerleave="hovered = false" @pointerdown="hovered = true"
               class="relative flex-1 min-h-0 flex flex-col rounded-xl border border-base-300 bg-base-100 overflow-hidden">
            <div class="shrink-0 flex h-10 items-center gap-2 px-3 border-b border-base-300 bg-base-200/60 min-w-0">
              <button type="button" data-mat-list-btn @click="listOpen = !listOpen"
                      class="btn btn-sm btn-square btn-ghost shrink-0 -ml-1" :class="listOpen && 'bg-primary/10 text-primary'"
                      :data-title-tip="listOpen ? 'Back to the file' : 'Contents'">
                <i class="ph text-lg" :class="listOpen ? 'ph-caret-up' : mats[at]?.icon"></i></button>
              <span class="truncate text-sm" x-text="mats[at]?.label"></span>
              <!-- GitHub only as its own mark beside the name, never as the
                   way to open a thing: the estate's rule for any file. -->
              <a x-show="mats[at]?.gh" :href="mats[at]?.gh" target="_blank" rel="noopener"
                 class="btn btn-ghost btn-xs btn-square shrink-0 opacity-50 hover:opacity-100" data-title-tip="On GitHub">
                <i class="ph ph-github-logo text-base"></i></a>
              <span class="grow"></span>
              <div x-show="mats.length > 1" class="flex items-center shrink-0">
                <button type="button" class="btn btn-xs btn-ghost btn-square max-sm:hidden" @click="go(at - 1)" :disabled="at <= 0">
                  <i class="ph ph-caret-left"></i></button>
                <span class="font-mono text-xs opacity-60 tabular-nums px-1" x-text="(at + 1) + '/' + mats.length"></span>
                <button type="button" class="btn btn-xs btn-ghost btn-square max-sm:hidden" @click="go(at + 1)" :disabled="at >= mats.length - 1">
                  <i class="ph ph-caret-right"></i></button>
              </div>
              <!-- Full screen is a deck over this one, not a new tab: back
                   returns here, at the slide the reader left. -->
              <button type="button" @click="expand()" :disabled="!mats[at]?.peek" :aria-hidden="mats[at]?.peek ? null : 'true'"
                      class="btn btn-sm btn-square btn-ghost shrink-0" :class="!mats[at]?.peek && 'invisible'" :data-title-tip="deckDoor.title" :aria-label="deckDoor.title">
                <i class="ph text-lg" :class="deckDoor.icon"></i></button>
            </div>
            <div x-show="listOpen" @click.outside="if (!$event.target.closest('[data-mat-list-btn]')) listOpen = false"
                 class="absolute left-1 top-11 z-20 w-80 max-w-[calc(100%-0.5rem)] max-h-[calc(100%-3.25rem)] overflow-y-auto
                        rounded-xl border border-base-300 bg-base-100 shadow-xl">
              <template x-for="(m, i) in mats" :key="i">
                <button type="button" @click="listOpen = false; go(i)"
                        class="flex w-full items-center gap-2.5 border-b border-base-200 px-3 py-2 text-left"
                        :class="i === at ? 'bg-primary/10' : 'hover:bg-base-200/60'">
                  <span class="w-5 shrink-0 text-right font-mono text-xs tabular-nums" :class="i === at ? 'text-primary' : 'opacity-40'" x-text="i + 1"></span>
                  <i class="ph shrink-0 opacity-50" :class="m.icon"></i>
                  <span class="truncate text-sm" :class="i === at && 'font-semibold text-primary'" x-text="m.label"></span>
                </button>
              </template>
            </div>
            <div x-ref="strip" @scroll.passive="onStrip()"
                 class="flex-1 min-h-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain
                        [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <template x-for="(m, i) in mats" :key="i">
                <div data-slide class="relative w-full shrink-0 snap-center min-h-0">
                  <template x-if="m.peek?.kind === 'html' && (Math.abs(i - at) <= 1 || seen[i])">
                    <iframe :src="m.peek.url" x-init="seen[i] = true" class="absolute inset-0 w-full h-full border-0 bg-base-100"
                            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe>
                  </template>
                  <template x-if="m.peek?.kind === 'md' || m.peek?.kind === 'text'">
                    <div x-init="fill(m.peek)" class="absolute inset-0 overflow-y-auto overflow-x-hidden [overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap px-4 py-3 text-base leading-7
                                [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-4 [&_p]:my-2
                                [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:link [&_code]:font-mono
                                [&_code]:text-sm [&_table]:text-sm [&_pre]:font-mono [&_pre]:text-sm [&_pre]:leading-6
                                [&_th]:text-left [&_th]:pr-3 [&_td]:pr-3 [&_td]:align-top [&_th:first-child]:whitespace-nowrap [&_td:first-child]:whitespace-nowrap"
                         x-html="m.peek.html || ''"></div>
                  </template>
                  <!-- THE NOTES: the question a reader has at each mark and its
                       answer, one row each. The pinned or pointed-at note is
                       tinted, and its mentions light in the card above. -->
                  <template x-if="m.kind === 'notes'">
                    <div data-notes @click="noteClick($event)"
                         class="absolute inset-0 overflow-y-auto overflow-x-hidden px-2 pt-2 pb-20 grid content-start gap-0.5 text-[15px] leading-snug
                                [&_[data-lit]]:rounded-[3px] [&_[data-lit]]:bg-[color-mix(in_oklab,var(--color-primary)_14%,transparent)]">
                      <template x-for="n in notes" :key="n.id">
                        <div :data-note="n.id" role="button" tabindex="0" @keydown.enter.prevent="pinNote(n.id)" :aria-pressed="String(pin === n.id)"
                             class="rounded-lg border px-3 py-2 cursor-pointer transition-colors"
                             :class="act?.id === n.id ? 'border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10' : 'border-transparent hover:bg-base-200/60'">
                          <span class="font-semibold" x-text="n.asks"></span>
                          <span x-text="n.aside"></span>
                          <a x-show="n.link" :href="entHref(n.link)" target="_blank" rel="noopener" class="ml-0.5 text-primary hover:opacity-70"
                             :data-title-tip="entSource(n.link)" :aria-label="'Open ' + entSource(n.link)"><i class="ph ph-arrow-up-right align-[-0.1em]"></i></a>
                        </div>
                      </template>
                    </div>
                  </template>
                  <!-- THE ADJUSTMENT: what to change, and whether the session
                       goes ahead or comes back with a new call first. Typing
                       picks Adjust; Send sends from here, as Take sends from
                       the card. -->
                  <template x-if="m.kind === 'adjust'">
                    <div data-adjust class="absolute inset-0 overflow-y-auto overflow-x-hidden px-4 pt-3 pb-20 grid content-start gap-3">
                      <p class="leading-snug"><span class="text-base-content/60">Adjusting the recommendation:</span> <span class="font-semibold" x-text="c.recommend"></span></p>
                      <textarea x-model="note" @input="pick = 'Adjust'" @keydown.ctrl.enter="sendAdjust()" @keydown.meta.enter="sendAdjust()" rows="3"
                                class="textarea textarea-bordered w-full text-base leading-snug" placeholder="What should change?"></textarea>
                      <!-- Then: two halves of one control, and a line saying what
                           the chosen half sets off. -->
                      <div class="grid gap-1">
                        <div role="radiogroup" aria-label="Then" class="grid grid-cols-2 gap-1.5">
                          <template x-for="t in THEN" :key="t.k">
                            <button type="button" role="radio" :aria-checked="String(then === t.k)" @click="then = t.k" :data-then="t.k"
                                    class="btn btn-sm btn-ghost min-w-0 flex-nowrap gap-1.5 border"
                                    :class="then === t.k ? 'border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15' : 'border-base-300'">
                              <i class="ph shrink-0" :class="t.icon"></i><span class="truncate" x-text="t.label"></span></button>
                          </template>
                        </div>
                        <p class="text-sm leading-snug text-base-content/70" x-text="THEN.find((t) => t.k === then)?.hint"></p>
                      </div>
                      <div class="flex items-center gap-2">
                        <label x-show="pr" class="flex items-center gap-1.5 whitespace-nowrap text-sm opacity-80" :data-title-tip="'Comments the answer on ' + (pr?.label || '') + ', which wakes a subscribed session'">
                          <input type="checkbox" class="checkbox checkbox-xs" x-model="comment"><span x-text="'Post on #' + (pr?.n || '')"></span></label>
                        <button type="button" data-adjust-send @click="sendAdjust()" :disabled="!!(!note.trim() || busy)"
                                class="ml-auto btn btn-sm btn-ghost shrink-0 gap-1 border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15"
                                :data-title-tip="note.trim() ? 'Send the adjustment' : 'Say what should change first'">
                          <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                          <i x-show="!busy" class="ph ph-paper-plane-tilt"></i><span>Send</span></button>
                      </div>
                    </div>
                  </template>
                  <template x-if="!m.peek && m.kind !== 'notes' && m.kind !== 'adjust'">
                    <div class="absolute inset-0 flex items-center justify-center p-6">
                      <a :href="m.href" target="_blank" rel="noopener" class="btn btn-soft">
                        <i class="ph" :class="m.icon"></i><span x-text="'Open ' + m.label"></span></a>
                    </div>
                  </template>
                </div>
              </template>
            </div>
            <!-- BREAKING THE WALL: Pip or Pap on the slide showing, one line at
                 a time; a tap on the bubble gives the next, the ✕ sends them off
                 for the rest of the visit. -->
            <!-- Clear of the bottom-right corner, where the app's floating button
                 sits; the ✕ rides the bubble's own corner. -->
            <div x-show="aside && !asidesOff" class="pointer-events-none absolute bottom-2 left-2 right-20 z-10 flex items-end gap-2" data-aside>
              <span class="pointer-events-auto inline-flex drop-shadow-sm" x-html="sprite(aside?.who)" :aria-label="castName(aside?.who)"></span>
              <div class="pointer-events-auto relative max-w-[28rem]">
                <button type="button" @click="asideAt++" class="w-full rounded-2xl rounded-bl-sm border border-base-300 bg-base-100 py-1.5 pl-3 pr-6 text-left text-sm leading-snug shadow-md">
                  <span class="font-semibold" x-text="castName(aside?.who) + ':'"></span> <span x-text="aside?.line"></span>
                  <span x-show="asides.length > 1" class="ml-1 text-xs text-base-content/50" x-text="(asideAt % asides.length + 1) + '/' + asides.length"></span></button>
                <button type="button" @click="asidesOff = true" class="absolute right-0.5 top-0.5 btn btn-ghost btn-xs btn-circle" aria-label="Send them off"><i class="ph ph-x"></i></button>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>`;

  const register = function () {
    Alpine.data('userCallForm', function (opts) {
      const o = opts || {};
      // The two strips' drivers (swipeDeck.strip), outside Alpine's reactive state.
      let sd = null, vd = null;
      // A documentation call's rendered document and its changes' edits, as plain DOM.
      let dh = null, dmap = [], dhandle = null, ctl = null;
      // The critic's runs as a list with a detail (linkedSwiper), and the
      // peeves list its cards name, both outside the reactive state.
      let rsw = null, tsw = null, peeves = new Map(), threads = null, threadsOf = null;
      return {
        description: 'One call: a decision put to the owner, framed above, its materials swiped below, answered in place',

        c: o.call || null, err: '',
        repo: o.repo || STORE, ref: o.ref || 'main', path: o.path || '',
        pick: '', note: '', answersErr: '', answering: false, then: 'go', THEN, comment: false, view: 0, vw: null, asideAt: 0, asidesOff: false, busy: false, sendErr: '', chainHTML: '', chainErr: '', deckReady: !!window.swipeDeck,
        gloss: [], kinds: [], act: null, pin: null, _glossRead: null,
        doc: { base: null, raw: '', at: '', filed: false, status: [], dec: [], notes: [], amend: [], note: '', sent: '', sentKey: '', err: '', ready: false }, docView: 'changes', docActive: -1, docSel: -1, docCopied: false, docListH: listH(), criticBy: 'edit',
        prOpen: false, prAt: null, prClose: '', _prWired: false,
        hosted: !!o.onHead, listed: !!o.listed, viewsHosted: !!o.strip, _views: null, _mark: null, _onKey: null, _vEl: null, vOpen: false, vAt: null, KIND_TONE, facts: null, answers: [], board: '', at: 0, listOpen: false, seen: {}, hovered: false, inCard: false, _onBlur: null, _lastFocus: null, _afterGo: null, _offKeys: null,
        // EVERY FIELD THE FORM WRITES IS DECLARED, private ones included. The
        // session page's Calls tab mounts a form inside its own scope, and
        // Alpine writes a field no scope declares to the outermost one: two
        // forms there would share one _root, and _notes would overwrite the
        // tab's own.
        _root: null, _splitter: null, _notes: null, _viewsRead: null, _jumpTill: 0, _docLeft: null,
        briefAt: null, briefClose: '', _briefT: 0, _briefWire: null,
        _criticFace: null, _criticSel: null, _threadSel: null,

        get pr() { return prOf(this.c?.pr); },
        // The document's views, and the critic's runs where the call has a review.
        // A host's strip (o.strip) shows Changes alone; its takeover has the rest.
        get docViews() { return this.viewsHosted ? ['changes'] : ['old', 'changes', 'diff', 'new', ...(this.criticRuns().length ? ['critic'] : [])]; },
        // Answers are plain strings; an older call's {label} objects still read.
        get opts() { return (this.c?.options || []).map((o) => typeof o === 'string' ? o : o?.label).filter(Boolean); },
        // A decision filed as Take or Adjust (user-call.py): a recommendation
        // and no options.
        get ta() { return this.isDecision && !this.opts.length && !!this.c?.recommend; },
        get answerOpts() { return this.ta ? ['Take', 'Adjust'] : this.opts; },
        // The materials, then any shipped line's proof not already among
        // them, so every proof has a slide to swipe to.
        get matLinks() {
          const out = [...(this.c?.materials || [])];
          for (const x of this.c?.shipped || []) {
            const p = x && typeof x === 'object' ? x.proof : null;
            if (p && !out.some((l) => l.kind === p.kind && l.ref === p.ref)) out.push(p);
          }
          return out;
        },
        // The deck below. A Take or Adjust call leads with what taking
        // approves, then the notes and the rest, and ends with the Adjust form
        // while it is open. An older call puts the notes first, where there
        // are any, then a slide for each answer that names one (a material's
        // `answer`), in the answers' order, then the rest as filed. `key` and `src` are the filed ref and
        // kind, so a link from the card finds its slide wherever it lands.
        get mats() {
          // A DOCUMENTATION CALL HAS NO DECK (owner, 2026-11-04): the document
          // is its material and takes the full height, and its PR is the chip
          // in the brief. Every other kind keeps the deck below its card.
          if (this.c?.kind === 'documentation') return [];
          const links = this.matLinks.map((l) => ({ ...linkOf(l), key: String(l?.ref || ''), src: l?.kind || '', answer: l?.answer || '', field: l?.field || '' }));
          const notes = this.gloss.length || this.chained ? [{ kind: 'notes', key: '#notes', label: 'Notes', icon: 'ph-question', peek: null }] : [];
          if (this.ta) {
            const take = links.filter((m) => m.answer === 'Take');
            const adjust = this.canNote && this.answering ? [{ kind: 'adjust', key: '#adjust', label: 'Adjust', icon: 'ph-pencil-simple', peek: null }] : [];
            return [...take, ...notes, ...links.filter((m) => !take.includes(m)), ...adjust];
          }
          const ans = this.opts.map((o) => links.find((m) => m.answer === o)).filter(Boolean);
          return [...notes, ...ans, ...links.filter((m) => !ans.includes(m))];
        },
        // The door to full screen is the swipe deck's own entry (kits/swipe-deck.js):
        // its glyph, class and wording, read once the kit is in.
        get deckDoor() {
          const e = this.deckReady && window.swipeDeck?.entry;
          return e ? { icon: e.icon, cls: e.cls('ghost') + ' shrink-0', title: e.title(this.mats.length, 'material') }
                   : { icon: 'ph-cards-three', cls: 'btn btn-sm btn-square btn-ghost shrink-0', title: 'Read the materials one at a time' };
        },
        // Whether the tree stands in for the question and brief: a call with a
        // tree, until the tree fails to read.
        get chained() { return !!this.c?.tree && this.c.kind !== 'merge' && !this.chainErr; },
        // Whether the answer note and its Post-on box are offered.
        get canNote() { return !['merge', 'documentation', 'pick'].includes(this.c?.kind) && !this.done && !this.c?.closed; },
        get isDecision() { return this.c?.purpose !== 'consultation' && (this.c?.kind || 'decision') === 'decision'; },
        // ANSWERING IS ON REQUEST (owner, 2026-11-27: "I don't actually answer
        // calls in the form"). The usual visit is to be oriented and go back to
        // the session, so the answers and the send row wait behind a quiet
        // "Answer here"; a call already answered shows its answer as before.
        get answerable() { return this.isDecision && this.answerOpts.length > 0 && !this.done && !this.c?.closed; },
        // A documentation call that has a decision or a note on it already
        // keeps its record row, so nothing begun is hidden.
        get docBegun() { return (this.doc.dec || []).some((d) => d && d !== 'open') || this.docHasNotes; },
        // The call on its own page, not in the session page's deck or list.
        // There it is for reading: "Answer here" steps aside for a FAB note.
        get standalone() { return !this.hosted && !this.listed; },
        // The FAB's note form, on About, about this call (fab.js answers
        // web-tools:open-drawer; `note` puts the caret in the field).
        noteOnCall() {
          window.dispatchEvent(new CustomEvent('web-tools:open-drawer', { detail: { tab: 'render', note: true } }));
        },
        // On its own page, the call is what the FAB's About tab describes and
        // what its notes are about (kits/notes.js reads a user-calls/ path as a
        // call), so a remark on the call needs no answer form. In the session
        // page's deck and list the session's own About stands.
        get about() {
          if (!this.standalone || !this.c) return null;
          const path = this.path || (this.c.id ? 'user-calls/' + this.c.id + '.json' : '');
          if (!path) return null;
          // A closed call is read from user-calls/closed/, but notes stay on
          // the address it was filed at, so a note left while it was open
          // still finds it.
          const named = path.replace(/(^|\/)user-calls\/closed\//, '$1user-calls/');
          const at = this.repo + (this.ref && this.ref !== 'main' ? '@' + this.ref : '') + ':' + named;
          return {
            title: this.c.question || this.c.id,
            sources: [{ path, repo: this.repo, ref: this.ref || 'main', role: 'record' }],
            subject: { about: at, label: this.c.question || this.c.id },
          };
        },
        // A tap picks an answer, and a tap on the picked one lets it go. Not
        // aria-disabled once answered: daisyUI greys such a button, and the
        // answer that stands has to read.
        // An answer with a slide of its own brings it up when picked; Adjust's
        // is its form, and the form takes the keys.
        pickOpt(o) {
          if (!this.canNote || this.busy) return;
          this.pick = this.pick === o ? '' : o;
          const i = this.pick ? this.mats.findIndex((m) => m.answer === o || (o === 'Adjust' && m.kind === 'adjust')) : -1;
          if (i >= 0) { this.listOpen = false; this.go(i); }
          if (this.ta && this.pick === 'Adjust') setTimeout(() => this._root?.querySelector('[data-adjust] textarea')?.focus({ preventScroll: true }), 450);
        },
        optTitle(o) {
          if (!this.ta) return '';
          return o === 'Take' ? 'Take the recommendation' + (this.c?.why ? ', since ' + this.c.why : '') : 'Say what to change, below';
        },
        // Light fills only, at rest and under the pointer alike: daisyUI's soft
        // buttons fill solid on hover, so the tints are drawn here. Picked is a
        // pale primary, the answer that stands a pale success, and once answered
        // the others step back. Borders are opaque sRGB mixes: a translucent
        // oklab border draws a yellow-green fringe at a rounded corner.
        optClass(o) {
          const d = this.done;
          if (d) return d === o ? 'btn-ghost border-[color-mix(in_srgb,var(--color-success)_60%,var(--color-base-100))] bg-success/20 hover:bg-success/20' : 'btn-ghost border-base-300 opacity-50';
          if (this.pick === o) return 'btn-ghost border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] bg-primary/10 text-primary hover:bg-primary/15';
          return (this.ta ? o === 'Take' : o === this.c?.recommend) ? 'btn-ghost border-[color-mix(in_srgb,var(--color-primary)_45%,var(--color-base-100))] text-primary' : 'btn-ghost border-base-300';
        },
        // The glossary's entities, read once; a glossary that cannot be read
        // leaves the call unmarked rather than failing it.
        loadGloss() {
          return this._glossRead || (this._glossRead = (async () => {
            const a = window.RepoAddress.parse(this.c?.glossary);
            if (!a?.ref) return;
            try {
              if (!window.TermMarks) await window.gh.load('kits/term-marks.js');
              const g = JSON.parse((await new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref }).get(a.path)).text);
              this.gloss = (g.entities || []).filter((x) => x?.id && (x.terms || []).length && x.asks && x.aside && (x.home === 'here' || x.link));
              // The tree's kinds of step, each a name and its gloss.
              this.kinds = (g.kinds?.steps || []).filter((k) => k?.step && k.name && k.gloss);
            } catch (e) { console.warn('[user-call] glossary not read', e); }
          })());
        },
        // ── Other ways into the question ──────────────────────────────────
        // A call may name a views file (`views`: owner/repo@ref:file.json) that
        // looks at the question sideways, each a tab beside the diagram:
        // plain questions anyone would ask, a radio-style opener, and Pip and
        // Pap talking it down. Any line may point at a slide below (`see`: an
        // answer, a material's label, or Notes), and `asides` let the two
        // comment on a slide while it shows. Read once; a file that cannot be
        // read leaves the diagram and the words.
        loadViews() {
          return this._viewsRead || (this._viewsRead = (async () => {
            const a = window.RepoAddress.parse(this.c?.views);
            if (!a?.ref) return;
            try { this.vw = JSON.parse((await new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref }).get(a.path)).text); }
            catch (e) { console.warn('[user-call] views not read', e); }
          })());
        },
        get views() {
          const v = [{ k: 'diagram', label: 'Diagram' }, { k: 'words', label: 'In words' }];
          if (this.vw?.questions?.length) v.push({ k: 'questions', label: 'Questions' });
          if (this.vw?.radio?.lines?.length) v.push({ k: 'radio', label: 'On air' });
          if (this.vw?.dialog?.length) v.push({ k: 'dialog', label: this.castName('pip') + ' & ' + this.castName('pap') });
          return v;
        },
        castName(who) { return this.vw?.cast?.[who]?.name || (who ? who[0].toUpperCase() + who.slice(1) : ''); },
        sprite(who) { return SPRITES[who] || SPRITES.pip; },
        // A slide named by an answer, a material's label, or Notes.
        slideOf(see) { return see ? this.mats.findIndex((m) => m.answer === see || m.label === see || (see === 'Notes' && m.kind === 'notes')) : -1; },
        seeLabel(see) { const i = this.slideOf(see); return i < 0 ? '' : this.mats[i].label; },
        goSee(see) { const i = this.slideOf(see); if (i >= 0) { this.listOpen = false; this.go(i); } },
        // What Pip and Pap say about the slide showing, one line at a time.
        // They go quiet on the Adjust form once the reader starts writing, and on
        // the Notes while a note is pinned, so the bubble never sits over what
        // the reader came to read.
        get asides() {
          const m = this.mats[this.at];
          if (!m || (m.kind === 'adjust' && this.note.trim()) || (m.kind === 'notes' && this.pin)) return [];
          return (this.vw?.asides || []).filter((a) => this.slideOf(a.on) === this.at);
        },
        get aside() { const a = this.asides; return a.length ? a[this.asideAt % a.length] : null; },
        gotoHTML(m) {
          return '<button type="button" data-goto="' + window.esc(m.key) + '"'
            + ' class="ml-1.5 inline-flex shrink-0 items-center self-center rounded text-primary/70 hover:text-primary"'
            + ' data-title-tip="' + window.esc(m.label) + '" aria-label="' + window.esc('Show ' + m.label + ' below') + '"><i class="ph ' + m.icon + '"></i></button>';
        },
        // ── The decision tree ─────────────────────────────────────────────
        // A call names a tree (`tree`: owner/repo@ref:file.json), drawn once the
        // call and its glossary are read (owner, 2026-10-17). Decisions are the nodes: the goal at the
        // root, and each decision under the decision it serves, open or closed.
        // A decision's inquiry (what it waits to know) is an attribute of it, and
        // the inquiry's instrument (how we find out) an attribute of the inquiry,
        // since it is the inquiry it answers: plain lines under the pill, the
        // instrument a step in from its inquiry, never parents of another
        // decision, so the tree has one link, "serves".
        // A closed decision shows the path not taken. The call's own decision,
        // the one whose `call` is this call's id, is ringed. A material whose
        // `field` names a node (`two-steps`) or an attribute (`two-steps.inquiry`)
        // hangs a link on that line.
        async loadTree() {
          const a = window.RepoAddress.parse(this.c?.tree);
          try {
            if (!a?.ref) throw new Error('a tree reads owner/repo@ref:path.json');
            if (!window.TermMarks) await window.gh.load('kits/term-marks.js');
            await this.loadGloss();
            const t = JSON.parse((await new window.GH({ token: window.TOKEN, repo: a.repo, ref: a.ref }).get(a.path)).text);
            await this.treeStates(t);
            const box = document.createElement('div');
            box.innerHTML = this.treeHTML(t);
            if (this.gloss.length) window.TermMarks.mark(box, this.gloss);
            this.markUp(box);
            for (const x of this.mats) {
              const n = x.field && box.querySelector('[data-node="' + CSS.escape(x.field) + '"]');
              const line = n && (n.matches('[data-line]') ? n : n.querySelector(':scope > [data-line]'));
              if (line) line.insertAdjacentHTML('beforeend', this.gotoHTML(x));
            }
            this.chainHTML = box.innerHTML;
          } catch (e) { this.chainErr = 'Where this sits could not be read: ' + (e?.message || e); }
        },
        // A decision that names a call takes its state from that call, closed
        // once the call is closed, so one tree shared by several calls stays
        // true as they close; the tree's own `state` dates from when it was
        // written. This call's state is in hand; another call is read beside
        // this one, in the same store at the same ref. A decision with no call,
        // or whose call cannot be read, keeps the tree's `state`.
        async treeStates(t) {
          const named = [];
          const walk = (ds) => { for (const d of ds || []) { if (d?.call) named.push(d); walk(d?.decisions); } };
          walk(t?.decisions);
          const g = this.repo && new window.GH({ token: window.TOKEN, repo: this.repo, ref: this.ref || 'main' });
          await Promise.all(named.map(async (d) => {
            try {
              const at = (p) => g.get(p).catch((e) => { if (e?.status !== 404) throw e; return g.get(p.replace(/^user-calls\//, 'user-calls/closed/')); });
              const c = d.call === this.c?.id ? this.c : g && JSON.parse((await at('user-calls/' + d.call + '.json')).text);
              if (c) d.state = c.status === 'closed' ? 'closed' : 'open';
            } catch { /* unread: the tree's own state stands */ }
          }));
        },
        treeHTML(t) {
          const E = window.esc, own = this.c?.id;
          const tip = (k, gloss) => { const x = this.kinds.find((y) => y.step === k); return x ? ' data-title-tip="' + E(x.name + ' · ' + (gloss || x.gloss)) + '"' : ''; };
          // The icon in its kind's colour (--k), its hit area 8px past it.
          const icon = (k, art, size, gloss) => '<span data-step="' + k + '"' + tip(k, gloss) + ' class="relative mt-[0.05em] inline-flex shrink-0 text-[var(--k)] before:absolute before:-inset-2 [&>svg]:' + size + '">' + art + '</span>';
          const PILL = 'inline-flex w-fit max-w-full items-start gap-1.5 rounded-[0.9em] border px-2.5 py-1 ';
          const TINT = 'bg-[color-mix(in_oklab,var(--k)_14%,transparent)] border-[color-mix(in_oklab,var(--k)_45%,transparent)]';
          const attr = (id, a, k, deep) => a?.text ? '<div data-node="' + E(id) + '" data-line class="flex items-start gap-1.5 text-[0.95em] text-base-content/75' + (deep ? ' pl-[1.55em]' : '') + ' [--k:var(--' + (k === 'know' ? 'color-info' : 'color-secondary') + ')]">'
            + icon(k, STEP_ART[k], 'size-[1.2em]') + '<span class="min-w-0">' + E(a.text)
            + (a.result ? ' <span class="whitespace-nowrap font-medium text-base-content/90">' + E(a.result) + '</span>' : '') + '</span></div>' : '';
          const not = (d) => d.not ? '<div class="flex items-baseline gap-1.5 text-[0.95em] text-base-content/55"><span data-glue class="text-[0.75em] font-semibold uppercase tracking-wide">not</span>'
            + '<s>' + E(d.not) + '</s></div>' : '';
          // A decision's body: its attribute lines, then the decisions that serve
          // it, each joined by a branch; the line down the left runs to the last.
          const body = (d) => {
            const kids = d.decisions || [], q = d.inquiry;
            const attrs = attr(d.id + '.inquiry', q, 'know') + (q?.text ? attr(d.id + '.instrument', q.instrument, 'tool', true) : '') + not(d);
            if (!attrs && !kids.length) return '';
            return '<div class="ml-[0.95em]">'
              + (attrs ? '<div class="grid gap-0.5 pt-1 pl-[1.25em]' + (kids.length ? ' border-l border-base-300' : '') + '">' + attrs + '</div>' : '')
              + (kids.length ? '<ul>' + kids.map((x) => '<li class="relative pl-[1.25em] pt-1.5 before:absolute before:left-0 before:top-[calc(0.375rem+0.95em)] before:w-[1em] before:border-t before:border-base-300'
                + ' after:absolute after:left-0 after:top-0 after:bottom-0 after:border-l after:border-base-300 last:after:bottom-auto last:after:h-[calc(0.375rem+0.95em)]">' + node(x) + '</li>').join('') + '</ul>' : '')
              + '</div>';
          };
          const node = (d) => {
            const closed = d.state === 'closed', mine = d.call && d.call === own;
            const paths = (d.paths || []).map((p, i) => (i ? '<span data-glue> · </span>' : '') + '<b>' + E(p.letter) + '</b> ' + E(p.name)).join('');
            return '<div data-node="' + E(d.id || '') + '" class="' + (closed ? '[--k:color-mix(in_oklab,var(--color-base-content)_45%,transparent)]' : '[--k:var(--color-warning)]') + '">'
              + '<div data-line class="' + PILL + (closed ? 'border-base-300 bg-base-200/50 text-base-content/70' : TINT)
              + (mine ? ' outline-2 outline-offset-2 outline-[var(--color-primary)]" aria-current="step' : '') + '">'
              + icon('decide', closed ? STEP_ART.decided : STEP_ART.decide, 'size-[1.3em]', closed ? 'settled' : '')
              + '<span class="min-w-0">' + E(d.text || '') + (paths ? ' <span class="whitespace-nowrap text-[0.85em] text-base-content/60">' + paths + '</span>' : '') + '</span></div>'
              + body(d) + '</div>';
          };
          const g = t.goal || {};
          return '<div data-tree class="grid pr-1.5 text-[0.875rem] leading-snug">'
            + '<div data-node="goal" class="[--k:var(--color-success)]"><div data-line class="' + PILL + TINT + ' font-semibold shadow-sm">'
            + icon('goal', STEP_ART.goal, 'size-[1.6em]') + '<span class="min-w-0">' + E(g.text || '') + '</span></div>'
            + body({ decisions: t.decisions }) + '</div></div>';
        },
        // A line of the call's own text, escaped, with its entities marked.
        ann(text) {
          const t = String(text || '');
          if (!this.gloss.length || !window.TermMarks) return window.esc(t);
          const el = document.createElement('span');
          el.textContent = t;
          return this.markUp(window.TermMarks.mark(el, this.gloss)).innerHTML;
        },
        // How a marked term looks: a small accent dot raised after it, drawn as the
        // span's ::after so the term's text stays its own. A bullet character, not a
        // box: a box after a word is a place the line may break, which on a phone left
        // the dot at the start of the next line. Never the question-mark
        // cursor (house style rule 10). A pale wash was tried and rejected, and the
        // owner never liked the dotted underline; footnote numerals read as powers
        // beside a call's scores, tinted ink as a link, semibold as emphasis.
        // Focusable, so a keyboard reaches its note too.
        markUp(root) {
          for (const s of root.querySelectorAll('[data-entity]')) {
            s.setAttribute('tabindex', '0');
            s.className = 'outline-offset-2 after:content-[\'•\'] after:ml-px after:align-super after:text-[0.7em] after:leading-none'
              + ' after:text-primary/60 hover:after:text-primary';
          }
          return root;
        },
        // ── The notes ─────────────────────────────────────────────────────
        // Every note sits on one slide, the first of the materials: the call's own
        // question and brief where the tree stands in for them, then each entity
        // the call mentions, in the order a reader meets them (the tree, then the
        // question, then the brief). Pointing at a marked term lights every
        // mention of it, here and in the slide, and marks its note; a click or a
        // tap pins it and brings the slide up with the note in view. Leaving the
        // card goes back to the pinned note, or to none, and a click on anything
        // else in the card clears it. A touch is read only as its click, since it
        // sends its pointer out the moment the finger lifts.
        // Searched from the component's root: called from a handler, $el would be its element.
        lite(id) {
          this._root.querySelectorAll('[data-lit]').forEach((n) => n.removeAttribute('data-lit'));
          if (id) this._root.querySelectorAll('[data-entity="' + CSS.escape(id) + '"]').forEach((n) => n.setAttribute('data-lit', ''));
        },
        show(id) {
          this.act = (id && this.gloss.find((g) => g.id === id)) || null;
          this.lite(this.act?.id);
          if (this.act && this.at === this.notesAt) this.$nextTick(() => this.revealNote(this.act.id));
        },
        get notes() {
          const k = this.gloss.length + '|' + (this.chainHTML || '').length + '|' + this.chained;
          if (this._notes?.k === k) return this._notes.v;
          const v = [], seen = new Set();
          const html = (this.chainHTML || '') + this.ann(this.c?.question) + this.ann(this.c?.brief);
          for (const m of html.matchAll(/data-entity="([^"]+)"/g)) {
            const g = !seen.has(m[1]) && this.gloss.find((x) => x.id === m[1]);
            if (g) { seen.add(g.id); v.push(g); }
          }
          this._notes = { k, v };
          return v;
        },
        get notesAt() { return this.mats.findIndex((m) => m.kind === 'notes'); },
        // The note in view on its slide, scrolled within the slide alone, so the
        // strip's own swipe is not pulled along.
        revealNote(id) {
          const box = this._root.querySelector('[data-notes]'), el = box?.querySelector('[data-note="' + CSS.escape(id) + '"]');
          if (!el) return;
          const top = el.offsetTop - box.offsetTop, bottom = top + el.offsetHeight;
          // Clear of the slide's foot too, where the app's floating button sits.
          if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight - 72) box.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
        },
        // One animation at a time: when the strip has to move, the note is
        // scrolled into view only once it has arrived, since a second smooth
        // scroll started inside a slide while the strip is still moving left
        // the strip short of its stop on iOS.
        toNotes() {
          const i = this.notesAt;
          if (i < 0) return;
          if (this.at === i) { this.$nextTick(() => this.revealNote(this.pin)); return; }
          this._afterGo = () => this.revealNote(this.pin);
          this.go(i);
        },
        pinNote(id) {
          if (this.pin === id) { this.closeNote(); return; }
          this.pin = id; this.show(id);
        },
        // A click on the slide: a note pins itself, and a marked term inside one
        // (the brief's) pins its own note.
        noteClick(e) {
          if (e.target.closest?.('a')) return;
          const s = e.target.closest?.('[data-entity]');
          if (s) { e.preventDefault(); this.pin = s.dataset.entity; this.show(this.pin); return; }
          const n = e.target.closest?.('[data-note]');
          if (n) this.pinNote(n.dataset.note);
        },
        entOver(e) {
          const s = e.target.closest?.('[data-entity]');
          if (s && e.pointerType !== 'touch') this.show(s.dataset.entity);
        },
        entLeave(e) { if (e.pointerType !== 'touch') this.show(this.pin); },
        // Keyboard focus only: a tap focuses the term before its click, and acting on
        // the focus then would move the deck before the click lands.
        entFocus(e) {
          const s = e.target.closest?.('[data-entity]');
          if (s && e.target.matches?.(':focus-visible')) this.show(s.dataset.entity);
        },
        // A click in the card: a block's link brings up its material, a marked term
        // its note; a click on nothing in particular clears it.
        entClick(e) {
          const g = e.target.closest?.('[data-goto]');
          if (g) { e.preventDefault(); this.goKey(g.dataset.goto); return; }
          const s = e.target.closest?.('[data-entity]');
          if (s) { e.preventDefault(); this.pin = s.dataset.entity; this.show(this.pin); this.toNotes(); return; }
          if (!e.target.closest?.('button, a, input, label')) this.closeNote();
        },
        closeNote() { this.pin = null; this.show(null); },
        // Back and forward through the notes in the slide's order. A step pins the
        // note and brings up the slide.
        step(d) {
          const ids = this.notes.map((n) => n.id);
          if (!ids.length) return;
          const i = ids.indexOf(this.act?.id);
          const id = ids[i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length];
          this.pin = id;
          this.show(id);
          this.toNotes();
        },
        // The question's views: a tab scrolls the strip to its view, and a
        // swipe moves the tab. A view x-show hides is out of the strip, so it
        // is out of the count too, as it is out of the tabs.
        viewDrive() {
          if (!vd && window.swipeDeck?.strip) vd = window.swipeDeck.strip({
            el: () => this.$refs.views, at: () => this.view,
            slides: (s) => [...s.querySelectorAll(':scope > [role="tabpanel"]')].filter((k) => k.style.display !== 'none'),
            onSlide: (i) => { this.view = i; },
          });
          return vd;
        },
        showView(i) { this.view = i; this.viewDrive()?.go(i); },
        onViews() { this.viewDrive()?.scrolled(); },
        // A material by the ref it was filed with, wherever the deck has put it.
        goKey(key) {
          const i = this.mats.findIndex((m) => m.key === key);
          if (i < 0) return;
          this.listOpen = false;
          this.go(i);
        },
        // A glossary link is a URL or owner/repo@ref:path, which opens on GitHub.
        entHref(l) {
          const a = window.RepoAddress.parse(l);
          return a?.ref ? window.RepoAddress.github.blob(a.repo, a.ref, a.path) : l;
        },
        // What the ↗ names: a pull request by number, a file by its name.
        entSource(l) {
          const pr = String(l || '').match(/\/pull\/(\d+)/);
          return pr ? 'PR #' + pr[1] : String(l || '').replace(/[#?].*$/, '').split(/[/:]/).pop();
        },
        shipText(x) { return typeof x === 'string' ? x : x?.text || x?.new || x?.old || ''; },
        kindOf(x) { return CHANGE_KIND[x?.kind] || { icon: 'ph-check', tone: 'bg-success/30 text-success-content', label: 'Shipped' }; },
        shipProof(x) { return x && typeof x === 'object' ? x.proof : null; },
        proofMark(x) { const p = this.shipProof(x); return p ? linkOf(p) : { label: '', icon: '' }; },
        // A proof opens in the materials pane, never away from the page.
        showProof(x) {
          const p = this.shipProof(x);
          const i = p ? this.mats.findIndex((m) => m.src === p.kind && m.key === p.ref) : -1;
          if (i < 0) return;
          this.listOpen = false;
          this.go(i);
          this.$nextTick(() => this.$el.querySelector('[data-swipe-section]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
        },
        get done() {
          if (this.c?.closed?.answer) return this.c.closed.answer;
          // A documentation answer that leaves an edit open is notes sent
          // back, not the answer: the call stays answerable after it.
          const last = this.answers.filter((a) => !(Array.isArray(a.decisions) && a.decisions.some((d) => d.decision === 'open'))).at(-1);
          return last ? last.answer : '';
        },
        tone(s) { return PR_TONE[s] || 'border-base-300'; },
        // Only what would change the answer: a failing check or a conflict.
        get blocker() {
          const f = this.facts;
          if (!f || f.state === 'merged' || f.state === 'closed') return '';
          if (/failing/.test(f.ci || '')) return 'CI is ' + f.ci + ' on this PR.';
          if (f.mergeable === 'dirty') return 'This PR has merge conflicts.';
          return '';
        },
        fill(p) { fillPeek(p); },
        ago(iso) { return window.GH?.ago?.(iso) || ''; },

        init() {
          this._root = this.$el;
          this.$el.innerHTML = TEMPLATE;
          this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
          this.load();
          this.$watch('busy', () => this.paintVerdict());
          this.$watch('at', () => { this.asideAt = 0; });
          this.$watch('answers', () => this.paintVerdict());
          // A host may open the form on another view (o.startView), once the
          // document has been read.
          if (o.startView) { this.$watch(() => !!this.doc?.ready, (r) => { if (r && this.docViews.includes(o.startView)) this.docShow(o.startView); }); }
          // THE INNER SWIPER TAKES THE ARROWS while the pointer or focus is in
          // it, through swipe-deck's keys() (wireKeys), the one rule every
          // embedded strip shares; this handler stands aside there.
          // THE NOTES TAKE THEM OTHERWISE, while the pointer or focus is in the
          // top card; on a page of its own, with no deck over it, anywhere else too.
          // A form hosted in a deck leaves the arrows outside its card to the
          // deck, which turns slides with them. A step that starts on a focused
          // term moves the focus with the note.
          this._onKey = (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (e.target && (/^(INPUT|TEXTAREA|SELECT)$/i.test(e.target.tagName) || e.target.isContentEditable)) return;
            const root = this._root;
            if (!root?.isConnected) return;
            const r = root.getBoundingClientRect();
            if (r.width > 0 && (r.right <= 0 || r.left >= window.innerWidth)) return;
            const d = e.key === 'ArrowRight' ? 1 : -1, at = document.activeElement;
            const sec = root.querySelector('[data-swipe-section]'), card = root.querySelector('[data-call-card]');
            const take = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation?.(); };
            if (this.hovered || (sec && sec.contains(at))) return;
            const inCard = this.inCard || (card && card.contains(at));
            if (!(this.chained || this.gloss.length) || !(inCard || (!this.hosted && !window.swipeDeck?.top?.()))) return;
            take();
            this.step(d);
            if (at?.matches?.('[data-entity]') && card?.contains(at)) card.querySelector('[data-entity="' + CSS.escape(this.pin) + '"]')?.focus({ preventScroll: true });
          };
          window.addEventListener('keydown', this._onKey, true);
          // A MATERIAL'S FRAME DOES NOT TAKE THE KEYBOARD ON ITS OWN. toss-render
          // focuses its frame once it renders, which is right as a page of its
          // own and wrong inside this form: until the reader clicked, the arrows
          // reached the framed page and never the notes or the swiper. So focus
          // that lands in one of this form's frames before the page has had any
          // user activation goes back to the page; a click into the frame is
          // activation (it propagates to the frame's ancestors) and is left alone.
          // Nor does a frame on a slide that is not showing, which no one can
          // have clicked: a neighbour loading beside the Adjust form took the
          // keys from its note mid-word. Focus goes back where it was.
          this._onBlur = () => setTimeout(() => {
            const a = document.activeElement;
            if (a?.tagName !== 'IFRAME' || !this._root?.contains(a)) return;
            const i = this.panels().indexOf(a.closest('[data-slide]'));
            if ((i >= 0 && i !== this.at) || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) {
              a.blur();
              if (this._lastFocus?.isConnected) this._lastFocus.focus({ preventScroll: true });
            }
          }, 0);
          window.addEventListener('blur', this._onBlur);
          this.$el.addEventListener('focusin', (e) => { if (e.target.tagName !== 'IFRAME') this._lastFocus = e.target; });
        },
        // The strip's Left and Right, by the kit's rule for an embedded strip.
        wireKeys() {
          const sec = this._root?.querySelector('[data-swipe-section]');
          if (!sec || !window.swipeDeck?.keys) return;
          this._offKeys?.();
          this._offKeys = window.swipeDeck.keys(sec, (d) => this.go(this.at + d), () => this.mats.length);
        },
        destroy() {
          clearTimeout(this._briefT); this._briefWire?.detach(); this._briefWire = null;
          this._offKeys?.();
          this._splitter?.destroy(); this._splitter = null;
          rsw?.destroy(); tsw?.destroy(); rsw = tsw = null;
          sd?.destroy(); vd?.destroy(); sd = vd = null;
          if (this._onKey) window.removeEventListener('keydown', this._onKey, true);
          if (this._onBlur) window.removeEventListener('blur', this._onBlur);
        },
        async load() {
          try {
            for (const k of ['kits/guide-render.js']) if (window.gh?.load && !window.GuideRender) await window.gh.load(k).catch(() => {});
            if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js').catch(() => {});
            if (!this.c && o.src) {
              const a = window.RepoAddress.parse(o.src);
              if (!a) throw new Error('A call address reads owner/repo[@ref]:user-calls/<id>.json');
              [this.repo, this.ref, this.path] = [a.repo, a.ref || 'main', a.path];
              const g = new window.GH({ token: window.TOKEN, repo: this.repo, ref: this.ref });
              // A closed call has moved to user-calls/closed/<same name>, so an
              // older link's 404 looks there; the answers are read beside it.
              const alt = String(this.path).replace(/(^|\/)user-calls\/(?!closed\/)([^/]+)$/, '$1user-calls/closed/$2');
              let text;
              try { text = (await g.get(this.path)).text; } catch (e) {
                if (e?.status !== 404 || alt === this.path) throw e;
                try { text = (await g.get(alt)).text; } catch { throw e; }
                this.path = alt;
              }
              this.c = JSON.parse(text);
            }
            if (!this.path && this.c?.id) this.path = 'user-calls/' + this.c.id + '.json';
            this.fillModel();
            this.comment = !!this.pr;
            const answered = this.loadAnswers();
            if (this.c?.kind === 'documentation') this.loadDoc(answered);
            if (this.c?.kind === 'pick') this.loadBoard();
            this.loadGloss();
            this.loadViews();
            this.loadTree();
            // The strips' kit. Once it is here both strips land on their slide
            // and the materials strip takes the arrows (wireKeys).
            const kit = () => { this.deckReady = true; this.drive()?.jump(this.at); this.viewDrive()?.jump(this.view); this.wireKeys(); };
            if (window.swipeDeck) this.$nextTick(kit); else window.gh?.load?.('kits/swipe-deck.js').then(kit).catch(() => {});
            this.head();
            if (this.pr) prFacts(this.c.pr).then((f) => { this.facts = f; this.head(); }).catch(() => {});
          } catch (e) { this.err = 'Could not open this call: ' + (e?.message || e); }
        },
        // What this call put in the blanks of the user call page's data model
        // (pages/user-call.html), for the FAB's Data tab. A form in a deck
        // has other calls around it, so only the page's own form says so.
        fillModel() {
          const D = window.ViewDeclarations, c = this.c;
          if (!D?.fill || !o.src || !c || D.modelId?.() !== 'page/user-call') return;
          const [owner, repo] = String(this.repo).split('/');
          const ref = (x) => String(x || '').replace(/#.*$/, '') || null, doc = c.kind === 'documentation', base = '{owner}/{repo}:user-calls/';
          const closed = /(^|\/)closed\//.test(this.path);
          D.fill('page/user-call', { owner, repo, id: c.id,
            [base + (closed ? '{id}.json' : 'closed/{id}.json')]: null,
            material: (c.materials || []).filter((m) => m?.kind === 'file').map((m) => ref(m.ref)),
            tree: ref(c.tree), glossary: ref(c.glossary), views: ref(c.views),
            number: this.pr?.n ? String(this.pr.n) : null, sha: this.pr?.n ? undefined : null,
            document: doc ? undefined : null, 'mehrlander/web-tools:skills/peeves/peeves.csv': doc ? undefined : null });
        },
        // ── The deck's header ─────────────────────────────────────────────
        // A host that frames calls in a deck is handed the call's kind and a
        // PR pill for its header, so the form does not repeat what the header
        // already says. The pill is plain DOM, since the header is not ours;
        // it opens the same PR panel the form's own chip does.
        head() {
          if (!o.onHead || !this.c) return;
          const merge = this.c.kind === 'merge';
          let mark = null;
          if (this.pr) {
            mark = this._mark || (this._mark = document.createElement('button'));
            mark.type = 'button';
            mark.setAttribute('data-pr-chip', '');
            mark.className = 'ml-1.5 inline-flex items-center gap-1 rounded-full border px-2 text-xs leading-5 font-normal hover:bg-base-200 shrink-0 ' + this.tone(this.facts?.state);
            // Only the number: the header is narrow, and the panel it opens
            // names the repo.
            mark.dataset.titleTip = this.pr.label;
            mark.innerHTML = '<i class="ph ph-git-pull-request"></i><span>#' + window.esc(this.pr.n) + '</span>';
            mark.onclick = (e) => { e.stopPropagation(); this.togglePr(mark); };
          }
          const doc = this.c.kind === 'documentation';
          // THE HEADER NAMES THE SLIDE, not its kind (owner, 2026-11-07): a
          // deck of documentation calls titled every slide "Documentation".
          // The kind is the icon's to say; the title is the document, or the
          // call's name, and the kind word only when neither exists.
          const file = this.docFile?.path || String(this.c.file || '').split(':').pop();
          o.onHead({ title: (doc && file) || this.c.name || (merge ? 'Confirm merge' : doc ? 'Documentation' : 'Approval'),
                     icon: merge ? 'ph-git-merge' : doc ? 'ph-pencil-line' : 'ph-gavel', mark,
                     // A decision's answers are buttons in the card, and a documentation
                     // call records from the row under its document, so neither header
                     // carries a circle; the right side is the deck's count.
                     action: merge ? this.verdictEl() : null });
        },
        // ── The verdict circle ────────────────────────────────────────────
        // A merge's and a documentation call's; a decision's answers are
        // buttons in the card, since a check reads as approval and a decision
        // approves nothing. The approve page's filled green check, with one change: it starts
        // gray, and a tap drops the answers rather than sending one, so an
        // act that cannot be taken back is two taps and a read. Plain DOM,
        // for the same reason as the pill: a deck's header is not ours.
        get verdicts() {
          if (this.c?.kind === 'merge') return [
            { o: 'Merge', label: 'Approve the merge', icon: 'ph-check-circle', tone: 'text-success', hint: 'The session merges it' },
            { o: 'Message', label: 'Message instead', icon: 'ph-chat-circle-text', tone: 'opacity-70', hint: 'Type below; the PR stays open', msg: true },
          ];
          const rec = this.c?.recommend;
          return [...this.opts].sort((a, b) => (b === rec) - (a === rec)).map((x) => ({
            o: x, label: x, icon: x === rec ? 'ph-star-four' : 'ph-circle', tone: x === rec ? 'text-primary' : 'opacity-50',
            hint: x === rec ? 'Recommended' : '' }));
        },
        verdictEl() {
          if (this._vEl) return this._vEl;
          const b = this._vEl = document.createElement('button');
          b.type = 'button';
          b.setAttribute('data-verdict', '');
          b.onclick = (e) => {
            e.stopPropagation();
            if (this.c?.kind === 'documentation') { this.sendDoc(); return; }
            if (this.done || this.c?.closed || this.busy) return;
            if (this.vOpen) { this.vOpen = false; return; }
            const r = b.getBoundingClientRect();
            this.vAt = { x: Math.max(8, Math.min(r.right - 256, innerWidth - 264)), y: r.bottom + 6 };
            this.vOpen = true;
          };
          this.paintVerdict();
          return b;
        },
        paintVerdict() {
          const b = this._vEl;
          if (!b) return;
          const d = this.done || this.c?.closed?.answer || '';
          const yes = d && d !== 'Message';
          b.className = 'btn btn-sm btn-circle shrink-0 ' + (this.busy ? 'btn-ghost'
            : yes ? 'btn-success' : d ? 'btn-ghost opacity-70' : 'btn-outline border-base-300 text-base-content/40 hover:text-success hover:border-success');
          b.innerHTML = this.busy ? '<span class="loading loading-spinner loading-xs"></span>'
            : '<i class="ph text-lg ' + (d === 'Message' ? 'ph-chat-circle-text' : !d && this.c?.kind === 'documentation' ? 'ph-pencil-line' : 'ph-check') + '"></i>';
          const t = d ? (d === 'Message' ? 'Message sent; not merging' : 'Answered: ' + d)
            : this.c?.kind === 'documentation' ? (!this.docOpen ? 'Record the answer' : this.docHasNotes ? 'Send the notes' : this.docOpen + ' edits to decide') : 'Answer';
          b.dataset.titleTip = t; b.setAttribute('aria-label', t);
        },
        choose(v) {
          this.vOpen = false;
          if (v.msg) {
            this.$refs.msgIn?.focus();
            this.$refs.msgIn?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            return;
          }
          this.sendNow(v.o);
        },
        // ── Full screen ───────────────────────────────────────────────────
        // The materials as a deck of their own, over whatever deck holds this
        // form (drill), or over the page when none does: the house pattern
        // for looking at one more thing and coming back.
        async expand() {
          if (window.gh?.load && !window.swipeDeck) await window.gh.load('kits/swipe-deck.js').catch(() => {});
          const deck = window.swipeDeck, mats = this.mats;
          if (!deck || !mats.length) return;
          const parent = deck.top?.();
          const opts = {
            count: mats.length, start: this.at,
            slideScroll: false, innerClass: 'h-full w-full min-w-0',
            icon: mats[this.at].icon, title: mats[this.at].label,
            // Drilled, the parent's title (the call's kind) is prefixed for us.
            subtitle: [parent ? '' : ({ merge: 'Confirm merge', documentation: 'Documentation' }[this.c?.kind] || 'Approval'), this.pr?.label || ''].filter(Boolean).join(' · '),
            index: (i) => ({ title: mats[i].label, icon: mats[i].icon }),
            render: (i, slide) => {
              const m = mats[i], box = document.createElement('div');
              box.className = 'relative h-full w-full';
              if (m.kind === 'notes') {
                const d = document.createElement('div');
                d.className = PROSE + ' absolute inset-0 overflow-y-auto overflow-x-hidden mx-auto max-w-3xl';
                d.innerHTML = this.notes.map((n) => '<p><b>' + window.esc(n.asks) + '</b> ' + window.esc(n.aside) + '</p>').join('');
                box.append(d);
              } else if (m.kind === 'adjust') {
                const d = document.createElement('div');
                d.className = PROSE + ' absolute inset-0 overflow-y-auto mx-auto max-w-3xl';
                d.innerHTML = '<p>The adjustment is written in the call\'s own deck, under the question.</p>';
                box.append(d);
              } else if (m.peek?.kind === 'html') {
                const f = document.createElement('iframe');
                f.src = m.peek.url; f.className = 'absolute inset-0 w-full h-full border-0 bg-base-100';
                f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-forms');
                box.append(f);
              } else if (m.peek) {
                const d = document.createElement('div');
                d.className = PROSE + ' absolute inset-0 overflow-y-auto overflow-x-hidden mx-auto max-w-3xl';
                const put = () => { d.innerHTML = m.peek.html || ''; };
                put();
                if (!m.peek.html) fillPeek(m.peek).then(put);
                box.append(d);
              }
              slide.append(box);
            },
            onSlide: (i) => { if (h) { h.setTitle?.(mats[i].label); h.setIcon?.(mats[i].icon); } this.go(i); },
          };
          let h = null;
          h = parent ? deck.drill(parent, opts) : deck.open(opts);
        },
        // ── The PR panel ───────────────────────────────────────────────────
        async togglePr(el) {
          if (this.prOpen) { this.prOpen = false; return; }
          if (!this._prWired) {
            this._prWired = true;
            if (window.gh?.load && !window.PanelTip) await window.gh.load('kits/panel-tip.js').catch(() => {});
            if (window.PanelTip && this.$refs.prTip) {
              this.prClose = window.PanelTip.closeHTML(true);
              window.PanelTip.wire(this.$refs.prTip, { onClose: () => { this.prOpen = false; }, except: ['[data-pr-chip]'] });
            }
          }
          const r = el.getBoundingClientRect();
          const w = Math.min(innerWidth >= 768 ? 480 : 360, innerWidth - 16);
          this.prAt = { w, x: Math.max(8, Math.min(r.left, innerWidth - w - 8)), y: r.bottom + 6 };
          this.prOpen = true;
        },
        shortBranch() { return window.AssistantMark.shortBranch(this.facts?.branch); },
        branchItem() {
          const f = this.facts || {};
          return { slug: this.pr?.slug, branch: f.branch || '', pr: this.pr?.n, prState: f.state || '' };
        },
        branchHref() { return this.facts?.branch ? branchUrl(this.branchItem()) : (this.facts?.url || '#'); },
        openBranch() {
          this.prOpen = false;
          if (this.facts?.branch) openBranchDeck([this.branchItem()], 0);
        },
        answersPath() {
          const isRel = this.c?._source === 'doc-release' || /^doc-(release|hold)\/1$/.test(this.c?.schema) || /^doc-(releases|holds)\//.test(String(this.path || ''));
          return this.path.replace(/\.json$/, isRel ? '.decisions.jsonl' : '.answers.jsonl');
        },
        // A pick call's board, at the version this page runs at, as Waiting
        // and the session page link it; and the latest picks sent from it.
        async loadBoard() {
          if (!window.UserCalls) await window.gh.load('kits/user-calls.js');
          this.board = window.UserCalls.boardHref({ ...this.c, _repo: this.repo, _ref: this.ref, _path: this.path });
        },
        pickAnswer() { return (this.answers || []).filter((a) => Array.isArray(a.picks)).at(-1) || null; },
        // ── A documentation call's edits ──────────────────────────────────
        // Staged against the file as the call names it, as the Docs tab stages
        // them: an edit found once is the owner's to keep or discard, and any
        // other standing (applied, stale, ambiguous, overlap) is its decision.
        async docKit() {
          if (!window.CallAnswer) await window.gh.load('kits/call-answer.js');
          await window.CallAnswer.ready();
          return window.CallAnswer;
        },
        async loadDoc(answered) {
          try {
            const A = await this.docKit(), f = A.fileOf(this.c);
            if (!f) throw new Error('the call names no file');
            // A LIST CALL'S EDITS ARE ENTRIES, each its text and note
            // (CallAnswer.listCall): read as text from here on, so the list,
            // the document and the answer treat them as a paragraph's edit.
            if (A.listOf(this.c)) this.c = A.listCall(this.c);
            // A CLOSED CALL IS DRAWN FROM ITS OWN EDITS, not the file. Once the
            // edits merge, or a later change rewrites the same passages, the
            // file says nothing about the call: a closed call in a session's
            // deck on 2026-11-09 counted 3 edits and drew none, each reading
            // "Already in the file" or "The file no longer holds this text".
            // Each edit's old text is a passage, with a rule between passages,
            // and the decisions are the latest answer's, if it recorded any.
            if (this.c.closed && !this.c.new) {
              const edits = this.c.edits || [], base = edits.map((e) => e.from).join('\n\n* * *\n\n');
              const { status } = A.stage(base, edits);
              await answered;
              const said = this.answers.filter((a) => Array.isArray(a.decisions)).at(-1)?.decisions || [];
              const dec = status.map((x, i) => {
                const d = said.find((s) => s.edit === i + 1)?.decision;
                return ['confirmed', 'discarded', 'amended'].includes(d) ? d : x === 'staged' ? 'open' : x;
              });
              const amend = status.map((_, i) => { const t = said.find((s) => s.edit === i + 1)?.to; return typeof t === 'string' ? t : null; });
              this.doc = { ...this.doc, base, at: '', filed: true, status, dec, notes: status.map(() => ''), amend, ready: true };
              this.$nextTick(() => this.drawDoc());
              return;
            }
            if (this.c.new && typeof this.c.content === 'string') {
              this.doc = { ...this.doc, base: this.c.content, raw: '', at: '', status: [], dec: [], notes: [], amend: [], ready: true };
              this.$nextTick(() => this.drawDoc());
              return;
            }
            const read = (ref) => new window.GH({ token: window.TOKEN, repo: f.repo, ref }).get(f.path, window.GH.FRESH).then((r) => r.text);
            // A call filed after its edits were committed, as doc-craft asks,
            // is decided on the text they replace, at its base (CallAnswer.source).
            const prBase = this.pr ? async () => (await prFacts(this.c.pr))?.base : null;
            const { base, status, committed: at, raw = '', call } = await A.source(this.c, read, prBase);
            // A list's reading names the id only where its header says show_id.
            if (call) this.c = call;
            this.doc = { ...this.doc, base, raw, at, status, dec: status.map((x) => x === 'staged' ? 'open' : x), notes: status.map(() => ''), amend: status.map(() => null), ready: true };
            this.$nextTick(() => this.drawDoc());
          } catch (e) { this.doc.err = 'Could not read the document: ' + (e?.message || e); }
        },
        // Copy a new document's text. io.js carries the fallbacks for a page
        // that is not focused or not a secure context; a host without it uses
        // the clipboard directly. The icon turns to a check only when it worked.
        async docCopy() {
          const text = this.doc.base || '';
          let ok = false;
          try { ok = window.io?.copy ? !!(await window.io.copy(text)) : (await navigator.clipboard.writeText(text), true); } catch { ok = false; }
          this.docCopied = ok;
          if (ok) setTimeout(() => { this.docCopied = false; }, 1300);
        },
        // The document, drawn once it and its host are both here. Each md-diff
        // change is matched to the call edit whose text it holds; a change no
        // edit accounts for is drawn with no actions.
        docAt(el) { dh = el; this.drawDoc(); },
        // A row's summary: the edit's proposal, else its why, else the text it puts in.
        // An edit's kinds from its notes, each once, corrections first.
        docKinds(e) { const ks = new Set((Array.isArray(e?.notes) ? e.notes : []).map((n) => n?.kind)); return ['correct', 'clarify'].filter((k) => ks.has(k)); },
        docSummary(e) { return String(e?.proposal || e?.why || e?.to || '').replace(/[*`]/g, ''); },
        // Where edit i is drawn: its container in Changes, or its line under
        // the document when the file could not place it.
        docTarget(i) {
          const mark = dh?.querySelector('[data-doc-mark][data-doc-edit="' + (i + 1) + '"]');
          return mark?.closest('[data-md-diff-change]') || this._root?.querySelector('[data-doc-unplaced="' + (i + 1) + '"]') || null;
        },
        // A row's number: tinted in its decision's hue, so the list reads as a
        // count at a glance. Not filled, and not outlined: the row's background
        // marks the selection (owner, 2026-11-14).
        docChip(i) {
          const d = this.doc.dec[i], hue = d === 'confirmed' || d === 'amended' ? 'success' : d === 'discarded' ? 'error' : 'primary';
          return { primary: 'bg-primary/15 text-primary', success: 'bg-success/20 text-success', error: 'bg-error/15 text-error' }[hue];
        },
        // The drag-splitter shows wherever the list does and has more than one row to
        // size.
        docSplitterOn() { return this.doc.ready && !this.c?.new && this.docView === 'changes' && (this.c?.edits || []).length > 1; },
        // THE DRAG-SPLITTER BETWEEN THE LIST AND THE DOCUMENT (owner, 2026-11-14). The
        // kit owns the gesture; the list's height is ours. A drag runs from the
        // list's top to the foot of the call, so the pointer's place is the
        // list's height, from one row up to the whole list, and never so tall
        // that the document keeps under 120px. The height is kept in this
        // browser on release; a double-click goes back to 160px.
        async docSplitterAt(el) {
          if (!window.dragSplitter && window.gh?.load) await window.gh.load('kits/drag-splitter.js').catch(() => {});
          if (!window.dragSplitter || this._splitter) return;
          const list = () => el.closest('[data-doc-edits]')?.querySelector('[data-doc-list]');
          // Measured from half the drag-splitter's height below the list's top, so the
          // grip, which sits that far under the list's foot, does not jump
          // when it is taken.
          const span = () => {
            const l = list()?.getBoundingClientRect(), b = el.closest('[data-doc-edits]')?.getBoundingClientRect();
            const top = (l?.top || 0) + el.getBoundingClientRect().height / 2;
            return l && b ? { top, bottom: b.bottom, height: Math.max(1, b.bottom - top), left: b.left, right: b.right, width: b.width } : null;
          };
          const pct = (px) => { const r = span(); return r ? px / r.height * 100 : 50; };
          this._splitter = window.dragSplitter.attach(el, {
            axis: 'row', from: 'start', label: 'Height of the list of edits',
            bounds: () => span() || document.documentElement.getBoundingClientRect(),
            value: () => pct(this.docListH),
            min: () => pct(44),
            max: () => { const r = span(), l = list(); return r && l ? Math.max(pct(44), Math.min(l.scrollHeight, r.height - 120) / r.height * 100) : 80; },
            onChange: (p) => { const r = span(); if (r) this.docListH = Math.round(p * r.height / 100); },
            onCommit: () => { try { localStorage.setItem(LIST_KEY, String(this.docListH)); } catch {} },
          });
          el.addEventListener('dblclick', () => {
            this.docListH = LIST_H;
            try { localStorage.removeItem(LIST_KEY); } catch {}
            this._splitter?.refresh?.();
          });
        },
        // A row's background (owner, 2026-11-14): a primary wash on the
        // selected edit, grey on the edit in view, a lighter grey under the
        // mouse.
        docRowTone(i) {
          return this.docSel === i ? 'bg-primary/10' : this.docActive === i ? 'bg-base-200' : 'hover:bg-base-200/60';
        },
        // The words an edit adds and removes: its two texts' words, a link's
        // target dropped, matched by their longest common subsequence, the
        // match jsdiff's diffArrays makes too. Kept by text, since a row asks
        // on every render.
        docWords(e) {
          const key = String(e?.from || '') + '\u0000' + String(e?.to || '');
          if (WORDS.has(key)) return WORDS.get(key);
          const w = (t) => String(t || '').replace(/\]\([^)\s]*\)/g, ']').split(/\s+/).filter(Boolean);
          const a = w(e?.from), b = w(e?.to);
          let prev = new Array(b.length + 1).fill(0);
          for (let i = 1; i <= a.length; i++) {
            const cur = [0];
            for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
            prev = cur;
          }
          const same = prev[b.length], n = { add: b.length - same, del: a.length - same };
          WORDS.set(key, n);
          return n;
        },
        // The call's size: its edits' counts added up.
        docTotal() {
          return (this.c?.edits || []).reduce((n, e) => { const w = this.docWords(e); return { add: n.add + w.add, del: n.del + w.del }; }, { add: 0, del: 0 });
        },
        docTotalTip() {
          const k = (this.c?.edits || []).length, t = this.docTotal();
          return t.add + ' words added, ' + t.del + ' removed, across ' + k + (k === 1 ? ' edit' : ' edits');
        },
        // One half of a word count's capsule: green for words added, red for
        // words removed, grey for none; and its figure, signed unless none.
        docHalf(n, kind) {
          if (!n) return 'bg-base-200/80 text-base-content/35';
          return kind === 'add' ? 'bg-success/15 text-[color-mix(in_oklab,var(--color-success)_65%,black)]'
            : 'bg-error/15 text-[color-mix(in_oklab,var(--color-error)_70%,black)]';
        },
        // A thousand words and up in k, so a figure is never wider than four
        // characters (owner, 2026-11-14); the tips keep the exact counts.
        docSigned(n, kind) { return n ? (kind === 'add' ? '+' : '−') + (n < 1000 ? n : Math.round(n / 1000) + 'k') : '0'; },
        // THE CAPSULES' ONE WIDTH, set by the call's widest figure, which is
        // its total: a sum is never shorter than any of its terms. A figure's
        // character at 11px semibold tabular is about 7.2px, plus 4px a side;
        // two characters at least, so a call of zeros keeps a capsule.
        docPillW() {
          const t = this.docTotal(), n = Math.max(2, this.docSigned(t.add, 'add').length, this.docSigned(t.del, 'del').length);
          return { 2: 'w-6', 3: 'w-7.5', 4: 'w-9.5' }[n] || 'w-11';
        },
        docWordsTip(e) {
          const { add, del } = this.docWords(e), word = (k) => k + (k === 1 ? ' word' : ' words');
          return !add && !del ? 'No words change' : [add && word(add) + ' added', del && word(del) + ' removed'].filter(Boolean).join(', ');
        },
        // SELECT IT IN md-diff (md-diff:here), so a tap on a row shows on the
        // document even when the edit is already in view, as it always is on a
        // call with one edit. A second tap on the selected row lets it go.
        docSelect(i) {
          const t = i < 0 ? null : this.docTarget(i), k = t?.dataset?.mdDiffChange;
          dh?.dispatchEvent(new CustomEvent('md-diff:here', { detail: { at: k == null ? -1 : +k } }));
        },
        docJump(i) {
          if (this.docSel === i && this.docView === 'changes') { this.docSelect(-1); return; }
          this.docActive = i;
          // The smooth scroll passes other edits on its way; the spy rests
          // until it lands, so the marked row does not flicker through them.
          this._jumpTill = Date.now() + 900;
          // ONLY THE DOCUMENT SCROLLS (owner, 2026-11-14). scrollIntoView walks
          // every scrollable ancestor (kits/land.js says the same), and in the
          // session page's deck one of them is the sideways track between
          // calls: on a phone, a tap on a row carried the deck to the next
          // call. The document's own scrollTo moves it alone. The 8px is the
          // area's top padding, which an edit's label overhangs.
          const go = () => {
            const t = this.docTarget(i), sc = t?.closest('[data-doc-scroll]');
            this.docSelect(t ? i : -1);
            if (sc) sc.scrollTo({ top: sc.scrollTop + t.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8, behavior: 'smooth' });
            return !!t;
          };
          if (this.docView === 'changes' && go()) return;
          // The other views draw no containers: go back to Changes, then scroll
          // once md-diff has drawn them.
          if (this.docView !== 'changes') this.docShow('changes');
          const until = Date.now() + 2000;
          const retry = () => { if (!go() && Date.now() < until) setTimeout(retry, 50); };
          setTimeout(retry, 0);
        },
        // The edit in view: the first whose container still shows below the
        // top of the scrolling document. The list keeps its row in sight
        // (owner, 2026-11-14), so scrolling the document scrolls the list.
        docSpy(sc) {
          if (Date.now() < (this._jumpTill || 0)) return;
          const top = sc.getBoundingClientRect().top + 24;
          for (const m of sc.querySelectorAll('[data-doc-mark][data-doc-edit]')) {
            const box = m.closest('[data-md-diff-change]');
            if (box && box.getBoundingClientRect().bottom > top) {
              const i = +m.dataset.docEdit - 1;
              if (i !== this.docActive) { this.docActive = i; this.docKeepRow(i); }
              return;
            }
          }
        },
        // Scroll the list, and only the list, until row i shows whole in it,
        // with the row before or after it in sight where there is room.
        docKeepRow(i) {
          const list = this._root?.querySelector('[data-doc-list]'), row = list?.querySelector('[data-doc-row="' + (i + 1) + '"]');
          if (!list || !row) return;
          const l = list.getBoundingClientRect(), r = row.getBoundingClientRect(), pad = r.height * 0.75;
          let to = null;
          if (r.top < l.top) to = list.scrollTop - (l.top - r.top) - pad;
          else if (r.bottom > l.bottom) to = list.scrollTop + (r.bottom - l.bottom) + pad;
          if (to === null) return;
          to = Math.max(0, to);
          if (list.scrollTo) list.scrollTo({ top: to, behavior: 'smooth' }); else list.scrollTop = to;
        },
        docShow(v) {
          if (this.docView === v || !dh) return;
          const from = this.docView;
          this.docView = v;
          // The critic's runs take the document's place without redrawing it,
          // so going back to the view it left shows that view as it was.
          if (v === 'critic') { this._docLeft = from; this.$nextTick(() => this.criticMount()); return; }
          if (from === 'critic' && v === this._docLeft && dh._drawn) return;
          dh._drawn = false;
          const c = this.docControlsEl(dh);
          if (c) c.textContent = '';
          this.drawDoc();
        },
        // ── The peeves critic's runs on the document (the call's review) ───
        // user-call.py records them: each run's verdict, its trips with how
        // the session answered each, the text it changed before the next run,
        // the ids it cleared, and the report as it came back.
        // ── The host's strip (o.strip) ───────────────────────────────────
        // A host that shows this form as one card of a strip supplies its
        // position, its session link, and ways to move and to open its
        // takeover; the card's header row draws them.
        stripPos() { return o.strip?.pos?.() || ''; },
        stripAgent() { return o.strip?.agent?.() || ''; },
        stripGo(d) { o.strip?.go?.(d); },
        stripDeck() { o.strip?.deck?.(); },
        // Talk: the critic's runs and the notes on the call, in place of the
        // document, and back to the view it left.
        talkDraft: '', talkBusy: false, talkErr: '',
        talkToggle() { this.docShow(this.docView === 'critic' ? (this._docLeft || 'changes') : 'critic'); },
        talkNotes() { return o.strip?.notes?.() || []; },
        talkCount() { return this.criticRuns().length + this.talkNotes().length; },
        talkTip() {
          const r = this.criticRuns().length, n = this.talkNotes().length;
          const say = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
          return this.criticFlag() || ('Talk: ' + [r && say(r, 'critic run'), say(n, 'comment')].filter(Boolean).join(', '));
        },
        async talkSend() {
          const t = this.talkDraft.trim();
          if (!t || this.talkBusy || !o.strip?.note) return;
          this.talkBusy = true; this.talkErr = '';
          const err = await o.strip.note(t);
          if (err) this.talkErr = err; else this.talkDraft = '';
          this.talkBusy = false;
        },
        // Start a comment addressed to a heading of the talk page.
        talkReply(to) {
          const lead = 'Re ' + to + ': ';
          if (!this.talkDraft.startsWith(lead)) this.talkDraft = lead + this.talkDraft.replace(/^Re [^:\n]*: /, '');
          this.$nextTick(() => { const t = this.$refs.talkDraft; if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } });
        },
        // THE CRITIC'S RUNS, FLATTENED (owner, 2026-12-01): one page, nothing
        // folded, from four structures used the same way everywhere:
        //   heading    a run, "Critic, run N", with its verdict as a pill
        //   pill       a fact condensed to a word, its detail in the pill's
        //              tip: a peeve id (its name), an edit (its summary), how
        //              the session answered (why it was kept), and a count
        //              (changes, candidates). The critic's Clear line
        //              is its own say-so, not a check per peeve, so it
        //              stays in the report and gets no pill.
        //   quote      the words a finding quotes
        //   paragraph  the critic's point, the session's note
        // A finding is a line of pills, its quote, then its point. Report is
        // the one pill that shows rather than tips: it opens the report as it
        // came back under the run's heading, and closes it again.
        talkMount() {
          const host = this._root?.querySelector('[data-talk-page]');
          if (!host) return;
          const esc = window.esc, runs = this.criticRuns(), edits = this.c?.edits || [];
          const md = (x) => (window.marked?.parseInline ? window.marked.parseInline(String(x || '')) : esc(x));
          const plain = (x) => String(x || '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
          const name = (id) => peeves.get(id)?.name || '';
          const pill = (text, tip, cls = 'badge-ghost', at = '') => '<span class="badge badge-sm shrink-0 ' + cls + '"' + (tip ? ' data-title-tip="' + esc(tip) + '"' : '') + at + '>' + text + '</span>';
          const reply = (to) => '<button type="button" class="btn btn-ghost btn-xs ml-auto shrink-0 gap-1 font-normal text-base-content/60" data-talk-reply="'
            + esc(to) + '" data-title-tip="Comment on ' + esc(to) + '"><i class="ph ph-arrow-bend-up-left"></i>Reply</button>';
          const count = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
          host.innerHTML = runs.map((r, i) => {
            const v = VERDICT[r.verdict] || VERDICT.unknown, trips = r.trips || [], run = 'run ' + (i + 1);
            const verdict = r.verdict === 'pass' ? pill('<i class="ph ph-seal-check"></i>Pass', '', 'gap-1 badge-success badge-soft')
              : r.verdict === 'fail' ? pill(count(trips.filter((t) => t.edit !== 0).length, 'trip'), '', 'badge-ghost')
              : pill('No verdict', 'The run returned no verdict; its report is all there is', 'badge-warning badge-soft');
            const changes = r.changes || [], cands = r.candidates || [];
            const facts = [
              changes.length ? pill('<i class="ph ph-swap"></i>' + count(changes.length, 'change'), 'Before run ' + (i + 2) + ':\n'
                + changes.map((c) => '• ' + plain(c.from).slice(0, 60) + ' → ' + plain(c.to).slice(0, 60)).join('\n') + (r.reflow ? '\n' + count(r.reflow, 'block') + ' rewrapped' : ''), 'gap-1 badge-ghost') : '',
              cands.length ? pill('<i class="ph ph-lightbulb"></i>' + count(cands.length, 'candidate'), cands.map((x) => '• ' + plain(x)).join('\n'), 'gap-1 badge-ghost') : '',
              r.report ? '<button type="button" class="badge badge-sm shrink-0 gap-1 badge-ghost cursor-pointer" data-talk-report="' + i + '"><i class="ph ph-file-text"></i>Report</button>' : '',
            ].join('');
            const finding = (t, j) => {
              const e = Number.isInteger(t.edit) && t.edit > 0 ? edits[t.edit - 1] : null;
              const on = t.edit === 0 ? 'outside' : Number.isInteger(t.edit) ? 'E' + t.edit : '';
              const to = run + ', ' + t.peeve + (t.edit === 0 ? ' outside the edits' : on ? ' on edit ' + t.edit : '');
              return '<div class="flex flex-col gap-1" data-talk-trip="' + i + '.' + j + '">'
                + '<div class="flex items-start gap-1.5"><div class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">'
                + pill('<span class="font-mono text-xs opacity-70">' + esc(t.peeve) + '</span>' + esc(name(t.peeve)), 'Peeve ' + t.peeve + (name(t.peeve) ? ': ' + name(t.peeve) : ''), 'gap-1.5 badge-ghost font-semibold')
                + (on ? pill(on, t.edit === 0 ? 'Outside every edit of the call' : 'Edit ' + t.edit + (e ? ': ' + plain(this.docSummary(e)).slice(0, 160) : ''), 'font-mono badge-outline') : '')
                + (t.answer === 'kept' ? pill('<i class="ph ph-hand-palm"></i>Kept', 'Kept as written: ' + plain(t.why), 'gap-1 ' + KEPT_TONE)
                  : t.answer === 'changed' ? pill('Changed', 'Changed before run ' + (i + 2), 'badge-ghost text-base-content/60') : '')
                + (t.misquoted ? pill('Misquoted', 'The quoted words are not in the text this run read', 'badge-warning badge-soft') : '')
                + '</div>' + reply(to) + '</div>'
                + (t.quote ? '<blockquote class="border-l-2 border-base-300 pl-2 text-base-content/80">' + md(t.quote) + '</blockquote>' : '')
                + (t.clause ? '<p>' + md(t.clause) + '</p>' : '') + '</div>';
            };
            const outside = (r.preexisting || []).map((x) => finding({ peeve: x.peeve, edit: 0, clause: x.text }, 'p')).join('');
            const report = r.report ? '<div hidden data-talk-report-body="' + i + '" class="rounded bg-base-200/60 px-2 py-1.5 flex flex-col gap-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:text-xs">'
              + (window.marked?.parse ? window.marked.parse(String(r.report)) : '<pre class="whitespace-pre-wrap">' + esc(r.report) + '</pre>') + '</div>' : '';
            return '<section class="flex flex-col gap-2.5 text-sm leading-relaxed" data-talk-run="' + i + '">'
              + '<h3 class="flex items-start gap-1.5 border-b border-base-300 pb-1"><span class="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"><span class="text-base font-semibold">Critic, run ' + (i + 1) + '</span>'
              + verdict + facts + '</span>' + reply(run) + '</h3>' + report
              + (r.note ? '<p><span class="font-semibold">The session:</span> ' + md(r.note) + '</p>' : '')
              + trips.map(finding).join('') + outside + '</section>';
          }).join('');
          if (!host._wired) {
            host._wired = true;
            host.addEventListener('click', (e) => {
              const b = e.target.closest?.('[data-talk-reply]'), rep = e.target.closest?.('[data-talk-report]');
              if (b) { e.preventDefault(); this.talkReply(b.dataset.talkReply); }
              if (rep) {
                const body = host.querySelector('[data-talk-report-body="' + rep.dataset.talkReport + '"]');
                if (body) { body.hidden = !body.hidden; rep.classList.toggle('badge-primary', !body.hidden); rep.classList.toggle('badge-ghost', body.hidden); }
              }
            });
          }
        },
        // md-diff's controls slot, found once.
        docControlsEl(from) {
          return ctl || (ctl = from?.closest('[data-doc-edits]')?.querySelector('[data-doc-controls]')
                               || this._root?.querySelector('[data-doc-controls]') || null);
        },
        criticRuns() { const r = this.c?.review?.runs; return Array.isArray(r) ? r : []; },
        // What the Critic switch marks, said as the mark's tip: findings the
        // session kept, quotes not in the text the run read, and a last run
        // that did not pass. Empty when none.
        criticFlag() {
          const runs = this.criticRuns();
          if (!runs.length) return '';
          const count = (f) => runs.reduce((n, r) => n + (r.trips || []).filter(f).length, 0);
          const kept = count((t) => t.answer === 'kept'), mis = count((t) => t.misquoted);
          return [kept ? kept + (kept === 1 ? ' finding' : ' findings') + ' kept as written' : '',
                  mis ? mis + (mis === 1 ? ' quote' : ' quotes') + ' not in the text the run read' : '',
                  runs.at(-1).verdict !== 'pass' ? 'the last run did not pass' : ''].filter(Boolean).join('; ');
        },
        criticTitle(r) {
          const n = (r?.trips || []).filter((t) => t.edit !== 0).length;
          return r?.verdict === 'fail' ? n + (n === 1 ? ' trip' : ' trips') : VERDICT[r?.verdict]?.word || '';
        },
        async criticPeeves() {
          PEEVES.p ||= (async () => {
            if (!window.Csv && window.gh?.load) await window.gh.load('kits/csv.js').catch(() => {});
            let ref = 'main';
            try { ref = window.GH?.refFor?.(HUB) || 'main'; } catch {}
            const text = (await new window.GH({ token: window.TOKEN, repo: HUB, ref }).get(PEEVES_CSV)).text;
            return new Map(window.Csv.rows(text).map((r) => [r.id, r]));
          })().catch(() => { PEEVES.p = null; return new Map(); });
          return PEEVES.p;
        },
        // The two faces of the Critic view: By edit, each of the call's edits
        // with the trips on it in run order and the change that answered
        // each, and By run, the runs as the critic returned them.
        criticShowBy(v) {
          if (this.criticBy === v) return;
          this.criticBy = v;
          this.$nextTick(() => this.criticMount());
        },
        async criticMount() {
          if (this.docView !== 'critic' || !this.criticRuns().length) return;
          const load = (k) => window.gh?.load ? window.gh.load(k).catch(() => {}) : Promise.resolve();
          if (!window.swipeDeck) await load('kits/swipe-deck.js');
          if (!window.linkedSwiper) await load('kits/linked-swiper.js');
          if (!window.mdDiff) load('kits/md-diff.js');
          peeves = await this.criticPeeves();
          if (this.viewsHosted) return this.talkMount();
          if (!window.linkedSwiper || this.docView !== 'critic') return;
          if (this.criticBy === 'edit') this.criticMountThreads(); else this.criticMountRuns();
        },
        criticMountRuns() {
          const root = this._root?.querySelector('[data-review-root]');
          if (!root) return;
          if (rsw) { rsw.mount(); return; }
          const list = root.querySelector('[data-review-list]'), card = root.querySelector('[data-review-card]');
          list.innerHTML = this.criticRows();
          const runs = () => this.criticRuns();
          rsw = window.linkedSwiper.attach({
            // Stacked, the list is held lower than the kit's 38vh, as the Map's
            // Peeves tab holds its own: the call's head shares the window.
            root, list, detail: card, key: 'run', noun: 'run', tightBelow: 0, listMax: 'max-h-[min(26dvh,13rem)]',
            ids: () => runs().map((_, i) => i),
            sel: () => this._criticSel ?? 0,
            // The head row: the run and its verdict, the arrows, and the
            // switch between the run's findings and its report, in the same
            // place on every card. A run with no verdict has only its report.
            head: ({ i, n, tight }) => window.linkedSwiper.head({ code: 'Run ' + (i + 1), title: this.criticTitle(runs()[i]) }, i, n, 'run', { tight })
              + (runs()[i]?.verdict === 'unknown' ? '' : '<div class="join ml-1 flex-none" role="radiogroup" aria-label="Show the run">'
                + ['findings', 'report'].map((f) => '<button type="button" role="radio" class="join-item btn btn-xs '
                  + ((this._criticFace || 'findings') === f ? 'btn-primary' : 'btn-ghost border-base-300') + '" aria-checked="' + ((this._criticFace || 'findings') === f)
                  + '" data-run-show="' + f + '">' + (f === 'findings' ? 'Findings' : 'Report') + '</button>').join('') + '</div>'),
            body: (i, el) => { this.criticFill(+i, el); },
            onPick: (i) => { this._criticSel = +i; },
          });
          // One face for every card, so a swipe keeps the reader on the same one.
          card.addEventListener('click', (e) => {
            const b = e.target.closest?.('[data-run-show]');
            if (!b) return;
            this._criticFace = b.dataset.runShow;
            for (const x of card.querySelectorAll('[data-run-card]')) this.criticFace(x);
            rsw?.paint();
          });
        },
        // A row per run: its verdict, its number, and the peeves it tripped,
        // a kept one in the warning hue and one outside the edits faint; then
        // how many changes followed it.
        criticRows() {
          const esc = window.esc;
          return this.criticRuns().map((r, i) => {
            const v = VERDICT[r.verdict] || VERDICT.unknown, trips = r.trips || [], ch = (r.changes || []).length;
            const inside = trips.filter((t) => t.edit !== 0);
            const what = (inside.length ? '' : '<span class="' + (r.verdict === 'pass' ? v.tone : '') + '">' + esc(v.word) + '</span>')
              + this.criticPills(trips);
            return '<div data-run="' + i + '" role="option" tabindex="-1" class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-3 py-1.5 last:border-0 hover:bg-base-200/60 aria-selected:bg-primary/10">'
              + '<i class="ph ' + v.icon + ' shrink-0 text-base ' + v.tone + '" aria-label="' + esc(r.verdict) + '" data-run-verdict="' + esc(r.verdict) + '"></i>'
              + '<span class="shrink-0 font-mono text-xs tabular-nums text-base-content/60">' + (i + 1) + '</span>'
              + '<span class="min-w-0 flex-1 flex flex-wrap items-center gap-1 text-sm">' + what + '</span>'
              + (ch ? '<span class="shrink-0 flex items-center gap-0.5 text-xs tabular-nums text-base-content/60" data-title-tip="'
                + ch + (ch === 1 ? ' change' : ' changes') + ' before run ' + (i + 2) + '"><i class="ph ph-swap"></i>' + ch + '</span>' : '')
              + '</div>';
          }).join('');
        },
        // Trips as pills of their peeve ids, named by their tips: a kept one
        // in the warning hue, and one outside every edit faint.
        criticPills(trips) {
          const esc = window.esc;
          return trips.map((t) => '<span class="badge badge-sm font-mono ' + (t.answer === 'kept' ? KEPT_TONE : 'badge-ghost') + (t.edit === 0 ? ' opacity-50' : '') + '" data-run-peeve="' + esc(t.peeve) + '"'
            + ' data-title-tip="' + esc(peeves.get(t.peeve)?.name || t.peeve) + (t.answer === 'kept' ? ', kept as written' : '') + (t.edit === 0 ? ', outside the edits' : '') + '">'
            + esc(t.peeve) + '</span>').join('');
        },
        // One trip as a card draws it: one line of items (how the session
        // answered it, the id, the peeve's name linked to its entry, the edit
        // it was tagged with, where, and a mark for a quote not in the text),
        // the words it quotes, the critic's clause, and why it was kept where
        // it was. o.after names the run its change came before; o.inferred and
        // o.para mark a place worked out from the quote.
        criticTrip(t, j, o = {}) {
          const esc = window.esc;
          const md = (s) => (window.marked?.parseInline ? window.marked.parseInline(String(s || '')) : esc(s));
          const name = peeves.get(t.peeve)?.name || '';
          const href = peeveHref(t.peeve);
          // A change made in answer is the ordinary case, a small mark; a
          // finding kept as written is the one that differs, so it is named.
          const answer = t.answer === 'kept'
            ? '<span class="badge badge-sm gap-1 ' + KEPT_TONE + '" data-trip-answer="kept"><i class="ph ph-hand-palm"></i>Kept</span>'
            : t.answer === 'changed' ? '<i class="ph ph-swap self-center text-base-content/50" data-trip-answer="changed" data-title-tip="Changed before run ' + o.after + '" aria-label="Changed"></i>' : '';
          const tag = t.edit === 0 ? 'outside' : Number.isInteger(t.edit) ? 'E' + t.edit : '';
          return '<div class="flex flex-col gap-1 border-l-2 pl-2.5 ' + (t.answer === 'kept' ? 'border-warning' : 'border-base-300') + '" data-run-trip="' + j + '">'
            + '<div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">' + answer
            + '<span class="badge badge-sm font-mono badge-ghost">' + esc(t.peeve) + '</span>'
            + (name ? '<a class="link link-hover font-semibold" target="_blank" rel="noopener" href="' + esc(href) + '" data-trip-name>' + esc(name) + '</a>' : '')
            + (tag && o.tag !== false ? '<span class="font-mono text-xs text-base-content/60" data-trip-edit data-title-tip="'
              + (t.edit === 0 ? 'Outside every edit' : 'Tagged with the run\'s edit ' + t.edit) + '">' + tag + '</span>' : '')
            + (o.para != null ? '<span class="font-mono text-xs text-base-content/60" data-trip-para>¶' + (o.para + 1) + '</span>' : '')
            + (t.where ? '<span class="text-base-content/60">' + esc(t.where) + '</span>' : '')
            + (o.lost ? '<i class="ph ph-question self-center text-base-content/50" data-trip-lost data-title-tip="' + esc(o.lost) + '" aria-label="' + esc(o.lost) + '"></i>' : '')
            + (o.inferred ? '<i class="ph ph-path self-center text-base-content/50" data-trip-inferred data-title-tip="Placed by inference from its quote" aria-label="Placed by inference"></i>' : '')
            + (t.misquoted ? '<span class="badge badge-sm gap-1 border-0 bg-warning/30 text-warning-content" data-trip-misquoted data-title-tip="The quoted words are not in the text this run read"><i class="ph ph-quotes"></i>Misquoted</span>' : '')
            + '</div>'
            + (t.quote ? '<blockquote class="rounded bg-base-200/70 px-2 py-1" data-trip-quote>' + md(t.quote) + '</blockquote>' : '')
            + (t.clause ? '<p>' + md(t.clause) + '</p>' : '')
            + (t.answer === 'kept' ? '<p class="flex gap-1.5 rounded bg-warning/20 px-2 py-1" data-trip-why><i class="ph ph-hand-palm mt-1 shrink-0"></i><span>' + md(t.why) + '</span></p>' : '')
            + '</div>';
        },
        // A change's place, which md-diff fills with its inline reading.
        criticChange(i, k) {
          const esc = window.esc, ch = (this.criticRuns()[i]?.changes || [])[k] || {};
          return '<div class="rounded border border-base-300 px-2 py-1" data-run-change="' + k + '" data-change="' + i + '.' + k + '">'
            + (ch.from ? '<del>' + esc(ch.from) + '</del> ' : '') + (ch.to ? '<ins>' + esc(ch.to) + '</ins>' : '') + '</div>';
        },
        // A run's card. Its findings face: each trip (criticTrip); the
        // session's note; what changed before the next run, each change drawn
        // inline as md-diff reads one, and how many blocks were only
        // rewrapped; its candidates and the trips it found outside the edit.
        // The critic's Clear line is its own say-so, not a check per peeve,
        // so it shows only in the report. Its other face is the report as it came
        // back, which a run with no verdict shows alone, having no findings.
        criticCard(r, i) {
          const esc = window.esc;
          const md = (s) => (window.marked?.parseInline ? window.marked.parseInline(String(s || '')) : esc(s));
          const name = (id) => peeves.get(id)?.name || '';
          const head = (t, icon) => '<h3 class="flex items-center gap-1.5 text-xs font-semibold text-base-content/60"><i class="ph ' + icon + '"></i>' + t + '</h3>';
          const sec = (t, icon, body) => body ? '<section class="flex flex-col gap-2">' + head(t, icon) + body + '</section>' : '';
          const trips = (r.trips || []).map((t, j) => this.criticTrip(t, j, { after: i + 2 })).join('');
          const reflow = r.reflow ? '<p class="flex items-center gap-1.5 text-base-content/60" data-run-reflow><i class="ph ph-text-align-left"></i>'
            + r.reflow + (r.reflow === 1 ? ' block' : ' blocks') + ' rewrapped</p>' : '';
          const changes = (r.changes || []).map((_, k) => this.criticChange(i, k)).join('') + reflow;
          const cands = (r.candidates || []).length ? '<ul class="list-disc pl-5">' + r.candidates.map((x) => '<li>' + md(x) + '</li>').join('') + '</ul>' : '';
          const outside = (r.preexisting || []).map((x) => '<p class="text-base-content/70"><span class="badge badge-sm font-mono badge-ghost mr-1.5">' + esc(x.peeve) + '</span>' + md(x.text) + '</p>').join('');
          const note = r.note ? '<p class="flex gap-1.5" data-run-note><i class="ph ph-chat-text mt-1 shrink-0 text-base-content/60"></i><span>' + md(r.note) + '</span></p>' : '';
          const report = window.marked?.parse ? window.marked.parse(String(r.report || '')) : '<pre class="whitespace-pre-wrap">' + esc(r.report) + '</pre>';
          return '<div class="text-sm leading-relaxed" data-run-card="' + i + '" data-run-of="' + esc(r.verdict) + '">'
            + '<div class="flex flex-col gap-4" data-run-face="findings">'
            + (trips ? '<section class="flex flex-col gap-3">' + trips + '</section>' : '') + note
            + sec('Changed before run ' + (i + 2), 'ph-swap', changes)
            + sec('Candidates', 'ph-lightbulb', cands)
            + sec('Outside the edit', 'ph-arrows-out-line-horizontal', outside) + '</div>'
            + '<div class="flex flex-col gap-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:text-xs" data-run-face="report">' + note + report + '</div>'
            + '</div>';
        },
        // Which face a card shows: the reader's pick, or its report alone
        // for a run with no verdict.
        criticFace(card) {
          const f = card.dataset.runOf === 'unknown' ? 'report' : this._criticFace || 'findings';
          for (const x of card.querySelectorAll('[data-run-face]')) x.hidden = x.dataset.runFace !== f;
        },
        criticFill(i, el) {
          const r = this.criticRuns()[i];
          if (!r) return;
          el.innerHTML = this.criticCard(r, i);
          this.criticFace(el.firstElementChild);
          this.criticDiffs(el);
        },
        // Each change in el as md-diff's inline reading of it, once the kit is here.
        criticDiffs(el) {
          for (const slot of el.querySelectorAll('[data-change]')) {
            const [i, k] = slot.dataset.change.split('.').map(Number);
            const ch = (this.criticRuns()[i]?.changes || [])[k];
            if (!ch) continue;
            const draw = () => window.mdDiff?.inline?.(ch.from, ch.to)?.then((n) => { if (n && slot.isConnected) slot.replaceChildren(n); }).catch(() => {});
            if (window.mdDiff) draw(); else window.gh?.load?.('kits/md-diff.js').then(draw).catch(() => {});
          }
        },
        // ── By edit: each edit's thread ─────────────────────────────────────
        // The trips placed on each of the call's edits (criticPlace), in run
        // order, each followed by the change that answered it, set after the
        // last trip it answers; the thread ends on the last run's verdict. The
        // trips outside every edit, or that could not be placed, are a last
        // thread of their own.
        criticThreads() {
          if (threads && threadsOf === this.c) return threads;
          const items = criticPlace(this.c), edits = this.c?.edits || [];
          const list = edits.map((e, m) => ({ key: String(m + 1), m: m + 1, e, items: items.filter((x) => x.m === m + 1) }));
          const out = items.filter((x) => x.m === 0 || x.m == null);
          if (out.length) list.push({ key: 'out', m: 0, items: out });
          threads = list; threadsOf = this.c;
          return list;
        },
        criticThreadRows() {
          const esc = window.esc;
          return this.criticThreads().map((th) => {
            const trips = th.items.filter((x) => x.t).map((x) => x.t).concat(th.items.filter((x) => x.pre).map((x) => ({ peeve: x.pre.peeve, edit: 0 })));
            const label = th.m ? '<span class="inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-base-200 px-1 text-xs font-semibold tabular-nums">' + th.m + '</span>'
              : '<i class="ph ph-arrows-out-line-horizontal shrink-0 text-base text-base-content/60"></i>';
            return '<div data-thread="' + th.key + '" role="option" tabindex="-1" class="flex cursor-pointer items-start gap-2 border-b border-base-200 px-3 py-1.5 last:border-0 hover:bg-base-200/60 aria-selected:bg-primary/10">'
              + label
              + '<span class="min-w-0 flex-1 flex flex-col gap-1 text-sm">'
              + '<span class="line-clamp-2' + (th.m ? '' : ' text-base-content/70') + '">' + esc(th.m ? this.docSummary(th.e) : 'Outside the edits') + '</span>'
              + (trips.length ? '<span class="flex flex-wrap items-center gap-1">' + this.criticPeeveCounts(trips) + '</span>'
                : '<span class="text-success">No trips</span>')
              + '</span></div>';
          }).join('');
        },
        // An edit's trips as one pill per peeve, in the order first tripped,
        // with how many times when more than once; in the warning hue where
        // any was kept.
        criticPeeveCounts(trips) {
          const esc = window.esc, by = new Map();
          for (const t of trips) {
            const g = by.get(t.peeve) || { n: 0, kept: false };
            g.n++; g.kept ||= t.answer === 'kept';
            by.set(t.peeve, g);
          }
          return [...by].map(([id, g]) => '<span class="badge badge-sm gap-0.5 font-mono ' + (g.kept ? KEPT_TONE : 'badge-ghost') + '" data-run-peeve="' + esc(id) + '"'
            + ' data-title-tip="' + esc(peeves.get(id)?.name || id) + (g.n > 1 ? ', ' + g.n + ' trips' : '') + (g.kept ? ', kept as written' : '') + '">'
            + esc(id) + (g.n > 1 ? '<span class="opacity-60" data-peeve-count>×' + g.n + '</span>' : '') + '</span>').join('');
        },
        // A call recorded before the critic tagged its trips: every place in
        // its threads is inferred, so the card head says so once.
        criticInferred() { return this.criticRuns().every((r) => (r.trips || []).every((t) => t.edit === undefined)); },
        criticThreadCard(th) {
          const esc = window.esc, runs = this.criticRuns();
          const md = (s) => (window.marked?.parseInline ? window.marked.parseInline(String(s || '')) : esc(s));
          const multi = th.m && paras(th.e?.to).length > 1, whole = this.criticInferred();
          // Each change, after the last trip in the thread that it answers.
          const at = new Map();
          th.items.forEach((x, n) => x.ans.forEach((a) => at.set(a.i + '.' + a.k, { n, a, inferred: x.ansInferred })));
          const after = new Map();
          for (const v of at.values()) { if (!after.has(v.n)) after.set(v.n, []); after.get(v.n).push(v); }
          let html = '', run = -1;
          th.items.forEach((x, n) => {
            if (x.i !== run) {
              if (run >= 0) html += '</section>';
              run = x.i;
              const v = VERDICT[runs[x.i]?.verdict] || VERDICT.unknown;
              html += '<section class="flex flex-col gap-2" data-thread-run="' + x.i + '"><h3 class="flex items-center gap-1.5 text-xs font-semibold text-base-content/60">'
                + '<i class="ph ' + v.icon + ' ' + v.tone + '"></i>Run ' + (x.i + 1) + '</h3>';
            }
            html += x.pre
              ? '<div class="flex flex-col gap-1 border-l-2 border-base-300 pl-2.5" data-thread-pre><div class="flex flex-wrap items-baseline gap-x-2"><span class="badge badge-sm font-mono badge-ghost">'
                + esc(x.pre.peeve) + '</span><a class="link link-hover font-semibold" target="_blank" rel="noopener" href="' + esc(peeveHref(x.pre.peeve)) + '">' + esc(peeves.get(x.pre.peeve)?.name || '') + '</a></div><p>' + md(x.pre.text) + '</p></div>'
              : this.criticTrip(x.t, x.j, { after: x.i + 2, tag: !th.m, inferred: x.inferred && !x.unplaced && !whole, para: multi && x.p >= 0 ? x.p : null,
                lost: x.unplaced ? 'Not placed: its quote is in no change and in no edit\'s text' : x.dropped ? 'On an edit the call no longer carries' : '' });
            for (const v of after.get(n) || []) {
              html += '<div class="flex flex-col gap-1" data-thread-change="' + v.a.i + '.' + v.a.k + '">'
                + '<p class="flex items-center gap-1.5 text-xs font-semibold text-base-content/60"><i class="ph ph-swap"></i>Changed before run ' + (v.a.i + 2)
                + (v.inferred && !whole ? '<i class="ph ph-path font-normal" data-change-inferred data-title-tip="Taken to answer it by inference: this change rewrote the quoted words" aria-label="Answered by inference"></i>' : '')
                + '</p>' + this.criticChange(v.a.i, v.a.k) + '</div>';
            }
          });
          if (run >= 0) html += '</section>';
          const last = runs.length - 1, v = VERDICT[runs[last]?.verdict] || VERDICT.unknown;
          html += '<p class="flex items-center gap-1.5 text-xs font-semibold text-base-content/60" data-thread-end><i class="ph ' + v.icon + ' ' + v.tone + '"></i>Run ' + (last + 1)
            + (v.word ? ' · <span class="' + v.tone + '">' + esc(v.word) + '</span>' : '') + '</p>';
          return '<div class="flex flex-col gap-4 text-sm leading-relaxed" data-thread-card="' + th.key + '">' + html + '</div>';
        },
        criticMountThreads() {
          const root = this._root?.querySelector('[data-thread-root]');
          if (!root) return;
          if (tsw) { tsw.mount(); return; }
          const list = root.querySelector('[data-thread-list]'), card = root.querySelector('[data-thread-card-host]');
          const threads = this.criticThreads();
          list.innerHTML = this.criticThreadRows();
          // The thread the call was on: the edit selected, or in view, in
          // the document, else the first with trips.
          const here = this.docSel >= 0 ? this.docSel + 1 : this.docActive >= 0 ? this.docActive + 1 : 0;
          this._threadSel ??= String(here || threads.find((t) => t.items.length)?.key || threads[0]?.key || '1');
          tsw = window.linkedSwiper.attach({
            root, list, detail: card, key: 'thread', noun: 'edit', tightBelow: 0, listMax: 'max-h-[min(26dvh,13rem)]',
            ids: () => this.criticThreads().map((t) => t.key),
            sel: () => this._threadSel,
            head: ({ i, n, tight }) => {
              const th = this.criticThreads()[i];
              return window.linkedSwiper.head(th?.m ? { code: 'E' + th.m, title: this.docSummary(th.e) } : { title: 'Outside the edits' }, i, n, 'edit', { tight })
                + (this.criticInferred() ? '<span class="badge badge-sm badge-ghost ml-1 flex-none gap-1" data-thread-inferred'
                  + ' data-title-tip="Recorded before the critic tagged its trips: each is placed by its quote, traced through the changes to a paragraph of the edit"><i class="ph ph-path"></i><span class="max-sm:hidden">Inferred</span></span>' : '');
            },
            body: (key, el) => {
              const th = this.criticThreads().find((t) => t.key === String(key));
              if (!th) return;
              el.innerHTML = this.criticThreadCard(th);
              this.criticDiffs(el);
            },
            onPick: (key) => { this._threadSel = String(key); },
          });
        },
        async drawDoc() {
          const host = dh;
          if (!host || !this.doc.ready || host._drawn) return;
          host._drawn = true;
          const A = window.CallAnswer, edits = this.docEdits;
          if (host._cm) { host._cm.destroy(); host._cm = null; host.replaceChildren(); }
          // DIFF is the whole file as one unified diff with every edit in it,
          // its unchanged stretches folded behind bars that open on a tap: the
          // glance that Changes, going edit by edit, does not give (owner,
          // 2026-11-03). kits/cm6-merge.js draws it, as the file deck's Diff
          // tab does. A view chosen while it loads wins over it.
          if (this.docView === 'diff') {
            dmap = []; dhandle = null;
            // md-diff's containers from the view before are cleared first,
            // or the diff lands under them, out of sight.
            host.replaceChildren();
            try {
              if (!window.cm6Merge) await window.gh.load('kits/cm6-merge.js');
              const h = await window.cm6Merge.unified(host, { original: this.doc.base, doc: A.stage(this.doc.base, edits).text, language: 'md' });
              if (this.docView === 'diff' && dh === host && host._drawn) host._cm = h; else h.destroy();
            } catch (e) { this.doc.err = 'Could not draw the diff: ' + (e?.message || e); }
            return;
          }
          // OLD AND NEW are the whole file as it stands and with every edit
          // in it, drawn as md-diff draws an unchanged document; CHANGES is
          // the file with each edit as a container to decide.
          if (this.docView !== 'changes') {
            const md = this.docView === 'old' ? this.doc.base : A.stage(this.doc.base, edits).text;
            dmap = []; dhandle = null;
            try { await window.mdDiff.render(host, md, md, { strip: false, rows: this.docRows }); this.docLinks(host); }
            catch (e) { this.doc.err = 'Could not draw the document: ' + (e?.message || e); }
            return;
          }
          // An edit's background and proposal marks, a book and a bulb, are
          // kits/call-marks.js's, which docPaint draws.
          if (!window.CallMarks && window.gh?.load) await window.gh.load('kits/call-marks.js').catch(() => {});
          const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
          const has = (big, small) => !!flat(small) && flat(big).includes(flat(small));
          // Either way round: a block-sized edit holds its change, and a
          // section-sized edit is drawn by md-diff as several changes, each
          // inside the edit's text, all answered by the one decision.
          const editOf = (chg) => edits.findIndex((e, i) => this.doc.status[i] === 'staged'
            && (has(chg.new, e.to) || has(chg.old, e.from) || has(e.to, chg.new) || has(e.from, chg.old)));
          dmap = [];
          try {
            // md-diff's jump and layout controls go in the head, so the
            // document has one sticky band rather than two stacked.
            // md-diff appends its controls to what it is given, and draws can
            // overlap: each draw gets a box of its own and replaces the slot's
            // contents when it finishes, so the slot never holds two.
            const slot = this.docControlsEl(host);
            const controls = slot ? document.createElement('div') : undefined;
            if (controls) controls.className = 'contents';
            dhandle = await window.mdDiff.render(host, this.doc.base, A.stage(this.doc.base, edits).text, { controls, group: true, rows: this.docRows,
              // The address a copied change carries (md-diff's envelope).
              addr: this.docFile ? { repo: this.docFile.repo, ref: this.docFile.branch || this.docFile.ref, path: this.docFile.path, base: this.c?.base || 'main' } : {},
              actions: (chg, k) => {
                const i = editOf(chg);
                dmap[k] = i;
                return i < 0 || this.doc.filed ? [] : [
                  { label: 'Keep', icon: 'ph-check', title: 'Keep this edit', run: () => this.docDecide(i, 'confirmed') },
                  { label: 'Discard', icon: 'ph-x', title: 'Discard this edit', run: () => this.docDecide(i, 'discarded') },
                  ...(A.listOf(this.c) ? [] : [{ label: 'Reword', icon: 'ph-pencil-simple', title: 'Change the wording this edit puts in', run: () => this.docRewordOpen(i, k) }]),
                  { label: 'Note', icon: 'ph-chat-circle-text', title: 'A note on this edit', run: () => this.docNoteOpen(i, k) },
                ];
              },
            });
            if (slot) slot.replaceChildren(controls);
            this.docLinks(host);
          } catch (e) { this.doc.err = 'Could not draw the document: ' + (e?.message || e); }
          this.docSel = -1;
          this.docPaint();
          // The edit md-diff has selected, by a tap on its container, the
          // keys, or a row of the list (docJump), so its row and its mark say so.
          dhandle?.onMove?.(({ at }) => {
            const i = at >= 0 ? (dmap[at] ?? -1) : -1;
            if (i !== this.docSel) { this.docSel = i; this.docPaint(); }
          });
        },
        // Each edit's decision stays on its container, as a mark at its top
        // right, whether or not the container is selected. Every container
        // names its edit; an edit md-diff draws as several says which of them
        // this is ("Edit 4 · 2 of 2"), and only the first carries its reason
        // as a title-tip.
        docPaint() {
          const host = dh;
          if (!host) return;
          const named = new Map(), count = new Map();
          dmap.forEach((i) => { if (i >= 0) count.set(i, (count.get(i) || 0) + 1); });
          dmap.forEach((i, k) => {
            const box = host.querySelector('[data-md-diff-change="' + k + '"]');
            if (!box || i < 0) return;
            let m = box.querySelector(':scope > [data-doc-mark]');
            // In the place of md-diff's own index, as the Docs tab does, clear
            // of the reading tabs at the top right.
            if (!m) { m = document.createElement('span'); m.dataset.docMark = ''; box.append(m); box.querySelector('.md-diff-idx')?.classList.add('hidden'); }
            // Room above the container for its label, which sits on its top
            // edge, when a row of the list scrolls the edit to the top.
            box.classList.add('scroll-mt-5');
            const d = this.doc.dec[i];
            m.dataset.docEdit = String(i + 1);
            m.dataset.decision = d;
            const nth = (named.get(i) || 0) + 1, of = count.get(i) || 1, first = nth === 1, word = d === 'confirmed' ? 'kept' : d === 'amended' ? 'reworded' : d === 'discarded' ? 'discarded' : '';
            named.set(i, nth);
            // THE LABEL IS THE TWIN OF THE READING TABS AT THE RIGHT (owner,
            // 2026-11-12): on the same line (-top-2, as md-diff's pill) and of
            // the same 20px height, which badge-sm fixes and md-diff's pill
            // reaches by its padding. Its ground is opaque, the primary tint
            // mixed into the page colour, so the container's outline does
            // not show through it. With no second pill nested in it, its
            // text is a size up from the tabs'.
            m.className = 'badge badge-sm absolute -top-2 left-1 z-10 gap-1 text-[13px] leading-none ' + (d === 'confirmed' || d === 'amended' ? 'badge-success' : d === 'discarded' ? 'badge-error' : this.docSel === i ? 'border-[var(--color-primary)] bg-base-100 text-primary' : 'border-transparent bg-[color-mix(in_oklab,var(--color-primary)_15%,var(--color-base-100))] text-primary')
;
            m.textContent = 'Edit ' + (i + 1) + (of > 1 ? ' · ' + nth + ' of ' + of : '') + (word ? ' · ' + word : '');
            const keep = box.querySelector('.md-diff-actions [aria-label="Keep"]'), drop = box.querySelector('.md-diff-actions [aria-label="Discard"]');
            const reword = box.querySelector('.md-diff-actions [aria-label="Reword"]');
            keep?.classList.add('text-success'); drop?.classList.add('text-error');
            reword?.classList.toggle('!bg-success/20', d === 'amended');
            keep?.classList.toggle('!bg-success/20', d === 'confirmed');
            drop?.classList.toggle('!bg-error/20', d === 'discarded');
            const e = this.c.edits?.[i] || {};
            // BACKGROUND, a book on the edit's name opening its text; the
            // proposal is the edit's row in the list, under a bulb (owner,
            // 2026-11-07). An edit without a background keeps its why as the tip.
            if (first && e.background) {
              delete m.dataset.titleTip;
              m.insertAdjacentHTML('beforeend', '<span class="mx-0.5 h-3 w-px bg-current opacity-25"></span>');
              for (const k of ['background']) {
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset.docTip = k;
                b.setAttribute('aria-label', k === 'background' ? 'Background' : 'Proposal');
                b.className = 'inline-grid place-items-center opacity-60 hover:opacity-100';
                b.innerHTML = window.CallMarks?.svg(k, { size: 15 }) || '';
                b.addEventListener('click', (ev) => { ev.stopPropagation(); this.docTipOpen(i, k, box); });
                // A mouse opens the tip by hovering; leaving the mark, or the
                // tip after crossing to it, closes it.
                b.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') this.docTipOpen(i, k, box, true); });
                b.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') this.docTipLeave(box); });
                m.append(b);
              }
            } else if (first && e.why) m.dataset.titleTip = e.why; else delete m.dataset.titleTip;
          });
        },
        // An edit's background or proposal: the text alone in a tip under its
        // name, the book or bulb tapped being its label. Nothing in it is
        // tappable, so it is a title-tip by the house rule: no ✕, and a tap on
        // it, a tap elsewhere, Escape or a second tap on its mark closes it.
        // The text may carry **bold** and `code`; a date stays on one line.
        docTipLeave(box) {
          const p = box.querySelector(':scope > [data-doc-tip-panel]');
          if (!p?._hover) return;
          clearTimeout(p._fade);
          p._fade = setTimeout(() => { if (!p.matches(':hover')) p._close(); }, 220);
        },
        async docTipOpen(i, k, box, hover = false) {
          const open = box.querySelector(':scope > [data-doc-tip-panel]');
          if (hover && open?.dataset.docTipPanel === k) { clearTimeout(open._fade); return; }
          open?._close?.();
          // A tap on the mark of the tip on screen closes it; a hover opened it.
          if (!hover && open?.dataset.docTipPanel === k && !open._hover) return;
          const text = this.c.edits?.[i]?.[k];
          if (!text) return;
          if (window.gh?.load && !window.PanelTip) await window.gh.load('kits/panel-tip.js').catch(() => {});
          const p = document.createElement('div');
          p.dataset.docTipPanel = k;
          p.className = 'absolute left-1 top-3 z-30 w-72 max-w-[calc(100%-0.5rem)] cursor-default rounded-lg border border-base-300 bg-base-100 px-2.5 py-2 text-[13px] leading-snug shadow-md';
          p.innerHTML = '<p>' + tipText(text) + '</p>';
          p._hover = hover;
          box.append(p);
          let w = null;
          p._close = () => { clearTimeout(p._fade); w?.detach?.(); p.remove(); };
          p.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') this.docTipLeave(box); });
          p.addEventListener('click', (ev) => { ev.stopPropagation(); p._close(); });
          if (window.PanelTip) w = window.PanelTip.wire(p, { onClose: p._close, except: ['[data-doc-tip]'], stale: 'geometry' });
        },
        // THE SESSION'S BRIEF, from the icon at the end of a documentation
        // call's head (briefTip): under the icon, its right edge on the
        // icon's, fixed to the window since the head clips what overflows it.
        // Opened by a hover where the pointer can hover, after the house
        // 140ms, and pinned by a tap, which on a phone is every opening; a
        // hover-opened one closes 220ms after the pointer leaves both.
        briefHtml() { return this.c?.brief ? tipText(this.c.brief) : ''; },
        callFileHref() {
          return this.repo && this.path ? window.RepoAddress?.github?.blob?.(this.repo, this.ref || 'main', this.path) || '' : '';
        },
        async briefShow(el, pinned) {
          if (!this.c?.brief || !el) return;
          if (!this._briefWire) {
            if (window.gh?.load && !window.PanelTip) await window.gh.load('kits/panel-tip.js').catch(() => {});
            // 'geometry': a scroll, a resize or a blur closes it, and the
            // pointer's leaving is briefLeave's, which spares a pinned one.
            if (window.PanelTip && this.$refs.briefTip)
              this._briefWire = window.PanelTip.wire(this.$refs.briefTip, { onClose: () => this.briefShut(), except: ['[data-doc-brief]'],
                                                                           stale: 'geometry', label: 'brief' });
          }
          if (!window.PanelTip) return;
          // Right-aligned to the button, under it where it fits, else on the
          // roomier side (PanelTip.place).
          const at = (t) => { const p = window.PanelTip.place(el, t, { width: 360, align: 'end', gutter: 8, gap: 6 });
            return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight }; };
          this.briefClose = window.PanelTip.closeHTML(pinned);
          this.briefAt = { pinned, ...at(null) };
          this.$nextTick(() => {
            const t = this.$refs.briefTip;
            if (t && this.briefAt && el.isConnected) Object.assign(this.briefAt, at(t));
          });
        },
        briefToggle(el) {
          clearTimeout(this._briefT);
          if (this.briefAt?.pinned) return this.briefShut();
          this.briefShow(el, true);
        },
        briefHover(el) {
          if (!matchMedia('(hover: hover) and (pointer: fine)').matches || this.briefAt?.pinned) return;
          clearTimeout(this._briefT);
          this._briefT = setTimeout(() => this.briefShow(el, false), 140);
        },
        briefLeave() {
          clearTimeout(this._briefT);
          if (!this.briefAt || this.briefAt.pinned) return;
          this._briefT = setTimeout(() => this.briefShut(), 220);
        },
        briefShut() {
          clearTimeout(this._briefT);
          if (this.briefAt) this.briefAt = null;
        },
        // A NOTE IS THE CONTAINER'S LAST LINE, typed in place under a dashed
        // rule, so the document below does not jump and a note stays beside
        // the edit it is about. Left empty, the line goes when it loses focus.
        docNoteOpen(i, k) {
          const box = dh?.querySelector('[data-md-diff-change="' + k + '"]');
          if (!box || this.done) return;
          let inp = box.querySelector('[data-doc-note]');
          if (!inp) {
            const line = document.createElement('div');
            line.dataset.docNoteLine = '';
            line.className = 'mt-2 -mx-2 -mb-1 flex items-start gap-2 rounded-b-[4px] border-t border-dashed border-base-300 bg-base-200/40 px-2 py-1.5';
            line.innerHTML = '<i class="ph ph-chat-circle-text mt-1 text-[14px] text-base-content/50"></i>';
            inp = document.createElement('textarea');
            inp.rows = 1;
            inp.dataset.docNote = String(i + 1);
            inp.className = 'flex-1 min-w-0 resize-none border-0 bg-transparent p-0 text-[13px] leading-snug outline-none [field-sizing:content]';
            inp.placeholder = 'Note on edit ' + (i + 1);
            inp.value = this.doc.notes[i] || '';
            inp.addEventListener('input', () => { this.doc.notes[i] = inp.value; });
            inp.addEventListener('blur', () => { if (!inp.value.trim()) line.remove(); });
            line.append(inp);
            const bar = box.querySelector(':scope > .md-diff-actions');
            bar ? box.insertBefore(line, bar) : box.append(line);
          }
          inp.focus();
        },
        // The call's file read with the address grammar every page boots
        // (kits/repo-address.js), not CallAnswer, which may still be loading.
        // A relative link in the document opens its file on the call's branch,
        // with a peek (kits/md-doc.js's linkInRepo), not under this page's address.
        docLinks(host) {
          const f = this.docFile;
          if (f?.repo && f.ref) window.mdDoc?.linkInRepo?.(host, { repo: f.repo, ref: f.ref, path: f.path })?.catch?.(() => {});
        },
        // A list entry's `#<id>` is not part of the file's path.
        get docFile() { const a = window.RepoAddress?.parse(String(this.c?.file || '').trim()); return a && a.path ? { ...a, path: a.path.split('#')[0] } : null; },
        get docPath() { return (this.docFile?.path || this.c?.file || '') + (this.doc.at ? ' · ' + this.doc.at : ''); },
        // A CSV IS READ A ROW AT A TIME (owner, 2026-11-12): it has no blank
        // line, so md-diff took the whole file for one block and an edit to one
        // cell put its container round every row. Each row is a block instead,
        // so the container is the edited row.
        get docRows() { return /\.csv$/i.test(this.docFile?.path || this.c?.file || ''); },
        get docCount() {
          const n = this.doc.dec.length, staged = this.doc.status.filter((x) => x === 'staged').length;
          if (this.c?.new) return 'New';
          return !n ? '' : (n === 1 ? '1 edit' : n + ' edits') + (staged ? ' · ' + (staged - this.docOpen) + ' of ' + staged + ' decided' : '');
        },
        get docUnplaced() { return this.doc.status.map((x, i) => (x === 'staged' ? -1 : i)).filter((i) => i >= 0); },
        docDecide(i, d) {
          if (this.doc.status[i] !== 'staged' || this.done || this.busy) return;
          this.doc.dec[i] = this.doc.dec[i] === d ? 'open' : d;
          if (this.doc.amend[i] != null && this.doc.dec[i] !== 'amended') { this.doc.amend[i] = null; return this.docRedraw(); }
          this.docPaint();
          this.paintVerdict();
        },
        // THE OWNER'S OWN WORDING (owner, 2026-12-01). Reword opens the text the
        // edit puts in, typed in place as a note is; Save makes the edit
        // `amended` with that text, and the document redraws with it in.
        // Nothing commits: the answer's patch carries the new text
        // (CallAnswer.answerPatch's `amend`) and each decision its `to`, and
        // a session applies them, as it does every answer.
        get docEdits() {
          return (this.c?.edits || []).map((e, i) => (this.doc.dec[i] === 'amended' && this.doc.amend?.[i] != null ? { ...e, to: this.doc.amend[i] } : e));
        },
        docRedraw() {
          if (!dh) return;
          dh._drawn = false;
          const c = this.docControlsEl(dh);
          if (c) c.textContent = '';
          this.drawDoc(); this.paintVerdict();
        },
        docRewordOpen(i, k) {
          const box = dh?.querySelector('[data-md-diff-change="' + k + '"]');
          if (!box || this.done || this.busy || this.doc.status[i] !== 'staged') return;
          if (box.querySelector('[data-doc-reword]')) return box.querySelector('[data-doc-reword] textarea')?.focus();
          const e = this.c.edits[i], line = document.createElement('div');
          line.dataset.docReword = String(i + 1);
          line.className = 'mt-2 -mx-2 -mb-1 flex flex-col gap-1.5 rounded-b-[4px] border-t border-dashed border-base-300 bg-base-200/40 px-2 py-1.5';
          const inp = document.createElement('textarea');
          inp.className = 'textarea textarea-sm w-full min-h-16 text-[13px] leading-snug [field-sizing:content]';
          inp.value = this.doc.amend[i] ?? e.to ?? '';
          const row = document.createElement('div');
          row.className = 'flex items-center justify-end gap-1';
          row.innerHTML = '<button type="button" data-doc-reword-cancel class="btn btn-ghost btn-xs">Cancel</button>'
            + '<button type="button" data-doc-reword-save class="btn btn-primary btn-xs"><i class="ph ph-check"></i>Use this wording</button>';
          line.append(inp, row);
          const save = () => {
            const t = inp.value;
            if (t === e.to) { this.doc.amend[i] = null; this.doc.dec[i] = 'confirmed'; }
            else { this.doc.amend[i] = t; this.doc.dec[i] = 'amended'; }
            this.docRedraw();
          };
          row.querySelector('[data-doc-reword-cancel]').addEventListener('click', () => line.remove());
          row.querySelector('[data-doc-reword-save]').addEventListener('click', save);
          inp.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') line.remove();
            if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); save(); }
          });
          const bar = box.querySelector(':scope > .md-diff-actions');
          bar ? box.insertBefore(line, bar) : box.append(line);
          inp.focus();
        },
        docStanding(i) {
          return { applied: 'Already in the file', stale: 'The file no longer holds this text', ambiguous: 'Found more than once in the file',
                   overlap: 'Overlaps another edit' }[this.doc.status[i]] || '';
        },
        get docOpen() { return this.doc.dec.filter((d) => d === 'open').length; },
        // Anything typed that a send would carry: a note on an edit or the
        // note on the whole call. With one, the form sends while edits are
        // still open, since a reader often wants to reply before deciding.
        get docHasNotes() { return !!String(this.doc.note || '').trim() || (this.doc.notes || []).some((n) => String(n || '').trim()); },
        // What a notes send would carry, as one string, and whether the last
        // send carried exactly that. The button then reads Notes sent and
        // stands down until a note or a decision changes, so a second tap
        // cannot record the same notes twice.
        get docNotesKey() { return JSON.stringify([this.doc.note, this.doc.notes, this.doc.dec, this.doc.amend]); },
        get docNotesSent() { return !!this.doc.sentKey && this.doc.sentKey === this.docNotesKey; },
        // RELEASE (the Calls view; the owner's verb, 2026-12-01): every edit
        // still open is kept, an edit already discarded stays out, and the
        // answer is recorded with the note. That records the approval only: a
        // session still applies the edits to main and merges.
        get releaseTip() {
          const f = window.CallAnswer?.fileOf(this.c), held = f && f.ref !== 'main' ? f.ref : 'the holding branch';
          const out = (this.doc.dec || []).filter((d) => d === 'discarded').length;
          return 'Release these edits from ' + held + ' to main, with the note if any'
            + (out ? '; the ' + (out === 1 ? 'edit' : out + ' edits') + ' you discarded stay out' : '');
        },
        releaseDoc() {
          if (this.busy || !this.doc.ready || this.done || this.c?.closed) return;
          this.doc.dec = this.doc.dec.map((d, i) => (d === 'open' && this.doc.status[i] === 'staged' ? 'confirmed' : d));
          this.docPaint(); this.paintVerdict();
          return this.sendDoc();
        },
        get docTally() { return window.CallAnswer ? window.CallAnswer.summary(this.doc.dec) : ''; },
        async sendDoc() {
          if (this.busy || !this.doc.ready || (this.docOpen && (!this.docHasNotes || this.docNotesSent)) || this.done || this.c?.closed) return;
          this.busy = true; this.sendErr = '';
          try {
            const open = this.docOpen;
            const entry = await answerDoc({ call: this.c, where: { repo: this.repo, ref: this.ref, path: this.path }, doc: this.doc,
                                            note: this.doc.note, token: window.TOKEN, comment: this.comment, from: 'the call form' });
            this.answers = [...this.answers, entry];
            if (open) { this.doc.sent = 'Notes sent; ' + open + ' still to decide'; this.doc.sentKey = this.docNotesKey; }
            try { o.onAnswer?.(entry); } catch { /* the host's problem */ }
          } catch (e) { this.sendErr = 'Not sent: ' + (e?.message || e); }
          this.busy = false;
        },
        async loadAnswers() {
          this.answersErr = '';
          try {
            const g = new window.GH({ token: window.TOKEN, repo: this.repo, ref: this.ref });
            const t = (await g.get(this.answersPath(), window.GH.FRESH)).text;
            this.answers = ownLines(t.split('\n').filter(Boolean)
              .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean), this.c);
          } catch (e) {
            this.answers = [];
            // A 404 is a call no one has answered. Any other failure is said,
            // or an answered call would read as one still open.
            if (e?.status !== 404) {
              this.answersErr = 'Could not read this call\'s answers: ' + (e?.message || e);
              window.__note?.(e, { where: 'alpineComponents/user-call-form.js', why: 'The call ' + (this.c?.id || this.path) + ' shows no answers' });
            }
          }
        },
        sendNow(o) { this.pick = o; return this.send(); },
        sendAdjust() { if (this.note.trim()) this.sendNow('Adjust'); },
        async send() {
          if (this.c?.purpose === 'consultation') return;
          if (!this.pick || this.busy) return;
          const adj = this.ta && this.pick === 'Adjust';
          if (adj && !this.note.trim()) return;
          this.busy = true; this.sendErr = '';
          try {
            const entry = { answer: this.pick, ...(adj ? { then: this.then } : {}), note: this.note.trim(), at: new Date().toISOString() };
            const what = adj ? '**Adjust**, then ' + (this.then === 'go' ? '**go**: make the change and carry on' : '**come back**: draft the change and file a new call before acting')
              : this.ta && this.pick === 'Take' ? '**Take**, the recommendation: ' + this.c.recommend : '**' + this.pick + '**';
            const body = '**User call: ' + this.c.question + '**\n\nAnswer: ' + what
              + (entry.note ? '\n\n> ' + entry.note : '') + '\n\n_' + (this.c.id || '') + ', sent from the call form._';
            await postAnswer({ repo: this.repo, ref: this.ref, path: this.answersPath(), entry,
                               pr: this.comment ? this.pr : null, comment: body });
            this.answers = [...this.answers, entry];
            this.pick = ''; this.note = ''; this.then = 'go';
            // The Adjust form leaves the deck once answered.
            this.$nextTick(() => { if (this.at >= this.mats.length) this.go(this.mats.length - 1); });
            try { o.onAnswer?.(entry); } catch { /* the host's problem */ }
          } catch (e) { this.sendErr = 'Not sent: ' + (e?.message || e); }
          this.busy = false;
        },

        // The materials strip, moved by swipe-deck's machinery (swipeDeck.strip).
        // arrived() runs what was waiting on the landing (toNotes' reveal).
        panels() { return this.$refs.strip ? [...this.$refs.strip.querySelectorAll(':scope > [data-slide]')] : []; },
        drive() {
          if (!sd && window.swipeDeck?.strip) sd = window.swipeDeck.strip({
            el: () => this.$refs.strip, at: () => this.at,
            onSlide: (i) => { this.at = i; },
            onArrive: () => this.arrived(),
          });
          return sd;
        },
        onStrip() { this.drive()?.scrolled(); },
        arrived() { const f = this._afterGo; this._afterGo = null; f?.(); },
        go(i) {
          const n = this.mats.length;
          if (!n) return;
          i = Math.max(0, Math.min(n - 1, i));
          this.at = i;
          if (!this.drive()?.go(i)) this.arrived();
        },
      };
    });
  };

  window.UserCallForm = { linkOf, prFacts, postAnswer, prOf, fillPeek, openBranchDeck, branchUrl, answerDoc, releaseCall };
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
})();
