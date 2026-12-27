// map-attributes.js: the Map's Attributes tab (map.js, MAP_PARTS), in a file of its own.
// .gitattributes as git resolves it, for the hub and each estate repository.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapAttributes() {
  window.ViewDeclarations?.declare?.('map', { model: /* view-model */ {
    part: true,
    tabs: [
      {
        tab: 'attributes',
        shape: 'mixed',
        row: 'One value of one attribute that .gitattributes gives to files of the picked repository, with how many carry it; for the picked value, one .gitattributes line that assigns it, and under a line one file that takes it.',
        key: 'attribute=value for a value; the folder of the .gitattributes and the line number for a line; path for a file',
        sources: [
          { source: 'GET /repos/{owner}/{repo}/git/trees/{ref}?recursive=1', kind: 'endpoint', role: 'base', note: 'the files, and which .gitattributes there are; the hub until another repository is picked' },
          { source: '{owner}/{repo}:{folder}/.gitattributes', kind: 'file', role: 'base', note: 'every one in the tree: the values and the lines that give them' },
          { source: 'mehrlander/web-tools:docs/vocabularies.csv', kind: 'file', role: 'joined', on: 'property and value, in rows whose registry is gitattributes', note: 'the label, definition and order' },
          { source: 'mehrlander/web-tools:docs/commit-rules.csv', kind: 'file', role: 'joined', on: 'file path, in a rule\'s outputs', note: 'the command that rebuilds a file; the hub only' },
        ],
      },
    ],
  } /* /view-model */ });
  Alpine.data('mapAttributes', function () {
    const {
      tally, selRef, PROPS_VOCAB, mapStickGroup, mapToolbar, repoStrip, mapChip, mapChipOn, mapChipOff, openDetail, closeDetail,
    } = window.MapUi;

    // The commit rules, whose outputs are the hub's regenerated files.
    const RULES = 'docs/commit-rules.csv';

    return {
      openDetail, closeDetail,
      tabReads() { return Promise.all([this.loadAttributes(), this.loadWorkDeclarations()]); },

      tabSources({ add }) {
        const repo = this.attrRepo || this.hub(), ref = this.attrData?.ref || selRef(repo, repo === this.hub() ? '' : '.gitattributes');
        for (const f of this.attrData?.at || ['.gitattributes']) add(f, 'Declarations', '', repo, ref);
        add(PROPS_VOCAB, 'Value definitions'); if (repo === this.hub()) add(RULES, 'Rebuild commands'); add('lib/kits/git-attributes.js', 'Resolver');
      },

      template: `
          <!-- ── Attributes: what .gitattributes gives each file ──────────────
               Every .gitattributes in the chosen repository's tree, resolved
               for each file as git resolves it (kits/git-attributes.js, held
               to git check-attr by node/test/git-attributes-kit.test.mjs). One
               block per attribute, its heading naming who defines it: git or
               GitHub, linked to their documentation, or docs/vocabularies.csv
               for the estate's own. A row per value, with its definition where
               the estate gives one and the files that carry it. A picked row's
               detail lists its files under the line that assigns each, beside
               the values where the pane is wide and in their place, with a
               Back control, where it is not. -->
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
            <p x-show="propsErr" class="text-sm text-error mb-3 break-words" role="status" x-text="propsErr"></p>
            <p x-show="attrData?.truncated" class="text-sm text-warning mb-3">The tree came back truncated, so some files are missing.</p>
            <p x-show="attrData && !attrData.at.length" class="text-base text-base-content/50 py-4">No .gitattributes in this repository.</p>
            <!-- data-pattern and data-part declare the attribute blocks a List
                 (data/ui-units/codebook.md, "Declaring a pattern in markup"). -->
            <div class="grid gap-x-8 items-start @4xl:grid-cols-[minmax(20rem,2fr)_minmax(0,3fr)]">
            <div data-pattern="list" data-part="list" class="min-w-0" :class="attrOpen && '@max-4xl:hidden'">
            <template x-for="b in attrBlocks" :key="b.name">
              <div class="mb-8 min-w-0" :data-at="'attr-' + b.name">
                <h3 class="flex items-baseline gap-2 font-semibold pb-1 ${mapStickGroup}" data-part="group" data-map-sticky="group">
                  <span class="font-mono" x-text="b.name"></span>
                  <span x-show="b.n !== attrShown" class="font-mono text-sm font-normal text-base-content/50 tabular-nums" x-text="b.n.toLocaleString()"></span>
                  <a x-show="b.builtIn" :href="b.builtIn?.doc" target="_blank" rel="noopener" :aria-label="'Defined by ' + b.builtIn?.by"
                     class="ml-auto inline-flex items-center gap-1 text-sm font-normal text-base-content/60 hover:text-primary"><i class="ph ph-arrow-square-out" aria-hidden="true"></i><span x-text="b.builtIn?.by"></span></a>
                  <a x-show="!b.builtIn" x-blob="peek('${PROPS_VOCAB}')" aria-label="Defined in ${PROPS_VOCAB}"
                     class="ml-auto inline-flex items-center gap-1 text-sm font-normal text-base-content/60 hover:text-primary cursor-pointer"><i class="ph ph-arrow-square-out" aria-hidden="true"></i>${PROPS_VOCAB.split('/').pop()}</a></h3>
                <template x-for="v in b.values" :key="v.key">
                  <div class="border-b border-base-200 min-w-0" :data-at="'attr-' + v.key">
                    <button type="button" @click="attrOpen = v.key; attrWith = ''; attrLimit = 200; openDetail($el)" :aria-pressed="String(attrPick?.key === v.key)" data-part="item"
                            class="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-0.5 px-2 py-2.5 text-left cursor-pointer hover:bg-base-200/40" :class="attrPick?.key === v.key && '@4xl:bg-primary/10'">
                      <span class="flex flex-col min-w-0">
                        <span class="font-medium" x-text="v.label"></span>
                        <span x-show="!v.says" class="font-mono text-sm text-base-content/50 break-all" x-text="v.spelled"></span></span>
                      <span class="font-mono tabular-nums" :class="v.files.length === attrShown ? 'text-base-content/40' : 'text-base-content'" x-text="v.files.length === attrShown ? 'every file' : (v.rest ? 'every other file ' : '') + v.files.length.toLocaleString()"></span>
                      <span class="col-span-2" :class="v.missing ? 'text-warning' : 'text-base-content/75'" x-text="v.missing ? 'No definition in docs/vocabularies.csv' : attrBrief(v.definition)"></span>
                    </button>
                    <!-- The program a built-in attribute's value names. -->
                    <a x-show="v.program" x-blob="v.program ? peek(v.program) : null" class="mb-2 ml-2 inline-flex items-center gap-1 font-mono text-sm text-base-content/60 hover:text-primary cursor-pointer break-all"><i class="ph ph-arrow-square-out" aria-hidden="true"></i><span x-text="v.program"></span></a>
                  </div>
                </template>
              </div>
            </template>
            </div>
            <template x-if="attrPick">
              <div class="min-w-0 @4xl:sticky @4xl:top-2 @4xl:max-h-[calc(100dvh-12rem)] @4xl:overflow-y-auto" :class="!attrOpen && '@max-4xl:hidden'" data-part="detail" data-at="attr-detail">
                <div class="flex items-center gap-2 pb-2 border-b border-base-300 min-w-0">
                  <button type="button" class="btn btn-ghost btn-sm @4xl:hidden" @click="attrOpen = ''; closeDetail($el)"><i class="ph ph-arrow-left text-base" aria-hidden="true"></i>Back</button>
                  <span class="text-lg font-semibold min-w-0 truncate" x-text="attrPick.label"></span>
                  <span class="ml-auto shrink-0 tabular-nums text-sm text-base-content/60" x-text="window.plural(attrPick.count, 'file')"></span>
                </div>
                <p x-show="attrBrief(attrPick.definition) !== attrPick.definition" class="py-2 text-base-content/75" x-text="attrPick.definition"></p>
                <!-- The other values some of these files carry and some do not,
                     each with both counts, to list either part. -->
                <div x-show="attrPick.shared.length" class="flex items-center gap-1.5 py-2 overflow-x-auto whitespace-nowrap" data-at="attr-shared">
                  <template x-for="o in attrPick.shared" :key="o.k">
                    <button type="button" class="${mapChip} cursor-pointer" :aria-pressed="String(attrWith === o.k)" @click="attrWith = attrWith === o.k ? '' : o.k" :class="attrWith === o.k ? '${mapChipOn}' : '${mapChipOff}'">
                      <span class="font-mono" x-text="o.label"></span><span class="tabular-nums opacity-70" x-text="o.n.toLocaleString()"></span></button>
                  </template>
                </div>
                <!-- Each line of .gitattributes over the files that take the value
                     from it; a line naming one file is that file's row. -->
                <ul class="font-mono text-sm">
                  <template x-for="g in attrPick.rules" :key="g.key">
                    <li class="py-0.5 min-w-0">
                      <div class="flex flex-wrap items-baseline min-w-0">
                       <span class="flex items-baseline gap-2 min-w-0 max-w-full">
                        <a :href="attrLineUrl(g)" target="_blank" rel="noopener" class="shrink-0 w-12 text-right tabular-nums text-base-content/50 hover:text-primary" :data-title-tip="(g.dir ? g.dir + '/' : '') + '.gitattributes, line ' + g.line" x-text="':' + g.line"></a>
                        <a x-show="g.sole" x-blob="g.sole ? attrPeek(g.sole) : null" class="min-w-0 break-all hover:text-primary cursor-pointer" x-text="g.sole"></a>
                        <span x-show="!g.sole" class="min-w-0 break-all font-semibold" x-text="g.pattern"></span>
                        <span x-show="!g.sole" class="text-base-content/50 tabular-nums" x-text="g.n.toLocaleString()"></span>
                       </span>
                       <!-- Under the path on a phone, and wherever the two do not fit one line. -->
                       <span x-show="g.command" class="pl-14 max-sm:w-full sm:ml-auto text-base-content/50" x-text="g.command"></span>
                      </div>
                      <template x-if="!g.sole">
                        <ul class="pl-14 lg:columns-2 gap-x-6">
                          <template x-for="f in g.files" :key="f"><li class="break-all py-0.5"><a x-blob="attrPeek(f)" class="hover:text-primary cursor-pointer" x-text="f"></a></li></template>
                        </ul>
                      </template>
                    </li>
                  </template>
                </ul>
                <button x-show="attrPick.count > attrLimit" type="button" class="btn btn-ghost btn-sm mt-2" @click="attrLimit += 500"
                        x-text="'Show ' + Math.min(500, attrPick.count - attrLimit).toLocaleString() + ' more'"></button>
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
      attrWith: '',   // a value the picked files are narrowed by: '+key' has it, '-key' lacks it
      attrLimit: 200,
      get attrRepoItems(){
        const hub = this.hub();
        return [hub, ...this.shownWorkSources.map(s => s.repo).filter(r => r && r !== hub)]
          .filter((r, i, a) => a.indexOf(r) === i)
          .map(repo => ({ key: repo, label: repo.split('/').pop(), n: null, title: repo }));
      },
      selectAttrRepo(repo){
        this.attrRepo = repo === this.hub() ? '' : repo;
        this.attrOpen = ''; this.attrWith = ''; this.attrLimit = 200; this.attrData = null;
        this.tapJob('.gitattributes of ' + repo, () => this.loadAttributes());
      },
      loadAttributes(){
        const repo = this.attrRepo || this.hub(), ref = selRef(repo, repo === this.hub() ? '' : '.gitattributes');
        return Promise.all([this.loadPropsReg(), this.readPick('attrData', 'attr', '.gitattributes of ' + repo, repo + '@' + ref, () => this.attrRead(repo, ref))]);
      },
      // The tree's files, its .gitattributes, and what they give each file.
      async attrRead(repo, ref){
        if (!window.GitAttributes) await window.gh.load('kits/git-attributes.js');
        const gh = new window.GH({ token: window.TOKEN, repo, ref });
        const tree = await gh.req('git/trees/' + encodeURIComponent(ref) + '?recursive=1');
        const files = (tree.tree || []).filter(e => e.type === 'blob').map(e => e.path);
        const at = files.filter(f => f === '.gitattributes' || f.endsWith('/.gitattributes'));
        const texts = await Promise.all(at.map(f => gh.get(f).then(r => r.text)));
        at.forEach((f, i) => window.SourcePeek?.seed(window.SourcePeek.addr(repo, ref, f), texts[i]));
        const dirOf = f => f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '';
        const { word, compile } = window.GitAttributes, by = {};
        const resolver = compile(Object.fromEntries(at.map((f, i) => [dirOf(f), texts[i]])));
        for (const f of files) for (const [name, a] of Object.entries(resolver.explain(f))) {
          const slot = ((by[name] ||= {})[word(a.value)] ||= { files: [], rules: {}, ruleOf: {} });
          slot.files.push(f);
          const k = a.rule.dir + ':' + a.rule.line;
          slot.ruleOf[f] = k;
          slot.rules[k] ||= { key: k, dir: a.rule.dir, line: a.rule.line, pattern: a.rule.pattern };
        }
        // What rebuilds each regenerated file: the hub's own commit rules.
        const rules = repo !== this.hub() || !by.edit?.regenerated ? [] : await gh.get(RULES).then(r => window.Csv.rows(r.text),
          e => { this.noteOf(e, 'The commands that rebuild a file are left out', ''); return []; });
        const writes = Object.fromEntries(rules.flatMap(r => window.Csv.list(r.outputs).map(o => [o, r.command])));
        return { repo, ref, files, at, by, writes, truncated: !!tree.truncated };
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
              const label = g?.label || spelled, definition = g?.gloss || '';
              return { key: name + '=' + value, label, spelled, definition,
                       // The label already spells the value under the attribute's heading.
                       says: spelled === label || label.toLowerCase().replace(/ /g, '-') === value,
                       // Given by a lone star, so what no other line names.
                       rest: Object.values(slot.rules).some(r => r.pattern === '*' && !r.dir),
                       program: builtIn ? (definition.match(/\b[\w.-]+(?:\/[\w.-]+)+\.\w+/) || [''])[0] : '',
                       missing: !!this.propsReg && !g && !builtIn,
                       files: q ? slot.files.filter(f => f.toLowerCase().includes(q)) : slot.files,
                       slot };
            }).filter(v => !q || v.files.length);
          // git's and GitHub's attributes have no order of their own here, so
          // the values fewest files carry, the exceptions, come first.
          // The estate's keep theirs, with the remainder after the exceptions.
          values.sort((a, b) => builtIn ? a.files.length - b.files.length : a.rest - b.rest);
          return { name, builtIn, values, n: values.reduce((n, v) => n + v.files.length, 0) };
        }).filter(b => b.values.length);
      },
      // A definition's first statement; the detail holds the rest of one that
      // goes on after a colon.
      attrBrief(d){ const i = String(d || '').indexOf(': '); return i > 0 ? d.slice(0, i) + '.' : d; },
      // The picked value, or until one is picked the first attribute's value
      // fewest files carry, which a wide pane shows beside the list and a
      // narrow one does not: its files under the line that decides each, and the
      // values that divide them, those some of the files carry and some lack.
      get attrPick(){
        const blocks = this.attrBlocks;
        const v = blocks.flatMap(b => b.values).find(x => x.key === this.attrOpen)
          || [...(blocks[0]?.values || [])].sort((a, b) => a.files.length - b.files.length)[0];
        if (!v) return null;
        const shared = blocks.filter(b => !b.values.includes(v)).flatMap(b => b.values).flatMap(o => {
          const set = new Set(o.files), n = v.files.filter(f => set.has(f)).length;
          return n && n < v.files.length && o.files.length < this.attrShown ? [{ k: '+' + o.key, label: o.spelled, n, set, has: true },
            { k: '-' + o.key, label: 'not ' + o.spelled, n: v.files.length - n, set, has: false }] : [];
        });
        const w = shared.find(o => o.k === this.attrWith);
        const files = w ? v.files.filter(f => w.set.has(f) === w.has) : v.files;
        const by = new Map();
        for (const f of files.slice(0, this.attrLimit)) { const k = v.slot.ruleOf[f]; if (!by.has(k)) by.set(k, []); by.get(k).push(f); }
        const total = {};
        for (const f of files) total[v.slot.ruleOf[f]] = (total[v.slot.ruleOf[f]] || 0) + 1;
        const rules = [...by].map(([k, fs]) => { const r = v.slot.rules[k];
          return { ...r, n: total[k], files: fs, command: v.key === 'edit=regenerated' ? this.attrData.writes[((r.dir ? r.dir + '/' : '') + r.pattern).replace(/\/\*\*$/, '')] || '' : '', sole: fs.length === 1 && fs[0] === (r.dir ? r.dir + '/' : '') + r.pattern.replace(/^\//, '') ? fs[0] : '' };
        }).sort((x, y) => x.dir.localeCompare(y.dir) || x.line - y.line);
        return { key: v.key, label: v.label, definition: v.definition, count: files.length, shared, rules };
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
