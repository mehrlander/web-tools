// alpineComponents/stage.js: the Stage as the courier's popup. Opened by the
// courier bookmarklet with `courier=1`, the bench hears only the window that
// opened it, stages what the page sends, finds the courier-bookmark errand for
// the sender's origin in the private registry with its own token, sends the
// errand's script back, and stages the script's result aimed at the errand's
// destination. The host is the origin the browser reports, never the url a
// message claims, so a page is sent only its own errand's script.
//
// Its own file because the intake is fixed at load: the flag is read from the
// address before the shell can rewrite it, and window.opener exists only here.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, deckGeometry } from './bootstrap.mjs';
import { STAGE_FILES, openStageParts } from './stage-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body><div id="st" x-data="stager()"></div></body></html>`,
  url: 'https://localhost/web-tools/app/?view=stage&courier=1',
});
deckGeometry(window);

const sent = [];
const opener = { postMessage(msg, origin) { sent.push({ msg, origin }); } };
Object.defineProperty(window, 'opener', { value: opener, configurable: true });

// The registry holds two courier errands, each its own file, and a closed one
// whose result is already written.
const courier = (id, host) => ({ id, note: 'Collect the links on ' + host, url: 'https://' + host + '/', title: id,
  run: { script: 'mehrlander/web-tools-private@main:sites/' + host + '/go.js', method: 'courier-bookmark' },
  dest: 'mehrlander/web-tools-private@main:courier/results', file: id + '.md' });
const PRIVATE = 'mehrlander/web-tools-private:';
const script = (host) => ({ [PRIVATE + 'sites/' + host + '/go.js']: 'return "script for ' + host + '"' });
const gh = fakeGH({ files: {
  [PRIVATE + 'errands/requests/pub.json']: courier('pub', 'site.example'),
  [PRIVATE + 'errands/requests/priv.json']: courier('priv', 'private.example'),
  [PRIVATE + 'errands/requests/shut.json']: courier('shut', 'closed.example'),
  [PRIVATE + 'errands/results/shut.json']: {},
  ...script('site.example'), ...script('private.example'), ...script('closed.example'),
} });

window.GH = gh.GH;
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/url-params.js',
  'lib/kits/repo-address.js',
  'lib/kits/errands.js',
  'lib/kits/surface.js',
  'lib/kits/text-diff.js',
  'lib/kits/git-change.js',
  'lib/kits/swipe-deck.js',
  'lib/kits/subject-channel.js',
  'lib/alpineComponents/drop-zone.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/viewer.js',
  'lib/alpineComponents/drag-splitter.js',
  ...STAGE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('st'));
await openStageParts(data);
const store = Alpine.store('browser');
store.gh = new gh.GH({ token: 't', repo: 'me/open' });

// A message as the browser delivers it. jsdom's MessageEvent will not take a
// plain object as its source, so the source is set on the event afterwards.
const deliver = (data, source = opener, origin = 'https://site.example') => {
  const ev = new window.MessageEvent('message', { data, origin });
  Object.defineProperty(ev, 'source', { value: source });
  window.dispatchEvent(ev);
};
// What a page sends, from a bench that holds nothing yet. It is over once the
// bench has done all it will do with it, a script read included.
let handled;
const courierPage = data.courierPage;
data.courierPage = (...args) => handled = courierPage.apply(data, args);
const page = async (host, more = {}, claimed = host) => {
  store.stage = [];
  data.destSpec = '';
  sent.length = 0;
  deliver({ type: 'courier-page', url: 'https://' + claimed + '/index', title: 'P', links: [], ...more }, opener, 'https://' + host);
  await handled;
};
const names = () => (store.stage || []).map(it => it.name);

test('in courier mode the bench tells its opener it is ready, and waits', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0])), { msg: { type: 'courier-ready' }, origin: '*' });
  assert.equal(data.courier.state, 'waiting');
});

test('a message from any window but the opener is ignored', async () => {
  const before = names().length;
  deliver({ type: 'courier-page', url: 'https://site.example/x', title: 'X', links: [] }, { postMessage() {} });
  await tick();
  assert.equal(names().length, before);
  assert.equal(data.courier.state, 'waiting');
});

test('a page with no errand stages its links and nothing is sent back', async () => {
  await page('plain.example', { title: 'Plain | page', selection: '',
    links: [{ text: 'One', href: 'https://plain.example/1' }, { text: 'Bad', href: 'javascript:alert(1)' }] });
  const item = store.stage.find(it => /^plain\.example-.*-links\.md$/.test(it.name));
  assert.ok(item, 'the links arrive as one markdown file named for the host');
  assert.match(item.text, /^# Plain \| page/);
  assert.match(item.text, /\| One \| https:\/\/plain\.example\/1 \|/);
  assert.doesNotMatch(item.text, /javascript:/, 'only http(s) links are kept');
  assert.equal(data.courier.links, 1);
  assert.equal(data.destSpec, 'mehrlander/web-tools-private@main:courier/captures', 'with no errand, the bench aims at the default capture folder');
  assert.deepEqual(sent, [], 'no errand, so no script goes back');
});

test('an errand for the host sends its script back, aims the bench, and stages the result', async () => {
  await page('site.example', { dest: 'evil/repo@main:out' });
  const run = sent.at(-1);
  assert.equal(run.msg.type, 'courier-run');
  assert.equal(run.msg.id, 'pub');
  assert.equal(run.msg.code, 'return "script for site.example"',
    'the script is read from the address its run block names');
  assert.equal(run.origin, 'https://site.example', 'the script goes only to the origin that asked');
  assert.equal(data.destSpec, 'mehrlander/web-tools-private@main:courier/results', 'the destination is the errand record, not the message');
  assert.equal(data.courier.state, 'running');
  deliver({ type: 'courier-ran', id: 'pub', text: '# result', dest: 'evil/repo@main:out' });
  assert.equal(store.stage.find(it => it.name === 'pub.md')?.text, '# result');
  assert.equal(data.courier.state, 'ran');
  assert.equal(data.destSpec, 'mehrlander/web-tools-private@main:courier/results');
});

test('a page that claims another host in its url is sent nothing for that host', async () => {
  await page('evil.example', {}, 'private.example');
  assert.deepEqual(sent, [], 'the errand is keyed on the sender origin, not on the url it names');
});

test('a second errand is found by its own origin', async () => {
  await page('private.example');
  assert.equal(sent.at(-1).msg.id, 'priv');
  assert.equal(sent.at(-1).origin, 'https://private.example');
});

test('a result for an errand that is not running is ignored, and a failure is shown', async () => {
  await page('private.example');
  const before = names().length;
  deliver({ type: 'courier-ran', id: 'someone-else', text: 'x' });
  assert.equal(names().length, before);
  deliver({ type: 'courier-ran', id: 'priv', error: 'EvalError: unsafe-eval' });
  assert.equal(data.courier.state, 'failed');
  assert.match(data.courier.note, /unsafe-eval/);
});

test('a closed errand is not run', async () => {
  await page('closed.example');
  assert.deepEqual(sent, []);
});

test('once a page speaks, the app can ask it its own reads; the answer goes to the asker, never the stage', async () => {
  window.__app = { courierHost: '' };
  await page('plain.example');
  const link = window.__courier;
  assert.equal(link.host, 'plain.example', 'the link is to the sender origin');
  assert.equal(window.__app.courierHost, 'plain.example', 'and the shell says a page is on the line');
  const before = names().length;
  const answer = link.ask('return "read"', { read: 'inventory' });
  const out = sent.at(-1);
  assert.equal(out.msg.type, 'courier-run');
  assert.match(out.msg.id, /^ask-/);
  assert.equal(out.msg.code, 'return "read"', 'the code is the asker\'s, never a message\'s');
  assert.deepEqual({ ...out.msg.errand }, { read: 'inventory' }, 'the request rides where the bookmark hands it to the script');
  assert.equal(out.origin, 'https://plain.example', 'and goes only to that origin');
  deliver({ type: 'courier-ran', id: out.msg.id, text: '{"ok":1}' }, opener, 'https://plain.example');
  assert.equal(await answer, '{"ok":1}');
  assert.equal(names().length, before, 'an answer is never staged');
  const refused = link.ask('return 1');
  deliver({ type: 'courier-ran', id: sent.at(-1).msg.id, error: 'EvalError: unsafe-eval' }, opener, 'https://plain.example');
  await assert.rejects(refused, /unsafe-eval/);
  delete window.__app;
});

test('mounts with no warnings or errors', () => {
  assert.deepEqual(problems, []);
});
