// The kits registry, docs/kits.csv: one row per logic module on the kit shelf
// (lib/kits/*.js), every field derived from the tree.
//
// The shelf held 68 kits on 2026-09-05 and the app showed none of them: the
// Map view had a tab for the harness, the tests, the docs and the skills, and
// the layer the pages are actually built from was reachable only through a
// hand-kept demo index that still linked kits/ at the repo root, a path that
// stopped existing on 2026-08-08. This registry is the accounting the Map
// view's Kits tab renders, and unlike docs/harness.csv it authors nothing: a
// kit's header comment is its authoritative doc (lib/kits/README.md says so),
// so the one prose field here (gloss) is READ OFF that comment rather than typed a
// second time. A kit whose header does not open with a sentence shows a blank
// gloss, which is the ledger figure this tab exists to show, and the fix
// is in the kit file rather than here.
//
// Derived, never authored:
//
//   namespace  the last `window.<name> =` assignment in the file, which the
//              shelf's shape rule makes the public handle (README, rule 3)
//   gloss      the first sentence of the leading comment block, the kit's own
//              filename prefix stripped; blank where the file opens with code
//   lines      file length
//   boot       yes when gh-boot.js's BOOT manifest or FAB_BOOT loads it on
//              every chain-boot page, app when app/index.html loads it each
//              time the app opens, else no: a fact about cost, not about the
//              folder
//   demo       yes when lib/kits/demos/<name>.html exists
//   users      how many other files under lib/, pages/, app/ and
//              docs/prototypes/ load the kit:
//              their code names its load path (kits/<name>.js, or
//              ../<name>.js in a demo) outside a comment, or the app's
//              bundle lists it (build-app.mjs); the demo counts, the kit
//              itself does not
//   used_by    those files, `;`-joined, so a reader can tell which pages
//              and components a kit reaches (lib/kits/page-reach.js)
//   tested     its basename appears in a file under node/test/
//
// docs/commit-rules.csv has it written on main; `npm run kits-index` writes it here.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeCsv } from './registries-load.mjs';
import { matcher } from './needles.mjs';
import { stripComments } from './docs-reach.mjs';
import { repoRoot } from '../repo-root.mjs';

// Fixed here so a restamp cannot reorder the file.
export const KITS_COLS = ['path', 'namespace', 'gloss', 'lines', 'boot', 'demo', 'users', 'used_by', 'tested'];

const HEADLINE_MAX = 160;

function tracked(repoRoot) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0').filter(Boolean);
}

const read = (repoRoot, rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

/** The leading `//` comment block of a source file, as one paragraph. */
function leadingComment(src) {
  const out = [];
  // Strip the platform newline before matching. With CRLF, splitting on only
  // `\n` leaves `\r` at the end of every line, and `.` cannot consume that
  // line terminator. The result was a blank gloss for every existing kit when
  // this generator ran on Windows.
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\s*\/\/ ?(.*)$/);
    if (!m) break;
    out.push(m[1]);
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * The first sentence of a kit's header, the filename prefix and any box-art
 * rule stripped. `kits/peek.js — what is under the pointer, and what contains
 * it.` reads `what is under the pointer, and what contains it.`
 */
export function headlineOf(src, base, max = HEADLINE_MAX) {
  let text = leadingComment(src);
  if (!text) return '';
  text = text.replace(/^[─\-=\s]+/, '').replace(/[─]{3,}.*$/, '').trim();
  const name = base.replace(/\.js$/, '');
  // The prefix is the filename AND a separator: `csv.js —`, `peek.js:`,
  // `kits/land.js —`. A bare name is left alone, or `CSV, small and shared.`
  // would lose its subject to a prefix it never carried.
  const safe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const prefix = new RegExp('^(?:lib/)?(?:kits/)?' + safe + '(?:\\.js)?\\s*[—:\\-]+\\s*', 'i');
  text = text.replace(prefix, '');
  // The first sentence: up to a period followed by a space or the end. A
  // period inside a path or a version (`idb-keyval`, `.docx`) is not followed
  // by a space, so it survives.
  const m = text.match(/^(.*?[.!?])(?:\s|$)/);
  let first = (m ? m[1] : text).trim();
  if (first.length > max) first = first.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return first;
}

/**
 * The public namespace: the last top-level `window.<name> =` in the file. A file
 * with no wrapper function writes it at the line's start; in one with a wrapper,
 * the last at any indent is read.
 */
export function namespaceOf(src) {
  let last = '';
  for (const m of src.matchAll(/^window\.([A-Za-z_$][\w$]*)\s*=[^=]/gm)) last = m[1];
  if (last) return last;
  for (const m of src.matchAll(/^\s*(?:window|globalThis|root)\.([A-Za-z_$][\w$]*)\s*=[^=]/gm)) last = m[1];
  return last;
}

/**
 * Kit load paths gh-boot.js pulls in on every page (BOOT plus FAB_BOOT). Read
 * from those two declarations only: LOOK_BOOT, declared after them, loads on
 * demand, and a kit a page pays for only when asked is not a boot cost.
 */
function bootSet(repoRoot) {
  const src = read(repoRoot, 'lib/gh-boot.js');
  const start = src.indexOf('const BOOT = [');
  const fab = src.indexOf('const FAB_BOOT = {');
  const manifest = start === -1 || fab === -1 ? src : src.slice(start, src.indexOf('\n};', fab) + 3);
  const out = new Set();
  for (const m of manifest.matchAll(/['"](kits\/[\w-]+\.js)['"]/g)) out.add(m[1]);
  return out;
}

/**
 * Kit load paths the app's boot script awaits one after another. Its lines are
 * indented once; a load inside a function, made on demand, is deeper.
 */
function appSet(repoRoot) {
  return new Set([...read(repoRoot, 'app/index.html').matchAll(/^ {2}await gh\.load\('(kits\/[\w-]+\.js)'/gm)].map(m => m[1]));
}

/**
 * Derive every row.
 * @param {string} repoRoot
 * @returns {object[]} rows, sorted by path
 */
export function deriveKits(repoRoot) {
  const files = tracked(repoRoot);
  const kits = files.filter(f => /^lib\/kits\/[\w-]+\.js$/.test(f)).sort();
  const boot = bootSet(repoRoot), app = appSet(repoRoot);
  const tests = files.filter(f => f.startsWith('node/test/')).map(f => read(repoRoot, f)).join('\n');
  const readers = files.filter(f =>
    ['lib/', 'pages/', 'app/', 'docs/prototypes/'].some(d => f.startsWith(d)) &&
    /\.(html|js|mjs)$/.test(f));
  const sources = new Map(readers.map(f => [f, read(repoRoot, f)]));
  const names = [...sources.keys()];
  // A comment that names a kit loads nothing. A demo loads its kit beside it.
  const code = names.map(f => stripComments(f.startsWith('lib/kits/demos/') ? sources.get(f).replace(/(["'])\.\.\/([\w-]+\.js)/g, '$1kits/$2') : sources.get(f)));
  const holders = matcher(kits.map(rel => 'kits/' + path.posix.basename(rel))).within(code);
  // The app's bundle carries the kits build-app.mjs lists, so the page that
  // loads the bundle loads them, with no path of its own to say so.
  const bundled = new Set([...read(repoRoot, 'node/build/build-app.mjs').matchAll(/['"](kits\/[\w-]+\.js)['"]/g)].map(m => m[1]));
  const inTests = matcher(kits.map(rel => path.posix.basename(rel))).present(tests);

  return kits.map(rel => {
    const src = sources.get(rel) ?? read(repoRoot, rel);
    const base = path.posix.basename(rel);
    const load = 'kits/' + base;
    const usedBy = [...new Set([...holders.get(load).filter(i => names[i] !== rel).map(i => names[i]), ...(bundled.has(load) ? ['app/index.html'] : [])])].sort();
    const users = usedBy.length;
    return {
      path: rel,
      namespace: namespaceOf(src),
      gloss: headlineOf(src, base),
      lines: src.split('\n').length,
      boot: boot.has(load) ? 'yes' : app.has(load) ? 'app' : 'no',
      demo: existsSync(path.join(repoRoot, 'lib/kits/demos', base.replace(/\.js$/, '.html'))) ? 'yes' : 'no',
      users,
      used_by: usedBy.join(';'),
      tested: inTests.has(base) ? 'yes' : 'no',
    };
  });
}

// ── CLI: write docs/kits.csv ───────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const rows = deriveKits(repoRoot);
  writeFileSync(path.join(repoRoot, 'docs', 'kits.csv'), writeCsv(rows, KITS_COLS));
  const n = (k) => rows.filter(r => r[k] === 'yes').length;
  const blank = rows.filter(r => !r.gloss);
  console.log(`kits-index: ${rows.length} kits; ${n('boot')} boot, ${n('demo')} with a demo, ${n('tested')} tested`);
  for (const r of blank) console.log('  no gloss  ' + r.path + '  (the header comment does not open with a sentence)');
}
