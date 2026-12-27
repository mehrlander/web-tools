// kits/map-deck.js: the Map's document reader (window.MapDeck).
// A list of files read one at a time in a swipe deck: what each slide shows,
// the reading it is in, the links that page within the deck, and the menu of
// places a file opens in.
//
// The Map's component takes these members as its own (map.js, mix), so `this`
// is the Map, or the part that called.
(function () {
  const { useRef, esc, renderDoc } = window.MapUi;

  window.MapDeck = {
    members() {
      const docCache = new Map();  // ref:path -> raw text
      // One recursive tree per repository and ref, shared by every slide, so a
      // rendered document links a name only where the repository has the file.
      const repoPathCache = new Map();
      const shortRef = ref => /^[0-9a-f]{40}$/.test(ref) ? ref.slice(0, 7) : ref;
      const addressOf = src => src.repo + '@' + src.ref + ':' + src.path;

      return {
        b64(text){ return window.GH.toBase64(text); },
        docTitle(d){ return d.path.slice(d.path.lastIndexOf('/') + 1); },

        _deck: null,
        _deckKey: '',
        _deckFiles: null,
        _deckToken: 0,
        _deckSerial: 0,
        _deckReading: null,
        // A deck slide's path is a hub path, or owner/repo@ref:path. One parse, so
        // the fetch, the copied address and the links agree on which file it is.
        // `foreign`: not the hub's, at the ref this view runs at.
        deckSource(p){
          const a = window.RepoAddress.parse(p), src = a?.ref ? { repo: a.repo, ref: a.ref, path: a.path } : { repo: this.hub(), ref: useRef(), path: p };
          return { ...src, foreign: src.repo !== this.hub() || src.ref !== useRef() };
        },
        async docDeckText(path){
          const src = this.deckSource(path), key = addressOf(src);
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
          const { repo, ref, path: at } = this.deckSource(path);
          return { repo, ref, path: at, url: window.RepoAddress.github.blob(repo, ref, at) };
        },
        // Every path of a file's repository at its ref, folders too, so a link to
        // one goes to GitHub's. A failed read leaves the links as written, and
        // the next slide asks again.
        async deckRepoPaths({ repo, ref }){
          try {
            return await window.GH.once(repoPathCache, repo + '@' + ref, async () => {
              const tree = await new window.GH({ token: window.TOKEN, repo, ref }).req('git/trees/' + encodeURIComponent(ref) + '?recursive=1');
              return new Set((tree?.tree || []).map(e => e.path));
            });
          } catch (e) { this.noteOf(e, 'The links of a document in ' + repo + ' stay as written'); return new Set(); }
        },
        deckReading(path){ return this._deckReading?.[path] || 'rendered'; },
        deckCanRender(path){ return /\.(?:md|markdown|csv)$/i.test(path || ''); },
        async docDeckRead(host, path){
          const generation = (host.__deckRenderGeneration || 0) + 1;
          host.__deckRenderGeneration = generation;
          const reading = this.deckReading(path);
          const src = this.deckSource(path), scratch = host.ownerDocument.createElement('div');
          let text, actual, paths;
          await this.tapJob('reader, ' + src.path, async () => {
            text = await this.docDeckText(path);
            actual = await renderDoc(scratch, src.path, text, this.docDeckAddr(path), reading);
            // Another repository's paths are asked for only where a link needs them.
            const links = actual === 'rendered' && (!src.foreign || [...scratch.querySelectorAll('a[href]')].some(a => !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(a.getAttribute('href'))));
            paths = links ? await this.deckRepoPaths(src) : null;
          });
          // A lazy rendered pass may finish after the reader has asked for raw.
          // Build off-DOM and commit only the newest request whose mode still
          // agrees with the file's state.
          if (host.__deckRenderGeneration !== generation || this.deckReading(path) !== reading) return host;
          host.replaceChildren(...scratch.childNodes);
          if (actual !== reading && this.deckCanRender(path)) {
            this._deckReading = { ...(this._deckReading || {}), [path]: actual };
            if (this.deckPath() === path) this._deck?.setActions?.(this.deckActions(path));
          }
          if (paths) window.mdDoc?.linkRepoFiles?.(host, {
            path: src.path,
            paths,
            href: (target, hash) => window.RepoAddress.github.blob(src.repo, src.ref, target) + (hash || ''),
            open: target => this.openDeckLink(target, src),
          });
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
          slide.innerHTML = '<div data-deck-content></div>';
          return this.fillSlide(slide.querySelector('[data-deck-content]'), d.path, token);
        },
        fillSlide(box, path, token){
          box.innerHTML = '<div class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>';
          const done = this.docDeckRead(box, path).catch(e => {
            box.innerHTML = '<div class="text-base text-error font-mono py-4">Load failed: ' + esc(window.GH.why(e)) + '</div>';
            this.noteOf(e, path + ' is not shown');
          }).then(() => box);
          (this._slideReady ||= new Map()).set(path, { token, promise: done });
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
          return box && this.fillSlide(box, path, this._deckToken);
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
        // A link tapped in a slide, `from` being that slide's file: to the slide
        // that shows it, else to a deck of its own over this one.
        async openDeckLink(target, from = this.deckSource('')){
          if (!target?.path) return;
          const want = { ...from, path: target.path }, name = from.foreign ? addressOf(want) : target.path;
          const at = (this._deckFiles || []).findIndex(f => addressOf(this.deckSource(f.path)) === addressOf(want));
          if (at >= 0) {
            this._deck?.deck?.build?.(at);
            this._deck?.deck?.go?.(at);
            return this.landDeckHash(this._deckFiles[at].path, target.hash);
          }
          const parent = this._deck;
          return this.openFileDeck([{ path: name }], 0, {
            icon: 'ph-file-text', key: 'linked:' + name,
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
          actions.push({ icon: 'ph-dots-three-vertical', title: 'Reference and actions',
            onClick: (_deck, btn) => this.openDeckMenu(btn) });
          return actions;
        },
        // The same deck over files named by repository and path, on main.
        openRepoFiles(files, at, o){
          return this.openFileDeck(files.map(f => ({ path: this.wholeRepo(f.repo) + '@main:' + f.path, local: f.repo + '/' + f.path })), at, { label: f => ({ title: f.local }), ...o });
        },
        // ONE DECK FOR BOTH LISTS, and that is the point of the shape rather
        // than a saving. One tab read a row here; another reached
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
        // press deeper for every row they looked at. Where the open deck is of the
        // same list (`key`) and holds the file, it goes to that slide. Any other
        // list takes its place: the pager, the title and the swipe range all
        // belong to the old set.
        async openFileDeck(files, start, o){
          if (!files?.length) return;
          const { icon, key, context = '', label, parent = null, hash = '' } = o || {};
          start = Math.max(0, Math.min(start, files.length - 1));
          const held = !parent && this._deck && this._deckKey === key ? this._deckFiles.findIndex(f => f.path === files[start].path) : -1;
          if (held >= 0) {
            this._deck.deck.go(held);
            return hash ? this.landDeckHash(files[start].path, hash) : this._deck;
          }
          const previous = parent
            ? { deck: this._deck, key: this._deckKey, files: this._deckFiles, token: this._deckToken }
            : null;
          if (!window.swipeDeck) await window.gh?.load?.('kits/swipe-deck.js', { retry: true }).catch(e => this.noteOf(e, 'A file opens in the Files view'));
          if (!window.swipeDeck) return this.openHubFile(files[start].path);
          // Taken down in place, a linked file's deck before the one under it:
          // close() goes Back in the history, which would arrive after the new
          // deck has opened and close that one.
          const before = !parent && !!this._deck;
          while (!parent && this._deck) { const deck = this._deck; deck.drop(); if (this._deck === deck) this._deck = null; }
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
            : window.swipeDeck.open({ ...opts, back: !!parent, replace: before });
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
        // reader of this menu already knows. The leading ellipsis says the copied
        // value is longer.
        deckAddressHint(path){
          const { ref, path: at } = this.deckSource(path);
          return '…@' + shortRef(ref) + ':' + at;
        },
        async deckCopy(text, said){
          const toast = window.Alpine?.store?.('toast');
          try {
            if (!await window.copy.text(typeof text === 'function' ? await text() : text)) throw new Error('the browser refused it');
            toast?.('check', said, 'alert-success', 2000);
          } catch (e) {
            toast?.('warning', 'Could not copy: ' + window.GH.why(e), 'alert-error', 4000);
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
          const src = this.docDeckAddr(path), full = addressOf(src);
          const rows = [
            { icon: 'ph-at', label: 'Copy address', hint: this.deckAddressHint(path),
              full,
              run: () => this.deckCopy(full, 'Address copied') },
            { icon: 'ph-file-text', label: 'Copy path', hint: src.path,
              run: () => this.deckCopy(src.path, 'Path copied') },
            { icon: 'ph-link', label: 'Copy GitHub link',
              hint: 'the blob at ' + shortRef(src.ref),
              run: () => this.deckCopy(src.url, 'Link copied') },
            { icon: 'ph-copy', label: 'Copy contents', hint: 'the file as it reads here',
              run: () => this.deckCopy(() => this.docDeckText(path), 'Contents copied') },
            { icon: 'ph-arrow-right', label: 'Open in the files view',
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
