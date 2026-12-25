// ops.test.mjs — every op in lib/ops/ is a value a caller can evaluate, and
// session-menu.js answers correctly for each thing a clipboard can hold.
//
// The op runs on a phone inside a data: page that is coerced to text and never
// shown, so nothing about it can be inspected there. It is exercised here the
// way the phone runs it: the file's text is evaluated, the function is called
// with an input object, and a fake synchronous XMLHttpRequest stands in for
// the GitHub API.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot as root } from '../repo-root.mjs';

const OPS = path.join(root, 'lib', 'ops');
const files = readdirSync(OPS).filter(f => f.endsWith('.js'));

// Evaluate an op the way Run-Op does: the file is text, eval yields the value.
function load(name, { status = 200, body = {} } = {}) {
  const src = readFileSync(path.join(OPS, name), 'utf8');
  const sent = [];
  const ctx = vm.createContext({
    Date, JSON, Math, RegExp, Error, Array, String, Object, isFinite, sent,
    XMLHttpRequest: function () {
      this.open = (method, url, async) => sent.push({ method, url, async });
      this.setRequestHeader = (k, v) => sent.push([k, v]);
      this.send = () => { this.status = status; this.responseText = JSON.stringify(body); };
    },
  });
  const value = vm.runInContext(src, ctx);
  // A result crosses back out of the vm realm as JSON, which is the contract
  // anyway: an op's result must serialise, since the phone reads it as text.
  const fn = typeof value === 'function' ? (input) => JSON.parse(JSON.stringify(value(input))) : value;
  return { fn, value, sent };
}

test('every op evaluates to one function and reaches neither window nor document', () => {
  assert.ok(files.length > 0, 'lib/ops/ has at least one op');
  for (const f of files) {
    const { value } = load(f);
    assert.equal(typeof value, 'function', `${f} should evaluate to a function`);
    const src = readFileSync(path.join(OPS, f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /\b(?:window|document)\b/, `${f} must not reach the page`);
  }
});

// Styling is a presentation layer over the same words: undo both alphabets to
// assert on content. Sans-serif bold carries values inside a line; sans-serif
// bold italic carries the rule line's own words.
const plainText = (s) => Array.from(s).map(ch => {
  const c = ch.codePointAt(0);
  if (c >= 0x1D5D4 && c <= 0x1D5ED) return String.fromCharCode(65 + c - 0x1D5D4);
  if (c >= 0x1D5EE && c <= 0x1D607) return String.fromCharCode(97 + c - 0x1D5EE);
  if (c >= 0x1D7EC && c <= 0x1D7F5) return String.fromCharCode(48 + c - 0x1D7EC);
  if (c >= 0x1D656 && c <= 0x1D66F) return String.fromCharCode(97 + c - 0x1D656);
  return ch;
}).join('');
// The header as two comparable pieces: the first line's words, and the line
// under it. Nothing is trimmed off the front any more: the padding and the
// `- … -` marks are gone, and a test that trimmed them would not notice their
// return.
const header = (caption) => {
  const [bar, line = ''] = plainText(caption).split('\n');
  return { rule: bar, line };
};
const rowText = (l) => plainText(l).replace(/^[\u{1F33F}\u{1F558}] /u, '').replace(/ {2}/g, ' · ');

// ONE CLOCK for every row: read per call, two rows meant to tie land a
// millisecond apart whenever the runner is slow between two calls.
const NOW = Date.now();
const stamp = (minsAgo) => new Date(NOW - minsAgo * 60000).toISOString();
// The payload's entry shape, which is the whole thing the phone reads:
// [id, last active, one plain line of the ask, claude.ai session id, branch].
// `branch` stays the fourth ARGUMENT while moving to the fifth FIELD, so every
// call site that predates the session id reads unchanged.
const entry = (id, minsAgo, ask, branch = '', sid = '') =>
  [id, stamp(minsAgo), ask, sid, branch];
const index = ({ recent = [], branches = {}, minsOld = 5 } = {}) =>
  ({ generatedAt: stamp(minsOld), recent, branches });

test('session-menu reads the purpose-built index once, synchronously, raw, with the token as given', () => {
  const { fn, sent } = load('session-menu.js', { body: index() });
  fn({ input: 'claude/x-aa11bb', token: 'ghp_x' });
  const open = sent.find(s => s.method);
  assert.equal(open.async, false, 'an async read returns after the coercion has captured the page');
  // NOT state/sessions.json, which is 1.16 MB and holds a session's every tool
  // call. This file exists so the phone reads 46 KB and looks a branch up.
  assert.match(open.url, /web-tools-private\/contents\/state\/session-menu\.json\?ref=main$/);
  assert.deepEqual(sent.find(s => s[0] === 'Authorization'), ['Authorization', 'Bearer ghp_x']);
  assert.deepEqual(sent.find(s => s[0] === 'Accept'), ['Accept', 'application/vnd.github.raw']);
  assert.equal(sent.filter(s => s.method).length, 1, 'no probe on the happy path');
});

test('session-menu: the clipboard shapes that carry a branch all reduce to it', () => {
  const want = 'claude/double-tap-read-aloud-shortcut-wb6uh9';
  const body = index({ branches: { [want]: entry('aaaaaaaa', 30, 'On the branch') } });
  for (const clip of [
    want, 'origin/' + want, 'refs/heads/' + want, '  ' + want + '\n',
    'https://github.com/mehrlander/web-tools/tree/' + want,
    'https://github.com/mehrlander/web-tools/compare/' + want + '?expand=1',
    'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@' + want,
    want + '\nsecond line of a caption',
  ]) {
    const r = load('session-menu.js', { body }).fn({ input: clip, token: 't' });
    assert.equal(r.state, 'on-branch', JSON.stringify(clip));
    assert.equal(r.branch, want, JSON.stringify(clip));
  }
});

test('session-menu: a plain URL is not a branch', () => {
  // The 2026-09-08 defect: the guard was "has a slash, has no whitespace",
  // which every http address passes, so pasting any page produced a header
  // asserting a branch that never existed, 54 characters of it.
  const body = index({ recent: [entry('bbbbbbbb', 10, 'Something else')] });
  for (const clip of [
    'https://mehrlander.github.io/web-tools/pages/index.html',
    'http://example.com/a/b',
    'github.com/mehrlander/web-tools',
    'mehrlander.github.io/web-tools/pages/session.html',
  ]) {
    const r = load('session-menu.js', { body }).fn({ input: clip, token: 't' });
    assert.equal(r.branch, '', JSON.stringify(clip));
    assert.equal(r.state, 'no-branch', JSON.stringify(clip));
  }
});

test('session-menu: a claude.ai session link leads with that session, matched or not', () => {
  // THE 2026-10-02 GAP. `branchOf` rejects every address that carries no branch,
  // so a copied session link read "no branch on clipboard" over a menu that did
  // not offer the session just copied. The link carries its own id, so the first
  // row needs nothing from the index; the index adds only the branch and the age.
  const sid = 'session_01GCFVknxwMhQrn5zYTMuSuf';
  const link = 'https://claude.ai/code/' + sid;
  const body = index({
    branches: { 'claude/backtap-url-4vkhtc': entry('aaaaaaaa', 30, 'Ask', '', sid) },
    recent: [entry('bbbbbbbb', 50, 'A session with no branch', '', 'session_01NoBranch')] });
  const run = (input, opts = { body }) => load('session-menu.js', opts).fn({ input, token: 't' });

  for (const clip of [link, link + '?x=1', 'claude.ai/code/' + sid, sid, '  ' + link + '\nsecond line']) {
    const r = run(clip);
    assert.equal(r.state, 'on-session', JSON.stringify(clip));
    assert.equal(r.branch, 'claude/backtap-url-4vkhtc', JSON.stringify(clip));
    assert.equal(r.id, 'aaaaaaaa', JSON.stringify(clip));
  }
  const on = run(link);
  assert.deepEqual(header(on.caption), { rule: '🌿 session recognized', line: 'backtap-url · 30m' });
  assert.deepEqual(on.menu.map(plainText),
    ['🌿 Open on claude.ai', '🌿 Session brief', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.equal(on.urls[on.menu[0]], link);
  assert.equal(on.urls[on.menu[1]], 'https://mehrlander.github.io/web-tools/pages/session.html#id=aaaaaaaa');

  // Only in `recent`: a session that did no branch work is named by its ask.
  const bare = run('https://claude.ai/code/session_01NoBranch');
  assert.equal(bare.state, 'on-session');
  assert.deepEqual(header(bare.caption), { rule: '🌿 session recognized', line: 'A session with no branch · 50m' });
  assert.equal(bare.urls[bare.menu[0]], 'https://claude.ai/code/session_01NoBranch');

  // Not in the index yet: the row still opens the session, and the header shows
  // the id it read beside the index's age, which is what tells "no such session"
  // from "the crawl has not run since this one started".
  const fresh = run('https://claude.ai/code/session_01BrandNewSessionXYZ');
  assert.equal(fresh.state, 'session-link');
  assert.deepEqual(header(fresh.caption),
    { rule: '🌿 session link, not in index', line: 'session_01Bran… · index 5m old' });
  assert.deepEqual(fresh.menu.map(plainText),
    ['🌿 Open on claude.ai', '⌨️ Claude Code', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.equal(fresh.urls[fresh.menu[0]], 'https://claude.ai/code/session_01BrandNewSessionXYZ');

  // An unreachable index keeps the session row, because the link supplied the id.
  const down = run(link, { status: 401 });
  assert.equal(down.state, 'error');
  assert.deepEqual(down.menu.map(plainText),
    ['🌿 Open on claude.ai', '⌨️ Claude Code', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.equal(down.urls[down.menu[0]], link);

  // A claude.ai address that names no session is still not one, and neither is
  // an id mentioned mid-sentence.
  for (const clip of ['https://claude.ai/code', 'https://claude.ai/code/artifact/abc', 'see session_01X later'])
    assert.equal(run(clip).state, 'no-branch', clip);
});

test('session-menu: the header names the case in words and the line under it carries the evidence', () => {
  const want = 'claude/x-aa11bb';
  const found = index({ branches: { [want]: entry('aaaaaaaa', 30, 'Ask') } });
  const empty = index({ recent: [entry('bbbbbbbb', 90, 'Ask')] });
  const run = (body, input) => header(load('session-menu.js', { body }).fn({ input, token: 't' }).caption);

  assert.deepEqual(run(found, want), { rule: '🌿 branch recognized', line: 'x · 30m' });
  assert.doesNotMatch(run(found, want).rule, /^\s|^-/, 'no leading padding and no rule marks');
  // A branch with no row says so, and stamps the index's age at every age: there
  // the age is the difference between "no such session" and "the crawl has not
  // run since this one started", and nothing else distinguishes them.
  assert.deepEqual(run(empty, want), { rule: '🌿 branch, no session yet', line: 'x · index 5m old' });
  // No branch shows what WAS read, so the verdict is checkable rather than
  // merely asserted.
  assert.deepEqual(run(empty, 'just some prose'), { rule: '📋 no branch on clipboard', line: '“just some prose”' });
  assert.deepEqual(run(empty, '   '), { rule: '📋 clipboard is empty', line: '' });
});

test('session-menu: a matched branch stamps the index age only past six hours', () => {
  const want = 'claude/x-aa11bb';
  const at = (minsOld) => index({ branches: { [want]: entry('aaaaaaaa', 30, 'Ask') }, minsOld });
  assert.equal(header(load('session-menu.js', { body: at(180) }).fn({ input: want, token: 't' }).caption).line, 'x · 30m');
  assert.equal(header(load('session-menu.js', { body: at(16 * 60) }).fn({ input: want, token: 't' }).caption).line,
    'x · 30m · index 16h old');
});

test('session-menu: a session row is named by its branch, not by a clipped ask', () => {
  // THE 2026-09-08 PHONE READING. Ten rows reading "2h" over 56 characters of a
  // dictated opening sentence are ten rows a reader cannot tell apart. The slug
  // is the same ask already reduced to a topic by whoever named the branch, and
  // short enough to survive a phone row whole.
  const want = 'claude/activity-tooltip-full-history-8vhmzr';
  const body = index({
    branches: { [want]: entry('aaaaaaaa', 600, 'In the web tools activity view we have a tooltip panel …') },
    recent: [entry('bbbbbbbb', 30, 'On iphone you can run a bookmarklet but also a shortcut …',
                   'claude/bookmarklets-shortcuts-iphone-safari-rjakex'),
             entry('cccccccc', 45, 'A session that did no branch work at all')],
  });
  const r = load('session-menu.js', { body }).fn({ input: want, token: 't' });
  assert.deepEqual(r.rows.map(rowText), [
    '10h · activity-tooltip-full-history',
    '30m · bookmarklets-shortcuts-iphone-safari',
    // No branch, so the ask is the fallback rather than an empty row.
    '45m · A session that did no branch work at all',
  ]);
  assert.match(r.rows[0], /^\u{1F33F} /u, 'the clipboard branch row carries the branch glyph');
  assert.match(r.rows[1], /^\u{1F558} /u, 'a recent row carries the recent glyph');
  for (const l of r.rows) assert.match(r.urls[l], /session\.html#id=[0-9a-f]{8}$/);
});

test('session-menu: `menu` is three named destinations and the two verbs, in every state', () => {
  // The back tap draws this, and the header has already answered the question
  // the tap asked, so the rows only carry what to DO about it. The first build
  // put the session list here and the phone showed what that is: ten rows that
  // told each other apart by nothing. What that reading forbids is a LIST, so
  // the count is what is held here, not the number three for its own sake.
  const want = 'claude/x-aa11bb';
  const found = index({
    branches: { [want]: entry('aaaaaaaa', 30, 'Ask', '', 'session_01abcDEF'),
                'claude/older-cc33dd': entry('cccccccc', 40, 'Ask') },
    recent: Array.from({ length: 16 }, (_, i) => entry(String(i).padStart(8, '0'), i, 'Ask')) });
  const run = (input) => load('session-menu.js', { body: found }).fn({ input, token: 't' });

  // THE CONVERSATION LEADS. The index carries the claude.ai id, so the first
  // row is the session itself rather than the Web Tools page about it.
  const on = run(want);
  assert.deepEqual(on.menu.map(plainText),
    ['🌿 Open on claude.ai', '🌿 Session brief', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.equal(on.urls[on.menu[0]], 'https://claude.ai/code/session_01abcDEF');
  assert.equal(on.urls[on.menu[1]], 'https://mehrlander.github.io/web-tools/pages/session.html#id=aaaaaaaa');

  // A ROW IS NEVER PROMISED FOR AN ADDRESS THE INDEX DOES NOT HAVE. 13 of the
  // 381 branches on file predate the field, and a bare `claude.ai/code/` row
  // would open the wrong thing rather than fail visibly.
  const old = run('claude/older-cc33dd');
  assert.deepEqual(old.menu.map(plainText),
    ['🌿 Session brief', '🕘 All sessions', 'Show-Loop', 'Out']);
  for (const l of old.menu) assert.doesNotMatch(old.urls[l] || '', /claude\.ai\/code\/$/);

  // A BRANCH WITH NO ROW STILL GETS ONE, and this is the arm that matters most:
  // session.html's `#branch=` walks the store and reaches no cache, so it
  // answers for exactly the session this index cannot see yet.
  const missing = run('claude/brand-new-work-zz99yy');
  assert.deepEqual(missing.menu.map(plainText),
    ['🌿 Look it up', '⌨️ Claude Code', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.equal(missing.urls[missing.menu[0]],
    'https://mehrlander.github.io/web-tools/pages/session.html#branch=claude/brand-new-work-zz99yy');

  // ANOTHER ASSISTANT'S BRANCH IS NOT A CLAUDE SESSION RUNNING LATE, so it gets
  // no "Look it up": walking this store for it would always come back empty.
  const codex = run('codex/map-data-census');
  assert.equal(codex.state, 'other-agent');
  // WHOLE, not through short(). That helper strips a trailing six-character
  // segment, which is the harness suffix on a `claude/` branch and a word on
  // anyone else's: this name came back as `codex/map-data` against the live
  // store before the caption stopped calling it.
  assert.deepEqual(header(codex.caption),
    { rule: '🌿 another assistant’s branch', line: 'codex/map-data-census' });
  assert.deepEqual(codex.menu.map(plainText),
    ['⌨️ Claude Code', '💬 Claude chat', '🕘 All sessions', 'Show-Loop', 'Out']);
  // The test is on the OTHERS and never on `claude/`: 2 of 381 branches on file
  // are `agent/` and both carry real sessions, so a `claude/` test would call
  // two live sessions foreign.
  assert.equal(run('agent/abs-guide-refinement').state, 'no-session');

  // Nothing to open, so the two plain destinations are the whole menu. This is
  // the state that used to draw one row, and it is the one where a back tap is
  // least likely to want a session list.
  for (const input of ['some prose', '']) {
    assert.deepEqual(run(input).menu.map(plainText),
      ['⌨️ Claude Code', '💬 Claude chat', '🕘 All sessions', 'Show-Loop', 'Out'], input || '(empty)');
    assert.equal(run(input).urls['💬 Claude chat'], 'https://claude.ai/new');
  }
  // The list did not go away, it moved to where a list is worth reading.
  assert.equal(on.rows.length, 12, '`rows` still carries the list, for Claude-Session');
});

test('session-menu: every menu row opens a page except the verbs, which are shortcut names', () => {
  // Choose-Claude runs a row it cannot find in `urls` by name, and that arm is
  // what this chain's dispatch exercises. A `shortcuts://` row would also work
  // (12 of 613 corpus workflows open one), so this holds a preference rather
  // than a prohibition: it keeps the two kinds of row distinguishable, which is
  // what the chain's space test relies on to tell a missed lookup from a verb.
  const body = index({ branches: { 'claude/x-aa11bb': entry('aaaaaaaa', 30, 'Ask') } });
  const r = load('session-menu.js', { body }).fn({ input: 'claude/x-aa11bb', token: 't' });
  for (const row of r.menu) {
    const url = r.urls[row];
    if (url === undefined) assert.match(row, /^[A-Z][A-Za-z-]*$/, `a nameless row must be a shortcut name: ${row}`);
    else assert.match(url, /^https:\/\//, `a menu row opens https, never a scheme nothing has measured: ${url}`);
  }
  assert.deepEqual(r.menu.slice(-2), ['Show-Loop', 'Out']);
});

test('session-menu: no token is an ERROR result, and the index is never read without one', () => {
  const { fn, sent } = load('session-menu.js');
  const r = fn({ input: 'claude/x-aa11bb' });
  assert.equal(r.state, 'error');
  assert.equal(r.error, 'ERROR no token reached the op at start');
  assert.deepEqual(r.rows, []);
  assert.equal(sent.filter(s => s.method && /session-menu\.json/.test(s.url)).length, 1,
    'only the probe touches the index address, once, with the token alone');
  assert.deepEqual(Object.keys(r.probe), ['zen plain', 'zen auth', 'index auth only']);
});

test('session-menu: a failed read keeps the header shape, names the status and stage, and still draws a menu', () => {
  const { fn } = load('session-menu.js', { status: 401 });
  const r = fn({ input: 'claude/x-aa11bb', token: 't' });
  const h = header(r.caption);
  assert.equal(h.rule, '⚠️ sessions unreachable');
  assert.equal(h.line, 'ERROR HTTP 401 reading state/session-menu.json at status 401');
  // Claude-Session tests the caption for the word ERROR and shows the text
  // rather than drawing a menu, so the word has to survive the header.
  assert.match(r.caption, /ERROR/);
  assert.equal(r.error, h.line);
  // BOTH PAGE ROWS SURVIVE AN UNREACHABLE INDEX, and neither is a leftover.
  // `#branch=` walks the store itself and reaches no cache, so it is precisely
  // the route that still answers when this file is the thing that failed; the
  // estate view is what rebuilds the file. A menu of two verbs would have
  // dropped the only two rows worth tapping.
  assert.deepEqual(r.menu.map(plainText),
    ['🌿 Look it up', '⌨️ Claude Code', '🕘 All sessions', 'Show-Loop', 'Out']);
  assert.match(r.urls[r.menu[0]], /session\.html#branch=claude\/x-aa11bb$/);
  // claude.ai needs nothing from this index, so the plain destination is the
  // one row an unreachable index cannot take away.
  assert.equal(r.urls[r.menu[1]], 'https://claude.ai/code');
  assert.match(r.urls[r.menu[2]], /\/app\/\?view=sessions$/);
  assert.deepEqual(Object.keys(r.probe), ['zen plain', 'zen auth', 'index auth only']);
});

test('session-menu: the header never pads, because a space is not a column', () => {
  // THE 2026-09-08 PHONE READING. iOS draws this prompt in a proportional font,
  // so leading spaces move a line by an amount no character count predicts: the
  // first line landed indented past centre while the line under it sat flush
  // left. Left-aligned is also robust rather than merely corrected, since an
  // unpadded line reads correctly whether the host centres the prompt or not.
  const body = index({ branches: { 'claude/x-aa11bb': entry('aaaaaaaa', 30, 'Ask') } });
  for (const input of ['', 'claude/x-aa11bb', 'claude/gone-zz99yy', 'some prose'])
    for (const line of load('session-menu.js', { body }).fn({ input, token: 't' }).caption.split('\n'))
      assert.doesNotMatch(line, /^\s/, `padded: ${JSON.stringify(line)}`);
  // The words still carry the register Describe-Input sets a clipboard caption
  // in: sans-serif bold italic, lowercased, behind a glyph.
  const bar = load('session-menu.js', { body }).fn({ input: '', token: 't' }).caption.split('\n')[0];
  assert.match(bar, /^\u{1F4CB} [\u{1D656}-\u{1D66F} ]+$/u);
});

// ── A copied reply ───────────────────────────────────────────────────────────
//
// The op reads two files for a reply, the menu index and state/reply-prints.json,
// so the network here answers each address on its own. The prints file is
// BUILT BY THE KIT (kits/session-index.js), never written by hand: the op
// repeats the kit's words and runs because an op loads nothing, and these tests
// are where a drift between the two copies fails.

const { default: GH } = await import(path.join(root, 'lib/gh-api.js'));
const kit = { GH };
new Function('window', readFileSync(path.join(root, 'lib/kits/session-index.js'), 'utf8'))(kit);
const X = kit.SessionIndex;

function loadRoutes(routes) {
  const src = readFileSync(path.join(OPS, 'session-menu.js'), 'utf8');
  const sent = [];
  const ctx = vm.createContext({
    Date, JSON, Math, RegExp, Error, Array, String, Object, isFinite, sent, atob,
    XMLHttpRequest: function () {
      this.open = (method, url, async) => { this.url = url; sent.push({ method, url, async }); };
      this.setRequestHeader = (k, v) => { (this.h = this.h || {})[k] = v; sent.push([k, v]); };
      this.send = () => {
        const hit = Object.entries(routes).find(([k]) => this.url.includes(k));
        // `authStatus` answers a request carrying a token, `status` any other.
        this.status = hit ? (this.h && this.h.Authorization && hit[1].authStatus) || hit[1].status || 200 : 404;
        this.responseText = JSON.stringify(hit ? hit[1].body : {});
      };
    },
  });
  const value = vm.runInContext(src, ctx);
  return { fn: (input) => JSON.parse(JSON.stringify(value(input))), sent };
}

// Sessions that write like sessions: sentences drawn from one shared English
// vocabulary, so their words overlap and only their order tells them apart,
// and one line of boilerplate that every session writes.
const VOCAB = ('the a to of and in that it is for on with as this was but be are at from or by '
  + 'page file branch merge test commit check index phone menu reply session crawl build record store '
  + 'link copy clipboard shortcut runs window print hash words match first last short long recent '
  + 'older newer read write change pass fail green red open close draft ready review note list view '
  + 'table header caption state token install replace tap screen device sample measure count size').split(' ');
function sessionText(seed) {
  let x = seed * 2654435761 >>> 0;
  const rnd = () => (x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x6D2B79F5) >>> 0) / 4294967296;
  const sentence = (n) => { const w = Array.from({ length: n }, () => VOCAB[Math.floor(rnd() * VOCAB.length)]);
    return w[0][0].toUpperCase() + w[0].slice(1) + ' ' + w.slice(1).join(' ') + '.'; };
  return Array.from({ length: 8 }, () =>
    Array.from({ length: 3 }, () => sentence(8 + Math.floor(rnd() * 10))).join(' ')
    + '\n\n' + Array.from({ length: 2 }, () => sentence(10)).join(' ')
    + '\n\nCommitting the merge and pushing it now.');
}
const IDS = Array.from({ length: 6 }, (_, i) => 'a000000' + i);   // newest first
const SAID = Object.fromEntries(IDS.map((id, i) => [id, sessionText(i + 1)]));
const PRINTS_DOC = X.buildPrints(IDS, Object.fromEntries(IDS.map(id =>
  [id, X.printsOf({ replies: SAID[id].map(text => ({ text })) })])));
const MENU = index({ recent: IDS.map((id, i) => entry(id, 10 + i * 60, 'Ask ' + i, 'claude/topic-' + i + '-ab12cd', 'session_01' + id)) });
const b64 = (s) => 'b64:' + Buffer.from(s, 'utf8').toString('base64');
const reply = (input, routes = { 'session-menu.json': { body: MENU }, 'reply-prints.json': { body: PRINTS_DOC } }) =>
  loadRoutes(routes).fn({ input, token: 't' });
const PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';

test('session-menu: a whole copied reply leads with its session\'s page, landing on the reply', () => {
  const r = reply(b64(SAID.a0000003[2]));
  assert.equal(r.state, 'on-reply');
  assert.equal(r.id, 'a0000003');
  const h = header(r.caption);
  assert.equal(h.rule, '🌿 reply recognized');
  assert.match(h.line, /^topic-3 · \d+h · (\d+) of \1 words$/, h.line);
  assert.deepEqual(r.menu.map(plainText), ['🌿 Session brief', '🌿 Open on claude.ai', '🕘 All sessions', 'Speak-Text', 'Show-Loop', 'Out']);
  assert.match(r.urls[r.menu[0]], new RegExp('^' + PAGE.replace(/[.?]/g, '\\$&') + 'a0000003&find=[^&]+$'));
  assert.equal(r.urls[r.menu[1]], 'https://claude.ai/code/session_01a0000003');
});

test('session-menu: a selection inside unrelated words, and a first line alone, still find the reply', () => {
  const words = SAID.a0000004[5].split(/\s+/);
  const picked = words.slice(5, 25).join(' ');
  const r = reply(b64('Here is the part I meant:\n' + picked + '\nand what do you think of it, honestly'));
  assert.equal(r.id, 'a0000004');
  assert.equal(r.state, 'on-reply');
  // What Choose-Claude sent before it passed the whole clipboard: the raw
  // first line, which Run-Op cuts the rest from.
  const first = SAID.a0000001[0].split('\n')[0];
  assert.equal(reply(first).id, 'a0000001');
});

test('session-menu: a first line that only looks like a branch still lets the reply under it be found', () => {
  // A rendered copy of a reply opening on a file link starts with a lone path,
  // which reads as a branch. No session has that branch, so the rest is tried.
  const r = reply(b64('app/index.html\n\n' + SAID.a0000002[4]));
  assert.equal(r.state, 'on-reply');
  assert.equal(r.id, 'a0000002');
  // A known branch keeps its reading, and an unknown one over a short caption
  // stays the branch it names.
  const known = loadRoutes({ 'session-menu.json': { body: index({ branches: { 'claude/x-aa11bb': entry('aaaaaaaa', 30, 'Ask') } }) } })
    .fn({ input: b64('claude/x-aa11bb\n' + SAID.a0000002[4]), token: 't' });
  assert.equal(known.state, 'on-branch');
  assert.equal(reply(b64('claude/new-thing-zz99yy\nsecond line')).state, 'no-session');
});

test('session-menu: a reply ending on its 💬 caption names its session without the prints file', () => {
  const routes = { 'session-menu.json': { body: MENU }, 'reply-prints.json': { body: PRINTS_DOC } };
  const copied = (caption) => SAID.a0000005[0] + '\n\n' + caption + '\n\n🟢 **Ready to continue:** more.';
  // The session detail caption, then the form replies carried before it.
  for (const caption of ['💬[22](' + PAGE + 'a0000002) · 816𝗄 · 11/14 10:14𝖺𝗆 · 1𝖽2𝗁 · [✍️1](https://mehrlander.github.io/web-tools/app/?view=calls&tab=docs&session=a0000002&call=a0000002-guide-words)',
                         '💬 [session](' + PAGE + 'a0000002)']) {
    const { fn, sent } = loadRoutes(routes);
    const r = fn({ input: b64(copied(caption)), token: 't' });
    assert.equal(r.id, 'a0000002', 'the link, not the words, which are another session\'s: ' + caption);
    assert.match(header(r.caption).line, /its 💬 link$/);
    assert.ok(!sent.some(s => s.method && /reply-prints/.test(s.url)));
  }
  // A pull request cited with its session record is another session's link.
  const cited = loadRoutes(routes).fn({ input: b64(copied('[💬](' + PAGE + 'a0000002)')), token: 't' });
  assert.doesNotMatch(header(cited.caption).line, /its 💬 link$/);
});

test('session-menu: a copy no recent session wrote says so, with the index age, and draws the plain menu', () => {
  const r = reply(b64('Nothing in this sentence was ever written by any of the sessions on file today.'));
  assert.equal(r.state, 'no-reply');
  const h = header(r.caption);
  assert.equal(h.rule, '📋 reply not in recent sessions');
  assert.match(h.line, /^“Nothing in this sentence.*” · index \d+m old$/);
  assert.deepEqual(r.menu.map(plainText), ['⌨️ Claude Code', '💬 Claude chat', '🕘 All sessions', 'Speak-Text', 'Show-Loop', 'Out']);
});

test('session-menu: an unreadable prints file is named in the header, and the menu still draws', () => {
  const r = reply(b64(SAID.a0000003[2]), { 'session-menu.json': { body: MENU } });
  assert.equal(r.state, 'reply-error');
  assert.deepEqual(header(r.caption), { rule: '⚠️ reply prints unreadable', line: 'HTTP 404 reading state/reply-prints.json' });
  assert.equal(r.menu.length, 6);
});

test('session-menu: prose gets a Speak-Text row, run by name on the clipboard; a branch does not', () => {
  // Choose-Claude runs a row missing from `urls` by name with the clipboard as
  // input, so this row reads the copied text aloud with no install.
  const r = reply(b64('Nothing in this sentence was ever written by any of the sessions on file today.'));
  assert.equal(r.urls['Speak-Text'], undefined, 'a shortcut name, not a page');
  assert.deepEqual(r.menu.slice(-3), ['Speak-Text', 'Show-Loop', 'Out']);
  for (const input of ['claude/x-aa11bb', 'https://claude.ai/code/session_01abcdefghijklmnopqrstuv', 'some prose', '']) {
    assert.ok(!reply(input).menu.includes('Speak-Text'), input || '(empty)');
  }
});

test('session-menu: a copied run link is a row under the session rows, never ahead of them', () => {
  // Run-BackTap used to offer the link before this menu ran, so a copied reply
  // that handed over an install link never reached its session (2026-10-28).
  const FWD = 'https://mehrlander.github.io/web-tools/pages/shortcut-run.html#';
  const link = 'shortcuts://run-shortcut?name=Library-Paste&input=text&text=Choose-Claude%0Ahttps%3A%2F%2Fexample.org%2Fp.json%0A1251536';
  const other = 'shortcuts://run-shortcut?name=Dump-Named&input=text&text=Speak-Text';
  // A Markdown copy: the forwarder link in parentheses, an earlier link first.
  const text = SAID.a0000003[2] + '\n\n[📲 Dump-Named](' + FWD + other + ') and then\n[📲 Library-Paste](' + FWD + link + ')';
  const r = reply(b64(text));
  assert.equal(r.id, 'a0000003', 'the session is still found');
  const row = '▶️ Library-Paste · Choose-Claude';
  assert.equal(r.urls[row], FWD + link, 'the last link, with the Markdown parenthesis left off');
  assert.ok(r.menu.indexOf(row) > r.menu.indexOf('🌿 Open on claude.ai'), 'session rows lead');
  assert.equal(r.menu[r.menu.indexOf(row) + 1].endsWith('All sessions'), true);
  // A bare link is offered too, and the index is not needed for it.
  const bare = reply(link);
  assert.ok(bare.menu.includes(row), bare.menu.join(' | '));
  const down = reply(link, { 'session-menu.json': { status: 503 } });
  assert.ok(down.menu.includes(row), 'an unreachable index keeps the row');
  // No link, no row.
  assert.ok(!reply('claude/x-aa11bb').menu.some(m => m.startsWith('▶️')));
});

test('session-menu: a refused token is named in the header and its check leads the menu', () => {
  // GitHub answering plainly and refusing the same request with the token is a
  // dead token, which is how the 2026-09-11 and 2026-10-14 outages began.
  const r = reply('claude/x-aa11bb', { 'session-menu.json': { status: 401 }, 'zen': { status: 200, authStatus: 401 } });
  assert.equal(r.state, 'error');
  const h = header(r.caption);
  assert.equal(h.rule, '⚠️ token refused');
  assert.match(r.caption, /ERROR/, 'Claude-Session still finds the word');
  assert.equal(r.menu[0], '🎟️ Check token');
  assert.match(r.urls[r.menu[0]], /^https:\/\/mehrlander\.github\.io\/web-tools\/pages\/shortcut-run\.html#shortcuts:\/\/run-shortcut\?name=Check-/);
  assert.deepEqual(r.menu.slice(1).map(plainText),
    ['🌿 Look it up', '⌨️ Claude Code', '🕘 All sessions', 'Show-Loop', 'Out']);
  // A network that refuses everything is not a token fault: the old reading stands.
  const down = reply('claude/x-aa11bb', { 'session-menu.json': { status: 401 }, 'zen': { status: 503 } });
  assert.equal(header(down.caption).rule, '⚠️ sessions unreachable');
  assert.ok(!down.menu.includes('🎟️ Check token'));
});

test('session-menu: boilerplate every session writes goes to a session that wrote it', () => {
  // Which one is not decidable from the text, and the prints do not pretend:
  // the winner is whichever kept more of those runs. Any of them is right.
  const r = reply(b64('Committing the merge and pushing it now.'));
  assert.ok(IDS.includes(r.id), r.id);
  assert.ok(['on-reply', 'reply-guess'].includes(r.state), r.state);
});

test('session-menu: a copy holding only a few of a reply\'s words is offered as a guess, not as recognized', () => {
  const some = SAID.a0000003[2].split(' ').slice(0, 7).join(' ');
  const r = reply(b64(some + ' then nothing else here resembles whatever anybody previously composed elsewhere, honestly.'));
  assert.equal(r.id, 'a0000003');
  assert.equal(r.state, 'reply-guess');
  assert.equal(header(r.caption).rule, '🌿 reply, best guess');
});
