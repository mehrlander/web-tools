// kits/fab-text.js: the sidebar's Text tab, what a page or a passage says (window.FabText).
// Counts over the page in view or the passage taken from it, the files and terms
// it names, and the wordings retained for it.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.
// Its markup runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family.

window.FabText = {
  // The retained wordings were read with the token that is now gone.
  tokenChanged() {
    this._textPriorEpoch++;
    this.textPrior = null;
    this.textPriorError = '';
    this.textPriorState = 'idle';
  },
  // Text is a lens on the selected layer too. Repointing the layer while
  // this tab is open must replace its page/selection read; otherwise the
  // identity strip changes while the figures and retained variants remain
  // attached to the layer just left.
  subjectChanged({ ref, path }) {
    if (this.open && this.activeTab === 'text' && (ref || path)) this.textScan();
  },
  seats: () => ({ text: `
              <!-- TEXT. What the page SAYS, as against the four tabs about how
                   it was delivered. Local figures read the rendered document
                   without a model or network. Retained variants and named files
                   make bounded reads of committed catalogs, while generation,
                   semantic matching, and source edits remain absent. Rows, not
                   stat cards, per the house style, and every figure that needs
                   a denominator carries one. -->
              <div x-show="activeTab === 'text'" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <!-- The one caveat that decides whether to read the rest. An
                     app's visible text is button labels, so a word count over
                     it is a number about a toolbar. Stated as a banner rather
                     than as a footnote because it qualifies every row below. -->
                <!-- x-if, not x-show: x-show hides the element and still
                     EVALUATES its children, so the readout inside this banner
                     ran against a null textStats before the first scan and
                     threw. Caught by the fab suite, which mounts the drawer
                     without opening this tab. Anything reading textStats
                     outside the x-if below needs the same treatment. -->
                <template x-if="textStats && textStats.perRun < 6">
                  <div class="flex items-start gap-2 px-2.5 py-1.5 bg-warning/10 border-b border-warning/30 text-[13px]">
                    <i class="ph ph-warning-octagon text-warning shrink-0 mt-0.5"></i>
                    <span class="min-w-0">This page reads as an <span class="font-semibold">app</span>, not a document:
                      its text arrives in runs of
                      <span class="font-mono" x-text="textStats.perRun.toFixed(1)"></span>
                      words, which is labels rather than sentences. Read the figures below as a description of a
                      user interface.</span>
                  </div>
                </template>
                <div x-show="viaToss && !subjectReached" class="px-2.5 pt-2 flex items-center gap-1 text-[12px] text-base-content/50">
                  <i class="ph ph-disc shrink-0"></i>
                  <span>Read from the toss-render shell; the tossed page is sandboxed.</span>
                </div>

                <!-- WHAT WAS READ. A selection is the reading this tab is for,
                     so it is stated at the top rather than inferred from a
                     smaller word count. The page case says so too: silence
                     would leave a reader who selected something wondering
                     whether it was honoured. -->
                <div x-show="textScanned" class="flex items-center gap-1.5 px-2.5 pt-2 text-[12px]">
                  <i class="ph shrink-0" :class="textScope === 'selection' ? 'ph-text-align-left text-primary' : 'ph-file-text text-base-content/40'"></i>
                  <span :class="textScope === 'selection' ? 'text-primary font-semibold' : 'text-base-content/50'"
                        x-text="textScope === 'selection' ? 'Your selection' : 'The whole page'"></span>
                  <span class="text-base-content/40">·</span>
                  <button @click="textScan()" class="link link-hover text-base-content/50"
                          data-title-tip="Read again. Select a passage on the page first to scope the read to it.">rescan</button>
                  <!-- The way back out. Without it a snapshot taken at the
                       opening tap is a scope the reader cannot leave without
                       closing the drawer and tapping somewhere neutral. -->
                  <button x-show="textScope === 'selection'" @click="_selSnap = null; textScan()"
                          class="link link-hover text-base-content/50">whole page</button>
                </div>

                <div x-show="!textStats" class="text-sm text-base-content/50 italic px-3 py-6 text-center">
                  Nothing readable on this page.
                </div>

                <template x-if="textStats">
                  <div>
                    <!-- The retained variants whose text is on this page. It
                         leads because this is the contextual workflow: start
                         with the text in front of the reader, then inspect
                         prior work on the same string. Inspect only: nothing
                         here applies a variant. -->
                    <div class="border-b border-base-300/60">
                      <div class="flex items-center gap-2 px-2.5 pt-2 pb-0.5">
                        <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Retained variants</div>
                        <span x-show="textPriorState === 'loading'" class="loading loading-dots loading-xs text-primary"></span>
                        <template x-if="textPriorState === 'done' && textPrior">
                          <span class="text-[12px] text-base-content/40 tabular-nums" x-text="textPriorCount"></span>
                        </template>
                        <span class="grow"></span>
                        <a :href="TEXT_VARIANTS_PAGE" target="_blank" rel="noopener"
                           class="text-[12px] link link-hover text-primary">browse all</a>
                      </div>

                      <div x-show="textPriorState === 'error'"
                           class="px-2.5 pb-2 text-[13px] text-error break-words" x-text="textPriorError"></div>

                      <template x-if="textPriorState === 'done' && textPrior">
                        <div>
                          <div x-show="!textPriorCount"
                               class="px-2.5 pb-2 text-[13px] text-base-content/50 italic"
                               x-text="textScope === 'selection'
                                 ? 'No retained variant source text matches this selection.'
                                 : 'No retained variant source text appears on this page.'"></div>

                          <!-- Exact is edge-trimmed equality with a variant's
                               text, and that is the only match made. -->
                          <template x-for="band in textPriorBands" :key="band.key">
                            <section class="border-t border-base-300/40">
                              <div class="px-2.5 pt-2 pb-0.5 text-[11px] uppercase tracking-wider text-base-content/40 font-semibold"
                                   x-text="band.label"></div>
                              <template x-for="p in band.items" :key="p.id">
                                <article class="px-2.5 py-2 border-t border-base-300/30">
                                  <div class="flex items-start gap-1.5 min-w-0 text-[13px] leading-snug">
                                    <span class="min-w-0 break-words text-base-content/70" x-text="p.from.text"></span>
                                    <i class="ph ph-arrow-right shrink-0 mt-0.5 text-base-content/30"></i>
                                    <span class="min-w-0 break-words font-semibold" x-text="p.to.text"></span>
                                  </div>
                                  <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                                    <span class="uppercase tracking-wide text-primary" x-text="p.purpose"></span>
                                    <span class="text-base-content/40" x-text="p.author"></span>
                                  </div>

                                </article>
                              </template>
                            </section>
                          </template>

                          <template x-for="(warning, wi) in textPrior.warnings" :key="wi">
                            <div class="px-2.5 py-1.5 border-t border-warning/20 bg-warning/5 text-[12px] text-base-content/55 leading-snug"
                                 x-text="warning"></div>
                          </template>
                        </div>
                      </template>
                    </div>

                    <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Body</div>
                    <div class="px-2.5 pb-2 space-y-1">
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Words</span>
                        <span class="font-mono tabular-nums" x-text="textStats.words.toLocaleString()
                          + ' of ' + (textStats.words + textStats.chrome).toLocaleString()"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Sentences</span>
                        <span class="font-mono tabular-nums" x-text="textStats.sentences.toLocaleString() + ' · ' + textStats.avg + ' avg'"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Reading time</span>
                        <span class="font-mono tabular-nums" x-text="'~' + textStats.minutes + ' min'"></span>
                      </div>
                    </div>

                    <!-- The two house rules that are decidable here and are
                         checked nowhere else. Zero is the expected reading, so
                         they render quiet and only take an accent when they
                         have something to report.
                         BOTH ARE PROSE RULES, so they are withheld on an app.
                         Measured, and this is not a precaution: the bare-path
                         check reads 186 on the pages gallery and 53 on
                         the app, because a file browser listing file names is
                         doing exactly what it should. Reporting those as
                         findings would be the pane's loudest number and its
                         least true one. -->
                    <div x-show="textStats.perRun >= 6">
                    <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold border-t border-base-300/60">House rules</div>
                    <div class="px-2.5 pb-2 space-y-1">
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70">Em dashes</span>
                        <span class="font-mono tabular-nums"
                              :class="textStats.dashes ? 'text-warning font-semibold' : 'text-base-content/40'"
                              x-text="textStats.dashes"></span>
                      </div>
                      <div class="flex items-baseline justify-between gap-2 text-sm">
                        <span class="text-base-content/70" data-title-tip="Path-shaped tokens outside any link">Bare paths</span>
                        <span class="font-mono tabular-nums"
                              :class="textStats.barePaths ? 'text-warning font-semibold' : 'text-base-content/40'"
                              x-text="textStats.barePaths"></span>
                      </div>
                    </div>
                    </div>
                    <div x-show="textStats.perRun < 6"
                         class="px-2.5 py-2 border-t border-base-300/60 text-[12px] text-base-content/50 leading-snug">
                      House rules withheld: em dashes and bare paths are prose checks, and a listing of file
                      names is not prose.
                    </div>

                    <div x-show="textStats.longest" class="border-t border-base-300/60">
                      <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">
                        Longest sentence <span class="font-mono normal-case tracking-normal text-base-content/40" x-text="textStats.longest + ' words'"></span>
                      </div>
                      <div class="px-2.5 pb-3 text-[13px] text-base-content/70 leading-snug" x-text="textStats.longestText"></div>
                    </div>

                    <!-- MATCH, in two lists that answer two questions.
                         REGISTERED is the primary: which curated, described
                         files this text names, looked up by exact string from
                         about 400 known paths. OTHER PATHS is the leftover
                         regex lane: path-shaped strings nothing has
                         registered, split by whether the repo actually holds
                         them. The order is the confidence order. -->
                    <div class="border-t border-base-300/60">
                      <div class="flex items-center justify-between gap-2 px-2.5 pt-2 pb-0.5">
                        <div class="text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">Registered files named</div>
                        <span x-show="textMatchState === 'loading'" class="loading loading-dots loading-xs text-primary"></span>
                        <!-- template x-if, not x-show. x-show and x-text on one
                             element BOTH evaluate; x-show only toggles display.
                             So a guard written as x-show does not protect the
                             readout beside it, which is the same mistake the
                             app banner made and the reason it is an x-if too. -->
                        <template x-if="textMatchState === 'done' && textMatch">
                          <span class="text-[12px] text-base-content/40"
                                x-text="textMatch.hits.length + ' of ' + textMatch.known"></span>
                        </template>
                      </div>

                      <div x-show="textMatchState === 'error'" class="px-2.5 pb-2 text-[13px] text-error break-words" x-text="textMatchError"></div>

                      <template x-if="textMatchState === 'done' && textMatch">
                        <div>
                          <div x-show="!textMatch.isHub" class="px-2.5 pb-2 text-[12px] text-base-content/50 leading-snug">
                            The registries live in the hub repo, so nothing is looked up for
                            <span class="font-mono" x-text="textMatch.repo"></span>.
                          </div>
                          <div x-show="textMatch.isHub && !textMatch.hits.length" class="px-2.5 pb-2 text-[13px] text-base-content/50 italic">
                            This text names no registered file.
                          </div>

                          <template x-for="h in textMatch.hits" :key="h.path">
                            <div class="border-t border-base-300/40">
                              <div class="flex items-baseline gap-1.5 px-2.5 pt-1.5 min-w-0">
                                <i class="ph ph-check text-success text-[13px] shrink-0"></i>
                                <a :href="h.blob" target="_blank"
                                   class="font-mono text-[13px] truncate min-w-0 link link-hover" x-text="h.path"></a>
                                <span x-show="h.tag" class="text-[11px] uppercase tracking-wide text-base-content/40 shrink-0" x-text="h.tag"></span>
                                <!-- A deployed page's own address is a better
                                     gloss than any sentence about it. -->
                                <a x-show="h.live" :href="h.live" target="_blank"
                                   class="shrink-0 text-[12px] link link-hover text-primary" data-title-tip="Open the live page">open</a>
                              </div>
                              <div x-show="h.what" class="px-2.5 pb-1.5 pl-[1.9rem] text-[12px] text-base-content/60 leading-snug" x-text="h.what"></div>
                              <div x-show="!h.what" class="px-2.5 pb-1.5 pl-[1.9rem] text-[12px] text-base-content/30 italic leading-snug">
                                registered in <span class="font-mono" x-text="h.from"></span>, with no description
                              </div>
                            </div>
                          </template>

                          <!-- A registry that would not read costs descriptions,
                               not rows. Said out loud, because an absent gloss
                               and a failed fetch rendered identically before
                               and made a broken registry look like a file
                               nobody had bothered to describe. -->
                          <div x-show="textMatch.failed.length" class="px-2.5 py-1.5 border-t border-base-300/40 text-[12px] text-warning leading-snug">
                            Could not read <span class="font-mono" x-text="textMatch.failed.join(', ')"></span>,
                            so anything they describe is missing its description here.
                          </div>

                          <template x-if="textMatch.other.length">
                            <div class="border-t border-base-300/60">
                              <div class="px-2.5 pt-2 pb-0.5 text-[12px] uppercase tracking-wider text-base-content/50 font-semibold">
                                Other paths named
                                <span class="font-mono normal-case tracking-normal text-base-content/40" x-text="textMatch.other.length"></span>
                              </div>
                              <div class="px-2.5 pb-1.5 text-[12px] text-base-content/50 leading-snug">
                                Path-shaped and unregistered. A tick means the repo holds the file at
                                <span class="font-mono" x-text="textMatch.ref"></span>.
                              </div>
                              <!-- A path known NOT to exist is not a link. The
                                   row already says the repo does not hold it,
                                   so offering a tap that lands on a 404 says
                                   the opposite of what the row just said. -->
                              <template x-for="o in textMatch.other" :key="o.path">
                                <a :href="o.exists === false ? null : o.blob"
                                   :target="o.exists === false ? null : '_blank'"
                                   class="flex items-baseline gap-1.5 px-2.5 py-1 border-t border-base-300/40"
                                   :class="o.exists === false ? 'cursor-default' : 'hover:bg-base-200/60'">
                                  <i class="ph text-[13px] shrink-0"
                                     :class="o.exists === true ? 'ph-check text-base-content/40'
                                           : o.exists === false ? 'ph-x text-base-content/30' : 'ph-minus text-base-content/20'"></i>
                                  <span class="font-mono text-[13px] truncate min-w-0"
                                        :class="o.exists === false ? 'text-base-content/40 line-through' : 'text-base-content/70'"
                                        x-text="o.path"></span>
                                  <span x-show="o.exists === false" class="text-[11px] uppercase tracking-wide text-base-content/30 shrink-0">not in repo</span>
                                </a>
                              </template>
                              <div x-show="textMatch.truncated" class="px-2.5 py-1.5 text-[12px] text-warning">
                                The repo tree came back truncated, so a cross here may be the tree's fault.
                              </div>
                            </div>
                          </template>
                        </div>
                      </template>
                    </div>

                    <!-- What this pane deliberately does not do. Named in the
                         UI rather than only in the doc, because an analysis
                         surface that stays silent about its own boundary is
                         read as complete. -->
                    <div class="px-2.5 py-2 border-t border-base-300/60 text-[12px] text-base-content/50 leading-snug">
                      Literal retained variants and registered file names only, and no model. The estate
                      keeps no committed vocabulary keyed by the words prose actually uses, so terms of art
                      and semantic neighbours are not looked up here.
                    </div>
                  </div>
                </template>
              </div>` }),
  members() {
    return {
      // Text tab. Local figures are decidable from the rendered document with
      // no network or model. Two bounded catalog reads add registered paths and
      // retained literal variants with provenance. Semantic matching,
      // vocabulary inference, generation, and source edits are deliberately
      // absent rather than stubbed, so this pane never shows a number it cannot
      // stand behind. The design and the measured limits are in
      // docs/text-tools.md.
      //
      // The subject is the RENDERED text, which is the one body nothing else in
      // the estate can reach: every other instrument takes a corpus or a paste.
      // On a page that is an app rather than a document the figures describe a
      // toolbar, so the pane says so instead of reporting a word count nobody
      // should trust. THE DISCRIMINATOR IS MEAN WORDS PER TEXT RUN, and it was
      // picked by measurement rather than by taste. The first attempt was the
      // share of words sitting in buttons, links and labels, which does not
      // work: measured across six fab-bearing pages it put annotate (the most
      // document-like) at 2% and data-view (an app) at 9%, inverting the thing
      // it was supposed to separate. Words per run separates cleanly, because
      // an app's text arrives as thousands of one-to-three-word labels while a
      // document's arrives as sentences:
      //
      //   links 1.1 · data-view 3.0 · the app 4.0 · index 5.0    (apps)
      //   annotate 8.3 · shorter 20.0                              (prose)
      //
      // So the gate is 6, in the gap. Chrome share is still counted, as the
      // denominator on the word row, where a share is honest; it is simply not
      // load-bearing. The sample is small and covers only pages that mount a
      // fab (word-select, transform and console-playground load no lib chain,
      // so they have none), which is the honest limit of the calibration.
      textStats: null, textScanned: false, textScope: 'page',
      textPrior: null, textPriorState: 'idle', textPriorError: '',
      _textPriorEpoch: 0,
      TEXT_COLLECTION_REPO: 'mehrlander/home',
      // '' reads where the page's selection puts home, else main.
      TEXT_COLLECTION_REF: '',
      TEXT_VARIANTS_PAGE: 'https://mehrlander.github.io/web-tools/pages/text-lab.html?pane=variants',

      // Reused across scans so a re-scan does not re-walk what has not changed
      // is NOT claimed here: the walk is a few milliseconds and the DOM moves
      // under a reactive page, so every scan is a fresh read. Said out loud
      // because a cache here would be the tempting wrong optimization.
      //
      // A LIVE SELECTION IS THE SUBJECT when there is one. That is the reading
      // this tab is for: "what about this passage", asked of the passage in
      // front of you rather than of the whole document, which is the question
      // every other instrument in the estate already answers badly by taking a
      // corpus. A selection made AFTER the tab is open needs a rescan, which is
      // what the header's refresh button on this tab is for; the scan cannot
      // watch selectionchange without arming a listener on someone's page for
      // a tab they may only be glancing at.
      textScan() {
        const { root, scope } = this.textRoot();
        this.textScope = scope;
        this.textStats = this._textRead(root);
        this.textScanned = true;
        // Match runs with the read, not behind a button. It was gated at first
        // because it costs calls, and a tap is the wrong way to charge for
        // that: it hides the answer behind a decision nobody has the
        // information to make, since you cannot tell whether a page names
        // anything registered until you have looked. The reads cache per repo
        // and ref, so the cost lands once a session and the readout counts it.
        // Not awaited: the local figures render immediately and the list fills
        // in under them.
        this.textMatchRun();
        this.textPriorRun();
      },

      get textPriorCount() {
        if (!this.textPrior) return 0;
        return (this.textPrior.exact || []).length;
      },

      get textPriorBands() {
        if (!this.textPrior) return [];
        return [
          { key: 'exact', label: 'Exact source text', items: this.textPrior.exact || [] },
        ].filter(b => b.items.length);
      },

      async _textPriorLoad() {
        if (!window.TextCollection) {
          const ok = await this._selfLoad('kits/text-collection.js', () => !!window.TextCollection);
          if (!ok) throw new Error('the collection kit is unavailable');
        }
        // Resolve the saved credential at the moment of the read. window.TOKEN
        // is kept for shortcut-injected pages, but an app account switch must
        // not leave this private Home read on the credential from page boot.
        const saved = window.ghAuth?.resolve?.() || '';
        const embedded = window.TOKEN && !String(window.TOKEN).includes('🎟')
          ? window.TOKEN : '';
        const home = new window.GH({ token: saved || embedded, repo: this.TEXT_COLLECTION_REPO,
          ...(this.TEXT_COLLECTION_REF ? { ref: this.TEXT_COLLECTION_REF } : {}) });
        return window.TextCollection.load(home, { quiet: true });
      },

      async textPriorRun() {
        const body = (this.textStats && this.textStats.visible) || '';
        const epoch = ++this._textPriorEpoch;
        this.textPrior = null;
        this.textPriorError = '';
        if (!body) { this.textPriorState = 'idle'; return; }
        this.textPriorState = 'loading';
        try {
          const index = await this._textPriorLoad();
          const result = await Promise.resolve(window.TextCollection.lookup(index, body));
          if (epoch !== this._textPriorEpoch) return;
          this.textPrior = result;
          this.textPriorState = 'done';
        } catch (e) {
          if (epoch !== this._textPriorEpoch) return;
          this.textPriorError = e.message || String(e);
          this.textPriorState = 'error';
        }
      },

      // The read's subject: the selection if there is one, the document body
      // otherwise. A LIVE selection wins, since a reader who selected something
      // with the drawer already open means that one; the snapshot taken at the
      // opening tap is the fallback and is the case that actually happens. A
      // collapsed selection is a caret rather than a subject, and an empty
      // fragment is nothing, so both fall through instead of reporting a
      // document of zero words.
      textRoot() {
        const doc = this.textDoc();
        const surface = this._subjectSurface();
        try {
          const sel = (doc.defaultView || window).getSelection();
          if (sel && sel.rangeCount && !sel.isCollapsed) {
            const frag = sel.getRangeAt(0).cloneContents();
            if ((frag.textContent || '').trim()) return { root: frag, scope: 'selection' };
          }
        } catch { /* as above */ }
        if (this._selSnap) return { root: this._selSnap, scope: 'selection' };
        return { root: surface?.inline ? surface.root : doc.body, scope: 'page' };
      },

      // Pure enough to test: takes a root, returns the figures. Kept off the
      // annotate kit because that kit's index exists to anchor quotes and skips
      // nothing this needs to skip differently; if a third reader turns up, the
      // shared walk graduates to a kit rather than growing a flag.
      //
      // A DOCUMENT IS ACCEPTED AS A ROOT and resolved to its body, because the
      // two callers hand it different things: textScan() passes a body or a
      // cloned selection fragment, and the tests pass a whole document, which
      // is the shape a reader writing one would reach for.
      _textRead(input) {
        if (!input) return null;
        const root = input.nodeType === 9 ? input.body : input;
        if (!root || !root.nodeType) return null;
        // A fragment has no ownerDocument of its own worth trusting for the
        // walker on every engine, so fall back to this realm's.
        const doc = root.ownerDocument || input.ownerDocument || document;
        if (!doc.createTreeWalker) return null;
        const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
        const visibility = new WeakMap();
        const hidden = (el) => {
          if (visibility.has(el)) return visibility.get(el);
          let answer = el.hidden || el.hasAttribute('x-cloak')
            || String(el.getAttribute('aria-hidden') || '').toLowerCase() === 'true';
          if (!answer) {
            const inline = el.style || {};
            answer = inline.display === 'none' || inline.visibility === 'hidden'
              || inline.visibility === 'collapse' || inline.opacity === '0';
          }
          if (!answer) {
            try {
              const css = doc.defaultView?.getComputedStyle?.(el);
              answer = css?.display === 'none' || css?.visibility === 'hidden'
                || css?.visibility === 'collapse' || css?.opacity === '0'
                || css?.contentVisibility === 'hidden';
            } catch {}
          }
          visibility.set(el, !!answer);
          return !!answer;
        };
        // Interactive and label-bearing elements are the page's CHROME. Counted
        // separately rather than excluded, because their share is the signal
        // that decides whether the rest of the pane means anything.
        const CHROME = new Set(['BUTTON', 'A', 'LABEL', 'SUMMARY', 'OPTION', 'TH', 'NAV']);
        const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */, {
          acceptNode: (n) => {
            for (let el = n.parentElement; el; el = el.parentElement) {
              if (SKIP.has(el.tagName) || el.hasAttribute('data-annotate-ui')
                  || el.closest?.('[x-data^="fab"]') === el || hidden(el)) return 2 /* REJECT */;
              if (el === root) break;
            }
            return 1 /* ACCEPT */;
          },
        });
        // A block that preserves whitespace keeps its runs verbatim. Memoised
        // like hidden(), since a computed-style read per ancestor per text node
        // is the one part of this walk that is not cheap.
        const PRE_TAGS = new Set(['PRE', 'TEXTAREA']);
        const preserving = new WeakMap();
        const preserves = (el) => {
          if (preserving.has(el)) return preserving.get(el);
          let answer = PRE_TAGS.has(el.tagName);
          if (!answer) {
            const inline = String(el.style?.whiteSpace || '');
            answer = inline.startsWith('pre') || inline === 'break-spaces';
          }
          if (!answer) {
            try {
              const css = String(doc.defaultView?.getComputedStyle?.(el)?.whiteSpace || '');
              answer = css.startsWith('pre') || css === 'break-spaces';
            } catch {}
          }
          preserving.set(el, !!answer);
          return !!answer;
        };
        const kept = (node) => {
          for (let el = node.parentElement; el; el = el.parentElement) {
            if (preserves(el)) return true;
            if (el === root) break;
          }
          return false;
        };

        // TWO DERIVATIONS, because the two consumers want opposite things from
        // the same walk, and one read serving both is what made this wrong.
        //
        // BODY is the prose figures. Text runs join with a SPACE inside one
        // block and a NEWLINE between blocks, and the difference decides
        // whether "longest sentence" means anything. Joining every run with a
        // newline splits a sentence that merely contains an <a> or a <code>,
        // which is most of this estate's prose; joining every run with a space
        // runs a table's cells together into one paragraph-long
        // pseudo-sentence, because a cell carries no terminal punctuation for
        // the splitter to find.
        //
        // Measured live on docs/text-tools.md rendered through the data route,
        // which is a document full of tables: the pane reported a "longest
        // sentence" of stitched-together cells, "EstateSearch.tree(repo, ref),
        // already cached per repo and ref this names a real file; here it is a
        // declared doc, 51 rows what that document is". Visibly wrong, and
        // wrong in the direction that flatters the number.
        //
        // VISIBLE is variant matching, and it must not invent a separator.
        // The retained store keeps internal whitespace significant as a matter
        // of identity (home projects/text/README.md), so a fabricated space is
        // not cosmetic: it decides whether a string matches. Trimming each run
        // and joining with a space got both directions wrong. It reported
        // "Web Tools" on a page rendering Web<em>Tools</em>, a positive claim
        // about a string the reader cannot find, and it flattened a <pre>
        // newline so that two of the seventy-one retained source texts could
        // never match anything at all. So: concatenate the runs inside a block
        // as the reader sees them, collapse whitespace the way CSS does, and
        // leave a whitespace-preserving block alone.
        let body = '', chrome = 0, runs = 0, n;
        let prevBlock = null;
        const seen = [];
        let buffer = '', bufferPre = false, bufferBlock = null;
        const closeBlock = () => {
          const text = (bufferPre ? buffer : buffer.replace(/\s+/g, ' ')).trim();
          if (text) seen.push(text);
          buffer = '';
          bufferPre = false;
        };
        while ((n = walker.nextNode())) {
          const block = this._block(n, root);
          if (block !== bufferBlock) { closeBlock(); bufferBlock = block; }
          // A whitespace-only run is dropped from the prose figures below and
          // kept here: between two inline elements it IS the separator, and
          // dropping it is what glued "Web" to "Tools".
          buffer += n.data;
          if (kept(n)) bufferPre = true;
          if (!n.data.trim()) continue;
          const text = n.data.replace(/\s+/g, ' ').trim();
          let isChrome = false;
          for (let el = n.parentElement; el && el !== root; el = el.parentElement) {
            if (CHROME.has(el.tagName)) { isChrome = true; break; }
          }
          if (isChrome) { chrome += this._words(n.data); continue; }
          // Whitespace inside a run collapses first, so the newline can mean
          // exactly one thing: a block boundary. Source formatting puts real
          // newlines inside a single text node ("of\n  them runs"), and
          // splitting on those cut sentences in half.
          if (body) body += (block === prevBlock ? ' ' : '\n');
          body += text;
          prevBlock = block;
          runs++;
        }
        closeBlock();
        const visible = seen.join('\n');
        const words = this._words(body);
        // A block boundary ends a sentence whether or not it is punctuated,
        // which is what a heading, a list item and a table cell all need.
        const sentences = body.split(/(?<=[.!?])\s+|\n/).map(s => s.trim()).filter(s => this._words(s) > 2);
        const longest = sentences.reduce((a, s) => (this._words(s) > this._words(a) ? s : a), '');
        // The two house-rule checks that are decidable from the text alone.
        // The em-dash rule is stated in docs/CONVENTIONS.md and enforced by
        // nothing in this repo; the bare-path check is the surfacing set's own
        // first primitive, Reference is a link, which nothing has ever checked
        // on a rendered page. A path inside an <a> is already a link, so only
        // the ones outside one count.
        const dashes = (body.match(/—/g) || []).length;
        const { bare: barePaths, named } = this._paths(doc, root);
        return {
          // The joined text itself, because Match searches it for known
          // strings rather than re-walking the DOM. One read, two consumers.
          body,
          // Variant matching is about the text the reader can see, including
          // links and controls, and about seeing it with the spacing it
          // actually has. Body excludes chrome and rejoins runs for the
          // sentence splitter, so it cannot serve both jobs.
          visible,
          words, chrome, runs, named,
          perRun: runs ? words / runs : 0,
          chromeShare: words + chrome ? chrome / (words + chrome) : 0,
          sentences: sentences.length,
          avg: sentences.length ? Math.round(words / sentences.length) : 0,
          longest: this._words(longest), longestText: longest.slice(0, 220),
          minutes: Math.max(1, Math.round(words / 220)),
          dashes, barePaths,
        };
      },

      _words(s) { return (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length; },

      // The nearest block-level ancestor of a text node, or the root. A tag
      // list rather than getComputedStyle, because the read also runs over a
      // cloned selection fragment, which is not in any document and therefore
      // has no computed style to ask for. The list only has to be right about
      // what ends a sentence, so it leans inclusive: a cell, a list item and a
      // heading each end one, and a <span> or an <em> never does.
      _block(node, root) {
        const BLOCK = new Set(['P', 'DIV', 'LI', 'TD', 'TH', 'TR', 'PRE', 'BLOCKQUOTE',
          'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE', 'ASIDE', 'MAIN',
          'HEADER', 'FOOTER', 'FIGURE', 'FIGCAPTION', 'DT', 'DD', 'CAPTION']);
        for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
          if (BLOCK.has(el.tagName)) return el;
        }
        return root;
      },

      // Path-shaped tokens, in one walk, split two ways because the two answers
      // want opposite treatment of the same token:
      //
      //   bare   a path OUTSIDE any link and outside code. The house-rule count:
      //          "Reference is a link" is broken exactly here. A path in a code
      //          span is a citation rather than a reference, so it is not a
      //          violation and does not count.
      //   named  every path the text mentions, code spans INCLUDED, since a
      //          file named in a code span is still a file this page is about
      //          and is exactly what Match should resolve and link.
      //
      // The regex is deliberately narrow: two or more segments and a file
      // extension, so "and/or", a bare "docs", and a decimal never qualify.
      // Both are candidates, not verdicts. Resolving them is Match's job.
      _paths(doc, root) {
        const named = new Set();
        let bare = 0, n;
        const walker = doc.createTreeWalker(root, 4, null);
        while ((n = walker.nextNode())) {
          const el = n.parentElement;
          if (el?.closest('[x-data^="fab"], [data-annotate-ui]')) continue;
          const hits = this._pathTokens(n.data);
          if (!hits.length) continue;
          hits.forEach(h => named.add(h.path));
          if (!el?.closest('a, code, pre')) bare += hits.length;
        }
        return { bare, named: [...named].sort() };
      },

      // Path-shaped tokens in one string, with the noise dropped. ONE
      // implementation, because the house-rule count and the unregistered lane
      // were briefly using different rules and the count overstated: measured
      // on a page carrying one CDN import, Bare paths read 6 where the lane
      // listed 2, and the difference was entirely URL tails.
      //
      // Two exclusions, both from reading real output. A candidate preceded by
      // '//' is a URL's path. A candidate whose first segment is all digits is
      // a CDN version tail: 'daisyui@5/themes.css' yields '5/themes.css',
      // because '@' ends the preceding segment. Extensions may carry digits,
      // since the noise that admitted is handled by these two instead.
      PATH_RE: /\b[\w.-]+\/[\w./-]+\.[a-z][a-z0-9]{1,4}\b/g,

      _pathTokens(text) {
        const out = [];
        const re = new RegExp(this.PATH_RE.source, 'g');
        let m;
        while ((m = re.exec(text))) {
          if (text.slice(0, m.index).endsWith('//')) continue;
          if (/^\d+\//.test(m[0])) continue;
          out.push({ path: m[0], at: m.index });
        }
        return out;
      },

      // ── Match ─────────────────────────────────────────────────────────────
      // Which REGISTERED files this text names, and which other paths it names
      // that nothing has registered.
      //
      // THE OPERATION RUNS FROM THE REGISTRY, NOT FROM THE TEXT, and that is a
      // correction. The first build did the opposite: guess at path-shaped
      // strings with a regular expression, then ask the repo whether each
      // guess was real, then decorate the survivors from a registry. That
      // inverts the only part of the problem that is actually known. The
      // registered set is finite, curated and exact, so it is the input: about
      // 400 strings to look for, rather than a pattern to hope at.
      //
      // What the inversion buys, measured against the same page:
      //   no URL noise. `https://example.com/a/b.html` is path-shaped and was
      //     a candidate; it is not in the set, so it is never generated.
      //   root-level files become reachable. CLAUDE.md, README.md,
      //     package.json and package-lock.json are all registered and were all
      //     invisible, because the pattern needs a slash to fire at all.
      //   extensions with digits (.mp3, .py3) stop being invisible for the
      //     same reason: nothing is being pattern-matched.
      //   five registries instead of three, so pages/ and the portable set
      //     carry glosses too.
      //
      // THE REGEX LANE SURVIVES, demoted to its honest job: paths the text
      // names that the registry does NOT know. That is the second question,
      // and it is worth asking, since an unregistered file is either a gap in
      // the registries or a reference to something that does not exist. Only
      // that lane needs the repo tree, and only to tell those two apart.
      //
      // NO BUTTON. Both lanes run when the tab opens. The reads are cached per
      // repo and ref for the session, so the cost is paid once and the drawer's
      // readout counts it like every other call.
      textMatch: null, textMatchState: 'idle', textMatchError: '',
      _regCache: {},          // "repo@ref" -> { known: Map, failed: [paths] }

      // The registries keyed by path, and the field in each that says what a
      // row IS. Data rather than branches, so adding one is a row. `live` gives
      // a deployed URL, which is the one gloss better than a description.
      // data/design/content.csv is deliberately absent: its locators are often
      // directories rather than files, and its description classifies how
      // content was made rather than saying what the file is.
      MATCH_REGISTRIES: [
        // A blank docs.csv status is a record: gitattributes.test.mjs holds every
        // blank status to edit=write-once, so `blank` names it without loading
        // .gitattributes here.
        { path: 'docs/docs.csv',     key: 'path', what: 'subject',  tag: 'status', blank: 'record' },
        { path: 'docs/tests-authored.csv', key: 'path', what: 'protects', tag: 'kind' },
        { path: 'docs/harness.csv',  key: 'path', what: 'role',     tag: 'layer' },
        { path: 'docs/portable.csv', key: 'path', what: 'role',     tag: 'kind' },
        { path: 'pages/pages.csv',   key: 'href', what: 'note',     tag: '',
          prefix: 'pages/', alt: 'title',
          live: 'https://mehrlander.github.io/web-tools/pages/' },
      ],

      async textMatchRun() {
        if (this.textMatchState === 'loading') return;
        const body = (this.textStats && this.textStats.body) || '';
        if (!body) { this.textMatch = null; this.textMatchState = 'idle'; return; }

        this.textMatchState = 'loading';
        this.textMatchError = '';
        try {
          const repo = this.repo;
          if (!repo) throw new Error('No repo detected for this page, so there is nothing to look up.');
          const ref = this.takeRef || 'HEAD';
          const isHub = repo === 'mehrlander/web-tools';

          // Lane 1: the registered set, looked up by exact string.
          const { known, failed } = isHub ? await this._registered(repo, ref) : { known: new Map(), failed: [] };
          const { hits, spans } = this._findKnown(body, known);

          // Lane 2: path-shaped strings the registry does not know.
          const other = this._unregistered(body, spans, known);

          // Only that lane needs the tree, and only to tell a real-but-
          // unregistered file from a reference to nothing.
          let truncated = false;
          if (other.length) {
            try {
              if (!window.EstateSearch) {
                await window.gh.load('kits/estate-search.js', { by: 'alpineComponents/fab.js' });
              }
              if (!window.EstateSearch) throw new Error('kits/estate-search.js registered nothing');
              const tree = await window.EstateSearch.tree(repo, ref, window.TOKEN || '');
              const set = new Set(tree.paths);
              truncated = !!tree.truncated;
              for (const o of other) o.exists = set.has(o.path);
            } catch (e) {
              // The tree is the optional half now. Losing it costs the
              // exists/does-not-exist split, not the answer.
              for (const o of other) o.exists = null;
              this.textMatchError = `paths not checked against the tree: ${e.message || e}`;
            }
          }

          for (const h of hits) h.blob = this._blobUrl(repo, ref, h.path);
          for (const o of other) o.blob = this._blobUrl(repo, ref, o.path);
          this.textMatch = { hits, other, failed, truncated, isHub, ref, repo, known: known.size };
          this.textMatchState = 'done';
        } catch (e) {
          this.textMatchError = e.message || String(e);
          this.textMatchState = 'error';
        }
      },

      _blobUrl(repo, ref, path) {
        return window.RepoAddress.github.blob(repo, ref, path);
      },

      // path -> { what, tag, from, live }, plus the registries that would not
      // read. `failed` is reported rather than swallowed: an absent gloss and a
      // failed fetch used to render identically, which made a broken registry
      // look like a file nobody had described.
      async _registered(repo, ref) {
        const ck = repo + '@' + ref;
        if (this._regCache[ck]) return this._regCache[ck];
        const known = new Map(), failed = [];
        const gh = new window.GH({ token: window.TOKEN || '', repo, ref });
        await Promise.all(this.MATCH_REGISTRIES.map(async (r) => {
          try {
            // Every registry here is a CSV, so one reader covers all five and a
            // new one is a row rather than a shape. It was JSON.parse against
            // five nested shapes until 2026-08-18, and each registry that became
            // a CSV silently joined `failed` instead of being read.
            const rows = window.Csv.rows((await gh.get(r.path)).text);
            for (const row of rows) {
              const k = row[r.key];
              if (!k) continue;
              const full = (r.prefix || '') + k;
              if (known.has(full)) continue;          // first registry to claim a path wins
              known.set(full, {
                what: row[r.what] || (r.alt ? row[r.alt] : '') || '',
                tag: r.tag ? (row[r.tag] || r.blank || '') : '',
                from: r.path,
                live: r.live ? r.live + k : '',
              });
            }
          } catch { failed.push(r.path); }
        }));
        const out = { known, failed };
        this._regCache[ck] = out;
        return out;
      },

      // Exact-string search for each registered path, longest first so a
      // nested path claims its span before a shorter one inside it can.
      // Boundaries: the character before must not continue a name, and the
      // character after must not either, which is what keeps `docs/loader.md`
      // from firing inside `docs/loader.mdx`. A trailing '.' is allowed,
      // because a path at the end of a sentence is the common case.
      _findKnown(body, known) {
        const paths = [...known.keys()].sort((a, b) => b.length - a.length);
        const spans = [];
        const hits = [];
        const taken = (from, to) => spans.some(s => from < s[1] && to > s[0]);
        for (const p of paths) {
          let i = body.indexOf(p), found = false;
          while (i !== -1) {
            const before = i ? body[i - 1] : '';
            const after = body[i + p.length] || '';
            if (!/[\w.-]/.test(before) && !/[\w/-]/.test(after) && !taken(i, i + p.length)) {
              spans.push([i, i + p.length]);
              found = true;
            }
            i = body.indexOf(p, i + p.length);
          }
          if (found) hits.push({ path: p, ...known.get(p) });
        }
        hits.sort((a, b) => a.path.localeCompare(b.path));
        return { hits, spans };
      },

      // The regex lane, now scoped to what the registry does not know.
      // Two exclusions the first build lacked, both from reading its own
      // output: a candidate preceded by '//' is a URL's path, and a candidate
      // whose first segment is all digits is a CDN version tail
      // ('daisyui@5/themes.css' yielded '5/themes.css'). Extensions may carry
      // digits now, since the noise those admitted is handled here instead.
      _unregistered(body, spans, known) {
        const seen = new Set(), out = [];
        for (const { path: p, at } of this._pathTokens(body)) {
          if (spans.some(s => at < s[1] && at + p.length > s[0])) continue;   // already a registered hit
          if (known.has(p) || seen.has(p)) continue;
          seen.add(p);
          out.push({ path: p, exists: null });
        }
        return out.sort((a, b) => a.path.localeCompare(b.path));
      },
    };
  },
};
