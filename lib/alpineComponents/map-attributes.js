// map-attributes.js: the Map's Attributes tab (map.js, MAP_PARTS), in a file of its own.
// .gitattributes as git resolves it, for the hub and each estate repository.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapAttributes() {
  Alpine.data('mapAttributes', function () {
    const {
      useRef, tally, selRef, PROPS_VOCAB, mapStickGroup, mapToolbar, repoStrip,
    } = window.MapUi;

    // One repository's .gitattributes per ref, compiled for the Attributes tab.
    const attrCache = new Map();

    return {
      init() { this.partOpened('attributes', this); },

      tabReads() { return Promise.all([this.loadAttributes(), this.loadWorkDeclarations()]); },

      tabSources({ add }) {
        const repo = this.attrRepo || this.hub(), ref = this.attrData?.ref || (repo === this.hub() ? useRef() : selRef(repo, '.gitattributes'));
        for (const f of this.attrData?.at || ['.gitattributes']) add(f, 'Declarations', '', repo, ref);
        add(PROPS_VOCAB, 'Value definitions'); add('lib/kits/git-attributes.js', 'Resolver');
      },

      template: `
          <!-- ── Attributes: what .gitattributes gives each file ──────────────
               Every .gitattributes in the chosen repository's tree, resolved
               for each file as git resolves it (kits/git-attributes.js, held
               to git check-attr by node/test/git-attributes-kit.test.mjs). One
               block per attribute, its heading naming who defines it: git or
               GitHub, linked to their documentation, or docs/vocabularies.csv
               for the estate's own. A row per value, with its definition where
               the estate gives one and the files that carry it. A row opens to
               the lines that assign the value and its files. -->
          <section x-show="mapTab==='attributes'" class="min-w-0" data-map-attributes>
            ${mapToolbar(`<label class="input input-bordered input-sm text-base flex items-center gap-2 min-w-0 w-full shrink-0 sm:w-auto sm:shrink sm:flex-1 sm:max-w-sm" data-slot="frame:search">
                <i class="ph ph-magnifying-glass text-base-content/40"></i>
                <input type="search" data-find-input class="min-w-0 grow" placeholder="Files by path"
                       aria-label="Search files" x-model="attrQ" data-find-noun="file" :data-find-count="attrShown">
              </label>
              <span x-show="attrData">${tally('file', 'attrShown', 'attrData?.files.length')}</span>`,
              repoStrip('attrRepoItems', 'attrRepo || hub()', 'selectAttrRepo(r.key)'))}
            <div x-show="attrLoading && !attrData" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <p x-show="attrErr" class="text-sm text-error mb-3 break-words" role="status" x-text="attrErr"></p>
            <p x-show="attrData?.truncated" class="text-sm text-warning mb-3">The tree came back truncated, so some files are missing.</p>
            <p x-show="attrData && !attrData.at.length" class="text-base text-base-content/50 py-4">No .gitattributes in this repository.</p>
            <!-- data-pattern and data-part declare the attribute blocks a List
                 (data/ui-units/codebook.md, "Declaring a pattern in markup"). -->
            <div data-pattern="list" data-part="list">
            <template x-for="b in attrBlocks" :key="b.name">
              <div class="mb-8 min-w-0" :data-at="'attr-' + b.name">
                <h3 class="flex items-baseline gap-2 font-semibold pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                  <span class="font-mono" x-text="b.name"></span>
                  <span class="font-mono text-sm font-normal text-base-content/50 tabular-nums" x-text="b.n.toLocaleString()"></span>
                  <a x-show="b.builtIn" :href="b.builtIn?.doc" target="_blank" rel="noopener"
                     class="ml-auto text-sm font-normal text-base-content/60 hover:text-primary" x-text="'Defined by ' + b.builtIn?.by"></a>
                  <a x-show="!b.builtIn" x-blob="peek('${PROPS_VOCAB}')"
                     class="ml-auto text-sm font-normal text-base-content/60 hover:text-primary">Defined in docs/vocabularies.csv</a></h3>
                <template x-for="v in b.values" :key="v.key">
                  <div class="border-b border-base-200 min-w-0" :data-at="'attr-' + v.key">
                    <button type="button" @click="attrOpen = attrOpen === v.key ? '' : v.key" :aria-expanded="String(attrOpen === v.key)" data-part="item"
                            class="grid w-full grid-cols-[minmax(0,1fr)_auto] @3xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] gap-x-6 gap-y-1 py-3 text-left hover:bg-base-200/40">
                      <span class="flex items-baseline gap-2 min-w-0">
                        <i class="ph ph-caret-right text-sm text-base-content/40 transition-transform" :class="attrOpen === v.key && 'rotate-90'" aria-hidden="true"></i>
                        <span class="flex flex-col min-w-0">
                          <span class="font-medium" x-text="v.label"></span>
                          <span x-show="v.spelled !== v.label" class="font-mono text-sm text-base-content/50 break-all" x-text="v.spelled"></span></span></span>
                      <span class="font-mono tabular-nums text-base-content/70 @3xl:order-last" x-text="v.files.length.toLocaleString()"></span>
                      <span class="col-span-2 @3xl:col-span-1 text-base-content/75" :class="v.missing && 'text-warning'" x-text="v.missing ? 'No definition in docs/vocabularies.csv' : v.definition"></span>
                    </button>
                    <div x-show="attrOpen === v.key" class="pb-4 min-w-0">
                      <div class="flex flex-wrap gap-1.5 mb-3">
                        <template x-for="r in v.rules" :key="r.key">
                          <a :href="attrLineUrl(r)" target="_blank" rel="noopener" :data-title-tip="r.n.toLocaleString() + (r.n === 1 ? ' file' : ' files') + ' take it from this line'"
                             class="inline-flex items-center gap-1.5 rounded-md bg-base-200/60 hover:bg-base-300 px-2 py-0.5 font-mono text-sm min-w-0">
                            <i class="ph ph-github-logo shrink-0" aria-hidden="true"></i><span class="break-all" x-text="r.label"></span>
                            <span class="text-base-content/50 tabular-nums" x-text="r.n.toLocaleString()"></span></a>
                        </template>
                      </div>
                      <ul class="font-mono text-sm lg:columns-2 2xl:columns-3 gap-x-6">
                        <template x-for="f in v.files.slice(0, attrLimit)" :key="f">
                          <li class="break-all py-0.5"><a x-blob="attrPeek(f)" class="hover:text-primary" x-text="f"></a></li>
                        </template>
                      </ul>
                      <button x-show="v.files.length > attrLimit" type="button" class="btn btn-ghost btn-sm mt-2" @click="attrLimit += 500"
                              x-text="'Show ' + (v.files.length - attrLimit).toLocaleString() + ' more'"></button>
                    </div>
                  </div>
                </template>
              </div>
            </template>
            </div>
          </section>
      `,

      // ── Attributes ────────────────────────────────────────────────────────
      // One repository's tree and its .gitattributes, resolved once per load
      // into attribute -> value -> { files, rules }, so the search only filters.
      attrData: null,
      attrLoading: false,
      attrErr: '',
      attrRepo: '',
      attrQ: '',
      attrOpen: '',
      attrLimit: 200,
      _attrRun: 0,
      get attrRepoItems(){
        const hub = this.hub();
        return [hub, ...this.shownWorkSources.map(s => s.repo).filter(r => r && r !== hub)]
          .filter((r, i, a) => a.indexOf(r) === i)
          .map(repo => ({ key: repo, label: repo.split('/').pop(), n: null, title: repo }));
      },
      selectAttrRepo(repo){
        this.attrRepo = repo === this.hub() ? '' : repo;
        this.attrOpen = ''; this.attrLimit = 200;
        this.loadAttributes();
      },
      async loadAttributes(){
        this.loadPropsReg();
        const repo = this.attrRepo || this.hub();
        const ref = repo === this.hub() ? useRef() : selRef(repo, '.gitattributes');
        if (this.attrData?.repo === repo && this.attrData.ref === ref) return;
        const run = ++this._attrRun;
        this.attrData = null; this.attrLoading = true; this.attrErr = '';
        try {
          const { files, at, resolver, truncated } = await this.attrResolve(repo, ref);
          if (run !== this._attrRun) return;
          const word = window.GitAttributes.word, by = {};
          for (const f of files) for (const [name, a] of Object.entries(resolver.explain(f))) {
            const slot = ((by[name] ||= {})[word(a.value)] ||= { files: [], rules: {} });
            slot.files.push(f);
            const k = a.rule.dir + ':' + a.rule.line;
            (slot.rules[k] ||= { key: k, dir: a.rule.dir, line: a.rule.line, n: 0,
              label: (a.rule.dir ? a.rule.dir + '/' : '') + '.gitattributes:' + a.rule.line + ' ' + a.rule.pattern }).n++;
          }
          this.attrData = { repo, ref, files, at, by, truncated };
        } catch (e) {
          if (run === this._attrRun) this.attrErr = repo + ': ' + (e?.message || e);
        } finally { if (run === this._attrRun) this.attrLoading = false; }
      },
      // The tree's files, its .gitattributes, and their resolver, once per
      // repository and ref. A failed read is dropped so the next call retries.
      attrResolve(repo, ref){
        const key = repo + '@' + ref;
        if (!attrCache.has(key)) attrCache.set(key, (async () => {
          if (!window.GitAttributes) await window.gh.load('kits/git-attributes.js');
          const gh = new window.GH({ token: window.TOKEN, repo, ref });
          const tree = await gh.req('git/trees/' + encodeURIComponent(ref) + '?recursive=1');
          const files = (tree.tree || []).filter(e => e.type === 'blob').map(e => e.path);
          const at = files.filter(f => f === '.gitattributes' || f.endsWith('/.gitattributes'));
          const texts = await Promise.all(at.map(f => gh.get(f).then(r => r.text)));
          const dirOf = f => f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '';
          at.forEach((f, i) => window.SourcePeek?.seed(window.SourcePeek.addr(repo, ref, f), texts[i]));
          const resolver = window.GitAttributes.compile(Object.fromEntries(at.map((f, i) => [dirOf(f), texts[i]])));
          return { files, at, resolver, truncated: !!tree.truncated };
        })().catch(e => { attrCache.delete(key); throw e; }));
        return attrCache.get(key);
      },
      // Attributes and values in docs/vocabularies.csv's order, then any it
      // does not define, by name. An attribute git or GitHub acts on carries
      // the link to its documentation, and its values need no definition here.
      get attrBlocks(){
        const d = this.attrData;
        if (!d) return [];
        const q = this.attrQ.trim().toLowerCase();
        const vocab = (this.propsReg?.vocab || []).filter(x => x.registry === 'gitattributes');
        const rank = (list, k) => { const i = list.indexOf(k); return i < 0 ? list.length : i; };
        const props = [...new Set(vocab.map(v => v.property))];
        const builtIns = window.GitAttributes?.BUILT_IN || {};
        return Object.keys(d.by).sort((a, b) => rank(props, a) - rank(props, b) || a.localeCompare(b)).map(name => {
          const builtIn = builtIns[name] || null;
          const defined = vocab.filter(v => v.property === name), order = defined.map(v => v.value);
          const values = Object.entries(d.by[name]).sort(([a], [b]) => rank(order, a) - rank(order, b) || a.localeCompare(b))
            .map(([value, slot]) => {
              const g = defined.find(v => v.value === value);
              const spelled = value === 'set' ? name : value === 'unset' ? '-' + name : name + '=' + value;
              return { key: name + '=' + value, label: g?.label || spelled, spelled, definition: g?.gloss || '',
                       missing: !g && !builtIn,
                       files: q ? slot.files.filter(f => f.toLowerCase().includes(q)) : slot.files,
                       rules: Object.values(slot.rules).sort((x, y) => x.dir.localeCompare(y.dir) || x.line - y.line) };
            }).filter(v => !q || v.files.length);
          return { name, builtIn, values, n: values.reduce((n, v) => n + v.files.length, 0) };
        }).filter(b => b.values.length);
      },
      get attrShown(){
        const q = this.attrQ.trim().toLowerCase(), files = this.attrData?.files || [];
        return q ? files.filter(f => f.toLowerCase().includes(q)).length : files.length;
      },
      attrLineUrl(r){
        const d = this.attrData;
        return d ? window.RepoAddress?.github.blob(d.repo, d.ref, (r.dir ? r.dir + '/' : '') + '.gitattributes', r.line) || '' : '';
      },
      attrPeek(f){ return this.attrData ? window.SourcePeek?.addr(this.attrData.repo, this.attrData.ref, f) || null : null; },
    };
  });
}
if (window.Alpine?.data) registerMapAttributes();
else document.addEventListener('alpine:init', registerMapAttributes);
(window.__mapParts = window.__mapParts || {}).attributes = true;
