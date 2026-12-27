// ONE HOME FOR EACH SMALL HELPER. Each entry names the helper, the file that
// keeps it, and the line a copy of it takes. A copy fails here, so a view that
// needs the helper calls it. Files excused on purpose carry their reason, and
// the list may only shrink: an excuse a file no longer needs fails too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { excusesHold, linesMatching, sources } from './one-home.mjs';
import { RealGH, runLib } from './bootstrap.mjs';

const VANILLA = 'lib/vanilla-bundle.js';
const PATHS = 'a path or a branch is matched as it is typed';
const HELPERS = [
  { call: 'window.mountTemplate(this)', home: VANILLA, shape: /nextTick\(.*isConnected\b.*initTree\(/,
    seen: ['this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });'], not: ['Alpine.initTree(slide);'],
    others: { 'lib/alpineComponents/sheet-modal.js': 'keeps the nodes its host wrote, which a template would replace' } },
  { call: "window.GH.job(name, cause, fn)", home: 'lib/gh-api.js', shape: /window\.__job \?/,
    seen: ['const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();'], not: ["return window.__job('Tending: findings', { cause }, () => this.read());"],
    others: { 'lib/kits/app-css-probe.js': 'a page loads it by a script tag, ahead of GH', 'lib/kits/look.js': 'the Lenovo\'s phone pages load it with no GH' } },
  { call: 'window.GH.ago(at) or GH.agoShort(at)', home: 'lib/gh-fetch.js', shape: /\.replace\([^)]*\bago\b|['"`] ?h ago['"`]|\/ 1440\) \+ 'd'/,
    seen: ["agoShort(iso){ return this.agoOf(iso).replace(' ago', '').replace('just now', 'now'); }", "if (m < 48 * 60) return Math.round(m / 60) + 'h ago';", "m < 2880 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd';"],
    others: { 'lib/ops/session-menu.js': 'a shortcut runs it with no page' } },
  { call: 'window.Traffic.fmtSpan(mins)', home: 'lib/kits/traffic.js', shape: /'h ?' \+ \(+\w+ % 60\b/,
    seen: ["return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm';", "h < 24 ? h + 'h' + (mins % 60 ? (mins % 60) + 'm' : '')"] },
  { call: 'window.Traffic.fmtCount(n)', home: 'lib/kits/traffic.js', shape: /\/ ?(1000|1e3)\)\.toFixed\(.*'k'/,
    seen: ["const short = n => n<1000 ? String(n) : (n/1000).toFixed(n<9950 ? 1 : 0)+'k';", "if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k';"],
    others: { 'lib/kits/doc-growth.js': 'a page loads it by a script tag', 'pages/naming-study.html': 'an axis\'s marks, on a log scale' } },
  { call: 'window.GH.sha256(data) or GH.gitSha(bytes)', home: 'lib/gh-api.js', shape: /subtle\b.*\.digest\(/,
    seen: ["const hash = await window.crypto.subtle.digest('SHA-256', bytes);"] },
  { call: 'window.RepoAddress.session(id)', home: 'lib/kits/repo-address.js', shape: /claude\.ai\/code\/(session_)?(['"`] ?\+|\$\{)|session\.html#id=(['"`] ?\+|\$\{|['"`];)/,
    seen: ["return id ? 'https://claude.ai/code/' + id : '';", "const PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';", '`${PAGES}session.html#id=${this.short}`'],
    others: { 'lib/ops/session-menu.js': 'a shortcut runs it with no page', 'lib/kits/look.js': 'the Lenovo\'s phone pages load it with no RepoAddress',
      'lib/kits/recent-renders.js': 'node/walkthrough-check.mjs runs it alone',
      'lib/kits/watch-feed.js': 'a path the floor panel opens in the app', 'lib/kits/inquiry-records.js': 'as watch-feed.js', 'lib/alpineComponents/floor-prompts.js': 'as watch-feed.js',
      'lib/alpineComponents/floor-questions.js': 'as watch-feed.js', 'lib/alpineComponents/floor-standing.js': 'as watch-feed.js' } },
  { call: 'markdownHtml.load() or window.loadAsset(url)', home: VANILLA, shape: /^(?!.*<(?:script|link)\b).*npm\/(?:marked|dompurify)[@/]|new Promise.*createElement\('script'\)/,
    seen: ["window.marked || script('https://cdn.jsdelivr.net/npm/marked/lib/marked.umd.js'),", "await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src;"],
    not: ['<script src="https://cdn.jsdelivr.net/combine/npm/marked/lib/marked.umd.js,npm/dompurify/dist/purify.min.js"></script>'],
    others: { 'lib/alpineComponents/viewer.js': 'a Word file needs DOMPurify alone' } },
  { call: 'markdownHtml.line(text)', home: VANILLA, shape: /\*\\\*\/g, '<(strong|b)\b/,
    seen: ["          .replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>')", ".replace(/\\*\\*([^*]+)\\*\\*/g, '<b>$1</b>');"],
    others: { 'lib/kits/inquiry-records.js': 'a record\'s links to its neighbors, and Markdown\'s escapes', 'lib/alpineComponents/floor-finds.js': 'bold alone, in the owner\'s own words',
      'pages/links.html': 'keeps a relative link', 'pages/naming-study.html': 'as links.html' } },
  { call: 'window.saveFile(data, name, type)', home: VANILLA, shape: /\ba\.download = |setAttribute\('download'|download: name \}/,
    seen: ['a.download = name;'], others: { 'lib/kits/swipe-deck.js': 'the Lenovo\'s phone pages load it with no bundle', 'lib/kits/io.js': 'a page outside the app loads it alone' } },
  { call: 'window.hasWords(q)(...texts)', home: VANILLA, shape: /(terms|words)\.every\(\(?\w+\)? => .*includes\(|\.toLowerCase\(\)\.includes\(q\)/,
    seen: ['return terms.every(t => hay.includes(t));', "(!q || [k.name, k.gloss].some(v => String(v || '').toLowerCase().includes(q)))"],
    others: { 'lib/alpineComponents/project-view.js': PATHS, 'lib/alpineComponents/map-attributes.js': PATHS, 'lib/alpineComponents/public-browse.js': PATHS,
      'lib/alpineComponents/stage.js': PATHS, 'lib/alpineComponents/ref-picker.js': PATHS, 'lib/alpineComponents/ref-switch.js': PATHS,
      'lib/alpineComponents/connections-map.js': 'reads its text once for every box and pair',
      'lib/alpineComponents/map-comments.js': 'a phrase in quotes counts as one word',
      'lib/kits/repo-sessions-cache.js': 'the sessions crawl runs it in Node',
      'pages/citations.html': 'one field, a chapter number', 'pages/wsl-sync/pension-dash.html': 'a page with no library',
      'pages/wsl-sync/pension-map.html': 'a page with no library' } },
  { call: 'window.GH.path(p)', home: 'lib/gh-api.js', shape: /split\('\/'\)\.map\((enc|encodeURIComponent)\)/,
    seen: ["'contents/' + path.split('/').map(encodeURIComponent).join('/')"],
    others: { 'lib/kits/repo-address.js': 'the same rule for a link, on a page with no GH', 'lib/kits/doc-authors.js': 'node/doc-authors-seed.mjs runs it with no GH' } },
  { call: 'window.GH.FRESH', home: 'lib/gh-api.js', shape: /FRESH\)? \|\| \{ ?cache/, seen: ["const FRESH = () => (window.GH && window.GH.FRESH) || { cache: 'no-store' };"] },
  { call: 'window.GH.token()', home: 'lib/gh-api.js', shape: /window\.TOKEN \|\| window\.ghAuth|includes\('🎟|TOKEN !== '🎟/,
    seen: ["const token = () => window.TOKEN || window.ghAuth?.resolve() || '';", "tokenOk(){ const t = window.TOKEN; return !!t && !String(t).includes('🎟'); },"],
    others: { 'lib/gh-auth.js': 'gives a client the saved one in its place', 'lib/kits/fab-text.js': 'the saved one first, since an account switch comes ahead of the page\'s',
      'app/index.html': 'the page that holds the text, asked before GH is in', 'pages/repo-atlas.html': 'as app/index.html',
      'pages/toss-render.html': 'reads the saved one before any library', 'lib/own-version.js': 'asked before any library', 'pages/demos/repo-drag.html': 'a page with no library', 'pages/scratch/toss-top-probe.html': 'as toss-render.html' } },
  { call: 'window.RepoAddress.branch(repo, branch, pr)', home: 'lib/kits/repo-address.js', shape: /pages\/branch\.html#gh=['"`$]/, seen: ["  const branchUrl = (b) => 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=' + b.slug"],
    others: { 'lib/kits/look.js': 'the Lenovo\'s phone pages load it with no RepoAddress', 'lib/kits/recent-renders.js': 'node/walkthrough-check.mjs runs it alone',
      'lib/kits/fab-links.js': 'a path the floor panel opens in the app', 'lib/alpineComponents/floor-matters.js': 'as fab-links.js' } },
  { call: 'window.AuthoredTip.tip(kind, o)', home: 'lib/kits/authored-tip.js', shape: /window\.AuthoredTip \?/, seen: ["authoredTip(kind, o){ return window.AuthoredTip ? window.AuthoredTip.tip(kind, o) : { lead: '' }; },"] },
  { call: '...window.RepoMark.estateMarks()', home: 'lib/kits/repo-mark.js', shape: /\bsatelliteParentOf\(repo\) ?\{/, seen: ['      satelliteParentOf(repo){'] },
  { call: "window.plural(n, 'file')", home: VANILLA, shape: /=== 1 \? (?:''|"") : ['"]e?s['"]|([\w$.\])]+) \+ (?:' ' \+ )?\(\1 === 1 \? /,
    seen: ["const n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');", "x-text=\"rows.length + (rows.length === 1 ? ' row' : ' rows')\"", '`${n} file${n === 1 ? \'\' : \'s\'}`'],
    not: ["label: n === 1 ? 'turn' : 'turns'"],
    others: { 'lib/gh-api.js': 'loads ahead of it', 'lib/gh-transfer.js': 'the branch crawl runs it in Node with no page',
      'lib/kits/content-index.js': 'as gh-transfer.js', 'lib/kits/repo-checks.js': 'as gh-transfer.js', 'lib/kits/recent-renders.js': 'node/walkthrough-check.mjs runs it alone',
      'lib/kits/traffic.js': 'node/render/scenarios and tests read it alone', 'lib/kits/table-stats.js': 'pages/pivot-concepts.html loads it by a script tag',
      'lib/kits/look.js': 'the Lenovo\'s phone pages load it with no bundle', 'pages/word-select.html': 'a page with no library',
      'lib/kits/annotate.js': 'words between the count and the noun', 'pages/cat-map.html': 'the count is spelled out',
      'lib/kits/estate-standing.js': 'draws the count and the noun apart', 'lib/alpineComponents/state-view.js': 'needs the noun alone' } },
];

for (const { call, home, shape, seen, not = [], others = {} } of HELPERS) {
  test('a copy of ' + call + ' fails', () => {
    const offenders = linesMatching((line) => shape.test(line) && !/^\s*(\/\/|\*)/.test(line));
    const excused = new Map([[home, 'the home'], ...Object.entries(others)]);
    assert.deepEqual(offenders(sources(excused)), [], 'call ' + call + ' (' + home + ') instead');
    excusesHold(excused, home, offenders, 'holds a copy of ' + call);
    for (const line of seen) assert.equal(offenders(['x.js'], () => line).length, 1, 'the shape a copy took: ' + line);
    for (const line of not) assert.equal(offenders(['x.js'], () => line).length, 0, 'no copy: ' + line);
  });
}

test('a checksum is the one node and git give', async () => {
  const text = 'caf\u00e9\n', bytes = new TextEncoder().encode(text);
  assert.equal(await RealGH.sha256(text), createHash('sha256').update(text).digest('hex'));
  assert.equal(await RealGH.sha256(bytes), await RealGH.sha256(text));
  assert.equal(await RealGH.gitSha(new TextEncoder().encode('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a', 'as `git hash-object` says');
});

test('a row is found by every word typed, in any of its texts, any order and either case', () => {
  const w = runLib({}, VANILLA), rows = [['Session search', 'pages/find.html'], ['Search', 'lib/a.js'], [null, undefined]];
  const found = (q) => rows.filter((r) => w.hasWords(q)(r[0], [r[1]])).length;
  assert.deepEqual(['', '  ', 'search', 'find SESSION', 'session  a.js', undefined].map(found), [3, 3, 2, 1, 0, 3]);
});

test('mountTemplate starts the markup on the next tick, out of sight until then, and not for an element gone by then', () => {
  const started = [], ticks = [], w = { Alpine: { initTree: (el) => started.push(el) } };
  runLib(w, VANILLA);
  const view = (isConnected) => ({ template: '<p></p>', $el: { isConnected, style: {} }, $nextTick: (f) => ticks.push(f) });
  const here = view(true), gone = view(true);
  let drawn = 0;
  w.mountTemplate(here, undefined, () => drawn++);
  w.mountTemplate(gone, '<b></b>', () => drawn++);
  assert.deepEqual([here.$el.innerHTML, gone.$el.innerHTML, started.length, here.$el.style.visibility], ['<p></p>', '<b></b>', 0, 'hidden']);
  gone.$el.isConnected = false;
  for (const f of ticks) f();
  assert.deepEqual([started, drawn, here.$el.style.visibility], [[here.$el], 1, '']);
});

test('the token a request may carry is the page\'s, else the saved one, and never the text a signed-out page holds', () => {
  const had = globalThis.window, ask = (TOKEN, saved) => { globalThis.window = { TOKEN, ghAuth: { resolve: () => saved } }; return RealGH.token(); };
  try {
    assert.deepEqual([ask('page', 'kept'), ask(undefined, 'kept'), ask('🎟️GitHubToken', 'kept'), ask('🎟️GitHubToken', ''), ask('', '')], ['page', 'kept', 'kept', '', '']);
    globalThis.window = {};
    assert.equal(RealGH.token(), '');
  } finally { globalThis.window = had; }
});

test('a line of Markdown is drawn with no library: four marks, a mark inside code left as written, and no other link', () => {
  const line = (text, o) => runLib({}, VANILLA).markdownHtml.line(text, o);
  assert.equal(line('**a** `lib/**/*.js` *b* <i>', { code: 'c' }), '<strong>a</strong> <code class="c">lib/**/*.js</code> <em>b</em> &lt;i&gt;');
  assert.equal(line('[x](https://a.b/?c=1&d) [y](javascript:z)', { a: 'l' }), '<a href="https://a.b/?c=1&amp;d" class="l" target="_blank" rel="noopener">x</a> [y](javascript:z)');
  assert.deepEqual([line(null), line('2 * 3 * 4')], ['', '2 * 3 * 4']);
});

test('io.js saves a file on a page that loads it alone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clicked = [], had = [globalThis.document, URL.createObjectURL], window = {};
  globalThis.document = { createElement: () => ({ click() { clicked.push([this.href, this.download]); } }) };
  URL.createObjectURL = (b) => 'blob:' + b.size;
  try { runLib(window, 'lib/kits/io.js'); window.io.save('abc', 'a.svg', 'image/svg+xml'); }
  finally { [globalThis.document, URL.createObjectURL] = had; }
  assert.deepEqual(clicked, [['blob:3', 'a.svg']]);
});

test('a script under node/ runs a browser file through loadKit in node/build/kit-shim.mjs', () => {
  const dir = path.join(repoRoot, 'node'), copies = (names, read) => names.filter((f) => /new Function\('window'/.test(read(f)));
  assert.deepEqual(copies(['a'], () => "new Function('window', src)(win);"), ['a'], 'the rule catches one');
  assert.deepEqual(copies(readdirSync(dir).filter((f) => f.endsWith('.mjs')), (f) => readFileSync(path.join(dir, f), 'utf8')), []);
});
