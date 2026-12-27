// kits/program-decks.js: what the Program view opens over itself
// (window.ProgramDecks): its charter or another file, read in the shared viewer,
// and an idea board its address names.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.

// An idea board in the takeover reads its cfg from a window key, one per mount (mountBoard).
let BOARD_MOUNTS = 0;

window.ProgramDecks = {
  members({ job, charterText }) {
    const WHERE = 'kits/program-decks.js';
    // The deck a file is read in, and the idea board's and which board it shows.
    let fileDeck = null, boardDeck = null, boardKey = '';
    return {
      // The charter, or a file an area links, in the house deck, read by the
      // shared reader (viewer.js) as the Files view's deck reads a file, its
      // header linking the file on GitHub. Without the deck kit, the file on
      // GitHub.
      openCharter(p){ return p?.charter ? this.openFile(p, p.charter, p.label) : undefined; },
      async openFile(p, path, title){
        if (!p || !path) return;
        const href = window.RepoAddress.github.blob(p.repo, p.ref || 'main', path);
        if (!window.swipeDeck && window.gh?.load) { try { await window.gh.load('kits/swipe-deck.js', { retry: true }); } catch { /* fall through */ } }
        if (!window.swipeDeck) { window.open(href, '_blank', 'noopener'); return; }
        fileDeck?.close?.();
        const parent = window.swipeDeck.top?.() || null, name = title || path.split('/').pop();
        const opts = {
          count: 1, start: 0, title: name, subtitle: [p.repo.split('/').pop(), path].join(' · '),
          icon: 'ph-file-text', link: { href, icon: 'ph-github-logo', title: 'Open ' + path + ' on GitHub' },
          index: () => ({ title: name, subtitle: path, icon: 'ph-file-text' }),
          render: (i, slide) => this.mountFile(p, path, slide),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0', immersive: true,
          onClose: () => { fileDeck = null; },
        };
        fileDeck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
      },
      // ── An idea board, in a takeover over the program ────────────────────
      // The board the shell's address names (&board= for its file, &pick= for a
      // pick call that names one) opens in a takeover over this page, so closing
      // it returns here; on a wide screen the deck's dock toggle keeps this page
      // beside it. The board is alpineComponents/idea-board.js, the component
      // pages/idea-board.html hosts in its own window, loaded on first use.
      // Closing drops the address, as the branch takeover's &detail= is dropped.
      async syncBoard(){
        const s = window.__app, pick = s?.programPick || '', board = pick ? '' : (s?.programBoard || '');
        const want = pick ? 'pick ' + pick : board ? 'board ' + board : '';
        if (want === boardKey) return;
        const old = boardDeck;
        boardKey = want; boardDeck = null; old?.close?.();
        if (!want) return;
        try {
          if (!window.swipeDeck) await window.gh.load('kits/swipe-deck.js', { retry: true });
          if (!window.IdeaBoard) await window.gh.load('alpineComponents/idea-board.js', { retry: true });
        } catch (e) {
          window.__note?.(e, { where: WHERE, why: 'The idea board did not open' });
          if (boardKey === want) { boardKey = ''; this.error = 'The idea board did not open: ' + window.GH.why(e); }
          return;
        }
        if (want !== boardKey) return;   // superseded while loading
        const addr = pick || board;
        const deck = boardDeck = window.swipeDeck.open({
          count: 1, start: 0, title: 'Idea board', subtitle: addr.split(':').pop(), icon: 'ph-squares-four',
          link: { href: window.RepoAddress.ownPage('idea-board.html', '#' + (pick ? 'user-call=' : 'gh=') + addr), icon: 'ph-arrow-square-out', title: 'Open the board on its own page' },
          index: () => ({ title: 'Idea board', subtitle: addr, icon: 'ph-squares-four' }),
          render: (i, slide) => this.mountBoard(slide, { board, pick }),
          release: (i, slide) => { slide.replaceChildren(); },
          slideScroll: false, innerClass: 'h-full w-full min-w-0',
          onClose: () => {
            if (boardDeck !== deck) return;
            boardDeck = null; boardKey = '';
            window.__app?.setProgramBoard?.('', '');
          },
        });
      },
      mountBoard(slide, { board, pick }){
        const el = document.createElement('div');
        el.className = 'h-full w-full min-w-0';
        const key = '__ideaBoardCfg' + (++BOARD_MOUNTS);
        window[key] = {
          framed: true, demo: null,
          param: k => (k === 'gh' ? board : k === 'user-call' ? pick : ''),
          loaded: B => { boardDeck?.setTitle?.(B.title || 'Idea board'); boardDeck?.setSubtitle?.(B.subject || ''); },
        };
        el.setAttribute('x-data', 'ideaBoard(window.' + key + ')');
        slide.append(el);
        window.Alpine.initTree(el);
      },
      mountFile(p, path, slide){
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden';
        el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, defaultMode: (f) => window.ViewRegistry.READ_MODE(f) })");
        el.dataset.programFile = path;
        slide.append(el);
        window.Alpine.initTree(el);
        // The charter's bytes are the Areas tab's; any other file is read here.
        const repo = p.repo, ref = p.ref || 'main';
        job('file', async () => {
          try {
            const text = path === p.charter ? await charterText(p) : (await this.ghAt(repo, ref).get(path)).text;
            if (el.isConnected) await el.__viewer?.show(path, text, { repo, ref });
          } catch (e) {
            if (!el.isConnected) return;
            el.remove();
            const note = document.createElement('p');
            note.className = 'text-base text-base-content/60 text-center py-16';
            note.textContent = 'Could not load it: ' + window.GH.why(e);
            slide.append(note);
          }
        }, 'tap');
      },
    };
  },
};
