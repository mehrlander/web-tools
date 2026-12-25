// docs/floor-anatomy.csv and FLOOR_ANATOMY, its declaration in the file that
// draws each tab (inquiry ui-anatomy-25hs9f, question 5). The Map's
// Anatomy tab draws each floor panel tab's parts, fields and bindings from the
// CSV; these checks hold the declaration to the code it describes, so the
// drawing changes when a tab does:
//
//   1. every FLOOR_VIEWS key has a declaration, and every declaration a key;
//   2. every declared source exists: a web-tools path in this checkout, a
//      web-tools-private path in a checkout beside it (skipped where none is;
//      a field with a `note` saying the file is not written yet is exempt,
//      and one whose key puts it on another branch is looked for there),
//      a template constant and each loader method in fab.js;
//   3. a path a tab's loader names as a string literal is among that tab's
//      declared sources, so a loader that starts reading a new file fails
//      until the declaration says so.
//
// Check 3 reads the loader bodies the declaration names, from the method's
// first line to the next line at its indent that closes it. A path a kit
// builds at run time (WatchFeed.topicPath, for example) is not a literal there
// and goes unseen; the declaration still names it, and check 2 holds it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateRoot, privateSkip } from '../private-root.mjs';
import { FAB, KINDS, floorViews, readDeclaration, floorSource } from '../build/floor-anatomy.mjs';

// fab.js and the files its FLOOR_PARTS and FAB_KITS name.
const src = floorSource(repoRoot);
const VIEWS = floorViews(src);
const DECL = readDeclaration(src);
const HUB = 'mehrlander/web-tools', PRIVATE = 'mehrlander/web-tools-private';
const fields = (d) => (d.parts || []).flatMap(p => (p.fields || []).map(f => ({ part: p.part, ...f })));
const fileSources = (d) => fields(d).filter(f => f.kind === 'file').map(f => f.from);
// The source of a method: its first line through the line that closes it at
// the same indent.
const methodBody = (name) => {
  const m = src.match(new RegExp('^( +)(?:async )?' + name + '\\s*\\([^)]*\\)\\s*\\{\\s*$', 'm'));
  if (!m) return null;
  const start = m.index, end = src.indexOf('\n' + m[1] + '},', start);
  return src.slice(start, end < 0 ? undefined : end);
};
const PATH_LITERAL = /['"`]((?:[\w.-]+\/)+[\w.*-]+\.(?:json|jsonl|csv|md))['"`]/g;

test('every floor tab has a declaration, and every declaration a tab', () => {
  assert.ok(VIEWS.length >= 9, 'FLOOR_VIEWS parsed short: ' + VIEWS.length);
  const keys = VIEWS.map(v => v.key);
  for (const k of keys) assert.ok(DECL[k], `FLOOR_VIEWS has ${k} and FLOOR_ANATOMY does not; declare its parts, fields and bindings`);
  for (const k of Object.keys(DECL)) assert.ok(keys.includes(k), `FLOOR_ANATOMY declares ${k}, which FLOOR_VIEWS does not list`);
  for (const k of keys) {
    const d = DECL[k];
    assert.ok(d.template && d.pattern, `${k}: template and pattern are required`);
    assert.ok(fields(d).length, `${k}: declares no field`);
    for (const f of fields(d)) {
      assert.ok(f.part && f.field, `${k}: a field needs its part and its name`);
      assert.ok(KINDS.includes(f.kind), `${k}.${f.field}: kind ${f.kind} is not one of ${KINDS.join(', ')}`);
      assert.ok(f.from, `${k}.${f.field}: no from`);
    }
  }
});

test('every pattern a tab names is a Body pattern in the UI codebook', () => {
  const codes = readFileSync(path.join(repoRoot, 'data', 'ui-units', 'codes.csv'), 'utf8');
  const body = new Set([...codes.matchAll(/^body,([\w-]+),/gm)].map(m => m[1]));
  for (const [k, d] of Object.entries(DECL)) assert.ok(body.has(d.pattern), `${k}: ${d.pattern} is not a body code in data/ui-units/codes.csv`);
});

// A part is a UI codebook part (data/ui-units/parts.csv, by its name column),
// or Frame: what describes the whole list (a count line, a filter strip, a
// card above the list) is the frame's in the codebook and carries no part
// there, so the declaration names it Frame (inquiry ui-anatomy-25hs9f,
// question 2, settled 2026-12-17).
test('every part a tab names is a codebook part, or Frame', () => {
  const rows = readFileSync(path.join(repoRoot, 'data', 'ui-units', 'parts.csv'), 'utf8').split('\n').slice(1);
  const names = new Set(rows.map(l => l.split(',')[1]).filter(Boolean));
  names.add('Frame');
  for (const [k, d] of Object.entries(DECL))
    for (const p of d.parts || []) assert.ok(names.has(p.part), `${k}: part ${p.part} is not a name in data/ui-units/parts.csv, nor Frame`);
});

test('every declared template and loader is in fab.js', () => {
  for (const [k, d] of Object.entries(DECL)) {
    if (d.template !== 'inline') assert.match(src, new RegExp('^const ' + d.template + ' = ', 'm'), `${k}: template ${d.template} is not a constant in ${FAB} or its FLOOR_PARTS files`);
    assert.ok((d.loaders || []).length, `${k}: names no loader`);
    for (const l of d.loaders || []) assert.ok(methodBody(l), `${k}: loader ${l} is not a method in ${FAB} or its FLOOR_PARTS files`);
  }
});

test('every web-tools source path exists', () => {
  for (const [k, d] of Object.entries(DECL)) for (const s of fileSources(d)) {
    const [repo, p] = s.split(':');
    assert.ok(p, `${k}: file source ${s} is not repo:path`);
    if (repo !== HUB) continue;
    // A {placeholder} names a family of files: its folder must exist.
    assert.ok(existsSync(path.join(repoRoot, p.includes('{') ? p.split('{')[0].replace(/[^/]*$/, '') : p)), `${k}: ${s} does not exist`);
  }
});

// A field whose key says the file is "on the <name> branch" names a file kept
// off main (the workthreads list is on background), so that path is looked
// for on the checkout's origin/<name> rather than in its working tree.
const onBranch = new Map();
for (const d of Object.values(DECL)) for (const f of fields(d)) {
  const m = /\bon the ([\w.-]+) branch\b/.exec(f.key || '');
  if (m && f.kind === 'file') onBranch.set(f.from, m[1]);
}

test('every web-tools-private source path exists', (t) => {
  if (!privateRoot) { t.skip(privateSkip('source path')); return; }
  const git = (...a) => spawnSync('git', ['-C', privateRoot, ...a], { encoding: 'utf8' });
  for (const [k, d] of Object.entries(DECL)) for (const f of fields(d).filter(f => f.kind === 'file' && !f.note)) {
    const s = f.from, [repo, p] = s.split(':');
    if (repo !== PRIVATE) continue;
    // A glob or a {placeholder} names a family of files: its folder must exist.
    const real = /[*{]/.test(p) ? p.slice(0, p.search(/[*{]/)).replace(/[^/]*$/, '') : p;
    const branch = onBranch.get(s);
    if (branch) {
      const ref = `refs/remotes/origin/${branch}`;
      if (git('rev-parse', '--verify', '-q', ref).status !== 0) { t.diagnostic(`${s}: no origin/${branch} in the checkout, so it is not checked`); continue; }
      assert.ok(git('ls-tree', '--name-only', ref, '--', real).stdout.trim(), `${k}: ${s} is not on origin/${branch} in the web-tools-private checkout`);
      continue;
    }
    assert.ok(existsSync(path.join(privateRoot, real)), `${k}: ${s} is not in the web-tools-private checkout`);
  }
});

test('a path a loader names is a declared source of its tab', () => {
  let read = 0;
  for (const [k, d] of Object.entries(DECL)) {
    const declared = fileSources(d).map(s => s.split(':').slice(1).join(':'));
    for (const l of d.loaders || []) {
      for (const m of (methodBody(l) || '').matchAll(PATH_LITERAL)) {
        read++;
        assert.ok(declared.some(p => p === m[1] || p.endsWith('/' + m[1])),
          `${k}: ${l} reads ${m[1]}, which FLOOR_ANATOMY.${k} does not declare as a source`);
      }
    }
  }
  assert.ok(read > 0, 'no loader names a path, so nothing was compared');
});

test('docs/floor-anatomy.csv is current', () => {
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'node', 'build', 'floor-anatomy.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').trim());
});
