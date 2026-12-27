// How content moves and renders (address grammar, delivery modes, toss
// routes), rendered by the app's Map view in its Transport tab. This test is
// what lets the routes live in two places without drifting: docs/routes-routes.csv
// owns the table, toss-render.html keeps an inlined literal so its critical
// render path takes no fetch, and adding a route to one without the other fails
// here. Since 2026-12 node/build/toss-inline.mjs writes that literal from the
// CSV at commit, so this test catches a write that ran no hook.
//
// Four files since 2026-08-18. The three tables (modes, routes, showing
// mechanisms) are CSV registries of their own; docs/routes.json keeps what is
// not a table: the grammar, the parameter precedence, and the showing frame.
//
// Also checks the two claims a reader would otherwise have to trust: every
// renderer and doc the manifest names exists on disk, and every delivery mode
// it describes is a parameter toss-render actually reads.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { fabSource } from './fab-source.mjs';
import { loadKit, makeWindow } from './bootstrap.mjs';

// An independent CSV reader, not the loader under node/build/: this file is a
// gate on what those files hold, so borrowing the parser it checks against
// would let a parser bug agree with itself.
function parseCsv(raw) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (q) {
      if (c === '"' && raw[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter(r => r.length > 1);
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const read = (f) => readFileSync(path.join(repoRoot, 'docs', f), 'utf8');
const manifest = JSON.parse(read('routes.json'));
// The three tables read back onto the manifest object, which is the same shape
// the Map view assembles at load, so every assertion below is written against
// what a reader actually sees.
manifest.modes = parseCsv(read('routes-modes.csv'));
manifest.routes = parseCsv(read('routes-routes.csv'));
manifest.showing.mechanisms = parseCsv(read('showing-mechanisms.csv'));
const tossRender = readFileSync(path.join(repoRoot, manifest.renderer), 'utf8');
// The parameters the page's code reads, its comment lines left out.
const tossParams = new Set([...tossRender.replace(/(^|\s)\/\/.*$/gm, '').matchAll(/\bparam\('([\w-]+)'\)/g)].map(m => m[1]));

// Pull the TOSS_ROUTES literal out of the page source. Deliberately strict
// about the one-line-per-route shape: if the literal is reformatted past what
// this reads, the parse comes back short and the comparison below fails loudly
// rather than silently passing on a partial read.
function inlinedRoutes(src) {
  const block = src.match(/const TOSS_ROUTES = \{([\s\S]*?)\n {2}\};/);
  assert.ok(block, 'TOSS_ROUTES literal not found in ' + manifest.renderer);
  const out = {};
  const row = /'([^']+)':\s*\{\s*repo:\s*'([^']+)',\s*ref:\s*'([^']+)',\s*path:\s*'([^']+)'\s*\}/g;
  for (const [, key, repo, ref, p] of block[1].matchAll(row)) out[key] = { repo, ref, path: p };
  const declared = (block[1].match(/^\s*'[^']+':/gm) || []).length;
  assert.equal(Object.keys(out).length, declared, 'a route line did not parse; check the literal shape');
  return out;
}

test('manifest shape: renderer, grammar, modes, and typed routes', () => {
  assert.equal(manifest.hub, 'mehrlander/web-tools');
  assert.ok(existsSync(path.join(repoRoot, manifest.renderer)), 'renderer missing: ' + manifest.renderer);
  assert.match(manifest.grammar.form, /owner\/repo\[@ref\]:path/);
  assert.ok(manifest.grammar.usedBy.length > 1, 'the grammar is shared, so name where');
  assert.match(manifest.precedence, /fragment first/, 'the read order is the contract; state it');
  assert.ok(manifest.modes.length > 1);
  assert.ok(manifest.routes.length > 0);
  for (const m of manifest.modes) {
    assert.ok(m.param && m.form && m.note, m.param + ': param/form/note');
    assert.ok(['inline', 'reference'].includes(m.carries), m.param + ': carries');
  }
  for (const r of manifest.routes) {
    assert.ok(r.key && r.repo && r.ref && r.path && r.renders, r.key + ': fields');
  }
});

test('the manifest routes and the inlined TOSS_ROUTES literal agree', () => {
  const inlined = inlinedRoutes(tossRender);
  const fromManifest = Object.fromEntries(
    manifest.routes.map(r => [r.key, { repo: r.repo, ref: r.ref, path: r.path }]),
  );
  assert.deepEqual(inlined, fromManifest,
    'docs/routes-routes.csv and the TOSS_ROUTES literal have drifted; the CSV is the owner');
});

test('every renderer and doc the manifest names exists in the repo', () => {
  for (const r of manifest.routes) {
    if (r.repo === manifest.hub) {
      assert.ok(existsSync(path.join(repoRoot, r.path)), 'renderer missing on disk: ' + r.path);
    }
    if (r.doc) assert.ok(existsSync(path.join(repoRoot, r.doc)), 'doc missing on disk: ' + r.doc);
  }
  for (const u of manifest.grammar.usedBy) {
    assert.ok(existsSync(path.join(repoRoot, u.path)), 'grammar reference missing: ' + u.path);
  }
});

test('every described delivery mode is a parameter toss-render reads', () => {
  for (const m of manifest.modes) {
    if (m.param === '<route>') continue;          // the route keys, covered above
    if (m.param === 'src') {                       // the renderer side, not a toss-render param
      assert.match(tossRender, /\?src=\$\{encodeURIComponent\(env\)\}/, 'the ?src= handoff is gone');
      continue;
    }
    assert.ok(tossParams.has(m.param), 'not read by toss-render: ' + m.param);
  }
  // And the other way: a parameter the table leaves out is one the fab would
  // read as a route key. `w` sets the frame's width and delivers nothing.
  const described = new Set([...manifest.modes.map(m => m.param), 'w']);
  assert.deepEqual([...tossParams].filter(p => !described.has(p)), [], 'read by toss-render and in no row of docs/routes-modes.csv');
});

// The fab carries the INVERSE of the route keys: to tell a routed fragment from
// a plain one it only needs to know toss-render's own delivery params, so it
// keeps that short list rather than a copy of the route table. Short and stable
// is not the same as safe, though: adding a delivery mode to toss-render without
// adding it here would make the fab read the new param as a route key and
// mislabel whatever it addressed. So the manifest owns this list too.
test('the fab knows every delivery mode, so it never reads one as a route key', () => {
  const fab = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
  const block = fab.match(/_TOSS_MODES: \[([^\]]*)\]/);
  assert.ok(block, '_TOSS_MODES not found in lib/alpineComponents/fab.js');
  const modes = [...block[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

  const documented = manifest.modes.map(m => m.param)
    .filter(p => p !== '<route>' && p !== 'src');   // a route key, and the renderer side
  for (const p of documented) {
    assert.ok(modes.includes(p), 'the fab would read ' + p + '= as a route key: ' + p);
  }
  // NO EXTRAS NOW, and that pin is worth reading as a change of purpose rather
  // than a tightening. This asserted `['u']` while url's alias was a mode
  // toss-render read and the manifest did not describe: a known one-member gap,
  // pinned so it could not grow. `u` has its own row since 2026-09-17, because
  // `carries` stopped being a note and became the boundary a visit log filters
  // on (lib/kits/visit-log.js, retired 2026-12-15). A mode the table does not describe is invisible
  // to anything reading the table to decide what may be stored, which is the
  // one gap an allowlist cannot fail safe through, so the answer was to
  // describe it rather than to keep pinning it.
  assert.deepEqual(modes.filter(m => !documented.includes(m)), [],
    'the fab reads a delivery mode docs/routes-modes.csv does not describe');
  assert.deepEqual(documented.filter(p => !modes.includes(p)), [],
    'the table describes a mode the fab would read as a route key');
  assert.ok(tossParams.has('u'), 'the u alias is gone; drop its row too');
});

// ── The `showing` block ────────────────────────────────────────────────────
//
// This block exists because 1,589 words of CLAUDE.md, 63% of the file, failed
// to stop the session that was reading them from handing over the wrong link.
// The rule moved into data the app renders (the app's Map view, Showing
// tab), and the doc points there instead of restating it. What the tests below
// hold is the part that would rot silently: a row missing the field that says
// what it CANNOT show is worse than no row, since the whole point of the table
// is the boundaries rather than the recipes.
test('every showing mechanism names its subject, its use and what it misses', () => {
  const s = manifest.showing;
  assert.ok(s, 'docs/routes.json has no showing block');
  assert.ok(s.mechanisms.length >= 5, 'suspiciously few mechanisms');
  for (const m of s.mechanisms) {
    for (const k of ['key', 'label', 'subject', 'use'])
      assert.ok(m[k], `mechanism ${m.key || '?'} is missing ${k}`);
    // `misses` is required and `reaches` is not: the one mechanism that reaches
    // nothing (a shell change aimed at the top-level document) is a real row,
    // and it is the row a reader most needs.
    assert.ok(m.misses, `mechanism ${m.key} does not say what it misses`);
  }
  const keys = s.mechanisms.map(m => m.key);
  assert.equal(new Set(keys).size, keys.length, 'duplicate mechanism key');
});

// The Showing tab's card prints these three cells as short lines over the
// narrative, and they stay short only while a test holds them: the detail a
// session needs belongs in narrative.
test('a mechanism\'s scan cells fit in eight words each', () => {
  for (const m of manifest.showing.mechanisms)
    for (const k of ['use', 'reaches', 'misses']) {
      const n = String(m[k] || '').split(/\s+/).filter(Boolean).length;
      assert.ok(n <= 8, `${m.key}.${k} runs to ${n} words; keep the scan cell to eight and put the rest in narrative`);
    }
});

// ── Subjects: the axis itself, typed ────────────────────────────────────────
//
// docs/subjects.csv is what is on screen, by type. It was the subject axis's
// five strings in routes.json until 2026-09-22, extended with the estate's own
// objects once the FAB needed to caption them. Three things key into it and
// are held here: routes-kinds.subject and showing-mechanisms.subject by key,
// and kits/fab-drawer.js's SUBJECT_ICON literal, which carries the glyph column into a
// component that mounts on any page and cannot fetch the registry each time.
manifest.subjects = parseCsv(read('subjects.csv'));
const subjectKeys = new Set(manifest.subjects.map(t => t.key));
const fabSrc = fabSource();

test('subjects table: fields, and one row per type', () => {
  assert.ok(manifest.subjects.length >= 9, 'suspiciously few subject types');
  for (const t of manifest.subjects)
    for (const k of ['key', 'label', 'needs', 'carrier', 'detect', 'icon', 'gloss'])
      assert.ok(t[k], `subject ${t.key || '?'} is missing ${k}`);
  assert.equal(subjectKeys.size, manifest.subjects.length, 'duplicate subject key');
});

test('every showing mechanism names subject types that exist', () => {
  for (const m of manifest.showing.mechanisms)
    for (const t of m.subject.split(';').filter(Boolean))
      assert.ok(subjectKeys.has(t), `${m.key}: subject "${t}" is not a row of docs/subjects.csv`);
});

// kits/authored-tip.js carries the label and icon columns into the tip on an
// authored label (the kind line), for the same reason SUBJECT_ICON does.
test('the authored-label tip kinds are the subjects table, verbatim', () => {
  const { KIND } = loadKit('authored-tip').AuthoredTip;
  const kinds = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, v.join(' ')]));
  const fromTable = Object.fromEntries(manifest.subjects.map(t => [t.key, t.label + ' ' + t.icon]));
  assert.deepEqual(kinds, fromTable, 'authored-tip.js KIND and docs/subjects.csv label/icon have drifted; the CSV is the owner');
});

test('the FAB glyph literal and the repo-view list are the registries, verbatim', () => {
  const block = fabSrc.match(/const SUBJECT_ICON = \{([\s\S]*?)\};/);
  assert.ok(block, 'SUBJECT_ICON literal not found in lib/kits/fab-drawer.js');
  const icons = Object.fromEntries([...block[1].matchAll(/'?([\w-]+)'?:\s*'([^']+)'/g)].map(m => [m[1], m[2]]));
  const fromTable = Object.fromEntries(manifest.subjects.map(t => [t.key, t.icon]));
  assert.deepEqual(icons, fromTable, 'fab-drawer.js SUBJECT_ICON and docs/subjects.csv icon have drifted; the CSV is the owner');

  const views = fabSrc.match(/const REPO_VIEWS = \[([^\]]*)\];/);
  assert.ok(views, 'REPO_VIEWS literal not found');
  const listed = [...views[1].matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
  const repoGroup = parseCsv(read('app-routes.csv')).filter(r => r.group === 'repo').map(r => r.key).sort();
  assert.deepEqual(listed, repoGroup, 'fab-drawer.js REPO_VIEWS and app-routes.csv group=repo have drifted; the CSV is the owner');
});

// The two CLAUDE.md assertions that used to sit here moved to
// claude-md.test.mjs on 2026-08-05. They are about the agent instructions
// rather than about this manifest, and grouping them under one name here meant
// a size failure arrived wearing a message about the showing material.

// ── docs/showing.md, the copy that had no check ────────────────────────────
// Two paraphrases of the showing mechanisms existed. CLAUDE.md's was checked (pointer plus a word cap, in claude-md.test.mjs);
// showing.md's carried "check: none; the doc itself declares the manifest
// authoritative", and a banner is not a check. The doc grew a full second copy
// of the table under that banner and nothing said so for eleven days.
//
// So showing.md gets the same instrument CLAUDE.md has, for the same reason.
// The ceiling is set with room above the 2026-08-19 chop and well under what
// the file was. If it fails, a mechanism, a boundary or an address is a row in
// showing-mechanisms.csv or a field of the routes.json showing block. Prose
// keeps what no row can hold: a relation between two rows, or a record of what
// a boundary cost to find. Raising the limit requires user approval.
const SHOWING_LIMIT = 1500;

test('docs/showing.md delegates the mechanisms rather than restating them', () => {
  const doc = readFileSync(path.join(repoRoot, 'docs', 'showing.md'), 'utf8');

  assert.match(doc, /showing-mechanisms\.csv/,
    'showing.md no longer points at the file it delegates to');
  assert.match(doc, /routes\.json/,
    'showing.md no longer points at the frame (the routes.json showing block)');

  const words = doc.split(/\s+/).length;
  assert.ok(words < SHOWING_LIMIT,
    `docs/showing.md is ${words} words, over its ${SHOWING_LIMIT}-word ceiling. ` +
    'A mechanism, a boundary or an address is a row in showing-mechanisms.csv ' +
    'or a field of the routes.json showing block. Prose keeps only what no row ' +
    'can hold. Raising the limit requires user approval.');
});

// The one duplicate a word cap cannot see, because it is inside the budget:
// the escape paragraph ("reachable by neither") sat in this file twice,
// verbatim, in two different sections. A file is allowed to restate a rule for
// emphasis; it is not allowed to do so by copy, since the copies then age
// apart inside one document and no cross-file scanner looks within a file.
test('docs/showing.md does not repeat a paragraph within itself', () => {
  const doc = readFileSync(path.join(repoRoot, 'docs', 'showing.md'), 'utf8');
  const paras = doc.split(/\n\s*\n/).map(p => p.trim())
    .filter(p => p.split(/\s+/).length >= 25 && !p.startsWith('|'));
  const seen = new Map();
  for (const p of paras) {
    const norm = p.replace(/\s+/g, ' ').toLowerCase();
    seen.set(norm, (seen.get(norm) || 0) + 1);
  }
  const dupes = [...seen].filter(([, n]) => n > 1).map(([p]) => p.slice(0, 60));
  assert.equal(dupes.join(' | '), '', 'paragraph repeated verbatim: ' + dupes.join(' | '));
});

// ── Kinds: what is being shown, and what that buys once it is on screen ─────
//
// docs/routes-kinds.csv is the fourth file, added 2026-08-31. The three
// above answer how a subject reaches a viewer; this one answers what the
// subject IS, which is the question three separate pieces of code were each
// answering privately: ViewRegistry.READ_MODE (which mode a file opens in),
// the toss routes (which page addresses it), and kits/md-doc.js's declaration
// (what units a note can be pinned to inside it).
//
// The `subject` and `shown_by` columns are the join to the showing frame, and
// `route` is the join to the routes table. They are checked here rather than
// described anywhere, so the association cannot rot into three tables that
// merely sit on one tab.
manifest.kinds = parseCsv(read('routes-kinds.csv'));

const viewerSrc = readFileSync(path.join(repoRoot, 'lib/alpineComponents/viewer.js'), 'utf8');
const { window } = makeWindow();
window.eval(viewerSrc);
const { ViewRegistry } = window;

// Every kind KIND() can return. Collected from its `return '...'` literals,
// which is what makes "the classifier answers something the table does not
// carry" a failure rather than a surprise in the app.
function classifierKinds(src) {
  const block = src.match(/ {2}KIND\(f\) \{([\s\S]*?)\n {2}\},/);
  assert.ok(block, 'KIND(f) not found in lib/alpineComponents/viewer.js');
  // Read whole `return` statements, then the string literals inside them. A
  // bare `/return '(\w+)'/` misses the branch that decides two kinds at once
  // (`return isRowArray(...) ? 'records' : 'tree'`), and missing a branch here
  // would let the classifier answer something no row carries.
  const out = new Set();
  for (const [, stmt] of block[1].matchAll(/return ([^;]+);/g)) {
    for (const [, lit] of stmt.matchAll(/'([^']+)'/g)) out.add(lit);
  }
  return out;
}

test('kinds table: fields, and the subject registry it is written against', () => {
  assert.ok(manifest.kinds.length > 1);
  for (const k of manifest.kinds) {
    assert.ok(k.kind && k.label && k.detect, k.kind + ': kind/label/detect');
    assert.ok(subjectKeys.has(k.subject),
      `${k.kind}: subject "${k.subject}" is not a row of docs/subjects.csv`);
  }
  const keys = manifest.kinds.map(k => k.kind);
  assert.equal(new Set(keys).size, keys.length, 'duplicate kind key');
});

test('every kind joins to the mechanisms and routes beside it', () => {
  const mechanisms = new Set(manifest.showing.mechanisms.map(m => m.key));
  const routes = new Set(manifest.routes.map(r => r.key));
  for (const k of manifest.kinds) {
    assert.ok(k.shown_by.split(';').filter(Boolean).length > 0, `${k.kind}: shown_by names no mechanism`);
    for (const m of k.shown_by.split(';').filter(Boolean)) {
      assert.ok(mechanisms.has(m), `${k.kind}: shown_by names no such mechanism: ${m}`);
    }
    if (k.route) assert.ok(routes.has(k.route), `${k.kind}: route does not exist: ${k.route}`);
    if (k.kit) {
      assert.ok(existsSync(path.join(repoRoot, k.kit)), `${k.kind}: kit missing on disk: ${k.kit}`);
    }
  }
});

test('the kinds table and the viewer classifier agree', () => {
  const fromTable = Object.fromEntries(
    manifest.kinds.filter(k => k.view).map(k => [k.kind, k.view]));
  assert.deepEqual(['csv', 'tsv'].map(ext => ViewRegistry.KIND({ ext })), ['delimited', 'delimited']);
  assert.deepEqual({ ...ViewRegistry.KIND_VIEW }, fromTable,
    'docs/routes-kinds.csv and ViewRegistry.KIND_VIEW have drifted; the CSV is the owner');

  // Every mode a kind names has to be a module the viewer actually has, or the
  // table is promising a view that resolves to the raw fallback.
  const modules = new Set(ViewRegistry.modules.map(m => m.id));
  for (const k of manifest.kinds) {
    if (k.view) assert.ok(modules.has(k.view), `${k.kind}: no such viewer module: ${k.view}`);
  }

  // The classifier may not answer anything the table does not carry, and a row
  // with a view is a row the classifier has to be able to reach.
  const answered = classifierKinds(viewerSrc);
  const tabled = new Set(manifest.kinds.map(k => k.kind));
  for (const a of answered) assert.ok(tabled.has(a), 'KIND() returns an untabled kind: ' + a);
  for (const k of manifest.kinds) {
    if (k.view) assert.ok(answered.has(k.kind), 'no classifier branch reaches kind: ' + k.kind);
  }
});

// Every kit that declares its kind on what it renders inlines that kind's row,
// the way toss-render inlines TOSS_ROUTES: the registry declares, the code carries a copy so no
// render path takes a fetch, and adding to one alone fails here.
function inlinedKind(src, file) {
  const block = src.match(/const KIND = Object\.freeze\(\{([\s\S]*?)\n {2}\}\);/);
  assert.ok(block, 'the KIND literal is gone from ' + file);
  const lit = {};
  for (const [, k, v] of block[1].matchAll(/(\w+):\s*'((?:[^'\\]|\\.)*)'/g)) lit[k] = v.replace(/\\'/g, "'");
  return lit;
}

test('every kit that declares its kind inlines the registry row', () => {
  const declaring = manifest.kinds.filter(k => k.kit
    && /\bsrcDoc\.declare\(/.test(readFileSync(path.join(repoRoot, k.kit), 'utf8')));
  assert.ok(declaring.length >= 2, 'a contract with one implementer is a rename');
  for (const row of declaring) {
    const src = readFileSync(path.join(repoRoot, row.kit), 'utf8');
    const lit = inlinedKind(src, row.kit);
    assert.equal(lit.kind, row.kind, row.kit + ': kind');
    assert.equal(lit.label, row.label, row.kit + ': label');
    assert.equal(lit.aim, row.aim, row.kit + ': aim');
    assert.equal(lit.aimLabel, row.aim_label, row.kit + ': aim_label');
    assert.equal(lit.aimHint, row.aim_hint, row.kit + ': aim_hint');
    assert.equal(lit.aimIcon || '', row.aim_icon, row.kit + ': aim_icon');
    assert.ok(row.unit.startsWith(lit.unit),
      `${row.kit}: unit "${row.unit}" does not open with "${lit.unit}"`);
  }
});

// The optional half of the contract, stated as a check so it cannot quietly
// become mandatory. A kind with an aim has to name what that aim is called,
// what its hint says and what glyph marks it, since kits/annotate.js and
// alpineComponents/fab.js draw the row from those three and an empty one paints
// a blank control. A kind WITHOUT an aim carries none of them: source code
// declines the gesture half because a line range is what an ordinary text
// selection already spans.
//
// THE ICON IS AS MANDATORY AS THE LABEL, and that is the point of the column.
// Both surfaces hardcoded `ph-text-align-left` until 2026-09-06, so a kind
// declaring an aim inherited markdown's glyph with its own name. Making it
// optional here would leave the fallback in place and the same drift with it.
test('a kind names its aim completely, or carries no aim at all', () => {
  for (const k of manifest.kinds) {
    if (k.aim) {
      assert.ok(k.aim_label, k.kind + ': an aim with no label paints a blank row');
      assert.ok(k.aim_hint, k.kind + ': an aim with no hint');
      assert.ok(k.kit, k.kind + ': an aim needs a kit to define its units');
      assert.match(k.aim_icon, /^ph-[a-z0-9-]+$/,
        k.kind + ': an aim needs a phosphor glyph, so both surfaces stop guessing one');
    } else {
      assert.equal(k.aim_label, '', k.kind + ': a label for an aim that does not exist');
      assert.equal(k.aim_hint, '', k.kind + ': a hint for an aim that does not exist');
      assert.equal(k.aim_icon, '', k.kind + ': an icon for an aim that does not exist');
    }
  }
});

// kits/src-doc.js is the one place the aim rule lives, and both conditions have
// to be in it: a kind declaring an aim, and units for that aim to hit. Split
// across the kits it would be re-derived by every kind that ever declares.
test('the aim test is src-doc\'s, and tests both halves', () => {
  const { srcDoc } = loadKit('src-doc');
  const declared = (aim, units) => !!srcDoc.declaredIn({ querySelectorAll: () => [{ __srcDoc: { kind: { aim }, units } }] });
  assert.equal(declared('section', 2), true);
  assert.equal(declared('section', 0), false, 'an aim with nothing to hit');
  assert.equal(declared('', 2), false, 'units with no aim');
});

// The classification policy has ONE owner, and this is the check that keeps it
// that way. It was the Files view's private READ_MODE until 2026-08-15, moved
// to ViewRegistry when the stage wanted it, and a third copy (AUTO_VIEW, on
// pages/data-view.html) went on disagreeing until 2026-08-31: unknown
// extensions, the JSON table test, and the size guard all differed. A private
// re-implementation is what this forbids, by name.
test('no page keeps a private copy of the read-mode policy', async () => {
  // The file host opens each file in whatever mode the policy answers.
  let make;
  window.Alpine = { directive() {}, data: (_, f) => { make = f; } };
  window.eval(readFileSync(path.join(repoRoot, 'lib/alpineComponents/data-view.js'), 'utf8'));
  const viewer = { show() {} };
  const host = Object.assign(make(), { _host: { querySelector: () => ({ __viewer: viewer }) } });
  const names = ['a.csv', 'a.tsv', 'a.json', 'a.md', 'a.py', 'a.html'];
  host.payload = { items: names.map(name => ({ name, content: '[{"a":1}]' })) };
  const policy = ViewRegistry.READ_MODE;
  ViewRegistry.READ_MODE = (f) => 'policy for ' + f.ext;
  try {
    for (const [i, name] of names.entries()) {
      await host.open(i, false);
      const ext = name.slice(2);
      assert.equal(viewer.defaultMode({ ext, content: host.items[i].content }), 'policy for ' + ext);
    }
  } finally { ViewRegistry.READ_MODE = policy; }
  const legacy = readFileSync(path.join(repoRoot, 'pages/data-view.html'), 'utf8');
  assert.doesNotMatch(legacy, /ext === 'csv'|startsWith\('\['\)/, 'the compatibility entry must not classify files');
});
