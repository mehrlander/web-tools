// map-tests.js: the Map's Tests tab (map.js, MAP_PARTS), in a file of its own.
// docs/tests.csv, one row per check file: what each checks, what it protects,
// where it runs and what its last runs said. The other repositories' declared
// checks (checking.execution) and the observed record are read beside it.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapTests() {
  // Workflow YAML stays the owner of commands, runners, and triggers.
  let testYamlLoading;
  // FEDERATED, on the Growth subview's precedent: a repo declares a `checking`
  // key in its .web-tools.json ({files, comparisons}, two CSV paths), the
  // config crawl carries it, and the tab reads both files through the
  // viewer's token. `files` is the repo's own list of check-bearing files
  // (so "no comparison rows yet" can be told from "not a check at all"),
  // `comparisons` its rows in the shape of the hub's (TESTS_EXPLAIN). A branch
  // the crawl has not seen yet can be laid over with
  // ?checking=owner/repo@ref:files,comparisons (`;` between repos), the way
  // doc-growth takes ?src=.
  const CHECKING_KEY = 'checking';
  // Read once, when this file loads: the one the reader arrived with, for a tab
  // opened after the address has moved on.
  const CHECKING_AT_LOAD = (() => {
    try { return new URLSearchParams(location.search).get(CHECKING_KEY) || ''; } catch { return ''; }
  })();
  function testYaml(){
    if (window.jsyaml) return Promise.resolve(window.jsyaml);
    if (!testYamlLoading) testYamlLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js';
      script.onload = () => window.jsyaml ? resolve(window.jsyaml) : reject(new Error('YAML reader unavailable'));
      script.onerror = () => { script.remove(); reject(new Error('YAML reader unavailable')); };
      document.head.appendChild(script);
    }).catch(e => { testYamlLoading = null; throw e; });
    return testYamlLoading;
  }
  Alpine.data('mapTests', function () {
    const {
      useRef, TESTS_MANIFEST, readConfigsCache, selRef, PROPS_VOCAB, mapPillStrip, mapStickGroup,
      treeOpener, mapToolbar, MAP_PANE, ctxPrivRef, SCHED_TASKS, readSchedTasks, schedWhen,
    } = window.MapUi;

    // What the Lenovo's checks write to the registry repo: the newest result
    // per check of a repository's main, and a folder of records per check.
    const LENOVO_REF = 'background', LENOVO_MAIN = 'state/main-checks', LENOVO_CHECKS = 'state/lenovo-checks/';
    const RESULT_ICON = {
      pass: 'ph-check-circle text-success', fail: 'ph-x-circle text-error', warn: 'ph-warning text-warning',
      link: 'ph-folder-open text-base-content/75',
    };

    // What a person writes about each check, joined on path at load.
    const TESTS_AUTHORED = 'docs/tests-authored.csv';
    const TESTS_REACH = 'data/tests/reach.json';
    const TESTS_LATEST = 'data/tests/latest.json';
    const TESTS_BUILDER = 'node/build/tests-index.mjs';
    // Ordered by how much a passing assertion is worth, strongest first. A
    // gate failing means a committed claim is false; a boot
    // smoke check passing means the component still mounts. Both are worth
    // having and they are not the same evidence, which is the whole reason
    // this tab cuts the total by kind instead of reporting it.
    const KIND_ORDER = ['gate', 'behavior'];
    // The comparison-grain reading beside the registry. A test file usually
    // makes several comparisons, each with its own source of expected value
    // and its own operation, and the registry's one row per file cannot say
    // which; this file can, one row per comparison, authored from the code:
    // the recognized kind, the requirement, the two objects and how each is
    // produced, the plausible failure, and what agreement does not establish.
    // Provisional and dated (2026-09-05), which is why it lives under data/
    // and has no registries.csv row yet: the kind column closes into a domain
    // when the rows stop needing new words, and the file becomes a registry
    // then. Optional by construction: the tab renders without it.
    const TESTS_EXPLAIN = 'data/checks-reading/explanations.csv';
    // Neither tone is a verdict's: green is kept for a pass (RESULT_ICON).
    const KIND_TONE = { gate: 'bg-neutral', behavior: 'bg-base-content/40' };
    // A control that opens the Tests tab's one panel-tip on hover, focus or tap.
    const testTipTrigger = (kind, file) => `@click="toggleTestTip('${kind}', ${file}, $el)"
                                @mouseenter="hoverTestTip('${kind}', ${file}, $el)" @mouseleave="leaveTestTip()"
                                @focus="if ($el.matches(':focus-visible')) hoverTestTip('${kind}', ${file}, $el, true)" @blur="leaveTestTip()"
                                aria-haspopup="dialog" aria-controls="map-test-tip" :aria-expanded="testTipIs('${kind}', ${file})"`;
    // The small control beside a heading or a line that opens what it leaves
    // out: a job's full account, and what a figure does not show.
    const testInfo = (kind, file, label) => `<button type="button" data-test-tip-trigger ${testTipTrigger(kind, file)}
                                :aria-label="${label}"
                                class="-my-1 -ml-2 inline-flex shrink-0 items-center justify-center rounded-md size-8 max-sm:size-11 text-base-content/75 hover:bg-base-200 hover:text-primary"
                                :class="testTipIs('${kind}', ${file}) && 'bg-primary/10 text-primary'"><i class="ph ph-info text-base" aria-hidden="true"></i></button>`;
    // Back up from a section under the list, to the link that led there.
    const testTop = ref => `<button type="button" data-test-top @click="topTests('${ref}')"
                        class="inline-flex shrink-0 items-center gap-1 min-h-8 max-sm:min-h-11 text-sm text-base-content/75 hover:text-primary">
                  <i class="ph ph-arrow-up" aria-hidden="true"></i>Top</button>`;
    // A check's comparisons, by kind: the hub's own and an estate repository's.
    const testComparisons = (rows) => `<template x-for="grp in groupsOf(${rows})" :key="grp.kind">
<div class="flex flex-col gap-2">
  <div class="flex items-baseline gap-2 flex-wrap">
    <span class="font-medium" x-text="grp.kind"></span>
    <span class="text-base-content/75" x-text="grp.term"></span>
    <span x-show="grp.rows.length > 1" class="text-xs tabular-nums text-base-content/75" x-text="grp.rows.length + ' comparisons'"></span>
  </div>
<template x-for="(c, i) in grp.rows" :key="i">
  <div class="flex flex-col gap-0.5 pl-2 border-l border-base-300">
    <p class="text-base-content/75" x-show="c.where" x-text="c.where"></p>
    <p x-text="c.requirement"></p>
    <p>
      <span x-text="c.a"></span>
      <span class="text-base-content/75" x-text="'(' + c.a_mode + ')'"></span>
      <span class="text-base-content/75"> against </span>
      <span x-text="c.b"></span>
      <span class="text-base-content/75" x-text="'(' + c.b_mode + ')'"></span>
    </p>
    <p><span class="text-base-content/75">fails when </span><span x-text="c.failure"></span></p>
    <p><span class="text-base-content/75">does not establish </span><span x-text="c.limit"></span></p>
  </div>
</template>
</div>
</template>`;
    // How a check reaches its subject, which decides how much its pass proves.
    const METHOD_HINT = {
      kit: 'the kit runs in the Node realm',
      alpine: 'booted in jsdom and driven',
      spawn: 'run as a process, output asserted',
      read: 'the file is read and asserted on',
      pure: 'the function is called directly',
    };
    const METHOD_ORDER = ['kit', 'alpine', 'spawn', 'read', 'pure'];
    // The three closed vocabularies a row belongs to, each a separate question,
    // each filtering on its own axis and composing with the others. They are
    // labeled in the strip because they were not, and a reader had no way to
    // tell whether two pills competed or combined.
    //
    // Only `kind` carries tone, and the asymmetry is deliberate rather than
    // left over: the kind badge repeats on every row, so a color lets a chip be
    // matched to the rows it selects. Method is the section heading and runner
    // is the row icon; coloring either would invent a mapping the rows do not
    // show.
    //
    // What is NOT here is boot smoke. It was a chip until 2026-08-10 and did
    // not belong: a kind, a method, and a runner are each exactly one value per
    // file, while a boot check is a property of an individual assertion. The
    // chip had to pick a level to count and could not say which it picked, and
    // both readings happened to be 19. It is marked in the assertion list now,
    // on the one line it is true of.
    const RUNNER_HINT = {
      suite: 'globbed by node --test, so CI runs it on every pull request',
      browser: 'driven by a real browser, so it is named without .test. and node --test never globs it. It uses its own harness, which is why it reports no comparable test count and why the suite\'s pass total does not speak for it',
    };
    // Each dimension asks its question; each VALUE explains itself. The
    // per-value gloss is the one the reader wants (what is a `gate`?), and the
    // kind vocabulary's copy is the registry's own, read live rather than
    // restated here.
    //
    // Tone in the strip is a small marker, kind only, and both halves of that
    // are deliberate. It was a tinted badge around the file count until
    // 2026-08-10, which made one dimension's chips a different SHAPE from the
    // other two and read as arbitrary. A dot separates the colour from the
    // number: the colour keys the row badges below, the number is just a count.
    // And it stays kind-only because tinting method and runner was tried and is
    // worse: those colours decode to nothing, since no row anywhere wears them.
    const DIMENSIONS = [
      // `dot` opts this dimension into the tone marker, and only this one can
      // have it: colour decodes to a kind because the per-row badge carries the
      // kind's dot and nothing else's. It stays a dimension-level opt-in rather than a
      // lookup per value, which is the shape that survives a domain gaining a
      // value another dimension already spends. The collision that forced it is
      // gone, since `kit` was a kind and a method at once until the kinds closed
      // on two, and a per-value KIND_TONE hit would have tinted the method chip
      // with a meaning it did not have.
      { key: 'kind', label: 'kind', question: 'what does this check claim', dot: true,
        values: KIND_ORDER, of: t => t.kind, hint: (v, reg) => reg?.kinds?.[v] || '' },
      { key: 'method', label: 'method', question: 'how does it reach its subject',
        values: METHOD_ORDER, of: t => t.method, hint: v => METHOD_HINT[v] || '' },
      { key: 'runner', label: 'runner', question: 'what runs the file',
        values: ['suite', 'browser'], of: t => (t.runner === 'suite' ? 'suite' : 'browser'),
        hint: v => RUNNER_HINT[v] || '' },
    ];

    return {
      init() {
        this.$watch('testPick', () => this.$nextTick(() => this.showTestFilters()));
        this.$watch(() => useRef(), () => this.refreshTestObservations());
        this._testObservationPop = () => { if (this.mapTab === 'tests') this.refreshTestObservations(); };
        window.addEventListener('popstate', this._testObservationPop);
        this.partOpened('tests', this);
      },
      destroy() {
        this.closeTestTip();
        this._testTipWire?.detach();
        this._testExecutionRun++;
        this._testObservationRun++;
        this._testReadingRun++;
        window.removeEventListener('popstate', this._testObservationPop);
      },
      tabLeft() { this.closeTestTip(); },
      declarationsChanged() { this.refreshTestExecution(); },
      tabAbout() {
        if (!this.testExplain) return;
        const t = this.testExplainTotals, changed = this.testExplainChanged?.size || 0;
        return { notes: [[`${t.attached} comparison explanations across ${t.files} files`,
          this.testExplainAsOf && `read ${this.testExplainAsOf}`,
          changed && `${changed} explained files changed since`,
          `${t.unexplained} files not yet explained`,
          t.rows !== t.attached && `${t.rows - t.attached} rows name no registry file`].filter(Boolean).join(' · ')] };
      },

      tabReads() { return Promise.all([this.loadTestsReg(), this.loadTestExecution(), this.loadTestObservations()]); },

      tabSources({ add, config }) {
        add(TESTS_MANIFEST); add(TESTS_AUTHORED, 'Data', 'What each check is and protects'); add(PROPS_VOCAB, 'Vocabulary', 'What each kind means'); add(TESTS_BUILDER, 'Builder'); add(TESTS_EXPLAIN, 'Comparison explanations', 'Covers a subset of checks');
        add(TESTS_REACH, 'Observed reach', 'Captured source revision');
        if (this.hasToken()) add(SCHED_TASKS, 'Private registry', "The Lenovo's checking jobs", this.registry(), ctxPrivRef());
        if (this.hasToken()) add(TESTS_LATEST, 'Last observed cost', 'Captured run and venue', this.registry(), 'background');
        config();
      },

      template: `
          <!-- ── Tests ───────────────────────────────────────────────────────
               The documents registry pointed at the suite. The runner reports a
               pass total that cannot distinguish a boot-smoke check from an
               adversarial gate, so the count alone sends nobody anywhere. The
               strip cuts the same total by KIND, which is the axis that says
               what a pass is worth, and each count filters.
               Two figures are deliberately not summed into a headline: a
               browser check's test count (null, not zero, since test() is not
               its unit) and boot smoke (reported beside the total rather than
               subtracted from it, because a boot check is cheap evidence, not
               no evidence). -->
          <section x-show="mapTab==='tests'" class="[&_button:enabled]:cursor-pointer">
            ${mapToolbar(`<div class="${mapPillStrip} items-center gap-1" aria-label="Test inventory">
                      <template x-for="m in testMetrics" :key="m.key">
                        <button type="button" data-test-tip-trigger :data-test-metric="m.key"
                                @click="toggleTestTip(m.key, null, $el)"
                                @mouseenter="hoverTestTip(m.key, null, $el)" @mouseleave="leaveTestTip()"
                                @focus="if ($el.matches(':focus-visible')) hoverTestTip(m.key, null, $el, true)" @blur="leaveTestTip()"
                                :aria-label="m.count.toLocaleString() + ' ' + m.label + ': about this count'"
                                aria-haspopup="dialog" aria-controls="map-test-tip" :aria-expanded="testTipIs(m.key)"
                                class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 min-h-8 max-sm:min-h-11 text-base-content/75 hover:bg-base-200 hover:text-primary"
                                :class="testTipIs(m.key) && 'bg-primary/10 text-primary'">
                          <i class="ph text-lg" :class="m.icon" aria-hidden="true"></i>
                          <span class="text-base font-medium tabular-nums" x-text="m.count.toLocaleString()"></span>
                          <span class="text-sm max-sm:sr-only" x-text="m.label"></span>
                        </button>
                      </template>
                    </div>
                    <button type="button" x-show="testPicked.length" @click="clearDims()"
                            class="text-sm text-base-content/75 hover:text-primary px-2 py-1 max-sm:min-h-11 sm:order-last sm:ml-auto">clear filters</button>
                    <div class="flex items-center gap-x-3"><template x-for="j in testJumps" :key="j.ref">
                      <button type="button" x-show="testsReg || testsErr" :data-test-jump="j.ref" @click="jumpTests(j.ref)"
                              class="inline-flex shrink-0 items-center gap-1 min-h-8 max-sm:min-h-11 text-sm text-base-content/75 hover:text-primary">
                        <i class="ph ph-arrow-down" aria-hidden="true"></i><span x-text="j.label"></span></button>
                    </template></div>
                    `, '', `<button type="button" x-show="testShown.length"
                      @click="openTestDeck(testShown[0])"
                      class="btn btn-square btn-sm max-sm:h-11 max-sm:w-11 btn-ghost hover:text-primary"
                      :data-title-tip="'Read ' + plural(testShown.length, 'check') + ' one at a time'">
                <i class="ph ph-cards-three text-lg max-sm:text-xl"></i></button>`)}

            <div data-at="diagram-map-tests-kinds">${treeOpener('map-tests-kinds', 'testsKindsHtml', 'testsKindsTap')}</div>

            <!-- A single panel preserves the list's geometry while reading a count. -->
            <div id="map-test-tip" x-ref="testTipPanel" x-show="testTip" x-cloak data-test-tip-panel
                 role="dialog" :aria-label="testTipTitle" tabindex="-1"
                 @mouseenter="clearTimeout(_testTipTimer)" @mouseleave="leaveTestTip()"
                 @keydown.escape.stop.prevent="closeTestTip(true)"
                 class="fixed z-[100] rounded-xl border border-base-300 bg-base-100 shadow-lg px-4 py-3 text-sm leading-6 overflow-y-auto overscroll-contain"
                 :style="testTipPosition">
              <div x-html="testTipClose"></div>
              <template x-if="testTip">
                <div class="flex flex-col gap-3 min-w-0">
                  <h3 class="text-base font-semibold break-words" x-text="testTipTitle"></h3>
                  <template x-if="testTip.kind === 'files'">
                    <div class="flex flex-col gap-3" data-test-files-summary>
                      <p class="text-base-content/75">Files in the test inventory, including checks that run in a browser.</p>
                      <div class="grid grid-cols-2 gap-2">
                        <button type="button" @click="closeTestTip(); testPick = { ...testPick, runner: 'suite' }" class="rounded-lg bg-base-200/60 p-3 text-left hover:bg-base-200">
                          <span class="flex items-center gap-2 text-base"><i class="ph ph-flask" aria-hidden="true"></i><strong class="tabular-nums" x-text="testTotals.files - testTotals.browser"></strong></span>
                          <span class="text-base-content/75">Suite files</span>
                        </button>
                        <button type="button" @click="closeTestTip(); testPick = { ...testPick, runner: 'browser' }" class="rounded-lg bg-base-200/60 p-3 text-left hover:bg-base-200">
                          <span class="flex items-center gap-2 text-base"><i class="ph ph-browser" aria-hidden="true"></i><strong class="tabular-nums" x-text="testTotals.browser"></strong></span>
                          <span class="text-base-content/75">Browser checks</span>
                        </button>
                      </div>
                      <a x-blob="peek(TESTS_MANIFEST)" @click="closeTestTip()" class="inline-flex items-center gap-1.5 text-primary"><i class="ph ph-arrow-square-out" aria-hidden="true"></i>Test inventory</a>
                    </div>
                  </template>
                  <template x-if="testTip.kind === 'tests'">
                    <div class="flex flex-col gap-3" data-test-total-summary>
                      <p class="text-base-content/75">Named <code>test()</code> declarations across <span x-text="testTotals.files - testTotals.browser"></span> suite files.</p>
                      <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
                        <dt class="font-medium">Tests</dt><dd class="text-base-content/75">Each declaration names a case. Loops can produce several cases when run.</dd>
                        <dt class="font-medium">Assertions</dt><dd class="text-base-content/75">The individual checks inside a test. Those are not counted here.</dd>
                      </dl>
                      <p class="text-base-content/75">The <span x-text="testTotals.browser"></span> browser checks use their own harnesses and are excluded from this total. This inventory does not report pass or fail results.</p>
                      <a x-blob="peek(TESTS_BUILDER)" @click="closeTestTip()" class="inline-flex items-center gap-1.5 text-primary"><i class="ph ph-arrow-square-out" aria-hidden="true"></i>How tests are counted</a>
                    </div>
                  </template>
                  <template x-for="r in (testTip?.kind === 'deps' ? [testTip.file] : [])" :key="r.path">
                    <div class="flex flex-col gap-3 min-w-0" data-test-dependencies>
                      <template x-if="r.opaque.length">
                        <div class="flex flex-col gap-1">
                          <h4 class="font-medium">Dependency limits <span class="font-normal tabular-nums text-base-content/75" x-text="r.opaque.length"></span></h4>
                          <ul class="min-w-0"><template x-for="(limit, i) in r.opaque" :key="i"><li class="break-words text-base-content/75" x-text="limit"></li></template></ul>
                        </div>
                      </template>
                      <template x-for="g in dependencyGroups(r)" :key="g.kind">
                        <div class="flex flex-col gap-1 min-w-0">
                          <h4 class="font-medium"><span x-text="g.kind"></span> <span class="font-normal tabular-nums text-base-content/75" x-text="g.paths.length"></span></h4>
                          <ul class="min-w-0"><template x-for="d in g.paths" :key="d"><li class="break-all text-base-content/75" x-text="d"></li></template></ul>
                        </div>
                      </template>
                    </div>
                  </template>
                  <template x-if="testTip.kind === 'run'"><p class="break-words" data-test-run-limits x-text="testTip.file.limits"></p></template>
                  <template x-if="testTip.kind === 'links'">
                    <div class="flex flex-col gap-3" data-test-link-limits>
                      <p>A linked file may also have an always-run reason; each file is counted once.</p>
                      <p>For the current checkout, <a x-blob="peek('docs/environment/testing.md')" class="link">test:diff</a> checks all changed paths and runtime compatibility.</p>
                    </div>
                  </template>
                  <template x-for="r in (['reach', 'cost'].includes(testTip?.kind) && testTip.file ? [testTip.file] : [])" :key="testTip.kind">
                    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1" data-test-run-facts>
                      <dt class="font-medium">Run</dt><dd class="text-base-content/75" x-text="testObservedFacts(r)"></dd>
                      <dt class="font-medium">Machine</dt><dd class="text-base-content/75" x-text="testObservedVenue(r)"></dd>
                      <dt x-show="testObservedSha(r)" class="font-medium">Source</dt>
                      <dd x-show="testObservedSha(r)"><a :href="testObservedSourceUrl(r)" class="link break-all" target="_blank" rel="noopener" x-text="testObservedSha(r).slice(0, 7)"></a></dd>
                      <dt x-show="r.finished_at" class="font-medium">Finished</dt><dd x-show="r.finished_at" class="text-base-content/75" x-text="testObservedAt(r)"></dd>
                    </dl>
                  </template>
                  <template x-if="testTip.kind === 'job'"><p class="break-words" data-lenovo-about x-text="testTip.file.about"></p></template>
                  <template x-if="testTip.kind === 'estate'">
                    <div class="flex flex-col gap-3 min-w-0" data-test-comparisons>${testComparisons('comparisonsOf(testTip)')}</div>
                  </template>
                  <template x-for="t in (testTip?.kind === 'file' ? [testTip.file] : [])" :key="t.path">
                    <div class="flex flex-col gap-3 min-w-0">
                      <div class="flex items-center gap-2">
                        <i class="ph text-lg" :class="t.test_count === null ? 'ph-browser' : 'ph-flask'" aria-hidden="true"></i>
                        <span class="font-medium" x-text="testCountLabel(t)"></span>
                        <span class="badge badge-sm badge-ghost gap-1.5"><span class="size-2 rounded-full" :class="kindDot(t.kind)"></span><span x-text="t.kind"></span></span>
                      </div>
                      <p x-show="t.test_count === null" class="text-base-content/75">This browser check uses its own harness. A comparable test count is unavailable.</p>
                              <div x-show="t.test_names?.length" class="mt-2 border-l border-base-300 pl-3">
                                <h4 class="text-sm font-medium mb-1.5">Test names</h4>
                              <ul data-part="body" data-test-names class="flex flex-col gap-1 list-none">
                                <template x-for="(n, i) in (t.test_names || [])" :key="i">
                                  <li class="flex gap-2 text-sm text-base-content/75">
                                    <span class="min-w-0 break-words" x-text="n"></span>
                                    <!-- Marked on the line it is true of. A boot
                                         check is a property of THIS test,
                                         not of the file, and the file-level chip
                                         it replaced could not say whether its
                                         number counted files or tests. -->
                                    <span x-show="smokeSet(t).has(i)"
                                          class="badge badge-sm badge-warning shrink-0"
                                          data-title-tip="A boot check: it proves the component mounted and logged nothing, and nothing more.">smoke</span>
                                  </li>
                                </template>
                              </ul>
                              </div>
                              <div x-show="explainOf(t).length" data-part="body" data-test-comparisons
                                   class="mt-2 flex flex-col gap-3 border-l border-primary/40 pl-3">
                                <div class="flex items-baseline gap-2 flex-wrap">
                                  <h4 class="text-sm font-medium">What this checks</h4>
                                  <span x-show="changedSince(t.path)" class="badge badge-sm badge-warning"
                                        data-title-tip="This file's contents changed after its comparisons were written; the rows describe an older version">changed since read</span>
                                </div>
                                ${testComparisons('comparisonsOf(testTip)')}
                              </div>

                      <div class="flex items-center gap-4 border-t border-base-300 pt-2">
                        <button type="button" @click="closeTestTip(); openTestDeck(t)" class="inline-flex items-center gap-1.5 text-primary"><i class="ph ph-cards-three" aria-hidden="true"></i>Read file</button>
                        <a x-blob="peek(t.path)" @click="closeTestTip()" class="inline-flex items-center gap-1.5 text-base-content/75 hover:text-primary"><i class="ph ph-github-logo" aria-hidden="true"></i>Source</a>
                      </div>
                    </div>
                  </template>
                </div>
              </template>
            </div>

            <div x-show="testsLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="testsErr" class="text-base text-error font-mono" x-text="testsErr"></div>
            <template x-if="testsReg">
              <div class="flex flex-col gap-4">

                <div class="flex flex-col gap-2" x-ref="testFilters" data-test-filters>
                  <!-- One labeled row per dimension. The label is the fix for
                       two strips of pills that looked like rivals: they are
                       different questions and they compose.
                       A block-level legend naming the two counts sat here until
                       2026-08-10 and was retired: it could sit beside neither
                       number, so it asked the reader to hold an order in their
                       head across a wrapping strip. Each number names itself on
                       hover instead. Not a slash either way: 13/69 reads as "13
                       of 69", a ratio between like things, and these are counts
                       of two different units. -->
                  <template x-for="d in testDimensions" :key="d.key">
                    <div class="grid grid-cols-[4rem_minmax(0,1fr)] items-baseline gap-2" data-slot="frame:count-chips">
                      <span class="text-sm uppercase tracking-wide text-base-content/75"
                            :data-title-tip="d.question" x-text="d.label"></span>
                      <div class="${mapPillStrip} items-baseline gap-2">
                      <template x-for="c in d.chips" :key="c.value">
                        <button type="button" @click="toggleDim(d.key, c.value)" :data-title-tip="c.hint"
                                class="flex items-center gap-1.5 px-2 py-1 rounded-md border transition-colors"
                                :class="testPick[d.key] === c.value ? 'border-primary bg-primary/10' : 'border-base-300 hover:bg-base-200'">
                          <!-- The tone marker, kind only. It reads as a colour
                               key rather than as a tinted number, which is what
                               the badge it replaced had become: the badge made
                               one dimension's chips a different shape from the
                               other two, for a colour the word beside it already
                               carried. -->
                          <span x-show="c.dot" class="w-2 h-2 rounded-full shrink-0" :class="c.dot"></span>
                          <span class="text-sm" x-text="c.value"></span>
                          <!-- The two counts are different units, so they read as
                               one tight pair and each names itself on hover. That
                               is what retired the legend above the block: a label
                               naming both, once, could sit beside neither. They
                               sit at badge scale, a step below the value they
                               qualify, so the word being picked stays what the
                               chip leads with. -->
                          <span class="flex items-center gap-2 text-xs tabular-nums text-base-content/75">
                            <span class="inline-flex items-center gap-1" :data-title-tip="c.files + ' files'">
                              <i class="ph ph-files" aria-hidden="true"></i><span class="sr-only">files:</span><span x-text="c.files.toLocaleString()"></span>
                            </span>
                            <span class="inline-flex items-center gap-1" :data-title-tip="c.counted ? c.test_count + ' test declarations' : null">
                              <i class="ph ph-flask" aria-hidden="true"></i><span class="sr-only">tests:</span><span x-text="c.counted ? c.test_count.toLocaleString() : '—'"></span>
                            </span>
                          </span>
                        </button>
                      </template>
                      </div>
                    </div>
                  </template>

                </div>
                <!-- The method's meaning is the group heading's, just below. -->
                <div x-show="testPickNotes.length" class="flex flex-col gap-2" data-test-pick-notes>
                  <template x-for="d in testPickNotes" :key="d.key">
                    <p class="text-sm text-base-content/75">
                      <span class="text-base-content/75" x-text="d.label + ' ' + testPick[d.key] + ': '"></span><span
                            x-text="d.hint(testPick[d.key], testsReg)"></span>
                    </p>
                  </template>
                </div>

                <!-- Declared a List with named parts (data/ui-units/codebook.md,
                     "Declaring a pattern in markup"); nothing at runtime reads the
                     attributes. The chip rows above are the frame's filters.
                     Each item's count opens its test names and comparison
                     explanations in the shared panel. In the estate below is a separate list. -->
                <div class="grid grid-cols-1 gap-x-8 gap-y-6 @3xl:grid-cols-2"
                     data-pattern="list" data-part="list">
                  <template x-for="grp in testGroups" :key="grp.method">
                    <div class="min-w-0">
                      <h3 class="text-sm font-semibold uppercase tracking-wide text-base-content/75 mb-2 ${mapStickGroup}" data-part="group" data-map-sticky="group">
<!-- Say which axis this is. The badge on every row below is a KIND,
                             and a bare "KIT" heading over a row badged "behavior"
                             reads as a contradiction rather than as two
                             orthogonal classifications. -->
                        <span class="font-normal text-base-content/75">method</span>
                        <span x-text="grp.method"></span>
                        <span class="font-normal normal-case text-base-content/75" data-part="summary" x-text="'· ' + grp.hint"></span>
                      </h3>
                      <div class="flex flex-col gap-1">
                        <template x-for="t in grp.tests" :key="t.path">
                          <div class="flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-base-200/60 group" data-part="item"
                               :data-test-row="t.path">
                            <div class="min-w-0 flex-1">
                              <div class="flex items-start gap-1">
                                <div class="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0 grow py-1">
                                <button type="button" class="text-base font-medium hover:text-primary text-left break-words min-w-0"
                                        :data-title-tip="'Read ' + t.path + ' here'" data-part="title"
                                        @click="openTestDeck(t)" x-text="testTitle(t)"></button>
                                <span class="badge badge-sm badge-ghost gap-1.5" data-part="meta"><span class="size-2 rounded-full" :class="kindDot(t.kind)"></span><span x-text="t.kind"></span></span>
                                <!-- Guard on length, not on the array: boot_smoke
                                     became a list of indices and an empty array
                                     is truthy, so a bare x-show would badge every
                                     row in the registry. -->
                                <span x-show="t.boot_smoke?.length" class="badge badge-sm badge-warning tabular-nums" data-part="meta"
                                      :data-title-tip="'Tests that only check the component mounts; open the count to see which'"
                                      x-text="t.boot_smoke?.length + ' smoke'"></span>
                                </div>
                                <button type="button" data-test-tip-trigger :data-test-count="t.path"
                                        @click="toggleTestTip('file', t, $el)"
                                        @mouseenter="hoverTestTip('file', t, $el)" @mouseleave="leaveTestTip()"
                                        @focus="if ($el.matches(':focus-visible')) hoverTestTip('file', t, $el, true)" @blur="leaveTestTip()"
                                        :aria-label="testCountLabel(t) + ' in ' + testTitle(t) + ': view details'"
                                        aria-haspopup="dialog" aria-controls="map-test-tip" :aria-expanded="testTipIs('file', t)"
                                        class="inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 min-h-8 max-sm:min-h-11 shrink-0 text-sm tabular-nums text-base-content/75 hover:bg-base-200 hover:text-primary"
                                        :class="testTipIs('file', t) && 'bg-primary/10 text-primary'">
                                  <i class="ph text-base" :class="t.test_count === null ? 'ph-browser' : 'ph-flask'" aria-hidden="true"></i>
                                  <span x-text="t.test_count === null ? '—' : t.test_count.toLocaleString()"></span>
                                </button>
                              </div>
                              <p class="text-base text-base-content/75 break-words" data-part="summary" x-text="t.protects"></p>
                              <p x-show="t.runner !== 'suite'" class="text-sm text-base-content/75" data-part="meta">
                                <code x-text="t.runner"></code></p>
                            </div>
                          </div>
                        </template>
                      </div>
                    </div>
                  </template>
                </div>

                <!-- ── In the estate ──────────────────────────────────────
                     Other repos' checks, each read from the file that repo
                     declares under its manifest's checking key. They have no
                     row in the hub's registry, so the shape differs on purpose:
                     the repo's own reading supplies the file facts, and the
                     caption carries that repo's counting unit, never summed
                     with the hub's test() calls. -->
                <div x-show="!hasToken() && !estateChecking" class="text-sm text-base-content/75">
                  <span class="font-semibold uppercase tracking-wide text-base-content/75">In the estate</span>
                  <p class="mt-1">Sign in to read the checks other repos declare.</p>
                </div>
                <div x-show="hasToken() && estateChecking && !estateChecking.length" class="text-sm text-base-content/75">
                  <span class="font-semibold uppercase tracking-wide text-base-content/75">In the estate</span>
                  <p class="mt-1">No other repository declares a dated reading of its checks yet.</p>
                </div>
                <template x-if="estateChecking && estateChecking.length">
                  <div class="flex flex-col gap-4">
                    <template x-for="g in estateChecking" :key="g.repo">
                      <div>
                        <div class="flex items-baseline gap-3 flex-wrap mb-2">
                          <span class="text-sm font-semibold uppercase tracking-wide text-base-content/75">In the estate</span>
                          <a :href="window.RepoAddress.github.blob(g.repo, g.ref, g.comparisonsPath)" target="_blank" rel="noopener"
                             class="font-mono text-sm text-base-content/75 hover:text-primary" x-text="g.short + (g.ref !== 'main' ? '@' + g.ref.slice(0, 7) : '')"></a>
                          <span x-show="g.from === 'query'" class="text-xs text-base-content/75">laid over from the address, not the crawl</span>
                        </div>
                        <p x-show="g.err" class="text-base text-error font-mono" x-text="'could not read ' + g.repo + ': ' + g.err"></p>
                        <template x-if="!g.err">
                          <div class="flex flex-col gap-4">
                            <p class="text-sm text-base-content/75"
                               x-text="checkingView(g).comparisons + ' comparisons under ' + checkingView(g).explained.length + ' files'
                                       + (checkingView(g).filesRead ? ' · ' + checkingView(g).filesRead + ' files in its reading' : '')
                                       + ' · unit: ' + (checkingView(g).units.join(', ') || 'unstated')
                                       + (g.asOf ? ' · read ' + g.asOf : ' · read date undeclared')
                                       + (g.changed && g.changed.size ? ' · ' + g.changed.size + ' explained files changed since' : '')"></p>
                            <div class="flex flex-col gap-1">
                              <template x-for="f in checkingView(g).explained" :key="f.path">
                                <div class="px-2 py-1.5 rounded-lg hover:bg-base-200/60 group">
                                  <div class="flex items-center gap-2 flex-wrap">
                                    <a :href="window.RepoAddress.github.blob(g.repo, g.ref, f.path)" target="_blank" rel="noopener"
                                       class="text-base font-medium hover:text-primary" x-text="f.path.split('/').pop()"></a>
                                    <span class="text-sm text-base-content/75 font-mono" x-text="f.path.split('/').slice(0, -1).join('/')"></span>
                                    <template x-if="f.reading">
                                      <span class="flex items-center gap-2 text-sm text-base-content/75">
                                        <span x-text="f.reading.oracle"></span>
                                        <span x-text="f.reading.scope"></span>
                                        <span x-text="f.reading.blocks"></span>
                                        <span class="tabular-nums" x-text="f.reading.stop_sites + ' stop sites'"></span>
                                      </span>
                                    </template>
                                    <span x-show="!f.reading" class="text-sm text-base-content/75">not in this repo's reading</span>
                                    <span x-show="g.changed && g.changed.has(f.path)" class="badge badge-sm badge-warning"
                                    data-title-tip="This file's contents changed after its comparisons were written; the rows describe an older version">changed since read</span>
                              <button type="button" data-test-tip-trigger data-estate-test-details x-show="f.rows.length"
                                      ${testTipTrigger('estate', 'f')}
                                      :aria-label="plural(f.rows.length, 'comparison') + ' for ' + f.path + ': view details'"
                                      class="max-sm:-ml-2 inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 min-h-8 max-sm:min-h-11 text-sm tabular-nums hover:bg-base-200 hover:text-primary"
                                      :class="testTipIs('estate', f) ? 'bg-primary/10 text-primary' : 'text-base-content/75'">
                                <i class="ph ph-scales text-base" aria-hidden="true"></i><span x-text="plural(f.rows.length, 'comparison')"></span></button>
                                  </div>
                                  <p x-show="f.reading" class="text-base text-base-content/75" x-text="f.reading && f.reading.expert_reading"></p>
                                </div>
                              </template>
                            </div>
                            <!-- The two absences, told apart and counted in files. -->
                            <p class="text-sm text-base-content/75" x-show="checkingView(g).unexplained.length"
                               x-text="checkingView(g).unexplained.length + ' files in the reading have no comparison rows yet'"></p>
                            <p class="text-sm text-base-content/75" x-show="checkingView(g).noCheck.length">
                              <span x-text="checkingView(g).noCheck.length + ' files stop nowhere, so there is nothing to compare: '"></span>
                              <span class="font-mono" x-text="checkingView(g).noCheck.map(x => x.path.split('/').pop()).join(', ')"></span>
                            </p>
                          </div>
                        </template>
                      </div>
                    </template>
                  </div>
                </template>

              </div>
            </template>

            <!-- What runs the checks and what a run read, under the list the
                 chart and the filters are about. The list is long, so the
                 toolbar's two links come straight here. Held back until the
                 list is drawn, or refused, so that neither moves as it lands.
                 What a run link does and does not prove is the Tests row of
                 docs/map-tabs.csv. -->
            <div x-show="testsReg || testsErr" class="mt-8" data-test-running>
            <div class="mb-6 flex flex-col gap-3" x-ref="testRuns" data-test-execution>
              <div class="flex items-center gap-3 flex-wrap">
                <h3 class="font-semibold -ml-2 border-l-2 border-transparent pl-1.5 outline-none focus-visible:border-primary" tabindex="-1">How checks run</h3>
                ${testTop('testRuns')}
                <button type="button" class="btn btn-sm btn-ghost ml-auto" @click="loadTestExecution(true)" :disabled="testExecutionLoading"><i class="ph ph-arrows-clockwise" aria-hidden="true"></i>Refresh</button>
              </div>
              <p x-show="!hasToken()" class="text-sm text-base-content/75">Sign in to include the other repositories' declarations.</p>
              <p x-show="testExecutionLoading" class="text-sm text-base-content/75">Reading workflow files…</p>
              <p x-show="testExecutionError" class="text-sm text-error" role="alert" x-text="testExecutionError"></p>
              <template x-for="g in testExecutionGroups" :key="g.repo">
                <div class="flex flex-col gap-3">
                  <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap"><h4 class="text-sm font-semibold break-all" x-text="g.repo + '@' + g.ref"></h4>
                    <a :href="executionFileUrl(g, g.declaredIn || '.web-tools.json')" class="text-sm link text-base-content/75" target="_blank" rel="noopener">Repository declaration</a></div>
                  <template x-for="(r, i) in g.runs" :key="i">
                    <article class="border border-base-300 rounded-lg p-3 flex flex-col gap-2 min-w-0" data-test-run>
                      <div class="flex items-center gap-x-3 gap-y-1 flex-wrap">
                        <h5 class="font-medium" x-text="r.title"></h5>
                        <template x-if="r.limits"><span class="contents">${testInfo('run', 'r', "'What ' + r.title + ' does not show'")}</span></template>
                        <a :href="executionFileUrl(g, r.workflow)" class="link" target="_blank" rel="noopener">Workflow source</a>
                        <a :href="window.RepoAddress.github.repo(g.repo, 'actions/workflows/' + window.RepoAddress.github.enc(r.workflow.split('/').pop()))" class="link" target="_blank" rel="noopener">Results on GitHub</a>
                      </div>
                      <p class="text-error" x-show="r.error" x-text="r.error"></p>
                      <p x-text="r.purpose"></p>
                      <template x-if="!r.error">
                        <div class="flex flex-col gap-2 min-w-0">
                          <p class="text-base-content/75"><span x-text="r.machine"></span> · <span x-text="'Triggers: ' + r.triggers"></span></p>
                          <p class="text-base-content/75" style="overflow-wrap:anywhere" x-show="r.conditions" x-text="'Conditions and filters: ' + r.conditions"></p>
                          <pre class="text-sm whitespace-pre-wrap break-words bg-base-200 rounded p-2 min-w-0" style="overflow-wrap:anywhere"><code x-text="r.command"></code></pre>
                        </div>
                      </template>
                      <template x-for="c in r.checks" :key="c.path">
                        <p><a :href="executionFileUrl(g, c.path)" class="link break-all" target="_blank" rel="noopener" x-text="c.path.split('/').pop()"></a><span x-text="': ' + c.purpose"></span></p>
                      </template>
                    </article>
                  </template>
                  <template x-for="j in (g.jobs || [])" :key="j.path">
                    <article class="border border-base-300 rounded-lg p-3 flex flex-col gap-2 min-w-0" :data-lenovo-job="j.path">
                      <div class="flex items-center gap-x-3 gap-y-1 flex-wrap">
                        <h5 class="font-medium" x-text="j.path"></h5>
                        ${testInfo('job', 'j', "'About ' + j.path")}
                        <a :href="j.sourceUrl" class="link break-all" target="_blank" rel="noopener" x-text="j.source"></a>
                        <a x-show="j.resultsUrl" :href="j.resultsUrl" class="link" target="_blank" rel="noopener">Results on GitHub</a>
                      </div>
                      <p class="break-words" x-text="j.checks"></p>
                      <p class="text-base-content/75" x-text="j.when"></p>
                      <p class="flex items-start gap-2 min-w-0" data-lenovo-result>
                        <i class="ph text-lg shrink-0" :class="j.icon" aria-hidden="true"></i>
                        <span class="min-w-0 break-words"><span x-text="j.result"></span><span x-show="j.at" class="text-base-content/75 whitespace-nowrap" :data-title-tip="j.at" x-text="' · ' + agoOf(j.at)"></span></span>
                      </p>
                    </article>
                  </template>
                </div>
              </template>
              <p x-show="!testExecutionLoading && !testExecutionError && !testExecutionGroups.length" class="text-sm text-base-content/75">No workflow runs are declared in the repositories read.</p>
            </div>

            <div class="mb-6 flex flex-col gap-3 min-w-0" x-ref="testReachHead" data-test-observations>
              <div class="flex items-center gap-3 flex-wrap">
                <h3 class="font-semibold -ml-2 border-l-2 border-transparent pl-1.5 outline-none focus-visible:border-primary" tabindex="-1">Observed reach</h3>
                ${testTop('testReachHead')}
                <button type="button" class="btn btn-sm btn-ghost ml-auto" @click="loadTestObservations(true)" :disabled="testObservationLoading"><i class="ph ph-arrows-clockwise" aria-hidden="true"></i>Refresh</button>
              </div>
              <p x-show="testObservationLoading" class="text-sm text-base-content/75">Reading observations…</p>
              <p x-show="testObservationError" class="text-sm text-base-content/75" x-text="testObservationError"></p>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 text-sm text-base-content/75">
                <template x-if="testReach">
                  <div class="contents">
                    <dt class="font-medium">Reach</dt>
                    <dd class="flex items-center gap-x-3 gap-y-1 flex-wrap" data-test-reach-stamp>
                      <span x-text="testObservedStatus(testReach)"></span>
                      <a x-show="testObservedSha(testReach)" :href="testObservedSourceUrl(testReach)" class="link" target="_blank" rel="noopener"
                         :aria-label="'Observed source ' + testObservedSha(testReach).slice(0, 7)" x-text="testObservedSha(testReach).slice(0, 7)"></a>
                      <span class="inline-flex items-center gap-x-3 whitespace-nowrap"><span x-show="testReach.finished_at" x-text="agoOf(testReach.finished_at)"></span>
                        ${testInfo('reach', 'testReach', "'About the run reach was read from'")}</span>
                    </dd>
                  </div>
                </template>
                <dt class="font-medium">Cost</dt>
                <dd class="flex items-center gap-x-3 gap-y-1 flex-wrap">
                  <template x-if="testObservedRun">
                    <div class="contents" data-test-cost-stamp>
                      <span x-text="testObservedStatus(testObservedRun)"></span>
                      <a :href="testObservedRecordUrl()" class="link" target="_blank" rel="noopener"
                         :aria-label="'Run record of ' + testObservedSha(testObservedRun).slice(0, 7)" x-text="testObservedSha(testObservedRun).slice(0, 7)"></a>
                      <span x-text="testObservedPlatform(testObservedRun)"></span>
                      <span class="inline-flex items-center gap-x-3 whitespace-nowrap"><span x-show="testObservedRun.finished_at" x-text="agoOf(testObservedRun.finished_at)"></span>
                        ${testInfo('cost', 'testObservedRun', "'About the run costs were read from'")}</span>
                    </div>
                  </template>
                  <span x-show="!hasToken()">Sign in to read each file's recorded cost.</span>
                  <span x-show="hasToken() && testObservationPrivateError" x-text="testObservationPrivateError"></span>
                  <button type="button" class="link" data-test-cost-measure aria-label="Suite cost by day, in the Testing program's Measures" @click="openProgram({ name: 'testing' }, 'measures')">Suite cost by day</button>
                </dd>
              </dl>
              <div class="flex items-center gap-3 flex-wrap">
                <label class="flex items-center gap-2 min-w-0 grow"><span class="text-sm shrink-0">Lookup path</span><input type="text" class="input input-bordered min-w-0 w-full text-base" placeholder="lib/kits/example.js" x-model.debounce.120ms="testObservationPath" @input="testObservationLimit = 12" aria-label="Find observed test readers"></label>
                <span class="text-sm text-base-content/75 whitespace-nowrap">Test files in this lookup: <span class="inline-block min-w-[3ch] text-right tabular-nums" data-test-lookup-count x-text="testObservationRows.length"></span></span>
              </div>
              <p x-show="testObservationUnknownPath" class="badge badge-warning">No observed reader for this path.</p>
              <template x-for="diagram in [testObservationDiagram].filter(Boolean)" :key="diagram.path">
                <figure class="@container border border-base-300 rounded-lg p-3 flex flex-col gap-3 min-w-0" data-test-observation-diagram :aria-label="'Observed links from ' + diagram.path + ' to whole test files'">
                  <figcaption class="flex gap-x-3 gap-y-1 flex-wrap items-center">
                    <strong class="font-medium">Observed links</strong>
                    ${testInfo('links', 'null', "'What observed links do not show'")}
                    <span class="text-sm text-base-content/75">Whole test files · one-path lookup</span>
                    <span class="text-sm text-base-content/75 ml-auto" x-text="'Inventory at selected ref: ' + diagram.total + ' Node suite files'"></span>
                  </figcaption>
                  <div class="border-l-2 border-primary/50 pl-3 flex flex-col gap-2 min-w-0" data-test-link-readers>
                    <h4 class="font-medium" x-text="'Linked test files · ' + diagram.linked.length"></h4>
                    <ul class="space-y-2 min-w-0">
                      <template x-for="r in diagram.linked.slice(0, 4)" :key="r.path">
                        <li class="min-w-0"><a :href="testObservedFileUrl(r)" class="link break-all" target="_blank" rel="noopener"><span :data-title-tip="r.path" x-text="testTitle(r)"></span></a><span class="block text-sm text-base-content/75" x-text="testReasonText(r.reasons)"></span></li>
                      </template>
                    </ul>
                    <span x-show="diagram.linked.length > 4" class="text-sm text-base-content/75" x-text="'+' + (diagram.linked.length - 4) + ' more linked files'"></span>
                    <span x-show="!diagram.linked.length" class="badge badge-warning">No recorded path link</span>
                  </div>
                  <div class="border-t border-base-300 pt-3 flex flex-col gap-2 min-w-0" data-test-link-retained>
                    <h4 class="font-medium flex items-center gap-2"><i class="ph ph-plus text-base-content/75" aria-hidden="true"></i><span x-text="'Retained without a path link · ' + diagram.retained.length"></span></h4>
                    <ul class="grid grid-cols-1 @3xl:grid-cols-2 gap-x-5 gap-y-2 min-w-0">
                      <template x-for="r in diagram.retained.slice(0, 4)" :key="r.path">
                        <li class="min-w-0"><a :href="testObservedFileUrl(r)" class="link break-all" target="_blank" rel="noopener"><span :data-title-tip="r.path" x-text="testTitle(r)"></span></a><span class="block text-sm text-base-content/75" x-text="r.reasons.map(reason => reason.replace(/^Always: /, '')).join(' · ')"></span></li>
                      </template>
                    </ul>
                    <span x-show="diagram.retained.length > 4" class="text-sm text-base-content/75" x-text="'+' + (diagram.retained.length - 4) + ' more retained files'"></span>
                    <span x-show="!diagram.retained.length" class="text-sm text-base-content/75">No additional files</span>
                  </div>
                </figure>
              </template>
              <div class="divide-y divide-base-300 min-w-0">
                <template x-for="r in testObservationRows.slice(0, testObservationLimit)" :key="r.path">
                  <article class="py-3 flex flex-col gap-2 min-w-0" data-test-observed-row>
                    <div class="flex items-baseline gap-x-3 gap-y-1 flex-wrap min-w-0">
                      <a :href="testObservedFileUrl(r)" class="link break-all" target="_blank" rel="noopener"><span :data-title-tip="r.path" x-text="testTitle(r)"></span></a>
                      <span class="text-sm text-base-content/75" x-text="r.kind"></span>
                    </div>
                    <p x-show="r.protects" x-text="r.protects"></p>
                    <div class="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm text-base-content/75">
                      <span class="inline-flex items-center gap-1 tabular-nums" data-title-tip="Last observed cost"><i class="ph ph-timer text-base-content/75" aria-hidden="true"></i><span class="sr-only">Last observed cost: </span><span x-text="testObservedSeconds(r.cost_ms)"></span></span>
                      <button type="button" x-show="r.observed" data-test-tip-trigger data-dep-open
                              ${testTipTrigger('deps', 'r')}
                              :aria-label="plural(r.dependencies.length, 'observed dependency', 'observed dependencies') + ' of ' + r.path + ': view details'"
                              class="inline-flex items-center gap-1.5 rounded-md px-2 py-1 min-h-8 max-sm:min-h-11 tabular-nums hover:bg-base-200 hover:text-primary"
                              :class="testTipIs('deps', r) && 'bg-primary/10 text-primary'">
                        <i class="ph ph-files text-base" aria-hidden="true"></i><span x-text="plural(r.dependencies.length, 'observed dependency', 'observed dependencies')"></span>
                        <span x-show="r.opaque.length" x-text="'· ' + plural(r.opaque.length, 'limit')"></span></button>
                      <span x-show="!r.observed">No observed dependency record</span>
                      <span x-show="r.reasons.length" class="break-words" x-text="testReasonText(r.reasons)"></span>
                    </div>
                  </article>
                </template>
              </div>
              <button x-show="testObservationRows.length > testObservationLimit" type="button" class="btn btn-sm btn-ghost self-start" @click="testObservationLimit += 12" x-text="'Show ' + Math.min(12, testObservationRows.length - testObservationLimit) + ' more'"></button>
            </div>
            </div>
          </section>
      `,

      TESTS_MANIFEST,
      TESTS_BUILDER,

      // ── Tests ─────────────────────────────────────────────────────────────
      testExecutionGroups: [],
      testExecutionLoading: false,
      testExecutionError: '',
      _testExecutionRun: 0,
      _testExecutionLoaded: false,
      _testReadingRun: 0,
      refreshTestExecution(){
        this._testExecutionRun++;
        this._testReadingRun++;
        this.testExecutionGroups = [];
        this.testExecutionLoading = false;
        this.testExecutionError = '';
        this._testExecutionLoaded = false;
        this.refreshTestObservations();
        this.estateChecking = null;
        if (this.mapTab === 'tests') { this.loadEstateChecking(); return this.loadTestExecution(); }
      },
      executionFileUrl(g, file){
        return window.RepoAddress.github.blob(g.repo, g.ref, file);
      },
      // What an event's block says about when it starts, as words: its
      // filters, or a schedule's cron lines. A dispatch's `inputs` are
      // parameters, so they are left out.
      eventFilters(block){
        const flat = v => Array.isArray(v) ? v.map(flat).join(', ') : v && typeof v === 'object'
          ? Object.entries(v).filter(([k]) => k !== 'inputs').map(([k, x]) => k + ' ' + flat(x)).join('; ') : String(v ?? '');
        return flat(block);
      },
      executionRow(declaration, doc){
        const d = declaration;
        if (!d || !this.workPath(d.workflow) || !/^\.github\/workflows\/[^/]+\.ya?ml$/.test(d.workflow) ||
            typeof d.job !== 'string' || typeof d.step !== 'string' ||
            typeof d.purpose !== 'string' || !d.purpose.trim() || typeof d.limits !== 'string' || !d.limits.trim() ||
            (d.checks !== undefined && (!Array.isArray(d.checks) || d.checks.some(c => !c || !this.workPath(c.path) || typeof c.purpose !== 'string'))))
          throw new Error('Invalid workflow declaration');
        const job = doc?.jobs?.[d.job];
        if (!job) throw new Error('Workflow job not found: ' + d.job);
        const steps = (Array.isArray(job.steps) ? job.steps : []).filter(s => s.name === d.step);
        if (steps.length !== 1 || typeof steps[0].run !== 'string') throw new Error('Workflow command step not found or ambiguous: ' + d.step);
        if (!job['runs-on']) throw new Error('Workflow runner is not declared');
        const runner = job['runs-on'];
        const labels = typeof runner === 'string' ? [runner] : Array.isArray(runner) ? runner : [];
        const runnerText = labels.length ? labels.join(', ') : JSON.stringify(runner);
        const hosted = labels.length && labels.every(l => /^(ubuntu|windows|macos)-/.test(l));
        const machine = (labels.includes('self-hosted') ? 'Self-hosted runner: ' : hosted ? 'GitHub-hosted machine: ' : 'Workflow runner: ') + runnerText;
        const trigger = doc.on;
        const events = typeof trigger === 'string' ? [trigger] : Array.isArray(trigger) ? trigger : Object.keys(trigger || {});
        const conditions = [];
        if (trigger && typeof trigger === 'object' && !Array.isArray(trigger)) {
          for (const [event, filters] of Object.entries(trigger))
            if (this.eventFilters(filters)) conditions.push(event + ': ' + this.eventFilters(filters));
        }
        if (job.if !== undefined) conditions.push('job: ' + String(job.if));
        if (steps[0].if !== undefined) conditions.push('step: ' + String(steps[0].if));
        return { ...d, title: (doc.name || d.workflow) + ' / ' + (job.name || d.job), checks: d.checks || [],
          machine, triggers: events.join(', ') || 'undeclared', conditions: conditions.join('; '), command: steps[0].run.trim(), error: '' };
      },
      // The Lenovo's checking jobs, the scheduled tasks its daemon runs that
      // only report, each with its latest result. A result comes from the
      // record the check wrote, never from the daemon's starts. Three calls:
      // the registry, the folder of main's results, and the one job whose
      // record is a file its row names.
      async loadLenovoJobs(force){
        const opts = force ? window.GH.FRESH : {}, repo = this.registry();
        const rows = await readSchedTasks(repo, opts).catch(e => {
          if ([403, 404].includes(e?.status)) return []; // a token that cannot read the registry repo
          throw new Error('Lenovo jobs unavailable: ' + (e?.message || e));
        });
        const bg = new window.GH({ token: window.TOKEN, repo, ref: LENOVO_REF });
        let mains;
        const readMains = () => mains ||= bg.folderFiles(LENOVO_MAIN);
        return Promise.all(rows.filter(t => t.runner === 'daemon' && t.authority === 'observe').map(async t => {
          const args = Object.fromEntries((t.with || '').split(';').map(p => [p.split('=')[0], p.slice(p.indexOf('=') + 1)]));
          const entry = window.RepoAddress.parse(t.entry), when = schedWhen(t).words;
          const result = await this.lenovoResult(args, readMains, file => bg.get(file, opts))
            .catch(e => ({ icon: 'warn', result: 'Result not read: ' + (e?.message || e) }));
          return { path: t.id, about: t.keeps, checks: 'Checks ' + t.watches + (args.run ? ' with ' + args.run : ''),
            source: entry?.path || t.entry, sourceUrl: entry?.ref ? window.RepoAddress.github.blob(entry.repo, entry.ref, entry.path) : null,
            when: ['Lenovo', when, t.status !== 'on' && t.status].filter(Boolean).join(' · '),
            resultsUrl: this.lenovoResultsUrl(args), ...result, icon: RESULT_ICON[result.icon] };
        }));
      },
      lenovoResultsUrl(args){
        const github = window.RepoAddress.github, repo = this.registry();
        return args.context ? github.tree(repo, LENOVO_REF, LENOVO_MAIN)
          : args.check ? github.tree(repo, LENOVO_REF, LENOVO_CHECKS + args.check)
          : args.out ? github.blob(repo, LENOVO_REF, args.out) : null;
      },
      // What one job last found, by which record its `with` cell names. It
      // throws where the record is missing or not in the shape it should be.
      async lenovoResult(args, readMains, readFile){
        const dated = (rec, at) => { if (!rec || isNaN(Date.parse(at))) throw new Error('its record is incomplete'); return at; };
        if (args.context) {
          const rec = (await readMains()).map(f => { try { return JSON.parse(f.text); } catch { return null; } })
            .find(r => r?.repo === args.repo && r.context === args.context);
          if (!rec) throw new Error('no record of ' + args.context + ' on ' + args.repo);
          const at = dated(rec.state && rec.sha, rec.checked), pass = rec.state === 'success';
          // The check cuts its description at 140 characters, a commit status's limit.
          const said = (rec.description || '') + (rec.description?.length >= 140 ? '…' : '');
          return { at, icon: pass ? 'pass' : ['failure', 'error'].includes(rec.state) ? 'fail' : 'warn',
            result: (pass && said ? said : [rec.state, said].filter(Boolean).join(': ')) + ' · ' + rec.sha.slice(0, 7),
            ...(/^https:\/\/github\.com\//.test(rec.url || '') && { resultsUrl: rec.url }) };
        }
        if (args.check) return { icon: 'link', result: 'Result not read here: one record per commit, in Results on GitHub' };
        if (!args.out) throw new Error('the job names no record');
        const rec = JSON.parse((await readFile(args.out)).text), at = dated(rec?.summary?.files, rec?.checked_at);
        const found = Object.entries(rec.summary).filter(([k, n]) => k !== 'files' && n);
        return { at, icon: found.length ? 'warn' : 'pass', result: this.plural(rec.summary.files, 'file') + ': '
          + (found.map(([k, n]) => k.replaceAll('_', ' ') + ' ' + n).join(', ') || 'no differences') };
      },
      async loadTestExecution(force = false){
        if (!force && (this.testExecutionLoading || this._testExecutionLoaded)) return;
        const run = ++this._testExecutionRun, authed = this.hasToken(), token = window.TOKEN;
        this.testExecutionLoading = true;
        this.testExecutionError = '';
        const errors = [], groups = [];
        const readConfig = async (repo, ref) => JSON.parse((await new window.GH({ repo, ref, token }).get('.web-tools.json', window.GH.FRESH)).text);
        try {
          const sources = [];
          try { sources.push({ repo: this.hub(), ref: useRef(), config: await readConfig(this.hub(), useRef()) }); }
          catch (e) { errors.push('Web Tools declarations unavailable: ' + e.message); }
          const reading = authed ? this.loadLenovoJobs(force).catch(e => { errors.push(e.message); return []; }) : [];
          if (authed) {
            try {
              const cache = await readConfigsCache(this.registry(), token, force);
              await Promise.all(Object.entries(cache?.repos || {}).filter(([repo, e]) => repo !== this.hub() && e?.config?.estate === true)
                .map(async ([repo, e]) => {
                  const ref = selRef(repo, '.web-tools.json');
                  try { sources.push({ repo, ref, config: ref === 'main' ? e.config : await readConfig(repo, ref) }); }
                  catch (err) { errors.push(repo + ' declarations unavailable: ' + err.message); }
                }));
            } catch (e) { errors.push('Other repositories unavailable: ' + e.message); }
          }
          for (const s of sources.sort((a, b) => (a.repo === this.hub() ? -1 : b.repo === this.hub() ? 1 : a.repo.localeCompare(b.repo)))) {
            const declarations = s.config?.checking?.execution;
            if (declarations === undefined) continue;
            if (!Array.isArray(declarations)) { errors.push(s.repo + ' has an invalid execution declaration'); continue; }
            const gh = new window.GH({ repo: s.repo, ref: s.ref, token }), files = new Map(), runs = [];
            for (const d of declarations) {
              try {
                if (!d || !this.workPath(d.workflow) || !/^\.github\/workflows\/[^/]+\.ya?ml$/.test(d.workflow)) throw new Error('Invalid workflow path');
                if (!files.has(d.workflow)) {
                  const yaml = await testYaml();
                  files.set(d.workflow, yaml.load((await gh.get(d.workflow, window.GH.FRESH)).text, { schema: yaml.JSON_SCHEMA }));
                }
                runs.push(this.executionRow(d, files.get(d.workflow)));
              } catch (e) {
                errors.push(s.repo + ': ' + e.message);
                if (d && this.workPath(d.workflow) && /^\.github\/workflows\/[^/]+\.ya?ml$/.test(d.workflow))
                  runs.push({ workflow: d.workflow, title: d.step || d.workflow, purpose: d.purpose || '', limits: d.limits || '', checks: [], error: e.message });
              }
            }
            if (runs.length) groups.push({ repo: s.repo, ref: s.ref, runs });
          }
          const jobs = await reading;
          if (jobs.length) {
            const own = groups.find(g => g.repo === this.registry());
            if (own) own.jobs = jobs;
            else groups.push({ repo: this.registry(), ref: ctxPrivRef(), runs: [], jobs, declaredIn: SCHED_TASKS });
          }
          if (run !== this._testExecutionRun) return;
          this.testExecutionGroups = groups;
          this.testExecutionError = errors.join(' ');
          this._testExecutionLoaded = !errors.length;
        } finally { if (run === this._testExecutionRun) this.testExecutionLoading = false; }
      },
      testReach: null,
      testObservedRun: null,
      testObservedRecord: '',
      testObservationLoading: false,
      testObservationError: '',
      testObservationPrivateError: '',
      testObservationPath: '',
      testObservationLimit: 12,
      _testObservationRun: 0,
      _testObservationLoaded: false,
      refreshTestObservations(){
        this._testObservationRun++;
        this._testObservationLoaded = false;
        this.testReach = null;
        this.testObservedRun = null;
        this.testObservedRecord = '';
        this.testObservationLoading = false;
        this.testObservationError = '';
        this.testObservationPrivateError = '';
        if (this.mapTab === 'tests') return this.loadTestObservations();
      },
      testObservedSha(record){
        return /^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(record?.source?.checkout_sha || '') ? record.source.checkout_sha : '';
      },
      // The line beside a stamp: which run, and anything about it that was not
      // as it should be. A whole, clean run that passed is just "Full run"; the
      // line's info control says each fact in full (testObservedFacts).
      testObservedStatus(record){
        if (!this.testObservedSha(record)) return 'Awaiting first observed full run';
        return [this.testObservedMode(record), record.complete !== true && 'observations incomplete',
          record.exit_code !== 0 && this.testObservedExit(record), record.source?.dirty === true && 'dirty source'].filter(Boolean).join(' · ');
      },
      testObservedFacts(record){
        return [this.testObservedMode(record), record.complete === true ? 'observations complete' : 'observations incomplete',
          this.testObservedExit(record), record.source?.dirty === true && 'dirty source'].filter(Boolean).join(' · ');
      },
      testObservedAt(record){ const t = new Date(record.finished_at || NaN); return isNaN(t) ? '' : t.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; },
      testObservedMode(record){ return { full: 'Full run', selected: 'Selected run' }[record.mode] || 'Run mode unknown'; },
      testObservedExit(record){ return Number.isInteger(record.exit_code) ? 'exit ' + record.exit_code : 'outcome unknown'; },
      testObservedSeconds(value){
        return Number.isFinite(value) && value >= 0 ? (value / 1000).toFixed(2) + ' s' : 'Unknown';
      },
      testObservedPlatform(record){
        const r = record?.runtime || {};
        return r.platform && r.arch ? r.platform + '/' + r.arch : r.platform || 'venue unknown';
      },
      testObservedVenue(record){
        const r = record?.runtime || {};
        return [this.testObservedPlatform(record),
          r.node ? 'Node ' + r.node : '', Number.isInteger(r.concurrency) ? 'concurrency ' + r.concurrency : ''].filter(Boolean).join(' · ');
      },
      testObservedSourceUrl(record){
        const sha = this.testObservedSha(record);
        return sha ? window.RepoAddress.github.tree(this.hub(), sha, '') : '';
      },
      testObservedRecordUrl(){
        return this.hasToken() && this.testObservedRecord
          ? window.RepoAddress.github.blob(this.registry(), 'background', this.testObservedRecord) : '';
      },
      testObservedFileUrl(row){
        return window.RepoAddress.github.blob(this.hub(), row.observed ? this.testObservedSha(this.testReach) || useRef() : useRef(), row.path);
      },
      testObservationRecord(record){
        if (!record || record.schema !== 'web-tools-test-run/1' || !Array.isArray(record.tests) ||
            (record.source?.repo && record.source.repo !== this.hub())) throw new Error('Unsupported test observation record');
        if (record.tests.length && !this.testObservedSha(record)) throw new Error('Observed source revision is missing');
        const paths = new Set();
        for (const row of record.tests) {
          if (!row || !this.workPath(row.path) || paths.has(row.path) ||
              !['files', 'directories', 'missing'].every(key => Array.isArray(row[key]) && row[key].every(p =>
                key === 'directories' && p === '.' || this.workPath(p))) ||
              !Array.isArray(row.opaque) || row.opaque.some(p => typeof p !== 'string'))
            throw new Error('Invalid test dependency observations');
          paths.add(row.path);
        }
        return record;
      },
      async loadTestObservations(force = false){
        if (!force && (this.testObservationLoading || this._testObservationLoaded)) return;
        const run = ++this._testObservationRun, ref = useRef(), authed = this.hasToken(), token = window.TOKEN;
        const current = () => run === this._testObservationRun && ref === useRef() && authed === this.hasToken() && token === window.TOKEN;
        this.testObservationLoading = true;
        this.testReach = null;
        this.testObservedRun = null;
        this.testObservedRecord = '';
        this.testObservationError = '';
        this.testObservationPrivateError = '';
        const read = async (repo, at, file) => JSON.parse((await new window.GH({ repo, ref: at, token }).get(file, window.GH.FRESH)).text);
        try {
          try {
            const reach = this.testObservationRecord(await read(this.hub(), ref, TESTS_REACH));
            if (current()) this.testReach = reach;
          } catch (error) {
            if (current()) this.testObservationError = 'Observed reach unavailable: ' + error.message;
          }
          if (!current()) return;
          if (authed) {
            try {
              const latest = await read(this.registry(), 'background', TESTS_LATEST);
              if (!current()) return;
              if (latest.schema !== 'web-tools-test-measures/1' || !/^data\/tests\/runs\/\d{4}-\d{2}\/\d+-\d+\.json$/.test(latest.record || ''))
                throw new Error('Invalid captured-run pointer');
              const record = this.testObservationRecord(await read(this.registry(), 'background', latest.record));
              if (!this.testObservedSha(record)) throw new Error('Captured run source revision is missing');
              if (current()) { this.testObservedRun = record; this.testObservedRecord = latest.record; }
            } catch (error) {
              if (current()) this.testObservationPrivateError = 'Last observed cost unavailable: ' + error.message;
            }
          }
          if (current()) this._testObservationLoaded = true;
        } finally { if (run === this._testObservationRun) this.testObservationLoading = false; }
      },
      testObservedReasons(test, observed, query){
        const reasons = [];
        if (test.kind === 'gate') reasons.push('Always: gate');
        if (!observed) reasons.push('Always: no observation');
        if (observed?.opaque?.length) reasons.push('Always: untracked dependency');
        if (!query) return reasons;
        if (test.path === query) reasons.push('Test changed');
        if (observed?.files.includes(query)) reasons.push('Reads path');
        if (observed?.directories.some(p => p === '.' || p === query || query.startsWith(p + '/'))) reasons.push('Lists directory');
        if (observed?.missing.some(p => p === query || query.startsWith(p + '/') || p.startsWith(query + '/'))) reasons.push('Checks absent path');
        return reasons;
      },
      // The standing reasons share one "Always:", so a line says it once.
      testReasonText(reasons){
        const always = reasons.filter(r => r.startsWith('Always: ')).map(r => r.slice(8));
        return [...reasons.filter(r => !r.startsWith('Always: ')), ...(always.length ? ['Always: ' + always.join(', ')] : [])].join(' · ');
      },
      dependencyGroups(row){
        return ['Read', 'Directory', 'Absent'].map(kind => ({ kind, paths: row.dependencies.filter(d => d.kind === kind).map(d => d.path) }))
          .filter(g => g.paths.length);
      },
      get testObservationRows(){
        const observed = new Map((this.testReach?.tests || []).map(row => [row.path, row]));
        const costs = new Map((this.hasToken() ? this.testObservedRun?.tests || [] : []).map(row => [row.path, row]));
        const query = this.testObservationPath.trim();
        return (this.testsReg?.tests || []).filter(test => test.runner === 'suite').map(test => {
          const row = observed.get(test.path), cost = costs.get(test.path);
          return { path: test.path, kind: test.kind, protects: test.protects, observed: !!row,
            reasons: this.testObservedReasons(test, row, query), opaque: row?.opaque || [],
            cost_ms: Number.isFinite(cost?.elapsed_ms) && cost.elapsed_ms >= 0 ? cost.elapsed_ms : null,
            dependencies: ['files', 'directories', 'missing'].flatMap(key => (row?.[key] || []).map(p => ({
              kind: { files: 'Read', directories: 'Directory', missing: 'Absent' }[key], path: p,
            }))),
          };
        }).filter(row => !query || row.reasons.length > 0);
      },
      get testObservationUnknownPath(){
        return !!this.testObservationPath.trim() && !this.testObservationRows.some(row =>
          row.reasons.some(reason => !reason.startsWith('Always:')));
      },
      get testObservationDiagram(){
        const query = this.testObservationPath.trim();
        if (!query || !this.testReach?.tests.length || !this.testObservedSha(this.testReach)) return null;
        const rows = this.testObservationRows;
        const linked = row => row.reasons.some(reason => !reason.startsWith('Always:'));
        return { path: query, total: (this.testsReg?.tests || []).filter(test => test.runner === 'suite').length,
          linked: rows.filter(linked), retained: rows.filter(row => !linked(row)) };
      },
      testTip: null, testTipClose: '', testTipPosition: '',
      _testTipTimer: null, _testTipRun: 0, _testTipWire: null,
      _testTipAnchor: null, _testTipReturning: false,
      testsLoading: false,
      testsErr: '',
      testExplain: null,   // test path -> [comparison rows]; null while absent or unread
      async loadTestsReg(){
        if (this.testsReg || this.testsLoading) return;
        this.testsLoading = true;
        this.testsErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          // The kinds' meanings are docs/vocabularies.csv's; the tab draws
          // without them when that file cannot be read.
          const [raw, rawAuthored, vocab] = await Promise.all([gh.get(TESTS_MANIFEST).then(r => r.text), gh.get(TESTS_AUTHORED).then(r => r.text),
            gh.get(PROPS_VOCAB).then(r => window.Csv.rows(r.text)).catch(() => [])]);
          const derived = new Map(window.Csv.rows(raw).map(t => [t.path, t]));
          // Blank is not-asserted: a browser check reports no assertion count
          // because test() is not its unit, which is a different claim from a
          // suite that ran zero. boot_smoke follows it, being dependent.
          // The rows are the authored file's, which a branch keeps in step with
          // its test files; the derived file is written on main only, so in a
          // preview of a branch a new test has no counts yet.
          const parsed = { tests: window.Csv.rows(rawAuthored).map(a => ({ test_count: '', method: '', runner: '', ...derived.get(a.path), ...a })).map(t => ({
            ...t,
            test_count: t.test_count === '' ? null : +t.test_count,
            boot_smoke: t.test_count === '' ? null : window.Csv.list(t.boot_smoke).map(Number),
            test_names: t.test_count === '' ? null : window.Csv.list(t.test_names),
          })), kinds: Object.fromEntries(vocab.filter(v => v.registry === 'tests-authored' && v.property === 'kind').map(v => [v.value, v.gloss])) };
          if (!parsed.tests.length) throw new Error('no tests block');
          window.SourcePeek?.seed(this.peek(TESTS_MANIFEST), raw);
          window.SourcePeek?.seed(this.peek(TESTS_AUTHORED), rawAuthored);
          this.testsReg = parsed;
          // Non-fatal on its own: the registry is the tab and the comparisons are a
          // detail under a row. A row's `check` names the test file first,
          // then a function, section or line; the file is the join key.
          try {
            this.testExplain = this.foldComparisons(window.Csv.rows((await gh.get(TESTS_EXPLAIN)).text));
          } catch { this.testExplain = null; }
          // The reading is dated, and the date travels on the manifest key
          // rather than in the CSV itself, so the declaration and the rows say
          // the same thing. Then the drift: each row carries the blob hash of
          // its script as read, and one tree fetch says which scripts have
          // moved since. Both non-fatal; the rows render without them.
          try {
            const man = JSON.parse((await gh.get('.web-tools.json')).text);
            this.testExplainAsOf = man?.[CHECKING_KEY]?.as_of || '';
          } catch { this.testExplainAsOf = ''; }
          try { this.testExplainChanged = await this.changedSinceRead(gh, this.testExplain); }
          catch { this.testExplainChanged = null; }
        } catch (e) {
          this.testsErr = 'Test registry load failed: ' + (e?.message || e);
        } finally { this.testsLoading = false; }
        this.loadEstateChecking();
      },
      // The join key is the `script` column and nothing else: a row's `where`
      // (function, section, line) is descriptive and never parsed. The first
      // cut joined on the text before the first space or punctuation mark in
      // one combined column, and a trailing comma was enough to make a row
      // count and not attach; the count said every row was attached because
      // it counted rows, not attachments.
      foldComparisons(rows){
        const byPath = new Map();
        for (const r of rows) {
          if (!r.script || !r.kind) continue;
          if (!byPath.has(r.script)) byPath.set(r.script, []);
          byPath.get(r.script).push(r);
        }
        return byPath.size ? byPath : null;
      },
      explainOf(t){ return this.testExplain?.get(t.path) || []; },
      // The rows the open panel-tip compares: an estate file carries its own.
      comparisonsOf(tip){ return !tip?.file ? [] : tip.kind === 'estate' ? tip.file.rows : this.explainOf(tip.file); },
      testExplainAsOf: '',
      testExplainChanged: null,   // Set of scripts whose blob hash moved; null while unknown
      // One tree fetch per repo, then a hash comparison per explained script.
      // The tree is the cheap route: a contents fetch per script would carry
      // every test file's bytes to answer a one-hash question.
      async changedSinceRead(gh, byPath){
        if (!byPath || !byPath.size) return new Set();
        const tree = await gh.req('git/trees/' + encodeURIComponent(gh.ref || 'main') + '?recursive=1');
        const now = new Map((tree?.tree || []).map(e => [e.path, e.sha]));
        return this.changedSet(byPath, now);
      },
      changedSet(byPath, now){
        const out = new Set();
        for (const [script, rows] of byPath) {
          const read = rows.find(r => r.script_sha)?.script_sha;
          if (!read) continue;                 // an unstamped row makes no claim
          const cur = now.get(script);
          if (cur && cur !== read) out.add(script);
        }
        return out;
      },
      changedSince(script){ return !!this.testExplainChanged?.has(script); },
      // Grouped for display by kind, one heading per kind, every comparison
      // kept: sharing a kind and a file does not make two subjects one.
      groupsOf(rows){
        const by = new Map();
        for (const r of rows) { if (!by.has(r.kind)) by.set(r.kind, { kind: r.kind, term: r.term, rows: [] }); by.get(r.kind).rows.push(r); }
        return [...by.values()];
      },
      // Counts the tab claims: attached means the row's script is a registry
      // path, which is the only sense in which a row is "under a file".
      get testExplainTotals(){
        const reg = new Set((this.testsReg?.tests || []).map(t => t.path));
        let rows = 0, attached = 0; const files = new Set();
        for (const [script, rs] of (this.testExplain || new Map())) {
          rows += rs.length;
          if (reg.has(script)) { attached += rs.length; files.add(script); }
        }
        return { rows, attached, files: files.size, unexplained: reg.size - files.size };
      },
      // ── In the estate ─────────────────────────────────────────────────
      // Token-gated and silent per repo on failure, like the estate skills; a
      // repo that declares nothing contributes no group. The query override is
      // read even without a token, since the reader may hold one the shell
      // does not know about, and the failure then shows as the group's error.
      estateChecking: null,
      checkingSources(cache, query){
        const out = [];
        for (const [repo, e] of Object.entries(cache?.repos || {})) {
          if (repo === this.hub()) continue;
          const c = e?.config?.[CHECKING_KEY];
          if (!c || typeof c.comparisons !== 'string') continue;
          out.push({ repo, ref: selRef(repo), files: c.files || '', comparisons: c.comparisons, asOf: c.as_of || '', from: 'crawl' });
        }
        for (const part of String(query || '').split(';').map(x => x.trim()).filter(Boolean)) {
          // owner/repo[@ref]:<files>,<comparisons>: an address whose path
          // carries both, split at the first comma.
          const a = window.RepoAddress.parse(part);
          const at = a ? a.path.indexOf(',') : -1;
          if (at < 0 || at === a.path.length - 1) continue;
          const repo = a.repo;
          const i = out.findIndex(x => x.repo === repo);
          const src = { repo, ref: a.ref || selRef(repo), files: a.path.slice(0, at), comparisons: a.path.slice(at + 1), from: 'query' };
          if (i >= 0) out[i] = src; else out.push(src);
        }
        return out;
      },
      async loadEstateChecking(){
        if (this.estateChecking) return;
        const run = ++this._testReadingRun;
        let query = CHECKING_AT_LOAD;
        try { query = new URLSearchParams(location.search).get(CHECKING_KEY) || query; } catch {}
        if (!this.hasToken() && !query) return;
        let cache = null;
        if (this.hasToken()) {
          try {
            const path = window.RepoConfigCache?.CACHE_PATH || 'state/configs.json';
            const reg = new window.GH({ token: window.TOKEN, repo: this.registry(), ref: 'main' });
            cache = JSON.parse((await reg.get(path)).text);
          } catch { cache = null; }
        }
        const groups = [];
        for (const src of this.checkingSources(cache, query)) {
          const g = { repo: src.repo, short: src.repo.split('/').pop(), ref: src.ref, from: src.from, asOf: src.asOf || '',
                      filesPath: src.files, comparisonsPath: src.comparisons, files: [], byPath: null, changed: null, err: '' };
          try {
            const gh = new window.GH({ token: window.TOKEN, repo: src.repo, ref: src.ref });
            g.byPath = this.foldComparisons(window.Csv.rows((await gh.get(src.comparisons)).text)) || new Map();
            if (src.files) {
              try { g.files = window.Csv.rows((await gh.get(src.files)).text).filter(f => f.path); }
              catch { g.files = []; }
            }
            if (!g.asOf) {
              try { g.asOf = JSON.parse((await gh.get('.web-tools.json')).text)?.[CHECKING_KEY]?.as_of || ''; } catch {}
            }
            try { g.changed = await this.changedSinceRead(gh, g.byPath); } catch { g.changed = null; }
          } catch (e) { g.err = e?.message || String(e); }
          groups.push(g);
        }
        if (run === this._testReadingRun) this.estateChecking = groups;
      },
      // What a repo's group shows, with the two absences told apart: a file
      // in the repo's reading with no comparison rows is NOT YET EXPLAINED; a
      // file whose reading says it stops nowhere is NOT A CHECK. Rows whose
      // script is in no reading still render, under their own script.
      checkingView(g){
        const explained = [], rest = [];
        const seen = new Set();
        for (const f of g.files) {
          const rows = g.byPath.get(f.path) || [];
          const noStop = String(f.stop_sites || '') === '0';
          (rows.length ? explained : rest).push({ path: f.path, reading: f, rows, noStop });
          seen.add(f.path);
        }
        for (const [script, rows] of g.byPath) if (!seen.has(script)) explained.push({ path: script, reading: null, rows, noStop: false });
        const units = new Set(); let comparisons = 0;
        for (const rows of g.byPath.values()) { comparisons += rows.length; for (const r of rows) if (r.unit) units.add(r.unit); }
        return { explained, unexplained: rest.filter(x => !x.noStop), noCheck: rest.filter(x => x.noStop),
                 comparisons, units: [...units], filesRead: g.files.length };
      },
      // Browser checks are counted as files and excluded from the assertion
      // total rather than folded in as zero, so the headline never implies
      // they contribute nothing.
      // The registry's test_count column counts test() declarations.
      get testMetrics(){
        return [
          { key: 'files', label: 'files', icon: 'ph-files', count: this.testTotals.files },
          { key: 'tests', label: 'tests', icon: 'ph-flask', count: this.testTotals.test_count },
        ];
      },
      testCountLabel(t){ return t.test_count === null ? 'Test count unavailable' : this.plural(t.test_count, 'test'); },
      get testTipTitle(){
        if (!this.testTip) return '';
        if (this.testTip.kind === 'file') return this.testTitle(this.testTip.file);
        if (this.testTip.kind === 'run') return 'What ' + this.testTip.file.title + ' does not show';
        const fixed = { reach: 'Observed reach', cost: 'Observed cost', links: 'What observed links do not show' }[this.testTip.kind];
        if (fixed) return fixed;
        if (this.testTip.file) return this.testTip.file.path.split('/').pop();
        const metric = this.testMetrics.find(m => m.key === this.testTip.kind);
        return metric ? metric.count.toLocaleString() + ' ' + metric.label : '';
      },
      // A file is its path; a run's card has none, so it is the row itself.
      testTipIs(kind, file = null){
        if (this.testTip?.kind !== kind) return false;
        const at = this.testTip.file;
        return !file || (file.path ? at?.path === file.path : Alpine.raw(at) === Alpine.raw(file));
      },
      async showTestTip(kind, file, anchor, pinned){
        const run = ++this._testTipRun;
        if (!window.PanelTip) await window.gh?.load?.('kits/panel-tip.js').catch(() => {});
        if (run !== this._testTipRun || !anchor.isConnected || this.mapTab !== 'tests') return;
        const panel = this.$refs.testTipPanel;
        if (!panel) return;
        if (!this._testTipWire && window.PanelTip) this._testTipWire = window.PanelTip.wire(panel, {
          onClose: () => this.closeTestTip(), except: ['[data-test-tip-trigger]'], label: 'Test counts'
        });
        this._testTipAnchor = anchor;
        // Mobile innerWidth can include offscreen shell content. The client
        // viewport is the visible width the panel must fit inside.
        const vw = document.documentElement.clientWidth;
        const vh = window.PanelTip?.screenBottom(anchor) ?? document.documentElement.clientHeight;
        const r = anchor.getBoundingClientRect(), w = Math.min(480, vw - 24);
        // A trigger at a row's start opens rightward, over its own row's column.
        const x = ['deps', 'job', 'run', 'reach', 'cost', 'links'].includes(kind) ? r.left : r.right - w;
        this.testTipPosition = 'width:' + w + 'px;left:' + Math.max(12, Math.min(x, vw - w - 12))
          + 'px;top:12px;max-height:' + Math.min(vh - 24, Math.round(vh * 0.7), 560) + 'px';
        this.testTipClose = window.PanelTip?.closeHTML(pinned) || '';
        this.testTip = { kind, file, pinned };
        this.$nextTick(() => {
          if (run !== this._testTipRun || !this.testTip) return;
          panel.scrollTop = 0;
          const h = panel.getBoundingClientRect().height;
          const y = r.bottom + 6 + h <= vh - 12 ? r.bottom + 6
            : r.top - h - 6 >= 12 ? r.top - h - 6 : Math.max(12, vh - h - 12);
          this.testTipPosition += ';top:' + y + 'px';
          // Focus once the panel stands where it will stay.
          if (pinned) requestAnimationFrame(() => panel.focus({ preventScroll: true }));
        });
      },
      toggleTestTip(kind, file, anchor){
        clearTimeout(this._testTipTimer);
        if (this.testTipIs(kind, file) && this.testTip.pinned) return this.closeTestTip(true);
        return this.showTestTip(kind, file, anchor, true);
      },
      hoverTestTip(kind, file, anchor, focus = false){
        if (this._testTipReturning || this.testTip?.pinned) return;
        if (!focus && !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        clearTimeout(this._testTipTimer);
        this._testTipTimer = setTimeout(() => this.showTestTip(kind, file, anchor, false), 140);
      },
      leaveTestTip(){
        clearTimeout(this._testTipTimer);
        // Invalidate a hover whose kit is still loading.
        if (!this.testTip) { this._testTipRun++; return; }
        if (!this.testTip.pinned) this._testTipTimer = setTimeout(() => this.closeTestTip(), 220);
      },
      closeTestTip(focus = false){
        clearTimeout(this._testTipTimer);
        this._testTipRun++;
        this.testTip = null;
        if (focus && this._testTipAnchor?.isConnected) {
          this._testTipReturning = true;
          this._testTipAnchor.focus({ preventScroll: true });
          this._testTipReturning = false;
        }
      },
      get testTotals(){
        const rows = this.testsReg?.tests || [];
        return {
          files: rows.length,
          test_count: rows.reduce((s, t) => s + (t.test_count || 0), 0),
          smoke: rows.reduce((s, t) => s + (t.boot_smoke?.length || 0), 0),
          browser: rows.filter(t => t.test_count === null).length,
        };
      },
      // A qualification a row carries, filtered as a SECOND axis rather than
      // folded into the kind strip: a boot check and a browser check are not
      // genres of test, they are things true about a row of any genre. Same
      // shape as the harness registry's invocation pills over its layer rail.
      // These two used to be a sentence under the totals, which stated in prose
      // what the rows already render (the smoke badge, the browser icon) and
      // gave a 1.3% figure the same weight as the headline. A chip says the
      // number and shows you which files it means.
      // One labeled row per dimension, each row's chips carrying files and, where
      // the unit applies, assertions. A browser check reports no assertion count,
      // so its chip shows files alone rather than folding a null into a total.
      get testDimensions(){
        const rows = this.testsReg?.tests || [];
        return DIMENSIONS.map(d => ({
          ...d,
          chips: d.values
            .map(v => {
              const hit = rows.filter(t => d.of(t) === v);
              return {
                value: v,
                files: hit.length,
                test_count: hit.reduce((s, t) => s + (t.test_count || 0), 0),
                counted: hit.some(t => t.test_count !== null),
                hint: d.hint(v, this.testsReg),
                dot: d.dot ? this.kindDot(v) : '',
              };
            })
            .filter(c => c.files),
        }));
      },
      // The opener (map-tests-kinds): the registry's three vocabularies
      // crossed, which the chip rows below count one at a time. A row per
      // method (how a check reaches its subject), a column per runner (what
      // runs the file), and in each cell a bar as long as its files against
      // the fullest cell, split by kind in the kind badge's two tones. A
      // column's head says what runs it; what starts the suite is in How checks
      // run, whose read lands later and would move the list. A cell picks its
      // method and runner, the filter the chips set, and a pick dims the bars
      // outside it. Phone
      // behaviour: three columns that share the pane, nothing scrolls.
      get testsKindsHtml(){
        const rows = this.testsReg?.tests || [];
        if (!rows.length) return '';
        const esc = window.esc, runnerOf = DIMENSIONS.find(d => d.key === 'runner').of;
        const cols = ['suite', 'browser'].filter(c => rows.some(t => runnerOf(t) === c));
        const methods = METHOD_ORDER.filter(m => rows.some(t => t.method === m));
        const cell = (m, c) => rows.filter(t => t.method === m && runnerOf(t) === c);
        const max = Math.max(1, ...methods.flatMap(m => cols.map(c => cell(m, c).length)));
        const scripts = new Set(rows.filter(t => runnerOf(t) === 'browser').map(t => t.runner)).size;
        const by = { suite: 'npm test', browser: this.plural(scripts, 'npm script') };
        const tone = k => this.kindDot(k);
        const head = `<span></span>` + cols.map(c => { const n = rows.filter(t => runnerOf(t) === c).length;
          return `<div class="min-w-0 pb-1" data-title-tip="${esc(RUNNER_HINT[c] || '')}"><p class="font-semibold leading-5">${esc(c)} <span class="font-normal tabular-nums text-base-content/60">${n}</span></p>`
            + `<p class="text-xs leading-4 text-base-content/60 break-words">${esc(by[c])}</p></div>`; }).join('');
        const body = methods.map(m => `<span class="text-sm self-center" data-title-tip="${esc(METHOD_HINT[m] || '')}">${esc(m)}</span>` + cols.map(c => {
          const hit = cell(m, c), on = this.testPick.method === m && this.testPick.runner === c;
          const lit = k => Object.entries({ method: m, runner: c, kind: k }).every(([d, v]) => !this.testPick[d] || this.testPick[d] === v);
          if (!hit.length) return '<span></span>';
          const seg = KIND_ORDER.map(k => { const n = hit.filter(t => t.kind === k).length;
            return n ? `<span class="h-full ${tone(k)}${lit(k) ? '' : ' opacity-25'}" style="width:${(n / max * 100).toFixed(2)}%"></span>` : ''; }).join('');
          return `<button type="button" data-node="${esc(m + '|' + c)}" aria-pressed="${on}" aria-label="${esc(hit.length + ' ' + m + ' files run by ' + c)}"`
            + ` class="flex items-center gap-1.5 min-w-0 h-7 rounded px-1 cursor-pointer hover:bg-base-200${on ? ' ring-2 ring-[var(--color-primary)]' : ''}">`
            + `<span class="flex h-3 flex-1 min-w-0 gap-px">${seg}</span><span class="text-sm tabular-nums text-base-content/70 w-7 text-right shrink-0">${hit.length}</span></button>`; }).join('')).join('');
        const key = KIND_ORDER.filter(k => rows.some(t => t.kind === k)).map(k =>
          `<span class="inline-flex items-center gap-1.5" data-title-tip="${esc(this.testsReg?.kinds?.[k] || '')}"><span class="inline-block size-2.5 rounded-sm ${tone(k)}"></span>${esc(k)}<span class="tabular-nums text-base-content/60">${rows.filter(t => t.kind === k).length}</span></span>`).join('');
        return `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm" data-part="legend">${key}<span class="text-base-content/60">files, by method and runner</span></div>`
          + `<div class="grid grid-cols-[3.25rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-0.5 items-stretch" role="group" aria-label="Check files by method and by what runs them, split by kind">${head}${body}</div>`;
      },
      testsKindsTap(e){
        const k = e.target.closest?.('[data-node]')?.getAttribute('data-node');
        if (!k) return;
        const [method, runner] = k.split('|'), same = this.testPick.method === method && this.testPick.runner === runner;
        this.closeTestTip();
        this.testPick = { ...this.testPick, method: same ? '' : method, runner: same ? '' : runner };
      },
      // One selection per dimension, so the three compose as an AND.
      testPick: {},
      toggleDim(dim, value){
        this.closeTestTip();
        this.testPick = { ...this.testPick, [dim]: this.testPick[dim] === value ? '' : value };
      },
      testJumps: [{ ref: 'testRuns', label: 'How checks run' }, { ref: 'testReachHead', label: 'Observed reach' }],
      // The pane alone is scrolled: scrollIntoView would move the app's frame
      // too. The heading stops below the Map's tabs where they are pinned.
      // Focus follows, so Tab goes on from there.
      jumpTests(ref){
        this.closeTestTip();
        const to = this.$refs[ref], pane = this.$el.closest(MAP_PANE), nav = pane?.querySelector('[data-map-sticky="nav"]');
        if (pane && to) {
          const edge = this.mapPinned(nav) ? nav.getBoundingClientRect().bottom : pane.getBoundingClientRect().top;
          pane.scrollTop += to.getBoundingClientRect().top - edge - 12;
        }
        to?.querySelector('h3')?.focus({ preventScroll: true });
      },
      topTests(ref){
        this.closeTestTip();
        const pane = this.$el.closest(MAP_PANE), from = this.$el.closest('section')?.querySelector(`[data-test-jump="${ref}"]`);
        if (pane) pane.scrollTop = 0;
        from?.focus({ preventScroll: true });
      },
      // After a pick, the list's head: its filter rows. Where the Map's tabs are
      // pinned and cover those rows, the pane moves just enough to show them;
      // otherwise it stays where the reader tapped.
      showTestFilters(){
        const pane = this.$el.closest(MAP_PANE), nav = pane?.querySelector('[data-map-sticky="nav"]'), head = this.$refs.testFilters;
        if (!head || !this.mapPinned(nav)) return;
        const covered = nav.getBoundingClientRect().bottom + 8 - head.getBoundingClientRect().top;
        if (covered > 0) pane.scrollTop -= covered;
      },
      get testPicked(){ return DIMENSIONS.filter(d => this.testPick[d.key]); },
      get testPickNotes(){ return this.testPicked.filter(d => d.key !== 'method'); },
      clearDims(){ this.closeTestTip(); this.testPick = {}; },
      // Which of a row's assertions are boot checks, as a Set for the list to
      // mark. Indices, because that is the level the property lives at.
      smokeSet(t){ return new Set(t.boot_smoke || []); },
      get testGroups(){
        const groups = new Map();
        for (const t of (this.testsReg?.tests || [])) {
          if (DIMENSIONS.some(d => this.testPick[d.key] && d.of(t) !== this.testPick[d.key])) continue;
          if (!groups.has(t.method)) groups.set(t.method, []);
          groups.get(t.method).push(t);
        }
        return METHOD_ORDER.filter(m => groups.has(m))
          .map(method => ({ method, hint: METHOD_HINT[method] || '', tests: groups.get(method) }));
      },
      testTitle(t){ return t.path.replace('node/test/', '').replace(/\.(test\.)?mjs$/, ''); },
      // The suite as the strip has cut it, flattened out of its groups. The
      // deck pages what the reader is looking at, so a filter narrows the deck
      // with it; the order is the groups' order, which is the order on screen.
      get testShown(){ return this.testGroups.flatMap(g => g.tests); },
      // A CHECK IS A DOCUMENT HERE, which is the whole reason the row moved off
      // openHubFile: the Tests subview's subject is what each check protects, and
      // the answer is prose at the top of the file. The Files view is where you
      // work on one; this is where you read them.
      //
      // `key` carries the filter, since two different cuts are two different
      // sets and a deck reopened on the same key would page the old one.
      openTestDeck(t){
        const files = this.testShown;
        return this.openFileDeck(files, files.findIndex(f => f.path === t.path), {
          icon: 'ph-flask', key: 'tests:' + JSON.stringify(this.testPick),
          context: 'Tests',
          label: (x) => ({ title: this.testTitle(x), subtitle: x.protects || '' }),
        });
      },
      kindDot(k){ return KIND_TONE[k] || 'bg-base-300'; },
    };
  });
}
if (window.Alpine?.data) registerMapTests();
else document.addEventListener('alpine:init', registerMapTests);
(window.__mapParts = window.__mapParts || {}).tests = true;
