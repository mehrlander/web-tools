// node/walkthrough-check.mjs: does a pull request that changes a renderable
// carry a Walkthrough line in its PR guide?
//
// The rule (the owner, 2026-12-08): a PR that changes a page or an app view
// carries `👁️‍🗨️ [Walkthrough](<page>#look=<id>)` directly under "## What this
// PR does", inside the guide, the part of the body between `[//]: # (guide)`
// and `[//]: # (/guide)` (docs/CONVERSATION.md, "The PR guide").
//
// Nothing here decides what a renderable is or how a Walkthrough line reads.
// Both come from the kits the FAB floor panel's New list runs on, loaded as
// the browser loads them: kits/recent-renders.js targets() over
// kits/route-activity.js routesTouched() with docs/app-routes.csv and
// docs/vocabularies.csv, and recent-renders.js walkthrough() for the link.
//
// ADVISORY. .github/workflows/walkthrough.yml runs this on every pull request
// and it exits 0 whatever it finds: a missing line is a notice annotation and
// a job summary, never a red check.
//
//   node node/walkthrough-check.mjs [--base <ref>] [--summary <file>]
//
// The body is read from the PR_BODY environment variable, the changed files
// from `git diff --name-only --diff-filter=d <base> HEAD` (default base HEAD^1,
// the base tip under a pull_request merge commit).

import { readFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from './repo-root.mjs';
import { loadKit } from './build/kit-shim.mjs';
import { parseCsv, splitList } from './build/registries-load.mjs';

export const HUB = 'mehrlander/web-tools';

const R = loadKit(repoRoot, 'lib/kits/recent-renders.js').RecentRenders;
const RA = loadKit(repoRoot, 'lib/kits/route-activity.js').routeActivity;

// The route manifest, built by the kit's own builder from the two CSVs, as
// kits/fab-new.js _routeManifest builds it in the browser.
export function routeManifest(root = repoRoot) {
  const rows = (f) => parseCsv(readFileSync(path.join(root, 'docs', f), 'utf8'));
  return RA.manifest(
    rows('app-routes.csv').map(r => ({ ...r, files: splitList(r.files).filter(Boolean), tabs: splitList(r.tabs).filter(Boolean) })),
    rows('vocabularies.csv'));
}

// The renderables a changed-file list reaches in this repo.
export function renderables(files, manifest = routeManifest()) {
  return R.targets(HUB, files, manifest, RA, { hub: HUB });
}

// What the guide says about a Walkthrough. `guide`: the body has both guide
// markers in order. `walk`: the Walkthrough link inside them ('' when none;
// R.walkthrough reads the whole body when markers are missing, so it is
// asked only when they are present). `placed`: the link is under "What this
// PR does", optionally after the capability sentence the guide template shows.
export function guideWalk(body) {
  const text = String(body || '');
  const a = text.indexOf('[//]: # (guide)'), b = text.indexOf('[//]: # (/guide)');
  const guide = a >= 0 && b > a;
  const candidate = guide ? R.walkthrough(text) : '';
  const walk = /[#&?]look=\d{6}-[a-z0-9]{6}(?:&|$)/.test(candidate) ? candidate : '';
  let placed = false;
  if (walk) {
    const lines = text.slice(a, b).split(/\r?\n/);
    const h = lines.findIndex(l => /^#{1,6}\s*What this PR does\s*$/i.test(l.trim()));
    const section = h < 0 ? [] : lines.slice(h + 1).filter(l => l.trim());
    const next = section[0] || '';
    const afterSentence = section[1] || '';
    const isWalk = l => l.includes('[Walkthrough](' + walk + ')');
    placed = isWalk(next) || (!/^\s*(?:#|[-*]|\d+\.)/.test(next) && isWalk(afterSentence));
  }
  return { guide, walk, placed };
}

// The verdict. `state`:
//   'n/a'        no renderable changed, so no line is due
//   'ok'         a renderable changed and the guide has a placed line
//   'misplaced'  the line is in the guide but not directly under the heading
//   'missing'    a renderable changed and the guide has no #look= Walkthrough
//   'no-guide'   a renderable changed and the body has no guide markers
// `notice` is true for the last three. `message` is one line for the
// annotation and the summary.
export function verdict({ files, body, manifest = routeManifest() }) {
  const targets = renderables(files, manifest);
  const names = targets.map(t => t.kind === 'view' ? 'the ' + t.label + ' view' : t.path);
  const { guide, walk, placed } = guideWalk(body);
  const list = names.join(', ');
  if (!targets.length)
    return { state: 'n/a', notice: false, targets, walk,
             message: 'No page or app view changed, so no Walkthrough line is due.' };
  if (!guide)
    return { state: 'no-guide', notice: true, targets, walk,
             message: 'This PR changes ' + list + ' but its body has no guide markers, so it carries no Walkthrough line.' };
  if (!walk)
    return { state: 'missing', notice: true, targets, walk,
             message: 'This PR changes ' + list + ' and its guide has no Walkthrough line with a #look= id under "## What this PR does".' };
  if (!placed)
    return { state: 'misplaced', notice: true, targets, walk,
             message: 'This PR changes ' + list + '. Its guide has a Walkthrough line, but not directly under "## What this PR does".' };
  return { state: 'ok', notice: false, targets, walk,
           message: 'This PR changes ' + list + ' and its guide carries a Walkthrough: ' + walk };
}

function changedFiles(base) {
  const out = execFileSync('git', ['diff', '--name-only', '--diff-filter=d', base, 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  return out.split('\n').map(s => s.trim()).filter(Boolean);
}

// Annotation text: GitHub's workflow commands end a message at a newline and
// treat % specially, so both are escaped.
const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

function main(argv) {
  const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const base = arg('--base', 'HEAD^1');
  const summary = arg('--summary', '');
  const files = changedFiles(base);
  const v = verdict({ files, body: process.env.PR_BODY || '' });
  console.log('Walkthrough check: ' + v.state + '. ' + v.message);
  if (v.notice) console.log('::notice title=Walkthrough line::' + esc(v.message));
  if (summary) {
    const lines = ['## Walkthrough line', '', '**' + v.state + '**: ' + v.message, ''];
    if (v.targets.length) {
      lines.push('Renderables this PR changes:', '');
      for (const t of v.targets) lines.push('- ' + (t.kind === 'view' ? 'view `' + t.id.slice(5) + '` (' + t.label + ')' : '`' + t.path + '`'));
      lines.push('');
    }
    if (v.notice) lines.push('The line goes directly under "## What this PR does": `👁️‍🗨️ [Walkthrough](<page>#look=<id>)`. Advisory: this check never fails a PR.', '');
    appendFileSync(summary, lines.join('\n') + '\n');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main(process.argv.slice(2));
