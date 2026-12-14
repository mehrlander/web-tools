// code-map.js: the Map's Code tab, web-tools' browser code as families in
// layer bands. It reads data/code-map/web-tools.json, which
// node/build/code-map.mjs generates at commit from lib/ and app/index.html
// (pages are source the map leaves out), and decides nothing itself: layers, families and edges arrive
// resolved (the lesson of budget-drs's Lineage view, whose renderer-side
// classification went stale). Inquiry code-map in web-tools-private holds
// what a family is and what joins this figure next (measures, tests).
//
// The figure is drawn with kits/diagram.js's box() and tones. A band per
// layer, each family a tile packed into the band's columns. Edges are not
// drawn at rest, where 794 of them would be a thicket; a tapped family draws
// its own, out to the families it uses (accent) and in from the families that
// use it (info), and the detail beside the figure lists its files, each
// opening the file. &family= holds the pick.
document.addEventListener('alpine:init', () => {
  const PAYLOAD = 'data/code-map/web-tools.json';
  const HUB = () => window.PortableAlign?.HUB || 'mehrlander/web-tools';
  const useRef = () => {
    try { return window.GH?.refFor?.('mehrlander/web-tools') || new URLSearchParams(location.search).get('use') || 'main'; }
    catch { return 'main'; }
  };
  const KIND_ICON = { household: 'ph-house-line', stem: 'ph-git-fork', audience: 'ph-users-three', loader: 'ph-gear-six', entry: 'ph-door-open' };
  const base = p => p.split('/').pop().replace(/\.(js|html)$/, '');

  Alpine.data('codeMap', () => ({
    data: null, err: '', sel: '', width: 1100, layer: '', form: 'bands',

    async init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-3" data-code-map>
          <div x-show="!data && !err" class="flex justify-center py-10"><span class="loading loading-dots loading-md opacity-30"></span></div>
          <div x-show="err" class="text-error font-mono" x-text="err"></div>
          <template x-if="data">
            <div class="grid grid-cols-1 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-6 items-start">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 overflow-x-auto pb-2" role="group" aria-label="Layers" data-part="filters" data-at="code-layers">
                  <div class="join shrink-0 mr-1" role="group" aria-label="Form" data-at="code-form">
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'bands' && 'btn-active'" @click="setForm('bands')" aria-label="Bands" data-title-tip="Families as tiles in layer bands"><i class="ph ph-rows text-lg"></i></button>
                    <button type="button" class="btn btn-sm join-item cursor-pointer" :class="form === 'radial' && 'btn-active'" @click="setForm('radial')" aria-label="Radial" data-title-tip="Layers, families and files as a radial tree"><i class="ph ph-circles-three text-lg"></i></button>
                  </div>
                  <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" :class="layer === '' ? 'badge-primary' : 'badge-ghost'" @click="layer = ''">
                    All <span class="tabular-nums opacity-70" x-text="data.families.length"></span></button>
                  <template x-for="L in data.layers" :key="L.key">
                    <button type="button" class="badge badge-lg gap-1 cursor-pointer shrink-0" x-show="count(L.key)"
                            :class="layer === L.key ? 'badge-primary' : 'badge-ghost'" @click="layer = layer === L.key ? '' : L.key"
                            :data-title-tip="L.note"><span x-text="L.label"></span> <span class="tabular-nums opacity-70" x-text="count(L.key)"></span></button>
                  </template>
                </div>
                <div x-ref="fig" class="min-w-0" data-at="code-figure" x-html="form === 'radial' ? radial : fig" @click="pick($event)" @keydown.enter="pick($event)" @keydown.space.prevent="pick($event)"></div>
              </div>
              <aside class="min-w-0 @4xl:sticky @4xl:top-2 @max-4xl:order-first" data-part="detail" data-at="code-detail">
                <template x-if="!detail">
                  <div class="flex items-center gap-2 text-base-content/60 py-2"><i class="ph ph-hand-tap text-lg"></i><span>Tap a family for its files and links</span></div>
                </template>
                <template x-if="detail">
                  <div class="card card-border bg-base-100 card-sm">
                    <div class="card-body gap-3">
                      <div class="flex items-start gap-2">
                        <i class="ph text-xl text-primary mt-0.5" :class="detail.icon"></i>
                        <div class="min-w-0 flex-1">
                          <h3 class="font-semibold text-lg leading-tight" x-text="detail.title"></h3>
                          <div class="text-sm text-base-content/60" x-text="detail.sub"></div>
                        </div>
                        <button type="button" class="btn btn-ghost btn-sm btn-square" aria-label="Clear the pick" @click="choose('')"><i class="ph ph-x text-lg"></i></button>
                      </div>
                      <ul class="flex flex-col" data-part="list">
                        <template x-for="f in detail.files" :key="f.path">
                          <li><a x-blob="hub + ':' + f.path" target="_blank" rel="noopener" class="flex items-baseline gap-2 py-0.5 hover:text-primary cursor-pointer">
                            <span class="font-mono text-sm truncate" x-text="f.path"></span>
                            <span class="ml-auto text-xs text-base-content/50 tabular-nums shrink-0" x-text="f.lines.toLocaleString() + ' ln'"></span></a></li>
                        </template>
                      </ul>
                      <template x-for="g in detail.rel" :key="g.name">
                        <div x-show="g.items.length">
                          <div class="flex items-center gap-1.5 text-sm font-medium" :class="g.cls"><i class="ph" :class="g.icon"></i><span x-text="g.name"></span><span class="tabular-nums opacity-70" x-text="g.items.length"></span></div>
                          <div class="flex flex-wrap gap-1 pt-1">
                            <template x-for="r in g.items" :key="r.key">
                              <button type="button" class="badge badge-ghost gap-1 cursor-pointer hover:text-primary" @click="choose(r.key)"
                                      :data-title-tip="r.via"><span x-text="r.title"></span><span class="tabular-nums opacity-60" x-text="r.n"></span></button>
                            </template>
                          </div>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>
              </aside>
            </div>
          </template>
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
      try { const q = new URLSearchParams(location.search); this.sel = q.get('family') || ''; if (q.get('form') === 'radial') this.form = 'radial'; } catch {}
      // The figure's column: the whole width below 56rem (the @4xl break),
      // else what the 22rem detail and the gap leave.
      new ResizeObserver(() => {
        const w = this.$el.clientWidth, rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
        if (w) this.width = Math.max(300, Math.round(w >= 56 * rem ? w - 22 * rem - 1.5 * rem : w));
      }).observe(this.$el);
      if (!window.Diagram) await window.gh?.load?.('kits/diagram.js').catch(() => {});
      if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js').catch(() => {});
      try {
        const gh = new window.GH({ token: window.TOKEN, repo: HUB(), ref: useRef() });
        this.data = JSON.parse((await gh.get(PAYLOAD)).text);
      } catch (e) { this.err = 'Code map load failed: ' + (e?.message || e); }
    },

    get hub() { return HUB() + (useRef() === 'main' ? '' : '@' + useRef()); },
    count(layer) { return (this.data?.families || []).filter(F => F.layer === layer).length; },

    // File edges lifted to families: from family -> to family -> the file
    // pairs behind it, so the detail can say which files join two families.
    get famEdges() {
      const fam = new Map((this.data?.files || []).map(f => [f.path, f.family])), out = new Map();
      for (const e of this.data?.edges || []) {
        const a = fam.get(e.from), b = fam.get(e.to);
        if (!a || !b || a === b) continue;
        const k = a + '>' + b;
        if (!out.has(k)) out.set(k, { from: a, to: b, pairs: [] });
        out.get(k).pairs.push(base(e.from) + ' ' + (e.kind === 'mounts' ? 'mounts' : 'loads') + ' ' + base(e.to));
      }
      return [...out.values()];
    },
    get lines() { return new Map((this.data?.files || []).map(f => [f.path, f.lines])); },

    choose(key) {
      this.sel = this.sel === key ? '' : key;
      try {
        const u = new URL(location.href);
        if (this.sel) u.searchParams.set('family', this.sel); else u.searchParams.delete('family');
        history.replaceState(history.state, '', u);
      } catch {}
    },
    setForm(f) {
      this.form = f;
      try { const u = new URL(location.href); if (f === 'radial') u.searchParams.set('form', f); else u.searchParams.delete('form'); history.replaceState(history.state, '', u); } catch {}
    },
    pick(e) { const k = window.Diagram?.keyAt(e); if (k) this.choose(k); },

    get detail() {
      const F = this.data?.families.find(x => x.key === this.sel);
      if (!F) return null;
      const L = this.data.layers.find(l => l.key === F.layer), byKey = new Map(this.data.families.map(x => [x.key, x]));
      const total = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0);
      const rel = (dir) => this.famEdges.filter(e => (dir === 'out' ? e.from : e.to) === F.key)
        .map(e => { const o = byKey.get(dir === 'out' ? e.to : e.from); return { key: o.key, title: o.title, n: e.pairs.length, via: e.pairs.slice(0, 6).join(' · ') + (e.pairs.length > 6 ? ' …' : '') }; })
        .sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
      return {
        title: F.title, icon: KIND_ICON[F.kind] || 'ph-circle',
        sub: [L?.label, F.files.length + (F.files.length === 1 ? ' file' : ' files'), total.toLocaleString() + ' lines'].filter(Boolean).join(' · '),
        files: F.files.map(p => ({ path: p, lines: this.lines.get(p) || 0 })),
        rel: [
          { name: 'Uses', icon: 'ph-arrow-down-right', cls: 'text-accent', items: rel('out') },
          { name: 'Used by', icon: 'ph-arrow-up-left', cls: 'text-info', items: rel('in') },
        ],
      };
    },

    // The radial form, after the home repo's Common ground map: the repo at the
    // centre, then a ring of layers, a ring of families and an outer ring of
    // files, each node's arc proportional to the files under it. The picked
    // family's edges run between its files and the other files as curves bent
    // toward the centre, so a dependency reads as a chord across the tree.
    get radial() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return '';
      const S = Math.max(320, Math.min(this.width, 1000)), c = S / 2, R = S / 2 - (S < 600 ? 70 : 150);
      const rings = [0, R * 0.34, R * 0.68, R], esc = D.esc;
      const fams = data.families.filter(F => !this.layer || F.layer === this.layer);
      const layers = data.layers.map(L => ({ ...L, fams: fams.filter(F => F.layer === L.key) })).filter(L => L.fams.length);
      const total = fams.reduce((n, F) => n + F.files.length, 0) || 1;
      const at = (r, a) => [c + r * Math.cos(a), c + r * Math.sin(a)];
      const fileAt = new Map(), famAt = new Map();
      let a = -Math.PI / 2, lines = '', dots = '', labels = '';
      const out = new Set(), inn = new Set();
      for (const e of this.famEdges) { if (e.from === this.sel) out.add(e.to); if (e.to === this.sel) inn.add(e.from); }
      const hue = F => F.key === this.sel ? 'var(--color-primary)' : out.has(F.key) ? 'var(--color-accent)' : inn.has(F.key) ? 'var(--color-info)' : 'color-mix(in oklab,var(--color-base-content) 35%,transparent)';
      const line = (p, q) => `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" class="stroke-[var(--color-base-300)]" stroke-width="1"/>`;
      const label = (r, ang, text, size, bold, key) => {
        const deg = ang * 180 / Math.PI, flip = Math.cos(ang) < 0, [x, y] = at(r, ang);
        return `<text transform="translate(${x},${y}) rotate(${flip ? deg + 180 : deg}) translate(${flip ? -8 : 8},${size / 3})" text-anchor="${flip ? 'end' : 'start'}" font-size="${size}"${bold ? ' font-weight="600"' : ''}${key ? ` data-node="${esc(key)}" role="button" tabindex="0" aria-label="${esc(text)}" class="cursor-pointer fill-[var(--color-base-content)]"` : ' class="fill-[var(--color-base-content)]"'}>${esc(text)}</text>`;
      };
      const root = at(0, 0);
      for (const L of layers) {
        const span = 2 * Math.PI * L.fams.reduce((n, F) => n + F.files.length, 0) / total, la = a + span / 2, lp = at(rings[1], la);
        lines += line(root, lp);
        dots += `<circle cx="${lp[0]}" cy="${lp[1]}" r="6" class="fill-[var(--color-base-content)]"/>`;
        labels += label(rings[1], la, L.label, 12, true);
        let b = a;
        for (const F of L.fams) {
          const fs = 2 * Math.PI * F.files.length / total, fa = b + fs / 2, fp = at(rings[2], fa);
          famAt.set(F.key, fa);
          lines += line(lp, fp);
          const on = F.key === this.sel;
          dots += `<circle cx="${fp[0]}" cy="${fp[1]}" r="${on ? 7 : 5}" fill="${hue(F)}" data-node="${esc(F.key)}" role="button" tabindex="0" aria-label="${esc(F.title)}" class="cursor-pointer${on ? ' stroke-[var(--color-base-100)]' : ''}"${on ? ' stroke-width="2"' : ''}/>`;
          if (on || (S >= 600 && (F.files.length > 1 || out.has(F.key) || inn.has(F.key)))) labels += label(rings[2], fa, F.title, 10, on, F.key);
          F.files.forEach((p, i) => {
            const ang = b + fs * (i + 0.5) / F.files.length, pp = at(rings[3], ang);
            fileAt.set(p, ang);
            if (F.files.length > 1) lines += line(fp, pp);
            dots += `<circle cx="${pp[0]}" cy="${pp[1]}" r="2.5" fill="${hue(F)}" data-node="${esc(F.key)}" class="cursor-pointer"/>`;
            if (on && S >= 600) labels += label(rings[3], ang, p.split('/').pop(), 10, false);
          });
          b += fs;
        }
        a += span;
      }
      // The picked family's file edges, each a curve through a point pulled
      // toward the centre.
      let wires = '';
      const famOf = new Map(data.files.map(f => [f.path, f.family]));
      if (this.sel) for (const e of data.edges) {
        const fa = famOf.get(e.from), fb = famOf.get(e.to);
        if (fa === fb || (fa !== this.sel && fb !== this.sel) || !fileAt.has(e.from) || !fileAt.has(e.to)) continue;
        const p = at(rings[3] - 4, fileAt.get(e.from)), q = at(rings[3] - 4, fileAt.get(e.to));
        const m = at(rings[1] * 0.5, (fileAt.get(e.from) + fileAt.get(e.to)) / 2);
        wires += `<path d="M${p[0]} ${p[1]}Q${(m[0] + c) / 2} ${(m[1] + c) / 2} ${q[0]} ${q[1]}" class="fill-none ${fa === this.sel ? 'stroke-[var(--color-accent)]' : 'stroke-[var(--color-info)]'} opacity-50" stroke-width="1.25"/>`;
      }
      dots += `<circle cx="${root[0]}" cy="${root[1]}" r="8" class="fill-[var(--color-neutral)]"/>`;
      return `<svg viewBox="0 0 ${S} ${S}" class="block w-full h-auto max-h-[85vh]" font-family="inherit" role="img" aria-label="Web Tools source code as a radial tree: layers, families, files">${lines}<g class="pointer-events-none">${wires}</g>${dots}${labels}</svg>`;
    },

    // The figure: a band per layer, families packed into its columns by
    // shortest column first, so tiles of unequal height leave few gaps.
    get fig() {
      const D = window.Diagram, data = this.data;
      if (!D || !data) return '';
      const W = this.width, pad = 4, gutter = W < 640 ? 0 : 112, gap = 8, bandGap = 10;
      const ncol = Math.max(1, Math.floor((W - 2 * pad - gutter) / 190));
      const cw = (W - 2 * pad - gutter - gap * (ncol - 1)) / ncol;
      const out = new Set(), inn = new Set();
      for (const e of this.famEdges) { if (e.from === this.sel) out.add(e.to); if (e.to === this.sel) inn.add(e.from); }
      const tone = F => F.key === this.sel ? 'primary' : out.has(F.key) ? 'accent' : inn.has(F.key) ? 'info' : F.kind === 'audience' ? 'ghost' : 'neutral';
      const node = F => {
        const others = F.files.filter(p => p !== F.head).map(base);
        const total = F.files.reduce((n, p) => n + (this.lines.get(p) || 0), 0);
        return { key: F.key, title: F.title, tone: tone(F),
          sub: F.files.length > 1 ? F.files.length + ' files · ' + total.toLocaleString() + ' ln' : total.toLocaleString() + ' ln',
          lines: others.length ? [others.slice(0, 8).join(' · ') + (others.length > 8 ? ' +' + (others.length - 8) : '')] : []
        };
      };
      const pos = new Map();
      let svg = '', y = pad;
      data.layers.forEach((L, bi) => {
        if (this.layer && this.layer !== L.key) return;
        const fams = data.families.filter(F => F.layer === L.key);
        if (!fams.length) return;
        const top = y;
        let labelH = 0;
        if (gutter) {
          let ty = y + 22;
          for (const l of D.wrap(L.label, gutter - 16, 13)) { svg += `<text x="${pad + 8}" y="${ty}" font-size="13" font-weight="700" class="fill-[var(--color-base-content)]">${D.esc(l)}</text>`; ty += 17; }
          svg += `<text x="${pad + 8}" y="${ty + 1}" font-size="12" class="fill-[color-mix(in_oklab,var(--color-base-content)_60%,transparent)]">${fams.length} ${fams.length === 1 ? 'family' : 'families'}</text>`;
          labelH = ty + 8 - y;
        } else {
          svg += `<text x="${pad + 2}" y="${y + 14}" font-size="13" font-weight="700" class="fill-[var(--color-base-content)]">${D.esc(L.label)} · ${fams.length}</text>`;
          y += 22;
        }
        // The shell band holds one file; its tile is narrow like the others'
        // would be if more entries joined it.
        const compact = L.key === 'entry', n = compact ? Math.max(1, Math.floor((W - 2 * pad - gutter) / 132)) : ncol;
        const w = compact ? (W - 2 * pad - gutter - gap * (n - 1)) / n : cw;
        const colY = Array(n).fill(y + 10);
        for (const F of fams) {
          const c = colY.indexOf(Math.min(...colY)), x = pad + gutter + c * (w + gap);
          const nd = node(F);
          if (compact && F.key !== 'app/index') delete nd.sub;
          const b = D.box(nd, x, colY[c], w, { sel: this.sel });
          svg += b.svg; pos.set(F.key, { x, y: colY[c], h: b.h, w });
          colY[c] += b.h + gap;
        }
        const h = Math.max(...colY) - gap + 10 - top;
        svg = `<rect x="${pad}" y="${top}" width="${W - 2 * pad}" height="${Math.max(h, labelH)}" rx="8" class="${bi % 2 ? 'fill-transparent' : 'fill-[color-mix(in_oklab,var(--color-base-content)_4%,transparent)]'}"/>` + svg;
        y = top + Math.max(h, labelH) + bandGap;
      });
      // The picked family's edges, drawn over the tiles: a curve from the
      // source tile's right edge to the target tile's left edge.
      let wires = '';
      const at = pos.get(this.sel);
      if (at) for (const e of this.famEdges) {
        if (e.from !== this.sel && e.to !== this.sel) continue;
        const a = pos.get(e.from), b = pos.get(e.to);
        if (!a || !b) continue;
        const x1 = a.x + a.w / 2, y1 = a.y + Math.min(a.h / 2, 18), x2 = b.x + b.w / 2, y2 = b.y + Math.min(b.h / 2, 18);
        const bend = Math.max(30, Math.abs(y2 - y1) / 3);
        const cls = e.from === this.sel ? 'stroke-[var(--color-accent)]' : 'stroke-[var(--color-info)]';
        wires += `<path d="M${x1} ${y1}C${x1} ${y1 + Math.sign(y2 - y1 || 1) * bend} ${x2} ${y2 - Math.sign(y2 - y1 || 1) * bend} ${x2} ${y2}" class="fill-none ${cls} opacity-60" stroke-width="1.5"/>`;
      }
      const H = Math.ceil(y - bandGap + pad);
      return `<svg viewBox="0 0 ${W} ${H}" class="block w-full h-auto" font-family="inherit" role="img" aria-label="Web Tools browser code: families by layer">${svg}<g class="pointer-events-none">${wires}</g></svg>`;
    },
  }));
});
