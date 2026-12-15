// skills/documentation/doc-release.py: branch-free doc-release/1 workflow in a
// throwaway checkout and private store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = join(repoRoot, 'skills/documentation/doc-release.py');
const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  GIT_CONFIG_GLOBAL: '/dev/null',
};

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...args], { env: ENV, encoding: 'utf8' });
}

function initRepo(box, name, files) {
  const origin = join(box, name + '.git');
  const work = join(box, name);
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(work, dirname(p)), { recursive: true });
    writeFileSync(join(work, p), body);
  }
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'seed');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
  return { origin, work };
}

function sandbox() {
  const box = mkdtempSync(join(tmpdir(), 'doc-release-'));
  const owner = join(box, 'acme');
  mkdirSync(owner, { recursive: true });
  const { work: store } = initRepo(owner, 'store', {
    '.web-tools.json': JSON.stringify({ 'doc-releases': 'doc-releases', 'user-calls': 'user-calls' }),
  });
  const storeDir = join(store, 'doc-releases');
  mkdirSync(storeDir, { recursive: true });
  const { work: repo } = initRepo(owner, 'widget', {
    'docs/guide.md': '# Guide\n\nFirst sentence.\n\nSecond sentence.\n',
  });
  const run = (cwd, args, extraEnv = {}) => spawnSync('python3', [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...ENV, ...extraEnv },
  });
  const passReport = (draftPath, filePath) => {
    const spans = run(repo, ['review', draftPath, filePath, '--spans']);
    assert.equal(spans.status, 0, spans.stderr || spans.stdout);
    const matches = [...spans.stdout.matchAll(/^(\d+):/gm)].map((m) => `${m[1]}. pass`);
    const reportPath = join(box, 'critic.txt');
    writeFileSync(reportPath, [
      `VERDICT: PASS`,
      ...matches.map((m) => `- ${m}: clear`),
    ].join('\n') + '\n');
    const rec = run(repo, ['review', draftPath, filePath, reportPath]);
    assert.equal(rec.status, 0, rec.stderr || rec.stdout);
  };
  return { box, store, storeDir, repo, run, passReport, done: () => rmSync(box, { recursive: true, force: true }) };
}

// Every hold names a matter; these tests start one each time.
const M = ['--new-matter', 'Guide intro', '--matter-why', 'The guide opens with a vague sentence.'];

test('draft, review, hold, list, duplicate guard with --replaces, apply and close on an edited doc', () => {
  const s = sandbox();
  try {
    const guide = join(s.repo, 'docs/guide.md');
    writeFileSync(guide, '# Guide\n\nClear first sentence.\n\nKeep second sentence.\n');
    const draft1 = join(s.box, 'draft1.json');
    const dr = s.run(s.repo, [
      'draft', guide, '--session', 'abcd1234', '--slug', 'guide-wording',
      '--summary', 'Clarify intro sentences', '--why', 'Shorten guide intro', '-o', draft1,
    ]);
    assert.equal(dr.status, 0, dr.stderr);
    const parsed = JSON.parse(readFileSync(draft1, 'utf8'));
    assert.equal(parsed.schema, 'doc-release/1');
    assert.equal(parsed.file, 'acme/widget:docs/guide.md');
    assert.equal(parsed.base, 'main');
    assert.equal(parsed.edits.length, 2);

    // Hold refuses before critic review is recorded.
    const noReview = s.run(s.repo, ['hold', draft1, '--store', s.storeDir, ...M]);
    assert.equal(noReview.status, 1);
    assert.match(noReview.stderr, /run peeves-critic/);

    s.passReport(draft1, guide);
    const h1 = s.run(s.repo, ['hold', draft1, '--store', s.storeDir, ...M]);
    assert.equal(h1.status, 0, h1.stderr);
    assert.match(h1.stdout, /doc-releases\/abcd1234-guide-wording\.json/);
    assert.match(h1.stdout, /\?view=docs&item=abcd1234-guide-wording/);

    const listed = JSON.parse(s.run(s.repo, ['list', '--json', '--store', s.storeDir]).stdout);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, 'abcd1234-guide-wording');
    assert.equal(listed[0].status, 'held');

    // A second held release for the same target is refused unless --replaces names the first.
    const draft2 = join(s.box, 'draft2.json');
    assert.equal(s.run(s.repo, [
      'draft', guide, '--session', 'ef567890', '--slug', 'guide-wording-v2',
      '--summary', 'Follow-up intro polish', '--why', 'Replace prior draft', '-o', draft2,
    ]).status, 0);
    s.passReport(draft2, guide);
    const dup = s.run(s.repo, ['hold', draft2, '--store', s.storeDir, ...M]);
    assert.equal(dup.status, 1);
    assert.match(dup.stderr, /abcd1234-guide-wording already holds acme\/widget:docs\/guide\.md/);

    const h2 = s.run(s.repo, ['hold', draft2, '--replaces', 'abcd1234-guide-wording', '--store', s.storeDir, ...M]);
    assert.equal(h2.status, 0, h2.stderr);

    // Owner records decisions: edit 1 amended, edit 2 discarded.
    git(s.store, 'pull', '--rebase', '-q', 'origin', 'main');
    const decPath = join(s.store, 'doc-releases/ef567890-guide-wording-v2.decisions.jsonl');
    writeFileSync(decPath, JSON.stringify({
      at: '2026-12-12T10:00:00Z',
      answer: '1 amended, 2 discarded',
      decisions: [
        { edit: 1, decision: 'amended', to: 'Concise first sentence.', note: 'Use concise wording' },
        { edit: 2, decision: 'discarded' },
      ],
    }) + '\n');
    git(s.store, 'add', '-A');
    git(s.store, 'commit', '-qm', 'owner decision');
    git(s.store, 'push', '-q', 'origin', 'main');

    const decOut = s.run(s.repo, ['decisions', 'ef567890-guide-wording-v2', '--store', s.storeDir]);
    assert.equal(decOut.status, 0, decOut.stderr);
    assert.match(decOut.stdout, /1 amended, 2 discarded/);
    assert.match(decOut.stdout, /Use concise wording/);

    // Revert working tree back to clean main before applying approved decision.
    git(s.repo, 'checkout', '--', 'docs/guide.md');
    const ap = s.run(s.repo, ['apply', 'ef567890-guide-wording-v2', '--repo-dir', s.repo, '--store', s.storeDir]);
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stdout, /Applied 1 edit\(s\).*Doc-change-approved:/s);
    assert.equal(readFileSync(guide, 'utf8'), '# Guide\n\nConcise first sentence.\n\nSecond sentence.\n');

    // Stale edit refuses cleanly when main moved away.
    writeFileSync(guide, '# Guide\n\nUnrelated rewrite.\n');
    const stale = s.run(s.repo, ['apply', 'ef567890-guide-wording-v2', '--repo-dir', s.repo, '--store', s.storeDir]);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /could not apply/);

    // Close marks released and logs the closure decision.
    const cl = s.run(s.repo, ['close', 'ef567890-guide-wording-v2', 'released', 'landed on main', '--store', s.storeDir]);
    assert.equal(cl.status, 0, cl.stderr);
    const active = JSON.parse(s.run(s.repo, ['list', '--json', '--store', s.storeDir]).stdout);
    assert.equal(active.length, 0);
    const all = JSON.parse(s.run(s.repo, ['list', '--all', '--json', '--store', s.storeDir]).stdout);
    const closedOld = all.find((x) => x.id === 'abcd1234-guide-wording');
    const closedNew = all.find((x) => x.id === 'ef567890-guide-wording-v2');
    assert.equal(closedOld.status, 'closed');
    assert.equal(closedNew.status, 'released');
  } finally { s.done(); }
});

test('draft --new holds full file content without base edits and apply recreates the file', () => {
  const s = sandbox();
  try {
    const fresh = join(s.repo, 'docs/brand-new.md');
    writeFileSync(fresh, '# Brand New\n\nShort and clear.\n');
    const draftPath = join(s.box, 'new-draft.json');
    const dr = s.run(s.repo, [
      'draft', fresh, '--new', '--session', '11223344', '--slug', 'brand-new',
      '--summary', 'Add brand-new doc', '--why', 'Document new feature', '-o', draftPath,
    ]);
    assert.equal(dr.status, 0, dr.stderr);
    const parsed = JSON.parse(readFileSync(draftPath, 'utf8'));
    assert.equal(parsed.new, true);
    assert.equal(parsed.content, '# Brand New\n\nShort and clear.\n');

    s.passReport(draftPath, fresh);
    assert.equal(s.run(s.repo, ['hold', draftPath, '--store', s.storeDir, ...M]).status, 0);

    rmSync(fresh);
    const ap = s.run(s.repo, ['apply', '11223344-brand-new', '--repo-dir', s.repo, '--store', s.storeDir]);
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stdout, /Applied new document docs\/brand-new\.md/);
    assert.equal(readFileSync(fresh, 'utf8'), '# Brand New\n\nShort and clear.\n');
  } finally { s.done(); }
});
