// skills/hooks/merge-gate.py: the PreToolUse hook that refuses a pull request's
// merge while a documentation file it modifies has no cited owner approval.
// Each case is a throwaway origin o/r cloned to `work` (the local checkout the
// gate finds by its origin URL), a doc-release store beside it, and a fake `gh`
// on PATH that serves the pull request, its files and its commits from JSON,
// so the suite needs no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const GATE = join(repoRoot, 'skills/hooks/merge-gate.py');
const DOC = 'docs/guide.md';
const BRANCH = 'claude/feature';

// A fake gh: `gh api <endpoint>` prints the JSON stored for that endpoint
// (query string dropped; a page past the first is empty), or fails.
const FAKE_GH = `#!/usr/bin/env python3
import json, os, sys
ep = sys.argv[2]
path, _, query = ep.partition("?")
data = json.load(open(os.environ["FAKE_GH"]))
if path not in data:
    sys.exit("not found: " + ep)
print(json.dumps([] if "page=" in query and "page=1" not in query.split("&") else data[path]))
`;

/** `files`: [{filename, status, sha?}]; `messages`: the PR's commit messages;
 *  `releases`: doc-release records in the store, `store` more files of it. */
function sandbox({ files = [{ filename: DOC, status: 'modified' }], messages = ['edit'], releases = [], store = {}, gh = true } = {}) {
  const box = scratch('merge-gate-');
  const work = scratchRepo({ origin: true, at: join(box, 'o', 'r'), files: { 'README.md': 'x\n', [DOC]: 'x\n', 'src/a.js': 'x\n' } }).dir;
  scratchRepo({ origin: true, at: join(box, 'o', 'store'), files: {
    '.web-tools.json': JSON.stringify({ 'user-calls': 'user-calls', 'doc-releases': 'doc-releases' }), 'doc-releases/.keep': '',
    ...Object.fromEntries(releases.map(r => [`doc-releases/${r.id}.json`, JSON.stringify(r)])), ...store } });
  // The gate's whole PATH, so with no fake gh in it the case has none at all.
  const bin = join(box, 'bin');
  mkdirSync(bin);
  for (const tool of ['python3', 'git']) symlinkSync(execFileSync('which', [tool], { encoding: 'utf8' }).trim(), join(bin, tool));
  if (gh) {
    writeFileSync(join(bin, 'gh'), FAKE_GH);
    chmodSync(join(bin, 'gh'), 0o755);
  }
  writeFileSync(join(box, 'gh.json'), JSON.stringify({
    'repos/o/r/pulls/5': { number: 5, head: { ref: BRANCH }, created_at: '2026-12-10T08:00:00Z' },
    'repos/o/r/pulls/5/files': files.map(f => ({ sha: f.filename, ...f })),
    'repos/o/r/pulls/5/commits': messages.map(message => ({ commit: { message } })),
  }));
  const env = { ...GIT_ENV, CLAUDE_PROJECT_DIR: work, FAKE_GH: join(box, 'gh.json'), PATH: bin };
  const run = payload => {
    const r = spawnSync('python3', [GATE, '--hook'], { cwd: work, encoding: 'utf8', env, input: JSON.stringify(payload) });
    return { status: r.status, out: r.stdout, err: r.stderr,
             json: r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null };
  };
  const mcp = (extra = {}) => run({ tool_name: 'mcp__github__merge_pull_request',
                                    tool_input: { owner: 'o', repo: 'r', pullNumber: 5, ...extra } });
  const bash = command => run({ tool_name: 'Bash', tool_input: { command } });
  return { mcp, bash, box, done: () => rmSync(box, { recursive: true, force: true }) };
}

const release = (over = {}) => ({ schema: 'doc-release/1', id: 'r1-guide', status: 'released',
                                  summary: 'Reword the guide', file: `o/r:${DOC}`,
                                  closed: { at: '2026-12-11T00:00:00Z', decision: 'released' }, ...over });
const denied = r => r.json?.permissionDecision === 'deny';
const note = r => (r.json?.permissionDecision ? '' : r.json?.additionalContext) || '';

test('a modified document with no approval refuses the merge and shows its route', () => {
  const s = sandbox();
  try {
    const r = s.mcp();
    assert.equal(r.status, 0);
    assert.ok(denied(r), r.out + r.err);
    const why = r.json.permissionDecisionReason;
    assert.match(why, /o\/r#5 modifies documentation with no cited owner approval: docs\/guide\.md/);
    assert.match(why, /docs\/guide\.md is documentation/, 'doc-route.py text is included');
    assert.match(why, /No doc release names it/);
  } finally { s.done(); }
});

test('files that are not modified documentation pass: code, added and removed documents', () => {
  const s = sandbox({ files: [{ filename: 'src/a.js', status: 'modified' }, { filename: 'docs/new.md', status: 'added' },
                              { filename: 'docs/old.md', status: 'removed' }] });
  try { assert.equal(s.mcp().out, ''); } finally { s.done(); }
});

test('a trailer in the branch commits, or in the merge message, cites the approval', () => {
  const s = sandbox({ messages: ['edit\n\nDoc-change-approved: "ok" -> docs/other.md; docs/guide.md'] });
  try { assert.equal(s.mcp().out, ''); } finally { s.done(); }
  const t = sandbox();
  try {
    assert.equal(t.mcp({ commit_message: 'Doc-branch-approved: "yes" -> docs/guide.md' }).out, '');
    assert.ok(denied(t.mcp({ commit_message: 'Doc-change-approved: "yes" -> docs/other.md' })), 'another path does not count');
    const unknown = t.mcp({ commit_message: 'Approved: abc123' });
    assert.ok(denied(unknown), 'an id that names no release covers nothing');
    assert.match(unknown.json.permissionDecisionReason, /Approved: abc123 names no proposal or release in the store, so it covers nothing/);
  } finally { t.done(); }
  const u = sandbox({ files: [{ filename: DOC, status: 'modified' }, { filename: 'docs/other.md', status: 'modified' }],
                      releases: [release({ status: 'held' })] });
  try {
    const r = u.mcp({ commit_message: 'Approved: r1-guide' });
    assert.ok(denied(r), 'a release id covers only its own file');
    assert.match(r.json.permissionDecisionReason, /approval: docs\/other\.md\.$/m);
  } finally { u.done(); }
});

test('a released or approved doc release cites the approval; other releases are named', () => {
  const files = [{ filename: DOC, status: 'modified', patch: '@@ -1 +1 @@\n-x\n+y' }];
  const edits = [{ from: 'x', to: 'y' }];
  const ok = sandbox({ files, releases: [release({ edits })] });
  try { assert.equal(ok.mcp().out, ''); } finally { ok.done(); }
  const decided = sandbox({ files, releases: [release({ edits, status: 'held', _decision: undefined, closed: { at: '2026-12-11T00:00:00Z', decision: 'Apply all three' } })] });
  try { assert.equal(decided.mcp().out, ''); } finally { decided.done(); }
  const wrong = sandbox({ releases: [release({ status: 'held', closed: undefined }),
                                     release({ id: 'r2-guide', status: 'closed', closed: { decision: 'Withdrawn' } }),
                                     release({ id: 'r3-other', file: 'o/r:docs/other.md' })] });
  try {
    const r = wrong.mcp();
    assert.ok(denied(r), r.out);
    const why = r.json.permissionDecisionReason;
    assert.match(why, /doc release r1-guide: held$/m);
    assert.match(why, /doc release r2-guide: closed, decision "Withdrawn"/);
    assert.doesNotMatch(why, /r3-other/);
  } finally { wrong.done(); }
});

test('a vendored copy is covered by approval of its twin', () => {
  const s = sandbox({ files: [{ filename: DOC, status: 'modified', sha: 'b1' },
                              { filename: 'skills/x/guide.md', status: 'modified', sha: 'b1' }],
                      messages: ['Doc-change-approved: "ok" -> docs/guide.md'] });
  try { assert.equal(s.mcp().out, ''); } finally { s.done(); }
});

test('Bash: a writing gh api call to merge or auto-merge is gated; a read or a DELETE is not', () => {
  const s = sandbox();
  try {
    assert.ok(denied(s.bash('gh api -X PUT repos/o/r/pulls/5/merge -f merge_method=squash')));
    assert.ok(denied(s.bash('cd /x && gh api -X PUT repos/o/r/pulls/5/ccr/auto_merge -f merge_method=squash')));
    assert.equal(s.bash('gh api repos/o/r/pulls/5/merge').out, '', 'GET checks whether it merged');
    assert.equal(s.bash('gh api -X DELETE repos/o/r/pulls/5/ccr/auto_merge').out, '');
    assert.equal(s.bash('git status').out, '');
    assert.equal(s.bash(`gh api -X PUT repos/o/r/pulls/5/merge -f "commit_message=Merge; ok
Doc-change-approved: \\"fine\\" -> docs/guide.md"`).out, '', 'a quoted multi-line message survives');
  } finally { s.done(); }
});

test('an uncited release covers exactly the approved edits, including removed lines', () => {
  const edits = [{ from: 'x', to: 'y' }];
  for (const [patch, extra, approved] of [
    ['@@ -1 +1 @@\n-x\n+other', {}, edits],
    ['@@ -1 +1,2 @@\n-x\n+y\n+extra', {}, edits],
    ['@@ -1 +1 @@\n-other\n+y', {}, edits],
    ['@@ -1 +1 @@\n-x\n+y', { additions: 2 }, edits],
    ['@@ -1 +1 @@\n-x\n+y', {}, [...edits, { from: 'a', to: 'b' }]],
    [undefined, {}, edits],
  ]) {
    const s = sandbox({ files: [{ filename: DOC, status: 'modified', patch, ...extra }],
      releases: [release({ edits: approved })] });
    try { assert.ok(denied(s.mcp()), String(patch)); } finally { s.done(); }
  }
});

test('a release counts for the pull request it was decided in, not for every later one', () => {
  const before = { at: '2026-10-02T00:00:00Z', decision: 'released' }, edits = [{ from: 'x', to: 'The new\nwording.' }];
  const old = sandbox({ releases: [release({ closed: before, edits })] });
  try {
    const r = old.mcp();
    assert.ok(denied(r), r.out);
    assert.match(r.json.permissionDecisionReason, /doc release r1-guide: released, decision "released", the approved edits do not match the complete change/);
  } finally { old.done(); }
  const landing = sandbox({ releases: [release({ closed: before, edits })],
                            files: [{ filename: DOC, status: 'modified', patch: '@@ -1 +1,2 @@\n-x\n+The new\n+wording.' }] });
  try { assert.equal(landing.mcp().out, '', 'a pull request opened to land a released wording'); } finally { landing.done(); }
});

test('Approved: <n> covers the documents of that proposal, by its number, its entry or its old id', () => {
  const entry = path => ({ file: `o/r:${path}`, summary: 's', base: 'main', edits: [{ from: 'x', to: 'y' }], status: 'held', draft: 1, was: ['0123abcd-old'] });
  const at = '2026-12-11T00:00:00Z';
  const s = sandbox({ files: [DOC, 'docs/other.md', 'docs/third.md'].map(filename => ({ filename, status: 'modified' })), store: {
    'propositions/ids.json': { '0123abcd-old': 41 },
    'propositions/41.json': { schema: 'proposition/1', n: 41, title: 'T', why: 'W', pairs: ['descriptive-new'], status: 'open',
      created: at, updated: at, sessions: [], documents: [entry(DOC), entry('docs/other.md')] } } });
  const left = cite => {
    const r = s.mcp({ commit_message: 'Approved: ' + cite });
    assert.ok(denied(r), r.out + r.err);
    return /approval: (.*)\.$/m.exec(r.json.permissionDecisionReason)[1];
  };
  try {
    assert.equal(left('41-1'), 'docs/other.md, docs/third.md');
    assert.equal(left('41'), 'docs/third.md');
    assert.equal(left('0123abcd-old'), 'docs/third.md');
    assert.equal(left('99'), 'docs/guide.md, docs/other.md, docs/third.md');
  } finally { s.done(); }
});

const PUT = 'gh api -X PUT repos/o/r/pulls/5/merge -f merge_method=merge';
const CITED = ` -f "commit_message=Merge\n\nDoc-change-approved: \\"fine\\" -> docs/guide.md"`;

test('Bash: another call on the next line does not hide a merge', () => {
  const s = sandbox();
  try {
    for (const more of ['gh api -X DELETE repos/o/r/git/refs/heads/x', 'gh api repos/o/r/pulls/6', 'curl https://example.com']) {
      assert.ok(denied(s.bash(PUT + '\n' + more)), more);
    }
    assert.ok(denied(s.bash('curl --request PUT https://api.github.com/repos/o/r/pulls/5/merge')));
  } finally { s.done(); }
});

test('Bash: gh pr merge is read, in the repository it names or runs in', () => {
  const s = sandbox();
  try {
    assert.ok(denied(s.bash('gh pr merge 5 --merge --repo o/r')));
    assert.ok(denied(s.bash('gh pr merge https://github.com/o/r/pull/5 --merge')));
    assert.ok(denied(s.bash('gh pr merge 5 --auto')), 'in the checkout it runs in');
    assert.equal(s.bash('gh pr merge 5 --disable-auto').out, '');
    assert.equal(s.bash('gh pr merge 5 -b "Doc-change-approved: \\"fine\\" -> docs/guide.md"').out, '');
    assert.match(note(s.bash('gh pr merge --merge')), /did not check this merge: the command does not give the pull request's number/);
  } finally { s.done(); }
});

test('Bash: an apostrophe in a heredoc hides neither the merge nor its approval', () => {
  const s = sandbox(), file = "cat > /tmp/b <<'EOF'\nIt's done\nEOF\n";
  try {
    assert.ok(denied(s.bash(file + PUT)));
    assert.equal(s.bash(file + PUT + CITED).out, '');
    assert.ok(denied(s.bash(file + file + PUT)), 'two of them pair up as quotes');
    assert.equal(s.bash(`${PUT} -f "commit_message=$(cat <<'EOF'\nIt's in.\n\nDoc-change-approved: "fine" -> docs/guide.md\nEOF\n)"`).out, '');
  } finally { s.done(); }
});

test('the gate lets a merge through when gh cannot answer, and says it was not checked', () => {
  const s = sandbox({ gh: false });
  try {
    const r = s.mcp();
    assert.equal(r.status, 0);
    assert.match(note(r), /^The documentation gate did not check this merge: .+\. Look at the pull request's documents yourself\.$/);
  } finally { s.done(); }
});

test('an approval cited where the store could not be read passes, and says so', () => {
  const s = sandbox();
  rmSync(join(s.box, 'o/store'), { recursive: true });
  try {
    assert.match(note(s.mcp({ commit_message: 'Approved: 41' })), /^o\/r#5 cites Approved: 41, and the store of approvals could not be read/);
  } finally { s.done(); }
});
