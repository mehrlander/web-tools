// held-doc.js — one documentation call's document, as the Docs view's Held tab
// shows it: the document rendered as the viewer renders Markdown, the call's
// held edits drawn on its own text, under a one-line strip: the call's place
// in the list, the chips' tally, the swipe deck, and Approve for the whole
// document (inquiry doc-release-u24wev, phase 1b, 2026-12-06). The critic's
// verdict, the staging branch and its pull request are the list's to show
// (owner, 2026-12-07: the strip should fit on one line on a phone).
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
// CallAnswer.releaseCall with the chips' decisions, so the answer line is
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
//     strip      { pos(), go(d), deck(view), agent() } from the host's strip, optional
//     onAnswer   (entry) => void, once the answer is recorded
(() => {
  const load = (p) => window.gh?.load?.(p);
  // The document's place in the list, between the steps to its neighbours.
  const step = (d, icon, label, end) => `<button type="button" @click="o.strip.go(${d})" :disabled="${end}" aria-label="${label} document" class="btn btn-xs btn-ghost btn-square max-sm:hidden"><i class="ph ${icon}"></i></button>`;
  const STEP = `<span x-show="pos" class="sm:-ml-1.5 inline-flex shrink-0 items-center font-mono text-xs text-base-content/60 tabular-nums" data-held-doc-step>
              ${step(-1, 'ph-caret-left', 'Previous', "pos.startsWith('1/')")}<span class="sm:px-1" x-text="pos"></span>${step(1, 'ph-caret-right', 'Next', "pos.split('/')[0] === pos.split('/')[1]")}</span>`;
  const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;
  // Markdown, by the path's extension: the kinds the viewer renders as prose.
  const isMarkdown = (path) => /\.(md|markdown)$/i.test(String(path || ''));

  const register = () => Alpine.data('heldDoc', function (opts) {
    const o = opts || {};
    return {
      description: 'One documentation call\'s document, rendered with its held edits on its text, under a one-line strip with its place in the list, the chips\' tally, the swipe deck and Approve',
      c: o.call || null,
      d: o.doc || null,
      state: 'loading', err: '', count: 0, reading: '', tally: '',
      armed: false, busy: false, sendErr: '', done: false, _armT: 0,
      // The page of the proposition the document belongs to, where it has one.
      propHref: '',
      kindsIn: false,

      template: `
        <div class="h-full min-h-0 flex flex-col" data-held-doc :data-id="c?.id || (d && 'doc:' + d.repo + ':' + d.path)">
          <!-- THE STRIP: where the document stands, and the one act on it. -->
          <div x-show="d" class="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 px-4 py-2 text-sm" data-held-doc-plain>
            ${STEP}
            <code class="min-w-0 truncate text-xs text-base-content/70" x-text="d ? d.repo.split('/')[1] + ':' + d.path : ''"></code>
            <a :href="d ? window.RepoAddress?.github?.blob?.(d.repo, 'main', d.path) || '#' : '#'" target="_blank" rel="noopener"
               class="ml-auto btn btn-xs btn-ghost btn-square" data-title-tip="Open on GitHub" aria-label="Open on GitHub"><i class="ph ph-github-logo text-base"></i></a>
          </div>
          <!-- One line at any width: the place in the list and the chips'
               tally at the left; the swipe deck (the call's full form) and
               Approve, an icon until it asks to be confirmed, at the right. -->
          <div x-show="!d" class="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-base-300 px-4 py-1.5 text-sm" data-held-doc-strip>
            ${STEP}
            <!-- What Approve approves: the document's address, once, the part
                 its row names it by in bold; the name alone on a phone, where
                 the address is its tip. A name its path does not hold stands
                 before the address. -->
            <span x-show="!!addr" class="flex min-w-0 max-w-full items-center gap-1.5 max-sm:flex-1 max-sm:basis-24" :data-title-tip="addr ? repo + ':' + addr.path : ''" data-held-doc-name>
              <i x-show="!!kind" class="ph shrink-0 text-base" :class="kind && [kind.icon, kind.ink]" role="img" :aria-label="kind?.tip"></i>
              <span class="hidden min-w-0 shrink-[3] truncate text-base-content/60 lg:inline" x-show="where.split" x-text="where.before"></span>
              <span class="min-w-0 truncate text-base font-medium" :class="where.split && 'lg:-mx-1.5'" x-text="where.name"></span>
              <span class="hidden min-w-0 shrink-[3] truncate text-base-content/60 lg:inline" x-text="where.after"></span></span>
            <a x-show="!!c?.proposition" :href="propHref || null" target="_blank" rel="noopener"
               class="min-w-0 flex-1 basis-24 truncate cursor-pointer hover:text-primary" :class="o.strip?.headed?.() && 'max-sm:flex-none'" data-title-tip-lead="Proposition" :data-title-tip="c?.proposition?.title" data-held-doc-proposition>
              <span class="font-medium tabular-nums" x-text="c?.proposition ? (c.proposition.animal || 'Proposition') + ' ' + c.proposition.n : ''"></span>
              <!-- The list's group head says the title beside it, when it groups by matter -->
              <span class="text-base-content/70" :class="o.strip?.headed?.() && 'max-sm:hidden lg:hidden'" x-text="c?.proposition?.title || ''"></span></a>
            <span x-show="!!tally" class="min-w-0 truncate text-base-content/60 tabular-nums" x-text="tally" data-held-doc-tally></span>
            <div class="ml-auto flex items-center gap-1">
              <a x-show="!!agent" :href="agent || null" target="_blank" rel="noopener" class="btn btn-sm btn-ghost btn-square max-sm:hidden" data-held-doc-agent
                 data-title-tip="Open the session that filed it" aria-label="Open the session that filed it" x-html="window.claudeMark?.svg?.({ cls: 'w-4 h-4 shrink-0' }) || '<i class=&quot;ph ph-chat-circle text-lg&quot;></i>'"></a>
              <button type="button" x-show="!!o.strip?.deck" @click="o.strip.deck('')" class="btn btn-sm btn-ghost btn-square" data-held-doc-deck
                      data-title-tip="Swipe through the calls, each in its full form" aria-label="Swipe through the calls, each in its full form"><i class="ph ph-cards-three text-lg"></i></button>
              <button type="button" x-show="!done" @click="approve()" :disabled="busy || state !== 'ready'" data-held-doc-approve
                      class="btn btn-sm" :class="armed ? 'btn-warning gap-1.5' : 'btn-primary btn-square'"
                      :data-title-tip="armed ? 'Tap again to approve ' + (addr?.path || 'the document') : approveTip" :aria-label="armed ? 'Confirm' : 'Approve'">
                <span x-show="busy" class="loading loading-spinner loading-xs"></span>
                <i x-show="!busy" class="ph-bold ph-check text-base"></i><span x-show="armed" x-text="'Confirm'"></span></button>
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
      // The document's kind and name, as its row draws them (kits/doc-kinds.js).
      get kind() {
        const dk = this.addr && this.kindsIn && window.DocKinds?.of(this.addr.path);
        return dk ? { name: dk.name, icon: dk.kind.icon, ink: window.DocKinds.cls(dk.kind.tone).ink, tip: dk.kind.one } : null;
      },
      get where() {
        if (!this.addr) return { split: false, before: '', name: '', after: '' };
        const at = this.repo.split('/').pop() + ':' + this.addr.path, name = this.kind?.name || this.addr.path.split('/').pop(), i = at.lastIndexOf(name);
        return i < 0 ? { split: false, before: '', name, after: at } : { split: true, before: at.slice(0, i), name, after: at.slice(i + name.length) };
      },
      get branch() { return this.addr?.ref || ''; },
      get repo() { return this.addr?.repo || ''; },
      get agent() { return o.strip?.agent?.() || ''; },
      get pos() { return o.strip?.pos?.() || ''; },
      // Edits the reading could not mark, said rather than left to look
      // like text no edit touched.
      get unplaced() {
        const n = this.c?.edits?.length || 0, k = n - this.count, on = this.reading && this.reading !== 'main' ? this.reading + '\'s copy' : 'main\'s text';
        if (k <= 0) return '';
        const who = k === n ? (n === 1 ? 'The held edit could not' : 'None of the ' + n + ' held edits could') : k + ' of the ' + n + ' held edits could not';
        return who + ' be marked on ' + on + '; the call\'s full form lists ' + (k === 1 ? 'it' : 'them') + '.';
      },
      get approveTip() {
        return this.c?.new ? 'Approve the new document as the branch holds it'
          : 'Approve the document: every edit you did not discard is confirmed, and the answer is recorded beside the call';
      },

      init() {
        window.mountTemplate(this, this.template, () => this.render());
        Promise.resolve(window.DocKinds || window.gh?.load?.('kits/doc-kinds.js')).then(() => { this.kindsIn = !!window.DocKinds; }, () => {});
        if (this.c?.proposition) Promise.resolve(window.Matters || window.gh?.load?.('kits/matters.js'))
          .then(() => { this.propHref = window.Matters?.page?.({ id: String(this.c.proposition.n) }) || ''; }, () => {});
        if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js');
      },
      destroy() { clearTimeout(this._armT); if (this.$refs.doc) window.HeldEdits?.unmark?.(this.$refs.doc); },

      // The text to read: the staging branch's, which is what Approve
      // releases, with each held edit drawn where its `to` now stands,
      // against main's `from`. Until 2026-12-07 this read main's text and
      // drew the edits it could place there, so an edit it could not place
      // left main's wording on screen unmarked, and a held document read as
      // the copy it replaces. Main's text is the fallback for a branch that
      // can no longer be read (gone after a merge, say).
      render() {
        const box = this.$refs.doc;
        if (box) return window.__job('Held document', { cause: 'arrival' }, () => (this.d ? this.renderPlain(box) : this.renderHeld(box)));
      },
      async renderHeld(box) {
        const c = this.c;
        if (!c) return;
        try {
          if (!window.CallAnswer) await load('kits/call-answer.js');
          if (!window.HeldEdits) await load('kits/held-edits.js');
          if (!window.GuideRender) await load('kits/guide-render.js');
          await window.GuideRender.needMarked();
          if (!window.mdDoc) { await load('kits/src-doc.js').catch(() => {}); await load('kits/md-doc.js').catch(() => {}); }
          const f = this.file;
          if (!f) throw new Error('The call names no file.');
          const read = (ref) => new window.GH({ token: window.TOKEN, repo: f.repo, ref }).get(f.path);
          let ref = f.ref || 'main', got = null;
          if (c.new && typeof c.content === 'string') {
            got = { text: c.content };
            ref = 'main';
          } else {
            // Only a branch or a file that is gone gives way to main's copy.
            got = c.new || ref === 'main' ? await read(ref) : await window.GH.found(read(ref));
            // A branch-free record (doc-release/1, held in web-tools-private)
            // still names the branch that drafted it, but the held text is in
            // the record, so the branch's copy can be main's wording unchanged.
            // Read as a copy carrying the edits, its `to` text is nowhere to
            // be found and no edit is marked (owner, 2026-12-16: "None of the
            // 4 held edits could be marked on claude/chat-threads-rename's
            // copy"). When no edit's new text is on the branch, read main and
            // mark each edit against its old text.
            const carries = (t) => (c.edits || []).some((e) => String(e?.to || '').trim() && String(t).includes(String(e.to).trim()));
            if (got && ref !== 'main' && !carries(got.text ?? '')) got = null;
            if (!got) { ref = 'main'; got = await read(ref); }
          }
          this.reading = ref;
          const raw = String(got?.text ?? ''), md = raw.replace(FRONTMATTER, '');
          box.innerHTML = window.mdDoc?.html ? window.mdDoc.html(md, { proseClass: '' }) : window.markdownHtml(md);
          this.state = 'ready';
          if (c.new) return;
          const r = await window.HeldEdits.mark(box, md, { file: { repo: f.repo, ref, path: f.path }, call: c.id, held: !!this.branch && ref !== 'main',
                                                           record: c, head: false, always: true, front: raw.slice(0, raw.length - md.length), onChange: () => this.retally() });
          this.count = r?.count || 0;
          this.retally();
        } catch (e) {
          this.state = 'error';
          this.err = 'The document could not be read: ' + window.GH.why(e);
        }
      },
      // A document alone: main's text, no edits.
      async renderPlain(box) {
        try {
          if (!window.GuideRender) await load('kits/guide-render.js');
          await window.GuideRender.needMarked();
          if (!window.mdDoc) { await load('kits/src-doc.js').catch(() => {}); await load('kits/md-doc.js').catch(() => {}); }
          const got = await new window.GH({ token: window.TOKEN, repo: this.d.repo, ref: 'main' }).get(this.d.path);
          // A registry row that is not Markdown (a CSV, a JSON file) reads
          // as its text.
          // A CSV reads as a table, up to a length a browser draws at once.
          const lines = /\.csv$/i.test(this.d.path) ? String(got?.text ?? '').split(/\r?\n/).filter((l) => l.trim()) : [];
          if (lines.length > 1 && lines.length <= 2000) {
            if (!window.Csv) await load('kits/csv.js');
            const row = (l, tag, cls) => '<tr>' + window.Csv.parseLine(l).map((v) => `<${tag} class="${cls}">${window.esc(v)}</${tag}>`).join('') + '</tr>';
            box.innerHTML = '<div class="not-prose overflow-x-auto"><table class="table table-sm w-auto" data-held-doc-table><thead>' + row(lines[0], 'th', 'whitespace-nowrap')
              + '</thead><tbody>' + lines.slice(1).map((l) => row(l, 'td', 'min-w-16 max-w-xl align-top text-base')).join('') + '</tbody></table></div>';
            this.state = 'ready';
            return;
          }
          if (!isMarkdown(this.d.path)) {
            const pre = document.createElement('pre');
            pre.className = 'whitespace-pre-wrap break-words text-xs';
            pre.textContent = String(got?.text ?? '');
            box.replaceChildren(pre);
            this.state = 'ready';
            return;
          }
          const md = String(got?.text ?? '').replace(FRONTMATTER, '');
          box.innerHTML = window.mdDoc?.html ? window.mdDoc.html(md, { proseClass: '' }) : window.markdownHtml(md);
          this.state = 'ready';
        } catch (e) {
          this.state = 'error';
          this.err = 'The document could not be read: ' + window.GH.why(e);
        }
      },
      // The chips' decisions so far, in the form's own words.
      retally() {
        const A = window.CallAnswer, d = window.HeldEdits?.draft?.(this.c)?.decisions || [];
        this.tally = this.count && A?.summary && d.some((x) => x !== 'open') ? A.summary(d) : '';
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
          // No chip decided: every staged edit confirmed, as the Held list's
          // Release all does. Otherwise the chips' decisions and notes, each
          // undecided edit confirmed.
          const H = window.HeldEdits, s = this.c.new ? null : H?.draft?.(this.c);
          const decided = !!s && s.decisions.some((d) => d !== 'open');
          const entry = await window.CallAnswer.releaseCall(this.c, { from: 'the Docs view',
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

  window.HeldDoc = {};   // says the file has run (waiting.js)
  if (window.Alpine?.directive) register();
  else document.addEventListener('alpine:init', register);
})();
