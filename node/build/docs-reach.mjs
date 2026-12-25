// The derived fields of docs/docs.csv: `reach` (who can get to a document)
// and `words` (how much of the folder it is). Both are computed from disk
// rather than declared by hand, both are restamped by `npm run docs-reach`,
// and both are gated by docs-registry.test.mjs.
//
// One module and one npm script for two fields, because both write the same
// file: two writers would race on key order and on each other's output. The
// script name predates `words` and is kept, since renaming it would ripple
// through the commit hook, package.json, and CLAUDE.md for no gain.
//
// The documents registry in docs/docs.csv says what each doc IS and how it is
// kept true. Neither answers the question that decides whether a doc does any
// work: can anyone reach it. Measured 2026-07-30 by hand, 22 of the folder's
// markdown files were reachable only by a session that already knew they
// existed, and that number lived in a tracker task where it aged silently.
// This module makes it a derived field, so it is recomputed on every test run
// and cannot drift from the estate.
//
// Five channels, strongest first. A doc gets the strongest that reaches it:
//
//   injected  the portable plugin PUSHES these at a session that lacks them:
//             the invoke-default SessionStart hook prints a directive and
//             the session loads them by invoking /portable:default. Still the
//             strongest channel, because a hook fires it rather than an agent
//             electing it from a description, which is what separates it from
//             `skill` below.
//
//             REDEFINED 2026-09-12, when web-tools dropped the two @-imports
//             that used to be this channel. The key stays `injected` for the
//             reason the `project` key stayed `project`: the value is stamped
//             into a registry other files quote, and a rename buys accuracy in
//             one word at the cost of churn in several. What changed is the
//             mechanism, not the membership, and the honest caveat is that the
//             push is now a request a model can decline rather than a delivery
//             it cannot. python/conventions-delivery.py is what says how often
//             it is taken.
//   project   named by a document that is ALREADY in every session's context:
//             the repo's own CLAUDE.md, or either of the injected two. One hop
//             from every session with no invocation required, so it outranks a
//             skill. Added 2026-08-05, after the first cut reported as orphan
//             four docs that CLAUDE.md names by path: the orphan count was
//             pessimistic, and a count that overstates the problem is corrected
//             for the same reason one that understates it is.
//
//             Widened later the same day to include the injected pair, which
//             the first cut had as sources of nothing. That was incoherent: a
//             link from CONVERSATION.md is read by every session in every repo
//             that installs the set, which is a wider audience than CLAUDE.md
//             reaches, yet it counted for less than a skill mention. The key
//             stays `project` rather than becoming `context`; the value is
//             stamped into a registry other files quote, and the rename buys
//             accuracy in one word at the cost of churn in several.
//   skill     a skill names the path, so invoking that skill pulls the doc.
//             One deliberate act away, and the act is one an agent takes.
//   app       lib/ or pages/ names the path in CODE, so a page reads it at
//             runtime or opens it in the viewer. This channel was invisible
//             until the derivation was written: six docs are reached only this
//             way, all of them manifests the Map view and the Tools view load.
//             A registry that cannot see it cannot show what that work bought.
//   orphan    nothing points here. Not necessarily dead: docs/README.md
//             indexes the whole folder, so an orphan is reachable by someone
//             already browsing docs/. It means no automated channel puts the
//             doc in front of anyone who is not already looking at it.
//
// Precedence is by strength, not by preference: a doc reached both by a skill
// and by the app records `skill`, since that is the channel more likely to
// deliver it to the reader who needs it.
//
// The corpora are deliberately narrow. node/ is excluded: a doc named only by
// a build script or a test is exercised, not read, and counting that would
// report the schemas below as reached when nothing loads them.
//
// ── words ───────────────────────────────────────────────────────────────────
//
// Reach counts files; `words` weighs them, and the two disagree. Measured
// 2026-08-05: the 17 orphans are 40% of the folder's files but 16.7% of its
// words, while docs/APP.md alone is 22%. A tab that could filter to the
// orphans in one tap and could not show that split was answering the smaller
// question loudly. Bloat and unreachability are different failures, and a
// registry that carries only one of them will keep pointing at the tail.
//
// Whitespace-delimited tokens of the file as it sits on disk, markdown and
// JSON alike. Crude on purpose: a prose-aware count would need a parser per
// format, and the field only has to support "which of these is large," which
// survives the crudeness. Frontmatter, code fences, and JSON punctuation are
// all counted, so a schema's number is not comparable to an essay's.
//
// The registry describes itself, so stamping the field changes the file being
// measured: writing 42 words values adds 84 tokens to the registry, and its
// own row would be stale the moment it was written. The stamp therefore runs
// to a fixpoint. It converges in two passes, because the digits of a value do
// not change the token count, and it asserts convergence rather than assuming
// it: a derivation that silently failed to settle would produce a file that
// fails its own test on every other run.

// Run it directly (`npm run docs-reach`) to restamp docs/docs.csv after adding
// a doc, pointing a skill or page at one, or editing any doc's length. Both
// fields are cached copies of the derivation, held to it by
// docs-registry.test.mjs.

import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, writeCsv } from './registries-load.mjs';
import { matcher } from './needles.mjs';
import { keepCount } from './counts.mjs';

// Column order is fixed here so a restamp cannot reorder the file.
const DOC_COLS = ['path', 'subject', 'status', 'reach', 'words', 'maintenance', 'formerly'];
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';

export const CHANNELS = ['injected', 'project', 'skill', 'app', 'orphan'];

// The three the session-start hook fetches. Declared rather than derived: the
// hook that injects them lives in each consuming repo, not in this one.
// docs/CONVENTIONS.md sat here until 2026-09-11, months after the file was
// retired, so the list named one document that does not exist and missed one
// that does. All of these are what the default skill delivers and what the
// invoke-default hook instructs a session to load; none is @-imported any more.
export const INJECTED = ['docs/CONVERSATION.md', 'docs/QUALIFIED-WRITING.md', 'docs/WORKING-MANDATE.md'];

// Documents that are already in a session's context, and so are sources of the
// `project` channel rather than merely targets of it. The root agent
// instructions (not a directory: a nested CLAUDE.md governs its own subtree
// rather than the session) plus the injected documents, which every session reads
// in every repo that installs the set.
const PROJECT_FILES = ['CLAUDE.md', 'AGENTS.md', ...INJECTED];
const SKILL_DIRS = ['.claude/skills', 'skills'];
// The app corpus's boundary and extensions are exported with the scanners
// above: registries-reach.mjs must mean the same thing by "the app".
//
// `app/` joined the list on 2026-08-19, and its absence is the shape of error
// this constant will keep producing: PR #441 moved the app from
// a page under pages/ to app/index.html, and nothing here moved with it, so
// for eleven days the scanners read the app without reading the app's own
// shell. Two registries wore the `no app surface` warning while
// app/index.html fetched them by name, and docs/text-content.md read `orphan`
// on the same evidence. The lesson is not about this directory: a corpus
// boundary written as a literal list cannot notice that the corpus moved, so
// moving a top-level directory means coming here.
export const APP_DIRS = ['lib', 'pages', 'app'];
const SKILL_EXT = new Set(['.md', '.py', '.json', '.mjs']);
export const APP_EXT = new Set(['.js', '.html', '.mjs']);

// A path named in a comment is documentation of the code, not a channel to the
// doc: nothing loads or links it, and a reader of docs/ never sees the mention.
// Stripping comments from the app corpus is what keeps the field honest, and it
// is not hypothetical. Writing the Docs tab's own explanatory paragraph, which
// mentioned docs/README.md in prose, silently moved that file from orphan to
// app until the gate caught it. Skill markdown is NOT stripped: prose in a
// skill is instruction an agent follows, which is exactly the channel.
// Exported (with readCorpus) because registries-reach.mjs derives its
// renders_in field over the same app corpus under the same comment rule; two
// scanners with different rules would disagree about what "the app names it"
// means, which is the drift a single owner exists to prevent.
//
// One left-to-right scan, so whichever opens first wins: a `/*` inside a line
// comment stays in that comment (estate.js writes `surfaces/*.surface` in one,
// and a two-pass version once opened a phantom block there), and a `/*` or
// `//` inside a quoted string stays in the string. The string case is the one
// an alternation of regexes could not see: `'skills/hooks/*-guard.sh'` in
// map.js opened a block that ran to the next `*/`, 1,076 lines later, and map's
// read of state/sessions.json vanished from the census (the snag
// comment-stripper-reads-a-string-as-a-comment). A regex literal is skipped
// whole, so `/\//g` no longer reads as a line comment either.
//
// A template literal is the exception, because CSS and markup live in them:
// a `/* ... */` inside one is a comment there too, and is stripped, but only
// when it opens with a space or a star (a comment, not a `src/*.js` glob) and
// closes before the template does. A `//` in one runs to the line's end or the
// closing backtick, whichever is first. Neither may consume the backtick, so
// the pairing of templates, and everything after it, cannot flip.
//
// A quoted string ends at its line's end even unclosed, so an apostrophe in
// HTML prose misreads one line at most. The `:` guard keeps a URL's `//` in
// unquoted text from reading as a comment.
const REGEX_AFTER = /[(,=:[!&|?{};]$|(?:^|[^\w$])(?:return|typeof|case|in|of|delete|void|throw|yield|await)$/;

export function stripComments(text) {
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  const n = text.length;
  let out = '', from = 0, i = 0;
  const cut = (at, to, keep = '') => { out += text.slice(from, at) + keep; from = to; return to; };
  const tick = (at) => { for (let j = at; j < n; j++) { if (text[j] === '\\') j++; else if (text[j] === '`') return j; } return n; };
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      i = j + 1;
    } else if (c === '`') {
      const close = tick(i + 1);
      let j = i + 1;
      while (j < close) {
        if (text[j] === '\\') j += 2;
        else if (text[j] === '/' && text[j + 1] === '*' && /[\s*]/.test(text[j + 2] || '')) {
          const end = text.indexOf('*/', j + 2);
          j = end > 0 && end < close ? cut(j, end + 2, ' ') : j + 2;
        } else if (text[j] === '/' && text[j + 1] === '/' && text[j - 1] !== ':') {
          const eol = text.indexOf('\n', j);
          j = cut(j, eol < 0 || eol > close ? close : eol);
        } else j++;
      }
      i = close + 1;
    } else if (c === '/' && d === '*') {
      const end = text.indexOf('*/', i + 2);
      i = cut(i, end < 0 ? n : end + 2, ' ');
    } else if (c === '/' && d === '/' && text[i - 1] !== ':') {
      const eol = text.indexOf('\n', i);
      i = cut(i, eol < 0 ? n : eol);
    } else if (c === '/' && REGEX_AFTER.test(text.slice(Math.max(0, i - 8), i).trimEnd())) {
      let j = i + 1, cls = false;
      while (j < n && text[j] !== '\n' && (cls || text[j] !== '/')) {
        if (text[j] === '\\') j++;
        else if (text[j] === '[') cls = true;
        else if (text[j] === ']') cls = false;
        j++;
      }
      i = j + 1;
    } else i++;
  }
  return out + text.slice(from);
}

export function readCorpus(repoRoot, dirs, exts, strip = false) {
  const texts = [];
  const walk = (abs) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const child = path.join(abs, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (exts.has(path.extname(entry.name))) {
        try {
          const raw = readFileSync(child, 'utf8');
          const rel = path.relative(repoRoot, child).split(path.sep).join('/');
          texts.push([rel, strip ? stripComments(raw) : raw]);
        }
        catch { /* unreadable file is simply not a reference */ }
      }
    }
  };
  for (const dir of dirs) {
    const abs = path.join(repoRoot, dir);
    if (existsSync(abs) && statSync(abs).isDirectory()) walk(abs);
  }
  return texts;
}

/**
 * Derive the reach channel for each given document path.
 * @param {string} repoRoot
 * @param {string[]} paths repo-relative document paths
 * @returns {Map<string, {channel: string, via: string｜null}>}
 */
export function deriveReach(repoRoot, paths) {
  const project = PROJECT_FILES
    .map(name => [name, path.join(repoRoot, name)])
    .filter(([, abs]) => existsSync(abs))
    .map(([name, abs]) => [name, readFileSync(abs, 'utf8')]);
  const skills = readCorpus(repoRoot, SKILL_DIRS, SKILL_EXT);
  const app = readCorpus(repoRoot, APP_DIRS, APP_EXT, true);
  const injected = new Set(INJECTED);
  // The first file of each corpus that names a path, found in one scan per file.
  const m = matcher(paths);
  const first = (corpus) => {
    const at = m.within(corpus.map(([, text]) => text));
    return (p) => { const i = at.get(p); return i.length ? corpus[i[0]] : undefined; };
  };
  const inProject = first(project), inSkills = first(skills), inApp = first(app);
  const out = new Map();
  for (const p of paths) {
    if (injected.has(p)) { out.set(p, { channel: 'injected', via: null }); continue; }
    const byProject = inProject(p);
    if (byProject) { out.set(p, { channel: 'project', via: byProject[0] }); continue; }
    const bySkill = inSkills(p);
    if (bySkill) { out.set(p, { channel: 'skill', via: bySkill[0] }); continue; }
    const byApp = inApp(p);
    if (byApp) { out.set(p, { channel: 'app', via: byApp[0] }); continue; }
    out.set(p, { channel: 'orphan', via: null });
  }
  return out;
}

/**
 * Whitespace-delimited token count for each given document path.
 * Reads the file as it currently sits on disk, which is what makes the
 * registry's own row need a fixpoint (see the header).
 * @param {string} repoRoot
 * @param {string[]} paths repo-relative document paths
 * @returns {Map<string, number>}
 */
export function deriveWords(repoRoot, paths) {
  const out = new Map();
  for (const p of paths) {
    let n = 0;
    try { n = readFileSync(path.join(repoRoot, p), 'utf8').split(/\s+/).filter(Boolean).length; }
    catch { /* an unreadable file counts as nothing; the registry test owns its absence */ }
    out.set(p, n);
  }
  return out;
}

// ── CLI: restamp docs/docs.csv ──────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = path.join(repoRoot, 'docs', 'docs.csv');
  const registry = { documents: parseCsv(readFileSync(file, 'utf8')) };
  const paths = registry.documents.map(d => d.path);
  const before = new Map(registry.documents.map(d => [d.path, d.reach]));

  // Stamp to a fixpoint: writing `words` changes the size of docs.csv, which
  // is itself a row. Two passes settle it, five is a generous ceiling, and
  // failing loudly beats emitting a file that fails its own test.
  const MAX_PASSES = 5;
  let passes = 0;
  for (;;) {
    const reach = deriveReach(repoRoot, paths);
    const words = deriveWords(repoRoot, paths);
    let changed = false;
    for (const d of registry.documents) {
      const nextReach = reach.get(d.path).channel;
      const nextWords = keepCount(d.words, words.get(d.path));
      if (d.reach !== nextReach || d.words !== nextWords) changed = true;
      d.reach = nextReach;
      d.words = nextWords;
      // Fixed key order, so a restamp never reshuffles the file.
      const ordered = Object.fromEntries(DOC_COLS.map(k => [k, d[k] ?? '']));
      for (const k of Object.keys(d)) delete d[k];
      Object.assign(d, ordered);
    }
    writeFileSync(file, writeCsv(registry.documents, DOC_COLS));
    passes++;
    if (!changed) break;
    if (passes >= MAX_PASSES) {
      console.error(`docs-reach: derivation did not settle in ${MAX_PASSES} passes`);
      process.exit(1);
    }
  }

  const counts = {};
  const mass = {};
  let total = 0;
  for (const d of registry.documents) {
    counts[d.reach] = (counts[d.reach] || 0) + 1;
    mass[d.reach] = (mass[d.reach] || 0) + d.words;
    total += d.words;
  }
  console.log('docs-reach: ' + CHANNELS
    .map(c => `${counts[c] || 0} ${c} (${Math.round((mass[c] || 0) / total * 100)}%)`)
    .join(', ') + `; ${total.toLocaleString('en-US')} words in ${passes} pass(es)`);
  for (const d of registry.documents) {
    if (before.get(d.path) !== d.reach) {
      console.log(`  moved  ${d.path}: ${before.get(d.path) ?? '(unset)'} -> ${d.reach}`);
    }
  }
}
