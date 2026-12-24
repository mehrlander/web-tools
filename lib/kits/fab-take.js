// kits/fab-take.js: taking a page away (window.FabTake).
// The outputs the sidebar offers of the page in view, as rows and as a deck: its
// brief, its files, a link, a picture, an export and the diagnostic capture.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.

// Review asks carried to the stage alongside a page's fileset. The stage's
// Diff lens already renders a fixed panel of general asks; these are the ones
// specific to taking a page somewhere else for a second opinion, so they ride
// the link as its &prompts= commentary rather than living in the stage.
const BRIEF_PROMPTS = [
  { label: 'Reinterpret', ask: 'This is a working page plus the modules it loads. Propose a different concept for it: a reinterpretation, not a refactor. What is this page really for, and what would a better answer to that look like?' },
  { label: 'Focus one piece', ask: 'Pick the single weakest part of this page and go deep on just that. Ignore everything else. Say what is wrong and show a concrete alternative.' },
  { label: 'Fresh eyes', ask: 'You have never seen this codebase. Read this page and tell me what confused you, in the order it confused you.' },
  { label: 'Cut it down', ask: 'What could be removed from this page without losing anything a user relies on? Be specific and name the lines.' },
];
// A small rendering copy is cheaper to reveal than to explain. This is an
// estimate over the live page, its own modules, and known read() payloads; a
// large or unknown closure keeps the explicit Load control.
const TAKE_HTML_AUTO_BYTES = 1024 * 1024;

window.FabTake = {
  joined() {
    // read() registry (gh-boot wraps read() to populate window.__reads):
    // drives the Bundle affordance's "page + N data files" count.
    this.reads = window.__reads ? [...window.__reads] : [];
    this._readsListener = () => { this.reads = window.__reads ? [...window.__reads] : []; };
    window.addEventListener('reads', this._readsListener);
  },
  left() { window.removeEventListener('reads', this._readsListener); },
  members() {
    return {
      _captureRoot() { return this._subjectSurface()?.root || this._annDoc().documentElement; },
      _captureOptions(mode) {
        const surface = this._subjectSurface();
        return { mode, ...(surface?.inline && mode !== 'element' ? { scope: surface.root } : {}) };
      },

      reads: [],
      briefReady: false, briefLoading: false, _briefWait: null,

      // ── Capture: the diagnostic bundle, serialized ─────────────────────────
      // Everything below is already collected for display (the script and
      // read() registries, the component scan, the console buffer, the subject
      // adoption); this only writes it down, so a session can read the page's
      // real state from a paste instead of inferring a DOM from a screenshot.
      // First cut of the capture task: clipboard out, no write path yet. It
      // rides the take grid as Copy · Capture, on the drawer's default tab.
      // Design points held from the task file: no pixels, and the bundle SAYS
      // which fidelity it got, since a #gz= subject renders under an opaque
      // origin on purpose and a capture there covers the shell alone.
      captureData() {
        this.detect();
        const mode = !this.viaToss ? 'top-level'
          : this._subjectSurface()?.inline ? 'toss (in-document subject read)'
          : this.subjectReached ? 'toss #gh= (subject frame read)'
          : 'toss (subject frame unreadable: SHELL ONLY below)';
        const elide = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + `…(${s.length} chars)` : s; };
        // The retained set IS the take's set now: the drawer caps at
        // CONSOLE_CAP, so this slice can no longer be the thing that drops
        // anything, and the count of what went comes off the cap instead.
        const logs = this.consoleLogs.slice(-this.CONSOLE_CAP);
        const sizeOf = r => { try { return JSON.stringify(r.value ?? '').length; } catch { return -1; } };
        return {
          capture: 'fab/1',
          at: new Date().toISOString(),
          address: elide((() => { try { return location.href; } catch { return ''; } })(), 400),
          mode,
          subject: { repo: this.repo, path: this.path, ref: this.ref,
                     ...(this.subjectRoute ? { route: this.subjectRoute, via: this.subjectVia } : {}) },
          ...(this.viaToss ? { shell: { repo: this.shellRepo, path: this.shellPath, ref: this.shellRef } } : {}),
          scripts: this.inspectScripts.map(s => ({
            path: s.path, status: s.status, side: s.side || (this.viaToss ? 'shell' : 'page'),
            ...(s.auto ? { auto: true } : {}),
            ...(s.by && s.by.size ? { by: Array.from(s.by) } : {}) })),
          // The scan's `shell` flag means "the hosting document", which outside
          // a toss IS the page; translate so a top-level capture never labels
          // the page's own components as someone else's.
          components: this.groups.map(g => ({
            name: g.name, side: g.shell && this.viaToss ? 'shell' : 'page', instances: g.instances.length,
            ...(g.actions.length ? { actions: g.actions.map(a => a.label) } : {}) })),
          // read() payloads can be whole datasets; a capture reports WHAT was
          // read and how much, never the bytes.
          reads: this.reads.map(r => ({ path: r.path, bytes: sizeOf(r) })),
          ...(this.subjectReads && this.subjectReads.length
            ? { subjectReads: this.subjectReads.map(r => ({ path: r.path, bytes: sizeOf(r) })) } : {}),
          console: logs.map(l => ({ level: l.level, msg: elide(l.msg, 500), time: l.time })),
          errors: logs.filter(l => l.level === 'error').length,
          ...(this.consoleDropped ? { consoleDropped: this.consoleDropped } : {}),
        };
      },
      // Runs through the take grid's dispatch (Copy · Capture), so success and
      // failure report on the same outMsg/outError line as the other outputs.
      async copyCapture() {
        const text = JSON.stringify(this.captureData(), null, 2);
        await navigator.clipboard.writeText(text);
        this.outMsg = 'Copied a ' + Math.max(1, Math.round(text.length / 1024)) + 'K capture';
      },

      // Everything the take menu operates on, resolved once: which page, whose
      // module registry, whose data, and a GH pointed at the right repo and ref.
      // Outside a toss that is simply this window. Inside one the page on screen
      // lives in the frame while the globals belong to the shell around it, so
      // every take action has to be aimed rather than left to read the globals.
      // Aiming it in one place is what lets the menu be shown in both.
      get takeTarget() {
        // A #gz= payload toss is not an adopted subject (opaque origin, nothing
        // to read), but the shell holds its HTML and that HTML is already the
        // finished artifact. Nothing to fetch, inline, or count.
        if (this.payloadHtml) {
          return { gh: window.gh, scripts: null, reads: null, path: this.path,
                   reachable: true, payload: this.payloadHtml };
        }
        if (!this.viaToss) {
          return { gh: window.gh, scripts: null, reads: null, path: this.path, reachable: true };
        }
        // Routed files use their renderer's loader and runtime registries.
        const repo = (this.subjectVia && this.subjectVia.repo) || this.repo;
        let gh = window.gh;
        if (window.GH && repo) {
          try { gh = new window.GH({ repo, ref: this.takeRef, loadBase: 'lib/' }); } catch (e) {}
        }
        // The subject's own byte ledger, so the brief can size itself before
        // fetching anything; the shell's would describe the wrong page.
        let files = null;
        const surface = this._subjectSurface();
        try { files = surface?.win.__ghFiles || null; } catch (e) {}
        return {
          gh: surface?.gh || gh,
          scripts: this.subjectScripts || [],
          reads: this.subjectReads || [],
          files,
          path: this.takePath,
          reachable: this.subjectReached,
        };
      },

      // What a take-away would contain, read off the runtime closure without
      // fetching anything: the menu can be honest about scope before you pick.
      // briefReady is the reactive gate: window.brief is not reactive, so the
      // menu would render its fallback copy forever without a tracked flag to
      // re-run these getters once the kit lands.
      get takePlan() {
        if (!this.briefReady || !window.brief) return null;
        const t = this.takeTarget;
        try { return window.brief.plan({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads, files: t.files }); }
        catch (e) { return null; }
      },

      // Pull the kit in when the menu is about to open, so it can say what a
      // brief would contain before you commit to one. ~10K, once per page.
      async ensureBrief() {
        if (this.briefReady) return;
        if (this._briefWait) return this._briefWait;
        this.briefLoading = true;
        this._briefWait = (async () => {
          try {
            if (!window.brief) await this._selfLoad('kits/brief.js', () => !!window.brief);
            this.briefReady = !!window.brief;
          } catch (e) { /* menu falls back to generic copy */ }
          finally { this.briefLoading = false; this._briefWait = null; }
        })();
        return this._briefWait;
      },

      // What every button below operates on, stated once so no label has to
      // repeat it. "Stage" had to be asked about because the labels named the
      // verb and the form but never the subject, and the subject is the same for
      // all six: this page and what it loaded.
      get takeSubject() {
        // Named for what a take would actually contain. Under a route that is
        // the RENDERER's document, not the file it is displaying: zipping a
        // markdown read gets you data-view.html and its modules, which is a
        // strange answer but the true one, and labelling it with the markdown
        // file would be the kind of small lie that costs an hour later.
        const base = (this.takePath || '').split('/').pop() || 'this page';
        const p = this.takePlan;
        if (!p) return base;
        const bits = [];
        if (p.own.length) bits.push(p.own.length + ' module' + (p.own.length === 1 ? '' : 's'));
        if (p.reads.length) bits.push(p.reads.length + ' data');
        return bits.length ? base + ' + ' + bits.join(' + ') : base;
      },

      // The full closure, for the header's tooltip: true but too long to read at
      // a glance, and the boot and vendor rings are loop detail.
      get takeDetail() {
        const p = this.takePlan;
        if (!p) return 'Page source, its modules, and the data it reads.';
        const bits = [(p.own.length || 0) + ' own module' + (p.own.length === 1 ? '' : 's')];
        if (p.floor.length) bits.push(p.floor.length + ' boot');
        if (p.reads.length) bits.push(p.reads.length + ' data');
        if (p.vendor.length) bits.push(p.vendor.length + ' vendor');
        return bits.join(' · ');
      },

      // The four outputs. Labels are bare nouns: the group heading above them
      // already says whether the action copies, navigates, or downloads, so
      // repeating the verb in every row is noise. The sentence each label used
      // to carry becomes the row's tooltip.
      get takeGroups() {
        const p = this.takePlan;
        const own = p ? p.own.length : 0;
        const mods = own + ' module' + (own === 1 ? '' : 's');
        const whole = p && p.wholeLib;
        const files = p ? 1 + p.own.length : 0;
        const base = (this.takePath || '').split('/').pop() || 'this page';
        const data = p && p.reads.length ? ' + ' + p.reads.length + ' data' : '';
        // Name the actual files while the list is short enough to read. A count
        // is what you fall back to, not what you lead with: "kits/url-params.js,
        // shorter-payload.js" answers the question that "2 modules" only labels.
        const names = p ? [base, ...p.own.map(m => m.path)] : [base];
        const list = names.length <= 4 ? names.join(', ')
                   : names.slice(0, 3).join(', ') + ' +' + (names.length - 3) + ' more';
        const t = this.takeTarget;
        const blind = this.viaToss && !t.reachable;
        const caveat = blind ? ' Subject frame unreadable: page source only, no modules.' : '';
        return [
          { kind: 'Copy', items: [
            { key: 'render', icon: 'ph-code', label: 'HTML',
              desc: t.payload
                ? 'The tossed payload as it is rendering here, already self-contained.'
                : (own || (p && p.reads.length)
                    ? list + data + ', all inlined into one file.' + caveat
                    : base + ' as it stands: nothing to inline.' + caveat) },
            { key: 'brief', icon: 'ph-clipboard-text', label: 'LLM',
              desc: whole ? 'Unavailable: ' + (p.tokens ? '~' + Math.round(p.tokens / 1000) + 'K tokens of own modules' : 'this page boots the whole library')
                            + ', over the cap. Peek an element and Copy page instead.'
                          : list + ' as readable source' + (p && p.tokens ? ' (~' + Math.round(p.tokens / 1000) + 'K tokens of modules)' : '')
                            + ', boot chain named but excluded.' + caveat },
            // Capture is the one output about the VIEW rather than the subject:
            // what actually loaded and ran, both sides of a toss, for handing a
            // session the page's real state instead of a screenshot.
            { key: 'capture', icon: 'ph-stethoscope', label: 'Capture',
              desc: 'This view’s state as JSON: scripts, components, console, and reads (sizes, not payloads).' },
          ] },
          { kind: 'Open', items: [
            { key: 'stage', icon: 'ph-stack', label: files ? 'Stage (' + files + ' file' + (files === 1 ? '' : 's') + ')' : 'Stage',
              desc: list + ' at ' + this.takeRef + ', in the app.' + caveat },
            // The takes scoped to a PART of the page are Peek's verbs on the
            // picked element since 2026-12-10 (Copy page, PNG: _peekVerbs).
          ] },
          { kind: 'Image', items: [
            { key: 'shot-view', icon: 'ph-crop', label: 'View',
              desc: 'Preview the visible part of this page as a PNG reconstructed from the DOM. '
                  + 'It may differ where CSS or cross-origin media cannot be reproduced; download it from the preview.' },
            { key: 'shot-page', icon: 'ph-file-image', label: 'Page',
              desc: 'Preview the full scrolling page as a PNG reconstructed from the DOM. '
                  + 'Very long pages may be downscaled to fit the browser canvas; download it from the preview.' },
          ] },
          { kind: 'Save', items: [
            { key: 'export', icon: 'ph-file-archive', label: 'Zip',
              desc: base + data + ' as files. Code still loads from the CDN.' },
            { key: 'offline', icon: 'ph-hard-drives', label: 'Zip + code',
              desc: list + data + ' as files, code inlined. Opens without this repo.' },
          ] },
        ];
      },

      // The deck reads the built-in takes, group by group. The page's own
      // actions are not outputs to show, so they have their own row in the
      // drawer (pageActionRow), and the region takes are Peek's verbs.
      get takeDeckItems() {
        return this.takeGroups.flatMap(g => g.items.map(a => ({ ...a, kind: 'take', group: g.kind })));
      },

      // THE PAGE'S OWN ACTIONS (the `actions` contract), one plain row of
      // buttons in the drawer under the take browser, each saying where it
      // came from in its tip.
      get pageActionRow() {
        return this.pageActions.map((a, i) => ({ key: 'page:' + i, icon: a.icon || 'ph-lightning', label: a.label,
          desc: (a.desc || a.label) + ' ' + this.actionOrigin(a), kind: 'page', side: a.side, from: a.from, run: a.run }));
      },

      _takeHtmlEstimate() {
        const t = this.takeTarget;
        if (t.payload) return String(t.payload).length;
        const p = this.takePlan;
        if (!p) return Infinity;
        let bytes = Number(p.bytes) || 0;
        try {
          const doc = this._annDoc();
          bytes += doc.documentElement?.outerHTML?.length || 0;
          // The launcher counts as the 700 KB of markup it held when all of it
          // stood in the document and TAKE_HTML_AUTO_BYTES was set, so the
          // estimate does not move with how many of its parts have joined.
          if (this.$root.ownerDocument === doc) bytes += 700 * 1024 - this.$root.outerHTML.length;
        } catch (e) {}
        let files = t.files;
        try { files ||= this._annDoc().defaultView?.__ghFiles; } catch (e) {}
        files ||= window.__ghFiles || {};
        for (const path of p.reads || []) bytes += Number(files[path]?.bytes) || 0;
        return bytes;
      },

      _takeLoadLabel(a) {
        if (a.key === 'render') return 'Load HTML';
        if (a.key === 'brief') return 'Load LLM brief';
        if (a.key === 'stage') return 'Load manifest';
        if (a.key === 'shot-view') return 'Render visible view';
        if (a.key === 'shot-page') return 'Render full page';
        if (a.key === 'export') return 'Load Zip contents';
        if (a.key === 'offline') return 'Load Zip + code contents';
        return a.label;
      },

      async openTakeDeck(start = 0) {
        // The drawer starts this read in the background, but a fast tap can
        // reach the deck first (and callers may open it directly). The plan is
        // what makes the small-HTML decision bounded; if it cannot load,
        // _takeHtmlEstimate() returns Infinity and preserves the Load button.
        if (!this.briefReady) await this.ensureBrief();
        await this._ensureShotDeck();
        const items = this.takeDeckItems;
        if (!items.length) return null;
        const startAt = Math.max(0, Math.min(items.length - 1, start));
        const states = items.map(() => ({ status: 'idle', value: null, error: '' }));
        const urls = new Set();
        let handle = null;
        const h = window.swipeDeck.h;

        const stageText = plan => {
          const files = [plan.path, ...plan.own.map(m => 'lib/' + m.path)];
          const lines = [plan.repo + ' @ ' + plan.ref, '', 'Files', ...files.map(path => '  ' + path)];
          if (plan.reads.length) lines.push('', 'Runtime data', ...plan.reads.map(path => '  ' + path));
          return lines.join('\n');
        };
        const byteSize = value => {
          if (typeof value === 'string') return value.length;
          if (Number.isFinite(value?.byteLength)) return value.byteLength;
          if (Number.isFinite(value?.size)) return value.size;
          try { return JSON.stringify(value).length; } catch { return 0; }
        };
        const archiveText = value => [value.filename, '', 'Files',
          ...value.files.map(file => '  ' + file.path + '  ' + byteSize(file.data).toLocaleString() + ' bytes')].join('\n');
        const asText = (text, meta, type = 'text') => ({ type, text: String(text), meta });
        const seed = (i, value) => { states[i] = { status: 'loaded', value, error: '' }; };

        items.forEach((a, i) => {
          if (a.key === 'capture') {
            const text = JSON.stringify(this.captureData(), null, 2);
            seed(i, asText(text, Math.max(1, Math.round(text.length / 1024)) + 'K JSON'));
          } else if (a.key === 'stage' && this.takePlan) {
            const plan = this.takePlan;
            seed(i, { type: 'stage', text: stageText(plan), plan,
                      meta: (1 + plan.own.length) + ' files' });
          } else if (a.key === 'render' && this.takeTarget.payload) {
            const text = String(this.takeTarget.payload);
            seed(i, asText(text, Math.max(1, Math.round(text.length / 1024)) + 'K HTML', 'html'));
          }
        });

        const ensureIo = async method => {
          if (!window.io?.[method]) await this._selfLoad('kits/io.js', () => !!window.io?.[method]);
          if (!window.io?.[method]) throw new Error('io.' + method + ' unavailable (kits/io.js failed to load)');
        };
        const ensureBriefKit = async () => {
          if (!window.brief) await this._selfLoad('kits/brief.js', () => !!window.brief);
          this.briefReady = !!window.brief;
          if (!window.brief) throw new Error('LLM brief unavailable (kits/brief.js failed to load)');
        };
        const markAction = async (button, icon, work) => {
          if (button) button.disabled = true;
          const mark = button?.querySelector('i');
          const before = mark?.className;
          if (mark) mark.className = 'ph ph-spinner-gap animate-spin';
          try {
            await work();
            if (mark) mark.className = 'ph ph-check';
            setTimeout(() => { if (mark?.isConnected) mark.className = before || ('ph ' + icon); }, 1200);
          } catch (e) {
            if (mark) mark.className = 'ph ph-warning';
            if (button) button.dataset.titleTip = (e && e.message) || String(e);
          } finally { if (button) button.disabled = false; }
        };
        const actionsFor = (a, state) => {
          if (state.status !== 'loaded' || !state.value) return [];
          const value = state.value;
          if (value.type === 'text' || value.type === 'html') return [{
            icon: 'ph-copy', title: a.key === 'capture' ? 'Copy capture' : a.key === 'brief' ? 'Copy LLM brief' : 'Copy HTML',
            onClick: (_deck, button) => markAction(button, 'ph-copy', async () => {
              await ensureIo('copy');
              await window.io.copy(value.text);
            }),
          }];
          if (value.type === 'stage') return [{
            icon: 'ph-arrow-square-out', title: 'Open Stage',
            onClick: (_deck, button) => markAction(button, 'ph-arrow-square-out', () => this.openStage()),
          }];
          if (value.type === 'image') return [{
            icon: 'ph-download-simple', title: 'Download PNG',
            onClick: (_deck, button) => markAction(button, 'ph-download-simple', async () => {
              window.DomShot.download(value.result.blob, value.result.filename, value.doc);
            }),
          }];
          if (value.type === 'archive') return [{
            icon: 'ph-download-simple', title: 'Download ' + value.build.filename,
            onClick: (_deck, button) => markAction(button, 'ph-download-simple', async () => {
              await ensureIo('saveZip');
              await window.io.saveZip(value.build.files, value.build.filename);
            }),
          }];
          return [];
        };
        const syncHeader = i => {
          const a = items[i];
          if (!a || !handle) return;
          const state = states[i];
          handle.setTitle(a.label);
          handle.setSubtitle((state.value?.meta || a.group) + ' \u00b7 ' + this.takeSubject);
          handle.setIcon(a.icon || 'ph-lightning');
          handle.setActions(actionsFor(a, state));
        };

        const obtain = async a => {
          const t = this.takeTarget;
          if (a.key === 'render') {
            await this._ensureExporter();
            const result = t.payload
              ? { html: t.payload, bytes: t.payload.length }
              : await window.exporter.renderCopy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
            return asText(result.html, Math.max(1, Math.round(result.bytes / 1024)) + 'K HTML', 'html');
          }
          if (a.key === 'brief') {
            await ensureBriefKit();
            const result = await window.brief.assemble({ path: t.path, gh: t.gh, scripts: t.scripts,
                                                         reads: t.reads, files: t.files });
            return asText(result.text, '~' + result.tokens.toLocaleString() + ' tokens');
          }
          if (a.key === 'stage') {
            await ensureBriefKit();
            const plan = this.takePlan;
            if (!plan) throw new Error('Stage manifest unavailable');
            return { type: 'stage', text: stageText(plan), plan,
                     meta: (1 + plan.own.length) + ' files' };
          }
          if (a.key === 'shot-view' || a.key === 'shot-page') {
            await this._ensureDomShot();
            const doc = this._annDoc();
            const target = this._captureRoot();
            const result = await window.DomShot.capture(target, this._captureOptions(a.key === 'shot-page' ? 'page' : 'viewport'));
            result.filename = window.DomShot.filename(target, result.mode);
            const objectUrl = URL.createObjectURL(result.blob);
            urls.add(objectUrl);
            return { type: 'image', result, objectUrl, doc,
                     meta: result.width.toLocaleString() + '\u00d7' + result.height.toLocaleString() + ' PNG' };
          }
          if (a.key === 'export' || a.key === 'offline') {
            await this._ensureExporter();
            const build = await window.exporter.build({ path: t.path, gh: t.gh, scripts: t.scripts,
                                                        reads: t.reads, offline: a.key === 'offline' });
            return { type: 'archive', build, text: archiveText(build),
                     meta: build.files.length + ' files' };
          }
          return null;
        };

        const redraw = (i, slide) => {
          // A far slide can be pruned while its load is in flight. Its empty
          // node is rebuilt from cached state when the reader comes back.
          if (slide.isConnected && slide.childNodes.length) draw(i, slide);
        };
        const load = async (i, slide) => {
          if (states[i].status === 'loading') return;
          states[i] = { status: 'loading', value: null, error: '' };
          draw(i, slide);
          try {
            const value = await obtain(items[i]);
            states[i] = { status: 'loaded', value, error: '' };
          } catch (e) {
            states[i] = { status: 'error', value: null, error: (e && e.message) || String(e) };
          }
          redraw(i, slide);
          if (handle?.deck.active() === i) syncHeader(i);
        };

        const draw = (i, slide) => {
          const a = items[i];
          const state = states[i];
          slide.replaceChildren();
          if (state.status === 'loaded') {
            const value = state.value;
            if (value.type === 'image') {
              slide.append(h('div', { class: 'flex h-full w-full items-start justify-center overflow-auto bg-base-200' },
                h('img', { class: 'block h-auto max-w-none bg-white', src: value.objectUrl,
                           alt: a.label + ' DOM render' })));
            } else {
              slide.append(h('pre', { class: 'h-full w-full overflow-auto whitespace-pre-wrap break-words bg-base-100 p-4 font-mono text-xs leading-relaxed text-base-content sm:p-6' }, value.text));
            }
            return;
          }
          if (state.status === 'error') {
            const retry = h('button', { class: 'btn btn-primary gap-2' }, h('i', { class: 'ph ph-arrow-clockwise' }), 'Try again');
            retry.addEventListener('click', () => load(i, slide));
            slide.append(h('div', { class: 'flex h-full w-full flex-col items-center justify-center gap-4 p-6 text-center' },
              h('p', { class: 'max-w-lg text-sm text-error', role: 'alert' }, state.error), retry));
            return;
          }
          const button = h('button', { class: 'btn btn-primary gap-2' },
            h('i', { class: 'ph ' + (state.status === 'loading' ? 'ph-spinner-gap animate-spin' : (a.icon || 'ph-lightning')) }),
            state.status === 'loading' ? 'Loading' : this._takeLoadLabel(a));
          button.disabled = state.status === 'loading';
          button.addEventListener('click', () => load(i, slide));
          slide.append(h('div', { class: 'flex h-full w-full items-center justify-center p-6' }, button));
        };
        const render = (i, slide) => {
          draw(i, slide);
          // HTML is the first slide and, for ordinary pages, already small
          // enough to be the answer. Only ask for another tap when the known
          // closure is large; other costly outputs remain explicitly loaded.
          if (items[i].key === 'render' && states[i].status === 'idle'
              && this._takeHtmlEstimate() <= TAKE_HTML_AUTO_BYTES) void load(i, slide);
        };
        handle = window.swipeDeck.open({
          count: items.length,
          start: startAt,
          title: items[startAt].label,
          subtitle: items[startAt].group + ' \u00b7 ' + this.takeSubject,
          icon: items[startAt].icon || 'ph-lightning',
          index: i => ({ title: items[i].label, subtitle: items[i].desc,
                         icon: items[i].icon, group: items[i].group }),
          render,
          onSlide: syncHeader,
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          onClose: () => {
            urls.forEach(url => URL.revokeObjectURL(url));
            urls.clear();
          },
        });
        // open() reports slide zero while constructing its handle. Apply the
        // requested start once the handle exists; later swipes use onSlide.
        syncHeader(startAt);
        // The catalog is tool chrome. A screenshot generated from one of its
        // slides must render the page beneath it, not the catalog itself.
        handle.el?.setAttribute('data-dom-shot-ignore', '');
        this.open = false;
        return handle;
      },

      async runTake(key) {
        this.outError = ''; this.outMsg = ''; this.outBusy = true;
        try {
          if (key === 'render') await this.copyRenderCopy();
          else if (key === 'brief') await this.copyBrief();
          else if (key === 'capture') await this.copyCapture();
          else if (key === 'stage') await this.openStage();
          else if (key === 'shot-view') await this.previewDomShot('viewport');
          else if (key === 'shot-page') await this.previewDomShot('page');
          else await this.exportPage(key === 'offline');
        } catch (e) {
          this.outError = (e && e.message) || String(e);
        } finally {
          this.outBusy = false;
        }
      },

      // Assemble the brief and put it on the clipboard. io.copy (inside the
      // kit) carries the iOS click-to-copy fallback, so this works on a phone.
      async copyBrief() {
        await this.ensureBrief();
        if (!window.brief) throw new Error('brief kit unavailable (kits/brief.js failed to load)');
        const t = this.takeTarget;
        const b = await window.brief.copy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
        this.outMsg = 'Copied ' + b.tokens.toLocaleString() + ' tokens (' +
          (b.modules + 1) + ' files, ' + Math.round(b.bytes / 1024) + 'K)';
      },

      // Hand the computed closure to the stage. The FAB is the only thing that
      // knows which files a running page actually pulled in; the stage is the
      // tool that specializes in choosing among them. Open in a new tab so the
      // page you are reviewing stays put.
      async openStage() {
        await this.ensureBrief();
        if (!window.brief) throw new Error('brief kit unavailable (kits/brief.js failed to load)');
        const t = this.takeTarget;
        const u = window.brief.stageUrl({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads,
                                          prompts: BRIEF_PROMPTS });
        if (!u) throw new Error('No page path to stage');
        window.open(u, '_blank', 'noopener');
        this.outMsg = 'Opened on the stage';
      },

      async _ensureDomShot() {
        if (!window.DomShot) await this._selfLoad('kits/dom-shot.js', () => !!window.DomShot);
        if (!window.DomShot) throw new Error('DOM screenshot kit unavailable (kits/dom-shot.js failed to load)');
      },

      async _ensureShotDeck() {
        if (!window.swipeDeck) await this._selfLoad('kits/swipe-deck.js', () => !!window.swipeDeck);
        if (!window.swipeDeck) throw new Error('Image preview unavailable (kits/swipe-deck.js failed to load)');
      },

      _shotResult(r) {
        const size = r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString();
        return 'Previewing ' + r.filename + ' (' + size + ' DOM render'
          + (r.warnings.length ? '; ' + r.warnings.join('; ') : '') + ')';
      },

      _openDomShotPreview(r, parent = null) {
        const labels = { viewport: 'Visible view', page: 'Full page', element: 'Selected region' };
        const objectUrl = window.URL.createObjectURL(r.blob);
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          window.URL.revokeObjectURL(objectUrl);
        };
        const options = {
          count: 1,
          title: labels[r.mode] || 'DOM render',
          subtitle: r.width.toLocaleString() + '\u00d7' + r.height.toLocaleString() + ' PNG',
          icon: 'ph-image',
          innerClass: 'mx-auto max-w-5xl space-y-4',
          actions: [{
            icon: 'ph-download-simple',
            title: 'Download PNG',
            onClick: () => {
              window.DomShot.download(r.blob, r.filename, document);
              this.outMsg = 'Saved ' + r.filename;
            },
          }],
          render: (_i, slide) => {
            const note = document.createElement('div');
            note.className = 'rounded-box border border-base-300 bg-base-200/60 px-3 py-2 text-xs text-base-content/70';
            note.textContent = 'Reconstructed from the DOM by ' + r.renderer + '.'
              + (r.warnings.length ? ' ' + r.warnings.join('; ') + '.' : '');
            const image = document.createElement('img');
            image.src = objectUrl;
            image.alt = (labels[r.mode] || 'Page') + ' DOM render';
            image.className = 'block h-auto max-w-full rounded-box border border-base-300 bg-white shadow-sm';
            const frame = document.createElement('figure');
            frame.className = 'flex w-full justify-center';
            frame.append(image);
            slide.append(note, frame);
          },
          release,
          onClose: release,
        };
        const deck = parent
          ? window.swipeDeck.drill(parent, options)
          : window.swipeDeck.open(options);
        // The FAB remains reachable over an open deck. If it starts another
        // shot, the preview is tooling around the page, not part of the page.
        deck.el?.setAttribute('data-dom-shot-ignore', '');
        this.open = false;
        return deck;
      },

      async previewDomShot(mode, node, parent = null) {
        await Promise.all([this._ensureDomShot(), this._ensureShotDeck()]);
        const doc = node?.ownerDocument || this._annDoc();
        const target = node || this._captureRoot();
        const r = await window.DomShot.capture(target, this._captureOptions(mode));
        r.filename = window.DomShot.filename(target, r.mode);
        this._openDomShotPreview(r, parent);
        this.outMsg = this._shotResult(r);
        return r;
      },
      // The kit keeps its last subject after disable(), so the off state has to
      // be checked first: naming a document nobody is annotating reads as a
      // claim that they are.

      // Export this page + the data it read()s as one zip, via the export kit
      // (self-loaded on first use, like the console panel). Default is local-DATA
      // (code still loads from the CDN); the "Fully offline" toggle also bakes the
      // gh.load chain in (build.js) so the zip opens with no network.
      async exportPage(offline) {
        await this._ensureExporter();
        const t = this.takeTarget;
        const r = await window.exporter.page({ path: t.path, gh: t.gh, scripts: t.scripts,
                                               reads: t.reads, offline: !!offline });
        this.outMsg = 'Saved ' + r.filename +
          (r.offline ? ' (+' + r.codeFiles + ' code' + (r.reads.length ? ', +' + r.reads.length + ' data)' : ')')
                     : (r.reads.length ? ' (+' + r.reads.length + ' data)' : ' (no data read yet)'));
      },

      async _ensureExporter() {
        if (!window.exporter) await this._selfLoad('kits/export.js', () => !!window.exporter);
        if (!window.exporter) throw new Error('export kit unavailable (kits/export.js failed to load)');
      },

      // The paste-and-render output: one HTML string on the clipboard, with the
      // page's own code and its read() data inlined and the third-party CDN tags
      // left as they are. io.copy carries the iOS click-to-copy fallback, so this
      // works from one tap on a phone.
      async copyRenderCopy() {
        await this._ensureExporter();
        if (!window.io?.copy) await this._selfLoad('kits/io.js', () => !!window.io?.copy);
        if (!window.io?.copy) throw new Error('io kit unavailable (kits/io.js failed to load)');
        const t = this.takeTarget;
        const r = t.payload
          ? { html: t.payload, codeFiles: 0, reads: [], dropped: [], chainless: true,
              bytes: t.payload.length, cdnRefs: window.exporter.cdnRefs(t.payload) }
          : await window.exporter.renderCopy({ path: t.path, gh: t.gh, scripts: t.scripts, reads: t.reads });
        await window.io.copy(r.html);
        const size = window.Traffic.fmtBytes(r.bytes);
        // Say which of the two shapes came back. A page with no chain is not a
        // failed bundle, so it gets its own wording rather than "0 code".
        const notes = [];
        if (r.dropped.length) notes.push(r.dropped.length + ' read not serializable');
        // Say it at copy time. This is the difference between a paste that works
        // and one that half-renders on a private repo, and it is invisible in the
        // string itself.
        if (r.cdnRefs) notes.push(r.cdnRefs + ' runtime CDN ref' + (r.cdnRefs === 1 ? '' : 's') + ' left');
        // "Nothing to inline" used to be the whole story for a page with no
        // gh.load chain, and on app/index.html it was a 428K file whose one
        // import is ../dist/app.js: it renders nowhere else. Say so.
        if (r.relRefs) notes.push(r.relRefs + ' relative script ref' + (r.relRefs === 1 ? '' : 's') + ': will not render outside this repo');
        this.outMsg = (r.chainless
          ? 'Copied ' + size + (t.payload ? ' (the tossed payload as-is)'
                                          : ' (self-contained page, nothing to inline)')
          : 'Copied ' + size + ' (+' + r.codeFiles + ' code' +
            (r.reads.length ? ', +' + r.reads.length + ' data)' : ')'))
          + (notes.length ? ', ' + notes.join(', ') : '');
      },
    };
  },
};
