import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';

const SCRIPT = path.join(repoRoot, 'python', 'skill-output.py');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

function run(args) {
  return spawnSync(PYTHON, [SCRIPT, ...args], { encoding: 'utf8' });
}

function makeTemp() {
  return mkdtempSync(path.join(tmpdir(), 'skill-output-cli-'));
}

test('init writes a valid output.json and validate passes once the entry file exists', () => {
  const dir = makeTemp();
  try {
    const res = run([
      'init',
      'passage-reading',
      'sample-read',
      '--title', 'Sample reading',
      '--entry', 'reading.json',
      '--date', '2026-12-18',
      '--session', 'abc123',
      '--status', 'specimen',
      '--input', 'mehrlander/web-tools:skills/skill-prefs/SKILL.md=Source',
      '--root', dir,
    ]);
    assert.equal(res.status, 0, res.stderr);
    const bundleDir = res.stdout.trim();
    const manifestPath = path.join(bundleDir, 'output.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.schema, 'skill-output/1');
    assert.equal(manifest.skill, 'passage-reading');
    assert.equal(manifest.date, '2026-12-18');
    assert.equal(manifest.slug, 'sample-read');
    assert.equal(manifest.entry, 'reading.json');
    assert.equal(manifest.status, 'specimen');
    assert.equal(manifest.inputs[0].addr, 'mehrlander/web-tools:skills/skill-prefs/SKILL.md');

    const failMissing = run(['validate', bundleDir]);
    assert.equal(failMissing.status, 1);
    assert.match(failMissing.stderr, /entry file missing: reading\.json/);

    writeFileSync(path.join(bundleDir, 'reading.json'), '{}\n', 'utf8');
    const pass = run(['validate', bundleDir]);
    assert.equal(pass.status, 0, pass.stderr);
    assert.match(pass.stdout, /OK: 1 bundle\(s\) valid/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('diff renders HTML-escaped before/after blocks into diff.html and validates clean', () => {
  const dir = makeTemp();
  try {
    const oldFile = path.join(dir, 'old.md');
    const newFile = path.join(dir, 'new.md');
    writeFileSync(oldFile, 'Use <pre> & "quotes"\nline two\n', 'utf8');
    writeFileSync(newFile, 'Use <pre> & <code>\r\nline two\r\nline three\r\n', 'utf8');

    const res = run([
      'diff',
      oldFile,
      newFile,
      '--slug', 'escape-check',
      '--label', 'docs/sample.md',
      '--sub', 'proposed edit',
      '--date', '2026-12-18',
      '--status', 'specimen',
      '--input', 'mehrlander/web-tools:docs/sample.md=Original',
      '--root', dir,
    ]);
    assert.equal(res.status, 0, res.stderr);
    const bundleDir = res.stdout.trim();
    const diffHtml = readFileSync(path.join(bundleDir, 'diff.html'), 'utf8');
    assert.ok(diffHtml.includes('<pre id="a" hidden>Use &lt;pre&gt; &amp; "quotes"\nline two</pre>'));
    assert.ok(diffHtml.includes('<pre id="b" hidden>Use &lt;pre&gt; &amp; &lt;code&gt;\nline two\nline three</pre>'));
    assert.ok(diffHtml.includes('<span class="name">docs/sample.md<span class="sub">proposed edit</span></span>'));
    assert.ok(!diffHtml.includes('\r'));

    const val = run(['validate', path.join(dir, 'skill-outputs')]);
    assert.equal(val.status, 0, val.stderr);
    assert.match(val.stdout, /OK: 1 bundle\(s\) valid/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('validate rejects wrong schema and mismatched folder name', () => {
  const dir = makeTemp();
  try {
    const res = run([
      'init',
      'show-diff',
      'right-slug',
      '--title', 'Bad bundle',
      '--entry', 'diff.html',
      '--date', '2026-12-18',
      '--root', dir,
    ]);
    assert.equal(res.status, 0, res.stderr);
    const realDir = res.stdout.trim();
    writeFileSync(path.join(realDir, 'diff.html'), '<html></html>\n', 'utf8');

    const manifestPath = path.join(realDir, 'output.json');
    const data = JSON.parse(readFileSync(manifestPath, 'utf8'));
    data.schema = 'wrong-schema';
    writeFileSync(manifestPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    const badSchema = run(['validate', realDir]);
    assert.equal(badSchema.status, 1);
    assert.match(badSchema.stderr, /schema must be/);

    data.schema = 'skill-output/1';
    data.slug = 'other-slug';
    writeFileSync(manifestPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    const badFolder = run(['validate', realDir]);
    assert.equal(badFolder.status, 1);
    assert.match(badFolder.stderr, /folder name/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a second bundle with the same date and slug is refused unless --replace is given', () => {
  const dir = makeTemp();
  try {
    const a = path.join(dir, 'a.md'), b = path.join(dir, 'b.md');
    writeFileSync(a, 'one\n'); writeFileSync(b, 'two\n');
    // own way: init is this script's command, not git's
    const init = (...more) => run(['init', 'x', 's', '--title', 'First', '--entry', 'e.json', '--date', '2026-12-18', '--root', dir, ...more]);
    const diff = (...more) => run(['diff', a, b, '--slug', 'd', '--label', 'L', '--date', '2026-12-18', '--root', dir, ...more]);
    for (const make of [init, diff]) {
      const at = path.join(make().stdout.trim(), 'output.json'), before = readFileSync(at, 'utf8');
      const again = make('--title', 'Second');
      assert.equal(again.status, 1);
      assert.match(again.stderr, /holds a bundle already.*--replace/);
      assert.equal(readFileSync(at, 'utf8'), before);
      assert.equal(make('--title', 'Second', '--replace').status, 0);
      assert.match(readFileSync(at, 'utf8'), /Second/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a date the calendar lacks is refused, and the day is the one in Los Angeles', () => {
  // own way: init is this script's command, not git's
  const r = run(['init', 'x', 's', '--title', 'T', '--entry', 'e.json', '--date', '2026-02-30', '--root', tmpdir()]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /invalid date/);
  const [day, bare] = py('python/skill-output.py', `
import datetime
class Clock(datetime.datetime):
    @classmethod
    def now(cls, tz=None): return datetime.datetime(2026, 12, 18, 5, tzinfo=datetime.timezone.utc).astimezone(tz)
m.datetime.datetime = Clock
got = m.today()
def none(name): raise m.zoneinfo.ZoneInfoNotFoundError(name)
m.zoneinfo.ZoneInfo = none
[got, m.today() == datetime.date.today().isoformat()]`);
  assert.equal(day, '2026-12-17');
  assert.equal(bare, true);
});
