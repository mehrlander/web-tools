// The matter store (inquiry matters-gz4meg): the `matter/1` schema as
// kits/matters.js checks it and skills/documentation/matters.py writes it,
// every file in a sibling web-tools-private checkout's matters/ where one is
// present, and doc-release.py's hold, matters and close against a throwaway
// store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { makeWindow } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';

const { window } = makeWindow();
for (const k of ['kept-files', 'matters']) window.eval(readFileSync(join(repoRoot, 'lib/kits/' + k + '.js'), 'utf8'));
// The kit runs in the jsdom window's realm: its arrays are copied into this
// one before a deep comparison.
const K = window.Matters, J = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const M = { check: (o) => J(K.check(o)), edits: (m, r) => J(K.edits(m, r)), href: K.href,
  byRelease: (ms) => new Map([...K.byRelease(ms)].map(([k, v]) => [k, [...v].map((x) => ({ matter: x.matter, edits: J(x.edits) }))])) };
const SCRIPT = join(repoRoot, 'skills/documentation/doc-release.py');
const MATTERS_PY = join(repoRoot, 'skills/documentation/matters.py');

const GOOD = {
  schema: 'matter/1', id: 'guide-intro-a1b2c3', title: 'Guide intro', why: 'The guide opens with a vague sentence.',
  status: 'open', created: '2026-12-15T00:00:00+00:00', updated: '2026-12-15T00:00:00+00:00',
  releases: [{ id: 'abcd1234-guide', edits: [1, 3] }, { id: 'abcd1234-new-doc' }], sessions: ['abcd1234'],
};
const BAD = [
  ['no why', { ...GOOD, why: '' }, /why is one sentence/],
  ['an unknown status', { ...GOOD, status: 'held' }, /status is open, released or dropped/],
  ['no release', { ...GOOD, releases: [] }, /releases names at least one release/],
  ['unsorted edits', { ...GOOD, releases: [{ id: 'abcd1234-guide', edits: [3, 1] }] }, /sorted list of edit numbers/],
  ['a long session id', { ...GOOD, sessions: ['abcd12345'] }, /eight-hex/],
  ['drafted false', { ...GOOD, drafted: false }, /drafted is true or absent/],
  ['a need on itself', { ...GOOD, needs: [GOOD.id] }, /needs is a list of other matters/],
  ['an unknown link', { ...GOOD, links: { pr: 'x' } }, /links holds inquiry/],
  ['a two-line note', { ...GOOD, note: 'one\ntwo' }, /note is one line/],
  ['a two-line condition', { ...GOOD, condition: 'one\ntwo' }, /condition is one line/],
  ['a spot that is not a list', { ...GOOD, spot: 'docs/a.md' }, /spot is a list of passages/],
  ['a placement without why', { ...GOOD, placements: [{ place: 'docs/a.md', taken: true }] }, /placements is a list of \{place, taken, why\}/],
  ['a placement taken as a word', { ...GOOD, placements: [{ place: 'docs/a.md', taken: 'yes', why: 'It owns the rule.' }] }, /placements is a list/],
  ['no release and no framing', { ...GOOD, releases: [], condition: 'Seen.' }, /unless the matter is filed/],
];
// A filed matter: framed before any wording is held, so it names no release.
const FILED = { ...GOOD, releases: [], condition: 'web-tools#1 renamed the flag.', spot: ['docs/a.md: Flags (L3-4)'],
  placements: [{ place: 'docs/a.md', taken: true, why: 'It lists the flags.' }, { place: 'README.md', taken: false, why: 'It links to docs/a.md.' }],
  links: { note: 'nabc123def456' } };

// matters.py's errors() on each object, one Python run.
const pyErrors = (objs) => JSON.parse(execFileSync('python3', ['-B', '-c', `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("matters", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([m.errors(o) for o in json.load(sys.stdin)]))`, MATTERS_PY], { input: JSON.stringify(objs), encoding: 'utf8' }));

test('the kit and matters.py accept a valid matter and refuse each fault with the same words', () => {
  assert.deepEqual(M.check(GOOD), []);
  assert.deepEqual(M.check(FILED), [], 'a filed matter');
  const py = pyErrors([GOOD, FILED, ...BAD.map(([, o]) => o)]);
  assert.deepEqual(py[0], []);
  assert.deepEqual(py.splice(1, 1)[0], [], 'matters.py accepts a filed matter');
  BAD.forEach(([name, o, re], i) => {
    assert.match(M.check(o).join('; '), re, name);
    assert.deepEqual(py[i + 1], M.check(o), `${name}: the two checks agree`);
  });
});

test('byRelease and edits read which edits of a release each matter covers', () => {
  const other = { ...GOOD, id: 'other-zzzzzz', releases: [{ id: 'abcd1234-guide', edits: [2] }] };
  const map = M.byRelease([GOOD, other]);
  assert.deepEqual(map.get('abcd1234-guide').map((x) => [x.matter.id, x.edits]), [['guide-intro-a1b2c3', [1, 3]], ['other-zzzzzz', [2]]]);
  assert.equal(map.get('abcd1234-new-doc')[0].edits, null, 'a whole release');
  assert.deepEqual(M.edits(GOOD, 'abcd1234-guide'), [1, 3]);
  assert.equal(M.edits(GOOD, 'abcd1234-new-doc'), null);
  assert.deepEqual(M.edits(GOOD, 'nope0000-x'), []);
  assert.match(M.href(GOOD), /\?view=props&matter=guide-intro-a1b2c3$/);
});

// The live store, where this workspace has the registry checked out beside
// this repo and current; skipped elsewhere (CI has no private checkout). A
// release is read from doc-holds/ and from doc-releases/, its folder before
// the move, in doc-hold.py's order.
const LIVE = privateDir('matters');
const HOLDS = ['doc-holds', 'doc-releases'].map(privateDir).filter(Boolean);
test('every matter in the sibling web-tools-private checkout is valid and names a release that exists', { skip: !LIVE && privateSkip('matters') }, () => {
  for (const f of readdirSync(LIVE).filter((n) => n.endsWith('.json'))) {
    const m = JSON.parse(readFileSync(join(LIVE, f), 'utf8'));
    assert.deepEqual(M.check(m), [], f);
    assert.equal(m.id + '.json', f, `${f}: the file is named by its id`);
    for (const x of m.releases) assert.ok(HOLDS.some((d) => existsSync(join(d, x.id + '.json'))), `${f}: release ${x.id} exists`);
  }
});

// A throwaway store and document repo, as doc-release-script.test.mjs builds them.
const ENV = { ...process.env, DOC_DRAFTS_LOCAL: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...a], { env: ENV, encoding: 'utf8' });
function initRepo(box, name, files) {
  const origin = join(box, name + '.git'), work = join(box, name);
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  for (const [p, body] of Object.entries(files)) { mkdirSync(join(work, dirname(p)), { recursive: true }); writeFileSync(join(work, p), body); }
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'seed'); git(work, 'push', '-q', 'origin', 'main');
  return work;
}

test('hold requires a matter, writes it to matters/ in the same commit, matters lists it, a second hold joins it, close settles it', () => {
  const box = mkdtempSync(join(tmpdir(), 'matters-'));
  try {
    const store = initRepo(box, 'store', { '.web-tools.json': JSON.stringify({ 'doc-releases': 'doc-releases' }), 'doc-releases/.keep': '' });
    const repo = initRepo(box, 'widget', { 'docs/a.md': '# A\n\nOne.\n\nTwo.\n', 'docs/b.md': '# B\n\nThree.\n' });
    const S = ['--store', join(store, 'doc-releases')];
    const run = (args) => spawnSync('python3', ['-B', SCRIPT, ...args], { cwd: repo, env: ENV, encoding: 'utf8' });
    const draft = (file, text, session, slug) => {
      writeFileSync(join(repo, file), text);
      const out = join(box, slug + '.json');
      assert.equal(run(['draft', join(repo, file), '--session', session, '--slug', slug, '--summary', 'Tighten', '-o', out]).status, 0);
      const spans = run(['review', out, join(repo, file), '--spans']);
      const report = join(box, slug + '.txt');
      writeFileSync(report, 'VERDICT: PASS\n' + [...spans.stdout.matchAll(/^(\d+):/gm)].map((m) => `- ${m[1]}. pass: clear`).join('\n') + '\n');
      assert.equal(run(['review', out, join(repo, file), report]).status, 0);
      JSON.parse(readFileSync(out, 'utf8')).edits?.forEach((e, i) => assert.equal(run(['why', out, String(i + 1), 'Said plainly.']).status, 0));
      git(repo, 'checkout', '--', file);
      return out;
    };
    const fileAt = (p) => JSON.parse(git(store, 'show', 'origin/main:' + p));
    const d1 = draft('docs/a.md', '# A\n\nOne, said plainly.\n\nTwo, said plainly.\n', 'aaaa1111', 'a-plain');

    let r = run(['hold', d1, ...S]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /every held edit belongs to a matter/);
    r = run(['hold', d1, ...S, '--new-matter', 'Plain openings']);
    assert.equal(r.status, 1, 'a new matter without its why');
    assert.match(r.stderr, /--matter-why/);
    r = run(['hold', d1, ...S, '--matter', 'no-such-matter']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no matter no-such-matter in the store/);
    assert.equal(git(store, 'ls-remote', 'origin', 'main').split('\t')[0], git(store, 'rev-parse', 'origin/main').trim(), 'a refusal writes nothing');

    r = run(['hold', d1, ...S, '--new-matter', 'Plain openings', '--matter-why', 'Each document opens on a sentence a newcomer can follow.']);
    assert.equal(r.status, 0, r.stderr);
    const mid = r.stdout.match(/^Matter: (plain-openings-[a-z0-9]{6}) \(open\)/m)?.[1];
    assert.ok(mid, r.stdout);
    git(store, 'fetch', '-q', 'origin');
    assert.match(git(store, 'log', '-1', '--format=%s', 'origin/main'), new RegExp('doc hold aaaa1111-a-plain: held; matter ' + mid));
    let m = fileAt(`matters/${mid}.json`);
    assert.deepEqual(M.check(m), []);
    assert.deepEqual(m.releases, [{ id: 'aaaa1111-a-plain', edits: [1, 2] }]);
    assert.deepEqual(m.sessions, ['aaaa1111']);
    const rec = fileAt('doc-releases/aaaa1111-a-plain.json');
    assert.deepEqual(rec.matters, [{ id: mid, title: 'Plain openings', covers: [{ edit: 1 }, { edit: 2 }] }]);

    const listed = run(['matters', ...S]);
    assert.equal(listed.status, 0, listed.stderr);
    assert.match(listed.stdout, new RegExp(`^${mid} \\[open, 1 doc\\(s\\), 2 edit\\(s\\)\\] Plain openings\\n    Each document`, 'm'));

    const d2 = draft('docs/b.md', '# B\n\nThree, said plainly.\n', 'bbbb2222', 'b-plain');
    r = run(['hold', d2, ...S, '--matter', mid]);
    assert.equal(r.status, 0, r.stderr);
    git(store, 'fetch', '-q', 'origin');
    m = fileAt(`matters/${mid}.json`);
    assert.deepEqual(m.releases.map((x) => x.id), ['aaaa1111-a-plain', 'bbbb2222-b-plain']);
    assert.deepEqual(m.sessions, ['aaaa1111', 'bbbb2222']);

    assert.equal(run(['close', 'aaaa1111-a-plain', 'released', ...S]).status, 0);
    git(store, 'fetch', '-q', 'origin');
    assert.equal(fileAt(`matters/${mid}.json`).status, 'open', 'still open while b is held');
    r = run(['close', 'bbbb2222-b-plain', 'Dropped', ...S]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`Matter: ${mid} is now released`));
    git(store, 'fetch', '-q', 'origin');
    assert.equal(fileAt(`matters/${mid}.json`).status, 'released');
    assert.match(run(['matters', ...S]).stdout, /no open matter/);
    r = run(['hold', d2, ...S, '--matter', mid]);
    assert.equal(r.status, 1, 'a released matter takes no more edits');
    assert.match(r.stderr, new RegExp(`matter ${mid} is released`));
  } finally { rmSync(box, { recursive: true, force: true }); }
});

// The store repairs of 2026-12-18 (Words program's matter docket): a hold
// that replaces another inherits its matters, `matters` counts live edits
// apart from closed ones, `matter assign` and `matter close` repair a matter
// by hand, and `orphans` finds an open matter with no live hold or with its
// held wording already on main.
test('hold --replaces inherits matters; matters, matter assign, matter close and orphans repair the store', () => {
  const box = mkdtempSync(join(tmpdir(), 'matters-'));
  try {
    const store = initRepo(box, 'store', { '.web-tools.json': JSON.stringify({ 'doc-holds': 'doc-holds' }), 'doc-holds/.keep': '' });
    const repo = initRepo(box, 'widget', { 'docs/a.md': '# A\n\nOne.\n\nTwo.\n', 'docs/b.md': '# B\n\nThree.\n' });
    const S = ['--store', join(store, 'doc-holds')];
    const run = (args) => spawnSync('python3', ['-B', SCRIPT, ...args], { cwd: repo, env: ENV, encoding: 'utf8' });
    const draft = (file, text, session, slug) => {
      writeFileSync(join(repo, file), text);
      const out = join(box, slug + '.json');
      assert.equal(run(['draft', join(repo, file), '--session', session, '--slug', slug, '--summary', 'Tighten', '-o', out]).status, 0);
      const spans = run(['review', out, join(repo, file), '--spans']);
      const report = join(box, slug + '.txt');
      writeFileSync(report, 'VERDICT: PASS\n' + [...spans.stdout.matchAll(/^(\d+):/gm)].map((m) => `- ${m[1]}. pass: clear`).join('\n') + '\n');
      assert.equal(run(['review', out, join(repo, file), report]).status, 0);
      JSON.parse(readFileSync(out, 'utf8')).edits?.forEach((e, i) => assert.equal(run(['why', out, String(i + 1), 'Said plainly.']).status, 0));
      git(repo, 'checkout', '--', file);
      return out;
    };
    const fileAt = (p) => { git(store, 'fetch', '-q', 'origin'); return JSON.parse(git(store, 'show', 'origin/main:' + p)); };

    let r = run(['hold', draft('docs/a.md', '# A\n\nOne, plainly.\n\nTwo, plainly.\n', 'aaaa1111', 'a-one'), ...S,
      '--new-matter', 'Plain words', '--matter-why', 'Each line says what it means.']);
    assert.equal(r.status, 0, r.stderr);
    const mid = r.stdout.match(/^Matter: (plain-words-[a-z0-9]{6})/m)[1];

    // The replacing hold names no matter: its one edit overlaps the old
    // edit 2 and so inherits the matter.
    r = run(['hold', draft('docs/a.md', '# A\n\nOne.\n\nTwo, again.\n', 'bbbb2222', 'a-two'), ...S, '--replaces', 'aaaa1111-a-one']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`^Matter: ${mid} \\(open\\)`, 'm'));
    let m = fileAt(`matters/${mid}.json`);
    assert.deepEqual(m.releases, [{ id: 'aaaa1111-a-one', edits: [1, 2] }, { id: 'bbbb2222-a-two', edits: [1] }]);
    assert.deepEqual(fileAt('doc-holds/bbbb2222-a-two.json').matters, [{ id: mid, title: 'Plain words', covers: [{ edit: 1 }] }]);
    assert.equal(fileAt('doc-holds/aaaa1111-a-one.json').status, 'closed');

    // matters counts the live hold's edit and shows the closed hold's apart.
    assert.match(run(['matters', ...S]).stdout,
      new RegExp(`^${mid} \\[open, 1 doc\\(s\\), 1 edit\\(s\\); 2 edit\\(s\\) in 1 closed hold\\(s\\)\\] Plain words`, 'm'));

    // matter assign puts a held hold under a second, new matter.
    r = run(['hold', draft('docs/b.md', '# B\n\nThree, plainly.\n', 'cccc3333', 'b-one'), ...S, '--matter', mid]);
    assert.equal(r.status, 0, r.stderr);
    r = run(['matter', 'assign', 'cccc3333-b-one', ...S, '--new-matter', 'B reads well', '--matter-why', 'B opens on a plain line.']);
    assert.equal(r.status, 0, r.stderr);
    const mid2 = r.stdout.match(/^Matter: (b-reads-well-[a-z0-9]{6}) \(open\)/m)[1];
    assert.deepEqual(fileAt('doc-holds/cccc3333-b-one.json').matters.map((x) => x.id), [mid, mid2]);
    assert.deepEqual(fileAt(`matters/${mid2}.json`).releases, [{ id: 'cccc3333-b-one', edits: [1] }]);

    // matter close refuses a matter that still covers a held hold.
    r = run(['matter', 'close', mid2, 'released', 'Landed by hand.', ...S]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /still covers held cccc3333-b-one/);

    // An open matter left covering only a closed hold, as a replace made
    // before inheritance did.
    git(store, 'fetch', '-q', 'origin'); git(store, 'reset', '-q', '--hard', 'origin/main');
    const lost = { ...m, id: 'lost-matter-zzzzzz', title: 'Lost', releases: [{ id: 'aaaa1111-a-one', edits: [1] }] };
    writeFileSync(join(store, 'matters/lost-matter-zzzzzz.json'), JSON.stringify(lost, null, 2) + '\n');
    git(store, 'add', '-A'); git(store, 'commit', '-qm', 'lost'); git(store, 'push', '-q', 'origin', 'main');

    // orphans: the lost matter has no live hold; once bbbb2222's wording
    // reaches main, its matter is flagged too.
    const orphans = () => JSON.parse(run(['orphans', '--days', '0', '--repos', box, '--json', ...S]).stdout);
    let o = orphans();
    assert.match(o.find((x) => x.id === 'lost-matter-zzzzzz').findings.join(), /no live hold for 0 day\(s\) \(its hold\(s\) closed\)/);
    assert.deepEqual(o.find((x) => x.id === mid).findings, []);
    writeFileSync(join(repo, 'docs/a.md'), '# A\n\nOne.\n\nTwo, again.\n');
    git(repo, 'commit', '-qam', 'land'); git(repo, 'push', '-q', 'origin', 'main');
    o = orphans();
    assert.deepEqual(o.find((x) => x.id === mid).findings, ['wording on main: bbbb2222-a-two edit(s) 1']);
    assert.equal(JSON.parse(run(['orphans', '--repos', box, '--json', ...S]).stdout).find((x) => x.id === 'lost-matter-zzzzzz').findings.length, 1,
      'a matter whose holds are all closed is flagged at any age');

    r = run(['matter', 'close', 'lost-matter-zzzzzz', 'released', 'Its wording reached main by another hold.', ...S]);
    assert.equal(r.status, 0, r.stderr);
    m = fileAt('matters/lost-matter-zzzzzz.json');
    assert.equal(m.status, 'released');
    assert.equal(m.note, 'Its wording reached main by another hold.');
    assert.deepEqual(M.check(m), []);
  } finally { rmSync(box, { recursive: true, force: true }); }
});

// matter file (2026-12-18): a matter framed before any wording, from a
// note, that orphans flags once it has waited --days with no hold, and that
// a later hold joins; matter frame adds framing to an existing matter.
test('matter file files a framed matter from a note; frame adds framing; a hold joins a filed matter', () => {
  const box = mkdtempSync(join(tmpdir(), 'matters-'));
  try {
    const note = { id: 'nabc123def456', at: '2026-12-18T00:00:00Z', author: 'claude/x', about: 'mehrlander/widget', text: 'docs/a.md still names the old flag.' };
    const store = initRepo(box, 'store', { '.web-tools.json': JSON.stringify({ 'doc-holds': 'doc-holds', notes: 'notes' }), 'doc-holds/.keep': '',
      'notes/notes.jsonl': JSON.stringify(note) + '\n' });
    const repo = initRepo(box, 'widget', { 'docs/a.md': '# A\n\nOne.\n' });
    const S = ['--store', join(store, 'doc-holds')];
    const run = (args) => spawnSync('python3', ['-B', SCRIPT, ...args], { cwd: repo, env: ENV, encoding: 'utf8' });
    const fileAt = (p) => { git(store, 'fetch', '-q', 'origin'); return JSON.parse(git(store, 'show', 'origin/main:' + p)); };
    const FR = ['--condition', 'web-tools#1 renamed the flag.', '--spot', 'docs/a.md: A (L3-3)',
      '--taken', 'docs/a.md: It lists the flags.', '--not-taken', 'README.md: It only links to docs/a.md.'];

    let r = run(['matter', 'file', '--title', 'The renamed flag', '--why', 'docs/a.md names the old flag.', '--note', 'nzzz', ...FR, ...S]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no note nzzz/);
    r = run(['matter', 'file', '--title', 'The renamed flag', '--why', 'docs/a.md names the old flag.', '--condition', 'Seen.', ...S]);
    assert.equal(r.status, 1, 'a filed matter needs its framing');
    assert.match(r.stderr, /needs --condition, at least one --spot/);

    r = run(['matter', 'file', '--title', 'The renamed flag', '--why', 'docs/a.md names the old flag.', '--note', note.id, ...FR, ...S]);
    assert.equal(r.status, 0, r.stderr);
    const mid = r.stdout.match(/^Matter: (renamed-flag-[a-z0-9]{6}) \(open\)/m)[1];
    let m = fileAt(`matters/${mid}.json`);
    assert.deepEqual(M.check(m), []);
    assert.deepEqual(m.releases, []);
    assert.deepEqual(m.links, { note: note.id });
    assert.equal(m.drafted, true);
    assert.deepEqual(m.placements, [{ place: 'docs/a.md', taken: true, why: 'It lists the flags.' },
      { place: 'README.md', taken: false, why: 'It only links to docs/a.md.' }]);
    assert.match(run(['matters', ...S]).stdout, new RegExp(`^${mid} \\[open drafted filed, 0 doc\\(s\\), 0 edit\\(s\\)\\]`, 'm'));

    // orphans spares a filed matter inside --days and flags it after.
    const orph = (days) => JSON.parse(run(['orphans', '--days', days, '--repos', box, '--json', ...S]).stdout).find((x) => x.id === mid).findings;
    assert.deepEqual(orph('7'), []);
    assert.deepEqual(orph('0'), ['no live hold for 0 day(s) (no hold)']);

    // A hold joins the filed matter.
    writeFileSync(join(repo, 'docs/a.md'), '# A\n\nOne, renamed.\n');
    const out = join(box, 'd.json');
    assert.equal(run(['draft', join(repo, 'docs/a.md'), '--session', 'dddd4444', '--slug', 'a-flag', '--summary', 'Rename', '-o', out]).status, 0);
    writeFileSync(join(box, 'rep.txt'), 'VERDICT: PASS\n- 1. pass: clear\n');
    assert.equal(run(['review', out, join(repo, 'docs/a.md'), join(box, 'rep.txt')]).status, 0);
    git(repo, 'checkout', '--', 'docs/a.md');
    r = run(['hold', out, '--matter', mid, ...S]);
    assert.equal(r.status, 0, r.stderr);
    m = fileAt(`matters/${mid}.json`);
    assert.deepEqual(m.releases, [{ id: 'dddd4444-a-flag', edits: [1] }]);
    assert.equal(m.condition, 'web-tools#1 renamed the flag.', 'the framing stays');

    // matter frame replaces framing on existing matters, from flags or JSON.
    writeFileSync(join(box, 'frame.json'), JSON.stringify({ [mid]: { condition: 'web-tools#1 (merged) renamed the flag.' } }));
    assert.equal(run(['matter', 'frame', '--json', join(box, 'frame.json'), ...S]).status, 0);
    assert.equal(fileAt(`matters/${mid}.json`).condition, 'web-tools#1 (merged) renamed the flag.');
    writeFileSync(join(box, 'frame.json'), JSON.stringify({ [mid]: { title: 'x' } }));
    r = run(['matter', 'frame', '--json', join(box, 'frame.json'), ...S]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /frame sets condition, spot and placements only/);
  } finally { rmSync(box, { recursive: true, force: true }); }
});

// The floor panel's Matters tab does not scroll as a whole page: the page box
// (lib/alpineComponents/fab.js, FLOOR_PART_PAGE) is a bounded column that
// hides its overflow, and the list (lib/alpineComponents/floor-matters.js)
// alone scrolls in the height its head leaves.
test('the Matters tab scrolls its list inside a bounded page, never the page itself', () => {
  const src = readFileSync(join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
  const page = src.match(/FLOOR_PART_PAGE\('matters', '([^']+)'/)?.[1];
  assert.ok(page, 'the page is on the track');
  const cls = page.split(/\s+/);
  for (const c of ['h-full', 'flex', 'flex-col', 'overflow-hidden']) assert.ok(cls.includes(c), `the page carries ${c}`);
  assert.ok(!cls.some((c) => c.startsWith('overflow-y-')), 'the page itself does not scroll');
  const part = readFileSync(join(repoRoot, 'lib/alpineComponents/floor-matters.js'), 'utf8');
  const list = part.match(/<(?:ul|div) [^>]*data-fab-matters-list[^>]*>/s)?.[0];
  const lc = list.match(/class="([^"]+)"/)[1].split(/\s+/);
  for (const c of ['flex-1', 'min-h-0', 'overflow-y-auto']) assert.ok(lc.includes(c), `the list carries ${c}`);
});
