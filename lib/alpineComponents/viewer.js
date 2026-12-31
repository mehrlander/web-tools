const viewerGh = () => typeof gh === 'undefined' ? window.gh : gh;
// A page of this site, on the branch this page runs from (?use=), if any.
const sitePage = (path) => {
  const use = window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use');
  return 'https://mehrlander.github.io/web-tools/pages/' + path + (use ? '?use=' + encodeURIComponent(use) : '');
};
// An HTML file as an iframe's srcdoc. Such a document resolves "#far" against the
// page that holds it, so a contents link would put that page in the frame in place
// of the file: the script sends it to the document's own address instead. The
// doctype stays first.
const framedHtml = (html) => String(html ?? '').replace(/^(?:(?:\s|<!--(?:(?!-->)[^])*-->)*<!doctype[^>]*>)?/i, (start) => start + `<script>addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || e.defaultPrevented) return;
  e.preventDefault();
  location.href = 'about:srcdoc' + a.getAttribute('href');
});<\/script>`);
// The libraries more than one mode needs, each at one address.
const TABULATOR = [
  'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
  'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js'
];
const PRISM = [
  'https://cdn.jsdelivr.net/combine/npm/prismjs/themes/prism.min.css',
  'https://cdn.jsdelivr.net/combine/npm/prismjs/prism.min.js,npm/prismjs/plugins/autoloader/prism-autoloader.min.js'
];
const MARKDOWN = ['markdown'];   // marked and DOMPurify, by markdownHtml.load
// The extensions Code takes, and what Prism calls each language.
const PRISM_NAME = {
  ...Object.fromEntries('js jsx ts py sh html md json yml yaml css rb go java cpp c sql xml'.split(' ').map(x => [x, x])),
  mjs: 'js', cjs: 'js', rs: 'rust', ps1: 'powershell', psm1: 'powershell', psd1: 'powershell', bas: 'vba', cls: 'vba', frm: 'vba',
};
// THE MODES IN FILES OF THEIR OWN. A mode of `modules` that names `kits` is drawn
// by those files, and the page runs none of them until the mode is first opened:
// prepare() loads and joins them before the mode is drawn. Each sets window[ns] to
// a function of the registry that answers { modes, ...members }. `modes` holds, by
// id, the render() and after() of the modes it draws, and the members become the
// registry's own, so the kits of one mode reach each other through it. A mode's
// `ahead` names the library files it will ask for itself, started beside its kits
// so that a first opening does not wait for one after the other.
// node/test/viewer-kits.test.mjs holds each mode to its file.
const VIEW_KITS = {
  pdf: { path: 'kits/viewer-pdf.js', ns: 'ViewerPdf' },
  docx: { path: 'kits/viewer-docx.js', ns: 'ViewerDocx' },
  pptx: { path: 'kits/viewer-pptx.js', ns: 'ViewerPptx' },
  workbook: { path: 'kits/viewer-workbook.js', ns: 'ViewerWorkbook' },
  sheet: { path: 'kits/viewer-sheet.js', ns: 'ViewerSheet' },
  sheetDraw: { path: 'kits/viewer-sheet-draw.js', ns: 'ViewerSheetDraw' },
  sheetSelect: { path: 'kits/viewer-sheet-select.js', ns: 'ViewerSheetSelect' },
  sheetPivot: { path: 'kits/viewer-sheet-pivot.js', ns: 'ViewerSheetPivot' },
  grid: { path: 'kits/viewer-grid.js', ns: 'ViewerGrid' },
  structure: { path: 'kits/viewer-structure.js', ns: 'ViewerStructure' },
};
const WORKBOOK = ['kits/xlsx.js', 'kits/xlsx-chart.js'];   // `ahead` for the three workbook modes
const joined = new Map();   // the kits this registry has, or is loading
const ViewRegistry = {
  // Prism again would replace window.Prism, so what the page has already, from
  // whichever address, is not loaded.
  TABULATOR,       // the table's library, for a kit that draws one
  _jseMod: null,   // the JSON editor, kept from its first use
  loadAsset(url) {
    if (url === MARKDOWN[0]) return window.markdownHtml.load();
    const here = url === PRISM[1] ? window.Prism?.plugins?.autoloader : url === TABULATOR[1] ? window.Tabulator : null;
    return here ? Promise.resolve() : window.loadAsset(url).then(() => this.prismLanguages());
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
  sitePage,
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
  // should be reported. The last answer is kept: the tab strip asks on every
  // change of mode, and each parse reads the whole file.
  _rows: { content: null, is: false },
  isRowArray(content) {
    if (this._rows.content === content) return this._rows.is;
    const s = String(content || '').trimStart();
    let is = false;
    if (s[0] === '[') try {
      const v = JSON.parse(s);
      is = Array.isArray(v) && v.length > 0 && v.every(r => r && typeof r === 'object' && !Array.isArray(r));
    } catch { /* not JSON, so not rows */ }
    this._rows = { content, is };
    return is;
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
      assets: PRISM,
      test: (f) => Object.hasOwn(PRISM_NAME, f.ext),
      render: (f) => `<div class="bg-[#f5f2f0] h-full overflow-hidden"><pre class="!m-0 !p-4 !bg-transparent h-full overflow-auto !text-sm leading-5"><code class="language-${PRISM_NAME[f.ext]}">${ViewRegistry.esc(f.content)}</code></pre></div>`,
      // Highlight, then declare. The order is load-bearing in one direction
      // only: highlighting rewrites the box's children and would drop nothing,
      // since the declaration lives on the box itself, but the source has to be
      // the file as fetched and Prism never changes a character of it.
      after: (f, ctx) => {
        if (window.Prism) {
          ViewRegistry.prismLanguages();
          const box = (ctx?.root || document).querySelector('code');
          if (box) Prism.highlightElement(box);   // not highlightAll, which does every slide's again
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
        else ViewRegistry.loadLib('kits/src-doc.js')
          .then(() => ViewRegistry.loadLib('kits/code-doc.js')).then(go).catch(() => {});
      }
    },
    {
      // The file read through its comments, the code folded between them
      // (kits/comment-view.js). Prism comes along for a bar opened to its code.
      id: 'comments', label: 'Comments', icon: 'ph-chat-centered-text',
      assets: PRISM,
      test: (f) => ['py', 'js', 'mjs', 'html'].includes(f.ext),
      render: () => `<div data-comment-view class="h-full overflow-auto bg-base-100 px-4 py-3"></div>`,
      after: (f, ctx) => {
        ViewRegistry.prismLanguages();
        const go = () => {
          if (ctx?.alive?.() === false || !window.commentView) return;
          const box = pane();
          if (box) window.commentView.render(box, f.content, f.ext);
        };
        const pane = () => (ctx?.root || document).querySelector('[data-comment-view]');
        if (window.commentView) go();
        else return ViewRegistry.loadLib('kits/comment-view.js').then(go).catch((e) => {
          if (ctx?.alive?.() !== false && pane()) pane().textContent = 'The comments could not be drawn: ' + (e?.message || e);
        });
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
      assets: MARKDOWN,
      render: (f) => {
        if (f.ext === 'html') {
          return `<iframe srcdoc="${ViewRegistry.esc(framedHtml(f.content))}" class="w-full h-full bg-white" sandbox="allow-scripts allow-modals"></iframe>`;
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
          window.mdDoc.enhance(el, ViewRegistry.stripFrontmatter(f.content), { addr, edit, full: f.content });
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
          else ViewRegistry.loadLib('kits/md-track.js').then(() => window.mdTrack && run()).catch(() => {});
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
            : ViewRegistry.loadLib('kits/held-edits.js').then(() => window.HeldEdits && run())).catch(() => {});
        };
        if (window.mdDoc) go();
        else ViewRegistry.loadLib('kits/src-doc.js')
          .then(() => ViewRegistry.loadLib('kits/md-doc.js')).then(go).catch(() => {});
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
        const line = (cls, text) => Object.assign(document.createElement('div'), { className: cls + ' text-sm opacity-60 italic', textContent: text });
        // Drawn beside what is on screen and put in its place when it is whole,
        // so a longer read that fails leaves the history already there.
        const draw = async (limit) => {
          try {
            if (!window.mdHistory) await ViewRegistry.loadLib('kits/md-history.js');
            if (!window.mdHistory) throw new Error('the history kit is unavailable');
            if (!f.repo || !f.name) throw new Error('no repository behind this file');
            const next = document.createElement('div');
            const handle = await window.mdHistory.render(next, ViewRegistry.stripFrontmatter(f.content), {
              source: window.mdHistory.gitSource(f.repo), path: f.name, ref: f.ref || '', limit, onMore: draw,
            });
            if (!alive()) return;
            if (!handle.count && handle.walked.commits.length) next.prepend(line('mb-3', handle.walked.truncated
              ? `No paragraph of this file changed in the last ${handle.walked.commits.length} commits that touched it.`
              : 'Every paragraph of this file stands as it was first written.'));
            box.replaceChildren(next);
          } catch (error) {
            if (!alive()) return;
            const why = error?.message || error;
            if (limit > window.mdHistory?.LIMIT) box.append(line('mt-2', `Could not read further back (${why}).`));
            else box.replaceChildren(line('', `History unavailable (${why}). The file itself is on Preview.`));
          }
        };
        await draw(window.mdHistory?.LIMIT || 20);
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
      assets: MARKDOWN,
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
          const at = (path, ref) => `${repo}/contents/${window.GH.path(path)}?ref=${encodeURIComponent(ref)}`;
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
          document.addEventListener('keydown', keys, { capture: true, signal: ctx?.signal });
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
      assets: TABULATOR,
      // A JSON array of records, or a delimited table. CSV/TSV get no other
      // structured mode (they aren't in the code module's language list), so
      // without this a data file renders as raw text and nothing else.
      test: (f) => (f.ext === 'json' && ViewRegistry.isRowArray(f.content)) ||
                   ['csv', 'tsv'].includes(f.ext),
      // Both of this mode's controls go to the viewer's header through
      // ctx.controls, so the content box is the table and nothing else.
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
                  at: atOpts?.at,
                  // Offered where a host has a workbench: the budget-drs app does.
                  onWorkbench: window.parent?.__intakeDelimited ? (r, n) => window.parent.__intakeDelimited(f.content, n)
                    : window.__tf?.wb?.() ? () => window.__tf.wb().processText(f.content) : undefined,
                },
              });
              ctx.onLeave?.(() => exp.destroy());
              ViewRegistry.showHeaderFilter(exp.table, filterOpts);
              ViewRegistry.landRow(exp.table, atOpts);
              if (exp.table && ctx?.controls) {
                ViewRegistry.mountTableControls(ctx.controls, exp.table, f);
              }
            } else {
              const config = {
                data: rows,
                ...(delimited ? {
                  columns: delimited.columns.map(c => ({ ...c, title: ViewRegistry.esc(c.title), headerFilter: 'input' })),
                  nestedFieldSeparator: false,
                } : {
                  autoColumns: true,
                  autoColumnsDefinitions: (defs) => defs.map(d => ({ ...d, title: ViewRegistry.esc(d.title ?? d.field), headerFilter: 'input' })),
                }),
                layout: "fitData",
                height: "100%",
                ...ViewRegistry.headerFilter(filterOpts),
              };
              const table = window.rowMenu?.grid
                ? window.rowMenu.grid(target, config, { noun: 'row' })
                : new Tabulator(target, config);
              ctx.onLeave?.(() => table.destroy());
              ViewRegistry.showHeaderFilter(table, filterOpts);
              ViewRegistry.landRow(table, atOpts);
              ViewRegistry.mountTableControls(ctx?.controls, table, f);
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
          views: ['tree', 'schema', 'table'], stored: !!host?.opts?.stored,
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
          const got = await ViewRegistry.fileBytes(f);
          bytes = got.size;
          show('data:' + mime + ';base64,' + window.GH.toBase64(got.bytes));
        } catch (e) {
          fail(e?.reader ? e.message : 'Could not read the image: ' + ((e && e.message) || String(e)));
        }
      }
    },
    {
      id: 'pdf', label: 'PDF', icon: 'ph-file-pdf', kits: ['pdf'], ahead: ['kits/pdf.js'],
      exclusive: true, binary: true,
      test: (f) => ViewRegistry.isPdf(f.ext),
    },
    {
      id: 'sheet', label: 'Sheet', icon: 'ph-microsoft-excel-logo', kits: ['workbook', 'sheet', 'sheetDraw', 'sheetSelect', 'sheetPivot'], ahead: WORKBOOK,
      exclusive: true,
      test: (f) => ViewRegistry.isWorkbook(f.ext),
    },
    {
      // The id is a host's contract: a page contributes options by it, as
      // `xlsx: { filter }` for a `?col=&find=` address.
      id: 'xlsx', label: 'Grid', icon: 'ph-table', kits: ['workbook', 'grid'], ahead: WORKBOOK,
      assets: TABULATOR,
      test: (f) => ViewRegistry.isWorkbook(f.ext),
      // A `?col=&find=` reference names ROWS, and rows are what this mode can
      // narrow to. Opening the sheet render there would show the whole form
      // with the reference's whole point discarded.
      claims: (f, opts) => ViewRegistry.isWorkbook(f.ext) && !!(opts?.filter?.col && opts?.filter?.find),
    },
    {
      id: 'xlsx-structure', label: 'Structure', icon: 'ph-tree-structure', kits: ['workbook', 'structure'], ahead: WORKBOOK,
      assets: TABULATOR,
      test: (f) => ViewRegistry.isWorkbook(f.ext),
    },
    {
      id: 'page', label: 'Page', icon: 'ph-microsoft-word-logo', kits: ['docx'], ahead: ['kits/docx.js'],
      exclusive: true,
      test: (f) => ViewRegistry.isDocument(f.ext),
    },
    {
      id: 'docx', label: 'Document', icon: 'ph-file-doc', kits: ['docx'],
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
    },
    {
      id: 'slides', label: 'Slides', icon: 'ph-microsoft-powerpoint-logo', kits: ['pptx'],
      exclusive: true,
      test: (f) => ViewRegistry.isDeck(f.ext),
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
  // flag, so only a fence that opens the file counts, and only one with a
  // `key:` line under it: a document may open with a rule.
  stripFrontmatter(text) {
    return String(text ?? '').replace(/^---[ \t]*\r?\n(?=[\w.-]+:)[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '');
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
  // A failure is kept here (window.__note) and thrown on, so a caller that can
  // do without the file only goes on. The next ask tries again.
  async loadLib(path) {
    try { return await viewerGh().load(path, { retry: true }); }
    catch (e) { window.__note?.(e, { where: 'alpineComponents/viewer.js', why: path + ' did not load' }); throw e; }
  },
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
  mountTableControls(slot, table, f) {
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

  // Bytes, from the two sources every binary module here reads: a local file
  // was decoded by its host and arrives as a data: URI, a repo file has to be
  // fetched because the text pipeline destroyed them on the way in. A failure
  // a reader can act on is thrown with `reader: true` so a module prints it as
  // written rather than behind "Could not read the workbook".
  async fileBytes(f) {
    const stop = (msg) => { throw Object.assign(new Error(msg), { reader: true }); };
    const carried = /^data:[^;,]*;base64,([\s\S]*)$/.exec(String(f.content || '').trim());
    if (carried) {
      const bytes = window.GH.decodeBytes(carried[1]);
      return { bytes, size: bytes.length };
    }
    if (f.repo && f.name && viewerGh()) {
      // The page's own client, pointed at this file's repository. A ref nobody
      // named is left empty, which GitHub answers from the default branch.
      const at = Object.assign(Object.create(viewerGh()), { repo: f.repo, ref: '' });
      const { bytes, size } = await at.bytes(f.name, { ref: f.named ?? f.ref });
      if (!bytes.length && size) stop('GitHub returned no bytes for that file.');
      return { bytes, size: size ?? bytes.length };
    }
    if (f.local) stop('This file is local and its bytes did not survive the trip. Drop it again to read it.');
    stop('No repo behind this file, so its bytes cannot be fetched.');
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

  // One of VIEW_KITS, joined to this registry once. Always asked of the viewer's
  // own loader, which keeps what it has run: a page can hold two viewers at two
  // refs, and what window[ns] already holds may be the other one's. A file that
  // did not load is asked for again the next time.
  joinKit(key) {
    if (!joined.has(key)) joined.set(key, (async () => {
      const { path, ns } = VIEW_KITS[key];
      await viewerGh()?.load?.(path, { retry: true });
      const { modes = {}, ...members } = window[ns](this);
      Object.assign(this, members);
      for (const id in modes) Object.assign(this.modules.find(m => m.id === id), modes[id]);
    })().catch(e => { joined.delete(key); throw e; }));
    return joined.get(key);
  },

  // A mode ready to draw: what it takes from a CDN, and the kits it is drawn by.
  // A file asked for ahead that fails is the mode's to say, when it asks.
  async prepare(moduleId) {
    const mod = this.modules.find(m => m.id === moduleId);
    for (const path of mod?.ahead || []) (async () => viewerGh().load(path))().catch(() => {});
    await Promise.all([...(mod?.assets || []).map(asset => this.loadAsset(asset)), ...(mod?.kits || []).map(key => this.joinKit(key))]);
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
    // WHAT A HOST CONTRIBUTES TO ONE MODULE, keyed by module id, as
    // `{ table: { filter, at }, changes: { base } }`: a host can address a file
    // more precisely than the file knows. Each module reads its own slice, and
    // one that reads none is unaffected.
    const moduleOpts = opts.modules || {};
    return {
      description: 'One file read in any of the modes ViewRegistry holds for its kind.',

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
          <!-- With a location line the name keeps two fifths of the row, so a
               pill of held edits sends the buttons to a row of their own. -->
          <div class="flex flex-1 items-baseline gap-x-2 gap-y-0.5 flex-wrap" :class="location ? 'min-w-2/5' : 'min-w-0'">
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
            <span x-show="!statsInFab && !locationRepo" class="text-base text-base-content/50 font-mono min-w-0 sm:whitespace-nowrap sm:shrink-0" x-text="stats"></span>
          </div>
          <div class="relative z-[1] ml-auto flex items-center gap-0.5 shrink-0" :class="location && '[&_.btn-square]:[--size:2rem]'">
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
                    :data-title-tip="copied == null ? 'Copy the text of this file' : copied ? 'Copied' : 'The copy failed'">
              <i class="ph text-lg" :class="copied == null ? 'ph-copy' : copied ? 'ph-check' : 'ph-warning'"></i>
            </button>
          </div>
          <!-- What the file is, on one row of its own under the name: its
               folder, its figures and its page in the Map. It takes no negative
               margin, which printed it over the figures. -->
          <div x-show="locationRepo" class="basis-full min-w-0 flex flex-wrap items-center gap-x-3 text-sm text-base-content/70" data-viewer-location>
          <span class="min-w-0 flex items-center gap-1" :data-title-tip="fullAddress" data-viewer-address>
            <span class="inline-flex shrink-0 items-center leading-none" role="img" :aria-label="locationRepo" :data-title-tip="locationRepo" data-viewer-repo-mark>
              <span x-show="repoMarkHtml" class="contents" x-html="repoMarkHtml"></span>
              <span x-show="!repoMarkHtml" class="font-mono" x-text="locationRepo.split('/').pop()"></span>
            </span>
            <span class="min-w-0 truncate" x-text="locationLine"></span>
          </span>
          <span x-show="!statsInFab && stats" class="tabular-nums" x-text="stats" data-viewer-stats></span>
          <a x-show="mapPage" :href="mapPage?.href" target="_top" data-map-link
             class="inline-flex items-center gap-1 hover:text-primary"
             :data-title-tip="'Open in the Map: ' + (mapPage?.label || '')" :aria-label="'Open in the Map: ' + (mapPage?.label || '')">
            <i class="ph ph-compass"></i>Map</a>
          </div>
        </div>
        <div x-show="viewLoading" class="flex justify-center py-20">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
        <div x-show="!viewLoading" class="${bodyClass} bg-base-100 overflow-hidden">
          <div class="h-full" data-view-body></div>
        </div>`,

      file: '',
      content: '',
      mode: '',
      // Set when the shown file came from somewhere other than the store's
      // open repo@ref (a cross-repo staged item): { repo, ref }. The repo/ref
      // getters prefer it, so the external links point at the file's true home.
      origin: null,
      // What a render module measured about the file, when it knows something
      // the host cannot derive from the text, such as an image's pixels. `stats`
      // prefers it. Cleared by every show().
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
      showCopy: opts.copy !== false,
      // Host option: a text file's lines and size leave the header for a
      // button that opens the FAB's Text tab.
      textInfo: !!opts.textInfo,
      // Host option: the file name is larger, with a location line under it
      // (the repository's mark and relative folder), as a swipe deck titles a file.
      location: !!opts.location,
      // The file's page in the app's Map, { href, label }, when the host knows it.
      get mapPage() { return this.locationRepo ? opts.mapPage?.() || null : null; },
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
      copied: null,   // whether the last copy was made, for a moment after it

      init() {
        this.$root.__viewer = this;
        // A host that mounts one for a tap reads the file next, so the wait
        // starts here (_timeFile); one bound to the store waits on nobody yet.
        if (!bindStore) { this._asked = true; window.__loadAsk?.('file'); }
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
        window.mountTemplate(this);
        this.$watch('locationRepo', () => this.loadRepoMark());
        this.loadRepoMark();
        if (bindStore) this.$watch(
          () => Alpine.store('browser')?.activeFile,
          (f) => { if (f) this.show(f.path, f.content, f.origin); }
        );
      },

      // What the mode on screen left behind goes with the viewer.
      destroy() { this._leave?.(); },

      get repo() { return this.origin?.repo || Alpine.store('browser')?.repo; },
      // THE LINK-BUILDING BOUNDARY, in lib/kits/repo-address.js's terms: an address
      // that names no @ref parses as '' (unspecified, so the contents API
      // resolves the repo's default branch), and '' is exactly what fileUrls
      // below cannot hold, since it yields blob//path and @/path. So the
      // fallback is resolved here, once, rather than guessed at parse time.
      // What the address or the page's selection (?refs=, GH.refFor) names, then
      // a default branch the shell scanned, and only for the repo it scanned it
      // for; 'main' is the last resort, for a link. A read asks at namedRef,
      // where '' has GitHub answer from the default branch.
      get namedRef() {
        const store = Alpine.store('browser'), o = this.origin;
        if (!o) return store?.ref || store?.defaultRef || '';
        return o.ref || window.GH?.refFor?.(o.repo, this.file) || (store?.repo === o.repo && store.defaultRef) || '';
      },
      get ref() { return this.namedRef || 'main'; },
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
                 named: this.origin?.local ? '' : this.namedRef,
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
          { l: 'Raw',    i: 'ph-file-text',   u: 'https://raw.githubusercontent.com/' + r + '/' + window.RepoAddress.github.enc(ref + '/' + this.file) }
        ];
        // HTML in an allowlisted repo also opens live at this ref via
        // toss-render's address mode (same-origin, so its lib chain works —
        // unlike the Preview mode's opaque blob iframe).
        if (this.ext === 'html' && r.split('/')[0] === 'mehrlander') {
          urls.push({ l: 'Toss render', i: 'ph-disc',
            u: sitePage('toss-render.html') + '#gh=' + r + '@' + ref + ':' + this.file });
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

      // How long a file took to show itself, from the mount or, for the next file
      // in the same viewer, from its own opening (gh-boot.js, __loadReady). A
      // slide beside the one on screen is not waited for.
      _asked: false,
      _timeFile(outcome) {
        const pane = this.$root.querySelector('[data-view-body]'), at = pane?.getBoundingClientRect();
        if (!outcome) {
          if (!pane || pane.querySelector('.loading') || !(pane.textContent.trim() || pane.querySelector('img, canvas, iframe, svg'))) return;
          outcome = 'content';
        }
        requestAnimationFrame(() => setTimeout(() => { if (at?.width && at.left < window.innerWidth && at.right > 0) window.__loadReady?.('file', 'content', outcome); }, 0));
      },
      async show(file, content, origin) {
        if (!this._asked) window.__loadAsk?.('file');
        this._asked = false;
        this.file = file;
        this.content = content;
        this.origin = origin || null;
        // What a module published about the LAST file, dropped before the next one
        // loads: a host reading it in between would drive a table nobody sees.
        this.$root.__sheets = this.$root.__doc = this.$root.__deck = null;
        this.meta = null;
        this.modeLinks = [];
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

      // Ends the mount on screen: its listeners, its grid (see onLeave below).
      _leave: null,

      async switchMode(id) {
        // Claimed before anything is waited for, so of two switches the later one
        // stands whichever files arrive first.
        const seq = ++this._afterSeq, current = () => this._afterSeq === seq && this.$root.isConnected;
        this._leave?.();
        const leaving = new AbortController();
        this._leave = () => leaving.abort();
        this.viewLoading = true;
        // Before the new mode mounts, not after: a control belongs to one mode,
        // and the raw view inheriting the table view's filter toggle would be
        // a button that operates something no longer on screen. Found by
        // attribute: an x-ref in a template injected as a string is not registered.
        this.controlSlot()?.replaceChildren();
        this.$root.querySelector('[data-held-edits-slot]')?.replaceChildren();
        this.modeLinks = [];
        const pane = this.$root.querySelector('[data-view-body]');
        let mod;
        try { mod = await ViewRegistry.prepare(id); }
        catch (e) {
          if (!current()) return;
          window.__note?.(e, { where: 'alpineComponents/viewer.js', why: this.file + ' is not drawn as ' + id });
          this.mode = id;
          pane.innerHTML = `<p class="p-6 text-sm text-error">${ViewRegistry.esc(e?.message || e)}, so the file cannot be shown this way. The Raw mode needs nothing loaded.</p>`;
          this.viewLoading = false;
          this._timeFile('failed');
          return;
        }
        if (!current()) return;
        this.mode = id;
        // Written once a switch, not bound: a mode fills this markup by hand, so
        // a redraw behind its back would leave the pane an empty shell, and the
        // same mode chosen again has to draw afresh.
        pane.innerHTML = this.viewHtml;
        await new Promise(r => this.$nextTick(r));
        if (!current()) return;
        // `after` gets a way back, not just the file. A module reports what the
        // host cannot derive from the text it holds: the image module the file's
        // REAL byte count and pixel size, a workbook its size. A report is about
        // the file on screen and is cleared by the next show().
        //
        // `root` and `alive` are what make a module SAFE TO MOUNT TWICE: three
        // viewers stand on one page, so a module finds its markup under `root`
        // and never by an id, and `alive` is this call's own claim on it.
        const asJob = async (fn) => window.GH.job('View ' + this.namePart + ' as ' + mod.label, 'tap', fn);
        const mounting = mod?.after && asJob(() => mod.after(this.fileContext, {
          report: (m) => { if (current()) this.meta = m || null; },
          links: (list) => { if (current()) this.modeLinks = Array.isArray(list) ? list : []; },
          controls: this.controlSlot(),
          root: this.$root,
          alive: current,
          // For what a mount leaves outside its own markup: `signal` takes a
          // listener off the page when the mode is left, and onLeave runs a
          // teardown, a grid's destroy().
          signal: leaving.signal,
          onLeave: (fn) => { if (leaving.signal.aborted) fn(); else leaving.signal.addEventListener('abort', fn, { once: true }); },
          // This module's slice of the host's contributions, never the whole
          // bag: a module has no business reading another's options.
          opts: moduleOpts[id] || {},
        }));
        this.viewLoading = false;
        this.$nextTick(() => current() && this._timeFile());

        // AND THE MOUNT IS PART OF THE SHOW, so a host that awaits show() has
        // what the module publishes on `root`. SETTLED, NOT SUCCEEDED: a module
        // reports its own failure in its own pane, and must not turn it into a
        // rejected show(). What a module publishes from a callback it does not
        // itself await is not covered: the image module reports its pixel size
        // from an `img.onload`, so `meta` stays a reactive read. The cost is that
        // show() is as slow as the mount, for a PDF the whole pdf.js load.
        try { await mounting; if (current()) this._timeFile(this.content || this.binaryMode ? '' : 'empty'); }
        catch (e) { console.error(`viewer: the ${id} module failed to mount`, e); if (current()) this._timeFile('failed'); }
      },

      controlSlot() { return this.$root.querySelector('[data-view-controls]'); },

      async copy() {
        if (!this.content) return;
        this.copied = await window.copy.text(this.content);
        setTimeout(() => { this.copied = null; }, 1500);
      }
    };
  });
}
if (window.Alpine?.directive) registerViewer();
else document.addEventListener('alpine:init', registerViewer);
