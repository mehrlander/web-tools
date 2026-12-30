// kits/repo-mark.js: a repository's mark, from its manifest, drawn one way.
//
// The kit exists so the scope pill, the checkouts panel, the Sessions rows and
// the sidebar cannot draw one repository two ways; those consumers are tested
// beside their own markup (session-brief.test.mjs, estate-session-table.test.mjs).
// What is pinned here is the kit's half:
//
//   A MANIFEST WITH ONLY AN ICON DRAWS WHAT IT DREW. Every manifest in the
//   estate on 2026-10-28 declares a Phosphor class and nothing else, so the
//   untoned glyph must come out exactly `ph <glyph>`, with no colour.
//
//   ONE WEIGHT CLASS. Phosphor's `.ph` and `.ph-duotone` collide at equal
//   specificity, settled by stylesheet order, so the kit never writes two.
//
//   ONE COLOUR. The caller's resting colour, the tone and a state tint are
//   ranked, and only the winner is written.
//
//   AN SVG IS READ ONCE, AND A BAD ONE DRAWS THE GLYPH.
//
// Driven over a fake GH; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot } from './bootstrap.mjs';
import { ESTATE_FILES } from './estate-source.mjs';

const KIT = 'lib/kits/repo-mark.js';
const src = readFileSync(path.join(repoRoot, KIT), 'utf8');

const INK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1.5 1.75 29 29"><g fill="currentColor"><rect x="2" y="2" width="28" height="28"/></g></svg>';
const OWN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4.5 4.5 23 23"><path fill="#2563eb" d="M5 5 H27 V27 Z"/></svg>';

const { window } = makeWindow();
const reads = [], loud = [], refused = new Set();   // a path in `refused` answers 502
const files = {
  'me/a:.web-tools.json': JSON.stringify({ icon: 'ph-house', mark: 'icon.svg', tone: 'orange' }),
  'me/a:icon.svg': INK,
  'me/hub:marks/b.svg': OWN,
  'me/c:.web-tools.json': JSON.stringify({ group: 'core' }),
  'me/d:bad.svg': '<html><script>alert(1)</script></html>',
  // The hub's drawn marks, for repositories of the hub's owner.
  'mehrlander/web-tools:docs/favicons/repos/shortcut-tools.svg': INK,
  'mehrlander/web-tools:lib/favicon.svg': OWN,
};
window.GH = class {
  constructor(conf = {}) { this.repo = conf.repo; this.conf = conf; }
  async get(p, o) {
    if (!o?.quiet) loud.push(p);
    reads.push(this.repo + ':' + p + ('ref' in this.conf ? '@' + this.conf.ref : ''));
    if (refused.has(p)) throw Object.assign(new Error('502'), { status: 502 });
    const t = files[this.repo + ':' + p];
    if (t == null) throw Object.assign(new Error('404'), { status: 404 });
    return { text: t };
  }
  async textAt(p, o) { return (await window.GH.found(this.get(p, o)))?.text ?? null; }
};
// vanilla-bundle and repo-address first, as gh-boot orders them: html()
// escapes through window.esc, and a qualified mark path is RepoAddress's to parse.
for (const k of ['lib/vanilla-bundle.js', 'lib/kits/repo-address.js']) {
  new window.Function(readFileSync(path.join(repoRoot, k), 'utf8'))();
}
new window.Function(src)();
const M = window.RepoMark;
const classes = (html) => (html.match(/class="([^"]*)"/) || [])[1].split(/\s+/);
const weightsIn = (html) => classes(html).filter((c) => Object.values(M.WEIGHTS).includes(c));
const coloursIn = (html) => classes(html).filter((c) => /^text-(?!base$|lg$|xl$|sm$|\[)/.test(c));

test('a manifest with only an icon draws the glyph it always drew', () => {
  const out = M.html(M.spec({ icon: 'ph-lightning' }, 'me/x'));
  assert.match(out, /^<i class="ph ph-lightning /);
  assert.deepEqual(coloursIn(out), [], 'no colour, so the surrounding text colour and its hover reach it');
  assert.match(M.html(M.spec({}, 'me/x')), /ph ph-bookmark-simple/, 'none declared: the neutral glyph');
  assert.equal(M.spec({}, 'me/x').declared, false);
  assert.equal(M.spec({ icon: 'lib/x.svg' }).glyph, M.NEUTRAL, 'a path is never a glyph');
});

test('a tone draws duotone in that tone, and any weight can be asked for', () => {
  const toned = M.spec({ icon: 'ph-lightning', tone: 'yellow' });
  assert.equal(toned.weight, 'duotone');
  assert.deepEqual(weightsIn(M.html(toned)), ['ph-duotone']);
  assert.deepEqual(coloursIn(M.html(toned)), ['text-yellow-500']);
  for (const w of Object.keys(M.WEIGHTS)) {
    assert.deepEqual(weightsIn(M.html(M.spec({ icon: 'ph-house', tone: 'sky', weight: w }))), [M.WEIGHTS[w]],
      w + ': exactly one weight class');
  }
  const odd = M.spec({ icon: 'ph-house', tone: 'chartreuse', weight: 'heavy' });
  assert.deepEqual([odd.tone, odd.weight], ['', 'regular'], 'an unknown tone or weight falls back, untoned');
});

test('one colour is written: tint over tone over the caller\'s resting colour', () => {
  const s = M.spec({ icon: 'ph-house', tone: 'rose' });
  assert.deepEqual(coloursIn(M.html(s, { color: 'text-primary' })), ['text-rose-600']);
  assert.deepEqual(coloursIn(M.html(s, { tint: 'text-success' })), ['text-success']);
  assert.deepEqual(coloursIn(M.html(M.spec({ icon: 'ph-house' }), { color: 'text-primary' })), ['text-primary']);
});

test('the palette is spelled out in full, so a baked page keeps every tone', () => {
  // The browser build compiles any class it sees; a bake compiles only the
  // classes its source names. A tone assembled from parts would bake to nothing.
  for (const [k, cls] of Object.entries(M.TONES)) {
    assert.match(cls, /^text-[a-z]+-[1-9]00$/, k);
    assert.ok(src.includes("'" + cls + "'"), k + ' is a literal in the kit');
  }
});

test('a mark path resolves in its own repository, or where it names', () => {
  assert.deepEqual({ ...M.markRef('lib/favicon.svg', 'me/a') }, { repo: 'me/a', ref: '', path: 'lib/favicon.svg' });
  assert.deepEqual({ ...M.markRef('me/hub@dev:docs/b.svg', 'me/a') }, { repo: 'me/hub', ref: 'dev', path: 'docs/b.svg' });
  assert.equal(M.markRef('ph-house', 'me/a'), null, 'only an .svg is a mark');
  assert.equal(M.markRef('notes.md', 'me/a'), null);
});

test('only an SVG document is drawable, and currentColor decides the ink', () => {
  assert.equal(M.drawable(INK).ink, true);
  assert.equal(M.drawable(OWN).ink, false);
  assert.match(M.drawable(OWN).src, /^data:image\/svg\+xml;charset=utf-8,/);
  assert.equal(M.drawable('<html><body>no</body></html>'), null);
  assert.equal(M.drawable('<svg><g></svg>'), null, 'a parse error');
  assert.equal(M.drawable('<svg xmlns="http://www.w3.org/2000/svg">' + ' '.repeat(70000) + '</svg>'), null, 'too large');
});

test('a drawn mark: blank while read, a mask in one ink, an image in its own colours', async () => {
  const s = M.spec({ icon: 'ph-house', mark: 'icon.svg', tone: 'orange' }, 'me/a');
  assert.match(M.html(s), /^<span class="inline-block size-\[1em\] shrink-0 text-base" aria-hidden="true"><\/span>$/,
    'the slot holds its width and draws nothing yet');
  const ink = await M.load(s);
  const out = M.html(ink);
  assert.match(out, /bg-current \[mask:var\(--mark\)_center\/contain_no-repeat\]/, 'a one-ink file is a mask, filling the slot');
  assert.deepEqual(coloursIn(out), ['text-orange-600'], 'painted in the tone');
  const own = await M.load(M.spec({ icon: 'ph-toolbox', mark: 'me/hub:marks/b.svg', tone: 'blue' }, 'me/a'));
  assert.match(M.html(own), /^<img src="data:image\/svg\+xml/, 'a file with its own fills keeps them');
  assert.match(M.html(own, { tint: 'text-error' }), /\[mask:.*text-error/, 'unless a state colours it');
});

test('an SVG that cannot be read, or is not an SVG, draws the glyph', async () => {
  const gone = await M.load(M.spec({ icon: 'ph-scales', mark: 'nope.svg' }, 'me/z'));
  assert.equal(gone.svg, null);
  assert.match(M.html(gone), /ph ph-scales/);
  const bad = await M.load(M.spec({ mark: 'bad.svg' }, 'me/d'));
  assert.match(M.html(bad), /ph ph-bookmark-simple/, 'no glyph declared either: the neutral one');
  assert.ok(!M.html(bad).includes('script'));
});

test('each file and each manifest is read once, at the page\'s selection', async () => {
  reads.length = 0;
  for (const f of ['.web-tools.json', 'icon.svg']) files['me/once:' + f] = files['me/a:' + f];
  const [a1, a2] = await Promise.all([M.of('me/once'), M.of('me/once')]);
  await M.load(M.spec({ mark: 'icon.svg' }, 'me/once'));
  await M.manifest('me/once');
  await tick();
  assert.equal(a1, a2);
  assert.deepEqual([a1.glyph, a1.tone, !!a1.svg.ink], ['ph-house', 'orange', true], 'the manifest, its mark read');
  assert.deepEqual(reads, ['me/once:.web-tools.json', 'me/once:icon.svg'], 'no ref named, so refs= and ?use= decide');
  assert.equal(await M.of('me/c'), null, 'a manifest declaring no icon or mark is null, for the caller to count');
  assert.equal(await M.of('me/missing'), null);
  await M.load(M.spec({ mark: 'me/hub@dev:marks/b.svg' }, 'me/a'));
  assert.ok(reads.includes('me/hub:marks/b.svg@dev'), 'a ref the path names is the ref read');
});

test('the hub\'s drawn mark is a repository\'s default, and a manifest mark replaces it', async () => {
  // The drawn set is the estate's own marks, so a manifest need not name one:
  // a repository of the hub's owner wears the file named for it, the hub wears
  // its favicon, and a repository of another owner shares no names with them.
  const s = M.spec({ icon: 'ph-lightning', tone: 'yellow' }, 'mehrlander/shortcut-tools');
  assert.deepEqual({ ...s.mark }, { repo: 'mehrlander/web-tools', ref: '', path: 'docs/favicons/repos/shortcut-tools.svg', drawn: true });
  assert.equal(M.spec({}, 'mehrlander/web-tools').mark.path, 'lib/favicon.svg');
  assert.equal(M.spec({ icon: 'ph-house' }, 'me/a').mark, null);
  assert.equal(M.spec({ mark: 'own.svg' }, 'mehrlander/shortcut-tools').mark.path, 'own.svg', 'a declared mark wins');
  const out = M.html(await M.load(s));
  assert.match(out, /\[mask:/, 'the drawn file, in one ink');
  assert.deepEqual(coloursIn(out), ['text-yellow-500'], 'in the tone');
  // A manifest that cannot be read still gets the drawn mark, which is public;
  // a repository with neither a glyph nor a drawn file is the caller's to count.
  const unread = await M.of('mehrlander/shortcut-tools');
  assert.ok(unread && unread.svg && unread.svg.ink, 'drawn though its manifest 404s');
  assert.equal(await M.of('mehrlander/no-mark'), null);
  const gone = await M.load(M.spec({ icon: 'ph-scales' }, 'mehrlander/no-mark'));
  assert.match(M.html(gone), /ph ph-scales/, 'no drawn file: the glyph');
  assert.match(M.html(M.spec({ icon: 'ph-scales' }, 'mehrlander/no-mark2'), { pending: 'glyph' }), /ph ph-scales/,
    'and a caller nothing redraws gets the glyph while the file is out');
});

// ── The render sites ────────────────────────────────────────────────────────
// Every place that draws a repository's mark goes through the kit. This holds
// the bindings four files used before it to staying out of them, and it does not
// see a new one written another way. The Map (map.js) paints the hub's drawn
// marks itself.
test('no render site brings back the bindings that drew a repository mark around the kit', () => {
  const sites = {
    'lib/alpineComponents/session-brief.js': [/:class="marks\[/, /:class="g\.icon"/],
    ...Object.fromEntries(ESTATE_FILES.map((f) => [f, [/:class="repoIcon\(/, /:class="face\(e\)\.icon"/, /:class="e\.icon"/,
                                       /'<i class="ph[^']*'\s*\+[^;]*repoIcon\(/]])),
    // The Repos cards.
    'lib/alpineComponents/repos-view.js': [/:class="repoIcon\(/, /:class="face\(e\)\.icon"/, /:class="e\.icon"/,
                                           /'<i class="ph[^']*'\s*\+[^;]*repoIcon\(/],
    'app/index.html': [/:class="r\.icon"/, /x-show="!?repoMarkSrc\(r\.repo\)"/],
  };
  const found = [];
  for (const [file, pats] of Object.entries(sites)) {
    const text = readFileSync(path.join(repoRoot, file), 'utf8');
    for (const re of pats) if (re.test(text)) found.push(file + ': ' + re);
  }
  assert.deepEqual(found, [], 'draw it with RepoMark.html (the component\'s markHtml or repoMarkHtml)');
});

test('a manifest or a file that could not be read is noted, stands for a minute, and is then read again', async (t) => {
  const now0 = window.Date.now, notes = [];
  let now = 1e12;
  window.Date.now = () => now;   // the kit runs in the page's realm
  window.__note = (e, about) => notes.push(about.why);
  t.after(() => { window.Date.now = now0; delete window.__note; refused.clear(); });
  refused.add('.web-tools.json');
  for (const f of ['.web-tools.json', 'icon.svg']) files['me/late:' + f] = files['me/a:' + f];
  reads.length = 0;
  assert.equal(await M.of('me/late'), null);
  await M.of('me/late');
  assert.deepEqual(reads, ['me/late:.web-tools.json'], 'a redraw does not ask again');
  assert.deepEqual(notes, ['me/late is drawn without its manifest']);
  now += 61000;
  refused.clear();
  refused.add('icon.svg');
  assert.equal((await M.of('me/late')).glyph, 'ph-house', 'the glyph, while its mark cannot be read');
  assert.equal(notes.at(-1), 'me/late:icon.svg is not drawn');
  now += 61000;
  refused.clear();
  assert.ok((await M.of('me/late')).svg.ink);
  assert.equal(reads.filter(r => r === 'me/late:.web-tools.json').length, 2, 'the manifest that was read is kept');
});

test('a manifest that cannot be read is asked for once, however many rows want it', async (t) => {
  t.after(() => refused.clear());
  refused.add('.web-tools.json');
  for (let i = 0; i < 25; i++) assert.equal(await M.manifest('me/busy'), null);
  assert.equal(reads.filter((r) => r === 'me/busy:.web-tools.json').length, 1);
});

test('no mark is read in a way that hands the page to the token form when it is refused', () => {
  assert.ok(reads.some((r) => r.includes('.web-tools.json')) && reads.some((r) => r.includes('.svg')));
  assert.deepEqual(loud, []);
});
