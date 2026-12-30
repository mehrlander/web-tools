// treemap.js — pure logic for mapping a file tree as a treemap.
// Extracted from pages/repo-atlas.html so the kernels are testable (npm test)
// and reusable by other visualizers (IDB stores, zip contents, …).
// The kernels need no DOM. view() is the canvas renderer the atlas and the
// Code view share; it touches the DOM only when called, and colours come
// from the caller.
//
// window.treemap exposes:
//   CATS                           category key → label (seven keys)
//   categorize(name)               file name → category key
//   buildTree(entries, rootName)   git-trees entries → node tree with rollups
//   buildConstellationTree(payload) constellation-atlas.json → estate tree
//   catTotals(node)                { cat: { bytes, files } } under a node
//   squarify(items, x, y, w, h)    weighted items → rects (squarified layout)
//   fmtBytes(n)                    byte count → '6.4 MB'
//   layout(root, x, y, w, h, A)    nested layout → { ops, leaves, groups, rects }
//   hitTest(scene, x, y)           a point → { kind: 'leaf' | 'group', node, x, y, w, h } or null
//   trail(node, parent)            the breadcrumb: root … node
//   isInside(node, anc, parent)    whether anc is node or above it
//   view(canvas, opts)             the canvas renderer: draw, hover, tip, drill
//                                  animation, and a keyboard focus layer
//   tipHTML(fields, esc)           the hover card both views show
(() => {
  // ── Category taxonomy ──────────────────────────────────────────────────────
  // Seven keys: six identity families + 'other'. Colors are the caller's
  // concern (repo-atlas assigns the dataviz palette's dark categorical slots).
  const CATS = {
    code:   'Code',
    docs:   'Docs',
    data:   'Data',
    markup: 'Markup',
    media:  'Media',
    styles: 'Styles',
    other:  'Other',
  };

  const EXT_CAT = (() => {
    const m = {};
    const put = (cat, exts) => exts.split(' ').forEach(e => m[e] = cat);
    put('code', 'js mjs cjs ts tsx jsx py rb sh bash zsh ps1 bat c h cc cpp hpp cs java go rs swift kt kts lua pl pm php sql r jl scala clj ex exs erl hs ml vue svelte astro');
    put('docs', 'md markdown txt rst adoc org tex bib');
    put('data', 'json jsonl ndjson csv tsv xml yaml yml toml ini lock env properties parquet geojson map');
    put('markup', 'html htm xhtml ejs hbs pug jade njk liquid');
    put('media', 'png jpg jpeg gif webp avif bmp ico svg mp3 wav ogg flac mp4 webm mov avi woff woff2 ttf otf eot pdf psd ai');
    put('styles', 'css scss sass less styl pcss');
    return m;
  })();
  const NAME_CAT = {
    license: 'docs', 'license.txt': 'docs', notice: 'docs', readme: 'docs',
    dockerfile: 'code', makefile: 'code', gemfile: 'code', rakefile: 'code', procfile: 'data',
  };

  function categorize(name) {
    const lower = name.toLowerCase();
    if (NAME_CAT[lower]) return NAME_CAT[lower];
    const dot = lower.lastIndexOf('.');
    if (dot <= 0) return 'other';
    return EXT_CAT[lower.slice(dot + 1)] || 'other';
  }

  // ── Tree build ─────────────────────────────────────────────────────────────
  // entries: git-trees-API shape — [{ path, type: 'blob'|'tree'|…, size }].
  // Returns the root of a node tree: dirs { name, path, isDir:true, size,
  // children, fileCount, dirCount, parent }, files { name, path, isDir:false,
  // size, cat, parent }. Children sorted by size desc; sizes rolled up.
  function buildTree(entries, rootName) {
    const root = { name: rootName, path: '', isDir: true, size: 0, children: [], fileCount: 0, dirCount: 0, parent: null };
    const dirs = new Map([['', root]]);
    const dirFor = path => {
      if (dirs.has(path)) return dirs.get(path);
      const i = path.lastIndexOf('/');
      const parent = dirFor(i < 0 ? '' : path.slice(0, i));
      const d = { name: path.slice(i + 1), path, isDir: true, size: 0, children: [], fileCount: 0, dirCount: 0, parent };
      parent.children.push(d);
      dirs.set(path, d);
      return d;
    };
    for (const e of entries) {
      if (e.type !== 'blob') continue;
      const i = e.path.lastIndexOf('/');
      const parent = dirFor(i < 0 ? '' : e.path.slice(0, i));
      const name = e.path.slice(i + 1);
      parent.children.push({ name, path: e.path, isDir: false, size: e.size || 0, cat: categorize(name), parent });
    }
    (function roll(n) {
      for (const c of n.children) {
        if (c.isDir) {
          roll(c);
          n.size += c.size; n.fileCount += c.fileCount; n.dirCount += c.dirCount + 1;
        } else {
          n.size += c.size; n.fileCount++;
        }
      }
      n.children.sort((a, b) => b.size - a.size);
    })(root);
    return root;
  }

  function dominantCategory(cats) {
    if (!cats || typeof cats !== 'object') return 'other';
    let best = 'other', bestBytes = -1;
    for (const [k, v] of Object.entries(cats)) {
      if (!CATS[k]) continue;
      const bytes = Number(v?.bytes) || 0;
      if (bytes > bestBytes) { bestBytes = bytes; best = k; }
    }
    return best;
  }

  // Constellation tree: state/constellation-atlas.json -> estate node tree
  // where each repo is a dir and its top_folders (plus any remaining head
  // bytes) are leaf slices carrying fileCount for both bytes and files modes.
  function buildConstellationTree(payload) {
    const owner = payload?.owner || 'constellation';
    const repos = Array.isArray(payload?.repos) ? payload.repos : [];
    const root = {
      name: owner, path: '', isDir: true, isConstellation: true,
      size: 0, children: [], fileCount: 0, dirCount: 0, parent: null,
    };
    for (const r of repos) {
      if (!r || !r.name) continue;
      const folders = Array.isArray(r.top_folders) ? r.top_folders : [];
      const headBytes = Math.max(0, Number(r.head_bytes) || 0);
      const fileCount = Math.max(0, Number(r.file_count) || 0);
      if (headBytes <= 0 && fileCount <= 0 && folders.length === 0) continue;

      const fullName = r.full_name || `${owner}/${r.name}`;
      const repoDir = {
        name: r.name, path: r.name, fullName, isDir: true, isRepo: true,
        repoMeta: r, size: 0, children: [], fileCount: 0, dirCount: 0, parent: root,
      };
      let sumBytes = 0, sumFiles = 0;
      for (const f of folders) {
        const fPath = String(f?.path || '(root)');
        const bytes = Math.max(0, Number(f?.bytes) || 0);
        const files = Math.max(0, Number(f?.files) || 0);
        const cat = CATS[f?.primary_cat] ? f.primary_cat : 'other';
        sumBytes += bytes;
        sumFiles += files;
        repoDir.children.push({
          name: fPath, path: `${r.name}/${fPath}`, isDir: false, isFolderSlice: true,
          repoFullName: fullName, folderPath: fPath === '(root)' ? '' : fPath,
          size: bytes, fileCount: files, cat, parent: repoDir,
        });
      }
      const remBytes = Math.max(0, headBytes - sumBytes);
      const remFiles = Math.max(0, fileCount - sumFiles);
      if (remBytes > 0 || (repoDir.children.length === 0 && remFiles > 0)) {
        repoDir.children.push({
          name: '(other folders)', path: `${r.name}/(other folders)`, isDir: false,
          isFolderSlice: true, repoFullName: fullName, folderPath: '',
          size: remBytes, fileCount: remFiles, cat: dominantCategory(r.categories), parent: repoDir,
        });
      }
      for (const c of repoDir.children) {
        repoDir.size += c.size;
        repoDir.fileCount += c.fileCount;
      }
      repoDir.children.sort((a, b) => b.size - a.size);
      root.children.push(repoDir);
      root.size += repoDir.size;
      root.fileCount += repoDir.fileCount;
      root.dirCount += 1;
    }
    root.children.sort((a, b) => b.size - a.size);
    return root;
  }

  // Aggregate bytes/files per category under a node.
  function catTotals(node) {
    const t = {};
    (function walk(n) {
      for (const c of n.children) {
        if (c.isDir) walk(c);
        else {
          (t[c.cat] ??= { bytes: 0, files: 0 });
          t[c.cat].bytes += c.size;
          t[c.cat].files += Number.isFinite(c.fileCount) ? c.fileCount : 1;
        }
      }
    })(node);
    return t;
  }

  // ── Squarified treemap (Bruls, Huizing & van Wijk 2000) ────────────────────
  // items: [{ weight }] sorted desc. Returns rects [{x,y,w,h}] aligned to
  // items, tiling (x,y,w,h) exactly; each row is laid along the shorter side,
  // rows accept items while the worst aspect ratio improves.
  function squarify(items, x, y, w, h) {
    const total = items.reduce((s, i) => s + i.weight, 0);
    const rects = [];
    if (total <= 0 || w <= 0 || h <= 0) return items.map(() => ({ x, y, w: 0, h: 0 }));
    let i = 0, cx = x, cy = y, cw = w, ch = h;
    const scale = (w * h) / total;

    while (i < items.length) {
      // guard: the 0.0001 area floor (and float drift) can exhaust the region
      // before the items run out — emit zero rects rather than negative ones
      if (cw <= 0 || ch <= 0) {
        for (; i < items.length; i++) rects.push({ x: cx, y: cy, w: 0, h: 0 });
        break;
      }
      const vertical = cw < ch; // region taller than wide → row spans the width
      const side = vertical ? cw : ch;
      // The row's worst aspect ratio is max(thick²/minArea, maxArea/thick²),
      // so a min/max/sum triple scores each candidate in O(1) — no row copy,
      // no rescan (matters in files mode, where flat dirs make √n-long rows).
      let rowSum = 0, rowMin = Infinity, rowMax = 0, rowLen = 0, worst = Infinity;
      let j = i;
      while (j < items.length) {
        const a = Math.max(items[j].weight * scale, 0.0001);
        const sum = rowSum + a;
        const thick = sum / side, t2 = thick * thick;
        const mn = Math.min(rowMin, a), mx = Math.max(rowMax, a);
        const wst = Math.max(t2 / mn, mx / t2);
        if (wst > worst && rowLen) break;
        rowSum = sum; rowMin = mn; rowMax = mx; rowLen++; worst = wst; j++;
      }
      const thick = Math.min(rowSum / side, vertical ? ch : cw);
      let off = 0;
      for (let k = i; k < j; k++) {
        const a = Math.max(items[k].weight * scale, 0.0001);
        const len = Math.min(a / thick, side - off);
        rects.push(vertical
          ? { x: cx + off, y: cy, w: len, h: thick }
          : { x: cx, y: cy + off, w: thick, h: len });
        off += len;
      }
      if (vertical) { cy += thick; ch -= thick; }
      else { cx += thick; cw -= thick; }
      i = j;
    }
    return rects;
  }

  // ── Formatting ─────────────────────────────────────────────────────────────
  // Kept on the surface for repo-atlas, which reads it from here; the rule is
  // the estate's one (Traffic.fmtBytes).
  const fmtBytes = (n) => window.Traffic.fmtBytes(n, '');

  // ── Nested layout ──────────────────────────────────────────────────────────
  // A pure pass over a tree that returns what to draw, in drawing order, and
  // what a point can hit. The adapter A says how to read a node:
  //   weight(n)  isGroup(n)  children(n)
  //   asLeaf(n, depth, w, h)  optional: draw a group as one tile (a depth cap)
  //   HEADER, PAD, GAP        metrics (atlas defaults)
  // ops: [{ kind: 'group', node, x, y, w, h, depth, header }] and
  //      [{ kind: 'leaf', node, x, y, w, h, depth }], parents before children.
  // groups: each group's zoom target (its header, or the whole of a tiny one),
  // deepest last. rects: node → its box.
  const METRICS = { HEADER: 17, PAD: 2, GAP: 1 };
  function layout(root, x, y, w, h, A) {
    const { HEADER, PAD, GAP } = { ...METRICS, ...A };
    const ops = [], leaves = [], groups = [], rects = new Map();
    const group = (dir, x, y, w, h, depth) => {
      if (w < 1 || h < 1) return;
      rects.set(dir, { x, y, w, h });
      let ix = x, iy = y, iw = w, ih = h;
      const op = { kind: 'group', node: dir, x, y, w, h, depth, header: false };
      ops.push(op);
      if (depth > 0) {
        if (h >= HEADER + 14 && w >= 44) {
          op.header = true;
          groups.push({ x, y, w, h: HEADER, node: dir });
          iy += HEADER; ih -= HEADER;
          ix += PAD; iw -= PAD * 2; ih -= PAD;
        } else {
          groups.push({ x, y, w, h, node: dir });
          if (w < 8 || h < 8) return;
          ix += PAD; iy += PAD; iw -= PAD * 2; ih -= PAD * 2;
        }
      }
      if (iw < 2 || ih < 2) return;
      const items = (A.children(dir) || []).map(n => ({ weight: A.weight(n), node: n })).filter(i => i.weight > 0);
      if (!items.length) return;
      items.sort((a, b) => b.weight - a.weight);
      const rs = squarify(items, ix, iy, iw, ih);
      for (let i = 0; i < items.length; i++) {
        const n = items[i].node;
        let { x: rx, y: ry, w: rw, h: rh } = rs[i];
        rx += GAP / 2; ry += GAP / 2; rw -= GAP; rh -= GAP;
        if (rw < 0.5 || rh < 0.5) continue;
        if (A.isGroup(n) && !A.asLeaf?.(n, depth + 1, rw, rh)) group(n, rx, ry, rw, rh, depth + 1);
        else {
          rects.set(n, { x: rx, y: ry, w: rw, h: rh });
          ops.push({ kind: 'leaf', node: n, x: rx, y: ry, w: rw, h: rh, depth: depth + 1 });
          leaves.push({ x: rx, y: ry, w: rw, h: rh, node: n });
        }
      }
    };
    group(root, x, y, w, h, 0);
    return { ops, leaves, groups, rects };
  }

  // Leaves first (they sit on top of group frames); then the deepest group
  // target under the point (later entries are deeper).
  function hitTest(scene, mx, my) {
    for (const f of scene.leaves) {
      if (mx >= f.x && mx < f.x + f.w && my >= f.y && my < f.y + f.h) return { kind: 'leaf', ...f };
    }
    let best = null;
    for (const z of scene.groups) {
      if (mx >= z.x && mx < z.x + z.w && my >= z.y && my < z.y + z.h) best = z;
    }
    return best ? { kind: 'group', ...best } : null;
  }

  // The breadcrumb: the nodes from the top down to `node`.
  const up = n => n.parent;
  function trail(node, parent = up) {
    const out = [];
    for (let n = node; n; n = parent(n)) out.unshift(n);
    return out;
  }
  function isInside(node, anc, parent = up) {
    for (let n = node; n; n = parent(n)) if (n === anc) return true;
    return false;
  }

  // ── Colour helpers (canvas) ────────────────────────────────────────────────
  function relLum(hex) {
    const v = parseInt(hex.slice(1), 16);
    const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(v >> 16 & 255) + 0.7152 * f(v >> 8 & 255) + 0.0722 * f(v & 255);
  }
  // mix a hex toward white (f>0) or black (f<0)
  function shade(hex, f) {
    const v = parseInt(hex.slice(1), 16);
    const t = f < 0 ? 0 : 255, p = Math.abs(f);
    const ch = c => Math.round(c + (t - c) * p);
    return `rgb(${ch(v >> 16 & 255)},${ch(v >> 8 & 255)},${ch(v & 255)})`;
  }
  // Any CSS colour (oklch, color-mix, a variable's value) → '#rrggbb', read
  // back off one painted pixel.
  let probe = null;
  function toHex(css) {
    if (/^#[0-9a-f]{6}$/i.test(css)) return css.toLowerCase();
    probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000'; probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  function fitText(c, text, maxW) {
    if (maxW <= 4) return '';
    if (c.measureText(text).width <= maxW) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (c.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return lo ? text.slice(0, lo) + '…' : '';
  }
  function roundRect(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // ── The hover card ─────────────────────────────────────────────────────────
  // One set of fields for every treemap: the name, its path or address, its
  // size, its share of the view, its kind (with the kind's colour), a line of
  // extra facts and a hint for the tap. Each field is optional; the page
  // styles the card's box.
  function tipHTML(f, esc) {
    const facts = [f.size, f.extra, f.share ? f.share + ' of view' : ''].filter(Boolean).join(' · ');
    const kind = f.kind ? `${facts ? ' · ' : ''}<span style="color:${esc(f.kindColor || 'inherit')}">${esc(f.kind)}</span>` : '';
    return `<div class="font-semibold mb-0.5">${esc(f.name)}</div>` +
      (f.path ? `<div class="break-all opacity-60">${esc(f.path)}</div>` : '') +
      (facts || kind ? `<div class="num tabular-nums mt-0.5">${esc(facts)}${kind}</div>` : '') +
      (f.hint ? `<div class="mt-0.5 opacity-60">${esc(f.hint)}</div>` : '');
  }

  // ── view(): the canvas renderer ───────────────────────────────────────────
  // view(canvas, opts) draws `root` into the canvas at the size of
  // opts.wrap (default: the canvas's parent). opts:
  //   adapter fields: weight, isGroup, children, parent, asLeaf (see layout)
  //   name(n), size(n)         a group header's label and right-aligned size
  //   color(n)                 a leaf's hue (any CSS colour)
  //   split(n)                 [{ color, share }] for a leaf made of several
  //                            hues, shares adding to 1: bands along its
  //                            longer side; null for one hue
  //   label(n), sub(n)         a leaf's two lines
  //                            (sub is given the leaf's width too)
  //   breakAt                  a character a label too long for its leaf may
  //                            break after, onto a second line; on one line, a
  //                            first word siblings share is cut before the rest
  //   visible(n)               false dims the leaf (filters)
  //   theme                    surface, groupFill(depth), headerInk, headerSub,
  //                            frame, dim, selected, hoverFill, hoverRing
  //   selected()               the picked node, ringed on paint
  //   overlay(ctx, v)          extra paint over the scene, under the rings
  //   tip: { el, html(n) }     a hover card that follows the pointer
  //   tipOnTap                 on a touch screen, a tap on a tile shows the
  //                            card (else a touch shows none: the page answers
  //                            the tap itself)
  //   onClick(hit, ev), onDblClick(hit, ev)
  //   onUp()                   Backspace on the focused map (a level up)
  //   ariaLabel                the map's accessible name
  //   motion                   false skips the drill animation
  // The canvas takes focus (tabindex 0). On it, the arrow keys move a cursor
  // between tiles and group headers, Home and End jump to the first and last,
  // Enter and Space act as a click, and the cursor's card is shown and read
  // out through a polite live region.
  // It returns the view: build(root), paint(), setRoot(node) (draws and
  // animates the drill), snapshot()/animateFrom(snap), hitAt(ev),
  // retheme(theme), hideTip(), and its state: root, hover, scene (leaves,
  // groups, rects).
  const ATLAS_THEME = {
    surface: '#fcfcfb',
    // nested group frames: light grays that darken subtly per level, staying
    // just under the surface so structure reads without going dark
    groupFill: d => { const v = Math.max(247 - d * 6, 225); return `rgb(${v},${v},${v - 1})`; },
    frame: 'rgba(0,0,0,0.08)', headerInk: '#52514e', headerSub: '#898781',
    dim: 'rgba(255,255,255,0.82)', selected: '#1a1a19',
    hoverFill: 'rgba(0,0,0,0.10)', hoverRing: 'rgba(0,0,0,0.6)',
    inkDark: '#0b0b0b', inkLight: '#ffffff',
  };
  function view(canvas, opts) {
    const o = { parent: up, name: n => n.name, label: n => n.name, visible: () => true, selected: () => null, motion: true, ...opts };
    const th = { ...ATLAS_THEME, ...opts.theme };
    const wrap = o.wrap || canvas.parentElement;
    const ctx = canvas.getContext('2d');
    // Two scene buffers, alternated per build: reusing canvases avoids a fresh
    // multi-MB allocation per rebuild, and TWO of them keep the previous scene
    // intact for the drill animation's crossfade (the base is never redrawn
    // in place).
    const bufs = [document.createElement('canvas'), document.createElement('canvas')];
    let bufIdx = 0;
    const tones = new Map(); // css colour → { color, light, dark, ink }
    const tone = css => {
      if (!tones.has(css)) {
        const hex = toHex(css);
        tones.set(css, { color: hex, light: shade(hex, 0.10), dark: shade(hex, -0.22), ink: relLum(hex) > 0.3 ? th.inkDark : th.inkLight });
      }
      return tones.get(css);
    };
    const v = {
      root: null, hover: null, base: null, animating: false,
      scene: { ops: [], leaves: [], groups: [], rects: new Map() },
      canvas, ctx, theme: th,
      build(root = v.root, show = true) {
        v.root = root;
        const cssW = wrap.clientWidth, cssH = wrap.clientHeight;
        if (cssW <= 0 || cssH <= 0) { v.base = null; return; }
        const dpr = window.devicePixelRatio || 1;
        const W = Math.round(cssW * dpr), H = Math.round(cssH * dpr);
        // Setting a canvas's size reallocates and clears it, so a build at an
        // unchanged size clears in place instead.
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        bufIdx ^= 1;
        const off = bufs[bufIdx];
        const c = off.getContext('2d');
        if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
        else { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.textBaseline = 'middle';
        c.fillStyle = th.surface;
        c.fillRect(0, 0, cssW, cssH);
        v.scene = root && o.weight(root) > 0 ? layout(root, 1, 1, cssW - 2, cssH - 2, o) : { ops: [], leaves: [], groups: [], rects: new Map() };
        for (const op of v.scene.ops) op.kind === 'group' ? drawGroup(c, op) : drawLeaf(c, op);
        v.base = off;
        if (keyed()) cursorTo(cursor && targets().find(t => t.node === cursor.node));
        else cursor = null;
        if (show) v.paint();
      },
      paint() {
        if (!v.base || v.animating) return;
        const dpr = window.devicePixelRatio || 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(v.base, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const ring = (r, color, lw) => {
          ctx.strokeStyle = color; ctx.lineWidth = lw;
          roundRect(ctx, r.x + lw / 2, r.y + lw / 2, r.w - lw, r.h - lw, 2.5);
          ctx.stroke();
        };
        o.overlay?.(ctx, v);
        const sel = o.selected();
        if (sel) {
          const hit = v.scene.leaves.find(f => f.node === sel);
          if (hit) ring(hit, th.selected, 2);
        }
        if (v.hover) {
          ctx.fillStyle = th.hoverFill;
          const r = v.hover;
          roundRect(ctx, r.x, r.y, r.w, r.h, 2.5);
          ctx.fill();
          ring(r, th.hoverRing, 1.5);
        }
      },
      hitAt(ev) {
        const box = canvas.getBoundingClientRect();
        return hitTest(v.scene, ev.clientX - box.left, ev.clientY - box.top);
      },
      snapshot: () => ({ root: v.root, base: v.base, rects: v.scene.rects }),
      // Draw `node` and animate from the scene before it.
      setRoot(node) {
        const snap = v.snapshot();
        v.hover = null; v.hideTip();
        // The animation's first frame is the first paint, so the build
        // does not paint a frame that would be drawn over at once.
        v.build(node, false);
        if (!v.animateFrom(snap)) v.paint();
      },
      animateFrom(snap) {
        const node = v.root;
        if (!snap.base || !snap.root || snap.root === node) return false;
        if (isInside(node, snap.root, o.parent) && snap.rects.get(node)) return animateZoom(snap.base, v.base, snap.rects.get(node), 'in');
        if (isInside(snap.root, node, o.parent) && v.scene.rects.get(snap.root)) return animateZoom(snap.base, v.base, v.scene.rects.get(snap.root), 'out');
        return false;
      },
      // New colours (a theme switch): clears the shaded tones and draws again.
      retheme(theme) { Object.assign(th, theme); tones.clear(); v.build(); },
      hideTip() { tipNode = null; o.tip?.el.classList.add('hidden'); },
      showTip,
      destroy() { for (const [t, f] of listeners) canvas.removeEventListener(t, f); live?.remove(); },
    };

    function drawGroup(c, op) {
      const { node: dir, x, y, w, h, depth } = op;
      if (depth === 0) return;
      c.fillStyle = th.groupFill(depth);
      roundRect(c, x, y, w, h, 3);
      c.fill();
      c.strokeStyle = th.frame;
      c.lineWidth = 1;
      roundRect(c, x + 0.5, y + 0.5, w - 1, h - 1, 3);
      c.stroke();
      if (!op.header) return;
      const HEADER = o.HEADER ?? METRICS.HEADER;
      // header label, with size right-aligned when there's room
      c.font = '600 10.5px system-ui, sans-serif';
      c.fillStyle = th.headerInk;
      let labelMax = w - 12;
      if (w >= 110 && o.size) {
        const sz = o.size(dir);
        c.save();
        c.font = '10px system-ui, sans-serif';
        const szW = c.measureText(sz).width;
        c.fillStyle = th.headerSub;
        c.fillText(sz, x + w - szW - 5, y + HEADER / 2 + 0.5);
        c.restore();
        labelMax = w - szW - 18;
      }
      c.fillText(fitText(c, o.name(dir), labelMax), x + 5, y + HEADER / 2 + 0.5);
    }

    // A leaf's label as the lines it draws: whole where it fits or no break
    // helps, else on up to `max` lines broken at opts.breakAt where every part
    // fits, else broken at the last opts.breakAt that leaves both parts whole, or at
    // the first with the second line cut.
    const leafLabel = (c, n, maxW, max) => {
      const full = o.label(n), fits = t => c.measureText(t).width <= maxW, two = max > 1;
      if (max > 2 && o.breakAt && !fits(full)) {
        const parts = full.split(o.breakAt).map((p, i, all) => (i < all.length - 1 ? p + o.breakAt : p)), out = [];
        for (const p of parts) out.length && fits(out.at(-1) + p) ? out.push(out.pop() + p) : out.push(p);
        if (out.length <= max && out.every(fits)) return out;
      }
      if (two && o.breakAt && !fits(full))
        for (let i = full.lastIndexOf(o.breakAt); i > 0; i = full.lastIndexOf(o.breakAt, i - 1))
          if (i < full.length - 2 && fits(full.slice(0, i + 1)) && fits(full.slice(i + 1))) return [full.slice(0, i + 1), full.slice(i + 1)];
      let cut = two && o.breakAt && !fits(full) ? full.indexOf(o.breakAt) + 1 : 0;
      if (cut > full.length - 2) cut = 0;   // one character alone (md-*) is not worth a line
      return cut && fits(full.slice(0, cut)) ? [full.slice(0, cut), fitText(c, full.slice(cut), maxW)] : [oneLine(c, n, full, maxW)];
    };
    // A label on one line. Where siblings open with the same word, that word
    // is cut before the rest, which tells them apart: map-aims as m…aims.
    const oneLine = (c, n, full, maxW) => {
      const fits = t => c.measureText(t).width <= maxW, at = o.breakAt ? full.indexOf(o.breakAt) + 1 : 0;
      if (at < 2 || at > full.length - 2 || fits(full)
        || !o.children(o.parent(n) || {})?.some(s => s !== n && o.label(s).startsWith(full.slice(0, at)))) return fitText(c, full, maxW);
      const rest = full.slice(at);
      for (let k = at - 2; k >= 0; k--) if (fits(full.slice(0, k) + '…' + rest)) return full.slice(0, k) + '…' + rest;
      const cut = fitText(c, full[0] + '…' + rest, maxW);
      return cut.length > 5 ? cut : fitText(c, '…' + rest, maxW);
    };

    function drawLeaf(c, op) {
      const { node: n, x, y, w, h } = op;
      const bands = o.split?.(n), t = tone(bands?.length ? bands[0].color : o.color(n));
      const r = Math.min(2.5, w / 4, h / 4);
      // cushion shading: light falls from the top-left, so large tiles read as
      // surfaces instead of flat fields; hue (the identity channel) unchanged
      const fill = t => {
        if (w > 6 && h > 6) {
          const g = c.createLinearGradient(x, y, x + w, y + h);
          g.addColorStop(0, t.light);
          g.addColorStop(1, t.dark);
          c.fillStyle = g;
        } else {
          c.fillStyle = t.color;
        }
      };
      fill(t);
      roundRect(c, x, y, w, h, r);
      c.fill();
      if (bands?.length > 1) {
        c.save();
        c.clip();
        let at = 0;
        // A band with room for it carries its own size, `note`, at its top
        // corner, or its bottom one where the top would meet the tile's label.
        for (const b of bands) {
          const t = tone(b.color), [bx, by, bw, bh] = w >= h ? [x + w * at, y, w * b.share, h] : [x, y + h * at, w, h * b.share];
          if (at) { fill(t); c.fillRect(bx, by, bw + (w >= h ? 1 : 0), bh + (w >= h ? 0 : 1)); }
          at += b.share;
          if (!b.note || w < 90 || h < 90 || bh < 18) continue;
          c.fillStyle = t.ink;
          c.globalAlpha = 0.78;
          c.font = '11px system-ui, sans-serif';
          if (c.measureText(b.note).width <= bw - 10) c.fillText(b.note, bx + 5, Math.abs(by + 10 - y - h / 2) < 27 ? by + bh - 9 : by + 10);
          c.globalAlpha = 1;
        }
        c.restore();
      }
      if (!o.visible(n)) {
        c.fillStyle = th.dim;
        roundRect(c, x, y, w, h, r);
        c.fill();
        return;
      }
      // labels: centered pair on big tiles, corner label on small ones
      const sub = o.sub ? o.sub(n, w) : '';
      if (w >= 90 && h >= 46) {
        c.textAlign = 'center';
        c.fillStyle = t.ink;
        c.font = '600 12.5px system-ui, sans-serif';
        const lines = leafLabel(c, n, w - 14, h >= 62 ? Math.floor((h - 30) / 15) : 1), top = y + h / 2 - 7 * lines.length;
        lines.forEach((t, i) => c.fillText(t, x + w / 2, top + 15 * i));
        c.globalAlpha = 0.78;
        c.font = '11px system-ui, sans-serif';
        c.fillText(sub, x + w / 2, top + 15 * lines.length + 1);
        c.globalAlpha = 1;
        c.textAlign = 'left';
      } else if (w >= 32 && h >= 13) {
        c.fillStyle = t.ink;
        c.font = '600 10.5px system-ui, sans-serif';
        // A tile with room for two lines alone gives both to a broken name.
        const lines = leafLabel(c, n, w - 8, Math.max(1, Math.floor((h - 2) / 12)));
        lines.forEach((t, i) => t && c.fillText(t, x + 4, y + (h >= 26 ? 10 : h / 2) + 0.5 + 12 * i));
        if (h >= 14 + 12 * lines.length) {
          c.globalAlpha = 0.75;
          c.font = '10px system-ui, sans-serif';
          if (c.measureText(sub).width <= w - 8) c.fillText(sub, x + 4, y + 10 + 12 * lines.length);   // whole or not at all: a cut size loses its unit
          c.globalAlpha = 1;
        }
      }
    }

    // Cross-zoom between two rendered scenes. `r` is the anchor rect: for 'in'
    // it's the target group's rect in the OLD scene; for 'out' the old view's
    // rect in the NEW scene. The camera window W animates between the viewport
    // V and r; the nested scene rides the same transform and crossfades.
    function animateZoom(oldBase, newBase, r, dir) {
      if (!o.motion || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      const V = { x: 0, y: 0, w: wrap.clientWidth, h: wrap.clientHeight };
      if (r.w < 2 || r.h < 2) return false;
      const dpr = window.devicePixelRatio || 1;
      const DUR = 280, t0 = performance.now();
      const outer = dir === 'in' ? oldBase : newBase;
      const inner = dir === 'in' ? newBase : oldBase;
      v.animating = true;
      const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const lerp = (a, b, t) => a + (b - a) * t;
      function frame(now) {
        const t = Math.min(1, (now - t0) / DUR);
        const e = ease(t);
        // camera window over the outer scene
        const k = dir === 'in' ? e : 1 - e;
        const W = { x: lerp(V.x, r.x, k), y: lerp(V.y, r.y, k), w: lerp(V.w, r.w, k), h: lerp(V.h, r.h, k) };
        const sx = V.w / W.w, sy = V.h / W.h;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.globalAlpha = 1;
        ctx.setTransform(dpr * sx, 0, 0, dpr * sy, -W.x * sx * dpr, -W.y * sy * dpr);
        ctx.drawImage(outer, 0, 0, outer.width, outer.height, 0, 0, V.w, V.h);
        // nested scene occupies region r of the outer scene
        ctx.globalAlpha = dir === 'in' ? e : 1 - e;
        ctx.setTransform(dpr * sx * (r.w / V.w), 0, 0, dpr * sy * (r.h / V.h),
          (r.x - W.x) * sx * dpr, (r.y - W.y) * sy * dpr);
        ctx.drawImage(inner, 0, 0, inner.width, inner.height, 0, 0, V.w, V.h);
        ctx.globalAlpha = 1;
        if (t < 1) requestAnimationFrame(frame);
        else { v.animating = false; v.paint(); }
      }
      requestAnimationFrame(frame);
      return true;
    }

    let tipNode = null;
    function showTip(n, ev) {
      const tip = o.tip?.el;
      if (!tip) return;
      if (tipNode !== n) { tipNode = n; tip.innerHTML = o.tip.html(n); } // rebuild only on node change
      tip.classList.remove('hidden');
      const pad = 14;
      let x = ev.clientX + pad, y = ev.clientY + pad;
      const r = tip.getBoundingClientRect();
      if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - pad;
      if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - pad;
      x = Math.max(8, Math.min(x, innerWidth - r.width - 8));
      y = Math.max(8, Math.min(y, innerHeight - r.height - 8));
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    }

    const listeners = [];
    const on = (t, f, opt) => { canvas.addEventListener(t, f, opt); listeners.push([t, f]); };
    let rafPending = false, touchAt = -1e9;
    const touched = () => performance.now() - touchAt < 1000;
    on('touchstart', () => { touchAt = performance.now(); v.hideTip(); }, { passive: true });
    on('mousemove', ev => {
      const hit = v.hitAt(ev);
      canvas.style.cursor = hit ? 'pointer' : 'default';
      const prev = v.hover;
      v.hover = hit;
      if (prev?.node !== hit?.node && !rafPending) {
        rafPending = true;
        requestAnimationFrame(() => { rafPending = false; v.paint(); });
      }
      if (hit && !touched()) showTip(hit.node, ev);
      else v.hideTip();
    });
    on('mouseleave', () => { v.hover = null; v.hideTip(); v.paint(); });
    on('click', ev => {
      const hit = v.hitAt(ev);
      if (!hit) return;
      o.onClick?.(hit, ev);
      if (touched() && o.tipOnTap && hit.kind === 'leaf' && v.scene.leaves.some(f => f.node === hit.node)) showTip(hit.node, ev);
    });
    on('dblclick', ev => { const hit = v.hitAt(ev); if (hit) o.onDblClick?.(hit, ev); });

    // ── The focus layer ──────────────────────────────────────────────────────
    // A cursor over the scene's targets (group headers, then tiles, in drawing
    // order), drawn as the hover ring, with the card beside it.
    // A handle for headless checks (node/render scripts) to read the scene.
    canvas.__treemap = v;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-roledescription', 'treemap');
    canvas.setAttribute('aria-label', o.ariaLabel || 'Treemap: arrow keys move between tiles, Enter opens');
    const live = document.createElement('div');
    live.setAttribute('aria-live', 'polite');
    live.className = 'sr-only';
    canvas.after(live);
    let cursor = null;
    // The cursor runs only under keyboard focus, not when a tap or click
    // focused the canvas.
    const keyed = () => document.activeElement === canvas && canvas.matches(':focus-visible');
    const targets = () => [...v.scene.groups.map(g => ({ kind: 'group', ...g })), ...v.scene.leaves.map(f => ({ kind: 'leaf', ...f }))];
    const at = t => { const b = canvas.getBoundingClientRect(); return { clientX: b.left + t.x + t.w / 2, clientY: b.top + t.y + t.h / 2, fromKey: true }; };
    function cursorTo(t) {
      cursor = t || v.scene.leaves.map(f => ({ kind: 'leaf', ...f }))[0] || targets()[0] || null;
      v.hover = cursor;
      if (!cursor) return v.hideTip();
      const ev = at(cursor);
      showTip(cursor.node, { clientX: ev.clientX, clientY: canvas.getBoundingClientRect().top + cursor.y + cursor.h - 10 });
      const el = document.createElement('div');
      el.innerHTML = o.tip ? o.tip.html(cursor.node) : o.name(cursor.node);
      live.textContent = [...el.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('. ') || el.textContent;
    }
    // The nearest target whose centre lies in the arrow's direction; distance
    // across the arrow counts double, so a step stays in its row or column.
    function step(dx, dy) {
      const c = cursor, cx = c.x + c.w / 2, cy = c.y + c.h / 2;
      let best = null, score = Infinity;
      for (const t of targets()) {
        if (t.node === c.node && t.kind === c.kind) continue;
        const ex = t.x + t.w / 2 - cx, ey = t.y + t.h / 2 - cy;
        const along = dx ? ex * dx : ey * dy, across = dx ? Math.abs(ey) : Math.abs(ex);
        if (along <= 0) continue;
        const sc = along + 2 * across;
        if (sc < score) { score = sc; best = t; }
      }
      return best;
    }
    on('focus', () => { if (keyed()) { cursorTo(cursor && targets().find(t => t.node === cursor.node)); v.paint(); } });
    on('blur', () => { v.hover = null; v.hideTip(); v.paint(); });
    on('keydown', ev => {
      const keys = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
      if (ev.key === 'Backspace' && o.onUp) { ev.preventDefault(); ev.stopPropagation(); o.onUp(); return; }
      if (!cursor && (keys[ev.key] || ev.key === 'Home' || ev.key === 'End')) { ev.preventDefault(); cursorTo(null); v.paint(); return; }
      if (!cursor) return;
      if (keys[ev.key]) { ev.preventDefault(); const t = step(...keys[ev.key]); if (t) { cursorTo(t); v.paint(); } }
      else if (ev.key === 'Home' || ev.key === 'End') { ev.preventDefault(); const ts = targets(); cursorTo(ev.key === 'Home' ? ts[0] : ts[ts.length - 1]); v.paint(); }
      else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); o.onClick?.(cursor, at(cursor)); }
    });
    return v;
  }

  window.treemap = { CATS, categorize, buildTree, buildConstellationTree, catTotals, squarify, fmtBytes, layout, hitTest, trail, isInside, toHex, roundRect, fitText, tipHTML, view };
})();
