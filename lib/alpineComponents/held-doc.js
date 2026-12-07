// held-doc.js — one documentation call's document, as the Docs view's Held tab
// shows it: the document rendered as the viewer renders Markdown, the call's
// held edits drawn on its own text, under a strip that carries the critic's
// verdict, the staging branch with its pull request, and Approve for the
// whole document (inquiry doc-release-u24wev, phase 1b, 2026-12-06).
//
// THE DOCUMENT IS THE APPROVAL SURFACE. The Calls view's Docs tab showed a
// documentation call through its form (alpineComponents/user-call-form.js),
// a list of changes beside the document. Here the reader reads the staging
// branch's copy, the text Approve releases, with each held edit opened at
// its paragraph against main's wording by kits/held-edits.js, the kit the
// viewer's Preview runs, scoped to this call. Each edit's chip
// confirms or discards it; Approve releases the document, confirming every
// edit the chips left undecided. A new document (the call's `new`) has no
// edits on main to draw, so the branch's text renders whole and Approve
// approves it.
//
// ONE ANSWER PATH. Approve and the chips' Record both go through
// UserCallForm.releaseCall with the chips' decisions, so the answer line is
// the one the form, the Docs list's Release all and the viewer write.
//
// Markdown only: the host (alpineComponents/waiting.js, mountForm) mounts the
// form, as before, for any other kind of file, and in the full-screen deck.
//
// A DOCUMENT NO CALL HOLDS (the Docs view's one list, 2026-12-06) mounts
// with `doc` in place of `call`: main's text rendered the same way, read
// only, under a strip naming the document and linking it on GitHub.
//
//   x-data="heldDoc(window.<key>)", the key's object holding
//     call       the open documentation call (kits/user-calls.js), as listed
//     doc        { repo, path }, a document on its default branch, without a call
//     strip      { pos(), go(d), deck(view) } from the host's strip, optional
//     onAnswer   (entry) => void, once the answer is recorded
(() => {
  const MARKED = 'https://cdn.jsdelivr.net/combine/npm/marked/marked.min.js,npm/dompurify/dist/purify.min.js';
  let markedP = null;
  const needMarked = () => markedP ||= window.marked && window.DOMPurify ? Promise.resolve() : new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = MARKED;
    s.onload = res; s.onerror = () => { markedP = null; rej(new Error('the Markdown renderer did not load')); };
    document.head.appendChild(s);
  });
  const load = (p) => window.gh?.load?.(p);
  const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
  // Markdown, by the path's extension: the kinds the viewer renders as prose.
  const isMarkdown = (path) => /\.(md|markdown)$/i.test(String(path || ''));

  // The critic's last verdict, as the Held list draws it (docs-held.js).
  function verdictOf(c) {
    const runs = c?.review?.runs || [], last = runs[runs.length - 1], n = runs.length;
    if (!last) return { icon: 'ph-circle-dashed', tone: 'text-base-content/40', text: 'No critic run', tip: 'No critic run recorded' };
    if (last.verdict === 'pass') return { icon: 'ph-check-circle', tone: 'text-success', text: 'Critic passed' + (n > 1 ? ' ×' + n : ''),
                                          tip: 'The critic passed it, after ' + n + (n === 1 ? ' run' : ' runs') };
    return { icon: 'ph-x-circle', tone: 'text-warning', text: 'Critic: ' + (last.verdict || 'unrecorded') + (n > 1 ? ' ×' + n : ''),
             tip: 'The critic\'s last of ' + n + (n === 1 ? ' run' : ' runs') + ' was ' + (last.verdict || 'unrecorded') + '; the session answered its trips' };
  }

  const register = () => Alpine.data('heldDoc', function (opts) {
    const o = opts || {};
    return {
      description: 'One documentation call\'s document, rendered with its held edits on its text, under a strip with the critic\'s verdict, the staging branch and its pull request, and Approve',
      c: o.call || null,
      d: o.doc || null,
      state: 'loading', err: '', count: 0, reading: '', tally: '', facts: null,
      armed: false, busy: false, sendErr: '', done: false, _armT: 0,

      template: `
        <div class="h-full min-h-0 flex flex-col" data-held-doc :data-id="c?.id || (d && 'doc:' + d.repo + ':' + d.path)">
          <!-- THE STRIP: where the document stands, and the one act on it. -->
          <div x-show="d" class="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 px-4 py-2 text-sm" data-held-doc-plain>
            <span x-show="pos" class="font-mono text-xs text-base-content/50 tabular-nums" x-text="pos"></span>
            <code class="min-w-0 truncate text-xs text-base-content/70" x-text="d ? d.repo.split('/')[1] + ':' + d.path : ''"></code>
            <span class="text-base-content/50">No edit held</span>
            <a :href="d ? window.RepoAddress?.github?.blob?.(d.repo, 'main', d.path) || '#' : '#'" target="_blank" rel="noopener"
               class="ml-auto btn btn-xs btn-ghost btn-square" data-title-tip="Open on GitHub" aria-label="Open on GitHub"><i class="ph ph-github-logo text-base"></i></a>
          </div>
          <div x-show="!d" class="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 px-4 py-2 text-sm" data-held-doc-strip>
            <span x-show="pos" class="font-mono text-xs text-base-content/50 tabular-nums" x-text="pos"></span>
            <span x-show="c?.new" class="badge badge-sm border-0 bg-info/20" data-held-doc-new>New</span>
            <span class="inline-flex items-center gap-1" :class="verdict.tone" :data-title-tip="verdict.tip" data-held-doc-verdict>
              <i class="ph text-base" :class="verdict.icon"></i><span x-text="verdict.text"></span></span>
            <a x-show="branch" :href="branchHref" @click="openBranch($event)" data-held-doc-branch
               class="inline-flex min-w-0 items-center gap-1 text-base-content/70 hover:text-primary" data-title-tip="The staging branch that holds the edits">
              <i class="ph ph-git-branch text-base shrink-0"></i><code class="truncate text-xs" x-text="branch"></code></a>
            <a x-show="!!facts?.url" :href="facts?.url" target="_blank" rel="noopener" data-held-doc-pr
               class="inline-flex items-center gap-1 text-base-content/70 hover:text-primary" :data-title-tip="facts?.title || ''">
              <i class="ph ph-git-pull-request text-base"></i><span x-text="prLine"></span></a>
            <span x-show="!!tally" class="text-base-content/60 tabular-nums" x-text="tally" data-held-doc-tally></span>
            <div class="ml-auto flex items-center gap-1">
              <button type="button" x-show="!!o.strip?.deck" @click="o.strip.deck('')" class="btn btn-xs btn-ghost btn-square"
                      data-title-tip="Open the call's full form" aria-label="Open the call's full form"><i class="ph ph-arrows-out text-base"></i></button>
              <a :href="callHref" target="_blank" rel="noopener" class="btn btn-xs btn-ghost btn-square"
                 data-title-tip="Open the call's page" aria-label="Open the call's page"><i class="ph ph-scales text-base"></i></a>
              <button type="button" x-show="!done" @click="approve()" :disabled="busy || state !== 'ready'" data-held-doc-approve
                      class="btn btn-sm gap-1.5" :class="armed ? 'btn-warning' : 'btn-primary'"
                      :data-title-tip="approveTip">
                <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                <i x-show="!busy" class="ph-bold ph-check"></i><span x-text="armed ? 'Confirm' : 'Approve'"></span></button>
              <span x-show="done" class="inline-flex items-center gap-1 text-sm text-success" data-held-doc-done><i class="ph-bold ph-check-circle"></i>Approved</span>
            </div>
            <p x-show="!!sendErr" class="basis-full text-sm text-error" x-text="sendErr"></p>
          </div>
          <!-- THE DOCUMENT: main's text with the call's edits at their
               paragraphs, or a new document's text whole. -->
          <div class="min-h-0 grow overflow-y-auto overscroll-contain px-4 py-5 sm:px-8" data-held-doc-body>
            <div x-show="state === 'loading'" class="flex py-2"><span class="loading loading-dots loading-sm opacity-40"></span></div>
            <p x-show="state === 'error'" class="text-sm text-error" x-text="err"></p>
            <p x-show="state === 'ready' && c && !c.new && count < (c?.edits?.length || 0)" class="mb-3 text-sm text-base-content/60" data-held-doc-none
               x-text="unplaced"></p>
            <!-- A change block's top bar (the edit's chip and md-diff's stops)
                 clears its first line by the block's top padding, as in the
                 form's card (waiting.js, mountForm). -->
            <article x-ref="doc" class="prose prose-sm !max-w-none break-words prose-pre:bg-base-200 prose-pre:text-base-content [&_.md-diff-change]:pt-3.5" data-held-doc-text></article>
          </div>
        </div>`,

      get o() { return o; },
      get file() { return window.CallAnswer?.fileOf?.(this.c) || null; },
      // The call's file as an address (kits/repo-address.js): its repository,
      // and the staging branch, which names no default ref.
      get addr() { return window.RepoAddress?.parse?.(String(this.c?.file || '').trim()) || null; },
      get branch() { return this.addr?.ref || ''; },
      get repo() { return this.addr?.repo || ''; },
      get branchHref() { return this.branch ? '?view=branches&item=' + encodeURIComponent(this.repo + '@' + this.branch) : '#'; },
      get callHref() { return this.c ? window.UserCalls?.href?.(this.c) || '#' : '#'; },
      get pos() { return o.strip?.pos?.() || ''; },
      get verdict() { return verdictOf(this.c); },
      get prLine() { const f = this.facts; return f ? '#' + f.n + ' ' + [f.state, f.ci ? 'CI ' + f.ci : ''].filter(Boolean).join(' · ') : ''; },
      // Edits the reading could not mark, said rather than left to look
      // like text no edit touched.
      get unplaced() {
        const n = this.c?.edits?.length || 0, k = n - this.count, on = this.reading && this.reading !== 'main' ? this.reading + '\'s copy' : 'main\'s text';
        if (k <= 0) return '';
        return (k === n ? (n === 1 ? 'The held edit' : 'None of the ' + n + ' held edits') : k + ' of the ' + n + ' held edits')
          + ' could not be marked on ' + on + '; the call\'s full form lists them.';
      },
      get approveTip() {
        return this.c?.new ? 'Approve the new document as the branch holds it'
          : 'Approve the document: every edit you did not discard is confirmed, and the answer is recorded beside the call';
      },

      init() {
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); this.render(); });
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
        if (this.c) this.readFacts();
      },
      destroy() { clearTimeout(this._armT); if (this.$refs.doc) window.HeldEdits?.unmark?.(this.$refs.doc); },

      async readFacts() {
        if (!this.c?.pr) return;
        try {
          if (!window.UserCallForm) await load('alpineComponents/user-call-form.js');
          this.facts = await window.UserCallForm.prFacts(this.c.pr);
        } catch { this.facts = null; }
      },
      // The text to read: the staging branch's, which is what Approve
      // releases, with each held edit drawn where its `to` now stands,
      // against main's `from`. Until 2026-12-07 this read main's text and
      // drew the edits it could place there, so an edit it could not place
      // left main's wording on screen unmarked, and a held document read as
      // the copy it replaces. Main's text is the fallback for a branch that
      // can no longer be read (gone after a merge, say).
      async render() {
        const box = this.$refs.doc, c = this.c;
        if (box && this.d) return this.renderPlain(box);
        if (!box || !c) return;
        try {
          if (!window.CallAnswer) await load('kits/call-answer.js');
          if (!window.HeldEdits) await load('kits/held-edits.js');
          await needMarked();
          if (!window.mdDoc) { await load('kits/src-doc.js').catch(() => {}); await load('kits/md-doc.js').catch(() => {}); }
          const f = this.file;
          if (!f) throw new Error('The call names no file.');
          const read = (ref) => new window.GH({ token: window.TOKEN, repo: f.repo, ref }).get(f.path);
          let ref = f.ref || 'main', got = null;
          try { got = await read(ref); } catch (e) { if (c.new || ref === 'main') throw e; }
          if (!got) { ref = 'main'; got = await read(ref); }
          this.reading = ref;
          const md = String(got?.text ?? '').replace(FRONTMATTER, '');
          const clean = (h) => window.DOMPurify.sanitize(h);
          box.innerHTML = window.mdDoc?.html ? window.mdDoc.html(md, { proseClass: '', sanitize: clean }) : clean(window.marked.parse(md));
          this.state = 'ready';
          if (c.new) return;
          const r = await window.HeldEdits.mark(box, md, { file: { repo: f.repo, ref, path: f.path }, call: c.id, held: ref !== 'main',
                                                           head: false, always: true, onChange: () => this.retally(),
                                                           deck: o.strip?.deck ? () => o.strip.deck('') : null });
          this.count = r?.count || 0;
          this.retally();
        } catch (e) {
          this.state = 'error';
          this.err = 'The document could not be read: ' + (e?.message || e);
        }
      },
      // A document alone: main's text, no edits.
      async renderPlain(box) {
        try {
          await needMarked();
          if (!window.mdDoc) { await load('kits/src-doc.js').catch(() => {}); await load('kits/md-doc.js').catch(() => {}); }
          const got = await new window.GH({ token: window.TOKEN, repo: this.d.repo, ref: 'main' }).get(this.d.path);
          // A registry row that is not Markdown (a CSV, a JSON file) reads
          // as its text.
          if (!isMarkdown(this.d.path)) {
            const pre = document.createElement('pre');
            pre.className = 'whitespace-pre-wrap break-words text-xs';
            pre.textContent = String(got?.text ?? '');
            box.replaceChildren(pre);
            this.state = 'ready';
            return;
          }
          const md = String(got?.text ?? '').replace(FRONTMATTER, '');
          const clean = (h) => window.DOMPurify.sanitize(h);
          box.innerHTML = window.mdDoc?.html ? window.mdDoc.html(md, { proseClass: '', sanitize: clean }) : clean(window.marked.parse(md));
          this.state = 'ready';
        } catch (e) {
          this.state = 'error';
          this.err = 'The document could not be read: ' + (e?.message || e);
        }
      },
      // The chips' decisions so far, in the form's own words.
      retally() {
        const A = window.CallAnswer, d = window.HeldEdits?.draft?.(this.c)?.decisions || [];
        this.tally = this.count && A?.summary && d.some((x) => x !== 'open') ? A.summary(d) : '';
      },
      openBranch(e) {
        const S = window.__app;
        if (!S?.openBranchSpec || !this.branch) return;
        e.preventDefault();
        S.openBranchSpec(this.repo, this.branch);
      },
      // Two taps, the second on Confirm, as every answer in the Held list.
      async approve() {
        if (!this.armed) {
          this.armed = true; clearTimeout(this._armT);
          this._armT = setTimeout(() => { this.armed = false; }, 4000);
          return;
        }
        this.armed = false; this.busy = true; this.sendErr = '';
        try {
          if (!window.UserCallForm) await load('alpineComponents/user-call-form.js');
          // No chip decided: every staged edit confirmed, as the Held list's
          // Release all does. Otherwise the chips' decisions and notes, each
          // undecided edit confirmed.
          const H = window.HeldEdits, s = this.c.new ? null : H?.draft?.(this.c);
          const decided = !!s && s.decisions.some((d) => d !== 'open');
          const entry = await window.UserCallForm.releaseCall(this.c, { from: 'the Docs view',
            ...(decided ? { decisions: s.decisions.map((d) => (d === 'open' ? 'confirmed' : d)), notes: s.notes, note: s.note, comment: s.comment } : {}) });
          H?.forget?.(this.c);
          window.UserCalls?.clear?.();
          this.done = true;
          o.onAnswer?.(entry);
          window.Alpine?.store?.('toast')?.('check', 'Approved' + (entry?.patch ? ', with its patch for a session to apply' : ''), 'alert-success', 4000);
        } catch (e) {
          this.sendErr = 'Not approved: ' + (e?.message || e);
        } finally { this.busy = false; }
      },
    };
  });

  window.HeldDoc = { isMarkdown };
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
})();
