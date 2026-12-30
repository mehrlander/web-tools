// map-comments.js: Comments, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// Code files read through their comment blocks and docstrings
// (data/comments/), by topic or by the document they cite.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapComments() {
  Alpine.data('mapComments', function () {
    const {
      esc, tally, selRef, mapPillStrip, mapToolbar, mapChip, mapChipOn, mapChipOff, mapChipNone,
      repoStrip,
    } = window.MapUi;

    // Comments: every comment block and docstring in a repository's code,
    // written by python/comment-blocks.py. A repository offers its own by
    // naming a path under `comments` in its .web-tools.json.
    const COMMENTS_PAYLOAD = 'data/comments/web-tools.json', COMMENTS_BUILDER = 'python/comment-blocks.py';
    // CMT_FILES holds each file read for a card, CMT_MEMO the last lookup and
    // the last rows of a payload, CMT_STATS what a drawn card counted.
    const CMT_FILES = new Map(), CMT_MEMO = new Map(), CMT_STATS = new Map();
    const CMT_KINDS = [{ v: 'header', n: 'Header' }, { v: 'docstring', n: 'Docstring', tip: "Functions and classes; a module's own is under Header" }, { v: 'comment', n: 'Inline', tip: 'Three words or more; a run of comment lines is one block' }];

    return {
      // A Comments link, or Back and Forward to one.
      addressed({ about }) { this.cmtQ = about || ''; },
      tabAbout() {
        return { notes: [this.cmtData && `${this.cmtData.files.length.toLocaleString()} code files with comments and ${this.cmtData.blocks.length.toLocaleString()} comment blocks in ${this.cmtData.repo}, as python/comment-blocks.py found them; ${this.cmtData.docs.size} documents named.`] };
      },

      tabReads() { return Promise.all([this.loadEstateComments(), this.loadComments()]); },

      tabSources({ add }) {
        add(this.cmtSubject?.path || COMMENTS_PAYLOAD, 'Payload', '', this.cmtSubject?.repo); add(COMMENTS_BUILDER, 'Builder');
      },

      template: `
          <section x-show="mapTab==='comments'" x-effect="mapTab === 'comments' && window.__app?.setMapCtx?.({ about: cmtQ.trim() })">
            ${mapToolbar(`<label class="input input-sm text-base flex items-center gap-2 min-w-0 grow sm:grow-0 sm:w-80" data-at="comments-lookup" data-slot="frame:search">
                    <i class="ph ph-magnifying-glass text-lg text-base-content/40" aria-hidden="true"></i>
                    <input type="search" class="grow min-w-0 text-base" placeholder="Words in comments" aria-label="Words in comments, or a cited document"
                           data-find-input list="cmt-docs" x-model.debounce.250ms="cmtQ" @keydown.escape="cmtQ = ''"/>
                    <datalist id="cmt-docs"><template x-for="d in cmtDocList" :key="d"><option :value="d"></option></template></datalist>
                  </label>
                  <span class="inline-flex items-baseline gap-1 text-sm">${tally('file', 'cmtTally.rows', '', true)}<span>with comments</span></span>${tally('comment', 'cmtTally.blocks')}
                  <button type="button" x-show="cmtMode === 'doc'" @click="cmtOpenDoc(cmtQ.trim())" class="${mapChip} ${mapChipOff}">
                    <i class="ph ph-book-open" aria-hidden="true"></i><span x-text="'Read ' + cmtQ.trim().split('/').pop()"></span></button>`,
              { show: repoStrip('cmtRepoItems', '', '').show, html: repoStrip('cmtRepoItems', 'cmtSubject?.repo || hub()', 'selectCmtRepo(r.key)').html })}

            <div x-show="cmtLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="cmtErr" class="text-base text-error font-mono" x-text="cmtErr"></div>
            <p x-show="cmtReposErr" class="mb-3 text-sm text-error" x-text="cmtReposErr"></p>

            <div x-show="cmtData" class="flex flex-col gap-1 mb-3 max-sm:mb-2 text-sm" data-at="comments-filters" data-slot="frame:count-chips">
              <template x-for="f in [{ k: 'kind', n: 'Kind' }, { k: 'top', n: 'Folder' }, { k: 'doc', n: 'Cites' }]" :key="f.k">
                <div class="${mapPillStrip} items-center gap-1" :data-cmt-facet="f.k">
                  <span class="w-14 shrink-0 text-base-content/60" x-text="f.n"></span>
                  <template x-for="o in cmtFacetOpts(f.k)" :key="o.v">
                    <button type="button" @click="cmtPick(f.k, o.v)" :data-title-tip="o.tip || null" class="${mapChip}"
                            :class="cmtPicked(f.k) === o.v ? '${mapChipOn}' : o.c ? '${mapChipOff}' : '${mapChipNone}'">
                      <span x-text="o.n"></span><span class="opacity-60 tabular-nums" x-text="o.c"></span></button>
                  </template>
                </div>
              </template>
            </div>

            <div x-show="cmtData && cmtRows.length" data-comments-root data-pattern="linked-swiper" data-at="comments-strip"
                 x-effect="mapTab === 'comments' && cmtRows.length && [cmtRows] && $nextTick(() => cmtMount($el))">
              <div data-comments-list role="listbox" aria-label="Files" data-slot="list" data-part="list">
                <template x-for="r in cmtRows.slice(0, cmtDrawn)" :key="r.id">
                  <div :data-row="r.id" data-part="item" role="option" :tabindex="r.id === cmtSel ? 0 : -1" :aria-selected="String(r.id === cmtSel)"
                       class="flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-2 hover:bg-base-200 aria-selected:bg-primary/10">
                    <i class="ph shrink-0 text-base-content/40" :class="'ph-file-code'" aria-hidden="true"></i>
                    <span class="min-w-0 flex-1">
                      <span class="flex text-base"><span class="min-w-0 truncate text-base-content/40" x-text="r.dir"></span><span class="max-w-full shrink-0 truncate font-medium" x-text="r.base"></span></span>
                      <span x-show="cmtFacet.kind === 'header'" class="block truncate text-base text-base-content/70" x-text="cmtFacet.kind === 'header' ? cmtFirst(r) : ''" data-cmt-first></span></span>
                    <span x-show="cmtFacet.kind !== 'header'" class="flex-none font-mono text-sm tabular-nums text-base-content/50" x-text="r.n"></span>
                  </div>
                </template>
              </div>
              <div data-comments-card data-part="detail"></div>
            </div>
            <div x-show="cmtData && !cmtLoading && !cmtRows.length" class="text-base text-base-content/40 py-10 text-center">
              no comment block matches
            </div>
          </section>
      `,

      // ── Comments ──────────────────────────────────────────────────────────
      // The query rides in the address as ?about= while the tab is open.
      cmtQ: window.__app?.mapCtx?.about || '',
      cmtData: null, cmtLoading: false, cmtErr: '', cmtSel: null,
      cmtDrawn: 40,   // rows drawn, of cmtRows: the strip adds as many again (map.js, strip's upTo)
      cmtFacet: { kind: '', top: '' },
      // The repositories that offer a payload.
      estateComments: null, cmtReposLoading: false, cmtReposErr: '', cmtRepo: '',
      async loadEstateComments(){
        if (this.hasToken()) await this.readOnce('estateComments', 'cmtRepos', 'The repositories\' list', () => this.reposDeclaring('comments'));
      },
      get cmtRepoItems(){ return (this.estateComments || []).map(g => ({ key: g.repo, label: g.short, n: null, title: g.repo + ': ' + g.path })); },
      get cmtSubject(){
        const rows = this.estateComments || [];
        return rows.find(r => r.repo === this.cmtRepo) || rows.find(r => r.repo === this.hub()) || { repo: this.hub(), path: COMMENTS_PAYLOAD };
      },
      selectCmtRepo(repo){
        if (this.cmtRepo === repo) return;
        this.cmtRepo = repo; this.cmtFacet = { kind: '', top: '' };
        this.tapJob('comments of ' + repo, () => this.loadComments());
      },
      loadComments(){
        const { repo, path } = this.cmtSubject, ref = selRef(repo, repo === this.hub() ? '' : path);
        return this.readPick('cmtData', 'cmt', 'Comments payload', repo + '@' + ref + ':' + path, async () =>
          this.cmtIndex(JSON.parse((await new window.GH({ token: window.TOKEN, repo, ref }).get(path)).text), repo, ref));
      },
      // The payload as files, blocks, and the blocks naming each document. What
      // asks every block, about 28,000 of them, reads them past Alpine's proxies.
      cmtIndex(p, repo, ref){
        const files = [], blocks = [], docs = new Map();
        for (const [path, rows] of p.files || []) {
          const fi = files.length, slash = path.lastIndexOf('/');
          const f = { path, dir: path.slice(0, slash + 1), base: path.slice(slash + 1), top: slash < 0 ? '(root)' : path.split('/')[0], blocks: [] };
          files.push(f);
          for (const row of rows) {
            // An older payload, which another repository may still hold, puts
            // the block's line number first. A text of several lines is a list.
            const [kind, lines, refs = [], gone = []] = typeof row[0] === 'number' ? row.slice(1) : row;
            const text = [].concat(lines).join('\n');
            const b = { i: blocks.length, f: fi, kind, text, refs, gone };
            blocks.push(b); f.blocks.push(b.i);
            for (const r of refs) (docs.get(r) || docs.set(r, []).get(r)).push(b.i);
          }
        }
        return { repo, ref, files, blocks, docs };
      },
      get cmtDocList(){ return this.cmtData ? [...this.cmtData.docs.keys()].sort() : []; },
      // all: nothing typed; doc: a document some block names; topic: any other text.
      get cmtMode(){
        const q = this.cmtQ.trim();
        return !q ? 'all' : this.cmtData?.docs.has(q) ? 'doc' : 'topic';
      },
      // Typed words find the blocks holding them as a phrase, or failing that
      // every one of them; a quoted phrase is one word. Kept per payload and
      // query, and the text they are matched against made at the first of them.
      get cmtTopic(){
        const d = Alpine.raw(this.cmtData), q = this.cmtQ.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!d) return { terms: [], hits: [] };
        const memo = CMT_MEMO.get('topic:' + d._key);
        if (memo?.q === q) return memo;
        for (const b of d.blocks) b.low ??= b.text.toLowerCase().replace(/\s+/g, ' ');
        const terms = [...q.matchAll(/"([^"]+)"|(\S+)/g)].map(m => m[1] || m[2]);
        const phrase = !q.includes('"') && terms.length > 1 ? q : '';
        let hits = phrase ? d.blocks.filter(b => b.low.includes(phrase)) : [];
        const out = hits.length ? { q, terms: [phrase], hits } : { q, terms, hits: d.blocks.filter(b => terms.every(w => b.low.includes(w))) };
        CMT_MEMO.set('topic:' + d._key, out);
        return out;
      },
      get cmtTerms(){ return this.cmtTopic.terms; },
      get cmtHits(){
        const d = Alpine.raw(this.cmtData);
        if (!d) return [];
        const mode = this.cmtMode;
        if (mode === 'all') return d.blocks;
        if (mode === 'doc') return (d.docs.get(this.cmtQ.trim()) || []).map(i => d.blocks[i]);
        return this.cmtTopic.hits;
      },
      // Cites is the lookup itself, set to a document, so its pick rides in ?about=.
      cmtPicked(k){ return k === 'doc' ? (this.cmtMode === 'doc' ? this.cmtQ.trim() : '') : this.cmtFacet[k]; },
      cmtPick(k, v){
        const next = this.cmtPicked(k) === v ? '' : v;
        if (k === 'doc') this.cmtQ = next; else this.cmtFacet[k] = next;
      },
      // A header's first sentence, less the file's own name where it opens with it.
      cmtFirst(r){
        const t = (r.blocks[0]?.text || '').split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
        const own = t.match(/^\S*\.\w+\s*(?:[:\u2014]|--?)\s+/);
        return own && own[0].includes(r.base) ? t.slice(own[0].length) : t;
      },
      // Whether a block passes the facets, all but `skip`.
      cmtPass(skip){
        const { kind, top } = this.cmtFacet, { files } = Alpine.raw(this.cmtData);
        return b => (skip === 'kind' || !kind || b.kind === kind) && (skip === 'top' || !top || files[b.f].top === top);
      },
      // Each facet's values, counted under the query and the other facet.
      cmtFacetOpts(k){
        const d = Alpine.raw(this.cmtData), pass = d && this.cmtPass(k);
        if (!d) return [];
        if (k === 'doc') return this.cmtDocOpts;
        const count = new Map();
        for (const b of this.cmtHits) if (pass(b)) {
          const v = k === 'kind' ? b.kind : d.files[b.f].top;
          count.set(v, (count.get(v) || 0) + 1);
        }
        if (k === 'kind') return CMT_KINDS.map(o => ({ v: o.v, n: o.n, tip: o.tip, c: count.get(o.v) || 0 }));
        if (this.cmtFacet.top && !count.has(this.cmtFacet.top)) count.set(this.cmtFacet.top, 0);
        return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, c]) => ({ v, n: v, c }));
      },
      // The documents comments name, most cited first, counted under Kind and
      // Folder and, unless a document is itself the lookup, under the words typed.
      get cmtDocOpts(){
        const d = Alpine.raw(this.cmtData), picked = this.cmtPicked('doc'), count = new Map(), pass = this.cmtPass();
        for (const b of picked ? d.blocks : this.cmtHits) if (b.refs.length && pass(b)) for (const r of b.refs) count.set(r, (count.get(r) || 0) + 1);
        if (picked && !count.has(picked)) count.set(picked, 0);
        const base = (p) => p.split('/').pop(), same = new Map();
        for (const p of d.docs.keys()) same.set(base(p), (same.get(base(p)) || 0) + 1);
        return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([v, c]) => ({ v, n: same.get(base(v)) > 1 ? v.split('/').slice(-2).join('/') : base(v), c, tip: v }));
      },
      // A row per file holding a block the lookup reaches, most blocks first.
      // Kept per payload and query, since every binding on the tab reads it.
      get cmtRows(){
        const d = Alpine.raw(this.cmtData);
        if (!d) return [];
        const key = d._key + '|' + this.cmtQ.trim() + '|' + this.cmtFacet.kind + '|' + this.cmtFacet.top;
        const memo = CMT_MEMO.get('rows:' + d._key);
        if (memo?.key === key) return memo.rows;
        const shown = this.cmtHits.filter(this.cmtPass()), by = new Map();
        for (const b of shown) (by.get(b.f) || by.set(b.f, []).get(b.f)).push(b);
        const rows = [...by.entries()].map(([fi, bs]) => {
          const f = d.files[fi];
          return { id: 'file:' + f.path, key: f.path, fi, dir: f.dir, base: f.base, n: bs.length, blocks: bs };
        }).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
        CMT_MEMO.set('rows:' + d._key, { key, rows, blocks: shown.length });
        return rows;
      },
      get cmtTally(){
        const rows = this.cmtRows;
        return { rows: rows.length, blocks: this.cmtData ? CMT_MEMO.get('rows:' + this.cmtData._key)?.blocks || 0 : 0 };
      },
      // A card: the file read through its comments (kits/comment-view.js),
      // each docstring and comment in place and the code folded between them,
      // with the lookup's words or document marked and the first mark in view.
      cmtCard(r){
        return `<div class="flex min-w-0 flex-col" data-cmt-card="${esc(r.id)}"><span class="loading loading-dots loading-sm opacity-30"></span></div>`;
      },
      async cmtFill(el, r){
        const d = this.cmtData, card = el.querySelector('[data-cmt-card]');
        if (!card) return;
        try {
          if (!window.commentView) await gh.load('kits/comment-view.js');
          const key = d.repo + '@' + d.ref + ':' + r.key;
          const src = await window.GH.once(CMT_FILES, key, () => this.tapJob(r.key, async () =>
            (await new window.GH({ token: window.TOKEN, repo: d.repo, ref: d.ref }).get(r.key)).text)), { terms, doc } = this.cmtCtx(r), kind = this.cmtFacet.kind;
          if (!card.isConnected) return;
          const st = window.commentView.render(card, src, r.key.split('.').pop(), { mark: this.cmtRe(terms, doc), kind, counts: false });
          CMT_STATS.set(key, st);
          const slot = r.id === this.cmtSel && document.querySelector('[data-comments-root] [data-ls="head"] [data-cmt-stats]');
          if (slot) slot.innerHTML = this.cmtStats(r, st);
          const m = card.querySelector((kind ? `[data-cv-kind="${kind}"] ` : '') + 'mark') || card.querySelector(kind ? `[data-cv-kind="${kind}"]` : 'mark');
          let sc = m && m.parentElement;
          while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
          if (m && sc && sc !== document.body) sc.scrollTop += m.getBoundingClientRect().top - sc.getBoundingClientRect().top - 96;
        } catch (e) {
          card.innerHTML = `<span class="text-base text-error font-mono">${esc('Could not read ' + r.key + ': ' + window.GH.why(e))}</span>`;
        }
      },
      // The file's comments that match, of all it has, as the list counts them.
      cmtStats(r, st){ return window.commentView.statsHtml({ ...st, n: r.n, total: this.cmtData.files[r.fi].blocks.length }); },
      // What a card marks: the typed words, or the document looked up.
      cmtCtx(r){
        const mode = this.cmtMode;
        return { terms: mode === 'topic' ? this.cmtTerms : [], doc: mode === 'doc' ? this.cmtQ.trim() : '' };
      },
      cmtBlob(path){ return window.RepoAddress.github.blob(this.cmtData.repo, this.cmtData.ref, path); },
      // One pattern for the terms or the document's path and file name, longest first.
      cmtRe(terms, doc){
        const needles = [...new Set((doc ? [doc, doc.split('/').pop()] : terms).filter(Boolean))].sort((a, b) => b.length - a.length);
        return needles.length ? new RegExp(needles.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')).join('|'), 'gi') : null;
      },
      cmtOpenDoc(path){
        const d = this.cmtData;
        this.openFileDeck([{ path: d.repo + '@' + d.ref + ':' + path, t: path }], 0, {
          icon: 'ph-file-text', key: 'comments:' + path, label: () => ({ title: path, subtitle: d.repo + ' · ' + d.ref }) });
      },
      cmtMount(root){
        const rows = () => this.cmtRows;
        return this.strip(root, { sel: 'cmtSel', upTo: 'cmtDrawn', rows, name: r => ({ title: r.key }),
          card: (r, el) => { el.innerHTML = this.cmtCard(r); this.cmtFill(el, r); },
          // The GitHub icon by the file's name (the source peek's convention),
          // and the file's comment blocks and comment share, in view as the
          // card scrolls.
          head: ({ i, n, tight }) => {
            const r = rows()[i], d = this.cmtData;
            if (!r) return '';
            const st = CMT_STATS.get(d.repo + '@' + d.ref + ':' + r.key);
            return window.linkedSwiper.head({ title: tight ? r.base : r.key }, i, n, 'card', { deck: true, tight, after:
              `<a href="${esc(this.cmtBlob(r.key))}" target="_blank" rel="noopener" data-peek="${esc(d.repo + '@' + d.ref + ':' + r.key)}" class="shrink-0 text-base-content/40 hover:text-primary" aria-label="Open on GitHub"><i class="ph ph-github-logo text-lg"></i></a>`
              + `<div class="flex shrink-0 items-center gap-3 text-sm text-base-content/60" data-cmt-stats>${st && window.commentView ? this.cmtStats(r, st) : ''}</div>` });
          },
          noun: 'card', splitter: 'map-comments', listMax: 'max-h-[min(26dvh,11rem)]', deck: { title: 'Comments', icon: 'ph-chat-centered-text' } });
      },
    };
  });
}
if (window.Alpine?.data) registerMapComments();
else document.addEventListener('alpine:init', registerMapComments);
(window.__mapParts = window.__mapParts || {}).comments = true;
