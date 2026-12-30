// map-themes.js: Themes, a section of the Context view (map.js, MAP_PARTS), in a file of its own.
// Prose repeated across files, word for word (docs/themes.csv) or in similar
// wording (data/doc-overlap/), as ribbons, bars or dots.
// A name this file does not define is the Map's, which mounts it (map.js,
// MAP_PARTS) on a page that booted the hub (lib/entry.js).
function registerMapThemes() {
  Alpine.data('mapThemes', function () {
    const {
      useRef, THEMES_GRAPH, esc, tally, mapToolbar, treeOpener, segBars, mapChip, mapChipOn, mapChipOff, memo,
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
    // them and they can be whole documents. The rows are kept too, since every
    // binding on the tab reads them.
    const THEME_FILES = new Map(), themeKept = memo();
    // A match at this cosine or above is the same text, which a run already
    // shows, so a card leaves it out (≥20 identical words always make runs).
    const THEME_SAME = 0.995;
    // The mark of a repeat to review first, on a row and on a run (themeReview).
    const THEME_REVIEW_TIP = 'To review: the shared text states a rule, and every file carrying it leaves this repo (skills/ or docs/portable.csv)';
    const THEME_REVIEW_MARK = `<span class="inline-flex items-center gap-1 text-primary" data-title-tip="${THEME_REVIEW_TIP}"><i class="ph ph-gavel"></i>to review</span>`;
    // Whether a run's words take in a web address: the scan counts its parts as
    // words, so a link repeated reads as a sentence repeated.
    const themeAddress = ps => ps.some(p => p.quoted.some(q => /\bhttps?\b|\bgithub com\b/.test(q)));
    // A similar passage's id, one on the map and in the card's text.
    const themeSimId = m => [m.source, m.start, m.target, m.target_start].join('|');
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
    // A span is [start, end, its runs' ids, the chips to print before it].
    const themeExcerpts = (text, spans) => {
      const groups = [];
      for (const sp of spans.sort((x, y) => x[0] - y[0])) {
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
        for (const [x, y, hit, chips] of g) {
          html += esc(text.slice(pos, x)) + chips + '<mark data-hit="' + esc(hit) + '" class="rounded-sm bg-primary/10 text-base-content">' + esc(text.slice(x, y)) + '</mark>';
          pos = y;
        }
        return html + esc(text.slice(pos, b)) + (cutB ? '…' : '');
      });
    };
    // Markdown wraps a paragraph across lines; the card reads it as one, and
    // keeps the breaks before a list item, a heading or a table row.
    const themeUnwrap = html => html.replace(/\n(?!\n)(?![ \t]*([-*+] |\d+\. |#|\|))/g, ' ').replace(/[ \t]{2,}/g, ' ');
    // A file's runs cut where one starts or ends inside another, so each piece
    // is marked once, under the files that carry it. `keys` turns those files
    // into chips, printed where the set changes.
    const themePieces = (runs, f, keys) => {
      const here = runs.filter(x => x.at[f]), cuts = [...new Set(here.flatMap(x => x.at[f]))].sort((a, b) => a - b), out = [];
      let last = null;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const on = here.filter(x => x.at[f][0] <= cuts[i] && x.at[f][1] >= cuts[i + 1]);
        if (!on.length) { last = null; continue; }
        const chips = keys([...new Set(on.flatMap(x => Object.keys(x.at)))]);
        out.push([cuts[i], cuts[i + 1], on.map(x => x.id).join('\n'), chips === last ? '' : chips]);
        last = chips;
      }
      return out;
    };
    // Whether a span of a file overlaps a run placed in it (themeLayout).
    const themeCovered = (L, f, s, e) => L.runs.some(x => x.at[f] && x.at[f][0] < e && s < x.at[f][1]);

    // ── Themes' map ───────────────────────────────────────────────────────
    // Where a repeat sits in each of its files, in three views a card switches
    // between (themeView), every card at once. Ribbons and Bars give each file
    // a bar as long as the file against the longest, its runs in the accent
    // and its similar passages in grey, each one flat tone; Ribbons join a repeat's place in one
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
    // One flat tone a kind: a translucent one darkens where two runs overlap
    // and reads as a third kind.
    const THEME_RUN = 'fill-[color-mix(in_oklab,var(--color-primary)_70%,var(--color-base-100))]', THEME_SIM = 'fill-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]';
    const THEME_RUN_BAND = 'fill-[color-mix(in_oklab,var(--color-primary)_25%,var(--color-base-100))]', THEME_SIM_BAND = 'fill-[color-mix(in_oklab,var(--color-base-content)_12%,var(--color-base-100))]';
    const themeKind = (tone, icon, text) => `<span class="inline-flex items-center gap-1"><span class="inline-block size-3 rounded-sm ${tone}"></span><i class="ph ${icon}" aria-hidden="true"></i>${text}</span>`;
    const themeWords = w => window.plural(w, 'word');
    const themeBars = (L, ribbons) => {
      const max = Math.max(...L.files.map(f => L.len[f])), barH = 20, gap = ribbons ? 28 : 8;
      const H = L.files.length * barH + (L.files.length - 1) * gap;
      const X = x => Math.round(10000 * x / max) / 10, Y = i => i * (barH + gap);
      // A span as drawn: never narrower than half a percent of the bar, so a
      // short run stays visible and its ribbon is as wide as its mark.
      const span = sp => { const a = X(sp[0]); return [a, Math.max(Math.round(10 * (a + 5)) / 10, X(sp[1]))]; };
      const marks = (list, f, y, cls) => list.filter(s => s.at[f]).map(s => { const [a, b] = span(s.at[f]);
        return `<rect data-hit="${esc(s.id)}" x="${a}" y="${y}" width="${Math.round(10 * (b - a)) / 10}" height="${barH}" class="cursor-pointer ${cls}"/>`; }).join('');
      const band = (id, p, q, y1, y2, cls) => { const [a0, a1] = span(p), [b0, b1] = span(q);
        return `<polygon data-hit="${esc(id)}" points="${a0},${y1} ${a1},${y1} ${b1},${y2} ${b0},${y2}" class="cursor-pointer ${cls}"/>`; };
      let svg = '';
      L.files.forEach((f, i) => {
        svg += `<rect x="0" y="${Y(i)}" width="${X(L.len[f])}" height="${barH}" class="fill-[var(--color-base-200)]"/>`
          + marks(L.sims, f, Y(i), THEME_SIM) + marks(L.runs, f, Y(i), THEME_RUN);
        const g = L.files[i + 1];
        if (ribbons && g) for (const [list, cls] of [[L.sims, THEME_SIM_BAND], [L.runs, THEME_RUN_BAND]])
          for (const s of list) if (s.at[f] && s.at[g]) svg += band(s.id, s.at[f], s.at[g], Y(i) + barH, Y(i + 1), cls);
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
        const seg = (s, cls) => `<line data-hit="${esc(s.id)}" x1="${1000 * s.at[a][0] / L.len[a]}" y1="${1000 * s.at[b][0] / L.len[b]}" x2="${1000 * s.at[a][1] / L.len[a]}" y2="${1000 * s.at[b][1] / L.len[b]}"`
          + ` class="cursor-pointer ${cls}" stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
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
          <!-- Both measures share one flat list, a mark per row: = for a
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
          <section x-show="mapTab==='themes'" class="flex flex-col">
            <!-- x-if, not x-show: an <input type=range> created while :max is
                 still 1 has its DOM value clamped by the browser, and x-model
                 then writes the clamp back, so the thumb and the readout part
                 company for the life of the page. Create it once the graph is
                 in hand and it is born with the right range. -->
            ${mapToolbar(`${tally('group', 'themeTally.groups')}${tally('similar', 'themeTally.pairs')}
                  <button type="button" x-show="themeTally.review || themeOnlyReview" @click="themeOnlyReview = !themeOnlyReview" :aria-pressed="themeOnlyReview" class="${mapChip}" :class="themeOnlyReview ? '${mapChipOn}' : '${mapChipOff}'" data-tally="review"
                        data-title-tip="${THEME_REVIEW_TIP}"><i class="ph ph-gavel text-base text-primary" aria-hidden="true"></i><span>To review</span><span class="opacity-60 tabular-nums" x-text="themeTally.review"></span></button>
                  <template x-if="themeGraph">
                    <div class="flex items-center gap-3 min-w-0 grow" data-at="theme-dial">
                      <span class="text-base text-base-content/50 shrink-0 tabular-nums">
                        <span class="text-base-content font-semibold" x-text="themeTh"></span>+ word passages
                      </span>
                      <input type="range" class="range range-xs range-primary w-full min-w-0 grow" data-slot="frame:dial"
                             min="10" :max="themeMaxW" step="1" x-model.number="themeTh"
                             aria-label="Shortest identical passage that groups files, in words"/>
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
                 (paneFit), so the list and the card scroll inside themselves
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
                    <span x-show="it.label" x-text="it.label === 'g' ? 'Identical passages' : 'Similar wording'"></span>
                    <span x-show="it.label" class="ml-auto font-normal normal-case" x-text="it.label === 'g' ? 'words' : 'passages'"></span>
                    <span x-show="!it.label" class="min-w-0 flex-1 truncate text-base" x-text="it.label ? '' : themeName(it)"></span>
                    <span x-show="!it.label && it.files.length > 2" class="flex-none text-sm text-base-content/40 tabular-nums" x-text="it.label ? '' : it.files.length + ' files'"></span>
                    <span x-show="!it.label && it.address" class="flex-none text-sm text-base-content/40" data-title-tip="Part of the repeated text is a web address">address</span>
                    <i x-show="!it.label && it.review" class="ph ph-gavel flex-none text-primary" aria-label="to review"></i>
                    <span x-show="!it.label" class="flex-none font-mono text-sm tabular-nums text-base-content/50" x-text="it.label ? '' : it.kind === 'g' ? it.words : (it.words ? '= ' + it.words + '  ' : '') + '≈ ' + it.n"></span>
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

      themeGraph: null,
      themesLoading: false,
      themesErr: '',
      // The threshold is state, not a constant, because which groups exist
      // is a function of it: the longest passage two files share, in words.
      themeTh: 18,
      themeOnlyReview: false,

      // ── Themes ────────────────────────────────────────────────────────────
      loadThemes(){
        return this.readOnce('themeGraph', 'themes', 'Theme graph', async gh => {
          const { text } = await gh.get(THEMES_GRAPH), rows = window.Csv.rows(text);
          window.SourcePeek?.seed(this.peek(THEMES_GRAPH), text);
          if (!rows.length) throw new Error('no edges');
          return { shingle: +rows[0].shingle, scanned: +rows[0].scanned,
            edges: rows.map(r => ({ a: r.a, b: r.b, w: +r.w, shingle: +r.shingle, rule: r.rule === 'true', quoted: window.Csv.list(r.quoted) })) };
        });
      },

      // ── Similar wording ──────────────────────────────────────────────────
      overlap: null,
      overlapLoading: false,
      overlapErr: '',
      // Set from the 2026-09-29 gold set and scored on held-out pairs whose
      // passages are both 20+ words (gold-set/2026-09-29-held-out-scorecard.md): from
      // 0.78 about 86% of pairs are worth reading or could be consolidated and
      // 9% are unrelated, and from 0.85 about nine in ten restate. Of pairs
      // with a passage under 20 words 44% are unrelated, so those are left out.
      overlapCut: 0.78,
      overlapShortWords: 20,
      loadOverlap(){
        return this.readOnce('overlap', 'overlap', 'Overlap', async gh => {
          const [docs, rows] = await Promise.all([OVERLAP_DOCS, OVERLAP_MATCHES].map(async f => window.Csv.rows((await gh.get(f)).text)));
          return {
            docs: Object.fromEntries(docs.map(d => [d.path, { sha: d.sha, words: +d.prose_words }])),
            rows: rows.map(r => ({ ...r, start: +r.start, end: +r.end, line: +r.line, words: +r.words,
                                   target_start: +r.target_start, target_end: +r.target_end,
                                   target_line: +r.target_line, target_words: +r.target_words, cosine: +r.cosine })),
          };
        });
      },
      get overlapPairs(){
        if (!this.overlap) return [];
        const D = this.overlap.docs, cut = this.overlapCut, by = {};
        for (const r of this.overlap.rows) {
          if (r.cosine < cut) continue;
          if (Math.min(r.words, r.target_words) < this.overlapShortWords) continue;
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
            semA: q.wordsA / (D[q.a]?.words || 1), semB: q.wordsB / (D[q.b]?.words || 1) };
        }).sort((x, y) => Math.max(y.semA, y.semB) - Math.max(x.semA, x.semB));
      },

      // An edge in words. Its `w` counts the overlapping ten-word windows two
      // files share, which is nine fewer than the words of each passage. The
      // scan quotes the three longest passages; the windows they do not
      // account for are taken as further passages of the shortest one's length,
      // and the total is marked with a ~ (`about`).
      themeSpan(e){
        const n = e.quoted.map(q => q.split(' ').length), k = (e.shingle || 10) - 1;
        const rest = Math.max(0, e.w - n.reduce((s, x) => s + Math.max(0, x - k), 0)), least = Math.max(1, Math.min(...n) - k);
        return { long: Math.max(0, ...n), words: n.reduce((s, x) => s + x, 0) + (rest ? rest + k * Math.ceil(rest / least) : 0), about: rest > 0 };
      },
      get themeEdges(){
        return (this.themeGraph?.edges || []).map(e => ({ ...e, ...this.themeSpan(e) }))
          .filter(e => e.long >= this.themeTh)
          .sort((x, y) => y.words - x.words);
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
            const r = (rows[key] ||= { key, pairs: [], quoted: [], files: new Set(), rule: false });
            r.pairs.push(e);
            for (const q of e.quoted) if (!r.quoted.includes(q)) r.quoted.push(q);
            r.rule = r.rule || !!e.rule;
            r.files.add(e.a); r.files.add(e.b);
          }
          // The group's words are its passages', each at the pair that shares
          // the most of it.
          const most = Object.values(rows).map(r => r.pairs.reduce((a, b) => b.words > a.words ? b : a)), n = most.reduce((s, e) => s + e.words, 0), about = most.some(e => e.about);
          return { files: [...g.files].sort(), n, about, words: (about ? '~' : '') + n,
                   passages: Object.values(rows).map(r => ({ ...r, files: [...r.files] })) };
        }).sort((x, y) => y.n - x.n || y.files.length - x.files.length);
      },
      get themeMaxW(){ return Math.max(10, ...(this.themeGraph?.edges || []).map(e => this.themeSpan(e).long)); },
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
      // similar in wording that no group holds, with the words of any
      // identical passage the dial leaves out beside its ≈. A pair whose only matches are
      // identical text shares runs below the dial: that is a run, not a
      // paraphrase, so it waits for the dial rather than listing here.
      get themeRows(){ return this.themeOnlyReview ? this.themeAll.filter(r => r.review) : this.themeAll; },
      get themeAll(){
        return this.themeGraph ? themeKept([this.themeGraph, this.overlap, this.themeTh, this.manifest], () => this.themeBuild()) : [];
      },
      themeBuild(){
        const sims = this.overlap ? this.overlapPairs : [];
        const groups = this.themeClusters.map(g => ({ id: 'g:' + g.files.join('|'), kind: 'g', files: g.files, n: g.n, about: g.about, words: g.words, address: themeAddress(g.passages),
          passages: g.passages, sims: sims.filter(p => g.files.includes(p.a) && g.files.includes(p.b)),
          review: g.passages.some(e => this.themeReview(e)) }));
        const held = new Set(groups.flatMap(g => g.sims.map(p => p.key)));
        const edge = {};
        for (const e of this.themeGraph.edges) edge[[e.a, e.b].sort().join('\n')] = e;
        const pairs = sims.filter(p => !held.has(p.key)).map(p => {
          const e = edge[p.key] && { ...edge[p.key], ...this.themeSpan(edge[p.key]) };
          return { id: 's:' + p.key, kind: 's', files: [p.a, p.b], words: e ? (e.about ? '~' : '') + e.words : '',
                   n: p.matches.filter(m => m.cosine < THEME_SAME).length, best: Math.max(...p.matches.map(m => m.cosine)),
                   passages: e ? [{ key: p.key, pairs: [e], quoted: e.quoted, files: [p.a, p.b], rule: !!e.rule }] : [], sims: [p],
                   review: !!e && !!e.rule && this.themeTravels(p.a) && this.themeTravels(p.b) };
        }).filter(r => r.n).sort((x, y) => y.n - x.n || y.best - x.best);
        return [...groups, ...pairs];
      },
      // The tab's opening diagram: a bar per folder, or per set of folders a
      // group's files sit in, and a segment per group, as wide as the group's
      // number in the list; each group is drawn once, so the totals add up. The
      // slider makes the groups, so it redraws the bars.
      // Pairs similar only in wording have a cosine and no shared run, so they
      // are left out. Phone behaviour: two sets to a row, so the list and the
      // card below keep the room.
      themeTop(p){ return p.includes('/') ? p.split('/')[0] : 'top level'; },
      get themeFoldersHtml(){
        const groups = this.themeRows.filter(r => r.kind === 'g'), tops = r => [...new Set(r.files.map(f => this.themeTop(f)))].sort().join(' + ');
        if (!groups.length) return '';
        const by = {};
        for (const g of groups) (by[tops(g)] ||= []).push(g);
        const rows = Object.entries(by).map(([label, gs]) => ({ label, tip: label.includes(' + ') ? label : '', total: gs.reduce((n, g) => n + g.n, 0), count: (gs.some(g => g.about) ? '~' : '') + gs.reduce((n, g) => n + g.n, 0),
          segs: gs.map(g => ({ key: g.id, n: g.n, tone: g.id === this.themeSel ? 'bg-primary' : 'bg-primary/40',
            aria: this.themeName(g) + ', ' + g.words + ' identical words' })) })).sort((a, b) => b.total - a.total);
        // A phone keeps the heading, and a tap on it draws the bars: over the
        // list, they left the card that compares the files two lines.
        return segBars({ rows, wide: true, shut: !this.themeBars, label: 'Identical words by the folders that hold them',
          legend: '<button type="button" data-theme-bars aria-expanded="' + this.themeBars + '" class="sm:hidden inline-flex min-h-9 items-center gap-1 text-base-content/70 cursor-pointer hover:text-primary"><i class="ph ' + (this.themeBars ? 'ph-caret-down' : 'ph-caret-right') + '" aria-hidden="true"></i>By folder</button><span class="max-sm:hidden text-base-content/60">Folder</span><span class="ml-auto text-base-content/60">Identical words</span>' });
      },
      themeBars: false,       // on a phone, whether the folder bars stand under their heading
      themeFoldersTap(e){
        if (e.target.closest?.('[data-theme-bars]')) { this.themeBars = !this.themeBars; return; }
        const el = e.target.closest?.('[data-node]'), g = this.themeRows.find(r => r.id === el?.getAttribute('data-node'));
        if (!g) return;
        this.$root.querySelector('[data-themes-list] [data-row="' + CSS.escape(g.id) + '"]')?.click();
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
        return { groups, pairs: this.themeRows.length - groups, review: this.themeAll.filter(r => r.review).length };
      },
      // The repeat worth reviewing first: the shared text states a rule (docs/themes.csv's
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
      // Files of one name are told apart by the folders they differ in.
      themeName(r){
        const base = this.themeBase(r.files[0]);
        if (THEME_GENERIC.test(base) || r.files.some(f => this.themeBase(f) !== base)) return r.files.map(f => this.themeShort(f)).join(' · ');
        const at = r.files.map(f => f.split('/').slice(0, -1)), same = i => at.every(d => d[i] === at[0][i]);
        return base + ' in ' + at.map(d => d.filter((x, i) => !same(i)).join('/') || 'top level').join(' · ');
      },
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
        const key = `<div class="flex items-center gap-3 text-sm text-base-content/60">${r.passages.length ? themeKind('bg-[color-mix(in_oklab,var(--color-primary)_70%,var(--color-base-100))]', 'ph-equals', 'identical') : ''}`
          + `${r.sims.length ? themeKind('bg-[color-mix(in_oklab,var(--color-base-content)_30%,var(--color-base-100))]', 'ph-approximate-equals', 'similar') : ''}</div>`;
        const map = `<figure class="flex flex-col gap-2"><div class="flex flex-wrap items-center gap-x-4 gap-y-2">${views}${key}</div><div data-theme-map><span class="loading loading-dots loading-sm opacity-30"></span></div></figure>`;
        const runs = r.passages.map((e, i) => `<section class="flex flex-col gap-1">
            <div class="flex flex-wrap items-center gap-x-1.5 text-sm text-base-content/50 tabular-nums"><i class="ph ph-equals"></i>${this.themeCarried(r, e)}${this.themeReview(e) ? THEME_REVIEW_MARK : ''}</div>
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
            ${ms.map(m => `<div class="grid grid-cols-1 @2xl:grid-cols-2 gap-x-6 gap-y-2 border-t border-base-200 pt-3" data-hit="${esc(themeSimId(m))}" data-theme-match="${esc(m.source)}|${m.start}|${m.end}|${esc(m.target)}|${m.target_start}|${m.target_end}">`
              + side(m.source, m.line, m.start, m.end, m.cosine) + side(m.target, m.target_line, m.target_start, m.target_end) + '</div>').join('')}</section>`;
        }).join('');
        return `<div class="@container flex flex-col gap-5" data-theme-card="${esc(r.id)}">`
          + `<div class="flex flex-col items-start gap-1 text-base">${r.files.map(file).join('')}</div>${map}${runs}${sims}</div>`;
      },
      // Which files of a passage carry how many of the same words: one figure
      // where every pair shares as much, else one a pair.
      themeCarried(r, e){
        const say = p => (p.about ? '~' : '') + themeWords(p.words), chips = fs => `<span class="inline-flex gap-0.5">${fs.map(f => themeKey(r.files.indexOf(f))).join('')}</span>`;
        if (e.pairs.every(p => p.words === e.pairs[0].words)) return (e.files.length > 2 ? chips([...e.files].sort()) : '') + `<span>${say(e.pairs[0])}</span>`;
        return e.pairs.map(p => `<span class="inline-flex items-center gap-1.5 mr-3">${chips([p.a, p.b].sort())}${say(p)}</span>`).join('');
      },
      // Everything the map draws for one row: each file's length, each run's
      // place in every file of its passage, and each similar passage that
      // overlaps no run, in the two files it joins. A similar passage is
      // placed by the scan's offsets, so only in files the scan hashed as
      // they read now; the card's own list of them drops the same overlaps.
      async themeLayout(r){
        const rec = Object.fromEntries(await this.tapJob('themes card', () => Promise.all(r.files.map(async f => [f, await this.themeFile(f)]))));
        const ok = f => rec[f] && !rec[f].err;
        const runs = r.passages.flatMap((e, i) => e.quoted.map((q, k) => ({ id: i + '.' + k, q, i,
          at: Object.fromEntries(e.files.map(f => [f, ok(f) && themeLocate(rec[f], q)]).filter(x => x[1])) })));
        const L = { files: r.files, rec, len: Object.fromEntries(r.files.map(f => [f, (rec[f]?.text || '').length || 1])), runs, sims: [] };
        const fresh = f => ok(f) && rec[f].sha === this.overlap?.docs[f]?.sha;
        for (const m of r.sims.flatMap(p => p.matches)) {
          if (m.cosine >= THEME_SAME || !fresh(m.source) || !fresh(m.target)) continue;
          if (themeCovered(L, m.source, m.start, m.end) || themeCovered(L, m.target, m.target_start, m.target_end)) continue;
          L.sims.push({ id: themeSimId(m), at: { [m.source]: [m.start, m.end], [m.target]: [m.target_start, m.target_end] } });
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
      // A block of the map, a ribbon and a marked passage light the others that
      // show the same text; a tap on the map also brings the text into view.
      themeLight(card, hit){
        const ids = hit && hit.split('\n');
        for (const n of card.querySelectorAll('[data-hit]')) {
          const on = !!ids && n.dataset.hit.split('\n').some(i => ids.includes(i));
          if (n.closest('svg')) n.classList.toggle('opacity-25', !!ids && !on);
          else if (n.tagName === 'MARK') { n.classList.toggle('bg-primary/25', on); n.classList.toggle('bg-primary/10', !on); }
          else n.classList.toggle('bg-base-content/10', on);
        }
      },
      themeHover(e){
        const card = e.target.closest?.('[data-theme-card]');
        if (card && e.pointerType !== 'touch') this.themeLight(card, e.target.closest('[data-hit]')?.dataset.hit);
      },
      async themeClick(e){
        const hit = e.target.closest('[data-hit]');
        if (hit) {
          const card = hit.closest('[data-theme-card]'), ids = hit.dataset.hit.split('\n');
          this.themeLight(card, hit.dataset.hit);
          if (hit.closest('svg')) [...card.querySelectorAll('[data-hit]')].find(n => !n.closest('svg') && n.dataset.hit.split('\n').some(i => ids.includes(i)))
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return;
        }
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
      // scan compares (data/doc-overlap/docs.csv, first 12 hex of sha256). One
      // that did not read says why in `err` and is read again the next time.
      async themeFile(path){
        try {
          return await window.GH.once(THEME_FILES, useRef() + ':' + path, async () => {
            const { text } = await this.hubGh().get(path);
            return { text, sha: (await window.GH.sha256(text)).slice(0, 12) };
          });
        } catch (e) { this.noteOf(e, path + ' is left out of the card'); return { text: '', err: window.GH.why(e) }; }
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
          const i = +n.dataset.themeRun, f = n.dataset.themeFile, rec = L.rec[f];
          const runs = L.runs.filter(x => x.i === i);
          const keys = fs => r.files.length > 2 && fs.length ? `<span class="inline-flex gap-0.5 mr-1 align-middle">${fs.sort().map(x => themeKey(r.files.indexOf(x))).join('')}</span>` : '';
          n.innerHTML = (rec.err ? `<p class="text-base text-error">${esc('Could not read ' + f + ': ' + rec.err)}</p>` : '') + themeExcerpts(rec.text, themePieces(runs, f, keys)).map(x => `<p class="text-base leading-7 whitespace-pre-wrap break-words">${themeUnwrap(x)}</p>`).join('')
            + runs.filter(x => !x.at[f]).map(x => `<p class="text-base leading-7 text-base-content/70 break-words">${keys(Object.keys(x.at))}<mark data-hit="${esc(x.id)}" class="rounded-sm bg-primary/10 text-inherit" data-title-tip-lead="The scan's words" data-title-tip="${rec.err ? 'The file was not read' : 'The passage is not found as such in the file as it stands'}">&hellip; ${esc(x.q)} &hellip;</mark></p>`).join('');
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
          const [path, a, b] = n.dataset.themeCut.split('|'), rec = L.rec[path] || await this.themeFile(path), start = +a, end = +b;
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
      themeMount(root){
        return this.strip(root, { sel: 'themeSel', rows: () => this.themeRows, name: r => ({ title: this.themeName(r) }),
          card: (r, el) => { el.innerHTML = this.themeCard(r); this.themeFill(el); },
          drawn: el => { el.onclick = e => this.themeClick(e); el.onpointerover = e => this.themeHover(e); },
          noun: 'repeat', splitter: 'map-themes', deck: { title: 'Themes', icon: 'ph-graph' } });
      },
    };
  });
}
if (window.Alpine?.data) registerMapThemes();
else document.addEventListener('alpine:init', registerMapThemes);
(window.__mapParts = window.__mapParts || {}).themes = true;
