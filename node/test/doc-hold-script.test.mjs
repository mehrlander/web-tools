// skills/documentation/doc-hold.py: the branch-free doc hold workflow in a
// throwaway checkout and private store, read from doc-holds/ and doc-releases/,
// and doc-release.py, the old name, forwarding to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = join(repoRoot, 'skills/documentation/doc-hold.py');
const ALIAS = join(repoRoot, 'skills/documentation/doc-release.py');
const ENV = {
  ...process.env,
  DOC_DRAFTS_LOCAL: '1',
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
  const run = (cwd, args, extraEnv = {}, script = SCRIPT) => spawnSync('python3', [script, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...ENV, ...extraEnv },
    timeout: 60000,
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
  // A decision line as the Props view writes it, committed to the store's main.
  const ownerDecides = (rid, row) => {
    git(store, 'pull', '--rebase', '-q', 'origin', 'main');
    writeFileSync(join(store, `doc-releases/${rid}.decisions.jsonl`), JSON.stringify(row) + '\n');
    git(store, 'add', '-A'); git(store, 'commit', '-qm', 'owner decision'); git(store, 'push', '-q', 'origin', 'main');
  };
  return { box, owner, store, storeDir, repo, run, passReport, ownerDecides, done: () => rmSync(box, { recursive: true, force: true }) };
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
    // Hold refuses several edits until each says what it does.
    const mute = s.run(s.repo, ['hold', draft1, '--store', s.storeDir, ...M]);
    assert.equal(mute.status, 1);
    assert.match(mute.stderr, /what edit\(s\) 1, 2 each do/);
    assert.match(s.run(s.repo, ['why', draft1, '1', 'x'.repeat(101)]).stderr, /edit 1's line is 101 characters/);
    assert.match(s.run(s.repo, ['why', draft1, '3', 'Nothing.']).stderr, /no edit 3/);
    const said = s.run(s.repo, ['why', draft1, '1', 'Opening made plain.']);
    assert.match(said.stdout, /none yet on edit\(s\) 2/);
    assert.equal(s.run(s.repo, ['why', draft1, '2', 'Second sentence kept, on purpose.']).status, 0);
    const h1 = s.run(s.repo, ['hold', draft1, '--store', s.storeDir, ...M]);
    assert.equal(h1.status, 0, h1.stderr);
    assert.match(h1.stdout, /doc-releases\/abcd1234-guide-wording\.json/);
    assert.match(h1.stdout, /\?view=props&item=abcd1234-guide-wording/);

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
    assert.match(dup.stderr, /abcd1234-guide-wording \(edit 1 here, 1 there; edit 2 here, 2 there\) already holds acme\/widget:docs\/guide\.md/);

    const h2 = s.run(s.repo, ['hold', draft2, '--replaces', 'abcd1234-guide-wording', '--store', s.storeDir, ...M]);
    assert.equal(h2.status, 0, h2.stderr);

    // The replacing hold keeps the lines on the edits it repeats, and `why`
    // rewrites one on a held record.
    const lines = () => { git(s.store, 'fetch', '-q', 'origin');
      return JSON.parse(git(s.store, 'show', 'origin/main:doc-releases/ef567890-guide-wording-v2.json')).edits.map((e) => e.why); };
    assert.deepEqual(lines(), ['Opening made plain.', 'Second sentence kept, on purpose.']);
    assert.equal(s.run(s.repo, ['why', 'ef567890-guide-wording-v2', '2', 'Second sentence kept.', '--store', s.storeDir]).status, 0);
    assert.deepEqual(lines(), ['Opening made plain.', 'Second sentence kept.']);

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

// A hold drafted, critic-passed and held, as SKILL.md's Review runs it.
function holdOne(s, { session, slug, about, holdArgs = [], script } = {}) {
  const guide = join(s.repo, 'docs/guide.md');
  writeFileSync(guide, '# Guide\n\nClear first sentence.\n\nSecond sentence.\n');
  const draft = join(s.box, slug + '.json');
  const dr = s.run(s.repo, ['draft', guide, '--session', session, '--slug', slug,
    '--summary', 'Clarify the first sentence', ...(about ? ['--about', about] : []), '-o', draft]);
  assert.equal(dr.status, 0, dr.stderr);
  s.passReport(draft, guide);
  const h = s.run(s.repo, ['hold', draft, ...holdArgs, '--store', s.storeDir, ...M], {}, script);
  git(s.repo, 'checkout', '--', 'docs/guide.md');
  return { draft, h };
}

const lastMessage = (s) => git(s.store, 'log', '-1', '--format=%B', 'origin/main');

test('about: --about on draft and hold is stored, validated, and committed as an About: trailer', () => {
  const s = sandbox();
  try {
    const { draft, h } = holdOne(s, { session: 'aa11bb22', slug: 'about-one', about: 'Rename doc-release to doc-hold' });
    assert.equal(h.status, 0, h.stderr);
    assert.equal(JSON.parse(readFileSync(draft, 'utf8')).about, 'Rename doc-release to doc-hold');
    git(s.store, 'fetch', '-q', 'origin');
    assert.match(lastMessage(s), /^doc hold aa11bb22-about-one: held; matter [a-z0-9-]+\n\nAbout: Rename doc-release to doc-hold$/m);
    const [row] = JSON.parse(s.run(s.repo, ['list', '--json', '--store', s.storeDir]).stdout);
    assert.equal(row.about, 'Rename doc-release to doc-hold');

    // hold --about replaces the draft's, and close carries it on.
    const again = s.run(s.repo, ['hold', draft, '--about', 'The doc-hold rename', '--store', s.storeDir, ...M]);
    assert.equal(again.status, 0, again.stderr);
    git(s.store, 'fetch', '-q', 'origin');
    assert.match(lastMessage(s), /: updated; matter [a-z0-9-]+\n\nAbout: The doc-hold rename$/m);
    assert.equal(s.run(s.repo, ['close', 'aa11bb22-about-one', 'closed', '--store', s.storeDir]).status, 0);
    git(s.store, 'fetch', '-q', 'origin');
    assert.match(lastMessage(s), /closed, closed\n\nAbout: The doc-hold rename$/m);

    // A multi-line about is refused.
    const bad = s.run(s.repo, ['hold', draft, '--about', 'two\nlines', '--store', s.storeDir, ...M]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /about is one line/);
  } finally { s.done(); }
});

test('both names: records in doc-holds/ are read, decided and closed where they lie; new holds go to doc-releases/', () => {
  const s = sandbox();
  try {
    // The old name still runs every command, through the forwarder.
    const { h } = holdOne(s, { session: 'cc33dd44', slug: 'via-alias', script: ALIAS });
    assert.equal(h.status, 0, h.stderr);
    assert.match(h.stdout, /^doc-releases\/cc33dd44-via-alias\.json$/m);

    // A record already moved to doc-holds/, with its decision log beside it,
    // and a stale copy of the same id left in doc-releases/.
    git(s.store, 'pull', '-q', '--rebase', 'origin', 'main');
    mkdirSync(join(s.store, 'doc-holds'), { recursive: true });
    const moved = { schema: 'doc-hold/1', id: 'ee55ff66-moved', status: 'held', created: '2026-12-14T00:00:00Z',
      session: 'ee55ff66', slug: 'moved', file: 'acme/other:docs/x.md', summary: 'Moved record', about: 'Moved first',
      edits: [{ from: 'a', to: 'b' }] };
    writeFileSync(join(s.store, 'doc-holds/ee55ff66-moved.json'), JSON.stringify(moved, null, 2) + '\n');
    writeFileSync(join(s.store, 'doc-holds/ee55ff66-moved.decisions.jsonl'),
      JSON.stringify({ at: '2026-12-14T01:00:00Z', answer: 'keep it', decisions: [] }) + '\n');
    writeFileSync(join(s.store, 'doc-releases/ee55ff66-moved.json'), JSON.stringify({ ...moved, summary: 'Stale copy' }) + '\n');
    git(s.store, 'add', '-A');
    git(s.store, 'commit', '-qm', 'move one record');
    git(s.store, 'push', '-q', 'origin', 'main');

    const rows = JSON.parse(s.run(s.repo, ['list', '--json', '--store', s.storeDir]).stdout);
    assert.deepEqual(rows.map((r) => r.id).sort(), ['cc33dd44-via-alias', 'ee55ff66-moved']);
    assert.equal(rows.find((r) => r.id === 'ee55ff66-moved').summary, 'Moved record', 'doc-holds/ wins on a shared id');
    const dec = s.run(s.repo, ['decisions', 'ee55ff66-moved', '--store', s.storeDir]);
    assert.match(dec.stdout, /keep it/);

    const cl = s.run(s.repo, ['close', 'ee55ff66-moved', 'closed', 'done', '--store', s.storeDir]);
    assert.equal(cl.status, 0, cl.stderr);
    assert.equal(cl.stdout.trim(), 'doc-holds/ee55ff66-moved.json');
    git(s.store, 'pull', '-q', '--rebase', 'origin', 'main');
    const log = readFileSync(join(s.store, 'doc-holds/ee55ff66-moved.decisions.jsonl'), 'utf8').trim().split('\n');
    assert.equal(log.length, 2);
    assert.equal(JSON.parse(readFileSync(join(s.store, 'doc-holds/ee55ff66-moved.json'), 'utf8')).status, 'closed');
  } finally { s.done(); }
});

test('a --filter=blob:none store clone lists and holds without fetching blobs outside the store folder', () => {
  const s = sandbox();
  try {
    // Fill the store's origin with files outside doc-releases/, then clone it blobless.
    git(s.store, 'pull', '-q', '--rebase', 'origin', 'main');
    mkdirSync(join(s.store, 'other'), { recursive: true });
    for (let i = 0; i < 40; i++) writeFileSync(join(s.store, 'other', `f${i}.txt`), `unrelated ${i}\n`);
    writeFileSync(join(s.store, 'doc-releases/11aa22bb-seed.json'), JSON.stringify({
      schema: 'doc-release/1', id: '11aa22bb-seed', status: 'held', created: '2026-12-13T00:00:00Z',
      session: '11aa22bb', slug: 'seed', file: 'acme/other:docs/y.md', summary: 'Seed', edits: [{ from: 'a', to: 'b' }],
    }) + '\n');
    git(s.store, 'add', '-A');
    git(s.store, 'commit', '-qm', 'unrelated files');
    git(s.store, 'push', '-q', 'origin', 'main');
    const origin = join(s.owner, 'store.git');
    git(origin, 'config', 'uploadpack.allowFilter', 'true');
    const thin = join(s.owner, 'thin');
    git(s.owner, 'clone', '-q', '--no-checkout', '--filter=blob:none', 'file://' + origin, thin);
    const missing = () => git(thin, 'rev-list', '--objects', '--missing=print', 'origin/main')
      .split('\n').filter((l) => l.startsWith('?')).length;
    const before = missing();
    assert.ok(before >= 40, `blobless clone misses the unrelated blobs (${before})`);

    const storeDir = join(thin, 'doc-releases');
    const listed = s.run(s.repo, ['list', '--json', '--store', storeDir]);
    assert.equal(listed.status, 0, listed.stderr || String(listed.error));
    assert.deepEqual(JSON.parse(listed.stdout).map((r) => r.id), ['11aa22bb-seed']);

    const guide = join(s.repo, 'docs/guide.md');
    writeFileSync(guide, '# Guide\n\nClear first sentence.\n\nSecond sentence.\n');
    const draft = join(s.box, 'thin.json');
    assert.equal(s.run(s.repo, ['draft', guide, '--session', '33cc44dd', '--slug', 'thin', '-o', draft]).status, 0);
    s.passReport(draft, guide);
    const h = s.run(s.repo, ['hold', draft, '--store', storeDir, ...M]);
    assert.equal(h.status, 0, h.stderr || String(h.error));

    // Nothing outside the store folder was fetched, and the pushed tree kept every other file.
    assert.ok(missing() >= 40, 'the unrelated blobs are still missing after list and hold');
    const files = git(origin, 'ls-tree', '-r', '--name-only', 'main').split('\n');
    assert.ok(files.includes('other/f39.txt'));
    assert.ok(files.includes('doc-releases/33cc44dd-thin.json'));
    assert.ok(files.includes('doc-releases/11aa22bb-seed.json'));
    assert.ok(files.includes('.web-tools.json'));
  } finally { s.done(); }
});

test('stats reads an edit to a list entry as its text and note', () => {
  const box = mkdtempSync(join(tmpdir(), 'doc-hold-entry-'));
  try {
    const p = join(box, 'r.json');
    writeFileSync(p, JSON.stringify({ schema: 'doc-release/1', id: 'aaaa0000-entry', status: 'held', file: 'acme/widget:lists/peeves.json',
      edits: [{ item: 'P39', from: { text: 'Check-ins', note: 'Timed ones.' }, to: { text: 'Check-ins', note: 'None.' } }] }));
    const r = spawnSync('python3', [SCRIPT, 'stats', p], { encoding: 'utf8', env: ENV });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\| E1 None\..*\| 2 \| 1 \| -1 \|/);
  } finally { rmSync(box, { recursive: true, force: true }); }
});

test('stats counts words removed, added and net per edit, by matter, with the document length', () => {
  const box = mkdtempSync(join(tmpdir(), 'doc-hold-stats-'));
  try {
    const rel = {
      schema: 'doc-release/1', id: 'aaaa0000-stats', status: 'held', file: 'acme/widget:docs/guide.md',
      edits: [
        { from: 'First sentence.', to: 'First sentence, now longer.' },
        { from: 'Second sentence.', to: 'Second.' },
      ],
      matters: [{ id: 'grow-x', covers: [{ edit: 1 }] }, { id: 'trim-y', covers: [{ edit: 2 }] }],
    };
    const p = join(box, 'rel.json');
    writeFileSync(p, JSON.stringify(rel));
    const doc = join(box, 'guide.md');
    writeFileSync(doc, '# Guide\n\nFirst sentence.\n\nSecond sentence.\n');
    const r = spawnSync('python3', [SCRIPT, 'stats', p, '--doc', doc, '--json'], { encoding: 'utf8', env: ENV });
    assert.equal(r.status, 0, r.stderr);
    const st = JSON.parse(r.stdout);
    assert.deepEqual(st.edits.map(e => [e.removed, e.added, e.net, e.matters[0]]),
      [[1, 3, 2, 'grow-x'], [2, 1, -1, 'trim-y']]);
    assert.equal(st.before, 6);
    assert.equal(st.after, 7);
    const t = spawnSync('python3', [SCRIPT, 'stats', p, '--doc', doc], { encoding: 'utf8', env: ENV });
    assert.match(t.stdout, /grows from 6 to 7 words \(\+1, \+16\.7%\)/);
    assert.match(t.stdout, /- trim-y: 2 removed, 1 added, net -1/);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

test('check flags a failing critic, an edit under no matter, stale text and removed headings; hold refuses a failing run without a note', () => {
  const { box, store, storeDir, repo, run } = sandbox();
  try {
    const held = (id, extra) => ({
      schema: 'doc-release/1', id, status: 'held', session: id.slice(0, 8), slug: id.slice(9),
      file: 'acme/widget:docs/guide.md', summary: 's', created: '2026-12-16T00:00:00+00:00',
      review: { runs: [{ verdict: 'pass', trips: [] }] }, ...extra,
    });
    writeFileSync(join(storeDir, 'aaaa0000-clean.json'), JSON.stringify(held('aaaa0000-clean', {
      edits: [{ from: 'First sentence.', to: 'First line.' }], matters: [{ id: 'm-x', covers: [{ edit: 1 }] }],
    })));
    writeFileSync(join(storeDir, 'bbbb0000-shaky.json'), JSON.stringify(held('bbbb0000-shaky', {
      edits: [{ from: '# Guide\n\nFirst sentence.', to: 'First.' }, { from: 'Gone sentence.', to: 'New.' }],
      review: { runs: [{ verdict: 'fail', trips: [] }] },
    })));
    git(store, 'add', '-A'); git(store, 'commit', '-qm', 'holds'); git(store, 'push', '-q', 'origin', 'main');
    const r = run(repo, ['check', '--store', storeDir, '--repos', join(box, 'acme', '..'), '--json']);
    assert.equal(r.status, 0, r.stderr);
    const rows = Object.fromEntries(JSON.parse(r.stdout).map(x => [x.id, x.findings]));
    assert.deepEqual(rows['aaaa0000-clean'], []);
    const f = rows['bbbb0000-shaky'].join('\n');
    assert.match(f, /critic: the latest of 1 runs is fail/);
    assert.match(f, /matter: none named/);
    assert.match(f, /main: edits 2 no longer match the text/);
    assert.match(f, /heading\(s\): # Guide/);
    const draft = join(box, 'fail-draft.json');
    writeFileSync(draft, JSON.stringify({ ...held('cccc0000-fail', { edits: [{ from: 'Second sentence.', to: 'Second.' }] }),
      status: undefined, review: { runs: [{ verdict: 'fail', trips: [] }] } }));
    const h = run(repo, ['hold', draft, '--store', storeDir, '--new-matter', 'T', '--matter-why', 'W']);
    assert.notEqual(h.status, 0);
    assert.match(h.stderr, /latest peeves-critic run failed/);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
});

test('review commits the draft to doc-drafts/ with each run naming its source; pull hands it to a worker; hold removes it', () => {
  const s = sandbox();
  const COMMIT = { DOC_DRAFTS_LOCAL: '0' };
  try {
    const guide = join(s.repo, 'docs/guide.md');
    writeFileSync(guide, '# Guide\n\nClear first sentence.\n\nSecond sentence.\n');
    const lead = join(s.box, 'lead.json');
    assert.equal(s.run(s.repo, ['draft', guide, '--session', 'feed1234', '--slug', 'guide-runs', '-o', lead]).status, 0);
    const report = join(s.box, 'fail.txt');
    writeFileSync(report, 'VERDICT: FAIL\n- 1. vague: "Clear first sentence." says nothing\n');
    const r1 = s.run(s.repo, ['review', lead, guide, report, '--store', s.storeDir], COMMIT);
    assert.equal(r1.status, 0, r1.stderr);
    assert.match(r1.stdout, /committed: doc-drafts\/feed1234-guide-runs\.json \(run 1\)/);

    // The run names the version it read: the text's blob id, HEAD, and that the file differs from HEAD.
    git(s.store, 'fetch', '-q', 'origin');
    const there = JSON.parse(git(s.store, 'show', 'origin/main:doc-drafts/feed1234-guide-runs.json'));
    const src = there.review.runs[0].source;
    assert.equal(src.path, 'docs/guide.md');
    assert.equal(src.dirty, true);
    assert.equal(src.head, git(s.repo, 'rev-parse', 'HEAD').trim());
    assert.equal(src.blob, execFileSync('git', ['hash-object', guide], { encoding: 'utf8' }).trim());
    // Drafts stay out of the held list.
    assert.deepEqual(JSON.parse(s.run(s.repo, ['list', '--json', '--store', s.storeDir]).stdout), []);

    // A worker pulls the committed draft and records the next run into it.
    const worker = join(s.box, 'worker.json');
    const pulled = s.run(s.repo, ['pull', 'feed1234-guide-runs', '-o', worker, '--store', s.storeDir]);
    assert.equal(pulled.status, 0, pulled.stderr);
    assert.match(pulled.stdout, /1 run\(s\)/);
    writeFileSync(guide, '# Guide\n\nThe guide covers setup.\n\nSecond sentence.\n');
    s.passReport.call(null, worker, guide);
    const w2 = s.run(s.repo, ['review', worker, guide, join(s.box, 'critic.txt'), '--store', s.storeDir], COMMIT);
    assert.equal(w2.status, 0, w2.stderr);

    // The lead's copy is now behind: its run is refused until it pulls.
    const stale = s.run(s.repo, ['review', lead, guide, join(s.box, 'critic.txt'), '--store', s.storeDir], COMMIT);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /run pull feed1234-guide-runs/);
    assert.equal(s.run(s.repo, ['pull', 'feed1234-guide-runs', '-o', lead, '--store', s.storeDir]).status, 0);

    const h = s.run(s.repo, ['hold', lead, '--store', s.storeDir, ...M]);
    assert.equal(h.status, 0, h.stderr);
    git(s.store, 'fetch', '-q', 'origin');
    const tree = git(s.store, 'ls-tree', '-r', '--name-only', 'origin/main');
    assert.match(tree, /doc-releases\/feed1234-guide-runs\.json/);
    assert.doesNotMatch(tree, /doc-drafts\//);
    assert.match(git(s.store, 'log', '-1', '--format=%s', 'origin/main'), /draft doc-drafts\/feed1234-guide-runs\.json removed/);
  } finally {
    s.done();
  }
});

test('private links: a hold on a web-tools document that adds one is refused, and the count a hold changes is told', () => {
  // The rule is web-tools' own test's, and the two public lists are one.
  const src = readFileSync(join(repoRoot, 'node/test/public-github-links.test.mjs'), 'utf8');
  const names = [...src.match(/PUBLIC_REPOS = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  const at = 'https://github.com/' + 'mehr' + 'lander/';
  const asks = {
    adds: { file: 'mehr' + 'lander/web-tools:docs/x.md', edits: [{ from: 'See it.', to: `See [it](${at}secret-repo/blob/main/a.md).` }, { from: 'a', to: 'b' }] },
    moves: { file: 'mehr' + 'lander/web-tools:docs/x.md', edits: [{ from: `${at}secret-repo.git`, to: 'gone' }, { from: 'x', to: `${at}secret-repo` }] },
    drops: { file: 'mehr' + 'lander/web-tools:docs/x.md', edits: [{ from: `${at}secret-repo`, to: `${at}web-tools.` }] },
    fresh: { file: 'mehr' + 'lander/web-tools:docs/y.md', new: true, content: `${at}secret-repo` },
    away: { file: 'mehr' + 'lander/other:docs/x.md', edits: [{ from: 'a', to: `${at}secret-repo` }] },
  };
  const out = spawnSync('python3', ['-B', '-c', `import importlib.util,json,sys
s=importlib.util.spec_from_file_location('dh',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
q=json.load(sys.stdin);print(json.dumps([sorted(m.PUBLIC_REPOS),{k:m.private_link_change(v) for k,v in q.items()}]))`, SCRIPT],
  { encoding: 'utf8', input: JSON.stringify(asks) });
  assert.equal(out.status, 0, out.stderr);
  const [py, got] = JSON.parse(out.stdout);
  assert.deepEqual(py, names, 'doc-hold.py and public-github-links.test.mjs name the same public repositories');
  assert.deepEqual(got, { adds: [1, [1]], moves: [0, [2]], drops: [-1, []], fresh: [1, []], away: [0, []] });

  // The hold itself, on a checkout whose origin is web-tools.
  const s = sandbox();
  try {
    const { work } = initRepo(join(s.box, 'mehr' + 'lander'), 'web-tools', { 'docs/x.md': '# X\n\nSee it.\n' });
    const file = join(work, 'docs/x.md'), draft = join(s.box, 'x.json');
    writeFileSync(file, `# X\n\nSee [it](${at}secret-repo/blob/main/a.md).\n`);
    assert.equal(s.run(work, ['draft', file, '--session', 'dddd1111', '--slug', 'x-link', '--summary', 'Link it', '-o', draft]).status, 0);
    s.passReport(draft, file);
    const h = s.run(work, ['hold', draft, '--store', s.storeDir, ...M]);
    assert.equal(h.status, 1);
    assert.match(h.stderr, /doc-hold: edit\(s\) 1: .*Name the path in backticks, without a link/);
    assert.deepEqual(JSON.parse(s.run(work, ['list', '--json', '--store', s.storeDir]).stdout), []);
  } finally { s.done(); }
});

test('apply lands only what was decided: a grant binds its delegate, an open edit waits, and the owner can be quoted', () => {
  const s = sandbox();
  try {
    const guide = join(s.repo, 'docs/guide.md'), base = readFileSync(guide, 'utf8');
    const at = (args) => s.run(s.repo, [...args, '--store', s.storeDir]);
    const reset = () => git(s.repo, 'checkout', '--', 'docs/guide.md');
    const hold = (session, slug, text) => {
      writeFileSync(guide, text);
      const d = join(s.box, slug + '.json');
      assert.equal(s.run(s.repo, ['draft', guide, '--session', session, '--slug', slug, '--summary', slug, '-o', d]).status, 0);
      s.passReport(d, guide);
      const n = JSON.parse(readFileSync(d, 'utf8')).edits.length;
      for (let i = 1; i <= n; i++) assert.equal(s.run(s.repo, ['why', d, String(i), 'Said plainly.']).status, 0);
      reset();
      const h = at(['hold', d, ...M]);
      assert.equal(h.status, 0, h.stderr);
      return `${session}-${slug}`;
    };
    const both = '# Guide\n\nPlain first.\n\nPlain second.\n';
    const rid = hold('aaaa1111', 'guide-grant', both);
    const apply = (...more) => { reset(); return at(['apply', rid, '--repo-dir', s.repo, ...more]); };

    assert.match(apply().stderr, /has no decision to apply/);
    assert.match(apply('--all-edits').stderr, /has no decision to apply/, 'the old flag approves nothing');
    assert.match(apply('--owner-words', 'Fine.').stderr, /--said names where and when/);
    const quoted = apply('--owner-words', 'Ship "both"', '--said', 'chat, 01:00Z');
    assert.equal(quoted.status, 0, quoted.stderr);
    assert.match(quoted.stdout, /Doc-change-approved: "Ship 'both' \(chat, 01:00Z\)" -> docs\/guide\.md/);
    assert.equal(readFileSync(guide, 'utf8'), both);

    // The owner confirms one edit and leaves the other: only the first lands.
    s.ownerDecides(rid, { at: '2026-12-12T10:00:00Z', answer: '1 confirmed, 1 open', by: 'owner', decisions: [{ edit: 1, decision: 'confirmed' }, { edit: 2, decision: 'open' }] });
    const part = apply();
    assert.equal(part.status, 0, part.stderr);
    assert.match(part.stderr, /edit\(s\) 2 undecided and not applied/);
    assert.match(part.stdout, /approved aaaa1111-guide-grant in the Props view 2026-12-12T10:00:00Z/);
    assert.equal(readFileSync(guide, 'utf8'), base.replace(/^(# Guide\n\n)[^\n]+/, '$1Plain first.'));

    // A grant.
    const mk = (...more) => at(['grant', '--to', 'gemini:g1', '--ids', rid, '--words', 'Release the "guide" edit', '--said', 'chat', ...more]).stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    const decide = (gid, act, by, ...more) => at(['decide', rid, act, '--grant', gid, '--by', by, ...more]);
    assert.match(at(['grant', '--to', 'gemini:g1', '--ids', 'nope-missing', '--words', 'w', '--said', 's']).stderr, /no hold nope-missing/);
    const other = hold('bbbb2222', 'guide-other', base.replace('# Guide', '# The guide'));
    const elsewhere = at(['grant', '--to', 'gemini:g1', '--ids', other, '--words', 'w', '--said', 's']).stdout.match(/Grant (g-\d{6}-[0-9a-f]{6})/)[1];
    assert.match(decide(elsewhere, 'released', 'gemini:g1').stderr, /does not list aaaa1111-guide-grant/);
    const g1 = mk('--allow', 'released');
    assert.deepEqual(JSON.parse(at(['grant', 'show', g1]).stdout).holds, [rid]);
    assert.match(decide(g1, 'released', 'codex:c1').stderr, /is to gemini:g1, not codex:c1/);
    assert.match(decide(g1, 'discarded', 'gemini:g1', '--note', 'x').stderr, /allows released, not discarded/);
    assert.match(decide('g-000000-000000', 'released', 'gemini:g1').stderr, /no such grant/);
    assert.match(decide(mk('--hours', '-1'), 'released', 'gemini:g1').stderr, /expired/);
    assert.equal(decide(g1, 'released', 'gemini:g1').status, 0);
    const ap = apply();
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stdout, new RegExp(`Doc-change-approved: "'Release the 'guide' edit' \\(chat\\); grant ${g1}, released by gemini:g1 `));
    assert.equal(readFileSync(guide, 'utf8'), both);

    // Revoking ends decisions already made under it; a discard needs a reason and does not apply.
    assert.match(at(['grant', 'revoke', g1]).stderr, /--by AGENT/);
    assert.equal(at(['grant', 'revoke', g1, '--by', 'claude:w']).status, 0);
    assert.match(apply().stderr, /was revoked/);
    const g2 = mk();
    assert.match(decide(g2, 'discarded', 'gemini:g1').stderr, /needs --note/);
    assert.equal(decide(g2, 'discarded', 'gemini:g1', '--note', 'duplicate').status, 0);
    assert.match(apply().stderr, /was discarded under grant/);
    assert.equal(at(['close', rid, 'discarded', 'duplicate', '--by', 'gemini:g1']).status, 0);
    assert.match(decide(g2, 'released', 'gemini:g1').stderr, /is closed, not held/);
  } finally { s.done(); }
});

test('two holds stand on one document when their edits touch different text, and each applies after the other', () => {
  const s = sandbox();
  try {
    const guide = join(s.repo, 'docs/guide.md'), base = readFileSync(guide, 'utf8');
    const hold = (session, slug, text, ...more) => {
      writeFileSync(guide, text);
      const draft = join(s.box, slug + '.json');
      assert.equal(s.run(s.repo, ['draft', guide, '--session', session, '--slug', slug, '--summary', slug, '-o', draft]).status, 0);
      s.passReport(draft, guide);
      git(s.repo, 'checkout', '--', 'docs/guide.md');
      return s.run(s.repo, ['hold', draft, '--store', s.storeDir, ...M, ...more]);
    };
    const paras = base.split('\n\n').map((x) => x.trim());
    const swap = (k, t) => paras.map((x, i) => (i === k ? t : x)).join('\n\n') + '\n';
    const one = hold('aaaa0001', 'first-para', swap(1, 'A plain first sentence.'));
    assert.equal(one.status, 0, one.stderr);
    const two = hold('bbbb0002', 'second-para', swap(2, 'A plain second sentence.'));
    assert.equal(two.status, 0, two.stderr);
    assert.match(two.stderr, /also held on docs\/guide\.md, on other text: aaaa0001-first-para/);
    const three = hold('cccc0003', 'first-again', swap(1, 'Another first sentence.'));
    assert.equal(three.status, 1);
    assert.match(three.stderr, /aaaa0001-first-para \(edit 1 here, 1 there\) already holds .*--replaces aaaa0001-first-para,/);
    assert.doesNotMatch(three.stderr, /bbbb0002/);
    for (const id of ['bbbb0002-second-para', 'aaaa0001-first-para']) {
      const ap = s.run(s.repo, ['apply', id, '--owner-words', 'Fine.', '--said', 'chat', '--repo-dir', s.repo, '--store', s.storeDir]);
      assert.equal(ap.status, 0, ap.stderr);
    }
    const now = readFileSync(guide, 'utf8');
    assert.match(now, /A plain first sentence\./);
    assert.match(now, /A plain second sentence\./);
  } finally { s.done(); }
});

test('touching: a line both change or hang on touches; lines an edit leaves, rules, short scraps and other entries do not', () => {
  const E = (...from) => ({ edits: from.map((x) => ({ from: x, to: 'z' })) });
  const list = (x) => x.replace(/\w+/g, '- Item $& here.').replace(/ (?=- )/g, '\n'), G = (from, to) => ({ edits: [{ from: list(from), to: list(to) }] });
  const L = (...item) => ({ file: 'o/r:lists/x.json', edits: item.map((x) => ({ item: x, from: { text: 'a' }, to: { text: 'b' } })) });
  const asks = {
    apart: [E('One line of text.'), E('Another line of text.')],
    line: [E('Intro.', 'Shared line here.\nMore.'), E('Shared line here.')],
    inside: [E('- **Lead:** the rule is stated here.'), E('the rule is stated here')],
    scraps: [E('One.\n\n---\n\n```'), E('Two.\n\n---\n\n```')],
    fresh: [{ new: true, content: 'x' }, E('One line of text.')],
    entries: [L('a', 'b'), L('c')],
    entry: [L('a', 'b'), L('b')],
    // One list of three, by the lines each changes.
    left: [G('a1 a2 a3', 'a1 z a3'), G('a1 a2 a3', 'a1 a2 z')],
    same: [G('a1 a2 a3', 'a1 z a3'), G('a1 a2 a3', 'a1 y a3')],
    after: [G('a1 a2 a3', 'a1 a2 z a3'), G('a1 a2 a3', 'a1 y a3')],
    before: [G('a1 a2 a3', 'a1 a2 z a3'), G('a1 a2 a3', 'a1 a2 y')],
    added: [G('a1 a2 a3', 'a1 a2 z a3'), G('a1 a2 a3', 'a1 a2 y a3')],
  };
  const out = spawnSync('python3', ['-B', '-c', `import importlib.util,json,sys
s=importlib.util.spec_from_file_location('dh',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
print(json.dumps({k:m.touching(*v) for k,v in json.load(sys.stdin).items()}))`, SCRIPT], { encoding: 'utf8', input: JSON.stringify(asks) });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(JSON.parse(out.stdout), { apart: [], line: [[2, 1]], inside: [[1, 1]], scraps: [], fresh: [[0, 0]], entries: [], entry: [[2, 1]],
    left: [], same: [[1, 1]], after: [[1, 1]], before: [], added: [[1, 1]] });
});
