// probe-record.js: one research write-up (docs/probes.md) as a record, the
// body that pages/probe.html shows and that the Activity group's Research pane
// (alpineComponents/research.js) shows as its detail. Held once so the page and
// the pane cannot drift.
//
//   x-data="probeRecord({ src })"        src: owner/repo[@ref]:path/README.md
//   x-data="probeRecord({ fromHash: true })"
//       read the address from the page's #src= (or #gh=, or ?src= for a toss,
//       whose shim answers the page's query), again on each hashchange, and
//       set the document title
//   options also: decl, the repository's research entry for the path when the
//       host has it (otherwise .web-tools.json is read for it); inView, for a
//       host whose own head row shows the title, which drops the H1; pageHref,
//       a link to the record's own page, drawn in the meta row
//
// The write-up's H1 is the question. Its Question, Method and Not covered
// sections render as they are; Findings renders as steps where its headings
// read `### Step N: name (date, actor)`, and as one body where none do, which
// is how an exploration's write-up shows. The files beside a README are
// grouped by kits/research-parts.js and each opens in the toss's file viewer.
// The layout reads its own width (a container), so the files take a column
// beside the text wherever the record is wide, page or pane.
//
// Read through the viewer's stored token, since probes usually live in the
// private store. Also registers window.ProbeRecord = { parse }, the pure parse.
(() => {
  // The sections a probe's write-up names (docs/probes.md), in the order the
  // record shows them; any other H2 follows them, and Findings comes last.
  const NAMED = ['Question', 'Method', 'Not covered'];
  // `### Step N: name (date, actor)`. The parenthesis is optional, and so is
  // either half of it.
  const STEP = /^###\s+Step\s+(\d+)\s*[:.]\s*(.+?)\s*(?:\(([^)]*)\))?\s*$/i;
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Split on headings outside fenced code.
  function blocks(text, level) {
    const mark = '#'.repeat(level) + ' ';
    const out = [{ head: '', lines: [] }];
    let fence = '';   // the mark that opened the block the line is in
    for (const line of String(text || '').split('\n')) {
      const edge = /^\s*(```|~~~)/.exec(line)?.[1];
      if (edge && (!fence || edge === fence)) fence = fence ? '' : edge;
      if (!fence && line.startsWith(mark)) out.push({ head: line, lines: [] });
      else out[out.length - 1].lines.push(line);
    }
    return out.map(b => ({ head: b.head, body: b.lines.join('\n').trim() }));
  }

  function parse(text) {
    const all = blocks(text, 1);
    const top = all.find(b => b.head) || { head: '', body: all[0].body };
    const [lead, ...h2] = blocks(top.body, 2);
    const doc = { title: top.head.replace(/^#\s+/, '').trim(), lead: lead.body,
                  sections: [], findings: false, findingsLead: '', findingsBody: '', steps: [] };
    const named = [], other = [];
    for (const b of h2) {
      const name = b.head.replace(/^##\s+/, '').trim();
      if (/^findings$/i.test(name)) {
        doc.findings = true; doc.findingsBody = b.body;
        const [fl, ...h3] = blocks(b.body, 3);
        let into = null;
        doc.findingsLead = fl.body;
        for (const s of h3) {
          const m = STEP.exec(s.head);
          if (m) {
            const bits = (m[3] || '').split(',').map(x => x.trim()).filter(Boolean);
            const date = bits.find(x => /^\d{4}-\d{2}-\d{2}/.test(x)) || '';
            into = { n: +m[1], name: m[2], date, actor: bits.filter(x => x !== date).join(', '), body: s.body };
            doc.steps.push(into);
          } else if (into) into.body += '\n\n' + s.head + '\n\n' + s.body;
          else doc.findingsLead += '\n\n' + s.head + '\n\n' + s.body;
        }
        continue;
      }
      const i = NAMED.findIndex(n => n.toLowerCase() === name.toLowerCase());
      (i >= 0 ? named : other).push({ i, key: slug(name), name, body: b.body });
    }
    doc.sections = [...named.sort((a, b) => a.i - b.i), ...other];
    return doc;
  }
  window.ProbeRecord = { parse };

  const KIND = {
    probe: { icon: 'ph-flask', label: 'probe' },
    exploration: { icon: 'ph-compass', label: 'exploration' },
    'case-study': { icon: 'ph-books', label: 'case study' },
  };

  const TEMPLATE = `
    <div x-show="!src" class="p-8 text-center opacity-60 text-sm">
      <code class="text-xs">#src=owner/repo[@ref]:research/&lt;folder&gt;/README.md</code>
    </div>
    <div x-show="err" class="m-4 alert alert-warning" role="status" x-text="err"></div>
    <p x-show="loading" class="p-4 text-base-content/60">Loading…</p>
    <p x-show="left" class="px-4 pt-2 text-sm text-warning" role="status" :data-title-tip="left?.tip" x-text="left?.text"></p>
    <template x-if="doc">
      <div class="@container min-w-0" data-probe-record>
        <header class="border-b border-base-300 flex flex-col gap-2" :class="inView ? 'pb-3' : 'px-4 py-4'" data-at="header">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-content/60">
            <span class="inline-flex items-center gap-1 font-medium text-base-content/70" data-at="kind"><i class="ph" :class="kind.icon"></i><span x-text="kind.label"></span></span>
            <a :href="repoHref" target="_blank" rel="noopener" class="inline-flex items-center gap-1 cursor-pointer hover:text-primary" data-at="repo">
              <i class="ph ph-git-branch"></i><span x-text="addr.repo.split('/').pop() + (addr.ref !== 'main' ? '@' + addr.ref : '')"></span>
            </a>
            <span x-show="date" class="tabular-nums" x-text="date"></span>
            <span x-show="decl?.lifecycle" class="badge badge-sm badge-ghost" data-at="lifecycle" x-text="decl?.lifecycle"></span>
            <span class="ml-auto flex items-center gap-3">
              <a x-show="pageHref" :href="pageHref" target="_blank" rel="noopener" class="inline-flex items-center gap-1 cursor-pointer hover:text-primary" data-at="page"
                 data-title-tip="Open this record on its own page"><i class="ph ph-arrow-square-out text-lg"></i><span class="hidden @md:inline">Record page</span></a>
              <a :href="blobHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary" aria-label="This write-up on GitHub" data-title-tip="This write-up on GitHub"><i class="ph ph-github-logo text-lg"></i></a>
            </span>
          </div>
          <h1 x-show="!inView" class="text-2xl font-semibold leading-snug" x-text="doc.title"></h1>
          <div x-show="doc.lead" :class="mdClass" class="text-base-content/70" x-html="md(doc.lead)"></div>
        </header>

        <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] gap-x-8 gap-y-6" :class="inView ? 'py-4' : 'px-4 py-6'">
          <main class="min-w-0 flex flex-col gap-8">
            <template x-for="s in doc.sections" :key="s.key">
              <section class="min-w-0" :data-at="'section-' + s.key">
                <h2 class="text-lg font-semibold mb-2" x-text="s.name"></h2>
                <div :class="mdClass" x-html="md(s.body)"></div>
              </section>
            </template>

            <section x-show="doc.findings" class="min-w-0" data-at="findings">
              <h2 class="text-lg font-semibold mb-2 flex items-baseline gap-2">
                Findings<span x-show="doc.steps.length" class="text-sm font-normal text-base-content/60 tabular-nums" x-text="doc.steps.length + (doc.steps.length === 1 ? ' step' : ' steps')"></span>
              </h2>
              <div x-show="doc.findingsLead && doc.steps.length" :class="mdClass" class="mb-4" x-html="md(doc.findingsLead)"></div>
              <ol x-show="doc.steps.length" class="flex flex-col">
                <template x-for="(st, i) in doc.steps" :key="st.n + ':' + i">
                  <li class="relative pl-12 pb-6 min-w-0" :data-at="'step-' + st.n">
                    <span x-show="i < doc.steps.length - 1" class="absolute left-4 top-8 bottom-0 border-l-2 border-base-300"></span>
                    <span class="absolute left-0 top-0 size-8 rounded-full bg-primary/10 text-primary font-semibold tabular-nums grid place-items-center" x-text="st.n"></span>
                    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-h-8">
                      <h3 class="font-semibold" x-text="st.name"></h3>
                      <span x-show="st.date" class="text-xs font-mono tabular-nums text-base-content/60" x-text="st.date"></span>
                      <span x-show="st.actor" class="badge badge-sm badge-ghost gap-1"><i class="ph ph-user"></i><span x-text="st.actor"></span></span>
                    </div>
                    <div :class="mdClass" class="mt-1" x-html="md(st.body)"></div>
                  </li>
                </template>
              </ol>
              <div x-show="!doc.steps.length && doc.findingsBody" :class="mdClass" x-html="md(doc.findingsBody)"></div>
            </section>
          </main>

          <aside x-show="parts.length" class="min-w-0 flex flex-col gap-4 @3xl:border-l @3xl:border-base-300 @3xl:pl-6" data-at="files">
            <template x-for="p in parts" :key="p.key">
              <div class="min-w-0" :data-at="'files-' + p.key">
                <div class="flex items-center gap-1.5 text-sm text-base-content/60 mb-1">
                  <i class="ph" :class="p.icon"></i><span x-text="p.label"></span><span class="tabular-nums" x-text="p.files.length"></span>
                </div>
                <ul class="flex flex-col">
                  <template x-for="f in p.files" :key="f">
                    <li class="min-w-0">
                      <a :href="fileHref(f)" target="_blank" rel="noopener" class="block truncate font-mono text-sm py-0.5 cursor-pointer hover:text-primary"
                         :data-title-tip="f" x-text="f.slice(dir.length)"></a>
                    </li>
                  </template>
                </ul>
              </div>
            </template>
          </aside>
        </div>
      </div>
    </template>`;

  document.addEventListener('alpine:init', () => Alpine.data('probeRecord', (o = {}) => ({
    description: 'Probe record: one research write-up (probe, exploration or case study) with its question, method, findings as numbered steps where the write-up has them, and the files beside it by kind.',
    src: '', addr: null, doc: null, decl: o.decl || null, files: [], left: null, err: '', loading: false, mdClass: '',
    inView: !!o.inView, pageHref: o.pageHref || '',
    _run: 0, _onHash: null,

    init() {
      this.$el.innerHTML = TEMPLATE;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      this.start();
    },
    destroy() { if (this._onHash) removeEventListener('hashchange', this._onHash); },

    async start() {
      try {
        if (!window.GuideRender) await window.gh.load('kits/guide-render.js');
        if (!window.ResearchParts) await window.gh.load('kits/research-parts.js');
      } catch (e) { this.err = 'Could not load the record: ' + (e?.message || e); return; }
      this.mdClass = window.GuideRender.bodyClass('page');
      if (o.fromHash) {
        this._onHash = () => this.load(this.hashSrc());
        addEventListener('hashchange', this._onHash);
        await this.load(this.hashSrc());
      } else await this.load(o.src || '');
    },
    hashSrc() {
      const hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
      return hash.get('src') || hash.get('gh') || new URLSearchParams(location.search).get('src') || '';
    },

    get kind() { return KIND[this.decl?.kind] || KIND.probe; },
    get dir() { return this.addr ? this.addr.path.replace(/[^/]*$/, '') : ''; },
    get date() { return (this.addr?.path.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || ''; },
    get parts() { return this.addr ? window.ResearchParts.group(this.addr.path, this.files) : []; },
    get repoHref() { return this.addr ? window.RepoAddress.github.tree(this.addr.repo, this.addr.ref, this.dir.replace(/\/$/, '')) : ''; },
    get blobHref() { return this.addr ? window.RepoAddress.github.blob(this.addr.repo, this.addr.ref, this.addr.path) : ''; },

    token() { try { return window.TOKEN || window.ghAuth?.resolve?.() || ''; } catch { return window.TOKEN || ''; } },

    async load(src) {
      const run = ++this._run;
      this.src = src;
      this.err = ''; this.doc = null; this.files = []; this.left = null; this.loading = false;
      if (o.fromHash || !o.decl) this.decl = null;
      if (!this.src) return;
      const a = window.RepoAddress?.parse?.(this.src);
      if (!a?.repo || !a?.path) { this.err = 'Not an owner/repo[@ref]:path address: ' + this.src; return; }
      this.addr = { repo: a.repo, ref: a.ref || 'main', path: a.path };
      const gh = new window.GH({ token: this.token(), repo: this.addr.repo, ref: this.addr.ref });
      this.loading = true;
      return window.__job('Research write-up', { cause: 'arrival' }, () => this.read(run, gh));
    },
    async read(run, gh) {
      try {
        const [text] = await Promise.all([gh.get(this.addr.path).then(r => r.text), window.GuideRender.needMarked()]);
        // The declaration and the folder are extras: a record without them
        // still shows the write-up, and says which could not be read.
        const folder = this.dir.replace(/\/$/, ''), of = new Map([
          ['.web-tools.json', () => this.decl ? null : gh.get('.web-tools.json').then(r => JSON.parse(r.text))],
          [folder, () => folder && gh.req('contents/' + folder.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(this.addr.ref))]]);
        const got = {}, { unread } = await window.GH.readEach([...of.keys()], async (k) => { got[k] = await window.GH.found(of.get(k)()); },
          { where: 'alpineComponents/probe-record.js', what: 'part' });
        const cfg = got['.web-tools.json'], list = got[folder];
        if (run !== this._run) return;
        if (!this.decl) this.decl = (Array.isArray(cfg?.research) ? cfg.research : []).find(r => r?.path === this.addr.path) || null;
        this.left = window.GH.leftOut(unread);
        this.files = (Array.isArray(list) ? list : []).filter(e => e.type === 'file').map(e => e.path);
        this.doc = parse(text);
        if (!this.doc.title) this.doc.title = this.decl?.label || this.addr.path;
        if (o.fromHash) document.title = this.doc.title + ' · ' + (this.decl?.kind === 'exploration' ? 'Exploration' : 'Probe');
      } catch (e) {
        if (run === this._run) this.err = window.GH.why(e) + (this.token() ? '' : ' (no GitHub token saved on this site)');
      } finally { if (run === this._run) this.loading = false; }
    },

    // A file beside the write-up, in the toss's viewer: a page renders,
    // anything else opens as data.
    fileHref(path) { return window.GuideRender.renderTarget(this.addr.repo, this.addr.ref, path, true)?.url || ''; },

    // Relative links resolve against the write-up's folder, as GitHub
    // resolves them; blob links go where the guide renderer sends them.
    md(text) {
      if (!text || !window.marked || !this.addr) return '';
      const { repo, ref } = this.addr, base = 'https://x/' + this.dir;
      return window.GuideRender.render(text, { resolve: (href) => {
        if (/^[a-z]+:/i.test(href) || href.startsWith('#') || href.startsWith('//')) return window.GuideRender.openTarget(href);
        const path = decodeURIComponent(new URL(href, base).pathname.slice(1));
        return path && !path.endsWith('/') ? window.GuideRender.renderTarget(repo, ref, path, true) : null;
      } }).html;
    },
  })));
})();
