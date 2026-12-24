// A standing role's standing context, its page and the documents its manifest
// entry lists:
// the line skills/hooks/standing-sessions.py gives the role's holder at startup
// and on resume, the text skills/hooks/standing-context.py prints after a
// compaction, and what `standing-pass.py take` names to a new holder. The role
// page is filler made here, in the five sections and at the 350 words a page in
// web-tools-private's cast/ is held to, and is read through a stand-in `gh`;
// html-style is the skill in this tree.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOKS = path.join(repoRoot, 'skills/hooks');
const PAGE = '# Bach\n\n' + ['Named for', 'Purpose', 'How it works', 'Standing context', 'Model and effort'].map((h, i) =>
  `## ${h}\n\n${Array.from({ length: 70 }, (_, w) => `filler${i}${w}`).join(' ')}.\n`).join('\n');
const STYLE = readFileSync(path.join(repoRoot, 'skills/html-style/SKILL.md'), 'utf8');
const CAP = 10_000, PARTS = 3;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'standing-context-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const BACH = { name: 'bach', label: 'Bach', emoji: '🎼', session: 'session_01HolderBach0001' };
const CODE = { name: 'code', label: 'Code', emoji: '⚙️', session: 'session_01HolderCode0001', path: 'programs/code', repo: 'mehrlander/web-tools' };
const config = (bach = {}, code = {}) => ({ sessions: 'sessions', standing: [{ ...BACH, ...bach }], programs: [{ ...CODE, ...code }] });
const holder = { bach: 'cse_01HolderBach0001', code: 'cse_01HolderCode0001' };

// A project whose web-tools-private checkout declares `cfg`, and a `gh` that
// serves the files under `served`, by owner/repo/path, and logs what it is asked.
let made = 0;
function project(cfg, served = {}) {
  const dir = path.join(tmp, `p${made++}`), root = path.join(dir, 'root'), store = path.join(root, 'web-tools-private');
  const bin = path.join(dir, 'bin'), files = path.join(dir, 'served'), log = path.join(dir, 'asked');
  for (const d of [path.join(store, 'sessions', 'tools'), path.join(store, '.git'), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(store, 'sessions', 'tools', 'on-stop.sh'), '');
  writeFileSync(path.join(store, '.web-tools.json'), JSON.stringify(cfg));
  writeFileSync(log, '');
  for (const [name, text] of Object.entries({ 'mehrlander/web-tools-private/.web-tools.json': JSON.stringify(cfg), ...served })) {
    mkdirSync(path.dirname(path.join(files, name)), { recursive: true });
    writeFileSync(path.join(files, name), text);
  }
  writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$2" >> '${log}'\nexec cat "${files}/$(echo "$2" | sed 's#^repos/##; s#/contents/#/#')" 2>/dev/null\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: root, TMPDIR: dir };
  delete env.SESSIONS_STORE;
  const run = (script, args, session, source) => {
    const out = spawnSync('python3', [path.join(HOOKS, script), ...args], { encoding: 'utf8',
      env: { ...env, CLAUDE_CODE_REMOTE_SESSION_ID: session }, input: JSON.stringify({ hook_event_name: 'SessionStart', source }) });
    assert.deepEqual([out.status, out.stderr], [0, '']);
    return out.stdout;
  };
  return { dir, store, env, asked: () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean),
    start: (session, source = 'startup') => run('standing-sessions.py', [], session, source).trim().split('\n'),
    parts: (session, script = 'standing-context.py') => Array.from({ length: PARTS }, (_, i) => run(script, ['--part', String(i + 1)], session, 'compact')) };
}
const LINE = /^As the holder of /;
const served = { 'mehrlander/web-tools-private/cast/bach.md': PAGE };
const full = { page: 'cast/bach.md', context: ['html-style'] };

test('at startup and on resume a holder is told to read its standing context, and after a compaction is not', () => {
  const p = project(config(full, { context: ['html-style', 'docs/APP.md', 'mehrlander/home:README.md'] }));
  for (const source of ['startup', 'resume']) {
    assert.equal(p.start(holder.bach, source)[2], 'As the holder of 🎼 Bach, read its standing context whole now, before other work, unless this conversation still holds the full text: ' +
      'mehrlander/web-tools-private:cast/bach.md (on main); the html-style skill (invoke /portable:html-style).');
  }
  assert.ok(p.start(holder.code)[2].endsWith(': the html-style skill (invoke /portable:html-style); mehrlander/web-tools:docs/APP.md (on main); mehrlander/home:README.md (on main).'),
    'a path is in the entry\'s repo unless it names another');
  assert.equal(p.start(holder.bach, 'compact').filter(l => LINE.test(l)).length, 0, 'standing-context.py prints the text then');
  assert.equal(p.start('cse_01SomeWorker0001').filter(l => LINE.test(l)).length, 0);
  assert.equal(project(config()).start(holder.bach).filter(l => LINE.test(l)).length, 0, 'an entry that names none adds no line');
});

test('after a compaction the parts carry the page and the skill whole, in order, each under the cap', () => {
  const p = project(config(full), served);
  const printed = p.parts(holder.bach).filter(Boolean);
  assert.equal(printed.length, 2, 'a page of this length and html-style take two of the three parts');
  printed.forEach((text, i) => {
    assert.ok([...text].length < CAP, `part ${i + 1} is ${[...text].length} characters`);
    assert.match(text, new RegExp(`^The standing context of 🎼 Bach, the role this session holds, part ${i + 1} of 2, reprinted after compaction`));
  });
  const body = printed.map(t => t.slice(t.indexOf('\n'))).join('\n').split('\n').filter(l => l.trim() && !/^===== /.test(l));
  assert.deepEqual(body, (PAGE + '\n' + STYLE).split('\n').filter(l => l.trim()), 'every non-blank line, and nothing else');
});

test('a standing context past the parts, or a document that cannot be read, gives the instruction once', () => {
  const long = Array.from({ length: 4 }, (_, i) => `## Part ${i}\n${'word '.repeat(1700)}\n`).join('');
  for (const p of [project(config({ page: 'cast/bach.md' }), { 'mehrlander/web-tools-private/cast/bach.md': long }),
    project(config(full)), project(config({ context: ['no-such-skill'] }))]) {
    const [first, ...rest] = p.parts(holder.bach);
    assert.match(first, LINE);
    assert.deepEqual(rest, ['', '']);
  }
});

test('the opening line counts toward the cap, however many documents it names', () => {
  const core = Array.from({ length: 16 }, (_, i) => `docs/${'a-long-folder-name/'.repeat(5)}document-number-${i}.md`);
  const text = Array.from({ length: 18 }, (_, i) => `## Heading ${i}\n${'word '.repeat(6)}\n`).join('');
  const p = project(config({}, { context: core }), Object.fromEntries(core.map(c => [`mehrlander/web-tools/${c}`, text])));
  const printed = p.parts(holder.code).filter(Boolean);
  assert.equal(printed.length, 3);
  for (const t of printed) {
    assert.ok([...t].length < CAP, `${[...t].length} characters`);
    assert.ok(t.split('\n')[0].includes(core[15]) && t.split('\n')[0].length > 2000, 'the line names every document');
  }
  assert.equal(printed.join('\n').match(/^## Heading /gm).length, 16 * 18, 'and no section is lost');
});

test('a section longer than a part is cut between lines, and a page GitHub does not give comes from the checkout', () => {
  const lines = Array.from({ length: 300 }, (_, i) => `- line ${i} ${'x'.repeat(40)}`);
  const p = project(config({ page: 'cast/bach.md' }));
  mkdirSync(path.join(p.store, 'cast'));
  writeFileSync(path.join(p.store, 'cast', 'bach.md'), `## One long section\n${lines.join('\n')}\n`);
  const printed = p.parts(holder.bach).filter(Boolean);
  assert.ok(printed.length > 1 && printed.every(t => [...t].length < CAP));
  assert.deepEqual(printed.join('\n').split('\n').filter(l => l.startsWith('- line')), lines);
});

test('a session that holds no role, or has handed its role off, gets nothing and asks GitHub nothing', () => {
  const p = project(config(full), served);
  assert.deepEqual(p.parts('cse_01SomeWorker0001'), ['', '', '']);
  mkdirSync(path.join(p.dir, 'standing-title'));
  writeFileSync(path.join(p.dir, 'standing-title', '01HolderBach0001.json'), JSON.stringify({ title: 'x', parent: '', prompt: '/s/hand-off.md' }));
  assert.deepEqual(p.parts(holder.bach), ['', '', '']);
  assert.deepEqual(p.asked(), []);
  assert.equal(p.start(holder.bach).filter(l => LINE.test(l)).length, 0);
});

test('take names the role page and the standing context to a new holder', () => {
  const read = (entry, group) => execFileSync('python3', ['-c', `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("standing_pass", sys.argv[1])
sp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sp)
print(sp.reading(json.loads(sys.argv[2]), sys.argv[3], sp.sessions_module()))
`, path.join(HOOKS, 'standing-pass.py'), JSON.stringify(entry), group], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(read({ ...BACH, ...full }, 'standing'), [
    'What the role is: its role page, mehrlander/web-tools-private:cast/bach.md. Read it before the first step.',
    'The role\'s standing context, which its holder keeps loaded: the html-style skill (invoke /portable:html-style). Read each whole before the first step.']);
  const [charter, context] = read({ ...CODE, context: ['docs/APP.md'] }, 'programs');
  assert.match(charter, /^What the role is: the program's charter, /);
  assert.match(context, / mehrlander\/web-tools:docs\/APP\.md \(on main\)\./);
  assert.equal(read(CODE, 'programs').length, 1);
  assert.deepEqual(read({ ...CODE, page: 'cast/code.md' }, 'programs'), read(CODE, 'programs'), 'a program\'s charter is its page, so a page key on one is ignored');
  assert.equal(project(config({}, { page: 'cast/code.md' })).start(holder.code).filter(l => LINE.test(l)).length, 0);
});

test('an entry that still says `core` is read by it, and `context` wins where both are given', () => {
  const page = { page: 'cast/bach.md' };
  const line = (entry) => project(config(entry)).start(holder.bach)[2];
  assert.equal(line({ ...page, core: ['html-style'] }), line(full));
  assert.equal(line({ ...full, core: ['inquiries'] }), line(full));
  assert.deepEqual(project(config({ ...page, core: ['html-style'] }), served).parts(holder.bach), project(config(full), served).parts(holder.bach));
});

test('--measure reads the declarations on GitHub, and the checkout\'s where GitHub does not answer', () => {
  const measure = (p) => spawnSync('python3', [path.join(HOOKS, 'standing-context.py'), '--measure', 'bach'], { encoding: 'utf8', env: p.env });
  const online = project(config(full), served);
  writeFileSync(path.join(online.store, '.web-tools.json'), JSON.stringify(config()));
  const offline = project(config(full));
  rmSync(path.join(offline.dir, 'served', 'mehrlander/web-tools-private/.web-tools.json'));
  for (const [where, p] of Object.entries({ online, offline })) {
    const out = measure(p);
    assert.equal(out.status, 0, `${where}: ${out.stderr}`);
    assert.match(out.stdout, /characters {2}the html-style skill/, where);
  }
});

test('standing-core.py, the hook\'s former name, prints what the hook prints', () => {
  const p = project(config(full), served);
  assert.deepEqual(p.parts(holder.bach, 'standing-core.py'), p.parts(holder.bach));
});

test('registered for compact alone, one entry a part, matching the script\'s count', () => {
  const conf = JSON.parse(readFileSync(path.join(HOOKS, 'hooks.json'), 'utf8'));
  const mine = conf.hooks.SessionStart.filter(e => e.hooks.some(h => h.command.includes('standing-context.py')));
  assert.deepEqual(mine.map(e => [e.matcher, e.hooks.length, e.hooks[0].command.match(/--part (\d+)$/)[1]]),
    [['compact', 1, '1'], ['compact', 1, '2'], ['compact', 1, '3']]);
  assert.match(readFileSync(path.join(HOOKS, 'standing-context.py'), 'utf8'), new RegExp(`^PARTS, PART_BUDGET = ${PARTS}, `, 'm'));
});
