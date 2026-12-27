// kits/fab-peek.js: Peek on the page in view, and what an element picked with it can do (window.FabPeek).
// Starts kits/peek.js with the floor panel as its place and gives it the
// launcher's verbs: note the element, or take its picture.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.

window.FabPeek = {
  members() {
    return {
      // Peek carries its own panel and reads the page in view (_subjectWin): the
      // tossed page's document where this page may read it, else this one.
      async openPeek(o = {}) {
        try { await this._need('kits/peek.js', 'Peek'); } catch (e) { this._say(e.message); return; }
        const doc = this._subjectWin().document;
        if (window.Peek.enabled) window.Peek.disable();
        // HOSTED in the floor panel: Peek's readings fill the panel's Peek
        // tab, its cover and outlines stay on the page it reads, and it hands
        // back the moment it ends. No onDock: the panel stays on the bottom
        // edge, so a hosted Peek's request for the other edge does nothing
        // (kits/peek.js returns early when a host is set).
        this.open = false;
        this.openFloor('peek');
        await this.$nextTick();
        if (!this.$refs.peekHost) await new Promise(r => requestAnimationFrame(() => r()));
        const host = this.$refs.peekHost || null;
        this.peekHosted = !!host;
        if (!host) this.bottom = '';
        window.Peek.enable({ doc, view: o.view || 'facts', verbs: this._peekVerbs(),
          host: host || undefined,
          onOff: () => { this.peekHosted = false; if (this.bottom === 'peek') this.bottom = ''; } });
        this.outMsg = 'Peek on: tap anything, tap again for its parent';
      },

      // PEEK'S VERBS ON THE PICKED ELEMENT, which were the Quick actions'
      // two Region takes until 2026-12-10 (the Content program's brief, on
      // the owner's direction): Copy page copies the element as a page that
      // renders alone (Peek.wrap, the string the Render reading proves in a
      // frame: the theme and vendor tags ride along, framework attributes do
      // not), and PNG previews the renderer's image of it. The reader steps
      // to the ancestor they mean first, with Peek's own up and down.
      //
      // Note (inquiry fab-ring-notes-onlgdp, questions 3 to 5, 2026-12-13)
      // writes a note on the element Peek shows, through the composer the
      // ring's Note opens: the element's text is the note's quoted passage,
      // so the note lands in the notes store anchored to that text, as a note
      // on a selection does (noteSelection). An element with no text, or
      // more than PEEK_NOTE_MAX characters of it, asks for another pick.
      PEEK_NOTE_MAX: 600,
      _peekVerbs() {
        return [
          { label: 'Note', run: (el) => {
            if (!el) return 'Pick an element';
            const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!text) return 'No text here to anchor a note; step to its parent';
            if (text.length > this.PEEK_NOTE_MAX) return 'Too much text to quote; step down to a smaller element';
            const doc = el.ownerDocument;
            const range = doc.createRange();
            range.selectNodeContents(el);
            if (window.Peek?.enabled) window.Peek.disable();
            this.noteSelection({ range, doc });
            return 'Noting';
          } },
          { label: 'Copy page', run: async (el) => {
            if (!el) return 'Pick an element';
            const html = window.Peek.wrap(el);
            return await (await this._need('kits/io.js', 'io')).copy(html) ? 'Copied' : 'Copy failed';
          } },
          { label: 'PNG', run: async (el) => {
            if (!el) return 'Pick an element';
            const r = await this.previewDomShot('element', el);
            // Peek's panel sits above the house takeover. Once it has supplied
            // the element, put it away so the image is what the reader sees.
            if (window.Peek?.enabled) window.Peek.disable();
            return 'Previewing ' + r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString();
          } },
        ];
      },
    };
  },
};
