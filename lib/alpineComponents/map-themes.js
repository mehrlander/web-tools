// map-themes.js: Themes, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// Prose repeated across files, word for word (docs/themes.csv) or in similar
// wording (data/doc-overlap/), as ribbons, bars or dots.
//
// Mounted by the Map the first time the tab is shown, inside the Map's own
// scope, so a name this file does not define is the Map's: mapTab, hub(),
// hasToken() and the rest. What the Map asks of it is in map.js, MAP_PARTS.
// It runs on a page that booted the hub (lib/entry.js), whose theme
// registration makes daisyUI's colours resolve in any utility family here.
function registerMapThemes() {
  Alpine.data('mapThemes', function () {
    const {
      useRef, THEMES_GRAPH, esc, tally, mapToolbar, treeOpener, segBars, swatch,
    } = window.MapUi;

    // Similar wording: passage embeddings beside the shingle graph, written by
    // python/doc-overlap.py (by hand; it needs a model the hook does not have).
    // Offsets only, in UTF-16 units: the passage text is sliced from the file
    // itself, and a file whose hash moved says so instead of showing a stale cut.
    const OVERLAP_DOCS = 'data/doc-overlap/docs.csv';
    const OVERLAP_MATCHES = 'data/doc-overlap/matches.csv';

    // ── Themes' card text ─────────────────────────────────────────────────
    // A file is read once per ref and path; its word positions once per read.
    // Both sit outside Alpine's reactivity, since nothing on screen watches
    // them and they can be whole documents. The swiper and its deck are kept
    // by their root element for the same reason.
    const THEME_FILES = new Map(), THEME_SWIPER = new WeakMap(), THEME_DECK = new WeakMap();
    // A match at this cosine or above is the same text, which a run already
    // shows, so a card leaves it out (≥20 identical words always make runs).
    const THEME_SAME = 0.995;
    // The mark of a repeat to review first, on a row and on a run (themeReview).
    const THEME_REVIEW_TIP = 'To review: the shared text states a rule, and every file carrying it leaves this repo (skills/ or docs/portable.csv)';
    const THEME_REVIEW_MARK = `<span class="inline-flex items-center gap-1 text-primary" data-title-tip="${THEME_REVIEW_TIP}"><i class="ph ph-gavel"></i>to review</span>`;
    // A name that says nothing alone: a SKILL.md is its skill's folder.
    const THEME_GENERIC = /^(SKILL|README|PROMPT|IMPORT|index)\.md$/;
    // Words as the scan counted them (python/duplicated-claims.py: [a-z0-9']+
    // over lowercased text), each with its place in the file.
    const themeTokens = (text) => {
      const out = [], re = /[a-z0-9']+/g, low = text.toLowerCase();
      let m;
      while ((m = re.exec(low))) out.push([m.index, m.index + m[0].length, m[0]]);
      return out;
    };
    // Where a run sits in a file: its words in order, or, where the scan
    // dropped a table or a fence from inside it, its first and last eight.
    const themeLocate = (rec, quote) => {
      const T = rec.toks ||= themeTokens(rec.text), want = quote.split(' ');
      const seq = (ws, from = 0) => {
        for (let i = from; i + ws.length <= T.length; i++) {
          if (T[i][2] !== ws[0]) continue;
          let k = 1;
          while (k < ws.length && T[i + k][2] === ws[k]) k++;
          if (k === ws.length) return i;
        }
        return -1;
      };
      const i = seq(want);
      if (i >= 0) return [T[i][0], T[i + want.length - 1][1]];
      const n = Math.min(8, want.length), a = seq(want.slice(0, n));
      if (a < 0) return null;
      const b = seq(want.slice(-n), a);
      return b >= 0 && b - a < want.length * 3 ? [T[a][0], T[b + n - 1][1]] : null;
    };
    // A passage's runs in one file as excerpts, each run marked: runs closer
    // than a few hundred characters share an excerpt, so no context shows
    // twice, and an excerpt reaches out to its paragraph, at most 200
    // characters each side.
    const themeExcerpts = (text, spans) => {
      const groups = [];
      for (const sp of spans.filter(Boolean).sort((x, y) => x[0] - y[0])) {
        const g = groups[groups.length - 1];
        if (g && sp[0] - g[g.length - 1][1] < 400) g.push(sp); else groups.push([sp]);
      }
      return groups.map(g => {
        const s0 = g[0][0], e0 = g[g.length - 1][1];
        let a = text.lastIndexOf('\n\n', s0); a = a < 0 ? 0 : a + 2;
        let b = text.indexOf('\n\n', e0); b = b < 0 ? text.length : b;
        const cutA = s0 - a > 200, cutB = b - e0 > 200;
        if (cutA) a = text.indexOf(' ', s0 - 200) + 1;
        if (cutB) b = text.lastIndexOf(' ', e0 + 200);
        let html = cutA ? '…' : '', pos = a;
        for (const [x, y] of g) {
          if (x < pos) continue;
          html += esc(text.slice(pos, x)) + '<mark class="rounded-sm bg-primary/10 text-base-content">' + esc(text.slice(x, y)) + '</mark>';
          pos = y;
        }
        return html + esc(text.slice(pos, b)) + (cutB ? '…' : '');
      });
    };
    // Markdown wraps a paragraph across lines; the card reads it as one, and
    // keeps the breaks before a list item, a heading or a table row.
    const themeUnwrap = html => html.replace(/\n(?!\n)(?![ \t]*([-*+] |\d+\. |#|\|))/g, ' ').replace(/[ \t]{2,}/g, ' ');
    // Whether a span of a file overlaps a run placed in it (themeLayout).
    const themeCovered = (L, f, s, e) => L.runs.some(x => x.at[f] && x.at[f][0] < e && s < x.at[f][1]);

    // ── Themes' map ───────────────────────────────────────────────────────
    // Where a repeat sits in each of its files, in three views a card switches
    // between (themeView), every card at once. Ribbons and Bars give each file
    // a bar as long as the file against the longest, its runs in the accent
    // and its similar passages in grey; Ribbons join a repeat's place in one
    // file to its place in the next. Dot plot gives a pair of files that
    // share a repeat a square, one file across and the other down, so a repeat
    // that kept its place lies on the diagonal and one that moved lies off it.
    // A group draws a square for each file after the first, against the first
    // file it shares a repeat with, so five files make four squares, not ten.
    // A file is named by its number in the card's file list, so a long name
    // never shares a line with its bar.
    const THEME_VIEWS = [{ k: 'ribbons', n: 'Ribbons', i: 'ph-flow-arrow' }, { k: 'bars', n: 'Bars', i: 'ph-chart-bar-horizontal' },
      { k: 'dots', n: 'Dot plot', i: 'ph-chart-scatter' }];
    const THEME_VIEW_KEY = 'wt:map:themes:view';
    // The switch's segments, chosen and not, as lensSwitch draws them.
    const THEME_VIEW_ON = 'bg-primary/10 text-primary', THEME_VIEW_OFF = 'bg-base-100 text-base-content/60 hover:text-base-content';
    const themeKey = i => `<span class="inline-flex size-5 flex-none items-center justify-center rounded-full bg-base-200 text-xs font-medium tabular-nums text-base-content/70">${i + 1}</span>`;
    const themeBars = (L, ribbons) => {
      const max = Math.max(...L.files.map(f => L.len[f])), barH = 20, gap = ribbons ? 28 : 8;
      const H = L.files.length * barH + (L.files.length - 1) * gap;
      const X = x => Math.round(10000 * x / max) / 10, Y = i => i * (barH + gap);
      // A span as drawn: never narrower than half a percent of the bar, so a
      // short run stays visible and its ribbon is as wide as its mark.
      const span = sp => { const a = X(sp[0]); return [a, Math.max(Math.round(10 * (a + 5)) / 10, X(sp[1]))]; };
      const marks = (list, f, y, cls) => list.filter(s => s.at[f]).map(s => { const [a, b] = span(s.at[f]);
        return `<rect x="${a}" y="${y}" width="${Math.round(10 * (b - a)) / 10}" height="${barH}" class="${cls}"/>`; }).join('');
      const band = (p, q, y1, y2, cls) => { const [a0, a1] = span(p), [b0, b1] = span(q);
        return `<polygon points="${a0},${y1} ${a1},${y1} ${b1},${y2} ${b0},${y2}" class="${cls}"/>`; };
      let svg = '';
      L.files.forEach((f, i) => {
        svg += `<rect x="0" y="${Y(i)}" width="${X(L.len[f])}" height="${barH}" class="fill-[var(--color-base-200)]"/>`
          + marks(L.sims, f, Y(i), 'fill-[var(--color-base-content)]/30') + marks(L.runs, f, Y(i), 'fill-[var(--color-primary)]/70');
        const g = L.files[i + 1];
        if (ribbons && g) for (const [list, cls] of [[L.sims, 'fill-[var(--color-base-content)]/15'], [L.runs, 'fill-[var(--color-primary)]/30']])
          for (const s of list) if (s.at[f] && s.at[g]) svg += band(s.at[f], s.at[g], Y(i) + barH, Y(i + 1), cls);
      });
      return `<div class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2">
          <div class="flex flex-col ${ribbons ? 'gap-y-7' : 'gap-y-2'}">${L.files.map((f, i) => themeKey(i)).join('')}</div>
          <svg viewBox="0 0 1000 ${H}" preserveAspectRatio="none" height="${H}" class="w-full" aria-hidden="true">${svg}</svg></div>`;
    };
    const themeDots = L => {
      const plots = [], both = (list, a, b) => list.filter(s => s.at[a] && s.at[b]);
      L.files.forEach((b, k) => {
        const i = L.files.findIndex((a, h) => h < k && (both(L.runs, a, b).length || both(L.sims, a, b).length));
        if (i < 0) return;
        const a = L.files[i];
        const seg = (s, cls) => `<line x1="${1000 * s.at[a][0] / L.len[a]}" y1="${1000 * s.at[b][0] / L.len[b]}" x2="${1000 * s.at[a][1] / L.len[a]}" y2="${1000 * s.at[b][1] / L.len[b]}"`
          + ` class="${cls}" stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
        plots.push(`<figure class="grid grid-cols-[auto_10rem] grid-rows-[auto_10rem] gap-1">
            <span></span><span class="flex items-center gap-1 text-base-content/50">${themeKey(i)}<i class="ph ph-arrow-right" aria-hidden="true"></i></span>
            <span class="flex flex-col items-center gap-1 text-base-content/50">${themeKey(k)}<i class="ph ph-arrow-down" aria-hidden="true"></i></span>
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" class="size-40" aria-hidden="true"><rect x="0" y="0" width="1000" height="1000" class="fill-[var(--color-base-200)]"/>`
          + `<line x1="0" y1="0" x2="1000" y2="1000" class="stroke-[var(--color-base-content)]/15" stroke-width="1" vector-effect="non-scaling-stroke"/>`
          + both(L.sims, a, b).map(s => seg(s, 'stroke-[var(--color-base-content)]/40')).join('') + both(L.runs, a, b).map(s => seg(s, 'stroke-[var(--color-primary)]')).join('') + '</svg></figure>');
      });
      return `<div class="flex flex-wrap gap-4">${plots.join('')}</div>`;
    };

    return {
      init() { this.partOpened('themes', this); },
      tabAbout() {
        return { notes: [this.themeGraph && `${this.themeGraph.scanned} Markdown files, runs of ${this.themeGraph.shingle} identical words; similar wording from cosine ${this.overlapCut}, passages of ${this.overlapShortWords} words or more.`] };
      },

      tabReads() { return Promise.all([this.loadThemes(), this.loadOverlap()]); },

      tabSources({ add }) {
        add(THEMES_GRAPH, 'Measurement'); add('python/duplicated-claims.py', 'Builder');
        add(OVERLAP_DOCS, 'Similar wording'); add(OVERLAP_MATCHES, 'Similar wording');
      },

      template: `
          <!-- ── Themes: what the estate says twice ───────────────────────── -->
          <!-- A list over a strip (html-style rule 11) since 2026-10-22. That
               morning it became one list of cards, where there had been six
               lenses: four drew one graph, docs/themes.csv, which by then was
               small separate groups, and Owners read a curated registry
               retired the same day. Similar wording, the other measurement
               (passage embeddings), then sat folded under the list with a
               slider and a toggle of its own, which the owner found poor UI.

               Now both measures share one flat list, a mark per row: = for a
               group of files sharing runs of ten identical words, ≈ for a pair
               similar only in wording. A card per row in the strip carries
               the runs as the file's own text with the run marked, then the
               similar passages the runs do not already show: for the pairs
               that also share runs, about three in four similar matches were
               the run again (183 of 238, measured 2026-10-22). The embedding
               measure keeps its own fixed cut; a cosine nominates two passages
               for reading and cannot say they agree.

               THE THRESHOLD IS THE FIRST CONTROL because a group is what it
               makes. No sentence conveys that; dragging it does. -->
          <section x-show="mapTab==='themes'">
            <!-- x-if, not x-show: an <input type=range> created while :max is
                 still 1 has its DOM value clamped by the browser, and x-model
                 then writes the clamp back, so the thumb and the readout part
                 company for the life of the page. Create it once the graph is
                 in hand and it is born with the right range. -->
            ${mapToolbar(`${tally('group', 'themeTally.groups')}${tally('similar', 'themeTally.pairs')}
                  <span x-show="themeTally.review" class="inline-flex items-baseline gap-1.5 text-sm text-base-content/60 tabular-nums" data-tally="review"
                        data-title-tip="${THEME_REVIEW_TIP}"><i class="ph ph-gavel text-lg self-center text-primary" aria-hidden="true"></i><span class="text-base font-medium text-base-content" x-text="themeTally.review"></span><span class="max-sm:sr-only">to review</span></span>
                  <template x-if="themeGraph">
                    <div class="flex items-center gap-3 min-w-0 grow" data-at="theme-dial">
                      <span class="text-base text-base-content/50 shrink-0 tabular-nums">
                        <span class="text-base-content font-semibold" x-text="themeTh"></span>+ shared
                      </span>
                      <input type="range" class="range range-xs range-primary w-full min-w-0 grow" data-slot="frame:dial"
                             min="3" :max="themeMaxW" step="1" x-model.number="themeTh"
                             aria-label="minimum shared word-windows for files to group"/>
                    </div>
                  </template>`)}
            <div data-at="diagram-map-themes-folders">${treeOpener('map-themes-folders', 'themeFoldersHtml', 'themeFoldersTap')}</div>

            <div x-show="themesLoading" class="flex justify-center py-10">
              <span class="loading loading-dots loading-md opacity-30"></span>
            </div>
            <div x-show="themesErr || overlapErr" class="text-base text-error font-mono" x-text="themesErr || overlapErr"></div>

            <!-- The list and the strip: linkedSwiper (kits/linked-swiper.js)
                 lays them out, beside each other in a wide pane and the list
                 over the strip in a narrow one, and moves each with the other.
                 Its height is what the Map pane has left below the toolbar
                 (themeFit), so the list and the card scroll inside themselves
                 and the pane does not. A label row heads each measure; it has
                 no data-row, so the kit passes over it. -->
            <div x-show="themeGraph && themeRows.length" data-themes-root data-pattern="linked-swiper" data-at="theme-strip"
                 x-effect="mapTab === 'themes' && themeRows.length && $nextTick(() => themeMount($el))">
              <div data-themes-list role="listbox" aria-label="Repeated prose" data-slot="list" data-part="list">
                <template x-for="it in themeItems" :key="it.id">
                  <div :data-row="it.label ? null : it.id" :data-part="it.label ? null : 'item'" :role="it.label ? null : 'option'" :tabindex="it.label ? null : (it.id === themeSel ? 0 : -1)"
                       :aria-selected="it.label ? null : String(it.id === themeSel)"
                       :data-title-tip="it.label ? null : it.files.join(' · ')"
                       :class="it.label ? 'sticky top-0 z-10 flex items-center gap-1.5 bg-base-200 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-base-content/60'
                                        : 'flex cursor-pointer items-center gap-2 border-b border-base-200 px-2.5 py-2 hover:bg-base-200 aria-selected:bg-primary/10'">
                    <i class="ph shrink-0" :class="[(it.kind || it.label) === 'g' ? 'ph-equals' : 'ph-approximate-equals', !it.label && 'text-base-content/40']"></i>
                    <span x-show="it.label" x-text="it.label === 'g' ? 'Identical runs' : 'Similar wording'"></span>
                    <span x-show="!it.label" class="min-w-0 flex-1 truncate text-base" x-text="it.label ? '' : themeName(it)"></span>
                    <span x-show="!it.label && it.files.length > 2" class="flex-none text-sm text-base-content/40 tabular-nums" x-text="it.label ? '' : it.files.length + ' files'"></span>
                    <i x-show="!it.label && it.review" class="ph ph-gavel flex-none text-primary" aria-label="to review"></i>
                    <span x-show="!it.label" class="flex-none font-mono text-sm tabular-nums text-base-content/50" x-text="it.label ? '' : it.kind === 'g' ? it.w : '≈' + it.n"></span>
                  </div>
                </template>
              </div>
              <div data-themes-card data-part="detail"></div>
            </div>
            <div x-show="themeGraph && !themesLoading && !themeRows.length" class="text-base text-base-content/40 py-10 text-center">
              nothing shares that much
            </div>
          </section>
      `,

      // The Themes half: a derived graph beside the curated registry, on one
      // tab because they answer the same question from opposite ends. The
      // registry knows why a repetition exists; the graph knows every
      // repetition. Neither is complete without the other and only one of
      // them can be.
      themeGraph: null,
      themesLoading: false,
      themesErr: '',
      // The threshold is state, not a constant, because which groups exist
      // is a function of it. Twelve is about a paragraph in common.
      themeTh: 12,

      // ── Themes ────────────────────────────────────────────────────────────
      // docs/themes.json is a measurement, not a registry: no rule decides
      // membership, the shingle pass does. So it carries no registry chip, the
      async loadThemes(){
        if (this.themeGraph || this.themesLoading) return;
        this.themesLoading = true;
        this.themesErr = '';
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const raw = await gh.get(THEMES_GRAPH).then(r => r.text);
          window.SourcePeek?.seed(this.peek(THEMES_GRAPH), raw);
          const rows = window.Csv.rows(raw);
          if (!rows.length) throw new Error('no edges');
          const g = {
            shingle: +rows[0].shingle, scanned: +rows[0].scanned,
            edges: rows.map(r => ({ a: r.a, b: r.b, w: +r.w,
                                    rule: r.rule === 'true',
                                    quoted: window.Csv.list(r.quoted) })),
          };
          g.nodes = [...new Set(g.edges.flatMap(e => [e.a, e.b]))].sort();
          this.themeGraph = g;
        } catch (e) {
          this.themesErr = 'Theme graph load failed: ' + (e?.message || e);
        } finally { this.themesLoading = false; }
      },

      // ── Similar wording ──────────────────────────────────────────────────
      overlap: null,
      overlapErr: '',
      // Set from the 2026-09-29 gold set and scored on held-out pairs whose
      // passages are both 20+ words (gold-set/2026-09-29-held-out-scorecard.md): from
      // 0.78 about 86% of pairs are worth reading or could be consolidated and
      // 9% are unrelated, and from 0.85 about nine in ten restate. The first
      // sample had promised 1% unrelated; tuning and scoring on one set
      // flattered it. Passages under 20 words were the larger error (44% of
      // such pairs unrelated), so they are left out rather than dropped from
      // the data. Fixed since 2026-10-22, when the measure's own slider and
      // toggle went with the folded section that carried them.
      overlapCut: 0.78,
      overlapShortWords: 20,
      overlapShort: false,
      async loadOverlap(){
        if (this.overlap || this._overlapLoading) return;
        this._overlapLoading = true;
        try {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const [docs, rows] = await Promise.all([OVERLAP_DOCS, OVERLAP_MATCHES]
            .map(f => gh.get(f).then(r => window.Csv.rows(r.text))));
          this.overlap = {
            docs: Object.fromEntries(docs.map(d => [d.path, { sha: d.sha, words: +d.prose_words, shingles: +d.shingles }])),
            rows: rows.map(r => ({ ...r, start: +r.start, end: +r.end, line: +r.line, words: +r.words,
                                   target_start: +r.target_start, target_end: +r.target_end,
                                   target_line: +r.target_line, target_words: +r.target_words, cosine: +r.cosine })),
          };
          if (!this.themeGraph) this.loadThemes();
        } catch (e) {
          this.overlapErr = 'Overlap load failed: ' + (e?.message || e);
        } finally { this._overlapLoading = false; }
      },
      get overlapPairs(){
        if (!this.overlap) return [];
        const D = this.overlap.docs, cut = this.overlapCut, by = {};
        for (const r of this.overlap.rows) {
          if (r.cosine < cut) continue;
          if (!this.overlapShort && Math.min(r.words, r.target_words) < this.overlapShortWords) continue;
          const [a, b] = [r.source, r.target].sort();
          const q = (by[a + '\n' + b] ||= { key: a + '\n' + b, a, b, seen: new Set(), wordsA: 0, wordsB: 0, matches: [] });
          const k = r.source + ':' + r.start;
          if (!q.seen.has(k)) { q.seen.add(k); if (r.source === a) q.wordsA += r.words; else q.wordsB += r.words; }
          q.matches.push(r);
        }
        const w = {};
        for (const e of (this.themeGraph?.edges || [])) w[e.a + '\n' + e.b] = e.w;
        return Object.values(by).map(q => {
          const shared = w[q.key] || 0;
          // Two passages that are each other's best match are one piece of
          // evidence, not two: keep the a-side row and drop its mirror.
          const fwd = new Set(q.matches.filter(m => m.source === q.a).map(m => m.start + ':' + m.target_start));
          q.matches = q.matches.filter(m => m.source === q.a || !fwd.has(m.target_start + ':' + m.start));
          q.matches.sort((x, y) => (x.source === q.a ? 0 : 1) - (y.source === q.a ? 0 : 1) || y.cosine - x.cosine);
          return { ...q, w: shared,
            semA: q.wordsA / (D[q.a]?.words || 1), semB: q.wordsB / (D[q.b]?.words || 1),
            litA: shared / (D[q.a]?.shingles || 1), litB: shared / (D[q.b]?.shingles || 1) };
        }).sort((x, y) => Math.max(y.semA, y.semB) - Math.max(x.semA, x.semB));
      },

      get themeEdges(){
        return (this.themeGraph?.edges || [])
          .filter(e => e.w >= this.themeTh)
          .slice().sort((x, y) => y.w - x.w);
      },
      // Union-find over whatever survives the threshold. A group is what the
      // dial makes, which is why the dial is the first control on the tab.
      // Groups sort by their heaviest repeat, the order a reader fixes them in.
      get themeClusters(){
        const p = {};
        const find = (x) => { if (p[x] == null) p[x] = x; while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; } return x; };
        const edges = this.themeEdges;
        for (const e of edges) { const a = find(e.a), b = find(e.b); if (a !== b) p[a] = b; }
        const by = {};
        for (const e of edges) {
          const g = (by[find(e.a)] ||= { files: new Set(), edges: [] });
          g.files.add(e.a); g.files.add(e.b); g.edges.push(e);
        }
        return Object.values(by).map(g => {
          // A passage several pairs share is one piece of text: five files
          // carrying the same section make ten pairs and one row. Pairs are
          // joined on the opening shingle of their first run, and the later
          // runs pooled, since three files cut from one template share its
          // opening and stop matching at different words.
          const rows = {};
          for (const e of g.edges) {
            const key = (e.quoted[0] || '').split(' ').slice(0, 10).join(' ');
            const r = (rows[key] ||= { key, w: e.w, quoted: [], files: new Set(), rule: false });
            for (const q of e.quoted) if (!r.quoted.includes(q)) r.quoted.push(q);
            r.rule = r.rule || !!e.rule;
            r.files.add(e.a); r.files.add(e.b);
          }
          return { files: [...g.files].sort(), w: g.edges[0].w,
                   passages: Object.values(rows).map(r => ({ ...r, files: [...r.files] })) };
        }).sort((x, y) => y.w - x.w || y.files.length - x.files.length);
      },
      get themeMaxW(){ return Math.max(1, ...(this.themeGraph?.edges || []).map(e => e.w)); },
      themeDir(p){ const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); },
      themeBase(p){ return p.slice(p.lastIndexOf('/') + 1); },
      // ── The list and the strip ─────────────────────────────────────────
      themeSel: null,
      // The map's view on every card, kept for this browser.
      themeView: (() => {
        let v = null;
        try { v = localStorage.getItem(THEME_VIEW_KEY); } catch { /* the first view */ }
        return THEME_VIEWS.some(x => x.k === v) ? v : THEME_VIEWS[0].k;
      })(),
      // Every row of the list: the groups the dial makes, then each pair
      // similar in wording that no group holds. A pair whose only matches are
      // identical text shares runs below the dial: that is a run, not a
      // paraphrase, so it waits for the dial rather than listing here.
      get themeRows(){
        if (!this.themeGraph) return [];
        const sims = this.overlap ? this.overlapPairs : [];
        const groups = this.themeClusters.map(g => ({ id: 'g:' + g.files.join('|'), kind: 'g', files: g.files, w: g.w,
          passages: g.passages, sims: sims.filter(p => g.files.includes(p.a) && g.files.includes(p.b)),
          review: g.passages.some(e => this.themeReview(e)) }));
        const held = new Set(groups.flatMap(g => g.sims.map(p => p.key)));
        const edge = {};
        for (const e of this.themeGraph.edges) edge[[e.a, e.b].sort().join('\n')] = e;
        const pairs = sims.filter(p => !held.has(p.key)).map(p => {
          const e = edge[p.key];
          return { id: 's:' + p.key, kind: 's', files: [p.a, p.b], w: e ? e.w : 0,
                   n: p.matches.filter(m => m.cosine < THEME_SAME).length, best: Math.max(...p.matches.map(m => m.cosine)),
                   passages: e ? [{ key: p.key, w: e.w, quoted: e.quoted, files: [p.a, p.b], rule: !!e.rule }] : [], sims: [p],
                   review: !!e && !!e.rule && this.themeTravels(p.a) && this.themeTravels(p.b) };
        }).filter(r => r.n).sort((x, y) => y.n - x.n || y.best - x.best);
        return [...groups, ...pairs];
      },
      // The tab's opening diagram: a bar per top folder, a segment per group of
      // files that share an identical run, as wide as the group's number in the
      // list. A group whose files sit in two folders is counted in both and has
      // a tone of its own. The slider makes the groups, so it redraws the bars.
      // Pairs similar only in wording have a cosine and no shared run, so they
      // are left out. Phone behaviour: unchanged, a row a folder.
      themeTop(p){ return p.includes('/') ? p.split('/')[0] : 'top level'; },
      get themeFoldersHtml(){
        const groups = this.themeRows.filter(r => r.kind === 'g'), tops = r => [...new Set(r.files.map(f => this.themeTop(f)))];
        if (!groups.length) return '';
        const wide = 'bg-accent', one = i => i % 2 ? 'bg-primary/45' : 'bg-primary/75', by = {};
        for (const g of groups) for (const t of tops(g)) (by[t] ||= []).push(g);
        const rows = Object.entries(by).map(([label, gs]) => ({ label, total: gs.reduce((n, g) => n + g.w, 0),
          segs: gs.map((g, i) => ({ key: g.id, n: g.w, tone: (tops(g).length > 1 ? wide : one(i)) + (g.id === this.themeSel ? ' ring-2 ring-[var(--color-primary)]' : ''),
            aria: this.themeName(g) + ', ' + g.w + ' shared' })) })).sort((a, b) => b.total - a.total);
        const across = groups.filter(g => tops(g).length > 1).length;
        return segBars({ rows, label: 'Identical runs by the folder that holds them',
          legend: '<span class="text-base-content/60">a segment is a group of files, as wide as its run</span>'
            + swatch('bg-primary/75', 'in one folder', groups.length - across) + (across ? swatch(wide, 'across folders, in each bar', across) : '') });
      },
      themeFoldersTap(e){
        const el = e.target.closest?.('[data-node]'), g = this.themeRows.find(r => r.id === el?.getAttribute('data-node'));
        if (!g) return;
        this.showNodeTip(el, { key: g.id, title: this.themeName(g), icon: 'ph-equals', go: 'Show its card',
          lines: [g.w + ' shared in ' + g.files.length + ' files', g.files.join(' · ')],
          run: () => this.$nextTick(() => this.$root.querySelector('[data-themes-list] [data-row="' + CSS.escape(g.id) + '"]')?.click()) });
      },
      // The rows with a label heading each measure, as the list draws them.
      get themeItems(){
        const out = [];
        let last = '';
        for (const r of this.themeRows) {
          if (r.kind !== last) out.push({ id: 'label:' + r.kind, label: r.kind });
          last = r.kind;
          out.push(r);
        }
        return out;
      },
      get themeTally(){
        const groups = this.themeRows.filter(r => r.kind === 'g').length;
        return { groups, pairs: this.themeRows.length - groups, review: this.themeRows.filter(r => r.review).length };
      },
      // The repeat worth reviewing first, as the tab marked it until 2026-10-22
      // and marks it again: the shared text states a rule (docs/themes.csv's
      // rule column) and every file carrying it leaves this repo, so no single
      // reader sees the copies disagree. A rule repeated in two files one
      // reader has side by side shows itself; a description repeated anywhere
      // only goes stale.
      themeReview(e){ return !!e.rule && e.files.every(f => this.themeTravels(f)); },
      // Leaves this repo: anything under skills/, which the plugin ships
      // whole, and whatever docs/portable.csv lists.
      themeTravels(p){
        return p.startsWith('skills/') || p.startsWith('.claude/skills/') || (this.manifest?.items || []).some(r => r.path === p);
      },
      themeShort(p){ return THEME_GENERIC.test(this.themeBase(p)) ? p.split('/').slice(-2).join('/') : this.themeBase(p); },
      themeName(r){ return r.files.map(f => this.themeShort(f)).join(' · '); },
      // A card: the files, numbered for the map and each opening in the
      // reader; the map with its view switch; the shared runs, cut from the
      // first file that carries them (themeFill puts the text and the map
      // in); then each pair's similar passages side by side where the card is
      // wide, less any that is identical text.
      themeCard(r){
        const file = (f, i) => `<div class="flex min-w-0 max-w-full items-center gap-2">${themeKey(i)}`
          + `<button type="button" data-theme-open="${esc(f)}" class="min-w-0 truncate text-left hover:text-primary">`
          + `<span class="text-base-content/40">${esc(this.themeDir(f))}</span><span class="font-medium">${esc(this.themeBase(f))}</span></button></div>`;
        const views = `<div class="join self-start" role="radiogroup" aria-label="Map view">${THEME_VIEWS.map(v => {
          const on = v.k === this.themeView;
          return `<button type="button" role="radio" aria-checked="${on}" data-theme-view="${v.k}"`
            + ` class="join-item btn btn-sm max-sm:h-11 gap-1.5 px-2.5 border-base-300 text-sm font-normal shadow-none ${on ? THEME_VIEW_ON : THEME_VIEW_OFF}">`
            + `<i class="ph ${v.i} text-lg" aria-hidden="true"></i>${v.n}</button>`;
        }).join('')}</div>`;
        const map = `<figure class="flex flex-col gap-2">${views}<div data-theme-map><span class="loading loading-dots loading-sm opacity-30"></span></div></figure>`;
        const runs = r.passages.map((e, i) => `<section class="flex flex-col gap-1">
            <div class="flex flex-wrap items-center gap-x-1.5 text-sm text-base-content/50 tabular-nums"><i class="ph ph-equals"></i><span>${e.w} shared runs${e.files.length > 2 ? ' · in all ' + e.files.length + ' files' : ''}</span>${this.themeReview(e) ? THEME_REVIEW_MARK : ''}</div>
            <div class="flex flex-col gap-2" data-theme-run="${i}" data-theme-file="${esc(e.files[0])}"><span class="loading loading-dots loading-sm opacity-30"></span></div></section>`).join('');
        const side = (path, line, start, end, cos) => `<div class="min-w-0">
            <div class="text-sm text-base-content/50 tabular-nums">${esc(this.themeShort(path))} L${line}${cos ? ' · ' + cos.toFixed(2) : ''}</div>
            <p class="text-base leading-7 whitespace-pre-wrap break-words" data-theme-cut="${esc(path)}|${start}|${end}">…</p></div>`;
        const share = x => `<span class="font-medium text-base-content/70" data-title-tip="Share of the file's words in passages similar to the other file's">${x > 0 && x < 0.005 ? '<1%' : Math.round(100 * x) + '%'}</span>`;
        const sims = r.sims.map(p => {
          const ms = p.matches.filter(m => m.cosine < THEME_SAME);
          if (!ms.length) return '';
          return `<section class="flex flex-col gap-3" data-theme-sims>
            <div class="flex items-start gap-1.5 text-sm text-base-content/50"><i class="ph ph-approximate-equals mt-0.5"></i><span>${esc(this.themeShort(p.a))} ${share(p.semA)} ↔ ${esc(this.themeShort(p.b))} ${share(p.semB)} · <span data-theme-count></span></span></div>
            ${ms.map(m => `<div class="grid grid-cols-1 @2xl:grid-cols-2 gap-x-6 gap-y-2 border-t border-base-200 pt-3" data-theme-match="${esc(m.source)}|${m.start}|${m.end}|${esc(m.target)}|${m.target_start}|${m.target_end}">`
              + side(m.source, m.line, m.start, m.end, m.cosine) + side(m.target, m.target_line, m.target_start, m.target_end) + '</div>').join('')}</section>`;
        }).join('');
        return `<div class="@container flex flex-col gap-5" data-theme-card="${esc(r.id)}">`
          + `<div class="flex flex-col items-start gap-1 text-base">${r.files.map(file).join('')}</div>${map}${runs}${sims}</div>`;
      },
      // Everything the map draws for one row: each file's length, each run's
      // place in every file of its passage, and each similar passage that
      // overlaps no run, in the two files it joins. A similar passage is
      // placed by the scan's offsets, so only in files the scan hashed as
      // they read now; the card's own list of them drops the same overlaps.
      async themeLayout(r){
        const rec = {};
        for (const f of r.files) rec[f] = await this.themeFile(f);
        const ok = f => rec[f] && !rec[f].err;
        const runs = r.passages.flatMap(e => e.quoted.map(q => ({
          at: Object.fromEntries(e.files.map(f => [f, ok(f) && themeLocate(rec[f], q)]).filter(x => x[1])) })));
        const L = { files: r.files, len: Object.fromEntries(r.files.map(f => [f, (rec[f]?.text || '').length || 1])), runs, sims: [] };
        const fresh = f => ok(f) && rec[f].sha === this.overlap?.docs[f]?.sha;
        for (const m of r.sims.flatMap(p => p.matches)) {
          if (m.cosine >= THEME_SAME || !fresh(m.source) || !fresh(m.target)) continue;
          if (themeCovered(L, m.source, m.start, m.end) || themeCovered(L, m.target, m.target_start, m.target_end)) continue;
          L.sims.push({ at: { [m.source]: [m.start, m.end], [m.target]: [m.target_start, m.target_end] } });
        }
        return L;
      },
      // Draws a card's map in the view in force and marks that view's switch.
      themeDraw(card, L){
        for (const b of card.querySelectorAll('[data-theme-view]')) {
          const on = b.dataset.themeView === this.themeView;
          b.setAttribute('aria-checked', String(on));
          for (const c of THEME_VIEW_ON.split(' ')) b.classList.toggle(c, on);
          for (const c of THEME_VIEW_OFF.split(' ')) b.classList.toggle(c, !on);
        }
        const box = card.querySelector('[data-theme-map]');
        if (box) {
          // One box, three registered diagrams (docs/figures.csv), named by the view drawn.
          box.setAttribute('data-diagram', { bars: 'map-themes-bars', ribbons: 'map-themes-ribbons', dots: 'map-themes-dots' }[this.themeView] || 'map-themes-bars');
          box.innerHTML = this.themeView === 'dots' ? themeDots(L) : themeBars(L, this.themeView === 'ribbons');
        }
      },
      // A click on a card: a view's name redraws every card's map in that
      // view, in the strip and in the deck alike; a file's name opens it.
      async themeClick(e){
        const v = e.target.closest('[data-theme-view]');
        if (!v) return this.themeOpenFrom(e);
        this.themeView = v.dataset.themeView;
        try { localStorage.setItem(THEME_VIEW_KEY, this.themeView); } catch { /* the first view again next visit */ }
        for (const card of document.querySelectorAll('[data-theme-card]')) {
          const r = this.themeRows.find(x => x.id === card.dataset.themeCard);
          if (r) this.themeDraw(card, await this.themeLayout(r));
        }
      },
      // A file as read at the ref in view, with the hash Similar wording's
      // scan compares (data/doc-overlap/docs.csv, first 12 hex of sha256).
      themeFile(path){
        const key = useRef() + ':' + path;
        if (!THEME_FILES.has(key)) THEME_FILES.set(key, (async () => {
          const gh = new window.GH({ token: window.TOKEN, repo: this.hub(), ref: useRef() });
          const text = (await gh.get(path)).text;
          const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
          return { text, sha: [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12) };
        })().catch(() => ({ text: '', err: true })));
        return THEME_FILES.get(key);
      },
      // Puts the text into a drawn card: each passage's runs marked in its
      // file, then each similar passage, dropping one that overlaps a run in
      // either file (the run above shows it already) and a pair left with
      // none. A similar passage is cut by offset only from the text the scan
      // hashed; a file changed since says so instead.
      async themeFill(el){
        const card = el.querySelector('[data-theme-card]');
        const r = card && this.themeRows.find(x => x.id === card.dataset.themeCard);
        if (!r) return;
        const L = await this.themeLayout(r);
        this.themeDraw(card, L);
        for (const n of card.querySelectorAll('[data-theme-run]')) {
          const e = r.passages[+n.dataset.themeRun], rec = await this.themeFile(n.dataset.themeFile);
          const at = e.quoted.map(q => rec.err ? null : themeLocate(rec, q));
          n.innerHTML = themeExcerpts(rec.text, at).map(x => `<p class="text-base leading-7 whitespace-pre-wrap break-words">${themeUnwrap(x)}</p>`).join('')
            + e.quoted.filter((q, i) => !at[i]).map(q => `<p class="text-base leading-7 text-base-content/70 break-words">&ldquo;${esc(q)}&rdquo;</p>`).join('');
        }
        for (const m of card.querySelectorAll('[data-theme-match]')) {
          const [a, as, ae, b, bs, be] = m.dataset.themeMatch.split('|');
          if (themeCovered(L, a, +as, +ae) || themeCovered(L, b, +bs, +be)) m.remove();
        }
        for (const sec of card.querySelectorAll('[data-theme-sims]')) {
          const k = sec.querySelectorAll('[data-theme-match]').length;
          if (!k) sec.remove(); else sec.querySelector('[data-theme-count]').textContent = k + ' similar passage' + (k > 1 ? 's' : '');
        }
        for (const n of card.querySelectorAll('[data-theme-cut]')) {
          const [path, a, b] = n.dataset.themeCut.split('|'), rec = await this.themeFile(path), start = +a, end = +b;
          n.innerHTML = rec.err ? esc('(could not read ' + path + ')')
            : rec.sha !== this.overlap?.docs[path]?.sha ? esc('(changed since the scan; rerun python/doc-overlap.py)')
            : themeUnwrap(esc(rec.text.slice(start, end).trim()));
        }
      },
      themeOpenFrom(e){
        const b = e.target.closest('[data-theme-open]');
        if (!b) return;
        const path = b.dataset.themeOpen;
        this.openFileDeck([{ path: this.hub() + '@' + useRef() + ':' + path, t: path }], 0, {
          icon: 'ph-file-text', key: 'themes:' + path,
          label: () => ({ title: path, subtitle: this.hub() + ' · ' + useRef() }) });
      },
      // The strip takes what the Map pane shows below its top, so the pane
      // does not scroll and the list and the card scroll inside themselves.
      themeFit(root){ this.paneFit(root, 320); },
      // Called with the strip's root by its own x-effect, where this.$el is
      // that element rather than the component's.
      async themeMount(root){
        if (!root || !root.getClientRects().length || !this.themeRows.length) return;
        if (!this.themeRows.some(r => r.id === this.themeSel)) this.themeSel = this.themeRows[0].id;
        this.themeFit(root);
        if (!window.linkedSwiper) for (const k of ['kits/swipe-deck.js', 'kits/drag-splitter.js', 'kits/linked-swiper.js']) await gh.load(k);
        const had = THEME_SWIPER.get(root);
        if (had) { had.mount(); this.queueComponentFrames(); return; }
        const byId = id => this.themeRows.find(r => r.id === id);
        const sw = window.linkedSwiper.attach({
          root, list: root.querySelector('[data-themes-list]'), detail: root.querySelector('[data-themes-card]'),
          key: 'row', noun: 'repeat', dragSplitter: 'map-themes',
          ids: () => this.themeRows.map(r => r.id), sel: () => this.themeSel,
          name: id => ({ title: byId(id) ? this.themeName(byId(id)) : '' }),
          body: (id, el) => { const r = byId(id); if (!r) return; el.innerHTML = this.themeCard(r); this.themeFill(el); },
          onPick: (id, via) => {
            this.themeSel = id;
            const d = THEME_DECK.get(root);
            if (d && via !== 'deck') d.deck.go(this.themeRows.findIndex(r => r.id === id), 'instant');
          },
          deck: () => {
            const rows = this.themeRows;
            THEME_DECK.set(root, window.swipeDeck.open({
              count: rows.length, start: Math.max(0, rows.findIndex(r => r.id === this.themeSel)), title: 'Themes', icon: 'ph-graph',
              index: i => ({ title: this.themeName(rows[i]) }),
              render: (i, el) => { el.innerHTML = this.themeCard(rows[i]); el.onclick = e => this.themeClick(e); this.themeFill(el); },
              onSlide: i => sw.pick(rows[i].id),
              onClose: () => THEME_DECK.delete(root),
            }));
          },
        });
        THEME_SWIPER.set(root, sw);
        root.addEventListener('click', e => this.themeClick(e));
        window.addEventListener('resize', () => { if (this.mapTab === 'themes') this.themeFit(root); });
      },
    };
  });
}
if (window.Alpine?.data) registerMapThemes();
else document.addEventListener('alpine:init', registerMapThemes);
(window.__mapParts = window.__mapParts || {}).themes = true;
