// kits/fab-notes.js: the floor panel's Notes tab, a note written on the page in view (window.FabNotes).
// The composer, the notes a page already has, and the annotator's card
// (kits/annotate.js) once an aim docks it there.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabNotes = {
  joined() {
    // A draft opened in the docked card while the panel was put away (a
    // pick or a region ends in one) brings the Notes tab back, or the
    // composer would be waiting below the screen edge.
    this._draftListener = () => {
      if (!this.annDocked) return;
      this.notesView = 'card';
      if (this.bottom !== 'notes') this.openFloor('notes');
    };
    window.addEventListener('annotate:draft', this._draftListener);
    this._noteViewportListener = () => this.noteViewportFit();
    window.visualViewport?.addEventListener('resize', this._noteViewportListener);
    window.visualViewport?.addEventListener('scroll', this._noteViewportListener);
    // The draft follows the subject while a note could be written.
    const live = () => this.bottom === 'notes' || this.open || this.noteText || this.noteDraftKey;
    this.$watch(() => (live() ? this.noteChoice.about : ''), () => { if (live()) this.noteSync(); });
    if (live()) this.noteSync();
    // What reached the foothold (noteProxy) while this file was on its way. Not
    // read through $refs, which Alpine keeps as it first answered: here the
    // launcher's own markup may not be up yet.
    if (this.$root.querySelector('[x-ref="noteProxy"]')?.value) this.noteProxyInput();
  },
  left() {
    window.removeEventListener('annotate:draft', this._draftListener);
    window.visualViewport?.removeEventListener('resize', this._noteViewportListener);
    window.visualViewport?.removeEventListener('scroll', this._noteViewportListener);
  },
  // The notes were read with the token that is now gone.
  tokenChanged() {
    this.noteEpoch++;
    this.noteItems = []; this.notesList = []; this.noteLoaded = false;
  },
  seats: () => ({ notes: `
          <!-- THE NOTES TAB, outside the x-if: the annotator's card must
               outlive a panel body that has not been built yet, as it outlived
               the sidebar's when it docked there (until 2026-11-28). The tab
               writes a note while the page stays in view at its full width.
               The composer is the default view; an aim from the menu's Note
               row docks the annotator's card (kits/annotate.js) here and shows
               it instead, and the toolbar's Note / Set switch moves between
               the two. -->
          <div x-show="bottom === 'notes'" class="flex-1 min-h-0 flex flex-col" data-fab-notes>
            <!-- THE NOTE DOCK, where kits/annotate.js draws its card when an
                 aim from the launcher menu starts it (openAnnotate hands this
                 element over as the kit's host). Nothing inside it in the
                 template, so :empty hides it while the annotator is off. Not
                 clipped: the card's aim menu opens upward over the page. -->
            <div x-ref="noteDock" data-fab-note-dock x-show="notesView === 'card'"
                 class="flex-1 min-h-0 overflow-y-auto overscroll-contain empty:hidden"></div>
            <!-- Where the card waits while the composer writes: the kit is on
                 (it holds the set and paints the highlights), its card unseen. -->
            <div x-ref="noteHold" data-fab-note-hold class="hidden"></div>
            <form x-show="notesView !== 'card' || !annDocked" @submit.prevent="saveNote()" class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 flex flex-col gap-2" data-fab-note-form>
              <div class="flex items-center gap-1" role="group" aria-label="Note target">
                <span class="text-[13px] text-base-content/60 mr-1">Note on</span>
                <button x-show="noteItemSubject" type="button" @click="noteScope = 'item'; noteSync()"
                        :aria-pressed="noteScope === 'item' && !!noteItemSubject" class="btn btn-ghost btn-xs"
                        :class="noteScope === 'item' && noteItemSubject ? 'bg-primary/10 text-primary' : ''">Item</button>
                <button type="button" @click="noteScope = 'page'; noteSync()" :aria-pressed="noteScope === 'page' || !noteItemSubject"
                        class="btn btn-ghost btn-xs" :class="noteScope === 'page' || !noteItemSubject ? 'bg-primary/10 text-primary' : ''">Page</button>
                <span class="min-w-0 truncate text-sm font-semibold ml-1" data-fab-note-subject x-text="noteChoice.label"></span>
              </div>
              <!-- A note on a user call may vote on its recommendation
                   (the vote field of kits/notes.js); a second tap lets the vote go. -->
              <div x-show="noteOnCall" class="flex items-center gap-1" role="group" aria-label="Vote on the recommendation" data-fab-note-vote>
                <span class="text-[13px] text-base-content/60 mr-1">The recommendation</span>
                <template x-for="v in ['up', 'down']" :key="v">
                  <button type="button" @click="noteVote = noteVote === v ? '' : v" :aria-pressed="noteVote === v" :data-vote="v"
                          :aria-label="v === 'up' ? 'Vote up' : 'Vote down'" class="btn btn-ghost btn-xs btn-square"
                          :class="noteVote === v ? (v === 'up' ? 'bg-success/20 text-success' : 'bg-error/15 text-error') : ''">
                    <i class="ph" :class="v === 'up' ? 'ph-thumbs-up' : 'ph-thumbs-down'"></i></button>
                </template>
              </div>
              <template x-if="noteQuote">
                <div class="flex items-start gap-1.5">
                  <blockquote class="flex-1 min-w-0 border-l-4 border-warning pl-2 text-sm italic leading-snug text-base-content/80 line-clamp-2" x-text="noteQuote"></blockquote>
                  <button type="button" @click="noteDropQuote()" class="btn btn-ghost btn-xs btn-square shrink-0" aria-label="Drop quoted passage">
                    <i class="ph ph-x"></i>
                  </button>
                </div>
              </template>
              <textarea x-ref="noteTa" data-fab-note-ta x-model="noteText" @input="noteMsg = ''; noteError = false; noteRemember(); noteGrow()"
                        @focus="noteViewportFit()"
                        @keydown.enter="if ($event.metaKey || $event.ctrlKey) { $event.preventDefault(); saveNote(); }"
                        rows="2" placeholder="Write a note" aria-label="Note"
                        class="textarea textarea-bordered w-full text-base leading-relaxed resize-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"></textarea>
              <div class="flex items-center gap-2 min-h-10">
                <button type="submit" :disabled="!!(!noteText.trim() || noteSaving)" class="btn btn-primary btn-soft btn-sm" x-text="noteSaving ? 'Saving…' : 'Save note'"></button>
                <button type="button" x-show="noteText || noteQuote" @click="noteClear()" class="btn btn-ghost btn-sm">Clear</button>
                <span x-show="noteMsg" x-text="noteMsg" class="text-[13px] min-w-0 truncate" :class="noteError ? 'text-error' : 'text-success'" role="status"></span>
              </div>
            </form>
          </div>` }),
  members() {
    return {
      // BACK TO THE SELECTION (the owner's call, 2026-10-20). A passage taken
      // from the page and not yet filed is selected again when the Notes
      // tab is left (_bottomChanged; it was the drawer closing while the
      // composer lived in About), so the launcher lights for it and the platform's own Copy is
      // back; the tap that opened the drawer becomes undoable. What was
      // written stays in the field, and a tap on the relit launcher returns
      // to it. After the blur above, since WebKit's selection is also a
      // focused field's caret.
      _noteReselect() {
        const r = this._noteRange, d = this._noteDoc;
        if (!r || !d || !this.noteQuote) return;
        const K = this._annKit();
        if (K && K.pend) K.pend(null);
        try {
          if (!d.body || !d.body.contains(r.startContainer)) return;   // the page moved on
          const sel = d.defaultView.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
        } catch (e) {}
      },

      _noteRepend() {
        const K = this._annKit();
        const t = window.Alpine && window.Alpine.raw ? window.Alpine.raw(this.noteTarget) : this.noteTarget;
        if (K && K.pend && t) K.pend(t);
      },
      // Whether the annotator is on and its card sits in the Notes tab's
      // dock, read off the kit and the dock rather than remembered, since the
      // card can be put away from inside itself.
      _annSync() {
        const A = this._annKit();
        this.annOn = !!(A && A.enabled);
        const dock = this.$refs.noteDock;
        this.annDocked = this.annOn && !!(dock && dock.childElementCount);
      },

      // `docOverride` is for the selection offer, which knows which document
      // the passage is in (the shell's or the subject frame's) because that
      // is the document whose selectionchange it heard; `_annDoc()` below is
      // the answer for a caller with no better one. (It read "the probe below"
      // until 2026-09-10, when a literal Probe arrived two methods up.)
      //
      // THE CARD DOCKS IN THE BOTTOM PANEL'S NOTES TAB (the note dock), so
      // the panel opens with it, as the sidebar did from 2026-10-20 until
      // 2026-11-28; before that the card floated over the page. The
      // kit's realm is this one and its document may be the subject frame's:
      // it annotates `doc` and draws in the dock.
      async openAnnotate(docOverride) {
        if (!window.Annotate) await this._loadAnnotate();
        const doc = docOverride || this._annDoc();
        const subject = this._annSubject(doc);
        this.notesView = 'card';
        this.openFloor('notes');
        await this.$nextTick();
        // No status line: the card in the dock is the sign the annotator is
        // on, and the line it replaced sat under the card, clipped.
        const dock = this.$refs.noteDock || null;
        window.Annotate.enable({ doc, subject, host: dock });
        this.annDocked = !!dock;
        this.annOn = true;
      },

      // Take the offer: load the trio if it is not here, turn the annotator on
      // aimed at the document the passage is in, and open the composer on the
      // passage. The Range is handed over, so the note is about what was
      // offered even where the tap, or the platform, has collapsed the live
      // selection by now. The launcher's tap passes the pair it held at the
      // press (see onDown), since the press itself is what collapses a
      // selection in the launcher's own document and the debounced read may
      // have cleared the offer before the release arrives.
      //
      // IDLE, NOT LISTENING, and typing on a desktop. A lit launcher tapped may
      // be a reader who wanted the drawer, so the draft must not switch the
      // microphone on; on a fine pointer the keyboard editor opens so the note
      // can just be typed, and on a phone nothing takes focus, since a focused
      // field is a keyboard over half the drawer.
      get notePageSubject() {
        const a = this.pageAbout;
        return a?.subject || { about: this.repo && this.takePath ? this.repo + ':' + this.takePath : '',
          label: a?.title || this.takePath || 'Page' };
      },
      get noteItemSubject() { return this.pageAbout?.selection || null; },
      // Whether the note is about a user call (kits/notes.js reads a
      // user-calls/<id>.json locator as kind 'call'), so it may carry a vote.
      get noteOnCall() { return /:user-calls\/[\w.-]+\.json$/.test(this.noteChoice.about || ''); },
      get noteChoice() { return this.noteScope === 'item' && this.noteItemSubject || this.notePageSubject; },

      // A separate draft for each subject prevents changing the selection or
      // the Item/Page choice from moving words to a different record.
      noteRemember() {
        if (!this.noteDraftKey) return;
        const raw = x => window.Alpine?.raw ? window.Alpine.raw(x) : x;
        this.noteDrafts[this.noteDraftKey] = { text: this.noteText, quote: this.noteQuote,
          target: raw(this.noteTarget), range: this._noteRange, doc: this._noteDoc };
      },
      noteSync() {
        const key = this.noteChoice.about;
        if (key !== this.noteDraftKey) {
          this.noteRemember();
          const draft = this.noteDrafts[key] || {};
          this.noteDraftKey = key;
          this.noteText = draft.text || ''; this.noteQuote = draft.quote || '';
          this.noteTarget = draft.target || null;
          this._noteRange = draft.range || null; this._noteDoc = draft.doc || null;
          this.noteMsg = ''; this.noteError = false;
          const K = this._annKit();
          if (K?.pend) K.pend(this.bottom === 'notes' ? this.noteTarget : null);
          this.$nextTick(() => this.noteGrow());
        }
        this._noteRefresh();
      },

      async _noteStore() {
        const token = this._savedToken();
        if (!token) throw new Error('Save a GitHub token to read and save notes');
        for (const [name, global] of [['repo-address', 'RepoAddress'], ['notes', 'Notes']]) {
          if (!window[global]) await window.gh.load('kits/' + name + '.js');
        }
        return new window.GH({ token, repo: this.noteRegistry(), ref: 'main' });
      },
      async loadNoteItems() {
        if (this.noteLoading || !this._savedToken()) return;
        const epoch = this.noteEpoch;
        this.noteLoading = true;
        try {
          const reg = await this._noteStore();
          const items = await window.Notes.load(reg);
          if (epoch !== this.noteEpoch) return;
          this.noteItems = items;
          this.noteLoaded = true;
          this._noteRefresh();
        } catch (e) {
          if (epoch === this.noteEpoch) { this.noteError = true; this.noteMsg = 'Notes not loaded: ' + (e.message || e); }
        } finally { this.noteLoading = false; }
      },

      // A LIT LAUNCHER TAPPED: the drawer opens on About with the
      // passage quoted over an empty field. Everything up to the focus runs
      // inside the tap, since iOS raises the keyboard only for a focus made
      // there; the anchoring, which may have to load the kit, follows.
      noteSelection(held) {
        const range = held ? held.range : this._selRange, doc = held ? held.doc : this._selDoc;
        this.dropSelOffer();
        if (!range || !doc) return;
        const quote = String(range.toString()).replace(/\s+/g, ' ').trim();
        if (!quote) return;
        // THE PAGE'S SELECTION GOES HERE, inside the tap and before any field
        // is focused. It carries the platform's Copy menu, which would sit
        // over the page, and clearing it later is not safe: in WebKit the
        // document's selection includes the caret of a focused field, so a
        // removeAllRanges() after the Note field took the focus left the
        // keyboard up with nowhere to type (reported from an iPhone,
        // 2026-10-20). The Range was read already; the highlight follows it.
        try { const sel = doc.defaultView.getSelection(); if (sel) sel.removeAllRanges(); } catch (e) {}
        this.detect();
        this.noteSync();
        this.noteQuote = quote;
        this.noteTarget = null;
        this.noteMsg = '';
        // Kept for the way back: leaving the tab selects the passage again.
        this._noteRange = range; this._noteDoc = doc;
        this.openNotes();
        return this._noteAnchor(range, doc);
      },

      // The passage as the annotator's target, highlighted on the page while
      // the reader writes. Turning the kit on happens while the reader may
      // already be typing, so a focus it costs the Note field is put back.
      async _noteAnchor(range, doc) {
        const key = this.noteDraftKey;
        const ta = () => this.$refs.noteTa;
        const had = () => !!ta() && ta().ownerDocument.activeElement === ta();
        const before = had();
        const K = await this._noteKit(doc);
        if (key !== this.noteDraftKey) return;
        if (!K) { this.noteMsg = 'The annotator did not load; the note will be about the page'; return; }
        const t = K.targetFor ? K.targetFor(range) : null;
        if (t) { this.noteTarget = t; if (K.pend) K.pend(t); this.noteRemember(); }
        if (before && !had()) this._noteFocusField();
      },

      // The kit, on for `doc`. Already on for that document, it stays where it
      // is (an aim may have it in the dock); otherwise it is turned on with its
      // card in the hidden holder, since this tab is the surface.
      async _noteKit(doc) {
        try { if (!window.Annotate) await this._loadAnnotate(); } catch (e) { return null; }
        // This realm's kit, as openAnnotate uses: its card can live in this
        // document while it annotates the subject frame's.
        const K = window.Annotate;
        if (!K) return null;
        doc = doc || this._annDoc();
        if (!(K.enabled && K.doc === doc)) {
          await this.$nextTick();
          K.enable({ doc, subject: this._annSubject(doc), host: this.$refs.noteHold || null });
          this.annDocked = false;
          this.annOn = true;
        }
        this._noteRefresh();
        return K;
      },

      _annSubject(doc) {
        if (doc === document) return null;
        return { title: this.takePath,
                 url: window.RepoAddress.github.blob(this.repo, this.takeRef, this.takePath) };
      },

      // THE NOTES TAB, opened on the composer. It was the Comment tab
      // until 2026-12-06, renamed so one kind of record, a note
      // (kits/notes.js), carries one label; "comment" means GitHub's and
      // artifacts' own. openFloor still takes 'comment' for a caller written
      // before the rename. The panel along the foot of
      // the window leaves the page in view at its full width while a note is
      // written, which the sidebar's About tab, nearly the window's width on
      // a phone, did not. Everything up to the focus runs inside the tap that
      // asked, since iOS raises the keyboard only for a focus made there.
      openNotes() {
        this.notesView = 'compose';
        this.detect();
        this.openFloor('notes');
        this.noteTabOpen();
      },

      // On every visit to the tab: the list read fresh, and the field focused,
      // through the foothold first so a touch keyboard comes up with it.
      noteTabOpen() {
        this.noteSync();
        if (!this.noteLoaded) this.loadNoteItems();
        const proxy = this.$refs.noteProxy;
        try { proxy && proxy.focus({ preventScroll: true }); } catch (e) {}
        this.$nextTick(() => this._noteFocusField());
        // THE MOVE CAN MISS on a phone: the field may not be laid out yet on
        // the drawer's first open. So it is tried again while, and only while,
        // the focus is still on the foothold; a reader who has moved on is
        // left where they went.
        for (const ms of [50, 150, 400]) setTimeout(() => {
          if (this.bottom === 'notes' && proxy && proxy.ownerDocument.activeElement === proxy) this._noteFocusField();
        }, ms);
      },

      _noteFocusField() {
        const ta = this.$refs.noteTa || this.$root.querySelector('[data-fab-note-ta]');
        if (!ta) return;
        try { ta.focus({ preventScroll: true }); } catch (e) {}
        const end = ta.value.length;
        try { ta.setSelectionRange(end, end); } catch (e) {}
        this.noteGrow();
      },

      // Typing that reached the foothold anyway is carried into the field, and
      // the focus moves with it: a keystroke is a gesture, so the move cannot
      // be refused there.
      noteProxyInput() {
        const proxy = this.$refs.noteProxy;
        if (!proxy || !proxy.value) return;
        this.noteText += proxy.value;
        proxy.value = '';
        this._noteFocusField();
        // The caret again once the field holds the carried text.
        this.$nextTick(() => this._noteFocusField());
      },

      // Keep the bottom composer above a phone's keyboard.
      noteViewportFit() {
        const v = window.visualViewport;
        const writing = document.activeElement === this.$refs.noteTa || document.activeElement === this.$refs.noteProxy;
        this.noteViewport = v && this.bottom === 'notes' && (writing || this.noteViewport)
          && v.height < window.innerHeight - 80 ? { top: v.offsetTop, height: v.height } : null;
        this.noteGrow();
      },
      // Grow to the smaller of 128px and a quarter of the visible viewport.
      noteGrow() {
        const ta = this.$refs.noteTa;
        if (!ta) return;
        ta.style.height = 'auto';
        const cap = Math.min(128, Math.round((window.visualViewport?.height || window.innerHeight || 800) * 0.25));
        ta.style.height = Math.min(ta.scrollHeight + 2, cap) + 'px';
      },

      async saveNote() {
        this.noteSync();
        const text = this.noteText.trim();
        if (!text || this.noteSaving) return;
        const subject = { ...this.noteChoice }, key = this.noteDraftKey, written = this.noteText, epoch = this.noteEpoch;
        const t = this.noteTarget && window.Alpine && window.Alpine.raw ? window.Alpine.raw(this.noteTarget) : this.noteTarget;
        this.noteSaving = true; this.noteError = false; this.noteMsg = '';
        this.noteRemember();
        try {
          const reg = await this._noteStore();
          const vote = this.noteOnCall && this.noteVote ? this.noteVote : undefined;
          const note = window.Notes.make({ about: subject.about, text, anchor: t?.quote, vote, author: await window.Notes.author(reg) });
          const items = await window.Notes.append(reg, note);
          if (epoch !== this.noteEpoch) return;
          this.noteItems = items;
          this.noteLoaded = true;
          // Keep the current session's passage highlighted. Exporting the
          // annotation set must not save this same note a second time.
          const K = this._annKit();
          if (K && t) { const mark = K.add(t, text); mark.noteId = note.id; }
          if (this.noteDrafts[key]?.text === written) delete this.noteDrafts[key];
          if (this.noteDraftKey === key && this.noteText === written) this.noteClear();
          this._noteRefresh();
          this.noteMsg = 'Saved';
        } catch (e) {
          this.noteError = true; this.noteMsg = 'Not saved: ' + (e.message || e);
        } finally { this.noteSaving = false; }
      },

      noteDropQuote() {
        this.noteQuote = ''; this.noteTarget = null;
        this._noteRange = this._noteDoc = null;
        const K = this._annKit();
        if (K && K.pend) K.pend(null);
      },

      noteClear() {
        this.noteText = '';
        this.noteVote = '';
        this.noteDropQuote();
        delete this.noteDrafts[this.noteDraftKey];
        this.$nextTick(() => this.noteGrow());
      },

      async noteCopyAll() {
        try {
          await navigator.clipboard.writeText(this.notesList.map(n =>
            (n.anchor?.exact ? '> ' + n.anchor.exact + '\n\n' : '') + n.text + '\n\n' + n.author + ' · ' + n.at).join('\n\n'));
          this.noteError = false; this.noteMsg = 'Copied as Markdown';
        } catch (e) { this.noteError = true; this.noteMsg = 'Copy failed'; }
        setTimeout(() => { if (/^Cop/.test(this.noteMsg)) this.noteMsg = ''; }, 1600);
      },

      // Notes read or written elsewhere on the page.
      notesHeard(items) {
        if (this.noteLoading || this.noteSaving) return;
        this.noteItems = items;
        this.noteLoaded = true;
        this._noteRefresh();
      },

      // Notes follow the stable record key, including its consolidated IDs.
      _noteRefresh() {
        const subject = this.noteChoice, abouts = [subject.about, ...(subject.aliases || [])];
        const flat = (n, depth) => [{ ...n, depth }, ...n.replies.flatMap(r => flat(r, depth + 1))];
        this.notesList = window.Notes ? window.Notes.threads(this.noteItems, a => abouts.includes(a)).flatMap(n => flat(n, 0)) : [];
      },

      // The other half of the same row, and the reason it exists: the card has
      // one state now, so the only way to stop looking at it is to put it away.
      // disable() unmounts the card and KEEPS the set, which is what makes this
      // safe to tap: the notes are the kit's, not the card's, and the next aim
      // opens onto them again.
      annOff() {
        const A = this._annKit();
        if (A && A.enabled) A.disable();
        this.annOn = false;
        this.annDocked = false;
        this.notesView = 'compose';
      },

      // ── Reaching the annotator ────────────────────────────────────────────
      // WHICH kit: in a toss the annotated page runs in the subject frame and
      // loads its own copy, while this component is the shell's. So the notes
      // being taken can live in a window it does not own, and reading
      // window.Annotate alone finds nothing (or, worse, a second empty
      // instance the take grid opened). An ENABLED kit wins wherever it lives;
      // the shell's is the fallback. Cross-origin frames and #gz= sandboxes
      // throw on access; the take grid's own caveat names that case.
      // The annotator's two entry points both go through here, because the kit
      // arrives as a TRIO: kits/annotate.js owns the notes, kits/dictate.js is
      // the voice buffer its composer reads at the point of use, and
      // kits/peek.js is what its DOM reading calls. Loading only the first
      // leaves a composer with no microphone and a card with no DOM chip,
      // silently, since the annotator treats either absence as a capability the
      // browser does not have.
      // Both before annotate, so its card never mounts in the window between
      // loads and decides there is nothing to dictate with or read structure
      // from. Both are best-effort: a failure costs one chip, not the notes.
      async _loadAnnotate() {
        if (!window.Dictate) {
          try { await this._selfLoad('kits/dictate.js', () => !!window.Dictate); } catch (e) {}
        }
        if (!window.Peek) {
          try { await this._selfLoad('kits/peek.js', () => !!window.Peek); } catch (e) {}
        }
        await this._selfLoad('kits/annotate.js', () => !!window.Annotate);
      },
      // A #gz= sandbox is opaque, so notes taken through the take grid would pin
      // to the renderer shell rather than the page inside it. Worth saying
      // before the fact, which the Annotate entry's caveat does.
      //
      // An IN-DOCUMENT subject is the opposite case and must not be caught by
      // this: a file deck slide is rendered in this very document, so notes
      // land on the thing being described and the annotator is not blind at
      // all. `subjectFramed` is the distinction the flag actually wanted;
      // `viaToss` only ever stood in for it because until 2026-08-14 every
      // subject arrived inside a frame. The take grid's own `blind` local is
      // still the viaToss reading, which is right for the module caveat beside
      // it and wrong for this one, so the two are kept apart.
      get annBlind() { return !!(this.subjectFramed && !this.subjectReached); },

      _annKit() {
        const mine = window.Annotate;
        let framed = null;
        try {
          const w = window.__tossFrame && window.__tossFrame.contentWindow;
          if (w && w.Annotate) framed = w.Annotate;
        } catch (e) {}
        // An ENABLED kit wins: it is the one marking a document right now.
        for (const k of [mine, framed]) if (k && k.enabled) return k;
        // Otherwise the one holding NOTES. Dismissing the card turns the
        // annotator off without discarding the set, and in a toss the set is
        // in the frame; preferring the shell's empty instance there would make
        // the tab report zero notes over a page that has several.
        for (const k of [framed, mine]) if (k && k.items && k.items.length) return k;
        return mine || framed || null;
      },
    };
  },
};
