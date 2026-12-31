// skills/hooks/doc-route.py: where a documentation file is edited, asked by the
// PreToolUse hook before the first edit, by commit-consent.py at a commit, and
// by CI on a pull request. Each case is a throwaway origin, a clone of it, and
// where a case needs one a store beside the clone, since the router reads only
// local git objects: staging refs from refs/remotes/origin, held doc releases
// from the store's origin/main. The one network read, whether a staging
// branch has an open pull request, goes to a fake `gh` first on PATH that
// answers from `prs` (a staged branch not named there has an open one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, chmodSync, readFileSync, statSync, utimesSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { until } from './bootstrap.mjs';
import { GIT_ENV, git, gitWith, put, scratch, scratchRepo } from './scratch-git.mjs';

const ROUTER = join(repoRoot, 'skills/hooks/doc-route.py');
const GATE = join(repoRoot, 'skills/hooks/commit-consent.py');
// The fake gh: `gh api repos/o/r/pulls?...head=o%3A<branch>` prints one open
// pull request, none, or fails, by PRS[branch]: 'open' (the default), 'closed',
// 'merged', 'none' or 'error'. The API's state=open filter makes the middle
// three the same empty list.
const FAKE_GH = `#!/usr/bin/env python3
import json, os, sys, urllib.parse
q = urllib.parse.parse_qs(sys.argv[2].split("?", 1)[1])
branch = q["head"][0].split(":", 1)[1]
state = json.load(open(os.environ["FAKE_GH_PRS"])).get(branch, "open")
if state == "error":
    sys.exit("gh: HTTP 502")
print(json.dumps([{"number": 1, "state": "open"}] if state == "open" else []))
`;

/** A sandbox: o/r.git as origin with `seed` on main, checked out at `work`; each
 *  entry of `staged` is a branch pushed with its files; `calls` and
 *  `releases` go into a store beside the clone; `prs` sets each staged branch's pull request state
 *  for the fake gh. */
function sandbox({ seed = {}, staged = {}, calls = [], releases = [], prs = {}, manifest = null } = {}) {
  const box = scratch('doc-route-');
  mkdirSync(join(box, 'bin'));
  writeFileSync(join(box, 'bin', 'gh'), FAKE_GH);
  chmodSync(join(box, 'bin', 'gh'), 0o755);
  writeFileSync(join(box, 'prs.json'), JSON.stringify(prs));
  const repo = scratchRepo({ files: { 'README.md': 'x\n', ...seed }, origin: true, at: join(box, 'o/r') }), work = repo.dir;
  for (const [branch, files] of Object.entries(staged)) {
    repo.git('checkout', '-q', '-b', branch, 'main');
    repo.commit(branch, files);
    repo.git('push', '-q', 'origin', branch);
  }
  repo.git('checkout', '-q', 'main');
  if (calls.length || releases.length) scratchRepo({ origin: true, at: join(box, 'o/store'), files: {
    '.web-tools.json': manifest || { 'user-calls': 'user-calls', 'doc-releases': 'doc-releases' },
    ...Object.fromEntries(calls.map(c => [`user-calls/${c.id}.json`, c])),
    ...Object.fromEntries(releases.map(({ _dir = 'doc-releases', ...rel }) => [`${_dir}/${rel.id}.json`, rel])),
  } });
  const env = { ...GIT_ENV, CLAUDE_PROJECT_DIR: work, TMPDIR: box, FAKE_GH_PRS: join(box, 'prs.json'),
                PATH: `${join(box, 'bin')}${delimiter}${process.env.PATH}` };
  const run = (args, input, more = {}) => {
    const r = spawnSync('python3', [ROUTER, ...args], { cwd: work, encoding: 'utf8', env: { ...env, ...more }, input });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  const hook = (rel, session = 's1') => {
    const r = run(['--hook'], JSON.stringify({ session_id: session, tool_input: { file_path: join(work, rel) } }));
    return { ...r, json: r.out.trim() ? JSON.parse(r.out).hookSpecificOutput : null };
  };
  const commit = (files, msg) => {
    put(work, files);
    git(work, 'add', '-A');
    writeFileSync(join(box, 'MSG'), msg);
    const r = spawnSync('python3', [GATE, join(box, 'MSG')], { cwd: work, encoding: 'utf8', env });
    return { status: r.status, err: r.stderr };
  };
  return { box, work, env, run, hook, commit, git: repo.git,
           done: () => rmSync(box, { recursive: true, force: true }) };
}

const DOC = 'docs/guide.md';
const held = (branch, path = DOC) => ({ schema: 'doc-release/1', id: 'abcd1234-guide', status: 'held',
                                        summary: 'Reword the guide', file: `o/r@${branch}:${path}` });

test('a file that is not documentation routes nowhere and exits 0', () => {
  const s = sandbox({ seed: { 'src/a.js': 'x' } });
  try {
    const r = s.run(['src/a.js']);
    assert.equal(r.status, 0);
    assert.match(r.out, /is not documentation/);
  } finally { s.done(); }
});

test('a document no branch holds gets its folder branch, flattened so refs cannot nest, and refuses non-folder branches', () => {
  const s = sandbox({ seed: { [DOC]: 'x', '.claude/agents/seat.md': 'x', 'CLAUDE.md': 'x' } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const r = s.run([DOC]);
    assert.equal(r.status, 1, 'unstaged edit on non-folder branch refuses');
    assert.match(r.out, /Hold documentation changes in doc-holds\/ with skills\/documentation\/doc-hold\.py/);
    assert.equal(s.run([DOC, '--branch', 'docs/docs']).status, 1, 'unheld folder branch without holder now refuses');
    const json = (p) => JSON.parse(s.run([p, '--json']).out);
    assert.deepEqual([DOC, '.claude/agents/seat.md', 'CLAUDE.md'].map((p) => json(p).folder_branch), ['docs/docs', 'docs/claude.agents', 'docs/root']);
    assert.equal(json('docs\\guide.md').path, DOC, 'a backslash path is read with forward slashes');
    assert.match(r.out, /1\. Edit it only with the owner's specific permission/);
    assert.match(r.out, /Follow documentation for the wording/);
    assert.match(r.out, /hold it in doc-holds\/ with doc-hold\.py/);
  } finally { s.done(); }
});

test('a new document asks to be held in doc-holds rather than committed on the working branch', () => {
  const s = sandbox({ seed: { 'README.md': 'x' } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    put(s.work, { 'docs/fresh.md': 'new\n' });
    const r = s.run(['docs/fresh.md']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /Hold documentation changes in doc-holds\/ with skills\/documentation\/doc-hold\.py instead of staging on claude\/work/);
  } finally { s.done(); }
});

test('on main the route points to doc-holds and exits 1', () => {
  const s = sandbox({ seed: { [DOC]: 'x' } });
  try {
    const r = s.run([DOC]);
    assert.equal(r.status, 1);
    assert.match(r.out, /Do not edit it unapproved on main\. Hold changes in doc-holds\//);
  } finally { s.done(); }
});

test('a staging ref that changes the document holds it: right there, wrong elsewhere, ignoring hyphenated branches', () => {
  const s = sandbox({ seed: { [DOC]: 'x', 'docs/other.md': 'x' }, staged: { 'docs/docs': { [DOC]: 'y' }, 'claude/docs-hyphen': { 'docs/other.md': 'y' } } });
  try {
    const there = s.run([DOC, '--branch', 'docs/docs']);
    assert.equal(there.status, 0, there.out);
    assert.match(there.out, /Edit it here, on docs\/docs/);
    const away = s.run([DOC, '--branch', 'claude/other']);
    assert.equal(away.status, 1);
    assert.match(away.out, /docs\/docs already holds it\. Edit it there, not on claude\/other/);
    assert.match(away.out, /Doc-branch-approved: "<the owner's words>" -> docs\/guide\.md/);
    const hyphen = s.run(['docs/other.md', '--branch', 'docs/docs']);
    assert.equal(hyphen.status, 1, 'unheld doc on docs/docs routes to doc-holds');
    assert.doesNotMatch(hyphen.out, /claude\/docs-hyphen/);
  } finally { s.done(); }
});

test('a claude/docs/ branch, the retired prefix, holds nothing', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'claude/docs/docs': { [DOC]: 'y' } } });
  try {
    const r = s.run([DOC, '--branch', 'claude/docs/docs']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /Hold documentation changes in doc-holds\//);
  } finally { s.done(); }
});

test('a staging branch stacked on the checked branch does not hold that branch\'s own edits', () => {
  const s = sandbox({ seed: { [DOC]: 'x' } });
  try {
    git(s.work, 'checkout', '-q', '-b', 'claude/work', 'main');
    put(s.work, { [DOC]: 'w' });
    git(s.work, 'commit', '-qam', 'work');
    git(s.work, 'push', '-q', 'origin', 'claude/work');
    git(s.work, 'checkout', '-q', '-b', 'docs/stacked');
    put(s.work, { 'docs/other.md': 'o' });
    git(s.work, 'add', '-A');
    git(s.work, 'commit', '-qm', 'stacked');
    git(s.work, 'push', '-q', 'origin', 'docs/stacked');
    git(s.work, 'checkout', '-q', 'claude/work');
    git(s.work, 'fetch', '-q', 'origin');
    const r = s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work', '--branch', 'claude/work']);
    assert.equal(r.status, 1, 'unstaged doc edit on non-folder branch refuses');
    assert.doesNotMatch(r.out, /docs\/stacked already holds it/);
    git(s.work, 'checkout', '-q', 'docs/stacked');
    put(s.work, { [DOC]: 's' });
    git(s.work, 'commit', '-qam', 'stacked edits the doc');
    git(s.work, 'push', '-q', 'origin', 'docs/stacked');
    git(s.work, 'checkout', '-q', 'claude/work');
    git(s.work, 'fetch', '-q', 'origin');
    const held = s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work']);
    assert.equal(held.status, 1, 'an edit of its own makes the stacked branch a holder');
    assert.match(held.out, /docs\/stacked already holds it/);
  } finally { s.done(); }
});

test('a staging branch holds the document only while it has an open pull request', () => {
  const s = sandbox({ seed: { [DOC]: 'x' },
                      staged: { 'docs/open': { [DOC]: 'o' }, 'docs/closed': { [DOC]: 'c' },
                                'docs/merged': { [DOC]: 'm' }, 'docs/none': { [DOC]: 'n' } },
                      prs: { 'docs/closed': 'closed', 'docs/merged': 'merged', 'docs/none': 'none' } });
  try {
    const r = s.run([DOC, '--branch', 'claude/other']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /docs\/open already holds it/);
    assert.match(r.out, /held on docs\/open: staging ref, open pull request/);
    assert.doesNotMatch(r.out, /docs\/closed|docs\/merged|docs\/none/, 'closed, merged and no-PR branches hold nothing');
    assert.equal(s.run([DOC, '--branch', 'docs/open']).status, 0);
  } finally { s.done(); }
});

test('a pull request state that cannot be read keeps the branch holding, and says so', () => {
  const s = sandbox({ seed: { [DOC]: 'x' },
                      staged: { 'docs/a': { [DOC]: 'a' }, 'docs/b': { [DOC]: 'b' } },
                      prs: { 'docs/b': 'error' } });
  try {
    const r = s.run([DOC, '--branch', 'claude/other']);
    assert.equal(r.status, 1);
    assert.match(r.out, /More than one branch holds it \(docs\/a, docs\/b\)/);
    assert.match(r.out, /held on docs\/b: staging ref, pull request state unread/);
    assert.match(r.out, /The pull request state of docs\/b could not be read \(gh: HTTP 502\)/);
  } finally { s.done(); }
});

test('a verdict reached without the store or a staging ref says so on its own line', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { [DOC]: 'y' } } });
  try {
    const noStore = s.run([DOC, '--branch', 'docs/docs']);
    assert.match(noStore.out, /Holders may be unseen \(held doc releases were not read\), so this verdict was reached blind\./);
    // A shallow clone: the staging ref's merge base is a graft point, so its diff is not read.
    const shallow = join(s.box, 'shallow');
    git(s.box, 'clone', '-q', '--depth', '1', `file://${join(s.box, 'o', 'r.git')}`, shallow);
    git(shallow, 'fetch', '-q', '--depth', '1', 'origin', '+refs/heads/docs/docs:refs/remotes/origin/docs/docs');
    git(shallow, 'checkout', '-q', '-b', 'claude/work');
    const r = spawnSync('python3', [ROUTER, DOC], { cwd: shallow, encoding: 'utf8',
      env: { ...s.env, CLAUDE_PROJECT_DIR: shallow } });
    assert.equal(r.status, 1, 'unstaged on wrong branch refuses even when blind');
    assert.match(r.stdout, /Hold documentation changes in doc-holds\/.*Holders may be unseen \(held doc releases were not read; 1 staging ref\(s\) have no merge base here\)/);
  } finally { s.done(); }
});

test('a verdict with the store read and every ref read says nothing about blindness', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, releases: [held('claude/feature', 'docs/other.md')] });
  try {
    const r = s.run([DOC, '--branch', 'claude/x']);
    assert.match(r.out, /Hold documentation changes in doc-holds\//);
    assert.doesNotMatch(r.out, /unseen/);
  } finally { s.done(); }
});

test('a held release that names a branch holds the document there; a documentation call in the user-call store holds nothing', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, releases: [held('claude/feature')] });
  try {
    const r = s.run([DOC, '--branch', 'claude/elsewhere']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /held on claude\/feature: doc release abcd1234-guide/);
    assert.equal(s.run([DOC, '--branch', 'claude/feature']).status, 0);
  } finally { s.done(); }
  const old = { id: 'abcd1234-guide', kind: 'documentation', status: 'open', question: 'Reword?', file: `o/r@claude/feature:${DOC}` };
  const t = sandbox({ seed: { [DOC]: 'x' }, calls: [old] });
  try {
    assert.doesNotMatch(t.run([DOC, '--branch', 'claude/elsewhere']).out, /held on claude\/feature/);
  } finally { t.done(); }
});

test('a held record in doc-holds/, the new folder name, holds the document as one in doc-releases/ does', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, releases: [{ ...held('claude/feature'), schema: 'doc-hold/1', _dir: 'doc-holds' }] });
  try {
    const r = s.run([DOC, '--branch', 'claude/elsewhere']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /held on claude\/feature: doc release abcd1234-guide/);
    assert.equal(s.run([DOC, '--branch', 'claude/feature']).status, 0);
  } finally { s.done(); }
});

test('two holders are flagged on every branch, theirs included', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/a': { [DOC]: 'a' }, 'docs/b': { [DOC]: 'b' } } });
  try {
    const r = s.run([DOC, '--branch', 'docs/a']);
    assert.equal(r.status, 1);
    assert.match(r.out, /More than one branch holds it \(docs\/a, docs\/b\)/);
  } finally { s.done(); }
});

test('the program whose watches list names the file is shown with its reviewers', () => {
  const manifest = JSON.stringify({ programs: [{ name: 'c', label: 'Content', watches: ['docs/'], reviewers: ['portable:peeves-critic'] },
                                               { name: 'd', label: 'Deep', governs: ['docs/guide.md'], reviewers: ['x'] }] });
  const s = sandbox({ seed: { '.web-tools.json': manifest, [DOC]: 'x', 'docs/b.md': 'x' } });
  try {
    assert.match(s.run([DOC]).out, /Watched by the Deep program; reviewers: x\./, 'the longest match wins, `governs` read as the alias');
    assert.match(s.run(['docs/b.md']).out, /Watched by the Content program; reviewers: portable:peeves-critic\./);
  } finally { s.done(); }
});

test('the hook holds back the first edit of a document once, with the route, then lets it through', () => {
  const s = sandbox({ seed: { [DOC]: 'x', 'src/a.js': 'x' }, releases: [held('docs/docs')] });
  try {
    s.git('checkout', '-q', '-b', 'docs/docs');
    const first = s.hook(DOC);
    assert.equal(first.status, 0);
    assert.equal(first.json.permissionDecision, 'deny');
    assert.match(first.json.permissionDecisionReason, /^Not a refusal: doc-route held this edit once/);
    assert.match(first.json.permissionDecisionReason, /docs\/guide\.md is documentation/);
    assert.equal(s.hook(DOC).json, null, 'the retry passes silently on a right branch');
    assert.equal(s.hook(DOC, 's2').json.permissionDecision, 'deny', 'another session hears it');
    assert.equal(s.hook('src/a.js').json, null, 'not documentation');
  } finally { s.done(); }
});

test('after the first edit, a wrong branch still adds the route as context', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { [DOC]: 'y' } } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    s.hook(DOC);
    const again = s.hook(DOC);
    assert.equal(again.json.permissionDecision, undefined);
    assert.match(again.json.additionalContext, /docs\/docs already holds it/);
  } finally { s.done(); }
});

// What warn-governing-docs.sh used to classify after the edit is now asked of
// governing-docs.py before it, so its cases are asserted here, through the hook.
test('the documentation test is governing-docs.py: research, generated files and free folders are silent', () => {
  const manifest = JSON.stringify({ research: [{ path: 'docs/lab/findings.md' }, { path: 'docs/probes/README.md' }],
                                    projects: [{ path: 'projects/wps' }] });
  const s = sandbox({ seed: { '.web-tools.json': manifest, '.gitattributes': 'docs/index.md edit=regenerated\n',
                              'docs/lab/findings.md': 'x', 'docs/probes/run.md': 'x', 'docs/probes2/run.md': 'x',
                              'docs/index.md': 'x', 'docs/made.md': '<!-- generated by build.mjs -->\nx',
                              'projects/wps/README.md': 'x', 'projects/other/README.md': 'x', 'chron/day.md': 'x',
                              'lists/rules.json': JSON.stringify({ edit: 'propose', items: [] }),
                              'lists/jot.json': JSON.stringify({ items: [] }), 'skills/x/SKILL.md': 'x' } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const denied = (rel) => s.hook(rel, rel).json?.permissionDecision === 'deny';
    for (const rel of ['docs/probes2/run.md', 'projects/wps/README.md', 'lists/rules.json', 'skills/x/SKILL.md'])
      assert.ok(denied(rel), `${rel} is documentation`);
    for (const rel of ['docs/lab/findings.md', 'docs/probes/run.md', 'docs/index.md', 'docs/made.md',
                       'projects/other/README.md', 'chron/day.md', 'lists/jot.json'])
      assert.ok(!denied(rel), `${rel} is not documentation`);
    assert.match(s.run(['skills/x/SKILL.md']).out, /Follow documentation and skill-prefs for the wording/);
    assert.match(s.run(['lists/rules.json']).out, /a list the owner signs off/);
  } finally { s.done(); }
});

// Text a hook sends a session is a row of a CSV the hook looks up by key; its
// wording waits for the owner's approval, wherever the file is and whatever it
// is called. Other tables, tooltips among them, do not.
test('a CSV of strings sent to a session is documentation, by its header; another CSV is not', () => {
  const s = sandbox({ seed: { '.gitattributes': 'skills/hooks/made-strings.csv edit=regenerated\n',
                              'skills/hooks/nudge-strings.csv': 'key,when,text\nstart,a new session,"Read the map, then begin."\n',
                              'tools/messages.csv': 'key,when,text,note\na,b,c,d\n',
                              'skills/hooks/made-strings.csv': 'key,when,text\na,b,c\n',
                              'docs/tooltips.csv': 'placement,file,line,mechanism,form,text,expression,words,source\n',
                              'docs/table.csv': 'id,title\nkey,"key,when,text"\n', 'data/empty.csv': '' } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const denied = (rel) => s.hook(rel, rel).json?.permissionDecision === 'deny';
    for (const rel of ['skills/hooks/nudge-strings.csv', 'tools/messages.csv'])
      assert.ok(denied(rel), `${rel} is documentation`);
    for (const rel of ['skills/hooks/made-strings.csv', 'docs/tooltips.csv', 'docs/table.csv', 'data/empty.csv'])
      assert.ok(!denied(rel), `${rel} is not documentation`);
    assert.match(s.run(['skills/hooks/nudge-strings.csv']).out, /strings sent to a session/);
    const no = s.commit({ 'skills/hooks/nudge-strings.csv': 'key,when,text\nstart,a new session,Begin.\n' }, 'Shorten the start line\n');
    assert.match(no.err, /nudge-strings\.csv/, 'the commit gate names it too');
  } finally { s.done(); }
});

// A content repository declares its own documentation in .web-tools.json's
// docs list; a bundle README marked write-once stays exempt inside it.
test('a docs declaration in .web-tools.json makes its matches documentation, write-once still exempt', () => {
  const manifest = JSON.stringify({ docs: [{ path: 'data/**/README.md', note: 'folder guides' },
                                           { path: 'data/design/*.md' }] });
  const s = sandbox({ seed: { '.web-tools.json': manifest,
                              '.gitattributes': 'data/source/*/README.md edit=write-once\n',
                              'data/sets/a/README.md': 'x', 'data/design/x.md': 'x',
                              'data/source/b/README.md': 'x', 'data/design/x.txt': 'x',
                              'notes/guide/README.md': 'x' } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const denied = (rel) => s.hook(rel, rel).json?.permissionDecision === 'deny';
    for (const rel of ['data/sets/a/README.md', 'data/design/x.md'])
      assert.ok(denied(rel), `${rel} is documentation`);
    for (const rel of ['notes/guide/README.md', 'data/source/b/README.md', 'data/design/x.txt'])
      assert.ok(!denied(rel), `${rel} is not documentation`);
    assert.match(s.run(['data/design/x.md']).out, /declared documentation \(data\/design\/\*\.md in \.web-tools\.json docs\)/);
  } finally { s.done(); }
});

test('commit-consent refuses a document another branch holds, and the escape trailer passes it', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { [DOC]: 'y' } } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const no = s.commit({ [DOC]: 'z' }, 'Reword the guide\n');
    assert.equal(no.status, 1);
    assert.match(no.err, /Commit rejected: another branch holds docs\/guide\.md/);
    assert.match(no.err, /docs\/docs already holds it/);
    const yes = s.commit({}, 'Reword the guide\n\nDoc-branch-approved: "fold it in here" -> docs/guide.md\n');
    assert.equal(yes.status, 0, yes.err);
    assert.match(yes.err, /Offer this commit's edits to the owner now/);
  } finally { s.done(); }
});

test('commit-consent passes a commit that returns a held document to main, and still refuses a real edit', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { [DOC]: 'y' } } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    const first = s.commit({ [DOC]: 'z' }, 'Reword\n\nDoc-branch-approved: "keep it here" -> docs/guide.md\n');
    assert.equal(first.status, 0, first.err);
    s.git('commit', '-qm', 'Reword\n\nDoc-branch-approved: "keep it here" -> docs/guide.md');
    const back = s.commit({ [DOC]: 'x' }, 'Return the guide to main\n');
    assert.equal(back.status, 0, back.err);
    assert.match(back.err, /Note: returns docs\/guide\.md to origin\/main's copy; this branch stops holding it\./);
    assert.doesNotMatch(back.err, /Commit rejected/);
    const edit = s.commit({ [DOC]: 'w' }, 'Reword again\n');
    assert.equal(edit.status, 1, 'a real edit on a branch that does not hold the document');
    assert.match(edit.err, /Commit rejected: another branch holds docs\/guide\.md/);
  } finally { s.done(); }
});

test('commit-consent passes deleting a document main does not have', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { 'docs/extra.md': 'y' } } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work', 'origin/docs/docs');
    s.git('rm', '-q', 'docs/extra.md');
    const r = s.commit({}, 'Drop the extra page\n');
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /Note: returns docs\/extra\.md to origin\/main's copy/);
  } finally { s.done(); }
});

test('CI fails a pull request whose document another branch holds, unless a commit carries the escape', () => {
  const s = sandbox({ seed: { [DOC]: 'x' }, staged: { 'docs/docs': { [DOC]: 'y' } } });
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    put(s.work, { [DOC]: 'z' });
    s.git('commit', '-qam', 'Reword');
    const fail = s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work']);
    assert.equal(fail.status, 1, fail.out);
    assert.match(fail.out, /::error file=docs\/guide\.md::docs\/docs already holds it/);
    assert.match(fail.out, /::notice file=docs\/guide\.md::No approval trailer/);
    assert.match(fail.out, /Holders may be unseen \(held doc releases are not read in CI\)/, 'CI names the unread store as by design');
    assert.doesNotMatch(fail.out, /No doc-release store checkout was found/);
    s.git('commit', '-q', '--allow-empty', '-m', 'Note\n\nDoc-branch-approved: "fold it in" -> docs/guide.md');
    assert.equal(s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work']).status, 0);
    const own = s.run(['--ci', 'main', 'origin/docs/docs', '--branch', 'docs/docs']);
    assert.equal(own.status, 0, own.out);
  } finally { s.done(); }
});

test('CI fails a pull request it could not compare with its base', () => {
  const s = sandbox();
  try {
    const r = s.run(['--ci', 'origin/nope', 'HEAD', '--branch', 'claude/work']);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /::error::Could not compare origin\/nope and HEAD/);
    assert.equal(s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work']).status, 0, 'one with nothing changed still passes');
  } finally { s.done(); }
});

test('a branch-free held release flags duplicate edits and suggests --replaces', () => {
  const s = sandbox({
    seed: { [DOC]: 'x' },
    releases: [{ schema: 'doc-release/1', id: 'r1-guide', status: 'held', summary: 'Guide polish', file: 'o/r:docs/guide.md' }],
  });
  try {
    const r = s.run([DOC, '--branch', 'claude/work']);
    assert.equal(r.status, 1);
    assert.match(r.out, /held in doc-releases\/r1-guide:.*--replaces r1-guide/);
  } finally { s.done(); }
});

test('after the move, a manifest naming doc-holds alone reads a branch-free hold in doc-holds/ and names that folder', () => {
  const s = sandbox({
    seed: { [DOC]: 'x' },
    manifest: { 'user-calls': 'user-calls', 'doc-holds': 'doc-holds' },
    releases: [{ schema: 'doc-release/1', id: 'r1-guide', status: 'held', summary: 'Guide polish', file: 'o/r:docs/guide.md', _dir: 'doc-holds' }],
  });
  try {
    const r = s.run([DOC, '--branch', 'claude/work']);
    assert.equal(r.status, 1);
    assert.match(r.out, /held in doc-holds\/r1-guide:.*--replaces r1-guide/);
    assert.match(r.out, /Hold documentation changes in doc-holds\//);
  } finally { s.done(); }
});

test('a push to main reports a document changed outside a pull request without approval, and fails nothing', () => {
  const s = sandbox({ seed: { [DOC]: 'x', 'docs/b.md': 'x' } });
  try {
    const before = s.git('rev-parse', 'HEAD').trim();
    put(s.work, { [DOC]: 'y' });
    s.git('commit', '-qam', 'Reword the guide');
    put(s.work, { 'docs/b.md': 'y' });
    s.git('commit', '-qam', 'Reword b\n\nDoc-change-approved: "yes" -> docs/b.md');
    const r = s.run(['--pushed', before, 'HEAD']);
    assert.equal(r.status, 0);
    assert.match(r.out, /::warning file=docs\/guide\.md::/);
    assert.doesNotMatch(r.out, /docs\/b\.md/);
  } finally { s.done(); }
});

test('a document whose name is not plain ASCII, or holds a space, is held, checked and reported as any other is', () => {
  for (const doc of ['docs/M\u00f8de.md', 'docs/two words.md']) {
    const s = sandbox({ seed: { [doc]: 'x' }, staged: { 'docs/docs': { [doc]: 'y' } } });
    try {
      assert.match(s.run([doc, '--branch', 'claude/other']).out, /docs\/docs already holds it/, doc);
      const before = s.git('rev-parse', 'HEAD').trim();
      s.git('checkout', '-q', '-b', 'claude/work');
      put(s.work, { [doc]: 'z' });
      s.git('commit', '-qam', 'Reword');
      const ci = s.run(['--ci', 'main', 'HEAD', '--branch', 'claude/work']);
      assert.equal(ci.status, 1, ci.out);
      assert.ok(ci.out.includes(`::error file=${doc}::`), ci.out);
      const push = s.run(['--pushed', before, 'HEAD']);
      assert.ok(push.out.includes(`::warning file=${doc}::`), push.out);
    } finally { s.done(); }
  }
});

test('held wording git could not read is said, and the verdict is the one it was', () => {
  const s = sandbox({ seed: { [DOC]: '# G\n' }, releases: [held('docs/docs')] });
  try {
    const down = { PATH: gitWith('case " $* " in *" archive "*) echo "fatal: no answer" >&2; exit 128;; esac').PATH };
    git(s.work, 'checkout', '-q', '-b', 'claude/x');
    assert.match(s.run([DOC]).out, /held on docs\/docs/);
    const r = s.run([DOC], undefined, down);
    assert.match(r.out, /Held wording could not be read in full \(.*fatal: no answer\), so a hold on this document may be missing here\./);
    assert.match(r.out, /Holders may be unseen \(held wording was not read in full\)/);
    assert.doesNotMatch(r.out, /No doc-release store checkout was found/);
    assert.equal(r.status, 1);
  } finally { s.done(); }
});

test('the push report takes every document an approval names, finds one that moved, and says when it could not look', () => {
  const s = sandbox({ seed: { 'docs/a.md': '# A\n\nOne.\nTwo.\nThree.\nFour.\n', 'docs/b.md': '# B\n' } });
  try {
    const push = (msg, files) => { const before = git(s.work, 'rev-parse', 'HEAD'); s.git('rev-parse', 'HEAD'); put(s.work, files); git(s.work, 'add', '-A'); git(s.work, 'commit', '-q', '-m', msg); return s.run(['--pushed', before, 'HEAD']); };
    assert.equal(push('Doc-change-approved: "yes" -> docs/a.md; docs/b.md', { 'docs/a.md': '# A\n\nOne.\nTwo.\nThree.\nFive.\n', 'docs/b.md': '# B2\n' }).out, '');
    const moved = push('move', { 'docs/a.md': null, 'docs/c.md': '# A\n\nOne.\nTwo.\nThree.\nSix.\n' });
    assert.match(moved.out, /::warning file=docs\/c\.md::/);
    assert.equal(push('only a move', { 'docs/c.md': null, 'docs/d.md': '# A\n\nOne.\nTwo.\nThree.\nSix.\n' }).out, '');
    const lost = s.run(['--pushed', '1'.repeat(40), 'HEAD']);
    assert.deepEqual([lost.status, /::warning::The push 1+\.\.HEAD could not be read here/.test(lost.out)], [0, true]);
  } finally { s.done(); }
});

test('a background fetch that failed is tried again soon, one that worked after six hours', async () => {
  const s = sandbox();
  try {
    const mark = join(s.work, '.git/doc-route-fetch'), age = () => (Date.now() - statSync(mark).mtimeMs) / 3600e3;
    const log = join(s.box, 'fetches'), git1 = (exit) => ({ PATH: gitWith(`case " $* " in *" fetch "*) echo x >> "${log}"; exit ${exit};; esac`).PATH });
    const asked = () => { try { return readFileSync(log, 'utf8').length / 2; } catch { return 0; } };
    s.run(['--fetch'], undefined, git1(128));
    await until(() => age() > 5.7, 'the mark to go back, so the next start in a quarter of an hour asks');
    s.run(['--fetch'], undefined, git1(0));
    assert.equal(asked(), 1, 'and not one before it');
    const old = (Date.now() - 7 * 3600e3) / 1000; utimesSync(mark, old, old);
    s.run(['--fetch'], undefined, git1(0));
    await until(() => asked() === 2, 'the second fetch');
    assert.ok(age() < 0.1);
  } finally { s.done(); }
});

test('the verdicts the header lists are those the router gives', () => {
  const text = readFileSync(ROUTER, 'utf8'), listed = text.split('VERDICTS')[1].split('\n\n')[0];
  const given = [...text.split('def route(')[1].split('\ndef ')[0].matchAll(/verdict(?:, target)? = "([\w-]+)"|verdict="([\w-]+)"/g)].map((m) => m[1] || m[2]);
  assert.deepEqual([...listed.matchAll(/^  ([a-z][\w-]+)(?=\s|$)/gm)].map((m) => m[1]).sort(), [...new Set(given)].sort());
});
