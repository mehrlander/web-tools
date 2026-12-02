// skills/hooks/merge-gate.py: the PreToolUse hook that refuses a pull request's
// merge while a documentation file it modifies has no cited owner approval.
// Each case is a throwaway origin o/r cloned to `work` (the local checkout the
// gate finds by its origin URL), a user-call store beside it, and a fake `gh`
// on PATH that serves the pull request, its files and its commits from JSON,
// so the suite needs no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const GATE = join(repoRoot, 'skills/hooks/merge-gate.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't',
              GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const DOC = 'docs/guide.md';
const BRANCH = 'claude/feature';

function git(cwd, ...args) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: ENV });
  if (r.status) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
function put(root, files) {
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(root, dirname(p)), { recursive: true });
    writeFileSync(join(root, p), body);
  }
}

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
 *  `calls`: user calls in the store, each optionally with `answers`. */
function sandbox({ files = [{ filename: DOC, status: 'modified' }], messages = ['edit'], calls = [], gh = true } = {}) {
  const box = mkdtempSync(join(tmpdir(), 'merge-gate-'));
  const origin = join(box, 'o', 'r.git');
  const work = join(box, 'work');
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  put(work, { 'README.md': 'x\n', [DOC]: 'x\n', 'src/a.js': 'x\n' });
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'seed');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
  const sorigin = join(box, 's', 'store.git');
  const store = join(box, 'store');
  mkdirSync(sorigin, { recursive: true });
  git(sorigin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', sorigin, store);
  git(store, 'checkout', '-q', '-b', 'main');
  put(store, { '.web-tools.json': JSON.stringify({ 'user-calls': 'user-calls' }) });
  for (const { answers, ...c } of calls) {
    put(store, { [`user-calls/${c.id}.json`]: JSON.stringify(c) });
    if (answers) put(store, { [`user-calls/${c.id}.answers.jsonl`]: answers.map(a => JSON.stringify(a)).join('\n') + '\n' });
  }
  git(store, 'add', '-A');
  git(store, 'commit', '-qm', 'calls');
  git(store, 'push', '-q', 'origin', 'main');
  git(store, 'fetch', '-q', 'origin');
  const bin = join(box, 'bin');
  mkdirSync(bin);
  if (gh) {
    writeFileSync(join(bin, 'gh'), FAKE_GH);
    chmodSync(join(bin, 'gh'), 0o755);
  }
  writeFileSync(join(box, 'gh.json'), JSON.stringify({
    'repos/o/r/pulls/5': { number: 5, head: { ref: BRANCH } },
    'repos/o/r/pulls/5/files': files.map(f => ({ sha: f.filename, ...f })),
    'repos/o/r/pulls/5/commits': messages.map(message => ({ commit: { message } })),
  }));
  const env = { ...ENV, CLAUDE_PROJECT_DIR: work, FAKE_GH: join(box, 'gh.json'),
                PATH: gh ? `${bin}:${process.env.PATH}` : '/usr/bin:/bin' };
  const run = payload => {
    const r = spawnSync('python3', [GATE, '--hook'], { cwd: work, encoding: 'utf8', env, input: JSON.stringify(payload) });
    return { status: r.status, out: r.stdout, err: r.stderr,
             json: r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null };
  };
  const mcp = (extra = {}) => run({ tool_name: 'mcp__github__merge_pull_request',
                                    tool_input: { owner: 'o', repo: 'r', pullNumber: 5, ...extra } });
  const bash = command => run({ tool_name: 'Bash', tool_input: { command } });
  return { mcp, bash, done: () => rmSync(box, { recursive: true, force: true }) };
}

const call = (over = {}) => ({ id: 'abcd1234-guide', kind: 'documentation', status: 'closed',
                               question: 'Reword the guide?', file: `o/r@${BRANCH}:${DOC}`,
                               closed: { at: 'x', answer: 'Approved', note: '' }, ...over });
const denied = r => r.json?.permissionDecision === 'deny';

test('a modified document with no approval refuses the merge and shows its route', () => {
  const s = sandbox();
  try {
    const r = s.mcp();
    assert.equal(r.status, 0);
    assert.ok(denied(r), r.out + r.err);
    const why = r.json.permissionDecisionReason;
    assert.match(why, /o\/r#5 modifies documentation with no cited owner approval: docs\/guide\.md/);
    assert.match(why, /docs\/guide\.md is documentation/, 'doc-route.py text is included');
    assert.match(why, /No user call names it/);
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
    assert.equal(t.mcp({ commit_message: 'Approved: abc123' }).out, '', 'an id that names no call covers every document');
  } finally { t.done(); }
  const u = sandbox({ files: [{ filename: DOC, status: 'modified' }, { filename: 'docs/other.md', status: 'modified' }],
                      calls: [call({ status: 'open', closed: undefined })] });
  try {
    const r = u.mcp({ commit_message: 'Approved: abcd1234-guide' });
    assert.ok(denied(r), 'a call id covers only its own file');
    assert.match(r.json.permissionDecisionReason, /approval: docs\/other\.md\.$/m);
  } finally { u.done(); }
});

test('a closed approving call on the head branch cites the approval; other calls are named', () => {
  const ok = sandbox({ calls: [call({ closed: { answer: 'Apply all three' } })] });
  try { assert.equal(ok.mcp().out, ''); } finally { ok.done(); }
  const wrong = sandbox({ calls: [call({ file: `o/r@claude/other:${DOC}` }),
                                  call({ id: 'abcd1234-guide-2', closed: { answer: 'Withdrawn' } }),
                                  call({ id: 'abcd1234-guide-3', status: 'open', closed: undefined,
                                         answers: [{ answer: 'Take', at: '2026-12-01T00:00:00Z' }] })] });
  try {
    const r = wrong.mcp();
    assert.ok(denied(r), r.out);
    const why = r.json.permissionDecisionReason;
    assert.match(why, /user call abcd1234-guide on claude\/other: closed, answer "Approved"/);
    assert.match(why, /user call abcd1234-guide-2 on claude\/feature: closed, answer "Withdrawn"/);
    assert.match(why, /user call abcd1234-guide-3 on claude\/feature: open, answered "Take"/);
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

test('the gate fails open when gh cannot answer', () => {
  const s = sandbox({ gh: false });
  try {
    const r = s.mcp();
    assert.equal(r.status, 0);
    assert.equal(r.out, '');
  } finally { s.done(); }
});
