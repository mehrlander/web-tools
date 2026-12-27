// fab-text.test.mjs — the drawer's fifth tab: what the page SAYS, as against
// the four tabs about how it was delivered.
//
// Two subjects, and they fail in different ways.
//
//   THE STRIP. Five tabs of icon-plus-label do not fit a 22rem drawer on a
//   phone, so the label rides the selected tab alone. That rule is only safe
//   while the strip is data-driven and every key in it has a pane: a tab with
//   no pane is a dead button that says nothing, and under the active-label
//   rule it does not even carry a name to explain itself.
//
//   THE READ. The pane reports figures it must be able to stand behind, so
//   the honesty gates are the thing worth pinning, not the arithmetic. Two of
//   them have already been wrong once: the app discriminator started as chrome
//   share and inverted the pages it was meant to separate, and the app banner
//   started as x-show and threw on a null scan because x-show evaluates the
//   children it hides.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until, mount, runLib, RealGH } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body></body></html>`,
});
const doc = window.document;
const Alpine = await startAlpine(window, [
  // kits/csv.js first: Match's registry lane parses five CSV registries through
  // it, the same way the pre-build's boot list supplies it on a real page.
  'lib/kits/csv.js',
  'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
  'lib/alpineComponents/repo.js',
]);

// One launcher a case, taken down after it: one left mounted hears every event
// a later case sends.
let mounted = [];
afterEach(() => { for (const m of mounted) m.done(); mounted = []; });
async function mountFab() {
  const m = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/shorter.html"></div>');
  mounted.push(m);
  return m.data;
}
// The part of the drawer that fills it on one tab, once it is on screen.
const pane = (d, key) => [...d.$root.querySelectorAll(`.flex-1[x-show="activeTab === '${key}'"]`)].find(e => e.style.display !== 'none');

// A document to read: one paragraph of real sentences, in its own detached
// tree so the drawer's own markup never counts toward the figures.
const docWith = (html) => {
  const d = window.document.implementation.createHTMLDocument('probe');
  d.body.innerHTML = html;
  return d;
};

const PROSE = `<article><p>The estate has ten text instruments and every one of
  them runs somewhere other than the page you are reading. That is the gap this
  tab exists to close, and it is not a gap in capability.</p>
  <p>Nine of the ten take a corpus or a paste, so none of them takes this
  page.</p></article>`;

// Labels, the shape an app's text actually arrives in.
const APP = '<nav>' + Array.from({ length: 40 },
  (_, i) => `<button>tab ${i}</button><span>row ${i}</span>`).join('') + '</nav>';

test('the strip is data, and every tab in it has a pane', async () => {
  const d = await mountFab();
  // Joined rather than deep-compared: Alpine hands back a reactive Proxy, and
  // deepEqual checks the prototype before it checks the contents.
  const keys = [...d.TABS].map(t => t.key);
  assert.equal(keys.join(','), 'render,inspect,data,traffic,text',
    'Render leads, with About this page under its guide; the remaining tabs describe delivery and text');

  d.open = true;
  for (const k of keys) {
    d.activeTab = k;
    await until(() => pane(d, k), `tab ${k} to show a pane: without one it is a dead button, and under the ` +
      'active-label rule it carries no name to explain itself');
    assert.deepEqual(keys.filter(o => o !== k && pane(d, o)), [], `${k} alone shows`);
  }

  // Every tab names an opening side effect that exists, since setTab calls it
  // by name and a typo would fail silently.
  for (const t of d.TABS) {
    assert.equal(typeof d[t.on], 'function', `${t.key}.on names no method: ${t.on}`);
  }
});

// About reads the page's own account (pageAbout) from the first component on
// screen that exposes `about`, at paint time, so it follows the page's state.
test('About reads the page’s about live, skips one not on screen, and steps aside to act', async () => {
  Alpine.data('aboutOffscreen', () => ({ get about() { return { title: 'not on screen' }; } }));
  Alpine.data('aboutPage', () => ({ tab: 'one', get about() { return { title: 'Tab ' + this.tab, lede: [{ t: 'Rows.' }] }; } }));
  const off = doc.createElement('div'); off.setAttribute('x-data', 'aboutOffscreen');
  const page = doc.createElement('div'); page.setAttribute('x-data', 'aboutPage');
  doc.body.append(off, page);
  Alpine.initTree(off); Alpine.initTree(page);
  // jsdom lays nothing out, so every element reports no boxes; the page in
  // view is given one, and the other stands for a view the app has hidden.
  page.getClientRects = () => [{}];
  try {
    const d = await mountFab();
    assert.equal(d.activeTab, 'render', 'the drawer opens on Render');
    d.detect();
    assert.equal(d.pageAbout.title, 'Tab one', 'a component not on screen says nothing about this page');
    Alpine.$data(page).tab = 'two';
    assert.equal(d.pageAbout.title, 'Tab two', 'read at paint time, not copied at the scan');
    d.open = true;
    let ran = 0;
    d.aboutRun(() => { ran++; });
    assert.equal(ran, 1);
    assert.equal(d.open, false, 'the drawer steps out of the way of what the row opens');
  } finally { off.remove(); page.remove(); }
});

// A swipe deck renders its neighbouring slides beside the one in view, so
// every slide has boxes and the first in the document can be one the reader
// has left. The Sessions pane is the case.
test('About reads the instance in view when a component has several', async () => {
  Alpine.data('aboutSlide', (n) => ({ n, get about() { return { title: 'Slide ' + this.n }; } }));
  const left = doc.createElement('div'); left.setAttribute('x-data', 'aboutSlide(1)');
  const here = doc.createElement('div'); here.setAttribute('x-data', 'aboutSlide(2)');
  doc.body.append(left, here);
  Alpine.initTree(left); Alpine.initTree(here);
  for (const [el, x] of [[left, -400], [here, 0]]) {
    el.getClientRects = () => [{}];
    el.getBoundingClientRect = () => ({ left: x, right: x + 300, top: 0, bottom: 600, width: 300, height: 600 });
  }
  try {
    const d = await mountFab();
    d.detect();
    assert.equal(d.pageAbout.title, 'Slide 2', 'the slide on screen, not the first in the document');
  } finally { left.remove(); here.remove(); }
});

test('setTab switches the pane and runs the tab’s opener', async () => {
  const d = await mountFab();
  let ran = 0;
  d.textScan = function () { ran++; };
  d.setTab('text');
  assert.equal(d.activeTab, 'text');
  assert.equal(ran, 1, 'opening a tab runs its opener, once');
});

test('the strip’s one label names the selected tab, and is derived', async () => {
  const d = await mountFab();
  for (const t of [...d.TABS]) {
    d.activeTab = t.key;
    assert.equal(d.tabLabel, t.label, `the slot names ${t.key}`);
  }

  d.activeTab = 'nonesuch';
  assert.equal(d.tabLabel, '', 'an unknown tab empties the slot rather than throwing');
});

test('the read separates body prose from chrome, and counts runs', async () => {
  const d = await mountFab();
  const r = d._textRead(docWith(PROSE));

  assert.ok(r.words > 45 && r.words < 70, `unexpected word count: ${r.words}`);
  assert.equal(r.chrome, 0, 'prose in <p> is body, not chrome');
  assert.ok(r.sentences >= 3, `sentences: ${r.sentences}`);
  assert.equal(r.longest, 20, 'the longest sentence is reported in words');
  assert.match(r.longestText, /estate has ten text instruments/,
    'and carries its text, so the figure is checkable rather than asserted');
  assert.ok(r.minutes >= 1, 'reading time never rounds to zero');

  // The button and link text an app is made of is counted apart, so the word
  // row can carry a denominator instead of a bare number.
  const mixed = d._textRead(docWith(PROSE + '<button>Save</button> <a href="#">Open</a>'));
  assert.equal(mixed.chrome, 2, 'button and link words land in chrome');
  assert.equal(mixed.words, r.words, 'and are kept out of the body count');
  assert.match(mixed.visible, /Save Open/,
    'variant lookup keeps visible chrome even though prose figures exclude it');

  // The separator is the markup's, never the reader's. Two controls written
  // without a space between them render without one, and inventing one made
  // the lookup claim "Web Tools" on a page that says WebTools.
  const glued = d._textRead(docWith('<button>Save</button><a href="#">Open</a>'));
  assert.match(glued.visible, /SaveOpen/,
    'adjacent runs concatenate as rendered rather than gaining a space');

  const linked = d._textRead(docWith('<p>Review <a href="#">bill-section families</a> now.</p>'));
  assert.equal(linked.body, 'Review now.', 'linked text stays out of prose-only figures');
  assert.equal(linked.visible, 'Review bill-section families now.',
    'visible lookup text preserves inline order across a link');

  const linkOnly = d._textRead(docWith('<a href="#">bill-section families</a>'));
  assert.equal(linkOnly.body, '');
  assert.equal(linkOnly.visible, 'bill-section families',
    'a selected link is still a variant subject even when it is not prose');

  const hidden = d._textRead(docWith(`<p>Reader text.</p>
    <p hidden>hidden attribute</p><p aria-hidden="true">aria ghost</p>
    <p x-cloak>cloaked ghost</p><p style="display:none">inactive pane</p>`));
  assert.equal(hidden.visible, 'Reader text.',
    'variant lookup excludes hidden and inactive text the reader cannot see');
});

test('a block boundary ends a sentence; an inline element does not', async () => {
  const d = await mountFab();

  // The live failure this pins. A table's cells carry no terminal punctuation,
  // so joining every text run with a space ran the whole table together into
  // one pseudo-sentence, and "longest sentence" reported it. Seen on
  // docs/text-tools.md rendered through the data route.
  const table = d._textRead(docWith(
    `<table><tr><td>a path that resolves to a tracked file</td>
     <td>already cached per repo and ref</td></tr>
     <tr><td>a declared doc registry</td><td>whether it is living or measured</td></tr></table>`));
  assert.equal(table.longest, 8,
    'the longest cell, not every cell stitched together');
  assert.ok(table.sentences >= 4, `each cell counts once: ${table.sentences}`);

  // The other half, and the reason a newline between every run is not the fix:
  // an inline link or code span sits inside a sentence and must not break it.
  const inline = d._textRead(docWith(
    '<p>The loader contract lives in <code>docs/loader.md</code> and nothing else states it.</p>'));
  assert.equal(inline.sentences, 1, 'an inline element does not end a sentence');
  // 13, not 12: the word regex splits on / and . so a path counts as three
  // tokens. Left alone deliberately, since a path is about that much to read.
  assert.equal(inline.longest, 13);
  assert.match(inline.longestText, /^The loader contract lives in docs\/loader\.md and/,
    'the runs rejoin with a space, so the sentence reads as written');
});

test('the app gate reads words per run, which is the signal that separates', async () => {
  const d = await mountFab();
  const prose = d._textRead(docWith(PROSE));
  const app = d._textRead(docWith(APP));

  assert.ok(app.perRun < 6, `an app's text arrives as labels: ${app.perRun}`);
  assert.ok(prose.perRun >= 6, `prose arrives as sentences: ${prose.perRun}`);

  // The measurement that retired the first attempt. Chrome share put the most
  // document-like page in the estate at 2% and an app at 9%, inverting the
  // separation, so it must not be what the gate reads. A document with no
  // buttons at all has a chrome share of zero and is still a document.
  assert.equal(prose.chrome, 0);
  assert.ok(prose.perRun >= 6,
    'a zero chrome share must not be readable as evidence either way');
});

test('the app banner and the House rules block both switch at six words per run', async () => {
  // A fresh drawer per read: the gates are read once the pane first renders.
  const render = async (html) => {
    const d = await mountFab(), host = d.$root;
    d.open = true; d.activeTab = 'text';
    d.textStats = d._textRead(docWith(html));
    await tick(8);
    const divs = [...host.querySelectorAll('div')];
    const shown = (e) => e.style.display !== 'none';
    return {
      perRun: d.textStats.perRun,
      banner: [...host.querySelectorAll('span')].some((e) => e.textContent.includes('reads as an app')),
      rules: shown(divs.find((e) => e.getAttribute('x-show') === 'textStats.perRun >= 6')),
      withheld: shown(divs.find((e) => e.getAttribute('x-show') === 'textStats.perRun < 6')),
    };
  };

  // Four words a run: an app (under six) that is still well clear of zero.
  const app = await render('<div>' + Array.from({ length: 30 }, (_, i) => `<span>open the row ${i}</span>`).join('') + '</div>');
  assert.ok(app.perRun >= 3 && app.perRun < 6, `fixture is app-shaped: ${app.perRun}`);
  assert.deepEqual([app.banner, app.rules, app.withheld], [true, false, true],
    'under six: the banner, the withheld line, and no House rules');

  // Either side of the line: runs of five and six words, and of six alone.
  const under = await render('<p>one two three four five</p><p>one two three four five six</p>');
  assert.equal(under.perRun, 5.5);
  assert.deepEqual([under.banner, under.rules, under.withheld], [true, false, true], 'just under six is an app');
  const six = await render('<p>one two three four five six</p><p>one two three four five six</p>');
  assert.equal(six.perRun, 6);
  assert.deepEqual([six.banner, six.rules, six.withheld], [false, true, false], 'six is a document');

  const prose = await render(PROSE);
  assert.ok(prose.perRun >= 6);
  assert.deepEqual([prose.banner, prose.rules, prose.withheld], [false, true, false],
    'six or more: no banner, the House rules, and no withheld line');
});

test('the prose checks ignore what is not prose', async () => {
  const d = await mountFab();

  const dashes = d._textRead(docWith('<p>One thing—then another—then a third.</p>'));
  assert.equal(dashes.dashes, 2, 'the house rule is zero em dashes, so they are counted');

  // A path already inside a link is not a bare path; that is the whole rule.
  // A path in a code span is a citation, not a reference, and is left alone.
  const paths = d._textRead(docWith(
    `<p>See docs/text-tools.md for the design.</p>
     <p>See <a href="#">docs/loader.md</a> and <code>lib/kits/annotate.js</code>.</p>`));
  assert.equal(paths.barePaths, 1,
    'only the path outside a link and outside code counts');

  // Narrow on purpose: the check reports candidates, and a false positive here
  // is a finding nobody can act on.
  const noise = d._textRead(docWith('<p>Pick one and/or the other, in docs, at 3.5 percent.</p>'));
  assert.equal(noise.barePaths, 0, '"and/or", a bare folder, and a decimal are not paths');
});

test('the read scopes to a live selection, and falls back to the page', async () => {
  const d = await mountFab();
  const host = doc.createElement('article');
  host.innerHTML = '<p id="a">First sentence here about nothing at all.</p>' +
                   '<p id="b">Second paragraph, which the selection will not cover.</p>';
  doc.body.appendChild(host);

  assert.equal(d.textRoot().scope, 'page', 'no selection means the whole page');

  const sel = window.getSelection();
  const range = doc.createRange();
  range.selectNodeContents(doc.getElementById('a'));
  sel.removeAllRanges(); sel.addRange(range);

  const scoped = d.textRoot();
  assert.equal(scoped.scope, 'selection');
  assert.match(scoped.root.textContent, /First sentence/);
  assert.doesNotMatch(scoped.root.textContent, /Second paragraph/,
    'the selection is the subject, not a highlighted part of the page');

  // THE TAP THAT OPENS THE DRAWER DESTROYS THE SELECTION. Pressing anywhere
  // outside a selection collapses it, and the launcher is outside every
  // selection by construction, so without a snapshot taken at pointerdown the
  // scope could never fire once: the only route to the tab clears its subject.
  // Found by shooting it, not by reading it.
  d._grabSelection();
  sel.collapseToStart();
  assert.equal(d.textRoot().scope, 'selection',
    'the snapshot survives the tap that opened the drawer');
  assert.match(d.textRoot().root.textContent, /First sentence/);

  // A caret is not a selection, so a snapshot taken with nothing selected must
  // clear the old one rather than resurrecting a passage the reader left.
  d._grabSelection();
  assert.equal(d.textRoot().scope, 'page', 'a collapsed selection is a caret, not a subject');

  sel.removeAllRanges();
  host.remove();
});

test('named paths include code spans; bare paths do not', async () => {
  const d = await mountFab();
  const r = d._textRead(docWith(
    `<p>See docs/text-tools.md for the design.</p>
     <p>It loads <code>lib/kits/annotate.js</code> and <a href="#">docs/loader.md</a>.</p>`));

  // The two answers disagree about the same tokens on purpose: a path in a
  // code span is a citation, so it breaks no rule, but it is still a file this
  // page is about and Match should resolve it.
  assert.equal(r.barePaths, 1, 'only the unlinked, uncoded path breaks the rule');
  // Joined, not deep-compared: fab.js runs inside the jsdom realm, so the
  // arrays it returns have jsdom's Array prototype and assert/strict's
  // deepEqual compares prototypes before contents.
  assert.equal(d._unregistered(r.body, [], new Map()).map(o => o.path).join('|'),
    'docs/text-tools.md|lib/kits/annotate.js', 'what the prose names is looked up, sorted, a code span included');
});

// The registry stubs, as the CSV text each registry really holds, so the reader
// is exercised through its parser rather than around it. All five are CSV since
// 2026-08-18; the page catalog is keyed by `href` under a `pages/` prefix
// rather than by a full path, which is the one shape difference left.
const REG = {
  'docs/docs.csv':
    'path,subject,status\n' +
    'docs/loader.md,the loader contract,living\n' +
    'CLAUDE.md,the repo instructions,living\n',
  'docs/tests-authored.csv':
    'path,protects,kind\n' +
    'node/test/fab-text.test.mjs,the fifth tab,behavior\n',
  'docs/harness.csv': 'path,role,layer\n',
  'docs/portable.csv':
    'path,role,kind\n' +
    '.claude/skills/web-tools/SKILL.md,loads the conventions,skill\n',
  'pages/pages.csv':
    'href,title,note\n' +
    'shorter.html,Shorter,line up a shorter draft\n',
};

// Stub the two reads Match makes. `calls` records what was asked for, so a
// test can assert the tree was NOT read as easily as that it was.
function stubReads(d, { tree = null, treeThrows = null, drop = [] } = {}) {
  const calls = { registries: [], tree: 0 };
  d._regCache = {};
  window.GH = function () {
    this.get = async (p) => {
      calls.registries.push(p);
      if (drop.includes(p)) throw new Error('unreadable');
      if (!REG[p]) throw new Error('no such registry');
      return { text: REG[p] };
    };
  };
  window.EstateSearch = {
    tree: async () => {
      calls.tree++;
      if (treeThrows) throw new Error(treeThrows);
      return { paths: tree || [], truncated: false };
    },
  };
  return calls;
}

test('match looks up the registered set, and root-level files are reachable', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';
  d.textStats = d._textRead(docWith(
    '<p>The contract is in docs/loader.md, the instructions in CLAUDE.md, and the ' +
    'page is <code>pages/shorter.html</code>.</p>'));
  const calls = stubReads(d);
  await d.textMatchRun();
  assert.equal(d.textMatchState, 'done', d.textMatchError);

  assert.equal([...d.textMatch.hits].map(h => h.path).join('|'),
    'CLAUDE.md|docs/loader.md|pages/shorter.html',
    'the input is the registry, so a root-level file with no slash is found');

  // That is the whole point of the inversion. The regex lane requires a slash
  // to fire at all, so CLAUDE.md, README.md and package.json were unreachable
  // no matter how often the estate names them.
  const claude = d.textMatch.hits.find(h => h.path === 'CLAUDE.md');
  assert.equal(claude.what, 'the repo instructions');
  assert.equal(claude.tag, 'living');

  // A nested registry is read by the same reader, and carries a live address,
  // which is a better gloss for a page than any sentence about it.
  const page = d.textMatch.hits.find(h => h.path === 'pages/shorter.html');
  assert.equal(page.what, 'line up a shorter draft');
  assert.match(page.live, /github\.io\/web-tools\/pages\/shorter\.html$/);

  assert.equal(calls.tree, 0,
    'nothing unregistered was named, so the tree was never read');
});

test('the tree is read only for what the registry does not know', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';
  d.textStats = d._textRead(docWith(
    '<p>See docs/loader.md, lib/kits/annotate.js, and docs/gone-away.md.</p>'));
  const calls = stubReads(d, { tree: ['docs/loader.md', 'lib/kits/annotate.js'] });
  await d.textMatchRun();

  assert.equal([...d.textMatch.hits].map(h => h.path).join('|'), 'docs/loader.md');
  assert.equal(calls.tree, 1, 'one tree read, because two paths were unregistered');

  const other = [...d.textMatch.other];
  assert.equal(other.map(o => o.path).join('|'), 'docs/gone-away.md|lib/kits/annotate.js');
  assert.equal(other.find(o => o.path === 'lib/kits/annotate.js').exists, true,
    'a real file nothing has registered: a gap in the registries');
  assert.equal(other.find(o => o.path === 'docs/gone-away.md').exists, false,
    'a reference to nothing: the finding worth having');
});

test('the unregistered lane drops what it used to report as findings', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';
  d.textStats = d._textRead(docWith(
    `<p>Fetched from https://example.com/a/b.html and
     cdn.jsdelivr.net/npm/daisyui@5/themes.css, next to data/clip.mp3.</p>`));
  stubReads(d, { tree: [] });
  await d.textMatchRun();

  const paths = [...d.textMatch.other].map(o => o.path);
  assert.ok(!paths.some(p => p.endsWith('a/b.html')),
    'a URL path is not a repo path: the "//" before it is the tell');
  assert.ok(!paths.includes('5/themes.css'),
    'a CDN version tail is not a repo path either');
  assert.ok(paths.includes('data/clip.mp3'),
    'an extension with a digit is a real path and used to be invisible');

  // ONE token extractor, or the two numbers disagree about the same text. The
  // house-rule count and this lane briefly used different rules and the count
  // overstated: on a page carrying one CDN import, Bare paths read 6 where the
  // lane listed 2, and the extra was a URL tail.
  //
  // Asserted as an absolute, not as equality between the two. They are not
  // generally equal, since the house-rule count includes registered paths and
  // the lane by definition excludes them; equality here would hold only
  // because this fixture registers nothing, which is luck rather than a law.
  assert.equal(d.textStats.barePaths, 1,
    'the house-rule count sees the one real path and neither piece of URL noise');
});

test('a lookup respects name boundaries and claims the longest span', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';

  // docs/loader.md must not fire inside docs/loader.mdx.
  d.textStats = d._textRead(docWith('<p>Not docs/loader.mdx but something else.</p>'));
  stubReads(d, { tree: ['docs/loader.mdx'] });
  await d.textMatchRun();
  assert.equal([...d.textMatch.hits].length, 0,
    'an extension that continues the name is a different file');

  // A path at the end of a sentence is the common case and must still match.
  d.textStats = d._textRead(docWith('<p>It is stated in docs/loader.md.</p>'));
  stubReads(d, { tree: [] });
  await d.textMatchRun();
  assert.equal([...d.textMatch.hits].map(h => h.path).join('|'), 'docs/loader.md',
    'a trailing full stop does not hide a path');
});

test('a registry that will not read costs descriptions, not rows', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';
  d.textStats = d._textRead(docWith('<p>See docs/loader.md and CLAUDE.md.</p>'));
  stubReads(d, { drop: ['docs/docs.csv'] });
  await d.textMatchRun();

  assert.equal(d.textMatchState, 'done');
  assert.equal([...d.textMatch.hits].length, 0,
    'those two rows lived in the registry that failed, so they are simply not known');
  assert.equal([...d.textMatch.failed].join('|'), 'docs/docs.csv',
    'and the failure is reported, because an absent gloss and a broken registry ' +
    'used to render identically');
});

test('a tree failure degrades the answer rather than ending it', async () => {
  const d = await mountFab();
  d.repo = 'mehrlander/web-tools';
  d.textStats = d._textRead(docWith('<p>See docs/loader.md and lib/kits/annotate.js.</p>'));
  stubReads(d, { treeThrows: 'tree fetch failed' });
  await d.textMatchRun();

  assert.equal(d.textMatchState, 'done', 'the registered half still answered');
  assert.equal([...d.textMatch.hits].map(h => h.path).join('|'), 'docs/loader.md');
  assert.equal([...d.textMatch.other][0].exists, null,
    'unknown, not false: a failed check must not read as a missing file');
  assert.match(d.textMatchError, /not checked against the tree/);
});

test('match and retained variants run with the read, without another tap', async () => {
  const d = await mountFab();
  let matched = 0, revised = 0;
  d.textMatchRun = async function () { matched++; };
  d.textPriorRun = async function () { revised++; };
  d.textScan();
  assert.equal(matched, 1, 'opening the tab looks paths up; a button gate hid the answer ' +
    'behind a decision nobody had the information to make');
  assert.equal(revised, 1, 'the same read looks up retained variants without another gate');
});

const variantView = (id, from, to) => ({
  id,
  from: { passage_id: 'from-' + id, text: from },
  to: { passage_id: 'to-' + id, text: to },
  author: 'guarded editorial pass', purpose: 'qualify',
});

test('retained variants use the private home collection and match the exact text only', async () => {
  const d = await mountFab();
  const exact = variantView('exact', 'families', 'bill-section families');
  const second = variantView('again', 'families', 'the families');
  const answer = { selection: { text: 'families' }, exact: [exact, second],
    warnings: ['Retained variants are prior work on the same string, not recommendations for this selection.'] };
  let options = null, address = null;
  window.GH = function (o) { address = o; };
  window.TOKEN = 'stale-page-boot-token';
  window.ghAuth = { resolve: () => 'current-saved-token' };
  window.TextCollection = {
    load: async (_gh, o) => { options = o; return { variants: [exact, second] }; },
    lookup: (_index, text, o) => {
      assert.equal(text, 'families');
      assert.equal(o, undefined, 'exact is the only match made; nothing fuzzier is asked for');
      return answer;
    },
  };
  d.textStats = { body: '', visible: 'families' };
  d.textScope = 'selection';
  const problemCount = problems.length;
  await d.textPriorRun();
  await tick(2);

  assert.deepEqual(problems.slice(problemCount), [],
    'hidden Alpine bindings still evaluate');
  assert.equal(address.token, 'current-saved-token');
  assert.equal(address.repo, 'mehrlander/home');
  assert.equal(address.ref, undefined, 'no ref named: the read follows the selection');
  assert.equal(options.quiet, true, 'an optional background read cannot replace the host page');
  assert.equal(d.textPriorState, 'done');
  assert.equal(d.textPrior.selection.text, answer.selection.text);
  assert.equal(d.textPrior.exact[0].id, answer.exact[0].id);
  assert.equal(d.textPrior.exact[1].id, answer.exact[1].id);
  assert.equal(d.textPriorCount, 2);
  assert.equal([...d.textPriorBands].map(b => b.label).join('|'), 'Exact source text');
});

test('a later prior-revision scan wins when an earlier request settles last', async () => {
  const d = await mountFab();
  const waits = new Map();
  window.GH = function () {};
  window.TextCollection = {
    load: async () => ({}),
    lookup: (_index, text) => new Promise(resolve => waits.set(text, resolve)),
  };

  d.textStats = { body: 'first', visible: 'first' };
  const first = d.textPriorRun();
  await tick(2);
  d.textStats = { body: 'second', visible: 'second' };
  const second = d.textPriorRun();
  await tick(2);
  assert.ok(waits.has('first') && waits.has('second'), 'both lookups reached the adapter');

  const newer = { selection: { text: 'second' }, exact: [], contained: [], warnings: [] };
  waits.get('second')(newer);
  await second;
  waits.get('first')({ selection: { text: 'first' }, exact: [], contained: [], warnings: [] });
  await first;
  assert.equal(d.textPrior.selection.text, 'second', 'the stale completion did not repaint the pane');
  assert.equal(d.textPriorState, 'done');
});

test('a collection failure is isolated from the local text read', async () => {
  const d = await mountFab();
  const stats = { body: 'families', visible: 'families', words: 1 };
  window.GH = function () {};
  window.TextCollection = { load: async () => { throw new Error('catalog unavailable'); } };
  d.textStats = stats;
  await d.textPriorRun();
  assert.equal(d.textPriorState, 'error');
  assert.match(d.textPriorError, /catalog unavailable/);
  assert.equal(d.textStats.body, stats.body, 'a remote failure does not erase the local figures');
  assert.equal(d.textStats.words, stats.words);
});

test('a token change clears private collection state before the next account read', async (t) => {
  // gh-auth.js and the account control (repo.js) run here as on a page. jsdom
  // answers a reload with one recorded problem.
  let memo = 0, collection = 0;
  window.GH = fakeGH({ files: {}, answers: { '': { default_branch: 'main' }, pulls: [], commits: [] } }).GH;
  // gh-auth.js looks for the getter on the class itself.
  Object.defineProperty(window.GH.prototype, 'headers', Object.getOwnPropertyDescriptor(RealGH.prototype, 'headers'));
  t.mock.method(window.GH, 'memoClear', () => { memo++; });
  window.TextCollection = { clear() { collection++; } };
  runLib(window, 'lib/gh-auth.js');
  Alpine.store('browser', { branches: [], branchesLoading: false });
  const account = await mount(window, 'repo()');
  mounted.push(account);
  const reloads = () => problems.filter(([, m]) => /navigation to another Document/.test(String(m))).length;

  const d = await mountFab();
  d.activeTab = 'render';
  d.textPrior = { exact: [{ id: 'old-account' }], contained: [] };
  d.textPriorState = 'done';
  d.textPriorError = 'old error';
  const before = d._textPriorEpoch;
  // The shape GitHub gives a token: the account control turns away any other.
  const typed = 'ghp_' + 'n'.repeat(36);
  account.data.tokenInput = typed;
  await account.data.saveToken();
  await tick(1);
  assert.equal(window.TOKEN, typed, 'the app-wide credential follows the account control');
  assert.deepEqual([memo, collection], [1, 1], 'neither GitHub\'s remembered answers nor the collection cross the boundary');
  assert.equal(reloads(), 1, 'saving an account reloads every private-data component at once');
  assert.equal(d.textPrior, null);
  assert.equal(d.textPriorState, 'idle');
  assert.equal(d.textPriorError, '');
  assert.equal(d._textPriorEpoch, before + 1,
    'an old in-flight lookup can no longer repaint the drawer');
  await account.data.clearToken();
  assert.equal(window.TOKEN, '');
  assert.deepEqual([memo, collection, reloads()], [2, 2, 2], 'and signing out does the same');
});

test('the retained-variant pane is inspect-only and routes collection browsing to Text Lab', async () => {
  const d = await mountFab();
  d.textScan = () => {};
  d.open = true; d.setTab('text');
  d.textStats = d._textRead(docWith(PROSE));
  d.textPrior = { selection: { text: 'families' }, exact: [variantView('exact', 'families', 'bill-section families')],
    contained: [variantView('part', 'some families', 'a few families')], warnings: [] };
  d.textPriorState = 'done';
  const text = () => pane(d, 'text')?.textContent.replace(/\s+/g, ' ') || '';
  await until(() => /Exact source text/.test(text()), 'the retained variants');
  const rows = [...pane(d, 'text').querySelectorAll('article')];
  assert.equal(rows.length, 1, 'the exact match alone: containment is no match');
  assert.match(rows[0].textContent, /guarded editorial pass/, 'the pane names who wrote it');
  assert.equal(rows[0].querySelector('button, a, input, [role="button"]'), null, 'the drawer inspects variants but cannot apply them');
  assert.ok(text().indexOf('Retained variants') < text().indexOf('Body'), 'the block leads the Body figures');
  assert.doesNotMatch(text(), /historical patient|catalog source/, 'no provenance block: the collection records none');
  assert.ok(pane(d, 'text').querySelector('a[href$="text-lab.html?pane=variants"]'), 'browsing is Text Lab\'s');
});

test('an unreadable document is a null, not a throw', async () => {
  const d = await mountFab();
  assert.equal(d._textRead(null), null);
  assert.equal(d._textRead({}), null);

  // x-show hides an element and still evaluates it and all under it, so an
  // expression that reads the scan has to be behind x-if. Every tab is opened
  // on a page that gives no scan.
  const was = problems.length;
  d._textRead = () => null;
  d.open = true;
  for (const t of [...d.TABS]) { d.setTab(t.key); await until(() => pane(d, t.key), t.key + ' to open'); }
  assert.match(pane(d, 'text').textContent, /Nothing readable on this page/);
  assert.deepEqual(problems.slice(was), [], 'nothing reads the scan that is not there');
});
