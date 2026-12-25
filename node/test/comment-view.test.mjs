// lib/kits/comment-view.js: a code file read through its comments.
//
// The kit finds blocks in the browser and python/comment-blocks.py finds them
// for data/comments/web-tools.json, so the Comments tab's search and its card
// read the same file two ways. One test holds them to the same blocks, file by
// file: the same kinds and words, in the same order.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as acorn from 'acorn';
import { makeWindow, loadKit, repoRoot } from './bootstrap.mjs';
import { py } from './python.mjs';

const { window } = makeWindow();
window.eval(readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'));
loadKit('comment-view.js', { window });
const CV = window.commentView;
const WORDS = (s) => (s.match(/[A-Za-z][A-Za-z'’-]+/g) || []).join(' ');

test('Git document references use forward slashes under Windows path rules', () => {
  const code = `
import importlib.util, ntpath, types
spec = importlib.util.spec_from_file_location('comments', 'python/comment-blocks.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.os = types.SimpleNamespace(path=ntpath)
resolve = m.resolver(['README.md', 'docs/README.md', 'node/README.md', 'lib/README.md'])
assert resolve('node/render/example.mjs', 'README.md') == ('node/README.md', None)
assert resolve('lib/kits/example.js', '../README.md') == ('lib/README.md', None)
`;
  const result = spawnSync('python3', ['-X', 'utf8', '-c', code], {cwd:repoRoot,encoding:'utf8',timeout:30000});
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

test('a renamed linked worktree produces the same document references as its primary folder', () => {
  const code = `
import importlib.util, pathlib, subprocess, tempfile
spec = importlib.util.spec_from_file_location('comments', 'python/comment-blocks.py')
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory(prefix='comment-paths-') as d:
    fixture = pathlib.Path(d).resolve()
    assert fixture.parent == pathlib.Path(tempfile.gettempdir()).resolve()
    primary = pathlib.Path(d) / 'primary-copy'; primary.mkdir()
    linked = pathlib.Path(d) / 'another-copy'
    def git(*args):
        return subprocess.run(['git', '-C', str(primary), *args], check=True, capture_output=True)
    git('init', '--initial-branch=main')
    git('config', 'user.name', 'Comment fixture'); git('config', 'user.email', 'fixture@example.test')
    git('config', 'commit.gpgsign', 'false'); git('config', 'core.hooksPath', '.git/hooks')
    git('remote', 'add', 'origin', 'git@github.com:example/project.git')
    for name in ['README.md', 'docs/README.md', 'node/README.md', 'docs/guide.md']:
        p = primary / name; p.parent.mkdir(parents=True, exist_ok=True); p.write_text('Fixture document.\\n', encoding='utf-8')
    (primary / 'node/worker.js').write_text('// Read README.md and project/docs/guide.md for the local documentation and the common rules that each worker follows.\\n', encoding='utf-8')
    git('add', '.'); git('commit', '-m', 'Comment fixture\\n\\nCo-Authored-By: Codex <codex@openai.com>')
    git('worktree', 'add', '--quiet', '-b', 'codex/comment-paths', str(linked), 'HEAD')
    try:
        a, b = m.build(str(primary), []), m.build(str(linked), [])
        assert a == b
        refs = dict(a)['node/worker.js'][0][2]
        assert refs == ['node/README.md', 'docs/guide.md'], refs
    finally:
        assert linked.resolve().parent == fixture
        git('worktree', 'remove', str(linked))
`;
  const result = spawnSync('python3', ['-X', 'utf8', '-c', code], {cwd:repoRoot,encoding:'utf8',timeout:120000});
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});

test('the kit finds the blocks python/comment-blocks.py finds, in every file it covers', () => {
  const files = py('python/comment-blocks.py', 'm.build(".", [])');
  assert.ok(files.length > 1000, `only ${files.length} files were read`);
  const off = [];
  const astray = [];
  for (const [file, rows] of files) {
    const src = readFileSync(path.join(repoRoot, file), 'utf8'), lines = src.split('\n');
    const got = CV.blocks(src, file.split('.').pop());
    const want = rows.map((r) => r[0] + ':' + WORDS([].concat(r[1]).join('\n'))).join('\n');
    if (got.map((b) => b.kind + ':' + WORDS(b.text)).join('\n') !== want) off.push(file);
    // The payload's rows hold no line numbers, so the kit's own are held to the source.
    for (const b of got) if (!lines.slice(b.line - 1, b.end).join('\n').includes(WORDS(b.text).split(' ')[0])) astray.push(file + ':' + b.line);
  }
  assert.deepEqual(off, [], 'files where the kit and python/comment-blocks.py disagree');
  assert.deepEqual(astray, [], 'blocks whose first word is not on the lines the kit gives them');
});

// The two finders above share one walk, so a file that puts both out of step
// passes that test. A JavaScript parser is the check on the walk itself: the
// source with everything but its comments blanked has the same blocks. What a
// template literal holds is left out on both sides, since an HTML comment there
// is counted by the walk and a comment inside `${ }` by the parser.
test('the JavaScript walk finds the comments a parser finds, past templates that hold braces and templates of their own', () => {
  const off = [];
  let read = 0;
  for (const dir of ['lib', 'node/build', 'node/test'])
    for (const f of readdirSync(path.join(repoRoot, dir), { recursive: true }).map(String).filter((x) => /\.m?js$/.test(x))) {
      const src = readFileSync(path.join(repoRoot, dir, f), 'utf8'), comments = [], templates = [];
      const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true, onComment: (b, x, a, z) => comments.push([a, z]) });
      (function walk(node) {
        if (!node || typeof node !== 'object') return;
        if (node.type === 'TemplateLiteral') { templates.push([node.start, node.end]); return; }
        for (const v of Object.values(node)) Array.isArray(v) ? v.forEach(walk) : walk(v);
      })(ast);
      const blank = (s) => s.replace(/[^\n]/g, ' ');
      let only = '', at = 0;
      for (const [a, z] of comments) if (!templates.some(([x, y]) => a > x && z < y)) { only += blank(src.slice(at, a)) + src.slice(a, z); at = z; }
      const ranges = (s) => CV.blocks(s, 'js').map((b) => b.line + '-' + b.end);
      const inTemplate = new Set(templates.flatMap(([x, y]) => { const n = src.slice(0, x).split('\n').length; return src.slice(x, y).split('\n').map((_, k) => n + k); }));
      const got = ranges(src).filter((r) => !(inTemplate.has(+r.split('-')[0]) && /<!--/.test(src.split('\n')[+r.split('-')[0] - 1])));
      read++;
      if (got.join() !== ranges(only + blank(src.slice(at))).join()) off.push(dir + '/' + f);
    }
  assert.ok(read > 1000, read + ' files read');
  assert.deepEqual(off, []);
});

const PY = [
  '#!/usr/bin/env python3',                                   // 1
  '"""Build the payload: what each row is and where it goes.', // 2
  '',                                                          // 3
  'Inputs:',                                                   // 4
  '  data/a.csv    the rows, one per item, read whole and',   // 5
  '                kept in file order',                        // 6
  '  data/b.csv    the names',                                 // 7
  '"""',                                                       // 8
  'import csv',                                                // 9
  '',                                                          // 10
  '# The cut is a judgment, so it sits here rather than in',   // 11
  '# the data: anything over this many rows is split.',        // 12
  'CUT = 40',                                                  // 13
  '',                                                          // 14
  'def rows(path):',                                           // 15
  '    """Every row of a CSV at path, as a list of dicts."""', // 16
  '    with open(path) as f:',                                 // 17
  '        return list(csv.DictReader(f))',                    // 18
  "TEMPLATE = '''a long string literal that is content and not a docstring at all, so not a block'''", // 19
].join('\n');

test('a Python file: the module docstring, a comment run and a def docstring, and nothing from a string literal', () => {
  const b = CV.blocks(PY, 'py');
  assert.deepEqual(b.map((x) => [x.line, x.end, x.kind]), [[2, 8, 'header'], [11, 12, 'comment']]);
  // A one-line docstring has under twelve words, which embedded-prose.py
  // leaves out; a longer one is kept as a docstring of its def.
  const longer = PY.replace('Every row of a CSV at path, as a list of dicts.', 'Every row of a CSV at path, as a list of dicts, one per line, in the order the file holds them.');
  assert.deepEqual(CV.blocks(longer, 'py').map((x) => x.kind), ['header', 'comment', 'docstring']);
});

test('segments cover every line once: prose for each block, code between, no bar for a lone shebang', () => {
  const segs = CV.segments(PY, 'py');
  assert.deepEqual(segs.map((s) => s.t === 'code' ? 'code ' + s.a + '-' + s.b : s.kind + ' ' + s.line + '-' + s.end),
    ['header 2-8', 'code 9-10', 'comment 11-12', 'code 13-19']);
  const longer = PY.replace('Every row of a CSV at path, as a list of dicts.', 'Every row of a CSV at path, as a list of dicts, one per line, in the order the file holds them.');
  const doc = CV.segments(longer, 'py').find((s) => s.kind === 'docstring');
  assert.equal(doc.owner, 'def rows(path):', 'a docstring names the def it belongs to');
});

test('a JavaScript comment after a statement stays inside its code bar', () => {
  const js = [
    '// look.js: one marker on a page, and why the reader is shown it.', // 1
    'const a = 1; // the count the marker starts from, before any tap', // 2
    '/* A block comment that explains the next function',              // 3
    ' * across two lines of its own. */',                               // 4
    'function go() { return "// not a comment, a string"; }',           // 5
  ].join('\n');
  // Counted as embedded-prose.py counts it, the trailing comment joins the run above.
  assert.deepEqual(CV.blocks(js, 'js').map((x) => [x.line, x.end]), [[1, 2], [3, 4]]);
  const b = CV.blocks(js, 'js', { display: true });
  assert.deepEqual(b.map((x) => [x.line, x.kind, x.own]), [[1, 'header', true], [2, 'comment', false], [3, 'comment', true]]);
  assert.equal(b[2].text, 'A block comment that explains the next function\nacross two lines of its own.');
  assert.deepEqual(CV.segments(js, 'js').map((s) => s.t), ['prose', 'code', 'prose', 'code']);
});

test('prose keeps every word and lays out a definition list, a list and a command', () => {
  const text = [
    'What the build reads, and why each',
    'line wraps where it does.',
    '',
    'Inputs:',
    '  data/a.csv    the rows, one per item, read whole and',
    '                kept in file order',
    '  data/b.csv    the names',
    '',
    '- first, with `code` in it',
    '- second, which runs on',
    '  past its line',
    '',
    '    python3 python/build.py --check',
  ].join('\n');
  const doc = window.document.createElement('div');
  doc.innerHTML = CV.prose(text);
  const walk = window.document.createTreeWalker(doc, 4), seen = [];
  while (walk.nextNode()) seen.push(walk.currentNode.textContent);
  assert.equal(WORDS(seen.join(' ')), WORDS(text), 'no word is lost or added');
  assert.equal(doc.querySelector('p').textContent, 'What the build reads, and why each line wraps where it does.');
  assert.deepEqual([...doc.querySelectorAll('dt')].map((d) => d.textContent), ['data/a.csv', 'data/b.csv']);
  assert.equal(doc.querySelector('dd').textContent, 'the rows, one per item, read whole and kept in file order');
  assert.deepEqual([...doc.querySelectorAll('li')].map((l) => l.textContent), ['first, with code in it', 'second, which runs on past its line']);
  assert.equal(doc.querySelector('li code').textContent, 'code');
  assert.equal(doc.querySelector('pre').textContent, 'python3 python/build.py --check');
});

test('render marks the words looked up and opens a bar to its code', () => {
  const el = window.document.createElement('div');
  window.document.body.append(el);
  const out = CV.render(el, PY, 'py', { mark: /split/gi });
  assert.equal(out.marks, 1, 'one mark, in the comment run');
  assert.deepEqual([out.blocks, out.share], [2, 50], 'two blocks holding 8 of the 16 non-blank lines');
  assert.equal(el.querySelector('mark').textContent, 'split');
  const bar = el.querySelector('[data-cv-code]');
  assert.equal(bar.getAttribute('aria-expanded'), 'false');
  bar.click();
  assert.equal(bar.getAttribute('aria-expanded'), 'true');
  assert.equal(bar.nextElementSibling.textContent, 'import csv\n');
});

test('a long file is all on the page, in panes the browser skips until they are near', () => {
  const el = window.document.createElement('div');
  const src = Array.from({ length: 100 }, (_, i) => `// comment number ${i} says a word\nrun(${i});`).join('\n');
  const out = CV.render(el, src, 'js', { mark: /number 99/g });
  assert.deepEqual([out.marks, out.blocks], [1, 100], 'a mark in the last comment is counted');
  const panes = [...el.querySelectorAll('[data-cv-pane]')];
  assert.ok(panes.length > 5);
  for (const p of panes) { assert.ok(p.classList.contains('[content-visibility:auto]')); assert.match(p.style.getPropertyValue('--tall'), /^\d{3,4}px$/); }
  assert.deepEqual([...el.querySelectorAll('[data-cv-kind]')].map((b) => +b.textContent.match(/\d+/)[0]), [...Array(100).keys()], 'in file order');
  el.querySelectorAll('[data-cv-code]')[99].click();
  assert.equal(el.querySelector('pre').textContent, 'run(99);');
});

test('a long triple-quoted string after a dict-key colon is not a docstring', () => {
  const src = 'def f():\n    d = {"k":\n\"\"\"one two three four five six seven eight nine ten eleven twelve thirteen\"\"\"}\n    return d\n';
  assert.deepEqual(CV.blocks(src, 'py').map((x) => x.kind), []);
});
