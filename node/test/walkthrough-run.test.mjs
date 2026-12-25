// The browser-free half of `python/look-link.py test`: how a target becomes a
// link, how a page's GitHub reads are answered, and how what was read off each
// stop becomes a verdict, a report and an exit code. The run itself opens the
// published site and is node/render/walkthrough-run.mjs's own to exercise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { SITE, UNREAD, answerFor, exitCode, judge, pageError, parseArgs, parseHttp, readNotes, report, runName, sheetHtml, shortUrl, stopUrl }
  from '../render/walkthrough-run.mjs';

const ID = '261224-abc123';
const TOSS = SITE + 'pages/toss-render.html';
const python = (code, ...args) => spawnSync('python3', ['-c', `
import importlib.util, sys
s = importlib.util.spec_from_file_location('look_link', ${JSON.stringify(path.join(repoRoot, 'python/look-link.py'))})
m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
${code}`, ...args], { encoding: 'utf8', cwd: repoRoot });

test('a target is a stored id, opened on its own page, or a look link, opened as given', () => {
  const link = (t) => {
    const r = python("print(m.test_link(sys.argv[1], read=lambda i: {'page': 'app/?view=map'}))", t);
    return r.status ? r.stderr.trim().split('\n').at(-1) : r.stdout.trim();
  };
  for (const t of [ID, 'look=' + ID, '#look=' + ID]) assert.equal(link(t), SITE + 'app/?view=map#look=' + ID, t);
  assert.equal(link('pages/branch.html#show=files'), SITE + 'pages/branch.html#show=files');
  for (const t of [SITE + 'pages/branch.html?use=x#steps=W10', `${TOSS}#gh=o/r@abc:pages/x.html%23look=${ID}`,
                   `${TOSS}?top#gh=o/r@abc:pages/x.html%23id=7%26show=files`]) assert.equal(link(t), t);
  assert.match(link(SITE + 'pages/branch.html#gh=o/r'), /asks for no walkthrough/);
  assert.match(link('https://example.com/#look=' + ID), /under https:\/\/mehrlander/);
});

test('test refuses a bad target with exit 2, before any browser', () => {
  const r = spawnSync('python3', ['python/look-link.py', 'test', 'https://example.com/#look=' + ID], { encoding: 'utf8', cwd: repoRoot });
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /^! a look link opens a page under/);
});

test('the runner takes one link to its own site and a wait', () => {
  const link = SITE + 'app/#look=' + ID;
  assert.deepEqual(parseArgs([link, '--out', 'x', '--wait', '12']), { link, out: 'x', wait: 12 });
  for (const bad of [[], ['https://example.com/#show=a'], [link, link], [link, '--wait', 'soon'], [link, '--nope']]) assert.throws(() => parseArgs(bad));
  assert.equal(runName(link), ID);
  assert.equal(runName(`${TOSS}#gh=o/r:pages/x.html%23look=${ID}`), ID);
  assert.equal(runName(SITE + 'app/#show=a'), 'link');
});

test('gh output splits into a status, headers and the body\'s own bytes', () => {
  const body = Buffer.from([0, 255, 13, 10, 13, 10, 7]);
  const got = parseHttp(Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nLink: <a>; rel="next"\r\n\r\n'), body]));
  assert.equal(got.status, 200);
  assert.deepEqual(got.headers, { 'content-type': 'image/png', link: '<a>; rel="next"' });
  assert.deepEqual(got.body, body);
  assert.equal(parseHttp(Buffer.from('gh: not logged in')), null);
  assert.equal(parseHttp(null), null);
});

test('a page\'s GitHub reads: the answer passes through, a refusal never reads as a bad token, and no token goes in', () => {
  const at = (p) => 'https://api.github.com/' + p;
  const got = (status, body = '{}', headers = {}) => ({ status, headers: { 'content-type': 'application/json', ...headers }, body: Buffer.from(body) });
  const ok = answerFor(at('repos/o/r/commits'), got(200, '[1]', { link: '<n>', 'x-ratelimit-remaining': '9', 'set-cookie': 's', 'github-authentication-token-expiration': 'soon' }));
  assert.equal(ok.status, 200);
  assert.equal(String(ok.body), '[1]');
  assert.equal(ok.headers.link, '<n>');
  assert.equal(ok.headers['access-control-allow-origin'], '*');
  assert.ok(!('set-cookie' in ok.headers) && !('github-authentication-token-expiration' in ok.headers));
  // The app leaves for its This browser view on an error from either.
  assert.deepEqual(JSON.parse(answerFor(at('user'), got(403)).body), { login: 'mehrlander' });
  assert.deepEqual(JSON.parse(answerFor(at('user/repos?per_page=100'), null).body), []);
  assert.equal(answerFor(at('user/repos'), got(200, '[{"id":1}]')).body.toString(), '[{"id":1}]');
  for (const s of [401, 403]) assert.equal(answerFor(at('repos/o/r'), got(s)).status, 404, `${s}`);
  assert.equal(answerFor(at('repos/o/r'), got(404)).status, 404);
  assert.equal(answerFor(at('repos/o/r'), null).status, 502);
  const file = '{"download_url":"https://raw.githubusercontent.com/o/r/main/a.md?token=ABC123","x":"é"}';
  assert.equal(answerFor(at('repos/o/r/contents/a.md?ref=main'), got(200, file)).body.toString(), file.replace('?token=ABC123', ''));
});

test('a stop\'s own address carries the walkthrough, the stop and the ?use= pin, and a toss keeps it in the framed page\'s fragment', () => {
  const link = SITE + 'app/?view=docs&use=br#look=' + ID;
  assert.equal(stopUrl(link, 'pages/turn.html#id=5&at=9', 2), SITE + `pages/turn.html?use=br#id=5&at=9&look=${ID}&stop=3`);
  assert.equal(stopUrl(link, '', 1), SITE + `app/?view=docs&use=br#look=${ID}&stop=2`);
  assert.equal(stopUrl(`${TOSS}#gh=o/r:x.html%23id=1%26look=${ID}`, '', 1), `${TOSS}#gh=o/r:x.html%23id=1%26look=${ID}%26stop=2`);
});

test('an address is printed without the walkthrough\'s keys, wherever they sit', () => {
  assert.equal(shortUrl(SITE + `app/?view=docs#look=${ID}&stop=2`), 'app/?view=docs');
  assert.equal(shortUrl(SITE + `pages/turn.html#id=5&turn=2&look=${ID}&stop=2`), 'pages/turn.html#id=5&turn=2');
  assert.equal(shortUrl(SITE + `pages/turn.html#look=${ID}&id=5`), 'pages/turn.html#id=5');
  assert.equal(shortUrl(`${TOSS}#data=o/r:a.md#look=${ID}`), 'pages/toss-render.html#data=o/r:a.md');
  assert.equal(shortUrl(`${TOSS}#gh=o/r:x.html%23id=1%26show=files%26say=Edits%20by`), 'pages/toss-render.html#gh=o/r:x.html%23id=1');
});

test('an alert is the page\'s error when little else is there, and an aside among content', () => {
  const said = 'GitHub Error 404: Not Found';
  assert.deepEqual(pageError({ text: 300, errors: [said] }), { error: said, aside: '' });
  assert.deepEqual(pageError({ text: 9000, errors: [said] }), { error: '', aside: said });
  const plain = 'Session 7df94e34 has 2 turns; pick another.';
  assert.equal(pageError({ text: plain.length, errors: [plain] }).error, plain, 'an alert that is the whole page, whatever its words');
  assert.deepEqual(pageError({ text: 500, errors: ['Two notes are waiting'] }), { error: '', aside: '' });
  assert.deepEqual(pageError({ text: 0, errors: [] }), { error: '', aside: '' });
});

const LOOK = { text: 5000, errors: [], busy: false, spinner: false };
const CARD = { i: 0, n: 2, say: 'See it.', at: '', go: false, hidden: false, missing: false, marked: true, away: '', covered: '' };
const seen = (o = {}) => ({ status: 200, look: LOOK, card: CARD, step: { at: 'files', say: 'See it.' }, wait: 40, address: SITE, ...o });

test('a stop passes when its page loaded and its target is marked, or it is a message card', () => {
  assert.deepEqual(judge(seen()), { ok: true, page: 'loaded', target: 'found and marked, files', why: [], notes: [] });
  const note = judge(seen({ card: { ...CARD, marked: false }, step: { say: 'Read this.' } }));
  assert.ok(note.ok);
  assert.match(note.target, /message card/);
});

test('each way a stop fails is named', () => {
  const fails = (o, re, page) => { const v = judge(seen(o)); assert.equal(v.ok, false, String(re)); assert.match(v.why.join('\n'), re); if (page) assert.equal(v.page, page); return v; };
  fails({ status: 404 }, /answered HTTP 404/, 'error');
  fails({ status: 0, navError: 'net::ERR_ABORTED' }, /did not load: net::ERR_ABORTED/, 'error');
  fails({ look: { ...LOOK, text: 200, errors: ['Error 404: Not Found'] } }, /shows an error: Error 404/, 'error');
  fails({ look: { ...LOOK, text: 0 } }, /blank/);
  fails({ slow: true, look: { ...LOOK, spinner: true } }, /still loading after 40 s, with a spinner showing/, 'still loading');
  fails({ card: null }, /no walkthrough card/);
  assert.match(fails({ card: { ...CARD, missing: true, marked: false, at: 'files' } }, /files is not on the page/).target, /NOT FOUND/);
  assert.match(fails({ card: { ...CARD, hidden: true, missing: true, marked: false } }, /hidden/).target, /found, but hidden/);
  fails({ card: { ...CARD, marked: false, away: 'down' } }, /out of view/);
  fails({ card: { ...CARD, covered: 'The control is behind this panel.' } }, /behind this panel/);
  fails({ card: { ...CARD, go: true } }, /still offers Go/);
  fails({ reached: 'the forward arrow left the walkthrough on stop 1' }, /forward arrow/);
  fails({ tapped: 'tapping the ringed control did not complete the stop' }, /did not complete/);
  fails({ card: { ...CARD, marked: false }, step: {} }, /could not be read to tell/);
  fails({ framed: true, address: `${TOSS}#gh=o/r:pages/a.html`, step: { page: 'pages/b.html', say: 'x' } }, /framed toss stays on its one page/);
  assert.ok(judge(seen({ framed: true, address: `${TOSS}#gh=o/r:pages/b.html`, step: { page: 'pages/b.html?x=1', at: 'a' } })).ok, 'the framed page itself');
});

test('every line the kit draws for a link it cannot read fails the stop, though it looks like a message card', () => {
  const kit = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');
  const lines = [...kit.matchAll(/miss: (['`])(.*?)\1/g)].map(m => m[2]);
  assert.ok(lines.length >= 4, `found ${lines.length}`);
  for (const line of lines) {
    assert.match(line, UNREAD);
    assert.equal(judge(seen({ card: { ...CARD, say: line, marked: false }, step: { say: 'the steps, read a moment later' } })).ok, false, line);
  }
});

test('a refused read is this session\'s and always said; a 404 is said of a failed stop', () => {
  const rows = [{ status: 403, path: 'repos/o/r/x' }, { status: 404, path: 'repos/o/r/y' }, { status: 404, path: 'repos/o/r/y' }];
  assert.deepEqual(readNotes(rows, true).length, 1);
  assert.match(readNotes(rows, true)[0], /may not read repos\/o\/r\/x/);
  assert.match(readNotes(rows, false)[1], /^GitHub answered 404 for repos\/o\/r\/y$/);
  assert.deepEqual(readNotes([], false), []);
});

test('the report names each stop, the exit code follows it, and the sheet escapes what a page said', () => {
  const stop = (n, ok, why = []) => ({ n, of: 2, ok, page: 'loaded', target: 'none, a message card', why, notes: [], address: 'app/', say: 'Hi', card: true, shot: `/s/${n}.png`, seconds: 1.234 });
  const run = { name: ID, link: SITE + 'app/#look=' + ID, seconds: 9.6, sheet: '/s/sheet.png', stops: [stop(1, true), stop(2, false, ['the page shows an error: <b>404</b>'])] };
  const text = report(run);
  assert.match(text, /stop 1 of 2: ok, 1\.2 s\n {2}page {4}loaded, app\/\n {2}target {2}none/);
  assert.match(text, /stop 2 of 2: FAIL[\s\S]*why {5}the page shows an error/);
  assert.match(text, /\n2 stops, 1 FAILED, 10 s\ncontact sheet: \/s\/sheet\.png$/);
  assert.match(report({ ...run, stops: [{ ...stop(1, false), card: false, say: '' }] }), /card {4}none appeared/);
  assert.equal(exitCode(run), 1);
  assert.equal(exitCode({ stops: [stop(1, true)] }), 0);
  assert.equal(exitCode({ stops: [] }), 1, 'nothing tested is not a pass');
  const html = sheetHtml(run, f => 'data:' + f);
  assert.match(html, /&lt;b&gt;404/);
  assert.match(html, /data:\/s\/2\.png/);
});
