// python/look-link.py — make a look link for a page, and check its anchors
// against the page's source before the link is sent.
//
// Driven through the file system, the way a session runs it (the same shape as
// showing-pick.test.mjs). Three things are pinned. What the source read counts
// as an anchor, since a bound name and a literal one are different promises.
// That every walkthrough and opener a tracked page declares resolves, which is the
// gate: a renamed control otherwise leaves a walkthrough that only fails on the
// reader's screen. And that the two encoders agree, since a session encodes
// steps here and the kit decodes them in the page.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { TextEncoder, TextDecoder } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeWindow, repoRoot, withBase64 } from './bootstrap.mjs';

const SCRIPT = path.join(repoRoot, 'python/look-link.py');
const dir = mkdtempSync(path.join(tmpdir(), 'look-link-'));

function page(name, html) {
  const f = path.join(dir, name);
  writeFileSync(f, html);
  return f;
}

const py = (...args) => spawnSync('python3', [SCRIPT, ...args], { cwd: repoRoot, encoding: 'utf8' });

const FIXTURE = page('fixture.html', `<!doctype html><html><head>
<script src="../lib/kits/look.js"></script></head><body>
<button data-at="tab-a">A</button>
<button id="plain">has an id</button>
<section data-at-open="tab-a" hidden>
  <tr :data-at="'row-' + r.id"></tr>
  <li x-bind:data-at="\`item-\${i}\`"></li>
  <p :data-at="'whole'"></p>
</section>
<script type="application/json" id="look-walkthroughs">
{ "good": [{ "at": "tab-a", "tap": true }, { "at": "row-x" }, { "at": "plain" }, { "at": "text:Anything" }] }
</script>
</body></html>`);

test('a literal, a bound prefix, a whole bound literal and an id are each counted for what they promise', () => {
  const info = JSON.parse(py('anchors', FIXTURE, '--json').stdout);
  assert.deepEqual(info.names, ['tab-a', 'whole']);
  assert.deepEqual(info.prefixes, ['item-', 'row-']);
  assert.ok(info.ids.includes('plain'));
  assert.deepEqual(info.opens, ['tab-a']);
  assert.equal(info.takes, true);
  assert.deepEqual(Object.keys(info.walkthroughs), ['good']);
});

test('make refuses a bare CSS selector, which the kit would read as a name', () => {
  // A page that declares no names passes any bare string as unchecked, so a
  // selector without css: went out and landed nowhere.
  const bare = page('bare.html', '<!doctype html><script src="../lib/kits/look.js"></script><button data-x>x</button>');
  for (const at of ['[data-x]', 'button[aria-label="Go"]', '.btn', '#main', 'nav > a']) {
    const r = py('make', bare, '--show', at);
    assert.equal(r.status, 1, at + ' is refused');
    assert.match(r.stderr, /CSS selector.*css:/, at + ' is told to take css:');
  }
  assert.equal(py('make', bare, '--show', 'css:[data-x]').status, 0, 'with css: it goes out');
  assert.equal(py('make', FIXTURE, '--show', 'tab-a').status, 0, 'a name is still a name');
});

test('check passes a page whose walkthroughs and openers all resolve', () => {
  const r = py('check', FIXTURE);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('check names a walkthrough step and an opener that resolve to nothing, and fails', () => {
  const bad = page('bad.html', `<button data-at="real">x</button>
<div data-at-open="gone" hidden></div>
<script type="application/json" id="look-walkthroughs">{ "w": [{ "at": "real" }, { "at": "renamed" }, {}] }</script>`);
  const r = py('check', bad);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /walkthrough 'w' step 2: 'renamed' is not an anchor/);
  assert.match(r.stdout, /walkthrough 'w' step 3 has neither an anchor nor a message/);
  assert.match(r.stdout, /data-at-open='gone' names no anchor/);
});

test('a walkthrough block that is not JSON is a failure, not an empty set of walkthroughs', () => {
  const r = py('check', page('broken.html', '<script type="application/json" id="look-walkthroughs">{ nope }</script>'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /not valid JSON/);
});

test('make prints the plainest fragment and exits 1 on an anchor the page lacks', () => {
  let r = py('make', FIXTURE, '--tap', 'tab-a', '--say', 'Open A, then look');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'tap=tab-a&say=Open%20A%2C%20then%20look');
  r = py('make', FIXTURE, '--show', 'nope');
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '', 'a rejected request cannot feed a fragment to the next command');
  assert.match(r.stderr, /'nope' is not an anchor on this page/);
  r = py('make', FIXTURE, '--show', 'row-42');
  assert.equal(r.status, 0);
  assert.match(r.stderr, /matches only a bound prefix/, 'a prefix match passes, and says how weakly');
  r = py('make', FIXTURE, '--walkthrough', 'absent');
  assert.equal(r.status, 1);
  r = py('make', FIXTURE, '--show', 'row-');
  assert.equal(r.status, 1, 'a bare bound prefix is not an anchor');
  assert.match(r.stderr, /'row-' is not an anchor/);
});

test('make finds anchors in mounted components and accepts a page query without treating it as a filename', () => {
  for (const at of ['skill-strip', 'session-layout']) {
    const r = py('make', 'app/index.html?view=map', '--show', at);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'show=' + at);
  }
  const missing = py('make', 'app/index.html', '--show', 'no-such-walkthrough-anchor');
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  const unrelated = py('make', FIXTURE, '--show', 'skill-strip');
  assert.equal(unrelated.status, 1, 'anchors do not leak into unrelated pages');
});

test('make and save reject sequences the runtime would discard or silently truncate', () => {
  for (const steps of [[], [{ at: 42 }], [{ say: ' ' }], [{ say: 'Do it', tap: true }],
    [{ at: 'tab-a', tap: {} }], [{ say: 'x'.repeat(501) }], Array.from({ length: 51 }, () => ({ say: 'Note' }))]) {
    const r = py('make', FIXTURE, '--steps', JSON.stringify(steps));
    assert.equal(r.status, 2, JSON.stringify(steps));
    assert.equal(r.stdout, '');
  }
});

test('save refuses a page that carries its anchor, and gives the step to write', () => {
  const steps = [{ page: 'pages/data-view.html?src=o/r@main:SKILL.md!text:Process', say: 'What sessions use.' }];
  const save = (s) => spawnSync('python3', [SCRIPT, 'save', '-', '--page', 'app/?view=map', '--dry-run'], { cwd: repoRoot, input: JSON.stringify(s), encoding: 'utf8' });
  const r = save(steps);
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /step 1: `page` takes a page alone/);
  const fixed = JSON.parse(r.stderr.slice(r.stderr.indexOf('Write {') + 6));
  assert.deepEqual(fixed, { page: 'pages/data-view.html?src=o/r@main:SKILL.md', at: 'text:Process', say: 'What sessions use.' });
  assert.equal(save([fixed]).status, 0, 'the corrected step is accepted');
  assert.equal(save([{ at: steps[0].page, say: 'x' }]).status, 0, 'the same address in `at` stays valid');
});

test('save validates site paths against its checkout and checks cross-page destinations before storing', () => {
  const save = (page, steps, cwd = repoRoot) => spawnSync('python3', [SCRIPT, 'save', '-', '--dry-run', '--page', page],
    { cwd, input: JSON.stringify(steps), encoding: 'utf8' });
  for (const page of ['pages/does-not-exist.html', 'https://example.com/app/', '../outside.html', 'pages/%2e%2e/../x']) {
    const r = save(page, [{ say: 'Note' }]);
    assert.notEqual(r.status, 0, page);
    assert.equal(r.stdout, '');
  }
  for (const steps of [[], [{ at: 'no-such-walkthrough-anchor' }],
    [{ at: 'pages/does-not-exist.html!target' }], [{ page: 'pages/does-not-exist.html', at: 'target' }],
    [{ at: '[data-at=skill-strip]' }]]) {
    const r = save('app/?view=map', steps, dir);
    assert.notEqual(r.status, 0, JSON.stringify(steps));
    assert.equal(r.stdout, '');
  }
  const good = save('app/?view=map', [{ at: 'skill-strip' }], dir);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /app\/\?view=map#look=/);
  const rendered = save('app/?app=budget-drs', [{ at: 'biennium-switch' }]);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.match(rendered.stderr, /rendered content.*unchecked/);
});

test('an absolute-path helper validates the caller worktree rather than another checkout', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'look-worktree-'));
  for (const folder of ['python', 'app', 'docs', 'lib']) mkdirSync(path.join(root, folder));
  writeFileSync(path.join(root, 'python/look-link.py'), '# worktree marker');
  writeFileSync(path.join(root, 'app/index.html'), '<script src="../lib/gh-api.js"></script><div data-at="here-only"></div>');
  writeFileSync(path.join(root, 'docs/components.csv'), 'path,names,mounted_by\nlib/widget.js,widget,app/index.html\n');
  writeFileSync(path.join(root, 'lib/widget.js'), '<div data-at="in-this-worktree"></div>');
  const r = spawnSync('python3', [SCRIPT, 'save', '-', '--dry-run', '--page', 'app/'], {
    cwd: root, input: '[{"at":"here-only"},{"at":"in-this-worktree"},{"at":"component:widget"}]', encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /app\/#look=/);
});

test('a component the committed registry lacks resolves through the builder, and an anchor in it too', () => {
  // docs/components.csv is written on main, so a branch's own component is not in it.
  const root = mkdtempSync(path.join(tmpdir(), 'look-branch-'));
  for (const folder of ['app', 'docs', 'lib', 'node/build']) mkdirSync(path.join(root, folder), { recursive: true });
  const registry = 'path,names,mounted_by\nlib/widget.js,widget,app/index.html\n';
  writeFileSync(path.join(root, 'app/index.html'), '<script src="../lib/gh-api.js"></script><div data-at="here"></div>');
  writeFileSync(path.join(root, 'docs/components.csv'), registry);
  writeFileSync(path.join(root, 'lib/widget.js'), '<div data-at="old"></div>');
  writeFileSync(path.join(root, 'lib/gadget.js'), '<div data-at="new"></div>');
  writeFileSync(path.join(root, 'node/build/components-index.mjs'),
    `process.stdout.write(${JSON.stringify(registry + 'lib/gadget.js,gadget,app/index.html\n')});`);
  const make = (at) => spawnSync('python3', [SCRIPT, 'make', path.join(root, 'app/index.html'), '--show', at], { encoding: 'utf8' });
  for (const at of ['old', 'new', 'component:gadget']) assert.equal(make(at).status, 0, at + ': ' + make(at).stderr);
  assert.equal(make('neither').status, 1);
});

test('a page that sets data-at from script leaves a name unchecked rather than failing it', () => {
  const scripted = page('scripted.html', `<button data-at="known">x</button>
<script>el.setAttribute('data-at', 'later')</script>`);
  assert.equal(JSON.parse(py('anchors', scripted, '--json').stdout).scripted, true);
  const r = py('make', scripted, '--show', 'later');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /unchecked here/);
});

test('make puts an intro first, alone or ahead of a place, and checks only the anchors', () => {
  let r = py('make', FIXTURE, '--intro', 'What changed, briefly');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'intro=What%20changed%2C%20briefly');
  r = py('make', FIXTURE, '--intro', 'First', '--show', 'tab-a', '--say', 'Then here');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'intro=First&show=tab-a&say=Then%20here');
  r = py('make', FIXTURE, '--steps', JSON.stringify([{ say: 'a note' }, { at: 'tab-a' }]));
  assert.equal(r.status, 0, 'a note step names no anchor, so it cannot miss one');
  r = py('make', FIXTURE, '--steps', JSON.stringify([{ tap: true }]));
  assert.equal(r.status, 2, 'a step with neither anchor nor message is refused');
  r = py('make', FIXTURE);
  assert.equal(r.status, 2, 'make with nothing to say is an error');
});

test('a stop that names this page is checked; one on another page is noted, not failed', () => {
  // The fixture lives outside the site, so name it the way make was given it.
  let r = py('make', FIXTURE, '--steps', JSON.stringify([{ at: 'pages/other.html!anything' }, { at: 'tab-a' }]));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /'pages\/other\.html!anything' is on another page, so it is unchecked here/);
  r = py('make', 'lib/kits/demos/look.html', '--steps', JSON.stringify([{ at: 'lib/kits/demos/look.html!btn-nope' }]));
  assert.equal(r.status, 1, 'an address naming this page is checked against it');
  assert.match(r.stderr, /'btn-nope' is not an anchor on this page/);
});

test('steps encoded here decode to the same steps in the kit', () => {
  // The session encodes, the page decodes. Unicode and the characters base64
  // spells with + and / are the cases a mismatch would show first.
  const steps = [{ at: 'tab-a', tap: true, say: 'Öffnen » dann ~ prüfen?/+' }, { at: 'text:Ünïcode', say: '' }];
  const r = py('make', FIXTURE, '--steps', JSON.stringify(steps));
  assert.equal(r.status, 0, r.stderr);
  const frag = r.stdout.trim();
  assert.match(frag, /^steps=[A-Za-z0-9_-]+$/, 'base64url, nothing a URL would rewrite');
  const { window } = makeWindow();
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.Element.prototype.animate = function () { return { cancel() {} }; };
  window.GH = withBase64({});
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8'))();
  const read = JSON.parse(JSON.stringify(window.Look.fromHash('#' + frag)));
  window.close();
  assert.deepEqual(read, steps.map(s => ({ at: s.at, say: s.say, tap: !!s.tap })));
});

test('every tracked page that declares a walkthrough or an opener passes the check', () => {
  // The gate. A walkthrough is a set of names, and a renamed control leaves one that
  // fails only on the reader's screen; this fails here instead.
  const files = execFileSync('git', ['ls-files', '*.html'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n').filter(Boolean)
    .filter(f => /look-walkthroughs|data-at-open/.test(readFileSync(path.join(repoRoot, f), 'utf8')));
  assert.ok(files.includes('lib/kits/demos/look.html'), 'the demo declares both, so the gate is never empty');
  const r = py('check', ...files);
  assert.equal(r.status, 0, r.stdout);
});

test('a page takes look links by loading the kit or booting the loader, not by naming either', () => {
  // The kit demo's index links to look.js's source and boots nothing; a look
  // link reaches it only through the toss renderer.
  const takes = (name, html) => JSON.parse(py('anchors', page(name, html), '--json').stdout).takes;
  assert.equal(takes('mention.html', '<a href="https://github.com/mehrlander/web-tools/blob/main/lib/kits/look.js">src</a>'), false);
  assert.equal(takes('chain.html', "<script>await gh.load('kits/look.js');</script>"), true);
  assert.equal(takes('cdn.html', '<script src="https://mehrlander.github.io/web-tools/lib/kits/look.js"></script>'), true);
  assert.equal(takes('inlined.html', '<script>window.Look = { start };</script>'), true);
  // Booting the loader is enough: gh-boot.js brings the kit when a fragment asks.
  assert.equal(takes('boots.html', "<script type=module>await import('https://mehrlander.github.io/web-tools/lib/entry.js');</script>"), true);
  assert.equal(takes('prebuilt.html', "<script type=module>import '../dist/web-tools.js';</script>"), true);
  // A relative src resolves against the page's own folder: the demo's ../look.js.
  assert.equal(JSON.parse(py('anchors', 'lib/kits/demos/look.html', '--json').stdout).takes, true);
  assert.equal(JSON.parse(py('anchors', 'lib/kits/demos/index.html', '--json').stdout).takes, false);
});

test('a page that declares no anchors cannot fail a name, only leave it unchecked', () => {
  const plain = page('plain.html', "<script type=module>await import('../lib/entry.js');</script><button id=go>Go</button>");
  let r = py('make', plain, '--tap', 'go');
  assert.equal(r.status, 0);
  r = py('make', plain, '--show', 'whatever');
  assert.equal(r.status, 0);
  assert.match(r.stderr, /unchecked here/);
});
