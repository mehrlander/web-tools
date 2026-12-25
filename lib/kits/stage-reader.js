// kits/stage-reader.js: reading a staged item (window.StageReader): a swipe deck
// over the whole set, one file a slide, in the shared viewer or, for an image, its
// editor (kits/redact.js), with what each file offers in the deck's header.
// Comparing two of them is a deck one level down (kits/stage-compare.js).
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.
window.StageReader = {
  members({ asJob }) {
    const { extOf, KIND_WORDS } = window.StageIntake;
    const { fmtRepo } = window.StageLink;
    // For code on the reader's screen only: half the indentation fits a phone. In
    // a document the spaces carry meaning, and a copy, a download, a comparison
    // and a prompt take the file's own text.
    const onScreen = (name, text) => window.ViewRegistry.KIND({ name, ext: extOf(name), content: text }) === 'code'
      ? text.replace(/ {4}/g, '  ') : text;
    return {
      _rDeck: null,
      // ── What the sidebar is told ────────────────────────────────────────
      // The reader says which staged file is on screen through the subject
      // channel (kits/subject-channel.js), the same channel toss-render stamps
      // and the file deck announces on. That is what makes the drawer's Render
      // tab name the file being READ rather than the app hosting it: its
      // path picker roots at that repo and ref, its github menu aims at that
      // blob, its guide pane reads that ref's PR.
      //
      // ONE CHANNEL FOR THE READER'S WHOLE LIFE, not one per open. A deck taken
      // down to be rebuilt around a changed set (_rDrop(true)) is not the
      // reader leaving, and a channel closed and reopened there would snapshot
      // its own announcement as the thing to put back.
      //
      // NO `base`, deliberately, and that is the one field a deck announces and
      // this does not. `base` is what raises the drawer's compare bar, whose
      // pick travels back on `__compareRef` for the CARDS to read. The stage
      // owns its comparison (compareWith, a pick from the staged set) and reads
      // no such global, so announcing a base would put a second compare control
      // in the drawer that changes nothing on screen. The comparison stays
      // where the position lives; the drawer gets everything else.
      _rChan: null,
      // Why a position renders nothing, kept per index rather than only on the
      // active slide: the deck builds neighbours too, so a slide reporting its
      // own outcome straight onto `reader` would let slide i+1 overwrite what
      // slide i said. `reader.note` is this map read at the active index.
      _rNotes: {},
      _rSigOpen: null,     // the set the reader's deck was built for
      _rReplacing: false,
      _rWatching: false,

      // A local binary's bytes as a data: URI, or '' when the extension is not
      // one the viewer can render. Keyed on the EXTENSION rather than on the
      // File's reported `type`, because the item's name is renameable and the
      // extension is what every other consumer already keys on; a clipboard
      // File also arrives with a type the paste chose, not one the user did.
      // Chunked through fromCharCode because a screenshot is comfortably past
      // the argument-count limit a single spread would hit.
      dataUri(it) {
        // mimeFor rather than the image map, so the set of local files that
        // can be read here is the set the viewer can actually render. An image
        // map instead sends a dropped PDF or workbook down the text path, to be
        // shown as mojibake of its own bytes.
        const mime = window.ViewRegistry?.mimeFor?.(extOf(it.name));
        if (!mime || !it.bytes) return '';
        return 'data:' + mime + ';base64,' + window.GH.toBase64(it.bytes);
      },
      // AN EDIT KEPT. The image editor (kits/redact.js, see _rEdit) hands its
      // checked PNG here, which stages it as `<stem>-redacted.png` while the original goes:
      // a redaction that left the uncovered bytes staged beside it would be one
      // tap from a deposit. The new name also keeps the clipboard bar's pill,
      // which matches a staged item by name, from claiming the edited image as
      // the paste it offers. A bound note moves to the new item, renamed with
      // it, as commitRename carries one.
      async keepEdit(it, png) {
        const toast = Alpine.store('toast');
        try {
          const IN = window.StageIntake;
          const bytes = new Uint8Array(await png.arrayBuffer());
          const stem = String(it.name).replace(/\.[^.]+$/, '');
          const name = /-redacted$/.test(stem) ? stem + '.png' : IN.derivedName(it.name, 'redacted', 'png');
          const [fresh] = IN.take({ bytes, name, size: bytes.length, type: 'image/png' });
          if (!fresh) throw new Error('the edited image could not be staged');
          fresh.name = fresh.path = name;   // the original it replaces gives the name up
          const note = this.noteOf(it);
          if (note) {
            note.noteFor = this.itemKey(fresh);
            note.name = note.path = IN.noteNameFor(fresh);
            note.text = IN.noteDoc(fresh, IN.noteBody(note.text));
            note.size = note.text.length;
          }
          this.rm(it);
          IN.focus(fresh);
          toast('success', 'Replaced ' + it.name + ' with ' + name, 'alert-success', 3000);
        } catch (e) {
          toast('warning', 'Keep the edit: ' + (e?.message || e), 'alert-error', 5000);
        }
      },
      // The deck reports position from its scroll handler, on the next frame.
      // That is right for a swipe, where the position IS where the track came
      // to rest, and wrong for a press, where the caller already knows the
      // answer and the header would otherwise name the old file for a frame.
      // So a press moves the state itself and the scroll handler confirms it.
      readerStep(dir) {
        if (!this._rDeck) return;
        const core = this._rDeck.deck;
        const to = Math.max(0, Math.min(core.count - 1, core.active() + dir));
        core.go(to);
        if (this.reader) this.reader = { ...this.reader, i: to, name: this._rName(to), note: this._rNotes[to] || '' };
        this._rSyncChrome(to);
      },
      readerPair(at) {
        const n = this.items.length;
        if (n < 2) return null;
        const i = at == null ? (this.reader ? this.reader.i : 0) : at;
        const a = Math.max(0, Math.min(i, n - 1));
        const picked = this.compareIndex();
        // A pick that is where you are is not a comparison, so the neighbour
        // takes over rather than the pair collapsing onto one file.
        const b = (picked >= 0 && picked !== a) ? picked : (a < n - 1 ? a + 1 : a - 1);
        return [a, b];
      },
      itemName(i) {
        const it = this.items[i];
        return it ? this.baseName(it.local ? (it.path || it.name) : it.path) : '';
      },
      readerPairLabel(at) {
        const pr = this.readerPair(at);
        if (!pr) return '';
        return this.itemName(pr[0]) + ' ↔ ' + this.itemName(pr[1]);
      },

      // Open at position i. Re-entrant: with the deck already up this is a
      // seek, which is what makes `view()` from a row work while reading.
      // THE SET A DECK IS OVER IS FIXED AT OPEN, and the stage is not: a
      // drop, a paste, a remove, or a rename while reading would leave the
      // deck paging a list that no longer exists. The signature is the item
      // keys, not the count, since a swap keeps the count and changes
      // everything else, and it is checked HERE rather than pushed from a
      // watcher: a watcher fires on Alpine's flush, which is after a `view()`
      // in the same turn has already seeked the stale deck.
      _rSig() { return this.items.map(x => this.itemKey(x)).join('\n'); },

      // TWO CALLERS CAN BE IN HERE AT ONCE. `view()` from a row and the
      // watcher below both reopen when the set has changed, and the awaits
      // between the check and the open are where they cross: one drops the
      // deck the other just built. The sequence is the arbiter, checked after
      // every await, so the last caller in wins and the earlier one leaves
      // without touching anything.
      _rSeq: 0,
      async readerAt(i, mode) {
        const seq = ++this._rSeq;
        if (!this.items[i]) { this._cmpDrop(); this._rDrop(); return; }
        // Same set: a seek. Different set: this deck is not the one for these
        // items, so it goes without touching history and its replacement takes
        // over the entry it left. THE COMPARISON GOES FIRST EITHER WAY, since a
        // child covers its parent and dropping the parent underneath one would
        // leave it stranded on top of nothing.
        let replace = false;
        if (this._rDeck) {
          if (this._rSig() === this._rSigOpen) {
            this.reader = { ...this.reader, i, name: this._rName(i), note: this._rNotes[i] || '' };
            this._rDeck.deck.go(i);
            this._rSyncChrome(i);
            if (mode === 'diff') await this.openCompare(i);
            return;
          }
          this._cmpDrop();
          this._rDrop(true);
          replace = true;
        }
        this.reader = { i, name: this._rName(i), note: this._rNotes[i] || '' };
        if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
        if (!window.subjectChannel && window.gh?.load) await window.gh.load('kits/subject-channel.js');
        if (!window.swipeDeck || seq !== this._rSeq) return;
        const parent = window.swipeDeck.top();
        const opts = {
          count: this.items.length,
          start: i,
          replace,
          icon: 'ph-eye',
          title: this._rShortName(i),
          subtitle: this._rWhere(i),
          // The contents: the staged set, named and placed, the same two lines
          // the header carries for the file being read. A stage is assembled
          // file by file and the reader knows what is in it, which is exactly
          // why walking to one by swiping is the wrong way to get there.
          index: (n) => ({ title: this._rName(n), subtitle: this._rWhere(n) }),
          render: (n, slide) => this._rRender(n, slide),
          // A slide is a file being read, and a wide code view has to scroll
          // inside its own box rather than widen the track, so the viewer
          // owns the vertical axis and the slide keeps out of it.
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          // The reader is the deck that reads DOCUMENTS, so it is the one that
          // wants the surface: chrome steps aside while you scroll down a file
          // and returns on the way back up, on a tap, or on the next document.
          // Nothing is dropped, the footer included.
          immersive: true,
          actions: this._rActions(i),
          release: (n, el) => { el.replaceChildren(); },
          // The pick ends with the READING, not with this overlay. It is a
          // choice made while reading, about where you are, so reopening is a
          // fresh read and gets the neighbour default back. `_rReplacing` is
          // the difference: a deck taken down to be rebuilt around a changed
          // set fires this too (see _rDrop), and throwing the pick away there
          // would mean staging anything silently un-picked what the reader
          // chose to compare against.
          onClose: () => {
            this._rDeck = null; this._rSigOpen = null; this._rNotes = {};
            if (this._rReplacing) return;
            this._cmpDrop();
            if (this._rChan) { this._rChan.release(); this._rChan = null; }
            this.compareKey = ''; this.compareOpen = false; this.reader = null;
          },
        };
        this._rSigOpen = this._rSig();
        // Before the deck, so nothing this reader is about to overwrite is
        // already the reader's own. Reopening over a replace keeps the channel
        // that is already holding the page's original subject.
        if (!this._rChan && window.subjectChannel) {
          this._rChan = window.subjectChannel.open({ keep: ['__deckNavigate'] });
          this._rChan.set('__deckNavigate', (spec) => this._rNavigate(spec));
        }
        this._rDeck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
        this._rDeck.deck.onSlide((n) => {
          if (this.reader) this.reader = { ...this.reader, i: n, name: this._rName(n), note: this._rNotes[n] || '' };
          this._rSyncChrome(n);
        });
        this._rSay(i);
        // Chrome once at OPEN as well as on every slide change. `onSlide` fires
        // on scroll, so a reader who opens and reads without swiping never got
        // the header the viewer contributes to: at open the actions come from
        // `opts.actions`, computed before the deck exists and before the slide's
        // viewer has mounted, so its modes and its links were simply absent.
        this._rSyncChrome(i);
        if (mode === 'diff') await this.openCompare(i);
        // The reader is not touching it, so nothing else would notice the set
        // moving under them: reopen at the nearest surviving position, or shut
        // when the stage empties. A comparison open at the time is reopened
        // with it, since the alternative is bouncing the reader up a level for
        // something they did not do.
        if (!this._rWatching) {
          this._rWatching = true;
          this.$watch(() => this._rSig(), () => {
            if (!this._rDeck) return;
            const n = this.items.length;
            if (!n) { this._cmpDrop(); this._rDeck.close(); return; }
            const cmp = this._cmpDeck;
            const at = cmp ? cmp.deck.active() : this._rDeck.deck.active();
            this.readerAt(Math.max(0, Math.min(at, n - 1)), cmp ? 'diff' : '');
          });
        }
      },

      // Take the overlay down without touching history, which is what makes a
      // reopen able to claim the entry it left behind.
      //
      // `replacing` says which of two things is happening, and it has to be
      // said out loud because the kit cannot tell them apart: `drop()` IS the
      // deck's general teardown, so it runs `cleanup()` and therefore fires
      // `onClose`, exactly as the reader's own ✕ does. Everything that ends
      // with the READING (the reader's pick, the position) must survive a
      // replace, since staging a file while reading comes through here and is
      // not the reader leaving.
      _rDrop(replacing) {
        if (!this._rDeck) return;
        this._rReplacing = !!replacing;
        try { this._rDeck.drop(); } finally { this._rReplacing = false; }
        this._rDeck = null; this._rSigOpen = null; this._rNotes = {};
      },

      // THE NAME, not the path, for the deck header's title. The path is what
      // identifies an item everywhere else (the contents sheet, the sidebar,
      // the compare labels), but this header is a single line sharing 390px
      // with a close button, a contents mark, a dock toggle, three actions and
      // a position pill, and a truncating path spends its width on the part
      // that does not identify anything, reading "docs/f..." for a file whose
      // name was the whole point.
      _rShortName(i) {
        const p = this._rName(i);
        const cut = p.lastIndexOf('/');
        return cut < 0 ? p : p.slice(cut + 1);
      },
      _rName(i) {
        const it = this.items[i];
        if (!it) return '';
        return it.local ? (it.path || it.name) : it.path;
      },
      // The subtitle answers "which copy of this file", which is the question
      // a bare path cannot: two staged items can share a path across repos or
      // refs.
      _rWhere(i) {
        const it = this.items[i];
        if (!it) return '';
        return it.local ? 'local' : fmtRepo(it);
      },
      _rSyncChrome(n) {
        const h = this._rDeck;
        if (!h) return;
        h.setTitle(this._rShortName(n));
        h.setSubtitle(this._rWhere(n));
        // The size rides in the subtitle beside the repo, once the viewer has
        // measured it. Nothing else knows the real byte count: the viewer
        // fetches the file's own bytes, and the text a host holds for a binary
        // is a mangled decode of them.
        // SIZE FIRST. The subtitle truncates at phone width, so a size appended
        // after a repo path falls past the ellipsis, cutting off the one fact
        // the viewer contributed. The repo survives in the contents sheet and
        // the sidebar; the size is stated nowhere else, since the viewer draws
        // no header.
        const v = this._rViewer(n);
        const meta = v?.meta || document.querySelector(`[data-reader-slide="${n}"]`)?.__redact?.meta;
        if (meta) h.setSubtitle(meta + ' · ' + this._rWhere(n));
        h.setActions(this._rActions(n));
        this._rSay(n);
      },

      // WHAT IS ON SCREEN, said once per position. A ref item is an address the
      // sidebar can work with. A local item has none, and says so with `local`
      // plus a label rather than by staying silent: the drawer's own branch for
      // that (`subjectLocal`) folds away the ref bar and the path picker and
      // names what is being read, which is the honest answer. Staying silent
      // would instead leave the drawer describing the app, so a reader
      // stepping from a repo file onto a pasted one would watch the sidebar
      // keep naming the file they just left.
      _rSay(n) {
        const it = this.items[n];
        if (!it || !this._rChan) return;
        this._rChan.announce(it.local
          ? { local: true, label: this._rName(n), route: 'stage' }
          : { repo: it.repo, ref: it.ref || 'main', path: it.path, route: 'stage' });
      },

      // ── Re-address, rather than be navigated away from ──────────────────
      //
      // The sidebar's ref bar renders a file at another ref by LEAVING for the
      // renderer. Over a deck that is wrong because the reader would lose their
      // place in a changeset, and kits/file-deck.js answers by re-rendering the
      // slide where it stands. Over the stage it is wrong for a different
      // reason: the stage is a set the reader assembled by hand, and leaving
      // for a single-file view drops all of it.
      //
      // So the stage answers in its own verb. "Show me this file at that ref"
      // on a stage means STAGE IT AND READ IT: the version joins the set and
      // the reader lands on it, with what they were reading still one swipe
      // away and a comparison of the two one tap away. Nothing is removed, so
      // the set the reader built is never smaller than they left it. `grab`
      // already dedupes, so asking twice seeks rather than duplicates.
      //
      // False for a spec with no address, which is a local item's case: the
      // fab does not offer one, and answering true would swallow it silently.
      _rNavigate(spec) {
        if (!spec || !spec.repo || !spec.path) return false;
        const it = { repo: spec.repo, ref: spec.ref || '', path: spec.path };
        const key = window.StageLink.fmtItem(it);
        if (!this.items.some(x => this.itemKey(x) === key)) this.grab(it);
        // The set moved, so the watcher is already rebuilding the reader around
        // it; land on the file after that, since its position does not exist
        // until the rebuild. readerAt's own sequence makes the later caller
        // the winner, which is what puts this one in front.
        this.$nextTick(() => {
          const i = this.items.findIndex(x => this.itemKey(x) === key);
          if (i >= 0) this.readerAt(i);
        });
        return true;
      },

      // WHAT THIS POSITION OFFERS, recomputed per slide rather than fixed at
      // open, which is the whole reason the kit grew setActions. The compare is
      // a property of the SET and holds across every position; the transform is
      // a property of the ITEM and does not.
      //
      // It belongs here rather than only on the bench because the reader is
      // what a paste OPENS: a single arrival routes to the Stage and opens on
      // itself, so the reader is looking at the file, not at the row. Offering
      // the workbench only on the bench behind it meant dismissing the thing
      // you just pasted to find out it could go somewhere.
      // The slide's viewer instance, which publishes itself on its own root.
      _rViewer(n) {
        return document.querySelector(`[data-reader-slide="${n}"]`)?.__viewer || null;
      },
      // A menu hung under one of the header's action buttons. The kit hands an
      // action its own button precisely so it can anchor something; this is
      // that. Plain DOM rather than the viewer's Alpine markup, because moving
      // an Alpine subtree out of its component would have it re-initialised
      // against the deck's scope, where none of its expressions resolve.
      // THE KIT PLACES IT, since placing is the half only the kit can answer:
      // the popover hangs inside the header's own stacking context, above the
      // track, off the action cluster it was raised from. The width stays this
      // surface's own, so nothing here moves.
      _rMenu(btn, rows) {
        this._rDeck?.deck?.menu(btn, rows, { width: 'w-44' });
      },

      _rActions(n) {
        const out = [];
        // NAME THE PAIR, NOT THE WIRING. What a reader wants before tapping is
        // which two files they are about to see, not how the control is built,
        // and readerPairLabel already assembles exactly that for the header.
        //
        // There is no partner button for coming back, and that is the point of
        // the comparison being a LEVEL: the way out of a level is the header's
        // own back chevron, which the kit draws, Escape and the phone Back
        // button already drive, and every other drilled deck in the estate
        // already means.
        if (this.items.length > 1) out.push({
          icon: 'ph-git-diff',
          title: 'Compare ' + this.readerPairLabel(n),
          onClick: () => this.openCompare(n),
        });
        const it = this.items[n];
        const kind = it && window.StageIntake.transformKindOf(it);
        if (kind) out.push({
          icon: 'ph-function',
          title: 'Open in the transform workbench ('
                 + KIND_WORDS[kind] + ')',
          onClick: () => this.openTransform(it),
        });
        // THE CONVERSION RIDES THE HEADER TOO, for the reason the transform
        // offer does: a single arrival routes to the Stage and opens on itself,
        // so the reader is looking at the markup rather than at the row that
        // carries the pill. Recomputed per slide, since being markup is a
        // property of the ITEM. Staging the result replaces the deck rather
        // than stacking one, which readerAt already does for any changed set.
        const IN = window.StageIntake;
        if (it && it.local && it.isText && IN.isMarkup(it.name)) out.push({
          icon: 'ph-markdown-logo',
          title: 'Convert ' + it.name + ' to markdown',
          onClick: () => this.stageMd(it, { pill: false, focus: true }).catch(e =>
            Alpine.store('toast')('warning', 'Markdown: ' + (e?.message || e), 'alert-error', 5000)),
        });
        // No door to the sidebar: the reader announces what it shows (_rSay), so
        // the floating button opens it aimed at the file in front of you.
        //
        // ── THE VIEWER'S OWN CHROME, carried by THIS header ────────────────
        //
        // The viewer is mounted with `identify: false`, so it draws no header
        // of its own: this deck's title already names the file being read and
        // changes on every swipe. What it does NOT already carry is what the
        // viewer alone knows, so that comes up here instead of into a second
        // band underneath.
        //
        // Order matters left to right: a mode's own controls (the table's
        // filters), then which reading, then where else the file opens. The
        // element form is used for the first because those buttons are already
        // built and are plain DOM; the other two are menus this builds.
        const v = this._rViewer(n);
        if (v) {
          const slot = document.querySelector(`[data-reader-slide="${n}"] [data-view-controls]`);
          if (slot && slot.childElementCount) out.push(slot);
          // THE READING IS NAMED, NOT ONLY DRAWN: a workbook's mode glyph is the
          // Excel logo, which reads as "this is an Excel file" and not as a
          // choice. The caret says there are others.
          const modes = v.availableModes || [];
          // SHARE, ONE TAP. A workbook is shared from the Structure reading's
          // Overview, which the reading menu does not say. Offered while another
          // reading is on screen, since on the Overview it would point at itself.
          if (modes.some(m => m.id === 'xlsx-structure') && v.mode !== 'xlsx-structure') {
            const share = document.createElement('button');
            share.type = 'button';
            share.className = 'btn btn-ghost btn-sm shrink-0 gap-1 px-2 font-normal';
            share.setAttribute('aria-label', 'Pick what to share');
            share.setAttribute('data-title-tip', 'Pick what to share');
            share.innerHTML = '<i class="ph ph-share-fat text-base"></i><span class="hidden sm:inline">Share</span>';
            share.addEventListener('click', () =>
              Promise.resolve(v.switchMode('xlsx-structure')).finally(() => this._rSyncChrome(n)));
            out.push(share);
          }
          if (modes.length > 1) {
            const cur = modes.find(m => m.id === v.mode);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-ghost btn-sm shrink-0 gap-1 px-2 font-normal';
            btn.setAttribute('data-reader-modes', '');
            btn.setAttribute('aria-label', 'How to read this file: ' + (cur?.label || v.mode));
            btn.setAttribute('data-title-tip', 'How to read this file');
            btn.innerHTML = `<i class="ph ${v.modeIcon || 'ph-eye'} text-base"></i>` +
              '<span></span><i class="ph ph-caret-down text-xs opacity-60"></i>';
            btn.querySelector('span').textContent = cur?.label || v.mode;
            // Synced when the switch RESOLVES: switchMode sets `mode` after an
            // await, so a sync in the same turn would name the reading just left.
            btn.addEventListener('click', () => this._rMenu(btn, modes.map(m => ({
              label: m.label, icon: m.icon, active: m.id === v.mode,
              onClick: () => Promise.resolve(v.switchMode(m.id)).finally(() => this._rSyncChrome(n)),
            }))));
            out.push(btn);
          }
          const urls = v.fileUrls || [];
          if (urls.length) out.push({
            icon: 'ph-arrow-square-out',
            title: 'Where else this file opens',
            onClick: (deck, btn) => this._rMenu(btn, urls.map(u => ({
              label: u.l, icon: u.i, href: u.u,
            }))),
          });
        }
        // COPY, LAST, as it was in the viewer's own row before this header
        // replaced that row: it acts on the whole file and is not a menu. The
        // viewer's copy was the one control the move left behind, so a file
        // that arrived only to be pasted somewhere had no way out but a drag
        // selection. It copies the text the slide was GIVEN, not the viewer's:
        // the reader shows every file through `fmt`, which halves each run of
        // four spaces for the screen, so a copy of the viewer's content would
        // hand back a different file. _rDrive parks the unformatted text on the
        // slide before showing it.
        const slideEl = document.querySelector(`[data-reader-slide="${n}"]`);
        const copyText = v?.binaryMode ? null : slideEl?.__copyText;
        if (typeof copyText === 'string' && copyText) out.push({
          icon: 'ph-copy', title: 'Copy the text of this file',
          onClick: () => this._rCopy(n, copyText),
        });
        // AN IMAGE'S SLIDE IS ITS EDITOR (_rEdit), and reads two ways: the
        // image, and the text in it, read the first time it is asked for. The
        // editor draws no chrome, so on the image this header is its toolbar:
        // the brush is a menu of what to do (cover with rectangles, crop),
        // and while editing it shows the one being done; a selected box
        // brings its style and delete; the copy is of the image with whatever
        // covers it; and the check mark keeps the edits in the Stage, offered
        // once there are some. On the text, the copy is of the text. A copy
        // runs inside the tap, which Safari requires of a clipboard write.
        const ed = slideEl?.__redact;
        if (ed && ed.view === 'text') {
          out.push({ icon: 'ph-image', title: 'Show the image', onClick: () => { ed.view = 'image'; } });
          out.push({ icon: 'ph-copy', title: 'Copy the text', onClick: () => ed.copy() });
        } else if (ed) {
          if (!ed.active) out.push({ icon: 'ph-text-aa', title: 'Show the text in the image', onClick: () => ed.showText() });
          const modes = { box: ['ph-rectangle', 'Cover with a rectangle'], crop: ['ph-crop', 'Crop the image'] };
          const [icon, name] = modes[ed.mode] || modes.box;
          out.push({
            icon: ed.active ? icon + ' text-primary' : 'ph-paint-brush',
            title: ed.active ? 'Editing: ' + name.toLowerCase() : 'Edit the image',
            onClick: (deck, btn) => this._rDeck?.deck?.menu(btn, [
              ...Object.entries(modes).map(([m, [i, label]]) => ({
                icon: i, label, active: ed.active && ed.mode === m,
                onClick: () => { ed.mode = m; ed.active = true; },
              })),
              ...(ed.active ? [{ icon: 'ph-x', label: 'Stop editing', onClick: () => { ed.active = false; } }] : []),
            ], { width: 'w-56' }),
          });
          if (ed.active && ed.mode === 'box' && ed.selBox) {
            out.push({ icon: ed.styleOpen ? 'ph-palette text-primary' : 'ph-palette', title: 'Style the selected box',
                       onClick: () => { ed.styleOpen = !ed.styleOpen; } });
            out.push({ icon: 'ph-trash text-error', title: 'Delete the selected box', onClick: () => ed.removeBox(ed.sel) });
          }
          out.push({ icon: 'ph-copy', title: 'Copy the image', onClick: () => ed.copy() });
          if (ed.changed) out.push({ icon: 'ph-check', title: 'Keep the edits: replace ' + (it?.name || ''), onClick: () => ed.apply() });
        }
        return out;
      },
      _rCopy(n, text) { return this.copied(text, 'Copied ' + this._rShortName(n), '', 'success'); },

      // ── A slide ────────────────────────────────────────────────────────
      // Built with DOM rather than an Alpine subtree, because the deck's
      // overlay is appended to document.body and so sits outside this
      // component's tree: an x-data referring to these methods would not
      // resolve. The viewer is the one exception, since it is an Alpine
      // component of its own and initTree mounts it anywhere.
      _rRender(i, slide) {
        const it = this.items[i];
        if (it?.local && !it.isText && it.bytes && this.isBitmap(it)) return this._rEdit(i, slide);
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden p-3';
        // The index is on the element so a slide's viewer is addressable from
        // outside: the deck mounts three at once, and "the one the reader is
        // on" is otherwise only findable by measuring scroll.
        el.setAttribute('data-reader-slide', String(i));
        // `identify: false`, because THIS DECK'S HEADER IS THE FILE HEADER.
        // Its title is set per slide to the file being read (_rSyncChrome), so
        // a viewer naming itself underneath printed the same name twice, once
        // at the top of the panel and once at the top of the slide. What the
        // viewer knows and the deck does not (the byte size, the reading mode,
        // where else the file opens) is carried up instead: the size into the
        // subtitle, the two menus into the header's action cluster.
        // A CONVERSION THIS STAGE MADE OPENS RAW; everything else answers to the
        // shared policy. See StageIntake.opensRaw: a `.md` document renders
        // because the question is what it says, and a `.md` payload does not
        // because the question is what it is.
        el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, "
          + "defaultMode: (f) => window.StageIntake.opensRaw(f.name) ? 'raw' : window.ViewRegistry.READ_MODE(f) })");
        slide.append(el);
        window.Alpine.initTree(el);
        this._rDrive(i, el, slide);
      },
      // Every outcome shows something: a binary local file and a failed fetch
      // replace the viewer with a note, so the counter stays truthful and a
      // swipe never lands on nothing.
      async _rDrive(i, el, slide) {
        const it = this.items[i];
        if (!it) return;
        const name = this._rName(i);
        const mark = (msg) => {
          this._rNotes[i] = msg;
          if (this.reader?.i === i) this.reader = { ...this.reader, note: msg };
        };
        // AFTER the viewer has the file, not before. Its modes, its links and
        // its byte size are all answers it can only give once it has fetched,
        // and this deck's header is where all three are now shown, so the
        // header has to be built again at exactly this moment.
        const show = async (content, origin) => {
          mark('');
          await el.__viewer?.show(name, content, origin || null);
          if (this._rDeck && this._rDeck.deck.active() === i) this._rSyncChrome(i);
          // AN IMAGE'S SIZE ARRIVES LATER THAN THE FILE: the image module reports
          // it from an `img.onload` that `show()` does not await, and it is the
          // one fact the viewer alone knows.
          //
          // A narrow effect rather than another sync: it reads `meta` and
          // nothing else, so it re-runs when that lands and never because
          // something unrelated moved. Registered once per slide.
          if (!el.__metaWatch && window.Alpine?.effect) {
            el.__metaWatch = true;
            window.Alpine.effect(() => {
              const m = el.__viewer?.meta;
              if (!m || !el.isConnected) return;
              if (this._rDeck && this._rDeck.deck.active() === i) {
                this._rDeck.setSubtitle(m + ' · ' + this._rWhere(i));
              }
            });
          }
        };
        const note = (msg) => { mark(msg); el.remove(); slide.append(this._rNote(msg, name)); };
        if (it.local) {
          if (it.isText) { el.__copyText = it.text || ''; return show(onScreen(name, el.__copyText), { local: true }); }
          // A LOCAL IMAGE IS NOT AN UNVIEWABLE BINARY. The viewer's image mode
          // already accepts a data: URI as its content, which is the one form
          // a file with no repo behind it can supply: its fetch path reads
          // `f.repo`, and a dropped or pasted file has none. So the bytes are
          // handed over directly and every image extension the registry knows
          // renders. The alternative refuses by NAME rather than by capability,
          // which stages, deposits and never once shows a pasted screenshot.
          const src = this.dataUri(it);
          if (src) return show(src, { local: true });
          return note('Binary (' + this.fmtSize(it.size) + '). Staged for copy, not preview.');
        }
        try {
          const { text } = await asJob('read a file', 'tap', () => this.srcGh(it.repo, it.ref).get(it.path));
          el.__copyText = text;
          await show(onScreen(name, text), { repo: it.repo, ref: it.ref });
        } catch (e) {
          note('Could not load it: ' + (e.message || e));
        }
      },
      // A STAGED IMAGE IS EDITED WHERE IT IS READ. Its slide is the image
      // editor (kits/redact.js, loaded on first use and left out of
      // dist/app.js by LAZY in node/build/build-app.mjs) rather than the
      // viewer's image mode, so covering part of a screenshot needs no second
      // screen: it shows the image as it is until the header's brush turns
      // its tools on. Bitmaps only, since the editor reads pixels and an SVG
      // is markup. The header also carries copy and, once there is an edit,
      // the check mark that keeps it (_rActions).
      async _rEdit(i, slide) {
        const it = this.items[i];
        const name = this._rName(i);
        const el = document.createElement('div');
        el.className = 'h-full w-full min-w-0';
        el.setAttribute('data-reader-slide', String(i));
        slide.append(el);
        try {
          if (!window.Redact && window.gh?.load) await window.gh.load('kits/redact.js');
          if (!window.Redact) throw new Error('the editor did not load');
        } catch (e) {
          el.remove();
          slide.append(this._rNote('Could not open the editor: ' + (e.message || e), name));
          return;
        }
        if (!el.isConnected) return;
        const toast = Alpine.store('toast');
        const active = () => this._rDeck && this._rDeck.deck.active() === i;
        window.Redact.mount(el, {
          blob: new Blob([it.bytes], { type: window.ViewRegistry?.mimeFor?.(extOf(it.name)) || it.type || '' }),
          name: it.name,
          toast: (text, bad) => toast(bad ? 'warning' : 'success', text, bad ? 'alert-error' : 'alert-success', bad ? 5000 : 3000),
          onChange: () => { if (active()) this._rSyncChrome(i); },
          onDone: (png) => this.keepEdit(it, png),
        });
        if (active()) this._rSyncChrome(i);
      },
      _rNote(msg, name) {
        const H = window.swipeDeck.h;
        return H('div', { class: 'flex flex-col items-center justify-center h-full gap-2 p-8 text-center' },
          H('i', { class: 'ph ph-file-dashed text-4xl opacity-25' }),
          H('p', { class: 'text-base text-base-content/60' }, msg),
          H('p', { class: 'font-mono text-base text-base-content/40' }, name));
      },
    };
  },
};
