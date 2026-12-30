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
//              ../<name>.js in a demo) outside a comment, or builds it from
//              a list or table of names (builtLoads), or the app's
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
import { writeCsv } from './registries-load.mjs';
import { matcher } from './needles.mjs';
import { stripComments } from './docs-reach.mjs';
import { isMain, repoRoot } from '../repo-root.mjs';
import { AHEAD, fabManifest, manifest } from './registrations.mjs';
import { countLines } from './counts.mjs';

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
 * Kit load paths the app's boot script awaits one after another. Its lines are
 * indented once; a load inside a function, made on demand, is deeper.
 */
function appSet(repoRoot) {
  return new Set([...read(repoRoot, 'app/index.html').matchAll(/^ {2}await gh\.load\('(kits\/[\w-]+\.js)'/gm)].map(m => m[1]));
}

// The text of the bracketed literal that opens at or after `at`.
function literalAt(code, at) {
  const from = code.slice(at).search(/\S/) + at;
  if (!'[{'.includes(code[from])) return '';
  let depth = 0, quote = '';
  for (let i = from; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; }
    else if ('\'"`'.includes(c)) quote = c;
    else if ('[{'.includes(c)) depth++;
    else if (']}'.includes(c) && !--depth) return code.slice(from, i + 1);
  }
  return '';
}

/**
 * The kits whose load path a file joins from a name as it runs, as in
 * gh.load('kits/' + kit + '.js'), _need(`kits/${kit}.js`) or a table's
 * 'kits/' + KITS[name] + '.js'. The names are the strings of the list the loop
 * runs over, or of the table, written there or in a const of the file; a name
 * that comes from anywhere else is not read.
 * @param {string} code a file's text, its comments cut
 * @param {Set<string>} names every kit's basename, without .js
 * @returns {Set<string>} load paths, kits/<name>.js
 */
export function builtLoads(code, names) {
  const out = new Set(), read = text => { for (const m of text.matchAll(/(["'`])([\w-]+)(?:\.js)?\1/g)) if (names.has(m[2])) out.add('kits/' + m[2] + '.js'); };
  const held = v => { for (const m of code.matchAll(new RegExp('\\b(?:const|let|var)\\s+' + v.replace(/\$/g, '\\$&') + '\\s*=', 'g'))) read(literalAt(code, m.index + m[0].length)); };
  for (const m of code.matchAll(/(?:\bload|\b_need|\b_selfLoad)\(\s*(?:["'`]kits\/["'`]\s*\+\s*|`kits\/\$\{\s*)([A-Za-z_$][\w$]*)(\s*\[)?/g)) {
    if (m[2]) { held(m[1]); continue; }
    // The nearest loop before the call that names the variable.
    let loop = null;
    for (const f of code.slice(0, m.index).matchAll(/\bfor\s*\(\s*(?:const|let|var)\s+([^;()]*?)\s+of\s+/g))
      if (f[1].match(/[\w$]+/g)?.includes(m[1])) loop = f;
    if (!loop) continue;
    const at = loop.index + loop[0].length, of = code.slice(at).match(/^(?:Object\.\w+\(\s*)?([A-Za-z_$][\w$]*)/);
    if (of) held(of[1]); else read(literalAt(code, at));
  }
  return out;
}

/**
 * Derive every row.
 * @param {string} repoRoot
 * @returns {object[]} rows, sorted by path
 */
export function deriveKits(repoRoot) {
  const files = tracked(repoRoot);
  const kits = files.filter(f => /^lib\/kits\/[\w-]+\.js$/.test(f)).sort();
  // What gh-boot.js pulls in on every page. LOOK_BOOT, declared after these two,
  // loads on demand, and a kit a page pays for only when asked is no boot cost.
  const ghBoot = read(repoRoot, 'lib/gh-boot.js');
  const boot = new Set([...manifest(ghBoot), ...fabManifest(ghBoot)]);
  const app = appSet(repoRoot);
  const tests = files.filter(f => f.startsWith('node/test/')).map(f => read(repoRoot, f)).join('\n');
  const readers = files.filter(f =>
    ['lib/', 'pages/', 'app/', 'docs/prototypes/'].some(d => f.startsWith(d)) &&
    /\.(html|js|mjs)$/.test(f));
  const sources = new Map(readers.map(f => [f, read(repoRoot, f)]));
  const names = [...sources.keys()];
  // A comment that names a kit loads nothing. A demo loads its kit beside it.
  const code = names.map(f => stripComments(f.startsWith('lib/kits/demos/') ? sources.get(f).replace(/(["'])\.\.\/([\w-]+\.js)/g, '$1kits/$2') : sources.get(f)));
  const holders = matcher(kits.map(rel => 'kits/' + path.posix.basename(rel))).within(code);
  const kitNames = new Set(kits.map(rel => path.posix.basename(rel, '.js')));
  code.forEach((text, i) => { for (const load of builtLoads(text, kitNames)) if (!holders.get(load).includes(i)) holders.get(load).push(i); });
  // The app's bundle carries the kits it loads ahead and those build-app.mjs lists, so the page that
  // loads the bundle loads them, with no path of its own to say so.
  const bundled = new Set([...AHEAD, ...[...read(repoRoot, 'node/build/build-app.mjs').matchAll(/['"](kits\/[\w-]+\.js)['"]/g)].map(m => m[1])]);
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
      lines: countLines(src),
      boot: boot.has(load) ? 'yes' : app.has(load) ? 'app' : 'no',
      demo: existsSync(path.join(repoRoot, 'lib/kits/demos', base.replace(/\.js$/, '.html'))) ? 'yes' : 'no',
      users,
      used_by: usedBy.join(';'),
      tested: inTests.has(base) ? 'yes' : 'no',
    };
  });
}

// ── CLI: write docs/kits.csv ───────────────────────────────────────────────

if (isMain(import.meta.url)) {
  const rows = deriveKits(repoRoot);
  writeFileSync(path.join(repoRoot, 'docs', 'kits.csv'), writeCsv(rows, KITS_COLS));
  const n = (k) => rows.filter(r => r[k] === 'yes').length;
  const blank = rows.filter(r => !r.gloss);
  console.log(`kits-index: ${rows.length} kits; ${n('boot')} boot, ${n('demo')} with a demo, ${n('tested')} tested`);
  for (const r of blank) console.log('  no gloss  ' + r.path + '  (the header comment does not open with a sentence)');
}
