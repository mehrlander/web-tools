// Verifies kits/treemap.js: the category taxonomy, tree build (rollups,
// sorting, parents), catTotals aggregation, the squarified layout's tiling
// invariants (area conservation, containment, no overlap), fmtBytes, and the
// shared renderer's pure parts: nested layout, hit-testing and the breadcrumb.
// Loaded via the bootstrap's loadKit (the gh.load shape), so what's tested is
// the artifact pages run. Fixtures are inlined.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const { treemap } = loadKit('treemap.js');

const ENTRIES = [
  { path: 'README.md', type: 'blob', size: 100 },
  { path: 'lib/a.js', type: 'blob', size: 500 },
  { path: 'lib/b.js', type: 'blob', size: 300 },
  { path: 'lib/kits/deep.js', type: 'blob', size: 200 },
  { path: 'pages/x.html', type: 'blob', size: 400 },
  { path: 'pages/thumbs/x.png', type: 'blob', size: 900 },
  { path: 'lib', type: 'tree' },            // tree entries are ignored
  { path: 'sub/module', type: 'commit' },   // submodules too
  { path: 'data.json', type: 'blob' },      // missing size → 0
];

test('kit surface', () => {
  for (const k of ['CATS', 'categorize', 'buildTree', 'buildConstellationTree', 'catTotals', 'squarify', 'fmtBytes', 'layout', 'hitTest', 'trail', 'isInside', 'view']) {
    assert.ok(treemap[k], `treemap.${k} present`);
  }
  assert.deepEqual(Object.keys(treemap.CATS),
    ['code', 'docs', 'data', 'markup', 'media', 'styles', 'other']);
});

test('categorize: extensions, special names, fallbacks', () => {
  const c = treemap.categorize;
  assert.equal(c('app.js'), 'code');
  assert.equal(c('APP.TSX'), 'code');
  assert.equal(c('notes.md'), 'docs');
  assert.equal(c('feed.json'), 'data');
  assert.equal(c('index.html'), 'markup');
  assert.equal(c('logo.svg'), 'media');
  assert.equal(c('site.css'), 'styles');
  assert.equal(c('LICENSE'), 'docs');
  assert.equal(c('Dockerfile'), 'code');
  assert.equal(c('.gitignore'), 'other');   // leading dot ≠ extension
  assert.equal(c('mystery.xyz'), 'other');
  assert.equal(c('noext'), 'other');
});

test('buildTree: hierarchy, rollups, sort, parents', () => {
  const root = treemap.buildTree(ENTRIES, 'fixture');
  assert.equal(root.name, 'fixture');
  assert.equal(root.size, 2400);
  assert.equal(root.fileCount, 7);
  assert.equal(root.dirCount, 4); // lib, lib/kits, pages, pages/thumbs

  const lib = root.children.find(c => c.name === 'lib');
  assert.ok(lib.isDir);
  assert.equal(lib.size, 1000);
  assert.equal(lib.fileCount, 3);
  assert.equal(lib.dirCount, 1);
  assert.equal(lib.parent, root);

  // children sorted by size desc
  const sizes = root.children.map(c => c.size);
  assert.deepEqual(sizes, [...sizes].sort((a, b) => b - a));

  // deep file wired with path + parent chain
  const kits = lib.children.find(c => c.name === 'kits');
  const deep = kits.children[0];
  assert.equal(deep.path, 'lib/kits/deep.js');
  assert.equal(deep.parent.parent.parent, root);

  // non-blob entries ignored; sizeless blob defaults to 0
  assert.ok(!root.children.find(c => c.name === 'module'));
  assert.equal(root.children.find(c => c.name === 'data.json').size, 0);
});

test('catTotals aggregates bytes and files per category', () => {
  const root = treemap.buildTree(ENTRIES, 'fixture');
  const t = treemap.catTotals(root);
  assert.deepEqual(t.code, { bytes: 1000, files: 3 });
  assert.deepEqual(t.docs, { bytes: 100, files: 1 });
  assert.deepEqual(t.markup, { bytes: 400, files: 1 });
  assert.deepEqual(t.media, { bytes: 900, files: 1 });
  assert.deepEqual(t.data, { bytes: 0, files: 1 });
  assert.equal(t.styles, undefined);
});

test('squarify: tiles the rect exactly, in proportion, without overlap', () => {
  const weights = [6, 6, 4, 3, 2, 2, 1];
  const items = weights.map(w => ({ weight: w }));
  const X = 10, Y = 20, W = 240, H = 100;
  const rects = treemap.squarify(items, X, Y, W, H);
  assert.equal(rects.length, items.length);

  const total = weights.reduce((a, b) => a + b, 0);
  let areaSum = 0;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    // containment (allow float fuzz)
    assert.ok(r.x >= X - 1e-6 && r.y >= Y - 1e-6, `rect ${i} inside origin`);
    assert.ok(r.x + r.w <= X + W + 1e-6 && r.y + r.h <= Y + H + 1e-6, `rect ${i} inside extent`);
    // area proportional to weight
    const share = (r.w * r.h) / (W * H);
    assert.ok(Math.abs(share - weights[i] / total) < 1e-6, `rect ${i} area ∝ weight`);
    areaSum += r.w * r.h;
  }
  assert.ok(Math.abs(areaSum - W * H) < 1e-6, 'tiling conserves area');

  // no pairwise overlap
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      const overlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
                      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      assert.ok(overlap < 1e-6, `rects ${i}/${j} overlap`);
    }
  }
});

test('squarify: aspect ratios beat naive slicing', () => {
  // equal weights in a square → squarified must not produce 1×16 slivers
  const items = Array.from({ length: 16 }, () => ({ weight: 1 }));
  const rects = treemap.squarify(items, 0, 0, 400, 400);
  const worst = Math.max(...rects.map(r => Math.max(r.w / r.h, r.h / r.w)));
  assert.ok(worst <= 3, `worst aspect ratio ${worst.toFixed(2)} ≤ 3`);
});

test('squarify: degenerate inputs', () => {
  assert.deepEqual(treemap.squarify([], 0, 0, 100, 100), []);
  const zeros = treemap.squarify([{ weight: 0 }, { weight: 0 }], 0, 0, 100, 100);
  assert.equal(zeros.length, 2);
  for (const r of zeros) assert.equal(r.w * r.h, 0);
  // one giant + many tiny stays finite and contained
  const skew = [{ weight: 1e9 }, ...Array.from({ length: 50 }, () => ({ weight: 1 }))];
  const rects = treemap.squarify(skew, 0, 0, 300, 200);
  for (const r of rects) {
    assert.ok(Number.isFinite(r.x + r.y + r.w + r.h), 'finite rects');
    assert.ok(r.w >= 0 && r.h >= 0, 'non-negative extents');
  }
});

test('squarify scales: 10k items lay out fast and completely', () => {
  const items = Array.from({ length: 10000 }, (_, i) => ({ weight: 10000 - i }));
  const t0 = performance.now();
  const rects = treemap.squarify(items, 0, 0, 1920, 1080);
  const ms = performance.now() - t0;
  assert.equal(rects.length, 10000);
  assert.ok(ms < 2000, `10k layout took ${ms.toFixed(0)}ms`);
});

test('fmtBytes', () => {
  assert.equal(treemap.fmtBytes(0), '0 B');
  assert.equal(treemap.fmtBytes(1023), '1023 B');
  assert.equal(treemap.fmtBytes(1024), '1.0 KB');
  assert.equal(treemap.fmtBytes(6672908), '6.4 MB');
  assert.equal(treemap.fmtBytes(2 ** 31), '2.0 GB');   // Traffic.fmtBytes' rule since 2026-10-24
});

test('buildConstellationTree: builds estate dirs, remainder slice, fallbacks, and catTotals', () => {
  const payload = {
    owner: 'mehrlander',
    repos: [
      {
        name: 'small-repo',
        full_name: 'mehrlander/small-repo',
        head_bytes: 1000,
        file_count: 10,
        categories: { docs: { bytes: 700, files: 7 }, code: { bytes: 300, files: 3 } },
        top_folders: [
          { path: '(root)', bytes: 200, files: 2, primary_cat: 'unknown-cat' },
          { path: 'notes', bytes: 500, files: 5, primary_cat: 'docs' },
        ],
      },
      {
        name: 'big-repo',
        head_bytes: 5000,
        file_count: 25,
        categories: { code: { bytes: 5000, files: 25 } },
        top_folders: [
          { path: 'src', bytes: 5000, files: 25, primary_cat: 'code' },
        ],
      },
      { name: 'empty-repo', head_bytes: 0, file_count: 0, top_folders: [] },
    ],
  };
  const root = treemap.buildConstellationTree(payload);
  assert.equal(root.name, 'mehrlander');
  assert.equal(root.isConstellation, true);
  assert.equal(root.dirCount, 2);
  assert.equal(root.size, 6000);
  assert.equal(root.fileCount, 35);
  assert.deepEqual(root.children.map(c => c.name), ['big-repo', 'small-repo']);

  const small = root.children[1];
  assert.equal(small.fullName, 'mehrlander/small-repo');
  assert.deepEqual(small.children.map(c => c.name), ['notes', '(other folders)', '(root)']);
  const otherSlice = small.children[1];
  assert.equal(otherSlice.size, 300);
  assert.equal(otherSlice.fileCount, 3);
  assert.equal(otherSlice.cat, 'docs');
  assert.equal(otherSlice.folderPath, '');
  const rootSlice = small.children[2];
  assert.equal(rootSlice.cat, 'other');
  assert.equal(rootSlice.folderPath, '');

  const totals = treemap.catTotals(root);
  assert.deepEqual(totals.code, { bytes: 5000, files: 25 });
  assert.deepEqual(totals.docs, { bytes: 800, files: 8 });
  assert.deepEqual(totals.other, { bytes: 200, files: 2 });

  const emptyRoot = treemap.buildConstellationTree(null);
  assert.equal(emptyRoot.name, 'constellation');
  assert.equal(emptyRoot.children.length, 0);
});

// ── The shared renderer's pure parts: nested layout, hit-testing, breadcrumb ──
const DIR_ADAPTER = { weight: n => n.size, isGroup: n => n.isDir, children: n => n.children };

test('layout: groups before their children, a header on each roomy group, leaves tile inside', () => {
  const root = treemap.buildTree(ENTRIES, 'repo');
  const sc = treemap.layout(root, 0, 0, 600, 400, DIR_ADAPTER);
  // Drawing order: every node's op comes after its parent's group op.
  const at = new Map(sc.ops.map((op, i) => [op.node, i]));
  for (const op of sc.ops) if (op.node.parent) assert.ok(at.get(op.node.parent) < at.get(op.node), op.node.path + ' after its parent');
  assert.equal(sc.ops[0].node, root);
  assert.equal(sc.ops[0].header, false, 'the root draws no header');
  const lib = root.children.find(c => c.name === 'lib');
  const libOp = sc.ops.find(o => o.node === lib);
  assert.equal(libOp.kind, 'group');
  assert.equal(libOp.header, true);
  // Its zoom target is the 17px header strip, not the whole box.
  const z = sc.groups.find(g => g.node === lib);
  assert.deepEqual([z.x, z.y, z.w, z.h], [libOp.x, libOp.y, libOp.w, 17]);
  // Every leaf sits inside its group's box.
  for (const f of sc.leaves) {
    const r = sc.rects.get(f.node.parent);
    assert.ok(f.x >= r.x - 1e-6 && f.y >= r.y - 1e-6 && f.x + f.w <= r.x + r.w + 1e-6 && f.y + f.h <= r.y + r.h + 1e-6, f.node.path + ' inside its group');
  }
  // Zero-weight files are left out.
  assert.ok(!sc.leaves.some(f => f.node.name === 'data.json'));
});

test('layout: asLeaf caps the depth, drawing a group as one tile', () => {
  const root = treemap.buildTree(ENTRIES, 'repo');
  const sc = treemap.layout(root, 0, 0, 600, 400, { ...DIR_ADAPTER, asLeaf: (n, depth) => depth > 1 });
  const kits = root.children.find(c => c.name === 'lib').children.find(c => c.name === 'kits');
  assert.ok(sc.leaves.some(f => f.node === kits), 'lib/kits is a tile');
  assert.ok(!sc.leaves.some(f => f.node.path === 'lib/kits/deep.js'), 'its file is not drawn');
});

test('layout: a group too small for a header is one zoom target', () => {
  const root = treemap.buildTree(ENTRIES, 'repo');
  const sc = treemap.layout(root, 0, 0, 60, 40, DIR_ADAPTER);
  const bare = sc.ops.filter(o => o.kind === 'group' && !o.header && o.node !== root);
  assert.ok(bare.length > 0);
  for (const op of bare) {
    const g = sc.groups.find(g => g.node === op.node);
    assert.deepEqual([g?.x, g?.y, g?.w, g?.h], [op.x, op.y, op.w, op.h]);
  }
});

test('hitTest: a leaf wins over the group under it; the deepest group header wins', () => {
  const root = treemap.buildTree(ENTRIES, 'repo');
  const sc = treemap.layout(root, 0, 0, 600, 400, DIR_ADAPTER);
  const f = sc.leaves[0];
  const hit = treemap.hitTest(sc, f.x + f.w / 2, f.y + f.h / 2);
  assert.equal(hit.kind, 'leaf');
  assert.equal(hit.node, f.node);
  const lib = root.children.find(c => c.name === 'lib');
  const kits = lib.children.find(c => c.name === 'kits');
  const kz = sc.groups.find(g => g.node === kits);
  const kHit = treemap.hitTest(sc, kz.x + 2, kz.y + 2);
  assert.equal(kHit.kind, 'group');
  assert.equal(kHit.node, kits, 'the nested header, not lib');
  const lz = sc.groups.find(g => g.node === lib);
  assert.equal(treemap.hitTest(sc, lz.x + 2, lz.y + 2).node, lib);
  // Too small for headers, lib's whole box is its target and holds kits's; the
  // corner of kits's frame is in both.
  const small = treemap.layout(root, 0, 0, 60, 40, DIR_ADAPTER);
  const [lib2, kits2] = [lib, kits].map(n => small.groups.find(g => g.node === n));
  assert.ok(kits2.x > lib2.x && kits2.x < lib2.x + lib2.w && kits2.y > lib2.y && kits2.y < lib2.y + lib2.h);
  assert.equal(treemap.hitTest(small, kits2.x + 0.1, kits2.y + 0.1).node, kits);
  // Edges are half-open: x + w is outside.
  const edge = treemap.hitTest(sc, f.x + f.w, f.y + 1);
  assert.notEqual(edge?.node, f.node);
  assert.equal(treemap.hitTest(sc, -5, -5), null);
});

test('trail and isInside: the breadcrumb from the root down', () => {
  const root = treemap.buildTree(ENTRIES, 'repo');
  const kits = root.children.find(c => c.name === 'lib').children.find(c => c.name === 'kits');
  assert.deepEqual(treemap.trail(kits).map(n => n.name), ['repo', 'lib', 'kits']);
  assert.deepEqual(treemap.trail(root).map(n => n.name), ['repo']);
  assert.ok(treemap.isInside(kits, root));
  assert.ok(treemap.isInside(kits, kits));
  assert.ok(!treemap.isInside(root, kits));
  // A caller's own parent link.
  const P = new Map([['c', 'b'], ['b', 'a']]);
  assert.deepEqual(treemap.trail('c', n => P.get(n)), ['a', 'b', 'c']);
});
