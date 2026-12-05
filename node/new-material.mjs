#!/usr/bin/env node
// The New badge's candidates for a merged pull request (inquiry
// new-badge-k5o3y2, question 6, position C): what the merge added or changed,
// derived here, then confirmed by the merging session as rows of
// data/new-material.csv.
//
//   npm run new-material -- <n> [<n> …]     candidates as CSV rows, on stdout
//
// A UI unit (data/ui-units/units.csv) is a candidate when the pull request
//   added its row to units.csv, or
//   changed one of its own files: a `files` entry of a unit whose
//   `attribution` is `declared` or `derived`, and which no other unit lists.
//   A `shared` or `shell` file serves many units, so a change to it names
//   none of them, and the session
//   adds the unit it meant by hand (data/new-material.csv may name a unit
//   units.csv does not list, such as web-tools:shell/dock).
//
// Each row carries the guide's "What this PR does" sentence and the newest
// Claude-Session trailer on the pull request's commits. The inquiry and look
// columns are left for the session, and `confirmed` stays blank until it
// keeps the row. Reads GitHub through the gh CLI.
import { execFileSync } from 'node:child_process';
import { loadKit } from './build/kit-shim.mjs';
import { repoRoot } from './repo-root.mjs';

const ROOT = repoRoot;
const Csv = loadKit(ROOT, 'lib/kits/csv.js').Csv;
const REPO = 'mehrlander/web-tools';
const api = path => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 << 20 }));
const raw = (ref, path) => {
  try { return execFileSync('gh', ['api', `repos/${REPO}/contents/${path}?ref=${ref}`, '-H', 'Accept: application/vnd.github.raw'], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
  catch { return ''; }
};
const cell = v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);

export function guideLine(body) {
  const m = String(body || '').match(/## What this PR does\s*\n+([^\n]+)/);
  return m ? m[1].trim() : '';
}

// Units the change names: rows new to units.csv, then units whose own files it touched.
export function candidates({ before, after, files }) {
  const had = new Set(Csv.rows(before).map(r => r.unit));
  const rows = Csv.rows(after);
  const out = new Map();
  for (const r of rows) if (!had.has(r.unit)) out.set(r.unit, 'added');
  // A file several units list is shared in fact, whatever a row's attribution
  // says (estate.js is `declared` by every Activity pane), so only a file one
  // unit claims names that unit.
  const claims = new Map();
  for (const r of rows) for (const f of Csv.list(r.files)) claims.set(f, (claims.get(f) || 0) + 1);
  const touched = new Set(files.filter(f => claims.get(f) === 1));
  for (const r of rows) {
    if (out.has(r.unit) || !['declared', 'derived'].includes(r.attribution)) continue;
    if (Csv.list(r.files).some(f => touched.has(f))) out.set(r.unit, 'changed');
  }
  return out;
}

function main(nums) {
  const head = ['pr', 'unit', 'merged', 'line', 'inquiry', 'look', 'session', 'confirmed'];
  console.log(head.join(','));
  for (const n of nums) {
    const pr = api(`repos/${REPO}/pulls/${n}`);
    if (!pr.merged_at) { console.error(`#${n}: not merged`); continue; }
    const files = api(`repos/${REPO}/pulls/${n}/files?per_page=100`).map(f => f.filename);
    const units = candidates({
      before: raw(pr.base.sha, 'data/ui-units/units.csv'),
      after: raw(pr.merge_commit_sha, 'data/ui-units/units.csv'),
      files,
    });
    const msgs = api(`repos/${REPO}/pulls/${n}/commits?per_page=100`).map(c => c.commit.message);
    const session = (msgs.reverse().join('\n').match(/Claude-Session: https:\/\/claude\.ai\/code\/(session_\w+)/) || [])[1] || '';
    if (!units.size) console.error(`#${n}: no unit derived; add the one the change meant by hand`);
    for (const [unit, why] of units) {
      console.error(`#${n}: ${unit} (${why})`);
      console.log([`${REPO}#${n}`, unit, pr.merged_at.slice(0, 10), guideLine(pr.body), '', '', session, ''].map(cell).join(','));
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const nums = process.argv.slice(2).filter(a => /^\d+$/.test(a));
  if (!nums.length) { console.error('usage: npm run new-material -- <pr number> […]'); process.exit(2); }
  main(nums);
}
