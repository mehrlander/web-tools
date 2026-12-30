// skills/default/cite-kinds.csv is the one place a citation's URL template
// lives, and python/cite.py is the command that fills it. These checks hold
// the registry to docs/CONVERSATION.md's "Glyphs" line, cite.py's output to
// each row's template, and the hooks' calls to rows that exist.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { py } from './python.mjs';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const TABLE = path.join(repoRoot, 'skills', 'default', 'cite-kinds.csv');

// cite.py reads a web-tools-private checkout beside its own, so it runs here
// from a copy: with none beside it, and with one that declares standing sessions.
const scratch = mkdtempSync(path.join(tmpdir(), 'cite-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
function citeBeside(name, files = {}) {
  const at = path.join(scratch, name, 'repos');
  for (const f of ['python/cite.py', 'skills/default/cite_kinds.py', 'skills/default/cite-kinds.csv', 'skills/hooks/standing-sessions.py', 'skills/hooks/strings_file.py', 'skills/documentation/propositions.py', 'skills/inquiries/inquiry_text.py']) {
    cpSync(path.join(repoRoot, f), path.join(at, 'web-tools', f));
  }
  for (const [f, data] of Object.entries(files)) {
    const to = path.join(at, 'web-tools-private', f);
    mkdirSync(path.dirname(to), { recursive: true });
    writeFileSync(to, JSON.stringify(data));
  }
  return path.join(at, 'web-tools', 'python', 'cite.py');
}
const CITE = citeBeside('alone');

const rows = parseCsv(readFileSync(TABLE, 'utf8'));
const byKind = new Map(rows.map(r => [r.kind, r]));
const subjects = new Set(parseCsv(readFileSync(path.join(repoRoot, 'docs', 'subjects.csv'), 'utf8')).map(r => r.key));

// The template grammar, restated here so the test does not grade cite.py by
// cite.py: {name} fills, and a [segment] goes whole when a field in it is empty.
function fill(template, fields) {
  return template
    .replace(/\[([^[\]]*)\]/g, (_, seg) => [...seg.matchAll(/\{(\w+)\}/g)].every(m => fields[m[1]]) ? seg : '')
    .replace(/\{(\w+)\}/g, (_, n) => { assert.ok(fields[n], `no value for {${n}}`); return fields[n]; });
}

function fieldsOf(r, id) {
  const m = new RegExp('^(?:' + r.id_form.replaceAll('(?P<', '(?<') + ')$').exec(id);
  assert.ok(m, `${r.kind}: its example ${id} is not in its own id form`);
  const defaults = Object.fromEntries((r.defaults || '').split(';').filter(Boolean).map(p => p.split(/=(.*)/s).slice(0, 2)));
  return { ...defaults, ...Object.fromEntries(Object.entries(m.groups || {}).filter(([, v]) => v)) };
}

test('cite-kinds rows: unique kinds, a template and an example each, subjects that exist', () => {
  assert.ok(rows.length >= 10, 'suspiciously few citation kinds');
  assert.equal(byKind.size, rows.length, 'duplicate kind');
  for (const r of rows) {
    assert.ok(r.template.startsWith('https://'), `${r.kind}: no https template`);
    assert.ok(r.example, `${r.kind}: no example`);
    assert.ok(r.glyph || r.text, `${r.kind}: neither a glyph nor a text template for the link text`);
    assert.ok(r.gloss, `${r.kind}: no gloss`);
    if (r.subject) assert.ok(subjects.has(r.subject), `${r.kind}: subject ${r.subject} is not a row of docs/subjects.csv`);
  }
});

// The line names each glyph and then what it cites, so a glyph followed by a
// kind's name needs that kind's row with that glyph; a render-link glyph,
// followed by its carrier in parentheses, needs a row of its own.
test('every glyph the CONVERSATION.md Glyphs line names has a row with a template', () => {
  const doc = readFileSync(path.join(repoRoot, 'docs', 'CONVERSATION.md'), 'utf8');
  const line = doc.split('\n').find(l => l.includes('**Glyphs:**'));
  assert.ok(line, 'docs/CONVERSATION.md has no Glyphs line');
  const glyphs = [...line.matchAll(/(\p{Extended_Pictographic}️?)\s*([^,;(]*)/gu)];
  assert.ok(glyphs.length >= 8, `found only ${glyphs.length} glyphs in: ${line}`);
  for (const [, glyph, words] of glyphs) {
    const carriers = rows.filter(r => r.glyph === glyph);
    assert.ok(carriers.length, `${glyph}: no row in cite-kinds.csv carries it`);
    for (const word of words.split(/\s+or\s+|\s+/).map(w => w.trim()).filter(w => byKind.has(w)))
      assert.equal(byKind.get(word).glyph, glyph, `${word}: the Glyphs line gives it ${glyph}`);
  }
  for (const named of ['pr', 'policy', 'user-call'])
    assert.ok(byKind.has(named), `${named}: CONVERSATION.md cites it in a named form, and it has no row`);
});

// A `gh` that answers from a folder of records, or fails where there is none.
function gh(dir, records) {
  const bin = path.join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  for (const [f, text] of Object.entries(records)) {
    mkdirSync(path.dirname(path.join(dir, 'main', f)), { recursive: true });
    writeFileSync(path.join(dir, 'main', f), text);
  }
  writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nf="\${2#repos/*/*/contents/}"; cat "${dir}/main/\${f%%\\?*}" 2>/dev/null || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }\n`, { mode: 0o755 });
  return { ...process.env, PATH: bin + path.delimiter + process.env.PATH };
}
const NO_GITHUB = gh(mkdtempSync(path.join(scratch, 'gh-')), {});

test('cite.py cites an inquiry and a user call by glyph and italic name, both in the link', () => {
  const env = gh(mkdtempSync(path.join(scratch, 'names-')), {
    'inquiries/names-abc123.md': '---\nid: names-abc123\ntitle: "Which [name] wins"\nstatus: open\n---\n# Another heading\n',
    'inquiries/data-abc123.json': JSON.stringify({ id: 'data-abc123', title: 'The # of it', status: 'open' }),
    'inquiries/data-abc123.md': '---\nid: data-abc123\ntitle: Its older form\n---\n',
    'inquiries/untitled-abc123.md': '---\nid: untitled-abc123\n---\n',
    'user-calls/one.json': JSON.stringify({ question: 'Merge `a_b` now?' }),
  });
  const cite = (...args) => spawnSync('python3', [CITE, ...args], { encoding: 'utf8', env });
  const url = (kind, fields) => fill(byKind.get(kind).template, fields);
  const inquiry = (id) => url('inquiry', { id }), call = url('user-call', { repo: 'mehrlander/web-tools-private', path: 'user-calls/one.json' });
  assert.equal(cite('inquiry', 'names-abc123').stdout, `[🎫 *Which \\[name\\] wins*](${inquiry('names-abc123')})\n`);
  for (const id of ['data-abc123', 'inquiries/data-abc123.json', 'data-abc123.md'])
    assert.equal(cite('inquiry', id).stdout, `[🎫 *The # of it*](${inquiry('data-abc123')})\n`, id);
  assert.equal(cite('user-call', 'user-calls/one.json').stdout, `[⚖️ *Merge \`a_b\` now?*](${call})\n`);
  assert.equal(cite('inquiry', 'names-abc123', '--text', 'Given').stdout, `[🎫 *Given*](${inquiry('names-abc123')})\n`);
  for (const [id, why] of [['gone-abc123', /Not Found/], ['untitled-abc123', /states no title/]]) {
    const r = cite('inquiry', id);
    assert.deepEqual([r.status, r.stdout], [0, `[🎫](${inquiry(id)})\n`]);
    assert.match(r.stderr, why);
  }
});

test('cite.py prints each kind\'s template filled from its example', () => {
  // A proposition's caption is made from its record, not from its row alone:
  // node/test/proposition-caption.test.mjs.
  for (const r of rows.filter((x) => x.kind !== 'proposition')) {
    const fields = fieldsOf(r, r.example);
    const url = fill(r.template, fields);
    const text = r.text ? fill(r.text, fields) : r.glyph;
    const out = JSON.parse(execFileSync('python3', [CITE, r.kind, r.example, '--json'], { encoding: 'utf8', env: NO_GITHUB, stdio: ['ignore', 'pipe', 'ignore'] }));
    assert.equal(out.url, url, `${r.kind}: url`);
    assert.equal(out.link, `[${text}](${url})`, `${r.kind}: the in-sentence link`);
    const caption = execFileSync('python3', [CITE, r.kind, r.example, '--text', 'a caption'], { encoding: 'utf8' }).trim();
    const want = r.text.includes('{label}') ? fill(r.text, { ...fields, label: 'a caption' }) : 'a caption';
    assert.equal(caption, `[${want}](${url})`, `${r.kind}: the caption form`);
  }
});

test('cite.py cites a standing session with its own emoji, by name or id, and any other with the glyph', () => {
  const cite = citeBeside('standing', {
    '.web-tools.json': {
      standing: [{ name: 'bach', emoji: '🎼', session: 'session_01AAAAAAAAAAAA' }],
      programs: [{ name: 'code', emoji: '⚙️', session: 'session_01BBBBBBBBBBBB' }, { name: 'none', emoji: '🌱' }],
    },
    'state/sessions.json': { rows: [
      { id: '5bb7471f', agent: 'claude:session_01AAAAAAAAAAAA' },
      { id: 'c0de0000', agent: 'claude:session_01BBBBBBBBBBBB' },
      { id: '0a0a0a0a', agent: 'claude:session_01CCCCCCCCCCCC' },
    ] },
  });
  const link = (...args) => execFileSync('python3', [cite, ...args], { encoding: 'utf8' }).trim();
  const url = id => fill(byKind.get('session').template, { short: id });
  assert.equal(link('session', '5bb7471f'), `[🎼](${url('5bb7471f')})`);
  assert.equal(link('session', 'Bach'), `[🎼](${url('5bb7471f')})`);
  assert.equal(link('session', 'session_01BBBBBBBBBBBB'), `[⚙️](${url('c0de0000')})`);
  assert.equal(link('session', '0a0a0a0a'), `[💬](${url('0a0a0a0a')})`);
  assert.equal(link('session', 'bach', '--text', 'a caption'), `[a caption](${url('5bb7471f')})`);
  assert.match(link('turn', 'bach@2026-12-12T18:14:02Z'), /^\[🎼\]\(.*#id=5bb7471f&at=2026-12-12T18:14:02Z\)$/);
});

test('cite.py --list names every kind, and an unknown kind or a bad id exits 2', () => {
  const listed = execFileSync('python3', [CITE, '--list'], { encoding: 'utf8' }).trim().split('\n').map(l => l.split(/\s+/)[0]);
  assert.deepEqual(listed, rows.map(r => r.kind));
  for (const args of [['no-such-kind', 'x'], ['chat', 'not-a-uuid']]) {
    let code = 0;
    try { execFileSync('python3', [CITE, ...args], { stdio: 'pipe' }); } catch (e) { code = e.status; }
    assert.equal(code, 2, args.join(' '));
  }
});

// The hooks fill URLs by kind name; a renamed row would leave a hook raising
// inside its own silent except, which prints nothing rather than failing.
test('every kind a skills/ script cites is a row', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.py')) files.push(p);
    }
  };
  walk(path.join(repoRoot, 'skills'));
  const used = new Set();
  for (const f of files)
    for (const m of readFileSync(f, 'utf8').matchAll(/\b(?:cite|cite_kinds\(\)\.url)\(\s*["']([\w-]+)["']/g)) used.add(m[1]);
  for (const k of ['inquiry', 'session', 'turn', 'branch', 'program', 'session-props', 'role-props', 'program-inquiries', 'user-call'])
    assert.ok(used.has(k), `${k}: no hook or script cites it any more; drop this line or the row`);
  for (const k of used) assert.ok(byKind.has(k), `${k}: cited in skills/ and not a row of cite-kinds.csv`);
});

test('a command that cannot start says why, and is not called slow', () => {
  const [why] = py('python/cite.py', '[m.run([os.getcwd()], 5)[1]]');
  assert.match(why, /did not start: Permission denied/);
});
