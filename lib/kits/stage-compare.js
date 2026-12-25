// kits/stage-compare.js: two staged files compared (window.StageCompare): a deck
// one level below the reader, the pair on each slide, three ways to read the
// difference, the copy of it, and the review asks. kits/text-diff.js finds the
// difference.
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.

// The comparison's review-prompts panel: a fixed set of general review asks,
// shown once a diff has run. Each copies the two compared texts plus the
// diff, with that prompt's specific ask appended, for pasting into a
// separate chat as a second, independent review. Bespoke (document-specific)
// prompts ride the stage link's &prompts= commentary (see StageLink); the
// panel shows those first, then this fixed set.
const DIFF_PROMPTS = [
  ['Tighten it', 'Read the edit above without losing any information. Where can this be tightened further? Point to specific sentences or phrases that could be cut, and say what would be lost or gained by cutting them.'],
  ['Fresh-eyes clarity', 'Read this as someone new to the topic. Where does it lose you, assume too much, or need more context?'],
  ['Consistency check', 'Does the edited version stay consistent with the original in tone, terminology, and claims? Flag anything that drifted.'],
  ['Fact and logic check', 'Check the edit for factual, numerical, or logical errors relative to the original. Call out anything that does not hold up.'],
  ['Was it worth it', 'Compare the two versions plainly. Does the edit make the document better, or just different? Would you have made this edit?'],
  ['Open critique', 'Give an unprompted, honest critique of this edit. What would you push back on?'],
];
window.StageCompare = {
  members({ asJob }) {
    const { fmtRepo } = window.StageLink;
    return {
      _cmpDeck: null,
      // One resolved compare per BUILT slide of the COMPARISON deck, keyed by
      // slide index. That deck mounts three slides at once and each one's pair
      // is its own, so this is what keeps them from racing over `diffA` and
      // `diffB`. Emptied with the deck; a released slide drops its entry with it.
      _cmpDiffs: {},
      _cmpOpening: false,  // openCompare is between its tap and its deck
      _cmpReplacing: false,
      diffRows: null,      // [{t:'ctx'|'add'|'del', line}] | null
      diffStat: '',
      diffBusy: false,
      diffCopied: false,
      promptCopiedIdx: -1,
      _diffTextA: '', _diffTextB: '',  // the two sides' text from the last runDiff
      _diffOps: null, _diffAl: null, _diffBl: null,  // and its alignment, for the patch
      // Lines of context around each hunk, Patch view only. The kit takes the
      // number, so this is a control rather than logic. Three is git's default
      // and the one a reader recognises; `all` is the whole file, which is what
      // you want when the patch is going to a person rather than to `git apply`.
      cmpContext: 3,
      cmpContexts: [0, 3, 8, 999],
      // Keyed off StageLink.VIEWS so the picker and the link grammar cannot drift:
      // a view the link can carry is a view the picker offers, and the reverse.
      cmpViews: window.StageLink.VIEWS.map(key => ({
        unified: { key, label: 'Unified', icon: 'ph-rows' },
        split:   { key, label: 'Split',   icon: 'ph-columns' },
        patch:   { key, label: 'Patch',   icon: 'ph-file-text' },
      }[key])),
      setCmpView(key) {
        if (key === this.cmpView) return;
        this.cmpView = key;
        this._cmpRebuild();
      },
      setCmpContext(n) {
        if (n === this.cmpContext) return;
        this.cmpContext = n;
        this._cmpRebuild();
      },
      // THE PICKER'S ROWS: every staged item except the one you are on, each
      // named and placed. The origin line is not decoration: two staged items
      // can share a filename across repos or refs, and the bare name is then the
      // one thing that cannot tell them apart.
      compareOptions(at) {
        const i = at == null ? (this.reader ? this.reader.i : 0) : at;
        const out = [];
        this.items.forEach((it, n) => {
          if (n === i) return;
          out.push({
            key: this.itemKey(it),
            label: this.itemName(n),
            note: it.local ? 'local' : fmtRepo(it),
          });
        });
        return out;
      },
      // Choosing re-pairs every slide, so it rebuilds: render() reads the pair,
      // and nothing else should have to know both shapes. '' returns to the
      // neighbour default.
      compareWith(key) {
        this.compareKey = key || '';
        this.compareOpen = false;
        this._cmpRebuild();
      },

      // ── The comparison is a LEVEL, not a mode ─────────────────────────
      //
      // NOT A MODE over the reader's own deck, and the header's ✕ is why: it
      // dismisses the overlay, so from inside a mode it reads as "leave the
      // comparison" and does "leave the file as well", which puts the wrong
      // meaning on the one control every reader reaches for.
      //
      // So the comparison DRILLS: a deck one level down, covering the reader,
      // with the kit's own conventions for the return path. `drill()` turns
      // the dismiss into a back chevron, prefixes the parent's title onto the
      // crumb, and the module-level stack makes Escape and the phone Back
      // button pop one level rather than the lot. Nothing here is new
      // machinery, and it is the shape the estate already uses one floor up
      // (a branch takeover drills into kits/file-deck.js) and inside this very
      // component (openTransform drills the workbench off this same reader).
      //
      // It is a deck of N rather than one, because a pinned B against a moving
      // A is a real reading: "each of these against the reference." So the
      // comparison walks the same set the reader does, one lens down.
      async openCompare(at) {
        if (!this._rDeck || this.items.length < 2) return;
        // `_cmpOpening` and not just `_cmpDeck`, because the handle is only
        // assigned after the kit may have been fetched: on a page that loads
        // swipe-deck lazily, two taps land two drills, and the second covers
        // the first with nothing able to reach it. The app boots the kit in the
        // pre-build and so never gets that far, which is exactly why it would
        // have gone unnoticed there.
        if (this._cmpDeck || this._cmpOpening) return;
        this._cmpOpening = true;
        try { await this._openCompare(at); } finally { this._cmpOpening = false; }
      },
      async _openCompare(at) {
        const core = this._rDeck.deck;
        const i = at == null ? core.active() : Math.max(0, Math.min(this.items.length - 1, at));
        // Each comparison keeps its own diffs: one closed by Back lets its
        // slides go a moment later, when another may be open.
        const diffs = {};
        let own = null;
        const opts = {
          count: this.items.length,
          start: i,
          icon: 'ph-git-diff',
          title: this.readerPairLabel(i),
          // The comparisons, one row per pair. This deck indexes the same set
          // the reader does (see the note in onClose), so the list is the same
          // walk seen against its pairs rather than a second set to learn.
          index: (n) => ({ title: this.readerPairLabel(n) }),
          render: (n, slide) => this._cmpRender(n, slide),
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          release: (n, el) => { el.replaceChildren(); delete diffs[n]; },
          onClose: () => {
            if (Alpine.raw(this._cmpDeck) !== own) return;
            const landed = own ? own.deck.active() : null;
            this._cmpDeck = null; this._cmpDiffs = {}; this.compareOpen = false;
            if (this._cmpReplacing) return;
            // BRING THE READER BACK TO WHERE THEY GOT TO, which deviates from
            // the kit's default ("the parent, exactly where you left it") on
            // purpose. That default is right when parent and child index
            // different things, as a branch does against its files. Here they
            // index the SAME set: comparison n is the file at n seen against
            // its pair, so returning to where you entered would silently
            // discard the walk.
            if (landed != null && this._rDeck) {
              this._rDeck.deck.go(landed);
              this.reader = { ...this.reader, i: landed, name: this._rName(landed),
                               note: this._rNotes[landed] || '' };
              this._rSyncChrome(landed);
            }
          },
        };
        if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js', { retry: true });
        if (!window.swipeDeck || !this._rDeck) return;
        this._cmpDiffs = diffs;
        this._cmpDeck = own = window.swipeDeck.drill(this._rDeck, opts);
        this._cmpDeck.deck.onSlide((n) => this._cmpSyncChrome(n));
        this._cmpSyncChrome(i);
      },
      // Take the comparison down without letting its close carry the reader
      // anywhere: the caller is about to reposition or replace the reader
      // itself. Same distinction, and the same reason, as _rDrop's.
      _cmpDrop() {
        if (!this._cmpDeck) return;
        this._cmpReplacing = true;
        try { this._cmpDeck.drop(); } finally { this._cmpReplacing = false; }
        this._cmpDeck = null; this._cmpDiffs = {};
      },
      // Everything mounted, thrown away and built again around where the reader
      // is. The PICK asks for this: it changes what every slide compares, which
      // is a property of the deck rather than of the one slide in front of you.
      _cmpRebuild() {
        if (!this._cmpDeck) return;
        const core = this._cmpDeck.deck;
        for (let i = 0; i < core.count; i++) core.drop(i);
        const a = core.active();
        core.build(a - 1); core.build(a); core.build(a + 1);
        this._cmpSyncChrome(a);
      },
      _cmpSyncChrome(n) {
        const h = this._cmpDeck;
        if (!h) return;
        // The one place the reader's position becomes the published pair. It
        // runs here rather than only on render because a slide is built once
        // and stepping back to it renders nothing, so a step would otherwise
        // leave the copy and the handoff aimed at the slide before it.
        this._rPublishDiff(n);
        h.setTitle(this.readerPairLabel(n));
        const d = this._cmpDiffs[n];
        h.setSubtitle(d?.error ? 'not compared' : d?.stat || 'comparing');
        // The comparison walks the same set one lens down, and side A is the
        // position, so the sidebar keeps following the reader through it. What
        // it is compared AGAINST stays out of the announcement for the reason
        // `_rChan` gives: this deck owns that choice.
        this._rSay(n);
      },

      // The diff slide, carrying everything a comparison needs: the tagged
      // rows, the copy, the hand-off to the Diff page, and the review prompts
      // (link-carried bespoke asks first, then the fixed set).
      async _cmpRender(i, slide) {
        const H = window.swipeDeck.h;
        const pr = this.readerPair(i);
        if (!pr) { slide.append(this._rNote('Stage two files to compare.', '')); return; }
        const [a, b] = pr;
        // THIS SLIDE'S COMPARE, held on this slide. See _rDiff for what the
        // shared fields did to three concurrent builders.
        const mine = slide.__cmp = {};
        let d = null, error = '';
        try { d = await this._rDiff(a, b); } catch (e) { error = e?.message || String(e); }
        // Backed out while loading, or drawn again since: the later drawing stands.
        if (!slide.isConnected || slide.__cmp !== mine) return;
        this._cmpDiffs[i] = d || { error };
        // Stored BEFORE the sync, since the sync publishes from this map and
        // would otherwise read the active slide as still unresolved and drop
        // the rows it had just computed.
        this._cmpSyncChrome(this._cmpDeck?.deck.active() ?? i);
        const box = H('div', { class: 'flex flex-col h-full w-full min-w-0 overflow-auto p-3 gap-2' });

        // ── THE PAIR, WITH ITS SECOND HALF PICKABLE ──────────────────────
        //
        // A is stated and B is a control, because that is the shape of the
        // question: you are reading this one, against what? The two halves
        // therefore do not look alike, and should not: a label that opened a
        // menu would be a control the reader has no reason to try.
        //
        // The list opens IN FLOW, under the bar, rather than floating over it.
        // The slide is an `overflow-auto` box, so an absolutely-positioned panel
        // is clipped by the very scroll container it sits in; and on a phone a
        // deck slide is the whole screen, where a floating menu anchored to a
        // button near the top edge is the harder thing to hit. Pushing the diff
        // down for as long as the list is open costs nothing, since the reader
        // opened it to choose rather than to read.
        const bar = H('div', { class: 'flex items-center gap-1.5 flex-wrap shrink-0' },
          H('span', { class: 'font-mono text-base truncate' }, this.itemName(a)),
          H('i', { class: 'ph ph-arrows-left-right opacity-40 shrink-0' }));
        const pickBtn = H('button', {
          class: 'flex items-center gap-1 min-w-0 rounded px-1 py-0.5 font-mono text-base '
               + 'hover:bg-base-200 transition-colors',
          'data-title-tip': 'Compare against another staged file',
        }, H('span', { class: 'truncate' }, this.itemName(b)),
           H('i', { class: 'ph shrink-0 text-xs opacity-50 '
                         + (this.compareOpen ? 'ph-caret-up' : 'ph-caret-down') }));
        pickBtn.addEventListener('click', () => {
          this.compareOpen = !this.compareOpen;
          this._cmpRebuild();
        });
        bar.append(pickBtn);
        // Only where the reader has actually chosen: the default pair is not a
        // state to be returned from, so offering the return would be one more
        // control saying nothing.
        if (this.compareIndex() >= 0) {
          const clear = H('button', { class: 'btn btn-ghost btn-xs px-1 shrink-0',
                                      'data-title-tip': 'Back to the next file along' },
            H('i', { class: 'ph ph-x' }));
          clear.addEventListener('click', () => this.compareWith(''));
          bar.append(clear);
        }
        bar.append(H('span', { class: 'grow' }));
        if (d) {
          // COPY WHAT YOU ARE LOOKING AT. In Patch it hands over the real
          // unified diff, which is the whole reason that view exists; in the
          // other two it hands over the tagged block. One button, and its title
          // says which, rather than two buttons for one verb.
          const patchView = this.cmpView === 'patch';
          const copy = H('button', { class: 'btn btn-ghost btn-sm gap-1',
            'data-title-tip': patchView ? 'Copy the unified patch' : 'Copy the compare as a tagged block' },
            H('i', { class: 'ph ph-copy' }), H('span', { class: 'hidden sm:inline' }, 'Copy'));
          // copyDiff reads the PUBLISHED pair, which is right rather than lax:
          // the only copy button a reader can reach is the one on the slide in
          // front of them, and that slide is what publishing follows.
          copy.addEventListener('click', async () => {
            if (!await this.copyDiff()) return;
            copy.firstChild.className = 'ph ph-check';
            setTimeout(() => { copy.firstChild.className = 'ph ph-copy'; }, 1200);
          });
          bar.append(copy);
        }
        // Built from THIS slide's pair rather than the published one, so a
        // neighbour's link addresses the neighbour's files.
        const handoff = this._diffHandoffFor(a, b);
        if (handoff) bar.append(H('a', {
          class: 'btn btn-ghost btn-sm gap-1', href: handoff, target: '_blank', rel: 'noopener',
          'data-title-tip': 'Open this pair in the Diff page: split view, word-level highlighting, folding, a real patch',
        }, H('i', { class: 'ph ph-arrow-square-out' }), H('span', { class: 'hidden sm:inline' }, 'Open in Diff')));
        box.append(bar);

        // The open list. Every other staged item, each with where it came from,
        // because two staged items can share a filename across repos or refs and
        // the name alone is then the one thing that cannot tell them apart.
        if (this.compareOpen) {
          const list = H('div', { class: 'border border-base-300 rounded-lg overflow-hidden shrink-0 max-h-[45vh] overflow-y-auto' });
          const opts = this.compareOptions(i);
          if (!opts.length) {
            list.append(H('div', { class: 'px-2.5 py-2 text-base opacity-50' },
              'Nothing else is staged to compare against.'));
          }
          for (const o of opts) {
            const on = o.key === this.compareKey;
            const row = H('button', {
              class: 'w-full flex items-center gap-2 px-2.5 py-2 text-left border-t border-base-200 '
                   + 'first:border-t-0 transition-colors '
                   + (on ? 'bg-primary/10' : 'hover:bg-base-200'),
            }, H('i', { class: 'ph shrink-0 ' + (o.note === 'local' ? 'ph-file-dashed text-warning' : 'ph-file-code opacity-40') }),
               H('span', { class: 'min-w-0 flex-1' },
                 H('span', { class: 'block truncate font-mono text-base' + (on ? ' font-semibold' : '') }, o.label),
                 H('span', { class: 'block truncate text-sm opacity-50' }, o.note)),
               ...(on ? [H('i', { class: 'ph ph-check text-primary shrink-0' })] : []));
            row.addEventListener('click', () => this.compareWith(on ? '' : o.key));
            list.append(row);
          }
          box.append(list);
        }

        // ── THE VIEW PICKER, and the three readings behind it ──────────
        //
        // One alignment, three ways to read it, which is why the ops are kept
        // rather than only the flattened rows. Unified is the reading surface's
        // default shape; split is what a wide screen buys; patch is the form
        // another tool will accept. A segmented pill, the same control the app
        // uses for its view switches, so nothing here is a new idiom.
        if (d) {
          const pill = H('div', { class: 'flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit shrink-0', role: 'tablist' });
          for (const v of this.cmpViews) {
            const on = v.key === this.cmpView;
            const b = H('button', {
              role: 'tab',
              class: 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-base font-medium transition-colors '
                   + (on ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'),
            }, H('i', { class: 'ph text-lg ' + v.icon }),
               H('span', { class: 'hidden sm:inline' }, v.label));
            b.addEventListener('click', () => this.setCmpView(v.key));
            pill.append(b);
          }
          box.append(pill);
          // ONLY IN PATCH, because context is a property of a patch and not of
          // the other two: unified and split already show every line, so a
          // control that changed nothing would be a control that lies.
          if (this.cmpView === 'patch') {
            const ctx = H('div', { class: 'flex items-center gap-1.5 shrink-0 text-base' },
              H('span', { class: 'text-base-content/50' }, 'Context'));
            const grp = H('div', { class: 'flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5' });
            for (const n of this.cmpContexts) {
              const on = n === this.cmpContext;
              const b = H('button', {
                class: 'px-2 py-0.5 rounded-md font-mono transition-colors '
                     + (on ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'),
              }, n === 999 ? 'all' : String(n));
              b.addEventListener('click', () => this.setCmpContext(n));
              grp.append(b);
            }
            ctx.append(grp);
            box.append(ctx);
          }
        }

        if (error) box.append(this._rNote('Could not compare them: ' + error, ''));

        // A block that could not be aligned is said, not swallowed: the kit
        // reports it and every view is drawn from the same compromised ops.
        if (d && d.warn) box.append(H('div',
          { class: 'flex items-center gap-1.5 text-base text-warning shrink-0' },
          H('i', { class: 'ph ph-warning shrink-0' }), H('span', {}, d.warn)));

        if (d && this.cmpView === 'unified') {
          const rows = H('div', { class: 'overflow-auto font-mono text-base leading-snug border border-base-300 rounded bg-base-200/40 whitespace-pre shrink-0' });
          for (const r of d.rows) rows.append(H('div', {
            class: 'px-2 ' + (r.t === 'add' ? 'bg-success/10 text-success' : r.t === 'del' ? 'bg-error/10 text-error' : 'text-base-content/50'),
          }, (r.t === 'add' ? '+ ' : r.t === 'del' ? '- ' : '  ') + r.line));
          box.append(rows);
        }

        if (d && this.cmpView === 'split') box.append(this._cmpSplit(d));

        if (d && this.cmpView === 'patch') {
          const text = window.textDiff.patch(d.ops, d.al, d.bl, {
            context: this.cmpContext, nameA: this.itemName(a), nameB: this.itemName(b),
          });
          const pre = H('div', { class: 'overflow-auto font-mono text-base leading-snug border border-base-300 rounded bg-base-200/40 whitespace-pre shrink-0' });
          if (!text) {
            pre.append(H('div', { class: 'px-2 py-1 opacity-50' }, 'The two sides are identical.'));
          } else {
            for (const r of window.textDiff.patchRows(text)) pre.append(H('div', {
              class: 'px-2 ' + (r.t === 'add' ? 'bg-success/10 text-success'
                              : r.t === 'del' ? 'bg-error/10 text-error'
                              : r.t === 'hunk' ? 'bg-info/10 text-info'
                              : r.t === 'meta' ? 'text-base-content/40' : 'text-base-content/50'),
            }, r.line || ' '));
          }
          box.append(pre);
        }

        if (d) {
          const list = H('div', { class: 'border border-base-300 rounded-lg overflow-hidden shrink-0' });
          (this.diffPrompts || []).forEach((p, idx) => {
            const mark = H('i', { class: 'ph ph-copy opacity-40 shrink-0' });
            const btn = H('button', {
              class: 'w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-base hover:bg-base-200 border-t border-base-300 first:border-t-0',
              'data-title-tip': p.ask,
            }, H('span', { class: 'flex items-center gap-1.5 min-w-0' },
                 ...(p.bespoke ? [H('i', { class: 'ph ph-sparkle text-primary/70 shrink-0', 'data-title-tip': 'Tailored to this edit, carried on the link' })] : []),
                 H('span', { class: 'font-semibold truncate' }, p.label)),
               mark);
            btn.addEventListener('click', async () => {
              if (!await this.copyPrompt(p.ask, idx)) return;
              mark.className = 'ph ph-check text-success shrink-0';
              setTimeout(() => { mark.className = 'ph ph-copy opacity-40 shrink-0'; }, 1200);
            });
            list.append(btn);
          });
          box.append(list);
        }
        slide.append(box);
      },

      // ── Split: the same alignment, two columns ─────────────────────────
      //
      // A CSS grid, not two scrolling panes, because the grid is what
      // guarantees the sides stay level: a row is one grid row, so a long line
      // on the left cannot slide the right out of step with it. Same reasoning
      // as pages/diff-tool.html's, expressed in Tailwind rather than a
      // stylesheet, since the house rule here is no vanilla CSS.
      //
      // Paired changes read as ONE row (a delete beside its insert), which is
      // what makes side-by-side worth the width; a run of deletes with no
      // matching insert leaves the other side blank. Inside such a pair the
      // word marks come from textDiff.wordParts, tokens rather than markup for
      // the same no-stylesheet reason.
      _cmpSplit(d) {
        const H = window.swipeDeck.h;
        const grid = H('div', {
          class: 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-px overflow-auto '
               + 'font-mono text-base leading-snug border border-base-300 rounded bg-base-300/40 shrink-0',
        });
        const TINT = { add: 'bg-success/10 text-success', del: 'bg-error/10 text-error',
                       ctx: 'bg-base-100 text-base-content/50', none: 'bg-base-200/30' };
        // TENS ONLY. This app's stylesheet generates opacity in multiples of
        // ten, so a `/25` background falls back to transparent and paints
        // nothing at all, which reads as "subtle" rather than as broken.
        const MARK = { del: 'bg-error/30 rounded-sm', add: 'bg-success/30 rounded-sm' };
        // One side of one row. `parts` renders a word-diffed pair; a plain line
        // is one unmarked part, so both go through the same builder.
        const cell = (kind, parts) => H('div',
          { class: 'px-2 whitespace-pre-wrap break-words ' + TINT[kind] },
          ...(parts.length ? parts : [{ text: ' ', mark: '' }]).map(pt =>
            pt.mark ? H('span', { class: MARK[pt.mark] }, pt.text) : H('span', {}, pt.text)));
        const plain = (t) => [{ text: t == null ? '' : t, mark: '' }];

        const ops = d.ops;
        for (let i = 0; i < ops.length;) {
          const op = ops[i];
          if (op.type === 'eq') {
            grid.append(cell('ctx', plain(d.al[op.a])), cell('ctx', plain(d.bl[op.b])));
            i++;
            continue;
          }
          const dels = [], adds = [];
          while (i < ops.length && ops[i].type === 'del') dels.push(d.al[ops[i++].a]);
          while (i < ops.length && ops[i].type === 'add') adds.push(d.bl[ops[i++].b]);
          for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
            const L = k < dels.length ? dels[k] : null;
            const R = k < adds.length ? adds[k] : null;
            // Both sides present is a CHANGED line, so the words inside it are
            // worth marking; one side alone is a whole line added or removed
            // and marking every word of it says nothing.
            const w = (L != null && R != null) ? window.textDiff.wordParts(L, R) : null;
            grid.append(
              L == null ? cell('none', plain('')) : cell('del', w ? w.lh : plain(L)),
              R == null ? cell('none', plain('')) : cell('add', w ? w.rh : plain(R)));
          }
        }
        return grid;
      },

      // Line diff via kits/text-diff.js, which is patience diff, so no pair is
      // refused; a block past its cap degrades to a replacement run and sets
      // `lastWarning`, which the caller surfaces. Returns [{t:'ctx'|'add'|'del', line}]
      // with full context, since the row set here IS the whole compare.
      diffLines(aText, bText) {
        if (!window.textDiff) throw new Error('text-diff kit not loaded');
        const a = String(aText).split('\n'), b = String(bText).split('\n');
        return textDiff.rows(textDiff.lines(a, b), a, b);
      },

      // One side's text: a local text item reads its held text, a ref reads
      // from its origin. Reads the bundle's content cache first: it is keyed
      // by itemKey and holds exactly this, so a diff over a stage whose bundle
      // has already built costs nothing. That is what lets the diff just run
      // when the lens opens instead of waiting behind a button.
      async diffSide(it) {
        if (!it) throw new Error('nothing selected');
        if (it.correspondenceText != null) return it.correspondenceText;
        if (it.local) {
          if (!it.isText) throw new Error(it.name + ' is binary');
          return it.text || '';
        }
        return this._cache[this.itemKey(it)] ?? (await asJob('read a file to compare', 'tap', () => this.srcGh(it.repo, it.ref).get(it.path))).text;
      },
      // A change to the A/B selection makes the shown diff stale: its rows and
      // stored text are from the last runDiff, but the
      // copy actions label their header from the CURRENT selection, so a copy
      // taken without re-running would name one side and carry another's text.
      // Drop the shown diff on any such change; the copy buttons (x-show on
      // diffRows) go with it, forcing a re-run against what's actually picked.
      invalidateDiff() {
        this.diffRows = null;
        this.diffStat = '';
        this._diffTextA = '';
        this._diffTextB = '';
        this._diffOps = null; this._diffAl = null; this._diffBl = null;
      },
      // ONE PAIR'S COMPARE, ANSWERED ON ITS OWN. No component field is read or
      // written here, which is the whole point of splitting it out of runDiff.
      //
      // The deck builds the active slide AND ITS TWO NEIGHBOURS, each a diff of
      // a different pair. Anything in here writing diffA/diffB/diffRows lets
      // the last builder win, which publishes a pair nobody is looking at,
      // leaves a neighbour with no rows at all (its runDiff returns on
      // `diffBusy`), and draws a third slide's heading over the first pair's
      // rows. A STAGE OF TWO HIDES ALL OF IT, since readerPair clamps both
      // slides onto 0,1: coverage for this needs three.
      async _rDiff(a, b) {
        if (!window.textDiff) throw new Error('text-diff kit not loaded');
        const itemA = this.items[a], itemB = this.items[b];
        const [textA, textB] = await Promise.all([
          this.diffSide(itemA),
          this.diffSide(itemB),
        ]);
        const paired = (itemA.local && !itemB.local && itemA.correspondenceFor === this.itemKey(itemB))
          || (itemB.local && !itemA.local && itemB.correspondenceFor === this.itemKey(itemA));
        // Correspondence compares line content for display. Keep the originals
        // for review prompts and all actions that transfer a staged item.
        const displayA = paired ? String(textA).replace(/\r\n?/g, '\n') : String(textA);
        const displayB = paired ? String(textB).replace(/\r\n?/g, '\n') : String(textB);
        // The OPS are kept, not just the rows derived from them. Every view
        // this slide offers is a reading of one alignment: unified flattens it,
        // split walks it two columns at a time, and a patch cuts hunks out of
        // it. Diffing once and rendering three ways is what makes switching
        // views free, and it is also the only way the three can agree.
        const al = displayA.split('\n'), bl = displayB.split('\n');
        const ops = textDiff.lines(al, bl);
        const rows = textDiff.rows(ops, al, bl);
        if (!rows) throw new Error('files too large to diff');
        const add = rows.filter(r => r.t === 'add').length;
        const del = rows.filter(r => r.t === 'del').length;
        return { a, b, ops, al, bl, rows, textA, textB,
                 warn: textDiff.lastWarning || '',
                 stat: (add || del) ? ('+' + add + ' \u2212' + del) : 'identical' };
      },

      // WHAT THE READER IS LOOKING AT, published to the fields every control
      // outside the slide reads: the header's stat, the copy's header, the
      // review prompts' two texts, the Open in Diff address.
      //
      // The pair goes up from the POSITION immediately, before any content
      // lands, so the address is never a stale one; the rows follow only when
      // that slide's own compare has resolved. Where it has not (the slide is
      // still building, or its compare failed) the shown diff is dropped
      // rather than left behind, which is what keeps a copy from carrying one
      // pair's text under another's name.
      _rPublishDiff(n) {
        const pr = this.readerPair(n);
        if (!pr) { this.diffA = 0; this.diffB = 0; this.invalidateDiff(); return; }
        this.diffA = pr[0];
        this.diffB = pr[1];
        const d = this._cmpDiffs[n];
        if (!d || d.error) { this.invalidateDiff(); return; }
        this._cmpPair = pr.map(i => this.itemKey(this.items[i]));
        this.diffRows = d.rows;
        this.diffStat = d.stat;
        this._diffTextA = d.textA;
        this._diffTextB = d.textB;
        // The alignment rides along so a copy in Patch view needs no second
        // diff. Recomputing would be deterministic and therefore agree, but it
        // would also be a second place the patch could be built from, which is
        // exactly what lifting the generator into the kit was for.
        this._diffOps = d.ops; this._diffAl = d.al; this._diffBl = d.bl;
      },

      // The published pair's compare, run and published. Kept as the component's
      // own verb for a caller that sets diffA/diffB and wants them resolved;
      // the deck goes through _rDiff and publishes per slide instead.
      async runDiff() {
        if (this.diffBusy) return;
        this.diffBusy = true;
        try {
          const d = await this._rDiff(this.diffA, this.diffB);
          this.diffRows = d.rows;
          this.diffStat = d.stat;
          this._diffTextA = d.textA;
          this._diffTextB = d.textB;
        } catch (e) {
          this.diffRows = null;
          this.diffStat = '';
          Alpine.store('toast')('warning', 'Diff failed: ' + (e.message || e), 'alert-error', 5000);
        }
        this.diffBusy = false;
      },

      // The Diff page's address for the current pair, or '' when it cannot be
      // built. Both sides have to be repo items: the Diff page takes addresses
      // (?a=&b=), and a dropped or pasted local file has no address to hand
      // over, so the link hides rather than half-working.
      _diffHandoffFor(ai, bi) {
        const a = this.items[ai], b = this.items[bi];
        if (!a || !b || a.local || b.local) return '';
        const q = new URLSearchParams({ a: this.itemKey(a), b: this.itemKey(b) });
        return new URL('../pages/diff-tool.html?' + q, location.href).href;
      },
      get diffHandoff() { return this._diffHandoffFor(this.diffA, this.diffB); },

      // A compare side's display label: repo@ref:path for a ref item, or
      // "(local) name" for a dropped or pasted one. Used by the diff dump and
      // the review prompts, so both name what was actually compared.
      diffLabel(it) {
        if (!it) return '?';
        if (it.local) return '(local) ' + it.name;
        return it.repo + '@' + (it.ref || 'default') + ':' + it.path;
      },

      // The diff as a copyable, patch-like text block: a header naming both
      // sides, then the tagged rows as +/-/context
      // lines. Not a real unified-diff hunk format (no @@ markers, no
      // surrounding-line trimming) \u2014 the row set already IS the full compare.
      get diffDump() {
        if (!this.diffRows) return '';
        const a = this.diffLabel(this.items[this.diffA]);
        const b = this.diffLabel(this.items[this.diffB]);
        const lines = this.diffRows.map(r => (r.t === 'add' ? '+ ' : r.t === 'del' ? '- ' : '  ') + r.line);
        return '--- A: ' + a + '\n+++ B: ' + b + '\n\n' + lines.join('\n');
      },

      // The unified patch for the published pair, built from the published
      // alignment. '' when there is nothing shown or the sides are identical.
      get diffPatch() {
        if (!this.diffRows || !this._diffOps || !window.textDiff) return '';
        return textDiff.patch(this._diffOps, this._diffAl, this._diffBl, {
          context: this.cmpContext,
          nameA: this.itemName(this.diffA),
          nameB: this.itemName(this.diffB),
        });
      },

      // COPY WHAT IS ON SCREEN. In Patch view that is the real unified diff,
      // which is the whole reason to be in that view; otherwise it is the
      // tagged block. One verb, one button, and the title says which.
      async copyDiff() {
        if (!this.diffRows) return false;
        return this.copied(this.cmpView === 'patch' ? this.diffPatch : this.diffDump, '', 'diffCopied');
      },

      // The review-prompts list: the bespoke asks carried on the link first
      // (tailored to this edit), then the fixed general asks (DIFF_PROMPTS). A
      // getter, not a stored field, so it never needs its own reactivity wiring.
      get diffPrompts() {
        const bespoke = (this.linkPrompts || []).map(p => ({ label: p.label, ask: p.ask, bespoke: true }));
        const fixed = DIFF_PROMPTS.map(([label, ask]) => ({ label, ask, bespoke: false }));
        return [...bespoke, ...fixed];
      },

      // Copy one review prompt: both compared texts, the diff, and that
      // prompt's specific ask, assembled for pasting into a separate chat as
      // a second, independent review. Uses the text already fetched by the
      // last runDiff \u2014 no re-fetch, so this reflects exactly what's on screen.
      async copyPrompt(ask, idx) {
        if (!this.diffRows) return false;
        const a = this.diffLabel(this.items[this.diffA]);
        const b = this.diffLabel(this.items[this.diffB]);
        const text = [
          'Reviewing an edit.',
          '',
          'A (' + a + '):',
          this._diffTextA,
          '',
          'B (' + b + '):',
          this._diffTextB,
          '',
          'DIFF:',
          this.diffDump,
          '',
          'REVIEW REQUEST: ' + ask,
        ].join('\n');
        if (!await this.copied(text)) return false;
        this.promptCopiedIdx = idx;
        setTimeout(() => { if (this.promptCopiedIdx === idx) this.promptCopiedIdx = -1; }, 1500);
        return true;
      },
    };
  },
};
