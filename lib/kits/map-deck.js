// kits/map-deck.js: the Map's document reader (window.MapDeck).
// A list of files read one at a time in a swipe deck: what each slide shows,
// the reading it is in, the links that page within the deck, the menu of
// places a file opens in, and the proposals waiting on its wording.
//
// The Map's component takes these members as its own (map.js, mix), so `this`
// is the Map, or the part that called.
(function () {
  const {
    useRef, SET_MANIFEST, ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES, SHOWING_MECHANISMS, ROUTES_KINDS,
    SUBJECTS, ROUTES_PASTE, DOCS_MANIFEST, THEMES_GRAPH, CONV_DOC, TESTS_MANIFEST, AGENTS_MANIFEST,
    TOOLS_MANIFEST, SKILLS_MANIFEST, SKILL_ARCHIVE, KITS_MANIFEST, COMPONENTS_MANIFEST, OUTPOSTS_MANIFEST,
    ACCOUNT_SKILLS_MANIFEST, OUTPOSTS_DOC, CTX_MANIFEST, CTX_TOPICS, LT_DATA, esc, renderDoc, tally,
  } = window.MapUi;

  window.MapDeck = {
    members() {
      // ── The doc deck's rendition ─────────────────────────────────────────
      // Full-length sibling of the peek's excerpt: same kind decision, same
      // frontmatter fencing, same JSON pretty-print, through SourcePeek's
      // exported pure helpers so the two can never disagree about what a file
      // looks like, with plain fallbacks for a page that never loaded the peek.
      const docCache = new Map();  // ref:path -> raw text
      // One recursive tree per repository/ref, shared by every slide. A rendered
      // document can then distinguish a repository file from code-shaped prose
      // without turning every backticked filename into a speculative link.
      const repoPathCache = new Map();
      // A user call's mark: the attention colour, on its row, its pill and its
      // edits' chips (paintCallChip).
      // WHAT EACH NOTE ON A CALL'S EDIT IS FOR (owner, 2026-10-20). `correct`
      // changes what the text claims, the test doc-audit's WRONG uses;
      // `clarify` keeps the claim and changes the wording, its WEAK. An edit
      // carries one note or several, every one shown, corrections first. A
      // `why` with no `notes` is one note of no kind.
      const CALL_KINDS = {
        correct: { icon: 'ph-flag', cls: 'text-orange-600', word: 'Correct' },
        clarify: { icon: 'ph-wrench', cls: 'text-sky-700', word: 'Clarify' },
        '':      { icon: 'ph-dot-outline', cls: 'text-base-content/50', word: '' },
      };

      return {
        docPending: null,     // docs path -> { staged, items }: edits waiting on it (loadDocPending)

        // EDITS WAITING ON A DOCUMENT, on its row (owner, 2026-10-04: "see
        // current doc proposals directly in the view, so they are simply
        // there"). From lib/kits/user-calls.js: the Text collection's proposals
        // Dictate would stage on the file as it stands. Read after the registry and never in its
        // way: no token, or a failed read, is no markers rather than an error.
        async loadDocPending(){
          if (this.docPending || this._docPendingRun) return;
          const t = window.TOKEN;
          if (!t || String(t).includes('🎟')) return;
          this._docPendingRun = true;
          try {
            if (!window.UserCalls) await window.gh?.load?.('kits/user-calls.js');
            const by = await window.UserCalls.pendingEdits();
            const hub = this.hub() + ':', mine = new Map();
            for (const [k, v] of by) if (k.startsWith(hub) && v.staged) mine.set(k.slice(hub.length), v);
            this.docPending = mine;
            this.remarkDeck();
          } catch { this.docPending = new Map(); }
          finally { this._docPendingRun = false; }
        },
        // PROPOSALS ON THE PAGE (owner, 2026-10-07: "a little label on a given
        // paragraph, that says, hey, there's a proposal on this. Then the ability
        // to click it and turn the thing into a change container"). The row's
        // badge counts what waits on a document; this puts each item on the
        // paragraph it would change, in the reading deck. A label opens the
        // paragraph in place as a kits/md-diff.js container (old, marked, new on
        // one swipe), with the item's note and what can be done about it shown
        // while it is selected.
        deckEdits(path){
          const p = this.docPending?.get(path);
          if (!p) return [];
          const file = this.hub() + ':' + path;
          const out = (p.items || []).map(x => ({
            path, from: x.from, to: x.to, kind: x.kind || 'edit', purpose: x.purpose || '',
            author: x.author || '', basis: x.basis || '', why: x.why || '', question: '',
            fromId: x.fromId || '', toId: x.toId || '', notes: [...(x.notes || [])],
            href: window.UserCalls?.dictateHref({ file, proposed: x.kind || true }) || '' }));
          return out.filter(e => e.from && typeof e.to === 'string');
        },
        async markDeckProposals(box, path, text){
          const edits = this.deckEdits(path);
          if (!edits.length || !window.marked) return 0;
          if (!window.mdDiff) { try { await window.gh?.load?.('kits/md-diff.js'); } catch { /* unlabelled */ } }
          const D = window.mdDiff;
          if (!D) return 0;
          const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
          const shown = md => { const d = document.createElement('div'); d.innerHTML = window.marked.parse(md); return flat(d.textContent); };
          const blocks = [...D.blocks(text, { items: true }), ...D.blocks(text)];
          const els = [...box.querySelectorAll('p, li, blockquote')];
          const lists = [...box.querySelectorAll('ul, ol')];
          const used = new Set();
          let n = 0;
          for (const e of edits) {
            const f = flat(e.from);
            const whole = blocks.find(b => flat(b.text) === f);
            let el = null, oldMd = '', newMd = '';
            if (!el) {
              const b = whole || blocks.find(x => x.text.includes(e.from));
              const want = b ? shown(b.text) : '';
              el = b ? els.find(x => !used.has(x) && flat(x.textContent) === want) || null : null;
              if (el) { oldMd = b.text; newMd = whole ? e.to : b.text.replace(e.from, e.to); }
            }
            if (!el) continue;
            used.add(el);
            this.labelDeckProposal(el, { ...e, oldMd, newMd });
            n++;
          }
          return n;
        },
        labelDeckProposal(el, e){
          const tone = e.kind === 'tighten' ? 'badge-info' : 'badge-warning';
          el.classList.add('relative', 'rounded-sm', 'outline', 'outline-1', 'outline-dashed', 'outline-offset-4',
                           'outline-[color-mix(in_oklab,var(--color-warning)_40%,transparent)]');
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.dataset.deckProposal = e.kind;
          chip.className = 'badge badge-xs ' + tone + ' gap-0.5 absolute -top-3 right-0 z-10 cursor-pointer not-prose';
          // The proposal's kind as the call's: an edit corrects what the text
          // claims and a tightening clarifies it (lib/kits/md-variants.js).
          const as = CALL_KINDS[e.kind === 'tighten' ? 'clarify' : 'correct'];
          chip.innerHTML = '<i class="ph-bold ' + as.icon + '"></i>' + as.word.toLowerCase();
          chip.dataset.titleTip = as.word;
          chip.addEventListener('click', (ev) => { ev.stopPropagation(); this.openDeckProposal(el, e); });
          el.append(chip);
        },
        // ACTED ON WHERE IT IS READ (owner, 2026-10-07, of the first cut's
        // "Review in Dictate": "this is perfectly capable of doing what I would
        // want to do, and there's no reason why I would want to go off into some
        // other place"). A proposal is applied, rejected or commented on in the
        // container itself. Apply commits the one block to main, guarded by the
        // blob sha it read, and offers Undo; refresh-derived.yml restamps what
        // the edit moves. Reject is a down vote, with an optional reason, in
        // home's projects/text/reviews.jsonl, the file Text Lab's votes already
        // write, and kits/user-calls.js and Dictate stop staging a rejected
        // proposal.
        async openDeckProposal(el, e){
          const D = window.mdDiff;
          if (!D || !el.isConnected) return;
          const holder = document.createElement('div');
          holder.dataset.deckProposalOpen = e.kind;
          holder.className = 'my-3 not-prose';
          el.replaceWith(holder);
          const note = this.deckProposalNote(e);
          const close = () => { this.closeDeckSignTip(); holder.replaceWith(el); };
          await D.render(holder, e.oldMd, e.newMd, {
            strip: false,
            group: true,
            size: 'drawer',   // the small guide body, the size of the deck's own prose
            note: () => note,
            sign: () => this.deckProposalSign(e),
            actions: () => [
              { label: 'Apply', title: 'Commit this change to ' + e.path + ' on main',
                run: (_c, _i, btn) => this.applyDeckProposal(e, holder, el, btn) },
              { label: 'Reject', title: 'Say no, with a reason if you like; it is not proposed here again',
                run: () => this.deckProposalForm(e, note, 'reject', holder, el) },
              { label: 'Comment', title: 'Leave a note on this proposal',
                run: () => this.deckProposalForm(e, note, 'comment', holder, el) },
              { label: 'Close', icon: 'ph-x', title: 'Back to the paragraph; nothing is recorded, and it stays proposed', run: close },
            ],
          });
          // Claimed on open, so its note and actions are there without a second tap.
          holder.querySelector('.md-diff-change')
            ?.dispatchEvent(new CustomEvent('md-diff:here', { bubbles: true, detail: { at: 0 } }));
        },
        // ONLY WHAT IS PARTICULAR TO THIS ITEM (owner: "we would only want
        // something there if it's an actual custom note explaining the edit").
        // A call's question and its reason for this edit, a proposal's reason
        // when its record carries one, and the comments left on it. No purpose
        // definition. Who proposed it and on what basis is the signature pill's.
        deckProposalNote(e){
          const box = document.createElement('div');
          box.className = 'flex flex-col gap-1';
          box.dataset.deckProposalNote = '';
          const line = (cls, ...kids) => { const d = document.createElement('div'); if (cls) d.className = cls; d.append(...kids); box.append(d); return d; };
          if (e.question) line('font-medium', e.question);
          if (e.why) line('', e.why);
          for (const n of e.notes || []) box.append(this.deckProposalComment(n));
          return box;
        },
        deckProposalComment(n){
          const d = document.createElement('div');
          d.className = 'flex items-start gap-1.5 text-[12px]';
          d.innerHTML = '<i class="ph ph-chat-circle mt-0.5 opacity-50"></i>';
          const t = document.createElement('span');
          t.textContent = n.note;
          if (n.by || n.at) t.setAttribute('data-title-tip', [n.by, String(n.at || '').slice(0, 10)].filter(Boolean).join(', '));
          d.append(t);
          return d;
        },
        // What a basis URL names, as fields: a batch run's folder in home, a
        // pull request, or a commit. `short` is what the signature pill shows.
        basisOf(url){
          const s = String(url || '');
          if (!s) return null;
          const r = window.TextCollection?.basisRun?.(s);
          if (r) {
            const name = r.run.slice(11).replace(/-/g, ' ');
            const day = new Date(r.date + 'T00:00:00Z');
            return { kind: 'run', run: r.run, date: r.date, name: name.charAt(0).toUpperCase() + name.slice(1) + ' run',
                     short: isNaN(day) ? r.date : day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) };
          }
          let m = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/.exec(s);
          if (m) return { kind: 'pr', repo: m[1], name: 'PR #' + m[2], short: '#' + m[2] };
          m = /github\.com\/([\w.-]+\/[\w.-]+)\/commit\/([0-9a-f]{7})/.exec(s);
          if (m) return { kind: 'commit', repo: m[1], name: 'Commit ' + m[2], short: m[2] };
          return { kind: 'other', name: 'Basis', short: 'basis' };
        },
        // THE SIGNATURE (owner, 2026-10-07: "another little pill on the bottom
        // right ... the quad icon and a date", where a tap opens "structured
        // data ... the date of the run and some specific parameters of it rather
        // than just unstructured text"). The proposer's mark and the run's date;
        // the tip's fields are counted from the collection, never captioned.
        deckProposalSign(e){
          const b = this.basisOf(e.basis);
          const who = (e.author || '').toLowerCase();
          const M = window.AssistantMark;
          if (!b && !who) return null;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.deckProposalSign = '';
          btn.className = 'flex items-center gap-1 cursor-pointer rounded-full px-2 py-1 hover:bg-base-200 tabular-nums';
          btn.dataset.titleTip = 'Who proposed this, and on what basis';
          if (who && M?.COLOR?.[who]) btn.append(M.el(who, { cls: 'w-3.5 h-3.5 shrink-0' }));
          else if (e.author) btn.append(Object.assign(document.createElement('span'), { textContent: e.author }));
          if (b) btn.append(Object.assign(document.createElement('span'), { textContent: b.short }));
          btn.addEventListener('click', (ev) => { ev.stopPropagation(); this.toggleDeckSignTip(e, btn); });
          return btn;
        },
        // Text Lab at the version this view runs at, as growthUrl reaches its page.
        textLabHref(query){
          const ref = useRef();
          return ref && ref !== 'main'
            ? '../pages/toss-render.html#gh=' + this.hub() + '@' + ref + ':pages/text-lab.html' + query
            : '../pages/text-lab.html' + query;
        },
        // A panel-tip built on the body, since the deck's overlay sits above
        // anything in the view's template; kits/panel-tip.js owns the ways out.
        async toggleDeckSignTip(e, anchor){
          if (this._signTip?.anchor === anchor) return this.closeDeckSignTip();
          this.closeDeckSignTip();
          await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
          const tip = document.createElement('div');
          tip.dataset.deckSignTip = '';
          tip.setAttribute('role', 'dialog');
          tip.setAttribute('aria-label', 'Who proposed this, and on what basis');
          tip.className = 'fixed z-[90] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 '
                        + 'max-h-[60vh] overflow-y-auto not-prose';
          let body = this.deckSignBody(e, undefined);
          tip.append(body);
          document.body.append(tip);
          const place = () => {
            const r = anchor.getBoundingClientRect();
            const w = Math.min(360, innerWidth - 16);
            tip.style.width = w + 'px';
            tip.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
            const h = tip.offsetHeight;
            tip.style.top = (r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - h)) + 'px';
          };
          place();
          const wired = window.PanelTip?.wire(tip, { onClose: () => this.closeDeckSignTip(), stale: 'geometry',
            except: ['[data-deck-proposal-sign]'], label: 'proposal signature' });
          this._signTip = { el: tip, anchor, wired };
          let stats = null;
          try {
            const index = await window.mdVariants?.index?.();
            stats = index && window.TextCollection?.bases ? window.TextCollection.bases(index).get(e.basis) || null : null;
          } catch { stats = null; }
          if (this._signTip?.el !== tip) return;
          const next = this.deckSignBody(e, stats);
          body.replaceWith(next);
          body = next;
          place();
        },
        closeDeckSignTip(){
          const t = this._signTip;
          this._signTip = null;
          if (!t) return;
          t.wired?.detach?.();
          t.el.remove();
        },
        // The tip's fields. `stats` is undefined while the collection is read,
        // null when it could not be, and otherwise TextCollection.bases' entry.
        deckSignBody(e, stats){
          const b = this.basisOf(e.basis);
          const who = (e.author || '').toLowerCase();
          const M = window.AssistantMark;
          const box = document.createElement('div');
          box.className = 'flex flex-col gap-2';
          box.dataset.deckSignBody = '';
          const head = document.createElement('div');
          head.className = 'flex items-center gap-2 font-medium';
          if (who && M?.COLOR?.[who]) head.append(M.el(who, { cls: 'w-4 h-4 shrink-0' }));
          head.append(b ? b.name : 'Proposal');
          box.append(head);
          const grid = document.createElement('dl');
          grid.className = 'grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums';
          const row = (k, v) => {
            if (v === '' || v === null || v === undefined) return;
            const dt = document.createElement('dt'); dt.className = 'opacity-60'; dt.textContent = k;
            const dd = document.createElement('dd'); dd.textContent = v;
            grid.append(dt, dd);
          };
          const tally = (o) => Object.entries(o || {}).sort((x, y) => y[1] - x[1]).map(([k, n]) => k + ' ' + n).join(' · ');
          const plural = (n, one, many) => n.toLocaleString() + ' ' + (n === 1 ? one : many);
          row('Proposed by', e.author);
          row('Purpose', e.purpose || e.kind);
          if (b?.kind === 'run') row('Run date', b.date);
          if (b?.kind === 'pr' || b?.kind === 'commit') row('Repository', b.repo);
          if (stats) {
            row('Filed', [plural(stats.proposals, 'proposal', 'proposals'), plural(stats.files.length, 'document', 'documents'),
                          plural(stats.repos.length, 'repo', 'repos')].join(' · '));
            row('Purposes', tally(stats.by_purpose));
            if (Object.keys(stats.by_author).length > 1) row('Proposers', tally(stats.by_author));
            const here = stats.files.find(f => f.repo === this.hub() && f.path === e.path)?.proposals || 0;
            const pending = (this.docPending?.get(e.path)?.items || []).filter(x => x.basis === e.basis).length;
            row('This document', here + ' filed · ' + pending + ' pending');
            row('Reviews', stats.rejected + ' rejected · ' + plural(stats.notes, 'comment', 'comments'));
          }
          box.append(grid);
          if (stats === undefined) {
            const wait = document.createElement('div');
            wait.className = 'loading loading-dots loading-xs opacity-40';
            box.append(wait);
          } else if (stats === null) {
            const miss = document.createElement('div');
            miss.className = 'text-[12px] opacity-60';
            miss.textContent = 'The Text collection could not be read, so the run is not counted here.';
            box.append(miss);
          }
          if (b?.kind === 'run') {
            const a = document.createElement('a');
            a.className = 'link link-hover text-[13px] inline-flex items-center gap-1';
            a.href = this.textLabHref('?pane=runs&run=' + encodeURIComponent(b.run));
            a.target = '_blank';
            a.rel = 'noopener';
            a.innerHTML = '<i class="ph ph-flask"></i>';
            a.append('This run in Text Lab');
            box.append(a);
          }
          return box;
        },
        deckProposalForm(e, note, mode, holder, el){
          note.querySelector('[data-deck-proposal-form]')?.remove();
          const toast = window.Alpine?.store?.('toast');
          const form = document.createElement('div');
          form.dataset.deckProposalForm = mode;
          form.className = 'flex flex-col gap-1.5 mt-1';
          const ta = document.createElement('textarea');
          ta.className = 'textarea textarea-sm w-full text-[13px] leading-snug';
          ta.rows = 2;
          ta.placeholder = mode === 'reject' ? 'Why not (optional)' : 'Your comment';
          const row = document.createElement('div');
          row.className = 'flex justify-end gap-1.5';
          const btn = (label, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-xs ' + cls; b.textContent = label; return b; };
          const cancel = btn('Cancel', 'btn-ghost');
          const go = btn(mode === 'reject' ? 'Reject' : 'Save', mode === 'reject' ? 'btn-error btn-outline' : 'btn-primary');
          cancel.onclick = () => form.remove();
          go.onclick = async () => {
            const text = ta.value.trim();
            if (mode === 'comment' && !text) { ta.focus(); return; }
            go.disabled = true;
            try {
              const row = await this.writeProposalReview(e, mode === 'reject' ? { vote: 'down', note: text } : { note: text });
              if (mode === 'reject') {
                this.retireDeckProposal(e, el);
                holder.replaceWith(el);
                toast?.('check', 'Rejected' + (text ? ', with your reason' : ''), 'alert-success', 2500);
              } else {
                e.notes.push({ by: row.by, at: row.at, note: text });
                form.replaceWith(this.deckProposalComment(e.notes[e.notes.length - 1]));
                toast?.('check', 'Comment saved', 'alert-success', 2000);
              }
            } catch (err) {
              go.disabled = false;
              toast?.('warning', 'Not saved: ' + (err?.message || err), 'alert-error', 6000);
            }
          };
          row.append(cancel, go);
          form.append(ta, row);
          note.append(form);
          ta.focus();
        },
        tokenOk(){ const t = window.TOKEN; return !!t && !String(t).includes('🎟'); },
        b64(text){ return window.GH.toBase64(text); },
        // One appended line per act, the row shape Text Lab writes. A write that
        // races another re-reads and appends again rather than overwriting.
        async writeProposalReview(e, patch){
          const T = window.TextCollection;
          if (!T?.reviewLine || !e.fromId || !e.toId) throw new Error('this proposal carries no passage ids');
          if (!this.tokenOk()) throw new Error('a review needs a token that can write to mehrlander/home');
          const home = new window.GH({ token: window.TOKEN, repo: 'mehrlander/home', ref: 'main' });
          this._ghLogin ||= (await home.req('/user'))?.login || '';
          const row = { from: e.fromId, to: e.toId, by: this._ghLogin, at: new Date().toISOString(),
                        ...(patch.vote !== undefined ? { vote: patch.vote } : {}), ...(patch.note ? { note: patch.note } : {}) };
          const path = T.PATHS.reviews;
          for (let tries = 0; ; tries++) {
            let text = '', sha;
            try { const cur = await home.get(path, window.GH.FRESH); text = cur.text; sha = cur.sha; }
            catch (err) { if (err?.status !== 404) throw err; }
            if (text && !text.endsWith('\n')) text += '\n';
            const body = { message: 'Text review: ' + (patch.vote === 'down' ? 'reject' : 'comment') + ' on a proposal for '
                             + e.path + ' via Web Tools',
                           content: this.b64(text + T.reviewLine(row) + '\n'), branch: 'main', ...(sha ? { sha } : {}) };
            try { await home.req('contents/' + path, { method: 'PUT', body: JSON.stringify(body) }); return row; }
            catch (err) { if ((err?.status === 409 || err?.status === 422) && tries < 2) continue; throw err; }
          }
        },
        // The one block, swapped in the file as main holds it, committed with
        // the sha that was read: a file that moved since is refused, never
        // overwritten.
        async commitBlockSwap(path, from, to, message){
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: 'main' });
          const cur = await gh.get(path, window.GH.FRESH);
          const n = cur.text.split(from).length - 1;
          if (n !== 1) throw new Error(n ? 'the paragraph appears more than once in the file'
                                         : 'the paragraph has changed on main since this was proposed');
          const res = await gh.req('contents/' + path, { method: 'PUT', body: JSON.stringify({
            message, content: this.b64(cur.text.replace(from, () => to)), sha: cur.sha, branch: 'main' }) });
          for (const k of [...docCache.keys()]) if (k.endsWith(':' + path)) docCache.delete(k);
          return res?.commit?.sha || '';
        },
        async applyDeckProposal(e, holder, el, btn){
          const toast = window.Alpine?.store?.('toast');
          if (!this.tokenOk()) return toast?.('warning', 'Applying needs a token that can write to ' + this.hub(), 'alert-error', 5000);
          if (btn) btn.disabled = true;
          try {
            const sha = await this.commitBlockSwap(e.path, e.oldMd, e.newMd,
              'Apply a proposed ' + (e.purpose || e.kind) + ' to ' + e.path + ' via Web Tools'
              + (e.basis ? '\n\nBasis: ' + e.basis : ''));
            this.retireDeckProposal(e, el);
            this.showDeckApplied(e, holder, el, sha);
          } catch (err) {
            if (btn) btn.disabled = false;
            const moved = err?.status === 409 || err?.status === 422;
            toast?.('warning', 'Not applied: ' + (moved ? 'the file changed on main; reopen it and try again' : (err?.message || err)),
                    'alert-error', 8000);
          }
        },
        showDeckApplied(e, holder, el, sha){
          const body = document.createElement('div');
          body.className = 'prose prose-sm !max-w-none';
          body.innerHTML = window.marked ? window.marked.parse(e.newMd) : '';
          const bar = document.createElement('div');
          bar.className = 'flex items-center gap-2 text-[12px] opacity-70 mt-1';
          bar.dataset.deckProposalApplied = '';
          bar.innerHTML = '<i class="ph ph-check-circle text-success"></i>';
          bar.append('Applied to main' + (sha ? ' in ' + sha.slice(0, 7) : ''));
          const undo = document.createElement('button');
          undo.type = 'button';
          undo.className = 'btn btn-xs btn-ghost';
          undo.textContent = 'Undo';
          undo.onclick = async () => {
            undo.disabled = true;
            try {
              await this.commitBlockSwap(e.path, e.newMd, e.oldMd, 'Undo a proposed ' + (e.purpose || e.kind) + ' to ' + e.path + ' via Web Tools');
              this.retireDeckProposal(e, el, true);
              this.labelDeckProposal(el, e);
              holder.replaceWith(el);
            } catch (err) {
              undo.disabled = false;
              window.Alpine?.store?.('toast')?.('warning', 'Not undone: ' + (err?.message || err), 'alert-error', 6000);
            }
          };
          bar.append(undo);
          holder.replaceChildren(body, bar);
        },
        // Off the row badge, the deck's count and the paragraph's label once it
        // is applied or rejected; back on after an Undo.
        retireDeckProposal(e, el, restore = false){
          const p = this.docPending?.get(e.path);
          if (p && e.kind !== 'call') {
            const same = x => x.from === e.from && x.to === e.to;
            if (restore) { if (!p.items.some(same)) p.items.push(e._item || e); }
            else { e._item = p.items.find(same); p.items = p.items.filter(x => !same(x)); }
            p.staged = p.items.length;
            this.docPending = new Map(this.docPending);
          }
          if (!restore) {
            el.querySelector('[data-deck-proposal]')?.remove();
            el.classList.remove('outline', 'outline-1', 'outline-dashed', 'outline-offset-4',
                                'outline-[color-mix(in_oklab,var(--color-warning)_40%,transparent)]');
          }
          this._deck?.setActions?.(this.deckActions(e.path));
        },
        nextDeckProposal(){
          const box = this.deckBox();
          const chips = box ? [...box.querySelectorAll('[data-deck-proposal]')] : [];
          if (!chips.length) return;
          this._deckProposalAt = ((this._deckProposalAt ?? -1) + 1) % chips.length;
          const el = chips[this._deckProposalAt].parentElement;
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          this.markLead(el);
        },
        // The pending edits load after the registry and may land after the deck
        // has drawn the open slide; label it then rather than on the next swipe.
        remarkDeck(){
          const path = this.deckPath(), box = this.deckBox();
          if (!path || !box || this.deckSource(path).foreign) return;
          this._deck?.setActions?.(this.deckActions(path));
          if (this.deckReading(path) !== 'rendered' || box.querySelector('[data-deck-proposal]')) return;
          this.docDeckText(path).then(t => this.markDeckProposals(box, path, t)).catch(() => {});
        },
        docTitle(d){ return d.path.slice(d.path.lastIndexOf('/') + 1); },

        _deck: null,
        _deckKey: '',
        _deckFiles: null,
        _deckToken: 0,
        _deckSerial: 0,
        _deckReading: null,
        // docDeckRead, not docRead: the readership column's per-row accessor
        // (main's parallel work, merged 2026-08-07) already owns that name, and
        // a duplicate object key would shadow it silently.
        // A deck slide's path is a hub path, or owner/repo@ref:path for a file
        // in another repo (the Context tab's sources live in four). One parse,
        // so the fetch, the copied address and the link pass agree on which.
        deckSource(p){
          const a = window.RepoAddress.parse(p);
          return a?.ref ? { ...a, foreign: true }
                   : { repo: this.hub(), ref: useRef(), path: p, foreign: false };
        },
        async docDeckText(path){
          const src = this.deckSource(path);
          const key = src.repo + '@' + src.ref + ':' + src.path;
          if (!docCache.has(key)) {
            const gh = new window.GH({ token: window.TOKEN, repo: src.repo, ref: src.ref });
            docCache.set(key, (await gh.get(src.path)).text);
          }
          return docCache.get(key);
        },
        // The address a copied SECTION carries, assembled here because this is
        // the only place that knows all four parts: which repo the deck reads,
        // which ref it is pinned at, which file the slide is, and the blob URL a
        // person rather than a tool would open. mdDoc adds the line span.
        docDeckAddr(path){
          const src = this.deckSource(path);
          if (!src.foreign) return { repo: this.hub(), ref: useRef(), path, url: this.hubUrl(path) };
          return { repo: src.repo, ref: src.ref, path: src.path,
                   url: window.RepoAddress.github.blob(src.repo, src.ref, src.path) };
        },
        // The registries are a useful immediate seed, but not the authority for
        // whether a repository path exists: a skill can cite an unregistered
        // sibling. The recursive tree fills that gap once per ref. Failure is
        // non-fatal; authored links keep their ordinary GitHub href and inline
        // code remains inert unless the paths already in hand prove the match.
        deckKnownPaths(path){
          const out = new Set([
            path, SET_MANIFEST, ROUTES_MANIFEST, ROUTES_MODES, ROUTES_ROUTES,
            ROUTES_KINDS, ROUTES_PASTE, SUBJECTS, SHOWING_MECHANISMS, DOCS_MANIFEST,
            THEMES_GRAPH, CONV_DOC,
            TESTS_MANIFEST, AGENTS_MANIFEST, TOOLS_MANIFEST, KITS_MANIFEST, COMPONENTS_MANIFEST, SKILLS_MANIFEST, CTX_MANIFEST, CTX_TOPICS, LT_DATA,
            OUTPOSTS_MANIFEST, ACCOUNT_SKILLS_MANIFEST, OUTPOSTS_DOC, SKILL_ARCHIVE,
          ].filter(Boolean));
          const add = rows => { for (const r of rows || []) if (r?.path) out.add(r.path); };
          add(this.manifest?.items);
          add(this.docsReg?.documents);
          add(this.testsReg?.tests);
          add(this.toolsReg?.tools);
          add(this.kitsReg?.kits);
          add(this.componentsReg);
          add(this.skillsReg);
          add(this.agentsReg);
          add(this._deckFiles);
          return out;
        },
        async deckRepoPaths(path){
          const key = this.hub() + '@' + useRef();
          if (!repoPathCache.has(key)) {
            const seed = this.deckKnownPaths(path);
            repoPathCache.set(key, (async () => {
              try {
                const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
                const tree = await gh.req('git/trees/' + encodeURIComponent(gh.ref || useRef()) + '?recursive=1');
                for (const e of tree?.tree || []) if (e.type === 'blob' && e.path) seed.add(e.path);
              } catch { /* a registry-seeded reader is still useful offline */ }
              return seed;
            })());
          }
          const paths = await repoPathCache.get(key);
          for (const p of this.deckKnownPaths(path)) paths.add(p);
          return paths;
        },
        deckReading(path){ return this._deckReading?.[path] || 'rendered'; },
        deckCanRender(path){ return /\.(?:md|markdown|csv)$/i.test(path || ''); },
        async docDeckRead(host, path){
          const generation = (host.__deckRenderGeneration || 0) + 1;
          host.__deckRenderGeneration = generation;
          const reading = this.deckReading(path);
          const text = await this.docDeckText(path);
          const foreign = this.deckSource(path).foreign;
          const paths = reading === 'rendered' && !foreign ? await this.deckRepoPaths(path) : new Set();
          const scratch = host.ownerDocument.createElement('div');
          const actual = await renderDoc(scratch, path, text, this.docDeckAddr(path), reading);
          // A lazy rendered pass may finish after the reader has asked for raw.
          // Build off-DOM and commit only the newest request whose mode still
          // agrees with the file's state.
          if (host.__deckRenderGeneration !== generation || this.deckReading(path) !== reading) return host;
          host.replaceChildren(...scratch.childNodes);
          if (actual !== reading && this.deckCanRender(path)) {
            this._deckReading = { ...(this._deckReading || {}), [path]: actual };
            if (this.deckPath() === path) this._deck?.setActions?.(this.deckActions(path));
          }
          if (actual === 'rendered' && !foreign) window.mdDoc?.linkRepoFiles?.(host, {
            path,
            paths,
            href: (target, hash) => this.hubUrl(target) + (hash || ''),
            open: target => this.openDeckLink(target),
          });
          if (actual === 'rendered' && !foreign) this.markDeckProposals(host, path, text).catch(() => {});
          return host;
        },
        //
        // IT RECORDS WHEN IT IS DONE, because a caller that wants to point INSIDE
        // a slide has to wait for three async steps it cannot see: the fetch,
        // marked, and md-doc. landDeckHash below is that caller, and without
        // this it would scroll an empty box. Keyed by path plus the deck generation
        // rather than by index, since the index is the deck's, the path is the
        // file's, and a reopened child must not inherit a detached prior box.
        _slideReady: null,
        renderDocSlide(d, slide, token = this._deckToken){
          slide.innerHTML =
            '<div data-deck-content><div class="flex justify-center py-10">' +
            '<span class="loading loading-dots loading-md opacity-30"></span></div></div>';
          const box = slide.querySelector('[data-deck-content]');
          const done = this.docDeckRead(box, d.path)
            .catch(e => {
              box.innerHTML = '<div class="text-base text-error font-mono py-4">Load failed: '
                + esc(e?.message || e) + '</div>';
            })
            .then(() => box);
          (this._slideReady ||= new Map()).set(d.path, { token, promise: done });
          return done;
        },
        deckBox(){
          const h = this._deck;
          const i = h?.deck?.active?.() ?? 0;
          return h?.deck?.track?.children?.[i]?.querySelector?.('[data-deck-content]') || null;
        },
        async toggleDeckReading(){
          const path = this.deckPath();
          if (!this.deckCanRender(path)) return;
          const next = this.deckReading(path) === 'source' ? 'rendered' : 'source';
          this._deckReading = { ...(this._deckReading || {}), [path]: next };
          this._deck?.setActions?.(this.deckActions(path));
          const box = this.deckBox();
          if (!box) return;
          box.innerHTML = '<div class="flex justify-center py-10">'
            + '<span class="loading loading-dots loading-md opacity-30"></span></div>';
          const done = this.docDeckRead(box, path).catch(e => {
            box.innerHTML = '<div class="text-base text-error font-mono py-4">Load failed: '
              + esc(e?.message || e) + '</div>';
          }).then(() => box);
          (this._slideReady ||= new Map()).set(path, { token: this._deckToken, promise: done });
          return done;
        },
        async landDeckHash(path, hash){
          if (!hash) return;
          const box = await this.slideBox(path);
          if (!box) return;
          let id = String(hash).replace(/^#/, '');
          try { id = decodeURIComponent(id); } catch { /* keep the authored id */ }
          const target = [...box.querySelectorAll('[id]')].find(el => el.id === id);
          if (target) this.markLead(target);
        },
        async openDeckLink(target){
          if (!target?.path) return;
          const files = this._deckFiles || [];
          const at = files.findIndex(f => f.path === target.path);
          if (at >= 0) {
            this._deck?.deck?.build?.(at);
            this._deck?.deck?.go?.(at);
            return this.landDeckHash(target.path, target.hash);
          }
          const parent = this._deck;
          return this.openFileDeck([{ path: target.path }], 0, {
            icon: 'ph-file-text', key: 'linked:' + target.path,
            context: 'Linked file', parent,
            label: f => ({ title: this.docTitle(f), subtitle: f.path }),
            hash: target.hash || '',
          });
        },
        deckActions(path = this.deckPath()){
          const actions = [];
          if (this.deckCanRender(path)) {
            const source = this.deckReading(path) === 'source';
            const markdown = /\.(?:md|markdown)$/i.test(path || '');
            actions.push({
              icon: source ? 'ph-eye' : 'ph-code',
              title: source ? 'View rendered ' + (markdown ? 'Markdown' : 'table')
                            : 'View raw ' + (markdown ? 'Markdown' : 'CSV'),
              onClick: () => this.toggleDeckReading(),
            });
          }
          const proposed = this.deckReading(path) === 'rendered' ? this.deckEdits(path).length : 0;
          if (proposed) actions.push({ icon: 'ph-pencil-simple',
            title: this.plural(proposed, 'proposed edit') + ' on this document: go to the next',
            onClick: () => this.nextDeckProposal() });
          actions.push({ icon: 'ph-dots-three-vertical', title: 'Reference and actions',
            onClick: (_deck, btn) => this.openDeckMenu(btn) });
          return actions;
        },
        // ONE DECK FOR BOTH LISTS, and that is the point of the shape rather
        // than a saving. The Docs tab read a row here; Distribution reached
        // its file by NAVIGATING to the Files view, which is a route change and
        // not an overlay, so the list the reader was working through was gone and
        // the way back was the browser's. Two tabs in one view answered the same
        // tap two different ways. The deck is the better answer, because it keeps
        // the set, the reader's place in it, and the return path.
        //
        // A slide needs only `.path` (renderDoc decides the rendition by
        // extension and drops to a <pre> for source), so one renderer serves a
        // doc, a SKILL.md and a .py script alike. Kept as ONE function rather
        // than one per tab, since two would be two reading experiences a month
        // from now and nothing would report the drift.
        //
        // `start` is clamped here rather than at each call site: a findIndex miss
        // returns -1, and a deck opened at -1 is a blank first slide with the
        // pager already wrong.
        //
        // ONE LABELER, TWO READERS, which is what keeps the header and the
        // contents list from describing the same row two ways. `label(row)`
        // answers {title, subtitle, icon}; the HEADER takes the title and pairs
        // it with the locating half (the caller's context plus this file's
        // folder), and the CONTENTS list takes the title and the subtitle, which
        // is the gloss. The split is deliberate: a header answers "where am I"
        // and has one line to do it in, while a list is being scanned for "which
        // one did I want" and the subject is what answers that.
        // RE-AIM RATHER THAN STACK. Docked, the list stays on screen and stays
        // clickable, so a second tap is the ordinary case rather than the odd one,
        // and opening a second deck over the first would bury the reader one Back
        // press deeper for every row they looked at. Same list and a deck already
        // open: go to that slide. `key` is what "same list" means, since the two
        // tabs hand in different sets and the Docs tab a different one per folder.
        // A different key closes and reopens, which is the honest answer: the
        // pager, the title and the swipe range all belong to the old set.
        async openFileDeck(files, start, o){
          if (!files?.length) return;
          const { icon, key, context = '', label, parent = null, hash = '' } = o || {};
          start = Math.max(0, Math.min(start, files.length - 1));
          if (!parent && this._deck && this._deckKey === key) {
            this._deck.deck.go(start);
            return hash ? this.landDeckHash(files[start].path, hash) : this._deck;
          }
          const previous = parent
            ? { deck: this._deck, key: this._deckKey, files: this._deckFiles, token: this._deckToken }
            : null;
          if (!parent) this._deck?.close();
          if (!window.swipeDeck && window.gh?.load) {
            try { await window.gh.load('kits/swipe-deck.js'); } catch { /* fall through */ }
          }
          if (!window.swipeDeck) return this.openHubFile(files[start].path);
          const at = (i) => files[i] || {};
          const lab = (i) => (label ? label(at(i), i) : null) || {};
          const dirOf = (i) => {
            const path = at(i).path || '';
            const j = path.lastIndexOf('/');
            return j < 0 ? '' : path.slice(0, j);
          };
          const crumb = (i) => [context, dirOf(i)].filter(Boolean).join(' · ');
          // Named rather than "Open": where a link goes is worth saying, which is
          // the same reason the kit lets a link carry its own mark.
          const ghAt = (i) => ({ href: this.docDeckAddr(at(i).path || '').url, icon: 'ph-github-logo',
                                 title: 'Open ' + (at(i).path || '') + ' on GitHub' });
          this._deckKey = key;
          this._deckFiles = files;
          const token = ++this._deckSerial;
          this._deckToken = token;
          let handle = null;
          const opts = {
            count: files.length,
            start,
            title: lab(start).title || this.docTitle(at(start)),
            subtitle: crumb(start),
            icon,
            link: ghAt(start),
            index: (i) => ({ title: lab(i).title || this.docTitle(at(i)),
                             subtitle: lab(i).subtitle || '', icon: lab(i).icon || '' }),
            actions: this.deckActions(at(start).path),
            render: (i, slide) => this.renderDocSlide(files[i], slide, token),
            onSlide: (i) => {
              this.closeDeckMenu();
              const h = handle;
              if (!h) return;
              h.setTitle(lab(i).title || this.docTitle(at(i)));
              h.setSubtitle(crumb(i));
              h.setLink(ghAt(i));
              h.setActions?.(this.deckActions(at(i).path));
            },
            onClose: () => {
              this.closeDeckMenu();
              // Alpine proxies an assigned plain handle, so object identity is
              // not stable across `this._deck = handle`. A scalar generation is.
              if (this._deckToken !== token) return;
              this._deck = previous?.deck || null;
              this._deckKey = previous?.key || '';
              this._deckFiles = previous?.files || null;
              this._deckToken = previous?.token || 0;
            },
          };
          handle = parent && window.swipeDeck.drill
            ? window.swipeDeck.drill(parent, opts)
            : window.swipeDeck.open({ ...opts, back: !!parent });
          this._deck = handle;
          handle?.setActions?.(this.deckActions(at(start).path));
          if (hash) queueMicrotask(() => this.landDeckHash(at(start).path, hash));
          return handle;
        },

        // ── The reference menu ────────────────────────────────────────────────
        //
        // What the slide's old strip did, in the one place a phone has room for
        // it. Four of the five rows answer the same question the strip never
        // asked: how does a reader take this file WITH them. The estate has one
        // spelling for that, `owner/repo[@ref]:path`, which a toss, a stage and a
        // data view all read, so "copy address" hands over the qualified form
        // rather than a path that means nothing outside this repo. Copying the
        // contents costs no fetch: the slide already read the file into docCache,
        // keyed by the same ref this menu quotes.
        //
        // The fifth row is the strip's "files view" door, and it keeps its words.
        // As a bare icon in the header it would promise a direction and name no
        // destination, which on a surface with no tooltips is a worse trade than
        // one extra row in a menu the reader opened on purpose.
        _deckMenu: null,
        deckPath(){
          const i = this._deck?.deck?.active?.() ?? 0;
          return this._deckFiles?.[i]?.path || '';
        },
        deckAddress(path){ return this.hub() + '@' + useRef() + ':' + path; },
        // The address as a HINT, which is a different job from the address. The
        // row still copies all forty characters of the SHA, the one place the
        // conventions call being approximately right being wrong; this line only
        // has to let a reader recognize what they are about to copy.
        //
        // So it is budgeted from the RIGHT, which is the lesson kits/file-deck.js
        // learned about a deep path: CSS truncates from the right,
        // so the untouched address spent its whole width on `owner/repo@` plus
        // thirty-three characters of hex and dropped `:docs/APP.md`, the only
        // part that says WHICH FILE. Shortening the SHA was not enough on a
        // phone; the owner and repo had to go too, and they are the third a
        // reader of this menu already knows, since every row in the deck is this
        // hub's. The leading ellipsis says the copied value is longer.
        deckAddressHint(path){
          const ref = useRef();
          return '…@' + (/^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref) + ':' + path;
        },
        async deckCopy(text, said){
          const toast = window.Alpine?.store?.('toast');
          try {
            await navigator.clipboard.writeText(text);
            toast?.('check', said, 'alert-success', 2000);
          } catch (e) {
            toast?.('warning', 'Could not copy: ' + (e?.message || e), 'alert-error', 4000);
          }
        },
        closeDeckMenu(){
          if (!this._deckMenu) return;
          this._deckMenu.destroy();
          this._deckMenu = null;
        },
        openDeckMenu(btn){
          if (this._deckMenu) return this.closeDeckMenu();   // the button toggles
          const host = this._deck?.el;
          const path = this.deckPath();
          if (!host || !path) return;
          const rows = [
            { icon: 'ph-at', label: 'Copy address', hint: this.deckAddressHint(path),
              full: this.deckAddress(path),
              run: () => this.deckCopy(this.deckAddress(path), 'Address copied') },
            { icon: 'ph-file-text', label: 'Copy path', hint: path,
              run: () => this.deckCopy(path, 'Path copied') },
            { icon: 'ph-link-simple', label: 'Copy GitHub link',
              hint: 'the blob at ' + (/^[0-9a-f]{40}$/.test(useRef()) ? useRef().slice(0, 7) : useRef()),
              run: () => this.deckCopy(this.hubUrl(path), 'Link copied') },
            { icon: 'ph-clipboard-text', label: 'Copy contents', hint: 'the file as it reads here',
              run: async () => {
                await this.deckCopy(await this.docDeckText(path) || '', 'Contents copied');
              } },
            { icon: 'ph-arrow-square-out', label: 'Open in the files view',
              hint: 'for history and editing', sep: true,
              run: () => { this._deck?.close(); this.openHubFile(path); } },
          ];
          const menu = document.createElement('div');
          menu.className = 'absolute z-30 w-64 max-w-[calc(100%-1rem)] overflow-hidden rounded-xl '
            + 'border border-base-300 bg-base-100 shadow-xl';
          // IT HANGS OFF ITS OWN BUTTON. Pinned to the panel's right edge it
          // dropped from under the counter pill, two controls away from the thing
          // that opened it, which reads as a panel that arrived on its own. The
          // kit hands an action its button for exactly this. Falling back to the
          // header's measured height keeps it sane if a caller ever fires the
          // action from somewhere other than the header.
          const box = host.getBoundingClientRect();
          const r = btn?.getBoundingClientRect?.();
          menu.style.top = ((r ? r.bottom - box.top : (host.querySelector('.sd-header')?.offsetHeight || 56)) + 4) + 'px';
          menu.style.right = Math.max(8, r ? box.right - r.right : 8) + 'px';
          for (const r of rows) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-base-200/70 '
              + (r.sep ? 'border-t border-base-300' : '');
            // The elided hint in full, for a reader with a pointer. A phone gets
            // nothing from this and loses nothing by it.
            if (r.full) b.dataset.titleTip = r.full;
            b.innerHTML = '<i class="ph ' + r.icon + ' mt-0.5 shrink-0 text-base text-base-content/50"></i>'
              + '<span class="min-w-0 flex-1"><span class="block text-sm">' + esc(r.label) + '</span>'
              + '<span class="block truncate text-xs text-base-content/50">' + esc(r.hint || '') + '</span></span>';
            b.addEventListener('click', () => { this.closeDeckMenu(); r.run(); });
            menu.append(b);
          }
          // Dismissal, and the Escape half is not decoration: the deck listens for
          // Escape on the window to close itself, so without a capture-phase
          // listener here the key would take the whole takeover down while a menu
          // was the only thing the reader meant to shut.
          const away = (e) => { if (!menu.contains(e.target)) this.closeDeckMenu(); };
          const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.closeDeckMenu(); } };
          this._deckMenu = {
            el: menu,
            destroy(){
              document.removeEventListener('pointerdown', away, true);
              document.removeEventListener('keydown', key, true);
              menu.remove();
            },
          };
          host.append(menu);
          // Next frame, so the click that opened this does not immediately close it.
          requestAnimationFrame(() => {
            document.addEventListener('pointerdown', away, true);
            document.addEventListener('keydown', key, true);
          });
        },
      };
    },
  };
})();
