// skills/default/cite-kinds.csv is the one place a citation's URL template
// lives, and python/cite.py is the command that fills it. These checks hold
// the registry to docs/CONVERSATION.md's "Glyphs" line, cite.py's output to
// each row's template, and the hooks' calls to rows that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const TABLE = path.join(repoRoot, 'skills', 'default', 'cite-kinds.csv');
const CITE = path.join(repoRoot, 'python', 'cite.py');

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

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

test('cite.py prints each kind\'s template filled from its example', () => {
  for (const r of rows) {
    const fields = fieldsOf(r, r.example);
    const url = fill(r.template, fields);
    const text = r.text ? fill(r.text, fields) : r.glyph;
    const out = JSON.parse(execFileSync('python3', [CITE, r.kind, r.example, '--json'], { encoding: 'utf8' }));
    assert.equal(out.url, url, `${r.kind}: url`);
    assert.equal(out.link, `[${text}](${url})`, `${r.kind}: the in-sentence link`);
    const caption = execFileSync('python3', [CITE, r.kind, r.example, '--text', 'a caption'], { encoding: 'utf8' }).trim();
    const want = r.text.includes('{label}') ? fill(r.text, { ...fields, label: 'a caption' }) : 'a caption';
    assert.equal(caption, `[${want}](${url})`, `${r.kind}: the caption form`);
  }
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
  for (const k of ['inquiry', 'session', 'turn', 'branch', 'program', 'session-calls', 'session-pages', 'user-call'])
    assert.ok(used.has(k), `${k}: no hook or script cites it any more; drop this line or the row`);
  for (const k of used) assert.ok(byKind.has(k), `${k}: cited in skills/ and not a row of cite-kinds.csv`);
});
