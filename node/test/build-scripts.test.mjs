// The scripts of node/build/ when something they need is missing or fails: each
// says so, exits nonzero, and leaves what it wrote before. Each case runs the
// script as a person does, in a small repository that holds the script, what it
// imports, and the few files the case is about.
//
// The scripts that take pictures have picture-scripts.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, put, scratch, scratchRepo } from './scratch-git.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import * as counts from '../build/counts.mjs';
import * as registrations from '../build/registrations.mjs';
import { stripComments } from '../build/docs-reach.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');

// A script of this repository with every file it imports, as { path: text }.
// registries-load.mjs evaluates lib/kits/csv.js, which no import names.
function withImports(...scripts) {
  const files = { 'lib/kits/csv.js': read('lib/kits/csv.js') }, queue = [...scripts];
  while (queue.length) {
    const f = queue.pop();
    if (files[f]) continue;
    files[f] = read(f);
    for (const m of files[f].matchAll(/(?:from|import\() ?'(\.[^']+)'/g)) queue.push(path.posix.join(path.posix.dirname(f), m[1]));
  }
  return files;
}
const B = 'node/build/';
const make = (script, files, opts = {}) => scratchRepo({ files: { ...withImports(B + script), ...files }, ...opts });
// For a script that needs an installed package.
const linked = (repo) => { symlinkSync(path.join(repoRoot, 'node_modules'), path.join(repo.dir, 'node_modules'), 'junction'); return repo; };
const run = (dir, script, ...args) => {
  const r = spawnSync(process.execPath, [B + script, ...args], { cwd: dir, env: GIT_ENV, encoding: 'utf8', timeout: 60000 });
  return { status: r.status, said: r.stdout + r.stderr, err: r.stderr };
};
const table = (...rows) => rows.map(r => r + '\n').join('');

test('a script works in a folder whose name has a space, and through a link to it', () => {
  const at = path.join(scratch('run as-'), 'my repo');
  const { dir } = make('skill-flows.mjs', { ...withImports(B + 'toss-inline.mjs'), 'skills/a/SKILL.md': 'x\n', 'data/skill-flows/index.json': 'junk\n' }, { at });
  const link = path.join(scratch('link-'), 'to');
  symlinkSync(dir, link, 'junction');
  for (const script of ['skill-flows.mjs', 'toss-inline.mjs']) for (const from of [dir, link]) {
    const r = spawnSync(process.execPath, [path.join(from, B, script), '--check'], { cwd: dir, env: GIT_ENV, encoding: 'utf8' });
    assert.notEqual(r.status, 0, `${script} from ${from} checked nothing`);
  }
});

test('one function says whether a file is run as a script, for every file of node/build/', () => {
  const own = [...readdirSync(path.join(repoRoot, B)).filter(f => f.endsWith('.mjs')).map(f => B + f), 'node/render/hops.mjs']
    .filter(f => /process\.argv\[1\]/.test(read(f)));
  assert.deepEqual(own, [], 'use isMain(import.meta.url) from node/repo-root.mjs');
});

test('importing vendor-docs writes no copy', () => {
  const { dir } = make('vendor-docs.mjs', { 'docs/CONVERSATION.md': 'new\n', 'docs/QUALIFIED-WRITING.md': 'new\n', 'docs/WORKING-MANDATE.md': 'new\n',
    'docs/doc-versions.csv': 'document,version\n', 'skills/default/CONVERSATION.md': 'old\n', 'skills/hooks/x': '' });
  const copy = () => readFileSync(path.join(dir, 'skills/default/CONVERSATION.md'), 'utf8');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', "import './node/build/vendor-docs.mjs';"], { cwd: dir, env: GIT_ENV, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(copy(), 'old\n');
  assert.equal(run(dir, 'vendor-docs.mjs').status, 0);
  assert.equal(copy(), 'new\n', 'and running it does');
});

test('policy-skills deletes no skill when its source is empty or gone', () => {
  const { dir } = make('policy-skills.mjs', { 'docs/house-policies.md': '', 'plugins/h/skills/bold/SKILL.md': 'kept\n' });
  for (const text of ['', '# House policies\n\nnothing\n', null]) {
    put(dir, { 'docs/house-policies.md': text });
    const r = run(dir, 'policy-skills.mjs');
    assert.equal(r.status, 1, `${text}: ${r.said}`);
    assert.match(r.err, /house-policies\.md/);
    assert.equal(git(dir, 'status', '--porcelain', 'plugins'), '');
  }
});

const RULE = 'order,rule,kind,sources,command,outputs,written,repair,description';
const HARNESS = 'path,role,layer,lines,invocation,callers,emits,named,tested';
test('tools-index writes nothing when its registry is gone, or has a column it does not know', () => {
  const { dir } = make('tools-index.mjs', { 'package.json': { scripts: {} }, 'docs/commit-rules.csv': table(RULE), 'docs/harness.csv': table(HARNESS + ',owner', 'node/build/tools-index.mjs,the index,node/build,1,argv,,yes,no,no,me') });
  const extra = run(dir, 'tools-index.mjs');
  assert.equal(extra.status, 1, extra.said);
  assert.match(extra.err, /docs\/harness\.csv has the column owner, which this script would drop/);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  put(dir, { 'docs/harness.csv': null });
  const gone = run(dir, 'tools-index.mjs');
  assert.equal(gone.status, 1, gone.said);
  assert.match(gone.err, /ENOENT.*harness\.csv/);
  assert.ok(!existsSync(path.join(dir, 'docs/harness.csv')), 'a new one would have every role blank');
});

test('what a person wrote of a script or a test follows its staged rename', () => {
  const body = (n) => `// ${n}\n` + Array.from({ length: 30 }, (_, i) => `export const v${i} = ${i};\n`).join('');
  const { dir } = make('tests-index.mjs', { ...withImports(B + 'tools-index.mjs'), 'package.json': { scripts: {} }, 'docs/commit-rules.csv': table(RULE), 'node/old-name.mjs': body('a script'), 'node/test/old.test.mjs': body('a test'),
    'docs/tests-authored.csv': table('path,kind,protects', 'node/test/old.test.mjs,gate,the words'), 'docs/harness.csv': table(HARNESS, 'node/old-name.mjs,the role,node,1,argv,,no,no,no') });
  git(dir, 'mv', 'node/old-name.mjs', 'node/new-name.mjs');
  git(dir, 'mv', 'node/test/old.test.mjs', 'node/test/renamed.test.mjs');
  put(dir, { 'node/test/scratch.test.mjs': 'not in git\n' });
  for (const [script, ...args] of [['tools-index.mjs'], ['tests-index.mjs', '--rows']]) {
    const r = run(dir, script, ...args);
    assert.equal(r.status, 0, r.said);
  }
  const rows = (f) => parseCsv(readFileSync(path.join(dir, f), 'utf8'));
  assert.equal(rows('docs/harness.csv').find(r => r.path === 'node/new-name.mjs').role, 'the role');
  assert.deepEqual(rows('docs/tests-authored.csv').map(r => ({ ...r })), [{ path: 'node/test/renamed.test.mjs', kind: 'gate', protects: 'the words' }], 'and a file git does not hold has no row');
});

// ---- commit-rules.mjs
const hook = (rules, files = {}) => make('commit-rules.mjs', { 'docs/commit-rules.csv': table(RULE, ...rules), '.gitattributes': '*.txt edit=regenerated\n', 'src/a.txt': 'a', 'out.txt': 'old', ...files });

test('a generator that fails is shown in its own words, and fails --all but not the hook', () => {
  const { dir } = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d', '2,look,check,src,node look.mjs,,,yes,d'],
    { 'gen.mjs': 'throw new Error("docs/x.csv has no row for that");\n', 'look.mjs': 'console.log("a finding"); process.exit(1);\n' });
  put(dir, { 'src/a.txt': 'b' });
  git(dir, 'add', 'src');
  const plain = run(dir, 'commit-rules.mjs'), all = run(dir, 'commit-rules.mjs', '--all');
  for (const r of [plain, all]) assert.match(r.err, /gen: 'node gen\.mjs' failed; out\.txt may be stale\ncommit-rules: +Error: docs\/x\.csv has no row for that/);
  assert.deepEqual([plain.status, all.status], [0, 1]);
  const checks = run(dir, 'commit-rules.mjs', '--all', '--kind', 'check');
  assert.match(checks.err, /a finding/);
  assert.equal(checks.status, 0, 'what a check finds is advice');
});

test('a git call that fails is reported with the rules it stopped, and is not taken for no changes', () => {
  const { dir } = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d'], { 'gen.mjs': '' });
  put(dir, { 'src/a.txt': 'b', '.git/index': 'broken' });
  const r = run(dir, 'commit-rules.mjs');
  assert.match(r.err, /git status failed: .*index.*; so these rules did not run: gen/);
  assert.equal(r.status, 0, 'the commit still goes through');
});

test('a rule runs for a source whose name git would quote, and the files a generated one took unstaged are named', () => {
  const { dir } = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d'], { 'gen.mjs': "import { writeFileSync } from 'node:fs'; writeFileSync('out.txt', 'new');\n", 'src/né b.txt': 'x' });
  put(dir, { 'src/a.txt': 'staged' });
  git(dir, 'add', 'src');
  put(dir, { 'src/né b.txt': 'not staged' });
  assert.match(run(dir, 'commit-rules.mjs').err, /may hold changes this commit leaves out: src\/né b\.txt/);
  assert.equal(git(dir, 'show', ':out.txt'), 'new');
});

test('a generator that never ends is stopped, with all it started', () => {
  const { dir } = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d'], { 'gen.mjs': "import { spawn } from 'node:child_process';\nspawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'inherit' });\nsetInterval(() => {}, 1e6);\n" });
  const r = spawnSync(process.execPath, [B + 'commit-rules.mjs', '--all'], { cwd: dir, env: { ...GIT_ENV, COMMIT_RULES_LIMIT: '1' }, encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' });
  assert.match(r.stderr, /gen: 'node gen\.mjs' was still running after 1 s and was stopped; out\.txt may be stale/);
  assert.equal(r.status, 1);
});

test('--kind with no kind, or one there is not, runs nothing and exits 2', () => {
  const { dir } = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d'], { 'gen.mjs': "import { writeFileSync } from 'node:fs'; writeFileSync('ran', '');\n" });
  for (const args of [['--kind'], ['--kind', 'genrate']]) {
    const r = run(dir, 'commit-rules.mjs', '--all', ...args);
    assert.equal(r.status, 2, r.said);
    assert.match(r.err, /--kind is one of build, generate, package, check/);
  }
  assert.ok(!existsSync(path.join(dir, 'ran')));
});

// npm stood in for by a script that logs what it was asked and fails what FAIL names.
function withNpm() {
  const dir = scratch('npm-');
  writeFileSync(path.join(dir, 'npm'), '#!/bin/sh\necho "$*" >> "$LOG"\ncase "$*" in *"$FAIL"*) exit 1;; esac\n', { mode: 0o755 });
  return (script, fail, cwd, more = {}) => {
    const log = path.join(scratch('log-'), 'log');
    const r = spawnSync('bash', ['-e', '-c', script], { cwd, encoding: 'utf8', env: { ...GIT_ENV, ...more, LOG: log, FAIL: fail, PATH: dir + path.delimiter + process.env.PATH } });
    return { status: r.status, asked: readFileSync(log, 'utf8').trim().split('\n') };
  };
}

test('a rule that fails on main stops neither the other pass nor the push, and fails the job at its end', () => {
  const yml = read('.github/workflows/refresh-derived.yml');
  const script = yml.match(/id: repair\n +run: \|\n([\s\S]*?)\n\n/)[1], { dir } = scratchRepo();
  for (const [fail, failed] of [['artifacts:refresh', 'yes'], ['artifacts:main', 'yes'], ['nothing', 'no']]) {
    const out = path.join(scratch('out-'), 'out');
    const r = withNpm()(script, fail, dir, { GITHUB_OUTPUT: out });
    assert.equal(r.status, 0, fail);
    assert.deepEqual(r.asked, ['run artifacts:refresh', 'run artifacts:main']);
    assert.match(readFileSync(out, 'utf8'), new RegExp(`^failed=${failed}$`, 'm'));
  }
  const last = yml.slice(yml.lastIndexOf('- name:'));
  assert.match(last, /if: steps\.repair\.outputs\.failed == 'yes'/);
  assert.match(last, /\n +exit 1\s*$/);
});

test('preflight runs the tests though a rule failed, and not where setup did', () => {
  const { preflight } = JSON.parse(read('package.json')).scripts, npm = withNpm();
  const rule = npm(preflight, 'artifacts:refresh', repoRoot), setup = npm(preflight, 'setup', repoRoot);
  assert.deepEqual([rule.status, rule.asked.at(-1)], [0, 'test']);
  assert.deepEqual([setup.status, setup.asked], [1, ['run setup']]);
});

test('doc-versions stops when git cannot answer, and works in a repository with no commit', () => {
  const files = { 'docs/portable.csv': table('path,kind', 'docs/a.md,conventions'), 'docs/a.md': 'words\n', 'docs/doc-versions.csv': table('document,version,date,propositions', 'docs/a.md,1,2026-01-01,') };
  const { dir } = make('doc-versions.mjs', files);
  put(dir, { 'docs/a.md': 'other words\n' });
  git(dir, 'add', 'docs');
  put(dir, { '.git/index': 'broken' });
  const r = run(dir, 'doc-versions.mjs');
  assert.equal(r.status, 1, r.said);
  assert.match(r.err, /git \S+ failed: /);
  assert.equal(readFileSync(path.join(dir, 'docs/doc-versions.csv'), 'utf8'), files['docs/doc-versions.csv']);
  const fresh = make('doc-versions.mjs', files);
  fresh.git('update-ref', '-d', 'HEAD');
  const first = run(fresh.dir, 'doc-versions.mjs');
  assert.equal(first.status, 0, first.said);
});

test('docs-readme leaves its page alone when git cannot answer', () => {
  const { dir } = make('docs-readme.mjs', { 'docs/docs.csv': table('path,subject,status,reach,words,maintenance,formerly', 'docs/a.md,s,current,app,1,m,'), 'docs/README.md': 'kept\n' });
  renameSync(path.join(dir, '.git'), path.join(dir, 'not-git'));
  const r = run(dir, 'docs-readme.mjs');
  assert.equal(r.status, 1, r.said);
  assert.match(r.err, /not a git repository/);
  assert.equal(readFileSync(path.join(dir, 'docs/README.md'), 'utf8'), 'kept\n');
});

test('a build stops on a lib file its page loads and the tree does not hold, and not on another name', () => {
  const page = (load) => `<script type="module">\nawait import('https://mehrlander.github.io/web-tools/lib/entry.js');\nawait gh.load('${load}');\n</script>\n`;
  const { dir } = linked(make('build.mjs', { ...withImports(B + 'bake.mjs'), 'lib/build.js': read('lib/build.js'), 'lib/gh-api.js': read('lib/gh-api.js'), 'lib/gh-boot.js': '0;\n', 'lib/kits/here.js': '0;\n',
    'pages/lost.html': page('kits/gone.js'), 'pages/sound.html': page('kits/here.js').replace('</script>', "load('data/sample.js');\n</script>"), 'dist/lost.js': 'last good\n', 'dist/lost.html': 'last good\n' }));
  for (const [script, ext] of [['build.mjs', 'js'], ['bake.mjs', 'html']]) {
    const r = run(dir, script, 'pages/lost.html');
    assert.equal(r.status, 1, r.said);
    assert.match(r.err, /loads lib\/kits\/gone\.js, which is not there/);
    assert.equal(readFileSync(path.join(dir, 'dist/lost.' + ext), 'utf8'), 'last good\n');
    const sound = run(dir, script, 'pages/sound.html');
    assert.equal(sound.status, 0, sound.said);
    assert.match(sound.said, /misses \(not on disk\): data\/sample\.js/);
  }
});

test('code-map refuses an option it has not, and a registry it cannot read', () => {
  const { dir } = linked(make('code-map.mjs', { ...Object.fromEntries(['lib/gh-boot.js', 'lib/kits/csv.js', 'app/index.html'].map(f => [f, read(f)])), 'pages/a.html': 'x\n', 'node/test/a.test.mjs': '', 'data/code-map/web-tools.json': 'kept\n' }));
  const odd = run(dir, 'code-map.mjs', '--check');
  assert.equal(odd.status, 2, odd.said);
  assert.match(odd.err, /no option --check/);
  const r = run(dir, 'code-map.mjs');
  assert.equal(r.status, 1, r.said);
  assert.match(r.err, /ENOENT.*\.csv/);
  assert.equal(readFileSync(path.join(dir, 'data/code-map/web-tools.json'), 'utf8'), 'kept\n');
});

test('a file\'s lines are counted as an editor numbers them', () => {
  assert.deepEqual(['', 'a', 'a\n', 'a\nb', 'a\nb\n', '\n'].map(t => counts.countLines(t)), [0, 1, 1, 2, 2, 1]);
});

test('the files a page loads first are read from gh-boot.js, and a renamed list is an error', () => {
  const boot = read('lib/gh-boot.js');
  assert.ok(registrations.manifest(boot).length && registrations.fabManifest(boot).length);
  for (const name of ['BOOT', 'FAB_BOOT'])
    assert.throws(() => registrations[name === 'BOOT' ? 'manifest' : 'fabManifest'](boot.replace(`const ${name} =`, 'const RENAMED =')), new RegExp(`no ${name} manifest`));
});

test('a regular expression after an arrow is not read as a string or a comment', () => {
  assert.equal(stripComments("const q = () => /['\"]/; // gone\nlet kept;").replace(/\s+/g, ' ').trim(), "const q = () => /['\"]/; let kept;");
});

test('the sample workbook\'s Share column holds what its formula gives', () => {
  const file = path.join(scratch('book-'), 'x.xlsx');
  assert.equal(run(repoRoot, 'sample-workbook.mjs', '--out', file).status, 0);
  const sheet = spawnSync('python3', ['-c', 'import sys, zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("xl/worksheets/sheet1.xml"))', file], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout;
  const shares = [...sheet.matchAll(/<c r="G\d+"[^>]*><f>[^<]*<\/f><v>([^<]*)<\/v>/g)].map(m => +m[1]);
  assert.equal(shares.length, 800);
  assert.ok(Math.abs(shares.reduce((a, b) => a + b) - 1) < 0.001, 'they add up to the whole');
});

const timed = () => {
  const repo = hook(['1,gen,generate,src,node gen.mjs,out.txt,commit,yes,d'], { ...withImports(B + 'commit-times.mjs'), 'gen.mjs': '' });
  put(repo.dir, { 'node_modules/x': '' });
  return repo;
};
test('commit-times refuses to compare a commit with itself', () => {
  const { dir } = timed(), r = run(dir, 'commit-times.mjs', '--rules', 'gen', '--runs', '1', '--against', 'main');
  assert.equal(r.status, 1, r.said);
  assert.match(r.err, /HEAD and main are the same commit/);
});

test('commit-times takes its worktree away when it is stopped', async () => {
  const { dir } = timed();
  const child = spawn(process.execPath, [B + 'commit-times.mjs', '--rules', 'gen', '--runs', '500'], { cwd: dir, env: GIT_ENV, stdio: ['ignore', 'ignore', 'pipe'] });
  await once(child.stderr, 'data');   // its warm-up is done
  child.kill('SIGTERM');
  await once(child, 'close');
  assert.equal(git(dir, 'worktree', 'list').split('\n').length, 1);
});
