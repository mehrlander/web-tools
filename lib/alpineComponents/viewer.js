const viewerGh = () => typeof gh === 'undefined' ? window.gh : gh;
const ViewRegistry = {
  _loadedAssets: new Set(),
  loadAsset(url) {
    if (this._loadedAssets.has(url)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const isCSS = url.includes('.css');
      const el = document.createElement(isCSS ? 'link' : 'script');
      if (isCSS) Object.assign(el, { rel: 'stylesheet', href: url });
      else Object.assign(el, { src: url, async: true });
      el.onload = () => { this._loadedAssets.add(url); this.prismLanguages(); resolve(); };
      el.onerror = () => reject(new Error(`Load failed: ${url}`));
      document.head.appendChild(el);
    });
  },
  // Where Prism's autoloader fetches a language from: JSDELIVR, AND THE SAME
  // PACKAGE THE CORE CAME FROM. The cdnjs path this used has no version segment,
  // which that CDN requires: every language the autoloader asked for 404'd, so a
  // code pane highlighted only what Prism's core bundles (markup, css, clike,
  // javascript) and .py, .go, .rb, .rs and .sql rendered plain. Measured
  // 2026-08-31: the unversioned path 404s and
  // .../prism/1.29.0/components/prism-javascript.min.js 200s. Pointing at
  // npm/prismjs rather than pinning a cdnjs version keeps both halves resolving
  // from the one package the assets lines load, so they cannot drift to
  // different Prism versions.
  //
  // Set as the script arrives, not when a pane next highlights: Prism colours
  // the page by itself a frame after it loads, and an autoloader left to read
  // the folder off its own combined address fetches Prism's core again, which
  // replaces window.Prism with one that has no autoloader (seen 2026-12-24, as
  // "Could not load it" on a file read while a README's fence was coloured).
  prismLanguages() {
    const auto = window.Prism?.plugins?.autoloader;
    if (auto) auto.languages_path = 'https://cdn.jsdelivr.net/npm/prismjs/components/';
  },
  // window.esc (vanilla-bundle.js), which quotes as well; new Option() did not.
  esc: (s) => window.esc(s),
  markdownHtml(md, isolateCss = false) {
    const clean = window.markdownHtml(md, { config: isolateCss
      ? { FORBID_TAGS: ['style'], FORBID_ATTR: ['style'] } : {} });
    if (!isolateCss) return clean;
    const template = document.createElement('template');
    template.innerHTML = clean;
    for (const el of template.content.querySelectorAll('[class]')) {
      const classes = el.getAttribute('class').split(/\s+/).filter(name => /^language-[a-z0-9+-]+$/i.test(name));
      if (classes.length) el.setAttribute('class', classes.join(' '));
      else el.removeAttribute('class');
    }
    return template.innerHTML;
  },

  // Image extensions, and the media type each needs in a data: URI. Kept here
  // rather than in the module so the same list can answer "is this file even
  // text" from anywhere.
  IMAGE_MIME: { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
                gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
                bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' },
  isImage(ext) { return Object.prototype.hasOwnProperty.call(this.IMAGE_MIME, ext); },
  isPdf(ext) { return ext === 'pdf'; },
  isWorkbook(ext) { return ext === 'xlsx' || ext === 'xlsm'; },
  isDocument(ext) { return ext === 'docx'; },
  isDeck(ext) { return ext === 'pptx'; },

  // The media type a file travels under when a HOST decodes it and hands the
  // viewer a data: URI, which is how every local file arrives: a drop, a paste,
  // a stage item with no repo behind it. Wider than IMAGE_MIME, and kept as its
  // own question rather than merged into that map, because `isImage` decides
  // whether to render an <img> and neither a PDF nor a workbook is one. The
  // stage reads this, so naming a dropped file `.pdf` or `.xlsx` is enough to
  // open it.
  mimeFor(ext) {
    if (this.IMAGE_MIME[ext]) return this.IMAGE_MIME[ext];
    if (ext === 'pdf') return 'application/pdf';
    if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (ext === 'xlsm') return 'application/vnd.ms-excel.sheet.macroEnabled.12';
    if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (ext === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    return '';
  },

  // WHICH MODE A DELIBERATELY-CHOSEN FILE OPENS IN, as a `defaultMode`
  // function. The viewer's own default is `raw`, which is right where you
  // walked a tree to a file and the question is what is in it, plainly. It is
  // wrong wherever the file was already singled out (searched for, staged,
  // pasted), because there the question is what it SAYS, and raw markdown or a
  // wall of unhighlighted JSON puts a mode switch between the reader and the
  // answer. Markdown renders, JSON gets the tree, delimited data gets the
  // table, everything else is syntax-highlighted.
  //
  // It lives here rather than in one view because two views want it and a
  // third will: it was the Files view's private `READ_MODE` until 2026-08-15,
  // at which point the stage's preview needed the same policy and the choice
  // was to share one or to keep two that would drift. The stage is what made
  // the drift concrete: a spreadsheet paste is named `.tsv` precisely so it
  // opens as a table, and under the viewer's bare default it opened as text,
  // so the naming did nothing where it mattered most.
  //
  // The size guard is not hypothetical: Prism highlights synchronously, and
  // this estate holds files in the megabytes (dist/web-tools.js is 2.5 MB and
  // is browsable). Past the cut a file opens raw and the switch is one tap.
  READ_MODE(f) {
    if (f.content && f.content.length > 300000) return 'raw';
    return this.KIND_VIEW[this.KIND(f)] || 'code';
  },

  // WHAT KIND OF CONTENT A FILE IS, which is the question READ_MODE was
  // answering without naming. Splitting the two is what lets one answer serve
  // three readers: the mode this opens in, the toss route that addresses it,
  // and the units a note can be pinned to inside it. docs/routes-kinds.csv
  // owns the table and joins those three columns to the tables beside it;
  // node/test/routes-manifest.test.mjs holds this classifier to its rows.
  //
  // THE EXCLUSIVE KINDS ARE ANSWERED FIRST AND THEIR VIEW IS NEVER READ.
  // resolveDefaultMode returns an exclusive module before it ever calls
  // defaultMode, so a PNG's answer here is unused either way. It is stated
  // rather than left to fall through to 'code', because a classifier whose
  // answer for four kinds is wrong-but-ignored is a trap for the next reader.
  //
  // JSON asks a second question the extension cannot answer: an array of
  // records IS a table and reads as one, while any other JSON reads as a tree.
  // Deciding on the extension alone gave a pasted row array a tree. Three
  // implementations of that one test were live on 2026-08-31: this one, the
  // table module's own availability test (first character only), and
  // pages/data-view.html's AUTO_VIEW (first character only). The 2026-08-18
  // note here recorded the drift and fixed one side. All three read isRowArray
  // now.
  KIND(f) {
    const ext = f.ext;
    if (this.isImage(ext)) return 'image';
    if (this.isPdf(ext)) return 'pdf';
    if (this.isWorkbook(ext)) return 'workbook';
    if (ext === 'docx') return 'document';
    if (this.isDeck(ext)) return 'presentation';
    if (ext === 'html') return 'page';
    if (ext === 'md') return 'markdown';
    if (ext === 'json') return this.isRowArray(f.content) ? 'records' : 'tree';
    if (ext === 'csv' || ext === 'tsv') return 'delimited';
    return 'code';
  },

  // A kind's resting view. `page` reads as `code` on purpose: a browser over a
  // repo is showing SOURCE, and an .html file that rendered itself instead
  // would be answering a question nobody asked there. Preview is one tap away,
  // and the way a page is meant to be SHOWN is a toss, which is the shown_by
  // column rather than this one.
  KIND_VIEW: {
    page: 'code', markdown: 'preview', records: 'table', tree: 'tree',
    delimited: 'table', code: 'code', image: 'image', pdf: 'pdf',
    workbook: 'sheet', document: 'page', presentation: 'slides',
  },

  // A JSON array of records: non-empty, and every element a plain object, which
  // is what the table mode can lay out as columns. Guarded on the first
  // character so a large non-array file is never parsed to find that out, and
  // silent on a parse failure, since "is it a table" is not where invalid JSON
  // should be reported.
  isRowArray(content) {
    const s = String(content || '').trimStart();
    if (s[0] !== '[') return false;
    try {
      const v = JSON.parse(s);
      return Array.isArray(v) && v.length > 0 &&
             v.every(r => r && typeof r === 'object' && !Array.isArray(r));
    } catch { return false; }
  },

  // Side padding for a Markdown pane and the rows above it: 24px, and 10px on
  // a phone under a `flush` host. The 10px is the 6px change bar
  // (kits/md-diff.js, redline) plus 4px before the text.
  MD_INSET: 'px-6 max-sm:[[data-viewer-flush]_&]:px-[10px]',

  modules: [
    {
      id: 'raw', label: 'Raw', icon: 'ph-text-t',
      test: () => true,
      render: (f) => `<pre class="m-0 p-4 h-full overflow-auto text-base leading-5 font-mono whitespace-pre-wrap text-base-content">${ViewRegistry.esc(f.content)}</pre>`
    },
    {
      id: 'code', label: 'Code', icon: 'ph-code',
      assets: [
        'https://cdn.jsdelivr.net/combine/npm/prismjs/themes/prism.min.css',
        'https://cdn.jsdelivr.net/combine/npm/prismjs/prism.min.js,npm/prismjs/plugins/autoloader/prism-autoloader.min.js'
      ],
      // VBA modules exported from Excel (.bas, .cls, .frm) read as Prism's `vba`, an alias the
      // autoloader resolves to visual-basic; every other extension names its own language.
      test: (f) => ['js','ts','py','sh','ps1','html','md','json','yml','css','rb','rs','go','java','cpp','c','sql','xml','bas','cls','frm'].includes(f.ext),
      render: (f) => `<div class="bg-[#f5f2f0] h-full overflow-hidden"><pre class="!m-0 !p-4 !bg-transparent h-full overflow-auto !text-sm leading-5"><code class="language-${['bas','cls','frm'].includes(f.ext) ? 'vba' : f.ext}">${ViewRegistry.esc(f.content)}</code></pre></div>`,
      // Highlight, then declare. The order is load-bearing in one direction
      // only: highlighting rewrites the box's children and would drop nothing,
      // since the declaration lives on the box itself, but the source has to be
      // the file as fetched and Prism never changes a character of it.
      after: (f, ctx) => {
        if (window.Prism) {
          ViewRegistry.prismLanguages();
          Prism.highlightAll();
        }
        // A note anywhere in here then reads `lib/kits/peek.js:340-360` rather
        // than a css path. kits/code-doc.js carries the reasoning; the pair is
        // loaded the same way the preview module loads md-doc's.
        const go = () => {
          if (ctx?.alive?.() === false || !window.codeDoc) return;
          const box = (ctx?.root || document).querySelector('code');
          if (!box) return;
          const addr = f.repo && f.ref
            ? { repo: f.repo, ref: f.ref, path: f.name,
                url: window.RepoAddress.github.blob(f.repo, f.ref, f.name) }
            : {};
          window.codeDoc.declare(box, { source: f.content, addr });
        };
        if (window.codeDoc) go();
        else viewerGh()?.load('kits/src-doc.js')
          .then(() => viewerGh().load('kits/code-doc.js')).then(go).catch(() => {});
      }
    },
    {
      // The file read through its comments, the code folded between them
      // (kits/comment-view.js). Prism comes along for a bar opened to its code.
      id: 'comments', label: 'Comments', icon: 'ph-chat-centered-text',
      assets: [
        'https://cdn.jsdelivr.net/combine/npm/prismjs/themes/prism.min.css',
        'https://cdn.jsdelivr.net/combine/npm/prismjs/prism.min.js,npm/prismjs/plugins/autoloader/prism-autoloader.min.js'
      ],
      test: (f) => ['py', 'js', 'mjs', 'html'].includes(f.ext),
      render: () => `<div data-comment-view class="h-full overflow-auto bg-base-100 px-4 py-3"></div>`,
      after: (f, ctx) => {
        ViewRegistry.prismLanguages();
        const go = () => {
          if (ctx?.alive?.() === false || !window.commentView) return;
          const box = (ctx?.root || document).querySelector('[data-comment-view]');
          if (box) window.commentView.render(box, f.content, f.ext);
        };
        if (window.commentView) go();
        else viewerGh()?.load('kits/comment-view.js').then(go).catch(() => {});
      }
    },
    {
      id: 'preview', label: 'Preview', icon: 'ph-eye',
      test: (f) => ['md', 'html'].includes(f.ext),
      // DOMPurify rides beside marked because this module is the viewer's one
      // path that puts file content into THIS document rather than behind a
      // sandbox. Markdown legally carries inline HTML, marked passes it
      // through by design (its own `sanitize` option was removed in v5), and
      // the result lands via innerHTML. That was tolerable while every file
      // came from a repo the reader had already chosen to open. It stopped
      // being tolerable when toss-render started handing pasted clipboard
      // content to this viewer: content nobody has vetted, rendered on an
      // origin whose localStorage holds a GitHub token. The html branch below
      // was already sandboxed; this closes the other half.
      assets: ['https://cdn.jsdelivr.net/combine/npm/marked/marked.min.js,npm/dompurify/dist/purify.min.js'],
      render: (f) => {
        if (f.ext === 'html') {
          // charset=utf-8, or a page with no <meta charset> is decoded as the
          // locale default and every non-ASCII character mojibakes. Same fix,
          // same reason, as mountFrame in pages/toss-render.html.
          const blob = new Blob([f.content], { type: 'text/html;charset=utf-8' });
          return `<iframe src="${URL.createObjectURL(blob)}" class="w-full h-full bg-white" sandbox="allow-scripts allow-modals"></iframe>`;
        }
        // Two elements, not one, and the reason is the scrollbar. When the
        // scroll container is also the measured column, its scrollbar sits at
        // the END OF THE TEXT rather than at the edge of the pane: a bar
        // stranded mid-card with empty space to its right, which reads as a
        // layout bug and was reported as one.
        //
        // The column is UNCAPPED and flush left, which is html-style rule 3:
        // the pane sets the width, the text does not set its own. It carried
        // `mx-auto` over the typography plugin's 65ch measure until 2026-09-03,
        // on the reading that the measure was a considered value and centering
        // was the tidy way to spend a wide pane. What that produced was a 506px
        // column adrift in a 1118px pane with dead space on both sides, and it
        // was the second of two corridors down one screen: the Files pane's own
        // max-w-7xl cap was the first.
        //
        // THE BANG IS THE WHOLE FIX and a plain `max-w-none` is not. Tailwind v4
        // emits utilities into `@layer utilities` while the typography plugin's
        // stylesheet is UNLAYERED, and an unlayered declaration beats a layered
        // one whatever the specificity or source order; `!max-w-none` emits
        // `!important`, which no cascade layer can outrank. An inline style also
        // reaches, and this file used to claim it was the only thing that did.
        // Measured 2026-09-03 in Chromium against the CDN pair the app loads
        // (typography.min.css by <link>, @tailwindcss/browser@4): bare `prose`
        // 506px, `prose max-w-none` 506px, `prose !max-w-none` uncapped.
        // Degrade to escaped source rather than to raw injection: if the
        // sanitizer failed to load, the honest fallback is the text itself,
        // not the markup it was going to clean.
        // FRONTMATTER GOES BEFORE THE PARSE. A leading `---` block is typed
        // metadata across this estate, and markdown has never heard of it: the
        // opening fence reads as a horizontal rule and the line under it as a
        // setext heading, so a document opens on "date: 2026-07-26" set large
        // and bold, above its own title. Every index generator in these repos
        // already inlines the body only; this is that same rule at read time.
        //
        // Deliberately strict about the opening fence being the FIRST thing in
        // the file. A `---` further down is a horizontal rule and means it.
        const text = ViewRegistry.stripFrontmatter(f.content);
        const body = window.DOMPurify
          ? ViewRegistry.markdownHtml(text, f.isolateCss)
          : `<pre class="whitespace-pre-wrap">${ViewRegistry.esc(text)}</pre>`;
        // Two elements and not one, per the scrollbar note above: the PANE
        // scrolls and the column is its child. The width override rides the
        // column, in the `!max-w-none` form the note argues for.
        // node/test/viewer.test.mjs holds both.
        return `<div class="overflow-auto [scrollbar-gutter:stable] h-full w-full bg-base-100">
          <div class="prose prose-sm !max-w-none ${ViewRegistry.MD_INSET} py-4"${f.isolateCss ? ' style="contain:layout style paint"' : ''}>${body}</div>
        </div>`;
      },
      // A wide table is the one markdown element that can widen this pane past
      // the viewport: its min-content width (the longest unbreakable run in
      // each column) is a floor no ancestor can shrink below, so the outer
      // `overflow-auto` starts scrolling the WHOLE document sideways, prose and
      // all. kits/md-doc.js puts each table in a scroller of its own instead.
      // Loaded here rather than through `assets`, which is for CDN URLs, and
      // done after the render because the markup is already in place by then.
      // Best effort: no kit, no containment, and the prose is unaffected.
      //
      // IT DECLARES, which containment alone never did. The kit was loaded here
      // and used for its narrowest job, so this pane rendered markdown and
      // announced nothing: opening a .md file through #data= got no heading
      // menus and no Section aim, while the same file in the file deck got
      // both. Nothing reported it, because a declaration that never happens
      // looks exactly like a page with no markdown on it. enhance() contains
      // the tables as a first step, so this is the same call doing more.
      //
      // The STRIPPED text goes in, not f.content: it is what was parsed, and a
      // section's line numbers are counted against it. Passing the original
      // would offset every reference by the frontmatter.
      after: (f, ctx) => {
        if (f.ext !== 'md') return;
        const box = () => (ctx?.root || document).querySelector('.prose');
        const go = () => {
          if (!window.mdDoc || ctx?.alive?.() === false) return;
          const el = box();
          if (!el) return;
          const addr = f.repo && f.ref
            ? { repo: f.repo, ref: f.ref, path: f.name,
                ...(f.branch ? { branch: f.branch } : {}),
                url: window.RepoAddress.github.blob(f.repo, f.ref, f.name) }
            : {};
          // THE OPT-IN TO EDITING, and only for a file read from a repository:
          // `full` is what was read, frontmatter and all, so a section saved
          // back lands in the file and not in the stripped body. A save hands
          // the new text back here and the pane re-renders from it, the same
          // way it would on a fresh read (kits/md-edit.js).
          const edit = f.repo && f.ref && !f.local ? {
            full: f.content,
            onSaved: async (text) => {
              const v = ctx?.root?.__viewer;
              if (!v || ctx?.alive?.() === false) return false;
              v.content = text;
              await v.switchMode(v.mode);
              return true;
            },
          } : null;
          window.mdDoc.enhance(el, ViewRegistry.stripFrontmatter(f.content), { addr, edit });
          held(el);
          repoLinks(el);
          track(el);
        };
        // TYPING OVER THE READING IS A TRACKED CHANGE (kits/md-track.js): a
        // key over a selection, or the pill a phone gets, turns this column
        // into the Changes mode's redline against what was rendered, open to
        // typing. The kit is small until that first key, when it loads the
        // map and the redline. Best effort, like the held edits.
        const track = (el) => {
          const run = () => {
            if (ctx?.alive?.() === false || !el.isConnected || !window.DOMPurify || !window.marked) return;
            window.mdTrack.attach(el, {
              base: ViewRegistry.stripFrontmatter(f.content),
              html: (md) => ViewRegistry.markdownHtml(md, f.isolateCss),
              file: { repo: f.local ? '' : f.repo, ref: f.ref, path: f.name, full: f.content, sha: f.sha },
              restore: () => { const v = ctx?.root?.__viewer; if (v && ctx?.alive?.() !== false) v.switchMode(v.mode); },
            });
          };
          if (window.mdTrack) run();
          else viewerGh()?.load('kits/md-track.js').then(() => window.mdTrack && run()).catch(() => {});
        };
        // A relative link opens its file at this file's ref, with a peek
        // (kits/md-doc.js's linkInRepo says why).
        const repoLinks = (el) => {
          if (f.local) return;
          window.mdDoc?.linkInRepo?.(el, { repo: f.repo, ref: f.ref, path: f.name }).catch?.(() => {});
        };
        // A DOCUMENT'S HELD EDITS ARE ON ITS READING (inquiry
        // held-edits-on-doc-zlv2yt): kits/held-edits.js opens each edit an
        // open documentation user call holds for this file as a change at its
        // paragraph, to confirm or discard in place, under a line that counts
        // them and records the answer. Best effort and silent: no token, no
        // access or no kit leaves the preview exactly as rendered.
        const held = (el) => {
          if (f.local || !f.repo || !f.name) return Promise.resolve();
          const run = () => (ctx?.alive?.() === false || !el.isConnected ? null
            : (() => { const md = ViewRegistry.stripFrontmatter(f.content), raw = String(f.content || '');
                return window.HeldEdits.mark(el, md, { file: { repo: f.repo, ref: f.ref, path: f.name }, front: raw.endsWith(md) ? raw.slice(0, raw.length - md.length) : '' }); })());
          return Promise.resolve(window.HeldEdits ? run()
            : viewerGh()?.load('kits/held-edits.js').then(() => window.HeldEdits && run())).catch(() => {});
        };
        if (window.mdDoc) go();
        else viewerGh()?.load('kits/src-doc.js')
          .then(() => viewerGh().load('kits/md-doc.js')).then(go).catch(() => {});
      }
    },
    {
      // THE DOCUMENT WITH ITS HISTORY. kits/md-history.js reads the commits
      // that touched the file on its ref, aligns consecutive versions with
      // md-diff's block pairing, composes each block's predecessor in place,
      // and hands both to md-diff, so a paragraph is a swipeable container
      // between what it said and what it says, with the chain of commits and
      // the collection's variants along it underneath. The walk is bounded
      // and the kit's own line under the document offers the next twenty.
      id: 'history', label: 'History', icon: 'ph-clock-counter-clockwise',
      test: (f) => f.ext === 'md',
      render: () => `<div class="overflow-auto h-full w-full bg-base-100">
          <div class="px-6 py-4" data-md-history>
            <div class="text-sm opacity-60 italic">Reading the file's commits…</div>
          </div>
        </div>`,
      after: async (f, ctx) => {
        const box = (ctx?.root || document).querySelector('[data-md-history]');
        if (!box) return;
        const alive = () => ctx?.alive?.() !== false && box.isConnected;
        try {
          if (!window.mdHistory) await viewerGh()?.load('kits/md-history.js');
          if (!window.mdHistory) throw new Error('the history kit is unavailable');
          if (!f.repo || !f.name) throw new Error('no repository behind this file');
          if (!viewerGh()) throw new Error('window.gh is not on this page');
          const text = ViewRegistry.stripFrontmatter(f.content);
          const source = window.mdHistory.gitSource(viewerGh(), f.repo);
          const draw = async (limit) => {
            box.textContent = '';
            const handle = await window.mdHistory.render(box, text, {
              source, path: f.name, ref: f.ref || '', limit, onMore: draw,
            });
            if (!alive()) return;
            if (!handle.count) {
              const none = document.createElement('div');
              none.className = 'mb-3 text-sm opacity-60 italic';
              none.textContent = handle.walked.truncated
                ? `No paragraph of this file changed in the last ${handle.walked.commits.length} commits that touched it.`
                : 'Every paragraph of this file stands as it was first written.';
              box.prepend(none);
            }
          };
          await draw(window.mdHistory.LIMIT);
        } catch (error) {
          if (!alive()) return;
          box.textContent = '';
          const message = document.createElement('div');
          message.className = 'text-sm opacity-60 italic';
          message.textContent = `History unavailable (${error?.message || error}). The file itself is on Preview.`;
          box.append(message);
        }
      }
    },
    {
      // The document with its changes marked in place, in Preview's column
      // and typography (redline, in kits/md-diff.js). Compared with the merge
      // base of the file's ref and a base: the host's `modules.changes.base`,
      // or the repository's default branch. Read against the base's tip, an
      // edit the base took after the ref left it would show as the ref
      // undoing it.
      id: 'changes', label: 'Changes', icon: 'ph-git-diff',
      test: (f) => f.ext === 'md' && !!f.repo && !f.local,
      // Preview's pair: the rendered blocks land in this document and pass
      // the sanitizer first.
      assets: ['https://cdn.jsdelivr.net/combine/npm/marked/marked.min.js,npm/dompurify/dist/purify.min.js'],
      // The legend row is drawn before the comparison is read, and the
      // document is drawn plain meanwhile, which keeps the layout still when
      // the marks arrive. The pill floats over the foot of the pane: the
      // current change of how many, between previous and next.
      render: () => `<div class="relative h-full w-full bg-base-100">
          <div class="overflow-auto [scrollbar-gutter:stable] h-full w-full" data-md-changes-pane>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 ${ViewRegistry.MD_INSET} pt-3 text-xs text-base-content/60" data-md-changes-head>
              <span class="italic">Reading the base…</span>
            </div>
            <div class="prose prose-sm !max-w-none ${ViewRegistry.MD_INSET} pt-4 pb-20" data-md-changes></div>
          </div>
          <div class="hidden absolute bottom-3 left-1/2 z-10 -translate-x-1/2 items-center gap-0.5 rounded-full border border-base-300 bg-base-100/90 p-0.5 text-sm shadow-md backdrop-blur" data-md-changes-nav></div>
        </div>`,
      after: async (f, ctx) => {
        const root = ctx?.root || document;
        const box = root.querySelector('[data-md-changes]');
        const head = root.querySelector('[data-md-changes-head]');
        const pane = root.querySelector('[data-md-changes-pane]');
        const nav = root.querySelector('[data-md-changes-nav]');
        if (!box || !head || !pane || !nav) return;
        const alive = () => ctx?.alive?.() !== false && box.isConnected;
        if (!alive()) return;
        const el = (tag, cls, text) => {
          const n = document.createElement(tag);
          if (cls) n.className = cls;
          if (text != null) n.textContent = text;
          return n;
        };
        const text = ViewRegistry.stripFrontmatter(f.content);
        const clean = (md) => ViewRegistry.markdownHtml(md, f.isolateCss);
        // The document as Preview draws it: shown while the comparison is
        // read, for a new file, and when the comparison cannot be read.
        const plain = () => {
          if (window.DOMPurify && window.marked) box.innerHTML = clean(text);
          else box.replaceChildren(el('pre', 'whitespace-pre-wrap', text));
          window.mdDoc?.contain?.(box);
        };
        plain();
        try {
          const gh = viewerGh();
          if (!gh) throw new Error('window.gh is not on this page');
          if (!window.DOMPurify || !window.marked) throw new Error('the Markdown renderer did not load');
          if (!window.mdDoc) { await gh.load('kits/src-doc.js'); await gh.load('kits/md-doc.js'); }
          if (!window.mdDiff) await gh.load('kits/md-diff.js');
          const repo = '/repos/' + f.repo;
          const at = (path, ref) => `${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`;
          const base = ctx?.opts?.base || (await gh.req(repo)).default_branch || 'main';
          const cmp = await gh.req(`${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(f.ref)}?per_page=1`);
          const from = cmp?.merge_base_commit?.sha || base;
          const files = Array.isArray(cmp?.files) ? cmp.files : null;
          const entry = (files || []).find((x) => x.filename === f.name);
          // The compare lists at most 300 files. A file it does not list is
          // unchanged when the list is whole, and is read otherwise.
          let old = files && !entry && files.length < 300 ? f.content : null;
          if (old == null && entry?.status !== 'added') {
            try {
              const d = await gh.req(at(entry?.previous_filename || f.name, from));
              old = gh.decode(d.content || (await gh.req(`${repo}/git/blobs/${d.sha}`)).content);
            } catch (e) { if (e?.status !== 404) throw e; }
          }
          if (!alive()) return;
          const against = el('span', 'inline-flex items-center gap-1');
          against.append(el('i', 'ph ph-git-diff'), 'against', el('span', 'font-mono', base));
          against.dataset.titleTip = `Compared with ${base} at ${String(from).slice(0, 7)}`;
          head.replaceChildren(against);
          if (old == null) { head.append(el('span', '', 'new file')); return; }
          const handle = await window.mdDiff.redline(box, ViewRegistry.stripFrontmatter(old), text, { html: clean });
          if (!alive()) return;
          if (!handle.count) { head.append(el('span', '', 'no changes')); return; }
          for (const [kind, word, hue] of [['changed', 'edited', 'bg-warning'], ['added', 'added', 'bg-success'], ['removed', 'removed', 'bg-error']]) {
            if (!handle.counts[kind]) continue;
            const item = el('span', 'inline-flex items-center gap-1 tabular-nums');
            item.append(el('span', 'h-3 w-[3px] rounded-full ' + hue), `${handle.counts[kind]} ${word}`);
            item.dataset.mdChangesCount = kind;
            head.append(item);
          }

          // ── The pill: "n of m" between previous and next ──────────────────
          // Its width is fixed for the widest reading.
          const where = el('span', 'px-1 text-center tabular-nums text-base-content/80');
          where.dataset.mdChangesAt = '';
          where.style.minWidth = (String(handle.count).length * 2 + 4) + 'ch';
          const say = () => { where.textContent = `${handle.at + 1} of ${handle.count}`; };
          // A step holds the position it stepped to while its own scroll
          // runs: until the reader touches or wheels the pane, or 800ms.
          let held = false, release = 0;
          const go = (d) => {
            held = true;
            clearTimeout(release);
            release = setTimeout(() => { held = false; }, 800);
            if (d > 0) handle.next(); else handle.prev();
            say();
          };
          const button = (label, icon, d) => {
            const b = el('button', 'btn btn-ghost btn-sm btn-circle hover:text-primary');
            b.type = 'button';
            b.dataset.titleTip = label;
            b.setAttribute('aria-label', label);
            b.append(el('i', 'ph text-lg ' + icon));
            b.addEventListener('click', () => go(d));
            return b;
          };
          nav.replaceChildren(button('Previous change', 'ph-arrow-up', -1), where, button('Next change', 'ph-arrow-down', 1));
          nav.classList.replace('hidden', 'flex');

          // ── The current change follows the scroll ─────────────────────────
          // Among the changes in view it is the one nearest the pane's
          // middle, which is where a step puts one; at the head or the foot
          // of the document, the first or the last in view. With none in
          // view it is the last one passed, and 0 before the first.
          const spy = () => {
            const pr = pane.getBoundingClientRect(), mid = pr.top + pr.height / 2;
            const seen = [];
            let passed = -1;
            handle.marks.forEach((m, i) => {
              const r = m.getBoundingClientRect();
              if (r.bottom <= pr.top + 8) passed = i;
              else if (r.top < pr.bottom - 8) seen.push({ i, far: r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)) });
            });
            let i = passed;
            if (seen.length) {
              i = pane.scrollTop <= 2 ? seen[0].i
                : pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 2 ? seen[seen.length - 1].i
                : seen.reduce((a, b) => (b.far < a.far ? b : a)).i;
            }
            handle.set(i);
            say();
          };
          let frame = 0;
          pane.addEventListener('scroll', () => {
            if (held || frame) return;
            frame = requestAnimationFrame(() => { frame = 0; if (alive() && !held) spy(); });
          }, { passive: true });
          for (const type of ['touchstart', 'wheel', 'pointerdown']) pane.addEventListener(type, () => { held = false; }, { passive: true });
          spy();

          // Up and Down walk the changes, as they do in md-diff's container
          // view. Heard on the document while this mount is on screen, since
          // a deck mounts several viewers.
          const keys = (e) => {
            if (!alive()) { document.removeEventListener('keydown', keys, true); return; }
            if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
            const t = e.target;
            if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
            const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            const r = d ? box.getBoundingClientRect() : null;
            if (!r || !r.width || r.left >= window.innerWidth || r.right <= 0) return;
            e.preventDefault();
            e.stopPropagation();
            go(d);
          };
          document.addEventListener('keydown', keys, true);
        } catch (error) {
          if (!alive()) return;
          const failed = el('span', 'text-warning', 'Changes unavailable');
          failed.dataset.titleTip = String(error?.message || error);
          head.replaceChildren(failed);
        }
      }
    },
    {
      id: 'table', label: 'Table', icon: 'ph-table',
      assets: [
        'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
        'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js'
      ],
      // A JSON array of records, or a delimited table. CSV/TSV get no other
      // structured mode (they aren't in the code module's language list), so
      // without this a data file renders as raw text and nothing else.
      test: (f) => (f.ext === 'json' && ViewRegistry.isRowArray(f.content)) ||
                   ['csv', 'tsv'].includes(f.ext),
      // NO TOOLBAR OF ITS OWN. Both of this mode's controls go to the viewer's
      // header through ctx.controls, so the content box is the table and
      // nothing else. The strip that used to sit here cost a band of a phone
      // screen and put a labelled checkbox in a row of icon buttons, which is
      // two idioms for one job.
      render: () => `<div data-table="target" class="h-full w-full"></div>`,
      after: (f, ctx) => {
        requestAnimationFrame(async () => {
          const target = ctx?.root?.querySelector('[data-table="target"]');
          if (!target || !ctx.alive()) return;
          try {
            const delimited = ['csv', 'tsv'].includes(f.ext) ? ViewRegistry.tableDelimited(f) : null;
            const rows = delimited ? delimited.rows : ViewRegistry.tableRows(f);
            const filter = ctx.opts?.filter;
            const filterOpts = filter && delimited ? {
              ...ctx.opts,
              filter: { ...filter, col: delimited.columns.find(c => c.title === filter.col)?.field ?? filter.col },
            } : ctx.opts;
            const at = ctx.opts?.at;
            const atOpts = at && delimited ? {
              at: { ...at, col: delimited.columns.find(c => c.title === at.col)?.field ?? at.col },
            } : ctx.opts;
            // kits/row-menu.js gives either grid its column and row menus. It
            // rides with the explorer's fetch when there is one; with the
            // explorer already here the grid does not wait for it, and a grid
            // built before it arrives is a plain grid.
            //
            // kits/table-stats.js computes the explorer's Columns and Pivot
            // views, and the explorer cannot mount without it, so it is waited
            // for whenever it is missing.
            if (!window.TabularExplorer || !window.TableStats) {
              await Promise.all([
                window.TabularExplorer ? null : ViewRegistry.loadLib('kits/tabular-explorer.js').catch(() => {}),
                window.TableStats ? null : ViewRegistry.loadLib('kits/table-stats.js').catch(() => {}),
                window.rowMenu ? null : ViewRegistry.loadLib('kits/row-menu.js').catch(() => {}),
              ]);
            } else if (!window.rowMenu) ViewRegistry.loadLib?.('kits/row-menu.js')?.catch?.(() => {});
            if (!ctx.alive()) return;

            if (window.TabularExplorer && window.TableStats) {
              const exp = window.TabularExplorer.mount(target, {
                rows,
                columns: delimited?.columns,
                name: f.name,
                opts: {
                  ...filterOpts,
                  onWorkbench: (r, n) => {
                    if (window.parent?.__intakeDelimited) {
                      window.parent.__intakeDelimited(f.content, n);
                    } else if (window.__tf?.wb?.()) {
                      window.__tf.wb().processText(f.content);
                    }
                  },
                },
              });
              target.__tabularExplorer = exp;
              ViewRegistry.showHeaderFilter(exp.table, filterOpts);
              ViewRegistry.landRow(exp.table, atOpts);
              if (exp.table && ctx?.controls) {
                ViewRegistry.mountTableControls(ctx.controls, exp.table, target, f);
              }
            } else {
              const config = {
                data: rows,
                ...(delimited ? {
                  columns: delimited.columns.map(c => ({ ...c, title: ViewRegistry.esc(c.title), headerFilter: 'input' })),
                  nestedFieldSeparator: false,
                } : {
                  autoColumns: true,
                  autoColumnsDefinitions: (defs) => defs.map(d => ({ ...d, headerFilter: 'input' })),
                }),
                layout: "fitData",
                height: "100%",
                ...ViewRegistry.headerFilter(filterOpts),
              };
              const table = window.rowMenu?.grid
                ? window.rowMenu.grid(target, config, { noun: 'row' })
                : new Tabulator(target, config);
              ViewRegistry.showHeaderFilter(table, filterOpts);
              ViewRegistry.landRow(table, atOpts);
              ViewRegistry.mountTableControls(ctx?.controls, table, target, f);
            }
          } catch (e) {
            target.innerHTML = `<div class="p-4 text-error font-mono text-base">Could not read ${ViewRegistry.esc(f.name)} as a table: ${ViewRegistry.esc(e.message)}</div>`;
          }
        });
      }
    },
    {
      // TREE IS THE READER: kits/json-explorer.js, the native themed tree
      // (PR #754). It draws in the page's own daisyUI theme, pages a long
      // collection behind a visible "Show N more of M" row, and loads nothing
      // from a CDN. vanilla-jsoneditor was the tree until 2026-11-16 and is now
      // `edit`, below, offered only to a host that edits (the decision of
      // 2026-10-07 in tracker task own-json-tree-retire-vje-i0lcj2). The
      // explorer's handle is stashed on the mount as `el.__jsonTree`.
      id: 'tree', label: 'Tree', icon: 'ph-tree-view',
      test: (f) => f.ext === 'json',
      render: () => `<div class="json-tree-mount h-full w-full min-h-0 flex flex-col bg-base-100"></div>`,
      // Scoped to this viewer's root, the trap the image and pdf modules name:
      // a page-wide lookup found the first viewer's mount, so in a swiper the
      // second JSON file drew into the first one's slide and its own stayed
      // blank.
      after: async (f, host) => {
        const target = host?.root?.querySelector('.json-tree-mount');
        if (!target || target.__jsonTree) return;
        let parsed;
        try { parsed = JSON.parse(f.content); }
        catch (e) {
          target.innerHTML = `<pre class="p-4 text-error font-mono text-base">Invalid JSON: ${ViewRegistry.esc(e.message)}</pre>`;
          return;
        }
        try {
          if (!window.JsonExplorer) await ViewRegistry.loadLib('kits/json-explorer.js');
        } catch (e) { /* reported below */ }
        if (host?.alive && !host.alive()) return;
        if (!window.JsonExplorer) {
          target.innerHTML = `<pre class="p-4 text-error font-mono text-base">Could not load the JSON tree (kits/json-explorer.js).</pre>`;
          return;
        }
        // Tree, Schema and Table: the viewer's own strip already offers the
        // whole file as raw text, so the explorer's JSON view would be a
        // second switch to the same thing.
        target.__jsonTree = window.JsonExplorer.mount(target, {
          data: parsed, name: (f.name || 'document.json').split('/').pop(), fill: true,
          views: ['tree', 'schema', 'table'],
        });
      }
    },
    {
      // EDIT IS THE WRITER: vanilla-jsoneditor, editable, loaded from its CDN
      // on first use and never on the way to reading. A host has to ask for
      // it with `viewer({ edit: true })`; no other host is offered the mode
      // (`optIn`, read by availableModes). popups/idb-nav.html is the one host
      // that asks. Changes fire a `viewer:tree-change` CustomEvent on document
      // with the editor's updated content ({ json } when valid, { text } when
      // mid-edit and not parseable); a page that persists edits listens for
      // it. The editor instance is stashed on the mount as `el.__jse`.
      id: 'edit', label: 'Edit', icon: 'ph-pencil-simple',
      optIn: true,
      test: (f) => f.ext === 'json',
      render: () => `<div class="jse-mount h-full w-full bg-base-100"></div>`,
      after: async (f, host) => {
        const target = host?.root?.querySelector('.jse-mount');
        if (!target || target.__jse) return;
        let mod;
        try { mod = await ViewRegistry.loadEditor(); }
        catch (e) {
          target.innerHTML = `<pre class="p-4 text-error font-mono text-base">Failed to load JSON editor: ${ViewRegistry.esc(e?.message || e)}</pre>`;
          return;
        }
        let parsed;
        try { parsed = JSON.parse(f.content); }
        catch (e) {
          target.innerHTML = `<pre class="p-4 text-error font-mono text-base">Invalid JSON: ${ViewRegistry.esc(e.message)}</pre>`;
          return;
        }
        if (host?.alive && !host.alive()) return;
        target.__jse = mod.createJSONEditor({
          target,
          props: {
            content: { json: parsed },
            mode: 'tree',
            onChange: (updatedContent) => {
              document.dispatchEvent(new CustomEvent('viewer:tree-change', {
                detail: { content: updatedContent, file: f.name }
              }));
            }
          }
        });
      }
    },
    {
      // The one module that cannot work from `content`, and the reason there
      // was no image mode for so long. Every other module reads the text the
      // viewer was handed; a PNG's bytes do not survive being decoded as UTF-8,
      // so `content` for an image is lossy garbage that can never be turned
      // back into a picture. The module therefore goes and gets the bytes
      // itself, base64 from the contents API through the page's own `gh`, which
      // is also what makes it work in a PRIVATE repo, where a raw.githubusercontent
      // or jsDelivr src would 404 and a naive implementation would look correct
      // on the public hub and fail everywhere else.
      //
      // Three sources, in order: a data: URI already in hand (a pasted image,
      // or any local file the host decoded itself), SVG (text, so it survived
      // the trip and needs no fetch), and a repo file (fetched).
      //
      // `exclusive` because a host's blanket defaultMode ('raw' in the app's
      // file view) cannot tell "raw for a text file" from "raw for a PNG", and
      // the second is never what anyone meant.
      id: 'image', label: 'Image', icon: 'ph-image',
      exclusive: true, binary: true,
      test: (f) => ViewRegistry.isImage(f.ext),
      render: () => `<div class="h-full w-full overflow-auto bg-base-200 grid place-items-center p-4">
        <img data-img="el" class="hidden max-w-full object-contain shadow-sm bg-base-100" alt="">
        <div data-img="msg" class="text-sm text-base-content/50 flex items-center gap-2">
          <span class="loading loading-spinner loading-sm"></span> Reading the image…
        </div>
      </div>`,
      // Scoped to this viewer's root, for the reason the pdf module states at
      // length: two mounted viewers meant two elements with one id, and the
      // second one's image landed in the first one's frame.
      after: async (f, host) => {
        const img = host?.root?.querySelector('[data-img="el"]');
        const msg = host?.root?.querySelector('[data-img="msg"]');
        if (!img || !msg) return;
        // Report the two facts the header could not otherwise state truthfully:
        // the pixel size, known only once the image decodes, and the byte size,
        // known only from the fetch (`bytes` stays null for a data: URI or an
        // SVG, where no fetch happened and the base64 length is not the file).
        let bytes = null;
        const show = (src) => {
          img.onload = () => {
            msg.remove();
            img.classList.remove('hidden');
            const px = `${img.naturalWidth} × ${img.naturalHeight}`;
            host?.report(bytes == null ? px : `${px} · ${window.Traffic.fmtBytes(bytes)}`);
          };
          img.onerror = () => { msg.textContent = 'That file did not decode as an image.'; };
          img.src = src;
        };
        const fail = (why) => { msg.textContent = why; };
        const mime = ViewRegistry.IMAGE_MIME[f.ext] || 'image/png';
        try {
          const content = String(f.content || '');
          if (/^data:/.test(content.trim())) return show(content.trim());
          // SVG is text all the way down, so the content is already the file.
          // Encoded as UTF-8 (GH.toBase64), since btoa on a string with any
          // non-Latin-1 character throws.
          if (f.ext === 'svg') return show('data:image/svg+xml;base64,' + window.GH.toBase64(content));
          if (!f.repo || !f.name) return fail('No repo behind this file, so its bytes cannot be fetched.');
          if (!viewerGh()) return fail('window.gh is not on this page, so the bytes cannot be fetched.');
          const ref = f.ref || window.GH?.refFor?.(f.repo, f.name) || '';  // unnamed: the selection, else the default branch
          const at = ref ? '?ref=' + encodeURIComponent(ref) : '';
          const data = await gh.req(`/repos/${f.repo}/contents/${f.name}${at}`);
          if (Array.isArray(data)) return fail('That path is a directory.');
          // Over 1 MB the contents API empties `content`; the blobs API serves
          // the same bytes by sha up to 100 MB. Same fallback gh.get makes.
          const b64 = data.content || (await gh.req(`/repos/${f.repo}/git/blobs/${data.sha}`)).content;
          if (!b64) return fail('GitHub returned no bytes for that file.');
          const clean = b64.replace(/\s/g, '');
          // The contents API reports `size`; fall back to deriving it from the
          // base64 length, which is exact once padding is subtracted.
          bytes = typeof data.size === 'number' ? data.size
                : Math.floor(clean.length * 3 / 4) - (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0);
          show('data:' + mime + ';base64,' + clean);
        } catch (e) {
          fail('Could not read the image: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // A PDF is the first subject here whose readings are not all renderings,
      // and the split is deliberate. This module is the FIRST LOOK: a page on a
      // canvas, a pager, the file's real size. That is what someone browsing a
      // repo wants, and usually all they want. The WORKBENCH is
      // pages/pdf-inspect.html, and this links to it rather than trying to be
      // it: overlays, trim boxes, the page stack and the two table readings are
      // a tool with state of its own, and folding that into a preview pane
      // would make a worse tool and a worse preview at once.
      //
      // Cheap on purpose, in two ways that both matter on a phone. It loads
      // pdf.js and not pdf-lib, which is why kits/pdf.js splits its loader; and
      // it renders ONE page through pdf.js directly rather than calling
      // pdf.open(), which parses every page's text and operator list up front.
      // A 200-page budget submittal opens on page 1 either way. Only one of
      // them makes the reader wait for the other 199 first.
      //
      // `exclusive` for the same reason images are: a host's blanket
      // defaultMode ('raw' in the app's file view) cannot tell "raw for a
      // text file" from "raw for a PDF", and the second is a screen of mojibake
      // that this estate served for as long as it has browsed repos holding
      // PDFs. The mode strip still offers raw one tap away.
      id: 'pdf', label: 'PDF', icon: 'ph-file-pdf',
      exclusive: true, binary: true,
      test: (f) => ViewRegistry.isPdf(f.ext),
      // DATA ATTRIBUTES, NOT IDS, and that is the whole repair. An id is a
      // promise that the thing is unique on the page, and this markup is a
      // component's body: the stage reader mounts three viewers at once, so
      // three elements carried id="viewer-pdf" and every getElementById below
      // resolved to whichever came first in document order. Scoping the
      // lookups to `ctx.root` is what fixes the bug; dropping the ids is what
      // keeps the next reader from reaching for getElementById again.
      // NO CHROME ROW OF ITS OWN. Everything this module offers goes to the
      // VIEWER'S header through `ctx.controls`, the slot the table mode
      // already uses, and the position readout goes to a pill that floats over
      // the page. What is left here is the document and nothing else.
      //
      // The bar this replaces was a third band of chrome. Inside the stage
      // reader a PDF sat under the deck's header (the file, its repo, the
      // deck's own position) and then the viewer's header (the file again,
      // its size, its buttons) and then this: a pager, a byte size, a flow
      // switch and an "Inspect" link. Three rows before the page began, two
      // of them naming the same file. The viewer's header comment already
      // states the rule this now follows, having learned it from the table
      // mode's filter checkbox: two rows of chrome for one file is one too
      // many.
      render: () => `<div data-pdf="root" class="h-full w-full">
        <div data-pdf="stage" class="h-full w-full relative bg-base-200">
          <div data-pdf="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Reading the PDF…</span>
          </div>
        </div>
      </div>`,
      after: async (f, ctx) => {
        const root = ctx?.root?.querySelector('[data-pdf="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-pdf="${k}"]`);
        const stage = el('stage'), msg = el('msg');
        if (!stage || !msg) return;

        // Every await below can outlive the file it was started for: switching
        // rows in a list is faster than fetching a document. `ctx.alive` is
        // read after each await, so a superseded render stops instead of
        // painting the previous file's page over the current one. It is scoped
        // to THIS viewer (see _afterSeq); the registry-wide counter it replaces
        // made three concurrent viewers cancel each other.
        const stale = () => !ctx.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        const toBytes = (b64) => window.GH.decodeBytes(b64);

        try {
          // Two sources, the same pair the image module reads and for the same
          // reason: a local file was already decoded by its host and arrives as
          // a data: URI, a repo file has to be fetched as bytes because the
          // text pipeline destroyed it on the way in.
          let bytes, size;
          const content = String(f.content || '').trim();
          const carried = /^data:[^;,]*;base64,([\s\S]*)$/.exec(content);
          if (carried) {
            bytes = toBytes(carried[1]);
            size = bytes.length;
          } else if (f.repo && f.name && viewerGh()) {
            const ref = f.ref || window.GH?.refFor?.(f.repo, f.name) || '';  // unnamed: the selection, else the default branch
            const at = ref ? '?ref=' + encodeURIComponent(ref) : '';
            const data = await gh.req(`/repos/${f.repo}/contents/${f.name}${at}`);
            if (stale()) return;
            if (Array.isArray(data)) return fail('That path is a directory.');
            // Over 1 MB the contents API empties `content`; the blobs API
            // serves the same bytes by sha up to 100 MB. Same fallback gh.bytes
            // makes, repeated here because this module addresses another repo.
            const b64 = data.content || (await gh.req(`/repos/${f.repo}/git/blobs/${data.sha}`)).content;
            if (stale()) return;
            if (!b64) return fail('GitHub returned no bytes for that file.');
            bytes = toBytes(b64);
            size = typeof data.size === 'number' ? data.size : bytes.length;
          } else if (f.local) {
            return fail('This file is local and its bytes did not survive the trip. Drop it again to read it.');
          } else {
            return fail('No repo behind this file, so its bytes cannot be fetched.');
          }

          // Only the pdf kit now. swipe-deck came with the horizontal page
          // deck and left with it: a continuous column is plain DOM, so a PDF
          // no longer drags a deck kit onto every page that shows one.
          if (!window.pdf) await ViewRegistry.loadLib('kits/pdf.js');
          if (stale()) return;

          // firstLook, not open(): open() parses every page's text content and
          // operator list before it returns, which is what a table read needs
          // and what showing page 1 does not. It is also the kit's one copy of
          // the fit-and-oversample arithmetic, which this module used to keep a
          // second version of; alpineComponents/file-review.js became the third
          // caller and made the duplicate worth removing rather than watching.
          const look = await window.pdf.firstLook(bytes);
          if (stale()) return;

          const pages = look.pages;
          // THE SIZE GOES BACK TO THE HOST'S HEADER LINE, through `ctx.report`,
          // which is the hook a module uses to say "I measured the real bytes"
          // and which `stats` prefers over anything derived from the text.
          //
          // It was moved OUT of that line once, when the line read
          // "3 pages · 175.8 KB" directly above a pager reading "1 / 3": the
          // page count was stated twice and the position was the better of the
          // two. The size followed the pager into a bar of its own, which was
          // the wrong half to move. With the page count gone from the chrome
          // entirely and the position living on the floating pill, the header
          // line can carry the size alone, which is the one fact about the
          // document as an object that never changes while you read it.
          ctx?.report?.(`${window.Traffic.fmtBytes(size)}`);

          // PAGES ARE VERTICAL CONTENT, and the axis is the whole point.
          //
          // A PDF is read inside things that are themselves paged: the stage
          // reader swipes the staged files, and each of its slides mounts one
          // of these viewers. Paging this document horizontally therefore put
          // a horizontal deck inside a horizontal deck, and the inner track
          // carries `overscroll-x-contain`, so with a thumb over the page a
          // sideways swipe meant "next page" and a few pixels outside it the
          // same gesture meant "next document". Measured 2026-08-25 in a
          // mobile-emulated Chromium: on a multi-page document the gesture is
          // captured and the outer deck never moves, so there is no swipe that
          // leaves a document; on a single-page one the track is not a scroll
          // container and the gesture chains straight through. One gesture,
          // two meanings, and which one you get depends on how many pages the
          // file happens to have.
          //
          // A continuous column dissolves that: pages take the vertical axis,
          // the way any other long document is read, and horizontal is left
          // meaning "document" at every level of the nest.
          //
          // A VERTICAL SNAP DECK WOULD NOT DO, and this is the reason it was
          // never built rather than an argument about taste. A page is fitted
          // to the pane's WIDTH, so on any pane wider than it is tall the page
          // is taller than its slide and already scrolls vertically inside it.
          // Snapping pages vertically would overload the vertical axis exactly
          // as the horizontal one was overloaded. A continuous column has no
          // inner scroller to collide with.
          //
          // A page-at-a-time flow shipped beside this one for a day, behind a
          // header toggle, so the two could be compared on a real stage of
          // eight budget submittals. The comparison came back one-sided and
          // the toggle is gone with it: a mode that nobody chooses is a second
          // shape for every test, every handle and every piece of chrome to
          // carry. What it taught survives as the paragraph above.
          // ── the floating pager ─────────────────────────────────────────────
          //
          // The position is the one readout that CHANGES while you read, and
          // chrome that changes wants to be near what it describes rather than
          // in a band above it. So it floats over the foot of the page and
          // fades when it has nothing to say: present the moment you move,
          // gone a second and a half later, and the document has the pane back.
          //
          // It also carries the arrows and the page jump, which is why it is a
          // pill rather than a label. Nothing else offers either: the deck's
          // contents sheet lists the DOCUMENTS in a stage, never the pages of
          // one, so before this a reader who wanted page 40 of a 200-page
          // submittal could only scroll for it.
          //
          // Built only when there is more than one page. A one-page PDF has no
          // position to report and no page to jump to.
          const pager = pages > 1 ? (() => {
            const wrap = document.createElement('div');
            wrap.className = 'viewer-pdf-pager pointer-events-none absolute inset-x-0 bottom-3 z-20 '
                           + 'flex justify-center opacity-0 transition-opacity duration-300';
            wrap.innerHTML = `
              <div class="pointer-events-auto flex items-center gap-0.5 rounded-full border border-base-300
                          bg-base-100/90 px-1 py-0.5 shadow-lg backdrop-blur">
                <button data-pdf="prev" type="button" data-title-tip="Previous page"
                        class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-left"></i></button>
                <details data-pdf="jump" class="dropdown dropdown-top dropdown-center">
                  <summary class="btn btn-xs btn-ghost rounded-full px-2 font-mono tabular-nums"
                           data-title-tip="Jump to a page"><span data-pdf="page">1 / 1</span></summary>
                  <ul data-pdf="jumplist" class="dropdown-content menu mb-2 max-h-64 w-32 flex-nowrap
                      overflow-y-auto overscroll-contain rounded-box border border-base-300
                      bg-base-200 p-2 shadow-xl"></ul>
                </details>
                <button data-pdf="next" type="button" data-title-tip="Next page"
                        class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-right"></i></button>
              </div>`;
            stage.append(wrap);
            return wrap;
          })() : null;

          // The zoom readout, and the way back out. Present whenever the page
          // is not at fit-to-width and absent otherwise, which is the OPPOSITE
          // of the pager's fade, on purpose. A position is a fact you glance
          // at; a zoom level is a state you can get stuck in, and immersive
          // taught this the hard way on a phone: a state with no visible exit
          // reads as a broken page rather than as a state.
          //
          // Its own pill rather than a cell of the pager, because the pager is
          // built only for a multi-page document and a one-page PDF is exactly
          // the case where zooming is the only thing left to do.
          const zoomPill = (() => {
            const wrap = document.createElement('div');
            // Bottom LEFT, which is the one free corner. The pager owns the
            // centre, and bottom right is where the estate's pages float their
            // own panel: at 560px on data-view the panel sat squarely over this
            // button, so the escape hatch was there and untappable, which is
            // the same failure as not having one.
            wrap.className = 'viewer-pdf-zoom hidden absolute bottom-3 left-3 z-20';
            wrap.innerHTML = `
              <button data-pdf="zoomreset" type="button" data-title-tip="Fit to width"
                      class="btn btn-xs gap-1 rounded-full border-base-300 bg-base-100/90
                             font-mono tabular-nums shadow-lg backdrop-blur">
                <i class="ph ph-arrows-in-simple"></i><span data-pdf="zoomlevel">100%</span>
              </button>`;
            stage.append(wrap);
            return wrap;
          })();

          const label = el('page'), prev = el('prev'), next = el('next');
          const jump = el('jump'), jumpList = el('jumplist');
          const zoomLevel = el('zoomlevel'), zoomReset = el('zoomreset');

          // Visible while it is being used, and while it has just been used.
          // The dropdown holds it open on its own: a list that vanished under
          // the finger reaching for it would be worse than no list.
          let fade = 0;
          const reveal = () => {
            if (!pager) return;
            pager.classList.remove('opacity-0');
            clearTimeout(fade);
            fade = setTimeout(() => {
              if (!jump?.open) pager.classList.add('opacity-0');
            }, 1500);
          };

          const sync = (a) => {
            if (label) label.textContent = `${a + 1} / ${pages}`;
            if (prev) prev.disabled = a <= 0;
            if (next) next.disabled = a >= pages - 1;
            aimInspect(a);
            jumpList?.querySelectorAll('a[data-page]').forEach((row) => {
              const here = Number(row.dataset.page) === a;
              // BOTH class names. daisyUI 5 marks a menu row with
              // `menu-active`; the bare `active` this estate's older menus use
              // is inert there, so marking only that put the reader's page in
              // the list looking exactly like every other row. `active` stays
              // as the selector everything else keys on.
              row.classList.toggle('menu-active', here);
              row.classList.toggle('active', here);
            });
            reveal();
          };

          // THE READING MODEL IS THE KIT'S, not this module's. It used to be
          // 400 lines here: the reserved page-shaped holes, the lazy render
          // window, the seek pinning, the zoom and its anchor. All of it moved
          // to `pdf.flow` on 2026-08-25, unchanged, because the budget-drs
          // submittal reader needs the same column and copying it would have
          // been the second implementation of one answer with nothing
          // comparing them. What stays here is the chrome the kit refuses to
          // own: the floating pager, the page-jump list, and the workbench
          // link, all driven from `onPage`.
          let mount = null, at = 0;

          // ── the handoff to the workbench ───────────────────────────────────
          //
          // A ROW IN THE OPEN-ELSEWHERE DROPDOWN, through `ctx.links`, not a
          // button of this module's own. That dropdown is already the list of
          // places this file opens (GitHub, Raw, and `Toss render` for an
          // HTML file), so a second control for the same idea was a whole
          // button spent saying what one row says. The row also gets to carry
          // a WORD, which a lone magnifier could not: "PDF workbench p6" says
          // where it goes and what it will show, and the icon beside it in a
          // list is a hint rather than the entire message.
          //
          // The workbench is pages/pdf-inspect.html, which takes a document
          // APART rather than reading it: text containers, characters and
          // vector rules drawn as layers over the page, detected columns and
          // lattice cells, and the table read two independent ways so
          // agreement is visible (docs/pdf-structure.md).
          //
          // Its main mode is PAGE-SCOPED, so the row carries the page the
          // reader is on and is re-aimed by `sync` as they scroll. Before
          // 2026-08-25 it always landed on page 1 and the reader's position was
          // thrown away at the door, which is the sort of loss a link cannot
          // report: a handoff that drops what it was given looks exactly like
          // one that was never asked for anything.
          const addr = f.repo && f.name
            ? f.repo + (f.ref ? '@' + f.ref : '') + ':' + f.name
            : '';
          // ?use= rides along so a branch preview keeps its ref. A change to
          // pdf-inspect's own shell needs a toss instead, which is the
          // documented trap and not this link's job to solve.
          const use = window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use');
          const aimInspect = (a) => {
            if (!addr || !ctx?.links || stale()) return;
            ctx.links([{
              // "Workbench", not "PDF workbench": the row sits under GitHub,
              // Raw and CDN in a list opened from a pane showing a PDF, so the
              // "PDF" was context the reader already had, and at 390px in a
              // w-40 menu it was the word that pushed the label onto a second
              // line. The page rides along, which is the part that could not
              // be said at all while this was a lone magnifier.
              l: pages > 1 ? `Workbench p${a + 1}` : 'Workbench',
              i: 'ph-magnifying-glass-plus',
              u: 'https://mehrlander.github.io/web-tools/pages/pdf-inspect.html'
                 + (use ? '?use=' + encodeURIComponent(use) : '')
                 + '#gh=' + addr + (pages > 1 ? '&page=' + (a + 1) : ''),
            }]);
          };

          mount = await window.pdf.flow(look, stage, {
            alive: () => !stale(),
            // The pager reads the flow's position rather than keeping one, so
            // an arrow and a thumb cannot disagree: there is one position, and
            // both are ways of moving it.
            onPage: (i) => { at = i; sync(i); },
            // Not only when the page changes. The pill is a "you are scrolling"
            // indicator as much as a position, and a long page would otherwise
            // let it fade mid-scroll.
            onScroll: () => reveal(),
            onZoom: (z) => {
              if (!zoomPill) return;
              zoomPill.classList.toggle('hidden', Math.abs(z - 1) < 0.001);
              if (zoomLevel) zoomLevel.textContent = Math.round(z * 100) + '%';
            },
          });
          if (stale() || !mount) return;
          root.__pdfFlow = mount;
          // The pill is built once, outside the flow, so its one job is wired
          // here: tapping the readout is what "fit to width" means.
          zoomReset?.addEventListener('click', () => mount?.fit());
          sync(0);
          msg.classList.add('hidden');

          // ── wiring the floating pager ──────────────────────────────────────
          //
          // The arrows DRIVE the mounted flow rather than keeping a page number
          // of their own. That is the whole reason the pager and the gesture
          // cannot disagree: there is one position, the scroll offset of
          // whatever is mounted, and an arrow and a thumb are two ways of
          // moving it.
          prev?.addEventListener('click', () => mount && mount.go(mount.active() - 1));
          next?.addEventListener('click', () => mount && mount.go(mount.active() + 1));

          // The jump list is built on FIRST OPEN, not on mount. A 200-page
          // submittal is exactly the document worth having a jump list for and
          // exactly the one where building 200 rows nobody asked for is waste.
          if (jump && jumpList) {
            jump.addEventListener('toggle', () => {
              if (!jump.open) { reveal(); return; }
              clearTimeout(fade);
              if (!jumpList.childElementCount) {
                const frag = document.createDocumentFragment();
                for (let i = 0; i < pages; i++) {
                  const li = document.createElement('li');
                  const a = document.createElement('a');
                  a.dataset.page = String(i);
                  a.className = 'font-mono tabular-nums';
                  a.textContent = `Page ${i + 1}`;
                  a.addEventListener('click', () => {
                    jump.open = false;
                    mount?.go(i);
                  });
                  li.append(a);
                  frag.append(li);
                }
                jumpList.append(frag);
              }
              sync(mount ? mount.active() : at);
              // Open ON the reader's page rather than at page 1, which is the
              // difference between a jump list and a list you scroll twice.
              jumpList.querySelector('a.active')?.scrollIntoView({ block: 'center' });
            });
            // A <details> in imperative markup gets no `data-auto-close`
            // handler, since that directive is Alpine's and this subtree is
            // never parsed by it. Closing on an outside tap is the whole of
            // what it would have done.
            //
            // Bound to the STAGE, not to `document`. A document-level listener
            // would outlive this viewer, and nothing here is asked to be torn
            // down: the stage reader releases a slide by emptying it, which
            // takes any listener inside the subtree with it and leaves a
            // document-level one behind holding a reference to the dead tree.
            // Three viewers alive at once means three leaks per file read.
            stage.addEventListener('pointerdown', (e) => {
              if (jump.open && !jump.contains(e.target)) jump.open = false;
            });
          }

          // ── find: Ctrl+F for a canvas the browser's own find cannot read ───
          //
          // The page is rasterised, so there is no DOM text to search; the kit
          // searches the extracted items instead (look.find) and the flow lays
          // the highlight over the canvas (mount.find / findGo). This is the
          // chrome for it: a magnifier that opens a small bar, the same floating
          // idiom as the pager, and bound to the STAGE for the same reason the
          // jump list is, so emptying the slide takes every listener with it.
          const findToggle = (() => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.titleTip = 'Find in document';
            b.dataset.pdf = 'findtoggle';
            b.className = 'viewer-pdf-findtoggle absolute right-3 top-3 z-20 btn btn-xs btn-circle '
                        + 'border-base-300 bg-base-100/90 shadow-lg backdrop-blur';
            b.innerHTML = '<i class="ph ph-magnifying-glass"></i>';
            stage.append(b);
            return b;
          })();
          const findBar = (() => {
            const wrap = document.createElement('div');
            wrap.dataset.pdf = 'findbar';
            wrap.className = 'viewer-pdf-findbar hidden absolute right-3 top-3 z-30 '
                           + 'flex items-center gap-1 rounded-full border border-base-300 '
                           + 'bg-base-100/90 px-1.5 py-1 shadow-lg backdrop-blur';
            wrap.innerHTML = `
              <i class="ph ph-magnifying-glass text-base-content/50 pl-1"></i>
              <input data-pdf="findinput" type="text" placeholder="Find" spellcheck="false"
                     class="input input-xs w-32 border-0 bg-transparent px-1 focus:outline-none" />
              <span data-pdf="findcount" class="min-w-[3.5rem] px-1 text-center font-mono text-xs
                    tabular-nums text-base-content/50"></span>
              <button data-pdf="findprev" type="button" data-title-tip="Previous match"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-up"></i></button>
              <button data-pdf="findnext" type="button" data-title-tip="Next match"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-caret-down"></i></button>
              <button data-pdf="findclose" type="button" data-title-tip="Close (Esc)"
                      class="btn btn-xs btn-circle btn-ghost"><i class="ph ph-x"></i></button>`;
            stage.append(wrap);
            return wrap;
          })();
          const findInput = el('findinput'), findCount = el('findcount');
          const findPrev = el('findprev'), findNext = el('findnext'), findClose = el('findclose');

          let findResult = { count: 0 }, findSeq = 0, findTimer = 0;
          const showCount = () => {
            const n = mount.findCount();
            if (!findInput.value.trim()) { findCount.textContent = ''; }
            else if (!n) { findCount.textContent = 'None'; }
            else { findCount.textContent = `${mount.activeFind() + 1}/${n}`; }
            const none = !n;
            if (findPrev) findPrev.disabled = none;
            if (findNext) findNext.disabled = none;
          };
          // Each run carries a token: a slow document parsed while the reader
          // keeps typing must not let an older query's hits land over a newer.
          const runSearch = async (q) => {
            const mine = ++findSeq;
            if (!q.trim()) { mount.findClear(); findResult = { count: 0 }; showCount(); return; }
            let res;
            try { res = await look.find(q); } catch { return; }
            if (stale() || mine !== findSeq) return;
            findResult = res;
            mount.find(res.hits, 0);
            if (res.count) mount.findGo(0);
            showCount();
          };
          findInput.addEventListener('input', () => {
            clearTimeout(findTimer);
            findTimer = setTimeout(() => { if (!stale()) runSearch(findInput.value); }, 160);
          });
          const step = (d) => { if (mount.findCount()) { mount.findGo(mount.activeFind() + d); showCount(); } };
          findNext.addEventListener('click', () => step(1));
          findPrev.addEventListener('click', () => step(-1));
          findInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
            // Keep typing from reaching the stage's own key handling.
            e.stopPropagation();
          });
          const openFind = () => {
            findBar.classList.remove('hidden');
            findToggle.classList.add('hidden');
            findInput.focus();
            findInput.select();
            if (findInput.value.trim()) runSearch(findInput.value);
          };
          const closeFind = () => {
            clearTimeout(findTimer);
            findSeq++;
            mount.findClear();
            findBar.classList.add('hidden');
            findToggle.classList.remove('hidden');
            findCount.textContent = '';
          };
          findToggle.addEventListener('click', openFind);
          findClose.addEventListener('click', closeFind);

          // Ctrl/Cmd+F opens it, over the browser's own find, but only while the
          // reader is in this pane: the listener is on the stage, and a click in
          // the reader is steered to focus the stage so the shortcut lands here
          // rather than opening a native find that would search a canvas and
          // find nothing. Bound to the stage, never the document, so it dies
          // with the slide (the jump list's comment above is the full argument).
          stage.tabIndex = 0;
          stage.style.outline = 'none';
          stage.addEventListener('pointerdown', (e) => {
            if (!findBar.contains(e.target) && !findToggle.contains(e.target)) {
              stage.focus({ preventScroll: true });
            }
          }, true);
          stage.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
              e.preventDefault();
              openFind();
            }
          });
        } catch (e) {
          fail('Could not read the PDF: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // A WORKBOOK AS A PAGE. The grid below this reads a sheet as data; this
      // reads it as a document: merges as spans, the author's column widths and
      // row heights, and every cell painted with the font, fill, border and
      // alignment its style names. It is the default for a workbook because
      // most of what this estate opens are OFM's budget FORMS, where the
      // banding and the ruled boxes are not decoration but the thing that says
      // which cells an agency is meant to fill in.
      //
      // Both readings stay, because they answer different questions and the
      // right one depends on the sheet, not on a preference. A fee-code
      // reference with 94,000 cells wants sorting and a header filter; a
      // two-column form wants to look like the form. The mode strip carries
      // both and this one opens first.
      //
      // `exclusive` for the reason images and PDFs are: a host's blanket
      // defaultMode ('raw' in the app's file view) cannot tell "raw for a
      // text file" from "raw for a ZIP".
      id: 'sheet', label: 'Sheet', icon: 'ph-microsoft-excel-logo',
      exclusive: true,
      test: (f) => ViewRegistry.isWorkbook(f.ext),
      render: () => `<div data-sheet="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-sheet="stage" class="flex-1 min-h-0 relative isolate">
          <div data-sheet="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the workbook…</span>
          </div>
        </div>
        <div data-sheet="tabs" role="tablist" class="tabs tabs-lift tabs-bottom tabs-sm sm:tabs-md sm:[--tab-height:2.25rem] [&>.tab]:shrink-0 [&>.tab]:whitespace-nowrap hidden shrink-0 flex-nowrap items-start overflow-x-auto px-2 pb-1.5 bg-base-200"></div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-sheet="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-sheet="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          const { xl, sheets, size } = await ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg));
          if (stale()) return;
          if (!sheets.length) return fail('That workbook has no worksheets.');

          // No sheet count: the tabs are the sheets. What the tabs cannot show
          // is whether the file carries queries, and how big it is.
          const queries = xl.powerQuery?.sections?.length || 0;
          host?.report([
            queries ? `${queries} quer${queries === 1 ? 'y' : 'ies'}` : null,
            `${window.Traffic.fmtBytes(size)}`,
          ].filter(Boolean).join('\u00a0\u00b7 '));

          msg.remove();
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto';
          stage.replaceChildren(pane);
          // A tap here selects (mountSheetSelect), so in an immersive reader it
          // is not a request for the screen. Scrolling down still hides the
          // reader's bands, which is why this is not `data-sd-surface`.
          // The same tap would open a cell's note as a title-tip on a touch
          // screen, repeating what the band below now says; a mouse keeps it
          // on hover.
          root.setAttribute('data-sd-taps', '');
          root.setAttribute('data-title-tip-tap', 'none');
          // A link into this workbook lands the way a cite does: through
          // locate, which switches sheets, resolves a covered cell to its
          // merge, scrolls and marks. An external link is a plain anchor.
          pane.addEventListener('click', (e) => {
            const a = e.target?.closest?.('a[data-goto]');
            if (!a) return;
            e.preventDefault();
            locate(a.getAttribute('data-goto'));
          });

          let current = -1;
          let currentTheme = ViewRegistry.SHEET_THEMES.blue;
          const show = (i, opts) => {
            const { key, s } = sheets[i];
            [...tabs.children].forEach((b, n) => {
              if (b.tagName === 'BUTTON') b.classList.toggle('tab-active', n === i);
            });
            // Assigned rather than scrollTo(), which jsdom does not implement and
            // which would throw inside the mount the tests drive.
            pane.scrollTop = 0; pane.scrollLeft = 0;
            drawnNow = { s, xl, layout: null, name: s.name || key };
            const drawn = ViewRegistry.drawSheet(s, xl, key, { ...opts, theme: currentTheme });
            drawnNow.layout = drawn.__layout || null;
            pane.replaceChildren(drawn);
            current = i;
            select?.reset();
            rangeNotes?.mark();
          };
          let drawnNow = null, rangeNotes = null;
          // The selection is published beside the sheets (publishSheets), as
          // `__sheets.selection`, and announced as `sheet-select` on the
          // viewer's root, so a host can read it or listen for it.
          const select = ViewRegistry.mountSheetSelect(root, pane, () => drawnNow || {}, (range) => {
            if (stale() || !host?.root) return;
            if (host.root.__sheets) host.root.__sheets.selection = range;
            host.root.dispatchEvent(new CustomEvent('sheet-select', { detail: range }));
          }, { follow: (ref) => followRef(ref), more: (range) => rangeNotes?.items(range) });
          root.__sheetSelect = select;

          // WHERE A CITE LANDS. Three ways in, and they compose: a sheet name,
          // a cell address, and a phrase. A phrase with no sheet searches every
          // sheet, which is the thing a host cannot do for itself without
          // drawing each one; a cell address is resolved through the merges,
          // since a covered cell is never emitted and `H11` inside a merged
          // block has to land on the block.
          //
          // A DEFINED NAME is a fourth: a hyperlink's location may be one
          // (`Rates`), and it lands on the range the name stands for. A range
          // is selected whole, its first cell active, which is how a link to
          // `Sheet2!A1:C9` and Follow reference (followRef) both arrive.
          const locate = async (address) => {
            if (stale()) return null;
            if (typeof address === 'string' && !address.includes('!')) {
              const ref = ViewRegistry.nameRef(xl, address.trim(), current < 0 ? null : sheets[current]?.s?.index);
              if (ref) address = ref;
            }
            const want = ViewRegistry.readPlace(address, sheets);
            const named = (i) => sheets[i].s.name || sheets[i].key;

            let idx = current < 0 ? 0 : current;
            if (want.sheet) {
              const n = ViewRegistry.sheetIndex(sheets, want.sheet);
              if (n < 0) return null;
              idx = n;
            }
            if (want.text) {
              // Only where the sheet was not named: a cite that says which
              // sheet means that sheet, even if the phrase also appears on
              // another one.
              const needle = ViewRegistry.normText(want.text);
              const holds = ({ s }) => (s.rows || []).some(r =>
                Object.values(r.cells).some(v => ViewRegistry.normText(v).includes(needle)));
              if (!want.sheet) {
                const n = holds(sheets[idx]) ? idx : sheets.findIndex(holds);
                if (n >= 0) idx = n;
              }
            }

            // A REDRAW ONLY WHERE THE ADDRESS IS OUT OF REACH, and reach is how
            // far this draw GOT rather than how many rows the sheet has. The
            // two differ exactly when the cap bit, which is the only case that
            // needs the redraw: the fee-code sheet has 11,829 rows and draws
            // 2,000, so a cite on row 5,000 compared itself against 11,829,
            // decided it was already covered, and missed.
            const row = want.cell ? Number(/(\d+)$/.exec(want.cell)?.[1]) : 0;
            const last = pane.querySelector('tbody tr:last-child th');
            const drawnTo = Number(last?.dataset.r ?? last?.textContent) || 0;
            if (idx !== current || (row && row > drawnTo)) {
              show(idx, row ? { reach: row } : undefined);
            }
            const here = named(idx);
            if (!want.cell && !want.text) return { sheet: here, cell: null };

            let el = null;
            if (want.cell) {
              el = pane.querySelector(`[data-c="${want.cell}"]`);
              if (!el) {
                // Covered by a merge: the block's anchor is what is drawn.
                const col = [...want.cell.replace(/\d+$/, '')]
                  .reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
                const m = (sheets[idx].s.merges || []).find(x =>
                  row >= x.r1 && row <= x.r2 && col >= x.c1 && col <= x.c2);
                if (m) el = pane.querySelector(`[data-c="${window.xlsxKit.colLetter(m.c1)}${m.r1}"]`);
              }
            } else {
              const needle = ViewRegistry.normText(want.text);
              for (const td of pane.querySelectorAll('td')) {
                if (!ViewRegistry.normText(td.textContent).includes(needle)) continue;
                // Shortest wins: a heading is a substring of the paragraph
                // quoting it, and the heading is what was cited.
                if (!el || td.textContent.length < el.textContent.length) el = td;
              }
            }
            if (!el) return { sheet: here, cell: null };
            // A cell inside a folded row group is unfolded before landing.
            el.closest('table')?.__olReveal?.(el);
            ViewRegistry.landOnCell(pane, el);
            select.select(el, want.to);
            return { sheet: here, cell: el.getAttribute('data-c'), to: want.to || null };
          };
          // A reference a formula reads (xlsxKit.cellRefs), as a place: on its
          // own sheet when it names one, else the sheet the formula is on.
          const followRef = (ref) => locate({
            sheet: ref.sheet || sheets[current]?.s.name || sheets[current]?.key, ...ViewRegistry.refCorners(ref),
          });

          ViewRegistry.mountSheetTabs(tabs, sheets, show, (theme) => {
            currentTheme = theme;
            const table = pane.querySelector('table');
            if (table) {
              table.style.setProperty('--xl-th-bg', theme.thBg);
              table.style.setProperty('--xl-th-text', theme.thText);
              table.style.setProperty('--xl-th-border', theme.thBorder);
              table.style.setProperty('--xl-subtotal-bg', theme.subtotalBg);
              table.style.setProperty('--xl-total-border', theme.totalBorder);
            }
          });
          ViewRegistry.publishSheets(host, sheets, show, stale, locate);
          show(0);

          // EVERY NOTE IN THE WORKBOOK, TOGETHER. Excel shows a comment on the
          // cell it sits on, one at a time, on hover, so a sheet carrying
          // guidance is read by wandering over it hoping to find them all. The
          // list is the other reading, and it is only useful because the cite
          // it hands back lands: tapping a row is a `locate` on that cell.
          //
          // In the mode's control slot rather than as a mode of its own: a
          // reader wants the sheet underneath, so that landing on a cell means
          // seeing it in place.
          ViewRegistry.mountNotesPanel(host, xl, root, locate);
          // NOTES THE READERS LEFT, as against the ones the workbook carries:
          // range notes in the notes store (kits/range-notes.js), marked on
          // their cells and listed in a panel of their own.
          rangeNotes = await ViewRegistry.mountRangeNotes(f, host, root, pane, () => drawnNow || {}, locate, stale, { xl, sheets, tabs });
          rangeNotes?.mark();
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // THE SAME WORKBOOK AS DATA: one row per row, one column per column,
      // sortable and filterable. It was the only workbook view until
      // 2026-09-04, and it stays because a sheet that IS a table is better read
      // this way than as a picture of one.
      //
      // Not `exclusive`, because the sheet module above is: two exclusive
      // modules testing the same extension would make resolveDefaultMode's
      // "take the first" arbitrary. `claims` is how it takes the default back
      // for the one case that is genuinely its own, a narrowed reference.
      //
      // Keeps the id `xlsx`, which is a host contract rather than a name: a
      // page contributes options per module id (home's submittal page passes
      // `xlsx: { filter }` for `?col=&find=` references), and renaming it would
      // silently drop the narrowing on the floor.
      id: 'xlsx', label: 'Grid', icon: 'ph-table',
      assets: [
        'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
        'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js'
      ],
      test: (f) => ViewRegistry.isWorkbook(f.ext),
      // A `?col=&find=` reference names ROWS, and rows are what this mode can
      // narrow to. Opening the sheet render there would show the whole form
      // with the reference's whole point discarded.
      claims: (f, opts) => ViewRegistry.isWorkbook(f.ext) && !!(opts?.filter?.col && opts?.filter?.find),
      render: () => `<div data-xlsx="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-xlsx="tabs" role="tablist" class="tabs tabs-lift tabs-sm sm:tabs-md sm:[--tab-height:2.25rem] [&>.tab]:shrink-0 [&>.tab]:whitespace-nowrap hidden shrink-0 items-end px-2 pt-1.5 bg-base-200"></div>
        <div data-xlsx="stage" class="flex-1 min-h-0 relative">
          <div data-xlsx="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the workbook…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-xlsx="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-xlsx="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;

        // Same guard the pdf module carries, for the same reason: switching
        // rows in a list is faster than fetching and unzipping a workbook, so a
        // superseded render must stop rather than paint the previous file's
        // sheets over the current one. Per viewer, not per page: see _afterSeq.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          // kits/row-menu.js gives each sheet's grid its column and row menus.
          const [{ xl, sheets, size }] = await Promise.all([
            ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg)),
            window.rowMenu ? null : ViewRegistry.loadLib('kits/row-menu.js').catch(() => {}),
          ]);
          if (stale()) return;
          if (!sheets.length) return fail('That workbook has no worksheets.');

          // No sheet count: the tabs are the sheets. What the tabs cannot show
          // is whether the file carries queries, and how big it is.
          const queries = xl.powerQuery?.sections?.length || 0;
          host?.report([
            queries ? `${queries} quer${queries === 1 ? 'y' : 'ies'}` : null,
            `${window.Traffic.fmtBytes(size)}`,
          ].filter(Boolean).join('\u00a0\u00b7 '));

          msg.remove();
          const target = document.createElement('div');
          target.className = 'absolute inset-0';
          stage.replaceChildren(target);

          let table = null;
          let current = -1;
          // WHEN THE ROWS EXIST, which is not when the table is constructed.
          // Tabulator builds asynchronously, so a host calling locate() the
          // moment show() resolves asked a table with no rows in it and was
          // told the cite missed. Raced against a timeout so a build that never
          // completes cannot hang the caller instead.
          let built = Promise.resolve();
          const show = (i) => {
            const { key, s } = sheets[i];
            current = i;
            [...tabs.children].forEach((b, n) => b.classList.toggle('tab-active', n === i));
            // Formatted values: xl carries the number formats, so a date column
            // reads as dates rather than as five-digit serials and a currency
            // column reads as money.
            const rows = window.xlsxKit.sheetRows(s, xl);
            table?.destroy();
            table = null;
            if (!rows.length) {
              target.innerHTML = `<div class="p-4 text-sm text-base-content/50">${ViewRegistry.esc(s.name || key)} is empty.</div>`;
              return;
            }
            target.replaceChildren();
            try {
              const config = {
                data: rows,
                // NOT autoColumns, which builds fields from data[0] ALONE. A
                // sheet whose first row is a title in column A got a
                // one-column grid and silently dropped every other column:
                // the WaTech IT workbook drew its year header as FY2027,
                // FY2030, FY2031 because E and F were missing from row 1, and
                // the prioritization worksheet's instructions, all of which
                // live in column B, did not appear at all.
                columns: ViewRegistry.sheetFields(rows).map(field => ({
                  title: field, field,
                  headerFilter: 'input',
                  // Without a cap, layout:'fitData' sizes a column to its
                  // longest cell: one 300-character sentence in column A made
                  // the DP Addendum 5,647px wide and pushed B through M off
                  // the right edge behind a scrollbar nobody finds.
                  maxWidth: 420,
                  tooltip: true,
                })),
                layout: 'fitData',
                height: '100%',
                // Applied to every sheet, not only the one the reference
                // opened on: a column the sheet does not have is a no-op in
                // Tabulator, so this narrows wherever it means something and
                // is silent everywhere else.
                ...ViewRegistry.headerFilter(host.opts),
              };
              table = window.rowMenu?.grid
                ? window.rowMenu.grid(target, config, { noun: 'row' })
                : new Tabulator(target, config);
              built = Promise.race([
                new Promise(r => table.on('tableBuilt', r)),
                new Promise(r => setTimeout(r, 2000)),
              ]);
              ViewRegistry.showHeaderFilter(table, host.opts);
            } catch (e) {
              target.innerHTML = `<div class="p-4 text-error font-mono text-sm">Could not draw that sheet: ${ViewRegistry.esc(e.message)}</div>`;
            }
          };

          // THE GRID'S ANSWER TO THE SAME CONTRACT, at the granularity it has.
          // A cell is a Tabulator div this cannot address, so a cite lands on
          // the ROW and says so by returning the row rather than the cell. A
          // host that switched modes keeps a working cite instead of a silent
          // one, which is the whole reason both modes publish the same thing.
          const locate = async (address) => {
            if (stale() || !table) return null;
            const want = ViewRegistry.readPlace(address, sheets);
            let idx = current < 0 ? 0 : current;
            if (want.sheet) {
              const n = ViewRegistry.sheetIndex(sheets, want.sheet);
              if (n < 0) return null;
              idx = n;
            }
            if (idx !== current) show(idx);
            await built;
            if (stale()) return null;
            const here = sheets[idx].s.name || sheets[idx].key;

            let n = want.cell ? Number(/(\d+)$/.exec(want.cell)?.[1]) : 0;
            if (!n && want.text) {
              const needle = ViewRegistry.normText(want.text);
              const hit = table.getRows().find(r => Object.values(r.getData())
                .some(v => ViewRegistry.normText(v).includes(needle)));
              n = hit ? hit.getData().Row : 0;
            }
            if (!n) return { sheet: here, cell: null };
            const row = table.getRows().find(r => r.getData().Row === n);
            if (!row) return { sheet: here, cell: null };
            try { row.scrollTo(); } catch (e) { /* a table still building */ }
            const el = row.getElement();
            target.querySelectorAll('.landed').forEach(x => x.classList.remove('landed'));
            el.classList.add('landed');
            setTimeout(() => el.classList.remove('landed'), 4000);
            return { sheet: here, cell: 'A' + n, row: n };
          };

          ViewRegistry.mountSheetTabs(tabs, sheets, show);
          ViewRegistry.publishSheets(host, sheets, show, stale, locate);

          // THE FIRST SHEET IS DRAWN INSIDE THIS MOUNT, not on a frame left
          // running after it. The frame itself stays, because Tabulator sizes
          // off its container and the container has not been laid out until it
          // runs; what changed is that this function does not return until the
          // draw is done. Left unawaited, a host selecting a sheet the moment
          // show() resolved was overwritten by a frame that had not fired yet:
          // it asked for sheet 2, got sheet 0 under sheet 2's heading, and the
          // only thing keeping that from happening was the 100ms interval of
          // the poll the host used instead of awaiting.
          await new Promise(r => requestAnimationFrame(r));
          if (!stale()) show(0);
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // WHAT THE FILE IS MADE OF, which is the half the grid cannot show. The
      // grid draws the values; this draws the parts, each sheet's own
      // properties, the sources the workbook reaches outside itself, and what
      // each column holds. kits/xlsx.js has returned all of it as plain rows
      // since 2026-08-15 and nothing rendered any of it, so until 2026-09-13
      // the only way to see a pivot's source range, a hidden sheet, or a web
      // query was a browser console.
      //
      // TABULATOR SINCE 2026-10-23, after plain tables from 2026-09-13. The
      // plain tables were chosen because these views are short; they turned
      // out wide, and what a wide table needs (sort, copy, hide a column) is
      // what a grid's header menu gives. The plain table stays as the
      // fallback when Tabulator does not load. The Grid mode's two files, so
      // a workbook read in both loads them once.
      id: 'xlsx-structure', label: 'Structure', icon: 'ph-tree-structure',
      assets: [
        'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
        'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js'
      ],
      test: (f) => ViewRegistry.isWorkbook(f.ext),
      render: () => `<div data-xs="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-xs="tabs" class="hidden shrink-0 flex-wrap items-center gap-1 px-2 py-1.5 border-b border-base-300 bg-base-100"></div>
        <div data-xs="stage" class="flex-1 min-h-0 overflow-auto">
          <div data-xs="msg" class="p-6 text-sm text-base-content/50 flex items-center gap-2">
            <span class="loading loading-spinner loading-sm"></span> Opening the workbook…
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-xs="root"]');
        if (!root) return;
        const el = (k) => root.querySelector(`[data-xs="${k}"]`);
        const stage = el('stage'), msg = el('msg'), tabs = el('tabs');
        if (!stage || !msg) return;

        // The same staleness guard the grid, pdf and docx modules carry:
        // unzipping a workbook outlasts a row change in a list, and a
        // superseded render must stop rather than paint the previous file's
        // parts over the current one.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        const esc = ViewRegistry.esc;

        try {
          const { xl, sheets, size, result } = await ViewRegistry.openWorkbook(f, host, ViewRegistry.progressInto(msg));
          if (stale()) return;
          const K = window.xlsxKit;
          const queries = xl.powerQuery?.sections || [];

          // The selection kit is an ENHANCEMENT, like the title-tip kit the grid
          // loads: without it Links and Details still draw and only the
          // Overview has nothing to say. Awaiting it unguarded would mean
          // one unreachable CDN turns a readable workbook into an error pane.
          if (!window.XlsxExtract) await ViewRegistry.loadLib('kits/xlsx-extract.js').catch(() => {});
          if (stale()) return;
          const X = window.XlsxExtract || null;

          // THE NAMES CHECK, an enhancement on the same terms: whose names
          // this workbook holds, read before anything is picked to share. The
          // name lists are a fetch of about 430 KB, bounded so a slow CDN
          // costs a few seconds rather than the mode; without them the check
          // still finds addresses, comment authors and the file's properties,
          // and says so. `people` stays null only when the check itself did
          // not run, which the People tab and the roster report as unknown
          // rather than as "none found".
          if (!window.XlsxPeople) await ViewRegistry.loadLib('kits/xlsx-people.js').catch(() => {});
          if (stale()) return;
          const P = window.XlsxPeople || null;
          let people = null;
          if (P) {
            const lists = await Promise.race([
              P.loadLists().catch(() => null),
              new Promise(r => setTimeout(() => r(null), 8000)),
            ]);
            if (stale()) return;
            try { people = P.scan(result, { lists }); } catch { people = null; }
          }
          // The sheets a finding sits on, for the roster's mark. A cached
          // field belongs to its cache, which is picked on its own.
          const peopleSheets = new Set((people?.findings || [])
            .filter(f => f.sheet && !f.object && f.kind !== 'property').map(f => f.sheet));

          // THE LINKS AND THE GIST, a third enhancement on the same terms:
          // which sheets feed which, and what each sheet holds. Without it the
          // Overview still lists the sheets and the share still works; only
          // the links and each sheet's shape go unsaid.
          if (!window.XlsxMap) await ViewRegistry.loadLib('kits/xlsx-map.js').catch(() => {});
          if (stale()) return;
          const M = window.XlsxMap || null;
          let gists = [], links = [];
          if (M) { try { gists = M.gist(result); links = M.links(result); } catch { gists = []; links = []; } }
          const gistOf = (name) => gists.find(g => g.name === name) || null;

          // WHAT IS EASY TO SEND WITHOUT LOOKING, in the one warning colour.
          // People's names, a hidden sheet, and hidden rows or columns on a
          // visible one are each something an extract carries that the reader
          // may never have seen on screen. Each wears the same yellow chip,
          // says which it is in a word or an icon, and says where in a
          // title-tip, which a tap opens on a phone. Asked for 2026-10-23.
          // Yellow by name rather than the theme's `warning`, which this
          // app's theme draws as peach: the ask was for yellow, and a chip
          // that reads as a pale tan does not stand out.
          const warn = (text, tip, icon) => `<span class="inline-flex items-center gap-0.5 rounded bg-yellow-300 px-1 font-mono text-xs font-normal text-yellow-950"${
            tip ? ` data-title-tip="${esc(tip)}"` : ''}${!text && tip ? ` aria-label="${esc(tip)}"` : ''}>${
            icon ? `<i class="ph ${icon}" aria-hidden="true"></i>` : ''}${esc(text || '')}</span>`;
          const namesOn = (name) => (people?.findings || []).filter(f => f.sheet === name && !f.object && f.kind !== 'property');
          const nameWhere = (f) => P.where(f) + (f.header || f.label ? ` ${f.header || f.label}` : '');
          const namesTip = (name) => {
            const all = [...new Set(namesOn(name).flatMap(f => f.names))];
            return 'Names: ' + all.slice(0, 8).join('; ') + (all.length > 8 ? `; and ${all.length - 8} more` : '');
          };
          const hiddenCells = (g) => !g ? '' : [
            g.hiddenRows.length && `${g.hiddenRows.length === 1 ? 'row' : 'rows'} ${g.hiddenRows.slice(0, 8).join(', ')}${g.hiddenRows.length > 8 ? ', …' : ''}`,
            g.hiddenCols.length && `${g.hiddenCols.length === 1 ? 'column' : 'columns'} ${g.hiddenCols.slice(0, 8).join(', ')}${g.hiddenCols.length > 8 ? ', …' : ''}`,
          ].filter(Boolean).join(' · ');

          // Only the size: the sheets, the pivots and the rest are counted on
          // the pills that open them (DETAILS, below).
          host?.report(window.Traffic.fmtBytes(size));

          // Which sheet the Columns view profiles, and which of its rows holds
          // the headings. Both are the reader's to say rather than the kit's to
          // guess: row 1 of a form is a title band spanning A:M, so profiling
          // against it names one column and leaves the rest blank, which is
          // what the first real workbook opened here did. Held out so the
          // controls rebuild the table without re-reading the workbook.
          let pick = 0;
          let headerRow = 1;
          // ONE RENDERING OF profileColumns, owned by kits/xlsx-extract.js and
          // read here. This tab and the `columns` reading draw the same table, and
          // two spellings of it is how a column reads `Role` in one place and
          // `role` in the other. The local fallback keeps this tab working
          // when the selection kit did not load, since the profile itself is
          // the grid kit's and does not depend on it.
          const profileRows = () => {
            const s = sheets[pick]?.s;
            if (!s) return [];
            if (X) return X.profileRows(s, xl, headerRow);
            return K.profileColumns(s, xl, { headerRow: headerRow || null })
              .map(c => ({ Column: c.letter, Header: c.header, Role: c.role, Kind: c.kind }));
          };

          // EVERY TAB STAYS IN THE STRIP, including the empty ones, disabled
          // and showing a zero. The strip is what answers "does this workbook
          // have pivots at all", and a tab that hides itself when empty cannot
          // say no; it just looks like a workbook with fewer views.
          // `String Ids` is the one column of views.connections that belongs in
          // a console rather than a table: it is every shared-string index the
          // sheet touches, so one cell runs to hundreds of numbers and sets the
          // row height for the whole table. The `Strings` count beside it is
          // the fact a reader wanted.
          const sheetRows = () => K.views.connections(result)
            .map(({ 'String Ids': _ids, ...rest }) => rest);

          // The caches that actually carry rows. A workbook saved to refresh on
          // open has a definition and nothing behind it, which is a different
          // answer from "the pivot has no rows", so those caches are not
          // offered rather than offered empty.
          const caches = Object.keys(xl.pivotCaches || {})
            .filter(part => K.pivotRecords(xl, part));
          let cache = 0;
          // 500, not the kit's own 20,000: this is a table in a pane, and a
          // reader who needs every row wants the sheet the cache was built
          // from, which the Pivots tab names.
          const RECORD_ROWS = 500;
          const recordRows = () => {
            const got = caches.length ? K.pivotRecords(xl, caches[cache], { limit: RECORD_ROWS }) : null;
            return got ? got.rows : [];
          };

          // ---- EXTRACT: sheets first, related objects by explicit choice --
          // Each sheet carries its own kinds of reading. Pivots and caches
          // appear under associated sheets for orientation, but selecting a
          // sheet never silently includes an object that may hold other data.
          const survey = X ? X.catalog(result) : null;
          const SHEET_KINDS = survey ? survey.kinds.filter(k => k.scope === 'sheet') : [];
          const cellCount = (sheetName, kindId) =>
            survey.sheets.find(s => s.name === sheetName)?.counts[kindId] || 0;

          // A RECEIVING REPO'S STANDING PICK. A repo's .web-tools.json may
          // declare `receptions`: for a workbook whose sheets match, which
          // sheets to take, which to leave, and where the extract lands. The
          // receiver declares it and this tab runs it, so nothing about any
          // one workbook lives in this file. Collected across the estate the
          // way appView is, so a workbook dropped while browsing any repo
          // still meets the reception another repo declared; the current
          // repo's own config is read too, for a shell with no estate cache.
          const declared = () => {
            const seen = new Map();
            const add = (repo, cfg) => {
              for (const r of cfg?.receptions || []) {
                const k = `${repo}:${r.id || r.label || ''}`;
                if (!seen.has(k)) seen.set(k, { ...r, repo });
              }
            };
            for (const [repo, cfg] of Object.entries(window.__app?.estateConfigs || {})) add(repo, cfg);
            const b = window.Alpine?.store?.('browser');
            if (b?.repo && b.config) add(b.repo, b.config);
            return [...seen.values()];
          };
          const reception = survey ? (X.receptions(survey, declared())[0] || null) : null;

          // A workbook's own defined names, without Excel's reserved ones
          // (print areas, filter ranges), which every saved file may carry.
          const definedRows = () => (xl.definedNames || [])
            .filter(d => !String(d.name).startsWith('_xlnm.'))
            .map(d => ({
              Name: d.name,
              Scope: d.sheetId === 'global' ? 'workbook'
                : sheets.find(({ s }) => String(s.index) === String(d.sheetId))?.s.name || d.sheetId,
              'Refers to': d.reference,
            }));

          // THREE SURFACES, replacing ten peer tabs on 2026-10-23. The tabs
          // were the file's anatomy (Parts, Unmapped, Records) beside the one
          // thing a reader came to do, Extract, which sat last; nothing said
          // what any of it was for. Overview is the sheets as a list over the
          // one picked, with the share pick made where each sheet is
          // described. Links is every connection kits/xlsx-map.js finds
          // between the parts. Details keeps the kit's tables, one grid each.
          //
          // EVERY DETAIL STAYS IN THE ROW, including the empty ones, disabled.
          // The row is what answers "does this workbook have pivots at all",
          // and a pill that hides itself when empty cannot say no.
          const DETAILS = [
            { id: 'sheets', label: 'Sheets', rows: sheetRows },
            { id: 'columns', label: 'Columns', rows: profileRows, picker: 'sheets' },
            { id: 'people', label: 'People', rows: () => people ? P.rows(people) : [],
              // Unknown when the check did not run, never "none": an enabled
              // pill over an empty table would say no names, which nobody
              // established.
              n: () => people ? people.findings.length : 1,
              empty: () => people ? 'No names found.' : 'The names check did not load, so this workbook has not been checked.' },
            { id: 'sources', label: 'Connections', rows: () => K.views.sources(result) },
            { id: 'pivots', label: 'Pivots', rows: () => K.views.pivots(result) },
            { id: 'records', label: 'Records', rows: recordRows, picker: 'caches' },
            { id: 'queries', label: 'Queries', n: () => queries.length, surface: () => mSource() },
            { id: 'names', label: 'Defined names', rows: definedRows },
            { id: 'parts', label: 'File parts', rows: () => K.views.files(result) },
            { id: 'unconnected', label: 'Unmapped', rows: () => K.views.unconnected(result) },
          ];
          for (const v of DETAILS) v.count = v.n ? v.n() : v.rows().length;

          let detail = DETAILS[0];
          let seg = 'overview';
          let filter = '';

          // A cell is text, never markup: every value here came out of a file
          // somebody else wrote. Long values are cut to a line rather than
          // allowed to set the row height for the table: a defined name's
          // reference or a connection string runs past any useful width, and
          // the filter above still matches the whole value.
          const CELL_MAX = 160;
          const cell = (v) => {
            // A BLANK IS NOT AN EMPTY STRING, and the kit goes out of its way
            // to keep them apart: a text field can hold '', and a cell nobody
            // filled in is a different fact. Flattening both to nothing made a
            // pivot record of eleven blanks draw as a bare line, which reads as
            // a broken table rather than as an empty template row (measured on
            // OFM's TECM template, whose cache is one blank record over
            // HeadCounts&CostPerCredit!A7:K8).
            if (v === null) return '<span class="opacity-30">·</span>';
            const t = v == null ? '' : String(v);
            return esc(t.length > CELL_MAX ? t.slice(0, CELL_MAX - 1) + '…' : t);
          };

          const table = (rows) => {
            const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
            const keep = filter
              ? rows.filter(r => cols.some(c => String(r[c] ?? '').toLowerCase().includes(filter)))
              : rows;
            if (!keep.length) {
              return `<div class="p-6 text-sm text-base-content/50">${
                rows.length ? 'No row matches that filter.' : 'Nothing of this kind in this workbook.'}</div>`;
            }
            // THESE TABLES ARE WIDE, NOT LONG, which is the opposite of what
            // the mode's own note assumed when it chose a plain table over
            // Tabulator. Measured on a real workbook at 390px: Sheets is 3
            // rows across 15 columns and 1219px wide in a 372px pane, Parts
            // 17 rows and 1108px, Pivots 1 row and 941px. Six of the seven
            // overflow sideways; the one that does not is Records, the only
            // one with many rows.
            //
            // So the reach for a grid library would have been aimed at the
            // wrong axis: Tabulator answers row count, and this is column
            // count, which it would scroll sideways too while costing every
            // other tab an asset load. What the pane needed was the scroll
            // CONTAINED, so the table moves under a tab strip and filter that
            // stay put, rather than the whole pane sliding out from under
            // them. The house style allows a table its own overflow box for
            // exactly this.
            return `<div class="overflow-x-auto">
              <table class="table table-sm w-max min-w-full">
              <thead class="sticky top-0 bg-base-100 z-10"><tr>${
                cols.map(c => `<th class="text-left font-medium whitespace-nowrap">${esc(c)}</th>`).join('')
              }</tr></thead>
              <tbody>${keep.map(r => `<tr class="hover:bg-base-200/60">${
                cols.map(c => `<td class="align-top">${cell(r[c])}</td>`).join('')
              }</tr>`).join('')}</tbody>
            </table></div>`;
          };

          // The M a query runs is source code, so it is shown as source and
          // not squeezed into a table cell.
          const mSource = () => queries.length
            ? queries.map(q => `<section class="border-b border-base-300">
                <h3 class="px-3 py-1.5 font-mono text-xs bg-base-100 sticky top-0">${esc(q.path)}</h3>
                <pre class="px-3 py-2 text-sm overflow-x-auto whitespace-pre">${esc(q.m || '')}</pre>
              </section>`).join('')
            : `<div class="p-6 text-sm text-base-content/50">This workbook carries no Power Query source.</div>`;

          // ONE GRID AT A TIME, in Tabulator, which this mode loads as the
          // Grid mode does. The plain tables these replaced were chosen
          // because the views are wide rather than long and Tabulator was
          // judged to answer length; what a wide table needs is to sort, copy
          // and hide a column, which kits/row-menu.js's header menu gives any
          // grid built through rowMenu.grid where that is loaded. Where
          // Tabulator itself is missing, the plain table still draws.
          let grid = null;
          const dropGrid = () => { try { grid?.destroy(); } catch { /* already gone */ } grid = null; };
          const gridCell = (c) => cell(c.getValue());
          const drawGrid = (host, rows, empty) => {
            dropGrid();
            if (!rows.length) {
              host.innerHTML = `<div class="p-6 text-sm text-base-content/50">${esc(empty || 'Nothing of this kind in this workbook.')}</div>`;
              return;
            }
            if (typeof window.Tabulator !== 'function') { host.innerHTML = table(rows); return; }
            const target = document.createElement('div');
            target.className = 'absolute inset-0';
            host.replaceChildren(target);
            const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
            const config = {
              data: rows,
              columns: cols.map(c => ({ title: c, field: c, maxWidth: 420, formatter: gridCell, tooltip: true })),
              layout: 'fitData',
              height: '100%',
              // A cache field may be called "Amt. Paid", and a dot in a field
              // is a path to Tabulator unless this is off.
              nestedFieldSeparator: false,
            };
            grid = window.rowMenu?.grid ? window.rowMenu.grid(target, config, { noun: 'row' }) : new Tabulator(target, config);
            if (filter) grid.on?.('tableBuilt', () => applyFilter());
          };
          // The search box narrows whichever grid is showing, across every
          // column, as the table it replaced did.
          const applyFilter = () => {
            if (!grid?.setFilter) return;
            if (!filter) grid.clearFilter?.();
            else grid.setFilter((row) => Object.values(row).some(v => String(v ?? '').toLowerCase().includes(filter)));
          };

          // One option list, whichever thing the current view picks between. A
          // cache is named by the range it was built from, since a cache has no
          // name of its own and the part filename says nothing a reader knows.
          const options = () => detail.picker === 'caches'
            ? caches.map((part, i) => {
                const src = xl.pivotCaches[part]?.source;
                const label = src ? `${src.sheet || src.name}!${src.ref}` : part.split('/').pop();
                return `<option value="${i}"${i === cache ? ' selected' : ''}>${esc(label)}</option>`;
              })
            : sheets.map(({ key, s }, i) =>
                `<option value="${i}"${i === pick ? ' selected' : ''}>${esc(s.name || key)}</option>`);

          // What the file holds against what is drawn. A cut table that does
          // not say so reads as the whole of a small cache.
          const recordNote = () => {
            const got = caches.length ? K.pivotRecords(xl, caches[cache], { limit: RECORD_ROWS }) : null;
            if (!got?.truncated) return '';
            return `<span class="text-xs opacity-60">${got.rows.length} of ${got.total} records</span>`;
          };

          // ---- the extract surface ------------------------------------

          // A sheet owns its own set of included readings. Objects are separate
          // choices even when their pivot/source relationship points at a
          // selected sheet: a cache can hold rows from a different sheet.
          const picked = { sheets: new Map(), objects: new Set() };
          // The cap is a control rather than a constant because the honest
          // answer depends on where the extract is going: a link has a length
          // and a downloaded file does not.
          let cap = 2000;
          // The reception's pick is the opening state, not a lock: every tick
          // below still works, and what is ticked when Stage is pressed is
          // what travels.
          if (reception) {
            for (const sh of reception.pick.sheets) picked.sheets.set(sh.name, new Set(sh.kinds));
            cap = reception.cap;
          }
          // The link this surface can hand over is a URL, and a URL has a
          // length past which nothing carries it: chat clients truncate,
          // address bars refuse, and the failure is silent. 30k characters is
          // conservative against every practical limit; past it the two link
          // actions go dark and the figure line says the number, which is the
          // structural way to say "too big" without a sentence about it.
          const LINK_MAX = 30000;
          const HOSTED = 'https://mehrlander.github.io/web-tools/pages/data-view.html';

          let built = null;         // { env, json, gz, url } for the current pick
          let previewName = '';
          let buildSeq = 0;
          let buildTimer = null;

          const source = () => {
            const name = (f.name || '').split('/').pop();
            const src = { name, bytes: size };
            // A dropped or pasted workbook has bytes and a name and nothing
            // else. Saying so beats minting a repo path it never had.
            if (f.repo) { src.repo = f.repo; src.path = f.name; if (f.ref) src.ref = f.ref; }
            return src;
          };

          const envelope = () => X.extractSelected(result, {
            sheets: [...picked.sheets].map(([name, kinds]) => ({ name, kinds: [...kinds] })),
            objects: [...picked.objects], headerRow,
          }, { source: source(), maxRows: cap, catalog: survey });

          // The payload as it will travel, which is the only size worth
          // showing: a link carries the gzipped bytes, not the JSON. The codec
          // is kits/gz-payload.js's.
          const pack = async (json) => {
            if (typeof CompressionStream === 'undefined') return null;
            if (!window.GzPayload) await viewerGh().load('kits/gz-payload.js');
            return window.GzPayload.encode(json);
          };

          const kb = (n) => window.Traffic.fmtBytes(n);

          // Rebuild on a short debounce: a tick has to feel immediate, and
          // serialising every value of a large sheet does not. The checklist
          // repaints synchronously off the survey; only the figures and the
          // three actions wait for this.
          const rebuild = () => {
            const seq = ++buildSeq;
            clearTimeout(buildTimer);
            built = null;
            paintFigures();
            paintPreview();
            if (!picked.sheets.size && !picked.objects.size) return;
            buildTimer = setTimeout(async () => {
              let env, json;
              try { env = envelope(); json = JSON.stringify(env, null, 2); }
              catch (e) { if (seq === buildSeq && !stale()) paintFigures(String(e?.message || e)); return; }
              const gz = await pack(json);
              if (seq !== buildSeq || stale()) return;
              built = { env, json, gz, url: gz ? `${HOSTED}#gz=${gz}` : null };
              paintFigures();
              paintPreview();
            }, 200);
          };

          const figures = () => {
            if (!picked.sheets.size && !picked.objects.size) return '';
            if (!built) return '…';
            const rows = built.env.items.reduce((n, i) => n + (i.rows || 0), 0);
            // A row count only where an item is a table: the cells reading is
            // one object per sheet, and "0 rows" beside eight of them reads
            // as an empty extract.
            const tabular = built.env.items.some(i => i.rows != null);
            const bits = [
              `${built.env.items.length} item${built.env.items.length === 1 ? '' : 's'}`,
              tabular ? `${rows} row${rows === 1 ? '' : 's'}` : null,
              kb(new TextEncoder().encode(built.json).length),
            ];
            // The link's own length, and only when there is one: a page with
            // no CompressionStream has a download and no link at all, and a
            // figure about a link it cannot mint would be a fiction.
            if (built.url) bits.push(`link ${kb(built.url.length)}`);
            return bits.filter(Boolean).join('\u00a0\u00b7 ');
          };

          const paintFigures = (err) => {
            const fig = stage.querySelector('[data-xs="ex-fig"]');
            if (fig) fig.textContent = err || figures();
            // A pick can be non-empty and still produce nothing if the model
            // has no serializable rows for the selected object.
            // The figure line says "0 items" rather than going blank, and the
            // actions stay dark, since an envelope of nothing is not something
            // to hand over.
            const any = !!built?.env.items.length;
            const linkable = any && !!built.url && built.url.length <= LINK_MAX;
            // A SHEET THE RECEIVER NAMED `never` STOPS THE HANDOVER, and the
            // button says which rather than going quietly grey: a disabled
            // control with no reason is the thing a reader argues with.
            // Save, Link and Open stay live, since those hand the extract to
            // the reader rather than to the repo, and the rule is about what
            // lands there.
            const breach = breached();
            const b = stage.querySelector('[data-xs="ex-stage"]');
            if (b) {
              b.disabled = !any || !!breach.length;
              b.classList.toggle('btn-error', !!breach.length);
              b.classList.toggle('btn-primary', !breach.length);
              b.innerHTML = breach.length
                ? `<i class="ph ph-prohibit"></i> ${esc(breach.join(', '))}: never`
                : `<i class="ph ph-stack"></i> Stage for ${esc(stageRepo)}`;
            }
            for (const [k, on] of [['ex-save', any], ['ex-copy', linkable], ['ex-open', linkable]]) {
              const el = stage.querySelector(`[data-xs="${k}"]`);
              if (el) el.disabled = !on;
            }
          };

          // This is the same string sent through Save and compressed into the
          // link. The item selector displays its content verbatim, so a reader
          // can inspect one chosen reading without scrolling the whole payload.
          const paintPreview = () => {
            const selector = stage.querySelector('[data-xs="ex-preview-pick"]');
            const pre = stage.querySelector('[data-xs="ex-preview-json"]');
            if (!selector || !pre) return;
            selector.replaceChildren(new Option('Full export', ''));
            for (const item of built?.env.items || []) selector.add(new Option(item.name, item.name));
            selector.value = [...selector.options].some(o => o.value === previewName) ? previewName : '';
            if (built) previewName = selector.value;
            pre.textContent = !built ? 'Select a sheet or object to preview its JSON.'
              : selector.value ? built.env.items.find(i => i.name === selector.value)?.content || ''
                : built.json;
          };

          const lit = (sheetName, kindId) =>
            !!picked.sheets.get(sheetName)?.has(kindId) && cellCount(sheetName, kindId) > 0;

          // Each leaf carries its own label and row count. The number names a
          // cut when the row cap is lower than the source count.
          const cellLabel = (kind, n) => {
            const kept = cap != null && n > cap ? `${cap} of ${n}` : String(n);
            return `<span class="min-w-0 whitespace-normal leading-tight">${esc(kind.label)}</span>
                    <span class="font-mono text-xs leading-tight ml-auto ${n ? 'opacity-70' : 'opacity-30'}">${kept}</span>`;
          };

          const ON = 'bg-primary/10 text-primary border-primary';
          const OFF = 'btn-ghost border border-base-300';
          const GRID = `display:grid;gap:0.25rem;`
            + `grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))`;

          const cellBtn = (sheetName, kind) => {
            const n = cellCount(sheetName, kind.id);
            const on = lit(sheetName, kind.id);
            return `<button type="button" data-ex-cell="${esc(kind.id)}" data-ex-sheet="${esc(sheetName)}"
                      aria-pressed="${on}"
                      class="btn btn-xs h-auto min-h-0 flex-wrap items-baseline justify-start gap-x-2 gap-y-0 px-2 py-1 text-left border ${on ? ON : OFF}"
                      ${n ? '' : 'disabled'}>${cellLabel(kind, n)}</button>`;
          };

          // THE ROW ANSWERS INCLUSION, NOT COMPLETENESS, and the difference
          // was a live misreading rather than a nicety. The state used to
          // compare selected readings against available ones, so a pick of one
          // reading drew the half-filled box on every sheet it took: eleven
          // rows reading "partly", none reading "in". The readings sit
          // directly below and say which; the row says whether this sheet is
          // in the extract at all, which is the question asked of it.
          const sheetIn = (sh) => !!picked.sheets.get(sh.name)?.size;
          const sheetNever = (name) => !!reception?.never?.includes(name);

          const sheetBand = (sh) => `<button type="button" data-ex-sheetrow="${esc(sh.name)}"
                    class="flex w-full items-center gap-2 rounded bg-base-200/70 px-2 py-1.5 text-left text-sm ${
                      sheetIn(sh) ? (sheetNever(sh.name) ? 'text-error' : 'text-primary') : ''}"
                    aria-pressed="${sheetIn(sh)}" ${SHEET_KINDS.some(k => sh.counts[k.id]) ? '' : 'disabled'}>
              <i class="ph ${sheetIn(sh) ? 'ph-check-square' : 'ph-square'}"></i>
              <span class="min-w-0 break-words font-medium">${esc(sh.name)}</span>
              ${sh.visibility && sh.visibility !== 'visible'
                ? `<span class="font-mono text-xs opacity-50">${esc(sh.visibility)}</span>` : ''}
              ${sheetNever(sh.name) ? `<span class="font-mono text-xs text-error">never</span>` : ''}
            </button>`;

          const objectBtn = (o) => {
            const on = picked.objects.has(o.id);
            const label = { pivots: 'Pivot table', records: 'Pivot records',
              sources: 'Connection', queries: 'Power Query' }[o.kind] || o.kind;
            const kept = cap != null && o.count > cap ? `${cap} of ${o.count}` : String(o.count);
            return `<button type="button" data-ex-object="${esc(o.id)}" aria-pressed="${on}"
                      class="btn btn-xs h-auto min-h-0 flex-wrap items-start justify-start gap-x-2 gap-y-0 px-2 py-1 text-left border ${on ? ON : OFF}">
                <i class="ph ${on ? 'ph-check-square' : 'ph-square'}" aria-hidden="true"></i>
                <span class="min-w-0 break-words">${esc(label)}: ${esc(o.label)}</span>
                <span class="ml-auto font-mono text-xs opacity-60">${esc(kept)}</span>
              </button>`;
          };

          const objectGroup = (objects, heading) => !objects.length ? '' : `
            <div class="pl-5 pt-2">
              <div class="pb-1 text-xs font-medium text-base-content/60">${esc(heading)}</div>
              <div style="${GRID}">${objects.map(objectBtn).join('')}</div>
            </div>`;

          // The reception, stated where the pick is made: what it is, whose it
          // is, where the extract will land, and what it leaves behind. The
          // privacy line is not decoration: the reason a whole workbook can be
          // dropped here is that only the extract travels.
          // THE ROSTER: every sheet, on one of two lines, by name. The
          // checklist below already carries this, spread over one section per
          // sheet; on an eleven-sheet workbook that is a scroll rather than an
          // answer, and the question ("is Cash in this?") deserves a glance.
          // Names rather than counts, because a count cannot be checked
          // against the sheet you are actually worried about.
          const rosterLine = (label, marks, tone) => `
            <div class="flex min-w-0 gap-2 leading-snug">
              <span class="w-12 shrink-0 font-mono text-xs uppercase opacity-50">${label}</span>
              <span class="min-w-0 font-mono text-xs ${tone}">${
                marks.length ? marks.join('\u00a0· ') : '\u2014'}</span>
            </div>`;

          // The names in breach right now, which is a live question: `never`
          // is a standing list and the pick changes with every tick.
          const breached = () => survey
            ? survey.sheets.filter(sh => sheetIn(sh) && sheetNever(sh.name)).map(sh => sh.name)
            : [];

          const rosterSurface = () => {
            // ONE NAME IS MARKED, NOT THE LINE. Colouring the whole `in` line
            // on a breach paints every innocent sheet in the alarm colour and
            // buries the one that is actually wrong, which is the opposite of
            // what the roster is for.
            const mark = (sh) => {
              const bad = sheetIn(sh) && sheetNever(sh.name);
              const hidden = sh.visibility && sh.visibility !== 'visible';
              const cells = hidden ? '' : hiddenCells(gistOf(sh.name));
              const tags = [
                hidden ? warn('hidden', 'Hidden in Excel; left out unless ticked') : '',
                cells ? warn('hidden cells', `Hidden ${cells}; the sheet's readings carry them`) : '',
                sheetNever(sh.name) ? '<span class="text-error">never</span>' : '',
                peopleSheets.has(sh.name) ? warn('names', namesTip(sh.name)) : '',
              ].filter(Boolean).join(' ');
              return `<span class="${bad ? 'text-error font-medium' : ''}">${esc(sh.name)}${tags ? ` ${tags}` : ''}</span>`;
            };
            const breach = breached().length;
            // WHOSE NAMES THE PICK CARRIES, each name once and where it sits
            // in its title-tip, re-read on every tick. The question is whose
            // names would travel, which a list of places answers only after a
            // tap on each. Only findings the picked readings would put in the
            // extract: a sheet ticked for styles alone carries no names, and
            // the file's own properties never travel in an extract. `?` when
            // the check did not run, so silence here always means "checked,
            // none".
            const carried = people ? P.carried(people, picked) : null;
            const at = new Map();
            for (const c of carried || []) for (const n of c.names) at.set(n, [...(at.get(n) || []), nameWhere(c)]);
            const shown = [...at].slice(0, 12);
            const names = !carried ? ['?'] : [
              ...shown.map(([n, where]) => warn(n, where.join(' · '))),
              at.size > shown.length ? `<span class="opacity-60">and ${at.size - shown.length} more in Details, People</span>` : '',
            ].filter(Boolean);
            return `<div data-xs="ex-roster" class="rounded border ${
              breach ? 'border-error' : 'border-base-300'} bg-base-100 p-2">
              ${rosterLine('in', survey.sheets.filter(sheetIn).map(mark), '')}
              ${rosterLine('out', survey.sheets.filter(sh => !sheetIn(sh)).map(mark), 'opacity-60')}
              ${rosterLine('names', names, carried?.length ? '' : 'opacity-60')}
            </div>`;
          };

          const stageRepo = reception ? String(reception.reception.repo || '').split('/').pop() : '';

          const receptionBand = () => {
            const r = reception.reception;
            const t = X.receptionTarget(r, source(), null, picked.sheets.size === 1 ? [...picked.sheets.keys()][0] : '');
            const dest = [r.repo, t.dest].filter(Boolean).join(':');
            // No sentence about what is left behind or what Send carries:
            // the unticked sheets below say the first, and the stage says
            // the second when it opens holding the extract alone.
            return `<div data-xs="ex-reception" class="rounded border border-primary/40 bg-primary/10 p-2 text-sm">
              <div class="flex flex-wrap items-center gap-2">
                <i class="ph ph-tray-arrow-down text-primary" aria-hidden="true"></i>
                <span class="font-medium">${esc(r.label || r.id || 'Reception')}</span>
                <span class="font-mono text-xs opacity-70">${esc(r.repo)}</span>
                <button data-xs="ex-stage" class="btn btn-xs btn-primary ml-auto" disabled>
                  <i class="ph ph-stack"></i> Stage for ${esc(stageRepo)}</button>
              </div>
              <div class="pt-1 font-mono text-xs opacity-70">→ ${esc(dest)}/${esc(t.file)}</div>
            </div>`;
          };

          // ---- the overview: the sheets as a list over the one picked --------
          //
          // A LIST OVER A DETAIL, not a stack of cards. The first comparison a
          // reader makes is between sheets (which is the table, which is the
          // cover, which feeds which), so the sheets sit in one table whose
          // rows share columns, capped near 40% of the pane; the one picked is
          // described in full below it, and the share pick for a sheet is made
          // there, beside what it holds and where its names are. No horizontal
          // strip: this reading sits inside the reader's own swipe deck, and a
          // second sideways gesture inside it would fight the first.

          // What a sheet holds, in its own words: a table's headings, a
          // form's first labels.
          const holds = (g) => !g ? '' : g.shape === 'table' ? g.header.map(h => h.label).join(' · ')
            : g.shape === 'form' ? g.labels.join(' · ') : '';

          // A link touches a sheet from one side. A sheet reads what is
          // upstream of anything on it (a pivot on Summary reads Ledger, so
          // Summary does) and feeds what is downstream of anything on it.
          const readsOf = (name) => links.filter(l => l.to.sheet === name && l.from.sheet !== name);
          const feedsOf = (name) => links.filter(l => l.from.sheet === name && l.to.sheet !== name);

          let sel = { kind: 'sheet', id: (gists.find(g => g.rows) || {}).name || survey?.sheets[0]?.name || '' };
          let showJson = false;

          const OBJECT_KIND = { pivots: 'pivot', records: 'pivot records', sources: 'connection', queries: 'query' };
          // A query object is one M file, named for the file (`Section1.m`);
          // the queries inside it are what a reader knows, so they name it.
          const allQueries = M ? M.queries(result) : [];
          const queriesIn = (o) => o.kind === 'queries'
            ? allQueries.filter(q => q.section === queries[o.index]?.path) : [];
          const objectName = (o) => queriesIn(o).map(q => q.name).join(', ') || o.label;

          // A ticked sheet takes the reading its destination wants: the
          // reception's where one is declared, else the values. Until
          // 2026-10-23 a tick took every reading the sheet had, which on an
          // 800-row sheet was 1.5 MB and a link too long to mint; the other
          // readings are a tap away in the sheet's detail.
          const defaultKinds = (sh) => {
            const have = SHEET_KINDS.filter(k => sh.counts[k.id]).map(k => k.id);
            const want = reception ? (reception.reception.readings || ['cells']) : ['values'];
            const kinds = want.filter(k => have.includes(k));
            return new Set(kinds.length ? kinds : have.slice(0, 1));
          };

          const includeBtn = (attr, value, on, label, bad) => `<button type="button" ${attr}="${esc(value)}" data-ov-icon
              aria-pressed="${on}" aria-label="${esc(label)}"
              class="btn btn-ghost btn-xs btn-square ${on ? (bad ? 'text-error' : 'text-primary') : ''}">
              <i class="ph ${on ? 'ph-check-square' : 'ph-square'} text-base"></i></button>`;

          const linkMark = (name) => {
            const r = readsOf(name).length, f = feedsOf(name).length;
            if (!r && !f) return '';
            return `<span class="inline-flex items-center gap-1" data-title-tip="Reads from ${r} · feeds ${f}">${
              r ? `<i class="ph ph-arrow-down-right"></i>${r}` : ''}${f ? `<i class="ph ph-arrow-up-right"></i>${f}` : ''}</span>`;
          };

          const rowClass = (on) => `cursor-pointer ${on ? 'bg-base-200' : 'hover:bg-base-200/60'}`;

          const sheetRow = (sh) => {
            const g = gistOf(sh.name);
            const hidden = sh.visibility && sh.visibility !== 'visible';
            const bad = sheetIn(sh) && sheetNever(sh.name);
            return `<tr data-ov-row="sheet" data-ov-id="${esc(sh.name)}" class="${rowClass(sel.kind === 'sheet' && sel.id === sh.name)}">
              <td class="w-0 px-1 py-0.5">${SHEET_KINDS.some(k => sh.counts[k.id])
                ? includeBtn('data-ex-sheetrow', sh.name, sheetIn(sh), `Share ${sh.name}`, bad) : ''}</td>
              <td class="whitespace-nowrap font-medium ${bad ? 'text-error' : ''}">${esc(sh.name)}${
                hidden ? ` ${warn('hidden', 'Hidden in Excel; left out unless ticked', 'ph-eye-slash')}` : ''}${
                !hidden && hiddenCells(g) ? ` ${warn('', `Hidden ${hiddenCells(g)}; the sheet's readings carry them`, 'ph-eye-slash')}` : ''}${
                sheetNever(sh.name) ? ` <span class="font-mono text-xs font-normal text-error">never</span>` : ''}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${g ? esc(g.rows ? `${g.shape} ${g.rows.toLocaleString()} × ${g.cols}` : 'empty') : ''}</td>
              <td class="hidden w-full max-w-0 truncate opacity-80 sm:table-cell">${esc(holds(g))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${linkMark(sh.name)}</td>
              <td class="w-0 pr-2">${peopleSheets.has(sh.name) ? warn('', namesTip(sh.name), 'ph-user-focus') : ''}</td>
            </tr>`;
          };

          const objectRow = (o) => `<tr data-ov-row="object" data-ov-id="${esc(o.id)}" class="${rowClass(sel.kind === 'object' && sel.id === o.id)}">
              <td class="w-0 px-1 py-0.5">${includeBtn('data-ex-object', o.id, picked.objects.has(o.id), `Share ${o.label}`)}</td>
              <td class="whitespace-nowrap">${esc(objectName(o))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${esc(queriesIn(o).length > 1 ? 'queries' : OBJECT_KIND[o.kind] || o.kind)}</td>
              <td class="hidden w-full max-w-0 truncate opacity-80 sm:table-cell">${esc([o.sheet ? `on ${o.sheet}` : '', o.detail].filter(Boolean).join(' · '))}</td>
              <td class="whitespace-nowrap font-mono text-xs opacity-60">${o.count > 1 ? esc(o.count.toLocaleString()) : ''}</td>
              <td></td>
            </tr>`;

          const listSurface = () => `<table class="table table-sm w-full"><tbody>${
              survey.sheets.map(sheetRow).join('')}${survey.objects.length
              ? `<tr><td colspan="6" class="pt-3 pb-1 font-mono text-xs uppercase opacity-50">Objects</td></tr>${survey.objects.map(objectRow).join('')}`
              : ''}</tbody></table>`;

          // ---- the detail of the one picked ----

          const nodeLabel = (n) => n.type === 'sheet' ? n.name : `${n.type} ${n.name}`;
          // A sheet, or a thing on one, is a way to that sheet; anything
          // outside the workbook is only named.
          const goto = (n) => (n.type === 'sheet' || n.sheet)
            ? `<button type="button" data-ov-goto="${esc(n.sheet || n.name)}" class="link font-medium decoration-base-content/30 underline-offset-2">${esc(nodeLabel(n))}</button>${
              n.type !== 'sheet' ? `<span class="opacity-60"> on ${esc(n.sheet)}</span>` : ''}`
            : `<span class="font-medium break-all">${esc(nodeLabel(n))}</span>`;

          const plural = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many || one + 's'}`;
          const linkWhat = (l, side) => {
            const cells = l.cells.length ? `: ${l.cells.join(', ')}${l.count > l.cells.length ? ', …' : ''}` : '';
            switch (l.kind) {
              case 'formula': return `formulas in ${plural(l.count, 'cell')}${cells}`;
              case 'validation': return `dropdown list${l.cells.length ? ` at ${l.cells.join(', ')}` : ''}`;
              case 'chart': return side === 'reads' ? `drawn in ${nodeLabel(l.to)}` : 'draws its ranges';
              case 'pivot': return (side === 'reads' ? `source of ${nodeLabel(l.to)}` : `built from ${l.detail}`)
                + (l.count != null ? ` · ${plural(l.count, 'record')}` : '');
              case 'load': return `loads ${nodeLabel(l.to)}`;
              case 'source': return side === 'feeds' ? `reads ${nodeLabel(l.from)}` : `feeds ${nodeLabel(l.to)}`;
              default: return l.kind;
            }
          };
          const linkList = (ls, side) => !ls.length ? '' : `<ul class="space-y-1">${ls.map(l => `<li class="min-w-0">${
              goto(side === 'reads' ? l.from : l.to)}<span class="opacity-70"> · ${esc(linkWhat(l, side))}</span>${
              l.via?.length ? `<span class="font-mono text-xs opacity-50"> via ${esc(l.via.join(', '))}</span>` : ''}</li>`).join('')}</ul>`;

          const dlRow = (label, body) => body
            ? `<dt class="pt-0.5 font-mono text-xs uppercase opacity-50">${esc(label)}</dt><dd class="min-w-0">${body}</dd>` : '';

          // The top of a sheet as the grid draws it: formatted values, the
          // first rows only, so a reader sees what the headings sit over.
          const PREVIEW_ROWS = 8;
          const preview = (rows) => {
            if (!rows.length) return '';
            const cols = ViewRegistry.sheetFields(rows);
            return `<div class="pt-3">
                <div class="pb-1 font-mono text-xs uppercase opacity-50">First rows</div>
                <div class="overflow-x-auto rounded border border-base-300">
                  <table class="table table-sm w-max min-w-full">
                    <thead><tr>${cols.map(c => `<th class="font-mono font-normal">${esc(c)}</th>`).join('')}</tr></thead>
                    <tbody>${rows.map(r => `<tr>${cols.map(c => `<td class="whitespace-nowrap">${cell(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>
                  </table>
                </div>
              </div>`;
          };

          const sheetDetail = (name) => {
            const sh = survey.sheets.find(s => s.name === name);
            if (!sh) return '';
            const g = gistOf(name);
            const s = sheets.find(x => (x.s.name || x.key) === name)?.s;
            const hidden = sh.visibility && sh.visibility !== 'visible';
            const facts = g ? [
              g.formulas && plural(g.formulas, 'formula'),
              g.comments && plural(g.comments, 'comment'),
              g.validations && plural(g.validations, 'input rule'),
              g.merges && plural(g.merges, 'merged range'),
              ...g.tables.map(t => `table ${t}`),
              ...g.pivots.map(p => `pivot ${p}`),
              ...g.charts.map(c => `chart ${c}`),
              ...g.named.map(n => `name ${n}`),
            ].filter(Boolean) : [];
            const heads = g?.shape === 'table'
              ? `<div class="flex flex-wrap gap-x-3 gap-y-1">${g.header.map(h =>
                  `<span class="whitespace-nowrap"><span class="font-mono text-xs opacity-50">${esc(h.col)}</span> ${esc(h.label)}</span>`).join('')}</div>`
              : g?.labels.length ? esc(g.labels.join(' · ')) : '';
            // Where this sheet names people, and which reading carries each:
            // a comment's author travels only with Comments.
            const found = (people?.findings || []).filter(f => f.sheet === name && !f.object && f.kind !== 'property');
            const names = !people ? '<span class="opacity-60">not checked</span>' : !found.length ? '' : `<ul class="space-y-1">${
              found.map(f => `<li>${warn(nameWhere(f), '', 'ph-user-focus')}${
                f.names.length ? `<span class="opacity-70"> ${esc(f.names.slice(0, 5).join('; '))}${
                  f.names.length > 5 ? ` and ${f.names.length - 5} more` : ''}${
                  f.kind === 'column' ? ` · in ${plural(f.count, 'cell')}` : ''}</span>` : ''}${
                ['author', 'comment', 'validation'].includes(f.kind) ? `<span class="font-mono text-xs opacity-50"> shared only with ${f.kind === 'validation' ? 'Validations' : 'Comments'}</span>` : ''}</li>`).join('')}</ul>`;
            // Out of sight in Excel, and in the extract all the same.
            const cells = hiddenCells(g);
            const hiddenNote = hidden ? `${warn('hidden sheet', '', 'ph-eye-slash')}<span class="opacity-70"> left out unless ticked</span>`
              : cells ? `${warn(cells, '', 'ph-eye-slash')}<span class="opacity-70"> carried by the readings below</span>` : '';
            const share = SHEET_KINDS.some(k => sh.counts[k.id])
              ? `<div style="${GRID}">${SHEET_KINDS.map(k => cellBtn(name, k)).join('')}</div>${
                  objectGroup(survey.objects.filter(o => o.sheet === name), 'Related objects')}`
              : '';
            let rows = [];
            if (s) { try { rows = K.sheetRows({ ...s, rows: (s.rows || []).slice(0, PREVIEW_ROWS) }, xl); } catch { rows = []; } }
            return `<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3">
                <h3 class="font-semibold">${esc(name)}</h3>
                ${hidden ? `<span class="font-mono text-xs opacity-60">${esc(sh.visibility)}</span>` : ''}
                ${g?.rows ? `<span class="font-mono text-xs opacity-60">${esc(g.shape)} · ${plural(g.rows, 'row')} × ${plural(g.cols, 'column')}</span>` : ''}
              </div>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5">
                ${dlRow(g?.shape === 'table' ? 'Columns' : 'Labels', heads)}
                ${dlRow('Holds', facts.length ? esc(facts.join(' · ')) : '')}
                ${dlRow('Reads', linkList(readsOf(name), 'reads'))}
                ${dlRow('Feeds', linkList(feedsOf(name), 'feeds'))}
                ${dlRow('Hidden', hiddenNote)}
                ${dlRow('Names', names)}
                ${dlRow('Share', share)}
              </dl>
              ${preview(rows)}`;
          };

          // A pivot, its cached rows, a connection or a query: the kit's own
          // row for it, what it is linked to, and its share toggle.
          const objectDetail = (id) => {
            const o = survey.objects.find(x => x.id === id);
            if (!o) return '';
            const facts = (r) => Object.entries(r || {})
              .filter(([k, v]) => k !== 'Part' && v !== '' && v != null)
              .map(([k, v]) => dlRow(k, esc(String(v)))).join('');
            let body = '', extra = '';
            if (o.kind === 'pivots') body = facts(K.views.pivots(result)[o.index]);
            if (o.kind === 'sources') body = facts(K.views.sources(result)[o.index]);
            if (o.kind === 'records') {
              const got = K.pivotRecords(xl, o.id.slice('records:'.length), { limit: PREVIEW_ROWS });
              body = dlRow('Source', esc(o.label)) + dlRow('Records', esc(String(o.count)));
              extra = preview(got?.rows || []);
            }
            const members = queriesIn(o);
            if (o.kind === 'queries') {
              // Each query's own M under its name; the whole file where the
              // links kit did not load to split it.
              extra = (members.length ? members : [{ name: '', m: queries[o.index]?.m || '' }]).map(q =>
                `<div class="pt-3">${q.name ? `<div class="pb-1 font-mono text-xs uppercase opacity-50">${esc(q.name)}</div>` : ''}
                  <pre class="overflow-x-auto whitespace-pre rounded border border-base-300 p-3 text-sm">${esc(q.m)}</pre></div>`).join('');
            }
            const name = objectName(o);
            const touching = links.filter(l => [l.from, l.to].some(n =>
              (o.kind === 'pivots' && n.type === 'pivot' && n.name === o.label) ||
              (o.kind === 'queries' && n.type === 'query' && members.some(q => q.name === n.name)) ||
              (o.kind === 'sources' && n.type === 'connection' && n.name === o.label)));
            const linked = !touching.length ? '' : `<ul class="space-y-1">${touching.map(l =>
              `<li class="min-w-0">${esc(M.phrase(l))}</li>`).join('')}</ul>`;
            return `<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-3">
                <h3 class="font-semibold">${esc(name)}</h3>
                <span class="font-mono text-xs opacity-60">${esc(members.length > 1 ? 'queries' : OBJECT_KIND[o.kind] || o.kind)}</span>
              </div>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5">
                ${body}
                ${dlRow('Links', linked)}
                ${dlRow('Share', `<div style="${GRID}">${objectBtn(o)}</div>`)}
              </dl>
              ${extra}`;
          };

          const detailBody = () => sel.kind === 'object' ? objectDetail(sel.id) : sheetDetail(sel.id);

          // ONE READING ACROSS EVERY TICKED SHEET. The detail picks readings
          // for one sheet; this row picks a reading for all of them, which is
          // the usual share (the raw values of three sheets) in one tap rather
          // than three. A pill is on when every ticked sheet that has the
          // reading takes it, dashed when some do; a tap turns it on for all
          // or, when on, off for all. A sheet left with no reading leaves the
          // pick, as it does from its own detail.
          const kindState = (kindId) => {
            const has = survey.sheets.filter(sh => sheetIn(sh) && sh.counts[kindId]);
            const taking = has.filter(sh => picked.sheets.get(sh.name).has(kindId)).length;
            return { has, all: has.length > 0 && taking === has.length, some: taking > 0 && taking < has.length };
          };
          const readingsRow = () => `<div data-xs="ov-kinds" class="flex items-center gap-1 overflow-x-auto">
              <span class="shrink-0 pr-1 font-mono text-xs uppercase opacity-50">Every ticked sheet</span>
              ${SHEET_KINDS.map(k => {
                const st = kindState(k.id);
                return `<button type="button" data-ov-kind="${esc(k.id)}" aria-pressed="${st.all}"
                    class="btn btn-xs shrink-0 border ${st.all ? ON : st.some ? 'border-dashed border-primary text-primary btn-ghost' : OFF}"
                    ${st.has.length ? '' : 'disabled'}>${esc(k.label)}</button>`;
              }).join('')}
            </div>`;

          const overviewSurface = () => {
            if (!X) {
              return `<div class="p-6 text-sm text-base-content/50">The selection kit did not load, so nothing can be picked here. Links and Details still read.</div>`;
            }
            const caps = [[500, '500 rows'], [2000, '2,000 rows'], [20000, '20,000 rows'], [null, 'all parsed rows']];
            return `<div data-xs="ex" class="flex h-full min-h-0 flex-col">
              <div class="shrink-0 space-y-2 border-b border-base-300 bg-base-100 p-2">
                ${reception ? receptionBand() : ''}
                ${rosterSurface()}
                <div class="flex flex-wrap items-center gap-2">
                  <span data-xs="ex-fig" class="font-mono text-xs opacity-70 basis-full sm:basis-auto">${figures()}</span>
                  <select data-xs="ex-cap" class="select select-xs select-bordered w-auto" aria-label="Rows per reading">
                    ${caps.map(([v, l]) => `<option value="${v == null ? '' : v}"${
                      (v == null ? cap == null : cap === v) ? ' selected' : ''}>${l}</option>`).join('')}
                  </select>
                  <button data-xs="ex-copy" class="btn btn-xs" disabled><i class="ph ph-link"></i> Link</button>
                  <button data-xs="ex-save" class="btn btn-xs" aria-label="Save" data-title-tip="Download the extract as JSON" disabled><i class="ph ph-download-simple"></i><span class="hidden sm:inline"> Save</span></button>
                  <button data-xs="ex-open" class="btn btn-xs" aria-label="Open" data-title-tip="Open the link in a new tab" disabled><i class="ph ph-arrow-square-out"></i><span class="hidden sm:inline"> Open</span></button>
                  <button data-xs="ov-json" class="btn btn-xs btn-ghost" aria-label="JSON" data-title-tip="Show the JSON as it travels" aria-pressed="false"><i class="ph ph-brackets-curly"></i><span class="hidden sm:inline"> JSON</span></button>
                </div>
                ${readingsRow()}
              </div>
              <div data-xs="ov-list" tabindex="0" class="max-h-[40%] shrink-0 overflow-auto border-b border-base-300 bg-base-100 outline-none">${listSurface()}</div>
              <div data-xs="ov-pane" class="min-h-0 flex-1 overflow-auto bg-base-100">
                <div data-xs="ov-detail" class="p-3 text-sm">${detailBody()}</div>
                <div data-xs="ov-json-box" class="hidden min-w-0">
                  <div class="flex flex-wrap items-center gap-2 border-b border-base-300 px-2 py-1.5">
                    <span class="text-sm font-medium">Serialized JSON preview</span>
                    <select data-xs="ex-preview-pick" class="select select-xs select-bordered ml-auto max-w-full" aria-label="Preview item">
                      <option value="">Full export</option>
                    </select>
                  </div>
                  <pre data-xs="ex-preview-json" class="overflow-auto whitespace-pre p-3 font-mono text-xs">Select a sheet or object to preview its JSON.</pre>
                </div>
              </div>
            </div>`;
          };

          // Repaint in place. The list is redrawn whole, keeping its scroll:
          // a row carries the tick, the never mark and the selection, and one
          // rule drawing all three cannot drift from the first draw. The
          // detail's buttons are patched, so a reader's scroll there holds.
          const repaintExtract = () => {
            const box = stage.querySelector('[data-xs="ex"]');
            if (!box) return;
            const mark = (el, on) => {
              for (const c of ON.split(' ')) el.classList.toggle(c, on);
              for (const c of OFF.split(' ')) el.classList.toggle(c, !on);
            };
            const list = box.querySelector('[data-xs="ov-list"]');
            if (list) { const top = list.scrollTop; list.innerHTML = listSurface(); list.scrollTop = top; }
            const roster = box.querySelector('[data-xs="ex-roster"]');
            if (roster) roster.outerHTML = rosterSurface();
            const kinds = box.querySelector('[data-xs="ov-kinds"]');
            if (kinds) { const left = kinds.scrollLeft; kinds.outerHTML = readingsRow(); box.querySelector('[data-xs="ov-kinds"]').scrollLeft = left; }
            for (const b of box.querySelectorAll('[data-ex-cell]')) {
              const sheetName = b.dataset.exSheet;
              const kind = survey.kinds.find(k => k.id === b.dataset.exCell);
              mark(b, lit(sheetName, kind.id));
              b.setAttribute('aria-pressed', String(lit(sheetName, kind.id)));
              b.innerHTML = cellLabel(kind, cellCount(sheetName, kind.id));
            }
            for (const b of box.querySelectorAll('[data-xs="ov-detail"] [data-ex-object]')) {
              const on = picked.objects.has(b.dataset.exObject);
              mark(b, on);
              b.setAttribute('aria-pressed', String(on));
              const i = b.querySelector('i');
              if (i) i.className = 'ph ' + (on ? 'ph-check-square' : 'ph-square');
              const o = survey.objects.find(o => o.id === b.dataset.exObject);
              const count = b.querySelector('span:last-child');
              if (count && o) count.textContent = cap != null && o.count > cap ? `${cap} of ${o.count}` : String(o.count);
            }
            rebuild();
          };

          const wireExtract = () => {
            const box = stage.querySelector('[data-xs="ex"]');
            if (!box) return;
            const list = box.querySelector('[data-xs="ov-list"]');
            const pane = box.querySelector('[data-xs="ov-pane"]');

            const toggleJson = (force) => {
              showJson = force ?? !showJson;
              box.querySelector('[data-xs="ov-detail"]').classList.toggle('hidden', showJson);
              box.querySelector('[data-xs="ov-json-box"]').classList.toggle('hidden', !showJson);
              const b = box.querySelector('[data-xs="ov-json"]');
              b.classList.toggle('btn-active', showJson);
              b.setAttribute('aria-pressed', String(showJson));
            };

            // A pick in the list, a link to a sheet, or an arrow key: the
            // detail follows and the row stays in view.
            const select = (kind, id) => {
              sel = { kind, id };
              if (showJson) toggleJson(false);
              box.querySelector('[data-xs="ov-detail"]').innerHTML = detailBody();
              pane.scrollTop = 0;
              for (const tr of list.querySelectorAll('[data-ov-row]')) {
                const on = tr.dataset.ovRow === kind && tr.dataset.ovId === id;
                tr.className = rowClass(on);
                if (on) tr.scrollIntoView({ block: 'nearest' });
              }
            };

            list.addEventListener('keydown', (e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              const rows = [...list.querySelectorAll('[data-ov-row]')];
              const at = rows.findIndex(tr => tr.dataset.ovRow === sel.kind && tr.dataset.ovId === sel.id);
              const next = rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))];
              if (!next) return;
              e.preventDefault();
              select(next.dataset.ovRow, next.dataset.ovId);
            });

            box.addEventListener('click', (e) => {
              const cell = e.target.closest('[data-ex-cell]');
              const sheetBtn = e.target.closest('[data-ex-sheetrow]');
              const objectBtn = e.target.closest('[data-ex-object]');
              const go = e.target.closest('[data-ov-goto]');
              const row = e.target.closest('[data-ov-row]');
              if (e.target.closest('[data-xs="ov-json"]')) return toggleJson();
              const kindBtn = e.target.closest('[data-ov-kind]');
              if (kindBtn) {
                const id = kindBtn.dataset.ovKind;
                const st = kindState(id);
                for (const sh of st.has) {
                  const kinds = picked.sheets.get(sh.name);
                  if (st.all) kinds.delete(id); else kinds.add(id);
                  if (!kinds.size) picked.sheets.delete(sh.name);
                }
                // The repaint patches the detail's reading buttons, which show
                // the same pick, without moving the reader's scroll there.
                return repaintExtract();
              }
              if (cell) {
                const kindId = cell.dataset.exCell;
                const sheetName = cell.dataset.exSheet;
                const kinds = picked.sheets.get(sheetName) || new Set();
                if (kinds.has(kindId)) kinds.delete(kindId);
                else kinds.add(kindId);
                if (kinds.size) picked.sheets.set(sheetName, kinds);
                else picked.sheets.delete(sheetName);
              } else if (sheetBtn) {
                const name = sheetBtn.dataset.exSheetrow;
                const sh = survey.sheets.find(s => s.name === name);
                if (sheetIn(sh)) picked.sheets.delete(name);
                else picked.sheets.set(name, defaultKinds(sh));
                // The sheet just ticked is the one whose readings are worth
                // seeing next.
                select('sheet', name);
              } else if (objectBtn) {
                const id = objectBtn.dataset.exObject;
                if (picked.objects.has(id)) picked.objects.delete(id);
                else picked.objects.add(id);
                if (objectBtn.hasAttribute('data-ov-icon')) select('object', id);
              } else if (go) {
                return select('sheet', go.dataset.ovGoto);
              } else if (row) {
                return select(row.dataset.ovRow, row.dataset.ovId);
              } else return;
              repaintExtract();
            });
            box.querySelector('[data-xs="ex-preview-pick"]').onchange = () => {
              const selector = box.querySelector('[data-xs="ex-preview-pick"]');
              const pre = box.querySelector('[data-xs="ex-preview-json"]');
              previewName = selector.value;
              if (pre && built) pre.textContent = selector.value
                ? built.env.items.find(i => i.name === selector.value)?.content || '' : built.json;
            };
            box.querySelector('[data-xs="ex-cap"]').onchange = (e) => {
              cap = e.target.value === '' ? null : Number(e.target.value);
              repaintExtract();
            };
            box.querySelector('[data-xs="ex-save"]').onclick = async () => {
              if (!built) return;
              const name = (source().name || 'workbook').replace(/\.[^.]+$/, '') + '.extract.json';
              if (!window.io) await ViewRegistry.loadLib('kits/io.js').catch(() => {});
              if (window.io) window.io.saveJson(built.env, name);
            };
            box.querySelector('[data-xs="ex-copy"]').onclick = async () => {
              if (!built?.url) return;
              if (!window.io) await ViewRegistry.loadLib('kits/io.js').catch(() => {});
              if (window.io) await window.io.copy(built.url);
              else await navigator.clipboard.writeText(built.url);
            };
            box.querySelector('[data-xs="ex-open"]').onclick = () => {
              if (built?.url) window.open(built.url, '_blank', 'noopener');
            };
            // STAGE FOR THE RECEIVER. The envelope becomes a local text item on
            // the stage under the reception's file name, the stage is aimed at
            // the reception's destination, and the shell switches to it. Send
            // stays the reader's own tap, as it is for every deposit; nothing
            // here writes to a repo. The workbook's bytes are never staged.
            const stageBtn = box.querySelector('[data-xs="ex-stage"]');
            if (stageBtn) stageBtn.onclick = async () => {
              // The disabled attribute is the visible half; this is the half
              // that holds when something else calls the handler.
              if (!built || !reception || breached().length) return;
              const r = reception.reception;
              const t = X.receptionTarget(r, source(), null, picked.sheets.size === 1 ? [...picked.sheets.keys()][0] : '');
              const intake = window.StageIntake;
              if (!intake?.take) {
                // A page with no stage (data-view opened on its own) saves
                // instead, and says so rather than doing nothing.
                if (!window.io) await ViewRegistry.loadLib('kits/io.js').catch(() => {});
                if (window.io) window.io.saveJson(built.env, t.file);
                host?.report?.('No stage on this page; the extract was saved instead');
                return;
              }
              const spec = [r.repo, t.dest].filter(Boolean).join(':');
              const store = window.Alpine?.store?.('browser');
              // Aimed before the switch, so a bench that mounts on the way in
              // reads it at init; a bench already mounted takes it directly.
              if (store) store.stageAim = spec;
              const added = intake.take({ text: built.json, name: t.file, size: built.json.length });
              // THE WORKBOOK COMES OFF THE STAGE AS THE EXTRACT GOES ON. A
              // dropped workbook is itself a staged item, and a Send carries
              // every staged item, so leaving it there would commit the bytes
              // the reception exists to keep back. Only a local item is
              // removed: a workbook opened from a repo is not on the stage.
              if (f.local && store) {
                store.stage = (store.stage || []).filter(it => !(it.local &&
                  ((f.id != null && it.id === f.id) || (it.name === f.name && !it.isText))));
              }
              window.__app?.goStage?.();
              const stager = [...document.querySelectorAll('[x-data]')]
                .map(el => { try { return window.Alpine.$data(el); } catch { return null; } })
                .find(d => d && typeof d.aim === 'function' && 'destSpec' in d);
              if (stager) { stager.aim(spec); if (store) store.stageAim = ''; }
              if (added?.length === 1) intake.focus?.(added[0]);
            };
            // A REPAINT, NOT ONLY THE FIGURES. A reception arrives with sheets
            // already ticked, and until 2026-09-14 the first build waited for
            // a tick that never came: the figure line read "…" and Stage
            // stayed dark on a pick the reader had not touched. The repaint
            // is what schedules the build.
            repaintExtract();
          };

          // ---- links and details ----

          // Every link as a row: the same three words the Overview uses, so a
          // line read there is a row found here.
          const KIND_ORDER = ['formula', 'pivot', 'load', 'source', 'chart', 'validation'];
          const linkRows = () => [...links]
            .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
              || a.from.name.localeCompare(b.from.name) || a.to.name.localeCompare(b.to.name))
            .map(l => {
              const w = M.words(l);
              return { From: w.from, Link: w.verb, To: w.to, Count: l.count ?? '', Cells: l.cells.join(', '),
                Via: (l.via || []).join(', '), Detail: l.detail || '' };
            });

          const detailsSurface = () => {
            const picks = detail.picker ? options() : [];
            const bar = [
              picks.length > 1 ? `<select data-xs="pick" class="select select-sm select-bordered">${picks.join('')}</select>` : '',
              detail.picker === 'sheets' ? `<label class="flex items-center gap-1.5 text-xs">Header row
                <input data-xs="hdr" type="number" min="0" value="${headerRow}" class="input input-sm input-bordered w-16"></label>` : '',
              detail.picker === 'caches' ? recordNote() : '',
              detail.id === 'people' && people && !people.lists
                ? `<span class="text-xs opacity-70">name lists unavailable: addresses, comment authors and file properties only</span>` : '',
            ].filter(Boolean).join('');
            // The pills scroll sideways on one line rather than wrapping, so
            // the grid below starts at the same height whichever is picked.
            return `<div class="flex h-full min-h-0 flex-col">
              <div class="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-base-300 bg-base-100 px-2 py-1.5">
                ${DETAILS.map(v => `<button type="button" data-dt="${v.id}" class="btn btn-xs shrink-0 ${
                  v === detail ? 'btn-active' : 'btn-ghost'}" ${v.count ? '' : 'disabled'}>${esc(v.label)}</button>`).join('')}
              </div>
              ${bar ? `<div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-base-300 bg-base-100 px-3 py-1.5">${bar}</div>` : ''}
              <div data-xs="dt-body" class="relative min-h-0 flex-1 bg-base-100 ${detail.surface ? 'overflow-auto' : ''}"></div>
            </div>`;
          };

          const wireDetails = () => {
            for (const b of stage.querySelectorAll('[data-dt]')) b.onclick = () => {
              detail = DETAILS.find(v => v.id === b.dataset.dt) || detail;
              paint();
            };
            const picker = stage.querySelector('[data-xs="pick"]');
            if (picker) picker.onchange = (e) => {
              const i = Number(e.target.value);
              if (detail.picker === 'caches') cache = i; else pick = i;
              paint();
            };
            // 0 means "no header row": profile every row and name no heading.
            const hdr = stage.querySelector('[data-xs="hdr"]');
            if (hdr) hdr.onchange = (e) => { headerRow = Math.max(0, Number(e.target.value) || 0); paint(); };
            const body = stage.querySelector('[data-xs="dt-body"]');
            if (detail.surface) body.innerHTML = detail.surface();
            else drawGrid(body, detail.rows(), detail.empty?.());
          };

          const SEGMENTS = [['overview', 'Overview'], ['links', 'Links'], ['details', 'Details']];
          let find = null;
          const paint = () => {
            dropGrid();
            for (const b of tabs.querySelectorAll('[data-seg]')) {
              const on = b.dataset.seg === seg;
              b.classList.toggle('tab-active', on);
              b.setAttribute('aria-selected', String(on));
            }
            find?.classList.toggle('hidden', seg === 'overview');
            stage.scrollTop = 0;
            if (seg === 'overview') { stage.innerHTML = overviewSurface(); wireExtract(); return; }
            if (seg === 'links') {
              stage.innerHTML = `<div data-xs="ln-body" class="relative h-full bg-base-100"></div>`;
              drawGrid(stage.firstElementChild, M ? linkRows() : [],
                M ? 'No links between the parts of this workbook.' : 'The links kit did not load.');
              return;
            }
            stage.innerHTML = detailsSurface();
            wireDetails();
          };

          msg.remove();
          tabs.classList.remove('hidden');
          tabs.classList.add('flex');
          tabs.innerHTML = `<div role="tablist" class="tabs tabs-box tabs-sm">${SEGMENTS.map(([id, label]) =>
            `<button type="button" role="tab" data-seg="${id}" class="tab">${label}</button>`).join('')}</div>`;
          for (const b of tabs.querySelectorAll('[data-seg]')) b.onclick = () => { seg = b.dataset.seg; paint(); };
          find = document.createElement('input');
          find.type = 'search';
          find.placeholder = 'Filter rows';
          find.className = 'input input-xs input-bordered ml-auto w-40';
          // A grid narrows in place; the plain table it falls back to redraws.
          find.oninput = () => {
            filter = find.value.trim().toLowerCase();
            if (grid) applyFilter(); else if (seg !== 'overview') paint();
          };
          tabs.append(find);
          paint();
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the workbook: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // A WORD DOCUMENT AS THE PAGES IT PRINTS TO. The reading view below
      // this recovers a .docx's structure and discards how it looked; this
      // one draws the file as Word prints it: page size and margins, the
      // header with the agency seal and the footer with its page number, the
      // grey bands and blue totals rows a form uses to say which cells to
      // fill, the fonts, the tab stops, and list numbering that continues
      // across table cells (the IT Addendum's questions are A, B, C, D, E;
      // the reading view says 1, 1, 1). It is the default for the reason the
      // sheet render is a workbook's: most of what this estate opens are
      // OFM's FORMS, and a form read for what it says is half the form.
      //
      // The painter is docx-preview (Apache-2.0, 75 KB, one dependency:
      // JSZip), from a PINNED build, and the file is prepared by kits/docx.js
      // before the painter sees it: content controls inside table rows and
      // cells, which the painter drops, are unwrapped, and Symbol-font
      // bullets are mapped to glyphs any font draws. The kit's header says
      // what was measured and where the two gaps came from.
      //
      // `exclusive` for the reason the sheet render is: a host's blanket
      // defaultMode cannot tell "raw for a text file" from "raw for a ZIP".
      // The reading view stays in the strip one tap away, not exclusive, on
      // the grid's reasoning one module up.
      id: 'page', label: 'Page', icon: 'ph-microsoft-word-logo',
      exclusive: true,
      test: (f) => ViewRegistry.isDocument(f.ext),
      render: () => `<div data-page="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-page="stage" class="flex-1 min-h-0 relative">
          <div data-page="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the document…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-page="root"]');
        if (!root) return;
        const stage = root.querySelector('[data-page="stage"]');
        const msg = root.querySelector('[data-page="msg"]');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };

        try {
          const { bytes, size } = await ViewRegistry.fileBytes(f);
          if (stale()) return;
          const { painter, kit } = await ViewRegistry.openDocument();
          if (stale()) return;

          let prepared;
          try {
            prepared = await kit.prepare(bytes);
          } catch (e) {
            return fail('That file did not open as a document. A .docx is a ZIP, so a truncated or renamed file fails here.');
          }
          if (stale()) return;

          // Scoped per mount: the painter writes one stylesheet per document,
          // keyed by this class, and a page can hold three viewers.
          const uid = 'wd' + Math.random().toString(36).slice(2, 8);
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto';
          const styles = document.createElement('div');
          // `shell` carries the gesture-time transform and `body` the committed
          // zoom, on two elements because a transform written on a zoomed
          // element is measured in its zoomed pixels, and the anchor maths
          // below is in the pane's.
          const shell = document.createElement('div');
          const body = document.createElement('div');
          shell.append(body);
          pane.append(styles, shell);

          await painter.renderAsync(prepared.bytes, body, styles, {
            className: uid,
            inWrapper: true,
            // Each section as one tall page, the painter's default, and the
            // pages are then cut here (paginate, below). Word's saved break
            // markers are NOT honoured: measured across home's 30 forms they
            // reproduce Word's own page count in 14, missing where a break
            // fell inside a table and stale where the file was edited after
            // its last full save, and honouring them gave one form a page
            // 2.75 pages tall. Explicit page breaks and section breaks still
            // start a page, in this mode as in any.
            ignoreLastRenderedPageBreak: true,
            renderHeaders: true, renderFooters: true,
            renderFootnotes: true, renderEndnotes: true,
            // Tab stops computed from the paragraph's stops rather than
            // approximated as a fixed width.
            experimental: true,
          });
          if (stale()) return;

          ViewRegistry.scrubLinks(body);
          // PAGES OF PAGE HEIGHT. The painter does not flow: a section is one
          // box that grows to its content. Cut each into pages here, at block
          // boundaries and at table rows, each page a clone of the box with
          // its header and footer, so a form reads as the pages it prints to
          // and the footer counts them. Measured at the body's own width,
          // before any scale, since the cut is in the page's pixels, and in
          // the document, since a detached box measures as nothing.
          const extra = document.createElement('style');
          extra.textContent = ViewRegistry.pageCss(uid);
          styles.append(extra);
          body.style.width = 'max-content';
          msg.remove();
          stage.replaceChildren(pane);
          ViewRegistry.paginate(body, uid);
          // The page number and the page count, written where the kit left its
          // sentinels for the PAGE and NUMPAGES fields: only now, with the
          // pages made, does anyone know either number.
          const sections = [...body.querySelectorAll(`section.${uid}`)];
          if (kit.PAGE_FIELD) {
            const marks = new RegExp(`${kit.PAGE_FIELD}|${kit.NUMPAGES_FIELD}`, 'g');
            sections.forEach((sec, i) => {
              const walk = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
              for (let t = walk.nextNode(); t; t = walk.nextNode()) {
                if (t.nodeValue.includes('\uE000')) {
                  t.nodeValue = t.nodeValue.replace(marks, m => m === kit.PAGE_FIELD ? String(i + 1) : String(sections.length));
                }
              }
            });
          }
          // FIT, THEN ZOOM. A page is drawn at its own width (8.5in is 816px)
          // and a docked pane or a phone is narrower, so the render is scaled
          // to fit rather than scrolled sideways; a pane wider than the page
          // leaves it at size. That fit is 1 on the reader's own scale, which
          // a pinch, a ctrl-wheel or a trackpad pinch moves between MINZ and
          // MAXZ, the PDF column's bounds (kits/pdf.js, `flow`).
          //
          // SCALED BY A TRANSFORM, NOT BY CSS ZOOM. A zoom re-lays out the
          // whole document, every page, table and run, and on a phone that is
          // longer than a frame, so a pinch that zoomed on each move landed on
          // the frames that survived and read as jumping between sizes. The
          // body is laid out once at its own width and drawn through
          // `transform: scale()`, which the compositor applies with no layout
          // at all; `shell` is sized to the scaled extent so the pane scrolls
          // over it, and centres it while it is narrower than the pane. The
          // PDF column can afford zoom because its pages are canvases.
          const MINZ = 0.5, MAXZ = 4;
          body.style.transformOrigin = '0 0';
          const nat = body.getBoundingClientRect();
          const natW = nat.width || 1, natH = nat.height || 1;
          shell.style.margin = '0 auto';
          let fitScale = 1, z = 1;
          const scale = () => fitScale * z;
          const apply = () => {
            const k = scale();
            body.style.transform = `scale(${k})`;
            shell.style.width = (natW * k) + 'px';
            shell.style.height = (natH * k) + 'px';
          };
          // The same guard kits/pdf.js puts on its own observer, and for the
          // same reason: an observation whose width matches the last one has
          // nothing to recompute, and `apply()` writes shell.style.width, which
          // is inside the pane it measures. Redundant work here is not free,
          // it is a write during the observer's delivery, which is what a
          // browser reports as `ResizeObserver loop completed with undelivered
          // notifications` (a reader met that as a banner on 2026-09-10).
          //
          // NOT AN rAF DEFERRAL, deliberately, and the difference is worth
          // keeping straight. Deferring the write out of delivery silences the
          // notice whether or not the underlying change converges, so where a
          // write CAN feed back into its own measurement, as this one can when
          // a scrollbar appears or goes, deferring would trade a visible notice
          // for a silent frame-by-frame ping-pong. A guard skips the work
          // instead of hiding it. mehrlander/home's deck sync takes the rAF,
          // because that write lands on <html> and cannot resize what it reads.
          let lastAvail = null;
          const refit = () => {
            if (!pane.isConnected) return;
            const avail = pane.clientWidth - 16;
            if (avail === lastAvail) return;
            lastAvail = avail;
            fitScale = avail > 0 && natW > avail ? avail / natW : 1;
            apply();
          };
          refit();
          if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => { if (pane.isConnected) refit(); else ro.disconnect(); });
            ro.observe(pane);
          }
          // The browser's own pinch and double-tap zoom are switched off;
          // single-finger pans stay native. Two fingers are taken over below.
          pane.style.touchAction = 'pan-x pan-y';

          // The readout and the way back out, the pdf mode's pill: shown
          // whenever the page is off fit width, since a zoom level is a state
          // a reader can get stuck in, and hidden at fit.
          const zoomPill = document.createElement('div');
          zoomPill.className = 'viewer-page-zoom hidden absolute bottom-3 left-3 z-20';
          zoomPill.innerHTML = `
            <button data-page="zoomreset" type="button" data-title-tip="Fit to width"
                    class="btn btn-xs gap-1 rounded-full border-base-300 bg-base-100/90
                           font-mono tabular-nums shadow-lg backdrop-blur">
              <i class="ph ph-arrows-in-simple"></i><span data-page="zoomlevel">100%</span>
            </button>`;
          stage.append(zoomPill);
          const zoomLevel = zoomPill.querySelector('[data-page="zoomlevel"]');
          const showZoom = () => {
            zoomPill.classList.toggle('hidden', Math.abs(z - 1) < 0.001);
            zoomLevel.textContent = Math.round(z * 100) + '%';
          };

          // Zoom about a point: `at` is the content point (in the body's own,
          // unscaled pixels) that has to sit under the pane point `to` after
          // the change. A wheel takes both from the pointer at that moment; a
          // pinch fixes `at` when the second finger lands and moves `to` with
          // the fingers, which is what makes a pinch-and-drag pan as well as
          // zoom. Exact in both axes, since the transform is a pure scale.
          const clamp = (nz) => Math.max(MINZ, Math.min(MAXZ, nz));
          const paneXY = (cx, cy) => {
            const r = pane.getBoundingClientRect();
            return { x: cx == null ? r.width / 2 : cx - r.left, y: cy == null ? r.height / 2 : cy - r.top };
          };
          const contentAt = (to) => ({ x: (pane.scrollLeft + to.x) / scale(), y: (pane.scrollTop + to.y) / scale() });
          const zoomTo = (nz, to, at) => {
            const want = clamp(nz);
            if (!(want > 0)) return;
            z = want;
            apply();
            const k = scale();
            pane.scrollLeft = Math.max(0, at.x * k - to.x);
            pane.scrollTop = Math.max(0, at.y * k - to.y);
            showZoom();
          };
          const applyZoom = (nz, cx, cy) => {
            const to = paneXY(cx, cy);
            zoomTo(nz, to, contentAt(to));
          };
          zoomPill.querySelector('[data-page="zoomreset"]').addEventListener('click', () => applyZoom(1));

          // One frame per gesture step, whatever the event rate.
          let pending = null, frame = 0;
          const schedule = (fn) => {
            pending = fn;
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; const f = pending; pending = null; f && f(); });
          };

          // Desktop: ctrl or cmd plus the wheel, which is also how macOS
          // delivers a trackpad pinch. deltaMode normalized, since a mouse
          // reports lines where a trackpad reports pixels.
          pane.addEventListener('wheel', (e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
            const nz = z * Math.exp(-dy * 0.01), cx = e.clientX, cy = e.clientY;
            schedule(() => applyZoom(nz, cx, cy));
          }, { passive: false });

          // Touch: read from touch events and cancelled while two fingers are
          // down, NOT from pointer events. With panning permitted, the browser
          // may decide the two fingers are a scroll, and the moment it does it
          // fires pointercancel and stops reporting them, so a pointer-event
          // pinch died mid-gesture until the reader lifted and tried again.
          // preventDefault on the two-finger touchstart and touchmove keeps
          // the gesture ours from the first frame. Scale follows the ratio of
          // the finger distance to its value when the second finger landed;
          // the point under the fingers then is the point under them now.
          let pinch = null;
          const mid = (t) => {
            const [a, b] = [t[0], t[1]];
            return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
                     x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
          };
          pane.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 2) return;
            e.preventDefault();
            const m = mid(e.touches);
            const to = paneXY(m.x, m.y);
            pinch = { d: m.d, z, at: contentAt(to) };
            // Promoted for the gesture only: a whole document as a layer is
            // memory a reader pays while scrolling too, so it is dropped at
            // the end.
            body.style.willChange = 'transform';
          }, { passive: false });
          pane.addEventListener('touchmove', (e) => {
            if (!pinch || e.touches.length < 2) return;
            if (e.cancelable) e.preventDefault();
            const m = mid(e.touches);
            const nz = pinch.z * (m.d / pinch.d), to = paneXY(m.x, m.y), at = pinch.at;
            schedule(() => zoomTo(nz, to, at));
          }, { passive: false });
          const endPinch = (e) => {
            if (!pinch || e.touches.length >= 2) return;
            pinch = null;
            body.style.willChange = '';
          };
          pane.addEventListener('touchend', endPinch);
          pane.addEventListener('touchcancel', endPinch);

          const pages = body.querySelectorAll(`section.${uid}`).length;
          const survey = prepared.report.survey;
          const controls = survey?.controls?.length || 0;
          host?.report([
            `${pages} page${pages === 1 ? '' : 's'}`,
            controls ? `${controls} control${controls === 1 ? '' : 's'}` : null,
            `${window.Traffic.fmtBytes(size)}`,
          ].filter(Boolean).join('\u00a0\u00b7 '));

          // WHERE A CITE LANDS: a phrase, matched on alphanumerics against the
          // paragraphs and cells the painter drew, shortest match first, so a
          // heading wins over the sentence quoting it. Published on the root
          // the way the sheet modes publish `__sheets`, so a host with a cite
          // reads `__doc.locate` off a document and needs no third idiom.
          const locate = async (address) => {
            if (stale()) return null;
            const text = typeof address === 'string' ? address : address?.text;
            const needle = ViewRegistry.normText(text);
            if (!needle) return null;
            let el = null;
            for (const n of body.querySelectorAll('p, td, th, h1, h2, h3, h4, h5, h6')) {
              if (!ViewRegistry.normText(n.textContent).includes(needle)) continue;
              if (!el || n.textContent.length < el.textContent.length) el = n;
            }
            if (!el) return null;
            ViewRegistry.landOnCell(pane, el);
            const at = [...body.querySelectorAll(`section.${uid}`)].findIndex(s => s.contains(el));
            return { text, page: at < 0 ? null : at + 1 };
          };
          host.root.__doc = { pages, survey, locate, zoom: () => z, setZoom: (nz) => applyZoom(nz) };
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the document: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // THE SAME DOCUMENT AS WHAT IT SAYS. Until 2026-09-04 this was the only
      // Word view, and it stays because a document read for its words is
      // better read this way: one column, the pane's own type size, no page
      // furniture. It came up against a packet of budget submittals where 30
      // of 70 files are .docx, .xlsx or .xlsm, and the page reading them had
      // grown its own reader rather than gain one here.
      //
      // What it recovers, stated because the pane should not imply more
      // fidelity than it has: mammoth reads a .docx for its STRUCTURE and
      // discards the styling. Headings, lists, tables and emphasis survive.
      // Page breaks, fonts, headers, footers, shading and list numbering
      // formats do not; the page render above is where those are.
      //
      // Not `exclusive`, because the page render above is, on the grid's
      // reasoning for the workbook pair.
      id: 'docx', label: 'Document', icon: 'ph-file-doc',
      // mammoth ships a UMD browser bundle rather than a module, so it is
      // loaded as a script and read off window. DOMPurify rides beside it on
      // the preview module's reasoning, which applies here in full: this puts
      // file content into THIS document via innerHTML, on an origin whose
      // localStorage holds a GitHub token, and the viewer now takes pasted
      // content as well as repo files.
      assets: [
        'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js',
        'https://cdn.jsdelivr.net/npm/dompurify/dist/purify.min.js'
      ],
      test: (f) => f.ext === 'docx',
      // Every rule the rendered document gets is here, and deliberately plain:
      // this is a reading surface for somebody else's document, so styling of
      // ours would be a claim about how it looked. Tables get rules and tabular
      // numerals, the one place a default actively misleads, since a column of
      // right-aligned dollars is unreadable in proportional figures.
      render: () => `<div data-docx="root" class="h-full w-full overflow-auto bg-base-100">
        <style>
          [data-docx="body"] { font-size: 13px; line-height: 1.55; }
          [data-docx="body"] p { margin: .6em 0; }
          [data-docx="body"] h1, [data-docx="body"] h2, [data-docx="body"] h3 { font-weight: 600; margin: 1.1em 0 .4em; }
          [data-docx="body"] h1 { font-size: 1.25em; }
          [data-docx="body"] h2 { font-size: 1.1em; }
          [data-docx="body"] ul, [data-docx="body"] ol { margin: .6em 0; padding-left: 1.4em; }
          [data-docx="body"] ul { list-style: disc; }
          [data-docx="body"] ol { list-style: decimal; }
          [data-docx="body"] a { color: var(--color-primary); text-decoration: underline; }
          [data-docx="body"] table { border-collapse: collapse; margin: .8em 0; font-variant-numeric: tabular-nums; }
          [data-docx="body"] td, [data-docx="body"] th { border: 1px solid var(--color-base-300); padding: .25em .5em; vertical-align: top; }
          /* A WORD TABLE CELL HOLDS A SENTENCE, so it wraps, and the table is
             held to the pane rather than growing to its widest cell. This is
             the one place a document table and a SPREADSHEET table want
             opposite rules: a sheet cell holds a value and must NOT wrap,
             since a wrapped figure breaks its column. The case that settled
             it is an IT budget addendum whose every question table is prose,
             which without this ran off the side of the pane. */
          [data-docx="body"] table { width: 100%; table-layout: fixed; }
          [data-docx="body"] td { overflow-wrap: anywhere; }
          [data-docx="body"] img { max-width: 100%; height: auto; }
        </style>
        <div data-docx="msg" class="grid h-full place-items-center text-sm text-base-content/50">
          <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the document…</span>
        </div>
        <div data-docx="body" class="hidden px-4 py-3"></div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-docx="root"]');
        if (!root) return;
        const msg = root.querySelector('[data-docx="msg"]');
        const body = root.querySelector('[data-docx="body"]');
        if (!msg || !body) return;

        // Same staleness guard the pdf and xlsx modules carry: switching rows
        // is faster than fetching and unzipping, so a superseded render must
        // stop rather than paint the previous file over the current one.
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        const toBytes = (b64) => window.GH.decodeBytes(b64);

        try {
          // The same two sources the image, pdf and xlsx modules read.
          let bytes;
          const carried = /^data:[^;,]*;base64,([\s\S]*)$/.exec(String(f.content || '').trim());
          if (carried) {
            bytes = toBytes(carried[1]);
          } else if (f.repo && f.name && viewerGh()) {
            const ref = f.ref || window.GH?.refFor?.(f.repo, f.name) || '';  // unnamed: the selection, else the default branch
            const at = ref ? '?ref=' + encodeURIComponent(ref) : '';
            const data = await gh.req(`/repos/${f.repo}/contents/${f.name}${at}`);
            if (stale()) return;
            if (Array.isArray(data)) return fail('That path is a directory.');
            const b64 = data.content || (await gh.req(`/repos/${f.repo}/git/blobs/${data.sha}`)).content;
            if (stale()) return;
            if (!b64) return fail('GitHub returned no bytes for that file.');
            bytes = toBytes(b64);
          } else if (f.local) {
            return fail('This file is local and its bytes did not survive the trip. Drop it again to read it.');
          } else {
            return fail('No repo behind this file, so its bytes cannot be fetched.');
          }

          const lib = window.mammoth;
          if (!lib) return fail('The Word reader loaded but exported nothing.');

          let value;
          try {
            // Word embeds diagrams as EMF and WMF, Windows metafile formats no
            // browser draws. mammoth's default hands them through as an <img>
            // with a content type the browser rejects, which renders as a
            // broken-image icon: worse than nothing, because it reads as a
            // failure of this pane rather than as a format the web does not
            // have. Drawable types inline; anything else becomes nothing.
            const DRAWABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'];
            ({ value } = await lib.convertToHtml({ arrayBuffer: bytes.buffer }, {
              convertImage: lib.images.imgElement(image =>
                image.read('base64').then(data => (
                  DRAWABLE.includes(image.contentType)
                    ? { src: 'data:' + image.contentType + ';base64,' + data }
                    : {}))),
            }));
          } catch (e) {
            return fail('That file did not open as a document. A .docx is a ZIP, so a truncated or renamed file fails here.');
          }
          if (stale()) return;

          body.innerHTML = window.DOMPurify ? DOMPurify.sanitize(value) : '';
          if (!window.DOMPurify) return fail('The sanitizer did not load, so the document was not rendered.');
          msg.classList.add('hidden');
          body.classList.remove('hidden');
        } catch (e) {
          fail('Could not read the document: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      // A POWERPOINT DECK AS ITS SLIDES, drawn the way the page render draws
      // a Word file: from the file itself, in the browser, by a pinned
      // painter. Measured on 2026-09-30 against LibreOffice on two DRS decks
      // (13 slides, two native charts) with three candidates. This one drew
      // both charts from their data and every slide's text and shapes where
      // PowerPoint puts them; pptxviewjs drew the 49-bar fee chart as 6 bars
      // and overlapped lines of text, and pptx-preview garbled both chart
      // titles and carries a README that restricts its source.
      //
      // The painter is @aiden0z/pptx-renderer (Apache-2.0), its standalone
      // browser build with JSZip and ECharts inside it, loaded by dynamic
      // import because it ships only as a module. Three gaps were measured
      // and none is closed yet, because none has cost a reader anything:
      // a dashed chart series draws solid, chart axis labels draw smaller
      // than PowerPoint's, and a Calibri the machine does not have falls to
      // the next font in its stack. The last is why `DECK_FONTS` hands the
      // painter Carlito, which has Calibri's widths, behind the local face.
      //
      // `exclusive` for the page render's reason: a host's blanket
      // defaultMode cannot mean "raw for a ZIP".
      id: 'slides', label: 'Slides', icon: 'ph-microsoft-powerpoint-logo',
      exclusive: true,
      test: (f) => ViewRegistry.isDeck(f.ext),
      render: () => `<div data-slides="root" class="h-full w-full flex flex-col bg-base-200">
        <div data-slides="stage" class="flex-1 min-h-0 relative">
          <div data-slides="msg" class="absolute inset-0 grid place-items-center text-sm text-base-content/50">
            <span class="flex items-center gap-2"><span class="loading loading-spinner loading-sm"></span> Opening the deck…</span>
          </div>
        </div>
      </div>`,
      after: async (f, host) => {
        const root = host?.root?.querySelector('[data-slides="root"]');
        if (!root) return;
        const stage = root.querySelector('[data-slides="stage"]');
        const msg = root.querySelector('[data-slides="msg"]');
        if (!stage || !msg) return;
        const stale = () => !host.alive();
        const fail = (why) => { if (!stale()) msg.textContent = why; };
        try {
          const { bytes, size } = await ViewRegistry.fileBytes(f);
          if (stale()) return;
          const painter = await ViewRegistry.openDeck();
          if (stale()) return;
          // The pane goes in before the painter runs, since it fits the
          // slides to the width it measures; the loading line stays on top
          // until they are drawn.
          const pane = document.createElement('div');
          pane.className = 'absolute inset-0 overflow-auto p-3';
          const list = document.createElement('div');
          pane.append(list);
          stage.prepend(pane);
          let viewer;
          try {
            viewer = await painter.PptxViewer.open(bytes, list, {
              zipLimits: painter.RECOMMENDED_ZIP_LIMITS,
              fitMode: 'contain',
              scrollContainer: pane,
              fontFaces: ViewRegistry.deckFonts(),
              listOptions: { windowed: true },
            });
          } catch (e) {
            pane.remove();
            return fail('That file did not open as a deck. A .pptx is a ZIP, so a truncated or renamed file fails here.');
          }
          // The painter watches the pane's size for as long as it lives, so
          // it is let go when the pane leaves the page, which is how a mode
          // switch or a new file ends this render.
          if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(() => {
              if (pane.isConnected) return;
              ro.disconnect();
              viewer.destroy();
            });
            ro.observe(pane);
          }
          if (stale()) { viewer.destroy(); return; }
          msg.remove();
          ViewRegistry.scrubLinks(list);
          const slides = viewer.slideCount;
          host?.report([
            `${slides} slide${slides === 1 ? '' : 's'}`,
            `${window.Traffic.fmtBytes(size)}`,
          ].join(' · '));
          host.root.__deck = { slides, goTo: (i) => viewer.goToSlide(i), viewer };
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the deck: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      id: 'codepen', label: 'CodePen', icon: 'ph-codepen-logo',
      test: (f) => ['html', 'js', 'css'].includes(f.ext),
      assets: ['https://public.codepenassets.com/embed/index.js'],
      render: (f) => {
        const lang = ['html','css','js'].includes(f.ext) ? f.ext : 'html';
        return `<div data-cp="box" class="h-full w-full bg-base-100">
          <div class="codepen" data-version="2" data-prefill data-height="100%" data-theme-id="light" data-default-tab="${lang},result" style="height:100%; display:flex; align-items:center; justify-content:center;">
            <pre data-lang="${lang}">${ViewRegistry.esc(f.content)}</pre>
          </div>
        </div>`;
      },
      // The one module that still needs an id, because __CPEmbed takes a
      // SELECTOR STRING and so cannot be handed an element. It gets a unique
      // one per mount rather than the shared 'cpBox' it used to carry, which
      // two viewers would have collided on exactly as the pdf module did.
      after: (f, ctx) => {
        if (!window.__CPEmbed) return;
        const box = ctx?.root?.querySelector('[data-cp="box"]');
        if (!box || !ctx.alive()) return;
        box.id = 'cpBox-' + (ViewRegistry._cpSeq = (ViewRegistry._cpSeq || 0) + 1);
        const h = box.offsetHeight || box.parentElement.offsetHeight;
        const embed = box.querySelector('.codepen');
        if (h > 0) embed.setAttribute('data-height', h);
        __CPEmbed('#' + box.id + ' .codepen');
      }
    }
  ],
  // RFC4180-ish split: quoted fields, "" as an escaped quote, CRLF or LF rows.
  // Small enough to keep inline; adding a CSV library would put a download in
  // front of every consumer of this component for one mode.
  parseDelimited(text, ch) {
    const s = String(text).replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', quoted = false, record = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      record = true;
      if (quoted) {
        if (c !== '"') { field += c; continue; }
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ch) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        row.push(field); rows.push(row); row = []; field = ''; record = false;
        if (c === '\r' && s[i + 1] === '\n') i++;
      }
      else field += c;
    }
    if (record || row.length) { row.push(field); rows.push(row); }
    return rows;
  },
  // A leading YAML block, removed. Shared rather than inlined because the
  // preview module is not the only thing that will read a markdown body, and
  // because the anchor is the part worth stating once: `^` with no multiline
  // flag, so only a fence that opens the file counts.
  stripFrontmatter(text) {
    return String(text ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  },

  // Source titles stay separate from unique record keys, including for a file
  // with only a header. A fallback key must not overwrite an earlier column.
  tableDelimited(f) {
    const rows = this.parseDelimited(f.content, f.ext === 'tsv' ? '\t' : ',');
    if (!rows.length) return { rows: [], columns: [] };
    const seen = new Set();
    const columns = rows[0].map((h, i) => {
      const base = String(h).trim();
      let key = base && !seen.has(base) ? base : 'col' + (i + 1);
      while (seen.has(key)) key += '_';
      seen.add(key);
      return { field: key, title: String(h) };
    });
    return {
      rows: rows.slice(1).map(r => Object.fromEntries(columns.map((c, i) => [c.field, r[i] ?? '']))),
      columns,
    };
  },
  tableRows(f) {
    if (f.ext === 'csv' || f.ext === 'tsv') return this.tableDelimited(f).rows;
    const parsed = JSON.parse(f.content);
    if (!Array.isArray(parsed)) throw new Error('expected a JSON array of records');
    return parsed;
  },
  // A lib file, through the page's loader. gh.load honours ?use=, so a branch
  // preview reads the branch's copy of the kit rather than main's. Every page
  // that embeds the viewer boots gh (lib/entry.js), so there is no second route.
  // Async so a missing loader rejects, and a caller's .catch still holds.
  async loadLib(path) { return viewerGh().load(path); },
  // vanilla-jsoneditor, for the `edit` mode only: the one import of it in
  // lib/, so the pre-build reaches the CDN for it only when a host has asked
  // to edit (node/test/json-tree-view.test.mjs holds that). A blocked or empty
  // CDN response still resolves the import, so the export is checked rather
  // than the module object trusted, and a dud is not cached.
  async loadEditor() {
    try {
      this._jseMod ??= await import('https://cdn.jsdelivr.net/npm/vanilla-jsoneditor/standalone.js');
      if (typeof this._jseMod?.createJSONEditor !== 'function') {
        throw new Error('the editor module loaded without createJSONEditor (CDN blocked or empty)');
      }
      return this._jseMod;
    } catch (e) { this._jseMod = null; throw e; }
  },
  // A ghost icon button in the viewer's header idiom. One helper because the
  // header's own buttons are written in the template and a mode's are built
  // here, and two spellings of the same button is how a row stops looking like
  // a row.
  headerBtn(icon, title, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-square btn-ghost hover:text-primary';
    b.dataset.titleTip = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = `<i class="ph text-lg ${icon}"></i>`;
    b.addEventListener('click', onClick);
    return b;
  },
  // The table mode's header control: the record deck's entry.
  //
  // THE HEADER-FILTER FUNNEL THAT SAT HERE MOVED INTO THE GRID. Every column
  // header carries a menu (kits/row-menu.js) whose Table section shows or
  // hides the filters, beside the sorts and copies that apply to the column.
  // A toggle up here said the same thing a second time, and its glyph went
  // stale whenever the menu was used instead.
  //
  // ON tableBuilt, NOT ON CONSTRUCTION. Tabulator builds asynchronously, so
  // getRows() straight after `new Tabulator` returns an empty array and the
  // count that decides whether to offer the deck at all would be 0 for every
  // table.
  mountTableControls(slot, table, target, f) {
    if (!slot) return;
    // A SEQUENCE, because clearing in switchMode is not enough on its own.
    // This module mounts from inside a requestAnimationFrame, so two rapid
    // switches interleave: clear, clear, append, append, and the row ends up
    // with two decks. The clear cannot see a mount that has not run yet; the
    // token can, so each mount claims the slot and any older one that wakes
    // up afterwards finds it has been superseded and stops. Same shape as
    // data-explorer.js's `mine()` guard on its grids, and for the same
    // reason: Tabulator's build is asynchronous and destroy() does not cancel
    // it.
    const seq = (slot.__seq = (slot.__seq || 0) + 1);
    const live = () => slot.__seq === seq && slot.isConnected;
    slot.replaceChildren();

    const count = () => { try { return table.getRows('active').length; } catch { return 0; } };
    table.on('tableBuilt', async () => {
      if (!live() || !count()) return;   // superseded, or an empty table
      if (!window.swipeDeck) {
        try { await this.loadLib('kits/swipe-deck.js'); } catch (e) { return; }
      }
      const entry = window.swipeDeck?.entry;
      if (!entry || !live()) return;     // the await is the other place to lose the race
      const btn = entry({
        count: count(), noun: 'record', tone: 'ghost', size: 'md',
        onOpen: async () => {
          try {
            if (!window.recordDeck) await this.loadLib('kits/record-deck.js');
            window.recordDeck?.fromGrid(table, { title: f.name || 'Records' });
          } catch (e) { console.warn('record deck:', e?.message || e); }
        },
      });
      slot.append(btn);
      // The count is a promise about what tapping gives you, so it follows the
      // filters. A grid narrowed to three rows opens a deck of three, and a
      // button still offering 27 would be describing the file rather than the
      // deck.
      table.on('dataFiltered', () => {
        if (!live()) return;
        const n = count();
        const t = entry.title(n, 'record');
        btn.setAttribute('data-title-tip', t);
        btn.setAttribute('aria-label', t);
        btn.disabled = !n;
      });
    });
  },
  getModes(file) { return this.modules.filter(m => m.test(file)); },

  // ---- workbooks: what the two sheet modes share --------------------------
  //
  // Both read the same bytes through the same kit and offer the same tab strip
  // and the same published sheet list. Only the drawing differs, so only the
  // drawing lives in the modules.

  // Bytes, from the two sources every binary module here reads: a local file
  // was decoded by its host and arrives as a data: URI, a repo file has to be
  // fetched because the text pipeline destroyed them on the way in. A failure
  // a reader can act on is thrown with `reader: true` so a module prints it as
  // written rather than behind "Could not read the workbook". `fileBytes` is
  // the same function under the name a document module can read without
  // wondering; the workbook name stays for the callers that have it.
  fileBytes(f) { return this.workbookBytes(f); },
  async workbookBytes(f) {
    const stop = (msg) => { throw Object.assign(new Error(msg), { reader: true }); };
    const toBytes = (b64) => window.GH.decodeBytes(b64);
    const content = String(f.content || '').trim();
    const carried = /^data:[^;,]*;base64,([\s\S]*)$/.exec(content);
    if (carried) {
      const bytes = toBytes(carried[1]);
      return { bytes, size: bytes.length };
    }
    if (f.repo && f.name && viewerGh()) {
      const ref = f.ref || window.GH?.refFor?.(f.repo, f.name) || '';  // unnamed: the selection, else the default branch
      const at = ref ? '?ref=' + encodeURIComponent(ref) : '';
      const data = await gh.req(`/repos/${f.repo}/contents/${f.name}${at}`);
      if (Array.isArray(data)) stop('That path is a directory.');
      // Over 1 MB the contents API empties `content`; the blobs API serves the
      // same bytes by sha. Same fallback gh.bytes makes.
      const b64 = data.content || (await gh.req(`/repos/${f.repo}/git/blobs/${data.sha}`)).content;
      if (!b64) stop('GitHub returned no bytes for that file.');
      const bytes = toBytes(b64);
      return { bytes, size: typeof data.size === 'number' ? data.size : bytes.length };
    }
    if (f.local) stop('This file is local and its bytes did not survive the trip. Drop it again to read it.');
    stop('No repo behind this file, so its bytes cannot be fetched.');
  },

  // Bytes, kit, and the sheets in WORKBOOK order rather than part-file order.
  // The two differ the moment a tab has been dragged, and the reader means the
  // order they see in Excel.
  // The loading line of a workbook reading, counting up as the read goes:
  // "Opening the workbook… 45%". The read stops to let the page paint
  // (kits/xlsx.js, analyzeSliced), so the line moves rather than freezing.
  progressInto(msg) {
    const text = msg?.querySelector('.loading')?.nextSibling;
    if (!text || text.nodeType !== 3) return null;
    return (p) => { if (text.isConnected) text.textContent = ` Opening the workbook… ${Math.round(p * 100)}%`; };
  },

  async openWorkbook(f, host, onProgress) {
    const { bytes, size } = await this.workbookBytes(f);
    if (host && !host.alive()) return { xl: null, sheets: [], size };
    if (!window.xlsxKit) await this.loadLib('kits/xlsx.js');
    // The chart kit draws previews over the sheet; without it a chart keeps its
    // anchored box and the sheet still draws.
    if (!window.xlsxChartKit) await this.loadLib('kits/xlsx-chart.js').catch(() => {});
    // The title-tip kit is an ENHANCEMENT and its failure is not the workbook's.
    // Without it a `data-title-tip` is an inert attribute and the sheet still draws;
    // awaiting it unguarded would mean one unreachable CDN turns a readable
    // workbook into an error pane.
    if (!window.TitleTip) await this.loadLib('kits/title-tip.js').catch(() => {});
    let result;
    try {
      result = await window.xlsxKit.readZip(bytes, onProgress ? { onProgress } : undefined);
    } catch (e) {
      throw Object.assign(
        new Error('That file did not open as a workbook. A .xlsx is a ZIP, so a truncated or renamed file fails here.'),
        { reader: true });
    }
    const xl = result.xl;
    const sheets = Object.entries(xl.sheets)
      .map(([key, s]) => ({ key, s }))
      .sort((a, b) => (a.s.index ?? 1e9) - (b.s.index ?? 1e9) || a.key.localeCompare(b.key));
    // `result` whole, not only its xl: the structure views read the part walk
    // (el, connectedPaths, conns) that xl does not carry.
    return { xl, sheets, size, result };
  },

  // ---- documents: what the page render needs ------------------------------

  // The three things, in an order that matters: the painter's UMD build reads
  // a JSZip GLOBAL the moment its script runs, so the two cannot ride
  // `assets`, which loads in parallel; and the kit prefers that same global,
  // so one copy of JSZip serves both. Pinned, not @latest: a painter that
  // changes under a page changes what a reader sees with no commit here.
  JSZIP_UMD: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  DOCX_PREVIEW: 'https://cdn.jsdelivr.net/npm/docx-preview@0.4.0/dist/docx-preview.min.js',
  async openDocument() {
    if (typeof JSZip === 'undefined') await this.loadAsset(this.JSZIP_UMD);
    if (!window.docx?.renderAsync) await this.loadAsset(this.DOCX_PREVIEW);
    if (!window.docxKit) await this.loadLib('kits/docx.js');
    if (!window.docx?.renderAsync) throw Object.assign(new Error('The Word painter loaded but exported nothing.'), { reader: true });
    return { painter: window.docx, kit: window.docxKit };
  },

  // ---- decks: what the slides render needs --------------------------------

  // Pinned for the reason DOCX_PREVIEW is. The standalone build carries its
  // own JSZip and ECharts, so nothing rides beside it.
  PPTX_RENDERER: 'https://cdn.jsdelivr.net/npm/@aiden0z/pptx-renderer@1.3.0/dist/aiden0z-pptx-renderer.browser.es.js',
  CARLITO: 'https://cdn.jsdelivr.net/npm/@fontsource/carlito@5.3.0/files/carlito-latin-',
  async openDeck() {
    if (!this._deckPainter) {
      this._deckPainter = import(this.PPTX_RENDERER).catch((e) => {
        this._deckPainter = null;
        throw Object.assign(new Error('The slide painter did not load: ' + (e?.message || e)), { reader: true });
      });
    }
    const painter = await this._deckPainter;
    if (!painter?.PptxViewer) throw Object.assign(new Error('The slide painter loaded but exported nothing.'), { reader: true });
    return painter;
  },
  // The machine's own Calibri first, and Carlito where it has none: Carlito
  // is metric-compatible (OFL-1.1), so a line breaks where PowerPoint breaks
  // it. Calibri Light has no Carlito twin and takes the regular weight.
  deckFonts() {
    const face = (family, local, w) => ({
      family, source: `local('${local}'), url(${this.CARLITO}${w}-normal.woff2) format('woff2')`,
      descriptors: { weight: String(w) },
    });
    return [face('Calibri', 'Calibri', 400), face('Calibri', 'Calibri Bold', 700),
            face('Calibri Light', 'Calibri Light', 400)];
  },

  // Hyperlinks come out of the file as written, and the painter copies them
  // to `href` unchecked. On an origin whose localStorage holds a GitHub
  // token, a `javascript:` target in somebody's document is a script we would
  // run for them, so anything but a web, mail or same-page address is
  // dropped, and what remains opens in a new tab.
  scrubLinks(rootEl) {
    for (const a of rootEl.querySelectorAll('a[href]')) {
      const href = (a.getAttribute('href') || '').trim();
      if (/^(https?:|mailto:)/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      else if (!href.startsWith('#')) a.removeAttribute('href');
    }
  },

  // Cut every page box in `body` into pages of its own height. A box that
  // fits is left alone; one that overflows is cut at the first block whose
  // bottom passes the content limit, and a table at that block is cut at its
  // first overflowing row, the rows after it carried into a cloned table
  // shell. Each new page is a shallow clone of the box with the header and
  // footer cloned into it, so it carries the same margins and chrome. A block
  // taller than a page on its own is left whole on a page that grows to hold
  // it, since the boxes are min-height and never clip. Returns the page count.
  paginate(body, uid) {
    const sections = [...body.querySelectorAll(`section.${uid}`)];
    let count = 0;
    for (const sec of sections) {
      let cur = sec;
      count++;
      // Bounded, since a page that never fits would otherwise cut forever.
      for (let guard = 0; guard < 1000; guard++) {
        const next = this.splitPage(cur);
        if (!next) break;
        cur.after(next);
        cur = next;
        count++;
      }
    }
    return count;
  },

  // One cut: the page that follows `sec`, or null when `sec` fits.
  splitPage(sec) {
    const article = sec.querySelector(':scope > article');
    if (!article) return null;
    const cs = getComputedStyle(sec);
    const pageH = parseFloat(cs.minHeight) || 0;
    if (!pageH) return null;
    const secTop = sec.getBoundingClientRect().top;
    const artRect = article.getBoundingClientRect();
    const footer = sec.querySelector(':scope > footer');
    let footBand = 0;
    if (footer) {
      const f = getComputedStyle(footer);
      footBand = Math.max(0, footer.offsetHeight + (parseFloat(f.marginBottom) || 0));
    }
    // What the article may fill: the page less what sits above it, the
    // footer's band, and the bottom margin.
    const limit = pageH - (artRect.top - secTop) - (parseFloat(cs.paddingBottom) || 0) - footBand;
    if (artRect.height <= limit + 1) return null;

    const blocks = [...article.children];
    const over = (el) => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0) - artRect.top > limit + 0.5;
    const idx = blocks.findIndex(over);
    if (idx < 0) return null;

    let carry;
    const b = blocks[idx];
    if (b.tagName === 'TABLE') {
      const rows = [...b.querySelectorAll(':scope > tbody > tr, :scope > tr')];
      const cut = rows.findIndex(over);
      if (cut > 0) {
        const shell = b.cloneNode(false);
        for (const c of b.children) if (c.tagName !== 'TBODY' && c.tagName !== 'TR') shell.appendChild(c.cloneNode(true));
        const from = rows[cut].parentElement;
        const into = from.tagName === 'TBODY' ? from.cloneNode(false) : shell;
        if (into !== shell) shell.appendChild(into);
        rows.slice(cut).forEach(tr => into.appendChild(tr));
        carry = [shell, ...blocks.slice(idx + 1)];
      } else if (idx === 0) {
        // A first row taller than the page: nothing to cut before it.
        carry = blocks.slice(1);
      } else {
        carry = blocks.slice(idx);
      }
    } else if (idx === 0) {
      carry = blocks.slice(1);
    } else {
      carry = blocks.slice(idx);
    }
    if (!carry.length) return null;

    const page = sec.cloneNode(false);
    const header = sec.querySelector(':scope > header');
    if (header) page.appendChild(header.cloneNode(true));
    const art = article.cloneNode(false);
    carry.forEach(el => art.appendChild(el));
    page.appendChild(art);
    if (footer) page.appendChild(footer.cloneNode(true));
    return page;
  },

  // What this pane adds over the painter's own stylesheet: the wrapper sits
  // on the pane's ground rather than the painter's gray, pages keep a shadow
  // so their edges read, and a cite's landing mark, which composites over
  // whatever the paragraph is filled with (the sheet render's reasoning).
  pageCss(uid) {
    // Tailwind's preflight puts max-width:100% on every image, and the painter
    // wraps a floating image in a zero-width positioning box, so a header
    // logo collapsed to nothing on every page it drew. Its own width wins.
    return `.${uid}-wrapper{background:transparent;padding:12px 8px 0}` +
      `.${uid}-wrapper img{max-width:none}` +
      `.${uid}-wrapper>section.${uid}{box-shadow:0 1px 6px rgba(0,0,0,.35);margin-bottom:16px}` +
      `.${uid}-wrapper .landed{outline:2px solid #c2410c;outline-offset:-2px;` +
        `box-shadow:inset 0 0 0 9999px rgba(253,224,71,.38)}`;
  },

  // One button per sheet. A sheet the workbook never claimed keeps its part
  // name, which is the honest answer rather than a guessed label.
  mountSheetTabs(tabs, sheets, show, onThemeChange) {
    if (!tabs) return;
    const buttons = sheets.map(({ key, s }, i) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      // Excel's own marker for the sheet in view: bold, with its green rule.
      b.className = 'tab [&.tab-active]:font-semibold [&.tab-active]:underline [&.tab-active]:decoration-2 ' +
        '[&.tab-active]:decoration-[#107c41] [&.tab-active]:underline-offset-4';
      b.textContent = s.name || key;
      b.dataset.sheetName = s.name || key;
      b.dataset.titleTip = `${s.cellCount} cell${s.cellCount === 1 ? '' : 's'}`;
      b.addEventListener('click', () => show(i));
      return b;
    });

    // The palette for PivotTable headers, subtotals and grand-total rules.
    // Excel Tables keep their plain header rule whichever theme is chosen.
    if (onThemeChange) {
      const themeBox = document.createElement('div');
      // `order-2`: under `tabs-bottom` daisyUI gives every tab `order: 1`,
      // which put this box, at the default 0, in front of the sheet tabs.
      themeBox.className = 'order-2 ml-auto self-center flex shrink-0 items-center gap-1.5 py-1 pl-3 text-xs text-base-content/70';
      themeBox.innerHTML = `
        <span class="font-medium opacity-60 whitespace-nowrap">Pivot theme</span>
        <select data-xl-theme class="select select-xs select-bordered py-0 h-6 min-h-0 text-xs">
          <option value="blue" selected>Light Blue (Default)</option>
          <option value="navy">Navy Blue</option>
          <option value="teal">Teal</option>
          <option value="green">Forest Green</option>
          <option value="dark">Dark Slate</option>
          <option value="bronze">Bronze</option>
          <option value="gray">Classic Gray</option>
          <option value="custom">Custom…</option>
        </select>
        <input type="color" data-xl-color value="#c8e1ee" data-title-tip="Custom color" class="hidden w-5 h-5 p-0 border-0 rounded cursor-pointer">
      `;
      const sel = themeBox.querySelector('[data-xl-theme]');
      const colorInput = themeBox.querySelector('[data-xl-color]');
      const update = () => {
        const val = sel.value;
        colorInput.classList.toggle('hidden', val !== 'custom');
        const theme = val === 'custom'
          ? this.themeFromColor(colorInput.value)
          : (this.SHEET_THEMES[val] || this.SHEET_THEMES.blue);
        tabs.__currentTheme = theme;
        onThemeChange(theme);
      };
      sel.addEventListener('change', update);
      colorInput.addEventListener('input', update);
      tabs.replaceChildren(...buttons, themeBox);
    } else {
      tabs.replaceChildren(...buttons);
    }
    tabs.classList.remove('hidden');
    tabs.classList.add('flex');
  },

  // WHAT THE HOST CAN DO WITH THE SHEETS, published the way the pdf module
  // publishes its flow. The tabs are this module's answer to "which sheet",
  // and they are the right answer inside a pane: one row, always visible, fine
  // at three sheets. They are the wrong one on a phone at ten, which is why
  // home's submittal page reads a workbook one sheet per screen through a
  // swipe deck instead.
  //
  // A deck cannot be built from the tabs, because a deck needs to know how many
  // sheets there are and what each is called BEFORE it opens, and it drives
  // which one is shown from outside. So the list and the switch are what get
  // published, and nothing about the deck itself.
  //
  // Named per mount rather than globally, since a page can hold three viewers
  // and each has its own workbook open. Published identically by both sheet
  // modes, so a host's deck keeps working whichever one the reader is in.
  publishSheets(host, sheets, show, stale, locate) {
    if (!host?.root) return;
    host.root.__sheets = {
      list: sheets.map(({ key, s }) => ({ name: s.name || key, cellCount: s.cellCount ?? 0 })),
      show: (i) => { if (!stale() && i >= 0 && i < sheets.length) show(i); },
      // WHERE A CITE LANDS, and it is the sheet mode's own answer. A host can
      // switch sheets on its own; what it cannot do is find WHICH sheet holds a
      // phrase without drawing each one, or turn `H11` into an element, since a
      // cell's coordinates are nowhere in its text. Returns what it found, or
      // null, so a caller can say it missed rather than claim it landed.
      locate: locate || null,
      // What the reader has selected, as mountSheetSelect's range(), or null.
      // Only the sheet render selects, so the grid publishes null.
      selection: null,
    };
  },

  // `Sheet name!H11`, `H11`, `A1:C3`, or a bare sheet name. Returns the parts
  // it could read; a caller supplies the rest. The sheet half is split on the
  // LAST `!`, since a sheet may be called "Reductions - Adds" but never "A1".
  // A range lands on its first corner and names its far one as `to`.
  parsePlace(address) {
    const raw = String(address || '').trim();
    if (!raw) return {};
    const cut = raw.lastIndexOf('!');
    const sheet = cut > 0 ? raw.slice(0, cut).replace(/^'|'$/g, '').replace(/''/g, "'") : null;
    const rest = (cut > 0 ? raw.slice(cut + 1) : raw).replace(/\$/g, '').trim();
    if (/^[A-Za-z]{1,3}[0-9]{1,7}(:[A-Za-z]{1,3}[0-9]{1,7})?$/.test(rest)) {
      const [cell, to] = rest.toUpperCase().split(':');
      return to && to !== cell ? { sheet, cell, to } : { sheet, cell };
    }
    // Not a cell address, so the whole thing is a sheet name unless one was
    // already split off, in which case it is text to find inside that sheet.
    return cut > 0 ? { sheet, text: rest } : { sheet: rest };
  },

  // A place, read against the sheets that exist. parsePlace cannot tell a sheet
  // name from a phrase, because with no `!` in it neither can anything else:
  // "Externally Mobile" is a plausible name for either. The workbook settles
  // it, so the resolution lives here rather than in the grammar, and a string
  // naming no sheet is read as text rather than refused.
  readPlace(address, sheets) {
    const want = typeof address === 'string' ? this.parsePlace(address) : { ...(address || {}) };
    if (want.sheet && !want.cell && !want.text && this.sheetIndex(sheets, want.sheet) < 0) {
      return { sheet: null, text: want.sheet };
    }
    return want;
  },

  sheetIndex(sheets, name) {
    const want = this.normText(name);
    return (sheets || []).findIndex(({ key, s }) => this.normText(s.name || key) === want);
  },

  // A defined name as the place it stands for, `{ sheet, cell, to }`, or null
  // when the workbook has no such name or it names no range (`#REF!`, a
  // constant). `local` is the index of the sheet asking, whose own name of
  // that spelling wins. A name over several areas lands on the first.
  nameRef(xl, name, local) {
    const kit = window.xlsxKit;
    if (!kit?.cellRefs || !name || !/^[A-Za-z_\\][\w.]*$/.test(name)) return null;
    const [ref] = kit.cellRefs(name, { names: xl?.definedNames || [], local });
    return ref && ref.sheet && ref.external == null ? { sheet: ref.sheet, ...this.refCorners(ref) } : null;
  },

  // A cellRefs range as the two corners locate takes: a whole column or row
  // reaches Excel's edge, and the selection clamps it to what is drawn.
  refCorners(ref) {
    const kit = window.xlsxKit;
    const cell = kit.colLetter(ref.c1) + ref.r1, to = kit.colLetter(ref.c2) + ref.r2;
    return to === cell ? { cell } : { cell, to };
  },

  // Alphanumerics only, which is what lets a cite survive the quirks a document
  // picks up on its way through Word and Excel: a non-breaking space, a curly
  // apostrophe, an en dash where a hyphen was typed. The same normalisation
  // home's submittal page uses, so one address matches on both sides.
  normText: (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ''),

  // Scroll a pane so an element sits a third of the way down rather than at the
  // very top, and mark it. Four seconds, the same as home's landOn: long enough
  // to find with the eye, short enough that the mark does not become part of
  // the document.
  landOnCell(pane, el) {
    if (!pane || !el) return false;
    pane.querySelectorAll('.landed').forEach(n => n.classList.remove('landed'));
    el.classList.add('landed');
    setTimeout(() => el.classList.remove('landed'), 4000);
    const settle = () => {
      if (!el.isConnected) return;
      const box = pane.getBoundingClientRect(), at = el.getBoundingClientRect();
      pane.scrollTop += at.top - box.top - pane.clientHeight * 0.3;
      // Horizontally too, which a document reader never needs and a sheet
      // always does: a cited cell is as likely to be off the right edge as
      // below the fold.
      if (at.left < box.left || at.right > box.right) {
        pane.scrollLeft += at.left - box.left - pane.clientWidth * 0.25;
      }
    };
    settle();
    // Twice, because a scroll is taken against the scroller's size at that
    // instant and this often runs while the pane is still being laid out.
    requestAnimationFrame(settle);
    return true;
  },

  // WHERE CTRL+ARROW LANDS along one line of a sheet, as Excel's does: from a
  // filled cell whose neighbour is filled, the last filled cell of that run;
  // otherwise the next filled cell; with none, the line's end. `n` is how many
  // positions the line has, `i` where it starts, `d` the direction (1 or -1),
  // and `filled(k)` whether position k holds something. Returns an index.
  sheetEdge(n, i, d, filled) {
    const j = i + d;
    if (i < 0 || j < 0 || j >= n) return Math.max(0, Math.min(i, n - 1));
    if (filled(i) && filled(j)) {
      let k = j;
      while (k + d >= 0 && k + d < n && filled(k + d)) k += d;
      return k;
    }
    for (let k = j; k >= 0 && k < n; k += d) if (filled(k)) return k;
    return d > 0 ? n - 1 : 0;
  },

  // ---- selection and the inspector ---------------------------------------
  //
  // THE SHEET AS A READ-ONLY WORKING SURFACE: a tap on a cell selects it, on a
  // row number the row, on a column letter the column, on the corner every
  // drawn cell; a shift-click extends from the cell that was tapped first.
  // What is selected is read in a band under the sheet, Excel's formula bar
  // turned into a reader: the address, the stored formula, the stored and the
  // shown value, the number format, the merge, and any comment, instruction
  // or choice list. Copy writes the selection as tab-separated text, which is
  // what Excel reads a paste as.
  //
  // ONE LISTENER AND ATTRIBUTE TOGGLES, NO REDRAW. A sheet can be 30,000
  // cells, and drawing it is the expensive part, so selecting must never cause
  // it. The cells are indexed once per draw, on the first tap, from their own
  // `data-c` and spans; a selection then touches only the cells whose state
  // changed.
  //
  // `data-sel` AND `data-cur`, NOT CLASSES. The page's Tailwind runtime
  // watches every `class` change in the document and rescans the elements it
  // saw, and on the 5,614-cell Ledger sheet that cost about 8ms for a single
  // toggle and most of a column selection's 70ms. A data attribute is outside
  // its filter.
  //
  // `ctx()` answers which sheet is drawn: { s, xl, layout, name }, where
  // `layout` is what drawSheet drew from. `onChange(range)` hears every change
  // of selection, null when it clears. The return is { reset, select, range,
  // tsv }: `reset` after a redraw, `select(td, to)` to put the selection where
  // a cite landed (`to` the far corner of a range, as `C9`), `range()` the
  // selection as data (below). `opts.follow(ref)` takes a reference the
  // active cell's formula reads (xlsxKit.cellRefs) to its place; without it
  // the menu offers no Follow reference.
  mountSheetSelect(root, pane, ctx, onChange, opts = {}) {
    const kit = window.xlsxKit;
    // What the second line can say: about one cell, about a range (the
    // figures Excel's status bar keeps), and what somebody wrote on the cell.
    const FACTS_CELL = ['Shown', 'Stored', 'Format', 'Merged'];
    const FACTS_RANGE = ['Size', 'Count', 'Average', 'Sum'];
    const NOTES = ['Comment', 'Instruction', 'Choices'];
    const FACTS = [...FACTS_CELL, ...FACTS_RANGE, ...NOTES];
    // THE FORMULA BAR, over the sheet where Excel keeps it, and always there,
    // so a first tap does not push the sheet down under the finger. Two
    // fixed lines: the address box and what the cell holds, then what it
    // says about itself (shown and stored value, format, merge, notes). The
    // second line is cut to one line unless the reader expands the bar, which
    // is Excel's own answer to a long formula.
    //
    // BUILT ONCE, every slot it can show already in place, and a selection
    // only writes text into slots and flips their `hidden`. That is a
    // measured rule rather than tidiness: the page's Tailwind runtime
    // recompiles whenever a class it has not seen appears in the document,
    // and a bar rebuilt per tap cost 300ms on its first tap and a rescan on
    // every later one. Built here, its classes arrive with the sheet. The
    // expand and the formulas toggle are attributes for the same reason.
    const band = document.createElement('div');
    band.setAttribute('data-sheet', 'inspect');
    // A GRID, so the detail line the caret opens starts under the field
    // rather than under the name box, the way a caption sits under what it
    // describes.
    band.className = 'group grid shrink-0 grid-cols-[4.5rem_auto_minmax(0,1fr)_auto] items-center gap-x-1.5 ' +
      'border-b border-base-300 bg-base-200 px-2 py-1 text-sm sm:grid-cols-[7rem_auto_minmax(0,1fr)_auto]';
    const fact = (k) => `<span data-f="${k}" class="mr-3"><span class="text-base-content/40">${k}</span> <span class="font-mono"></span></span>`;
    const note = (k) => `<span data-f="${k}" class="mr-3"><span class="text-base-content/40">${k}</span> <span class="text-base-content/80"></span></span>`;
    const btn = (k, icon, tip) => `<button type="button" data-b="${k}" class="btn btn-ghost btn-xs btn-square shrink-0 aria-pressed:bg-base-300" ` +
      `aria-label="${tip}" data-title-tip="${tip}">${icon}</button>`;
    // EXCEL'S FORMULA BAR, in its parts: the name box, the fx mark, and the
    // field that holds what the active cell holds, a formula or a value. Both
    // boxes are drawn empty before anything is selected, so the bar reads as
    // a formula bar from the moment the sheet opens. No ✕ and ✓: nothing is
    // edited here.
    band.innerHTML =
      `<div class="flex h-6 items-center rounded-sm border border-base-300 bg-base-100 px-1.5 font-mono text-xs">` +
        `<span data-f="at" class="truncate"></span></div>` +
      `<span class="px-1 font-serif text-base italic text-base-content/50" aria-hidden="true">fx</span>` +
      `<div class="flex min-h-6 min-w-0 items-center rounded-sm border border-base-300 bg-base-100 px-2 group-data-[open]:py-0.5">` +
        `<span data-f="formula" class="min-w-0 truncate font-mono text-[13px] group-data-[open]:whitespace-normal group-data-[open]:break-all"></span>` +
        `<span data-f="value" class="min-w-0 truncate group-data-[open]:whitespace-normal group-data-[open]:break-words"></span>` +
        // THE ONE FIGURE THAT EARNS THE ROW, kept on it, small: a formula's
        // result, a stored value the format rounds, or a range's size, count
        // and sum (Excel's status-bar figures). Everything else waits behind
        // the caret, so the bar stays one row.
        `<span data-f="sum" class="ml-auto max-w-[40%] shrink-0 truncate pl-2 font-mono text-xs text-base-content/50 sm:max-w-[60%]"></span>` +
        `<i data-f="mark" class="ph ph-chat-text shrink-0 pl-1 text-sm text-base-content/50" hidden></i></div>` +
      `<span class="flex items-center gap-0.5">` +
        btn('more', '<i class="ph ph-caret-down text-base group-data-[open]:rotate-180"></i>', 'Show all of what the cell says') +
        btn('copy', '<i class="ph ph-copy text-base"></i><i class="ph ph-check text-base text-success" hidden></i>' +
          '<i class="ph ph-warning text-base text-error" hidden></i>', 'Copy values or formulas') +
        btn('fx', '<i class="ph ph-highlighter text-base"></i>', 'Tint the cells that hold a formula') +
      `</span>` +
      `<div data-f="facts" class="col-start-3 col-span-2 hidden pt-0.5 text-xs text-base-content/60 group-data-[open]:block">` +
        FACTS_CELL.map(fact).join('') + FACTS_RANGE.map(fact).join('') + NOTES.map(note).join('') +
      `</div>`;
    root.prepend(band);
    const copyBtn = band.querySelector('[data-b="copy"]');
    const [iconCopy, iconOk, iconFail] = copyBtn.querySelectorAll('i');
    // The formulas toggle marks the pane rather than the table, so it holds
    // across a switch of sheet, which draws a new table into the same pane.
    const fxBtn = band.querySelector('[data-b="fx"]');
    fxBtn.addEventListener('click', () => {
      const on = !pane.hasAttribute('data-show-fx');
      pane.toggleAttribute('data-show-fx', on);
      fxBtn.setAttribute('aria-pressed', String(on));
    });
    const moreBtn = band.querySelector('[data-b="more"]');
    moreBtn.addEventListener('click', () => {
      const on = !band.hasAttribute('data-open');
      band.toggleAttribute('data-open', on);
      moreBtn.setAttribute('aria-pressed', String(on));
    });
    const slot = Object.fromEntries([...band.querySelectorAll('[data-f]')].map(el => [el.getAttribute('data-f'), el]));
    // A slot shows when it has something to say. A fact or a note writes its
    // value into its last child, after the label.
    const put = (k, v) => {
      const el = slot[k], has = v != null && v !== '';
      el.hidden = !has;
      if (!has) return;
      (el.matches('[data-f="at"],[data-f="formula"],[data-f="value"],[data-f="sum"]') ? el : el.lastElementChild).textContent = String(v);
    };

    let index = null, rowsBy = null, cellsBy = null, byPos = null, rowList = null;
    let anchor = null, focus = null, mode = 'cell';
    let painted = new Set(), lit = new Set(), cur = null;
    // WHAT THE ACTIVE CELL'S FORMULA READS: its ranges (xlsxKit.cellRefs),
    // for the Follow reference items, and the drawn cells of those on this
    // sheet, which carry `data-ref` (the tint) while the cell is selected.
    let reads = [], tinted = new Set();

    const colOf = (letters) => [...letters].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
    const parse = (a) => { const m = /^([A-Z]+)(\d+)$/.exec(a || ''); return m ? { r: +m[2], c: colOf(m[1]) } : null; };
    // Alpine's MutationObserver also watches the whole document, for
    // directives arriving as attributes, and none of these cells carries one.
    // `_x_ignoreMutationObserver` is the per-element flag its handler checks
    // first. It is Alpine's internal, so if it is ever dropped the selection
    // gets slower, not wrong.
    const build = () => {
      if (index) return;
      index = [];
      for (const td of pane.querySelectorAll('td[data-c]')) {
        td._x_ignoreMutationObserver = true;
        const p = parse(td.getAttribute('data-c'));
        if (p) index.push({ td, r: p.r, c: p.c, r2: p.r + (td.rowSpan || 1) - 1, c2: p.c + (td.colSpan || 1) - 1 });
      }
      for (const th of pane.querySelectorAll('th')) th._x_ignoreMutationObserver = true;
      const { s, layout } = ctx();
      rowsBy = new Map((s?.rows || []).map(r => [r.row, r]));
      cellsBy = new Map();
      for (const row of layout?.rows || []) for (const c of row.cells) cellsBy.set(`${row.row}:${c.col}`, c);
      byPos = new Map(index.map(x => [`${x.r}:${x.c}`, x]));
      // The DRAWN rows, in order: a hidden row is not on the page, so the
      // arrows step over it the way Excel's do.
      rowList = (layout?.rows || []).map(r => r.row);
    };
    // The drawn cell at a position, which inside a merge is the merge's anchor.
    const cellAt = (r, c) => {
      const hit = byPos.get(`${r}:${c}`);
      if (hit) return hit;
      const m = (ctx().s?.merges || []).find(x => r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2);
      return m ? byPos.get(`${m.r1}:${m.c1}`) || null : null;
    };
    const drawn = () => {
      const rows = ctx().layout?.rows || [];
      return { r1: rows[0]?.row || 1, r2: rows[rows.length - 1]?.row || 1, c2: Math.max(0, ctx().layout?.maxCol ?? 0) };
    };
    // The rectangle selected, grown to cover any merge it cuts through, the
    // way Excel grows a selection that starts inside a merged block.
    const rect = () => {
      if (!anchor) return null;
      const d = drawn();
      let r1 = Math.min(anchor.r, focus.r), r2 = Math.max(anchor.r2 ?? anchor.r, focus.r2 ?? focus.r);
      let c1 = Math.min(anchor.c, focus.c), c2 = Math.max(anchor.c2 ?? anchor.c, focus.c2 ?? focus.c);
      if (mode === 'row' || mode === 'all') { c1 = 0; c2 = d.c2; }
      if (mode === 'col' || mode === 'all') { r1 = d.r1; r2 = d.r2; }
      for (let grew = true; grew;) {
        grew = false;
        for (const m of ctx().s?.merges || []) {
          if (m.r2 < r1 || m.r1 > r2 || m.c2 < c1 || m.c1 > c2) continue;
          if (m.r1 < r1) { r1 = m.r1; grew = true; }
          if (m.r2 > r2) { r2 = m.r2; grew = true; }
          if (m.c1 < c1) { c1 = m.c1; grew = true; }
          if (m.c2 > c2) { c2 = m.c2; grew = true; }
        }
      }
      return { r1, r2, c1, c2 };
    };
    const addr = (r, c) => kit.colLetter(c) + r;
    const span = (q) => q.r1 === q.r2 && q.c1 === q.c2 ? addr(q.r1, q.c1) : `${addr(q.r1, q.c1)}:${addr(q.r2, q.c2)}`;
    // THE SELECTION AS DATA, for whatever reads it next (a "use this row as
    // headings" in the workbench was the one named): a plain rectangle in
    // sheet coordinates, rows from 1 and columns from 0 as the kit counts
    // them, the cell that is active, and how it was made, since a whole row
    // or column is a different statement from a range that happens to span
    // one. A fresh object each time, so a reader can keep it.
    const range = () => {
      const q = rect();
      if (!q) return null;
      return {
        sheet: ctx().name || ctx().s?.name || '',
        r1: q.r1, c1: q.c1, r2: q.r2, c2: q.c2,
        address: span(q),
        active: addr(anchor.r, anchor.c),
        kind: mode,
      };
    };

    const paint = () => {
      const q = rect();
      const next = new Set(), nextLit = new Set();
      if (q) {
        for (const x of index) if (x.r <= q.r2 && x.r2 >= q.r1 && x.c <= q.c2 && x.c2 >= q.c1) next.add(x.td);
        // The headers the selection covers are lit, except along a whole row
        // or column, where every header on the other axis would be: the tint
        // already says it, and on the Ledger that doubled a column's cost.
        const heads = pane.querySelectorAll('thead th');
        if (mode !== 'row') for (let c = q.c1; c <= q.c2; c++) if (heads[c + 1]) nextLit.add(heads[c + 1]);
        if (mode !== 'col') for (const th of pane.querySelectorAll('tbody th')) {
          const n = Number(th.dataset.r ?? th.textContent);
          if (n >= q.r1 && n <= q.r2) nextLit.add(th);
        }
      }
      for (const el of painted) if (!next.has(el)) el.removeAttribute('data-sel');
      for (const el of next) if (!painted.has(el)) el.setAttribute('data-sel', '');
      for (const el of lit) if (!nextLit.has(el)) el.removeAttribute('data-sel');
      for (const el of nextLit) if (!lit.has(el)) el.setAttribute('data-sel', '');
      painted = next; lit = nextLit;
      cur?.removeAttribute('data-cur');
      cur = anchor?.td || null;
      cur?.setAttribute('data-cur', '');
      root.toggleAttribute('data-owns-arrows', !!anchor);
      inspect(q);
      precedents(q);
      onChange?.(range());
    };

    // THE CELLS A FORMULA READS, tinted while it is the one cell selected,
    // the way Excel colours a formula's references when it is edited. Only
    // this sheet's: a range on another sheet is in the Follow reference list.
    // A filled-down cell's own references (formulaFor), not its master's.
    const precedents = (q) => {
      reads = [];
      const next = new Set();
      const one = q && anchor && (mode === 'cell') && (
        (q.r1 === q.r2 && q.c1 === q.c2) ||
        (ctx().s?.merges || []).some(m => m.r1 === q.r1 && m.c1 === q.c1 && m.r2 === q.r2 && m.c2 === q.c2));
      if (one && kit.cellRefs) {
        const { s, xl, name } = ctx();
        const text = kit.formulaFor(s, rowsBy.get(anchor.r), anchor.c);
        if (text) reads = kit.cellRefs(text, { names: xl?.definedNames || [], local: s?.index });
        const here = ViewRegistry.normText(name || s?.name || '');
        for (const ref of reads) {
          if (ref.external != null || (ref.sheet && ViewRegistry.normText(ref.sheet) !== here)) continue;
          for (const x of index) if (x.r <= ref.r2 && x.r2 >= ref.r1 && x.c <= ref.c2 && x.c2 >= ref.c1) next.add(x.td);
        }
      }
      for (const el of tinted) if (!next.has(el)) el.removeAttribute('data-ref');
      for (const el of next) if (!tinted.has(el)) el.setAttribute('data-ref', '');
      tinted = next;
    };

    // What the bar says. The name box names the selection; the field holds
    // the ACTIVE cell's formula or value, as Excel's does, so a range still
    // shows the cell it was started from. Below: for one cell (a merge counts
    // as one) its shown and stored value, format and merge, and any note on
    // it; for a range its size, count, average and sum.
    const inspect = (q) => {
      copyBtn.disabled = !q;
      if (!q) {
        for (const k of ['at', 'formula', 'value', 'sum', ...FACTS]) put(k, '');
        slot.mark.hidden = true;
        return;
      }
      const { s, xl } = ctx();
      const merge = (s?.merges || []).find(m => m.r1 === q.r1 && m.c1 === q.c1 && m.r2 === q.r2 && m.c2 === q.c2);
      const one = merge || (q.r1 === q.r2 && q.c1 === q.c2);
      const ar = one ? q.r1 : anchor.r, ac = one ? q.c1 : anchor.c;
      const row = rowsBy.get(ar), cell = cellsBy.get(`${ar}:${ac}`);
      const formula = kit.formulaText(s, row, ac);
      const shown = cell?.text ?? '';
      put('at', span(q));
      put('formula', formula);
      put('value', formula ? '' : shown);
      for (const k of FACTS) put(k, '');
      if (one) {
        const raw = row?.cells?.[ac];
        const fmt = kit.cellFormat(xl, row?.styles?.[ac]);
        const n = cell?.note;
        put('Shown', formula ? shown : '');
        put('Stored', raw != null && String(raw) !== shown ? String(raw) : '');
        put('Format', fmt?.code && fmt.code !== 'General' ? fmt.code : '');
        put('Merged', merge ? span(q) : '');
        put('Comment', n?.comment ? [n.comment.author, n.comment.text].filter(Boolean).join(': ') : '');
        put('Instruction', [n?.title, n?.prompt].filter(Boolean).join(': '));
        put('Choices', n?.options ? n.options.join(', ') : '');
        put('sum', formula ? (shown && '= ' + shown) : (raw != null && String(raw) !== shown ? 'stored ' + raw : ''));
        slot.mark.hidden = !n;
        return;
      }
      slot.mark.hidden = true;
      let count = 0, nums = 0, sum = 0;
      for (const r of ctx().layout?.rows || []) {
        if (r.row < q.r1 || r.row > q.r2) continue;
        const src = rowsBy.get(r.row);
        for (let c = q.c1; c <= q.c2; c++) {
          const v = src?.cells?.[c];
          if (v == null || v === '') continue;
          count++;
          if (cellsBy.get(`${r.row}:${c}`)?.numeric) { nums++; sum += Number(v); }
        }
      }
      // Six places for a sum of small figures (shares, rates), two once it is
      // money-sized, where the trailing digits are float noise.
      const fig = (n) => n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 2 : 6 });
      const size = `${q.r2 - q.r1 + 1}R × ${q.c2 - q.c1 + 1}C`;
      put('Size', size);
      put('Count', count);
      put('Average', nums ? (sum / nums).toLocaleString(undefined, { maximumFractionDigits: 2 }) : '');
      put('Sum', nums ? fig(sum) : '');
      put('sum', [size, 'Count ' + count, nums ? 'Sum ' + fig(sum) : ''].filter(Boolean).join(' · '));
    };

    // THE SELECTION AS TEXT EXCEL PASTES: tabs between cells, a line per row,
    // each cell as it is SHOWN, which is what Excel itself puts on the
    // clipboard for another program. A merge's value sits in its first cell
    // and the cells it covers are empty, as in Excel. Only drawn rows: a
    // hidden row is not on the page, and a sheet past the draw cap copies as
    // far as it was drawn.
    //
    // `formulas`: a cell that computes is written as its own formula instead,
    // '=' and all, which Excel enters as a formula when it reads the paste. A
    // filled-down cell gets its own references, not its master's
    // (xlsxKit.formulaFor). The references are the source's: pasted somewhere
    // else, a formula points at the same addresses, since a text paste
    // carries no origin for Excel to shift from.
    const tsv = (formulas) => {
      const q = rect();
      if (!q) return '';
      const s = ctx().s;
      const quote = (t) => /[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      const lines = [];
      for (const row of ctx().layout?.rows || []) {
        if (row.row < q.r1 || row.row > q.r2) continue;
        const src = rowsBy.get(row.row);
        const out = [];
        for (let c = q.c1; c <= q.c2; c++) {
          const shown = cellsBy.get(`${row.row}:${c}`)?.text ?? '';
          out.push(quote((formulas && src && kit.formulaFor(s, src, c)) || shown));
        }
        lines.push(out.join('\t'));
      }
      return lines.join('\n');
    };
    const write = async (text) => {
      if (!text) return false;
      try { return window.io?.copy ? !!(await window.io.copy(text)) : (await navigator.clipboard.writeText(text), true); } catch { return false; }
    };
    const copy = async (formulas) => {
      const ok = await write(tsv(formulas));
      iconCopy.hidden = true; iconOk.hidden = !ok; iconFail.hidden = ok;
      setTimeout(() => { iconCopy.hidden = false; iconOk.hidden = iconFail.hidden = true; }, 1200);
      return ok;
    };
    // THE COPY MENU, from the bar's copy button and from a right-click on the
    // sheet: the values as shown, or the formulas where cells compute. Both
    // paste into Excel cell for cell. The button opens it too because a touch
    // screen has no right-click. kits/row-menu.js draws it; a page without
    // that kit copies values from the button, as before.
    if (!window.rowMenu) ViewRegistry.loadLib?.('kits/row-menu.js')?.catch?.(() => {});
    const hasFormulas = () => {
      const q = rect();
      if (!q) return false;
      for (let r = q.r1; r <= q.r2; r++) {
        const f = rowsBy.get(r)?.formulas;
        if (f) for (let c = q.c1; c <= q.c2; c++) if (f[c]) return true;
      }
      return false;
    };
    const menu = (x, y) => {
      if (!anchor) return false;
      if (!window.rowMenu?.open) return false;
      const done = (ok) => (ok ? 'Copied' : 'Copy failed');
      // FOLLOW REFERENCE: each range the active cell's formula reads, as the
      // formula writes it, a name with the range it stands for. Picking one
      // selects that range, on its own sheet. Another workbook's are left out,
      // since there is nowhere here to go.
      const here = reads.filter(r => r.external == null);
      const follow = opts.follow && here.length ? [
        { heading: 'Follow reference' },
        ...here.map(r => ({
          label: r.name ? `${r.text} (${r.sheet ? r.sheet + '!' : ''}${r.address})` : r.text,
          icon: 'ph-arrow-bend-down-right',
          run: () => { opts.follow(r); },
        })),
      ] : [];
      window.rowMenu.open({ x, y, square: true, items: [
        ...(follow.length ? [{ heading: 'Copy' }] : []),
        { label: 'Copy values', icon: 'ph-copy', run: () => copy(false).then(done) },
        ...(hasFormulas() ? [{ label: 'Copy with formulas', icon: 'ph-function', run: () => copy(true).then(done) }] : []),
        // A host's own items about the selection (the workbook's range
        // notes: Add note, Copy notes), after the copies.
        ...(opts.more ? opts.more(range()) || [] : []),
        ...follow,
      ] });
      return true;
    };
    copyBtn.addEventListener('click', () => {
      const r = copyBtn.getBoundingClientRect();
      if (!menu(r.left, r.bottom + 4)) copy(false);
    });
    // A right-click outside the selection moves it to the cell first, as
    // Excel's does, so the menu is always about what is highlighted.
    pane.addEventListener('contextmenu', (e) => {
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      if (cell.tagName === 'TD') {
        const p = parse(cell.getAttribute('data-c')), q = rect();
        if (!q || p.r < q.r1 || p.r > q.r2 || p.c < q.c1 || p.c > q.c2) pick(cell, false);
      }
      if (menu(e.clientX, e.clientY)) e.preventDefault();
    });

    // What a press on `cell` selects, or with `ext` how it grows the
    // selection already there. One reading for a tap, a click, a shift-click
    // and each cell a drag passes over, so they cannot disagree. A drag that
    // began on a row number or a column letter keeps selecting whole rows or
    // columns when it moves out over the cells, as Excel's does.
    const pick = (cell, ext) => {
      ext = ext && anchor;
      const header = cell.tagName === 'TH';
      if (!header && ext && (mode === 'row' || mode === 'col')) {
        const p = parse(cell.getAttribute('data-c'));
        focus = mode === 'row' ? { r: p.r, c: 0 } : { r: 1, c: p.c };
      } else if (!header) {
        const p = parse(cell.getAttribute('data-c'));
        const at = { td: cell, r: p.r, c: p.c, r2: p.r + (cell.rowSpan || 1) - 1, c2: p.c + (cell.colSpan || 1) - 1 };
        if (ext && mode === 'cell') focus = at;
        else { anchor = focus = at; mode = 'cell'; }
      } else if (cell.closest('thead')) {
        const i = [...cell.parentElement.children].indexOf(cell) - 1;
        const at = i < 0 ? { r: 1, c: 0 } : { r: 1, c: i };
        if (i < 0) { anchor = focus = at; mode = 'all'; }
        else if (ext && mode === 'col') focus = at;
        else if (ext && mode === 'cell') return;
        else { anchor = focus = at; mode = 'col'; }
      } else {
        const at = { r: Number(cell.dataset.r ?? cell.textContent), c: 0 };
        if (ext && mode === 'row') focus = at;
        else if (ext && mode === 'cell') return;
        else { anchor = focus = at; mode = 'row'; }
      }
      paint();
      if (!pane.contains(document.activeElement)) pane.focus({ preventScroll: true });
    };
    const cellOf = (t) => {
      const cell = t instanceof Element && !t.closest('a, [data-ol]') ? t.closest('td[data-c], th') : null;
      return cell && pane.contains(cell) ? cell : null;
    };

    // A PICTURE OR CHART CAN BE PICKED UP. A press on one brings it in front
    // of the other drawings and rings it, and a mouse or pen drag moves it.
    // The move lives only in this view: a redraw puts every drawing back at
    // its anchor. A press on a cell puts the picked one down where it lies.
    // These listeners capture, so a press on a drawing never selects the cell
    // it is anchored in.
    const picOf = (t) => t instanceof Element ? t.closest('td.img > img, td.img > .xl-chart-container') : null;
    let picked = null;
    const putDown = () => { picked?.removeAttribute('data-picked'); picked = null; };
    pane.addEventListener('pointerdown', (e) => {
      const pic = picOf(e.target);
      if (!pic) { putDown(); return; }
      e.stopPropagation(); e.preventDefault();
      if (picked !== pic) { putDown(); picked = pic; pic.setAttribute('data-picked', ''); }
      if (e.pointerType === 'touch') return;
      const x0 = e.clientX, y0 = e.clientY;
      const [tx, ty] = (pic.dataset.at || '0,0').split(',').map(Number);
      pic.setPointerCapture?.(e.pointerId);
      const move = (m) => {
        const x = tx + m.clientX - x0, y = ty + m.clientY - y0;
        pic.dataset.at = `${x},${y}`;
        pic.style.translate = `${x}px ${y}px`;
      };
      const up = () => ['pointermove', 'pointerup', 'pointercancel']
        .forEach((t, i) => pic.removeEventListener(t, i ? up : move));
      pic.addEventListener('pointermove', move);
      pic.addEventListener('pointerup', up);
      pic.addEventListener('pointercancel', up);
    }, true);
    for (const t of ['mousedown', 'click', 'dragstart']) pane.addEventListener(t, (e) => {
      if (!picOf(e.target)) return;
      e.stopPropagation();
      if (t === 'dragstart') e.preventDefault();
    }, true);

    // A DRAG SELECTS CELLS, NOT TEXT, with a mouse. The press is taken
    // (`preventDefault` on mousedown is what stops the browser starting a text
    // selection), the cell under the pointer extends the range as it moves,
    // and a pointer held past the sheet's edge scrolls it, so a range can be
    // longer than the screen. A finger is left alone: on a touch screen a
    // drag is how the sheet scrolls, and a tap still selects through `click`.
    let drag = null;
    const under = (x, y) => {
      // Held inside the pane, below the column letters and right of the row
      // numbers, so a pointer dragged past an edge still names a cell.
      const box = pane.getBoundingClientRect();
      const top = pane.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top;
      const left = pane.querySelector('tbody th')?.getBoundingClientRect().right ?? box.left;
      const cx = Math.min(Math.max(x, left + 2), box.left + pane.clientWidth - 2);
      const cy = Math.min(Math.max(y, top + 2), box.top + pane.clientHeight - 2);
      return cellOf(document.elementFromPoint(cx, cy));
    };
    const follow = () => {
      if (!drag) return;
      const box = pane.getBoundingClientRect();
      const edge = (v, lo, hi) => (v < lo ? v - lo : v > hi ? v - hi : 0);
      const dx = edge(drag.x, box.left, box.left + pane.clientWidth);
      const dy = edge(drag.y, box.top, box.top + pane.clientHeight);
      if (dx || dy) {
        pane.scrollLeft += Math.max(-40, Math.min(40, dx));
        pane.scrollTop += Math.max(-40, Math.min(40, dy));
        const cell = under(drag.x, drag.y);
        if (cell && cell !== drag.last) { drag.last = cell; pick(cell, true); }
      }
      drag.raf = requestAnimationFrame(follow);
    };
    const onMove = (e) => {
      if (!drag) return;
      drag.x = e.clientX; drag.y = e.clientY;
      const cell = under(e.clientX, e.clientY);
      if (cell && cell !== drag.last) { drag.last = cell; drag.moved = true; pick(cell, true); }
    };
    const onUp = () => {
      if (!drag) return;
      cancelAnimationFrame(drag.raf);
      drag = null;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
    // The click that follows a press the drag already handled is skipped:
    // repeating it would collapse a range dragged back to its first cell.
    let pressed = false;
    pane.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !cellOf(e.target)) return;
      e.preventDefault();
    });
    pane.addEventListener('pointerdown', (e) => {
      pressed = false;
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      pick(cell, e.shiftKey);
      pressed = true;
      drag = { x: e.clientX, y: e.clientY, last: cell, moved: false };
      drag.raf = requestAnimationFrame(follow);
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
    pane.addEventListener('click', (e) => {
      if (pressed) { pressed = false; return; }
      const cell = cellOf(e.target);
      if (!cell) return;
      build();
      pick(cell, e.shiftKey);
    });

    // THE ARROWS MOVE THE SELECTION, as in Excel: a plain arrow moves the
    // active cell, Shift+arrow grows the range from it. A merged block is one
    // stop, left from its far edge; a hidden row is skipped. Ctrl or Cmd with
    // an arrow jumps to the edge of the data (sheetEdge), and with Shift grows
    // the range there. Alt+arrow is left alone, for the browser.
    //
    // Claimed only while something is selected. Without a selection the
    // arrows pass on, and in the Stage reader that is the deck paging between
    // files; with one, `preventDefault` is how the deck learns the key was
    // taken, since its handler skips a key already handled.
    //
    // TWO HOSTS LISTEN EARLIER, so the selection also says it holds the keys.
    // A strip's arrows (swipeDeck.keys, the Files view's file strip) are
    // heard on window in the capture phase, before this listener, and defer
    // to an element marked `data-owns-arrows` under the pointer or holding
    // focus; the root carries that mark while a cell is selected. A press on
    // a cell also moves focus to the pane, since the cell's mousedown is
    // cancelled (no text selection) and focus would otherwise stay where it
    // was, in the Files view's tree, whose Up and Down walk its files.
    const filled = (r, c) => {
      const x = cellAt(r, c);
      const v = x && rowsBy.get(x.r)?.cells?.[x.c];
      return v != null && v !== '';
    };
    const jump = (from, key) => {
      const across = key === 'ArrowLeft' || key === 'ArrowRight';
      const d = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
      const line = across ? Array.from({ length: drawn().c2 + 1 }, (_, i) => i) : rowList;
      const edge = across ? (d > 0 ? from.c2 ?? from.c : from.c) : (d > 0 ? from.r2 ?? from.r : from.r);
      const start = line.indexOf(edge);
      if (start < 0) return from;
      const at = (v) => (across ? cellAt(from.r, v) : cellAt(v, from.c));
      let k = ViewRegistry.sheetEdge(line.length, start, d, (k) => (across ? filled(from.r, line[k]) : filled(line[k], from.c)));
      // A position with no cell of its own (text spilled over it) is walked
      // back toward where the jump began.
      while (k !== start && !at(line[k])) k -= d;
      return at(line[k]) || from;
    };
    const step = (from, key) => {
      const d = drawn();
      let r = from.r, c = from.c;
      if (key === 'ArrowRight') c = Math.min(d.c2, (from.c2 ?? from.c) + 1);
      else if (key === 'ArrowLeft') c = Math.max(0, from.c - 1);
      else {
        const i = rowList.indexOf(key === 'ArrowDown' ? (from.r2 ?? from.r) : from.r);
        r = rowList[Math.max(0, Math.min(rowList.length - 1, i + (key === 'ArrowDown' ? 1 : -1)))] ?? r;
      }
      return cellAt(r, c) || from;
    };
    // The moved cell kept in view, clear of whatever is stuck over the pane:
    // the column letters and any frozen rows above, the row numbers and any
    // frozen columns to the left. A cell that is itself frozen is always in
    // view along the axis it is frozen on, and arriving on it takes the pane
    // back to that axis's start, as Excel does after a Ctrl+Up from the foot
    // of a long sheet: the frozen rows sit over the rows that follow them.
    const keep = (td) => {
      const box = pane.getBoundingClientRect(), at = td.getBoundingClientRect();
      const stuck = td.style.position === 'sticky';
      if (stuck && td.style.top) pane.scrollTop = 0;
      if (stuck && td.style.left) pane.scrollLeft = 0;
      if (!(stuck && td.style.top)) {
        let top = pane.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top;
        for (const th of pane.querySelectorAll('tbody th[style]')) top = Math.max(top, th.getBoundingClientRect().bottom);
        const bottom = box.top + pane.clientHeight;
        if (at.top < top) pane.scrollTop -= top - at.top;
        else if (at.bottom > bottom) pane.scrollTop += at.bottom - bottom;
      }
      if (!(stuck && td.style.left)) {
        let left = td.parentElement.querySelector('th')?.getBoundingClientRect().right ?? box.left;
        for (const x of td.parentElement.querySelectorAll('td[style*="left:"]')) if (x !== td) left = Math.max(left, x.getBoundingClientRect().right);
        const right = box.left + pane.clientWidth;
        if (at.left < left) pane.scrollLeft -= left - at.left;
        else if (at.right > right) pane.scrollLeft += at.right - right;
      }
    };
    const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

    // Ctrl or Cmd+C copies the selection, unless the reader has text selected
    // or is typing, where the key is theirs. Only for the sheet on screen and
    // in the deck on top: a deck builds its neighbours ahead, so another
    // workbook's sheet can be mounted and selected off to the side, and a
    // deck drilled over this one owns the keys while it is there.
    const onKey = (e) => {
      if (!root.isConnected) return document.removeEventListener('keydown', onKey);
      if (!anchor || e.defaultPrevented) return;
      const arrow = ARROWS.has(e.key) && !e.altKey;
      const copyKey = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c';
      if (!arrow && !copyKey) return;
      const a = document.activeElement;
      if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
      const box = root.getBoundingClientRect();
      if (!box.width || box.right <= 0 || box.left >= window.innerWidth) return;
      const top = window.swipeDeck?.top?.();
      if (top?.el && !top.el.contains(root)) return;
      if (copyKey) {
        if (String(window.getSelection?.() || '')) return;
        e.preventDefault();
        return copy();
      }
      e.preventDefault();
      build();
      // A whole row or column steps from its first drawn cell, the one Excel
      // makes active when a header is clicked.
      if (mode !== 'cell') {
        const first = cellAt(mode === 'row' ? anchor.r : drawn().r1, mode === 'col' ? anchor.c : 0);
        if (!first) return;
        anchor = focus = first; mode = 'cell';
      }
      const move = e.ctrlKey || e.metaKey ? jump : step;
      if (e.shiftKey) focus = move(focus, e.key);
      else anchor = focus = move(anchor, e.key);
      paint();
      if (focus.td) keep(focus.td);
    };
    document.addEventListener('keydown', onKey);
    // Focusable without joining the tab order, and without a focus ring: the
    // selection is what shows where the keys go.
    if (!pane.hasAttribute('tabindex')) pane.tabIndex = -1;
    pane.style.outline = 'none';
    inspect(null);

    return {
      reset: () => { root.removeAttribute('data-owns-arrows'); index = null; anchor = focus = null; painted = new Set(); lit = new Set(); cur = null; reads = []; tinted = new Set(); inspect(null); onChange?.(null); },
      select: (td, to) => {
        build();
        const p = parse(td?.getAttribute?.('data-c'));
        if (!p) return;
        anchor = focus = { td, r: p.r, c: p.c, r2: p.r + (td.rowSpan || 1) - 1, c2: p.c + (td.colSpan || 1) - 1 };
        // The far corner, held to what is drawn: a whole column reaches row
        // 1,048,576 and a sheet draws to its last used row.
        const q = parse(to);
        if (q) {
          const d = drawn();
          const r = Math.max(d.r1, Math.min(q.r, d.r2)), c = Math.min(q.c, d.c2);
          focus = cellAt(r, c) || { r, c };
        }
        mode = 'cell';
        paint();
      },
      range,
      tsv,
    };
  },

  // The column keys across EVERY row, in sheet order, with Row first. The
  // union is the point: sheetRows emits a key per cell present, so a row that
  // starts at column D contributes D even when row 1 stopped at A.
  sheetFields(rows) {
    const seen = new Set();
    for (const r of rows) for (const k of Object.keys(r)) seen.add(k);
    seen.delete('Row');
    const index = (letters) => [...letters].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0);
    return ['Row', ...[...seen].sort((a, b) => index(a) - index(b))];
  },

  // ---- the notes panel ----------------------------------------------------
  //
  // A drawer over the sheet listing every comment, instruction and choice list
  // in the workbook. It is the answer to the thing Excel makes hard: the notes
  // exist one hover at a time and there is no view that holds them together.
  //
  // The control lives in the viewer's own header (`host.controls`), the slot
  // the table mode uses for its filter toggle, so the pane keeps the whole of
  // its height for the sheet.
  NOTE_KIND: {
    comment: { label: 'Comment', dot: '#dc2626' },
    list: { label: 'Choices', dot: '#64748b' },
    instruction: { label: 'Instruction', dot: '#94a3b8' },
  },

  mountNotesPanel(host, xl, root, locate) {
    const slot = host?.controls;
    if (!slot || !root) return null;
    const notes = window.xlsxKit.workbookNotes(xl);
    if (!notes.length) return null;

    // THE PANEL COVERS THE SHEET TABS, not just the grid under them. Its list
    // is the WHOLE workbook's notes (xlsxKit.workbookNotes reads every sheet),
    // so leaving the per-sheet tab strip showing beside it says the opposite:
    // it reads as a filter on the open tab, and tapping a tab switches a sheet
    // the reader cannot see, which is a dead control. Mounted on the mode root
    // rather than the stage so the strip goes under it.
    //
    // z-10, not z-20. The header's own menus are z-30 and must open over this;
    // at z-20 against their old z-[1] the mode drawer swallowed them, so the
    // control was reachable and the list it opened was not.
    const panel = document.createElement('div');
    panel.className = 'absolute inset-0 z-10 overflow-auto bg-base-100 hidden';
    panel.setAttribute('data-sheet', 'notes');
    const esc = this.esc;
    // One row per note: where it is, what kind it is, who wrote it, what it
    // says. No counts and no summary line; the list is its own measure.
    // The sheet name is written once per run of rows on it, so the column reads
    // as a grouping rather than as the same string thirteen times: the fee
    // form's whole instruction set is one sheet, and repeating its name down
    // the list is the loudest thing on the panel.
    panel.innerHTML = `<table class="w-full text-sm">${notes.map((n, i) => {
      const kind = this.NOTE_KIND[n.kind] || this.NOTE_KIND.instruction;
      const head = [n.author, n.title].filter(Boolean).join(' · ');
      const opens = i === 0 || notes[i - 1].sheet !== n.sheet;
      return `<tr class="border-b border-base-200 align-top hover:bg-base-200 cursor-pointer" data-note-row="${i}">
        <td class="py-1.5 pl-3 pr-2 whitespace-nowrap font-mono text-xs text-base-content/60">
          <span class="inline-block w-2 h-2 rounded-full align-middle mr-1.5" style="background:${kind.dot}"></span>${opens ? esc(n.sheet) : ''}
        </td>
        <td class="py-1.5 pr-3 whitespace-nowrap font-mono text-xs">${esc(n.span || n.cell)}</td>
        <td class="py-1.5 pr-3">${head ? `<span class="text-base-content/60">${esc(head)}</span> ` : ''}${
          esc(n.text || (n.options ? 'One of: ' + n.options.slice(0, 12).join(', ') : kind.label))}</td>
      </tr>`;
    }).join('')}</table>`;
    // The root is `flex flex-col`, so an absolutely positioned child needs it
    // to be a containing block; the stage was already `relative` and the root
    // was not.
    root.classList.add('relative');
    root.append(panel);

    const btn = this.headerBtn('ph-note', `Notes in this workbook (${notes.length})`, () => {
      panel.classList.toggle('hidden');
      btn.classList.toggle('text-primary', !panel.classList.contains('hidden'));
    });
    slot.append(btn);

    // A row is a cite. Closing the panel is part of landing: the point of the
    // list is to get to the cell, and a drawer left open covers the answer.
    panel.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-note-row]');
      if (!row) return;
      const n = notes[Number(row.getAttribute('data-note-row'))];
      if (!n) return;
      panel.classList.add('hidden');
      btn.classList.remove('text-primary');
      await locate({ sheet: n.sheet, cell: n.cell || null });
    });
    return panel;
  },

  // ---- range notes ----------------------------------------------------------
  //
  // Notes a reader leaves on a range of cells, kept in the notes store
  // (kits/notes.js) under the subject kits/range-notes.js builds, so they are
  // app notes like any other: the Activity and Lists views read them too.
  // Four parts: Add note and Copy notes in the selection's menu, a corner
  // mark on each annotated cell with the notes on hover (a tap on one cell
  // shows them in a strip under the sheet), and a panel listing every range
  // note on the file with Copy all.
  //
  // Reading needs a token, since the store is a private repo; without one the
  // menu still offers Add note and says why it cannot. A file with no repo
  // behind it (a local file) has no subject, so it gets none of this.
  //
  // Notes that could not be read are said in the strip under the sheet, which
  // is there to see without a tap: a sheet with no marks and nothing said
  // reads as one nobody has annotated.
  //
  // `book` ({ xl, sheets, tabs }, optional) reaches past the sheet drawn now:
  // each sheet tab holding notes shows their count, and a note on a sheet
  // not drawn is checked for changed cells against that sheet's layout.
  async mountRangeNotes(f, host, root, pane, ctx, locate, stale, book) {
    if (!f?.repo || !f?.name || f.local || !root || !pane) return null;
    const esc = this.esc;
    // The strip under the sheet: the notes on the one cell a tap selected.
    const strip = document.createElement('div');
    strip.setAttribute('data-sheet', 'range-notes-strip');
    strip.className = 'shrink-0 border-t border-base-300 bg-base-100 px-3 py-1.5 text-sm max-h-32 overflow-auto';
    strip.hidden = true;
    root.querySelector('[data-sheet="stage"]')?.after(strip);
    let unread = '';   // what the strip and the panel say when the notes did not read, or ''
    const failed = (what, e) => {
      window.__note?.(e, { where: 'alpineComponents/viewer.js', why: 'The range notes on ' + f.name + ' are not shown' });
      if (stale()) return;
      unread = what + ': ' + (e?.message || e);
      strip.hidden = false;
      strip.innerHTML = `<p class="py-0.5 text-error break-words">${esc(unread)}</p>`;
    };
    try {
      if (!window.RangeNotes) await this.loadLib('kits/range-notes.js');
      if (!window.Notes) await this.loadLib('kits/notes.js');
    } catch (e) { failed('Could not load the range notes', e); return null; }
    const R = window.RangeNotes, N = window.Notes;
    const token = () => !!window.TOKEN && window.TOKEN !== '🎟️GitHubToken';
    const REG = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
    const reg = () => new window.GH({ token: window.TOKEN, repo: REG(), ref: 'main' });
    const file = { repo: f.repo, path: f.name };
    let notes = [];

    // The mark: a violet corner, top left, apart from Excel's own marks on
    // the right. A background image, so it neither needs the cell positioned
    // nor takes the pseudo-elements the sheet's own marks use.
    if (!document.getElementById('range-notes-css')) {
      const st = document.createElement('style');
      st.id = 'range-notes-css';
      st.textContent = 'td[data-rn]{background-image:linear-gradient(135deg,#7c3aed 0 6px,transparent 6px)!important}';
      document.head.append(st);
    }

    // A sheet's layout: the drawn one's when it is drawn, else laid out once
    // from the workbook (without text measuring, which only moves overflow).
    const laid = new Map();
    const layoutOf = (sheet) => {
      const { layout, name } = ctx();
      if (layout && sheet === name) return layout;
      if (laid.has(sheet)) return laid.get(sheet);
      const hit = book?.sheets?.find(x => (x.s.name || x.key) === sheet);
      let out = null;
      try { out = hit && window.xlsxKit?.sheetLayout ? window.xlsxKit.sheetLayout(hit.s, book.xl) : null; } catch { out = null; }
      laid.set(sheet, out);
      return out;
    };
    // The shown text of a range, as rows of cells; null when its sheet
    // cannot be laid out (gone from the file, or no workbook given).
    const rowsOf = (q) => {
      const layout = layoutOf(q.sheet);
      if (!layout) return null;
      const out = [];
      for (const row of layout.rows || []) {
        if (row.row < q.r1 || row.row > q.r2) continue;
        const by = new Map(row.cells.map(c => [c.col, c.text ?? '']));
        const line = [];
        for (let c = q.c1; c <= q.c2; c++) line.push(by.get(c) ?? '');
        out.push(line);
      }
      return out;
    };
    const textOf = (list) => R.block(list, { ...file, now: rowsOf });
    const write = async (text) => {
      try { return window.io?.copy ? !!(await window.io.copy(text)) : (await navigator.clipboard.writeText(text), true); } catch { return false; }
    };

    // ---- the marks ----
    const mark = () => {
      if (stale()) return;
      const { name } = ctx();
      for (const td of pane.querySelectorAll('td[data-rn]')) {
        td.removeAttribute('data-rn');
        if (td.hasAttribute('data-rn-tip')) {
          const was = td.getAttribute('data-rn-tip');
          if (was) td.setAttribute('data-title-tip', was); else td.removeAttribute('data-title-tip');
          td.removeAttribute('data-rn-tip');
        }
      }
      const here = notes.filter(n => n.range.sheet === name);
      if (!here.length) return;
      for (const td of pane.querySelectorAll('td[data-c]')) {
        const m = /^([A-Z]+)(\d+)$/.exec(td.getAttribute('data-c'));
        if (!m) continue;
        const r = +m[2], c = R.colOf(m[1]);
        const r2 = r + (td.rowSpan || 1) - 1, c2 = c + (td.colSpan || 1) - 1;
        const on = here.filter(n => R.meets(n.range, name, { r1: r, r2, c1: c, c2 }));
        if (!on.length) continue;
        td.setAttribute('data-rn', String(on.length));
        const own = td.getAttribute('data-title-tip') || '';
        td.setAttribute('data-rn-tip', own);
        const said = on.map(n => `${n.author}, ${String(n.at).slice(0, 10)} (${n.range.address}): ${n.text}`).join('\n\n');
        td.setAttribute('data-title-tip', own ? own + '\n\n' + said : said);
      }
    };

    // ---- the counts on the sheet tabs ----
    const count = () => {
      for (const b of book?.tabs?.querySelectorAll('[role="tab"][data-sheet-name]') || []) {
        const n = notes.filter(x => x.range.sheet === b.dataset.sheetName).length;
        let tag = b.querySelector('[data-rn-count]');
        if (!n) { tag?.remove(); continue; }
        if (!tag) {
          tag = document.createElement('span');
          tag.setAttribute('data-rn-count', '');
          tag.className = 'badge badge-xs ml-1.5 border-0 bg-[#7c3aed] text-white font-normal no-underline';
          b.append(tag);
        }
        tag.textContent = String(n);
        tag.setAttribute('aria-label', `${n} range note${n === 1 ? '' : 's'}`);
      }
    };

    // ---- the strip a tap opens ----
    let picked = null;
    const tapped = (q) => {
      picked = q;
      if (unread) return;
      const on = q ? notes.filter(n => R.meets(n.range, q.sheet, q)) : [];
      strip.hidden = !on.length;
      strip.innerHTML = on.map(n => `<div class="py-0.5"><i class="ph ph-note text-[#7c3aed]"></i> ` +
        `<span class="font-mono text-xs text-base-content/60">${esc(n.range.address)}</span> ` +
        `<span class="text-base-content/60">${esc(n.author)}:</span> ${esc(n.text)}</div>`).join('');
    };
    host.root?.addEventListener('sheet-select', (e) => tapped(e.detail));

    // ---- the composer ----
    const composer = document.createElement('div');
    composer.setAttribute('data-sheet', 'range-note-composer');
    composer.className = 'absolute left-1/2 top-12 z-20 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 rounded-box border border-base-300 bg-base-100 p-3 shadow-lg';
    composer.hidden = true;
    composer.innerHTML = `<div class="mb-1.5 text-sm"><i class="ph ph-note-pencil"></i> Note on <span data-rn="at" class="font-mono"></span></div>` +
      `<textarea data-rn="text" rows="3" class="textarea textarea-bordered w-full text-sm" placeholder="What should a reader of these cells know?"></textarea>` +
      `<p data-rn="msg" class="mt-1 text-xs text-base-content/60"></p>` +
      `<div class="mt-2 flex justify-end gap-2"><button type="button" data-rn="cancel" class="btn btn-ghost btn-sm">Cancel</button>` +
      `<button type="button" data-rn="save" class="btn btn-primary btn-sm">Save note</button></div>`;
    root.classList.add('relative');
    root.append(composer);
    const part = (k) => composer.querySelector(`[data-rn="${k}"]`);
    let target = null;
    const compose = (q) => {
      target = q;
      part('at').textContent = `${q.sheet}!${q.address}`;
      const ok = token();
      part('text').disabled = !ok;
      part('save').disabled = !ok;
      part('text').value = '';
      part('msg').className = 'mt-1 text-xs text-base-content/60';
      part('msg').textContent = ok ? 'Saved to the notes store with the cells’ values, so a reader can see when they change.'
        : 'Adding a note needs a GitHub token: set one under Repos, top right.';
      composer.hidden = false;
      if (ok) part('text').focus();
    };
    part('cancel').addEventListener('click', () => { composer.hidden = true; });
    part('save').addEventListener('click', async () => {
      const text = part('text').value.trim();
      if (!text || !target) return;
      const btn = part('save');
      btn.disabled = true;
      try {
        const gh = reg();
        const author = await N.author(gh);
        const rows = rowsOf(target) || [];
        const note = N.make({ about: R.subject({ ...file, sheet: target.sheet, address: target.address }), text, author, anchor: R.quote(rows) });
        take(await N.append(gh, note));
        composer.hidden = true;
      } catch (e) {
        part('msg').className = 'mt-1 text-xs text-error';
        part('msg').textContent = 'Not saved: ' + (e?.message || String(e));
      } finally { btn.disabled = false; }
    });

    // ---- the panel: every range note on the file ----
    const panel = document.createElement('div');
    panel.className = 'absolute inset-0 z-10 overflow-auto bg-base-100 hidden';
    panel.setAttribute('data-sheet', 'range-notes');
    root.append(panel);
    const btn = this.headerBtn('ph-notepad', 'Range notes on this file', () => {
      panel.classList.toggle('hidden');
      btn.classList.toggle('text-primary', !panel.classList.contains('hidden'));
    });
    host?.controls?.append(btn);
    const drawPanel = () => {
      const label = unread || `Range notes on this file (${notes.length})`;
      btn.dataset.titleTip = label;
      btn.setAttribute('aria-label', label);
      panel.innerHTML = `<div class="flex items-center gap-2 border-b border-base-200 px-3 py-2 text-sm">` +
        `<span class="font-medium">Range notes</span><span class="text-base-content/50">${unread ? '' : notes.length}</span><span class="grow"></span>` +
        (notes.length ? `<button type="button" data-rn="all" class="btn btn-ghost btn-xs"><i class="ph ph-copy"></i> Copy all</button>` : '') + `</div>` +
        (!token() ? `<p class="px-3 py-4 text-sm text-base-content/60">Reading range notes needs a GitHub token: set one under Repos, top right.</p>`
        : unread ? `<p class="px-3 py-4 text-sm text-error break-words">${esc(unread)}</p>`
        : !notes.length ? `<p class="px-3 py-4 text-sm text-base-content/60">No range notes yet. Select cells, then right-click (or use the copy button over the sheet) and choose Add note.</p>`
        : `<table class="w-full text-sm">${notes.map((n, i) => {
          const rows = rowsOf(n.range);
          const moved = rows && R.changed(n, rows);
          return `<tr class="border-b border-base-200 align-top hover:bg-base-200 cursor-pointer" data-rn-row="${i}">
            <td class="py-1.5 pl-3 pr-2 whitespace-nowrap font-mono text-xs text-base-content/60">${esc(n.range.sheet)}!${esc(n.range.address)}</td>
            <td class="py-1.5 pr-3"><span class="text-base-content/60">${esc(n.author)} · ${esc(String(n.at).slice(0, 10))}</span> ${esc(n.text)}${
              moved ? ' <span class="badge badge-warning badge-xs">cells changed</span>' : ''}</td></tr>`;
        }).join('')}</table>`);
    };
    panel.addEventListener('click', async (e) => {
      if (e.target.closest('[data-rn="all"]')) {
        const b = e.target.closest('[data-rn="all"]');
        const ok = await write(textOf(notes));
        b.innerHTML = ok ? '<i class="ph ph-check"></i> Copied' : '<i class="ph ph-warning"></i> Copy failed';
        return;
      }
      const row = e.target.closest('[data-rn-row]');
      const n = row && notes[Number(row.getAttribute('data-rn-row'))];
      if (!n) return;
      panel.classList.add('hidden');
      btn.classList.remove('text-primary');
      await locate({ sheet: n.range.sheet, cell: n.range.address.split(':')[0], to: n.range.address.split(':')[1] });
    });

    // ---- the store ----
    const take = (all) => {
      if (stale()) return;
      unread = '';
      notes = R.onFile(all, file.repo, file.path);
      mark();
      count();
      drawPanel();
      tapped(picked);
    };
    const heard = (e) => { if (e.detail?.repo === REG() && !stale()) take(e.detail.notes); else if (stale()) window.removeEventListener('notes:changed', heard); };
    window.addEventListener('notes:changed', heard);
    drawPanel();
    if (token()) N.load(reg()).catch((e) => { failed('Could not read the range notes', e); if (!stale()) drawPanel(); });

    return {
      mark,
      // The selection menu's items: Add note always, Copy notes when some
      // note meets the selection.
      items: (q) => {
        if (!q) return [];
        const on = notes.filter(n => R.meets(n.range, q.sheet, q));
        return [
          { heading: 'Notes' },
          { label: 'Add note', icon: 'ph-note-pencil', run: () => compose(q) },
          ...(on.length ? [{ label: `Copy notes (${on.length})`, icon: 'ph-copy',
            run: () => write(textOf(on)).then(ok => ok ? 'Copied' : 'Copy failed') }] : []),
        ];
      },
      notes: () => notes,
    };
  },

  // ---- the sheet render ---------------------------------------------------
  //
  // An HTML table, styled from the workbook's own style records. One CSS rule
  // per style INDEX rather than a style attribute per cell: a workbook declares
  // tens to a few hundred formats and uses each on many cells (the OFM DP
  // addendum: 316 formats over 25,000 cells), so the rules are a rounding error
  // and the cells carry a class name.

  // Excel border weights, in the widths a browser can draw. `hair` is thinner
  // than a device pixel and becomes one; everything else maps to its name.
  // The cell padding the sheet stylesheet sets, named because the spill maths
  // has to subtract it and a padding that drifted from this number would put a
  // label three pixels into its neighbour.
  SHEET_PAD_X: 3,

  BORDER_CSS: {
    hair: '1px solid', thin: '1px solid', medium: '2px solid', thick: '3px solid',
    double: '3px double', dotted: '1px dotted', dashed: '1px dashed',
    mediumDashed: '2px dashed', dashDot: '1px dashed', mediumDashDot: '2px dashed',
    dashDotDot: '1px dotted', mediumDashDotDot: '2px dotted', slantDashDot: '2px dashed',
  },

  SHEET_THEMES: {
    blue:   { thBg: '#c8e1ee', thText: '#000000', thBorder: '#a8cee0', stripeBg: '#f4f9fc', subtotalBg: '#daf0fa', totalBorder: '#000000' },
    navy:   { thBg: '#104e70', thText: '#ffffff', thBorder: '#0a354d', stripeBg: '#f2f7fa', subtotalBg: '#bce3f5', totalBorder: '#104e70' },
    teal:   { thBg: '#0d5c58', thText: '#ffffff', thBorder: '#073d3a', stripeBg: '#f0f9f8', subtotalBg: '#bbf0eb', totalBorder: '#0d5c58' },
    green:  { thBg: '#1e5e3a', thText: '#ffffff', thBorder: '#133d26', stripeBg: '#f1f8f4', subtotalBg: '#c2e8d1', totalBorder: '#1e5e3a' },
    dark:   { thBg: '#273238', thText: '#ffffff', thBorder: '#181f23', stripeBg: '#f5f7f8', subtotalBg: '#cfd8dc', totalBorder: '#273238' },
    bronze: { thBg: '#8c4d15', thText: '#ffffff', thBorder: '#5c330e', stripeBg: '#fcf6f0', subtotalBg: '#fde3cc', totalBorder: '#8c4d15' },
    gray:   { thBg: '#4b5563', thText: '#ffffff', thBorder: '#374151', stripeBg: '#f9fafb', subtotalBg: '#e5e7eb', totalBorder: '#374151' },
  },

  themeFromColor(hex) {
    const clean = String(hex || '').trim().replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return this.SHEET_THEMES.blue;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    const thText = brightness > 150 ? '#000000' : '#ffffff';
    return {
      thBg: '#' + clean,
      thText,
      thBorder: '#' + clean,
      stripeBg: '#' + clean + '12',
      subtotalBg: '#' + clean + '38',
      totalBorder: thText === '#000000' ? '#000000' : '#' + clean,
    };
  },

  // A colour only where the workbook wrote one this can vouch for. Anything
  // else is dropped rather than guessed, which keeps a malformed palette from
  // reaching a style attribute.
  safeColor: (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c) : null),

  // One style record as CSS declarations. Alignment is deliberately absent
  // where the file does not set it: the default depends on the VALUE (numbers
  // right, text left), which is a per-cell fact and rides on a class instead.
  // HOW WIDE A CELL'S TEXT DRAWS, in px, at the sheet's own font stack and
  // the cell's size and weight. A canvas measures it where there is one; a
  // page without (a test's jsdom) gets an estimate of half an em a character,
  // close enough to tell "6-8" from a heading.
  textWidth(text, st) {
    const px = st?.size ? st.size * 4 / 3 : 14.7;
    const font = `${st?.italic ? 'italic ' : ''}${st?.bold ? '700 ' : ''}${px}px Calibri, Aptos, 'Segoe UI', system-ui, sans-serif`;
    if (this._measure === undefined) {
      try { this._measure = document.createElement('canvas').getContext('2d') || null; } catch { this._measure = null; }
    }
    if (this._measure) { this._measure.font = font; return this._measure.measureText(String(text)).width; }
    return String(text).length * px * 0.5;
  },

  styleCss(st) {
    if (!st) return '';
    const out = [];
    if (st.bold) out.push('font-weight:700');
    if (st.italic) out.push('font-style:italic');
    const line = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean);
    if (line.length) out.push(`text-decoration:${line.join(' ')}`);
    // Excel sizes in points; a browser at 96dpi draws a point as 4/3 of a pixel.
    if (st.size && st.size !== 11) out.push(`font-size:${(st.size * 4 / 3).toFixed(1)}px`);
    const color = this.safeColor(st.color);
    if (color && color.toLowerCase() !== '#000000') out.push(`color:${color}`);
    const fill = this.safeColor(st.fill);
    // A filled cell hides its gridlines, as in Excel; a drawn border below
    // still wins, since each side's shorthand resets the colour.
    if (fill) out.push(`background:${fill}`, `border-right-color:${fill}`, `border-bottom-color:${fill}`);
    if (st.border) {
      for (const side of ['top', 'right', 'bottom', 'left']) {
        const e = st.border[side];
        if (!e) continue;
        const width = this.BORDER_CSS[e.style] || '1px solid';
        out.push(`border-${side}:${width} ${this.safeColor(e.color) || '#000000'}`);
      }
    }
    if (st.wrap) out.push('white-space:normal');
    if (st.align) {
      const map = { left: 'left', right: 'right', center: 'center', centerContinuous: 'center',
                    justify: 'justify', distributed: 'justify', fill: 'left' };
      if (map[st.align]) out.push(`text-align:${map[st.align]}`);
    }
    if (st.valign) {
      const map = { top: 'top', center: 'middle', bottom: 'bottom', justify: 'top', distributed: 'top' };
      if (map[st.valign]) out.push(`vertical-align:${map[st.valign]}`);
    }
    if (st.indent) out.push(`padding-left:${3 + st.indent * 9}px`);
    return out.join(';');
  },

  // The sheet, as an element the caller places. Column letters across the top
  // and row numbers down the side, both sticky, because without them a reader
  // cannot say where they are and a cite that names a cell has nothing to point
  // at.
  drawSheet(sheet, xl, key, opts) {
    const kit = window.xlsxKit;
    // `reach` is a row an address names. A sheet capped at 2000 rows that is
    // asked for row 3000 must draw far enough to answer rather than report a
    // miss on a row it declined to lay out.
    const layout = kit.sheetLayout(sheet, xl, {
      ...(opts?.reach ? { maxRows: Math.max(2000, opts.reach), maxCells: Math.max(30000, opts.reach * 20) } : {}),
      textWidth: (text, s) => this.textWidth(text, kit.cellStyle(xl, s)),
    });
    const wrap = document.createElement('div');
    if (layout.empty) {
      wrap.className = 'p-4 text-sm text-base-content/50';
      wrap.textContent = `${sheet.name || key} is empty.`;
      return wrap;
    }

    const theme = opts?.theme || this.SHEET_THEMES.blue;

    // Scoped per mount, since a page can hold three viewers and each workbook
    // numbers its styles from zero.
    const uid = 'sh' + Math.random().toString(36).slice(2, 8);
    // ROW GROUPS get Excel's margin: a strip left of the row numbers, one
    // 14px lane per outline level, holding each group's bracket and its +/-
    // box, with the level buttons 1, 2, ... in the corner above it.
    const ol = layout.outline;
    const olW = ol ? 4 + 14 * ol.levels : 0;
    const gutter = 38 + olW;

    // A freeze is honoured only where no merge crosses it. A cell that is both
    // sticky and spans the split lands in two places at once, and a form's
    // title band spanning A:M over a frozen first column is exactly the shape
    // that would.
    const fz = layout.freeze;
    const merges = sheet.merges || [];
    const crosses = (m) => (fz.y && m.r1 <= fz.y && m.r2 > fz.y) || (fz.x && m.c1 < fz.x && m.c2 >= fz.x);
    const freeze = fz && !merges.some(crosses) ? fz : null;

    // Where each frozen column starts, so a sticky cell can be told its left.
    const lefts = [];
    let run = gutter;
    for (const c of layout.cols) { lefts.push(run); run += c.width; }

    const rules = [
      `.${uid}{border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:14.7px;` +
        `font-family:Calibri,Aptos,'Segoe UI',system-ui,sans-serif;background:#fff;color:#000;` +
        `--xl-th-bg:${theme.thBg};--xl-th-text:${theme.thText};--xl-th-border:${theme.thBorder};` +
        `--xl-subtotal-bg:${theme.subtotalBg};--xl-total-border:${theme.totalBorder}}`,
      `.${uid} td{border-right:1px solid #e3e3e3;border-bottom:1px solid #e3e3e3;padding:1px ${this.SHEET_PAD_X}px;` +
        `overflow:hidden;white-space:nowrap;vertical-align:bottom;line-height:1.2;text-align:left;box-sizing:border-box}`,
      `.${uid} td.n{text-align:right}`,
      // A gridline that spilled text crosses, which Excel does not draw.
      `.${uid} td.xg{border-right-color:transparent}`,
      `.${uid} th{background:#f0f0f0;border-right:1px solid #d4d4d4;border-bottom:1px solid #d4d4d4;` +
        `color:#444;font-weight:400;font-size:11px;font-family:'Segoe UI',system-ui,sans-serif;` +
        `text-align:center;position:sticky;box-sizing:border-box}`,
      `.${uid} thead th{top:0;height:20px;border-top:1px solid #d4d4d4;z-index:20}`,
      `.${uid} tbody th{left:0;width:${gutter}px;border-left:1px solid #d4d4d4;z-index:20}`,
      `.${uid} thead th:first-child{left:0;border-left:1px solid #d4d4d4;z-index:30}`,
      `.${uid} tr.xl-ol-hid{display:none}`,
      `.${uid} .xl-rn{display:block;margin-left:${olW}px}`,
      `.${uid} .xl-ol-ln{position:absolute;top:0;bottom:0;width:1px;background:#6b6b6b}`,
      `.${uid} .xl-ol-tk{position:absolute;bottom:2px;width:5px;height:1px;background:#6b6b6b}`,
      `.${uid} .xl-ol-ln.up+.xl-ol-tk{bottom:auto;top:2px}`,
      `.${uid} .xl-ol-btn,.${uid} .xl-ol-lv{position:absolute;display:flex;align-items:center;justify-content:center;` +
        `width:11px;height:11px;border:1px solid #6b6b6b;background:#fff;color:#333;font:10px/1 system-ui,sans-serif;` +
        `cursor:pointer;user-select:none;border-radius:1px;box-sizing:border-box}`,
      `.${uid} .xl-ol-btn{top:50%;margin-top:-6px}`,
      `.${uid} .xl-ol-lv{top:4px;font-size:9px}`,
      `.${uid} .xl-ol-btn:hover,.${uid} .xl-ol-lv:hover{background:#e8f0fe}`,
      `.${uid} td.pvt-hdr{background:var(--xl-th-bg,#c8e1ee)!important;color:var(--xl-th-text,#000000)!important;` +
        `font-weight:600;border-color:var(--xl-th-border,#a8cee0)!important}`,
      `.${uid} td.pvt-hdr a{color:var(--xl-th-text,#000000)!important}`,
      `.${uid} td.tbl-hdr{font-weight:600;border:none;border-bottom:2px solid #000000}`,
      `.${uid} td.tbl-data, .${uid} td.tbl-stripe{border:none}`,
      `.${uid} td.pvt-subtotal{background:var(--xl-subtotal-bg,#daf0fa)!important;font-weight:600}`,
      `.${uid} td.tbl-total{font-weight:700!important;border-top:1px solid #000!important;border-bottom:3px double #000!important}`,
      `.${uid} td.pvt-grandtotal{font-weight:700!important;` +
        `border-top:1px solid var(--xl-total-border,#000)!important;border-bottom:3px double var(--xl-total-border,#000)!important}`,
      `.${uid} .xl-caret{display:inline-block;margin-left:5px;font-size:10px;opacity:.9;vertical-align:baseline}`,
      `.${uid} .xl-toggle{display:inline-flex;align-items:center;justify-content:center;` +
        `width:11px;height:11px;border:1px solid #777;font-size:9px;line-height:1;margin-right:5px;` +
        `background:#fff;color:#333;user-select:none;border-radius:1px;vertical-align:middle}`,
      // An anchored picture is positioned inside its own cell rather than over
      // the table, so it needs no arithmetic about the header or the gutter and
      // it stays put when a row above it is hidden.
      `.${uid} td.img{position:relative;overflow:visible}`,
      `.${uid} td.img img{position:absolute;z-index:1;max-width:none}`,
      `.${uid} td.img .xl-chart-container{position:absolute;z-index:2;box-sizing:border-box;background:#ffffff;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.06)}`,
      `.${uid} td.img .xl-chart{display:block;width:100%;height:100%}`,
      // A picked picture or chart (the press handler in the selection setup)
      // sits over every other drawing but under the sticky gutter at 20.
      `.${uid} td.img>img,.${uid} td.img>.xl-chart-container{cursor:grab}`,
      `.${uid} td.img>[data-picked]{z-index:15;outline:2px solid var(--color-primary,#2563eb);outline-offset:1px}`,
      // WHAT A CELL SAYS ABOUT ITSELF. A `list` validation gets the caret Excel
      // draws on selection; an input message gets a corner wedge. The content
      // is in the cell's tooltip and nothing is written onto the page.
      //
      // THE WEDGE IS DELIBERATELY FAINT. OFM's fee form carries an instruction
      // on almost every input cell, 97 on one sheet, and at a confident blue
      // they stopped being marks on a form and became the form's texture. Faint
      // and small, the pattern they make is the useful part: it says which
      // cells an agency is expected to fill in.
      `.${uid} td.dv{position:relative}`,
      `.${uid} td.dv::after{content:'';position:absolute;right:2px;bottom:3px;` +
        `border:3px solid transparent;border-top-color:#64748b;pointer-events:none}`,
      `.${uid} td.note{position:relative}`,
      `.${uid} td.note::before{content:'';position:absolute;right:0;top:0;` +
        `border:3px solid transparent;border-top-color:#94a3b8;border-right-color:#94a3b8;pointer-events:none}`,
      // A COMMENT WEARS EXCEL'S OWN MARK, the red corner, and is the one of the
      // three that is not an invention: Excel draws exactly this and a reader
      // who knows the file will recognise it. The other two are ours, so they
      // stay faint; this one is allowed to be seen.
      `.${uid} td.cmt::before{border-top-color:#dc2626;border-right-color:#dc2626}`,
      // EXCEL'S COMMENT BOX, drawn by the title-tip kit under this sheet's own look
      // token. Unscoped, deliberately: the kit owns ONE panel, appended to the
      // body and shared by every note on the page, so a rule for it cannot sit
      // inside this table's uid scope. Only notes that asked for the look are
      // reached, since the kit stamps `data-look` per note and clears it again.
      //
      // Square corners, a hairline border and Windows' info-tip yellow. None of
      // it is a style choice: the sheet beside it is a reproduction, and a
      // rounded panel in the page's own theme was the one thing on it that
      // announced it was not Excel. The sheet is drawn light whatever the
      // page's theme is, so the yellow sits on white either way.
      `#wt-title-tip[data-look="excel"]{background:#ffffe1;color:#000;border:1px solid #000;` +
        `border-radius:0;box-shadow:2px 2px 3px rgba(0,0,0,.28);` +
        `font-family:Tahoma,'Segoe UI',system-ui,sans-serif;font-size:12px;line-height:1.35;` +
        `padding:4px 6px;max-width:34ch}`,
      // WHERE A CITE LANDED. Last in the sheet, and it has to be: a cell's own
      // style rule and a conditional format's carry the same specificity, so
      // source order is the only thing that decides, and a mark that loses to
      // the fill it is meant to sit on top of is a mark nobody sees. The tint
      // is an inset shadow rather than a background for the same reason: it
      // composites OVER whatever the cell is filled with, under its text.
      // WHAT IS SELECTED (mountSheetSelect), drawn the way Excel draws it: a
      // tint over the range, a ruled box on the cell tapped first, and the row
      // numbers and column letters it covers lit. Before the landing mark, so
      // a cite that lands inside a selection still reads as the landing.
      // THE FORMULAS TOGGLE (the formula bar's fx button): every cell that
      // computes is tinted, and a typed-in value is left plain, which is the
      // distinction Excel's Go To Special draws. A background IMAGE, so it
      // lays over the cell's own fill without replacing it, and stays clear
      // of the box-shadow the selection uses.
      `[data-show-fx] .${uid} td[data-fx]{background-image:linear-gradient(rgba(37,99,235,.18),rgba(37,99,235,.18))}`,
      `.${uid} td[data-sel]{box-shadow:inset 0 0 0 9999px rgba(16,124,65,.13)}`,
      // WHAT THE SELECTED FORMULA READS (mountSheetSelect's precedents): a
      // blue tint and a dashed rule, Excel's colour for a formula's first
      // reference. An image and an outline, so it lays over both the cell's
      // fill and the selection's shadow.
      `.${uid} td[data-ref]{background-image:linear-gradient(rgba(37,99,235,.14),rgba(37,99,235,.14));` +
        `outline:1px dashed rgba(37,99,235,.85);outline-offset:-2px}`,
      `.${uid} td[data-cur]{outline:2px solid #107c41;outline-offset:-2px;position:relative;z-index:3}`,
      `.${uid} th[data-sel]{background:#d3e9dc;color:#0b5a2f;font-weight:600}`,
      `.${uid} td,.${uid} th{cursor:cell}`,
      `.${uid} td a{color:inherit;text-decoration:underline;cursor:pointer;pointer-events:auto}`,
      `.${uid} td.landed{outline:2px solid #c2410c;outline-offset:-2px;` +
        `box-shadow:inset 0 0 0 9999px rgba(253,224,71,.38);position:relative;z-index:4}`,
    ];
    // One rule per style the sheet actually uses.
    const used = new Set();
    for (const row of layout.rows) for (const c of row.cells) if (c.style != null) used.add(String(c.style));
    for (const s of used) {
      const css = this.styleCss(kit.cellStyle(xl, s));
      if (css) rules.push(`.${uid} td.s${s}{${css}}`);
    }
    // And one per conditional format that actually fired, which is why these
    // are emitted from the cells rather than from the workbook's dxf table: a
    // rule that matched nothing contributes no rule.
    const fired = new Set();
    for (const row of layout.rows) for (const c of row.cells) if (c.cf != null) fired.add(String(c.cf));
    for (const d of fired) {
      // After the style rules, so a conditional format wins on the properties
      // it sets and leaves the rest of the cell's own style standing.
      const css = this.styleCss(kit.dxfStyle(xl, d));
      if (css) rules.push(`.${uid} td.cf${d}{${css}}`);
    }

    const esc = this.esc;
    // Drawings (pictures and charts) keyed by the cell that hosts them, since the
    // row loop below writes one cell at a time and a sheet may carry several.
    const byCell = new Map();
    for (const p of (layout.drawings || layout.images || [])) {
      const key = `${p.row}:${p.col}`;
      byCell.set(key, [...(byCell.get(key) || []), p]);
    }
    const cols = `<colgroup><col style="width:${gutter}px">` +
      layout.cols.map(c => `<col style="width:${c.width}px">`).join('') + '</colgroup>';
    // The corner's level buttons: 1 folds every group, levels + 1 opens all.
    const lvBtns = ol ? Array.from({ length: ol.levels + 1 }, (_, i) =>
      `<b class="xl-ol-lv" data-ol="lv" data-lv="${i + 1}" style="left:${3 + i * 13}px" title="Show outline level ${i + 1}">${i + 1}</b>`).join('') : '';
    // Each row's marks in the strip: a bracket line in its group's lane, a
    // tick where the bracket meets the summary row, and on the summary row
    // the +/- box.
    const lane = (L) => 3 + (L - 1) * 14;
    const olMarks = (r) => {
      if (!ol) return '';
      let h = '';
      ol.groups.forEach((g, i) => {
        if (r >= g.r1 && r <= g.r2) {
          const end = ol.summaryBelow ? r === g.r2 : r === g.r1;
          h += `<i class="xl-ol-ln${end && !ol.summaryBelow ? ' up' : ''}" style="left:${lane(g.level) + 5}px"></i>`;
          if (end) h += `<i class="xl-ol-tk" style="left:${lane(g.level) + 5}px"></i>`;
        }
        if (r === g.summary) {
          h += `<b class="xl-ol-btn" data-ol="${i}" style="left:${lane(g.level)}px" ` +
               `title="${g.collapsed ? 'Expand' : 'Collapse'} rows ${g.r1}-${g.r2}">${g.collapsed ? '+' : '−'}</b>`;
        }
      });
      return h;
    };
    const head = `<thead><tr><th>${lvBtns}</th>` +
      layout.cols.map(c => `<th>${kit.colLetter(c.index)}</th>`).join('') + '</tr></thead>';

    // Which cells hold a formula, for the formula bar's toggle that tints
    // them: `formulas` is per sheet row, keyed by column, present only on a
    // computed cell.
    const fxAt = new Map((sheet.rows || []).map(r => [r.row, r.formulas]));
    let top = 20; // the header row the frozen rows stack under
    const body = layout.rows.map(row => {
      const stickyRow = freeze?.y && row.row <= freeze.y;
      const rowTop = stickyRow ? top : null;
      if (stickyRow && !row.hidden) top += row.height;
      // THE GRIDLINES THE ROW'S SPILLED TEXT CROSSES, as columns whose right
      // border is hidden. Measured against the text, not the run the kit
      // allows: a short label with four empty cells beside it crosses one line.
      const crossed = new Set();
      for (const c of row.cells) {
        if (!(c.spillLeft || c.spillRight)) continue;
        const st = kit.cellStyle(xl, c.style);
        const w = (i) => layout.cols[i]?.width || 0;
        const over = Math.max(0, this.textWidth(c.text, st) - Math.max(0, w(c.col) - this.SHEET_PAD_X * 2));
        const half = st?.align === 'center' || st?.align === 'centerContinuous' ? over / 2 : over;
        for (let k = c.col, rem = c.spillRight ? half : 0; rem > 0 && k < c.col + c.spillRight; k++) {
          crossed.add(k); rem -= w(k + 1);
        }
        for (let k = c.col - 1, rem = c.spillLeft ? half : 0; rem > 0 && k >= c.col - c.spillLeft; k--) {
          crossed.add(k); rem -= w(k);
        }
      }
      const cells = row.cells.map(c => {
        const classes = [];
        if (c.numeric) classes.push('n');
        if (crossed.has(c.col)) classes.push('xg');
        if (c.style != null) classes.push('s' + c.style);
        if (c.cf != null) classes.push('cf' + c.cf);
        if (c.tableRole) classes.push(c.tableRole);
        if (c.pvtRole) classes.push(c.pvtRole);
        // A comment outranks a list, which outranks an instruction: one mark
        // per cell, the strongest thing it carries. All three texts still go
        // into the note.
        if (c.note) classes.push(c.note.kind === 'comment' ? 'note cmt'
                                 : c.note.options ? 'dv' : 'note');
        const pics = byCell.get(`${row.row}:${c.col}`);
        if (pics) classes.push('img');
        const stick = [];
        // A SPILLING CELL SITS ONE LAYER UP in a frozen pane. Sticky cells are
        // positioned, so each paints its background in DOM order over the cell
        // before it, and a banner title in A1 of a frozen row was covered by
        // B1's fill a few letters in ("Av"). One up is enough: frozen columns
        // at 1 and 2, frozen rows at 3 and 4, so a body cell scrolling under a
        // frozen row still passes beneath it.
        const spills = c.spillLeft || c.spillRight ? 1 : 0;
        if (stickyRow) stick.push(`position:sticky;top:${rowTop}px;z-index:${3 + spills}`);
        else if (freeze?.x && c.col < freeze.x) stick.push(`position:sticky;left:${lefts[c.col]}px;z-index:${1 + spills}`);
        // A sticky cell needs a background of its own or the rows beneath it
        // show through as it scrolls past.
        if (stick.length && !this.safeColor(kit.cellStyle(xl, c.style)?.fill)) stick.push('background:#fff');
        const span = (c.colSpan > 1 ? ` colspan="${c.colSpan}"` : '') +
                     (c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : '');
        // WHAT SOMEBODY WROTE ON THE CELL, in one note: a comment, the form's
        // input message, the choices a list allows. The stored value, where
        // the drawn one is a rounding of it, rode here too until 2026-10-23;
        // it is the formula bar's now (mountSheetSelect), which shows it on
        // selection, where on every rounded number it was a tooltip saying
        // "Stored as" over and over.
        //
        // `data-title-tip`, NOT `title`. These are facts a reader would be worse off
        // missing, and the house style is explicit about where such a fact may
        // live: a title reaches no touch screen, renders outside the page's
        // theme, and cannot be captured in a screenshot, so a fact parked in
        // one is invisible to every review that happens through pixels. This
        // shipped as a title first and that was the defect.
        //
        // THE SHAPE IS EXCEL'S, because Excel already has one: a bold lead line
        // naming what the note is about, then the note. A comment leads with
        // its author, an input message with the field name the form gave it,
        // which is exactly `promptTitle`. Joining them inline ("Fee Code: Enter
        // the four digit code.") was this render inventing a format for
        // something the source document already formats.
        // The colon is the author's, not the lead line's: Excel writes "Name:"
        // over a comment and the bare field name over an input message, so it
        // is added here rather than by the kit, which serves both.
        const author = c.note?.comment?.author || '';
        const lead = c.note?.comment ? (author && author + ':') : (c.note?.title || '');
        const lines = [];
        if (c.note?.comment?.text) lines.push(c.note.comment.text);
        if (c.note) {
          // Where the author took the lead line, the form's own title comes
          // back inline rather than being dropped.
          const instr = c.note.comment
            ? [c.note.title, c.note.prompt].filter(Boolean).join(': ')
            : (c.note.prompt || '');
          if (instr) lines.push(instr);
          if (c.note.options) {
            const shown = c.note.options.slice(0, 40);
            lines.push('One of: ' + shown.join(', ') +
              (c.note.options.length > shown.length ? `, and ${c.note.options.length - shown.length} more` : ''));
          }
        }
        // `data-title-tip-look="excel"` on every cell note, not only the comments:
        // one sheet cannot show two kinds of tooltip, and the reader is inside
        // Excel's document here whichever note they land on.
        const title = (lines.length || lead)
          ? ` data-title-tip-look="excel"` +
            (lead ? ` data-title-tip-lead="${esc(lead)}"` : '') +
            ` data-title-tip="${esc(lines.join('\n\n'))}"` : '';

        // SPILL, drawn rather than restructured. The cell keeps its own column
        // and an inner span reaches past it, so the gridlines underneath and
        // every neighbouring cell survive: a colspan over the empty run would
        // draw the same text and quietly swallow four cells a reader can
        // otherwise still address. `overflow:visible` on the cell is what lets
        // the span out; the span's own width is the run it is allowed. The span
        // takes no pointer events, so a press on the text over a neighbour
        // selects the neighbour, as in Excel; a link inside it still takes one.
        let text = esc(c.text);
        // A LINK IS A LINK. An external one is an anchor that opens in a new
        // tab, on the schemes a document can honestly carry; one into this
        // workbook is handed to the mounted sheet's `locate` by the click
        // handler the sheet module installs on its pane, the road a cite
        // takes. The cell keeps the workbook's own hyperlink styling (blue,
        // underlined, from its cell style) and the anchor inherits it.
        if (c.link) {
          const tip = c.link.tooltip ? ` data-title-tip="${esc(c.link.tooltip)}"` : '';
          const href = /^(https?:|mailto:)/i.test(c.link.href || '') ? c.link.href : null;
          if (href) text = `<a href="${esc(href)}" target="_blank" rel="noopener"${tip}>${text || esc(href)}</a>`;
          // Excel writes the place as `location="Sheet2!A1"`. ExcelJS writes
          // it with a leading `#`, or only as a `#Sheet2!A1` target; all three
          // mean the same place.
          const place = (c.link.location || (/^#./.test(c.link.href || '') ? c.link.href : '')).replace(/^#/, '') || null;
          if (!href && place) text = `<a href="#" data-goto="${esc(place)}"${tip}>${text}</a>`;
        }
        if (c.hasHierarchyToggle) {
          text = `<span class="xl-toggle">−</span>` + text;
        }
        if (c.hasFilter) {
          text = text + `<span class="xl-caret">▾</span>`;
        }
        let cellStyle = stick.join(';');
        const st = kit.cellStyle(xl, c.style);
        const centred = st?.align === 'center' || st?.align === 'centerContinuous';
        if (centred && (c.spillLeft || c.spillRight)) {
          // CENTRED TEXT SPILLS ABOUT ITS OWN CENTRE, and only when it does
          // not fit. The kit's spill counts are what the neighbours ALLOW, not
          // what the text needs, and a run as wide as every empty neighbour
          // with the text centred inside it put a short value over the middle
          // of the blanks: "6-8" or "17-19" in a grid of mostly empty cells
          // landed across a column line, off its own cell. Excel overflows
          // only what is wider than the column, the same distance each way.
          const px = (from, count) => layout.cols.slice(from, from + count)
            .reduce((a, col) => a + col.width, 0);
          const inner = Math.max(0, (layout.cols[c.col]?.width || 0) - this.SHEET_PAD_X * 2);
          const over = Math.max(0, this.textWidth(c.text, st) - inner) / 2;
          const reach = Math.min(over, px(c.col - c.spillLeft, c.spillLeft), px(c.col + 1, c.spillRight));
          if (reach > 0) {
            const ext = Math.ceil(reach);
            cellStyle += (cellStyle ? ';' : '') + 'overflow:visible';
            text = `<span style="display:inline-block;width:${inner + ext * 2}px;` +
                   `margin-left:-${ext}px;margin-right:-${ext}px;overflow:hidden;pointer-events:none">${text}</span>`;
          }
        } else if (c.spillLeft || c.spillRight) {
          const px = (from, count) => layout.cols.slice(from, from + count)
            .reduce((a, col) => a + col.width, 0);
          const own = layout.cols[c.col]?.width || 0;
          const leftPx = px(c.col - c.spillLeft, c.spillLeft);
          // Column widths are border-box and the span sits inside the cell's
          // padding box, so the run has to give the padding back. Without it a
          // right-aligned label ends 3px past its own column and its last
          // letter lands on the input box next door, which is the shape of
          // "Lease Numbe|r" across three rows of the DP addendum.
          const runPx = Math.max(0, leftPx + own + px(c.col + 1, c.spillRight) - this.SHEET_PAD_X * 2);
          cellStyle += (cellStyle ? ';' : '') + 'overflow:visible';
          text = `<span style="display:inline-block;width:${runPx}px;` +
                 `${leftPx ? `margin-left:-${leftPx}px;` : ''}overflow:hidden;pointer-events:none">${text}</span>`;
        }
        const imgs = (pics || []).map(p => {
          if (p.chart) {
            // Without the chart kit the anchor still holds its box and says so.
            const svg = window.xlsxChartKit?.renderSvg?.(p.chart, p.width, p.height) ??
              '<div class="w-full h-full grid place-items-center border border-base-300 bg-base-100 text-xs text-base-content/60">Chart preview unavailable</div>';
            return `<div class="xl-chart-container" style="left:${p.dx}px;top:${p.dy}px;width:${p.width}px;height:${p.height}px">${svg}</div>`;
          }
          return `<img src="${esc(p.src)}" alt="${esc(p.name)}" loading="lazy" ` +
                 `style="left:${p.dx}px;top:${p.dy}px;width:${p.width}px;height:${p.height}px">`;
        }).join('');
        // ITS OWN ADDRESS, which is the whole of what makes a cite land: a
        // reader can be sent to `Sheet!H11` only if H11 is findable in the DOM,
        // and a cell's coordinates exist nowhere in its text.
        const at = ` data-c="${kit.colLetter(c.col)}${row.row}"` + (fxAt.get(row.row)?.[c.col] ? ' data-fx' : '');
        return `<td${span}${at}${classes.length ? ` class="${classes.join(' ')}"` : ''}` +
               `${cellStyle ? ` style="${cellStyle}"` : ''}${title}>${text}${imgs}</td>`;
      }).join('');
      // A frozen row's number sits ABOVE the gutter that scrolls past it. The
      // gutter's cells are sticky at z-index 20, so the 3 this once carried
      // let every later row number slide over the frozen one, and a Ledger
      // scrolled to row 59 showed "59" beside its header row.
      const rowStick = stickyRow ? ` style="position:sticky;top:${rowTop}px;z-index:25"` : '';
      const num = ol ? `<span class="xl-rn">${row.row}</span>${olMarks(row.row)}` : row.row;
      return `<tr style="height:${row.height}px"${row.hidden ? ' class="xl-ol-hid"' : ''}>` +
             `<th${rowStick} data-r="${row.row}">${num}</th>${cells}</tr>`;
    }).join('');

    const width = gutter + layout.cols.reduce((a, c) => a + c.width, 0);
    // An explicit width, because `table-layout:fixed` is IGNORED on a table
    // whose own width is auto: the browser falls back to automatic layout,
    // every <col> is a suggestion, and one long cell takes the whole table.
    // That is the same failure the grid has without a maxWidth, arriving by a
    // different route.
    wrap.innerHTML = `<style>${rules.join('')}</style>` +
      `<table class="${uid}" style="width:${width}px">${cols}${head}<tbody>${body}</tbody></table>` +
      (layout.truncated
        ? `<div class="p-3 text-xs text-base-content/60 border-t border-base-300 bg-base-100">` +
          `Drawn to row ${esc(layout.truncated.fromRow - 1)} of ${esc(layout.truncated.lastRow)}. ` +
          `A sheet this size is faster to read in the Grid, which pages instead of drawing every cell.</div>`
        : '');
    if (ol) this.wireOutline(wrap.querySelector('table'), ol);
    // What was drawn, for the selection to read cells from without a second
    // layout pass.
    wrap.__layout = layout;
    return wrap;
  },

  // FOLDING AND UNFOLDING ROW GROUPS in the drawn table, without a redraw. A
  // row shows unless some collapsed group spans it, so a nested group keeps
  // its own state while its parent opens and closes around it, as in Excel.
  // The presses are stopped at the table, so a +/- or a level button never
  // starts a row selection in the pane's handlers.
  wireOutline(table, ol) {
    if (!table) return;
    const groups = ol.groups.map(g => ({ ...g }));
    const rows = [...table.querySelectorAll('tbody tr')]
      .map(tr => ({ tr, r: Number(tr.firstElementChild?.dataset.r) }))
      .filter(x => groups.some(g => x.r >= g.r1 && x.r <= g.r2));
    const btns = [...table.querySelectorAll('.xl-ol-btn')];
    const apply = () => {
      for (const { tr, r } of rows) {
        tr.classList.toggle('xl-ol-hid', groups.some(g => g.collapsed && r >= g.r1 && r <= g.r2));
      }
      for (const b of btns) {
        const g = groups[Number(b.dataset.ol)];
        b.textContent = g.collapsed ? '+' : '−';
        b.title = `${g.collapsed ? 'Expand' : 'Collapse'} rows ${g.r1}-${g.r2}`;
      }
    };
    for (const t of ['pointerdown', 'mousedown', 'dblclick']) table.addEventListener(t, (e) => {
      if (e.target instanceof Element && e.target.closest('[data-ol]')) { e.stopPropagation(); e.preventDefault(); }
    });
    table.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-ol]') : null;
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.ol === 'lv') {
        const k = Number(b.dataset.lv);
        for (const g of groups) g.collapsed = g.level >= k;
      } else {
        const g = groups[Number(b.dataset.ol)];
        g.collapsed = !g.collapsed;
      }
      apply();
    });
    table.__olReveal = (el) => {
      const r = Number(el.closest('tr')?.firstElementChild?.dataset.r);
      let changed = false;
      for (const g of groups) if (g.collapsed && r >= g.r1 && r <= g.r2) { g.collapsed = false; changed = true; }
      if (changed) apply();
    };
  },
  // AN ADDRESSABLE ROW NARROWING, contributed by a host as `{ col, find }`.
  // Rendered as Tabulator's initialHeaderFilter rather than setFilter, so the
  // narrowing arrives IN the header input the reader can see and clear. A
  // filter applied invisibly is a table that silently disagrees with its own
  // row count, and the reader has no way back to the whole file.
  //
  // It exists because a reference can be about particular rows: home's
  // submittal page addresses a table as `…/vabs_fund.csv?col=Fund Approp
  // Type&find=600-6`, and without a way in, that page had to keep a private
  // table reader to honour it.
  headerFilter(opts) {
    const col = opts && opts.filter && opts.filter.col;
    const find = opts && opts.filter && opts.filter.find;
    return col && find ? { initialHeaderFilter: [{ field: String(col), value: String(find) }] } : {};
  },

  // AND THE INPUT, which initialHeaderFilter does not fill. It filters the
  // data and leaves the header box empty, so a reader arriving on a narrowed
  // reference sees 22 rows out of a 568 KB file with nothing saying why and no
  // way back to the whole of it. That is the invisible filter this option was
  // chosen over setFilter to avoid, so choosing it was not enough by itself.
  //
  // setHeaderFilterValue is what writes the box. It runs on tableBuilt rather
  // than immediately, since the header does not exist until then, and it is
  // additive to the initial filter rather than a replacement for it: the
  // initial one is what keeps a full unfiltered grid from being drawn first
  // and then thrown away.
  showHeaderFilter(table, opts) {
    const col = opts && opts.filter && opts.filter.col;
    const find = opts && opts.filter && opts.filter.find;
    if (!table || !col || !find) return;
    const write = () => {
      try { table.setHeaderFilterValue(String(col), String(find)); } catch (e) { /* no such column */ }
    };
    table.on('tableBuilt', write);
  },

  // A ROW TO LAND ON, contributed by a host as `{ at: { col, row } }`: every
  // row stays, and the first whose `col` cell equals `row` exactly is scrolled
  // into view and its cells marked by kits/land.js. The counterpart of `filter`, for a
  // reference whose point is the row among its neighbours rather than the row
  // alone. Exact rather than the header filter's substring match, since a
  // landing names one row. Runs on tableBuilt, when the rows exist.
  landRow(table, opts) {
    const col = opts && opts.at && opts.at.col;
    const want = opts && opts.at && opts.at.row;
    if (!table || !col || !want) return;
    table.on('tableBuilt', () => {
      let hit = null;
      try { hit = table.getRows().find(r => String(r.getData()?.[col] ?? '') === String(want)); } catch (e) { /* no rows */ }
      if (!hit) return;
      Promise.resolve(table.scrollToRow(hit, 'center', false)).catch(() => {}).then(async () => {
        if (!window.Land) await ViewRegistry.loadLib('kits/land.js').catch(() => {});
        // The CELLS carry the mark, not the row: Tabulator's stylesheet paints
        // the row white outside Tailwind's layers, so a utility on the row
        // loses, while the cells are transparent. Tabulator already scrolled.
        if (window.Land) for (const c of hit.getCells?.() || [])
          window.Land.mark(c.getElement(), { scroll: false });
      });
    });
  },

  async prepare(moduleId) {
    const mod = this.modules.find(m => m.id === moduleId);
    if (mod?.assets) await Promise.all(mod.assets.map(asset => this.loadAsset(asset)));
    return mod;
  }
};

// Exposed so the registry can be inspected, unit-tested, or extended with a
// host-specific module without forking the component. The Alpine component
// below closes over it either way, so nothing here depends on the global.
window.ViewRegistry = ViewRegistry;

// REGISTERED AT ONCE WHEN ALPINE IS ALREADY RUNNING, and on alpine:init
// otherwise. The loader's rule (docs/loader.md, "Timing invariants") is that a
// component file loads before alpine-bundle.js, and a page that boots with the
// viewer still does exactly that. A host that renders a reader only on demand
// cannot: the budget-drs app (mehrlander/budget-drs) loads this file the first time
// its Submittal view opens, long after alpine:init has fired, and a listener
// added then is never called, so every x-data="viewer(...)" in the view failed
// with "viewer is not defined". Alpine.data() works at any time for elements
// initialized after it, so registering directly is the whole fix. The same
// test alpine-bundle.js makes (window.Alpine?.directive) decides which path.
function registerViewer() {
  Alpine.data('viewer', function(opts) {
    opts = opts || {};
    // Embedded hosts (the stage preview modal) opt out of the activeFile store
    // binding and drive show() directly, and set fill so the body grows to the
    // host's height instead of the Files page's fixed calc. Defaults preserve
    // the Files view exactly.
    const bindStore = opts.bindStore !== false;
    // THE FRAME IS THE HOST'S WHEN THE VIEWER FILLS IT (2026-09-18). A filled
    // viewer sits in a pane that already has edges, a deck slide or a column,
    // and a bordered, rounded body inside it drew a card within a card: a
    // sheet opened in home's submittal reader showed as a rounded box with a
    // hairline gap to the pane on every side. So `fill` drops the border and
    // the rounding unless the host asks for them back with `frame: true`; the
    // Files view's fixed-height body keeps its frame, since there the viewer
    // is the only edge on the page.
    const frame = opts.frame ?? !opts.fill;
    const bodyClass = (opts.fill ? 'flex-1 min-h-0' : 'h-[calc(100vh-180px)]')
      + (frame ? ' border border-base-300 rounded-lg' : '');
    // WHAT A HOST CONTRIBUTES TO ONE MODULE, keyed by module id:
    // `{ pdf: { start, onPaint, onMount } }`. Namespaced rather than flat
    // because the alternative is a factory option per module per hook, and the
    // module is what knows which hooks it has. A module that reads none of
    // this is unaffected, and a host that passes none gets today's behavior.
    //
    // It exists because a host can address a file more precisely than the file
    // knows: home's submittal page points at a table AND the rows a reference
    // is about. Today the only reader is ViewRegistry.headerFilter; the slot is
    // general because the alternative was a `filter` factory option that only
    // two of eleven modules would ever read.
    const moduleOpts = opts.modules || {};
    return {
      // The registry above is the list, so name it rather than a plausible one.
      // This line advertised an `image` mode for a long time before one existed.
      description: 'Multi-mode file viewer (raw, code, preview, table, tree, edit (opt-in), image, pdf, page, docx, sheet, xlsx) with ' +
        'pluggable render modules. The image, pdf and office modules re-fetch the file as base64 through ' +
        "window.gh, since a binary's bytes do not survive the text pipeline, so they work in a " +
        'private repo too; they are the modules marked exclusive, which outranks a host\'s blanket ' +
        'defaultMode.',

      template: `
        <!-- data-sd-chrome marks this row as chrome that steps aside inside an
             immersive deck (kits/swipe-deck.js). Inert everywhere else, which
             is why it can be declared unconditionally: the component says what
             kind of thing the row is, and the host decides whether that
             matters. Without it the stage reader hid its own two bands and
             left this one sitting alone above the document, which is not full
             screen, it is one band instead of three. -->
        <div data-sd-chrome class="flex flex-wrap items-center justify-between mb-2 gap-x-2 gap-y-0 max-sm:[[data-viewer-flush]_&]:px-[10px]" x-show="file && identify">
          <!-- Wrapping is the last piece, and without it the row is simply
               over-subscribed at phone width: a filename, a stat line and three
               buttons do not fit across 390px, so the name was still being cut
               to "DP-ML…" after the truncation was pointed the right way.
               Wrapping lets the stats drop under the name and hands the name
               the row, which is the right thing to give a whole line to. -->
          <!-- flex-1 is what stops the overlap, and its absence is what
               caused one. This block sized to its CONTENT, and the stats
               inside it never wrap, so a four-figure line (the workbook
               header's "3 sheets, 1 hidden, 1 pivot, 48.0 KB", 374px of mono)
               made the block wider than the space beside the buttons and ran
               underneath them. Measured at 390px on 2026-09-14: stats at
               x 8-382, buttons at x 258-382, overlapping in both axes.
               Allowing a wrap alone does not save it, because a wrapped line
               still inherits this block's over-wide box.
               No backticks in here: the whole pane is a template literal, and
               one closed it. -->
          <div class="flex flex-1 items-baseline gap-x-2 gap-y-0.5 min-w-0 flex-wrap">
            <!-- Truncating a PATH from the right drops the one part that
                 identifies it: at phone width this read "docs/…" for a file
                 whose name was the whole point. So the DIRECTORY gives way
                 first, the shape alpineComponents/file-review.js already uses
                 for a changed file's row.
                 The shrink FACTORS are what make it safe, and a plain shrink-0
                 on the name was not: a 38-character filename then refused to
                 give up anything and ran straight through the buttons to its
                 right. Weighting the directory at 9999 means it absorbs
                 essentially all of the shrinking, so the name is only ever
                 truncated once the directory is already gone, and it can still
                 be truncated rather than overflowing. The stats hold their
                 width outright, being short and the reason the row exists. -->
            <span class="min-w-0 flex items-baseline basis-full sm:basis-auto" :class="location ? 'text-base sm:text-lg font-semibold' : 'text-sm sm:text-base font-mono'" :data-title-tip="file">
              <!-- Gone entirely below sm, not merely shrunk. Weighted
                   shrinking does stop the directory from crowding the name,
                   but on a phone it does not stop at zero: a deep path was
                   cut to the single character "p" and an ellipsis, sitting in
                   front of the filename as though it were part of it. A stub
                   that short carries no information and costs legibility, so
                   the narrow screen gets the name alone and the full path
                   stays in the title. -->
              <span x-show="dirPart && !location" class="hidden sm:inline opacity-50 truncate min-w-0 shrink-[9999]" x-text="dirPart"></span>
              <span class="truncate min-w-0 shrink" x-text="namePart"></span>
              <!-- WHERE THIS FILE ALSO LIVES, beside the file's own name and
                   wearing GitHub's mark rather than a generic open-out arrow.
                   It sat at the far right of the icon row behind an
                   ph-arrow-square-out, which named the gesture (it opens
                   something elsewhere) instead of the destination (GitHub,
                   Raw, CDN), and put a fact about THIS FILE three controls
                   away from it. btn-xs so it sits on the name's line rather
                   than setting the row's height. -->
              <details x-show="fileUrls.length" class="dropdown" data-auto-close>
                <summary class="btn btn-ghost btn-xs btn-square self-center hover:text-primary"
                         data-title-tip="Where this file also lives">
                  <i class="ph ph-github-logo text-base"></i>
                </summary>
                <ul class="dropdown-content z-30 menu p-2 shadow-lg bg-base-200 rounded-box w-40 mt-1 border border-base-300">
                  <template x-for="u in fileUrls">
                    <li><a :href="u.u" target="_blank">
                      <i class="ph" :class="u.i"></i>
                      <span x-text="u.l"></span>
                    </a></li>
                  </template>
                </ul>
              </details>
            </span>
            <!-- Held on one line where there is room for one, allowed to wrap
                 where there is not. A phone gets every figure over two lines
                 rather than one line with a figure hidden under a button.
                 The separators are joined with a NO-BREAK SPACE on their left
                 (see the report calls), so a wrapped line never opens with a
                 bare dot, which is what "48.0 KB" did on its own line. -->
            <span x-show="!statsInFab" class="text-base text-base-content/50 font-mono min-w-0 sm:whitespace-nowrap sm:shrink-0" x-text="stats"></span>
          </div>
          <div class="relative z-[1] flex items-center gap-0.5 shrink-0">
            <!-- WHERE A MODE PUTS ITS OWN CONTROLS, and the reason it is here
                 rather than inside the mode's own body. A mode that needs a
                 control had only one place to put it: a strip of its own above
                 the content. The table mode grew one, carrying a "Header
                 filters" checkbox, and it read as a second toolbar under the
                 first, in a different idiom (a labelled checkbox against a row
                 of icon buttons), costing a band of a phone screen to say one
                 thing. Two rows of chrome for one file is one too many.
                 The class is "contents" so the mode's buttons become siblings
                 of the copy and mode buttons and inherit this row's spacing,
                 rather than forming a box inside it. Filled imperatively by a
                 module's after() through ctx.controls, since the controls a table
                 offers depend on a grid that does not exist until Tabulator
                 has built it. Cleared by switchMode, so a control never
                 outlives the mode that put it there. -->
            <span data-held-edits-slot class="contents"></span>
            <span data-view-controls class="contents"></span>
            <!-- The FAB's Text tab, under its own icon (textInfo). -->
            <button x-show="statsInFab" type="button" @click="openText()" data-viewer-text-info
                    class="btn btn-square btn-ghost hover:text-primary"
                    data-title-tip="Text stats" aria-label="Text stats">
              <i class="ph ph-text-aa text-lg"></i>
            </button>
            <!-- NOT FOR A BINARY. copy() writes the viewer's text content,
                 which for a PDF or an image is the mangled UTF-8 decode of its
                 bytes, so the button was offering a screenful of replacement
                 characters as though it were the file. Same reason the header
                 line goes silent for a binary rather than deriving a lie from
                 that text (see the stats getter), and it takes a button out of
                 the row while it is at it. -->
            <!-- HOW THIS FILE IS BEING READ. Next to the mode's own controls,
                 since both are about the view rather than about the file. -->
            <details class="dropdown dropdown-end" data-auto-close>
              <summary class="btn btn-square btn-ghost hover:text-primary"
                       :data-title-tip="'Read this file as: ' + (availableModes.find(m => m.id === mode)?.label || mode)">
                <i class="ph text-lg" :class="modeIcon"></i>
              </summary>
              <!-- z-30, and the number is load-bearing. A mode drawer mounts
                   over the stage at z-20 (the sheet render's notes panel), and
                   at z-[1] this menu opened UNDERNEATH it: the control was
                   reachable, the list it opened was not. Header chrome sits
                   above anything a mode draws. -->
              <ul class="dropdown-content z-30 menu p-2 shadow-lg bg-base-200 rounded-box w-32 mt-1 border border-base-300">
                <template x-for="m in availableModes">
                  <li><a @click="switchMode(m.id)" :class="mode === m.id ? 'active' : ''">
                    <i class="ph" :class="m.icon"></i>
                    <span x-text="m.label"></span>
                  </a></li>
                </template>
              </ul>
            </details>
            <!-- LAST IN THE ROW, because it acts on the whole file and is the
                 one control here that is not a menu. It sat in the middle,
                 between two dropdowns, which read as an accident.
                 NOT FOR A BINARY: copy() writes the viewer's text content,
                 which for a PDF or an image is the mangled UTF-8 decode of its
                 bytes, so the button was offering a screenful of replacement
                 characters as though it were the file. Same reason the header
                 line goes silent for a binary rather than deriving a lie from
                 that text (see the stats getter). -->
            <button x-show="showCopy && !binaryMode" @click="copy()"
                    class="btn btn-square btn-ghost hover:text-primary"
                    :data-title-tip="copied ? 'Copied' : 'Copy the text of this file'">
              <i class="ph text-lg" :class="copied ? 'ph-check' : 'ph-copy'"></i>
            </button>
          </div>
          <!-- The location line: basis-full puts it on a row of its own, and
               the negative margin takes back the buttons' height under the
               name. -->
          <span x-show="locationRepo" class="basis-full min-w-0 flex items-center gap-0.5 -mt-2 sm:-mt-1 text-sm text-base-content/70"
                :data-title-tip="fullAddress" data-viewer-location>
            <span class="inline-flex shrink-0 items-center leading-none" role="img" :aria-label="locationRepo" :data-title-tip="locationRepo" data-viewer-repo-mark>
              <span x-show="repoMarkHtml" class="contents" x-html="repoMarkHtml"></span>
              <span x-show="!repoMarkHtml" class="font-mono" x-text="locationRepo.split('/').pop()"></span>
            </span>
            <span class="min-w-0 truncate" x-text="locationLine"></span>
          </span>
        </div>
        <div x-show="viewLoading" class="flex justify-center py-20">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
        <div x-show="!viewLoading" class="${bodyClass} bg-base-100 overflow-hidden">
          <div class="h-full" x-html="viewHtml"></div>
        </div>`,

      file: '',
      content: '',
      mode: '',
      // Set when the shown file came from somewhere other than the store's
      // open repo@ref (a cross-repo staged item): { repo, ref }. The repo/ref
      // getters prefer it, so the external links point at the file's true home.
      origin: null,
      // What a render module measured about the file, when it knows something
      // the host cannot derive from the text. Only the image module reports,
      // and only after its fetch; `stats` prefers it. Cleared by every show().
      meta: null,
      // WHERE ELSE THIS FILE OPENS, contributed by the active module and
      // concatenated into `fileUrls`. Third of the module hooks, beside
      // `report` (what the module measured) and `controls` (the header
      // buttons), and it exists for the same reason they do: a mode knows
      // something about the file that the host cannot derive, and the host
      // owns the place it is shown.
      //
      // A LINK RATHER THAN A BUTTON is the whole saving. The pdf module's
      // handoff to the workbench had a header button of its own, and the
      // open-elsewhere dropdown beside it was already the list of places this
      // file opens, carrying a `Toss render` row for HTML by exactly this
      // logic. Two controls for one idea, one of them a whole button.
      // Cleared by switchMode, so a link never outlives the mode that offered
      // it.
      modeLinks: [],
      viewLoading: false,
      commits: [],
      commitsFor: '',
      showCopy: opts.copy !== false,
      // Host option: a text file's lines and size leave the header for a
      // button that opens the FAB's Text tab.
      textInfo: !!opts.textInfo,
      // Host option: the file name is larger, with a location line under it
      // (the repository's mark and relative folder), as a swipe deck titles a file.
      location: !!opts.location,
      repoMarks: {},
      // WHETHER THIS VIEWER NAMES ITS OWN FILE. True everywhere it is the only
      // thing on the surface (the data view, the Files pane, a dropped file),
      // which is why it names the file at all. False where the HOST already
      // does, which in practice means inside the stage reader: swipe-deck's
      // header title is set per slide to the file being read, so the viewer's
      // header repeated it directly underneath and the reader saw one name
      // twice. The deck header is not "the set" and the viewer's "the file";
      // both are the file, and only one of them should say so.
      identify: opts.identify !== false,
      // The mode a freshly shown file opens in. Three forms, see resolveDefaultMode.
      defaultMode: opts.defaultMode || 'raw',
      copied: false,

      init() {
        this.$root.__viewer = this;
        // A VIEWER OWNS ITS TAPS. Inside an immersive deck (the Stage reader,
        // the file browser's) a tap on the document toggles the deck's header
        // and footer, and nearly every reading here is worked with rather
        // than only read: a sheet selects a cell, a grid sorts and copies, the
        // Structure lists pick a row. Each of those taps took the header away
        // and the next brought it back. Marked here, once, rather than mode by
        // mode; scrolling down still gives the bands' height back. Inert
        // outside an immersive deck (kits/swipe-deck.js).
        this.$el.setAttribute('data-sd-taps', '');
        // `flush`: the host gives the viewer the full width on a phone (see
        // MD_INSET).
        this.$el.toggleAttribute('data-viewer-flush', !!opts.flush);
        // The header holds the held edits' line (kits/held-edits.js) when it
        // is shown; without it the nearest host outside, if any, does.
        this.$el.toggleAttribute('data-held-edits-host', this.identify);
        this.$el.innerHTML = this.template;
        // `isConnected`: a viewer dropped within a tick of mounting would
        // otherwise init a detached tree, and every expression in the template
        // above throws against the popped scope. The pdf mode makes that
        // ordinary rather than exotic, since swipe-deck releases a slide once
        // the reader is two pages away. Diagnosed and explained in full at the
        // same guard in alpineComponents/file-review.js.
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        this.$watch('locationRepo', () => this.loadRepoMark());
        this.loadRepoMark();
        if (bindStore) this.$watch(
          () => Alpine.store('browser')?.activeFile,
          (f) => { if (f) this.show(f.path, f.content, f.origin); }
        );
      },

      get repo() { return this.origin?.repo || Alpine.store('browser')?.repo; },
      // THE LINK-BUILDING BOUNDARY, in lib/kits/repo-address.js's terms: an address
      // that names no @ref parses as '' (unspecified, so the contents API
      // resolves the repo's default branch), and '' is exactly what fileUrls
      // below cannot hold, since it yields blob//path and @/path. So the
      // fallback is resolved here, once, rather than guessed at parse time.
      // Prefer a default branch the shell actually scanned, and only for the
      // repo it scanned it for; 'main' is the last resort, not the first.
      get ref() {
        const store = Alpine.store('browser');
        const scanned = (repo) => (store && store.repo === repo && store.defaultRef) || '';
        if (this.origin) return this.origin.ref || scanned(this.origin.repo) || 'main';
        return (store && store.ref) || (store && store.defaultRef) || 'main';
      },
      get ext() { return this.file ? this.file.split('.').pop().toLowerCase() : ''; },
      // The path split so the header can let one half go and keep the other.
      // The slash rides with the DIRECTORY, so what is dropped is a whole
      // segment and the filename never arrives wearing a leading slash.
      get dirPart() { const i = this.file.lastIndexOf('/'); return i < 0 ? '' : this.file.slice(0, i + 1); },
      get namePart() { const i = this.file.lastIndexOf('/'); return i < 0 ? this.file : this.file.slice(i + 1); },
      // What a module is handed. `repo`/`ref`/`local` joined the trio when the
      // image module arrived: every module before it could work from the text,
      // and that one has to know WHERE the file is, because an image's bytes do
      // not survive the text pipeline and have to be fetched again. Reading the
      // resolved getters rather than `origin` keeps the ref-defaulting rule in
      // the one place that owns it.
      get fileContext() {
        return { name: this.file, ext: this.ext, content: this.content,
                 repo: this.origin?.local ? '' : (this.repo || ''),
                 ref: this.origin?.local ? '' : this.ref,
                 // The branch a pinned address named (`branch@commit`), so a
                 // commit on screen still knows where an edit would go.
                 branch: this.origin?.local ? '' : (this.origin?.branch || ''),
                 local: !!this.origin?.local, ...(opts.isolateCss ? { isolateCss: true } : {}) };
      },
      // An `optIn` module (the JSON editor) is offered only to a host that
      // asked for it with `edit: true`.
      get availableModes() {
        return ViewRegistry.getModes(this.fileContext).filter(m => !m.optIn || opts.edit === true);
      },
      get modeIcon() {
        const mod = ViewRegistry.modules.find(m => m.id === this.mode);
        return mod ? mod.icon : 'ph-text-t';
      },
      // Whether the open mode's file is BINARY: its bytes did not survive the
      // text pipeline, so the text this component holds is not the file. Two
      // modules declare it rather than the getters naming extensions, which is
      // what they used to do. The list was going to grow by one for every such
      // module, in two places, and the second place was already wrong for PDFs
      // before this: viewHtml asked isImage, so a PDF that arrived with empty
      // content rendered nothing at all rather than the pane that goes and
      // fetches its own bytes.
      get binaryMode() {
        return !!ViewRegistry.modules.find(m => m.id === this.mode)?.binary;
      },
      get locationRepo() {
        return this.location && this.file && !this.origin?.local ? this.repo || '' : '';
      },
      // The filename is the title; the mark names the repository beside its folder.
      get locationLine() {
        return this.locationRepo ? this.dirPart.replace(/\/$/, '') : '';
      },
      async loadRepoMark() {
        const repo = this.locationRepo, M = window.RepoMark;
        if (!repo || !M?.of || Object.hasOwn(this.repoMarks, repo)) return;
        this.repoMarks = { ...this.repoMarks, [repo]: null };
        try {
          const mark = await M.of(repo);
          this.repoMarks = { ...this.repoMarks, [repo]: mark || '' };
        } catch {
          this.repoMarks = { ...this.repoMarks, [repo]: '' };
        }
      },
      get repoMarkHtml() {
        const mark = this.repoMarks[this.locationRepo];
        return mark ? window.RepoMark?.html?.(mark, { cls: 'text-sm', color: 'text-base-content/70' }) || '' : '';
      },
      get fullAddress() {
        const b = this.origin?.branch;
        return this.repo + '@' + (b && b !== this.ref ? b + '@' + this.ref : this.ref) + ':' + this.file;
      },
      // A module's own report (meta) keeps the line.
      get statsInFab() {
        return this.textInfo && !!this.content && !this.meta && !this.binaryMode;
      },
      // The last host is the shell's window inside a toss.
      async openText() {
        if (!window.subjectChannel) await viewerGh()?.load('kits/subject-channel.js').catch(() => {});
        const hosts = window.subjectChannel ? window.subjectChannel.hosts() : [window];
        const w = hosts[hosts.length - 1];
        w.dispatchEvent(new w.CustomEvent('web-tools:open-drawer', { detail: { tab: 'text' } }));
      },
      get stats() {
        // A module that measured the file outranks the text: for an image the
        // "lines" are however many newline bytes fall in the binary and the KB
        // is the size of the mangled decode, both false. This line goes silent
        // for a binary rather than lie, and speaks again when the module has
        // fetched real bytes and reported true numbers.
        if (this.meta) return this.meta;
        if (this.binaryMode) return '';
        if (!this.content) return '';
        return this.content.split('\n').length + ' lines · ' + window.Traffic.fmtBytes(new Blob([this.content]).size);
      },
      get viewHtml() {
        // A binary is the one kind whose pane is worth drawing with no content
        // behind it: the module fetches its own bytes, so empty text is a
        // normal state rather than nothing to show.
        if (!this.file) return '';
        if (!this.content && !this.binaryMode) return '';
        const mod = ViewRegistry.modules.find(m => m.id === this.mode) || ViewRegistry.modules[0];
        return mod.render(this.fileContext);
      },
      get fileUrls() {
        // A local-only file (origin.local, e.g. a dropped file in the stage
        // preview) has no GitHub home, so it gets no repo links.
        if (this.origin?.local) return [];
        const r = this.repo;
        const ref = this.ref;
        if (!r || !this.file) return [];
        const urls = [
          { l: 'GitHub', i: 'ph-github-logo', u: window.RepoAddress.github.blob(r, ref, this.file) },
          { l: 'Raw',    i: 'ph-file-text',   u: 'https://raw.githubusercontent.com/' + r + '/' + ref + '/' + this.file }
        ];
        // HTML in an allowlisted repo also opens live at this ref via
        // toss-render's address mode (same-origin, so its lib chain works —
        // unlike the Preview mode's opaque blob iframe).
        if (this.ext === 'html' && r.split('/')[0] === 'mehrlander') {
          urls.push({ l: 'Toss render', i: 'ph-disc',
            u: 'https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=' + r + '@' + ref + ':' + this.file });
        }
        // The active mode's own, last: a module's row is about this file read
        // THIS way, so it belongs under the three that are true of any file.
        return urls.concat(this.modeLinks);
      },

      // Resolve which of the available modes a freshly shown file opens in.
      // `defaultMode` accepts three forms, in increasing generality:
      //   string    'preview'                              one mode for every file
      //   ext map   { md: 'preview', json: 'tree', '*': 'raw' }   keyed by extension, '*' catch-all
      //   function  (file) => modeId                       file is { name, ext, content },
      //                                                    so it can key on size (content.length), etc.
      // The resolved id is honored only when that mode is actually available for
      // the file (its module test() passed); otherwise it falls back to raw, then
      // to the first available mode. A map/function may return a falsy value to
      // defer to that same fallback.
      //
      // An EXCLUSIVE available mode outranks all of that. Images claimed it
      // first and workbooks claim it now, and the two make the same argument: a
      // host that sets `defaultMode: 'raw'` for its file view is saying how to
      // open a text file, since that is the only kind it had; it cannot
      // distinguish that from asking for a PNG's mangled bytes, or a ZIP's, as
      // text, which nobody has ever wanted. So a module that alone can display
      // the file wins, and the mode strip still offers raw one tap away. A
      // caller naming the exclusive mode explicitly gets the same answer, so
      // the rule only ever redirects a default.
      //
      // Exclusive modes are mutually exclusive by construction, since each
      // tests a disjoint set of extensions; the find below takes the first if
      // that ever stops being true.
      //
      // A `claims` module TAKES THE DEFAULT BACK from the exclusive one, and
      // exists because "which mode" is sometimes a fact about the REFERENCE
      // rather than about the file. A workbook opens on the sheet render; a
      // workbook addressed as `?col=Fund&find=600-6` names rows, and only the
      // grid can narrow to rows. A module claims by reading the host's options
      // for itself, which is the same slice `after` is handed, so a claim can
      // never be made on another module's behalf or on options it cannot see.
      resolveDefaultMode(file, modes) {
        const only = modes.find(m => m.exclusive);
        if (only) {
          return modes.find(m => m.claims && m.claims(file, moduleOpts[m.id] || {})) || only;
        }
        const dm = this.defaultMode;
        let id;
        try {
          if (typeof dm === 'function') id = dm(file);
          else if (dm && typeof dm === 'object') id = dm[file.ext] ?? dm['*'];
          else id = dm;
        } catch (e) { id = null; }
        return modes.find(m => m.id === id) || modes.find(m => m.id === 'raw') || modes[0];
      },

      async show(file, content, origin) {
        this.file = file;
        this.content = content;
        this.origin = origin || null;
        // Anything a module published about the LAST file, dropped before the
        // next one loads. A host reading __sheets between the show() and the
        // module's mount would otherwise get the previous workbook's tabs and
        // a switch that moves a table nobody is looking at.
        this.$root.__sheets = null;
        this.meta = null;
        this.modeLinks = [];
        this.commits = [];
        this.commitsFor = '';
        this.viewLoading = true;
        const modes = this.availableModes;
        const preferred = this.resolveDefaultMode(this.fileContext, modes);
        await this.switchMode((preferred || modes[0]).id);
      },

      // WHICH after() IS STILL THE CURRENT ONE, per viewer instance. This was
      // a counter on the REGISTRY, which is a singleton, so it answered "the
      // most recent call anywhere on the page" and not "the most recent call
      // in this viewer". One viewer could not tell the difference; three can,
      // and the stage reader mounts three (the deck builds the reader's slide
      // and its neighbours). Each new mount bumped the shared counter, so the
      // viewers already in flight read themselves as superseded and stopped at
      // their next await, leaving a slide on "Reading the PDF…" for good.
      _afterSeq: 0,

      async switchMode(id) {
        this.viewLoading = true;
        // Before the new mode mounts, not after: a control belongs to one mode,
        // and the raw view inheriting the table view's filter toggle would be
        // a button that operates something no longer on screen.
        // Found by attribute rather than through $refs, the same way openUrls
        // reaches its dialog: this template is injected as a string, so an
        // x-ref on it is not registered and $refs.controls reads undefined,
        // which is a slot that silently never fills rather than an error.
        this.controlSlot()?.replaceChildren();
        this.$root.querySelector('[data-held-edits-slot]')?.replaceChildren();
        this.modeLinks = [];
        const mod = await ViewRegistry.prepare(id);
        this.mode = id;
        const seq = ++this._afterSeq;
        await new Promise(r => this.$nextTick(r));
        // `after` gets a way back, not just the file. Only one module needs
        // `report`: the image module learns the file's REAL byte count and
        // pixel size when it fetches, facts the host cannot derive from the
        // text it holds and had been printing wrongly. Anything a module
        // reports is scoped to the file on screen and cleared by the next
        // show().
        //
        // `root` and `alive` are what make a module SAFE TO MOUNT TWICE, and
        // both were missing. A module used to find its own markup with
        // document.getElementById, which is a page-wide question with one
        // answer, so the second viewer on a page rendered into the FIRST
        // one's DOM: its pager, its page count, its byte size and its canvas
        // all landed on a slide showing a different document, and its own
        // slide was never touched. `root` is this viewer's element, and
        // `alive` is this call's own claim on it.
        const mounting = mod.after && mod.after(this.fileContext, {
          report: (m) => { this.meta = m || null; },
          links: (list) => { this.modeLinks = Array.isArray(list) ? list : []; },
          controls: this.controlSlot(),
          root: this.$root,
          alive: () => this._afterSeq === seq && this.$root.isConnected,
          // This module's slice of the host's contributions, never the whole
          // bag: a module has no business reading another's options.
          opts: moduleOpts[id] || {},
        });
        this.viewLoading = false;

        // AND THE MOUNT IS PART OF THE SHOW, which is the whole contract a
        // host has to go on. `after` is a module's async mount: it fetches
        // the bytes, loads its library, parses, draws, and publishes
        // whatever it publishes on `root`. That promise used to be dropped
        // here, so `show()` resolved before this function had been CALLED,
        // and every host that needed anything the module produces had to
        // guess when. Five workarounds grew out of that one gap: a poll for
        // the sheet list at three call sites in home's submittal page, a
        // second poll there for the first drawn grid, and the effect in
        // stage.js watching `meta`. So show() now means what its callers
        // already read it as: the file is shown.
        //
        // SETTLED, NOT SUCCEEDED. A module reports its own failure in its
        // own pane and has always been allowed to give up; awaiting it must
        // not turn that into a rejected show() for a host that never had one
        // to handle. What a module publishes after this point, from a
        // callback it does not itself await, is still not covered: the image
        // module reports its pixel size from an `img.onload`, so `meta` stays
        // a reactive read.
        //
        // The two costs, neither worth a timeout: show() is now as slow as
        // the mount, which for a PDF is the whole pdf.js load, and a mount
        // that never settles never resolves, where before it resolved onto a
        // blank pane.
        try { await mounting; }
        catch (e) { console.error(`viewer: the ${id} module failed to mount`, e); }
      },

      controlSlot() { return this.$root.querySelector('[data-view-controls]'); },

      openUrls() {
        const el = this.$root.querySelector('dialog.viewer-urls');
        if (el) el.showModal();
      },

      async copy() {
        if (!this.content) return;
        await navigator.clipboard.writeText(this.content);
        this.copied = true;
        setTimeout(() => { this.copied = false; }, 1500);
      }
    };
  });
}
if (window.Alpine?.directive) registerViewer();
else document.addEventListener('alpine:init', registerViewer);
