// repo-doc.js: a document of the open repository as a view draws it: a README, or one
// of a project's documents.
//
//   ...window.RepoDoc.reader('project', 'doc')
//       spread into a component: texts.project and texts.doc, each
//       { key, loading, html, error }, readText(slot, paths, title) to fill one, and
//       followDocLink(event) for a click in it
//   RepoDoc.READMES     the names a README goes by
//   RepoDoc.isFile(p)   whether a path names a file and not a folder
//
// Attaches to window.RepoDoc.
(() => {
  const WHERE = 'kits/repo-doc.js';
  // The names a README goes by, in the order they are asked for.
  const READMES = ['README.md', 'readme.md', 'README.markdown', 'Readme.md'];
  const isFile = p => /\.[^./]+$/.test(p.split('/').pop());
  // One document as the markup its <article> holds, or as plain text where a script
  // did not load. A relative link gets the address of the file it names on GitHub,
  // with `data-repo-path` for a click to open it here (followDocLink): written for
  // GitHub, it would otherwise resolve against this page.
  async function renderDoc(text, { repo, ref, path }){
    try {
      await window.GuideRender.needMarked();
      for (const kit of window.mdDoc ? [] : ['kits/src-doc.js', 'kits/md-doc.js']) await window.gh.load(kit, { retry: true });
    } catch (e) { window.__note?.(e, { where: WHERE, why: 'A document is shown as plain text' }); }
    if (!window.mdDoc || !window.markdownHtml.ready()) return window.markdownHtml(text);
    const box = document.createElement('template');
    box.innerHTML = window.mdDoc.html(text, { proseClass: '' });
    for (const a of box.content.querySelectorAll('a[href]:not([href^="#"])')) {
      const to = window.mdDoc.repoPath(path, a.getAttribute('href'));
      if (!to) continue;
      a.setAttribute('href', window.RepoAddress.github[isFile(to.path) ? 'blob' : 'tree'](repo, ref, to.path) + to.hash);
      a.dataset.repoPath = to.path;
    }
    return box.innerHTML;
  }

  const reader = (...slots) => ({
    texts: Object.fromEntries(slots.map((slot) => [slot, {}])),
    // Read the first of `paths` that is there into texts[slot], at the open repo and
    // ref. An answer for something no longer shown is dropped, and a read that failed
    // is asked again the next time. `title` is the name the page already shows, which
    // a document's own first heading need not repeat.
    async readText(slot, paths, title){
      const s = Alpine.store('browser'), { repo, ref, gh } = s, key = repo + '@' + ref + ':' + paths[0];
      if (!repo || !gh || this.texts[slot].key === key) return;
      this.texts[slot] = { key, loading: true, html: '', error: '' };
      let html = '', error = '';
      try {
        await window.GH.job('Read ' + paths[0].split('/').pop(), 'arrival', async () => {
          for (const path of paths) {
            const file = await window.GH.found(gh.get(path));
            if (file) { html = this.dropRepeatedTitle(await renderDoc(file.text, { repo, ref, path }), title); return; }
          }
        });
      } catch (e) {
        error = paths[0].split('/').pop() + ' did not read: ' + window.GH.why(e);
        window.__note?.(e, { where: WHERE, why: paths[0] + ' of ' + repo + ' is not shown' });
      }
      if (this.texts[slot].key === key) this.texts[slot] = { key: error ? '' : key, loading: false, html, error };
    },
    // A click in one of them. A heading of the same document scrolls to it: its slug
    // is matched here rather than written as an id, which an element of this shell may
    // have. A file or folder of the repository opens here, and a click with a modifier
    // is the browser's.
    followDocLink(e){
      const a = e.target.closest('a'), href = a?.getAttribute('href') || '';
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (href.startsWith('#')) {
        let slug = href.slice(1);
        try { slug = decodeURIComponent(slug); } catch { /* a bare percent sign: as written */ }
        const at = [...e.currentTarget.querySelectorAll('h1,h2,h3,h4,h5,h6')].find(h => window.mdDoc?._slugify(h.textContent) === slug.toLowerCase());
        if (at) { e.preventDefault(); at.scrollIntoView({ block: 'start' }); }
        return;
      }
      const path = a.dataset.repoPath;
      if (!path) return;
      e.preventDefault();
      if (isFile(path)) this.openFile(path); else this.openFolder(path);
    },
    // A README that opens with the project's own name as its title says it
    // twice, once in the masthead just above, so that first heading goes.
    dropRepeatedTitle(html, label){
      const m = /^\s*<h1[^>]*>([\s\S]*?)<\/h1>\s*/i.exec(html || '');
      const text = t => String(t || '').replace(/<[^>]+>/g, '').trim().toLowerCase();
      return m && label && text(m[1]) === text(label) ? html.slice(m[0].length) : html;
    },
  });

  window.RepoDoc = { READMES, isFile, reader };
})();
