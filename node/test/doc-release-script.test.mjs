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
  // A decisions row as the Docs view writes it, committed to the store's main.
  const ownerDecides = (rid, row) => {
    git(store, 'pull', '--rebase', '-q', 'origin', 'main');
    writeFileSync(join(store, `doc-releases/${rid}.decisions.jsonl`), JSON.stringify(row) + '\n');
    git(store, 'add', '-A');
    git(store, 'commit', '-qm', 'owner decision');
    git(store, 'push', '-q', 'origin', 'main');
  };
  // Draft, pass the critic and hold one edit to docs/guide.md as `rid`.
  const holdGuide = (session, slug, text) => {
    const guide = join(repo, 'docs/guide.md');
    writeFileSync(guide, text);
    const d = join(box, `${slug}.json`);
    const dr = run(repo, ['draft', guide, '--session', session, '--slug', slug,
      '--summary', 'Edit guide', '--why', 'Test', '-o', d]);
    assert.equal(dr.status, 0, dr.stderr);
    passReport(d, guide);
    const h = run(repo, ['hold', d, '--store', storeDir]);
    assert.equal(h.status, 0, h.stderr);
    git(repo, 'checkout', '--', 'docs/guide.md');
    return `${session}-${slug}`;
  };
  return { box, store, storeDir, repo, run, passReport, ownerDecides, holdGuide,
    done: () => rmSync(box, { recursive: true, force: true }) };
}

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
    const noReview = s.run(s.repo, ['hold', draft1, '--store', s.storeDir]);
    assert.equal(noReview.status, 1);
    assert.match(noReview.stderr, /run peeves-critic/);

    s.passReport(draft1, guide);
    const h1 = s.run(s.repo, ['hold', draft1, '--store', s.storeDir]);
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
    const dup = s.run(s.repo, ['hold', draft2, '--store', s.storeDir]);
    assert.equal(dup.status, 1);
    assert.match(dup.stderr, /abcd1234-guide-wording already holds acme\/widget:docs\/guide\.md/);

    const h2 = s.run(s.repo, ['hold', draft2, '--replaces', 'abcd1234-guide-wording', '--store', s.storeDir]);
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
    assert.equal(s.run(s.repo, ['hold', draftPath, '--store', s.storeDir]).status, 0);

    rmSync(fresh);
    // No decision yet: apply refuses.
    const early = s.run(s.repo, ['apply', '11223344-brand-new', '--repo-dir', s.repo, '--store', s.storeDir]);
    assert.equal(early.status, 1);
    assert.match(early.stderr, /has no decision to apply/);
    s.ownerDecides('11223344-brand-new', { at: '2026-12-12T11:00:00Z', answer: 'approved', decisions: [] });
    const ap = s.run(s.repo, ['apply', '11223344-brand-new', '--repo-dir', s.repo, '--store', s.storeDir]);
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stdout, /Applied new document docs\/brand-new\.md/);
    assert.equal(readFileSync(fresh, 'utf8'), '# Brand New\n\nShort and clear.\n');
  } finally { s.done(); }
});

test('a grant lets its named delegate release or discard the listed releases, and apply refuses everything else', () => {
  const s = sandbox();
  try {
    const rid = s.holdGuide('aaaa1111', 'guide-grant', '# Guide\n\nGranted first sentence.\n\nSecond sentence.\n');
    const at = (args) => s.run(s.repo, [...args, '--store', s.storeDir]);

    // Without a decision, apply refuses; --all-edits needs the owner's words.
    assert.match(at(['apply', rid, '--repo-dir', s.repo]).stderr, /has no decision to apply/);
    assert.match(at(['apply', rid, '--repo-dir', s.repo, '--all-edits']).stderr, /needs --owner-words/);

    // A grant lists held releases only.
    assert.match(at(['grant', '--to', 'gemini:g1', '--ids', 'nope-missing', '--words', 'w', '--said', 's']).stderr, /no release nope-missing/);
    const g = at(['grant', '--to', 'gemini:g1', '--ids', rid, '--words', 'Gemini may release the "guide" edit',
      '--said', 'chat 2026-12-13T00:00Z', '--allow', 'released']);
    assert.equal(g.status, 0, g.stderr);
    const gid = g.stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    const shown = JSON.parse(at(['grant', 'show', gid]).stdout);
    assert.deepEqual(shown.releases, [rid]);
    assert.equal(shown.schema, 'doc-release-grant/1');

    // The grant binds its delegate and its actions.
    assert.match(at(['decide', rid, 'released', '--grant', gid, '--by', 'codex:c1']).stderr, /is to gemini:g1, not codex:c1/);
    assert.match(at(['decide', rid, 'discarded', '--grant', gid, '--by', 'gemini:g1', '--note', 'x']).stderr, /allows released, not discarded/);
    assert.match(at(['decide', rid, 'released', '--grant', 'g-000000-000000', '--by', 'gemini:g1']).stderr, /no such grant/);

    const d = at(['decide', rid, 'released', '--grant', gid, '--by', 'gemini:g1', '--note', 'reviewed']);
    assert.equal(d.status, 0, d.stderr);
    assert.match(at(['decisions', rid]).stdout, /released under grant g-.*gemini:g1/);

    const ap = at(['apply', rid, '--repo-dir', s.repo]);
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stdout, new RegExp(`Doc-change-approved: "'Gemini may release the 'guide' edit' \\(chat 2026-12-13T00:00Z\\); grant ${gid}, released by gemini:g1 .*" -> docs/guide\\.md`));
    assert.equal(readFileSync(join(s.repo, 'docs/guide.md'), 'utf8'), '# Guide\n\nGranted first sentence.\n\nSecond sentence.\n');
    git(s.repo, 'checkout', '--', 'docs/guide.md');
    assert.equal(at(['close', rid, 'released', 'landed', '--by', 'gemini:g1']).status, 0);

    // A second release the grant does not list is refused; an expired grant is refused.
    const other = s.holdGuide('bbbb2222', 'guide-other', '# Guide\n\nOther first sentence.\n\nSecond sentence.\n');
    assert.match(at(['decide', other, 'released', '--grant', gid, '--by', 'gemini:g1']).stderr, /does not list bbbb2222-guide-other/);
    const old = at(['grant', '--to', 'gemini:g1', '--ids', other, '--words', 'w', '--said', 's', '--hours', '-1']);
    const oldId = old.stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    assert.match(at(['decide', other, 'released', '--grant', oldId, '--by', 'gemini:g1']).stderr, /expired/);

    // A revoked grant is refused, and so is a decision made under it before the revoke.
    const g3 = at(['grant', '--to', 'gemini:g1', '--ids', other, '--words', 'w', '--said', 's']);
    const gid3 = g3.stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    assert.equal(at(['decide', other, 'released', '--grant', gid3, '--by', 'gemini:g1']).status, 0);
    assert.match(at(['grant', 'revoke', gid3]).stderr, /--by AGENT/);
    assert.equal(at(['grant', 'revoke', gid3, '--by', 'claude:owner']).status, 0);
    assert.equal(JSON.parse(at(['grant', 'show', gid3]).stdout).revoked.by, 'claude:owner');
    assert.match(at(['apply', other, '--repo-dir', s.repo]).stderr, /was revoked/);

    // A discard needs a reason, and apply then sends the delegate to close.
    const g2 = at(['grant', '--to', 'gemini:g1', '--ids', other, '--words', 'w', '--said', 's']);
    const gid2 = g2.stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    assert.match(at(['decide', other, 'discarded', '--grant', gid2, '--by', 'gemini:g1']).stderr, /needs --note/);
    assert.equal(at(['decide', other, 'discarded', '--grant', gid2, '--by', 'gemini:g1', '--note', 'duplicate']).status, 0);
    assert.match(at(['apply', other, '--repo-dir', s.repo]).stderr, /was discarded under grant/);
    const cl = at(['close', other, 'discarded', 'duplicate', '--by', 'gemini:g1']);
    assert.equal(cl.status, 0, cl.stderr);

    // The owner's quoted words still apply every edit.
    const third = s.holdGuide('cccc3333', 'guide-third', '# Guide\n\nThird first sentence.\n\nSecond sentence.\n');
    const all = at(['apply', third, '--repo-dir', s.repo, '--all-edits', '--owner-words', 'Ship the third']);
    assert.equal(all.status, 0, all.stderr);
    assert.match(all.stdout, /Doc-change-approved: "Ship the third" -> docs\/guide\.md/);
  } finally { s.done(); }
});
